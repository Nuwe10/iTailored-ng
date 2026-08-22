import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { gallery as galleryApi } from '../api.js';
import { X } from 'lucide-react';

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:8080';

export default function GlobalGallery() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [lightbox, setLightbox] = useState(null);

  useEffect(() => {
    galleryApi.global()
      .then(setItems)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  if (loading) return (
    <div className="min-h-screen flex items-center justify-center text-gray-400">Loading gallery…</div>
  );

  return (
    <div className="min-h-screen bg-gray-50 pb-10">
      <div className="bg-white border-b border-gray-100 px-4 py-5">
        <h1 className="text-xl font-bold text-gray-900">Gallery</h1>
        <p className="text-sm text-gray-500">Designs from all tailors on iTailored</p>
      </div>

      {items.length === 0 ? (
        <div className="text-center py-20 text-gray-400">
          <p className="text-4xl mb-3">🖼️</p>
          <p className="font-medium">No gallery items yet</p>
        </div>
      ) : (
        <div className="max-w-3xl mx-auto px-4 py-4">
          {/* Masonry-style grid */}
          <div className="columns-2 sm:columns-3 gap-3 space-y-0">
            {items.map(item => (
              <div key={item.id} className="break-inside-avoid mb-3 group">
                <button
                  onClick={() => setLightbox(item)}
                  className="w-full rounded-2xl overflow-hidden bg-gray-100 block relative"
                >
                  <img
                    src={`${API_BASE}${item.image_url}`}
                    alt={item.title}
                    className="w-full object-cover group-hover:scale-105 transition-transform duration-300"
                    loading="lazy"
                  />
                  {/* Attribution overlay */}
                  <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/60 to-transparent px-3 py-2 opacity-0 group-hover:opacity-100 transition-opacity">
                    <p className="text-white text-xs font-semibold truncate">
                      {item.brand_name || item.tailor_username}
                    </p>
                    {item.brand_name && (
                      <p className="text-white/70 text-xs truncate">@{item.tailor_username}</p>
                    )}
                  </div>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Lightbox */}
      {lightbox && (
        <div
          className="fixed inset-0 bg-black/90 z-50 flex flex-col items-center justify-center p-4"
          onClick={() => setLightbox(null)}
        >
          <button className="absolute top-4 right-4 text-white/80 hover:text-white">
            <X size={28} />
          </button>
          <img
            src={`${API_BASE}${lightbox.image_url}`}
            alt={lightbox.title}
            className="max-w-full max-h-[80vh] rounded-xl object-contain"
            onClick={e => e.stopPropagation()}
          />
          {/* Caption + tailor link */}
          <div className="mt-4 text-center" onClick={e => e.stopPropagation()}>
            <p className="text-white font-semibold">{lightbox.title}</p>
            {lightbox.description && (
              <p className="text-white/60 text-sm mt-1">{lightbox.description}</p>
            )}
            <Link
              to={`/tailors/${lightbox.tailor_id}`}
              className="mt-2 inline-block text-indigo-300 text-sm hover:underline"
              onClick={() => setLightbox(null)}
            >
              View {lightbox.brand_name || lightbox.tailor_username}'s full profile →
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
