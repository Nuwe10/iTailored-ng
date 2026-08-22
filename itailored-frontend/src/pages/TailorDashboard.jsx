import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { orders as ordersApi, tailor as tailorApi, gallery as galleryApi } from '../api.js';
import { ShoppingBag, Star, TrendingUp, Eye, EyeOff, AlertCircle, Upload, Trash2 } from 'lucide-react';

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:8080';

export default function TailorDashboard() {
  const { user, logout, refreshUser } = useAuth();
  const navigate = useNavigate();
  const [tab, setTab] = useState('orders');
  const [orders, setOrders] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [galleryItems, setGalleryItems] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      ordersApi.list(),
      tailorApi.analytics(),
      galleryApi.mine(),
    ]).then(([o, a, g]) => {
      setOrders(o);
      setAnalytics(a);
      setGalleryItems(g);
    }).catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  async function toggleVisibility() {
    try {
      if (user.is_public) {
        await tailorApi.hideProfile();
      } else {
        await tailorApi.showProfile();
      }
      await refreshUser();
    } catch (e) { alert(e.message); }
  }

  if (loading) return (
    <div className="min-h-screen flex items-center justify-center text-gray-400">Loading…</div>
  );

  return (
    <div className="min-h-screen bg-gray-50 pb-20">
      {/* Header */}
      <div className="bg-indigo-600 text-white px-4 pt-10 pb-6">
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-xl font-bold">{user?.brand_name || user?.full_name}</h1>
            <p className="text-indigo-200 text-sm">Tailor Dashboard</p>
          </div>
          <button onClick={logout} className="text-indigo-200 text-sm hover:text-white">Logout</button>
        </div>

        {/* Quick analytics strip */}
        {analytics && (
          <div className="grid grid-cols-3 gap-3 mt-5">
            {[
              { label: 'Completed', value: analytics.orders_completed, icon: ShoppingBag },
              { label: 'Avg Rating', value: analytics.avg_rating ? analytics.avg_rating.toFixed(1) : '—', icon: Star },
              { label: 'This Month', value: `₦${parseFloat(analytics.income_this_month || 0).toLocaleString()}`, icon: TrendingUp },
            ].map(({ label, value, icon: Icon }) => (
              <div key={label} className="bg-white/15 rounded-xl p-3 text-center">
                <Icon size={16} className="mx-auto text-indigo-200 mb-1" />
                <p className="text-white font-bold text-lg leading-none">{value}</p>
                <p className="text-indigo-200 text-xs mt-0.5">{label}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Tabs */}
      <div className="flex bg-white border-b border-gray-100">
        {[['orders','Orders'],['gallery','Gallery'],['analytics','Analytics'],['settings','Settings']].map(([key,label]) => (
          <button key={key} onClick={() => setTab(key)}
            className={`flex-1 py-3 text-xs font-semibold transition-colors ${
              tab === key ? 'border-b-2 border-indigo-600 text-indigo-600' : 'text-gray-500'
            }`}>
            {label}
          </button>
        ))}
      </div>

      <div className="max-w-2xl mx-auto px-4 py-5">
        {/* ── ORDERS ── */}
        {tab === 'orders' && (
          <OrdersList orders={orders} onOrdersChange={setOrders} />
        )}

        {/* ── GALLERY ── */}
        {tab === 'gallery' && (
          <GalleryManager items={galleryItems} onItemsChange={setGalleryItems} />
        )}

        {/* ── ANALYTICS ── */}
        {tab === 'analytics' && analytics && (
          <AnalyticsView analytics={analytics} />
        )}

        {/* ── SETTINGS ── */}
        {tab === 'settings' && (
          <SettingsView user={user} onToggleVisibility={toggleVisibility} />
        )}
      </div>
    </div>
  );
}

// ── Orders list ───────────────────────────────────────────────────────────────

function OrdersList({ orders }) {
  const navigate = useNavigate();
  const STATUS_COLORS = {
    pending:         'bg-yellow-100 text-yellow-700',
    price_set:       'bg-blue-100 text-blue-700',
    payment_pending: 'bg-orange-100 text-orange-700',
    in_progress:     'bg-indigo-100 text-indigo-700',
    ready:           'bg-purple-100 text-purple-700',
    completed:       'bg-green-100 text-green-700',
    delivered:       'bg-green-100 text-green-700',
    declined:        'bg-red-100 text-red-700',
    cancelled:       'bg-gray-100 text-gray-500',
    accepted:        'bg-green-100 text-green-700',
  };

  if (orders.length === 0) return (
    <div className="text-center py-16 text-gray-400">
      <ShoppingBag size={40} className="mx-auto mb-3 opacity-30" />
      <p>No orders yet</p>
    </div>
  );

  return (
    <div className="space-y-3">
      {orders.map(o => (
        <button key={o.id} onClick={() => navigate(`/orders/${o.id}`)}
          className="w-full bg-white rounded-2xl shadow-sm p-4 flex items-center gap-3 text-left hover:bg-gray-50 transition-colors">
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between gap-2 mb-1">
              <p className="font-semibold text-gray-900 text-sm truncate">{o.garment_type}</p>
              <span className={`text-xs px-2 py-0.5 rounded-full font-medium flex-shrink-0 ${STATUS_COLORS[o.status] || 'bg-gray-100 text-gray-500'}`}>
                {o.status.replace('_', ' ')}
              </span>
            </div>
            <p className="text-xs text-gray-500">{o.customer_name}</p>
            {o.proposed_price && (
              <p className="text-xs text-blue-600 mt-0.5">Proposed: ₦{o.proposed_price} — awaiting customer</p>
            )}
            {o.price && !o.proposed_price && (
              <p className="text-xs text-gray-400 mt-0.5">₦{o.price}</p>
            )}
          </div>
          <span className="text-gray-300 text-sm">›</span>
        </button>
      ))}
    </div>
  );
}

// ── Gallery manager ───────────────────────────────────────────────────────────

function GalleryManager({ items, onItemsChange }) {
  const [uploading, setUploading] = useState(false);

  async function handleUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const title = prompt('Give this design a title:');
    if (!title) return;
    const category = prompt("Category: 'boys' or 'girls'?")?.toLowerCase();
    if (!['boys','girls'].includes(category)) { alert("Must be 'boys' or 'girls'"); return; }

    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('image', file);
      fd.append('title', title);
      fd.append('category', category);
      const item = await galleryApi.upload(fd);
      onItemsChange(i => [item, ...i]);
    } catch (err) { alert(err.message); }
    finally { setUploading(false); e.target.value = ''; }
  }

  async function handleDelete(id) {
    if (!confirm('Delete this image?')) return;
    try {
      await galleryApi.delete(id);
      onItemsChange(i => i.filter(x => x.id !== id));
    } catch (e) { alert(e.message); }
  }

  return (
    <div>
      <label className={`block w-full text-center border-2 border-dashed border-indigo-200 rounded-2xl py-6 cursor-pointer hover:border-indigo-400 transition-colors mb-4 ${uploading ? 'opacity-60 pointer-events-none' : ''}`}>
        <Upload size={24} className="mx-auto text-indigo-400 mb-2" />
        <p className="text-sm text-gray-600 font-medium">{uploading ? 'Uploading…' : 'Upload new design'}</p>
        <p className="text-xs text-gray-400 mt-0.5">JPEG or PNG</p>
        <input type="file" accept="image/*" className="hidden" onChange={handleUpload} />
      </label>

      {items.length === 0 ? (
        <p className="text-center text-gray-400 text-sm py-8">No gallery items yet</p>
      ) : (
        <div className="grid grid-cols-3 gap-2">
          {items.map(item => (
            <div key={item.id} className="relative group aspect-square rounded-xl overflow-hidden bg-gray-100">
              <img src={`${API_BASE}${item.image_url}`} alt={item.title}
                className="w-full h-full object-cover" />
              <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                <button onClick={() => handleDelete(item.id)}
                  className="bg-red-500 text-white rounded-full p-1.5">
                  <Trash2 size={14} />
                </button>
              </div>
              <p className="absolute bottom-0 left-0 right-0 bg-black/50 text-white text-xs px-2 py-1 truncate">
                {item.title}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Analytics view ────────────────────────────────────────────────────────────

function AnalyticsView({ analytics }) {
  const stats = [
    { label: 'Orders Completed',   value: analytics.orders_completed },
    { label: 'Reviews',            value: analytics.review_count },
    { label: 'Avg Rating',         value: analytics.avg_rating ? `${analytics.avg_rating.toFixed(1)} / 5` : 'No reviews' },
    { label: 'Avg Response Time',  value: analytics.avg_response_time_hours ? `${analytics.avg_response_time_hours.toFixed(1)} hrs` : '—' },
    { label: 'Total Income',       value: `₦${parseFloat(analytics.total_income || 0).toLocaleString()}` },
    { label: 'Income This Month',  value: `₦${parseFloat(analytics.income_this_month || 0).toLocaleString()}` },
  ];
  return (
    <div className="grid grid-cols-2 gap-3">
      {stats.map(({ label, value }) => (
        <div key={label} className="bg-white rounded-2xl shadow-sm p-4">
          <p className="text-xs text-gray-500">{label}</p>
          <p className="text-xl font-bold text-gray-900 mt-1">{value}</p>
        </div>
      ))}
    </div>
  );
}

// ── Settings ──────────────────────────────────────────────────────────────────

function SettingsView({ user, onToggleVisibility }) {
  const navigate = useNavigate();
  const { logout } = useAuth();
  return (
    <div className="space-y-3">
      <div className="bg-white rounded-2xl shadow-sm p-4">
        <h3 className="font-semibold text-gray-800 mb-3">Profile Visibility</h3>
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-medium text-gray-700">
              {user?.is_public ? 'Profile is Public' : 'Profile is Hidden'}
            </p>
            <p className="text-xs text-gray-400">
              {user?.is_public ? 'Customers can find you in search' : 'You are hidden from search'}
            </p>
          </div>
          <button onClick={onToggleVisibility}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-sm font-semibold transition-colors ${
              user?.is_public
                ? 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                : 'bg-indigo-600 text-white hover:bg-indigo-700'
            }`}>
            {user?.is_public ? <><EyeOff size={14} /> Hide</> : <><Eye size={14} /> Show</>}
          </button>
        </div>
      </div>

      <Link to="/profile/edit" className="block bg-white rounded-2xl shadow-sm p-4 text-sm font-medium text-gray-800 hover:bg-gray-50">
        Edit Profile & Location →
      </Link>

      <button
        onClick={() => { if (confirm('This will permanently deactivate your account. Continue?')) tailorApi.deactivate().then(logout); }}
        className="w-full bg-red-50 text-red-600 rounded-2xl p-4 text-sm font-medium text-left hover:bg-red-100 flex items-center gap-2">
        <AlertCircle size={16} /> Deactivate Account
      </button>
    </div>
  );
}
