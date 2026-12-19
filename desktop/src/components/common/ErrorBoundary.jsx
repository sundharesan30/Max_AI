import { Component } from 'react'

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false, error: null }
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error }
  }

  componentDidCatch(error, errorInfo) {
    console.error('MAX ErrorBoundary caught an error:', error, errorInfo)
  }

  reset = () => {
    this.setState({ hasError: false, error: null })
  }

  render() {
    if (this.state.hasError) {
      return (
        <section className="content-card" style={{
          margin: '40px auto',
          maxWidth: '560px',
          padding: '28px',
          textAlign: 'center',
        }}>
          <h2 style={{ fontSize: '1.15rem', marginBottom: '8px' }}>Something went wrong loading this view</h2>
          <p className="muted" style={{ fontSize: '0.86rem', marginBottom: '18px', lineHeight: 1.6 }}>
            {this.state.error?.message || 'An unexpected rendering error occurred.'}
          </p>
          <button
            className="button primary"
            type="button"
            onClick={this.reset}
          >
            Try again
          </button>
        </section>
      )
    }

    return this.props.children
  }
}
