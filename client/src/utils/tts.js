function hasDevanagari(text = '') {
  return /[\u0900-\u097F]/.test(text);
}

function pickVoice(voices, preferHindi) {
  if (!Array.isArray(voices) || voices.length === 0) return null;
  if (preferHindi) {
    return (
      voices.find((v) => v.lang.toLowerCase() === 'hi-in') ||
      voices.find((v) => v.lang.toLowerCase().startsWith('hi')) ||
      null
    );
  }
  return (
    voices.find((v) => v.lang.toLowerCase() === 'en-in') ||
    voices.find((v) => v.lang.toLowerCase().startsWith('en-')) ||
    null
  );
}

export function stopSpeaking() {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

/**
 * Speaks text using the browser's SpeechSynthesis API.
 * Selects hi-IN for Devanagari text and en-IN (or English) otherwise.
 * Invokes `onEnd` reliably even if the browser fails to fire `utterance.onend`.
 */
export function speakText(text, { onStart, onEnd } = {}) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text) {
    onEnd?.();
    return () => {};
  }

  const synth = window.speechSynthesis;
  synth.cancel();

  const preferHindi = hasDevanagari(text);
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = preferHindi ? 'hi-IN' : 'en-IN';
  utterance.rate = 0.96;
  utterance.pitch = 1.0;

  const voices = synth.getVoices();
  const voice = pickVoice(voices, preferHindi);
  if (voice) {
    utterance.voice = voice;
  }

  let finished = false;
  let fallbackTimer = null;

  const finish = () => {
    if (finished) return;
    finished = true;
    if (fallbackTimer) clearTimeout(fallbackTimer);
    onEnd?.();
  };

  utterance.onstart = () => {
    onStart?.();
  };
  utterance.onend = finish;
  utterance.onerror = finish;

  // Estimate duration as a safety fallback if SpeechSynthesis silently stalls
  const estimatedMs = Math.min(Math.max(text.length * 85, 2500), 14000);
  fallbackTimer = setTimeout(finish, estimatedMs);

  try {
    synth.speak(utterance);
  } catch {
    finish();
  }

  return () => {
    if (fallbackTimer) clearTimeout(fallbackTimer);
    finished = true;
    synth.cancel();
  };
}
