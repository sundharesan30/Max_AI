export function Field({ label, error, hint, children, className = '' }) {
  return (
    <label className={`field ${className}`}>
      <span className="field-label">{label}</span>
      {children}
      {hint && !error && <small>{hint}</small>}
      {error && <small className="field-error">{error}</small>}
    </label>
  )
}

export function FormActions({ onCancel, submitLabel = 'Save', disabled = false }) {
  return (
    <div className="form-actions">
      <button className="button ghost" type="button" onClick={onCancel} disabled={disabled}>Cancel</button>
      <button className="button primary" type="submit" disabled={disabled}>{submitLabel}</button>
    </div>
  )
}
