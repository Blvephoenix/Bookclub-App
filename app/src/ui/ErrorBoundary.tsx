import { Component, type ReactNode } from 'react'

/**
 * Shows a friendly message instead of a blank page when something breaks while
 * drawing the app. Change `resetKey` (for example the current path) to let the
 * person carry on by going somewhere else.
 */
export class ErrorBoundary extends Component<{ children: ReactNode; resetKey?: string }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidUpdate(previous: { resetKey?: string }) {
    if (this.state.failed && previous.resetKey !== this.props.resetKey) this.setState({ failed: false })
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <section className="list-card empty-state-card error-card" role="alert">
        <h2>This page didn’t load.</h2>
        <p>LitSync may have just been updated, or your connection dropped. Reloading usually fixes it, and nothing you saved is lost.</p>
        <button className="button button-primary" type="button" onClick={() => window.location.reload()}>Reload LitSync</button>
      </section>
    )
  }
}
