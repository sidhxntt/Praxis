import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Browser, chromium, type Page } from "playwright";
import { UI_STYLE_IDS } from "../../src/ui/catalog";
import { startGallery } from "../../src/ui/gallery";

describe("visual gallery browser flow", () => {
  let browser: Browser;
  beforeAll(async () => { browser = await chromium.launch({ headless: true }); });
  afterAll(async () => { await browser.close(); });

  it("loads, filters, previews, and returns a keyboard selection to the CLI session", async () => {
    process.env.PRAXIS_MEDIA_BASE = path.resolve("../web/public/templates-media"); // never the network
    const session = await startGallery({ timeoutMs: 25_000 });
    const selectionResult = session.selection.catch(() => undefined);
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    page.setDefaultTimeout(8_000);
    const errors: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error" || message.type() === "warning") errors.push(message.text());
    });
    try {
      await page.goto(session.url, { waitUntil: "networkidle" });
      expect(page.url()).toBe(session.url);
      expect(await page.title()).toBe("Choose a Praxis landing page");
      expect(await page.locator('script[src^="/_next/static/"]').count()).toBeGreaterThan(0);
      expect(await page.locator("h1").textContent()).toBe("Choose a landing page");
      expect(await page.locator("text=/Unhandled Runtime Error|Internal Server Error|Failed to compile/i").count())
        .toBe(0);
      expect(await page.locator("#praxis-starter").count()).toBe(0);

      await page.locator("#traits button", { hasText: "vision" }).click();
      expect(await page.locator("#traits button[aria-pressed=true]").textContent()).toBe("vision");
      expect(await page.locator("#count").textContent()).toBe(`1 of ${UI_STYLE_IDS.length} styles`);
      await page.locator("#traits button", { hasText: "All pages" }).click();
      await page.locator("#search").fill("Omni");
      expect(await page.locator("#count").textContent()).toBe(`1 of ${UI_STYLE_IDS.length} styles`);
      const card = page.locator(".card");
      await card.focus();
      await page.keyboard.press("Enter");
      await page.locator("#preview").waitFor({ state: "visible" });
      expect(await page.locator("#preview").evaluate((dialog: HTMLElement) => {
        const rect = dialog.getBoundingClientRect();
        return Math.abs((window.innerWidth - rect.width) / 2 - rect.left) < 2;
      })).toBe(true);
      expect(await page.locator("#preview-title").textContent()).toBe("Omni Vision");
      expect(await page.locator("#preview-description").textContent())
        .toContain("furry blue eye");
      expect(await page.locator("#preview-details").textContent())
        .toContain("Next.js, Vite, Vue, Astro, Angular");
      expect(await page.locator("#select").evaluate((element: HTMLElement) => {
        const rect = element.getBoundingClientRect();
        return rect.top >= 0 && rect.bottom <= window.innerHeight;
      })).toBe(true);
      // The live page runs at a real 1440×900 desktop size, scaled to fill the 16:10 stage.
      expect(await page.locator("#preview-frame").getAttribute("src")).toBe("/live/omni/");
      const live = page.frameLocator("#preview-frame");
      const stage = live.locator("[data-template=omni].pin .stage");
      await stage.waitFor({ state: "attached" });
      expect(await stage.evaluate((element: HTMLElement) => [window.innerWidth, window.innerHeight, element.getBoundingClientRect().height]))
        .toEqual([1440, 900, 900]);
      // It scrolls with its film under the wheel, all the way down to the pricing section.
      const box = (await page.locator("#preview-frame").boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.wheel(0, 900);
      await live.locator(".stage.playing").waitFor({ state: "attached" });
      expect(await live.locator("#film").evaluate((film: HTMLCanvasElement) => film.width)).toBeGreaterThan(300);
      for (let turn = 0; turn < 12; turn += 1) await page.mouse.wheel(0, 500);
      await live.locator('.links a[aria-current="true"]', { hasText: "Pricing" }).waitFor();
      expect(await page.locator(".live-offline").count()).toBe(0);
      const fit = await page.locator(".live-stage").evaluate((stage: HTMLElement) => {
        const device = stage.querySelector(".live-device")!.getBoundingClientRect();
        const box = stage.getBoundingClientRect();
        const dialog = stage.closest("[role=dialog]")!.getBoundingClientRect();
        const bar = stage.previousElementSibling!.getBoundingClientRect();
        return { box, device, dialog, bar };
      });
      // no empty space: the stage is filled and the dialog is only as tall as bar + stage
      expect(fit.device.width).toBeGreaterThanOrEqual(fit.box.width - 1);
      expect(fit.device.height).toBeGreaterThanOrEqual(fit.box.height - 1);
      expect(Math.abs(fit.dialog.height - (fit.bar.height + fit.box.height))).toBeLessThan(4);

      await page.locator("#preview button", { hasText: "Phone" }).click();
      await page.waitForFunction(() => {
        const frame = document.querySelector("#preview-frame") as HTMLIFrameElement | null;
        return frame?.contentWindow?.innerWidth === 390 && frame.contentWindow.innerHeight === 844;
      });

      await page.setViewportSize({ width: 390, height: 844 });
      await page.locator("#select").scrollIntoViewIfNeeded();
      expect(await page.locator("#select").evaluate((element: HTMLElement) => {
        const rect = element.getBoundingClientRect();
        return rect.top >= 0 && rect.bottom <= window.innerHeight;
      })).toBe(true);
      // Before the choice: the server then closes, whatever the phone preview was still loading.
      expect(errors).toEqual([]);
      await page.locator("#select").click();
      await page.waitForFunction(() =>
        document.querySelector("#status")?.textContent?.includes("return to the terminal"));
      expect(await page.locator("#status").textContent()).toContain("return to the terminal");
      expect(await selectionResult).toBe("omni");
    } finally {
      await context.close();
      await session.close();
      await selectionResult;
    }
  }, 30_000);

  /** A gallery page on its own session, closed again whatever the check does. */
  async function onGallery(check: (page: Page, url: string) => Promise<void>): Promise<void> {
    const session = await startGallery({ timeoutMs: 25_000 });
    const selection = session.selection.catch(() => undefined);
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    page.setDefaultTimeout(5_000);
    try {
      await check(page, session.url);
    } finally {
      await context.close();
      await session.close();
      await selection;
    }
  }

  it("keeps the keyboard in the preview, closes it on Escape and gives the focus back", () => onGallery(async (page, url) => {
    await page.goto(url, { waitUntil: "networkidle" });
    const card = page.locator(".card").first();
    const name = await card.textContent();
    await card.focus();
    await page.keyboard.press("Enter");
    const preview = page.locator("#preview");
    await preview.waitFor({ state: "visible" });
    for (const key of ["Tab", "Shift+Tab"]) {
      for (let step = 0; step < 8; step += 1) {
        await page.keyboard.press(key);
        expect(await page.evaluate(() => {
          const element = document.activeElement!;
          return element === document.body || element.closest("#preview") || element.hasAttribute("data-radix-focus-guard") ? "" : element.outerHTML.slice(0, 80);
        }), key).toBe("");
      }
    }
    await preview.getByRole("button", { name: "Close" }).focus();
    await page.keyboard.press("Escape");
    await preview.waitFor({ state: "hidden" });
    // The dialog gives the focus back just after it is gone.
    await expect.poll(() => page.evaluate(() => document.activeElement?.textContent)).toBe(name);
  }), 30_000);

  it("follows the system's light or dark, and remembers the other when asked", () => onGallery(async (page, url) => {
    const dark = () => page.evaluate(() => document.documentElement.classList.contains("dark"));
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto(url);
    expect(await dark()).toBe(true);
    await page.emulateMedia({ colorScheme: "light" });
    await expect.poll(dark).toBe(false);
    await page.locator("#theme").click();
    expect(await dark()).toBe(true);
    await page.reload();
    expect(await dark()).toBe(true);
    // Back on the system's own choice, it follows the system again.
    await page.locator("#theme").click();
    expect(await dark()).toBe(false);
    await page.emulateMedia({ colorScheme: "dark" });
    await expect.poll(dark).toBe(true);
  }), 30_000);

  it("offers the plain starter page when the terminal takes it", async () => {
    const session = await startGallery({ timeoutMs: 25_000, starter: true });
    const page = await browser.newPage();
    try {
      await page.goto(session.url);
      await page.locator("#praxis-starter").click();
      expect(await session.selection).toBe("starter");
      await page.locator("#status", { hasText: "return to the terminal" }).waitFor();
    } finally {
      await page.close();
      await session.close();
    }
  }, 30_000);

  it("says when the catalog is loading or cannot be loaded, and tries again", () => onGallery(async (page, url) => {
    const answers = [
      { status: 500, contentType: "application/json", body: "[]" },
      "abort",
      { status: 200, contentType: "application/json", body: "<!doctype html>" },
    ] as const;
    let requests = 0;
    let release = () => {};
    const held = new Promise<void>((resolve) => { release = resolve; });
    await page.route("**/catalog.json", async (route) => {
      const answer = answers[requests++];
      await held;
      if (!answer) return route.continue();
      return answer === "abort" ? route.abort() : route.fulfill(answer);
    });
    await page.goto(url);
    await page.locator("#catalog-loading").waitFor();
    expect(await page.locator("#empty").count()).toBe(0);
    release();
    for (let failure = 1; failure <= answers.length; failure += 1) {
      await page.locator("#catalog-error").waitFor();
      expect(requests).toBe(failure);
      expect(await page.locator("#catalog-error").getAttribute("role")).toBe("alert");
      expect(await page.locator("#empty").count()).toBe(0);
      expect(await page.locator("#count").textContent()).not.toContain("0 of 0");
      await page.locator("#catalog-error button").click();
    }
    await page.locator(".card").first().waitFor();
    expect(await page.locator(".card").count()).toBe(UI_STYLE_IDS.length);
    expect(await page.locator("#catalog-error").count()).toBe(0);
  }), 30_000);
});
