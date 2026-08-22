import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { tailors as tailorsApi, myTailors as myTailorsApi } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { Search, MapPin, Star, Bookmark, BookmarkCheck, ChevronRight } from 'lucide-react';

function StarRow({ rating, size = 14 }) {
  return (
    <span className="flex items-center gap-0.5">
      {[1,2,3,4,5].map(i => (
        <Star key={i} size={size}
          className={i <= Math.round(rating) ? 'text-amber-400 fill-amber-400' : 'text-gray-200 fill-gray-200'} />
      ))}
    </span>
  );
}

export default function BrowseTailors() {
  const { user } = useAuth();
  const [tailorList, setTailorList] = useState([]);
  const [saved, setSaved]     = useState(new Set());
  const [search, setSearch]   = useState('');
  const [city, setCity]       = useState('');
  const [loading, setLoading] = useState(true);
  const [searchInput, setSearchInput] = useState('');
  const [cityInput, setCityInput]     = useState('');

  useEffect(() => {
    setLoading(true);
    tailorsApi.list({ search: search || undefined, city: city || undefined })
      .then(setTailorList)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [search, city]);

  // Load watchlist if customer is logged in
  useEffect(() => {
    if (user?.role === 'customer') {
      myTailorsApi.list()
        .then(items => setSaved(new Set(items.map(i => i.tailor.id))))
        .catch(() => {});
    }
  }, [user]);

  async function toggleSave(tailorId) {
    if (!user || user.role !== 'customer') return;
    try {
      if (saved.has(tailorId)) {
        await myTailorsApi.remove(tailorId);
        setSaved(s => { const n = new Set(s); n.delete(tailorId); return n; });
      } else {
        await myTailorsApi.save(tailorId);
        setSaved(s => new Set([...s, tailorId]));
      }
    } catch (e) { console.error(e); }
  }

  function handleSearch(e) {
    e.preventDefault();
    setSearch(searchInput.trim());
    setCity(cityInput.trim());
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <div className="bg-indigo-600 text-white px-4 pt-10 pb-16">
        <h1 className="text-2xl font-bold mb-1">Find a Tailor</h1>
        <p className="text-indigo-200 text-sm">Browse tailors by location or brand name</p>
      </div>

      {/* Search bar — overlaps header */}
      <div className="max-w-2xl mx-auto px-4 -mt-8">
        <form onSubmit={handleSearch} className="bg-white rounded-2xl shadow-lg p-4 space-y-3">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                className="w-full border border-gray-200 rounded-lg pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300"
                placeholder="Search by brand name…"
                value={searchInput}
                onChange={e => setSearchInput(e.target.value)}
              />
            </div>
            <div className="relative flex-1">
              <MapPin size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                className="w-full border border-gray-200 rounded-lg pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300"
                placeholder="City / area…"
                value={cityInput}
                onChange={e => setCityInput(e.target.value)}
              />
            </div>
          </div>
          <button className="w-full bg-indigo-600 text-white rounded-lg py-2 text-sm font-semibold hover:bg-indigo-700 transition-colors">
            Search
          </button>
        </form>
      </div>

      {/* Results */}
      <div className="max-w-2xl mx-auto px-4 py-6">
        {loading ? (
          <div className="text-center py-16 text-gray-400">Loading tailors…</div>
        ) : tailorList.length === 0 ? (
          <div className="text-center py-16 text-gray-400">
            <p className="text-lg font-medium">No tailors found</p>
            <p className="text-sm mt-1">Try adjusting your search or city filter</p>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-xs text-gray-500">{tailorList.length} tailor{tailorList.length !== 1 ? 's' : ''} found</p>
            {tailorList.map(t => (
              <div key={t.user.id} className="bg-white rounded-2xl shadow-sm border border-gray-100 p-4 flex items-center gap-4">
                {/* Avatar */}
                <div className="w-14 h-14 rounded-xl bg-indigo-100 flex items-center justify-center text-indigo-600 font-bold text-xl flex-shrink-0">
                  {(t.user.brand_name || t.user.full_name)[0].toUpperCase()}
                </div>

                {/* Info */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-gray-900 text-sm leading-tight">
                        {t.user.brand_name || t.user.full_name}
                      </p>
                      {t.user.brand_name && (
                        <p className="text-xs text-gray-500">{t.user.full_name}</p>
                      )}
                    </div>
                    {/* Watchlist button */}
                    {user?.role === 'customer' && (
                      <button onClick={() => toggleSave(t.user.id)}
                        className="flex-shrink-0 text-gray-400 hover:text-indigo-600 transition-colors">
                        {saved.has(t.user.id)
                          ? <BookmarkCheck size={18} className="text-indigo-600" />
                          : <Bookmark size={18} />}
                      </button>
                    )}
                  </div>

                  {/* Rating */}
                  <div className="flex items-center gap-1.5 mt-1">
                    <StarRow rating={t.avg_rating || 0} />
                    <span className="text-xs text-gray-500">
                      {t.avg_rating ? t.avg_rating.toFixed(1) : 'No rating'}
                      {t.review_count > 0 && ` (${t.review_count})`}
                    </span>
                  </div>

                  {/* Location & categories */}
                  {t.user.city && (
                    <p className="text-xs text-gray-400 mt-1 flex items-center gap-1">
                      <MapPin size={11} /> {t.user.city}
                    </p>
                  )}
                  {t.user.categories?.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-1.5">
                      {t.user.categories.slice(0,3).map(c => (
                        <span key={c} className="text-xs bg-indigo-50 text-indigo-600 px-1.5 py-0.5 rounded-full capitalize">{c}</span>
                      ))}
                      {t.user.categories.length > 3 && (
                        <span className="text-xs text-gray-400">+{t.user.categories.length - 3} more</span>
                      )}
                    </div>
                  )}
                </div>

                {/* CTA */}
                <Link to={`/tailors/${t.user.id}`}
                  className="flex-shrink-0 w-8 h-8 bg-indigo-50 rounded-full flex items-center justify-center hover:bg-indigo-100 transition-colors">
                  <ChevronRight size={16} className="text-indigo-600" />
                </Link>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
