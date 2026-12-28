#!/usr/bin/env node
// One landing-page template on every target it ships for: build, look, behave.
//
//   node scripts/ui/hero.mjs baseline <id> --from FOLDER|URL   screenshots of the finished page
//   node scripts/ui/hero.mjs verify <id>     build every target; visual diff, browser checks, lint and tests
//   node scripts/ui/hero.mjs diff <id>       build every target, visual diff only
//   node scripts/ui/hero.mjs check <id>      build every target, browser checks, lint and tests only
//   node scripts/ui/hero.mjs compare A B     the share of pixels that differ between two pictures
//
// Options: --targets next-ts,vue-ts (default: every target the template's
// manifest declares), --workspace DIR (reuse a workspace this script kept; a
// target whose sources changed is built again), --keep, --report DIR (default: <tmp>/praxis-template-<id>).
//
// Baselines are the finished page (plain HTML, CSS and JavaScript) at five
// scroll stops and two sizes, film loaded and settled (capture.mjs). They live
// in templates/ui.<id>/baselines/, outside the npm package, with the stops'
// scroll positions, so a port whose sections moved fails too. A target passes
// when at most MAX_DIFF_RATIO of the pixels of every stop differ from the
// baseline by more than PIXEL_TOLERANCE on any channel.
//
// Browser checks, per target and size: no console error or failed request, no
// serious or critical axe violation, LCP ≤ 4 s, CLS ≤ 0.1, no sideways scroll,
// an <h1>, and, where the page is server-rendered (next, astro), the same
// headline in the HTML the server sends. The project's own lint and tests run too.
import { spawn } from "node:child_process";
import { createReadStream, existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { createServer as createHttpServer } from "node:http";
import { createServer as createNetServer } from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { launchBrowser } from "./browser.mjs";
import { captureStops, findStops, STOPS, VIEWPORTS } from "./capture.mjs";
import { templatesRoot } from "./hero-targets.mjs";
import { buildKey, buildTarget, cliSource, command, heroTargets } from "./matrix.mjs";

const cliRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const baselineRoot = (id) => path.join(templatesRoot, `ui.${id}`, "baselines");

/*
 * Visual diff threshold. A pixel differs when any channel is off by more than
 * PIXEL_TOLERANCE (of 255): that absorbs anti-aliasing at glyph and canvas edges. A moved glyph, a lost picture or a
 * shifted layer costs several percent.
 */
export const PIXEL_TOLERANCE = 40;
export const MAX_DIFF_RATIO = 0.01;
const MAX_STORED_RATIO = 0.0002;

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
  const [id, ...others] = options.heroes;
  if (!id || others.length) usage(`${mode} takes one template`);
  if (mode === "baseline") {
    if (!options.from) usage("baseline needs --from: the finished page's folder or address");
    await writeBaselines(id, options.from);
    return;
  }
  const { UI_STYLE_IDS } = cliSource();
  if (!UI_STYLE_IDS.includes(id)) usage(`unknown template "${id}"`);
  const root = options.workspace ?? await mkdtemp(path.join(os.tmpdir(), `praxis-template-${id}-`));
  let ok = false;
  try {
    const supported = heroTargets(id);
    const targets = options.targets
      ? options.targets.map((name) => supported.find((target) => target.id === name) ?? usage(`${id} does not ship for ${name}`))
      : supported;
    const report = options.report ?? path.join(os.tmpdir(), `praxis-template-${id}`);
    await mkdir(report, { recursive: true });
    const results = await verifyHero(id, targets, root, {
      diff: mode !== "check",
      checks: mode !== "diff",
      reuse: Boolean(options.workspace),
      report,
    });
    await writeFile(path.join(report, "report.json"), `${JSON.stringify(results, null, 2)}\n`);
    printResults(results);
    const problems = results.flatMap((result) => result.problems.map((problem) => `${result.target} ${result.viewport}: ${problem}`));
    if (problems.length) {
      console.error(`\n${problems.length} problem(s):\n${problems.join("\n")}\nReport: ${report}`);
      process.exitCode = 1;
    } else {
      console.log(`\n${id}: ${targets.length} targets pass${mode !== "check" ? ` the visual diff (≤ ${MAX_DIFF_RATIO * 100}% of pixels at every stop)` : ""}${mode !== "diff" ? ", the browser checks, lint and tests" : ""}. Report: ${report}`);
      ok = true;
    }
  } finally {
    if (!options.workspace && ok && !options.keep) await rm(root, { recursive: true, force: true });
    else console.error(`Workspace: ${root}`);
  }
}

/** Captures the finished page at both sizes. `from` is its folder, or the address it is served on. */
export async function writeBaselines(id, from) {
  const served = /^https?:/.test(from) ? { url: from, close: async () => {} } : await serveFolder(path.resolve(from));
  const browser = await launchBrowser();
  const folder = baselineRoot(id);
  await mkdir(folder, { recursive: true });
  const positions = {};
  try {
    for (const viewport of VIEWPORTS) {
      const stops = await findStops(browser, served.url, viewport);
      positions[viewport.name] = stops;
      const shots = await captureStops(browser, served.url, viewport, stops);
      for (const stop of STOPS) await writeFile(path.join(folder, `${viewport.name}-${stop}.webp`), await toBaseline(shots[stop]));
      console.log(`${id} ${viewport.name}: ${STOPS.map((stop) => `${stop} ${stops[stop]}`).join(", ")}`);
    }
    await writeFile(path.join(folder, "stops.json"), `${JSON.stringify(positions, null, 2)}\n`);
  } finally {
    await browser.close();
    await served.close();
  }
}

/**
 * The stored form of a capture: the smallest WebP that is itself still the
 * capture. Lossy WebP halves the colour resolution, and on small coloured type
 * that alone can use up the whole pixel budget, so it is kept only when at most
 * MAX_STORED_RATIO of the pixels leave the tolerance; else near-lossless, else lossless.
 */
export async function toBaseline(png) {
  for (const format of [{ quality: 96, smartSubsample: true }, { nearLossless: true, quality: 60 }]) {
    const stored = await sharp(png).webp({ ...format, effort: 6 }).toBuffer();
    if ((await compare(png, stored)).ratio <= MAX_STORED_RATIO) return stored;
  }
  return sharp(png).webp({ lossless: true, effort: 6 }).toBuffer();
}

/** Builds the template on each target, then diffs and checks every target at both sizes. */
export async function verifyHero(hero, targets, root, { diff = true, checks = true, reuse = false, report } = {}) {
  for (const target of targets) {
    const project = path.join(root, target.id, `${target.id}-${hero}`);
    const stamp = `${project}.build`;
    const key = reuse ? await buildKey(target, hero) : undefined;
    if (reuse && existsSync(project) && await readFile(stamp, "utf8").catch(() => "") === key) continue;
    // What the build wrote here before, not the workspace's installed packages.
    await rm(stamp, { force: true });
    await rm(project, { recursive: true, force: true });
    await buildTarget(target, [hero], root, { log: (line) => console.log(`${target.id} ${line}`) });
    if (key) await writeFile(stamp, key);
  }
  const stops = diff ? JSON.parse(await readFile(path.join(baselineRoot(hero), "stops.json"), "utf8")) : undefined;
  const browser = await launchBrowser();
  const results = [];
  try {
    for (const target of targets) {
      const quality = [];
      if (checks) {
        for (const script of ["lint", "test"]) {
          await command("npm", ["run", script], path.join(root, target.id, `${target.id}-${hero}`)).catch(() => quality.push(`npm run ${script} failed (see its output above)`));
        }
      }
      const served = await serve(target, path.join(root, target.id, `${target.id}-${hero}`));
      try {
        const serverHeadline = checks && SERVER_RENDERED.has(target.framework)
          ? await renderedWithoutJavaScript(browser, served.url)
          : undefined;
        for (const viewport of VIEWPORTS) {
          const result = { target: target.id, viewport: viewport.name, problems: [] };
          result.problems.push(...quality.splice(0));
          if (diff) {
            result.diff = {};
            const shots = await captureStops(browser, served.url, viewport, stops[viewport.name]);
            for (const stop of STOPS) {
              const comparison = await compare(shots[stop], await readFile(path.join(baselineRoot(hero), `${viewport.name}-${stop}.webp`)));
              result.diff[stop] = comparison.ratio;
              if (report) {
                await writeFile(path.join(report, `${target.id}-${viewport.name}-${stop}.png`), shots[stop]);
                await writeFile(path.join(report, `${target.id}-${viewport.name}-${stop}-diff.png`), comparison.image);
              }
              if (comparison.ratio > MAX_DIFF_RATIO) {
                result.problems.push(`${stop} differs from the finished page in ${(comparison.ratio * 100).toFixed(2)}% of pixels (budget ${MAX_DIFF_RATIO * 100}%)`);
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
            if (measured.sideways > 0) result.problems.push(`the page scrolls sideways by ${measured.sideways} px`);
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
 * headline, a reload for warm CLS, and axe in a reduced-motion context, where
 * the page is complete and still, so every section is judged at once.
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
    const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    await page.reload({ waitUntil: "load" });
    await page.waitForTimeout(SETTLE_MS);
    const warm = await vitals();
    return { lcp: cold.lcp, cls: cold.cls, warmCls: warm.cls, consoleErrors, headline, sideways, violations: await axe(browser, url, viewport) };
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

/** The first <h1>'s text, or its aria-label when it is drawn. */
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
  return serveFolder(path.join(project, target.dist), port);
}

/** Serves a folder of static files; unknown paths get index.html, except media, which must be there. */
export async function serveFolder(root, port) {
  const server = createHttpServer(async (request, response) => {
    const pathname = decodeURIComponent(new URL(request.url ?? "/", "http://127.0.0.1").pathname);
    let file = path.join(root, pathname);
    if (!file.startsWith(root)) { response.writeHead(403).end(); return; }
    try {
      if ((await stat(file)).isDirectory()) file = path.join(file, "index.html");
      await stat(file);
    } catch {
      if (/\.(webp|json|svg|woff2)$/.test(pathname)) { response.writeHead(404).end(); return; }
      file = path.join(root, "index.html");
    }
    response.writeHead(200, { "content-type": MIME[path.extname(file)] ?? "application/octet-stream" });
    createReadStream(file).pipe(response);
  });
  await new Promise((resolve) => server.listen(port ?? 0, "127.0.0.1", resolve));
  return {
    url: `http://127.0.0.1:${server.address().port}/`,
    close: () => new Promise((resolve) => {
      server.close(resolve);
      server.closeAllConnections();
    }),
  };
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
    ...Object.fromEntries(Object.entries(result.diff ?? {}).map(([stop, ratio]) => [stop, `${(ratio * 100).toFixed(2)}%`])),
    lcp: result.lcp == null ? "" : Math.round(result.lcp),
    cls: result.cls === undefined ? "" : Number(result.cls.toFixed(4)),
    errors: result.consoleErrors?.length ?? "",
    axe: result.violations?.length ?? "",
    problems: result.problems.length,
  })));
}

function parseArgs(args) {
  const options = { heroes: [], keep: false };
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (argument === "--keep") options.keep = true;
    else if (["--targets", "--workspace", "--report", "--from"].includes(argument)) {
      const value = args[++index];
      if (!value) usage(`${argument} requires a value`);
      options[argument.slice(2)] = argument === "--targets" ? value.split(",").map((item) => item.trim()).filter(Boolean) : argument === "--from" ? value : path.resolve(value);
    } else if (argument.startsWith("--")) usage(`unknown option "${argument}"`);
    else options.heroes.push(argument);
  }
  return options;
}

function usage(message) {
  process.stderr.write(`${message}\nUsage: node scripts/ui/hero.mjs (baseline <id> --from FOLDER|URL | verify <id> | diff <id> | check <id> | compare A B) [--targets a,b] [--workspace DIR] [--keep] [--report DIR]\n`);
  process.exit(2);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.stack ?? error.message : error);
    process.exitCode = 1;
  });
}
