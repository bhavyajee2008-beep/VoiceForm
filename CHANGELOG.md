# Changelog

All notable changes to **VoiceForm** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2026-11-29

### Added
- **Institution Admin Portal:** Env-configurable login (`/login`), Quick Demo Login, PDF/image form upload, 300 DPI PDF-to-PNG rendering (`mupdf` + `sharp`), and multimodal **Gemini (`gemini-3.5-flash`)** form field extraction with automatic retries.
- **QR Code Generation & Dashboard:** Unique `/apply/:formId` QR codes (`qrcode.react`) with copy-link and PNG export, plus an admin form/submission manager (`/admin`, `/admin/forms/:formId`).
- **Voice-First Mobile Interview (`/apply/:formId`):** One-question-per-screen flow with browser Text-to-Speech (`hi-IN` / `en-IN`), segmented **Wispr Flow** (default auto-focused input) and **Built-in Mic** (`128 kbps` Opus → Groq Whisper `whisper-large-v3`) input modes persisted in `localStorage`.
- **Indian-Context Voice Post-Processing:** Simultaneous Hindi/English/Hinglish script check, strict 10-digit Indian mobile number validation, `DD Month YYYY` date normalization, spoken math conversion, voice `"skip"` detection, `Previous`/`Skip`, inline text editing, and file upload support.
- **Bilingual Gemini Help Drawer (`Help / मदद`):** Slide-up contextual chat assistant preloaded with form & question context and 6-message conversation memory.
- **Filled Original Form PDF Output (`jsPDF`):** Coordinate-based overlay using Gemini `(x, y)` field placements onto original uploaded form images, Devanagari canvas rendering, celebration confetti screen, Web Share API support, and auto-delivery to the institution dashboard.
- **Editorial Design System:** Warm cream (`#FFFFEB`), EB Garamond + Figtree typography, pill CTAs, and responsive mobile-first layouts.
- **Production & Railway Ready:** Plain HTTP Express server serving `client/dist`, `railway.json` Nixpacks config, and automated server test suite (`npm test`).
