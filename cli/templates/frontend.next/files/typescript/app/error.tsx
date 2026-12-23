"use client";

import { useEffect } from "react";

// The error boundary for every page: an error thrown while a page renders
// shows this instead of a blank screen. reset() renders the page again.
export default function ErrorPage({ error, reset }: Readonly<{ error: Error & { digest?: string }; reset: () => void }>) {
  useEffect(() => {
    // Report it here (Sentry, your logging endpoint); digest matches the server log.
    console.error(error);
  }, [error]);

  return (
    <main role="alert" className="grid min-h-screen place-items-center bg-background px-gutter text-foreground">
      <div className="max-w-xl text-center">
        <h1 className="type-headline-lg">Something went wrong</h1>
        <p className="mt-4 type-body-lg text-muted-foreground">The page could not be shown. Try again, or come back later.</p>
        {error.digest ? <p className="mt-2 type-label-sm text-muted-foreground">Reference: {error.digest}</p> : null}
        <button type="button" className="mt-8 type-label-md underline underline-offset-4" onClick={() => reset()}>Try again</button>
      </div>
    </main>
  );
}
