import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { orders as ordersApi, messages as messagesApi } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { CheckCircle, XCircle, DollarSign, Package, Clock, Truck, AlertCircle } from 'lucide-react';
import ChatWindow from '../components/ChatWindow.jsx';

const STATUS_CONFIG = {
  pending:         { label: 'Pending',          color: 'bg-yellow-100 text-yellow-700',  icon: Clock },
  price_set:       { label: 'Price Set',         color: 'bg-blue-100 text-blue-700',      icon: DollarSign },
  payment_pending: { label: 'Payment Pending',   color: 'bg-orange-100 text-orange-700',  icon: AlertCircle },
  accepted:        { label: 'Accepted',          color: 'bg-green-100 text-green-700',    icon: CheckCircle },
  in_progress:     { label: 'In Progress',       color: 'bg-indigo-100 text-indigo-700',  icon: Package },
  ready:           { label: 'Ready',             color: 'bg-purple-100 text-purple-700',  icon: Package },
  completed:       { label: 'Completed',         color: 'bg-green-100 text-green-700',    icon: CheckCircle },
  delivered:       { label: 'Delivered',         color: 'bg-green-100 text-green-700',    icon: Truck },
  declined:        { label: 'Declined',          color: 'bg-red-100 text-red-700',        icon: XCircle },
  cancelled:       { label: 'Cancelled',         color: 'bg-gray-100 text-gray-500',      icon: XCircle },
};

export default function OrderDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [setPrice, setSetPrice] = useState('');
  const [priceLoading, setPriceLoading] = useState(false);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState('details'); // 'details' | 'chat' | 'progress'

  useEffect(() => {
    ordersApi.get(id)
      .then(setOrder)
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, [id]);

  async function handleSetPrice(e) {
    e.preventDefault();
    if (!setPrice || isNaN(setPrice)) return;
    setPriceLoading(true); setError('');
    try {
      const updated = await ordersApi.setPrice(id, parseFloat(setPrice));
      setOrder(updated);
      setSetPrice('');
    } catch (e) { setError(e.message); }
    finally { setPriceLoading(false); }
  }

  async function handleAcceptPrice() {
    setPriceLoading(true); setError('');
    try {
      const updated = await ordersApi.acceptPrice(id);
      setOrder(updated);
    } catch (e) { setError(e.message); }
    finally { setPriceLoading(false); }
  }

  async function handleRejectPrice() {
    setPriceLoading(true); setError('');
    try {
      const updated = await ordersApi.rejectPrice(id);
      setOrder(updated);
    } catch (e) { setError(e.message); }
    finally { setPriceLoading(false); }
  }

  async function handleClearCash() {
    setPriceLoading(true); setError('');
    try {
      await ordersApi.clearCash(id);
      const updated = await ordersApi.get(id);
      setOrder(updated);
    } catch (e) { setError(e.message); }
    finally { setPriceLoading(false); }
  }

  if (loading) return (
    <div className="min-h-screen flex items-center justify-center text-gray-400">Loading order…</div>
  );
  if (!order) return (
    <div className="min-h-screen flex items-center justify-center text-gray-400">{error || 'Order not found'}</div>
  );

  const statusCfg = STATUS_CONFIG[order.status] || { label: order.status, color: 'bg-gray-100 text-gray-600', icon: Clock };
  const StatusIcon = statusCfg.icon;
  const isTailor   = user?.role === 'tailor';
  const isCustomer = user?.role === 'customer';

  return (
    <div className="min-h-screen bg-gray-50 pb-20">
      {/* Header */}
      <div className="bg-white border-b border-gray-100 px-4 py-4 sticky top-0 z-10">
        <button onClick={() => navigate(-1)} className="text-gray-500 text-sm mb-1">← Back</button>
        <div className="flex items-center justify-between">
          <h1 className="font-bold text-gray-900">{order.garment_type}</h1>
          <span className={`text-xs font-semibold px-2.5 py-1 rounded-full flex items-center gap-1 ${statusCfg.color}`}>
            <StatusIcon size={12} /> {statusCfg.label}
          </span>
        </div>
        <p className="text-xs text-gray-400 mt-0.5">Order #{order.id.slice(0,8)}</p>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-gray-100 bg-white">
        {[['details','Details'],['chat','Chat'],['progress','Progress']].map(([key,label]) => (
          <button key={key} onClick={() => setActiveTab(key)}
            className={`flex-1 py-3 text-xs font-semibold transition-colors ${
              activeTab === key ? 'border-b-2 border-indigo-600 text-indigo-600' : 'text-gray-500'
            }`}>
            {label}
          </button>
        ))}
      </div>

      {error && (
        <div className="mx-4 mt-4 bg-red-50 border border-red-100 text-red-600 rounded-xl px-4 py-3 text-sm">
          {error}
        </div>
      )}

      {/* ── DETAILS TAB ── */}
      {activeTab === 'details' && (
        <div className="max-w-xl mx-auto px-4 py-5 space-y-4">
          {/* Order info */}
          <div className="bg-white rounded-2xl shadow-sm p-4 space-y-2">
            <div className="flex justify-between text-sm">
              <span className="text-gray-500">Customer</span>
              <span className="font-medium">{order.customer_name}</span>
            </div>
            {order.design_notes && (
              <div className="flex justify-between text-sm">
                <span className="text-gray-500">Notes</span>
                <span className="font-medium text-right max-w-[60%]">{order.design_notes}</span>
              </div>
            )}
            {order.predicted_delivery_date && (
              <div className="flex justify-between text-sm">
                <span className="text-gray-500">Est. Delivery</span>
                <span className="font-medium">{order.predicted_delivery_date}</span>
              </div>
            )}
            <div className="flex justify-between text-sm">
              <span className="text-gray-500">Placed</span>
              <span className="font-medium">{new Date(order.placed_at).toLocaleDateString()}</span>
            </div>
          </div>

          {/* Pricing card */}
          <div className="bg-white rounded-2xl shadow-sm p-4">
            <h2 className="font-semibold text-gray-800 mb-3 flex items-center gap-2">
              <DollarSign size={16} className="text-indigo-600" /> Pricing
            </h2>

            {/* Existing price */}
            {order.price && (
              <div className="flex justify-between items-center mb-2">
                <span className="text-sm text-gray-500">Agreed Price</span>
                <span className="font-bold text-xl text-gray-900">₦{order.price}</span>
              </div>
            )}

            {/* Proposed price — customer sees accept/reject */}
            {order.proposed_price && isCustomer && order.status === 'price_set' && (
              <div className="bg-blue-50 border border-blue-100 rounded-xl p-3 mb-3">
                <p className="text-sm text-gray-600 mb-1">Proposed price from your tailor:</p>
                <p className="text-2xl font-bold text-blue-700 mb-3">₦{order.proposed_price}</p>
                <div className="flex gap-2">
                  <button onClick={handleRejectPrice} disabled={priceLoading}
                    className="flex-1 border border-red-200 text-red-600 rounded-xl py-2 text-sm font-semibold hover:bg-red-50 disabled:opacity-60 flex items-center justify-center gap-1">
                    <XCircle size={14} /> Reject
                  </button>
                  <button onClick={handleAcceptPrice} disabled={priceLoading}
                    className="flex-1 bg-green-600 text-white rounded-xl py-2 text-sm font-semibold hover:bg-green-700 disabled:opacity-60 flex items-center justify-center gap-1">
                    <CheckCircle size={14} /> Accept
                  </button>
                </div>
              </div>
            )}

            {/* Proposed price — tailor sees info */}
            {order.proposed_price && isTailor && order.status === 'price_set' && (
              <div className="bg-blue-50 border border-blue-100 rounded-xl p-3 mb-3">
                <p className="text-sm text-gray-600">Waiting for customer to accept:</p>
                <p className="text-2xl font-bold text-blue-700">₦{order.proposed_price}</p>
              </div>
            )}

            {/* Tailor: set/change price form */}
            {isTailor && !['completed','delivered','cancelled'].includes(order.status) && (
              <form onSubmit={handleSetPrice} className="flex gap-2 mt-2">
                <div className="relative flex-1">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">₦</span>
                  <input
                    type="number" min="0" step="0.01"
                    className="w-full border border-gray-200 rounded-xl pl-7 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300"
                    placeholder={order.proposed_price ? 'Update price' : 'Set price'}
                    value={setPrice}
                    onChange={e => setSetPrice(e.target.value)}
                  />
                </div>
                <button type="submit" disabled={priceLoading || !setPrice}
                  className="bg-indigo-600 text-white rounded-xl px-4 py-2 text-sm font-semibold hover:bg-indigo-700 disabled:opacity-60">
                  {priceLoading ? '…' : 'Set'}
                </button>
              </form>
            )}

            {/* Tailor: clear cash payment */}
            {isTailor && order.price && ['payment_pending','accepted','price_set'].includes(order.status) && (
              <button onClick={handleClearCash} disabled={priceLoading}
                className="mt-3 w-full border border-green-200 text-green-700 rounded-xl py-2.5 text-sm font-semibold hover:bg-green-50 disabled:opacity-60">
                ✓ Mark Cash Payment Received (₦{order.price})
              </button>
            )}
          </div>

          {/* Status controls for tailor */}
          {isTailor && (
            <StatusControls order={order} onUpdate={setOrder} />
          )}
        </div>
      )}

      {/* ── CHAT TAB ── */}
      {activeTab === 'chat' && (
        <div className="h-[calc(100vh-160px)]">
          <ChatWindow orderId={id} />
        </div>
      )}

      {/* ── PROGRESS TAB ── */}
      {activeTab === 'progress' && (
        <ProgressTab orderId={id} isTailor={isTailor} />
      )}
    </div>
  );
}

function StatusControls({ order, onUpdate }) {
  const TRANSITIONS = {
    pending:         ['accepted', 'declined'],
    accepted:        ['in_progress', 'cancelled'],
    payment_pending: ['in_progress'],
    in_progress:     ['ready'],
    ready:           ['completed'],
    completed:       ['delivered'],
  };
  const available = TRANSITIONS[order.status] || [];
  const [loading, setLoading] = useState(false);

  async function change(status) {
    setLoading(true);
    try {
      const updated = await ordersApi.updateStatus(order.id, { status });
      onUpdate(updated);
    } catch (e) { alert(e.message); }
    finally { setLoading(false); }
  }

  if (available.length === 0) return null;

  return (
    <div className="bg-white rounded-2xl shadow-sm p-4">
      <h2 className="font-semibold text-gray-800 mb-3">Update Status</h2>
      <div className="flex flex-wrap gap-2">
        {available.map(s => (
          <button key={s} onClick={() => change(s)} disabled={loading}
            className="border border-gray-200 text-gray-700 rounded-xl px-3 py-1.5 text-sm capitalize hover:bg-gray-50 disabled:opacity-60">
            → {s.replace('_', ' ')}
          </button>
        ))}
      </div>
    </div>
  );
}

function ProgressTab({ orderId, isTailor }) {
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({ stage: 'cutting', remarks: '' });
  const STAGES = ['order_received','cutting','designing','stitching','finishing','ready_for_pickup'];

  useEffect(() => {
    ordersApi.progress(orderId).then(setEntries).finally(() => setLoading(false));
  }, [orderId]);

  async function addProgress(e) {
    e.preventDefault();
    try {
      const entry = await ordersApi.addProgress(orderId, form);
      setEntries(p => [...p, entry]);
      setForm(f => ({...f, remarks: ''}));
    } catch (err) { alert(err.message); }
  }

  if (loading) return <div className="text-center py-10 text-gray-400">Loading…</div>;

  return (
    <div className="max-w-xl mx-auto px-4 py-5 space-y-4">
      <div className="space-y-2">
        {entries.map(e => (
          <div key={e.id} className="bg-white rounded-xl shadow-sm p-3 flex items-start gap-3">
            <div className="w-2 h-2 rounded-full bg-indigo-500 mt-1.5 flex-shrink-0" />
            <div>
              <p className="text-sm font-medium text-gray-800 capitalize">{e.stage.replace('_',' ')}</p>
              {e.remarks && <p className="text-xs text-gray-500">{e.remarks}</p>}
              <p className="text-xs text-gray-300">{new Date(e.created_at).toLocaleString()}</p>
            </div>
          </div>
        ))}
      </div>

      {isTailor && (
        <form onSubmit={addProgress} className="bg-white rounded-2xl shadow-sm p-4 space-y-3">
          <h3 className="font-semibold text-gray-800 text-sm">Add Progress Update</h3>
          <select className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"
            value={form.stage} onChange={e => setForm(f => ({...f, stage: e.target.value}))}>
            {STAGES.map(s => <option key={s} value={s}>{s.replace('_',' ')}</option>)}
          </select>
          <input className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" placeholder="Remarks (optional)"
            value={form.remarks} onChange={e => setForm(f => ({...f, remarks: e.target.value}))} />
          <button type="submit" className="w-full bg-indigo-600 text-white rounded-xl py-2 text-sm font-semibold">
            Add Update
          </button>
        </form>
      )}
    </div>
  );
}
