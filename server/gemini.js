import sharp from 'sharp';
import * as mupdf from 'mupdf';

const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

const PARSE_FORM_SYSTEM_INSTRUCTION =
  'You are an expert at reading Indian official forms. This is a scanned form image. First, perform careful OCR on every visible field, label, checkbox and instruction. Then extract each fillable field as a separate question object. Return a JSON array only, no extra text. Each object must have: id (string), question (natural language question for the applicant), type (text/number/phone/date/photo/document/checkbox), hint (format guidance). Preserve the exact order fields appear on the form. Do not merge multiple fields into one.';

function getGeminiConfig() {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  const model = (process.env.GEMINI_MODEL || 'gemini-3.5-flash').trim();
  return { apiKey, model };
}

function createConfigError(message) {
  const err = new Error(message);
  err.statusCode = 503;
  return err;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeParsedQuestions(parsed) {
  const validTypes = new Set(['text', 'number', 'phone', 'date', 'photo', 'document', 'checkbox']);
  const rawList = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.questions)
    ? parsed.questions
    : [];

  return rawList
    .map((q, index) => ({
      id: String(q?.id || `q${index + 1}`),
      order: index + 1,
      text: String(q?.question || q?.text || '').trim(),
      type: validTypes.has(q?.type) ? q.type : 'text',
      required: q?.required !== false,
      hint: String(q?.hint || '').trim()
    }))
    .filter((q) => q.text.length > 0);
}

/**
 * Converts an uploaded PDF buffer into 300 DPI PNG buffers (one per page, up to `maxPages`),
 * or normalizes an uploaded image buffer via sharp.
 */
export async function convertFormToHighResImages({ buffer, mimeType, dpi = 300, maxPages = 10 }) {
  if (mimeType === 'application/pdf') {
    const doc = mupdf.Document.openDocument(buffer, 'application/pdf');
    const pageCount = Math.min(doc.countPages(), maxPages);
    if (pageCount <= 0) {
      throw new Error('The uploaded PDF contains no pages.');
    }

    const scale = dpi / 72;
    const matrix = mupdf.Matrix.scale(scale, scale);
    const images = [];

    for (let i = 0; i < pageCount; i++) {
      const page = doc.loadPage(i);
      const pixmap = page.toPixmap(matrix, mupdf.ColorSpace.DeviceRGB, false, true);
      const rawPng = Buffer.from(pixmap.asPNG());
      const sharpPng = await sharp(rawPng).png({ compressionLevel: 6 }).toBuffer();
      images.push(sharpPng);
    }
    return images;
  }

  // Image upload: auto-orient and normalize to lossless PNG via sharp
  const normalizedPng = await sharp(buffer).rotate().png({ compressionLevel: 6 }).toBuffer();
  return [normalizedPng];
}

export async function parseFormWithGemini({
  buffer,
  mimeType,
  originalName = 'form.pdf',
  maxRetries = 3,
  retryDelayMs = 2000,
  fetchImpl = fetch
}) {
  const { apiKey, model } = getGeminiConfig();
  if (!apiKey) {
    throw createConfigError('GEMINI_API_KEY is not configured. Add it to your .env file to parse uploaded forms.');
  }

  const pageImages = await convertFormToHighResImages({ buffer, mimeType, dpi: 300 });
  const imageParts = pageImages.map((imgBuf) => ({
    inlineData: {
      mimeType: 'image/png',
      data: imgBuf.toString('base64')
    }
  }));

  const userPrompt = `Scanned Indian official form (${originalName}, ${pageImages.length} page${pageImages.length > 1 ? 's' : ''} at 300 DPI). Extract every fillable field in exact order as a JSON array.`;

  let lastError = null;
  const totalAttempts = 1 + maxRetries;

  for (let attempt = 1; attempt <= totalAttempts; attempt++) {
    try {
      const response = await fetchImpl(
        `${GEMINI_BASE}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: PARSE_FORM_SYSTEM_INSTRUCTION }] },
            contents: [
              {
                role: 'user',
                parts: [...imageParts, { text: userPrompt }]
              }
            ],
            generationConfig: {
              temperature: 0.1,
              responseMimeType: 'application/json'
            }
          })
        }
      );

      if (!response.ok) {
        const errText = await response.text();
        const err = new Error(`Gemini form parsing failed (${response.status}): ${errText}`);
        err.statusCode = response.status >= 400 && response.status < 500 ? 400 : 502;
        throw err;
      }

      const data = await response.json();
      const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawText) {
        throw new Error('Gemini returned an empty response while parsing the form.');
      }

      let parsed;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        const match = rawText.match(/(\[[\s\S]*\]|\{[\s\S]*\})/);
        if (!match) {
          throw new Error('Gemini output could not be parsed as JSON.');
        }
        parsed = JSON.parse(match[0]);
      }

      const questions = normalizeParsedQuestions(parsed);
      if (questions.length === 0) {
        throw new Error('No form questions could be extracted from the uploaded file.');
      }

      const titleFromObj = !Array.isArray(parsed) && parsed?.title ? String(parsed.title).trim() : '';
      const descFromObj = !Array.isArray(parsed) && parsed?.description ? String(parsed.description).trim() : '';

      return {
        title: titleFromObj || originalName.replace(/\.[^.]+$/, '') || 'Uploaded Form',
        description: descFromObj,
        sourceFileName: originalName,
        questions,
        pageImages
      };
    } catch (err) {
      lastError = err;
      if (attempt < totalAttempts && retryDelayMs > 0) {
        await sleep(retryDelayMs);
      }
    }
  }

  throw lastError || new Error('Gemini form parsing failed after retries.');
}

export async function askGeminiHelp({
  formName = 'Application Form',
  questionText = '',
  history = [],
  userMessage,
  fetchImpl = fetch
}) {
  const { apiKey, model } = getGeminiConfig();
  if (!apiKey) {
    throw createConfigError('GEMINI_API_KEY is not configured. Add it to your .env file to use the Gemini Help assistant.');
  }

  const systemText = `You are an expert AI assistant embedded in VoiceForm, a voice-based form-filling app for Indian citizens. You have deep knowledge across all domains — law, finance, government processes, science, medicine, education and general knowledge. The user is filling a form called ${formName} and is currently on this question: ${questionText}. Your primary job is to help them understand what this question is asking and what they should answer. But you can also answer any question they ask — about the form, about terminology, or about anything else. Respond in the same language the user writes in: Hindi, English, or Hinglish. Be conversational, warm and clear. For form-related questions keep answers concise. For general knowledge questions, answer fully and accurately. Never refuse a question.`;

  const contents = [];
  for (const msg of history.slice(-6)) {
    if (!msg?.text) continue;
    contents.push({
      role: msg.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: String(msg.text) }]
    });
  }
  contents.push({
    role: 'user',
    parts: [{ text: String(userMessage || '') }]
  });

  const response = await fetchImpl(`${GEMINI_BASE}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemText }] },
      contents,
      generationConfig: {
        temperature: 0.4,
        maxOutputTokens: 1024
      }
    })
  });

  if (!response.ok) {
    const errText = await response.text();
    const err = new Error(`Gemini help request failed (${response.status}): ${errText}`);
    err.statusCode = 502;
    throw err;
  }

  const data = await response.json();
  const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
  if (!reply) {
    throw new Error('Gemini returned an empty help response.');
  }

  return { reply };
}

const PLACEMENT_SYSTEM_INSTRUCTION =
  'You are an expert at filling out Indian official forms accurately. You will be given the scanned form image(s) and a list of confirmed applicant answers as question-to-answer pairs. For each answered question, locate the exact blank fillable line, box, or area on the form where that answer belongs. Return ONLY a JSON array of objects, each with: "answer" (string, exact answer text), "x" (number from 0 to 1, fraction of page width from the left edge where typing should start), "y" (number from 0 to 1, fraction of page height from the top edge at the vertical center of the fillable line/box), and "page" (0-based integer page index, default 0). Do not include skipped or empty answers, and do not add extra text outside the JSON array.';

/**
 * Asks Gemini to determine normalized (x, y) placement coordinates (0..1) on the
 * original form image(s) for each confirmed answer.
 */
export async function getFieldPlacementsWithGemini({
  formImageBuffers = [],
  answers = [],
  fetchImpl = fetch
}) {
  const { apiKey, model } = getGeminiConfig();
  if (!apiKey) {
    throw createConfigError('GEMINI_API_KEY is not configured. Add it to your .env file to place answers on the form.');
  }

  if (!Array.isArray(formImageBuffers) || formImageBuffers.length === 0) {
    return [];
  }

  const pairs = (answers || [])
    .filter((a) => !a?.skipped && String(a?.value || '').trim().length > 0 && String(a?.value || '').trim() !== 'Skipped')
    .map((a) => ({
      question: String(a.questionText || '').trim(),
      answer: String(a.fileName ? `[File: ${a.fileName}]` : a.value).trim()
    }))
    .filter((p) => p.question && p.answer);

  if (pairs.length === 0) {
    return [];
  }

  const imageParts = formImageBuffers.map((buf) => ({
    inlineData: {
      mimeType: 'image/png',
      data: Buffer.isBuffer(buf) ? buf.toString('base64') : Buffer.from(buf).toString('base64')
    }
  }));

  const promptText = [
    `Confirmed applicant answers (question -> answer):`,
    ...pairs.map((p, idx) => `${idx + 1}. "${p.question}" -> "${p.answer}"`),
    '',
    'Return a JSON array of placements: [{ "answer": "...", "x": 0.32, "y": 0.18, "page": 0 }]'
  ].join('\n');

  const response = await fetchImpl(
    `${GEMINI_BASE}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: PLACEMENT_SYSTEM_INSTRUCTION }] },
        contents: [
          {
            role: 'user',
            parts: [...imageParts, { text: promptText }]
          }
        ],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json'
        }
      })
    }
  );

  if (!response.ok) {
    const errText = await response.text();
    const err = new Error(`Gemini field placement failed (${response.status}): ${errText}`);
    err.statusCode = response.status >= 400 && response.status < 500 ? 400 : 502;
    throw err;
  }

  const data = await response.json();
  const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) {
    return [];
  }

  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    const match = rawText.match(/\[[\s\S]*\]/);
    if (!match) return [];
    parsed = JSON.parse(match[0]);
  }

  const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.placements) ? parsed.placements : [];
  const maxPage = Math.max(0, formImageBuffers.length - 1);

  return list
    .map((item) => {
      const answer = String(item?.answer ?? '').trim();
      const x = Number(item?.x);
      const y = Number(item?.y);
      const page = Number.isInteger(item?.page) ? item.page : 0;
      if (!answer || !Number.isFinite(x) || !Number.isFinite(y)) return null;
      return {
        answer,
        x: Math.min(0.98, Math.max(0.01, x)),
        y: Math.min(0.98, Math.max(0.01, y)),
        page: Math.min(maxPage, Math.max(0, page))
      };
    })
    .filter(Boolean);
}
