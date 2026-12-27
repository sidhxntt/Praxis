#!/usr/bin/env node
// Checks that a landing-page template is a good guest: it is mounted inside a
// page that has its own header, footer and styles, scrolled from top to bottom,
// and destroyed again.
//
//   node scripts/ui/page-check.mjs omni
//
// It fails when the template changes anything outside its root, does not
// measure from its own root (its links must land although a header sits above
// it), never plays its film, misses a file, logs an error, or leaves a
// listener, frame, timer, class or style behind after destroy. With the media
// folder reduced to the packaged stills it must still show every picture, and
// no empty film canvas may hide them.
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { build } from "vite";
import { launchBrowser } from "./browser.mjs";
import { VIEWPORTS } from "./capture.mjs";
import { coreFile, heroCoreResolver, namedTemplates, templatesRoot } from "./hero-targets.mjs";
import { mediaRoot } from "./media.mjs";

const HEADER = 240;
const ORIGIN = "http://template.test";

async function bundle(id) {
  const root = await mkdtemp(path.join(os.tmpdir(), `praxis-page-${id}-`));
  try {
    // Beside the template, so the resolver finds the kit the core imports.
    const entry = path.join(templatesRoot, `ui.${id}`, "files", "core-ts", coreFile(id));
    const result = await build({
      root,
      configFile: false,
      logLevel: "error",
      publicDir: false,
      plugins: [heroCoreResolver()],
      build: { write: false, lib: { entry, formats: ["iife"], name: "Template", fileName: "template" } },
    });
    const { output } = Array.isArray(result) ? result[0] : result;
    return output[0].code;
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

const HOST_PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Host</title><link rel="icon" href="data:,">
<style>body{margin:0;font:italic 21px/2 serif;letter-spacing:3px;color:rgb(1,2,3);text-transform:uppercase}a{color:red;text-decoration:line-through}h2{font-size:9px}img{max-width:50px}p{margin:40px}</style></head>
<body><header id="site-header" style="height:${HEADER}px"><h2>Site</h2><a href="/">Home</a><p>Text</p></header><div id="host"></div><footer id="site-footer" style="height:1200px"><p>End</p></footer>
<script src="/template.js"></script></body></html>`;

/**
 * The canvas that covers what is under it with one flat colour somewhere in the
 * hero, or "". A film canvas nothing was drawn on can be opaque black: no
 * request fails, yet the visitor sees no still. The screen is compared with and
 * without its canvases at four resting places.
 */
async function blankCover(page) {
  for (const part of [0, 0.35, 0.7, 1]) {
    await page.evaluate((share) => {
      const hero = document.querySelector("[data-template] .hero").getBoundingClientRect();
      scrollTo({ top: scrollY + hero.top + Math.max(0, hero.height - innerHeight) * share, behavior: "instant" });
    }, part);
    await page.waitForTimeout(700);
    const canvases = await page.evaluate(() => [...document.querySelectorAll("[data-template] canvas")].flatMap((canvas) => {
      const box = canvas.getBoundingClientRect();
      const x = Math.max(0, Math.ceil(box.left)), y = Math.max(0, Math.ceil(box.top));
      const width = Math.floor(Math.min(innerWidth, box.right)) - x, height = Math.floor(Math.min(innerHeight, box.bottom)) - y;
      const seen = width > 0 && height > 0 && width * height > innerWidth * innerHeight * 0.1 && canvas.checkVisibility({ visibilityProperty: true, opacityProperty: true });
      return seen ? [{ name: canvas.id || canvas.className || "canvas", clip: { x, y, width, height } }] : [];
    }));
    for (const { name, clip } of canvases) {
      const shown = await flatShare(await page.screenshot({ clip }));
      if (shown < 0.6) continue;
      const hide = (on) => page.evaluate((hidden) => {
        document.getElementById("no-canvas")?.remove();
        if (hidden) document.head.insertAdjacentHTML("beforeend", '<style id="no-canvas">[data-template] canvas { visibility: hidden !important; }</style>');
      }, on);
      await hide(true);
      const under = await flatShare(await page.screenshot({ clip }));
      await hide(false);
      if (shown - under > 0.3) return name;
    }
  }
  return "";
}

/** The share of a picture that has its most common colour, give or take a page's faint grain (8 of 256 levels). */
async function flatShare(png) {
  const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const counts = new Map();
  let most = 0;
  for (let index = 0; index < data.length; index += 3) {
    const colour = data.readUIntBE(index, 3) & 0xf8f8f8;
    const count = (counts.get(colour) ?? 0) + 1;
    counts.set(colour, count);
    if (count > most) most = count;
  }
  return most / (info.width * info.height);
}

/** Every problem found with one template. `patch` changes the bundled code first: the tests prove that faults are seen. */
export async function checkPage(id, browser, { patch = (code) => code, viewports = VIEWPORTS } = {}) {
  const code = patch(await bundle(id));
  const lock = JSON.parse(await readFile(path.join(templatesRoot, `ui.${id}`, "media.lock.json"), "utf8"));
  const problems = [];
  for (const viewport of viewports) {
    for (const media of ["all", "stills"]) problems.push(...(await visit(viewport, media)).map((problem) => `${id} ${viewport.name}${media === "stills" ? " without its film" : ""}: ${problem}`));
  }
  return problems;

  async function visit(viewport, media) {
    const found = [];
    const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height } });
    const page = await context.newPage();
    const requested = new Set();
    await page.route("**/*", async (route) => {
      const { pathname, origin } = new URL(route.request().url());
      if (origin !== ORIGIN) {
        found.push(`asks ${origin} for ${pathname}`);
        return route.abort();
      }
      if (pathname === "/") return route.fulfill({ contentType: "text/html", body: HOST_PAGE });
      if (pathname === "/template.js") return route.fulfill({ contentType: "text/javascript", body: code });
      const prefix = `/templates-media/${id}/`;
      if (pathname.startsWith("/fonts/")) return route.fulfill({ path: path.join(templatesRoot, "ui.catalog", pathname) }).catch(() => found.push(`misses the font ${pathname}`));
      const file = lock.files.find((item) => prefix + item.path === decodeURIComponent(pathname));
      if (!file) {
        found.push(`asks for ${pathname}, which media.lock.json does not list`);
        return route.fulfill({ status: 404 });
      }
      if (media === "stills" && !file.essential) return route.fulfill({ status: 404 });
      requested.add(file.path);
      return route.fulfill({ path: path.join(mediaRoot, id, file.path) });
    });
    page.on("pageerror", (error) => found.push(`throws: ${error.message}`));
    page.on("console", (message) => {
      // The browser itself reports each missing film file; the page must not add to it.
      if (message.type() === "error" && !(media === "stills" && /Failed to load resource/.test(message.text()))) found.push(`console error: ${message.text()}`);
    });
    try {
      await page.goto(`${ORIGIN}/`, { waitUntil: "load" });
      const client = await context.newCDPSession(page);
      const listeners = async () => {
        let count = 0;
        for (const expression of ["window", "document", "document.documentElement", "document.body", "document.getElementById('host')"]) {
          const { result } = await client.send("Runtime.evaluate", { expression });
          count += (await client.send("DOMDebugger.getEventListeners", { objectId: result.objectId })).listeners.length;
        }
        return count;
      };
      const outside = () => page.evaluate((own) => {
        const look = (element) => {
          const style = getComputedStyle(element);
          // The template's own @property names are global by nature and style nothing.
          return [...style].filter((name) => !name.startsWith(own)).map((name) => `${name}:${style.getPropertyValue(name)}`).join(";");
        };
        const { documentElement, body } = document;
        return JSON.stringify([documentElement.className, documentElement.getAttribute("style"), body.className, body.getAttribute("style"),
          ...document.querySelectorAll("#site-header, #site-header *, #site-footer p")].map((item) => (item instanceof Element ? look(item) : item)));
      }, `--${id}-`);
      const siteBefore = await outside();
      const listenersBefore = await listeners();
      // Server-rendered markup, then what React's StrictMode does: mount, destroy, mount.
      await page.evaluate(() => {
        window.running = { frames: 0 };
        const request = window.requestAnimationFrame.bind(window);
        window.requestAnimationFrame = (callback) => { window.running.frames += 1; return request(callback); };
        const host = document.getElementById("host");
        host.innerHTML = window.Template.render({});
        window.markup = host.innerHTML;
        window.Template.mount(host, {}).destroy();
        window.restored = host.innerHTML === window.markup;
        window.page = window.Template.mount(host, {});
      });
      if (!await page.evaluate(() => window.restored)) found.push("destroy does not put the server's markup back");
      await page.waitForLoadState("networkidle");
      if (await outside() !== siteBefore) found.push("changes the look of the site around it");
      for (const target of ["about", "features", "pricing"]) {
        const off = await page.evaluate(async (name) => {
          const root = document.querySelector("[data-template]");
          root.querySelector(`a[href="#${name}"]`).click();
          for (let last = -1, still = 0; still < 6; last = scrollY) {
            await new Promise((resolve) => setTimeout(resolve, 100));
            still = scrollY === last ? still + 1 : 0;
          }
          const section = root.querySelector(`#${name}`).getBoundingClientRect();
          return section.top < innerHeight * 0.35 && section.bottom > innerHeight * 0.5 ? "" : `${Math.round(section.top)}..${Math.round(section.bottom)}`;
        }, target);
        if (off) found.push(`the link to #${target} lands with the section at ${off}`);
      }
      if (media === "stills") {
        const covered = await blankCover(page);
        if (covered) found.push(`hides its stills behind an empty canvas (${covered})`);
      }
      // Down the whole page as a visitor would, and back to the top.
      await page.mouse.move(viewport.width / 2, viewport.height / 2);
      await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
      const height = await page.evaluate(() => document.documentElement.scrollHeight);
      for (let y = 0; y < height; y += 300) {
        await page.mouse.wheel(0, 300);
        await page.waitForTimeout(30);
      }
      await page.waitForLoadState("networkidle");
      const broken = await page.evaluate(() => [...document.querySelectorAll("[data-template] img")]
        .filter((image) => image.complete && image.naturalWidth === 0 && image.currentSrc).map((image) => image.currentSrc));
      for (const source of broken) found.push(`shows a broken picture: ${source}`);
      const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (sideways > 0) found.push(`makes the page scroll sideways by ${sideways} px`);
      const film = lock.files.filter((file) => new RegExp(`^[a-z]+${viewport.name === "phone" ? "-m" : ""}/`).test(file.path) && !file.path.includes("-hd"));
      if (media === "all" && film.length && !film.every((file) => requested.has(file.path))) {
        found.push(`loads ${film.filter((file) => requested.has(file.path)).length} of its film's ${film.length} files`);
      }
      const visible = await page.evaluate(() => [...document.querySelectorAll("[data-template] *")]
        .filter((element) => getComputedStyle(element).position === "fixed" && element.checkVisibility({ visibilityProperty: true, opacityProperty: true })).map((element) => element.className));
      if (visible.length) found.push(`leaves ${visible.join(", ")} on the screen after the page has scrolled past it`);
      await page.evaluate(() => window.page.update({ brand: "Another Name", cta: "Go", href: "/start" }));
      if (!await page.evaluate(() => {
        const root = document.querySelector("[data-template]");
        return root.textContent.includes("Name") && root.querySelector('a[href="/start"]')?.textContent?.includes("Go");
      })) found.push("update does not write brand, cta and href into the page");
      await page.evaluate(() => { window.page.destroy(); window.running.frames = 0; });
      await page.mouse.wheel(0, -900);
      await page.waitForTimeout(500);
      if (await page.evaluate(() => window.running.frames) > 0) found.push("still asks for animation frames after destroy");
      if (await listeners() !== listenersBefore) found.push("leaves listeners on the page after destroy");
      if (!await page.evaluate(() => document.getElementById("host").innerHTML === window.markup)) found.push("leaves changes in its markup after destroy");
    } catch (error) {
      found.push(error instanceof Error ? error.message.split("\n")[0] : String(error));
    } finally {
      await context.close();
    }
    return [...new Set(found)];
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const browser = await launchBrowser();
  const problems = [];
  try {
    for (const id of namedTemplates(process.argv.slice(2))) {
      const found = await checkPage(id, browser);
      problems.push(...found);
      if (!found.length) console.log(`${id}: a good guest, with and without its film, on desktop and phone.`);
    }
  } finally {
    await browser.close();
  }
  if (problems.length) {
    console.error(problems.join("\n"));
    process.exitCode = 1;
  }
}
