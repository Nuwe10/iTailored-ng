import React, { useEffect, useState } from 'react'
import { useAuth } from '../context/AuthContext.jsx'
import { useNavigate } from 'react-router-dom'
import { api } from '../api.js'

export default function Shell({ tabs, activeTab, onTabChange, children }) {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [unreadNotifs, setUnreadNotifs] = useState(0)
  const [unreadMessages, setUnreadMessages] = useState(0)

  // Poll unread counts every 15 s
  useEffect(() => {
    const poll = async () => {
      try {
        const notifs = await api.listNotifications()
        setUnreadNotifs(notifs.filter((n) => !n.is_read).length)
      } catch (_) {}

      // For tailor: list all messages and count unread
      if (user?.role === 'tailor') {
        try {
          const msgs = await api.listAllMessages()
          setUnreadMessages(msgs.filter((m) => !m.is_read).length)
        } catch (_) {}
      }
    }

    poll()
    const id = setInterval(poll, 15_000)
    return () => clearInterval(id)
  }, [user?.role])

  // Inject counts into tab labels
  const tabsWithBadges = tabs.map((t) => {
    if (t.key === 'notifications' && unreadNotifs > 0) return { ...t, count: unreadNotifs }
    if (t.key === 'messages' && unreadMessages > 0) return { ...t, count: unreadMessages }
    return t
  })

  return (
    <div>
      {/* ── Header ──────────────────────────────────────────── */}
      <header className="shell-header">
        <div>
          <div className="shell-brand">
            {user?.role === 'tailor' ? (user.brand_name || 'iTailored') : 'iTailored'}
          </div>
          <div className="shell-sub">
            {user?.role === 'tailor' ? 'Tailor dashboard' : 'Customer account'} — {user?.full_name}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          {/* notification bell shortcut */}
          {unreadNotifs > 0 && (
            <button
              className="btn ghost small"
              style={{ color: 'var(--paper)', position: 'relative', padding: '0.4em 0.6em' }}
              onClick={() => onTabChange('notifications')}
              title={`${unreadNotifs} unread notification${unreadNotifs !== 1 ? 's' : ''}`}
            >
              🔔
              <span
                style={{
                  position: 'absolute',
                  top: 0,
                  right: 0,
                  background: 'var(--red)',
                  color: '#fff',
                  fontSize: 9,
                  fontWeight: 800,
                  width: 14,
                  height: 14,
                  borderRadius: '50%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  lineHeight: 1,
                  border: '1.5px solid var(--ink)',
                }}
              >
                {unreadNotifs > 9 ? '9+' : unreadNotifs}
              </span>
            </button>
          )}

          <button
            className="btn secondary small"
            style={{ borderColor: 'rgba(255,255,255,0.3)', color: 'var(--paper)' }}
            onClick={() => { logout(); navigate('/login') }}
          >
            Log out
          </button>
        </div>
      </header>

      {/* ── Nav tabs ────────────────────────────────────────── */}
      <nav className="shell-nav">
        {tabsWithBadges.map((t) => (
          <button
            key={t.key}
            onClick={() => onTabChange(t.key)}
            className={`shell-tab${activeTab === t.key ? ' active' : ''}`}
          >
            {t.icon && <span>{t.icon}</span>}
            {t.label}
            {t.count > 0 && (
              <span className="nav-badge">
                {t.count > 9 ? '9+' : t.count}
              </span>
            )}
          </button>
        ))}
      </nav>

      {/* ── Page content ────────────────────────────────────── */}
      <main style={{ padding: '1.5rem', maxWidth: 1100, margin: '0 auto' }}>
        {children}
      </main>
    </div>
  )
}
