import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

const CATEGORIES = ['Wedding', 'Casual', 'Corporate', 'Traditional', 'Children', 'Sportswear', 'Evening Wear'];

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();

  const [tab, setTab] = useState('login'); // 'login' | 'customer' | 'tailor'
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // Login form state
  const [loginForm, setLoginForm] = useState({ email: '', password: '' });

  // Customer signup state
  const [custForm, setCustForm] = useState({ full_name: '', email: '', phone: '', password: '', confirm: '' });

  // Tailor signup state
  const [tailorForm, setTailorForm] = useState({
    full_name: '', brand_name: '', email: '', phone: '', password: '', confirm: '',
    address: '', city: '', latitude: '', longitude: '',
    business_description: '', categories: [],
    daily_capacity: 5,
  });

  async function handleLogin(e) {
    e.preventDefault();
    setError(''); setLoading(true);
    try {
      const user = await login(loginForm.email, loginForm.password);
      navigate(user.role === 'tailor' ? '/tailor' : user.role === 'admin' ? '/admin' : '/browse');
    } catch (err) {
      setError(err.message || 'Invalid email or password');
    } finally {
      setLoading(false);
    }
  }

  async function handleCustomerSignup(e) {
    e.preventDefault();
    if (custForm.password !== custForm.confirm) return setError('Passwords do not match');
    setError(''); setLoading(true);
    try {
      const { customerSignup } = await import('../context/AuthContext.jsx').then(() => useAuth());
      // eslint-disable-next-line react-hooks/rules-of-hooks
    } catch { /* handled below */ }

    // direct API call approach
    try {
      const { auth: authApi } = await import('../api.js');
      const data = await authApi.customerSignup({
        full_name: custForm.full_name,
        email: custForm.email,
        phone: custForm.phone || undefined,
        password: custForm.password,
      });
      localStorage.setItem('token', data.token);
      window.location.href = '/browse';
    } catch (err) {
      setError(err.message || 'Registration failed');
    } finally {
      setLoading(false);
    }
  }

  async function handleTailorSignup(e) {
    e.preventDefault();
    if (tailorForm.password !== tailorForm.confirm) return setError('Passwords do not match');
    setError(''); setLoading(true);
    try {
      const { auth: authApi } = await import('../api.js');
      const data = await authApi.tailorSignup({
        full_name: tailorForm.full_name,
        brand_name: tailorForm.brand_name,
        email: tailorForm.email,
        phone: tailorForm.phone || undefined,
        password: tailorForm.password,
        address: tailorForm.address || undefined,
        city: tailorForm.city || undefined,
        latitude:  tailorForm.latitude  ? parseFloat(tailorForm.latitude)  : undefined,
        longitude: tailorForm.longitude ? parseFloat(tailorForm.longitude) : undefined,
        business_description: tailorForm.business_description || undefined,
        categories: tailorForm.categories.length ? tailorForm.categories : undefined,
        daily_capacity: Number(tailorForm.daily_capacity) || 5,
      });
      localStorage.setItem('token', data.token);
      window.location.href = '/tailor';
    } catch (err) {
      setError(err.message || 'Registration failed');
    } finally {
      setLoading(false);
    }
  }

  function toggleCategory(cat) {
    setTailorForm(f => ({
      ...f,
      categories: f.categories.includes(cat)
        ? f.categories.filter(c => c !== cat)
        : [...f.categories, cat],
    }));
  }

  const inputCls = 'w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400';
  const labelCls = 'block text-xs font-medium text-gray-600 mb-1';

  return (
    <div className="min-h-screen bg-gradient-to-br from-indigo-50 to-purple-50 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-xl overflow-hidden">
        {/* Header */}
        <div className="bg-indigo-600 px-6 py-5 text-white">
          <h1 className="text-2xl font-bold">iTailored</h1>
          <p className="text-indigo-200 text-sm mt-1">Your marketplace for expert tailors</p>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-gray-100">
          {[['login','Sign In'],['customer','Customer Sign Up'],['tailor','Tailor Sign Up']].map(([key,label]) => (
            <button
              key={key}
              onClick={() => { setTab(key); setError(''); }}
              className={`flex-1 py-3 text-xs font-semibold transition-colors ${
                tab === key ? 'border-b-2 border-indigo-600 text-indigo-600' : 'text-gray-500 hover:text-gray-700'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="p-6">
          {error && (
            <div className="mb-4 bg-red-50 border border-red-200 text-red-700 rounded-lg px-4 py-3 text-sm">
              {error}
            </div>
          )}

          {/* ── LOGIN ── */}
          {tab === 'login' && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className={labelCls}>Email</label>
                <input className={inputCls} type="email" required
                  value={loginForm.email}
                  onChange={e => setLoginForm(f => ({...f, email: e.target.value}))}
                  placeholder="you@example.com" />
              </div>
              <div>
                <label className={labelCls}>Password</label>
                <input className={inputCls} type="password" required
                  value={loginForm.password}
                  onChange={e => setLoginForm(f => ({...f, password: e.target.value}))}
                  placeholder="••••••••" />
              </div>
              <button
                type="submit" disabled={loading}
                className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-semibold py-2.5 rounded-lg transition-colors disabled:opacity-60"
              >
                {loading ? 'Signing in…' : 'Sign In'}
              </button>
              <p className="text-center text-xs text-gray-500">
                New? Register as a{' '}
                <button type="button" className="text-indigo-600 font-medium" onClick={() => setTab('customer')}>Customer</button>
                {' '}or{' '}
                <button type="button" className="text-indigo-600 font-medium" onClick={() => setTab('tailor')}>Tailor</button>
              </p>
            </form>
          )}

          {/* ── CUSTOMER SIGNUP ── */}
          {tab === 'customer' && (
            <form onSubmit={handleCustomerSignup} className="space-y-3">
              {[
                ['full_name','Full Name','text','John Doe'],
                ['email','Email','email','you@example.com'],
                ['phone','Phone (optional)','tel','+234 800 000 0000'],
                ['password','Password','password','min. 6 characters'],
                ['confirm','Confirm Password','password',''],
              ].map(([key, label, type, ph]) => (
                <div key={key}>
                  <label className={labelCls}>{label}</label>
                  <input className={inputCls} type={type} placeholder={ph}
                    required={key !== 'phone'}
                    value={custForm[key]}
                    onChange={e => setCustForm(f => ({...f, [key]: e.target.value}))} />
                </div>
              ))}
              <button type="submit" disabled={loading}
                className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-semibold py-2.5 rounded-lg transition-colors disabled:opacity-60 mt-2">
                {loading ? 'Creating account…' : 'Create Customer Account'}
              </button>
            </form>
          )}

          {/* ── TAILOR SIGNUP ── */}
          {tab === 'tailor' && (
            <form onSubmit={handleTailorSignup} className="space-y-3 max-h-[60vh] overflow-y-auto pr-1">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Account Details</p>
              {[
                ['full_name','Full Name','text','Jane Doe', true],
                ['brand_name','Brand Name','text','e.g. PraiseWears', true],
                ['email','Email','email','tailor@example.com', true],
                ['phone','Phone','tel','+234 800 000 0000', false],
                ['password','Password','password','min. 6 characters', true],
                ['confirm','Confirm Password','password','', true],
              ].map(([key, label, type, ph, req]) => (
                <div key={key}>
                  <label className={labelCls}>{label}</label>
                  <input className={inputCls} type={type} placeholder={ph} required={req}
                    value={tailorForm[key]}
                    onChange={e => setTailorForm(f => ({...f, [key]: e.target.value}))} />
                </div>
              ))}

              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide pt-2">Location</p>
              {[
                ['address','Address (street)','text','123 Adeyemi Close'],
                ['city','City','text','Lagos'],
              ].map(([key, label, type, ph]) => (
                <div key={key}>
                  <label className={labelCls}>{label}</label>
                  <input className={inputCls} type={type} placeholder={ph}
                    value={tailorForm[key]}
                    onChange={e => setTailorForm(f => ({...f, [key]: e.target.value}))} />
                </div>
              ))}
              <div className="grid grid-cols-2 gap-2">
                {[['latitude','Latitude','6.5244'],['longitude','Longitude','3.3792']].map(([key,label,ph]) => (
                  <div key={key}>
                    <label className={labelCls}>{label}</label>
                    <input className={inputCls} type="number" step="any" placeholder={ph}
                      value={tailorForm[key]}
                      onChange={e => setTailorForm(f => ({...f, [key]: e.target.value}))} />
                  </div>
                ))}
              </div>

              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide pt-2">Business</p>
              <div>
                <label className={labelCls}>Business Description</label>
                <textarea className={`${inputCls} resize-none`} rows={3}
                  placeholder="Tell customers about your work, style, experience…"
                  value={tailorForm.business_description}
                  onChange={e => setTailorForm(f => ({...f, business_description: e.target.value}))} />
              </div>
              <div>
                <label className={labelCls}>Categories</label>
                <div className="flex flex-wrap gap-1.5 mt-1">
                  {CATEGORIES.map(cat => (
                    <button key={cat} type="button"
                      onClick={() => toggleCategory(cat.toLowerCase())}
                      className={`text-xs px-2.5 py-1 rounded-full border transition-colors ${
                        tailorForm.categories.includes(cat.toLowerCase())
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white text-gray-600 border-gray-300 hover:border-indigo-400'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className={labelCls}>Daily Order Capacity</label>
                <input className={inputCls} type="number" min="1" max="50"
                  value={tailorForm.daily_capacity}
                  onChange={e => setTailorForm(f => ({...f, daily_capacity: e.target.value}))} />
              </div>

              <button type="submit" disabled={loading}
                className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-semibold py-2.5 rounded-lg transition-colors disabled:opacity-60 mt-2">
                {loading ? 'Creating account…' : 'Create Tailor Account'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
