#!/usr/bin/env node
// construct-placeholder: temporary content, replace before release
// Renders what you made so you can look at it. You cannot judge an SVG by reading its code.
//   node render.mjs <file.html|file.svg|url> <out.png> [--width 1200] [--height 0=whole page] [--scale 2] [--transparent]
//   node render.mjs --export <brand-dir>     PNGs of every logo file for handover (logo/png/)
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { args, die, screenshot } from "./lib.mjs";

const a = args(process.argv.slice(2), ["transparent"]);

export function svgSize(svg) {
  const m = svg.match(/viewBox\s*=\s*["']\s*([-\d.eE]+)[\s,]+([-\d.eE]+)[\s,]+([-\d.eE]+)[\s,]+([-\d.eE]+)/);
  return m ? { w: Number(m[3]), h: Number(m[4]) } : null;
}

// One SVG to a PNG of a given width, transparent, optional padding (share of the width) and ground.
export function svgToPng(svgPath, png, { width = 1024, pad = 0, ground = null, colour = "#000", square = false } = {}) {
  const svg = readFileSync(svgPath, "utf8");
  const s = svgSize(svg);
  if (!s) die(`${svgPath} has no viewBox`);
  const inner = width * (1 - pad * 2);
  const hFit = square ? width : Math.round((inner * s.h) / s.w + width * pad * 2);
  const tmp = mkdtempSync(join(tmpdir(), "brand-r-"));
  const page = join(tmp, "p.html");
  writeFileSync(
    page,
    `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;${ground ? `background:${ground};` : "background:transparent;"}}
.b{width:${width}px;height:${hFit}px;display:grid;place-items:center;color:${colour}}
.b img{${square ? `max-width:${inner}px;max-height:${inner}px;width:${s.w >= s.h ? inner + "px" : "auto"};height:${s.w >= s.h ? "auto" : inner + "px"}` : `width:${inner}px;height:auto`};display:block}</style>
<div class="b"><img src="data:image/svg+xml;base64,${Buffer.from(svg.replace(/currentColor/g, colour)).toString("base64")}"></div>`,
  );
  screenshot(page, png, { width, height: hFit, scale: 1, transparent: !ground, budget: 2000 });
  rmSync(tmp, { recursive: true, force: true });
}

if (a.export) {
  const dir = a.export === true ? a._[0] : a.export;
  const logo = join(dir, "logo");
  if (!existsSync(logo)) die(`no logo folder in ${dir}`);
  const out = join(logo, "png");
  mkdirSync(out, { recursive: true });
  const brand = existsSync(join(dir, "brand.json")) ? JSON.parse(readFileSync(join(dir, "brand.json"), "utf8")) : {};
  const pal = brand.colour?.palette || [];
  const ground = pal.find((c) => c.role === "ground")?.hex || "#ffffff";
  const main = pal.find((c) => c.role === "brand")?.hex || "#000000";
  for (const f of readdirSync(logo).filter((f) => f.endsWith(".svg"))) {
    const name = basename(f, ".svg");
    if (name === "favicon") {
      for (const px of [32, 180, 512]) svgToPng(join(logo, f), join(out, `favicon-${px}.png`), { width: px, square: true });
    } else {
      svgToPng(join(logo, f), join(out, `${name}.png`), { width: 2000 });
    }
    console.log(`logo/png/${name}*.png`);
  }
  // Social avatar: the symbol (or favicon) centred on the brand colour, safe inside a circle crop.
  const mark = ["favicon.svg", "symbol.svg"].map((f) => join(logo, f)).find(existsSync);
  if (mark) {
    svgToPng(mark, join(out, "avatar-800.png"), { width: 800, pad: 0.24, square: true, ground: /fill="#|fill:#/.test(readFileSync(mark, "utf8")) ? ground : main, colour: ground });
    console.log("logo/png/avatar-800.png");
  }
} else {
  const [src, png] = a._;
  if (!src || !png) die("usage: node render.mjs <file.html|file.svg|url> <out.png> [--width 1200] [--height 0] [--scale 2] [--transparent]\n       node render.mjs --export <brand-dir>");
  const r = screenshot(src, png, { width: Number(a.width || 1200), height: Number(a.height || 0), scale: Number(a.scale || 2), transparent: !!a.transparent });
  console.log(`${png} (${r.width}x${r.height} @${r.scale}x). Open it and look.`);
}
