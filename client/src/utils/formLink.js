/**
 * Extracts a VoiceForm formId from a pasted institution URL, relative /apply/:id path,
 * or raw form ID string. Returns null if the input is not a valid form link/ID.
 */
export function extractFormId(rawInput = '') {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) return null;

  // Match explicit /apply/:formId anywhere in a URL or relative path
  const applyMatch = trimmed.match(/(?:^|\/)apply\/([A-Za-z0-9_-]+)(?:[/?#]|$)/i);
  if (applyMatch) {
    return applyMatch[1];
  }

  // If input looks like a URL or path without /apply/:formId, reject it
  if (trimmed.includes('/') || trimmed.includes('.') || trimmed.includes(':') || /\s/.test(trimmed)) {
    return null;
  }

  // Allow bare form IDs like "form-8f2a1b3c" or "demo-citizen-kyc"
  return /^[A-Za-z0-9_-]{3,}$/.test(trimmed) ? trimmed : null;
}
