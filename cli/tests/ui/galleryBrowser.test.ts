import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Browser, chromium } from "playwright";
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
      expect(await page.locator("h1").textContent()).toContain("Choose a direction, then make it yours.");
      expect(await page.locator(".compatibility").textContent())
        .toContain("a thin wrapper for Next.js, Vite, Vue, Astro and Angular");
      expect(await page.locator("text=/Unhandled Runtime Error|Internal Server Error|Failed to compile/i").count())
        .toBe(0);

      await page.locator("#open-filters").click();
      await page.locator("#filter-drawer").waitFor({ state: "visible" });
      await page.waitForTimeout(350);
      expect((await page.locator("#filter-drawer").boundingBox())?.x).toBeGreaterThan(900);
      await page.locator(".drawer-close").click();
      expect(await page.locator(".filter-drawer").evaluate((element) =>
        getComputedStyle(element).visibility)).toBe("visible");
      await page.locator(".filter-drawer").waitFor({ state: "hidden" });
      await page.locator("#open-filters").click();
      await page.locator("#filter-drawer").waitFor({ state: "visible" });
      await page.locator("#search").fill("Omni");
      expect(await page.locator("#count").textContent()).toBe(`1 of ${UI_STYLE_IDS.length} styles`);
      await page.locator(".show-results").click();
      const card = page.locator(".card");
      await card.focus();
      await page.keyboard.press("Enter");
      await page.locator("#preview").waitFor({ state: "visible" });
      expect(await page.locator("#preview").evaluate((dialog: HTMLDialogElement) => {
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
        const dialog = stage.closest("dialog")!.getBoundingClientRect();
        const bar = stage.previousElementSibling!.getBoundingClientRect();
        return { box, device, dialog, bar };
      });
      // no empty space: the stage is filled and the dialog is only as tall as bar + stage
      expect(fit.device.width).toBeGreaterThanOrEqual(fit.box.width - 1);
      expect(fit.device.height).toBeGreaterThanOrEqual(fit.box.height - 1);
      expect(Math.abs(fit.dialog.height - (fit.bar.height + fit.box.height))).toBeLessThan(4);

      await page.locator(".device-toggle button", { hasText: "Phone" }).click();
      await page.waitForFunction(() => {
        const frame = document.querySelector("#preview-frame") as HTMLIFrameElement | null;
        return frame?.contentWindow?.innerWidth === 390 && frame.contentWindow.innerHeight === 844;
      });

      await page.setViewportSize({ width: 390, height: 844 });
      expect(await page.locator("#preview").evaluate((dialog: HTMLDialogElement) =>
        dialog.scrollHeight > dialog.clientHeight)).toBe(true);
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
});
