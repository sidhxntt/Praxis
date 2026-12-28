import { PHASE_PRODUCTION_BUILD } from "next/constants.js";

// Sent with every response: next start, the Docker image, Vercel and
// Netlify all apply them. Vercel and Netlify add Strict-Transport-Security on
// HTTPS by themselves. The policy leaves scripts, styles, images and API
// calls alone; tighten it (script-src, connect-src) once you know what the
// app loads.
const securityHeaders = [
  { key: "Content-Security-Policy", value: "base-uri 'self'; frame-ancestors 'none'; object-src 'none'" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
  { key: "Permissions-Policy", value: "camera=(), geolocation=(), microphone=(), payment=(), usb=()" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  // The public address for the page tags, robots.txt, sitemap.xml and llms.txt:
  // NEXT_PUBLIC_APP_URL in .env, without a trailing slash.
  env: { SITE_URL: (process.env.NEXT_PUBLIC_APP_URL?.trim() || "http://localhost:3000").replace(/\/+$/, "") },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default async function config(phase) {
  // `next build` stops when a public setting from .env.example is missing,
  // naming it (public-env.mjs). Next.js has loaded the .env files by now.
  if (phase === PHASE_PRODUCTION_BUILD) {
    const { assertPublicEnv } = await import("./public-env.mjs");
    assertPublicEnv(process.env);
  }
  return nextConfig;
}
