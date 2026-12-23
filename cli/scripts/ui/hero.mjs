#!/usr/bin/env node
// One hero on every target it ships for: build, look, behave.
//
//   node scripts/ui/hero.mjs baseline <hero...|--all>   write the React (next-ts) baselines
//   node scripts/ui/hero.mjs verify <hero>              build every target, diff, browser checks
//   node scripts/ui/hero.mjs diff <hero>                build every target, visual diff only
//   node scripts/ui/hero.mjs check <hero>               build every target, browser checks only
//
// Options: --targets next-ts,vue-ts (default: every target the hero's manifest
// declares), --workspace DIR (reuse a workspace this script kept), --keep,
// --report DIR (default: <tmp>/praxis-hero-<hero>).
//
// Baselines are the hero's original React component built for next-ts and
// captured at a frozen frame (see captureFrozen) at 1440×900 and 390×844.
// They live in cli/tests/ui/hero-baselines/<hero>/, outside the npm package.
// A target passes the visual diff when at most MAX_DIFF_RATIO of its pixels
// differ from the baseline by more than PIXEL_TOLERANCE on any channel.
//
// Browser checks, per target and size: no console error or failed request, no
// serious or critical axe violation, LCP ≤ 4 s, CLS ≤ 0.1, an <h1>, and, where
// the page is server-rendered (next, astro), the same headline in the HTML the
// server sends.
import { spawn } from "node:child_process";
import { createReadStream, existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { createServer as createHttpServer } from "node:http";
import { createServer as createNetServer } from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import sharp from "sharp";
import { buildTarget, cliSource, heroTargets, TARGETS } from "./matrix.mjs";

const cliRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const BASELINE_ROOT = path.join(cliRoot, "tests", "ui", "hero-baselines");
export const BASELINE_TARGET = "next-ts";

export const VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "phone", width: 390, height: 844 },
];

/*
 * The frozen frame. The page loads with the clock paused at FROZEN_AT, so the
 * hero mounts at the same instant on every framework; once the pictures and
 * fonts are in, the clock runs for RUN_MS (requestAnimationFrame fires every
 * 16 ms), and every CSS animation and transition is then paused at
 * CSS_TIME_MS. Math.random is seeded. Same build, same frame, every time.
 */
const FROZEN_AT = new Date("2026-01-01T12:00:00.000Z");
const RUN_MS = 2_400;
const CSS_TIME_MS = 2_400;

/*
 * Visual diff threshold. A pixel differs when any channel is off by more than
 * PIXEL_TOLERANCE (of 255): that absorbs the WebP baseline's compression and
 * anti-aliasing at glyph and canvas edges. A target passes when no more than
 * MAX_DIFF_RATIO of its pixels differ. Re-capturing one build is identical
 * for 33 of the 36 baselines (slate desktop 0.12%, solene phone 0.01%,
 * commons phone 1.3%: see docs/hero-porting.md) and the Hana pilot is 0.00%
 * on all nine targets, while a moved glyph, a lost texture or a shifted layer
 * costs several percent.
 */
export const PIXEL_TOLERANCE = 40;
export const MAX_DIFF_RATIO = 0.01;

const LCP_BUDGET_MS = 4_000;
const CLS_BUDGET = 0.1;
const SETTLE_MS = 3_000;
const SERVER_RENDERED = new Set(["next", "astro"]);

async function main() {
  const [mode, ...rest] = process.argv.slice(2);
  if (mode === "compare") {
    // Two pictures of one size (PNG or WebP): the share of differing pixels.
    const [first, second] = rest;
    if (!first || !second) usage("compare takes two picture files");
    const { ratio } = await compare(await readFile(first), await readFile(second));
    console.log(`${(ratio * 100).toFixed(3)}% of pixels differ (budget ${MAX_DIFF_RATIO * 100}%)`);
    return;
  }
  const options = parseArgs(rest);
  if (!["baseline", "verify", "diff", "check"].includes(mode)) usage(`unknown mode "${mode ?? ""}"`);
  const { UI_STYLE_IDS } = cliSource();
  const heroes = options.all ? [...UI_STYLE_IDS] : options.heroes;
  if (heroes.length === 0) usage("name a hero");
  for (const hero of heroes) if (!UI_STYLE_IDS.includes(hero)) usage(`unknown hero "${hero}"`);
  if (mode !== "baseline" && heroes.length !== 1) usage(`${mode} takes one hero`);

  const root = options.workspace ?? await mkdtemp(path.join(os.tmpdir(), `praxis-hero-${mode === "baseline" ? "baseline" : heroes[0]}-`));
  let ok = false;
  try {
    if (mode === "baseline") {
      await writeBaselines(heroes, root, options);
      ok = true;
      return;
    }
    const hero = heroes[0];
    const supported = heroTargets(hero);
    const targets = options.targets
      ? options.targets.map((id) => supported.find((target) => target.id === id) ?? usage(`${hero} does not ship for ${id}`))
      : supported;
    const report = options.report ?? path.join(os.tmpdir(), `praxis-hero-${hero}`);
    await mkdir(report, { recursive: true });
    const results = await verifyHero(hero, targets, root, {
      diff: mode !== "check",
      checks: mode !== "diff",
      reuse: Boolean(options.workspace),
      report,
    });
    await writeFile(path.join(report, "report.json"), `${JSON.stringify(results, null, 2)}\n`);
    printResults(results);
    const problems = results.flatMap((result) => result.problems.map((problem) => `${result.target} ${result.viewport}: ${problem}`));
    if (problems.length) {
      console.error(`\n${problems.length} problem(s):\n${problems.join("\n")}`);
      process.exitCode = 1;
    } else {
      console.log(`\n${hero}: ${targets.length} targets pass${mode !== "check" ? ` the visual diff (≤ ${MAX_DIFF_RATIO * 100}% of pixels)` : ""}${mode !== "diff" ? " and the browser checks" : ""}. Report: ${report}`);
    }
    ok = true;
  } finally {
    if (!options.workspace && ok && !options.keep) await rm(root, { recursive: true, force: true });
    else console.error(`Hero workspace: ${root}`);
  }
}

/** Builds next-ts for the heroes and writes their baselines at both sizes. */
export async function writeBaselines(heroes, root, { workspace } = {}) {
  const target = TARGETS.find(({ id }) => id === BASELINE_TARGET);
  if (!workspace || !existsSync(path.join(root, target.id))) {
    await buildTarget(target, heroes, root, { log: (line) => console.log(`${target.id} ${line}`) });
  }
  const browser = await chromium.launch({ headless: true });
  try {
    for (const hero of heroes) {
      const served = await serve(target, path.join(root, target.id, `${target.id}-${hero}`));
      try {
        await mkdir(path.join(BASELINE_ROOT, hero), { recursive: true });
        for (const viewport of VIEWPORTS) {
          const png = await captureFrozen(browser, served.url, viewport);
          const file = path.join(BASELINE_ROOT, hero, `${viewport.name}.webp`);
          await writeFile(file, await toBaseline(png));
          console.log(`baseline ${path.relative(cliRoot, file)}`);
        }
      } finally {
        await served.close();
      }
    }
  } finally {
    await browser.close();
  }
}

/** The stored form of a baseline: near-lossless WebP, about a tenth of a PNG. */
export function toBaseline(png) {
  return sharp(png).webp({ quality: 90, effort: 6, smartSubsample: true }).toBuffer();
}

/** Builds the hero on each target, then diffs and checks every target at both sizes. */
export async function verifyHero(hero, targets, root, { diff = true, checks = true, reuse = false, report } = {}) {
  for (const target of targets) {
    const project = path.join(root, target.id, `${target.id}-${hero}`);
    if (reuse && existsSync(project)) continue;
    await buildTarget(target, [hero], root, { log: (line) => console.log(`${target.id} ${line}`) });
  }
  const browser = await chromium.launch({ headless: true });
  const results = [];
  try {
    for (const target of targets) {
      const served = await serve(target, path.join(root, target.id, `${target.id}-${hero}`));
      try {
        const serverHeadline = checks && SERVER_RENDERED.has(target.framework)
          ? await renderedWithoutJavaScript(browser, served.url)
          : undefined;
        for (const viewport of VIEWPORTS) {
          const result = { target: target.id, viewport: viewport.name, problems: [] };
          if (diff) {
            const png = await captureFrozen(browser, served.url, viewport);
            const baseline = path.join(BASELINE_ROOT, hero, `${viewport.name}.webp`);
            if (!existsSync(baseline)) {
              result.problems.push(`no baseline at ${path.relative(cliRoot, baseline)}`);
            } else {
              const comparison = await compare(png, await readFile(baseline));
              result.diffRatio = comparison.ratio;
              if (report) {
                await writeFile(path.join(report, `${target.id}-${viewport.name}.png`), png);
                await writeFile(path.join(report, `${target.id}-${viewport.name}-diff.png`), comparison.image);
              }
              if (comparison.ratio > MAX_DIFF_RATIO) {
                result.problems.push(`differs from the React baseline in ${(comparison.ratio * 100).toFixed(2)}% of pixels (budget ${MAX_DIFF_RATIO * 100}%)`);
              }
            }
          }
          if (checks) {
            const measured = await measure(browser, served.url, viewport);
            Object.assign(result, measured);
            for (const error of measured.consoleErrors) result.problems.push(`console error: ${error}`);
            for (const violation of measured.violations) {
              result.problems.push(`axe ${violation.impact} ${violation.id} (${violation.nodes} nodes): ${violation.help}`);
            }
            if (measured.lcp === null) result.problems.push("no largest-contentful-paint entry");
            else if (measured.lcp > LCP_BUDGET_MS) result.problems.push(`LCP ${Math.round(measured.lcp)} ms > ${LCP_BUDGET_MS} ms`);
            if (measured.cls > CLS_BUDGET) result.problems.push(`CLS ${measured.cls.toFixed(3)} > ${CLS_BUDGET}`);
            if (!measured.headline) result.problems.push("the page has no <h1> headline");
            if (serverHeadline !== undefined) {
              result.serverHeadline = serverHeadline;
              if (normalise(serverHeadline) !== normalise(measured.headline)) {
                result.problems.push(`server-rendered headline ${JSON.stringify(serverHeadline)} differs from ${JSON.stringify(measured.headline)}`);
              }
            }
          }
          results.push(result);
        }
      } finally {
        await served.close();
      }
    }
  } finally {
    await browser.close();
  }
  return results;
}

/**
 * A screenshot at the frozen frame: clock paused while the page loads and the
 * hero mounts, run for RUN_MS once pictures and fonts are in, every CSS
 * animation and transition paused at CSS_TIME_MS. Returns a PNG.
 */
export async function captureFrozen(browser, url, viewport) {
  const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  try {
    // Math.random from a fixed seed, so particles and jitter land the same way each time.
    await page.addInitScript(() => {
      let seed = 0x9e3779b9;
      Math.random = () => {
        seed = (seed + 0x6d2b79f5) | 0;
        let value = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
        return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
      };
    });
    await page.clock.install({ time: FROZEN_AT });
    await page.clock.pauseAt(new Date(FROZEN_AT.getTime() + 1_000));
    await page.goto(url, { waitUntil: "load" });
    await page.waitForLoadState("networkidle");
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    // Pictures the page started loading are decoded before time moves.
    await page.evaluate(() => Promise.all([...document.images].map((image) => image.decode().catch(() => undefined))));
    await page.waitForTimeout(500);
    await page.clock.runFor(RUN_MS);
    await page.waitForLoadState("networkidle");
    await page.evaluate((time) => {
      for (const animation of document.getAnimations()) {
        animation.pause();
        animation.currentTime = time;
      }
    }, CSS_TIME_MS);
    await page.waitForTimeout(300);
    return await page.screenshot({ type: "png", caret: "hide" });
  } finally {
    await context.close();
  }
}

/**
 * Compares a PNG to a stored baseline of the same size. Returns the share of
 * differing pixels and a picture with them in red over a faded copy.
 */
export async function compare(png, baselineBytes) {
  const actual = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const expected = await sharp(baselineBytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height } = actual.info;
  if (width !== expected.info.width || height !== expected.info.height) {
    return { ratio: 1, image: png };
  }
  const a = actual.data;
  const b = expected.data;
  const out = Buffer.alloc(a.length);
  let differing = 0;
  for (let index = 0; index < a.length; index += 4) {
    const delta = Math.max(Math.abs(a[index] - b[index]), Math.abs(a[index + 1] - b[index + 1]), Math.abs(a[index + 2] - b[index + 2]));
    if (delta > PIXEL_TOLERANCE) {
      differing += 1;
      out[index] = 255; out[index + 1] = 0; out[index + 2] = 0; out[index + 3] = 255;
    } else {
      const grey = Math.round((a[index] + a[index + 1] + a[index + 2]) / 3 * 0.3 + 178);
      out[index] = grey; out[index + 1] = grey; out[index + 2] = grey; out[index + 3] = 255;
    }
  }
  const image = await sharp(out, { raw: { width, height, channels: 4 } }).png().toBuffer();
  return { ratio: differing / (width * height), image };
}

/**
 * Opens the page at one size: a cold load for LCP, CLS, console errors and the
 * headline, a reload for warm CLS, and axe in a reduced-motion context so each
 * hero is judged at rest rather than mid-fade.
 */
export async function measure(browser, url, viewport) {
  const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height } });
  const page = await context.newPage();
  const consoleErrors = [];
  page.on("console", (message) => { if (message.type() === "error") consoleErrors.push(message.text()); });
  page.on("pageerror", (error) => consoleErrors.push(error.message));
  page.on("requestfailed", (request) => consoleErrors.push(`request failed: ${request.url()} ${request.failure()?.errorText ?? ""}`));
  await page.addInitScript(() => {
    const vitals = { lcp: null, cls: 0 };
    window.__vitals = vitals;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) vitals.lcp = entry.startTime;
    }).observe({ type: "largest-contentful-paint", buffered: true });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) if (!entry.hadRecentInput) vitals.cls += entry.value;
    }).observe({ type: "layout-shift", buffered: true });
  });
  const vitals = () => page.evaluate(() => window.__vitals);
  try {
    await page.goto(url, { waitUntil: "load" });
    await page.waitForTimeout(SETTLE_MS);
    const cold = await vitals();
    const headline = await headlineOf(page);
    await page.reload({ waitUntil: "load" });
    await page.waitForTimeout(SETTLE_MS);
    const warm = await vitals();
    return { lcp: cold.lcp, cls: cold.cls, warmCls: warm.cls, consoleErrors, headline, violations: await axe(browser, url, viewport) };
  } finally {
    await context.close();
  }
}

async function axe(browser, url, viewport) {
  const { default: AxeBuilder } = await import("@axe-core/playwright");
  const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height }, reducedMotion: "reduce" });
  const page = await context.newPage();
  try {
    await page.goto(url, { waitUntil: "load" });
    await page.waitForTimeout(SETTLE_MS);
    const { violations } = await new AxeBuilder({ page }).analyze();
    return violations
      .filter((violation) => violation.impact === "serious" || violation.impact === "critical")
      .map((violation) => ({ id: violation.id, impact: violation.impact, nodes: violation.nodes.length, help: violation.help }));
  } finally {
    await context.close();
  }
}

/** The headline as the server sends it: the page loaded with JavaScript off. */
export async function renderedWithoutJavaScript(browser, url) {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  try {
    await page.goto(url, { waitUntil: "domcontentloaded" });
    return await headlineOf(page);
  } finally {
    await context.close();
  }
}

/** The first <h1>'s text, or its aria-label when it is drawn (Juno draws its name in pixels). */
async function headlineOf(page) {
  const h1 = page.locator("h1").first();
  if (await h1.count() === 0) return "";
  return normalise(await h1.evaluate((element) => element.textContent?.trim() || element.getAttribute("aria-label") || ""));
}

function normalise(text) {
  return text.replace(/\s+/g, " ").trim();
}

/**
 * Serves a built project: Next.js with `next start`, every other target as the
 * static files its build wrote (unknown paths get index.html, as the hosts do).
 */
export async function serve(target, project) {
  const port = await freePort();
  const url = `http://127.0.0.1:${port}/`;
  if (target.framework === "next") {
    const server = spawn("npm", ["run", "start", "--", "-p", String(port), "-H", "127.0.0.1"], {
      cwd: project,
      detached: process.platform !== "win32",
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, NODE_ENV: "production", NEXT_TELEMETRY_DISABLED: "1" },
    });
    let log = "";
    server.stdout?.on("data", (chunk) => { log += chunk; });
    server.stderr?.on("data", (chunk) => { log += chunk; });
    await waitForServer(url, server, () => log);
    return { url, close: () => stop(server) };
  }
  const root = path.join(project, target.dist);
  const server = createHttpServer(async (request, response) => {
    const pathname = decodeURIComponent(new URL(request.url ?? "/", url).pathname);
    let file = path.join(root, pathname);
    if (!file.startsWith(root)) { response.writeHead(403).end(); return; }
    try {
      if ((await stat(file)).isDirectory()) file = path.join(file, "index.html");
      await stat(file);
    } catch {
      file = path.join(root, "index.html");
    }
    response.writeHead(200, { "content-type": MIME[path.extname(file)] ?? "application/octet-stream" });
    createReadStream(file).pipe(response);
  });
  await new Promise((resolve) => server.listen(port, "127.0.0.1", resolve));
  return { url, close: () => new Promise((resolve) => server.close(resolve)) };
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = createNetServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      probe.close(() => (address && typeof address === "object" ? resolve(address.port) : reject(new Error("no port"))));
    });
  });
}

async function waitForServer(url, server, log) {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error(`server exited with ${server.exitCode}:\n${log()}`);
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // not listening yet
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`server at ${url} did not answer within 60 s:\n${log()}`);
}

async function stop(server) {
  if (server.exitCode !== null || server.pid === undefined) return;
  const exited = new Promise((resolve) => server.once("exit", resolve));
  try {
    if (process.platform === "win32") server.kill();
    else process.kill(-server.pid, "SIGTERM");
  } catch {
    return;
  }
  await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, 5_000))]);
}

function printResults(results) {
  console.table(results.map((result) => ({
    target: result.target,
    viewport: result.viewport,
    diff: result.diffRatio === undefined ? "" : `${(result.diffRatio * 100).toFixed(2)}%`,
    lcp: result.lcp == null ? "" : Math.round(result.lcp),
    cls: result.cls === undefined ? "" : Number(result.cls.toFixed(4)),
    errors: result.consoleErrors?.length ?? "",
    axe: result.violations?.length ?? "",
    problems: result.problems.length,
  })));
}

function parseArgs(args) {
  const options = { heroes: [], all: false, keep: false };
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (argument === "--all") options.all = true;
    else if (argument === "--keep") options.keep = true;
    else if (["--targets", "--workspace", "--report"].includes(argument)) {
      const value = args[++index];
      if (!value) usage(`${argument} requires a value`);
      options[argument.slice(2)] = argument === "--targets" ? value.split(",").map((item) => item.trim()).filter(Boolean) : path.resolve(value);
    } else if (argument.startsWith("--")) usage(`unknown option "${argument}"`);
    else options.heroes.push(argument);
  }
  return options;
}

function usage(message) {
  process.stderr.write(`${message}\nUsage: node scripts/ui/hero.mjs (baseline <hero...|--all> | verify <hero> | diff <hero> | check <hero>) [--targets a,b] [--workspace DIR] [--keep] [--report DIR]\n`);
  process.exit(2);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.stack ?? error.message : error);
    process.exitCode = 1;
  });
}
