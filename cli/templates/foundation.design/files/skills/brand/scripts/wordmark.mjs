#!/usr/bin/env node
// construct-placeholder: temporary content, replace before release
// Turns a name into real outlines: one <path> per letter, kerned, in a tight viewBox.
// A logo must not depend on an installed font, so it never contains <text>.
//   node wordmark.mjs --font <brand>/fonts/x-700.ttf --text "Halden" --out <brand>/logo/wordmark.svg
// Options: --tracking <thousandths of an em, e.g. -20 or 40>   --size <px, default 200>
// Prints the measurements you need to draw a symbol that belongs to the letters:
// cap height, x-height, stem (thickness of a vertical stroke), and each letter's box.
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { args, die } from "./lib.mjs";

const opentype = createRequire(import.meta.url)("./vendor/opentype.min.cjs");
const a = args();
if (!a.font || !a.text) die('usage: node wordmark.mjs --font <file.ttf|otf> --text "<name>" --out <file.svg> [--tracking 0] [--size 200]');
const size = Number(a.size || 200);
const tracking = Number(a.tracking || 0);
const buf = readFileSync(a.font);
const font = opentype.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
const k = size / font.unitsPerEm;
const r = (n) => Math.round(n * 100) / 100;

const glyphs = font.stringToGlyphs(String(a.text));
const missing = [...String(a.text)].filter((ch, i) => glyphs[i] && glyphs[i].index === 0 && ch.trim());
if (missing.length) die(`this font has no glyph for: ${missing.join(" ")}. Pick another font or weight.`);

let x = 0;
const parts = [];
let box = { x1: Infinity, y1: Infinity, x2: -Infinity, y2: -Infinity };
glyphs.forEach((g, i) => {
  const ch = [...String(a.text)][i] ?? "";
  const p = g.getPath(x, 0, size);
  const b = p.getBoundingBox();
  if (p.commands.length) {
    box = { x1: Math.min(box.x1, b.x1), y1: Math.min(box.y1, b.y1), x2: Math.max(box.x2, b.x2), y2: Math.max(box.y2, b.y2) };
    parts.push({ ch, d: p.toPathData(2), x: r(b.x1), w: r(b.x2 - b.x1), top: r(b.y1), bottom: r(b.y2) });
  }
  x += g.advanceWidth * k + (tracking / 1000) * size;
  if (glyphs[i + 1]) x += font.getKerningValue(g, glyphs[i + 1]) * k;
});
if (!parts.length) die("nothing to draw.");

// Measurements from the font itself.
const measure = (ch) => {
  const g = font.charToGlyph(ch);
  if (!g || g.index === 0) return null;
  const b = g.getPath(0, 0, size).getBoundingBox();
  return { w: b.x2 - b.x1, h: b.y2 - b.y1 };
};
const cap = measure("H") || measure("I");
const xh = measure("x");
const stem = measure("I")?.w && measure("l")?.w ? Math.min(measure("I").w, measure("l").w) : measure("l")?.w || measure("I")?.w;

const pad = 0;
const vb = [r(box.x1 - pad), r(box.y1 - pad), r(box.x2 - box.x1 + pad * 2), r(box.y2 - box.y1 + pad * 2)];
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb.join(" ")}" fill="currentColor" role="img" aria-label="${String(a.text).replace(/"/g, "&quot;")}">
${parts.map((p, i) => `  <path id="l${i}" data-letter="${p.ch.replace(/"/g, "&quot;")}" d="${p.d}"/>`).join("\n")}
</svg>
`;
if (a.out) {
  mkdirSync(dirname(a.out), { recursive: true });
  writeFileSync(a.out, svg);
}
const info = {
  out: a.out || null,
  font: font.names.fullName?.en || a.font,
  viewBox: vb.join(" "),
  width: vb[2],
  height: vb[3],
  baselineY: 0,
  capHeight: cap ? r(cap.h) : null,
  xHeight: xh ? r(xh.h) : null,
  stem: stem ? r(stem) : null,
  letters: parts.map((p) => ({ letter: p.ch, x: p.x, width: p.w, top: p.top, bottom: p.bottom })),
  note: "y is negative above the baseline. Draw a symbol with strokes of about the stem thickness and a height tied to the cap height or x-height, so the two belong together.",
};
console.log(JSON.stringify(info, null, 2));
if (!a.out) process.stdout.write(svg);
