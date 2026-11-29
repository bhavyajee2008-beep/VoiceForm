import { Link } from 'react-router-dom';
import { Mic, QrCode, FileText, Sparkles, ArrowRight } from 'lucide-react';
import Navbar from '../components/Navbar';

export default function LandingPage() {
  return (
    <div className="app-shell">
      <Navbar showAdminNav />
      <main className="container">
        <section className="hero-section">
          <span className="badge">Voice-first bilingual forms</span>

          <h1 className="hero-title">
            Don't type. <em>Just speak.</em>
          </h1>

          <p className="hero-subhead">
            Turn any official PDF or paper form into a guided Hindi &amp; English voice interview that fills out the final document automatically.
          </p>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', justifyContent: 'center' }}>
            <Link to="/login" className="btn btn-primary btn-xl">
              <span>Institution Login</span>
              <ArrowRight size={18} />
            </Link>
            <Link to="/apply/demo-citizen-kyc" className="btn btn-outline btn-xl">
              <Mic size={18} />
              <span>Fill a Form</span>
            </Link>
          </div>
        </section>

        <section className="grid-forms" style={{ marginTop: '24px' }}>
          <div className="card">
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px' }}>
              <span className="badge">01</span>
              <h3 style={{ margin: 0, fontSize: '1.15rem' }}>Upload any form</h3>
            </div>
            <p style={{ margin: 0, color: 'var(--color-ink-secondary)' }}>
              Upload a PDF or photo of any paper form. Gemini extracts each question in order and creates a shareable QR code.
            </p>
          </div>

          <div className="card" style={{ background: 'var(--color-dawn)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px' }}>
              <span className="badge">02</span>
              <h3 style={{ margin: 0, fontSize: '1.15rem' }}>Speak in Hindi or English</h3>
            </div>
            <p style={{ margin: 0, color: 'var(--color-ink-secondary)' }}>
              Applicants scan the QR code, hear each question aloud, speak with Wispr Flow or built-in mic, and confirm step by step.
            </p>
          </div>

          <div className="card" style={{ background: 'var(--color-lavender-soft)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px' }}>
              <span className="badge" style={{ background: 'var(--color-surface-white)' }}>03</span>
              <h3 style={{ margin: 0, fontSize: '1.15rem' }}>Instant bilingual help</h3>
            </div>
            <p style={{ margin: 0, color: 'var(--color-ink-secondary)' }}>
              Unsure what a field asks for? Tap Help / मदद on any question to ask Gemini in Hindi, English, or Hinglish.
            </p>
          </div>

          <div className="card">
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px' }}>
              <span className="badge">04</span>
              <h3 style={{ margin: 0, fontSize: '1.15rem' }}>Filled original PDF</h3>
            </div>
            <p style={{ margin: 0, color: 'var(--color-ink-secondary)' }}>
              Completed answers are typed directly onto the original form layout for download and instant delivery to the dashboard.
            </p>
          </div>
        </section>

        <div style={{ display: 'flex', justifyContent: 'center', gap: '28px', marginTop: '48px', color: 'var(--color-ink-muted)', fontSize: '0.88rem' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <FileText size={15} /> Original PDF Overlay
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <Sparkles size={15} /> Gemini Form Parsing
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <QrCode size={15} /> Instant QR Sharing
          </span>
        </div>
      </main>
    </div>
  );
}
