// construct-placeholder: temporary content, replace before release
// Shared helpers for the /brand scripts. Zero npm dependencies. Node 18+.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, platform, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

export function die(msg, code = 2) {
  console.error(`brand: ${msg}`);
  process.exit(code);
}

// --flag value / --flag / positional
export function args(argv = process.argv.slice(2), bools = []) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const k = a.slice(2);
      if (bools.includes(k) || argv[i + 1] === undefined || argv[i + 1].startsWith("--")) o[k] = true;
      else o[k] = argv[++i];
    } else o._.push(a);
  }
  return o;
}

export function findBrowser() {
  if (process.env.CHROME_PATH) {
    if (existsSync(process.env.CHROME_PATH)) return process.env.CHROME_PATH;
    die(`CHROME_PATH does not exist: ${process.env.CHROME_PATH}`);
  }
  const os = platform();
  const list = [];
  if (os === "darwin") {
    for (const app of [
      "Google Chrome.app/Contents/MacOS/Google Chrome",
      "Chromium.app/Contents/MacOS/Chromium",
      "Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
      "Brave Browser.app/Contents/MacOS/Brave Browser",
      "Google Chrome Canary.app/Contents/MacOS/Google Chrome Canary",
    ]) list.push(join("/Applications", app), join(homedir(), "Applications", app));
  } else if (os === "win32") {
    for (const base of [process.env.PROGRAMFILES, process.env["PROGRAMFILES(X86)"], process.env.LOCALAPPDATA].filter(Boolean)) {
      list.push(join(base, "Google/Chrome/Application/chrome.exe"), join(base, "Microsoft/Edge/Application/msedge.exe"), join(base, "BraveSoftware/Brave-Browser/Application/brave.exe"));
    }
  } else {
    for (const n of ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge", "brave-browser"]) {
      try {
        const p = execFileSync("which", [n], { encoding: "utf8" }).trim();
        if (p) list.push(p);
      } catch {}
    }
  }
  const hit = list.find((p) => existsSync(p));
  if (!hit) die("no Chrome, Edge, Brave or Chromium found. Install one, or set CHROME_PATH.");
  return hit;
}

function chrome(extra, url, timeout = 60000) {
  const profile = mkdtempSync(join(tmpdir(), "brand-chrome-"));
  try {
    const r = spawnSync(
      findBrowser(),
      ["--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check", "--hide-scrollbars", "--allow-file-access-from-files", `--user-data-dir=${profile}`, ...extra, url],
      { encoding: "utf8", timeout, maxBuffer: 64 * 1024 * 1024 },
    );
    if (r.error) die(`the browser did not run: ${r.error.message}`);
    return r.stdout || "";
  } finally {
    try { rmSync(profile, { recursive: true, force: true }); } catch {}
  }
}

const asUrl = (p) => (/^[a-z]+:\/\//i.test(p) ? p : pathToFileURL(resolve(p)).href);

// The page's DOM after its scripts ran.
export function dumpDom(fileOrUrl, { width = 1200, height = 800, budget = 5000 } = {}) {
  return chrome(["--dump-dom", `--window-size=${width},${height}`, `--virtual-time-budget=${budget}`], asUrl(fileOrUrl));
}

// Height of the whole page at this width, in CSS px.
export function pageHeight(fileOrUrl, width) {
  const tmp = mkdtempSync(join(tmpdir(), "brand-h-"));
  const probe = join(tmp, "probe.html");
  writeFileSync(
    probe,
    `<!doctype html><meta charset="utf-8"><style>html,body{margin:0}iframe{border:0;width:${width}px;height:100px;display:block}</style>
<iframe id="f" src="${asUrl(fileOrUrl)}"></iframe><pre id="out"></pre>
<script>const f=document.getElementById("f");f.onload=()=>{const go=()=>{const d=f.contentDocument;document.getElementById("out").textContent="H="+Math.ceil(Math.max(d.documentElement.scrollHeight,d.body?d.body.scrollHeight:0));};(f.contentDocument.fonts?f.contentDocument.fonts.ready:Promise.resolve()).then(()=>setTimeout(go,300));};</script>`,
  );
  const dom = dumpDom(probe, { width, height: 800, budget: 6000 });
  rmSync(tmp, { recursive: true, force: true });
  const m = dom.match(/H=(\d+)/);
  return m ? Number(m[1]) : 0;
}

// Screenshot a page (HTML or SVG file, or URL) to a PNG.
export function screenshot(fileOrUrl, png, { width = 1200, height = 0, scale = 2, transparent = false, budget = 5000 } = {}) {
  let h = height;
  if (!h) h = pageHeight(fileOrUrl, width) || 800;
  h = Math.min(h, 16000);
  const extra = [`--screenshot=${resolve(png)}`, `--window-size=${width},${h}`, `--force-device-scale-factor=${scale}`, `--virtual-time-budget=${budget}`];
  if (transparent) extra.push("--default-background-color=00000000");
  chrome(extra, asUrl(fileOrUrl));
  if (!existsSync(png)) die(`no screenshot was written for ${fileOrUrl}`);
  return { width, height: h, scale };
}

// Print a page to PDF. The page sets its own size with @page.
export function pdf(fileOrUrl, out, { budget = 6000 } = {}) {
  chrome([`--print-to-pdf=${resolve(out)}`, "--no-pdf-header-footer", `--virtual-time-budget=${budget}`], asUrl(fileOrUrl), 120000);
  if (!existsSync(out)) die(`no PDF was written for ${fileOrUrl}`);
}
// Mix two hex colours in sRGB, t = share of b.
export function mix(a, b, t) {
  const [x, y] = [hexToRgb(a), hexToRgb(b)];
  return "#" + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, "0")).join("");
}
export const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));
export const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
export const slug = (s) => String(s).toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

// ---------------------------------------------------------------- colour

export function hexToRgb(hex) {
  let h = String(hex).trim().replace(/^#/, "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  if (!/^[0-9a-f]{6}$/i.test(h)) return null;
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}
const lin = (c) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
export function luminance(hex) {
  const [r, g, b] = hexToRgb(hex).map(lin);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}
// OKLab / OKLCH, for perceptual distance and hue.
export function oklab(hex) {
  const [r, g, b] = hexToRgb(hex).map(lin);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
export function oklch(hex) {
  const [L, a, b] = oklab(hex);
  return { L, C: Math.hypot(a, b), h: ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360 };
}
// Distance in OKLab x100: under 2 looks the same, 5 is a clear step, 15+ is another colour.
export function deltaE(a, b) {
  const [x, y] = [oklab(a), oklab(b)];
  return 100 * Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}
export function hueName(hex) {
  const { L, C, h } = oklch(hex);
  if (C < 0.03) return L > 0.9 ? "white" : L < 0.25 ? "black" : "grey";
  const names = [[35, "red"], [65, "orange"], [85, "amber"], [110, "yellow"], [135, "lime"], [165, "green"], [200, "teal"], [235, "cyan"], [265, "blue"], [300, "violet"], [335, "magenta"], [360, "pink"]];
  const base = (names.find(([deg]) => h <= deg) || names[0])[1];
  if (base === "orange" || base === "amber" || base === "red") if (L < 0.5 && C < 0.12) return "brown";
  return base;
}

// ---------------------------------------------------------------- OKLCH back to hex (the colour engine)
const delin = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
function oklchToLinear(L, C, h) {
  const a = C * Math.cos((h * Math.PI) / 180), b = C * Math.sin((h * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
}
// L 0..1, C 0..~0.37, h degrees. Chroma is lowered until the colour exists in sRGB, hue and lightness kept.
export function oklchToHex(L, C, h) {
  L = Math.min(1, Math.max(0, L));
  let lo = 0, hi = Math.max(0, C), rgb = oklchToLinear(L, 0, h);
  const inside = (v) => v.every((x) => x >= -0.0005 && x <= 1.0005);
  if (inside(oklchToLinear(L, hi, h))) rgb = oklchToLinear(L, hi, h);
  else {
    for (let i = 0; i < 22; i++) { const mid = (lo + hi) / 2; if (inside(oklchToLinear(L, mid, h))) lo = mid; else hi = mid; }
    rgb = oklchToLinear(L, lo, h);
  }
  return "#" + rgb.map((v) => Math.round(Math.min(1, Math.max(0, delin(Math.min(1, Math.max(0, v))))) * 255).toString(16).padStart(2, "0")).join("");
}

// ---------------------------------------------------------------- gradients, grain and depth (one definition, used by every script)
// A gradient is written out in full in brand.json → gradients, so it is the same picture every time:
//   { name, type: "linear", angle: 180, stops: [{ hex, at }] }
//   { name, type: "radial", centre: [x%, y%], stops: [{ hex, at }] }
//   { name, type: "mesh", base: "#hex", points: [{ hex, x, y, size }] }      x, y, size in percent of the surface
export function gradientCss(g) {
  const stops = (g.stops || []).map((s) => `${s.hex} ${Number(s.at)}%`).join(", ");
  if (g.type === "linear") return `linear-gradient(${Number(g.angle ?? 180)}deg in oklab, ${stops})`;
  if (g.type === "radial") return `radial-gradient(farthest-corner at ${Number(g.centre?.[0] ?? 50)}% ${Number(g.centre?.[1] ?? 50)}% in oklab, ${stops})`;
  if (g.type === "mesh") return [...(g.points || [])].reverse().map((p) => `radial-gradient(ellipse ${Number(p.size)}% ${Number(p.size)}% at ${Number(p.x)}% ${Number(p.y)}% in oklab, ${p.hex} 0%, ${p.hex}00 100%)`).concat(g.base).join(", ");
  return g.base || "#000";
}
export function gradientProblems(g) {
  const out = [], hexOk = (h) => !!hexToRgb(h) && String(h).replace("#", "").length === 6;
  if (!g.name) out.push("has no name");
  if (!["linear", "radial", "mesh"].includes(g.type)) out.push(`type "${g.type}" is not linear, radial or mesh`);
  if (g.type === "mesh") {
    if (!hexOk(g.base)) out.push("mesh needs a base colour as #rrggbb");
    if (!(g.points || []).length) out.push("mesh needs points");
    for (const p of g.points || []) if (!hexOk(p.hex) || [p.x, p.y, p.size].some((v) => !Number.isFinite(Number(v)))) { out.push("every mesh point needs hex, x, y and size"); break; }
  } else {
    const s = g.stops || [];
    if (s.length < 2) out.push("needs two or more stops");
    if (s.some((x) => !hexOk(x.hex) || !Number.isFinite(Number(x.at)))) out.push("every stop needs hex (#rrggbb) and at (0 to 100)");
    else if (s.some((x, i) => i && Number(x.at) < Number(s[i - 1].at))) out.push("stops must go up from 0 to 100");
  }
  const gr = Number(g.grain);
  if (!Number.isFinite(gr) || gr < 0.12 || gr > 0.5) out.push("grain must be between 0.12 and 0.5 (a brand gradient always has grain)");
  if (!String(g.use || "").trim()) out.push("has no use (where it appears)");
  return out;
}
export const gradientColours = (g) => (g.type === "mesh" ? [g.base, ...(g.points || []).map((p) => p.hex)] : (g.stops || []).map((s) => s.hex)).filter(Boolean);
// Film grain as one tiling SVG. The seed makes it the same grain every time.
export function grainUri(seed = 1) {
  const s = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><filter id="g" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="${Number(seed) || 1}" stitchTiles="stitch"/><feColorMatrix type="matrix" values="0 0 0 0 .5  0 0 0 0 .5  0 0 0 0 .5  0 0 0 1.15 -.1"/></filter><rect width="400" height="400" filter="url(#g)"/></svg>`;
  return `url("data:image/svg+xml;base64,${Buffer.from(s).toString("base64")}")`;
}
// A number from the brand's name, so every seeded thing in a brand is stable and two brands differ.
export function seedOf(name) { let h = 2166136261; for (const c of String(name || "brand")) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return (h >>> 0) % 9973 + 1; }
// The depth kit every tile links: light on the ground, grain, soft layered shadows under objects that stand straight.
export function kitCss(seed = 1) {
  return `/* Depth kit. Generated by /brand. Objects are never rotated: depth comes from light, grain and shadow. */
:root{--grain:${grainUri(seed)};--grain-amount:.28}
.tile{position:relative;width:1600px;height:900px;overflow:hidden;isolation:isolate}
.grain::after{content:"";position:absolute;inset:0;background:var(--grain);mix-blend-mode:overlay;opacity:var(--grain-amount);pointer-events:none;z-index:50}
.lit::before{content:"";position:absolute;inset:0;background:radial-gradient(120% 90% at 28% 12%, #ffffff3d 0%, #ffffff00 55%),radial-gradient(130% 100% at 78% 100%, #0000004d 0%, #00000000 60%);mix-blend-mode:soft-light;pointer-events:none;z-index:1}
.lit-dark::before{content:"";position:absolute;inset:0;background:radial-gradient(70% 60% at 50% 42%, #ffffff24 0%, #ffffff00 70%),radial-gradient(140% 110% at 50% 110%, #00000080 0%, #00000000 55%);pointer-events:none;z-index:1}
.tile>*{z-index:2}
.rest{box-shadow:0 1px 1px #0000001f,0 4px 6px #00000017,0 14px 22px #00000017,0 40px 60px #0000001f}
.float{box-shadow:0 2px 3px #00000024,0 10px 16px #0000001c,0 34px 48px #0000001f,0 90px 110px #00000026}
.inset{box-shadow:inset 0 2px 6px #00000033,inset 0 0 0 1px #0000000f}
.sheen{position:relative}.sheen::after{content:"";position:absolute;inset:0;border-radius:inherit;background:linear-gradient(160deg,#ffffff2e 0%,#ffffff00 38%,#00000000 62%,#0000001f 100%);pointer-events:none}
.contact{position:absolute;height:38px;border-radius:50%;background:radial-gradient(closest-side,#00000059,#00000000);filter:blur(6px)}
.print{mix-blend-mode:multiply;opacity:.93}
.print-light{mix-blend-mode:screen;opacity:.95}
.cover{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
/* The real logo on a photographed surface: painted in --c, then given the surface's own shadow and texture.
   <div class="placed-edge"><div class="placed" style="--c:var(--ground);-webkit-mask:url(../logo/mono.svg) 520px 76px/560px auto no-repeat">
     <img class="cover" src="../imagery/shop.png"></div></div>
   The mask says which logo file, where (x y) and how wide; write it in the tile, not in a variable (a url in a variable is
   read from the wrong folder). The img is the same picture as the tile's, with the same object-position. --lift brightens
   the texture on a dark surface (1.6 to 3), --tex is how much of the surface comes through. */
.placed{position:absolute;inset:0;pointer-events:none;isolation:isolate;background:var(--c);opacity:var(--o,.95)}
.placed>img{filter:grayscale(1) contrast(1.35) brightness(var(--lift,1.2));mix-blend-mode:multiply;opacity:var(--tex,.6)}
/* Printed matter on a photographed blank sheet (a pasted poster, a menu on a table, a card in a hand).
   <div class="pasted" style="left:297px;top:120px;width:455px;height:623px"> the artwork, built at this size (or with zoom) 
     <img class="paper" src="../imagery/wall.png" style="left:-297px;top:-120px"></div>
   The box is the sheet's place in the picture; .paper is the same picture, shifted back by the box's left and top, so the
   sheet's own wrinkles and shadow are multiplied into the print. */
.pasted{position:absolute;overflow:hidden}
.pasted>.paper{position:absolute;width:1600px;height:900px;max-width:none;object-fit:cover;filter:grayscale(1) contrast(1.25) brightness(var(--lift,1.08));mix-blend-mode:multiply;opacity:var(--tex,.9);pointer-events:none}
.placed-edge{position:absolute;inset:0;pointer-events:none;filter:drop-shadow(0 1.5px 1px #00000059) blur(.35px)}
`;
}
