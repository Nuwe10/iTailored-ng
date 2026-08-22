import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { myTailors as myTailorsApi } from '../api.js';
import { Star, MapPin, BookmarkX, ChevronRight } from 'lucide-react';

export default function MyTailors() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    myTailorsApi.list()
      .then(setItems)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  async function remove(tailorId) {
    await myTailorsApi.remove(tailorId);
    setItems(i => i.filter(x => x.tailor.user.id !== tailorId));
  }

  if (loading) return (
    <div className="min-h-screen flex items-center justify-center text-gray-400">Loading…</div>
  );

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="bg-white border-b border-gray-100 px-4 py-5">
        <h1 className="text-xl font-bold text-gray-900">My Tailors</h1>
        <p className="text-sm text-gray-500">Your saved tailor collection</p>
      </div>

      <div className="max-w-2xl mx-auto px-4 py-6">
        {items.length === 0 ? (
          <div className="text-center py-20">
            <p className="text-4xl mb-3">🧵</p>
            <p className="font-semibold text-gray-700">No saved tailors yet</p>
            <p className="text-sm text-gray-400 mt-1 mb-6">Bookmark tailors while browsing to add them here</p>
            <Link to="/browse" className="bg-indigo-600 text-white px-6 py-2.5 rounded-xl text-sm font-semibold hover:bg-indigo-700">
              Browse Tailors
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            {items.map(({ tailor: t, saved_at }) => (
              <div key={t.user.id} className="bg-white rounded-2xl shadow-sm border border-gray-100 p-4 flex items-center gap-4">
                <div className="w-12 h-12 rounded-xl bg-indigo-100 flex items-center justify-center text-indigo-600 font-bold text-lg flex-shrink-0">
                  {(t.user.brand_name || t.user.full_name)[0].toUpperCase()}
                </div>

                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-gray-900 text-sm">{t.user.brand_name || t.user.full_name}</p>
                  {t.user.brand_name && <p className="text-xs text-gray-400">{t.user.full_name}</p>}
                  <div className="flex items-center gap-1 mt-0.5">
                    {[1,2,3,4,5].map(i => (
                      <Star key={i} size={11}
                        className={i <= Math.round(t.avg_rating || 0) ? 'text-amber-400 fill-amber-400' : 'text-gray-200 fill-gray-200'} />
                    ))}
                    <span className="text-xs text-gray-400 ml-0.5">
                      {t.avg_rating ? t.avg_rating.toFixed(1) : 'No rating'}
                    </span>
                  </div>
                  {t.user.city && (
                    <p className="text-xs text-gray-400 flex items-center gap-1 mt-0.5">
                      <MapPin size={10} />{t.user.city}
                    </p>
                  )}
                  <p className="text-xs text-gray-300 mt-0.5">
                    Saved {new Date(saved_at).toLocaleDateString()}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button onClick={() => remove(t.user.id)}
                    className="w-8 h-8 rounded-full bg-red-50 flex items-center justify-center hover:bg-red-100 transition-colors"
                    title="Remove from list">
                    <BookmarkX size={15} className="text-red-400" />
                  </button>
                  <Link to={`/tailors/${t.user.id}`}
                    className="w-8 h-8 bg-indigo-50 rounded-full flex items-center justify-center hover:bg-indigo-100 transition-colors">
                    <ChevronRight size={15} className="text-indigo-600" />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
