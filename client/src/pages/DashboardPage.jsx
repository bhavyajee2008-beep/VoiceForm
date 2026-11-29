import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Upload,
  Plus,
  Trash2,
  Inbox,
  FileText,
  Sparkles,
  Check,
  AlertTriangle
} from 'lucide-react';
import Navbar from '../components/Navbar';
import QRCodeCard from '../components/QRCodeCard';
import { api, getAdminToken, setAdminToken } from '../api/client';
import { resolveClientQrBaseUrl } from '../utils/qrUrl';

const QUESTION_TYPES = [
  { value: 'text', label: 'Voice Text' },
  { value: 'number', label: 'Voice Number' },
  { value: 'phone', label: 'Phone Number' },
  { value: 'date', label: 'Date' },
  { value: 'checkbox', label: 'Checkbox (Yes/No)' },
  { value: 'photo', label: 'Photo Upload' },
  { value: 'document', label: 'Document Upload' }
];

export default function DashboardPage() {
  const navigate = useNavigate();
  const [forms, setForms] = useState([]);
  const [health, setHealth] = useState(null);
  const [serverQrBaseUrl, setServerQrBaseUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Upload & Parse state
  const [selectedFile, setSelectedFile] = useState(null);
  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState(null);

  const loadDashboard = async () => {
    setLoading(true);
    setError('');
    try {
      const [formsRes, healthRes] = await Promise.all([api.listForms(), api.health()]);
      setForms(formsRes.forms || []);
      setServerQrBaseUrl(formsRes.qrBaseUrl || healthRes?.qrBaseUrl || '');
      setHealth(healthRes);
    } catch (err) {
      if (err.status === 401) {
        setAdminToken('');
        navigate('/login');
        return;
      }
      setError(err.message || 'Failed to load dashboard.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!getAdminToken()) {
      navigate('/login');
      return;
    }
    loadDashboard();
  }, [navigate]);

  const handleParseFile = async (e) => {
    e.preventDefault();
    if (!selectedFile) return;
    setParsing(true);
    setError('');
    try {
      const { draft: parsed } = await api.parseFormFile(selectedFile);
      setDraft(parsed);
    } catch (err) {
      setError(err.message || 'Could not parse form file.');
    } finally {
      setParsing(false);
    }
  };

  const handleStartManualForm = () => {
    setDraft({
      title: '',
      description: '',
      sourceFileName: 'manual-entry',
      questions: [
        { id: 'q1', text: 'What is your full name?', type: 'text', required: true, hint: '' }
      ]
    });
  };

  const updateDraftQuestion = (index, patch) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const next = [...prev.questions];
      next[index] = { ...next[index], ...patch };
      return { ...prev, questions: next };
    });
  };

  const addDraftQuestion = () => {
    setDraft((prev) => {
      if (!prev) return prev;
      const nextNum = prev.questions.length + 1;
      return {
        ...prev,
        questions: [
          ...prev.questions,
          { id: `q${nextNum}`, text: '', type: 'text', required: true, hint: '' }
        ]
      };
    });
  };

  const removeDraftQuestion = (index) => {
    setDraft((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        questions: prev.questions.filter((_, i) => i !== index)
      };
    });
  };

  const handleSaveDraft = async () => {
    if (!draft) return;
    const validQuestions = draft.questions.filter((q) => q.text.trim().length > 0);
    if (!draft.title.trim() || validQuestions.length === 0) {
      setError('Please enter a form title and at least one question.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      const { form } = await api.createForm({
        ...draft,
        questions: validQuestions
      });
      setForms((prev) => [form, ...prev]);
      setDraft(null);
      setSelectedFile(null);
    } catch (err) {
      setError(err.message || 'Could not save form.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteForm = async (formId, formTitle) => {
    if (!window.confirm(`Delete "${formTitle}" and all its submissions?`)) return;
    try {
      await api.deleteForm(formId);
      setForms((prev) => prev.filter((f) => f.id !== formId));
    } catch (err) {
      setError(err.message || 'Could not delete form.');
    }
  };

  const qrBaseUrl = resolveClientQrBaseUrl(
    serverQrBaseUrl || health?.qrBaseUrl || health?.publicBaseUrl,
    window.location.origin
  );

  return (
    <div className="app-shell">
      <Navbar showAdminNav />
      <main className="container">
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: '12px', marginBottom: '28px' }}>
          <div>
            <span className="eyebrow">Workspace</span>
            <h1 style={{ margin: '4px 0 6px', fontSize: '2.5rem', lineHeight: 1.08 }}>Institution Dashboard</h1>
            <p style={{ margin: 0, color: 'var(--color-ink-secondary)' }}>
              Upload PDF or image forms, generate QR codes, and review applicant submissions.
            </p>
          </div>

          {qrBaseUrl && (
            <span className="badge">
              QR Base: {qrBaseUrl}
            </span>
          )}
        </div>

        {health && (!health.hasGeminiKey || !health.hasGroqKey) && (
          <div className="alert alert-warn" style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
            <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
            <div>
              <strong>Environment keys needed:</strong>{' '}
              {!health.hasGeminiKey && <span><code>GEMINI_API_KEY</code> (form parsing &amp; help) </span>}
              {!health.hasGroqKey && <span><code>GROQ_API_KEY</code> (Whisper speech-to-text) </span>}
              — add them to your <code>.env</code> file and restart the server.
            </div>
          </div>
        )}

        {error && <div className="alert alert-error">{error}</div>}

        {/* Upload & Parse Form Card */}
        <section className="card" style={{ marginBottom: '36px' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '12px', marginBottom: '16px' }}>
            <h2 style={{ margin: 0, fontSize: '1.65rem' }}>Upload &amp; Parse Form</h2>
            <button type="button" onClick={handleStartManualForm} className="btn btn-outline btn-sm">
              <Plus size={15} />
              <span>Create Manually</span>
            </button>
          </div>

          <form onSubmit={handleParseFile} className="upload-zone">
            <Upload size={24} style={{ color: 'var(--color-vitality-dark)' }} />
            <div style={{ fontSize: '0.96rem', color: 'var(--color-ink-secondary)' }}>
              Choose a scanned PDF or image form (PNG, JPG, WEBP)
            </div>
            <input
              type="file"
              accept=".pdf,image/png,image/jpeg,image/webp"
              onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
              className="input"
              style={{ maxWidth: '380px', padding: '10px 12px' }}
            />
            <button
              type="submit"
              className="btn btn-primary"
              disabled={!selectedFile || parsing}
            >
              <Sparkles size={17} />
              <span>{parsing ? 'Extracting Questions...' : 'Parse Form with Gemini'}</span>
            </button>
          </form>

          {/* Draft Review Editor */}
          {draft && (
            <div className="card-muted" style={{ marginTop: '20px' }}>
              <h2 style={{ fontSize: '1.1rem', margin: '0 0 14px' }}>
                Review Extracted Questions ({draft.questions.length} steps)
              </h2>

              <div className="field">
                <label className="label">Form Title</label>
                <input
                  type="text"
                  className="input"
                  value={draft.title}
                  onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                  placeholder="e.g., Ration Card Renewal Form"
                />
              </div>

              <div className="field">
                <label className="label">Short Description</label>
                <input
                  type="text"
                  className="input"
                  value={draft.description}
                  onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                  placeholder="Optional description shown to applicants"
                />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '16px' }}>
                {draft.questions.map((q, idx) => (
                  <div key={idx} className="card" style={{ padding: '14px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                      <span className="badge">Step {idx + 1}</span>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => removeDraftQuestion(idx)}
                        aria-label={`Remove question ${idx + 1}`}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>

                    <div className="field" style={{ marginBottom: '10px' }}>
                      <input
                        type="text"
                        className="input"
                        value={q.text}
                        onChange={(e) => updateDraftQuestion(idx, { text: e.target.value })}
                        placeholder="Question text read aloud to applicant"
                      />
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '10px' }}>
                      <select
                        className="select"
                        value={q.type}
                        onChange={(e) => updateDraftQuestion(idx, { type: e.target.value })}
                      >
                        {QUESTION_TYPES.map((t) => (
                          <option key={t.value} value={t.value}>
                            {t.label}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        className="input"
                        value={q.hint || ''}
                        onChange={(e) => updateDraftQuestion(idx, { hint: e.target.value })}
                        placeholder="Optional hint (e.g., 12-digit Aadhaar number)"
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', justifyContent: 'space-between' }}>
                <button type="button" className="btn btn-secondary" onClick={addDraftQuestion}>
                  <Plus size={18} />
                  <span>Add Question</span>
                </button>
                <div style={{ display: 'flex', gap: '10px' }}>
                  <button type="button" className="btn btn-secondary" onClick={() => setDraft(null)}>
                    Cancel
                  </button>
                  <button type="button" className="btn btn-primary" onClick={handleSaveDraft} disabled={saving}>
                    <Check size={18} />
                    <span>{saving ? 'Publishing...' : 'Publish & Generate QR'}</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Uploaded Forms List */}
        <section>
          <h2 style={{ fontSize: '1.8rem', margin: '0 0 18px' }}>
            Uploaded Forms ({forms.length})
          </h2>

          {loading ? (
            <div className="card">Loading forms...</div>
          ) : forms.length === 0 ? (
            <div className="card">No forms uploaded yet. Upload a PDF or image above to get started.</div>
          ) : (
            <div className="grid-forms">
              {forms.map((form) => (
                <article key={form.id} className="card form-card" style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px' }}>
                    <div>
                      <h3 style={{ margin: '0 0 6px', fontSize: '1.18rem' }}>{form.title}</h3>
                      {form.description && (
                        <p style={{ margin: '0 0 12px', color: 'var(--color-ink-secondary)', fontSize: '0.92rem' }}>
                          {form.description}
                        </p>
                      )}
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                        <span className="badge">
                          <FileText size={13} />
                          <span>{form.questions?.length || 0} questions</span>
                        </span>
                        <span className="badge badge-lavender">
                          <Inbox size={13} />
                          <span>{form.submissionCount || 0} submissions</span>
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      className="btn btn-danger btn-sm form-delete-btn"
                      onClick={() => handleDeleteForm(form.id, form.title)}
                      title="Delete form"
                      aria-label={`Delete ${form.title}`}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>

                  <div className="card-muted">
                    <QRCodeCard formId={form.id} formTitle={form.title} baseUrl={qrBaseUrl} />
                  </div>

                  <Link to={`/admin/forms/${form.id}`} className="btn btn-secondary btn-block">
                    <Inbox size={18} />
                    <span>View Submissions &amp; Questions ({form.submissionCount || 0})</span>
                  </Link>
                </article>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
