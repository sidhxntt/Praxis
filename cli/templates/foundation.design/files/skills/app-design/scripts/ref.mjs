#!/usr/bin/env node
// construct-placeholder: temporary content, replace before release
/**
 * App Designer Pro reference reader (reference.md).
 *
 *   node ref.mjs ref.jpg                      the palette (sampled hexes with their share), the
 *                                             light (where the brightest part sits), the size
 *   node ref.mjs ref.jpg --crop 300,260,600,1280   read only a region: x,y,width,height in the
 *                                             image's pixels (the phone screen inside a Dribbble
 *                                             shot). Prints numbers; Read the image to look at it
 *   ... --crop x,y,w,h --beside ...           with --beside: crop the reference to its screen first,
 *                                             so it and your renders show at the same scale
 *   node ref.mjs ref.jpg --beside shots/r1/today.png [--beside shots/r1/today-android.png]
 *                                             the side-by-side check: the reference and your
 *                                             renders at the same height in one image
 *                                             (beside-<name>.png next to the first render, or --out)
 *
 * The numbers are a start, not the reading: open the reference at full size
 * and write the table in DIRECTION.md yourself (type classes, ratios, grid,
 * radii, glass, pictures, words).
 *
 * Uses the installed Chrome via playwright-core, like shoot.mjs.
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
let chromium;
for (const base of [process.cwd(), path.join(here, "..")]) {
  try { ({ chromium } = createRequire(path.join(base, "package.json"))("playwright-core")); break; } catch {}
}
if (!chromium) { console.error("playwright-core not found. Run once: (cd " + path.join(here, "..") + " && npm install)"); process.exit(2); }
const CHROME = [
  process.env.APP_DESIGNER_CHROME,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].find((p) => p && fs.existsSync(p));

const argv = process.argv.slice(2);
const val = (n) => { const i = argv.indexOf(n); return i > -1 ? argv[i + 1] : undefined; };
const all = (n) => argv.flatMap((a, i) => (a === n && argv[i + 1] ? [argv[i + 1]] : []));
const ref = argv.find((a) => !a.startsWith("--") && !all("--beside").includes(a) && a !== val("--crop") && a !== val("--out"));
if (!ref || !fs.existsSync(ref)) { console.error("usage: node ref.mjs <reference.jpg|png> [--crop x,y,w,h] [--beside render.png ...] [--out file.png]"); process.exit(2); }
const besides = all("--beside");
for (const b of besides) if (!fs.existsSync(b)) { console.error("not found: " + b); process.exit(2); }
const crop = val("--crop") ? val("--crop").split(",").map(Number) : null;

const browser = await chromium.launch({ executablePath: CHROME, headless: true });
const page = await browser.newPage();
await page.goto("about:blank");
const dataUrl = (f) => "data:image/" + (/\.png$/i.test(f) ? "png" : /\.webp$/i.test(f) ? "webp" : "jpeg") + ";base64," + fs.readFileSync(f).toString("base64");

if (!besides.length) {
  const r = await page.evaluate(async ({ src, crop }) => {
    const img = new Image(); img.src = src; await img.decode();
    const [sx, sy, sw, sh] = crop || [0, 0, img.naturalWidth, img.naturalHeight];
    const W = Math.min(240, sw), H = Math.round(sh * (W / sw));
    const c = document.createElement("canvas"); c.width = W; c.height = H;
    const x = c.getContext("2d"); x.drawImage(img, sx, sy, sw, sh, 0, 0, W, H);
    const d = x.getImageData(0, 0, W, H).data;
    const px = []; for (let i = 0; i < d.length; i += 4) px.push([d[i], d[i + 1], d[i + 2]]);
    // k-means in RGB, seeded across the luminance range so dark grounds and small hot colours both survive.
    const lum = (p) => 0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2];
    const sorted = [...px].sort((a, b) => lum(a) - lum(b));
    const K = 10;
    let cent = Array.from({ length: K }, (_, k) => sorted[Math.floor((k + 0.5) * sorted.length / K)].slice());
    // add the most saturated pixel as a seed: the one hot colour is often tiny
    const sat = (p) => Math.max(...p) - Math.min(...p);
    cent[K - 1] = px.reduce((a, b) => (sat(b) > sat(a) ? b : a)).slice();
    let lab = new Array(px.length).fill(0);
    for (let it = 0; it < 12; it++) {
      for (let i = 0; i < px.length; i++) { let best = 0, bd = 1e9; for (let k = 0; k < K; k++) { const dd = (px[i][0] - cent[k][0]) ** 2 + (px[i][1] - cent[k][1]) ** 2 + (px[i][2] - cent[k][2]) ** 2; if (dd < bd) { bd = dd; best = k; } } lab[i] = best; }
      const sum = Array.from({ length: K }, () => [0, 0, 0, 0]);
      for (let i = 0; i < px.length; i++) { const s = sum[lab[i]]; s[0] += px[i][0]; s[1] += px[i][1]; s[2] += px[i][2]; s[3]++; }
      cent = cent.map((c0, k) => (sum[k][3] ? [sum[k][0] / sum[k][3], sum[k][1] / sum[k][3], sum[k][2] / sum[k][3]] : c0));
    }
    const count = new Array(K).fill(0); lab.forEach((l) => count[l]++);
    const hex = (p) => "#" + p.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("").toUpperCase();
    let colours = cent.map((p, k) => ({ hex: hex(p), share: count[k] / px.length, lum: lum(p) / 255, sat: sat(p) / 255 })).filter((c0) => c0.share > 0.004);
    // merge near-duplicates
    const out = [];
    for (const c0 of colours.sort((a, b) => b.share - a.share)) {
      const p = c0.hex.match(/\w\w/g).map((h) => parseInt(h, 16));
      const twin = out.find((o) => { const q = o.hex.match(/\w\w/g).map((h) => parseInt(h, 16)); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 18; });
      if (twin) twin.share += c0.share; else out.push(c0);
    }
    // where the light is: the brightest 2% of pixels, as a position
    const L = px.map(lum), thr = [...L].sort((a, b) => b - a)[Math.floor(L.length * 0.02)];
    let bx = 0, by = 0, n = 0; L.forEach((l, i) => { if (l >= thr) { bx += i % W; by += Math.floor(i / W); n++; } });
    const meanL = L.reduce((a, b) => a + b, 0) / L.length / 255;
    return { w: img.naturalWidth, h: img.naturalHeight, sw, sh, region: crop ? `${sw}x${sh} at ${sx},${sy}` : null, colours: out, light: [bx / n / W, by / n / H], meanL };
  }, { src: dataUrl(ref), crop });
  const where = (v, a, b, c) => (v < 0.34 ? a : v < 0.67 ? b : c);
  console.log(`${path.basename(ref)}  ${r.w}x${r.h}${r.region ? "  region " + r.region : ""}  (aspect ${(r.sw / r.sh).toFixed(3)}, width:height)`);
  console.log(`Overall: ${r.meanL < 0.3 ? "dark" : r.meanL > 0.65 ? "light" : "mid"} (mean lightness ${Math.round(r.meanL * 100)}%). Brightest area: ${where(r.light[1], "top", "middle", "bottom")} ${where(r.light[0], "left", "centre", "right")}: that is the point of light to keep.`);
  console.log("Palette by share (ground first; the one hot colour is usually small and saturated):");
  for (const c of r.colours) console.log(`  ${c.hex}  ${(c.share * 100).toFixed(1).padStart(5)}%  ${c.lum < 0.15 ? "near-black" : c.lum > 0.85 ? "near-white" : c.sat > 0.35 ? "saturated" : c.sat < 0.08 ? "neutral" : "muted"}`);
  console.log("Photographs mix many colours: the clusters inside a picture describe its grade, not UI tokens. Read the UI's own colours with --crop on a flat part.");
} else {
  // Side by side at one height: the reference, then each render.
  const H = 1400;
  const srcs = [ref, ...besides].map(dataUrl);
  // --crop: show only the reference's phone screen, so both sit at the same scale.
  if (crop) srcs[0] = await page.evaluate(async ({ src, crop }) => {
    const img = new Image(); img.src = src; await img.decode();
    const c = document.createElement("canvas"); [c.width, c.height] = [crop[2], crop[3]];
    c.getContext("2d").drawImage(img, crop[0], crop[1], crop[2], crop[3], 0, 0, crop[2], crop[3]);
    return c.toDataURL("image/png");
  }, { src: srcs[0], crop });
  const html = `<body style="margin:0;background:#E9E9EC;display:flex;gap:40px;padding:40px;align-items:flex-start;font:500 22px -apple-system,system-ui;color:#444">${[ref, ...besides].map((f, i) => `<figure style="margin:0"><img src="${srcs[i]}" style="height:${H}px;display:block;border-radius:12px"><figcaption style="padding-top:14px">${i ? "yours: " : "reference: "}${path.basename(f)}</figcaption></figure>`).join("")}</body>`;
  await page.setContent(html);
  await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode())));
  const box = await page.evaluate(() => ({ w: document.body.scrollWidth, h: document.body.scrollHeight }));
  await page.setViewportSize({ width: box.w, height: box.h });
  const out = val("--out") || path.join(path.dirname(besides[0]), `beside-${path.basename(besides[0], path.extname(besides[0]))}.png`);
  await page.screenshot({ path: out, fullPage: true });
  console.log(out);
  console.log('Pass: "same league, same look": type ratios within about 10%, the palette the same at a squint, the same light. Fail: any word, name, picture or logo of theirs, or a layout that matches element for element.');
}
await browser.close();
