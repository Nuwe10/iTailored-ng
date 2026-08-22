import React, { useEffect, useRef, useState } from 'react'
import { api, API_URL } from '../api.js'
import { useAuth } from '../context/AuthContext.jsx'
import StatusPill from './StatusPill.jsx'

// ── Paystack inline JS loader (cached) ────────────────────────────
function loadPaystackScript() {
  return new Promise((resolve) => {
    if (window.PaystackPop) { resolve(); return }
    const script = document.createElement('script')
    script.src = 'https://js.paystack.co/v1/inline.js'
    script.onload = resolve
    document.head.appendChild(script)
  })
}

const STAGES = [
  { key: 'cutting',          label: 'Cutting',         icon: '✂️' },
  { key: 'designing',        label: 'Designing',        icon: '✏️' },
  { key: 'stitching',        label: 'Stitching',        icon: '🧵' },
  { key: 'finishing',        label: 'Finishing',        icon: '🪡' },
  { key: 'ready_for_pickup', label: 'Ready for pickup', icon: '📦' },
]

// ── Design image lightbox ─────────────────────────────────────────
function Lightbox({ src, alt, onClose }) {
  useEffect(() => {
    const handler = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [onClose])

  return (
    <div className="lightbox-overlay" onClick={onClose}>
      <button className="lightbox-close" onClick={onClose} aria-label="Close">✕</button>
      <img src={src} alt={alt} onClick={(e) => e.stopPropagation()} />
    </div>
  )
}

// ── Accept-order modal (tailor) ───────────────────────────────────
function AcceptModal({ order, onConfirm, onCancel, busy }) {
  const [price, setPrice] = useState(order.price ? String(order.price) : '')
  const inputRef = useRef(null)

  useEffect(() => { inputRef.current?.focus() }, [])

  const handleSubmit = (e) => {
    e.preventDefault()
    onConfirm(price ? Number(price) : null)
  }

  return (
    <div
      style={{
        position: 'fixed', inset: 0,
        background: 'rgba(10,12,20,0.7)',
        zIndex: 500,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: '1rem',
        animation: 'fadeIn 0.18s ease',
      }}
      onClick={onCancel}
    >
      <div
        className="card elevated slide-up"
        style={{ maxWidth: 420, width: '100%', padding: '2rem' }}
        onClick={(e) => e.stopPropagation()}
      >
        <h3 style={{ marginBottom: '0.5rem' }}>✓ Accept order</h3>
        <p style={{ fontSize: 14, color: 'var(--text-dim)', marginBottom: '1.5rem' }}>
          Set your charge for this order. The customer will be prompted to pay after accepting.
        </p>

        {/* Order summary */}
        <div style={{
          background: 'var(--paper-dim)', borderRadius: 'var(--radius-sm)',
          padding: '0.75rem 1rem', marginBottom: '1.5rem',
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        }}>
          <div>
            <div style={{ fontWeight: 700 }}>{order.garment_type}</div>
            <div style={{ fontSize: 13, color: 'var(--text-dim)' }}>for {order.customer_name}</div>
          </div>
          {order.predicted_delivery_date && (
            <div style={{ fontSize: 12, color: 'var(--text-dim)', textAlign: 'right' }}>
              📅 {order.predicted_delivery_date}
            </div>
          )}
        </div>

        <form onSubmit={handleSubmit}>
          <div className="input-group">
            <label>Amount to charge (₦)</label>
            <div style={{ position: 'relative' }}>
              <span style={{
                position: 'absolute', left: '0.8rem', top: '50%',
                transform: 'translateY(-50%)',
                fontSize: 15, fontWeight: 700, color: 'var(--text-dim)',
                pointerEvents: 'none',
              }}>₦</span>
              <input
                ref={inputRef}
                type="number"
                min="0"
                step="0.01"
                placeholder="e.g. 15000"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                style={{ paddingLeft: '2rem' }}
              />
            </div>
            <span style={{ fontSize: 12, color: 'var(--text-dim)' }}>
              Leave blank to accept without setting a price yet.
            </span>
          </div>

          <div style={{ display: 'flex', gap: '0.75rem', marginTop: '0.5rem' }}>
            <button type="button" className="btn secondary" style={{ flex: 1 }} onClick={onCancel} disabled={busy}>
              Cancel
            </button>
            <button type="submit" className="btn gold" style={{ flex: 2 }} disabled={busy}>
              {busy ? 'Accepting…' : price ? `Accept — charge ₦${Number(price).toLocaleString()}` : 'Accept order'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

// ── Payment UI card (customer) ────────────────────────────────────
function PaymentCard({ order, user, onPaymentDone }) {
  const [step, setStep]     = useState('prompt') // 'prompt' | 'paying' | 'success' | 'error'
  const [errorMsg, setErrorMsg] = useState('')
  const amount = Number(order.price)

  const handlePay = async () => {
    setStep('paying')
    setErrorMsg('')

    try {
      // 1. Initialize
      const initData = await api.initializePayment(order.id)

      // 2. Load Paystack JS
      await loadPaystackScript()

      // 3. Get public key
      let publicKey = window.__paystackPublicKey
      if (!publicKey) {
        const pk = await api.getPaystackPublicKey()
        publicKey = pk.public_key
        window.__paystackPublicKey = publicKey
      }

      if (!publicKey || publicKey.startsWith('pk_test_xxx')) {
        setStep('error')
        setErrorMsg('Paystack is not configured yet. Contact your tailor.')
        return
      }

      // 4. Open popup
      const handler = window.PaystackPop.setup({
        key: publicKey,
        email: user?.email || '',
        amount: Math.round(amount * 100), // kobo
        ref: initData.reference,
        currency: 'NGN',
        metadata: {
          order_id: order.id,
          garment_type: order.garment_type,
          custom_fields: [
            { display_name: 'Garment', variable_name: 'garment', value: order.garment_type },
            { display_name: 'Customer', variable_name: 'customer', value: user?.full_name || '' },
          ],
        },
        onSuccess: async () => {
          try {
            const verified = await api.verifyPayment(order.id, initData.reference)
            if (verified.status === 'successful') {
              setStep('success')
              onPaymentDone?.()
            } else {
              setStep('error')
              setErrorMsg('Payment verification returned: ' + verified.status)
            }
          } catch (err) {
            setStep('error')
            setErrorMsg('Verification failed: ' + err.message)
          }
        },
        onCancel: () => {
          setStep('prompt')
        },
      })
      handler.openIframe()
    } catch (err) {
      setStep('error')
      setErrorMsg(err.message)
    }
  }

  // ── Success state ──
  if (step === 'success') {
    return (
      <div style={{
        background: 'linear-gradient(135deg, var(--sage-dim), #fff)',
        border: '2px solid var(--sage)',
        borderRadius: 'var(--radius)',
        padding: '1.5rem',
        textAlign: 'center',
        animation: 'scaleIn 0.3s ease',
      }}>
        <div style={{ fontSize: '2.5rem', marginBottom: '0.5rem' }}>🎉</div>
        <h4 style={{ color: 'var(--sage)', marginBottom: '0.35rem' }}>Payment Successful!</h4>
        <p style={{ fontSize: 14, color: 'var(--text-dim)', margin: 0 }}>
          ₦{amount.toLocaleString()} paid for your {order.garment_type} order.
        </p>
      </div>
    )
  }

  // ── Error state ──
  if (step === 'error') {
    return (
      <div style={{
        background: 'var(--red-soft)', border: '1.5px solid rgba(192,57,43,0.3)',
        borderRadius: 'var(--radius)', padding: '1.25rem',
      }}>
        <div style={{ fontWeight: 700, color: 'var(--red)', marginBottom: '0.35rem' }}>Payment failed</div>
        <p style={{ fontSize: 13, color: 'var(--red)', margin: '0 0 0.75rem' }}>{errorMsg}</p>
        <button className="btn small" style={{ background: 'var(--red)', borderColor: 'var(--red)', color: '#fff' }}
          onClick={() => { setStep('prompt'); setErrorMsg('') }}>
          Try again
        </button>
      </div>
    )
  }

  // ── Main payment prompt ──
  return (
    <div style={{
      background: 'linear-gradient(135deg, #1a2234 0%, #2d3a52 100%)',
      borderRadius: 'var(--radius-lg)',
      padding: '1.5rem',
      color: '#fff',
      position: 'relative',
      overflow: 'hidden',
    }}>
      {/* decorative circles */}
      <div style={{ position: 'absolute', top: -30, right: -30, width: 120, height: 120, borderRadius: '50%', background: 'rgba(196,154,60,0.12)' }} />
      <div style={{ position: 'absolute', bottom: -20, left: -20, width: 80, height: 80, borderRadius: '50%', background: 'rgba(196,154,60,0.08)' }} />

      <div style={{ position: 'relative' }}>
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '1.25rem' }}>
          <div>
            <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.1em', opacity: 0.55, marginBottom: 4 }}>
              Payment due
            </div>
            <div style={{ fontFamily: 'var(--font-display)', fontSize: '2rem', fontWeight: 700, color: 'var(--gold)', lineHeight: 1 }}>
              ₦{amount.toLocaleString()}
            </div>
          </div>
          <div style={{
            background: 'rgba(196,154,60,0.18)', borderRadius: 8,
            padding: '0.4em 0.8em', fontSize: 12, fontWeight: 700,
            color: 'var(--gold)', border: '1px solid rgba(196,154,60,0.3)',
          }}>
            PENDING
          </div>
        </div>

        {/* Order details row */}
        <div style={{
          background: 'rgba(255,255,255,0.06)', borderRadius: 10,
          padding: '0.75rem 1rem', marginBottom: '1.25rem',
          display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem',
        }}>
          <div>
            <div style={{ fontSize: 10, opacity: 0.5, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 2 }}>Garment</div>
            <div style={{ fontWeight: 600, fontSize: 14 }}>{order.garment_type}</div>
          </div>
          {order.predicted_delivery_date && (
            <div>
              <div style={{ fontSize: 10, opacity: 0.5, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 2 }}>Est. Delivery</div>
              <div style={{ fontWeight: 600, fontSize: 14 }}>📅 {order.predicted_delivery_date}</div>
            </div>
          )}
          <div>
            <div style={{ fontSize: 10, opacity: 0.5, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 2 }}>Order ref</div>
            <div style={{ fontWeight: 500, fontSize: 12, opacity: 0.8 }}>{order.id.slice(0, 8).toUpperCase()}</div>
          </div>
          <div>
            <div style={{ fontSize: 10, opacity: 0.5, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 2 }}>Customer</div>
            <div style={{ fontWeight: 500, fontSize: 12, opacity: 0.8 }}>{user?.full_name || '—'}</div>
          </div>
        </div>

        {/* What's included */}
        <div style={{ marginBottom: '1.25rem' }}>
          {[
            '🔒 Secured by Paystack',
            '💳 Card, bank transfer & USSD accepted',
            '✅ Payment confirmed instantly',
          ].map((line) => (
            <div key={line} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: 12, opacity: 0.65, marginBottom: '0.3rem' }}>
              {line}
            </div>
          ))}
        </div>

        {/* Pay button */}
        <button
          className="btn"
          disabled={step === 'paying'}
          onClick={handlePay}
          style={{
            width: '100%',
            background: step === 'paying'
              ? 'rgba(196,154,60,0.5)'
              : 'linear-gradient(135deg, var(--gold), var(--gold-deep))',
            borderColor: 'transparent',
            color: '#fff',
            fontSize: 16,
            fontWeight: 700,
            padding: '0.9em 1.5em',
            borderRadius: 12,
            boxShadow: '0 4px 16px rgba(196,154,60,0.3)',
            letterSpacing: '0.01em',
          }}
        >
          {step === 'paying' ? (
            <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}>
              <span className="spinner" style={{ borderTopColor: '#fff', width: 16, height: 16, borderWidth: 2 }} />
              Opening Paystack…
            </span>
          ) : (
            <>💳 Pay ₦{amount.toLocaleString()} securely</>
          )}
        </button>

        <p style={{ fontSize: 11, opacity: 0.4, textAlign: 'center', margin: '0.75rem 0 0' }}>
          You will be redirected to Paystack's secure checkout
        </p>
      </div>
    </div>
  )
}

// ── Main OrderDetail component ────────────────────────────────────
export default function OrderDetail({ order: initialOrder, role, onOrderUpdate }) {
  const { user } = useAuth()
  const [order, setOrder]           = useState(initialOrder)
  const [progress, setProgress]     = useState([])
  const [messages, setMessages]     = useState([])
  const [newMessage, setNewMessage] = useState('')
  const [busy, setBusy]             = useState(false)
  const [error, setError]           = useState('')
  const [lightboxSrc, setLightboxSrc] = useState(null)
  const [showAcceptModal, setShowAcceptModal] = useState(false)
  const messagesEndRef = useRef(null)

  // Keep local order in sync when parent passes a new one
  useEffect(() => { setOrder(initialOrder) }, [initialOrder])

  const loadMessages = async () => {
    try { setMessages(await api.listMessages(order.id)) } catch (_) {}
  }

  const load = async () => {
    try {
      const [p, m] = await Promise.all([api.listProgress(order.id), api.listMessages(order.id)])
      setProgress(p); setMessages(m)
    } catch (err) { setError(err.message) }
  }

  useEffect(() => { load() }, [order.id])
  useEffect(() => {
    const id = setInterval(loadMessages, 5000)
    return () => clearInterval(id)
  }, [order.id])

  // Intentionally NOT auto-scrolling — user controls their scroll

  const act = async (fn) => {
    setBusy(true); setError('')
    try { await fn(); await load() }
    catch (err) { setError(err.message) }
    finally { setBusy(false) }
  }

  const handleAcceptConfirm = async (price) => {
    setBusy(true); setError('')
    try {
      const updated = await api.updateOrderStatus(order.id, 'accepted', price)
      setOrder(updated)
      onOrderUpdate?.(updated)
      setShowAcceptModal(false)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const updateStatus = (status) => act(async () => {
    const updated = await api.updateOrderStatus(order.id, status)
    setOrder(updated)
    onOrderUpdate?.(updated)
  })

  const addStage = (stage) => act(() => api.addProgress(order.id, { stage }))

  const send = async (e) => {
    e.preventDefault()
    if (!newMessage.trim()) return
    const text = newMessage
    setNewMessage('')
    setBusy(true); setError('')
    try {
      await api.sendMessage(order.id, text)
      await loadMessages()
    } catch (err) {
      setError(err.message)
      setNewMessage(text)
    } finally { setBusy(false) }
  }

  // ── Determine payment status ──────────────────────────────────
  // Show payment UI to customer when order is accepted and has a price,
  // but only if they haven't already paid
  const [payments, setPayments] = useState([])
  const [paymentsLoaded, setPaymentsLoaded] = useState(false)

  useEffect(() => {
    if (role === 'customer' && order.price) {
      api.listPayments(order.id)
        .then((p) => { setPayments(p); setPaymentsLoaded(true) })
        .catch(() => setPaymentsLoaded(true))
    }
  }, [order.id, order.price, role])

  const hasPaidSuccessfully = payments.some((p) => p.status === 'successful')
  const showPaymentCard = role === 'customer'
    && order.status === 'accepted'
    && order.price
    && paymentsLoaded
    && !hasPaidSuccessfully

  const imageUrl = order.design_image_url
    ? (order.design_image_url.startsWith('http') ? order.design_image_url : `${API_URL}${order.design_image_url}`)
    : null

  return (
    <>
      <div className="card fade-in" style={{ marginTop: '0.75rem' }}>

        {/* ── Design image ── */}
        {imageUrl && (
          <div className="design-image-container" style={{ marginBottom: '1rem' }}>
            <img
              src={imageUrl}
              alt={`Design for ${order.garment_type}`}
              onClick={() => setLightboxSrc(imageUrl)}
              title="Click to view full size"
            />
            <div className="design-image-label">🎨 Attached design · click to enlarge</div>
          </div>
        )}

        {/* ── Header ── */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.75rem' }}>
          <div>
            <strong style={{ fontSize: 16 }}>{order.garment_type}</strong>
            {order.predicted_delivery_date && (
              <div style={{ fontSize: 13, color: 'var(--text-dim)', marginTop: 2 }}>
                📅 Est. delivery: <strong>{order.predicted_delivery_date}</strong>
              </div>
            )}
            {order.price && (
              <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--gold-deep)', marginTop: 2 }}>
                💰 ₦{Number(order.price).toLocaleString()}
                {hasPaidSuccessfully && (
                  <span style={{ marginLeft: '0.5rem', fontSize: 11, color: 'var(--sage)', fontWeight: 700, background: 'var(--sage-dim)', padding: '2px 8px', borderRadius: 999 }}>
                    ✓ PAID
                  </span>
                )}
              </div>
            )}
          </div>
          <StatusPill status={order.status} />
        </div>

        {order.design_notes && (
          <div style={{ background: 'var(--paper-dim)', padding: '0.6em 0.8em', borderRadius: 'var(--radius-sm)', fontSize: 14, marginBottom: '0.75rem', fontStyle: 'italic', color: 'var(--text-dim)' }}>
            "{order.design_notes}"
          </div>
        )}

        {error && <div className="error-banner">{error}</div>}

        {/* ── Payment card for customer (accepted + price + unpaid) ── */}
        {showPaymentCard && (
          <div style={{ marginBottom: '1rem' }}>
            <PaymentCard
              order={order}
              user={user}
              onPaymentDone={() => {
                setHasPaid(true)
                api.listPayments(order.id).then(setPayments)
              }}
            />
          </div>
        )}

        {/* Already paid banner */}
        {role === 'customer' && hasPaidSuccessfully && (
          <div className="success-banner" style={{ marginBottom: '0.75rem' }}>
            ✅ Payment received — your tailor has been notified.
          </div>
        )}

        <hr className="stitch" />

        {/* ── Progress timeline ── */}
        <h4 style={{ marginBottom: '0.75rem' }}>Progress</h4>
        {progress.length === 0 ? (
          <p style={{ fontSize: 13, color: 'var(--text-dim)' }}>No progress updates yet.</p>
        ) : (
          <div className="progress-timeline">
            {progress.map((p) => (
              <div key={p.id} className="progress-step">
                <div className="progress-step-dot">
                  {STAGES.find((s) => s.key === p.stage)?.icon ?? '✓'}
                </div>
                <div className="progress-step-content">
                  <div className="progress-step-label">{p.stage.replace(/_/g, ' ')}</div>
                  <div className="progress-step-time">{new Date(p.created_at).toLocaleString()}</div>
                  {p.remarks && <div style={{ fontSize: 13, color: 'var(--text-dim)' }}>{p.remarks}</div>}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ── Tailor: accept with price / decline ── */}
        {role === 'tailor' && order.status === 'pending' && (
          <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.75rem', marginBottom: '0.75rem' }}>
            <button
              className="btn gold small"
              disabled={busy}
              onClick={() => setShowAcceptModal(true)}
            >
              ✓ Accept & set price
            </button>
            <button className="btn danger small" disabled={busy} onClick={() => updateStatus('declined')}>
              ✕ Decline
            </button>
          </div>
        )}

        {/* ── Tailor: price already set, show it with edit hint ── */}
        {role === 'tailor' && order.status === 'accepted' && (
          <div style={{
            background: 'var(--sage-dim)', border: '1px solid var(--sage-soft)',
            borderRadius: 'var(--radius-sm)', padding: '0.6rem 0.9rem',
            marginTop: '0.75rem', marginBottom: '0.75rem',
            fontSize: 13, color: '#2d5238',
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          }}>
            <span>
              {order.price
                ? <>💰 Charge set: <strong>₦{Number(order.price).toLocaleString()}</strong></>
                : '💡 No price set yet — customer will not see a payment request.'}
            </span>
            {hasPaidSuccessfully && (
              <span style={{ fontWeight: 700, color: 'var(--sage)' }}>✓ Paid</span>
            )}
          </div>
        )}

        {/* ── Tailor: progress stage buttons ── */}
        {role === 'tailor' && ['accepted', 'in_progress'].includes(order.status) && (
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: '0.25rem', marginBottom: '0.75rem' }}>
            {STAGES.map((s) => (
              <button key={s.key} className="btn secondary small" disabled={busy} onClick={() => addStage(s.key)}>
                {s.icon} {s.label}
              </button>
            ))}
          </div>
        )}

        {/* ── Customer: confirm receipt ── */}
        {role === 'customer' && order.status === 'ready' && (
          <button
            className="btn gold small"
            disabled={busy}
            onClick={() => updateStatus('completed')}
            style={{ marginTop: '0.75rem', marginBottom: '0.75rem' }}
          >
            ✓ Confirm receipt
          </button>
        )}

        <hr className="stitch" />

        {/* ── Messages ── */}
        <h4 style={{ marginBottom: '0.75rem' }}>💬 Messages</h4>
        <div style={{
          maxHeight: 250, overflowY: 'auto', marginBottom: '0.75rem',
          display: 'flex', flexDirection: 'column', gap: '0.5rem', padding: '0.25rem 0',
        }}>
          {messages.length === 0 && (
            <p style={{ fontSize: 13, color: 'var(--text-dim)' }}>No messages yet — start the conversation.</p>
          )}
          {messages.map((m) => {
            const isMe = m.sender_id === user?.id
            return (
              <div key={m.id} style={{ display: 'flex', flexDirection: 'column', alignItems: isMe ? 'flex-end' : 'flex-start' }}>
                <div className={`msg-bubble ${isMe ? 'mine' : 'theirs'}`}>{m.body}</div>
                <span className="msg-meta">
                  {isMe ? 'You' : role === 'tailor' ? 'Customer' : 'Tailor'} · {new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
            )
          })}
          <div ref={messagesEndRef} />
        </div>

        <form onSubmit={send} style={{ display: 'flex', gap: '0.5rem' }}>
          <div className="input-group" style={{ flex: 1, marginBottom: 0 }}>
            <input
              value={newMessage}
              onChange={(e) => setNewMessage(e.target.value)}
              placeholder="Write a message…"
              disabled={busy}
            />
          </div>
          <button className="btn gold small" disabled={busy || !newMessage.trim()} style={{ flexShrink: 0 }}>
            Send ↑
          </button>
        </form>
      </div>

      {/* ── Lightbox ── */}
      {lightboxSrc && (
        <Lightbox src={lightboxSrc} alt={`Design for ${order.garment_type}`} onClose={() => setLightboxSrc(null)} />
      )}

      {/* ── Accept modal ── */}
      {showAcceptModal && (
        <AcceptModal
          order={order}
          onConfirm={handleAcceptConfirm}
          onCancel={() => setShowAcceptModal(false)}
          busy={busy}
        />
      )}
    </>
  )
}
