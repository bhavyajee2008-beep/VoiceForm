import { useEffect, useState } from 'react';
import confetti from 'canvas-confetti';
import { CheckCircle2, Download, Share2, Check, RefreshCw } from 'lucide-react';
import { downloadSubmissionPdf, buildSubmissionPdfFile } from '../utils/pdf';

export default function CelebrationScreen({
  formTitle,
  sourceImageUrls = [],
  submission,
  answers,
  submitStatus,
  submitError,
  onRetrySubmit
}) {
  const [downloading, setDownloading] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [shareNote, setShareNote] = useState('');

  useEffect(() => {
    try {
      confetti({
        particleCount: 90,
        spread: 78,
        origin: { y: 0.52 },
        colors: ['#1B4332', '#EDE9FE', '#FFFFEB']
      });
    } catch {
      // Ignore if canvas unavailable
    }
  }, []);

  const payload = {
    formTitle,
    submissionId: submission?.id || 'local-copy',
    submittedAt: submission?.submittedAt || new Date().toISOString(),
    answers,
    sourceImageUrls,
    placements: submission?.placements || []
  };

  const handleDownload = async () => {
    setDownloading(true);
    try {
      await downloadSubmissionPdf(payload);
    } finally {
      setDownloading(false);
    }
  };

  const handleShare = async () => {
    setSharing(true);
    setShareNote('');
    try {
      const pdfFile = await buildSubmissionPdfFile(payload);
      if (navigator.canShare && navigator.canShare({ files: [pdfFile] })) {
        await navigator.share({
          title: `${formTitle} — Completed Form`,
          text: `My completed ${formTitle} submission via VoiceForm.`,
          files: [pdfFile]
        });
        setShareNote('Shared successfully.');
      } else if (navigator.share) {
        await navigator.share({
          title: `${formTitle} — Completed Form`,
          text: `Completed ${formTitle} (Ref: ${payload.submissionId})`,
          url: window.location.href
        });
        setShareNote('Shared successfully.');
      } else {
        const summary = [
          `${formTitle} (Ref: ${payload.submissionId})`,
          ...answers.map((a, i) => `Q${i + 1}. ${a.questionText}\nAnswer: ${a.fileName || a.value}`)
        ].join('\n\n');
        await navigator.clipboard.writeText(summary);
        setShareNote('Summary copied to clipboard — paste it in WhatsApp or email.');
      }
    } catch (err) {
      if (err?.name !== 'AbortError') {
        setShareNote('Could not open share sheet. You can download the PDF instead.');
      }
    } finally {
      setSharing(false);
    }
  };

  return (
    <div className="applicant-screen" style={{ justifyContent: 'center', padding: '40px 22px' }}>
      <div className="applicant-inner" style={{ justifyContent: 'center', padding: 0 }}>
        <div style={{ textAlign: 'center', marginBottom: '28px' }}>
          <div className="celebration-circle">
            <CheckCircle2 size={42} />
          </div>
          <h1 style={{ fontSize: 'clamp(2.4rem, 6vw, 3.1rem)', margin: '0 0 10px', lineHeight: 1.08 }}>
            Form Complete!
          </h1>
          <p style={{ color: 'var(--color-ink-secondary)', fontSize: '1.04rem', margin: 0 }}>
            Thank you for completing <strong>{formTitle}</strong>.
          </p>
        </div>

        {submitStatus === 'submitting' && (
          <div className="alert">Sending a copy to the institution dashboard...</div>
        )}

        {submitStatus === 'submitted' && (
          <div className="alert alert-success" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <Check size={17} />
            <span>
              Copy sent to the institution dashboard (Ref: <strong>{submission?.id}</strong>)
            </span>
          </div>
        )}

        {submitStatus === 'error' && (
          <div className="alert alert-error">
            <div style={{ marginBottom: '10px' }}>
              Could not send automatically: {submitError}
            </div>
            <button type="button" className="btn btn-danger btn-sm" onClick={onRetrySubmit}>
              <RefreshCw size={15} />
              <span>Retry Sending</span>
            </button>
          </div>
        )}

        <div className="action-stack">
          <button
            type="button"
            className="btn btn-primary btn-xl btn-block"
            onClick={handleDownload}
            disabled={downloading}
          >
            <Download size={20} />
            <span>{downloading ? 'Preparing PDF...' : 'Download PDF'}</span>
          </button>

          <button
            type="button"
            className="btn btn-primary btn-xl btn-block"
            onClick={handleShare}
            disabled={sharing}
          >
            <Share2 size={20} />
            <span>{sharing ? 'Preparing Share...' : 'Share'}</span>
          </button>
        </div>

        {shareNote && (
          <div className="alert" style={{ marginTop: '14px', textAlign: 'center' }}>
            {shareNote}
          </div>
        )}

        <div className="card-muted" style={{ marginTop: '28px' }}>
          <div style={{ fontWeight: 600, marginBottom: '12px', fontSize: '0.92rem', color: 'var(--color-ink-secondary)' }}>
            Confirmed Answers ({answers.length})
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {answers.map((a, idx) => (
              <div key={a.questionId || idx} style={{ fontSize: '0.92rem', borderBottom: '1px solid var(--color-border-subtle)', paddingBottom: '8px' }}>
                <div style={{ color: 'var(--color-ink-muted)', fontWeight: 500 }}>
                  {idx + 1}. {a.questionText}
                </div>
                <div style={{ fontWeight: 600, marginTop: '2px', color: 'var(--color-ink-primary)' }}>
                  {a.fileName ? `Uploaded: ${a.fileName}` : a.value}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
