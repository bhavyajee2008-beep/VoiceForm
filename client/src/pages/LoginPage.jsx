import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import Navbar from '../components/Navbar';
import { api, setAdminToken } from '../api/client';

export default function LoginPage() {
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const { token } = await api.login(username, password);
      setAdminToken(token);
      navigate('/admin');
    } catch (err) {
      setError(err.message || 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  const handleDemoLogin = async () => {
    setLoading(true);
    setError('');
    try {
      const { token } = await api.demoLogin();
      setAdminToken(token);
      navigate('/admin');
    } catch (err) {
      setError(err.message || 'Demo login failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="app-shell" style={{ background: 'var(--color-dawn)' }}>
      <Navbar />
      <main className="container-narrow">
        <div className="card" style={{ borderRadius: '24px', padding: '32px' }}>
          <span className="eyebrow">Admin Portal</span>
          <h1 style={{ fontSize: '2.2rem', margin: '6px 0 8px', lineHeight: 1.1 }}>
            Institution Login
          </h1>
          <p style={{ color: 'var(--color-ink-secondary)', margin: '0 0 24px', fontSize: '0.96rem' }}>
            Sign in to upload forms, generate QR codes, and review applicant submissions.
          </p>

          {error && <div className="alert alert-error">{error}</div>}

          <form onSubmit={handleLogin}>
            <div className="field">
              <label className="label" htmlFor="username">Username</label>
              <input
                id="username"
                type="text"
                className="input"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="admin"
                required
              />
            </div>

            <div className="field">
              <label className="label" htmlFor="password">Password</label>
              <input
                id="password"
                type="password"
                className="input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                required
              />
            </div>

            <div className="action-stack" style={{ marginTop: '8px' }}>
              <button type="submit" className="btn btn-primary btn-xl btn-block" disabled={loading}>
                <span>{loading ? 'Signing in...' : 'Sign In'}</span>
                <ArrowRight size={17} />
              </button>

              <button
                type="button"
                className="btn btn-outline btn-block"
                onClick={handleDemoLogin}
                disabled={loading}
              >
                Quick Demo Login
              </button>
            </div>
          </form>
        </div>
      </main>
    </div>
  );
}
