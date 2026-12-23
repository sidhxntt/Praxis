#!/usr/bin/env node
// construct-placeholder: temporary content, replace before release
// Makes the brand's imagery from its own colours and shapes, as PNGs you place in tiles.
//
//   node visual.mjs gradient --colours "#a,#b,#c" --style bands|mesh|wave|sun|facet --out <png>
//        [--grain 0.28] [--seed 7] [--angle 180] [--size 1600x900] [--blur 1]
//        Colours come from colour.mjs ramps. Grain is film grain, 0 to 0.6; brand gradients have it, flat ones look digital.
//          bands  soft horizontal bands (a sky)          mesh   blurred fields of colour
//          wave   ribbons flowing across                 sun    a disc of light on a field
//          facet  hard-edged planes of light (a prism)
//
//   node visual.mjs gradient --brand <brand-dir> --name "<gradient name>" --out <png>
//        Renders a gradient exactly as brand.json → gradients defines it (stops, angle, points, grain). Use this one for
//        anything that ships: the definition is the source, so the picture, the token and the guidelines agree.
//
//   node visual.mjs emboss --symbol <svg> --colour "#hex" --bg "#hex" --out <png> [--glow "#hex"] [--scale 0.46] [--depth 7]
//        The symbol as a soft lit 3D object on a lit ground. The fallback when no image model made a 3D render.
//
//   node visual.mjs silhouette --symbol <svg> --mode window|crop|deboss|shadow --out <png>
//        [--fill <picture.png> | --brand <brand-dir> --name "<gradient>" | --fill "#hex"] [--bg "#hex"] [--colour "#hex"] [--scale 0.6] [--lines "#hex"]
//        The symbol's outline doing a job. window: the symbol is a window cut in a lit ground, a picture or gradient seen through it.
//        crop: the symbol enormous, cut by the edges, with fine contour lines following it. deboss: pressed into the surface.
//        shadow: the symbol not there, only the soft shadow it throws across the ground.
//
//   node visual.mjs duotone --image <jpg|png> --dark "#hex" --light "#hex" [--mid "#hex"] --out <png>
//        [--posterize 4] [--grain 0.2] [--blocks "x,y,w,h,#hex,blend; ..."] [--fit cover|contain] [--position "50% 30%"]
//        Turns any photograph or artwork into the brand's colours. --posterize gives a printed-poster look.
//        --blocks lays colour windows over it (x,y,w,h in percent; blend = multiply|screen|hard-light|color|normal).
//
//   node visual.mjs pattern --symbol <svg> --fg "#hex" --bg "#hex" --style grid|brick|scatter|rows --out <png>
//        [--cols 8] [--scale 0.6] [--rotate 0] [--jitter 0] [--seed 3] [--grain 0]
//        A pattern cut from the brand's own mark (or any SVG shape you drew for the fifth element).
//
// Every command renders in Chrome and writes one PNG. Open it and look.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { args, die, gradientCss, gradientProblems, hexToRgb, readJson, screenshot } from "./lib.mjs";

const a = args();
const cmd = a._[0];
const [W, H] = String(a.size || "1600x900").split("x").map(Number);
const seed0 = Number(a.seed || 1);
function rng(seed) { let t = seed >>> 0; return () => { t += 0x6d2b79f5; let r = Math.imul(t ^ (t >>> 15), 1 | t); r ^= r + Math.imul(r ^ (r >>> 7), 61 | r); return ((r ^ (r >>> 14)) >>> 0) / 4294967296; }; }
const rand = rng(seed0 * 7919 + 13);
const cols = (v, name = "--colours") => { const c = String(v || "").split(",").map((x) => x.trim()).filter(Boolean); if (c.length < 2 || c.some((x) => !hexToRgb(x))) die(`${name} needs two or more hex colours, comma separated`); return c; };
const grainLayer = (amount) => (amount > 0 ? `<svg style="position:absolute;inset:0;width:100%;height:100%;mix-blend-mode:overlay;opacity:${Math.min(1, amount * 1.6)}"><filter id="g" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="${seed0}" stitchTiles="stitch"/><feColorMatrix type="matrix" values="0 0 0 0 .5  0 0 0 0 .5  0 0 0 0 .5  0 0 0 1.1 -.1"/></filter><rect width="100%" height="100%" filter="url(#g)"/></svg><svg style="position:absolute;inset:0;width:100%;height:100%;mix-blend-mode:soft-light;opacity:${Math.min(1, amount * 1.2)}"><filter id="g2" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="1.7" numOctaves="1" seed="${seed0 + 5}"/><feColorMatrix type="saturate" values="0"/></filter><rect width="100%" height="100%" filter="url(#g2)"/></svg>` : "");
const page = (inner, bg = "#000") => `<!doctype html><meta charset="utf-8"><style>html,body{margin:0}.s{position:relative;width:${W}px;height:${H}px;overflow:hidden;background:${bg}}.s>*{position:absolute}</style><div class="s">${inner}</div>`;
function render(html) {
  if (!a.out) die("--out <file.png> is required");
  const tmp = mkdtempSync(join(tmpdir(), "brand-v-"));
  writeFileSync(join(tmp, "v.html"), html);
  screenshot(join(tmp, "v.html"), a.out, { width: W, height: H, scale: 1, budget: 4000 });
  rmSync(tmp, { recursive: true, force: true });
  console.log(`${a.out} (${W}x${H}). Open it and look.`);
}

if (cmd === "gradient" && a.brand) {
  const b = readJson(join(a.brand, "brand.json"));
  const g = (b.gradients || []).find((x) => x.name === a.name);
  if (!g) die(`no gradient named "${a.name}" in brand.json → gradients. There: ${(b.gradients || []).map((x) => x.name).join(", ") || "none"}`);
  const bad = gradientProblems(g);
  if (bad.length) die(`gradient "${g.name}": ${bad.join("; ")}`);
  render(page(`<div style="inset:0;background:${gradientCss(g)}"></div>` + grainLayer(Number(g.grain)), g.base || g.stops?.[0]?.hex));
} else if (cmd === "silhouette") {
  if (!a.symbol) die("--symbol <file.svg> is required");
  const mode = a.mode || "window", bg = a.bg || "#111111", col = a.colour || "#ffffff", sc0 = Number(a.scale || (mode === "crop" ? 0 : 0.6));
  const raw = readFileSync(a.symbol, "utf8").replace(/<\?xml[^>]*\?>/, "");
  const vb = (raw.match(/viewBox="([^"]+)"/) || [])[1] || "0 0 64 64";
  const [vx, vy, vw, vh] = vb.split(/[\s,]+/).map(Number);
  const body = raw.replace(/^[\s\S]*?<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "").replace(/fill\s*=\s*"(?!none)[^"]*"/g, "").replace(/fill\s*:\s*(?!none)[^;"]+;?/g, "");
  // cropped: wider than the tile by a quarter, and never shorter than it
  const sc = sc0 || Math.max(1.12, (1.25 * W) / (H * (vw / vh)));
  const hpx = H * sc, wpx = hpx * (vw / vh), x0 = (W - wpx) / 2, y0 = (H - hpx) / 2 + (mode === "crop" ? H * 0.09 : 0), k = hpx / vh;
  const place = `transform="translate(${x0.toFixed(1)} ${y0.toFixed(1)}) scale(${k.toFixed(4)}) translate(${-vx} ${-vy})"`;
  let fill = a.fill || col, fillCss = "";
  if (a.brand && a.name) { const bj = readJson(join(a.brand, "brand.json")); const g = (bj.gradients || []).find((x) => x.name === a.name); if (!g) die(`no gradient named "${a.name}"`); fillCss = gradientCss(g); }
  else if (/\.(png|jpe?g|webp)$/i.test(fill)) fillCss = `url('${pathToFileURL(resolve(fill)).href}') center/cover`;
  else fillCss = a.fill ? fill : mode === "shadow" ? bg : col;
  const light = `<div style="inset:0;background:radial-gradient(120% 90% at 26% 8%, #ffffff2e 0%, #ffffff00 55%),radial-gradient(140% 110% at 70% 112%, #00000073 0%, #00000000 58%);mix-blend-mode:soft-light"></div>`;
  const defs = `<defs><mask id="sy" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#000"/><g ${place} fill="#fff">${body}</g></mask><mask id="hole" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#fff"/><g ${place} fill="#000">${body}</g></mask>
<filter id="in" filterUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><feGaussianBlur stdDeviation="12"/><feOffset dx="9" dy="15"/></filter><filter id="s1" filterUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><feGaussianBlur stdDeviation="10"/></filter><filter id="s2" filterUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><feGaussianBlur stdDeviation="34"/></filter></defs>`;
  const svgOpen = `<svg viewBox="0 0 ${W} ${H}" style="left:0;top:0;width:${W}px;height:${H}px">`;
  // the shadow the ground throws into the opening: the ground shape, blurred and shifted, seen only inside the symbol
  const innerShadow = (o) => `<g mask="url(#sy)"><g filter="url(#in)" opacity="${o}"><rect x="-200" y="-200" width="${W + 400}" height="${H + 400}" fill="#000" mask="url(#hole)"/></g></g>`;
  let inner = "";
  if (mode === "window") {
    inner = `<div style="inset:0;background:${fillCss}"></div>${svgOpen}${defs}<rect width="${W}" height="${H}" fill="${bg}" mask="url(#hole)"/>${innerShadow(0.62)}</svg>${light}`;
  } else if (mode === "crop") {
    // the symbol enormous and whole in one colour, cut by the edges, lifted off a lit ground by two shadows: no lines, no rings
    inner = `<div style="inset:0;background:${fillCss}"></div>${light}${svgOpen}${defs}
<g transform="translate(40 58)" filter="url(#s2)" opacity=".38"><g ${place} fill="#000">${body}</g></g>
<g transform="translate(12 18)" filter="url(#s1)" opacity=".34"><g ${place} fill="#000">${body}</g></g>
<g ${place} fill="${col}">${body}</g>
<g mask="url(#sy)"><g transform="translate(-3 -4)"><g ${place} fill="none" stroke="#fff" stroke-opacity=".16" stroke-width="${(5 / k).toFixed(3)}">${body}</g></g></g></svg>`;
  } else if (mode === "deboss") {
    inner = `<div style="inset:0;background:${bg}"></div>${light}${svgOpen}${defs}<g ${place} fill="#000" opacity=".14">${body}</g>${innerShadow(0.6)}<g mask="url(#hole)"><g transform="translate(2.5 3.5)"><g ${place} fill="none" stroke="#fff" stroke-opacity=".22" stroke-width="${(3 / k).toFixed(3)}">${body}</g></g></g></svg>`;
  } else if (mode === "shadow") {
    inner = `<div style="inset:0;background:${fillCss || bg}"></div>${light}${svgOpen}${defs}
<g transform="translate(46 64)" filter="url(#s2)" opacity=".42"><g ${place} fill="#000">${body}</g></g>
<g transform="translate(18 26)" filter="url(#s1)" opacity=".42"><g ${place} fill="#000">${body}</g></g></svg>`;
  } else die("--mode is window, crop, deboss or shadow");
  render(page(inner + grainLayer(a.grain === undefined ? 0.26 : Number(a.grain)), bg));
} else if (cmd === "emboss") {
  if (!a.symbol) die("--symbol <file.svg> is required");
  const col = a.colour || "#888", bg = a.bg || "#111", glow = a.glow || col, sc = Number(a.scale || 0.46), depth = Number(a.depth || 7);
  let svg = readFileSync(a.symbol, "utf8").replace(/<\?xml[^>]*\?>/, "").replace(/currentColor/g, col).replace(/fill\s*=\s*"(?!none)[^"]*"/g, `fill="${col}"`).replace(/fill\s*:\s*(?!none)[^;"]+/g, `fill:${col}`);
  const vb = (svg.match(/viewBox="([^"]+)"/) || [])[1] || "0 0 64 64";
  const body = svg.replace(/^[\s\S]*?<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");
  const [, , vw, vh] = vb.split(/[\s,]+/).map(Number);
  const hpx = H * sc, k = hpx / vh, blur = (hpx / Number(a.soft || 13)) / k;
  const inner = `<div style="inset:0;background:${bg}"></div>
<div style="inset:0;background:radial-gradient(60% 62% at 50% 46%, ${glow}55 0%, ${glow}00 70%)"></div>
<div style="inset:0;background:radial-gradient(120% 90% at 26% 8%, #ffffff26 0%, #ffffff00 55%),radial-gradient(140% 110% at 60% 112%, #00000099 0%, #00000000 58%)"></div>
<div style="left:50%;top:${50 + sc * 50 + 1.5}%;width:${hpx * (vw / vh) * 0.9}px;height:${hpx * 0.16}px;margin-left:${-hpx * (vw / vh) * 0.45}px;border-radius:50%;background:radial-gradient(closest-side,#000000a6,#00000000);filter:blur(${hpx / 26}px)"></div>
<svg viewBox="${vb}" style="left:50%;top:50%;height:${hpx}px;width:${hpx * (vw / vh)}px;transform:translate(-50%,-50%);overflow:visible">
<filter id="puff" x="-25%" y="-25%" width="150%" height="150%" color-interpolation-filters="sRGB">
<feGaussianBlur in="SourceAlpha" stdDeviation="${blur.toFixed(2)}" result="b"/>
<feDiffuseLighting in="b" surfaceScale="${depth}" diffuseConstant="1.05" lighting-color="#ffffff" result="d"><feDistantLight azimuth="232" elevation="52"/></feDiffuseLighting>
<feComponentTransfer in="d" result="d1"><feFuncR type="linear" slope=".5" intercept=".5"/><feFuncG type="linear" slope=".5" intercept=".5"/><feFuncB type="linear" slope=".5" intercept=".5"/></feComponentTransfer>
<feBlend in="SourceGraphic" in2="d1" mode="multiply" result="m"/>
<feSpecularLighting in="b" surfaceScale="${depth}" specularConstant=".55" specularExponent="18" lighting-color="#ffffff" result="s"><feDistantLight azimuth="232" elevation="40"/></feSpecularLighting>
<feComposite in="s" in2="m" operator="arithmetic" k1="0" k2="1" k3="1" k4="0" result="lit"/>
<feComposite in="lit" in2="SourceAlpha" operator="in"/></filter>
<g filter="url(#puff)" fill="${col}">${body}</g></svg>`;
  render(page(inner + grainLayer(a.grain === undefined ? 0.26 : Number(a.grain)), bg));
} else if (cmd === "gradient") {
  const c = cols(a.colours);
  const style = a.style || "bands";
  const grain = a.grain === undefined ? 0.28 : Number(a.grain);
  const blur = Number(a.blur === undefined ? 1 : a.blur);
  const angle = Number(a.angle === undefined ? 180 : a.angle);
  let inner = "";
  if (style === "bands") {
    inner = `<div style="inset:-6%;background:linear-gradient(${angle}deg in oklab, ${c.join(", ")});filter:blur(${18 * blur}px)"></div>`;
  } else if (style === "mesh") {
    inner = `<div style="inset:0;background:${c[0]}"></div>` + c.slice(1).concat(c.slice(1)).map((col, i) => {
      const w = 45 + rand() * 55, x = rand() * 110 - 25, y = rand() * 110 - 30;
      return `<div style="left:${x}%;top:${y}%;width:${w}%;aspect-ratio:${0.8 + rand() * 0.9};border-radius:50%;background:radial-gradient(closest-side, ${col}, ${col}00);filter:blur(${(50 + rand() * 50) * blur}px);opacity:${0.75 + rand() * 0.25}"></div>`;
    }).join("");
  } else if (style === "wave") {
    const bandsN = c.length;
    const paths = c.map((col, i) => {
      const y0 = (H * (i + 0.35)) / (bandsN + 0.2), amp = H * (0.1 + rand() * 0.12), ph = rand() * Math.PI * 2, fr = 0.7 + rand() * 0.9, tilt = (rand() - 0.5) * H * 0.5;
      let d = `M-100 ${H + 200}`;
      for (let x = -100; x <= W + 100; x += 40) d += ` L${x} ${(y0 + Math.sin((x / W) * Math.PI * 2 * fr + ph) * amp + (x / W - 0.5) * tilt).toFixed(1)}`;
      return `<path d="${d} L${W + 100} ${H + 200}Z" fill="${col}"/>`;
    }).join("");
    inner = `<div style="inset:0;background:${c[0]}"></div><svg viewBox="0 0 ${W} ${H}" style="inset:-4%;width:108%;height:108%;filter:blur(${34 * blur}px)">${paths}</svg>`;
  } else if (style === "sun") {
    const x = 30 + rand() * 40, y = 35 + rand() * 30;
    inner = `<div style="inset:0;background:linear-gradient(${angle}deg in oklab, ${c[c.length - 1]}, ${c[Math.max(0, c.length - 2)]})"></div><div style="inset:-10%;background:radial-gradient(circle at ${x}% ${y}% in oklab, ${c.map((col, i) => `${col} ${Math.round((i / (c.length - 1)) * 62)}%`).join(", ")}, ${c[c.length - 1]}00 78%);filter:blur(${14 * blur}px)"></div>`;
  } else if (style === "facet") {
    const n = 5 + Math.floor(rand() * 3);
    const cx = 35 + rand() * 30, cy = 35 + rand() * 30;
    let stops = [], at = 0;
    for (let i = 0; i < n; i++) { const span = 360 / n * (0.6 + rand() * 0.8), c1 = c[Math.floor(rand() * c.length)], c2 = c[Math.floor(rand() * c.length)]; stops.push(`${c1} ${at.toFixed(0)}deg`, `${c2} ${Math.min(360, at + span).toFixed(0)}deg`); at += span; if (at >= 360) break; }
    inner = `<div style="inset:-5%;background:conic-gradient(from ${Math.floor(rand() * 360)}deg at ${cx}% ${cy}% in oklab, ${stops.join(", ")});filter:blur(${3 * blur}px)"></div><div style="inset:0;background:radial-gradient(circle at ${cx}% ${cy}%, #ffffff22, #00000000 55%)"></div>`;
  } else die(`unknown style "${style}". Use bands, mesh, wave, sun or facet.`);
  render(page(inner + grainLayer(grain), c[0]));
} else if (cmd === "duotone") {
  if (!a.image) die("--image <file> is required");
  const dark = hexToRgb(a.dark || ""), light = hexToRgb(a.light || ""), mid = a.mid ? hexToRgb(a.mid) : null;
  if (!dark || !light) die('--dark "#hex" and --light "#hex" are required');
  const tbl = (i) => [dark, ...(mid ? [mid] : []), light].map((x) => (x[i] / 255).toFixed(4)).join(" ");
  const post = Number(a.posterize || 0);
  const steps = post > 1 ? Array.from({ length: post }, (_, i) => (i / (post - 1)).toFixed(3)).join(" ") : "";
  const blocks = String(a.blocks || "").split(";").map((s) => s.trim()).filter(Boolean).map((s) => { const p = s.split(",").map((x) => x.trim()); return `<div style="left:${p[0]}%;top:${p[1]}%;width:${p[2]}%;height:${p[3]}%;background:${p[4]};mix-blend-mode:${p[5] || "multiply"}"></div>`; }).join("");
  const src = /^https?:/.test(a.image) ? a.image : pathToFileURL(resolve(a.image)).href;
  const inner = `<svg width="0" height="0"><filter id="d" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values=".2126 .7152 .0722 0 0 .2126 .7152 .0722 0 0 .2126 .7152 .0722 0 0 0 0 0 1 0"/>${post > 1 ? `<feComponentTransfer><feFuncR type="discrete" tableValues="${steps}"/><feFuncG type="discrete" tableValues="${steps}"/><feFuncB type="discrete" tableValues="${steps}"/></feComponentTransfer>` : ""}<feComponentTransfer><feFuncR type="table" tableValues="${tbl(0)}"/><feFuncG type="table" tableValues="${tbl(1)}"/><feFuncB type="table" tableValues="${tbl(2)}"/></feComponentTransfer></filter></svg>
<img src="${src}" style="inset:0;width:100%;height:100%;object-fit:${a.fit || "cover"};object-position:${a.position || "50% 50%"};filter:url(#d)">${blocks}`;
  render(page(inner + grainLayer(Number(a.grain || 0)), a.dark));
} else if (cmd === "pattern") {
  if (!a.symbol) die("--symbol <file.svg> is required");
  const fg = a.fg || "#000", bg = a.bg || "#fff";
  const svg = readFileSync(a.symbol, "utf8").replace(/<\?xml[^>]*\?>/, "").replace(/currentColor/g, fg);
  const uri = `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
  const n = Number(a.cols || 8), cell = W / n, sc = Number(a.scale || 0.6), rot = Number(a.rotate || 0), jit = Number(a.jitter || 0), style = a.style || "grid";
  let inner = "";
  const rows = Math.ceil(H / cell) + 1;
  for (let r = -1; r < rows; r++) for (let q = -1; q <= n; q++) {
    let x = q * cell, y = r * cell, ang = rot;
    if (style === "brick" && r % 2) x += cell / 2;
    if (style === "rows") { x += ((r * 37) % 100) / 100 * cell; }
    if (style === "scatter") { x += (rand() - 0.5) * cell * 0.9; y += (rand() - 0.5) * cell * 0.9; ang += (rand() - 0.5) * 60; }
    if (jit) ang += (rand() - 0.5) * jit;
    inner += `<img src="${uri}" style="left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;width:${cell.toFixed(1)}px;height:${cell.toFixed(1)}px;object-fit:contain;transform:rotate(${ang.toFixed(1)}deg) scale(${sc})">`;
  }
  render(page(inner + grainLayer(Number(a.grain || 0)), bg));
} else {
  die("usage: node visual.mjs gradient|emboss|duotone|pattern ...   (open this file for the options)");
}
