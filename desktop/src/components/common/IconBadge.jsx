import React from 'react'

export default function IconBadge({ icon, accent = 'crimson', size = 'medium', className = '' }) {
  return (
    <div className={`icon-badge accent-${accent} size-${size} ${className}`} aria-hidden="true">
      <span className="icon-badge-content">{icon}</span>
    </div>
  )
}
