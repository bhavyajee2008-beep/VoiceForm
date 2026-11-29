# VoiceForm

A voice-first, mobile-first bilingual (Hindi + English) form-filling web app for Indian users.

## Features

### Institution (Admin)
- Configurable admin login (`/login`) via `.env` (`ADMIN_USERNAME`, `ADMIN_PASSWORD`) plus Quick Demo Login
- Upload PDF or image forms and extract every question in order via Google Gemini multimodal API
- Review, edit, reorder/add/remove extracted steps, then publish
- Unique QR code per form (copy link, download QR PNG, optional local Wi-Fi IP toggle for phone scanning)
- Dashboard listing all uploaded forms and viewing submitted applicant responses + PDF export

### Applicant (Voice Interview)
- Mobile-first single-question screen opened via QR link (`/apply/:formId`)
- Question read aloud via browser Text-to-Speech (`SpeechSynthesis`) on load
- **Tap to Answer** records audio and streams chunks to **Groq Whisper (`whisper-large-v3`)** for live Hindi + English transcription (no language selector needed)
- **Confirm** (saves & advances) and **Redo** (clears & re-records) buttons — nothing submits without explicit Confirm
- 10-second silence detection showing `"We didn't catch that. Tap to try again."`
- Photo / document questions automatically show an **Upload** button instead of the mic
- Progress bar (`Question X of Y`)
- Floating **Gemini Help** button on every question screen: pauses recording, opens bilingual Hindi/English help panel preloaded with current form name & question, and on close re-reads the question via TTS and restarts recording
- Completion celebration animation, **Download PDF** (`jsPDF` with Devanagari + image support), **Share** button, and automatic delivery to the institution dashboard

## Setup

1. Copy `.env.example` to `.env` and fill in your API keys:
   - `GROQ_API_KEY` (Groq Whisper `whisper-large-v3`)
   - `GEMINI_API_KEY` (Google Gemini API)
2. Install dependencies:
   ```bash
   npm install
   npm --prefix client install
   ```
3. Run development servers (API on `:3001`, Vite React on `:5173`):
   ```bash
   npm run dev
   ```
4. Build for production & run single server:
   ```bash
   npm run build
   npm start
   ```
5. Run backend tests:
   ```bash
   npm test
   ```
