#!/usr/bin/env node
// Synthetic monitoring (synthetic-monitoring): checks the deployment from
// outside, the way a user's request arrives. CI runs it on a schedule
// (.github/workflows/synthetic.yml); run it yourself with
//
//   CONVEX_SITE_URL=https://<deployment>.convex.site npm run synthetic:check
//
// It fails (exit 1, one line saying what) when /health does not answer 200
// with {"status":"ok"} and a request id, or answers slower than the budget.
const site = (process.env.CONVEX_SITE_URL ?? "").replace(/\/+$/, "");
const budgetMs = Number(process.env.SYNTHETIC_BUDGET_MS ?? 2000);

function fail(message) {
  console.error(`synthetic-check: ${message}`);
  process.exit(1);
}

if (!/^https?:\/\/\S+$/.test(site)) fail("set CONVEX_SITE_URL to the deployment's .convex.site URL");

const started = Date.now();
let response;
try {
  response = await fetch(`${site}/health`, { signal: AbortSignal.timeout(budgetMs * 5) });
} catch (error) {
  fail(`GET ${site}/health did not answer: ${error instanceof Error ? error.message : error}`);
}
const elapsedMs = Date.now() - started;
const body = await response.text();
if (response.status !== 200) fail(`GET /health answered ${response.status}`);
let parsed;
try {
  parsed = JSON.parse(body);
} catch {
  fail("GET /health did not answer JSON");
}
if (parsed?.status !== "ok") fail(`GET /health answered ${body.slice(0, 200)}`);
if (!response.headers.get("x-request-id")) fail("GET /health answered without an X-Request-ID header");
if (elapsedMs > budgetMs) fail(`GET /health took ${elapsedMs} ms (budget ${budgetMs} ms)`);
console.log(`synthetic-check: GET ${site}/health -> 200 in ${elapsedMs} ms`);
