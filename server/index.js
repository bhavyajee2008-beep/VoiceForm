import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import multer from 'multer';

import {
  initStore,
  listForms,
  getForm,
  createForm,
  updateForm,
  deleteForm,
  listSubmissions,
  createSubmission
} from './store.js';
import {
  verifyCredentials,
  createToken,
  requireAdmin,
  getAdminCredentials
} from './auth.js';
import { parseFormWithGemini, askGeminiHelp, getFieldPlacementsWithGemini } from './gemini.js';
import { transcribeWithGroq } from './whisper.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOADS_DIR = path.join(__dirname, 'uploads');
const APPLICANT_UPLOADS_DIR = path.join(UPLOADS_DIR, 'applicant');
const FORM_TEMPLATES_DIR = path.join(UPLOADS_DIR, 'forms');
const CLIENT_DIST_DIR = path.resolve(__dirname, '..', 'client', 'dist');

fs.mkdirSync(APPLICANT_UPLOADS_DIR, { recursive: true });
fs.mkdirSync(FORM_TEMPLATES_DIR, { recursive: true });

function isLocalHostname(hostname = '') {
  const clean = String(hostname || '').trim().toLowerCase().split(':')[0];
  return !clean || clean === 'localhost' || clean === '127.0.0.1' || clean === '0.0.0.0';
}

export function resolveQrBaseUrl(req = null) {
  const port = Number(process.env.PORT) || 3001;

  // 1. Explicit PUBLIC_URL (e.g. Railway PUBLIC_URL=https://voiceform-production-c1165b3d.up.railway.app)
  const publicUrl = (process.env.PUBLIC_URL || '').trim();
  if (publicUrl) {
    if (/^https?:\/\//i.test(publicUrl)) return publicUrl.replace(/\/+$/, '');
    return `https://${publicUrl.replace(/\/+$/, '')}`;
  }

  // 2. Railway's automatically injected public domain, if present
  const railwayDomain = (process.env.RAILWAY_PUBLIC_DOMAIN || '').trim();
  if (railwayDomain && !isLocalHostname(railwayDomain)) {
    return /^https?:\/\//i.test(railwayDomain)
      ? railwayDomain.replace(/\/+$/, '')
      : `https://${railwayDomain.replace(/\/+$/, '')}`;
  }

  // 3. Incoming non-localhost request host (works automatically behind proxies)
  if (req && typeof req.get === 'function') {
    const forwardedHost = (req.get('x-forwarded-host') || req.get('host') || '').split(',')[0].trim();
    if (forwardedHost && !isLocalHostname(forwardedHost)) {
      const proto = (req.get('x-forwarded-proto') || req.protocol || 'https').split(',')[0].trim();
      return `${proto}://${forwardedHost}`.replace(/\/+$/, '');
    }
  }

  // 4. Local development fallback only
  return `http://localhost:${port}`;
}

const memoryUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 }
});

const applicantDiskStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, APPLICANT_UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').slice(0, 12) || '.bin';
    cb(null, `${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`);
  }
});

const applicantUpload = multer({
  storage: applicantDiskStorage,
  limits: { fileSize: 15 * 1024 * 1024 }
});

export async function createApp({ dbPath } = {}) {
  await initStore(dbPath);

  const app = express();
  app.set('trust proxy', 1);
  app.use(cors());
  app.use(express.json({ limit: '10mb' }));
  app.use('/uploads', express.static(UPLOADS_DIR));

  app.get('/api/health', (req, res) => {
    const qrBaseUrl = resolveQrBaseUrl(req);
    res.json({
      ok: true,
      hasGroqKey: Boolean((process.env.GROQ_API_KEY || '').trim()),
      hasGeminiKey: Boolean((process.env.GEMINI_API_KEY || '').trim()),
      publicBaseUrl: qrBaseUrl,
      qrBaseUrl
    });
  });

  // --- Institution Auth ---
  app.post('/api/auth/login', (req, res) => {
    const { username, password } = req.body || {};
    if (!verifyCredentials(username, password)) {
      return res.status(401).json({ error: 'Invalid username or password.' });
    }
    const token = createToken(username);
    res.json({ token, username });
  });

  app.post('/api/auth/demo-login', (_req, res) => {
    const { username } = getAdminCredentials();
    const token = createToken(username);
    res.json({ token, username });
  });

  app.get('/api/auth/me', requireAdmin, (req, res) => {
    res.json({ username: req.admin.sub, role: req.admin.role });
  });

  // --- Forms ---
  app.get('/api/forms', requireAdmin, async (req, res, next) => {
    try {
      const forms = await listForms();
      res.json({ forms, qrBaseUrl: resolveQrBaseUrl(req) });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/forms/:id', async (req, res, next) => {
    try {
      const form = await getForm(req.params.id);
      if (!form) {
        return res.status(404).json({ error: 'Form not found.' });
      }
      res.json({ form, qrBaseUrl: resolveQrBaseUrl(req) });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/forms/parse', requireAdmin, memoryUpload.single('file'), async (req, res, next) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: 'Please upload a PDF or image form file.' });
      }
      const allowed = [
        'application/pdf',
        'image/png',
        'image/jpeg',
        'image/jpg',
        'image/webp'
      ];
      if (!allowed.includes(req.file.mimetype)) {
        return res.status(400).json({ error: 'Only PDF, PNG, JPG, or WEBP files are supported.' });
      }

      const parsed = await parseFormWithGemini({
        buffer: req.file.buffer,
        mimeType: req.file.mimetype,
        originalName: req.file.originalname
      });

      const templateKey = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
      const sourceImageUrls = [];
      for (let i = 0; i < (parsed.pageImages || []).length; i++) {
        const filename = `${templateKey}-p${i + 1}.png`;
        await fs.promises.writeFile(path.join(FORM_TEMPLATES_DIR, filename), parsed.pageImages[i]);
        sourceImageUrls.push(`/uploads/forms/${filename}`);
      }

      const { pageImages: _omitBuffers, ...draftMeta } = parsed;
      res.json({
        draft: {
          ...draftMeta,
          sourceImageUrl: sourceImageUrls[0] || '',
          sourceImageUrls
        }
      });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/forms', requireAdmin, async (req, res, next) => {
    try {
      const { title, description, sourceFileName, sourceImageUrl, sourceImageUrls, questions } = req.body || {};
      if (!title || !Array.isArray(questions) || questions.length === 0) {
        return res.status(400).json({ error: 'Form title and at least one question are required.' });
      }
      const form = await createForm({
        title,
        description,
        sourceFileName,
        sourceImageUrl,
        sourceImageUrls,
        questions
      });
      const qrBaseUrl = resolveQrBaseUrl(req);
      const qrUrl = `${qrBaseUrl}/apply/${form.id}`;
      console.log(`[QR] Form created: "${title}" → ${qrUrl}`);
      res.status(201).json({ form, qrBaseUrl, qrUrl });
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/forms/:id', requireAdmin, async (req, res, next) => {
    try {
      const updated = await updateForm(req.params.id, req.body || {});
      if (!updated) {
        return res.status(404).json({ error: 'Form not found.' });
      }
      res.json({ form: updated });
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/forms/:id', requireAdmin, async (req, res, next) => {
    try {
      const deleted = await deleteForm(req.params.id);
      if (!deleted) {
        return res.status(404).json({ error: 'Form not found.' });
      }
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // --- Submissions & File Uploads ---
  app.get('/api/submissions', requireAdmin, async (_req, res, next) => {
    try {
      const submissions = await listSubmissions();
      res.json({ submissions });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/forms/:id/submissions', requireAdmin, async (req, res, next) => {
    try {
      const form = await getForm(req.params.id);
      if (!form) {
        return res.status(404).json({ error: 'Form not found.' });
      }
      const submissions = await listSubmissions(req.params.id);
      res.json({ form, submissions, qrBaseUrl: resolveQrBaseUrl(req) });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/forms/:id/upload', applicantUpload.single('file'), async (req, res, next) => {
    try {
      const form = await getForm(req.params.id);
      if (!form) {
        return res.status(404).json({ error: 'Form not found.' });
      }
      if (!req.file) {
        return res.status(400).json({ error: 'No file uploaded.' });
      }
      res.status(201).json({
        fileUrl: `/uploads/applicant/${req.file.filename}`,
        fileName: req.file.originalname,
        mimeType: req.file.mimetype,
        size: req.file.size
      });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/forms/:id/submissions', async (req, res, next) => {
    try {
      const { answers } = req.body || {};
      if (!Array.isArray(answers) || answers.length === 0) {
        return res.status(400).json({ error: 'At least one confirmed answer is required.' });
      }
      const form = await getForm(req.params.id);
      if (!form) {
        return res.status(404).json({ error: 'Form not found.' });
      }

      const imageUrls = Array.isArray(form.sourceImageUrls) && form.sourceImageUrls.length > 0
        ? form.sourceImageUrls
        : form.sourceImageUrl
        ? [form.sourceImageUrl]
        : [];

      let placements = [];
      if (imageUrls.length > 0) {
        try {
          const buffers = [];
          for (const relUrl of imageUrls) {
            const safeName = path.basename(relUrl);
            const fullPath = path.join(FORM_TEMPLATES_DIR, safeName);
            if (fs.existsSync(fullPath)) {
              buffers.push(await fs.promises.readFile(fullPath));
            }
          }
          if (buffers.length > 0) {
            placements = await getFieldPlacementsWithGemini({
              formImageBuffers: buffers,
              answers
            });
          }
        } catch (err) {
          console.warn(`[PDF] Gemini field placement skipped (${err?.message || err})`);
        }
      }

      const submission = await createSubmission({
        formId: req.params.id,
        answers,
        placements
      });
      res.status(201).json({ submission });
    } catch (err) {
      next(err);
    }
  });

  // --- Groq Whisper Speech-to-Text ---
  app.post('/api/transcribe', memoryUpload.single('audio'), async (req, res, next) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: 'Audio file is required.' });
      }
      const result = await transcribeWithGroq({
        buffer: req.file.buffer,
        fieldType: req.body?.fieldType || 'text'
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  // --- Gemini Help Assistant ---
  app.post('/api/help', async (req, res, next) => {
    try {
      const { formName, questionText, questionType, questionHint, history, userMessage } = req.body || {};
      if (!userMessage || !String(userMessage).trim()) {
        return res.status(400).json({ error: 'Please enter a question for the assistant.' });
      }
      const result = await askGeminiHelp({
        formName: formName || 'Application Form',
        questionText: questionText || '',
        questionType: questionType || 'text',
        questionHint: questionHint || '',
        history: Array.isArray(history) ? history : [],
        userMessage
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  // Serve built client in production (and on port 3001 for mobile LAN QR scans)
  if (fs.existsSync(CLIENT_DIST_DIR)) {
    app.use(express.static(CLIENT_DIST_DIR));

    // Explicit SPA routes for applicant link entry and QR-scanned applicant links
    app.get(['/apply', '/apply/:formId'], (_req, res) => {
      res.sendFile(path.join(CLIENT_DIST_DIR, 'index.html'));
    });

    // Catch-all SPA fallback for other client routes
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/uploads/')) {
        return next();
      }
      res.sendFile(path.join(CLIENT_DIST_DIR, 'index.html'));
    });
  }

  app.use((err, _req, res, _next) => {
    const status = err.statusCode || 500;
    const payload = {
      error: err.message || 'Internal server error'
    };
    if (err.invalidLanguage) {
      payload.invalidLanguage = true;
    }
    if (err.invalidInput) {
      payload.invalidInput = true;
    }
    res.status(status).json(payload);
  });

  return app;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const port = Number(process.env.PORT) || 3001;
  createApp().then((app) => {
    app.listen(port, '0.0.0.0', () => {
      const configuredPublicUrl = (process.env.PUBLIC_URL || '').trim();
      const qrBase = resolveQrBaseUrl();
      console.log(`\n  ✅ VoiceForm server running on port ${port} (${process.env.NODE_ENV || 'development'})`);
      if (configuredPublicUrl) {
        console.log(`  [QR] Using PUBLIC_URL: ${qrBase}\n`);
      } else {
        console.log(`  [QR] PUBLIC_URL not set — using fallback: ${qrBase}\n`);
      }
    });
  });
}
