/// <reference types="vite/client" />
// The Convex deployment this app talks to. VITE_CONVEX_URL is the deployment
// URL (`npx convex dev` prints it and writes it to .env.local as CONVEX_URL).
// A missing or malformed URL stops the app at startup with the variable's name.
export function requireConvexUrl(value: string | undefined, name = "VITE_CONVEX_URL"): string {
  if (!value) {
    throw new Error(`${name} is not set. Add the Convex deployment URL to .env.local (see .env.example).`);
  }
  if (!/^https?:\/\/[^\s/]+/.test(value)) {
    throw new Error(`${name} must be an http(s) URL, such as https://<deployment>.convex.cloud.`);
  }
  return value.replace(/\/+$/, "");
}

export const convexUrl = requireConvexUrl(import.meta.env.VITE_CONVEX_URL);
