import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import ffmpegStatic from 'ffmpeg-static';

const execFileAsync = promisify(execFile);

const GROQ_WHISPER_URL = 'https://api.groq.com/openai/v1/audio/transcriptions';

const COMMON_SILENCE_HALLUCINATIONS = new Set([
  'thank you',
  'thank you.',
  'thanks for watching',
  'thanks for watching.',
  'subscribe',
  'you',
  '.',
  '...'
]);

const ONES_WORDS = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19
};

const TENS_WORDS = {
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90
};

const SCALE_WORDS = {
  hundred: 100,
  thousand: 1000,
  lakh: 100000,
  crore: 10000000
};

function replaceNumberWords(text) {
  const numberTokenRe =
    /\b(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|lakh|crore)(?:[\s-]+(?:and[\s-]+)?(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|lakh|crore))*\b/gi;

  return text.replace(numberTokenRe, (phrase) => {
    const words = phrase.toLowerCase().split(/[\s-]+/).filter((w) => w && w !== 'and');
    let total = 0;
    let current = 0;

    for (const word of words) {
      if (word in ONES_WORDS) {
        current += ONES_WORDS[word];
      } else if (word in TENS_WORDS) {
        current += TENS_WORDS[word];
      } else if (word === 'hundred') {
        current = (current || 1) * 100;
      } else if (word in SCALE_WORDS) {
        total += (current || 1) * SCALE_WORDS[word];
        current = 0;
      }
    }
    return String(total + current);
  });
}

/**
 * Converts spoken math operators and number words into standard notation.
 * Intended only when the form field type is "number" or "math".
 */
export function normalizeMathExpression(text = '') {
  let result = String(text || '').trim();
  if (!result) return result;

  result = replaceNumberWords(result);
  result = result
    .replace(/\s*\bsquared\b/gi, '²')
    .replace(/\bdivided by\b/gi, '÷')
    .replace(/\bmultiplied by\b/gi, '×')
    .replace(/\btimes\b/gi, '×')
    .replace(/\bplus\b/gi, '+')
    .replace(/\bminus\b/gi, '-')
    .replace(/\bequals\b/gi, '=');

  return result.replace(/\s{2,}/g, ' ').trim();
}

const DEVANAGARI_DIGITS = {
  '०': '0', '१': '1', '२': '2', '३': '3', '४': '4',
  '५': '5', '६': '6', '७': '7', '८': '8', '९': '9'
};

function toAsciiDigits(text) {
  return String(text || '').replace(/[०-९]/g, (ch) => DEVANAGARI_DIGITS[ch] || ch);
}

const PHONE_DIGIT_WORDS = {
  zero: '0', oh: '0', o: '0', 'शून्य': '0', 'सिफर': '0',
  one: '1', 'एक': '1',
  two: '2', 'दो': '2',
  three: '3', 'तीन': '3',
  four: '4', 'चार': '4',
  five: '5', 'पांच': '5', 'पाँच': '5',
  six: '6', 'छह': '6', 'छः': '6', 'छे': '6',
  seven: '7', 'सात': '7',
  eight: '8', 'आठ': '8',
  nine: '9', 'नौ': '9'
};

/**
 * Normalizes dictated phone numbers: strips commas/spaces/dashes between digits
 * and converts spoken digit words (including "double X" / "triple X") to digits.
 */
export function normalizePhoneNumber(text = '') {
  let result = toAsciiDigits(String(text || '').trim());
  if (!result) return result;

  const hasLeadingPlus = result.startsWith('+');

  // Handle "double 9" / "double nine" and "triple 0" / "triple zero"
  result = result.replace(/\b(double|triple)\s+([a-z\u0900-\u097f0-9]+)\b/gi, (match, mult, token) => {
    const key = token.toLowerCase();
    const digit = /^\d$/.test(token) ? token : PHONE_DIGIT_WORDS[key];
    if (!digit) return match;
    return digit.repeat(mult.toLowerCase() === 'triple' ? 3 : 2);
  });

  // Replace standalone digit words
  result = result
    .split(/[\s,.\-/()]+/)
    .map((part) => {
      const lower = part.toLowerCase();
      if (lower in PHONE_DIGIT_WORDS) return PHONE_DIGIT_WORDS[lower];
      return part;
    })
    .join('');

  const digitsOnly = result.replace(/\D/g, '');
  if (!digitsOnly) return String(text || '').trim();
  return hasLeadingPlus ? `+${digitsOnly}` : digitsOnly;
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

const MONTH_LOOKUP = {
  jan: 1, january: 1, 'जन': 1, 'जनवरी': 1,
  feb: 2, february: 2, febuary: 2, 'फेब': 2, 'फरवरी': 2, 'फ़रवरी': 2,
  mar: 3, march: 3, 'मार्च': 3,
  apr: 4, april: 4, 'अप्रैल': 4, 'अप्रिल': 4,
  may: 5, 'मई': 5,
  jun: 6, june: 6, 'जून': 6,
  jul: 7, july: 7, 'जुलाई': 7,
  aug: 8, august: 8, 'अगस्त': 8,
  sep: 9, sept: 9, september: 9, 'सितंबर': 9, 'सितम्बर': 9,
  oct: 10, october: 10, 'अक्टूबर': 10, 'अक्तूबर': 10,
  nov: 11, november: 11, 'नवंबर': 11, 'नवम्बर': 11,
  dec: 12, december: 12, 'दिसंबर': 12, 'दिसम्बर': 12
};

function expandYear(rawYear) {
  const n = Number(rawYear);
  if (!Number.isFinite(n)) return String(rawYear);
  if (String(rawYear).length === 2) {
    return String(n <= 29 ? 2000 + n : 1900 + n);
  }
  return String(n);
}

const SKIP_PHRASES = new Set([
  'skip', 'skip it', 'skip this', 'skip this question',
  'next', 'next question', 'go next',
  'स्किप', 'अगला', 'अगला सवाल', 'छोड़ दो', 'छोड़ो'
]);

function isSkipCommand(text = '') {
  const cleaned = String(text || '').toLowerCase().replace(/[?.!,।]+$/g, '').trim();
  return SKIP_PHRASES.has(cleaned);
}

const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

function isValidCalendarDate(day, monthIndex1Based, year) {
  const y = Number(year);
  if (!Number.isInteger(day) || !Number.isInteger(monthIndex1Based) || !Number.isInteger(y)) return false;
  if (monthIndex1Based < 1 || monthIndex1Based > 12) return false;
  if (y < 1900 || y > 2100) return false;
  return day >= 1 && day <= DAYS_IN_MONTH[monthIndex1Based - 1];
}

export function isValidNormalizedDate(text = '') {
  const m = String(text || '').trim().match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/);
  if (!m) return false;
  const monthIdx = MONTH_NAMES.findIndex((name) => name.toLowerCase() === m[2].toLowerCase()) + 1;
  return isValidCalendarDate(Number(m[1]), monthIdx, Number(m[3]));
}

/**
 * Normalizes dictated dates into consistent "DD Month YYYY" format (e.g. "15 January 1998")
 * with full English month names.
 */
export function normalizeDateExpression(text = '') {
  let result = toAsciiDigits(String(text || '').trim());
  if (!result) return result;

  const lower = result.toLowerCase().replace(/[.,!?।]+$/g, '').trim();
  if (lower === 'today' || lower === "today's date" || lower === 'आज' || lower === 'आज की तारीख') {
    const now = new Date();
    return `${now.getDate()} ${MONTH_NAMES[now.getMonth()]} ${now.getFullYear()}`;
  }

  // Convert spoken 4-digit years like "nineteen ninety eight" or "twenty twenty four"
  result = result.replace(
    /\b(nineteen|twenty)\s+((?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[\s-]+(?:one|two|three|four|five|six|seven|eight|nine))?|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|oh[\s-]+(?:one|two|three|four|five|six|seven|eight|nine))\b/gi,
    (_m, century, rest) => {
      const c = century.toLowerCase() === 'nineteen' ? '19' : '20';
      const cleanedRest = rest.toLowerCase().replace(/\boh[\s-]+/, 'zero ');
      const num = Number(replaceNumberWords(cleanedRest));
      if (Number.isFinite(num) && num >= 0 && num <= 99) {
        return `${c}${String(num).padStart(2, '0')}`;
      }
      return `${c} ${rest}`;
    }
  );

  // Convert remaining spoken number words (days 1-31, years like "two thousand five")
  result = replaceNumberWords(result);

  // Remove ordinal suffixes (1st, 2nd, 3rd, 15th -> 15), filler words, commas, trailing dots
  result = result
    .replace(/\b(\d{1,2})(?:st|nd|rd|th)\b/gi, '$1')
    .replace(/\b(?:the|of|on|in)\b/gi, ' ')
    .replace(/तारीख/g, ' ')
    .replace(/,/g, ' ')
    .replace(/\.+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  // Replace any recognized month token (abbr or Hindi) with full English month name
  const tokens = result.split(/\s+/).map((tok) => {
    const clean = tok.replace(/\.+$/, '').toLowerCase();
    if (clean in MONTH_LOOKUP) {
      return MONTH_NAMES[MONTH_LOOKUP[clean] - 1];
    }
    return tok;
  });
  result = tokens.join(' ');

  // Pattern 1: DD Month YYYY (or YY)
  let m = result.match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{2,4})$/);
  if (m && m[2].toLowerCase() in MONTH_LOOKUP) {
    const day = Number(m[1]);
    const month = MONTH_LOOKUP[m[2].toLowerCase()];
    const year = expandYear(m[3]);
    if (isValidCalendarDate(day, month, Number(year))) {
      return `${day} ${MONTH_NAMES[month - 1]} ${year}`;
    }
  }

  // Pattern 2: Month DD YYYY (or YY)
  m = result.match(/^([A-Za-z]+)\s+(\d{1,2})\s+(\d{2,4})$/);
  if (m && m[1].toLowerCase() in MONTH_LOOKUP) {
    const day = Number(m[2]);
    const month = MONTH_LOOKUP[m[1].toLowerCase()];
    const year = expandYear(m[3]);
    if (isValidCalendarDate(day, month, Number(year))) {
      return `${day} ${MONTH_NAMES[month - 1]} ${year}`;
    }
  }

  // Pattern 3: Numeric DD/MM/YYYY, DD-MM-YYYY, DD.MM.YYYY, or DD MM YYYY (Indian order)
  m = result.match(/^(\d{1,2})[\/\-. ](\d{1,2})[\/\-. ](\d{2,4})$/);
  if (m) {
    const day = Number(m[1]);
    const month = Number(m[2]);
    const year = expandYear(m[3]);
    if (isValidCalendarDate(day, month, Number(year))) {
      return `${day} ${MONTH_NAMES[month - 1]} ${year}`;
    }
  }

  return result;
}

/**
 * Returns true only if every character in `text` belongs to Latin (English) or Devanagari (Hindi)
 * Unicode ranges (plus standard ASCII digits/punctuation, general punctuation, and ₹).
 */
export function isHindiOrEnglishOnly(text = '') {
  const trimmed = String(text).trim();
  if (!trimmed) return true;

  for (const ch of trimmed) {
    const code = ch.codePointAt(0);
    const isAscii = code >= 0x0000 && code <= 0x007f;
    const isLatinExtended = code >= 0x00c0 && code <= 0x024f;
    const isDevanagari = (code >= 0x0900 && code <= 0x097f) || (code >= 0xa8e0 && code <= 0xa8ff);
    const isGeneralPunctuation = code >= 0x2000 && code <= 0x206f;
    const isRupee = code === 0x20b9;
    const isSuperscriptTwo = code === 0x00b2;
    const isMathSign = code === 0x00d7 || code === 0x00f7; // × and ÷

    if (
      !isAscii &&
      !isLatinExtended &&
      !isDevanagari &&
      !isGeneralPunctuation &&
      !isRupee &&
      !isSuperscriptTwo &&
      !isMathSign
    ) {
      return false;
    }
  }
  return true;
}

export async function convertWebmToWav(buffer) {
  const ffmpegBin = ffmpegStatic || 'ffmpeg';
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'voiceform-ffmpeg-'));
  const inputPath = path.join(tempDir, 'audio.webm');
  const outputPath = path.join(tempDir, 'audio.wav');

  try {
    await fs.writeFile(inputPath, buffer);
    await execFileAsync(ffmpegBin, [
      '-y',
      '-i',
      inputPath,
      '-ar',
      '16000',
      '-ac',
      '1',
      '-f',
      'wav',
      outputPath
    ]);
    return await fs.readFile(outputPath);
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true }).catch(() => {});
  }
}

const GROQ_WHISPER_PROMPT =
  'Hindi English Hinglish Indian names: Mohak Nitesh Bhavya Mohit Rahul Priya Anjali Vikram Ravi Kumar Singh Sharma Verma Gupta Jain Patel Agarwal Aarav Arjun Pooja Deepak Suresh Ramesh Mahesh Dinesh Mukesh Rakesh Yogesh Lokesh Ganesh Suresh Naresh Rajesh Vikas Nikhil Ankur Ankit Abhishek Aman Arun Amit Ajay Vijay Sanjay Ajit Sumit Rohit Mohit Lalit Kapil Sachin Gaurav Pranav Pranay Tanveer Shubham Himanshu Harshit Kartik Varun Tarun Karan Aryan Ishaan Dhruv Yash Akash Aakash Prakash Ramesh Suresh cities: Delhi Mumbai Chennai Kolkata Bangalore Hyderabad Pune Jaipur Lucknow Kanpur Nagpur Indore Bhopal Patna Gwalior Una Shimla Chandigarh Dehradun Noida Gurugram dates numbers addresses';
const GROQ_DATE_PROMPT =
  '15 January 1998, 29 November 2026, 01/02/2025, January February March April May June July August September October November December';
const GROQ_PHONE_PROMPT = '9876543210, 0 1 2 3 4 5 6 7 8 9';

function getPromptForFieldType(fieldType) {
  if (fieldType === 'date') return GROQ_DATE_PROMPT;
  if (fieldType === 'phone') return GROQ_PHONE_PROMPT;
  return GROQ_WHISPER_PROMPT;
}

async function sendToGroq({ apiKey, buffer, filename, contentType, fieldType = 'text', fetchImpl = fetch }) {
  const formData = new FormData();
  const blob = new Blob([buffer], { type: contentType });
  formData.append('file', blob, filename);
  formData.append('model', 'whisper-large-v3');
  // language: null (auto-detect Hindi/English/Hinglish)
  formData.append('prompt', getPromptForFieldType(fieldType));
  formData.append('response_format', 'json');
  formData.append('temperature', '0');

  return fetchImpl(GROQ_WHISPER_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`
    },
    body: formData
  });
}

export async function transcribeWithGroq({ buffer, fieldType = 'text', fetchImpl = fetch } = {}) {
  const apiKey = (process.env.GROQ_API_KEY || '').trim();
  if (!apiKey) {
    const err = new Error('GROQ_API_KEY is not configured. Add it to your .env file to enable voice transcription.');
    err.statusCode = 503;
    throw err;
  }

  if (!buffer || buffer.length < 256) {
    return { text: '', language: null, isSilence: true };
  }

  const startedAt = Date.now();
  let response = await sendToGroq({
    apiKey,
    buffer,
    filename: 'audio.webm',
    contentType: 'audio/webm',
    fieldType,
    fetchImpl
  });

  if (!response.ok && [400, 415, 422].includes(response.status)) {
    try {
      const wavBuffer = await convertWebmToWav(buffer);
      response = await sendToGroq({
        apiKey,
        buffer: wavBuffer,
        filename: 'audio.wav',
        contentType: 'audio/wav',
        fieldType,
        fetchImpl
      });
    } catch {
      // Keep original Groq error response if ffmpeg conversion fails
    }
  }

  const elapsedMs = Date.now() - startedAt;
  console.log(`[Whisper] Groq transcription responded in ${elapsedMs}ms (status ${response.status})`);

  if (!response.ok) {
    const errText = await response.text();
    const err = new Error(`Groq Whisper transcription failed (${response.status}): ${errText}`);
    err.statusCode = response.status === 401 ? 401 : 502;
    throw err;
  }

  const data = await response.json();
  const segments = Array.isArray(data.segments) ? data.segments : [];

  const speechSegments = segments.filter((seg) => {
    const noSpeech = typeof seg.no_speech_prob === 'number' ? seg.no_speech_prob : 0;
    return noSpeech < 0.78;
  });

  let text = speechSegments.length > 0
    ? speechSegments.map((s) => s.text || '').join(' ').trim()
    : (data.text || '').trim();

  if (segments.length > 0 && speechSegments.length === 0) {
    text = '';
  }

  if (COMMON_SILENCE_HALLUCINATIONS.has(text.toLowerCase())) {
    text = '';
  }

  if (text && !isHindiOrEnglishOnly(text)) {
    const err = new Error('Please speak in Hindi or English only.');
    err.statusCode = 422;
    err.invalidLanguage = true;
    throw err;
  }

  if (text && !isSkipCommand(text)) {
    if (fieldType === 'number' || fieldType === 'math') {
      text = normalizeMathExpression(text);
    } else if (fieldType === 'phone') {
      text = normalizePhoneNumber(text);
      const digitCount = text.replace(/\D/g, '').length;
      if (digitCount === 0) {
        const err = new Error('Please speak a valid 10-digit mobile number.');
        err.statusCode = 422;
        err.invalidInput = true;
        throw err;
      }
      if (digitCount > 10) {
        const err = new Error(
          `Mobile number has ${digitCount} digits. Indian mobile numbers must be exactly 10 digits — please redo.`
        );
        err.statusCode = 422;
        err.invalidInput = true;
        throw err;
      }
      if (digitCount < 10) {
        const err = new Error(
          `Mobile number has only ${digitCount} digits. Please speak all 10 digits clearly.`
        );
        err.statusCode = 422;
        err.invalidInput = true;
        throw err;
      }
    } else if (fieldType === 'date') {
      text = normalizeDateExpression(text);
      if (!isValidNormalizedDate(text)) {
        const err = new Error('Please speak a valid date (e.g. 15 January 1998 or 15/01/1998).');
        err.statusCode = 422;
        err.invalidInput = true;
        throw err;
      }
    }
  }

  return {
    text,
    language: data.language || null,
    isSilence: text.length === 0
  };
}
