import { useEffect } from 'react'

export default function Toast({ message, tone = 'success', onDismiss }) {
  useEffect(() => {
    if (!message) return undefined
    const timer = setTimeout(onDismiss, 3200)
    return () => clearTimeout(timer)
  }, [message, onDismiss])
  if (!message) return null
  return <div className={`toast ${tone}`} role="status">{message}</div>
}
