#!/usr/bin/env node
// construct-placeholder: temporary content, replace before release
// Real vector operations on a logo, so a "cut" is a cut and not a rectangle painted over it.
//   node shape.mjs <in.svg> --out <out.svg> [operations, applied in the order below]
//
//   --only l0,l3            apply subtract / unite / slice to these path ids only (default: every path)
//   --subtract "<shape>"    remove a shape from the letters           (repeat with ; between shapes)
//   --unite "<shape>"       weld a shape onto the letters it touches, or add it as a new path "add0"
//   --intersect "<shape>"   keep only what is inside the shape
//   --slice y=<n>           split along a horizontal line (or x=<n> for a vertical one) ...
//   --shift dx,dy             ... move the part below (or right of) the line by dx,dy
//   --gap <n>                 ... and open a gap of n along the line
//   --flatten               weld everything into one path (for mono.svg, stamps, cutting plotters)
//   --pad <n>               space around the result in the new viewBox (default 0)
//   --keep-viewbox          do not refit the viewBox
//
// Start a symbol from nothing with  new:64x64  in place of <in.svg>, then --unite its parts and --subtract the cuts
// (keep the viewBox with --keep-viewbox so it stays square). Add @deg or @deg,cx,cy to any shape to turn it:
//   node shape.mjs new:64x64 --out symbol.svg --keep-viewbox --unite "rect:29,6,6,52;rect:29,6,6,52@60,32,32;rect:29,6,6,52@120,32,32"
//
// A shape is  rect:x,y,w,h[,radius]  circle:cx,cy,r  poly:x,y x,y x,y ...  line:x1,y1,x2,y2,thickness
// or raw path data ("M0 0h10v10z"). Coordinates are the SVG's own (wordmark.mjs prints them:
// baseline y=0, up is negative). Prints the new size and each path's box. Render it and look.
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { args, die } from "./lib.mjs";

const paper = createRequire(import.meta.url)("./vendor/paper-core.min.cjs");
paper.setup(new paper.Size(10, 10));
const a = args(process.argv.slice(2), ["flatten", "keep-viewbox"]);
const src = a._[0];
if (!src) die("usage: node shape.mjs <in.svg> --out <out.svg> [--subtract <shape>] [--unite <shape>] [--slice y=<n> --shift dx,dy --gap n] [--flatten]");
const fresh = String(src).match(/^new:(\d+)x(\d+)$/);
const svg = fresh ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${fresh[1]} ${fresh[2]}" fill="currentColor"></svg>` : readFileSync(src, "utf8");
const head = svg.match(/<svg[^>]*>/)?.[0];
if (!head) die(`${src} is not an SVG`);
const nums = (s) => String(s).split(/[\s,]+/).filter((x) => x !== "").map(Number);

function shape(spec) {
  // a trailing @deg or @deg,cx,cy turns the shape (about its own centre, or about cx,cy)
  const turn = String(spec).trim().match(/^(.*)@(-?[\d.]+)(?:,(-?[\d.]+),(-?[\d.]+))?$/s);
  if (turn) { const p = shape(turn[1]); p.rotate(Number(turn[2]), turn[3] !== undefined ? new paper.Point(Number(turn[3]), Number(turn[4])) : p.bounds.center); return p; }
  const s = String(spec).trim();
  const m = s.match(/^(rect|circle|poly|line):(.*)$/s);
  if (!m) return new paper.CompoundPath(s);
  const n = nums(m[2]);
  if (n.some(Number.isNaN)) die(`bad numbers in shape "${s}"`);
  if (m[1] === "rect") return new paper.Path.Rectangle({ point: [n[0], n[1]], size: [n[2], n[3]], radius: n[4] || 0 });
  if (m[1] === "circle") return new paper.Path.Circle({ center: [n[0], n[1]], radius: n[2] });
  if (m[1] === "line") {
    const [x1, y1, x2, y2, t] = n, len = Math.hypot(x2 - x1, y2 - y1) || 1, nx = (-(y2 - y1) / len) * (t / 2), ny = ((x2 - x1) / len) * (t / 2);
    return new paper.Path({ segments: [[x1 + nx, y1 + ny], [x2 + nx, y2 + ny], [x2 - nx, y2 - ny], [x1 - nx, y1 - ny]], closed: true });
  }
  const pts = [];
  for (let i = 0; i + 1 < n.length; i += 2) pts.push([n[i], n[i + 1]]);
  return new paper.Path({ segments: pts, closed: true });
}
const list = (v) => (v === undefined || v === true ? [] : String(v).split(";").map((x) => x.trim()).filter(Boolean));

// read every <path>
let items = [...svg.matchAll(/<path\b([^>]*?)\sd\s*=\s*"([^"]+)"([^>]*?)\/?>/g)].map((m, i) => {
  const attrs = `${m[1]} ${m[3]}`.replace(/\s+/g, " ").trim();
  return { id: attrs.match(/\bid="([^"]+)"/)?.[1] || `p${i}`, attrs: attrs.replace(/\s*\/$/, ""), path: new paper.CompoundPath(m[2]) };
});
if (!items.length && !fresh) die(`${src} has no <path> elements. Outline text with wordmark.mjs first; turn circles and rects into paths.`);
const only = a.only ? String(a.only).split(",") : null;
const hit = (it) => !only || only.includes(it.id);
const swap = (it, next) => { it.path.remove(); it.path = next; };

for (const spec of list(a.subtract)) { const sh = shape(spec); for (const it of items.filter(hit)) swap(it, it.path.subtract(sh, { insert: false })); }
for (const spec of list(a.intersect)) { const sh = shape(spec); for (const it of items.filter(hit)) swap(it, it.path.intersect(sh, { insert: false })); }
let added = 0;
for (const spec of list(a.unite)) {
  let sh = shape(spec);
  const touching = items.filter(hit).filter((it) => it.path.intersects(sh) || it.path.contains(sh.bounds.center));
  if (!touching.length) { items.push({ id: `add${added++}`, attrs: `id="add${added - 1}"`, path: sh.unite(sh, { insert: false }) }); continue; }
  const first = touching[0];
  for (const it of touching) sh = sh.unite(it.path, { insert: false });
  swap(first, sh);
  items = items.filter((it) => it === first || !touching.includes(it));
}
if (a.slice) {
  const m = String(a.slice).match(/^([xy])=(-?[\d.]+)$/);
  if (!m) die('--slice takes y=<n> or x=<n>');
  const at = Number(m[2]), [dx, dy] = nums(a.shift || "0,0"), gap = Number(a.gap || 0), BIG = 1e5;
  const keep = m[1] === "y" ? new paper.Path.Rectangle({ point: [-BIG, -BIG], size: [2 * BIG, BIG + at - gap / 2] }) : new paper.Path.Rectangle({ point: [-BIG, -BIG], size: [BIG + at - gap / 2, 2 * BIG] });
  const move = m[1] === "y" ? new paper.Path.Rectangle({ point: [-BIG, at + gap / 2], size: [2 * BIG, BIG] }) : new paper.Path.Rectangle({ point: [at + gap / 2, -BIG], size: [BIG, 2 * BIG] });
  for (const it of items.filter(hit)) {
    const top = it.path.intersect(keep, { insert: false });
    const bottom = it.path.intersect(move, { insert: false });
    bottom.translate(new paper.Point(dx || 0, dy || 0));
    // the two parts stay one path, so the letter is still one letter
    const d = [top.pathData, bottom.pathData].filter(Boolean).join(" ");
    swap(it, new paper.CompoundPath(d));
  }
}
if (a.flatten) {
  let all = items[0].path;
  for (const it of items.slice(1)) all = all.unite(it.path, { insert: false });
  items = [{ id: "mark", attrs: 'id="mark"', path: all }];
}
items = items.filter((it) => it.path.pathData);
if (!items.length) die("nothing is left after these operations.");

const r = (n) => Math.round(n * 100) / 100;
let b = items[0].path.bounds;
for (const it of items.slice(1)) b = b.unite(it.path.bounds);
const pad = Number(a.pad || 0);
const vb = a["keep-viewbox"] ? head.match(/viewBox="([^"]+)"/)?.[1] : [r(b.x - pad), r(b.y - pad), r(b.width + pad * 2), r(b.height + pad * 2)].join(" ");
const newHead = /viewBox=/.test(head) ? head.replace(/viewBox="[^"]*"/, `viewBox="${vb}"`) : head.replace("<svg", `<svg viewBox="${vb}"`);
// paper writes y-up-safe absolute data; keep 2 decimals
const data = (p) => p.pathData.replace(/-?\d+\.\d{3,}/g, (n) => String(r(Number(n))));
const out = `${newHead}\n${items.map((it) => `  <path ${it.attrs} d="${data(it.path)}"/>`).join("\n")}\n</svg>\n`;
if (a.out) writeFileSync(a.out, out); else process.stdout.write(out);
console.error(JSON.stringify({ out: a.out || null, viewBox: vb, paths: items.map((it) => ({ id: it.id, x: r(it.path.bounds.x), y: r(it.path.bounds.y), width: r(it.path.bounds.width), height: r(it.path.bounds.height) })) }, null, 1));
