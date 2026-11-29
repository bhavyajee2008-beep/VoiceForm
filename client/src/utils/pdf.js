import { jsPDF } from 'jspdf';

function hasNonAscii(text = '') {
  return /[^\x20-\x7E\n\r\t]/.test(text);
}

/**
 * Renders Unicode/Hindi text onto a crisp high-DPI canvas image so jsPDF displays
 * Devanagari and mixed Hindi+English cleanly without broken glyphs.
 */
function renderTextBlockAsDataUrl(text, maxWidthPx = 680, fontSize = 24, color = '#111111') {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const font = `500 ${fontSize}px "Noto Sans Devanagari", "Noto Sans", sans-serif`;
  ctx.font = font;

  const words = String(text).split(/\s+/);
  const lines = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidthPx && current) {
      lines.push(current);
      current = word;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  if (lines.length === 0) lines.push('');

  const lineHeight = Math.round(fontSize * 1.4);
  canvas.width = maxWidthPx;
  canvas.height = Math.max(lines.length * lineHeight + 8, lineHeight);

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textBaseline = 'top';

  lines.forEach((line, i) => {
    ctx.fillText(line, 0, i * lineHeight + 2);
  });

  return {
    dataUrl: canvas.toDataURL('image/png'),
    widthMm: 170,
    heightMm: (canvas.height / canvas.width) * 170
  };
}

function renderTransparentTextAsDataUrl(text, fontSizePx = 22, color = '#0a0a0a') {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const font = `500 ${fontSizePx}px "Noto Sans Devanagari", "Noto Sans", Arial, sans-serif`;
  ctx.font = font;

  const str = String(text || '');
  const measured = Math.ceil(ctx.measureText(str).width);
  canvas.width = Math.max(measured + 12, 24);
  canvas.height = Math.round(fontSizePx * 1.4);

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, 2, canvas.height / 2);

  return {
    dataUrl: canvas.toDataURL('image/png'),
    widthPx: canvas.width,
    heightPx: canvas.height
  };
}

function getImageDimensions(dataUrl) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth || 1000, height: img.naturalHeight || 1414 });
    img.onerror = () => resolve({ width: 1000, height: 1414 });
    img.src = dataUrl;
  });
}

async function fetchImageAsDataUrl(url) {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    if (!blob.type.startsWith('image/')) return null;
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve({ dataUrl: reader.result, mimeType: blob.type });
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export async function generateSubmissionPdf({
  formTitle,
  submissionId,
  submittedAt,
  answers,
  sourceImageUrl,
  sourceImageUrls,
  placements
}) {
  const bgUrls = Array.isArray(sourceImageUrls) && sourceImageUrls.length > 0
    ? sourceImageUrls
    : sourceImageUrl
    ? [sourceImageUrl]
    : [];

  if (bgUrls.length > 0 && Array.isArray(placements) && placements.length > 0) {
    const loadedPages = [];
    for (const url of bgUrls) {
      const img = await fetchImageAsDataUrl(url);
      if (img?.dataUrl) {
        const dims = await getImageDimensions(img.dataUrl);
        loadedPages.push({ ...img, ...dims });
      }
    }

    if (loadedPages.length > 0) {
      const firstPage = loadedPages[0];
      const pageW = 210; // A4 width in mm
      const firstPageH = pageW * (firstPage.height / firstPage.width);
      const doc = new jsPDF({
        unit: 'mm',
        format: [pageW, firstPageH],
        orientation: pageW > firstPageH ? 'l' : 'p'
      });

      for (let pageIdx = 0; pageIdx < loadedPages.length; pageIdx++) {
        const bg = loadedPages[pageIdx];
        const pageH = pageW * (bg.height / bg.width);
        if (pageIdx > 0) {
          doc.addPage([pageW, pageH], pageW > pageH ? 'l' : 'p');
        }

        const format = bg.mimeType.includes('png') ? 'PNG' : 'JPEG';
        doc.addImage(bg.dataUrl, format, 0, 0, pageW, pageH);

        const pagePlacements = placements.filter((p) => (Number.isInteger(p?.page) ? p.page : 0) === pageIdx);
        for (const item of pagePlacements) {
          const text = String(item?.answer || '').trim();
          if (!text) continue;
          const xMm = Math.min(0.98, Math.max(0.01, Number(item.x) || 0)) * pageW;
          const yMm = Math.min(0.98, Math.max(0.01, Number(item.y) || 0)) * pageH;

          if (hasNonAscii(text)) {
            const overlay = renderTransparentTextAsDataUrl(text, 24, '#0a0a0a');
            const heightMm = 5.2;
            const widthMm = heightMm * (overlay.widthPx / overlay.heightPx);
            doc.addImage(overlay.dataUrl, 'PNG', xMm, yMm - heightMm / 2, widthMm, heightMm);
          } else {
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(11);
            doc.setTextColor(10, 10, 10);
            doc.text(text, xMm, yMm, { baseline: 'middle' });
          }
        }
      }

      return doc;
    }
  }

  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 20;
  const maxWidth = pageWidth - margin * 2;
  let y = 22;

  const ensureSpace = (neededMm) => {
    if (y + neededMm > pageHeight - 20) {
      doc.addPage();
      y = 22;
    }
  };

  const writeSmartText = (text, { fontSize = 11, bold = false, color = [10, 10, 10] } = {}) => {
    const str = String(text || '');
    if (hasNonAscii(str)) {
      const block = renderTextBlockAsDataUrl(str, 680, fontSize * 2.1, `rgb(${color.join(',')})`);
      ensureSpace(block.heightMm + 2);
      doc.addImage(block.dataUrl, 'PNG', margin, y, block.widthMm, block.heightMm);
      y += block.heightMm + 2;
    } else {
      doc.setFont('helvetica', bold ? 'bold' : 'normal');
      doc.setFontSize(fontSize);
      doc.setTextColor(...color);
      const wrapped = doc.splitTextToSize(str, maxWidth);
      const lineHeight = fontSize * 0.48;
      ensureSpace(wrapped.length * lineHeight + 2);
      doc.text(wrapped, margin, y);
      y += wrapped.length * lineHeight + 2;
    }
  };

  // Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(100, 100, 100);
  doc.text('VOICEFORM SUBMISSION SUMMARY', margin, y);
  y += 7;

  writeSmartText(formTitle || 'Application Form', { fontSize: 18, bold: true });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(90, 95, 105);
  const dateText = submittedAt ? new Date(submittedAt).toLocaleString() : new Date().toLocaleString();
  doc.text(`Reference: ${submissionId || 'Pending'}   |   Submitted: ${dateText}`, margin, y);
  y += 6;

  doc.setDrawColor(210, 215, 222);
  doc.line(margin, y, pageWidth - margin, y);
  y += 10;

  for (let i = 0; i < (answers || []).length; i++) {
    const item = answers[i];
    ensureSpace(22);

    writeSmartText(`Q${i + 1}. ${item.questionText}`, {
      fontSize: 11,
      bold: true,
      color: [35, 38, 45]
    });

    if (item.fileUrl) {
      writeSmartText(`Uploaded file: ${item.fileName || item.value || 'Attachment'}`, {
        fontSize: 10.5,
        color: [21, 128, 61]
      });

      const img = await fetchImageAsDataUrl(item.fileUrl);
      if (img?.dataUrl) {
        ensureSpace(48);
        const format = img.mimeType.includes('png') ? 'PNG' : 'JPEG';
        try {
          doc.addImage(img.dataUrl, format, margin, y, 52, 38);
          y += 42;
        } catch {
          // Ignore unsupported image sub-formats
        }
      }
    } else {
      writeSmartText(item.value || '(No answer)', {
        fontSize: 12,
        bold: false,
        color: [10, 10, 10]
      });
    }

    y += 4;
    doc.setDrawColor(235, 238, 242);
    doc.line(margin, y, pageWidth - margin, y);
    y += 7;
  }

  return doc;
}

export async function downloadSubmissionPdf(payload) {
  const doc = await generateSubmissionPdf(payload);
  const safeName = (payload.formTitle || 'voiceform-submission')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  doc.save(`${safeName || 'voiceform'}-${payload.submissionId || 'copy'}.pdf`);
}

export async function buildSubmissionPdfFile(payload) {
  const doc = await generateSubmissionPdf(payload);
  const blob = doc.output('blob');
  const safeName = (payload.formTitle || 'voiceform-submission')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return new File([blob], `${safeName || 'voiceform'}.pdf`, { type: 'application/pdf' });
}
