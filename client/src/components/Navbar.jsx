import { Link, useNavigate } from 'react-router-dom';
import { Mic, LogOut, LayoutDashboard } from 'lucide-react';
import { getAdminToken, setAdminToken } from '../api/client';

export default function Navbar({ showAdminNav = false }) {
  const navigate = useNavigate();
  const isLoggedIn = Boolean(getAdminToken());

  const handleLogout = () => {
    setAdminToken('');
    navigate('/login');
  };

  return (
    <header className="navbar">
      <Link to="/" className="brand">
        <span className="brand-mark" aria-hidden="true">
          <Mic size={16} />
        </span>
        <span>VoiceForm</span>
      </Link>

      <nav className="nav-center" aria-label="Primary">
        <Link to="/apply/demo-citizen-kyc" className="nav-link">
          Fill a Form
        </Link>
        {isLoggedIn && (
          <Link to="/admin" className="nav-link">
            Dashboard
          </Link>
        )}
      </nav>

      <div className="nav-actions">
        {showAdminNav && isLoggedIn ? (
          <>
            <Link to="/admin" className="btn btn-primary btn-sm">
              <LayoutDashboard size={15} />
              <span>Dashboard</span>
            </Link>
            <button type="button" onClick={handleLogout} className="btn btn-outline btn-sm">
              <LogOut size={15} />
              <span>Logout</span>
            </button>
          </>
        ) : (
          <Link to="/login" className="btn btn-primary btn-sm">
            Institution Login
          </Link>
        )}
      </div>
    </header>
  );
}
