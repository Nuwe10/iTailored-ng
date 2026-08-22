import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './context/AuthContext.jsx';

// Auth
import Login from './pages/Login.jsx';

// Public / marketplace
import BrowseTailors from './pages/BrowseTailors.jsx';
import TailorPublicProfile from './pages/TailorPublicProfile.jsx';
import GlobalGallery from './pages/GlobalGallery.jsx';

// Customer
import CustomerDashboard from './pages/CustomerDashboard.jsx';
import MyTailors from './pages/MyTailors.jsx';
import OrderDetail from './pages/OrderDetail.jsx';

// Tailor
import TailorDashboard from './pages/TailorDashboard.jsx';

// Admin
import AdminDashboard from './pages/AdminDashboard.jsx';

// ── Route guards ──────────────────────────────────────────────────────────────

function RequireAuth({ children }) {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user) return <Navigate to="/login" replace />;
  return children;
}

function RequireRole({ role, children }) {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== role) {
    // Redirect to the user's home
    const home = user.role === 'tailor' ? '/tailor' : user.role === 'admin' ? '/admin' : '/browse';
    return <Navigate to={home} replace />;
  }
  return children;
}

// ── App ───────────────────────────────────────────────────────────────────────

export default function App() {
  const { user, loading } = useAuth();
  if (loading) return null;

  // Default landing depends on role
  const defaultPath = !user
    ? '/login'
    : user.role === 'tailor'
    ? '/tailor'
    : user.role === 'admin'
    ? '/admin'
    : '/browse';

  return (
    <Routes>
      {/* Public */}
      <Route path="/login"         element={<Login />} />
      <Route path="/browse"        element={<BrowseTailors />} />
      <Route path="/tailors/:id"   element={<TailorPublicProfile />} />
      <Route path="/gallery"       element={<GlobalGallery />} />

      {/* Authenticated customer */}
      <Route path="/customer" element={
        <RequireRole role="customer"><CustomerDashboard /></RequireRole>
      } />
      <Route path="/my-tailors" element={
        <RequireAuth><MyTailors /></RequireAuth>
      } />
      <Route path="/orders/:id" element={
        <RequireAuth><OrderDetail /></RequireAuth>
      } />

      {/* Tailor */}
      <Route path="/tailor" element={
        <RequireRole role="tailor"><TailorDashboard /></RequireRole>
      } />

      {/* Admin */}
      <Route path="/admin" element={
        <RequireRole role="admin"><AdminDashboard /></RequireRole>
      } />

      {/* Fallbacks */}
      <Route path="/"  element={<Navigate to={defaultPath} replace />} />
      <Route path="*"  element={<Navigate to={defaultPath} replace />} />
    </Routes>
  );
}
