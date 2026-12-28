#!/usr/bin/env node
/**
 * Opens a page at three sizes, saves screenshots and reports faults.
 *
 *   node .claude/skills/web-design/scripts/look.mjs <url> [--out dir] [--stops n]
 *
 * Run it from the folder whose node_modules holds Playwright. The page must
 * already be served; this script starts nothing and installs nothing.
 *
 * Exit code: 0 no faults, 1 faults found, 2 the check could not run.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const SIZES = [
  { name: "390", width: 390, height: 844, touch: true },
  { name: "768", width: 768, height: 1024, touch: true },
  { name: "1440", width: 1440, height: 900, touch: false },
];
const USAGE = `Usage: node look.mjs <url> [--out dir] [--stops n]
  --out dir   where screenshots go (default: a new folder in the system's temp folder)
  --stops n   also save n screens on the way down, for pages with pinned or scroll-driven parts`;
const TALLEST = 16000; // Chromium draws longer full-page pictures wrongly

function stop(message) {
  console.error(message);
  process.exit(2);
}

function readArguments(list) {
  const options = { url: "", out: "", stops: 0 };
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    if (item === "--help" || item === "-h") { console.log(USAGE); process.exit(0); }
    else if (item === "--out") options.out = list[++i] ?? stop(USAGE);
    else if (item === "--stops") options.stops = Number(list[++i]);
    else if (item.startsWith("-") || options.url) stop(USAGE);
    else options.url = item;
  }
  if (!/^(https?|file):/.test(options.url)) stop(USAGE);
  if (!Number.isInteger(options.stops) || options.stops < 0 || options.stops > 40) stop("--stops takes a whole number from 0 to 40.");
  return options;
}

/** The add command of the package manager whose lockfile is nearest. */
function addCommand() {
  const managers = [
    ["pnpm-lock.yaml", "pnpm add -D -E playwright"],
    ["yarn.lock", "yarn add -D -E playwright"],
    ["bun.lock", "bun add -d -E playwright"],
    ["bun.lockb", "bun add -d -E playwright"],
  ];
  for (let folder = process.cwd(); ; folder = path.dirname(folder)) {
    if (fs.existsSync(path.join(folder, "package-lock.json"))) break;
    const found = managers.find(([file]) => fs.existsSync(path.join(folder, file)));
    if (found) return found[1];
    if (folder === path.dirname(folder)) break;
  }
  return "npm install -D -E playwright";
}

function findPlaywright() {
  const load = createRequire(path.join(process.cwd(), "look.js"));
  for (const name of ["playwright", "playwright-core", "@playwright/test"]) {
    try { return load(name).chromium; } catch (error) {
      if (error.code !== "MODULE_NOT_FOUND") throw error;
    }
  }
  return stop(`Playwright is not installed for ${process.cwd()}.
Ask before adding a dependency, then run in the frontend folder:

  ${addCommand()}
  npx playwright install chromium

If Google Chrome is on this machine the second line is not needed.`);
}

async function openBrowser(chromium) {
  const reasons = [];
  for (const options of [{}, { channel: "chrome" }]) {
    try { return await chromium.launch(options); } catch (error) { reasons.push(String(error.message).split("\n")[0]); }
  }
  return stop(`No browser would start (${reasons.join("; ")}).
Install Playwright's own:

  npx playwright install chromium`);
}

/* ---------- These run inside the page ---------- */

/** Sideways scroll: how far, whether the visitor can really scroll it, and what sticks out. */
function findOverflow() {
  const page = document.documentElement, wide = page.clientWidth;
  const extra = page.scrollWidth - wide;
  if (extra <= 1) return null;
  const own = getComputedStyle(page).overflowX;
  const rule = own === "visible" && document.body ? getComputedStyle(document.body).overflowX : own;
  const rightToLeft = getComputedStyle(page).direction === "rtl";
  const out = new Set();
  for (const element of document.body.querySelectorAll("*")) {
    const box = element.getBoundingClientRect();
    if (!box.width || !box.height || getComputedStyle(element).position === "fixed") continue;
    if (rightToLeft ? box.left + scrollX >= -1 : box.right + scrollX <= wide + 1) continue;
    let clipped = false;
    for (let up = element.parentElement; up && up !== document.body; up = up.parentElement) {
      if (getComputedStyle(up).overflowX !== "visible") { clipped = true; break; }
    }
    if (!clipped) out.add(element);
  }
  return {
    extra,
    hidden: rule === "hidden" || rule === "clip",
    causes: [...out].filter((element) => !out.has(element.parentElement)).slice(0, 6)
      .map((element) => `${window.lookName(element)} is ${Math.round(element.getBoundingClientRect().width)}px wide`),
  };
}

/** Everything that can be read from the document at rest. */
function readPage() {
  const name = window.lookName;
  const shown = (element) => {
    if (element.closest("[inert], [aria-hidden='true']")) return false;
    if (element.checkVisibility && !element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false;
    const box = element.getBoundingClientRect();
    return box.width > 1 && box.height > 1 && box.right > 0 && box.bottom + scrollY > 0;
  };

  // A target is as large as the area that reacts: the label of a field, or a picture inside a link.
  const targets = [];
  const query = "a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [role=link], [role=radio], [role=checkbox], [role=switch], [role=tab], [role=menuitem], [role=option], [role=slider]";
  for (const element of document.querySelectorAll(query)) {
    if (element.disabled) continue;
    const parts = [element, ...(element.labels ?? []), ...(element.matches("a, button") ? element.querySelectorAll("*") : [])];
    const boxes = parts.filter((part) => part === element ? shown(part) : part.getBoundingClientRect().width > 1).map((part) => part.getBoundingClientRect());
    if (!boxes.length || (!shown(element) && !element.labels?.length)) continue;
    const left = Math.min(...boxes.map((b) => b.left)), right = Math.max(...boxes.map((b) => b.right));
    const top = Math.min(...boxes.map((b) => b.top)), bottom = Math.max(...boxes.map((b) => b.bottom));
    targets.push({ element, left, right, top, bottom, x: (left + right) / 2, y: (top + bottom) / 2, small: right - left < 23.5 || bottom - top < 23.5 });
  }
  // WCAG 2.5.8 lets a small target pass when it stands inside a sentence, when it is the browser's own
  // control, or when a 24px circle on it touches no other target.
  const inSentence = ({ element }) => {
    if (getComputedStyle(element).display !== "inline" || !element.parentElement) return false;
    let around = element.parentElement.textContent;
    for (const link of element.parentElement.querySelectorAll("a, button")) around = around.replace(link.textContent, " ");
    return (around.match(/\p{L}{2,}/gu) ?? []).length >= 2;
  };
  const native = ({ element }) => element.matches("input[type=checkbox], input[type=radio]") && getComputedStyle(element).appearance !== "none";
  const crowded = (one) => targets.some((other) => {
    if (other === one || other.element.contains(one.element) || one.element.contains(other.element)) return false;
    const dx = Math.max(other.left - one.x, 0, one.x - other.right), dy = Math.max(other.top - one.y, 0, one.y - other.bottom);
    return Math.hypot(dx, dy) < 12 || (other.small && Math.hypot(other.x - one.x, other.y - one.y) < 24);
  });
  const tight = [], loose = [];
  for (const one of targets) {
    if (!one.small || inSentence(one) || native(one)) continue;
    (crowded(one) ? tight : loose).push(`${name(one.element)} is ${Math.round(one.right - one.left)} x ${Math.round(one.bottom - one.top)}px`);
  }

  const tiny = new Map(), walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const element = walk.currentNode.parentElement;
    if (!walk.currentNode.nodeValue.trim() || tiny.has(element) || element.closest("svg, script, style, noscript, template")) continue;
    const size = parseFloat(getComputedStyle(element).fontSize);
    if (size < 11.95 && shown(element)) tiny.set(element, `${name(element)} is ${size.toFixed(1)}px`);
  }

  return {
    title: document.title.trim(),
    lang: document.documentElement.lang,
    viewport: !!document.querySelector("meta[name=viewport]"),
    headings: [...document.querySelectorAll("h1")].filter((h) => getComputedStyle(h).display !== "none").map((h) => h.textContent.trim().replace(/\s+/g, " ").slice(0, 60)),
    noAlt: [...document.querySelectorAll("img:not([alt])")].filter((image) => !image.closest("[aria-hidden='true'], [role=presentation], [role=none]")).map((image) => `${name(image)} ${(image.currentSrc || image.src).split("/").pop().slice(0, 60)}`),
    tight, loose, tiny: [...tiny.values()],
  };
}

/** Animations that run on the clock (not on the scroll position) right now. */
function readMotion() {
  const moves = /^(transform|translate|scale|rotate|left|right|top|bottom|inset|margin|width|height|offset|backgroundPosition|clipPath|d$)/;
  return document.getAnimations()
    .filter((animation) => animation.playState === "running" && (!animation.timeline || animation.timeline instanceof DocumentTimeline))
    .map((animation) => ({
      moves: (animation.effect?.getKeyframes?.() ?? []).some((frame) => Object.keys(frame).some((key) => moves.test(key))),
      text: `${window.lookName(animation.effect?.target)} (${animation.animationName ?? animation.transitionProperty ?? "script"})`,
    }));
}

/** Installed first in every page: a short name for an element. */
function installName() {
  window.lookName = (element) => {
    if (!element) return "unknown element";
    const classes = [...element.classList].slice(0, 2).map((c) => `.${c}`).join("");
    const text = (element.getAttribute("aria-label") || element.textContent || "").trim().replace(/\s+/g, " ").slice(0, 28);
    return `<${element.localName}${element.id ? `#${element.id}` : ""}${classes}>${text ? ` "${text}"` : ""}`;
  };
}

/* ---------- The visit ---------- */

/** One heading of the report; the same finding at several sizes is one line. */
class Report {
  faults = new Map();
  notes = new Map();
  add(kind, title, text, size = "") {
    const group = this[kind].get(title) ?? this[kind].set(title, new Map()).get(title);
    const sizes = group.get(text) ?? group.set(text, new Set()).get(text);
    if (size) sizes.add(size);
  }
  print(kind, label) {
    if (!this[kind].size) return;
    console.log(`\n${label}`);
    for (const [title, group] of this[kind]) {
      console.log(`  ${title} (${group.size})`);
      for (const [text, sizes] of [...group].slice(0, 8)) console.log(`    - ${text}${sizes.size ? `  [${[...sizes].join(", ")}]` : ""}`);
      if (group.size > 8) console.log(`    - and ${group.size - 8} more`);
    }
  }
}

async function visit(browser, url, size, report, extra = {}) {
  const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, hasTouch: size.touch, isMobile: size.touch, ...extra });
  await context.addInitScript(installName);
  const page = await context.newPage(), label = extra.reducedMotion ? `${size.name} reduced motion` : size.name;
  page.on("pageerror", (error) => report.add("faults", "Script errors", String(error).split("\n")[0], label));
  page.on("console", (message) => {
    // A failed request is reported by its address below.
    if (message.type() === "error" && !message.text().startsWith("Failed to load resource")) report.add("faults", "Console errors", message.text().split("\n")[0].slice(0, 300), label);
  });
  page.on("response", (response) => {
    if (response.status() >= 400) report.add(/favicon\.ico$/.test(response.url()) ? "notes" : "faults", "Failed requests", `${response.status()} ${response.url()}`, label);
  });
  page.on("requestfailed", (request) => {
    const reason = request.failure()?.errorText ?? "failed";
    if (reason !== "net::ERR_ABORTED") report.add("faults", "Failed requests", `${reason} ${request.url()}`, label);
  });
  await page.goto(url, { waitUntil: "load", timeout: 30000 });
  await page.waitForLoadState("networkidle", { timeout: 5000 }).catch(() => {}); // a page that polls never goes quiet
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.waitForTimeout(1500);
  return { page, context };
}

const pageHeight = (page) => page.evaluate(() => document.documentElement.scrollHeight);
const scrollTo = (page, y) => page.evaluate((top) => window.scrollTo({ top, behavior: "instant" }), y);

/** Walks down the page so that lazy parts load; calls `at` on every screen. */
async function walkDown(page, step, at) {
  for (let y = 0, count = 0; count < 100; y += step, count++) {
    await scrollTo(page, y);
    await page.waitForTimeout(150);
    await at?.();
    if (y + step >= await pageHeight(page)) break;
  }
}

async function look(browser, options, size, report) {
  const { page, context } = await visit(browser, options.url, size, report);
  const file = (name) => path.join(options.out, `${size.name}-${name}.png`);
  await page.screenshot({ path: file("top") });

  let overflow = null;
  await walkDown(page, Math.round(size.height * 0.8), async () => { overflow ??= await page.evaluate(findOverflow); });
  await page.waitForFunction(() => [...document.images].every((image) => image.complete || image.loading === "lazy"), null, { timeout: 5000 }).catch(() => {});
  const height = await pageHeight(page);
  for (let i = 0; i < options.stops; i++) {
    await scrollTo(page, (height - size.height) * (options.stops === 1 ? 0 : i / (options.stops - 1)));
    await page.waitForTimeout(1000);
    await page.screenshot({ path: file(`stop-${String(i + 1).padStart(2, "0")}`) });
  }
  await scrollTo(page, 0);
  await page.waitForTimeout(1800);
  if (height > TALLEST) report.add("notes", "Long page", `${height}px; the full picture stops at ${TALLEST}px`, size.name);
  await page.screenshot({ path: file("full"), fullPage: true, ...(height > TALLEST ? { clip: { x: 0, y: 0, width: size.width, height: TALLEST } } : {}) });

  overflow ??= await page.evaluate(findOverflow);
  if (overflow) {
    const kind = overflow.hidden ? "notes" : "faults", title = overflow.hidden ? "Wider than the screen, cut off by overflow-x" : "Sideways scroll";
    for (const cause of overflow.causes.length ? overflow.causes : [`${overflow.extra}px too wide; no single element found`]) report.add(kind, title, cause, size.name);
  }
  const found = await page.evaluate(readPage);
  if (!found.headings.length) report.add("faults", "Main heading", "no h1", size.name);
  if (found.headings.length > 1) report.add("notes", "More than one h1", found.headings.join(" | "), size.name);
  if (!found.title) report.add("faults", "Document", "no <title>");
  if (!found.lang) report.add("faults", "Document", "no lang on <html>");
  if (!found.viewport) report.add("faults", "Document", "no viewport meta tag");
  for (const text of found.noAlt) report.add("faults", "Images without alt", text, size.name);
  for (const text of found.tight) report.add("faults", "Tap targets under 24px, too close to another", text, size.name);
  for (const text of found.loose) report.add("notes", "Tap targets under 24px, saved by the space around them", text, size.name);
  for (const text of found.tiny) report.add("notes", "Text under 12px", text, size.name);
  await context.close();
}

/** With reduced motion asked for, the page should be still at every stop. */
async function lookStill(browser, options, report) {
  const size = SIZES[2], { page, context } = await visit(browser, options.url, size, report, { reducedMotion: "reduce" });
  const label = "Still moving under prefers-reduced-motion";
  await walkDown(page, size.height, async () => {
    await page.waitForTimeout(500);
    let before = await page.screenshot(), changing = true;
    for (let i = 0; i < 4 && changing; i++) { // late pictures settle; an endless loop does not
      await page.waitForTimeout(450);
      const after = await page.screenshot();
      changing = !after.equals(before);
      before = after;
    }
    const running = await page.evaluate(readMotion);
    for (const one of running) report.add(one.moves ? "faults" : "notes", one.moves ? label : "Fading or recolouring under prefers-reduced-motion", one.text);
    if (changing && !running.length) report.add("faults", label, `the picture keeps changing near ${await page.evaluate(() => Math.round(scrollY))}px (canvas, video, GIF or a timer)`);
  });
  await scrollTo(page, 0);
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(options.out, "1440-reduced.png"), fullPage: await pageHeight(page) <= TALLEST });
  await context.close();
}

const options = readArguments(process.argv.slice(2));
const chromium = findPlaywright();
options.out = path.resolve(options.out || fs.mkdtempSync(path.join(os.tmpdir(), "look-")));
fs.mkdirSync(options.out, { recursive: true });
const browser = await openBrowser(chromium), report = new Report();
try {
  for (const size of SIZES) await look(browser, options, size, report);
  await lookStill(browser, options, report);
} catch (error) {
  await browser.close();
  stop(`Could not check ${options.url}: ${String(error.message).split("\n")[0]}`);
}
await browser.close();

console.log(`Looked at ${options.url} at ${SIZES.map((s) => `${s.width}x${s.height}`).join(", ")}`);
console.log(`Screenshots: ${options.out}`);
report.print("faults", "FAULTS");
report.print("notes", "NOTES (judge these yourself)");
if (!report.faults.size) console.log("\nNo faults found. Now open the screenshots: this script cannot see whether the page is good.");
process.exitCode = report.faults.size ? 1 : 0;
