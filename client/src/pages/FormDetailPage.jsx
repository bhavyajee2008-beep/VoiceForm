import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Download, FileText, Inbox } from 'lucide-react';
import Navbar from '../components/Navbar';
import QRCodeCard from '../components/QRCodeCard';
import { api, getAdminToken, setAdminToken } from '../api/client';
import { downloadSubmissionPdf } from '../utils/pdf';
import { resolveClientQrBaseUrl } from '../utils/qrUrl';

export default function FormDetailPage() {
  const { formId } = useParams();
  const navigate = useNavigate();
  const [form, setForm] = useState(null);
  const [submissions, setSubmissions] = useState([]);
  const [qrBaseUrl, setQrBaseUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!getAdminToken()) {
      navigate('/login');
      return;
    }

    (async () => {
      setLoading(true);
      try {
        const res = await api.listFormSubmissions(formId);
        setForm(res.form);
        setSubmissions(res.submissions || []);
        setQrBaseUrl(resolveClientQrBaseUrl(res.qrBaseUrl, window.location.origin));
      } catch (err) {
        if (err.status === 401) {
          setAdminToken('');
          navigate('/login');
          return;
        }
        setError(err.message || 'Could not load form details.');
      } finally {
        setLoading(false);
      }
    })();
  }, [formId, navigate]);

  return (
    <div className="app-shell">
      <Navbar showAdminNav />
      <main className="container">
        <div style={{ marginBottom: '18px' }}>
          <Link to="/admin" className="btn btn-secondary btn-sm">
            <ArrowLeft size={16} />
            <span>Back to Dashboard</span>
          </Link>
        </div>

        {loading && <div className="card">Loading form details...</div>}
        {error && <div className="alert alert-error">{error}</div>}

        {form && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
            <section className="card" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '24px', alignItems: 'center' }}>
              <div>
                <h1 style={{ margin: '0 0 8px', fontSize: '2.2rem', lineHeight: 1.1 }}>{form.title}</h1>
                {form.description && (
                  <p style={{ margin: '0 0 14px', color: 'var(--color-ink-secondary)' }}>{form.description}</p>
                )}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                  <span className="badge">
                    <FileText size={14} />
                    <span>{form.questions.length} steps</span>
                  </span>
                  <span className="badge badge-lavender">
                    <Inbox size={14} />
                    <span>{submissions.length} submissions</span>
                  </span>
                </div>
              </div>
              <div className="card-muted">
                <QRCodeCard formId={form.id} formTitle={form.title} baseUrl={qrBaseUrl} />
              </div>
            </section>

            <section className="card">
              <h2 style={{ margin: '0 0 16px', fontSize: '1.65rem' }}>
                Applicant Submissions ({submissions.length})
              </h2>

              {submissions.length === 0 ? (
                <p style={{ margin: 0, color: 'var(--text-muted)' }}>
                  No completed submissions yet. Share the QR code above with applicants.
                </p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                  {submissions.map((sub) => (
                    <div key={sub.id} className="card-muted">
                      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
                        <div>
                          <strong>Submission {sub.id}</strong>
                          <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                            {new Date(sub.submittedAt).toLocaleString()}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() =>
                            downloadSubmissionPdf({
                              formTitle: form.title,
                              submissionId: sub.id,
                              submittedAt: sub.submittedAt,
                              answers: sub.answers,
                              sourceImageUrls: form.sourceImageUrls || (form.sourceImageUrl ? [form.sourceImageUrl] : []),
                              placements: sub.placements || []
                            })
                          }
                        >
                          <Download size={15} />
                          <span>Download PDF</span>
                        </button>
                      </div>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                        {(sub.answers || []).map((ans, idx) => (
                          <div key={ans.questionId || idx} style={{ background: '#fff', padding: '10px 12px', borderRadius: '10px', border: '1px solid var(--border)' }}>
                            <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', fontWeight: 600 }}>
                              Q{idx + 1}. {ans.questionText}
                            </div>
                            <div style={{ marginTop: '4px', fontWeight: 600 }}>
                              {ans.fileUrl ? (
                                <a href={ans.fileUrl} target="_blank" rel="noreferrer" style={{ textDecoration: 'underline' }}>
                                  View uploaded file: {ans.fileName || ans.value}
                                </a>
                              ) : (
                                ans.value
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="card">
              <h2 style={{ margin: '0 0 14px', fontSize: '1.2rem' }}>Extracted Questions Order</h2>
              <ol style={{ margin: 0, paddingLeft: '20px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {form.questions.map((q) => (
                  <li key={q.id}>
                    <strong>{q.text}</strong>{' '}
                    <span className="badge" style={{ marginLeft: '6px' }}>{q.type}</span>
                    {q.hint && (
                      <div style={{ fontSize: '0.88rem', color: 'var(--text-muted)' }}>{q.hint}</div>
                    )}
                  </li>
                ))}
              </ol>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
