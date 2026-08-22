import React, { useEffect, useState, useCallback } from 'react'
import { API_URL } from '../api.js'

// ── Full-page lightbox ────────────────────────────────────────────
function GalleryLightbox({ items, startIndex, onClose, onSelect, selectedId }) {
  const [idx, setIdx] = useState(startIndex)
  const item = items[idx]

  const prev = useCallback(() => setIdx((i) => (i - 1 + items.length) % items.length), [items.length])
  const next = useCallback(() => setIdx((i) => (i + 1) % items.length), [items.length])

  // Keyboard navigation
  useEffect(() => {
    const handler = (e) => {
      if (e.key === 'Escape')      onClose()
      if (e.key === 'ArrowRight')  next()
      if (e.key === 'ArrowLeft')   prev()
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [onClose, next, prev])

  if (!item) return null

  const imgSrc = item.image_url.startsWith('http') ? item.image_url : `${API_URL}${item.image_url}`
  const isSelected = selectedId === item.id

  return (
    <div
      style={{
        position: 'fixed', inset: 0,
        background: 'rgba(10,12,20,0.96)',
        zIndex: 1000,
        display: 'flex',
        flexDirection: 'column',
        animation: 'fadeIn 0.2s ease',
      }}
    >
      {/* ── Top bar ── */}
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '1rem 1.5rem',
        borderBottom: '1px solid rgba(255,255,255,0.08)',
        flexShrink: 0,
      }}>
        <div style={{ color: '#fff' }}>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.1rem', fontWeight: 600 }}>{item.title}</div>
          <div style={{ fontSize: 12, opacity: 0.5, textTransform: 'capitalize', marginTop: 2 }}>
            {item.category} · {idx + 1} of {items.length}
          </div>
        </div>
        <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center' }}>
          {/* Select design button — only shown when onSelect is provided */}
          {onSelect && (
            <button
              className="btn gold"
              style={{ fontSize: 13 }}
              onClick={() => { onSelect(item); onClose() }}
            >
              {isSelected ? '✓ Selected' : '🎨 Select this design'}
            </button>
          )}
          {/* Back / close */}
          <button
            className="btn secondary small"
            style={{ borderColor: 'rgba(255,255,255,0.3)', color: '#fff', background: 'rgba(255,255,255,0.08)' }}
            onClick={onClose}
          >
            ← Back
          </button>
        </div>
      </div>

      {/* ── Main image area ── */}
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative', overflow: 'hidden' }}>
        {/* Previous button */}
        {items.length > 1 && (
          <button
            onClick={prev}
            style={{
              position: 'absolute', left: '1rem', top: '50%', transform: 'translateY(-50%)',
              background: 'rgba(255,255,255,0.12)', border: 'none', color: '#fff',
              width: 48, height: 48, borderRadius: '50%', fontSize: 22, cursor: 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              backdropFilter: 'blur(4px)', transition: 'background 0.15s', zIndex: 2,
            }}
            onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(255,255,255,0.25)'}
            onMouseLeave={(e) => e.currentTarget.style.background = 'rgba(255,255,255,0.12)'}
            aria-label="Previous"
          >
            ‹
          </button>
        )}

        <img
          key={item.id}
          src={imgSrc}
          alt={item.title}
          style={{
            maxWidth: '80vw', maxHeight: '72vh',
            objectFit: 'contain',
            borderRadius: 12,
            boxShadow: '0 20px 60px rgba(0,0,0,0.5)',
            animation: 'scaleIn 0.2s ease',
            userSelect: 'none',
          }}
          draggable={false}
        />

        {/* Next button */}
        {items.length > 1 && (
          <button
            onClick={next}
            style={{
              position: 'absolute', right: '1rem', top: '50%', transform: 'translateY(-50%)',
              background: 'rgba(255,255,255,0.12)', border: 'none', color: '#fff',
              width: 48, height: 48, borderRadius: '50%', fontSize: 22, cursor: 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              backdropFilter: 'blur(4px)', transition: 'background 0.15s', zIndex: 2,
            }}
            onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(255,255,255,0.25)'}
            onMouseLeave={(e) => e.currentTarget.style.background = 'rgba(255,255,255,0.12)'}
            aria-label="Next"
          >
            ›
          </button>
        )}
      </div>

      {/* ── Description + dot indicators ── */}
      <div style={{
        textAlign: 'center', padding: '1rem 1.5rem 1.5rem',
        flexShrink: 0, borderTop: '1px solid rgba(255,255,255,0.06)',
      }}>
        {item.description && (
          <p style={{ color: 'rgba(255,255,255,0.55)', fontSize: 14, margin: '0 0 0.75rem' }}>
            {item.description}
          </p>
        )}
        {/* Dot indicators */}
        {items.length > 1 && (
          <div style={{ display: 'flex', justifyContent: 'center', gap: '0.4rem' }}>
            {items.map((_, i) => (
              <button
                key={i}
                onClick={() => setIdx(i)}
                style={{
                  width: i === idx ? 20 : 8, height: 8,
                  borderRadius: 999, border: 'none',
                  background: i === idx ? 'var(--gold)' : 'rgba(255,255,255,0.25)',
                  cursor: 'pointer', transition: 'all 0.2s ease', padding: 0,
                }}
                aria-label={`Go to image ${i + 1}`}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

// ── Masonry gallery grid (Pexels-style) ──────────────────────────
export default function GalleryGrid({ items, onSelect, onDelete, selectedId }) {
  const [lightboxIdx, setLightboxIdx] = useState(null)

  if (!items.length) {
    return (
      <div className="empty-state">
        <div className="empty-icon">🖼️</div>
        <p>No designs here yet.</p>
      </div>
    )
  }

  return (
    <>
      {/*
        CSS `columns` gives us Pexels-style masonry: images keep their natural
        aspect ratio, they fill the column width, and tall photos don't get
        cropped. `break-inside: avoid` on each tile prevents mid-card column breaks.
      */}
      <div className="masonry-grid">
        {items.map((item, i) => {
          const imgSrc = item.image_url.startsWith('http')
            ? item.image_url
            : `${API_URL}${item.image_url}`
          const isSelected = selectedId === item.id

          return (
            <div
              key={item.id}
              className={`masonry-tile${isSelected ? ' selected' : ''}`}
            >
              {/* ── Photo ── */}
              <div
                className="masonry-tile-img-wrap"
                onClick={() => setLightboxIdx(i)}
                role="button"
                tabIndex={0}
                aria-label={`Open ${item.title}`}
                onKeyDown={(e) => e.key === 'Enter' && setLightboxIdx(i)}
              >
                <img
                  src={imgSrc}
                  alt={item.title}
                  loading="lazy"
                  className="masonry-tile-img"
                />

                {/* Hover overlay with title + actions */}
                <div className="masonry-tile-overlay">
                  <div className="masonry-tile-info">
                    <span className="masonry-tile-title">{item.title}</span>
                    <span className="masonry-tile-cat">{item.category}</span>
                  </div>

                  <div className="masonry-tile-actions" onClick={(e) => e.stopPropagation()}>
                    {onSelect && (
                      <button
                        className={`btn small ${isSelected ? 'sage' : 'gold'}`}
                        style={{ fontSize: 12 }}
                        onClick={() => onSelect(item)}
                      >
                        {isSelected ? '✓ Selected' : 'Select'}
                      </button>
                    )}
                    {onDelete && (
                      <button
                        className="btn danger small"
                        style={{ fontSize: 12 }}
                        onClick={() => onDelete(item)}
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </div>

                {/* Selected badge */}
                {isSelected && (
                  <div className="masonry-tile-badge">✓ Selected</div>
                )}
              </div>
            </div>
          )
        })}
      </div>

      {lightboxIdx !== null && (
        <GalleryLightbox
          items={items}
          startIndex={lightboxIdx}
          onClose={() => setLightboxIdx(null)}
          onSelect={onSelect}
          selectedId={selectedId}
        />
      )}
    </>
  )
}
