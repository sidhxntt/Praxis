// Convex for Astro, on the official framework-agnostic clients (convex/browser).
// PUBLIC_CONVEX_URL is the deployment URL (`npx convex dev` prints it and
// writes it to .env.local as CONVEX_URL).
//   - In page frontmatter (server or build time): convexHttp() runs one query,
//     mutation or action per call over HTTP.
//   - In a <script> (the browser): convexBrowser() is a WebSocket client whose
//     onUpdate() subscriptions are live.
import { ConvexClient, ConvexHttpClient } from "convex/browser";

export function requireConvexUrl(value: string | undefined, name = "PUBLIC_CONVEX_URL"): string {
  if (!value) {
    throw new Error(`${name} is not set. Add the Convex deployment URL to .env.local (see .env.example).`);
  }
  if (!/^https?:\/\/[^\s/]+/.test(value)) {
    throw new Error(`${name} must be an http(s) URL, such as https://<deployment>.convex.cloud.`);
  }
  return value.replace(/\/+$/, "");
}

export function convexHttp(): ConvexHttpClient {
  return new ConvexHttpClient(requireConvexUrl(import.meta.env.PUBLIC_CONVEX_URL));
}

let browserClient: ConvexClient | undefined;

export function convexBrowser(): ConvexClient {
  browserClient ??= new ConvexClient(requireConvexUrl(import.meta.env.PUBLIC_CONVEX_URL));
  return browserClient;
}
