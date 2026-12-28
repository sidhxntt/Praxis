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
  beforeAll(async () => { browser = await launchBrowser(); }, 60_000);
  afterAll(async () => { await browser?.close(); });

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

  it("sees an empty film canvas that hides the stills when the film is not there", async () => {
    // What duck once did: its canvas is opaque black until a frame is drawn, and it was shown before that.
    const problems: string[] = await checkPage("duck", browser, {
      viewports: [VIEWPORTS[0]],
      patch: (code: string) => {
        expect(code).toContain(".landed.filmed .pic #film");
        return code.replace(".landed.filmed .pic #film", ".landed .pic #film");
      },
    });
    expect(problems).toEqual(["duck desktop without its film: hides its stills behind an empty canvas (film)"]);
  }, 180_000);

  it("allows the template's own @property names, which are global", async () => {
    const problems: string[] = await checkPage("omni", browser, {
      viewports: [VIEWPORTS[0]],
      patch: (code: string) => `${code}
        const mount = Template.mount;
        Template = { ...Template, mount(host, props) {
          for (const name of ["--omni-test", "--other-test"]) try { CSS.registerProperty({ name, syntax: "<number>", inherits: true, initialValue: name === "--omni-test" ? "1" : "2" }); } catch { /* the second mount */ }
          return mount(host, props);
        } };`,
    });
    expect(problems.join("\n")).toContain("changes the look of the site around it");
    const own: string[] = await checkPage("omni", browser, {
      viewports: [VIEWPORTS[0]],
      patch: (code: string) => `${code}
        const render = Template.render;
        Template = { ...Template, render(props) {
          try { CSS.registerProperty({ name: "--omni-test", syntax: "<number>", inherits: true, initialValue: "1" }); } catch { /* registered */ }
          return render(props);
        } };`,
    });
    expect(own).toEqual([]);
  }, 180_000);
});
