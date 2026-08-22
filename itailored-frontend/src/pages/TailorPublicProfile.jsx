import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { MapContainer, TileLayer, Marker, Popup } from 'react-leaflet';
import { tailors as tailorsApi, myTailors as myTailorsApi, orders as ordersApi } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { Star, MapPin, Bookmark, BookmarkCheck, Phone, ShoppingBag, X } from 'lucide-react';

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:8080';

function StarRow({ rating, size = 14, interactive = false, onChange }) {
  const [hovered, setHovered] = useState(0);
  return (
    <span className="flex items-center gap-0.5">
      {[1,2,3,4,5].map(i => (
        <Star key={i} size={size}
          className={`transition-colors ${
            i <= (hovered || Math.round(rating))
              ? 'text-amber-400 fill-amber-400'
              : 'text-gray-200 fill-gray-200'
          } ${interactive ? 'cursor-pointer' : ''}`}
          onMouseEnter={() => interactive && setHovered(i)}
          onMouseLeave={() => interactive && setHovered(0)}
          onClick={() => interactive && onChange?.(i)}
        />
      ))}
    </span>
  );
}

export default function TailorPublicProfile() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [profile, setProfile] = useState(null);
  const [gallery, setGallery] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [isSaved, setIsSaved] = useState(false);
  const [loading, setLoading] = useState(true);
  const [lightbox, setLightbox] = useState(null); // image url
  const [showOrderModal, setShowOrderModal] = useState(false);
  const [showReviewModal, setShowReviewModal] = useState(false);
  const [reviewForm, setReviewForm] = useState({ order_id: '', rating: 5, comment: '' });
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([
      tailorsApi.profile(id),
      tailorsApi.gallery(id),
      tailorsApi.reviews(id),
    ]).then(([p, g, r]) => {
      setProfile(p);
      setGallery(g);
      setReviews(r);
    }).catch(console.error)
      .finally(() => setLoading(false));

    if (user?.role === 'customer') {
      myTailorsApi.list()
        .then(items => setIsSaved(items.some(i => i.tailor.user.id === id)))
        .catch(() => {});
    }
  }, [id, user]);

  async function toggleSave() {
    if (!user || user.role !== 'customer') {
      navigate('/login');
      return;
    }
    try {
      if (isSaved) {
        await myTailorsApi.remove(id);
        setIsSaved(false);
      } else {
        await myTailorsApi.save(id);
        setIsSaved(true);
      }
    } catch (e) { setError(e.message); }
  }

  async function submitReview(e) {
    e.preventDefault();
    setError('');
    try {
      const review = await tailorsApi.postReview(id, reviewForm);
      setReviews(r => [review, ...r]);
      setShowReviewModal(false);
      // refresh rating
      tailorsApi.profile(id).then(setProfile).catch(() => {});
    } catch (e) { setError(e.message); }
  }

  if (loading) return (
    <div className="min-h-screen flex items-center justify-center text-gray-400">
      Loading profile…
    </div>
  );
  if (!profile) return (
    <div className="min-h-screen flex items-center justify-center text-gray-400">
      Tailor not found
    </div>
  );

  const { user: u, avg_rating, review_count } = profile;
  const profileUrl = window.location.href;

  return (
    <div className="min-h-screen bg-gray-50 pb-20">
      {/* Hero */}
      <div className="bg-indigo-600 text-white px-4 pt-10 pb-20 relative">
        <button onClick={() => navigate(-1)} className="text-indigo-200 text-sm mb-4 flex items-center gap-1">
          ← Back
        </button>
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-2xl font-bold">{u.brand_name || u.full_name}</h1>
            {u.brand_name && <p className="text-indigo-200 text-sm">{u.full_name}</p>}
          </div>
          <button onClick={toggleSave}
            className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center hover:bg-white/30 transition-colors">
            {isSaved
              ? <BookmarkCheck size={20} className="text-white" />
              : <Bookmark size={20} className="text-white" />}
          </button>
        </div>

        <div className="flex items-center gap-2 mt-2">
          <StarRow rating={avg_rating || 0} size={16} />
          <span className="text-indigo-100 text-sm">
            {avg_rating ? avg_rating.toFixed(1) : 'No reviews yet'}
            {review_count > 0 && ` · ${review_count} review${review_count !== 1 ? 's' : ''}`}
          </span>
        </div>

        {u.city && (
          <p className="text-indigo-200 text-sm mt-1 flex items-center gap-1">
            <MapPin size={13} /> {u.city}
          </p>
        )}

        {u.categories?.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mt-3">
            {u.categories.map(c => (
              <span key={c} className="text-xs bg-white/20 text-white px-2 py-0.5 rounded-full capitalize">{c}</span>
            ))}
          </div>
        )}
      </div>

      <div className="max-w-2xl mx-auto px-4 -mt-10 space-y-4">
        {/* Action card */}
        <div className="bg-white rounded-2xl shadow-sm p-4 flex gap-3">
          {user?.role === 'customer' && (
            <button onClick={() => setShowOrderModal(true)}
              className="flex-1 bg-indigo-600 text-white rounded-xl py-2.5 text-sm font-semibold flex items-center justify-center gap-2 hover:bg-indigo-700 transition-colors">
              <ShoppingBag size={16} /> Place Order
            </button>
          )}
          {u.phone && (
            <a href={`tel:${u.phone}`}
              className="flex-1 border border-gray-200 text-gray-700 rounded-xl py-2.5 text-sm font-semibold flex items-center justify-center gap-2 hover:bg-gray-50 transition-colors">
              <Phone size={16} /> Call
            </a>
          )}
        </div>

        {/* About */}
        {u.business_description && (
          <div className="bg-white rounded-2xl shadow-sm p-4">
            <h2 className="font-semibold text-gray-800 mb-2">About</h2>
            <p className="text-sm text-gray-600 leading-relaxed">{u.business_description}</p>
          </div>
        )}

        {/* Portfolio gallery */}
        {gallery.length > 0 && (
          <div className="bg-white rounded-2xl shadow-sm p-4">
            <h2 className="font-semibold text-gray-800 mb-3">Portfolio ({gallery.length})</h2>
            <div className="grid grid-cols-3 gap-1.5">
              {gallery.map(item => (
                <button key={item.id} onClick={() => setLightbox(`${API_BASE}${item.image_url}`)}
                  className="aspect-square rounded-lg overflow-hidden bg-gray-100 hover:opacity-90 transition-opacity">
                  <img src={`${API_BASE}${item.image_url}`} alt={item.title}
                    className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Location map */}
        {u.latitude && u.longitude && (
          <div className="bg-white rounded-2xl shadow-sm p-4">
            <h2 className="font-semibold text-gray-800 mb-3 flex items-center gap-2">
              <MapPin size={15} /> Location
            </h2>
            {u.address && <p className="text-sm text-gray-500 mb-2">{u.address}</p>}
            <div className="rounded-xl overflow-hidden h-48">
              <MapContainer
                center={[u.latitude, u.longitude]}
                zoom={15}
                style={{ height: '100%', width: '100%' }}
                scrollWheelZoom={false}
              >
                <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                <Marker position={[u.latitude, u.longitude]}>
                  <Popup>{u.brand_name || u.full_name}</Popup>
                </Marker>
              </MapContainer>
            </div>
            <a
              href={`https://www.google.com/maps/dir/?api=1&destination=${u.latitude},${u.longitude}`}
              target="_blank" rel="noreferrer"
              className="mt-2 block text-center text-sm text-indigo-600 font-medium hover:underline"
            >
              Get directions →
            </a>
          </div>
        )}

        {/* QR Code */}
        <div className="bg-white rounded-2xl shadow-sm p-4">
          <h2 className="font-semibold text-gray-800 mb-3">Share Profile</h2>
          <div className="flex flex-col items-center gap-2">
            <QRCodeSVG value={profileUrl} size={140} />
            <p className="text-xs text-gray-400 text-center">Scan to open this tailor's profile</p>
          </div>
        </div>

        {/* Reviews */}
        <div className="bg-white rounded-2xl shadow-sm p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-semibold text-gray-800">Reviews ({review_count})</h2>
            {user?.role === 'customer' && (
              <button onClick={() => setShowReviewModal(true)}
                className="text-xs text-indigo-600 font-semibold hover:underline">
                + Write a review
              </button>
            )}
          </div>
          {reviews.length === 0 ? (
            <p className="text-sm text-gray-400 text-center py-4">No reviews yet</p>
          ) : (
            <div className="space-y-3">
              {reviews.map(r => (
                <div key={r.id} className="border-b border-gray-50 pb-3 last:border-0 last:pb-0">
                  <div className="flex items-center gap-2">
                    <StarRow rating={r.rating} size={12} />
                    <span className="text-xs text-gray-400">
                      {new Date(r.created_at).toLocaleDateString()}
                    </span>
                  </div>
                  {r.comment && <p className="text-sm text-gray-600 mt-1">{r.comment}</p>}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Lightbox */}
      {lightbox && (
        <div className="fixed inset-0 bg-black/80 z-50 flex items-center justify-center p-4"
          onClick={() => setLightbox(null)}>
          <button className="absolute top-4 right-4 text-white"><X size={24} /></button>
          <img src={lightbox} alt="" className="max-w-full max-h-full rounded-lg object-contain" />
        </div>
      )}

      {/* Review modal */}
      {showReviewModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-end sm:items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-5 w-full max-w-sm">
            <h3 className="font-semibold text-gray-900 mb-4">Write a Review</h3>
            {error && <p className="text-xs text-red-500 mb-2">{error}</p>}
            <form onSubmit={submitReview} className="space-y-3">
              <div>
                <label className="block text-xs text-gray-500 mb-1">Order ID (from your order)</label>
                <input className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm" required
                  placeholder="Paste your order ID"
                  value={reviewForm.order_id}
                  onChange={e => setReviewForm(f => ({...f, order_id: e.target.value}))} />
              </div>
              <div>
                <label className="block text-xs text-gray-500 mb-1">Rating</label>
                <StarRow rating={reviewForm.rating} size={24} interactive onChange={r => setReviewForm(f => ({...f, rating: r}))} />
              </div>
              <div>
                <label className="block text-xs text-gray-500 mb-1">Comment (optional)</label>
                <textarea className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm resize-none" rows={3}
                  value={reviewForm.comment}
                  onChange={e => setReviewForm(f => ({...f, comment: e.target.value}))} />
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={() => setShowReviewModal(false)}
                  className="flex-1 border border-gray-200 text-gray-600 rounded-xl py-2 text-sm">Cancel</button>
                <button type="submit"
                  className="flex-1 bg-indigo-600 text-white rounded-xl py-2 text-sm font-semibold">Submit</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Place order modal */}
      {showOrderModal && (
        <PlaceOrderModal tailorId={id} tailorName={u.brand_name || u.full_name}
          onClose={() => setShowOrderModal(false)} />
      )}
    </div>
  );
}

function PlaceOrderModal({ tailorId, tailorName, onClose }) {
  const [form, setForm] = useState({ garment_type: '', design_notes: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  async function submit(e) {
    e.preventDefault();
    setError(''); setLoading(true);
    try {
      const order = await ordersApi.create({ tailor_id: tailorId, ...form });
      onClose();
      navigate(`/orders/${order.id}`);
    } catch (err) {
      setError(err.message || 'Failed to place order');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-end sm:items-center justify-center p-4">
      <div className="bg-white rounded-2xl p-5 w-full max-w-sm">
        <h3 className="font-semibold text-gray-900 mb-1">Place Order</h3>
        <p className="text-sm text-gray-500 mb-4">with {tailorName}</p>
        {error && <p className="text-xs text-red-500 mb-2">{error}</p>}
        <form onSubmit={submit} className="space-y-3">
          <div>
            <label className="block text-xs text-gray-500 mb-1">Garment Type</label>
            <input className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm" required
              placeholder="e.g. Wedding suit, Agbada, Gown…"
              value={form.garment_type}
              onChange={e => setForm(f => ({...f, garment_type: e.target.value}))} />
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">Design Notes (optional)</label>
            <textarea className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm resize-none" rows={3}
              placeholder="Any specific design details…"
              value={form.design_notes}
              onChange={e => setForm(f => ({...f, design_notes: e.target.value}))} />
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={onClose}
              className="flex-1 border border-gray-200 text-gray-600 rounded-xl py-2 text-sm">Cancel</button>
            <button type="submit" disabled={loading}
              className="flex-1 bg-indigo-600 text-white rounded-xl py-2 text-sm font-semibold disabled:opacity-60">
              {loading ? 'Placing…' : 'Place Order'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
