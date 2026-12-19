import React from 'react'

export default function PageHeader({ eyebrow, title, description, action, className = '' }) {
  return (
    <header className={`page-header ${className}`}>
      <div className="page-header-text">
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {action && <div className="page-header-action">{action}</div>}
    </header>
  )
}
