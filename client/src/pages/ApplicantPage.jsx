import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  Check,
  RotateCcw,
  Upload,
  FileCheck2,
  SkipForward,
  ChevronLeft,
  Mic,
  Square,
  Keyboard,
  ArrowRight
} from 'lucide-react';
import { api } from '../api/client';
import { speakText, stopSpeaking } from '../utils/tts';
import GeminiHelpDrawer from '../components/GeminiHelpDrawer';
import CelebrationScreen from '../components/CelebrationScreen';

const INPUT_MODE_KEY = 'voiceform_input_mode';

/** Phrases the user can speak to skip a question (checked after transcription). */
const SKIP_PHRASES = new Set([
  'skip', 'skip it', 'skip this', 'skip this question',
  'next', 'next question', 'go next',
  'स्किप', 'अगला', 'अगला सवाल', 'छोड़ दो', 'छोड़ो'
]);

function getSavedInputMode() {
  try {
    const saved = localStorage.getItem(INPUT_MODE_KEY);
    return saved === 'mic' ? 'mic' : 'wispr';
  } catch {
    return 'wispr';
  }
}

export default function ApplicantPage() {
  const { formId } = useParams();

  const [form, setForm] = useState(null);
  const [loadingForm, setLoadingForm] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState([]);
  const [completed, setCompleted] = useState(false);

  // Input mode: 'wispr' (default) | 'mic'
  const [inputMode, setInputMode] = useState(getSavedInputMode);

  // Answer & Built-in Mic state: idle | recording | transcribing | review
  const [micPhase, setMicPhase] = useState('idle');
  const [transcript, setTranscript] = useState('');
  const [showManualInput, setShowManualInput] = useState(false);
  const [voiceError, setVoiceError] = useState('');

  // File upload state for photo/document questions
  const [uploadedFile, setUploadedFile] = useState(null);
  const [uploadingFile, setUploadingFile] = useState(false);

  // Help panel state
  const [helpOpen, setHelpOpen] = useState(false);

  // Auto-submit state after last question
  const [submitStatus, setSubmitStatus] = useState('idle');
  const [submitError, setSubmitError] = useState('');
  const [submission, setSubmission] = useState(null);

  // Refs
  const textareaRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const mediaStreamRef = useRef(null);
  const chunksRef = useRef([]);
  const cancelTtsRef = useRef(() => {});
  const fileInputRef = useRef(null);
  const sessionTokenRef = useRef(0);
  const helpOpenRef = useRef(false);

  useEffect(() => {
    helpOpenRef.current = helpOpen;
  }, [helpOpen]);

  // Load form definition
  useEffect(() => {
    let active = true;
    (async () => {
      setLoadingForm(true);
      setLoadError('');
      try {
        const { form: loaded } = await api.getForm(formId);
        if (active) setForm(loaded);
      } catch (err) {
        if (active) setLoadError(err.message || 'Could not load this form.');
      } finally {
        if (active) setLoadingForm(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [formId]);

  const cleanupMicResources = useCallback(() => {
    sessionTokenRef.current += 1;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.ondataavailable = null;
        mediaRecorderRef.current.onstop = null;
        mediaRecorderRef.current.stop();
      } catch {
        // Ignore
      }
    }
    mediaRecorderRef.current = null;

    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      cancelTtsRef.current();
      stopSpeaking();
      cleanupMicResources();
    };
  }, [cleanupMicResources]);

  const currentQuestion = form?.questions?.[currentIndex] || null;
  const isUploadQuestion =
    currentQuestion?.type === 'photo' || currentQuestion?.type === 'document';

  const focusTextarea = useCallback(() => {
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus({ preventScroll: true });
        const len = el.value.length;
        el.setSelectionRange(len, len);
      }
    });
  }, []);

  const openManualInput = useCallback(() => {
    setShowManualInput(true);
    focusTextarea();
  }, [focusTextarea]);

  const readQuestionAloud = useCallback(
    (question) => {
      if (!question) return;
      cancelTtsRef.current();
      cleanupMicResources();
      cancelTtsRef.current = speakText(question.text, {
        onEnd: () => {
          if (!helpOpenRef.current && inputMode === 'wispr') {
            focusTextarea();
          }
        }
      });
      if (inputMode === 'wispr') {
        focusTextarea();
      }
    },
    [cleanupMicResources, focusTextarea, inputMode]
  );

  // Read question aloud on question load; in Wispr Flow mode keep box ready for automatic dictation
  useEffect(() => {
    setShowManualInput(false);
    if (!currentQuestion || completed || helpOpen) return;
    readQuestionAloud(currentQuestion);
    return () => {
      cancelTtsRef.current();
      cleanupMicResources();
    };
  }, [currentQuestion?.id, completed]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleModeChange = (nextMode) => {
    if (nextMode === inputMode) return;
    cleanupMicResources();
    setMicPhase('idle');
    setShowManualInput(false);
    setVoiceError('');
    setInputMode(nextMode);
    try {
      localStorage.setItem(INPUT_MODE_KEY, nextMode);
    } catch {
      // Ignore storage errors
    }
    if (nextMode === 'wispr' && !isUploadQuestion) {
      focusTextarea();
    }
  };

  // --- Built-in Mic Mode (manual Start -> manual Stop -> /api/transcribe) ---
  const handleStartMic = async () => {
    if (helpOpenRef.current) return;
    cancelTtsRef.current();
    stopSpeaking();
    cleanupMicResources();

    setVoiceError('');
    chunksRef.current = [];

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setVoiceError('Microphone recording is not supported in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        }
      });

      if (helpOpenRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      mediaStreamRef.current = stream;
      const opusMime = 'audio/webm;codecs=opus';
      const recorder = MediaRecorder.isTypeSupported?.(opusMime)
        ? new MediaRecorder(stream, { mimeType: opusMime, audioBitsPerSecond: 128000 })
        : new MediaRecorder(stream, { audioBitsPerSecond: 128000 });

      mediaRecorderRef.current = recorder;
      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.start(250);
      setMicPhase('recording');
    } catch (err) {
      cleanupMicResources();
      setMicPhase('idle');
      setVoiceError(
        err?.name === 'NotAllowedError'
          ? 'Microphone permission is required. Please allow microphone access and try again.'
          : err.message || 'Could not access microphone.'
      );
    }
  };

  const handleStopMic = async () => {
    const recorder = mediaRecorderRef.current;
    if (!recorder || recorder.state === 'inactive') {
      cleanupMicResources();
      setMicPhase('idle');
      return;
    }

    setMicPhase('transcribing');

    await new Promise((resolve) => {
      recorder.onstop = () => resolve();
      try {
        recorder.stop();
      } catch {
        resolve();
      }
    });

    const recordedChunks = [...chunksRef.current];
    cleanupMicResources();
    const requestToken = sessionTokenRef.current;

    const audioBlob = new Blob(recordedChunks, { type: 'audio/webm' });
    if (audioBlob.size < 400) {
      setMicPhase('idle');
      setVoiceError("We didn't catch that. Tap Record and speak clearly.");
      return;
    }

    try {
      const res = await api.transcribeAudio(audioBlob, currentQuestion?.type || 'text');
      if (sessionTokenRef.current !== requestToken || helpOpenRef.current) return;

      const text = (res.text || '').trim();
      if (text) {
        if (SKIP_PHRASES.has(text.toLowerCase().replace(/[?.!,।]+$/g, '').trim())) {
          handleSkip();
          return;
        }
        setTranscript(text);
        setVoiceError('');
        setMicPhase('review');
      } else {
        setMicPhase('idle');
        setVoiceError("We didn't catch that. Tap Record and speak clearly.");
      }
    } catch (err) {
      if (sessionTokenRef.current !== requestToken || helpOpenRef.current) return;
      setMicPhase('idle');
      setVoiceError(err.message || 'Voice transcription failed. Please try again.');
    }
  };

  const submitToInstitution = useCallback(
    async (finalAnswers) => {
      setSubmitStatus('submitting');
      setSubmitError('');
      try {
        const { submission: saved } = await api.submitFormAnswers(form.id, finalAnswers);
        setSubmission(saved);
        setSubmitStatus('submitted');
      } catch (err) {
        setSubmitError(err.message || 'Submission failed.');
        setSubmitStatus('error');
      }
    },
    [form?.id]
  );

  const upsertAnswer = useCallback((prevAnswers, record) => {
    const idx = prevAnswers.findIndex((a) => a.questionId === record.questionId);
    if (idx === -1) return [...prevAnswers, record];
    const copy = [...prevAnswers];
    copy[idx] = record;
    return copy;
  }, []);

  const resetQuestionUi = useCallback(() => {
    cleanupMicResources();
    cancelTtsRef.current();
    stopSpeaking();
    setTranscript('');
    setShowManualInput(false);
    setVoiceError('');
    setUploadedFile(null);
    setMicPhase('idle');
  }, [cleanupMicResources]);

  const handleConfirm = async () => {
    if (!currentQuestion) return;

    const answerRecord = isUploadQuestion
      ? {
          questionId: currentQuestion.id,
          questionText: currentQuestion.text,
          type: currentQuestion.type,
          value: uploadedFile?.fileName || 'Uploaded file',
          fileUrl: uploadedFile?.fileUrl,
          fileName: uploadedFile?.fileName,
          mimeType: uploadedFile?.mimeType
        }
      : {
          questionId: currentQuestion.id,
          questionText: currentQuestion.text,
          type: currentQuestion.type,
          value: transcript.trim()
        };

    const nextAnswers = upsertAnswer(answers, answerRecord);
    setAnswers(nextAnswers);
    resetQuestionUi();

    if (currentIndex + 1 < form.questions.length) {
      setCurrentIndex((i) => i + 1);
    } else {
      setCompleted(true);
      await submitToInstitution(nextAnswers);
    }
  };

  const handleSkip = useCallback(async () => {
    if (!currentQuestion) return;

    const skipRecord = {
      questionId: currentQuestion.id,
      questionText: currentQuestion.text,
      type: currentQuestion.type,
      value: 'Skipped',
      skipped: true
    };

    const nextAnswers = upsertAnswer(answers, skipRecord);
    setAnswers(nextAnswers);
    resetQuestionUi();

    if (currentIndex + 1 < form.questions.length) {
      setCurrentIndex((i) => i + 1);
    } else {
      setCompleted(true);
      await submitToInstitution(nextAnswers);
    }
  }, [answers, currentIndex, currentQuestion, form?.questions?.length, resetQuestionUi, submitToInstitution, upsertAnswer]);

  const handlePrevious = () => {
    if (currentIndex <= 0) return;
    resetQuestionUi();
    setCurrentIndex((i) => i - 1);
  };

  const handleRedo = () => {
    setVoiceError('');
    if (isUploadQuestion) {
      setUploadedFile(null);
      fileInputRef.current?.click();
      return;
    }
    setTranscript('');
    setMicPhase('idle');
    if (inputMode === 'wispr' || showManualInput) {
      focusTextarea();
    }
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingFile(true);
    setVoiceError('');
    try {
      const uploaded = await api.uploadApplicantFile(form.id, file);
      setUploadedFile(uploaded);
    } catch (err) {
      setVoiceError(err.message || 'File upload failed. Please try again.');
    } finally {
      setUploadingFile(false);
      e.target.value = '';
    }
  };

  // Gemini Help button lifecycle
  const handleOpenHelp = () => {
    cancelTtsRef.current();
    stopSpeaking();
    cleanupMicResources();
    setMicPhase('idle');
    setHelpOpen(true);
  };

  const handleCloseHelp = () => {
    setHelpOpen(false);
    helpOpenRef.current = false;
    if (currentQuestion) {
      readQuestionAloud(currentQuestion);
    }
  };

  if (loadingForm) {
    return (
      <div className="applicant-screen" style={{ justifyContent: 'center', alignItems: 'center', textAlign: 'center' }}>
        <p style={{ fontSize: '1.1rem', color: 'var(--color-ink-secondary)', fontWeight: 500 }}>Loading form...</p>
      </div>
    );
  }

  if (loadError || !form) {
    return (
      <div className="applicant-screen" style={{ justifyContent: 'center', padding: '24px' }}>
        <div className="applicant-inner" style={{ justifyContent: 'center' }}>
          <div className="alert alert-error">{loadError || 'Form not found.'}</div>
        </div>
      </div>
    );
  }

  if (completed) {
    return (
      <CelebrationScreen
        formTitle={form.title}
        sourceImageUrls={form.sourceImageUrls || (form.sourceImageUrl ? [form.sourceImageUrl] : [])}
        submission={submission}
        answers={answers}
        submitStatus={submitStatus}
        submitError={submitError}
        onRetrySubmit={() => submitToInstitution(answers)}
      />
    );
  }

  const totalQuestions = form.questions.length;
  const progressPct = Math.round(((currentIndex + 1) / totalQuestions) * 100);
  const phoneDigitsCount =
    currentQuestion.type === 'phone' ? transcript.replace(/\D/g, '').length : 0;
  const phoneLengthInvalid =
    currentQuestion.type === 'phone' &&
    transcript.trim().length > 0 &&
    phoneDigitsCount !== 10;
  const canConfirm = isUploadQuestion
    ? Boolean(uploadedFile)
    : transcript.trim().length > 0 && !phoneLengthInvalid;

  return (
    <div className="applicant-screen">
      {/* Thin 2px progress bar at top edge in #1B4332 */}
      <div
        className="progress-track-top"
        role="progressbar"
        aria-valuenow={progressPct}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div className="progress-fill-top" style={{ width: `${progressPct}%` }} />
      </div>

      <div className="applicant-inner">
        <header className="applicant-meta-bar">
          <span className="applicant-form-name">{form.title}</span>
          <span className="applicant-question-count">
            Question {currentIndex + 1} of {totalQuestions}
          </span>
        </header>

        {/* Single Question Stage */}
        <main className="question-stage">
          {!isUploadQuestion && (
            <div className="mode-toggle-wrap">
              <div className="mode-toggle" role="group" aria-label="Input mode">
                <button
                  type="button"
                  className={`mode-toggle-btn ${inputMode === 'wispr' ? 'active' : ''}`}
                  onClick={() => handleModeChange('wispr')}
                >
                  Wispr Flow
                </button>
                <button
                  type="button"
                  className={`mode-toggle-btn ${inputMode === 'mic' ? 'active' : ''}`}
                  onClick={() => handleModeChange('mic')}
                >
                  Built-in Mic
                </button>
              </div>
            </div>
          )}

          <div>
            <h1 className="question-text">{currentQuestion.text}</h1>
            {currentQuestion.hint && (
              <p className="question-hint">{currentQuestion.hint}</p>
            )}
          </div>

          {voiceError && (
            <div className="alert alert-error" style={{ marginBottom: 0, fontWeight: 500 }}>
              {voiceError}
            </div>
          )}

          {phoneLengthInvalid && (
            <div className="alert alert-warn" style={{ marginBottom: 0, fontWeight: 500 }}>
              Indian mobile numbers must be exactly 10 digits (currently {phoneDigitsCount}). Please tap Redo or edit.
            </div>
          )}

          {/* Upload Flow for Photo/Document Fields */}
          {isUploadQuestion ? (
            <div className="action-stack">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,.pdf"
                capture={currentQuestion.type === 'photo' ? 'environment' : undefined}
                onChange={handleFileChange}
                style={{ display: 'none' }}
              />

              {uploadedFile ? (
                <div className="card-muted" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  {uploadedFile.mimeType?.startsWith('image/') ? (
                    <img
                      src={uploadedFile.fileUrl}
                      alt={uploadedFile.fileName}
                      className="upload-preview-img"
                    />
                  ) : (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontWeight: 500 }}>
                      <FileCheck2 size={20} />
                      <span>{uploadedFile.fileName}</span>
                    </div>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary btn-xl btn-block"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadingFile}
                >
                  <Upload size={20} />
                  <span>{uploadingFile ? 'Uploading...' : 'Upload'}</span>
                </button>
              )}

              {uploadedFile && (
                <div className="action-stack">
                  <button
                    type="button"
                    className="btn btn-primary btn-xl btn-block"
                    onClick={handleConfirm}
                    disabled={!canConfirm}
                  >
                    <Check size={19} />
                    <span>Confirm</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-redo btn-xl btn-block"
                    onClick={handleRedo}
                  >
                    <RotateCcw size={18} />
                    <span>Redo</span>
                  </button>
                </div>
              )}
            </div>
          ) : inputMode === 'wispr' ? (
            /* Wispr Flow Mode (default): no Tap-to-Speak button — captures dictation automatically */
            <div className="action-stack">
              <div>
                <textarea
                  ref={textareaRef}
                  className="textarea wispr-textarea"
                  inputMode={showManualInput ? 'text' : 'none'}
                  value={transcript}
                  onChange={(e) => setTranscript(e.target.value)}
                  placeholder="Speak naturally with Wispr Flow..."
                  rows={4}
                />
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '8px', gap: '10px', flexWrap: 'wrap' }}>
                  <p className="wispr-hint" style={{ margin: 0, textAlign: 'left' }}>
                    {showManualInput
                      ? 'Keyboard enabled — type or dictate your answer'
                      : 'Wispr Flow captures automatically when you speak'}
                  </p>
                  <button
                    type="button"
                    className="btn-link-subtle"
                    onClick={() => (showManualInput ? setShowManualInput(false) : openManualInput())}
                    style={{ padding: '4px 6px' }}
                  >
                    <Keyboard size={14} />
                    <span>{showManualInput ? 'Hide keyboard' : 'Type manually'}</span>
                  </button>
                </div>
              </div>

              <div className="action-stack" style={{ marginTop: '4px' }}>
                <button
                  type="button"
                  className="btn btn-primary btn-xl btn-block"
                  onClick={handleConfirm}
                  disabled={!canConfirm}
                >
                  <span>Confirm</span>
                  <ArrowRight size={19} />
                </button>
                <button
                  type="button"
                  className="btn btn-redo btn-xl btn-block"
                  onClick={handleRedo}
                >
                  <RotateCcw size={18} />
                  <span>Redo</span>
                </button>
              </div>
            </div>
          ) : showManualInput ? (
            /* Built-in Mic + explicit "Type manually" override */
            <div className="action-stack">
              <div>
                <textarea
                  ref={textareaRef}
                  className="textarea wispr-textarea"
                  value={transcript}
                  onChange={(e) => setTranscript(e.target.value)}
                  placeholder="Type your answer here"
                  rows={4}
                />
                <div style={{ display: 'flex', justifyContent: 'center', marginTop: '8px' }}>
                  <button
                    type="button"
                    className="btn-link-subtle"
                    onClick={() => setShowManualInput(false)}
                  >
                    Back to voice mode
                  </button>
                </div>
              </div>

              <div className="action-stack" style={{ marginTop: '4px' }}>
                <button
                  type="button"
                  className="btn btn-primary btn-xl btn-block"
                  onClick={handleConfirm}
                  disabled={!canConfirm}
                >
                  <span>Confirm</span>
                  <ArrowRight size={19} />
                </button>
                <button
                  type="button"
                  className="btn btn-redo btn-xl btn-block"
                  onClick={handleRedo}
                >
                  <RotateCcw size={18} />
                  <span>Redo</span>
                </button>
              </div>
            </div>
          ) : (
            /* Built-in Mic Mode (primarily for mobile): tap-to-record -> preview -> Confirm -> */
            <div className="action-stack">
              {micPhase === 'recording' ? (
                <button
                  type="button"
                  className="btn btn-danger btn-xl btn-block"
                  onClick={handleStopMic}
                >
                  <Square size={18} />
                  <span>Stop Recording</span>
                </button>
              ) : micPhase === 'transcribing' ? (
                <button type="button" className="btn btn-secondary btn-xl btn-block" disabled>
                  <span>Transcribing...</span>
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary btn-xl btn-block"
                  onClick={handleStartMic}
                >
                  <Mic size={20} />
                  <span>{transcript ? 'Record Again' : 'Start Recording'}</span>
                </button>
              )}

              {transcript && (
                <div className="action-stack">
                  <div className="answer-preview-box" aria-live="polite">
                    <span className="eyebrow" style={{ display: 'block', marginBottom: '6px' }}>
                      Your Answer
                    </span>
                    <div className="answer-preview-text">{transcript}</div>
                  </div>

                  <button
                    type="button"
                    className="btn btn-primary btn-xl btn-block"
                    onClick={handleConfirm}
                    disabled={!canConfirm}
                  >
                    <span>Confirm</span>
                    <ArrowRight size={19} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-redo btn-xl btn-block"
                    onClick={handleRedo}
                  >
                    <RotateCcw size={18} />
                    <span>Redo</span>
                  </button>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'center', marginTop: '2px' }}>
                <button
                  type="button"
                  className="btn-link-subtle"
                  onClick={openManualInput}
                >
                  <Keyboard size={14} />
                  <span>Type manually</span>
                </button>
              </div>
            </div>
          )}

          {/* Previous & Skip navigation row */}
          <div
            className="nav-step-row"
            style={{ justifyContent: currentIndex > 0 ? 'space-between' : 'flex-end' }}
          >
            {currentIndex > 0 && (
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={handlePrevious}
              >
                <ChevronLeft size={16} />
                <span>Previous</span>
              </button>
            )}
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={handleSkip}
            >
              <span>Skip</span>
              <SkipForward size={15} />
            </button>
          </div>
        </main>
      </div>

      {/* Floating Gemini Help Pill + Chat Panel */}
      <GeminiHelpDrawer
        isOpen={helpOpen}
        onOpen={handleOpenHelp}
        onClose={handleCloseHelp}
        formName={form.title}
        question={currentQuestion}
      />
    </div>
  );
}
