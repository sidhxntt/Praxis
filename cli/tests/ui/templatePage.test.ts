import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Browser } from "playwright";
import { UI_STYLE_IDS } from "../../src/ui/catalog";
// @ts-expect-error The authoring scripts are plain ESM without type declarations.
import { launchBrowser } from "../../scripts/ui/browser.mjs";
// @ts-expect-error The authoring scripts are plain ESM without type declarations.
import { VIEWPORTS } from "../../scripts/ui/capture.mjs";
// @ts-expect-error The authoring scripts are plain ESM without type declarations.
import { checkPage } from "../../scripts/ui/page-check.mjs";

/*
 * Each template's core, mounted in a page that has its own header, footer and
 * styles (scripts/ui/page-check.mjs says what is checked), with its media from
 * web/public/templates-media/ and never the network.
 */
describe("landing-page templates as guests on a page", () => {
  let browser: Browser;
  beforeAll(async () => { browser = await launchBrowser(); });
  afterAll(async () => { await browser.close(); });

  it.each(UI_STYLE_IDS)("%s keeps to itself, plays its film and leaves nothing behind", async (id) => {
    expect(await checkPage(id, browser)).toEqual([]);
  }, 180_000);

  it("sees a template that reaches outside its root, leaks or loses its film", async () => {
    const problems: string[] = await checkPage("omni", browser, {
      viewports: [VIEWPORTS[0]],
      patch: (code: string) => `${code}
        const mount = Template.mount;
        Template = { ...Template, mount(host, props) {
          window.addEventListener("scroll", () => {});
          document.body.style.color = "green";
          return mount(host, { ...props, media: "/templates-media/other" });
        } };`,
    });
    const text = problems.join("\n");
    expect(text).toContain("changes the look of the site around it");
    expect(text).toContain("leaves listeners on the page after destroy");
    expect(text).toContain("which media.lock.json does not list");
    expect(text).toMatch(/loads 0 of its film's \d+ files/);
  }, 180_000);
});
