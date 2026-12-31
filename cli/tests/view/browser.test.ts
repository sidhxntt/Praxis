import { AxeBuilder } from "@axe-core/playwright";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium, type Browser, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { validateConfig } from "../../src/config/schema";
import type { VerifyStep } from "../../src/verify/types";
import { History } from "../../src/view/history";
import { startViewServer, type ViewSession } from "../../src/view/server";
import { cleanupScratch, generate, scratch, VERSION } from "../lifecycle/helpers";

/** The page of praxiflow view, as it ships, in a browser on real projects. */

const SECTIONS = ["overview", "features", "architecture", "api", "environment", "health", "verify", "trends", "files", "activity", "upgrade", "projects"];
const MARKUP = "<img src=x onerror=alert(1)>";

const steps: VerifyStep[] = [
  { id: "static.one", title: "first check", phase: "static", run: async () => ({ ok: true, findings: [] }) },
  { id: "static.two", title: "second check", phase: "static", run: async () => ({ ok: false, findings: [{ file: "src/a.ts", line: 3, rule: "x/y", message: MARKUP, fix: "mend it" }] }) },
];

describe("praxiflow view in a browser", () => {
  let browser: Browser;
  let session: ViewSession;
  let history: History;

  beforeAll(async () => {
    const root = await generate(validateConfig({
      schemaVersion: 4, name: "api", shape: "backend", packageManager: "npm",
      backend: { architecture: "server", stack: "express", auth: { provider: "jwt" } },
    }));
    await mkdir(path.join(root, "src/modules/auth"), { recursive: true });
    await writeFile(path.join(root, "src/modules/auth/leak.ts"), "export const flag = process.env.DEBUG_FLAG;\n");
    const site = await generate(validateConfig({
      schemaVersion: 4, name: "site", shape: "frontend", packageManager: "npm", frontend: { framework: "vite", language: "typescript" },
    }));
    history = new History(await scratch("praxis-view-browser-"), true);
    await history.sawProject({ root: site, name: "site", stack: "Frontend only" });
    const earlier = { errors: 3, warnings: 0, findings: 3, problems: 0, edited: 0, missingEnv: 9, features: 1, operations: 4 };
    await history.recordSnapshot(root, earlier, new Date(Date.now() - 10 * 86_400_000));
    session = await startViewServer({ root, praxisVersion: VERSION, history, verify: { steps, findExecutable: () => "/bin/true", toolReady: () => ({ ok: true, detail: "" }) } });
    browser = await chromium.launch({ headless: true });
  }, 120_000);
  afterAll(async () => {
    await browser?.close();
    await session?.close();
    await cleanupScratch();
  });

  async function onPage(options: { width?: number; dark?: boolean }, check: (page: Page) => Promise<void>): Promise<void> {
    const context = await browser.newContext({ viewport: { width: options.width ?? 1440, height: 900 }, colorScheme: options.dark ? "dark" : "light", reducedMotion: "reduce" });
    const page = await context.newPage();
    page.setDefaultTimeout(15_000);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(String(error)));
    page.on("console", (message) => { if (["error", "warning"].includes(message.type())) errors.push(message.text()); });
    try {
      await page.goto(session.url);
      await page.locator("[data-page=overview]").waitFor();
      await check(page);
      expect(errors).toEqual([]);
    } finally {
      await context.close();
    }
  }
  const open = async (page: Page, section: string) => {
    await page.locator(`[data-section=${section}]`).click();
    await page.locator(`[data-page=${section}]`).waitFor();
  };

  it.each([["light", false], ["dark", true]])("opens every section without an error or an accessibility problem, in %s", (_name, dark) => onPage({ dark }, async (page) => {
    // The session leaves the address at once.
    expect(page.url()).toBe(`${session.origin}/`);
    expect(await page.locator("[data-section]").evaluateAll((links) => links.map((link) => (link as HTMLElement).dataset.section))).toEqual(SECTIONS);
    for (const section of SECTIONS) {
      await open(page, section);
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.map((violation) => `${violation.id}: ${violation.nodes[0].target}`), section).toEqual([]);
    }
  }), 90_000);

  it.each([390, 320])("fits a phone of %i pixels, with the menu in a sheet", (width) => onPage({ width }, async (page) => {
    for (const section of SECTIONS) {
      await page.getByRole("button", { name: "Toggle Sidebar" }).click();
      await open(page, section);
      // Names what sticks out: fonts differ between systems, so it may do so on one only.
      expect(await page.evaluate(() => {
        if (document.documentElement.scrollWidth <= window.innerWidth) return [];
        const wide = [...document.querySelectorAll("body *")].filter((element) => element.getBoundingClientRect().right > window.innerWidth);
        return [`${document.documentElement.scrollWidth} of ${window.innerWidth}`, ...wide.slice(-6).map((element) => `${element.tagName} ${element.getBoundingClientRect().right} ${element.getAttribute("class")}: ${element.textContent?.slice(0, 60)}`)];
      }), section).toEqual([]);
    }
  }), 60_000);

  it("shows how a count moved, and opens a feature with its finding", () => onPage({}, async (page) => {
    expect(await page.locator("#stats").textContent()).toContain("Down 2 in 30 days");
    expect(await page.locator("[data-slot=chart] path.recharts-area-curve").count()).toBe(2);
    await page.locator("table[aria-label=Features] button", { hasText: "auth" }).click();
    const detail = page.locator("#feature-detail");
    await detail.waitFor();
    expect(await detail.textContent()).toContain("src/modules/auth/leak.ts:1");
    await detail.locator("text=praxiflow explain src/modules/auth").waitFor();
    await page.keyboard.press("Escape");
    await detail.waitFor({ state: "hidden" });
  }), 60_000);

  it("runs verify step by step, shows what it says as text, and remembers the run", () => onPage({}, async (page) => {
    await page.locator("#verify-run").click();
    await page.locator("#verify-steps", { hasText: "verify found problems" }).waitFor();
    const said = await page.locator("#verify-steps").textContent();
    expect(said).toContain("first check");
    expect(said).toContain(MARKUP);
    expect(await page.locator("#verify-steps img").count()).toBe(0);
    await page.locator("[aria-label='Verify runs'] tbody tr", { hasText: "second check" }).first().waitFor();
  }), 60_000);

  it("opens another project, keeps it over a reload and goes back", () => onPage({}, async (page) => {
    const about = page.locator("#subtitle");
    expect(await about.textContent()).toContain("api");
    await open(page, "projects");
    await page.locator("#project-cards button", { hasText: "site" }).click();
    await page.locator("#subtitle", { hasText: "Frontend only" }).waitFor();
    // A project without a backend has a shorter menu.
    expect(await page.locator("[data-section=architecture]").count()).toBe(0);
    await page.reload();
    await page.locator("#subtitle", { hasText: "Frontend only" }).waitFor();
    await page.goBack();
    await page.locator("#subtitle", { hasText: "Express" }).waitFor();
  }), 60_000);
});
