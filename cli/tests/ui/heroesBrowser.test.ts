import { ChildProcess, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import os from "node:os";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { Browser, chromium, Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { validateConfig } from "../../src/config/schema";
import { generateProject } from "../../src/generator/generate";
import { UI_STYLE_IDS } from "../../src/ui/catalog";
// @ts-expect-error The authoring scripts are plain ESM without type declarations.
import { installWorkspace } from "../../scripts/ui/matrix.mjs";

/*
 * Every hero as a user gets it: generated for next-ts and vite-ts, built for
 * production, served by the framework's own server and opened in Chromium at a
 * desktop (1440×900) and a phone (390×844) size. Each page must log no console
 * error, have no serious or critical axe violation, and stay inside the LCP and
 * CLS budgets; the Next.js server-rendered HTML must already contain the
 * headline. Results go to PRAXIS_HERO_BROWSER_REPORT (default: heroes-browser.json in the temporary folder).
 *
 * Building 36 projects takes a while, so the suite runs only when asked:
 *
 *   PRAXIS_HERO_BROWSER=next-ts,vite-ts npx vitest run tests/ui/heroesBrowser.test.ts
 *
 * PRAXIS_HERO_BROWSER_WORKSPACE reuses a workspace that already holds the
 * built projects (`npm run ui:matrix -- --target vite-ts --install --build
 * --keep` prints one), and PRAXIS_HERO_BROWSER_STYLES=ora,sayso narrows the
 * heroes. CI runs it in .github/workflows/heroes-browser.yml.
 */

const TARGETS = {
  "next-ts": { framework: "next", script: "start", args: (port: number) => ["-p", String(port), "-H", "127.0.0.1"] },
  "vite-ts": { framework: "vite", script: "preview", args: (port: number) => ["--port", String(port), "--strictPort", "--host", "127.0.0.1"] },
} as const;
type TargetId = keyof typeof TARGETS;

const requested = (process.env.PRAXIS_HERO_BROWSER ?? "").split(",").map((value) => value.trim()).filter(Boolean);
for (const id of requested) {
  if (!(id in TARGETS)) throw new Error(`PRAXIS_HERO_BROWSER: unknown target "${id}" (use ${Object.keys(TARGETS).join(", ")})`);
}
const styles = (process.env.PRAXIS_HERO_BROWSER_STYLES ?? "").split(",").filter(Boolean);
const STYLES = styles.length ? UI_STYLE_IDS.filter((id) => styles.includes(id)) : [...UI_STYLE_IDS];

const VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "phone", width: 390, height: 844 },
] as const;

/*
 * Budgets for an unthrottled production build on the loopback interface.
 *
 * LCP is taken on the first, cold load. The budget is the Web Vitals "needs
 * improvement" ceiling: CI runners are slow, and several heroes reveal their
 * largest text or picture with an entrance animation.
 *
 * CLS is asserted on the cold load too, against the Web Vitals "good"
 * threshold: a first visit is when the self-hosted fonts swap in, and when a
 * server-rendered page is re-laid out by hydration. The swap is the worst
 * case whenever the font arrives after the first paint, which on a loaded
 * runner it usually does. warmCls, after a reload with everything cached,
 * is recorded to tell the two causes apart.
 */
const LCP_BUDGET_MS = 4_000;
const CLS_BUDGET = 0.1;
const SETTLE_MS = 3_000;

interface Measurement {
  target: TargetId;
  style: string;
  viewport: string;
  /** Largest contentful paint on the cold load, ms. */
  lcp: number | null;
  /** Cumulative layout shift on the cold load (asserted). */
  cls: number;
  /** Cumulative layout shift after a reload with fonts and pictures cached (recorded only). */
  warmCls: number;
  consoleErrors: string[];
  violations: Array<{ id: string; impact: string; nodes: number; help: string }>;
  headline: string;
  serverHeadline?: string;
}

const results: Measurement[] = [];

describe.skipIf(requested.length === 0)("landing-page heroes in a browser", () => {
  let browser: Browser;
  beforeAll(async () => { browser = await chromium.launch({ headless: true }); });
  afterAll(async () => {
    await browser?.close();
    const report = process.env.PRAXIS_HERO_BROWSER_REPORT ?? path.join(os.tmpdir(), "heroes-browser.json");
    await writeFile(report, `${JSON.stringify(results, null, 2)}\n`);
    console.table(results.map(({ target, style, viewport, lcp, cls, warmCls, consoleErrors, violations }) => ({
      target,
      style,
      viewport,
      lcp: lcp === null ? null : Math.round(lcp),
      cls: Number(cls.toFixed(4)),
      warmCls: Number(warmCls.toFixed(4)),
      errors: consoleErrors.length,
      axe: violations.length,
    })));
  });

  describe.each(requested as TargetId[])("%s", (target) => {
    let root: string;
    let owned = false;

    beforeAll(async () => {
      const reuse = process.env.PRAXIS_HERO_BROWSER_WORKSPACE;
      if (reuse) {
        root = reuse;
        return;
      }
      owned = true;
      root = await mkdtemp(path.join(os.tmpdir(), `praxis-heroes-${target}-`));
      const outputs = [];
      for (const style of STYLES) {
        const name = `${target}-${style}`;
        const config = validateConfig({
          schemaVersion: 1,
          name,
          projectType: "frontend",
          language: "typescript",
          frontend: { framework: TARGETS[target].framework, styling: "tailwind-shadcn", ui: { mode: "template", style } },
          deployment: [],
          packageManager: "npm",
          installDependencies: false,
          initializeGit: false,
        });
        outputs.push({ name, output: await generateProject(config, { cwd: root, templatesRoot: path.resolve("templates") }) });
      }
      // One install in the workspace root; each project resolves packages upward (see ui:matrix).
      await installWorkspace(root, outputs, `praxis-heroes-${target}`);
      for (const { output } of outputs) await run("npm", ["run", "build"], output);
    }, 60 * 60_000);

    afterAll(async () => {
      if (owned) await rm(root, { recursive: true, force: true });
    });

    it.each(STYLES)("%s", async (style) => {
      const project = path.join(root, `${target}-${style}`);
      expect(existsSync(project), `${project} is not built`).toBe(true);
      const port = await freePort();
      const server = spawn("npm", ["run", TARGETS[target].script, "--", ...TARGETS[target].args(port)], {
        cwd: project,
        detached: process.platform !== "win32",
        stdio: ["ignore", "pipe", "pipe"],
        env: { ...process.env, NODE_ENV: "production", NEXT_TELEMETRY_DISABLED: "1" },
      });
      let log = "";
      server.stdout?.on("data", (chunk) => { log += chunk; });
      server.stderr?.on("data", (chunk) => { log += chunk; });
      const url = `http://127.0.0.1:${port}/`;
      const problems: string[] = [];
      try {
        await waitForServer(url, server, () => log);
        let serverHeadline: string | undefined;
        if (target === "next-ts") serverHeadline = await renderedWithoutJavaScript(browser, url);
        for (const viewport of VIEWPORTS) {
          const measurement = await measure(browser, url, viewport);
          const record: Measurement = { target, style, viewport: viewport.name, ...measurement, serverHeadline };
          results.push(record);
          const where = `${target} ${style} ${viewport.name}`;
          for (const error of record.consoleErrors) problems.push(`${where}: console error: ${error}`);
          for (const violation of record.violations) {
            problems.push(`${where}: axe ${violation.impact} ${violation.id} (${violation.nodes} nodes): ${violation.help}`);
          }
          if (record.lcp === null) problems.push(`${where}: no largest-contentful-paint entry`);
          else if (record.lcp > LCP_BUDGET_MS) problems.push(`${where}: LCP ${Math.round(record.lcp)} ms > ${LCP_BUDGET_MS} ms`);
          if (record.cls > CLS_BUDGET) problems.push(`${where}: CLS ${record.cls.toFixed(3)} > ${CLS_BUDGET}`);
          if (!record.headline) problems.push(`${where}: the page has no <h1> headline`);
          if (target === "next-ts" && normalise(serverHeadline ?? "") !== normalise(record.headline)) {
            problems.push(`${where}: server-rendered headline ${JSON.stringify(serverHeadline)} differs from ${JSON.stringify(record.headline)}`);
          }
        }
      } finally {
        await stop(server);
      }
      expect(problems).toEqual([]);
    }, 180_000);
  });
});

/**
 * Opens the page at one size: a cold load for LCP, CLS, console errors
 * and the headline, then a reload for warm CLS; axe runs in a second context
 * with reduced motion, so it judges each hero at rest rather than mid-fade.
 */
async function measure(
  browser: Browser,
  url: string,
  viewport: { width: number; height: number },
): Promise<Omit<Measurement, "target" | "style" | "viewport" | "serverHeadline">> {
  const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height } });
  const page = await context.newPage();
  const consoleErrors: string[] = [];
  page.on("console", (message) => { if (message.type() === "error") consoleErrors.push(message.text()); });
  page.on("pageerror", (error) => consoleErrors.push(error.message));
  page.on("requestfailed", (request) => consoleErrors.push(`request failed: ${request.url()} ${request.failure()?.errorText ?? ""}`));
  await page.addInitScript(() => {
    const vitals = { lcp: null as number | null, cls: 0 };
    (window as unknown as { __vitals: typeof vitals }).__vitals = vitals;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) vitals.lcp = entry.startTime;
    }).observe({ type: "largest-contentful-paint", buffered: true });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as Array<PerformanceEntry & { value: number; hadRecentInput: boolean }>) {
        if (!entry.hadRecentInput) vitals.cls += entry.value;
      }
    }).observe({ type: "layout-shift", buffered: true });
  });
  const vitals = () => page.evaluate(() => (window as unknown as { __vitals: { lcp: number | null; cls: number } }).__vitals);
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

/** Serious and critical axe violations, with the page at rest. */
async function axe(browser: Browser, url: string, viewport: { width: number; height: number }): Promise<Measurement["violations"]> {
  const context = await browser.newContext({ viewport, reducedMotion: "reduce" });
  const page = await context.newPage();
  try {
    await page.goto(url, { waitUntil: "load" });
    await page.waitForTimeout(SETTLE_MS);
    const { violations } = await new AxeBuilder({ page }).analyze();
    return violations
      .filter((violation) => violation.impact === "serious" || violation.impact === "critical")
      .map((violation) => ({ id: violation.id, impact: violation.impact!, nodes: violation.nodes.length, help: violation.help }));
  } finally {
    await context.close();
  }
}

/** The headline as the server sends it: the page loaded with JavaScript off. */
async function renderedWithoutJavaScript(browser: Browser, url: string): Promise<string> {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page: Page = await context.newPage();
  try {
    await page.goto(url, { waitUntil: "domcontentloaded" });
    return await headlineOf(page);
  } finally {
    await context.close();
  }
}

/** The first <h1>'s text, or its aria-label when it is drawn (Juno draws its name in pixels). */
async function headlineOf(page: Page): Promise<string> {
  const h1 = page.locator("h1").first();
  if (await h1.count() === 0) return "";
  return normalise(await h1.evaluate((element) => element.textContent?.trim() || element.getAttribute("aria-label") || ""));
}

function normalise(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      probe.close(() => (address && typeof address === "object" ? resolve(address.port) : reject(new Error("no port"))));
    });
  });
}

async function waitForServer(url: string, server: ChildProcess, log: () => string): Promise<void> {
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

async function stop(server: ChildProcess): Promise<void> {
  if (server.exitCode !== null || server.pid === undefined) return;
  const exited = new Promise((resolve) => server.once("exit", resolve));
  try {
    // npm runs the server as a child; signal the whole process group.
    if (process.platform === "win32") server.kill();
    else process.kill(-server.pid, "SIGTERM");
  } catch {
    return;
  }
  await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, 5_000))]);
}

function run(command: string, args: string[], cwd: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, stdio: "inherit", shell: process.platform === "win32" });
    child.once("error", reject);
    child.once("close", (code) => code === 0
      ? resolve()
      : reject(new Error(`${command} ${args.join(" ")} exited with ${code} in ${cwd}`)));
  });
}
