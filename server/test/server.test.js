import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createApp, resolveQrBaseUrl } from '../index.js';
import { isHindiOrEnglishOnly, normalizeDateExpression, normalizeMathExpression, normalizePhoneNumber, transcribeWithGroq } from '../whisper.js';
import { convertFormToHighResImages, parseFormWithGemini, askGeminiHelp, getFieldPlacementsWithGemini } from '../gemini.js';
import { extractFormId } from '../../client/src/utils/formLink.js';
import { resolveClientQrBaseUrl } from '../../client/src/utils/qrUrl.js';
import * as mupdf from 'mupdf';

describe('VoiceForm API', () => {
  let server;
  let baseUrl;
  let tempDir;

  before(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'voiceform-test-'));
    const dbPath = path.join(tempDir, 'db.json');
    const app = await createApp({ dbPath });
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (tempDir) {
      await fs.rm(tempDir, { recursive: true, force: true });
    }
  });

  it('returns health status, qrBaseUrl, and seeded sample form', async () => {
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.ok, true);
    assert.ok(typeof health.qrBaseUrl === 'string' && health.qrBaseUrl.startsWith('http'));

    const formRes = await fetch(`${baseUrl}/api/forms/demo-citizen-kyc`);
    assert.equal(formRes.status, 200);
    const { form } = await formRes.json();
    assert.equal(form.id, 'demo-citizen-kyc');
    assert.ok(form.questions.length >= 4);
  });

  it('requires admin auth for protected endpoints and supports login + CRUD + submission', async () => {
    const unauthRes = await fetch(`${baseUrl}/api/forms`);
    assert.equal(unauthRes.status, 401);

    const loginRes = await fetch(`${baseUrl}/api/auth/demo-login`, { method: 'POST' });
    assert.equal(loginRes.status, 200);
    const { token } = await loginRes.json();
    assert.ok(token);

    const createRes = await fetch(`${baseUrl}/api/forms`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({
        title: 'Scholarship Renewal Form',
        description: 'Annual student scholarship verification',
        questions: [
          { text: 'What is your full name?', type: 'text', required: true },
          { text: 'Upload your college ID card.', type: 'photo', required: true }
        ]
      })
    });
    assert.equal(createRes.status, 201);
    const { form: created } = await createRes.json();
    assert.ok(created.id.startsWith('form-'));
    assert.equal(created.questions.length, 2);

    const subRes = await fetch(`${baseUrl}/api/forms/${created.id}/submissions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        answers: [
          { questionId: 'q1', questionText: 'What is your full name?', type: 'text', value: 'Aarav Sharma' }
        ]
      })
    });
    assert.equal(subRes.status, 201);
    const { submission } = await subRes.json();
    assert.equal(submission.formId, created.id);

    const listSubRes = await fetch(`${baseUrl}/api/forms/${created.id}/submissions`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    assert.equal(listSubRes.status, 200);
    const { submissions } = await listSubRes.json();
    assert.equal(submissions.length, 1);
    assert.equal(submissions[0].answers[0].value, 'Aarav Sharma');
  });

  it('returns clear 503 error if API keys are missing when calling transcribe or help', async () => {
    const prevGroq = process.env.GROQ_API_KEY;
    const prevGemini = process.env.GEMINI_API_KEY;
    process.env.GROQ_API_KEY = '';
    process.env.GEMINI_API_KEY = '';

    try {
      const helpRes = await fetch(`${baseUrl}/api/help`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ formName: 'Test', questionText: 'Name?', userMessage: 'iska matlab kya hai?' })
      });
      assert.equal(helpRes.status, 503);

      const formData = new FormData();
      formData.append('audio', new Blob([Buffer.from('dummy audio bytes')], { type: 'audio/webm' }), 'audio.webm');
      const transcribeRes = await fetch(`${baseUrl}/api/transcribe`, {
        method: 'POST',
        body: formData
      });
      assert.equal(transcribeRes.status, 503);
    } finally {
      process.env.GROQ_API_KEY = prevGroq;
      process.env.GEMINI_API_KEY = prevGemini;
    }
  });

  it('sends expected Groq params, validates Hindi/English script lock, and normalizes math/number/phone/date fields', async () => {
    assert.equal(isHindiOrEnglishOnly('मेरा नाम राहुल है 123'), true);
    assert.equal(isHindiOrEnglishOnly('My name is Priya, ₹500.'), true);
    assert.equal(isHindiOrEnglishOnly('こんにちは'), false);
    assert.equal(isHindiOrEnglishOnly('你好世界'), false);
    assert.equal(isHindiOrEnglishOnly('안녕하세요'), false);
    assert.equal(isHindiOrEnglishOnly('مرحبا'), false);

    assert.equal(normalizeMathExpression('x squared plus two x minus three'), 'x² + 2 x - 3');
    assert.equal(normalizeMathExpression('twenty five times four equals one hundred'), '25 × 4 = 100');

    const prevGroq = process.env.GROQ_API_KEY;
    process.env.GROQ_API_KEY = 'test-groq-key';

    try {
      let capturedFilename = '';
      let capturedType = '';
      let capturedPrompt = '';
      let capturedResponseFormat = '';
      let capturedTemperature = '';
      let capturedLanguage = 'unexpected';

      const mockFetchRejectScript = async (_url, init) => {
        const file = init.body.get('file');
        capturedFilename = file.name;
        capturedType = file.type;
        capturedPrompt = init.body.get('prompt');
        capturedResponseFormat = init.body.get('response_format');
        capturedTemperature = init.body.get('temperature');
        capturedLanguage = init.body.get('language');
        return new Response(
          JSON.stringify({ text: 'こんにちは' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      };

      await assert.rejects(
        () =>
          transcribeWithGroq({
            buffer: Buffer.alloc(512, 1),
            fetchImpl: mockFetchRejectScript
          }),
        (err) => err.statusCode === 422 && err.message === 'Please speak in Hindi or English only.' && err.invalidLanguage === true
      );

      assert.equal(capturedFilename, 'audio.webm');
      assert.equal(capturedType, 'audio/webm');
      assert.ok(capturedPrompt.includes('Mohak Nitesh Bhavya Mohit Rahul Priya'));
      assert.ok(capturedPrompt.includes('cities: Delhi Mumbai Chennai Kolkata'));
      assert.equal(capturedResponseFormat, 'json');
      assert.equal(capturedTemperature, '0');
      assert.equal(capturedLanguage, null);

      const mockFetchNumber = async () =>
        new Response(
          JSON.stringify({ text: 'twenty five', segments: [{ text: 'twenty five', no_speech_prob: 0.05 }] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );

      const numRes = await transcribeWithGroq({
        buffer: Buffer.alloc(512, 1),
        fieldType: 'number',
        fetchImpl: mockFetchNumber
      });
      assert.equal(numRes.text, '25');

      // Phone number: strips commas/spaces/words -> contiguous digits
      assert.equal(normalizePhoneNumber('1, 2, 3, 4, 5, 6, 7, 8, 9, 3'), '1234567893');
      assert.equal(normalizePhoneNumber('nine eight double seven 654321'), '9877654321');
      const phoneRes = await transcribeWithGroq({
        buffer: Buffer.alloc(512, 1),
        fieldType: 'phone',
        fetchImpl: async () =>
          new Response(
            JSON.stringify({ text: '1, 2, 3, 4, 5, 6, 7, 8, 9, 3', segments: [{ text: '1, 2, 3, 4, 5, 6, 7, 8, 9, 3', no_speech_prob: 0.05 }] }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          )
      });
      assert.equal(phoneRes.text, '1234567893');

      // Phone numbers longer or shorter than 10 digits are rejected with invalidInput: true
      await assert.rejects(
        () =>
          transcribeWithGroq({
            buffer: Buffer.alloc(512, 1),
            fieldType: 'phone',
            fetchImpl: async () =>
              new Response(
                JSON.stringify({ text: '982731557912' }),
                { status: 200, headers: { 'Content-Type': 'application/json' } }
              )
          }),
        (err) => err.statusCode === 422 && err.invalidInput === true && err.message.includes('10 digits')
      );

      await assert.rejects(
        () =>
          transcribeWithGroq({
            buffer: Buffer.alloc(512, 1),
            fieldType: 'phone',
            fetchImpl: async () =>
              new Response(
                JSON.stringify({ text: '98273' }),
                { status: 200, headers: { 'Content-Type': 'application/json' } }
              )
          }),
        (err) => err.statusCode === 422 && err.invalidInput === true && err.message.includes('10 digits')
      );

      // Date normalization: expands abbreviations & Hindi months to full "DD Month YYYY"
      assert.equal(normalizeDateExpression('15 jan 1998'), '15 January 1998');
      assert.equal(normalizeDateExpression('15th Sept, 2001'), '15 September 2001');
      assert.equal(normalizeDateExpression('15/01/1998'), '15 January 1998');
      assert.equal(normalizeDateExpression('january 15th, 1998'), '15 January 1998');
      assert.equal(normalizeDateExpression('fifteen jan nineteen ninety eight'), '15 January 1998');
      assert.equal(normalizeDateExpression('15 जनवरी 1998'), '15 January 1998');
      const dateRes = await transcribeWithGroq({
        buffer: Buffer.alloc(512, 1),
        fieldType: 'date',
        fetchImpl: async () =>
          new Response(
            JSON.stringify({ text: '15 jan 1998' }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          )
      });
      assert.equal(dateRes.text, '15 January 1998');

      // Non-date gibberish on a date field is rejected with invalidInput: true
      await assert.rejects(
        () =>
          transcribeWithGroq({
            buffer: Buffer.alloc(512, 1),
            fieldType: 'date',
            fetchImpl: async () =>
              new Response(
                JSON.stringify({ text: 'जब आप बोक्स भी नहीं पढ़ा जब आप बोक्स भी नहीं पढ़ा' }),
                { status: 200, headers: { 'Content-Type': 'application/json' } }
              )
          }),
        (err) => err.statusCode === 422 && err.invalidInput === true
      );

      // Voice "skip" still passes through on a date field
      const dateSkipRes = await transcribeWithGroq({
        buffer: Buffer.alloc(512, 1),
        fieldType: 'date',
        fetchImpl: async () =>
          new Response(
            JSON.stringify({ text: 'skip' }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          )
      });
      assert.equal(dateSkipRes.text, 'skip');
    } finally {
      process.env.GROQ_API_KEY = prevGroq;
    }
  });

  it('converts PDF to 300 DPI PNG images and retries Gemini form parsing up to 3 times', async () => {
    const prevGemini = process.env.GEMINI_API_KEY;
    process.env.GEMINI_API_KEY = 'test-gemini-key';

    // Build a valid minimal 1-page PDF using mupdf
    const pdfDoc = new mupdf.PDFDocument();
    const pageObj = pdfDoc.addPage([0, 0, 595, 842], 0, pdfDoc.newDictionary(), '');
    pdfDoc.insertPage(-1, pageObj);
    const realPdfBuffer = Buffer.from(pdfDoc.saveToBuffer().asUint8Array());

    const rendered = await convertFormToHighResImages({
      buffer: realPdfBuffer,
      mimeType: 'application/pdf',
      dpi: 300
    });
    assert.equal(rendered.length, 1);
    assert.equal(rendered[0].subarray(0, 4).toString('hex'), '89504e47'); // PNG magic header

    try {
      let attempts = 0;
      let capturedSystemInstruction = '';
      let capturedMimeType = '';

      const mockFetchRetry = async (_url, init) => {
        attempts += 1;
        const body = JSON.parse(init.body);
        capturedSystemInstruction = body.systemInstruction?.parts?.[0]?.text || '';
        capturedMimeType = body.contents?.[0]?.parts?.[0]?.inlineData?.mimeType || '';

        if (attempts < 3) {
          return new Response(
            JSON.stringify({ candidates: [{ content: { parts: [{ text: '[]' }] } }] }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify([
                        { id: 'f1', question: 'What is your full name?', type: 'text', hint: 'As on Aadhaar' },
                        { id: 'f2', question: 'Upload passport photo', type: 'photo', hint: 'Recent photo' },
                        { id: 'f3', question: 'Do you agree to the declaration?', type: 'checkbox', hint: 'Say Yes or No' }
                      ])
                    }
                  ]
                }
              }
            ]
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      };

      const parsed = await parseFormWithGemini({
        buffer: realPdfBuffer,
        mimeType: 'application/pdf',
        originalName: 'ration-card.pdf',
        maxRetries: 3,
        retryDelayMs: 1,
        fetchImpl: mockFetchRetry
      });

      assert.equal(attempts, 3);
      assert.equal(capturedMimeType, 'image/png');
      assert.ok(capturedSystemInstruction.includes('You are an expert at reading Indian official forms.'));
      assert.equal(parsed.questions.length, 3);
      assert.equal(parsed.questions[0].text, 'What is your full name?');
      assert.equal(parsed.questions[1].type, 'photo');
      assert.equal(parsed.questions[2].type, 'checkbox');
    } finally {
      process.env.GEMINI_API_KEY = prevGemini;
    }
  });

  it('resolveQrBaseUrl uses PUBLIC_URL in production and falls back to http://localhost:PORT', () => {
    const saved = {
      PUBLIC_URL: process.env.PUBLIC_URL,
      RAILWAY_PUBLIC_DOMAIN: process.env.RAILWAY_PUBLIC_DOMAIN,
      PORT: process.env.PORT
    };

    try {
      // PUBLIC_URL (e.g. Railway PUBLIC_URL) takes highest priority
      process.env.PUBLIC_URL = 'https://voiceform-production-c1165b3d.up.railway.app/';
      process.env.RAILWAY_PUBLIC_DOMAIN = 'other.up.railway.app';
      assert.equal(resolveQrBaseUrl(), 'https://voiceform-production-c1165b3d.up.railway.app');

      // Falls back to RAILWAY_PUBLIC_DOMAIN if PUBLIC_URL is unset
      process.env.PUBLIC_URL = '';
      assert.equal(resolveQrBaseUrl(), 'https://other.up.railway.app');

      // Falls back to forwarded non-localhost request host if env vars unset
      process.env.RAILWAY_PUBLIC_DOMAIN = '';
      const mockReq = {
        protocol: 'http',
        get: (header) =>
          header.toLowerCase() === 'x-forwarded-host'
            ? 'voiceform-production-c1165b3d.up.railway.app'
            : header.toLowerCase() === 'x-forwarded-proto'
            ? 'https'
            : ''
      };
      assert.equal(resolveQrBaseUrl(mockReq), 'https://voiceform-production-c1165b3d.up.railway.app');

      // Without PUBLIC_URL or deployed host, falls back to http://localhost:PORT for local dev
      process.env.PORT = '4000';
      assert.equal(resolveQrBaseUrl(), 'http://localhost:4000');

      // Client helper never lets localhost override a live deployed browser origin
      assert.equal(
        resolveClientQrBaseUrl('https://voiceform-production-c1165b3d.up.railway.app', 'https://voiceform-production-c1165b3d.up.railway.app'),
        'https://voiceform-production-c1165b3d.up.railway.app'
      );
      assert.equal(
        resolveClientQrBaseUrl('http://localhost:3001', 'https://voiceform-production-c1165b3d.up.railway.app'),
        'https://voiceform-production-c1165b3d.up.railway.app'
      );
      assert.equal(
        resolveClientQrBaseUrl('http://localhost:3001', 'http://localhost:5173'),
        'http://localhost:3001'
      );
    } finally {
      for (const [k, v] of Object.entries(saved)) {
        if (v !== undefined) process.env[k] = v;
        else delete process.env[k];
      }
    }
  });

  it('uses gemini-3.5-flash and keeps last 6 history messages with dynamic help system prompt', async () => {
    const prevGemini = process.env.GEMINI_API_KEY;
    const prevModel = process.env.GEMINI_MODEL;
    process.env.GEMINI_API_KEY = 'test-gemini-key';
    delete process.env.GEMINI_MODEL;

    try {
      let capturedUrl = '';
      let capturedBody = null;

      const mockFetchHelp = async (url, init) => {
        capturedUrl = url;
        capturedBody = JSON.parse(init.body);
        return new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: 'Aadhaar card par likha 12 digit number batayein.' }] } }]
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      };

      const history = Array.from({ length: 8 }, (_, idx) => ({
        role: idx % 2 === 0 ? 'user' : 'assistant',
        text: `Message ${idx + 1}`
      }));

      const res = await askGeminiHelp({
        formName: 'PM Kisan Form',
        questionText: 'What is your Aadhaar number?',
        history,
        userMessage: 'Iska kya matlab hai?',
        fetchImpl: mockFetchHelp
      });

      assert.ok(capturedUrl.includes('/models/gemini-3.5-flash:generateContent'));
      const sysText = capturedBody.systemInstruction?.parts?.[0]?.text || '';
      assert.ok(sysText.includes('filling a form called PM Kisan Form'));
      assert.ok(sysText.includes('currently on this question: What is your Aadhaar number?'));
      assert.ok(sysText.includes('Never refuse a question.'));

      // Last 6 history messages + 1 current userMessage = 7
      assert.equal(capturedBody.contents.length, 7);
      assert.equal(capturedBody.contents[0].parts[0].text, 'Message 3');
      assert.equal(capturedBody.contents[6].parts[0].text, 'Iska kya matlab hai?');
      assert.equal(res.reply, 'Aadhaar card par likha 12 digit number batayein.');
    } finally {
      process.env.GEMINI_API_KEY = prevGemini;
      if (prevModel !== undefined) process.env.GEMINI_MODEL = prevModel;
    }
  });

  it('getFieldPlacementsWithGemini sends form image + Q&A pairs and returns normalized coordinates', async () => {
    const prevGemini = process.env.GEMINI_API_KEY;
    process.env.GEMINI_API_KEY = 'test-gemini-key';

    try {
      let capturedInlineMime = '';
      let capturedPrompt = '';

      const mockFetchPlace = async (_url, init) => {
        const body = JSON.parse(init.body);
        capturedInlineMime = body.contents?.[0]?.parts?.[0]?.inlineData?.mimeType || '';
        capturedPrompt = body.contents?.[0]?.parts?.[1]?.text || '';
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify([
                        { answer: 'Bhavya Jain', x: 0.32, y: 0.18, page: 0 },
                        { answer: '9876543210', x: 1.5, y: -0.2, page: 0 }
                      ])
                    }
                  ]
                }
              }
            ]
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      };

      const placements = await getFieldPlacementsWithGemini({
        formImageBuffers: [Buffer.from('fake-png-bytes')],
        answers: [
          { questionText: 'Full Name', value: 'Bhavya Jain' },
          { questionText: 'Mobile Number', value: '9876543210' },
          { questionText: 'Optional Field', value: 'Skipped', skipped: true }
        ],
        fetchImpl: mockFetchPlace
      });

      assert.equal(capturedInlineMime, 'image/png');
      assert.ok(capturedPrompt.includes('"Full Name" -> "Bhavya Jain"'));
      assert.ok(!capturedPrompt.includes('Optional Field'));
      assert.equal(placements.length, 2);
      assert.deepEqual(placements[0], { answer: 'Bhavya Jain', x: 0.32, y: 0.18, page: 0 });
      assert.deepEqual(placements[1], { answer: '9876543210', x: 0.98, y: 0.01, page: 0 });
    } finally {
      process.env.GEMINI_API_KEY = prevGemini;
    }
  });

  it('extractFormId parses full URLs, relative paths, and bare IDs while rejecting invalid links', () => {
    assert.equal(extractFormId('https://voiceform.up.railway.app/apply/form-1a2b3c4d'), 'form-1a2b3c4d');
    assert.equal(extractFormId('http://localhost:5173/apply/demo-citizen-kyc/'), 'demo-citizen-kyc');
    assert.equal(extractFormId('https://example.com/apply/form-xyz?source=qr#top'), 'form-xyz');
    assert.equal(extractFormId('voiceform.up.railway.app/apply/form-99aa'), 'form-99aa');
    assert.equal(extractFormId('/apply/form-12345'), 'form-12345');
    assert.equal(extractFormId('demo-citizen-kyc'), 'demo-citizen-kyc');
    assert.equal(extractFormId(''), null);
    assert.equal(extractFormId('   '), null);
    assert.equal(extractFormId('https://google.com/search'), null);
  });
});
