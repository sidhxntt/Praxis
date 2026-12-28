import Link from "next/link";

/** The site's own 404, so it follows the theme like every other page. */
export default function NotFound() {
  return (
    <main className="grid min-h-screen place-content-center justify-items-center gap-5 px-5 text-center">
      <h1 className="display text-[min(56px,10vw)]">
        Page <em>not found.</em>
      </h1>
      <p className="text-[16px] text-ink/65">That address has no page.</p>
      <div className="flex flex-wrap justify-center gap-3">
        <Link className="pill pill-brand" href="/">
          Home
        </Link>
        <Link className="pill pill-line" href="/docs">
          Docs
        </Link>
      </div>
    </main>
  );
}
