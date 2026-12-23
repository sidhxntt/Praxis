// Shown for any path other than the home page (src/main.tsx picks it).
// Replace the check in main.tsx with your router's catch-all route when you add one.
// (A constant, not import.meta in the href: the accessibility lint cannot read that expression.)
const home = import.meta.env.BASE_URL;

export default function NotFound() {
  return (
    <main className="grid min-h-screen place-items-center bg-background px-gutter text-foreground">
      <div className="max-w-xl text-center">
        <p className="mb-4 type-label-sm uppercase tracking-[0.24em] text-muted-foreground">404</p>
        <h1 className="type-headline-lg">This page does not exist</h1>
        <p className="mt-4 type-body-lg text-muted-foreground">The link may be old, or the address may have a typo.</p>
        <a className="mt-8 inline-block type-label-md underline underline-offset-4" href={home}>Back to the home page</a>
      </div>
    </main>
  );
}
