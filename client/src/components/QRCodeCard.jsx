import { useRef, useState } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import { Copy, Check, Download, ExternalLink } from 'lucide-react';

export default function QRCodeCard({ formId, formTitle, baseUrl }) {
  const qrWrapRef = useRef(null);
  const [copied, setCopied] = useState(false);

  // Server's qrBaseUrl is the single source of truth; fallback to current origin
  const effectiveBase = (baseUrl || window.location.origin).replace(/\/+$/, '');
  const applyUrl = `${effectiveBase}/apply/${formId}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(applyUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback
    }
  };

  const handleDownloadQr = () => {
    const canvas = qrWrapRef.current?.querySelector('canvas');
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(formTitle || formId).toLowerCase().replace(/[^a-z0-9]+/g, '-')}-qr.png`;
    a.click();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px' }}>
      <div
        ref={qrWrapRef}
        style={{
          padding: '14px',
          background: 'var(--color-surface-white)',
          border: '1px solid var(--color-border-subtle)',
          borderRadius: '16px'
        }}
      >
        <QRCodeCanvas value={applyUrl} size={180} bgColor="#FFFFFF" fgColor="#1A1A1A" level="M" />
      </div>

      <a
        href={applyUrl}
        target="_blank"
        rel="noreferrer"
        style={{
          fontSize: '0.84rem',
          fontWeight: 500,
          color: 'var(--color-ink-secondary)',
          textDecoration: 'underline',
          wordBreak: 'break-all',
          textAlign: 'center',
          maxWidth: '100%'
        }}
      >
        {applyUrl}
      </a>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', justifyContent: 'center', width: '100%' }}>
        <button type="button" onClick={handleCopy} className="btn btn-secondary btn-sm">
          {copied ? <Check size={15} /> : <Copy size={15} />}
          <span>{copied ? 'Copied' : 'Copy Link'}</span>
        </button>

        <button type="button" onClick={handleDownloadQr} className="btn btn-secondary btn-sm">
          <Download size={15} />
          <span>QR PNG</span>
        </button>

        <a
          href={applyUrl}
          target="_blank"
          rel="noreferrer"
          className="btn btn-primary btn-sm"
        >
          <ExternalLink size={15} />
          <span>Open</span>
        </a>
      </div>
    </div>
  );
}
