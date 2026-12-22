"use client";

// Shown when the root layout itself fails, so it brings its own <html> and
// <body> and depends on nothing else in the app.
export default function GlobalError({ reset }: Readonly<{ error: Error & { digest?: string }; reset: () => void }>) {
  return (
    <html lang="en">
      <body style={{ margin: 0, minHeight: "100vh", display: "grid", placeItems: "center", fontFamily: "system-ui, sans-serif", textAlign: "center" }}>
        <main role="alert">
          <h1>Something went wrong</h1>
          <p>The page could not be shown. Try again, or come back later.</p>
          <button type="button" onClick={() => reset()}>Try again</button>
        </main>
      </body>
    </html>
  );
}
