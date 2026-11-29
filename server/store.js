import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DB_PATH = path.join(__dirname, 'data', 'db.json');

let dbPath = DEFAULT_DB_PATH;
let writeChain = Promise.resolve();

const SAMPLE_FORMS = [
  {
    id: 'demo-citizen-kyc',
    title: 'Citizen Welfare & KYC Form',
    description: 'Sample bilingual-ready form for citizen identity, contact, and document verification.',
    sourceFileName: 'sample-citizen-kyc.pdf',
    createdAt: new Date().toISOString(),
    questions: [
      {
        id: 'q1',
        order: 1,
        text: 'What is your full name as written on your Aadhaar card?',
        type: 'text',
        required: true,
        hint: 'Speak your first, middle, and last name clearly.'
      },
      {
        id: 'q2',
        order: 2,
        text: 'What is your date of birth?',
        type: 'date',
        required: true,
        hint: 'For example: 15 August 1995.'
      },
      {
        id: 'q3',
        order: 3,
        text: 'What is your 10-digit mobile number?',
        type: 'phone',
        required: true,
        hint: 'Speak your active mobile number digit by digit.'
      },
      {
        id: 'q4',
        order: 4,
        text: 'What is your complete residential address including PIN code?',
        type: 'text',
        required: true,
        hint: 'Mention house number, street or village, city, state, and 6-digit PIN code.'
      },
      {
        id: 'q5',
        order: 5,
        text: 'Please upload a photo of your Aadhaar card or passport-size photograph.',
        type: 'photo',
        required: true,
        hint: 'Take a clear photo or choose an image/PDF from your phone.'
      }
    ]
  }
];

function createInitialData() {
  return {
    forms: structuredClone(SAMPLE_FORMS),
    submissions: []
  };
}

export async function initStore(customPath) {
  dbPath = customPath || DEFAULT_DB_PATH;
  await fs.mkdir(path.dirname(dbPath), { recursive: true });
  try {
    await fs.access(dbPath);
  } catch {
    await fs.writeFile(dbPath, JSON.stringify(createInitialData(), null, 2), 'utf8');
  }
}

async function readDb() {
  try {
    const raw = await fs.readFile(dbPath, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      forms: Array.isArray(parsed.forms) ? parsed.forms : [],
      submissions: Array.isArray(parsed.submissions) ? parsed.submissions : []
    };
  } catch {
    const initial = createInitialData();
    await writeDb(initial);
    return initial;
  }
}

function writeDb(data) {
  const payload = JSON.stringify(data, null, 2);
  writeChain = writeChain.then(async () => {
    const tmpPath = `${dbPath}.${crypto.randomUUID()}.tmp`;
    await fs.writeFile(tmpPath, payload, 'utf8');
    await fs.rename(tmpPath, dbPath);
  });
  return writeChain;
}

export async function listForms() {
  const db = await readDb();
  const counts = new Map();
  for (const sub of db.submissions) {
    counts.set(sub.formId, (counts.get(sub.formId) || 0) + 1);
  }
  return db.forms
    .map((form) => ({
      ...form,
      submissionCount: counts.get(form.id) || 0
    }))
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

export async function getForm(id) {
  const db = await readDb();
  return db.forms.find((f) => f.id === id) || null;
}

export async function createForm({
  title,
  description = '',
  sourceFileName = '',
  sourceImageUrl = '',
  sourceImageUrls = [],
  questions
}) {
  const db = await readDb();
  const id = `form-${crypto.randomBytes(4).toString('hex')}`;
  const normalizedQuestions = (questions || []).map((q, index) => ({
    id: q.id || `q${index + 1}`,
    order: index + 1,
    text: String(q.text || '').trim(),
    type: ['text', 'number', 'phone', 'date', 'photo', 'document', 'checkbox'].includes(q.type) ? q.type : 'text',
    required: q.required !== false,
    hint: String(q.hint || '').trim()
  })).filter((q) => q.text.length > 0);

  const normalizedImageUrls = Array.isArray(sourceImageUrls)
    ? sourceImageUrls.map((u) => String(u || '').trim()).filter(Boolean)
    : [];
  const primaryImageUrl = String(sourceImageUrl || normalizedImageUrls[0] || '').trim();

  const newForm = {
    id,
    title: String(title || 'Untitled Form').trim(),
    description: String(description || '').trim(),
    sourceFileName: String(sourceFileName || '').trim(),
    sourceImageUrl: primaryImageUrl,
    sourceImageUrls: normalizedImageUrls.length > 0 ? normalizedImageUrls : primaryImageUrl ? [primaryImageUrl] : [],
    createdAt: new Date().toISOString(),
    questions: normalizedQuestions
  };

  db.forms.unshift(newForm);
  await writeDb(db);
  return { ...newForm, submissionCount: 0 };
}

export async function updateForm(id, patch) {
  const db = await readDb();
  const idx = db.forms.findIndex((f) => f.id === id);
  if (idx === -1) return null;

  const existing = db.forms[idx];
  const updatedQuestions = Array.isArray(patch.questions)
    ? patch.questions
        .map((q, index) => ({
          id: q.id || `q${index + 1}`,
          order: index + 1,
          text: String(q.text || '').trim(),
          type: ['text', 'number', 'phone', 'date', 'photo', 'document', 'checkbox'].includes(q.type) ? q.type : 'text',
          required: q.required !== false,
          hint: String(q.hint || '').trim()
        }))
        .filter((q) => q.text.length > 0)
    : existing.questions;

  const updated = {
    ...existing,
    title: patch.title !== undefined ? String(patch.title).trim() : existing.title,
    description: patch.description !== undefined ? String(patch.description).trim() : existing.description,
    questions: updatedQuestions,
    updatedAt: new Date().toISOString()
  };

  db.forms[idx] = updated;
  await writeDb(db);
  return updated;
}

export async function deleteForm(id) {
  const db = await readDb();
  const before = db.forms.length;
  db.forms = db.forms.filter((f) => f.id !== id);
  if (db.forms.length === before) return false;
  db.submissions = db.submissions.filter((s) => s.formId !== id);
  await writeDb(db);
  return true;
}

export async function listSubmissions(formId = null) {
  const db = await readDb();
  const items = formId
    ? db.submissions.filter((s) => s.formId === formId)
    : db.submissions;
  return [...items].sort((a, b) => new Date(b.submittedAt) - new Date(a.submittedAt));
}

export async function createSubmission({ formId, answers, placements = [] }) {
  const db = await readDb();
  const form = db.forms.find((f) => f.id === formId);
  if (!form) return null;

  const submission = {
    id: `sub-${crypto.randomBytes(5).toString('hex')}`,
    formId,
    formTitle: form.title,
    submittedAt: new Date().toISOString(),
    answers: Array.isArray(answers) ? answers : [],
    placements: Array.isArray(placements) ? placements : []
  };

  db.submissions.unshift(submission);
  await writeDb(db);
  return submission;
}
