#!/usr/bin/env node
// construct-placeholder: temporary content, replace before release
/**
 * Web Designer perf: the page on a mid-range phone over a slow mobile network.
 *
 *   node perf.mjs site/index.html               a file (served over http from its folder)
 *   node perf.mjs http://localhost:3000/        a dev server (a production build is fairer)
 *
 *   --out shots/perf     where perf.json goes (default ./shots/perf next to a file)
 *   --cpu 4              CPU slowdown (default 4, a mid-range Android against a laptop)
 *   --no-throttle        measure at full speed (only the live-thing checks)
 *   --wait 0             extra ms before measuring the loops
 *
 * 390x844 at DPR 3, touch, CPU slowed 4x, network shaped like Lighthouse's
 * mobile run (1.6 Mbps down, 750 Kbps up, 150 ms round trip). It measures the
 * largest paint, layout shift and long tasks; the bytes by kind and the heaviest
 * files; then the live things (canvas, video, requestAnimationFrame loops): how
 * many move on one screen, whether they stop off screen and when the tab hides,
 * the canvas pixel ratio, full-screen blur, video attributes, hydration errors.
 * Read references/performance.md for what each finding means and the fix.
 * Exit code 1 on any FAIL. Lab numbers on your machine: a real phone is the truth.
 */
import fs from "node:fs";
import path from "node:path";
import { launch } from "./lib/browser.mjs";
import { resolveTarget } from "./lib/target.mjs";

const argv = process.argv.slice(2);
const arg = (n, d) => { const i = argv.indexOf(n); return i > -1 && argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : d; };
const has = (n) => argv.includes(n);
const input = argv.find((a, i) => !a.startsWith("--") && !(i > 0 && ["--out", "--cpu", "--wait"].includes(argv[i - 1])));
if (!input) { console.error("usage: node perf.mjs <file.html | folder | url> [--out dir] [--cpu 4] [--no-throttle] [--wait ms]"); process.exit(2); }
const isUrl = /^https?:/i.test(input);
const OUT = path.resolve(arg("--out", isUrl ? "shots/perf" : path.join(fs.statSync(path.resolve(input)).isDirectory() ? input : path.dirname(input), "shots", "perf")));
fs.mkdirSync(OUT, { recursive: true });
const CPU = parseFloat(arg("--cpu", "4")), THROTTLE = !has("--no-throttle"), WAIT = parseInt(arg("--wait", "0"));
const kb = (b) => `${Math.round(b / 1024)} KB`;

const target = await resolveTarget(input);
const { browser, label } = await launch("chromium");
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
// Before any page script: count animation frames and interval ticks, observe paint and shifts.
await ctx.addInitScript(() => {
  const P = (window.__perf = { lcp: 0, lcpEl: "", cls: 0, long: [], raf: 0, tick: 0 });
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => raf((t) => { P.raf++; cb(t); });
  const si = window.setInterval.bind(window);
  window.setInterval = (cb, ms, ...a) => si(typeof cb === "function" ? (...x) => { P.tick++; cb(...x); } : cb, ms, ...a);
  try {
    new PerformanceObserver((l) => { for (const e of l.getEntries()) { P.lcp = e.startTime; const el = e.element; P.lcpEl = el ? el.tagName.toLowerCase() + (el.currentSrc ? " " + el.currentSrc.split("/").pop().slice(0, 50) : el.textContent ? ` "${el.textContent.trim().slice(0, 40)}"` : "") : (e.url || "").split("/").pop(); } }).observe({ type: "largest-contentful-paint", buffered: true });
    new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) P.cls += e.value; }).observe({ type: "layout-shift", buffered: true });
    new PerformanceObserver((l) => { for (const e of l.getEntries()) P.long.push(e.duration); }).observe({ type: "longtask", buffered: true });
  } catch {}
});
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
await cdp.send("Network.enable");
const reqs = new Map();
cdp.on("Network.responseReceived", (e) => reqs.set(e.requestId, { url: e.response.url, type: e.type, bytes: 0, got: 0 }));
cdp.on("Network.dataReceived", (e) => { const r = reqs.get(e.requestId); if (r) r.got += e.encodedDataLength || e.dataLength || 0; });
cdp.on("Network.loadingFinished", (e) => { const r = reqs.get(e.requestId); if (r) r.bytes = e.encodedDataLength; });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message.split("\n")[0]));
page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 200)); });
page.on("response", (r) => { if (r.status() >= 400 && !/favicon/.test(r.url())) errors.push(`HTTP ${r.status()}: ${r.url().slice(0, 120)}`); });
if (THROTTLE) {
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 750e3 / 8 });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: CPU });
}
const fails = [], warns = [], notes = [];
const t0 = Date.now();
try { await page.goto(target.url, { waitUntil: "load", timeout: 120000 }); }
catch (e) { fails.push("The page did not finish loading in 120 s on the slow phone: " + String(e.message).split("\n")[0]); }
const loadS = (Date.now() - t0) / 1000;
await page.waitForTimeout(3000);
const vitals = await page.evaluate(() => ({ ...window.__perf, long: window.__perf.long }));
if (THROTTLE) {
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
}

// ---- loading
const lcp = vitals.lcp / 1000, tbt = vitals.long.reduce((s, d) => s + Math.max(0, d - 50), 0);
if (THROTTLE) {
  const msg = `Largest paint ${lcp.toFixed(1)} s on a slow phone (${vitals.lcpEl || "?"})`;
  if (lcp > 4) fails.push(`${msg}: over 4 s is poor. Shrink and preload the hero picture, fewer fonts, less hero JavaScript.`);
  else if (lcp > 2.5) warns.push(`${msg}: aim under 2.5 s.`);
  else notes.push(msg + ".");
  if (tbt > 600) warns.push(`Main thread blocked ${Math.round(tbt)} ms by long tasks while loading: taps wait. Defer heavy scripts (three.js, shaders) until after the first paint.`);
}
if (vitals.cls > 0.25) fails.push(`Layout shift ${vitals.cls.toFixed(2)}: things jump while loading. Size every picture (width/height or aspect-ratio) and use metric-matched font fallbacks.`);
else if (vitals.cls > 0.1) warns.push(`Layout shift ${vitals.cls.toFixed(2)}: aim under 0.1.`);

const all = [...reqs.values()].map((r) => ({ ...r, bytes: r.bytes || r.got }));
const by = (t) => all.filter((r) => r.type === t);
const sum = (rs) => rs.reduce((s, r) => s + r.bytes, 0);
const total = sum(all), img = by("Image"), font = by("Font"), js = by("Script"), media = by("Media");
notes.push(`Transferred ${kb(total)}: pictures ${kb(sum(img))}, fonts ${kb(sum(font))} (${font.length} files), scripts ${kb(sum(js))}, video ${kb(sum(media))}. Load event ${loadS.toFixed(1)} s.`);
if (total > 3 * 1024 * 1024) warns.push(`${kb(total)} transferred before anyone scrolls much. On 4G that is many seconds; lazy-load below the fold, posters for heavy pieces.`);
const fat = img.filter((r) => r.bytes > 300 * 1024).sort((a, b) => b.bytes - a.bytes);
if (fat.length) warns.push(`Picture files over 300 KB: ${fat.slice(0, 3).map((r) => `${r.url.split("/").pop().slice(0, 40)} ${kb(r.bytes)}`).join("; ")}. WebP or AVIF, hero at most 2000px wide, a phone crop near 1000px.`);
if (font.length > 4) warns.push(`${font.length} font files: every one delays the text. Two families, the weights you use, woff2, subset.`);
if (sum(font) > 250 * 1024) warns.push(`${kb(sum(font))} of fonts. Subset them and drop unused weights.`);
if (sum(js) > 600 * 1024) warns.push(`${kb(sum(js))} of JavaScript on a page a phone opens from a link. Split what the first screen does not need.`);
const fatVideo = media.filter((r) => r.bytes > 2 * 1024 * 1024);
if (fatVideo.length) warns.push(`Video over 2 MB at phone width: ${fatVideo.slice(0, 2).map((r) => `${r.url.split("/").pop().slice(0, 40)} ${kb(r.bytes)}`).join("; ")}. A phone encode (720px, H.264 or VP9, no audio track).`);
const hyd = errors.filter((e) => /hydrat|did not match|server rendered/i.test(e));
if (hyd.length) fails.push(`Hydration mismatch: ${hyd[0].slice(0, 140)}. Round numbers that go into inline styles (toFixed or Math.round), never read window, Date.now() or Math.random() while rendering.`);
else if (errors.length) warns.push(`Script errors: ${[...new Set(errors)].slice(0, 2).join("; ")}`);

// ---- pictures and video in the page
const dom = await page.evaluate(() => {
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  scrollTo({ top: 0, behavior: "instant" });
  const imgs = [...document.images].filter(vis).map((i) => { const r = i.getBoundingClientRect(); return { src: (i.currentSrc || i.src).split("/").pop().slice(0, 40), nw: i.naturalWidth, cw: r.width, top: r.top + scrollY, lazy: i.loading === "lazy", prio: i.fetchPriority }; });
  const vids = [...document.querySelectorAll("video")].filter(vis).map((v) => ({ src: (v.currentSrc || v.src || "").split("/").pop().slice(0, 40), autoplay: v.autoplay, muted: v.muted || v.defaultMuted, inline: v.playsInline, poster: !!v.poster, top: v.getBoundingClientRect().top + scrollY, preload: v.preload }));
  const canv = [...document.querySelectorAll("canvas")].filter(vis).map((c) => { const r = c.getBoundingClientRect(); return { id: c.id || c.className?.toString().split(" ")[0] || "canvas", ratio: c.width / r.width, area: (r.width * r.height) / (innerWidth * innerHeight) }; });
  const blur = [...document.body.querySelectorAll("*")].filter((e) => vis(e) && /blur/.test(getComputedStyle(e).backdropFilter || getComputedStyle(e).webkitBackdropFilter || "")).map((e) => { const r = e.getBoundingClientRect(); return { el: e.tagName.toLowerCase() + (e.className ? "." + e.className.toString().split(" ")[0] : ""), area: (r.width * r.height) / (innerWidth * innerHeight) }; });
  return { imgs, vids, canv, blur, vh: innerHeight };
});
const lcpImg = dom.imgs.find((i) => vitals.lcpEl.includes(i.src) && i.src);
if (lcpImg?.lazy) fails.push(`The largest picture on the first screen (${lcpImg.src}) has loading="lazy": it waits for layout before it even starts. Remove it; add fetchpriority="high".`);
else if (lcpImg && lcpImg.prio !== "high") warns.push(`The first-screen picture ${lcpImg.src} has no fetchpriority="high" (or a preload).`);
const eager = dom.imgs.filter((i) => i.top > dom.vh * 1.5 && !i.lazy);
if (eager.length > 2) warns.push(`${eager.length} pictures far below the fold load eagerly (${eager.slice(0, 3).map((i) => i.src).join(", ")}). loading="lazy" on them.`);
const big = dom.imgs.filter((i) => i.cw > 60 && i.nw > i.cw * 3.3 && img.find((r) => r.url.includes(i.src) && r.bytes > 150 * 1024));
if (big.length) warns.push(`Pictures much wider than they show on a phone: ${big.slice(0, 3).map((i) => `${i.src} ${i.nw}px shown at ${Math.round(i.cw)}px`).join("; ")}. srcset and sizes, or a phone crop.`);
for (const v of dom.vids) {
  if (v.autoplay && !(v.muted && v.inline)) fails.push(`Video ${v.src || "(no src)"} autoplays without muted and playsinline: iPhones will not play it inline.`);
  if (!v.poster) warns.push(`Video ${v.src || "(no src)"} has no poster: a blank box until it loads, and nothing under reduced motion or Save-Data.`);
  if (v.top > dom.vh && v.preload !== "none" && !v.autoplay) warns.push(`Video ${v.src} below the fold preloads (${v.preload}). preload="none" and start it when it nears the screen.`);
}
const sharp = dom.canv.filter((c) => c.ratio > 2.05);
if (sharp.length) warns.push(`Canvas drawn at ${sharp.map((c) => `${c.ratio.toFixed(1)}x (${c.id})`).join(", ")} on a 3x phone: cap the pixel ratio at 2 (1.5 for a full-screen effect). That alone can halve the GPU work.`);
const wideBlur = dom.blur.filter((b) => b.area > 0.4);
if (wideBlur.length) warns.push(`backdrop-filter blur over ${Math.round(wideBlur[0].area * 100)}% of the screen (${wideBlur[0].el}): drops frames on phones while scrolling. Glass on small pieces only (a nav, a chip, a card).`);

// ---- live things: how many move per screen, do they stop off screen and when hidden?
const sleep = (ms) => page.waitForTimeout(ms);
const rate = async (ms = 1200) => { const a = await page.evaluate(() => [window.__perf.raf, window.__perf.tick]); await sleep(ms); const b = await page.evaluate(() => [window.__perf.raf, window.__perf.tick]); return { raf: ((b[0] - a[0]) * 1000) / ms, tick: ((b[1] - a[1]) * 1000) / ms }; };
const moving = async () => {
  // A canvas or video counts as live when its pixels change within 400 ms.
  const hs = await page.$$("canvas, video");
  const out = [];
  for (const h of hs.slice(0, 10)) {
    const box = await h.boundingBox(); if (!box || box.width < 120 || box.height < 80) continue;
    const inView = await h.evaluate((e) => { const r = e.getBoundingClientRect(); return r.bottom > 40 && r.top < innerHeight - 40; });
    if (!inView) continue;
    try {
      const a = await h.screenshot({ scale: "css", timeout: 3000 }); await sleep(400); const b = await h.screenshot({ scale: "css", timeout: 3000 });
      if (!a.equals(b)) out.push(await h.evaluate((e) => e.tagName.toLowerCase() + (e.id ? "#" + e.id : e.className ? "." + e.className.toString().split(" ")[0] : "")));
    } catch {}
  }
  return out;
};
if (WAIT) await sleep(WAIT);
const H = await page.evaluate(() => document.scrollingElement.scrollHeight);
let crowded = null, liveSeen = new Set();
for (let y = 0, k = 0; y < H && k < 8; y += dom.vh * 0.9, k++) {
  await page.evaluate((y) => scrollTo({ top: y, behavior: "instant" }), y); await sleep(500);
  const m = await moving(); m.forEach((x) => liveSeen.add(x));
  if (m.length > 1 && !crowded) crowded = { y, m };
}
if (crowded) warns.push(`${crowded.m.length} live things move on one screen at ${Math.round(crowded.y)}px (${crowded.m.join(", ")}). One heavy live thing at a time: the others show a still and play only when centred or hovered.`);
notes.push(liveSeen.size ? `Live pieces found: ${[...liveSeen].join(", ")}.` : "No canvas or video moved.");
// CSS and Web Animations that never end, on big elements: lighter than a canvas, still a live thing.
const loops = await page.evaluate(() => [...new Set(document.getAnimations().filter((a) => a.playState === "running" && a.effect?.getComputedTiming?.().endTime === Infinity && a.effect.target).map((a) => a.effect.target).filter((e) => { const r = e.getBoundingClientRect(); return r.width * r.height > innerWidth * innerHeight * 0.15; }).map((e) => e.tagName.toLowerCase() + (e.className ? "." + e.className.toString().split(" ")[0] : "")))]);
if (loops.length) notes.push(`Endless CSS animations on large elements: ${loops.slice(0, 4).join(", ")}. Count them as live things (one per screen); pause them off screen with animation-play-state if they animate anything but transform or opacity.`);

// Off screen: find a scroll position where no canvas or video is in view.
const quiet = await page.evaluate(() => {
  const hs = [...document.querySelectorAll("canvas, video")].filter((e) => { const r = e.getBoundingClientRect(); return r.width >= 120 && r.height >= 80; });
  if (!hs.length) return null;
  const H = document.scrollingElement.scrollHeight;
  for (let y = 0; y < H; y += innerHeight / 2) {
    scrollTo({ top: y, behavior: "instant" });
    if (hs.every((e) => { const r = e.getBoundingClientRect(); return r.bottom < -20 || r.top > innerHeight + 20; })) return y;
  }
  return null;
});
if (quiet !== null) {
  await sleep(600);
  const r = await rate();
  const playing = await page.evaluate(() => [...document.querySelectorAll("video")].filter((v) => !v.paused).length);
  if (r.raf > 15) warns.push(`With every canvas and video off screen, requestAnimationFrame callbacks still run ${Math.round(r.raf)} times a second. Pause each loop with an IntersectionObserver (performance.md). If it is a smooth-scroll library, it costs the same on every page.`);
  if (playing) warns.push(`${playing} video(s) keep playing off screen. Pause them with an IntersectionObserver.`);
} else if (liveSeen.size) notes.push("Could not scroll every live piece out of view; the off-screen pause was not tested.");

// Tab hidden: pretend the tab went to the background and watch what keeps going.
if (liveSeen.size || dom.vids.length) {
  await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
  await sleep(400);
  await page.evaluate(() => { Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" }); Object.defineProperty(document, "hidden", { configurable: true, get: () => true }); document.dispatchEvent(new Event("visibilitychange")); });
  await sleep(300);
  const r = await rate();
  const playing = await page.evaluate(() => [...document.querySelectorAll("video")].filter((v) => !v.paused).length);
  if (playing) warns.push(`${playing} video(s) keep playing when the tab is hidden. Pause on visibilitychange.`);
  if (r.tick > 2) warns.push(`Timers keep ticking ${Math.round(r.tick)} times a second with the tab hidden. Stop them on visibilitychange.`);
  if (r.raf > 15) notes.push(`requestAnimationFrame keeps running after visibilitychange (${Math.round(r.raf)}/s). Browsers throttle it in hidden tabs on their own; stop it anyway if the loop also drives audio, timers or network.`);
}

await browser.close();
await target.close();

const report = { input, browser: label, throttled: THROTTLE ? { cpu: CPU, network: "1.6 Mbps / 150 ms" } : false, lcp: +lcp.toFixed(2), cls: +vitals.cls.toFixed(3), tbt: Math.round(tbt), bytes: { total, images: sum(img), fonts: sum(font), scripts: sum(js), video: sum(media) }, live: [...liveSeen], fails, warns, notes };
fs.writeFileSync(path.join(OUT, "perf.json"), JSON.stringify(report, null, 2));
console.log(`\nPerf for ${input} on a slow phone (${label}${THROTTLE ? `, CPU ${CPU}x, 1.6 Mbps` : ", unthrottled"}) -> ${path.join(OUT, "perf.json")}`);
for (const n of notes) console.log("  note  " + n);
for (const f of fails) console.log("  FAIL  " + f);
for (const w of warns) console.log("  warn  " + w);
if (!fails.length && !warns.length) console.log("  clean");
console.log(`\n${fails.length ? fails.length + " FAIL(s)." : "No FAILs."} Lab numbers from one machine; say in the report that no real phone was used if none was.`);
process.exit(fails.length ? 1 : 0);
