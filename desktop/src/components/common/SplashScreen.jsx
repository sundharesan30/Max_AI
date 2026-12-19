import MaxLogo from './MaxLogo.jsx'

export default function SplashScreen({ statusText = 'Opening MAX…' }) {
  return (
    <main className="app-loading max-splash-screen" role="status" aria-live="polite">
      <div className="max-splash-card">
        <MaxLogo variant="full" size="splash" />
        <p className="max-splash-tagline">Your Personal AI. Your Computer. Your World.</p>
        <div className="max-splash-progress" aria-hidden="true">
          <span className="max-splash-progress-bar" />
        </div>
        {statusText && <span className="max-splash-status">{statusText}</span>}
      </div>
    </main>
  )
}
