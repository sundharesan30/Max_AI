import Modal from './Modal.jsx'

export default function ConfirmDialog({ open, title = 'Are you sure?', message, confirmLabel = 'Delete', tone = 'danger', onConfirm, onCancel }) {
  return (
    <Modal open={open} title={title} onClose={onCancel} size="small">
      <p className="muted dialog-message">{message}</p>
      <div className="form-actions">
        <button className="button ghost" type="button" onClick={onCancel}>Cancel</button>
        <button className={`button ${tone}`} type="button" onClick={onConfirm}>{confirmLabel}</button>
      </div>
    </Modal>
  )
}
