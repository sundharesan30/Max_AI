import { useState } from 'react'
import MaxLogo from '../components/common/MaxLogo.jsx'
import { useAuth } from '../context/AuthContext.jsx'

export default function OnboardingPage() {
  const { register, login, error: authError, status } = useAuth()
  const [mode, setMode] = useState('login')
  const [form, setForm] = useState({ name: '', email: '', password: '' })
  const [error, setError] = useState('')
  const busy = status === 'authenticating'
  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())

  const update = (key, value) => {
    setForm((current) => ({ ...current, [key]: value }))
    setError('')
  }

  const changeMode = (nextMode) => {
    setMode(nextMode)
    setError('')
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')

    if (mode === 'login') {
      if (!validEmail) return setError('Enter a valid email address.')
      if (!form.password) return setError('Enter your password.')
      try {
        await login({ email: form.email.trim(), password: form.password })
      } catch (requestError) {
        setError(requestError.message)
      }
    } else {
      if (!form.name.trim()) return setError('Enter your name.')
      if (!validEmail) return setError('Enter a valid email address.')
      if (!form.password || form.password.length < 8) {
        return setError('Password must be at least 8 characters with uppercase, lowercase, and a number.')
      }
      try {
        await register({
          name: form.name.trim(),
          email: form.email.trim(),
          password: form.password,
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
        })
      } catch (requestError) {
        setError(requestError.message)
      }
    }
  }

  const activeError = error || authError

  return (
    <main className="mymate-auth-page">
      <section className="mymate-auth-card" aria-label="Sign in to MAX">
        <div className="mymate-auth-brand">
          <MaxLogo variant="full" size="auth" alt="MAX" />
          <h1 className="sr-only">MAX</h1>
          <p>Your Personal AI. Your Computer. Your World.</p>
        </div>

        <div className="auth-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            className={mode === 'login' ? 'active' : ''}
            onClick={() => changeMode('login')}
          >
            Sign in
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'register'}
            className={mode === 'register' ? 'active' : ''}
            onClick={() => changeMode('register')}
          >
            Create account
          </button>
        </div>

        <form className="auth-form" onSubmit={handleSubmit}>
          {mode === 'register' && (
            <label className="field">
              <span className="field-label">Your Name</span>
              <input
                type="text"
                required
                value={form.name}
                placeholder="Your name"
                autoComplete="name"
                autoFocus
                onChange={(e) => update('name', e.target.value)}
              />
            </label>
          )}

          <label className="field">
            <span className="field-label">Email Address</span>
            <input
              type="email"
              required
              value={form.email}
              placeholder="you@example.com"
              autoComplete="email"
              autoFocus={mode === 'login'}
              onChange={(e) => update('email', e.target.value)}
            />
          </label>

          <label className="field">
            <span className="field-label">Password</span>
            <input
              type="password"
              required
              value={form.password}
              placeholder={mode === 'register' ? 'At least 8 characters' : 'Enter your password'}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              onChange={(e) => update('password', e.target.value)}
            />
          </label>

          {activeError && (
            <p className="auth-error" role="alert">
              {activeError}
            </p>
          )}

          <button className="button primary" type="submit" disabled={busy}>
            {busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}
          </button>
        </form>

        <p className="muted" style={{ fontSize: '0.75rem', textAlign: 'center', margin: 0 }}>
          Personal memory, files, and conversations are stored in your local PostgreSQL workspace.
        </p>
      </section>
    </main>
  )
}
