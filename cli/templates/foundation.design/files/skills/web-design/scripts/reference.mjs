#!/usr/bin/env node
// construct-placeholder: temporary content, replace before release
/**
 * Web Designer reference: read a reference picture, and put your render beside it.
 *
 *   node reference.mjs read refs/look.jpg
 *       Its size, the palette sampled from the pixels (hex and share, darkest,
 *       lightest, most saturated) and where the light is (the brightest ninth).
 *       Paste the numbers into the reference table (references/reference.md §1).
 *
 *   node reference.mjs compare refs/look.jpg shots/r1/1440.png --out shots/r1/compare.png
 *       The two side by side at the same height, each with its palette strip
 *       under it, for the side-by-side check (reference.md §8).
 *
 *   --first 1440x900   use only the reference's first screen: its top, cropped
 *                      to that aspect (for a long page grab; 390x844 for a phone grab)
 *   --crop x,y,w,h     use only this rectangle of the reference, in its pixels
 *   --save ref-1.png   also write the cropped reference (read mode)
 */
import fs from "node:fs";
import path from "node:path";
import { launch } from "./lib/browser.mjs";

const VAL = ["--out", "--first", "--crop", "--save"];
const [mode, a, b] = process.argv.slice(2).filter((x, i, arr) => !x.startsWith("--") && !(i > 0 && VAL.includes(arr[i - 1])));
const opt = (n) => { const i = process.argv.indexOf(n); return i > -1 ? process.argv[i + 1] : null; };
const OUT = opt("--out");
const FIRST = opt("--first"), CROP = opt("--crop"), SAVE = opt("--save");
if (!["read", "compare"].includes(mode) || !a || (mode === "compare" && !b)) {
  console.error("usage: node reference.mjs read <image>\n       node reference.mjs compare <reference> <render.png> [--out compare.png]");
  process.exit(2);
}
const MIME = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".avif": "image/avif", ".gif": "image/gif" };
const dataUrl = (f) => `data:${MIME[path.extname(f).toLowerCase()] || "image/png"};base64,${fs.readFileSync(path.resolve(f)).toString("base64")}`;

const { browser } = await launch("chromium");
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });

// Crop the reference in the page (no image tools needed): --first WxH from the top, or --crop x,y,w,h.
let refUrl = dataUrl(a);
if (FIRST || CROP) {
  refUrl = await page.evaluate(async ({ src, first, crop }) => {
    const img = new Image(); img.src = src; await img.decode();
    let [x, y, w, h] = [0, 0, img.width, img.height];
    if (crop) [x, y, w, h] = crop.split(",").map(Number);
    else { const [fw, fh] = first.split("x").map(Number); h = Math.min(img.height, Math.round((img.width * fh) / fw)); }
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    c.getContext("2d").drawImage(img, x, y, w, h, 0, 0, w, h);
    return c.toDataURL("image/png");
  }, { src: refUrl, first: FIRST, crop: CROP });
  if (SAVE) fs.writeFileSync(path.resolve(SAVE), Buffer.from(refUrl.split(",")[1], "base64"));
}

// Runs in the page: k-means on a 160px copy, in RGB, k = 8.
const analyse = async (src) => {
  const img = new Image(); img.src = src; await img.decode();
  const W = 160, H = Math.max(1, Math.round((img.height / img.width) * 160));
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(img, 0, 0, W, H);
  const d = x.getImageData(0, 0, W, H).data, px = [];
  for (let i = 0; i < d.length; i += 4) px.push([d[i], d[i + 1], d[i + 2]]);
  const hex = (p) => "#" + p.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("").toUpperCase();
  const lum = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const sat = ([r, g, b]) => { const mx = Math.max(r, g, b), mn = Math.min(r, g, b); return mx === 0 ? 0 : (mx - mn) / mx; };
  let cs = Array.from({ length: 8 }, (_, k) => px[Math.floor(((k + 0.5) / 8) * px.length)].slice());
  let lab = new Array(px.length).fill(0);
  for (let it = 0; it < 12; it++) {
    const acc = cs.map(() => [0, 0, 0, 0]);
    px.forEach((p, i) => { let best = 0, bd = 1e9; cs.forEach((q, k) => { const dd = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2; if (dd < bd) { bd = dd; best = k; } }); lab[i] = best; const s = acc[best]; s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; s[3]++; });
    cs = cs.map((q, k) => (acc[k][3] ? [acc[k][0] / acc[k][3], acc[k][1] / acc[k][3], acc[k][2] / acc[k][3]] : q));
  }
  const count = cs.map((_, k) => lab.filter((l) => l === k).length);
  const pal = cs.map((q, k) => ({ hex: hex(q), share: count[k] / px.length, lum: lum(q), sat: sat(q) })).filter((p) => p.share > 0.005).sort((p, q) => q.share - p.share);
  // Merge near-duplicates for the printout.
  const out = [];
  for (const p of pal) { const twin = out.find((o) => Math.abs(o.lum - p.lum) < 10 && Math.abs(o.sat - p.sat) < 0.08 && o.hex.slice(1, 2) === p.hex.slice(1, 2)); if (twin) twin.share += p.share; else out.push({ ...p }); }
  const grid = [];
  for (let gy = 0; gy < 3; gy++) for (let gx = 0; gx < 3; gx++) {
    let s = 0, n = 0;
    for (let y = Math.floor((gy * H) / 3); y < Math.floor(((gy + 1) * H) / 3); y++) for (let xx = Math.floor((gx * W) / 3); xx < Math.floor(((gx + 1) * W) / 3); xx++) { s += lum(px[y * W + xx]); n++; }
    grid.push(s / n);
  }
  const names = ["top left", "top", "top right", "left", "centre", "right", "bottom left", "bottom", "bottom right"];
  const bright = grid.indexOf(Math.max(...grid));
  const mean = grid.reduce((s, v) => s + v, 0) / 9;
  return {
    w: img.width, h: img.height, palette: out.slice(0, 8),
    darkest: out.reduce((m, p) => (p.lum < m.lum ? p : m)).hex, lightest: out.reduce((m, p) => (p.lum > m.lum ? p : m)).hex,
    hot: out.filter((p) => p.share > 0.01).reduce((m, p) => (p.sat * (p.lum > 30 ? 1 : 0.3) > m.sat * (m.lum > 30 ? 1 : 0.3) ? p : m)).hex,
    light: `${names[bright]} (${Math.round(grid[bright])} against a mean of ${Math.round(mean)} on 0-255)`, key: mean > 150 ? "high key (bright)" : mean < 70 ? "low key (dark)" : "mid key",
  };
};
const print = (f, r) => {
  console.log(`\n${f}: ${r.w}×${r.h}px, ${r.key}, brightest area ${r.light}`);
  for (const p of r.palette) console.log(`  ${p.hex}  ${String(Math.round(p.share * 100)).padStart(3)}%  ${"█".repeat(Math.max(1, Math.round(p.share * 40)))}`);
  console.log(`  darkest ${r.darkest} · lightest ${r.lightest} · most saturated ${r.hot}`);
};

const ra = await page.evaluate(analyse, refUrl);
print(a, ra);
if (mode === "compare") {
  const rb = await page.evaluate(analyse, dataUrl(b));
  print(b, rb);
  const strip = (r) => `<div style="display:flex;height:28px">${r.palette.map((p) => `<span style="flex:${p.share};background:${p.hex}"></span>`).join("")}</div>`;
  const fig = (f, src, r) => `<figure style="margin:0"><img src="${src}" style="height:760px;display:block">${strip(r)}<figcaption style="padding-top:8px">${path.basename(f)} · ${r.w}×${r.h} · ${r.key}</figcaption></figure>`;
  await page.setContent(`<body style="margin:0"><div id="s" style="display:inline-flex;gap:28px;padding:28px;background:#d6d6d2;font:500 13px system-ui;color:#333">${fig(a, refUrl, ra)}${fig(b, dataUrl(b), rb)}</div></body>`);
  await page.setViewportSize({ width: 6000, height: 900 });
  await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode())));
  const out = path.resolve(OUT || path.join(path.dirname(b), "compare.png"));
  await (await page.$("#s")).screenshot({ path: out });
  console.log(`\n  ${out}\nPass: same league, same look, palettes that read the same at a squint, type ratios within about 10%. Fail: any word, name, picture or logo from the reference, or a layout matched element for element.`);
}
await browser.close();
