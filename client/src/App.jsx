import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import LandingPage from './pages/LandingPage';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import FormDetailPage from './pages/FormDetailPage';
import FormLinkPage from './pages/FormLinkPage';
import ApplicantPage from './pages/ApplicantPage';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/admin" element={<DashboardPage />} />
        <Route path="/admin/forms/:formId" element={<FormDetailPage />} />
        <Route path="/apply" element={<FormLinkPage />} />
        <Route path="/apply/:formId" element={<ApplicantPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
