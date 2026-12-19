import React from 'react'

export default function EmptyState({ icon = '✦', title, message, action, className = '' }) {
  return (
    <div className={`empty-state spatial-empty-state ${className}`}>
      <div className="spatial-empty-icon-ring">
        <span className="empty-icon" aria-hidden="true">{icon}</span>
      </div>
      <h3 className="spatial-empty-title">{title}</h3>
      {message && <p className="spatial-empty-message">{message}</p>}
      {action && <div className="spatial-empty-action">{action}</div>}
    </div>
  )
}
