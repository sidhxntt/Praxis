import { Component, type ErrorInfo, type ReactNode } from "react";

// Catches an error thrown while the app renders and shows a message instead
// of a blank page. Reloading starts the app again.
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Report it here (Sentry, your logging endpoint).
    console.error(error, info.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main role="alert" className="grid min-h-screen place-items-center bg-background px-gutter text-foreground">
        <div className="max-w-xl text-center">
          <h1 className="type-headline-lg">Something went wrong</h1>
          <p className="mt-4 type-body-lg text-muted-foreground">The page could not be shown. Reload it, or come back later.</p>
          <button type="button" className="mt-8 type-label-md underline underline-offset-4" onClick={() => window.location.reload()}>Reload</button>
        </div>
      </main>
    );
  }
}
