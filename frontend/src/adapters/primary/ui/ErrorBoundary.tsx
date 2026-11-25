import { Component, createRef, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

/**
 * A render crash (including a page part that failed to download after a new deploy) shows a way back instead of a
 * blank page. Showing it unmounts every view, and each camera view stops its camera on unmount. Nothing is sent
 * anywhere (no server); the browser console keeps the error for testers.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, { crashed: boolean }> {
  state = { crashed: false };
  private heading = createRef<HTMLHeadingElement>();

  static getDerivedStateFromError() {
    return { crashed: true };
  }

  componentDidUpdate() {
    if (this.state.crashed) this.heading.current?.focus();
  }

  render() {
    if (!this.state.crashed) return this.props.children;
    return (
      <main className="activity">
        <section aria-labelledby="crash-heading">
          <h1 id="crash-heading" ref={this.heading} tabIndex={-1}>
            Something went wrong
          </h1>
          <p>Your saved progress is safe on this device.</p>
          <p>Reload the page to try again, or go back to the home page.</p>
          <p className="step-actions">
            <button type="button" onClick={() => window.location.reload()}>
              Reload
            </button>{' '}
            <button type="button" onClick={() => window.location.assign('/')}>
              Go to home
            </button>
          </p>
        </section>
      </main>
    );
  }
}
