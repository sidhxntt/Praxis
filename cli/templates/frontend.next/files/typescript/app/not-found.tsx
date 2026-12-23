import Link from "next/link";

// Shown for every URL no route matches, and wherever a page calls notFound().
export default function NotFound() {
  return (
    <main className="grid min-h-screen place-items-center bg-background px-gutter text-foreground">
      <div className="max-w-xl text-center">
        <p className="mb-4 type-label-sm uppercase tracking-[0.24em] text-muted-foreground">404</p>
        <h1 className="type-headline-lg">This page does not exist</h1>
        <p className="mt-4 type-body-lg text-muted-foreground">The link may be old, or the address may have a typo.</p>
        <Link className="mt-8 inline-block type-label-md underline underline-offset-4" href="/">Back to the home page</Link>
      </div>
    </main>
  );
}
