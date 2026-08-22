import { useState, useEffect } from 'react'

// ── Default measurement fields per gender ──────────────────────
const MEN_FIELDS = [
  { key: 'chest_cm',          label: 'Chest' },
  { key: 'waist_cm',          label: 'Waist' },
  { key: 'back_width_cm',     label: 'Back Width' },
  { key: 'shirt_length_cm',   label: 'Shirt Length' },
  { key: 'sleeve_length_cm',  label: 'Sleeve Length' },
  { key: 'pant_length_cm',    label: 'Pant Length' },
]

const WOMEN_FIELDS = [
  { key: 'full_bust_cm',      label: 'Full Bust' },
  { key: 'high_bust_cm',      label: 'High Bust' },
  { key: 'under_bust_cm',     label: 'Under Bust' },
  { key: 'hip_cm',            label: 'Hips' },
  { key: 'waist_length_cm',   label: 'Waist Length' },
  { key: 'shoulder_width_cm', label: 'Shoulder Width' },
  { key: 'total_length_cm',   label: 'Total Length' },
  { key: 'sleeve_length_cm',  label: 'Sleeve Length' },
]

// Shared fallback when gender is unknown (all legacy keys merged)
const UNISEX_FIELDS = [
  { key: 'chest_cm',          label: 'Chest' },
  { key: 'waist_cm',          label: 'Waist' },
  { key: 'hip_cm',            label: 'Hips' },
  { key: 'shoulder_cm',       label: 'Shoulder' },
  { key: 'sleeve_length_cm',  label: 'Sleeve Length' },
  { key: 'trouser_length_cm', label: 'Trouser Length' },
  { key: 'neck_cm',           label: 'Neck' },
]

// Minimum filled measurements before form can proceed
const MIN_FILLED = 4

function fieldList(gender) {
  if (gender === 'men')   return MEN_FIELDS
  if (gender === 'women') return WOMEN_FIELDS
  return UNISEX_FIELDS
}

function countFilled(values, fields, customFields) {
  let n = fields.filter((f) => values[f.key] !== '' && values[f.key] != null).length
  n += customFields.filter((f) => f.value !== '' && f.value != null && f.label.trim() !== '').length
  return n
}

export default function MeasurementForm({
  initial,
  onSave,
  saving,
  requireGender = false,  // when true, show gender selector
  showGender = true,      // show/hide gender selector
}) {
  // Try to detect gender from initial data if possible
  const detectGender = (data) => {
    if (!data) return null
    if (data.gender) return data.gender
    // heuristic: women-specific fields present → women
    if (data.full_bust_cm != null || data.high_bust_cm != null) return 'women'
    return null
  }

  const [gender, setGender] = useState(() => detectGender(initial))
  const [form, setForm]     = useState({})
  const [customFields, setCustomFields] = useState([]) // [{label, value}]
  const [validationError, setValidationError] = useState('')
  const [newCustomLabel, setNewCustomLabel] = useState('')

  // Re-initialise when 'initial' changes or gender changes
  useEffect(() => {
    const g = gender || detectGender(initial) || null
    const fields = fieldList(g)
    const next = {}
    fields.forEach((f) => { next[f.key] = initial?.[f.key] ?? '' })
    next.notes = initial?.notes ?? ''
    setForm(next)

    // Load any custom fields from initial (keys not in standard fields)
    if (initial) {
      const standardKeys = new Set([
        ...MEN_FIELDS.map((f) => f.key),
        ...WOMEN_FIELDS.map((f) => f.key),
        ...UNISEX_FIELDS.map((f) => f.key),
        'notes', 'gender', 'id', 'customer_id', 'updated_at', 'created_at',
      ])
      const extras = Object.entries(initial)
        .filter(([k, v]) => !standardKeys.has(k) && v != null && v !== '')
        .map(([k, v]) => ({ label: k.replace(/_cm$/, '').replace(/_/g, ' '), value: String(v) }))
      setCustomFields(extras)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial, gender])

  const update = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }))

  const addCustomField = () => {
    if (!newCustomLabel.trim()) return
    setCustomFields((prev) => [...prev, { label: newCustomLabel.trim(), value: '' }])
    setNewCustomLabel('')
  }

  const updateCustom = (idx, field, val) => {
    setCustomFields((prev) => prev.map((f, i) => i === idx ? { ...f, [field]: val } : f))
  }

  const removeCustom = (idx) => {
    setCustomFields((prev) => prev.filter((_, i) => i !== idx))
  }

  const submit = (e) => {
    e.preventDefault()
    setValidationError('')

    // Require gender selection when enabled
    if (showGender && requireGender && !gender) {
      setValidationError('Please select Men or Women to set the correct measurements.')
      return
    }

    const fields = fieldList(gender)
    const filled = countFilled(form, fields, customFields)

    if (filled < MIN_FILLED) {
      setValidationError(`Please fill at least ${MIN_FILLED} measurements (${filled} filled so far).`)
      return
    }

    const payload = {}
    if (gender) payload.gender = gender

    fields.forEach((f) => {
      payload[f.key] = form[f.key] === '' || form[f.key] == null ? null : Number(form[f.key])
    })

    // Custom fields — stored as snake_case_cm keys
    customFields.forEach((cf) => {
      if (cf.label.trim() && cf.value !== '') {
        const key = cf.label.trim().toLowerCase().replace(/\s+/g, '_') + '_cm'
        payload[key] = Number(cf.value)
      }
    })

    payload.notes = form.notes || null
    onSave(payload)
  }

  const fields    = fieldList(gender)
  const filled    = countFilled(form, fields, customFields)
  const hintOk    = filled >= MIN_FILLED
  const hintClass = hintOk ? 'ok' : 'warn'
  const hintText  = hintOk
    ? `✓ ${filled} measurement${filled !== 1 ? 's' : ''} filled`
    : `Fill at least ${MIN_FILLED} measurements · ${filled} so far`

  return (
    <form onSubmit={submit}>
      {/* ── Gender selector ─────────────────────────────────── */}
      {showGender && (
        <div style={{ marginBottom: '1.5rem' }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-dim)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '0.6rem' }}>
            Gender / Measurement Set
          </div>
          <div className="gender-selector">
            <button
              type="button"
              className={`gender-option${gender === 'men' ? ' selected' : ''}`}
              onClick={() => setGender('men')}
            >
              <span className="gender-icon">👔</span>
              Men
            </button>
            <button
              type="button"
              className={`gender-option${gender === 'women' ? ' selected' : ''}`}
              onClick={() => setGender('women')}
            >
              <span className="gender-icon">👗</span>
              Women
            </button>
          </div>
          {!gender && (
            <p style={{ fontSize: 12, color: 'var(--text-dim)', marginTop: '-0.5rem', marginBottom: 0 }}>
              Select a gender to load the right measurement fields.
            </p>
          )}
        </div>
      )}

      {/* ── Measurement fields ──────────────────────────────── */}
      {gender || !showGender ? (
        <>
          <div className="grid-2">
            {fields.map((f) => (
              <div className="input-group" key={f.key}>
                <label>{f.label} (cm)</label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  placeholder="—"
                  value={form[f.key] ?? ''}
                  onChange={update(f.key)}
                />
              </div>
            ))}
          </div>

          {/* ── Custom fields ─────────────────────────────── */}
          {customFields.length > 0 && (
            <div style={{ marginBottom: '1rem' }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-dim)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '0.5rem' }}>
                Custom measurements
              </div>
              {customFields.map((cf, idx) => (
                <div key={idx} className="custom-field-row">
                  <div className="input-group" style={{ flex: 1, marginBottom: 0 }}>
                    <input
                      placeholder="Label (e.g. neck)"
                      value={cf.label}
                      onChange={(e) => updateCustom(idx, 'label', e.target.value)}
                      style={{ fontSize: 13 }}
                    />
                  </div>
                  <div className="input-group" style={{ flex: 1, marginBottom: 0 }}>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      placeholder="cm"
                      value={cf.value}
                      onChange={(e) => updateCustom(idx, 'value', e.target.value)}
                      style={{ fontSize: 13 }}
                    />
                  </div>
                  <button type="button" className="btn danger small" onClick={() => removeCustom(idx)} style={{ flexShrink: 0 }}>✕</button>
                </div>
              ))}
            </div>
          )}

          {/* ── Add custom field ──────────────────────────── */}
          <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem' }}>
            <div className="input-group" style={{ flex: 1, marginBottom: 0 }}>
              <input
                placeholder="Add custom measurement label (e.g. neck, thigh)…"
                value={newCustomLabel}
                onChange={(e) => setNewCustomLabel(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addCustomField() }}}
                style={{ fontSize: 13 }}
              />
            </div>
            <button type="button" className="btn secondary small" onClick={addCustomField} style={{ flexShrink: 0 }}>
              + Add
            </button>
          </div>

          {/* ── Notes ─────────────────────────────────────── */}
          <div className="input-group">
            <label>Notes</label>
            <textarea
              rows={2}
              value={form.notes ?? ''}
              onChange={update('notes')}
              placeholder="Fit preferences, e.g. loose sleeves, tight waist…"
            />
          </div>

          {/* ── Validation hint ───────────────────────────── */}
          <p className={`measure-hint ${hintClass}`}>
            {hintText}
          </p>

          {validationError && (
            <div className="error-banner" style={{ marginBottom: '1rem' }}>{validationError}</div>
          )}

          <button className="btn gold" disabled={saving || filled < MIN_FILLED}>
            {saving ? 'Saving…' : 'Save measurements'}
          </button>
        </>
      ) : (
        /* no gender selected yet */
        <p style={{ color: 'var(--text-dim)', fontSize: 14 }}>
          Select Men or Women above to see the measurement fields.
        </p>
      )}
    </form>
  )
}
