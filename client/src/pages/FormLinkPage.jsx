import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Link2, ArrowRight } from 'lucide-react';
import Navbar from '../components/Navbar';
import { api } from '../api/client';
import { extractFormId } from '../utils/formLink';

export default function FormLinkPage() {
  const navigate = useNavigate();
  const [linkInput, setLinkInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const formId = extractFormId(linkInput);
    if (!formId) {
      setError('Please enter a valid form link from your institution (for example: https://.../apply/form-id).');
      return;
    }

    setLoading(true);
    try {
      await api.getForm(formId);
      navigate(`/apply/${encodeURIComponent(formId)}`);
    } catch (err) {
      setError(
        err.status === 404
          ? 'Form not found. Please check the link provided by your institution and try again.'
          : err.message || 'Could not open this form. Please check the link and try again.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="app-shell" style={{ background: 'var(--color-dawn)' }}>
      <Navbar showAdminNav />
      <main className="container-narrow">
        <div className="card" style={{ borderRadius: '24px', padding: '32px' }}>
          <span className="eyebrow">Applicant Access</span>
          <h1 style={{ fontSize: '2.2rem', margin: '6px 0 8px', lineHeight: 1.1 }}>
            Open Your Form
          </h1>
          <p style={{ color: 'var(--color-ink-secondary)', margin: '0 0 24px', fontSize: '0.96rem' }}>
            Paste or type the form link provided to you by your institution to start the voice interview.
          </p>

          {error && <div className="alert alert-error">{error}</div>}

          <form onSubmit={handleSubmit}>
            <div className="field">
              <label className="label" htmlFor="institution-form-link">
                Institution Form Link
              </label>
              <div style={{ position: 'relative' }}>
                <Link2
                  size={17}
                  style={{
                    position: 'absolute',
                    left: '14px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: 'var(--color-ink-muted)',
                    pointerEvents: 'none'
                  }}
                />
                <input
                  id="institution-form-link"
                  type="text"
                  className="input"
                  style={{ paddingLeft: '40px' }}
                  value={linkInput}
                  onChange={(e) => {
                    setLinkInput(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="https://.../apply/form-xxxxxxxx"
                  autoFocus
                  required
                />
              </div>
            </div>

            <button
              type="submit"
              className="btn btn-primary btn-xl btn-block"
              disabled={loading || !linkInput.trim()}
            >
              <span>{loading ? 'Loading Form...' : 'Open Form'}</span>
              <ArrowRight size={17} />
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
