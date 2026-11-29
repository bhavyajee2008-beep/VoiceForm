# 🎙️ VoiceForm

> **Don't type. Just speak.** — A voice-first, mobile-first bilingual (Hindi & English) form-filling web app for Indian citizens and institutions.

[![License: MIT](https://img.shields.io/badge/License-MIT-1B4332.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-20%2B-1A1A1A.svg)](https://nodejs.org/)
[![React](https://img.shields.io/badge/React-19-1A1A1A.svg)](https://react.dev/)

Official paper and PDF forms in India are often dense, English-heavy, and tedious to fill out on mobile screens. **VoiceForm** turns any uploaded PDF or scanned image form into a calm, guided **Hindi & English voice interview** accessible via a single QR code scan or institution link — and compiles the applicant's confirmed answers into a clean, downloadable PDF summary with automatic delivery to the institution dashboard.

---

## ✨ Features

### 🏛️ Institution Portal (Admin)
- **Smart Form Upload & OCR:** Upload any PDF or scanned image (`PNG`, `JPG`, `WEBP`). PDFs are rendered at **300 DPI** (`mupdf` + `sharp`) and parsed by **Google Gemini (`gemini-3.5-flash`)** to extract every fillable question in exact order (`text`, `number`, `phone`, `date`, `checkbox`, `photo`, `document`).
- **Interactive Draft Editor:** Review, edit, reorder, add, or remove extracted questions and hints before publishing, or create a form manually.
- **Unique QR Code Generation:** Every published form gets a unique `/apply/:formId` QR code with one-click link copying and PNG download.
- **Submissions Dashboard:** View applicant responses in real time and download structured submission PDFs straight from the dashboard.

### 📱 Applicant Experience (Voice Interview)
- **QR & Link-to-Interview Flow:** Applicants scan the QR code or paste an institution link on `/apply` in any mobile browser — no app install required.
- **One Question Per Screen:** Warm editorial UI with large typography, thin progress bar (`Question X of Y`), and automatic question read-aloud via browser Text-to-Speech (`hi-IN` / `en-IN`).
- **Dual Voice Input Modes (persisted in `localStorage`):**
  - **Wispr Flow Mode (Default):** Captures system-wide Wispr Flow dictation seamlessly with a **`Confirm →`** button and an explicit `"Type manually"` option (suppressing mobile soft-keyboard auto-popups).
  - **Built-in Mic Mode:** Tap-to-record `128 kbps` Opus recording (`MediaRecorder`) transcribed by **Groq Whisper (`whisper-large-v3`)**.
- **Simultaneous Hindi, English & Hinglish Support:** Script validation ensures clean Hindi (Devanagari) / English (Latin) output without requiring a language selector.
- **Indian-Context Normalization & Guards:**
  - Strict **10-digit Indian mobile number** validation and digit normalization.
  - Consistent **`DD Month YYYY`** date normalization (expanding abbreviations, Hindi months, spoken years, and numeric `DD/MM/YYYY`).
  - Spoken math & number normalization (`"twenty five"` → `"25"`, `"squared"` → `"²"`).
  - Voice **`skip`** detection (`"skip"`, `"next"`, `"स्किप"`, `"अगला"`).
- **Full Applicant Control:** **Confirm**, **Redo**, **Previous**, **Skip**, explicit manual typing, and camera/file **Upload** for photo and document questions.
- **Floating Gemini Help (`Help / मदद`):** Pauses TTS/recording, opens a slide-up bilingual chat drawer preloaded with the current form & question context, and supports multi-turn follow-ups in Hindi, English, or Hinglish.
- **Submission Summary PDF (`jsPDF`):** Confirmed answers (including Devanagari text rendering and uploaded photo thumbnails) are compiled into a downloadable A4 PDF summary with Web Share support and automatic delivery to the institution dashboard.

---

## 🛠️ Tech Stack

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **Frontend** | React 19, Vite 6, React Router 7 | Single-page mobile-first UI & institution dashboard |
| **Typography & UI** | EB Garamond, Figtree, Noto Sans Devanagari, Lucide Icons, Canvas Confetti | Editorial design system with full Hindi/Latin support |
| **QR Generation** | `qrcode.react` | Client-side QR rendering & PNG export |
| **PDF Output** | `jsPDF` + HTML5 Canvas | Submission summary PDF generation + Devanagari text rendering |
| **Backend** | Node.js, Express 4, Multer, CORS, Dotenv | REST API, file uploads, SPA hosting, HMAC admin sessions |
| **Document Imaging** | `mupdf`, `sharp`, `ffmpeg-static` | 300 DPI PDF-to-PNG rendering for OCR, image normalization, WebM→WAV fallback |
| **AI & Speech** | Google Gemini API (`gemini-3.5-flash`), Groq Whisper API (`whisper-large-v3`) | Form OCR/parsing, bilingual help assistant, voice STT |
| **Deployment** | Railway (`NIXPACKS`) | Production build & HTTPS hosting |

---

## 📁 Project Structure

```text
voiceform/
├── .github/
│   ├── ISSUE_TEMPLATE/
│   │   ├── bug_report.md
│   │   └── feature_request.md
│   └── pull_request_template.md
├── client/                         # React + Vite frontend
│   ├── index.html                  # Google Fonts (EB Garamond, Figtree, Noto Sans Devanagari)
│   ├── package.json
│   ├── vite.config.js
│   └── src/
│       ├── api/client.js           # Typed API client with auth & error handling
│       ├── components/
│       │   ├── CelebrationScreen.jsx
│       │   ├── GeminiHelpDrawer.jsx
│       │   ├── Navbar.jsx
│       │   └── QRCodeCard.jsx
│       ├── pages/
│       │   ├── ApplicantPage.jsx   # Voice interview screen (Wispr Flow + Built-in Mic)
│       │   ├── DashboardPage.jsx   # Institution form upload & management
│       │   ├── FormDetailPage.jsx  # Submissions viewer & PDF export
│       │   ├── FormLinkPage.jsx    # Institution link entry screen (/apply)
│       │   ├── LandingPage.jsx     # Editorial hero landing page
│       │   └── LoginPage.jsx       # Institution login
│       ├── utils/
│       │   ├── formLink.js         # Link & form ID parser helper
│       │   ├── pdf.js              # Submission summary PDF + Devanagari rendering
│       │   ├── qrUrl.js            # PUBLIC_URL / runtime origin QR resolver
│       │   └── tts.js              # Browser SpeechSynthesis wrapper (hi-IN / en-IN)
│       ├── App.jsx
│       ├── index.css               # Design tokens & responsive layout
│       └── main.jsx
├── server/                         # Express backend & AI integrations
│   ├── auth.js                     # HMAC-signed admin session tokens
│   ├── gemini.js                   # Form OCR parser & bilingual help assistant
│   ├── index.js                    # Express server, routes & static SPA hosting
│   ├── store.js                    # JSON datastore (seeded with demo KYC form)
│   ├── whisper.js                  # Groq Whisper STT, script lock, math/phone/date normalizers
│   └── test/
│       └── server.test.js          # Node built-in test suite
├── .env.example                    # Environment variable keys template
├── .gitignore
├── CHANGELOG.md
├── CONTRIBUTING.md
├── LICENSE
├── package.json
├── railway.json                    # Railway Nixpacks build & start configuration
├── README.md
└── SECURITY.md
```

---

## 🚀 Getting Started

### Prerequisites
- **Node.js** `20+` and **npm**
- A **Groq API key** ([console.groq.com](https://console.groq.com))
- A **Google Gemini API key** ([aistudio.google.com](https://aistudio.google.com))

### Installation & Local Development

1. **Clone the repository:**
   ```bash
   git clone https://github.com/bhavyajee2008-beep/VoiceForm.git
   cd VoiceForm
   ```

2. **Install root and client dependencies:**
   ```bash
   npm install
   npm --prefix client install
   ```

3. **Configure environment variables:**
   ```bash
   cp .env.example .env
   ```
   Open `.env` and fill in your API keys and credentials (see [Environment Variables](#-environment-variables) below).

4. **Start development servers** (Express API on `:3001` + Vite React on `:5173`):
   ```bash
   npm run dev
   ```

5. **Run production build locally:**
   ```bash
   npm run build
   npm start
   ```

6. **Run automated tests:**
   ```bash
   npm test
   ```

---

## 🔐 Environment Variables

Copy `.env.example` to `.env` and configure the following variables:

| Variable | Required | Description |
| :--- | :---: | :--- |
| `GROQ_API_KEY` | Yes | Groq API key used by `whisper-large-v3` speech-to-text |
| `GEMINI_API_KEY` | Yes | Google Gemini API key used for form OCR parsing and Help assistant |
| `GEMINI_MODEL` | No | Gemini model identifier (defaults in code to `gemini-3.5-flash`) |
| `ADMIN_USERNAME` | No | Institution admin login username (defaults in code to `admin`) |
| `ADMIN_PASSWORD` | No | Institution admin login password (defaults in code to `voiceform123`) |
| `SESSION_SECRET` | Yes (Prod) | Secret string used to sign HMAC admin session tokens |
| `PORT` | No | HTTP port for Express server (defaults to `3001`; injected automatically on Railway) |
| `PUBLIC_URL` | Yes (Prod) | Public HTTPS origin used in QR codes (e.g., `https://voiceform.up.railway.app`) |

---

## ☁️ Deployment (Railway)

VoiceForm includes a preconfigured [`railway.json`](railway.json) using the **NIXPACKS** builder:

1. Push this repository to GitHub and create a new project on [Railway](https://railway.app) connected to your repo.
2. Add your environment variables in the Railway **Variables** tab (`GROQ_API_KEY`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `SESSION_SECRET`, and `PUBLIC_URL` set to your Railway public `https://` URL).
3. Railway automatically builds the client (`npm run build`) and starts the production Express server (`npm start` with `NODE_ENV=production`) listening on `process.env.PORT`.

---

## 🤝 Contributing

Contributions, bug reports, and feature ideas are warmly welcome! Please read [CONTRIBUTING.md](CONTRIBUTING.md) before opening an issue or pull request.

---

## 📄 License

Distributed under the **MIT License**. See [LICENSE](LICENSE) for full details.

---

## 👤 Author

**Bhavya Jain**
- GitHub: [@bhavyajee2008-beep](https://github.com/bhavyajee2008-beep)
- Portfolio / Projects: [github.com/bhavyajee2008-beep](https://github.com/bhavyajee2008-beep)
- Email: [bhavyajee.2008@gmail.com](mailto:bhavyajee.2008@gmail.com)
