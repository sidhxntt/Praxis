#!/usr/bin/env node
// Synthetic check (synthetic-monitoring): calls the health Edge Function the way
// a user's request arrives and fails when it is down, wrong or slow. Prints one
// JSON line. .github/workflows/synthetic.yml runs it every 15 minutes.
//
//   SYNTHETIC_URL=https://<project-ref>.supabase.co/functions/v1/health node scripts/synthetic-check.mjs
//
// SYNTHETIC_MAX_MS (default 2000) is the slowest answer that still passes.

const url = process.env.SYNTHETIC_URL;
const maxMs = Number(process.env.SYNTHETIC_MAX_MS ?? "2000");
if (!url) {
  console.error("Set SYNTHETIC_URL to the health function's URL.");
  process.exit(2);
}

const started = performance.now();
let status = 0;
let healthy = false;
let error;
try {
  const response = await fetch(url, { signal: AbortSignal.timeout(Math.max(maxMs * 2, 5000)) });
  status = response.status;
  const body = await response.json().catch(() => ({}));
  healthy = status === 200 && body.status === "ok";
} catch (cause) {
  error = String(cause?.message ?? cause);
}
const elapsedMs = Math.round(performance.now() - started);
const ok = healthy && elapsedMs <= maxMs;
console.log(JSON.stringify({ check: "health", ok, status, elapsedMs, maxMs, ...(error ? { error } : {}) }));
process.exit(ok ? 0 : 1);
