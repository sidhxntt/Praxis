// The Convex deployment this app talks to. NEXT_PUBLIC_CONVEX_URL is the
// deployment URL (`npx convex dev` prints it and writes it to .env.local as
// CONVEX_URL). Next.js inlines NEXT_PUBLIC_ values at build time, so a missing
// or malformed URL fails the build and every page with the variable's name.
export function requireConvexUrl(value: string | undefined, name = "NEXT_PUBLIC_CONVEX_URL"): string {
  if (!value) {
    throw new Error(`${name} is not set. Add the Convex deployment URL to .env.local (see .env.example).`);
  }
  if (!/^https?:\/\/[^\s/]+/.test(value)) {
    throw new Error(`${name} must be an http(s) URL, such as https://<deployment>.convex.cloud.`);
  }
  return value.replace(/\/+$/, "");
}

export const convexUrl = requireConvexUrl(process.env.NEXT_PUBLIC_CONVEX_URL);
