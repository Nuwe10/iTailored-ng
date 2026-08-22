import React from 'react'

export default function StatusPill({ status }) {
  const label = status.replace('_', ' ')
  return <span className={`pill ${status}`}>{label}</span>
}
