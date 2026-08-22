import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { orders as ordersApi } from '../api.js';
import { ShoppingBag, Search, Bookmark, Image, ChevronRight, DollarSign } from 'lucide-react';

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

export default function CustomerDashboard() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    ordersApi.list()
      .then(setOrders)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  // Highlight orders needing action (price_set = customer must accept/reject)
  const actionRequired = orders.filter(o => o.status === 'price_set');

  return (
    <div className="min-h-screen bg-gray-50 pb-20">
      {/* Header */}
      <div className="bg-indigo-600 text-white px-4 pt-10 pb-8">
        <div className="flex justify-between items-start">
          <div>
            <h1 className="text-xl font-bold">Hi, {user?.full_name?.split(' ')[0]} 👋</h1>
            <p className="text-indigo-200 text-sm">Find your perfect tailor</p>
          </div>
          <button onClick={logout} className="text-indigo-200 text-sm hover:text-white">Logout</button>
        </div>
      </div>

      <div className="max-w-xl mx-auto px-4 -mt-4 space-y-4">
        {/* Quick actions */}
        <div className="grid grid-cols-2 gap-3">
          {[
            { to: '/browse',   icon: Search,   label: 'Browse Tailors',  color: 'bg-white' },
            { to: '/my-tailors', icon: Bookmark, label: 'My Tailors',    color: 'bg-white' },
            { to: '/gallery',  icon: Image,    label: 'Gallery',          color: 'bg-white' },
          ].map(({ to, icon: Icon, label }) => (
            <Link key={to} to={to}
              className="bg-white rounded-2xl shadow-sm p-4 flex items-center gap-3 hover:bg-gray-50 transition-colors">
              <div className="w-9 h-9 bg-indigo-50 rounded-xl flex items-center justify-center">
                <Icon size={16} className="text-indigo-600" />
              </div>
              <span className="text-sm font-medium text-gray-800">{label}</span>
            </Link>
          ))}
        </div>

        {/* Action required banner */}
        {actionRequired.length > 0 && (
          <div className="bg-blue-50 border border-blue-100 rounded-2xl p-4">
            <p className="text-sm font-semibold text-blue-800 flex items-center gap-2">
              <DollarSign size={16} />
              {actionRequired.length} order{actionRequired.length > 1 ? 's' : ''} awaiting your price decision
            </p>
            {actionRequired.map(o => (
              <button key={o.id} onClick={() => navigate(`/orders/${o.id}`)}
                className="mt-2 w-full bg-blue-600 text-white rounded-xl py-2 text-sm font-semibold hover:bg-blue-700">
                Review price for: {o.garment_type} (₦{o.proposed_price})
              </button>
            ))}
          </div>
        )}

        {/* Orders list */}
        <div>
          <h2 className="font-semibold text-gray-800 mb-3 flex items-center gap-2">
            <ShoppingBag size={16} className="text-indigo-600" /> My Orders
          </h2>
          {loading ? (
            <p className="text-center text-gray-400 py-8">Loading orders…</p>
          ) : orders.length === 0 ? (
            <div className="bg-white rounded-2xl shadow-sm p-8 text-center">
              <ShoppingBag size={32} className="mx-auto text-gray-200 mb-3" />
              <p className="text-gray-600 font-medium">No orders yet</p>
              <p className="text-sm text-gray-400 mt-1 mb-4">Browse tailors to place your first order</p>
              <Link to="/browse" className="bg-indigo-600 text-white px-5 py-2 rounded-xl text-sm font-semibold">
                Browse Tailors
              </Link>
            </div>
          ) : (
            <div className="space-y-2">
              {orders.map(o => (
                <button key={o.id} onClick={() => navigate(`/orders/${o.id}`)}
                  className="w-full bg-white rounded-2xl shadow-sm p-4 flex items-center gap-3 text-left hover:bg-gray-50 transition-colors">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-semibold text-gray-900 text-sm truncate">{o.garment_type}</p>
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium flex-shrink-0 ${STATUS_COLORS[o.status] || 'bg-gray-100 text-gray-500'}`}>
                        {o.status.replace('_', ' ')}
                      </span>
                    </div>
                    {o.proposed_price && o.status === 'price_set' && (
                      <p className="text-xs text-blue-600 mt-0.5 font-medium">
                        Tailor proposed ₦{o.proposed_price} — tap to respond
                      </p>
                    )}
                    {o.price && (
                      <p className="text-xs text-gray-400 mt-0.5">₦{o.price}</p>
                    )}
                    <p className="text-xs text-gray-300 mt-0.5">
                      {new Date(o.placed_at).toLocaleDateString()}
                    </p>
                  </div>
                  <ChevronRight size={16} className="text-gray-300 flex-shrink-0" />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
