#!/usr/bin/env node
// construct-placeholder: temporary content, replace before release
// Downloads an open-licence font (Fontsource: Google Fonts and others, static files per weight).
//   node font.mjs "Bricolage Grotesque" 700 400 --out <brand>/fonts
// Writes <id>-<weight>.ttf (for outlining the wordmark) and .woff2 (for the web), and records
// family, weight, files and licence in <out>/fonts.json. A font you have licensed yourself: copy
// the file into <brand>/fonts and add it to fonts.json by hand with its licence.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { args, die, esc, screenshot, seedOf, slug } from "./lib.mjs";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";

const a = args();
// The faces everyone already has, and the ones generated design reaches for. Never offered.
export const WORN = ["inter", "poppins", "montserrat", "roboto", "open sans", "lato", "nunito", "raleway", "playfair display", "dm sans", "dm serif display", "space grotesk", "plus jakarta sans", "manrope", "outfit", "figtree", "instrument serif", "instrument sans", "bricolage grotesque", "familjen grotesk", "fraunces", "unbounded", "syne", "sora", "urbanist", "lexend", "work sans", "rubik", "oswald", "bebas neue", "anton", "archivo", "geist", "cormorant garamond", "cormorant", "libre baskerville", "merriweather", "lora", "quicksand", "comfortaa", "pacifico", "lobster", "caveat", "josefin sans", "kanit", "barlow", "ubuntu", "noto sans", "noto serif", "source sans 3", "pt sans", "mulish", "karla", "red hat display", "be vietnam pro", "albert sans", "onest", "hanken grotesk", "schibsted grotesk", "young serif", "gloock", "newsreader"];

if (a._[0] === "shortlist") {
  // node font.mjs shortlist --text "Name" --category display|serif|sans-serif|handwriting|monospace [--weight 700] [--n 18] [--seed <number>] --sheet <png>
  // Draws a specimen of faces that are NOT the worn ones, set in the brand's own name, chosen by the brand's seed:
  // the same brand sees the same sheet, two brands see different ones. Choose from it with your eyes.
  const text = a.text || "Brand name", n = Number(a.n || 18), weight = Number(a.weight || 0);
  const cats = String(a.category || "display,sans-serif,serif").split(",").map((x) => x.trim());
  let list = [];
  for (const c of cats) {
    const r = await fetch(`https://api.fontsource.org/v1/fonts?subsets=latin&category=${encodeURIComponent(c)}`).catch((e) => die(`no network: ${e.message}`));
    if (!r.ok) die(`the font catalogue did not answer (${r.status})`);
    list.push(...(await r.json()));
  }
  list = list.filter((f) => !WORN.includes(f.family.toLowerCase()) && /^(OFL|Apache|UFL|CC0)/i.test(f.license || "") && f.styles.includes("normal") && (!weight || f.weights.includes(weight)) && !/ (SC|Display SC|Guides|Sketch|Outline|Shadow|Emoji)$| Icons| Symbols|^Noto |^Playwrite |^Material |^Libre Barcode|^Redacted|^Flow |^(Zalando|IBM Plex|Red Hat|Ubuntu|Roboto|Reddit|Wix|Mona|Hubot|TikTok|Yandex|SUSE|LINE Seed|Radio Canada|Intel|Alibaba|Kumbh|Google|Cal|Geist|Atkinson|Sometype|Host Grotesk)\b/i.test(f.family)); // not a face that carries another company's name
  if (list.length < 5) die("fewer than five families match. Loosen --category or --weight.");
  let t = (Number(a.seed) || seedOf(text)) >>> 0;
  const rand = () => { t += 0x6d2b79f5; let r = Math.imul(t ^ (t >>> 15), 1 | t); r ^= r + Math.imul(r ^ (r >>> 7), 61 | r); return ((r ^ (r >>> 14)) >>> 0) / 4294967296; };
  list.sort((x, y) => (x.id < y.id ? -1 : 1));
  for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
  const pick = list.slice(0, n).map((f) => ({ ...f, w: weight || (f.weights.includes(700) ? 700 : f.weights.includes(600) ? 600 : f.weights[f.weights.length - 1]) }));
  const css = pick.map((f) => `@font-face{font-family:"${f.family}";src:url("https://cdn.jsdelivr.net/fontsource/fonts/${f.id}@latest/latin-${f.w}-normal.woff2");font-weight:${f.w}}`).join("\n");
  const html = `<!doctype html><meta charset="utf-8"><style>${css}
html,body{margin:0;background:#fff;color:#111}.g{display:grid;grid-template-columns:repeat(3,1fr);gap:1px;background:#ddd;width:1800px}
.c{background:#fff;padding:28px 30px 22px;overflow:hidden}.n{font-size:64px;line-height:1.05;white-space:nowrap;letter-spacing:-0.01em}.a{font-size:22px;margin-top:10px;white-space:nowrap;opacity:.8}
.l{font:12px ui-monospace,Menlo,monospace;margin-top:14px;opacity:.6}</style><div class="g">${pick.map((f, i) => `<div class="c"><div class="n" style="font-family:'${f.family}';font-weight:${f.w}">${esc(text)}</div><div class="a" style="font-family:'${f.family}';font-weight:${f.w}">Ragged glyphs &amp; 0123456789</div><div class="l">${i + 1} · ${esc(f.family)} ${f.w} · ${f.category} · ${f.license}</div></div>`).join("")}</div>`;
  if (!a.sheet) die("--sheet <file.png> is required");
  const tmp = mkdtempSync(join(tmpdir(), "brand-f-"));
  writeFileSync(join(tmp, "f.html"), html);
  screenshot(join(tmp, "f.html"), a.sheet, { width: 1800, scale: 1, budget: 9000 });
  rmSync(tmp, { recursive: true, force: true });
  console.log(`${a.sheet}  <- open it and choose with your eyes\n${pick.map((f, i) => `${i + 1}. ${f.family} ${f.w} (${f.category})`).join("\n")}\nRecord the families you compared in brand.json → type.display.chosenFrom. Another sheet: --seed <any number>.`);
  process.exit(0);
}
const family = a._[0];
if (!family) die('usage: node font.mjs "<family>" <weight> [<weight>...] --out <brand>/fonts [--italic]');
const weights = a._.slice(1).map(Number).filter(Boolean);
const out = a.out || "fonts";
const style = a.italic ? "italic" : "normal";

const api = "https://api.fontsource.org/v1/fonts";
let meta;
let res = await fetch(`${api}/${slug(family)}`).catch((e) => die(`no network: ${e.message}`));
if (res.ok) meta = await res.json();
else {
  const list = await (await fetch(`${api}?family=${encodeURIComponent(family)}`)).json().catch(() => []);
  if (!list.length) die(`"${family}" is not on Fontsource. Check the spelling, or pick another family.`);
  meta = await (await fetch(`${api}/${list[0].id}`)).json();
}
if (!meta.variants) die(`"${family}" has no files on Fontsource.`);
const want = weights.length ? weights : [meta.weights.includes(400) ? 400 : meta.weights[0]];
mkdirSync(out, { recursive: true });
const indexPath = join(out, "fonts.json");
const index = existsSync(indexPath) ? JSON.parse(readFileSync(indexPath, "utf8")) : [];

for (const w of want) {
  if (!meta.weights.includes(w)) die(`${meta.family} has no weight ${w}. It has: ${meta.weights.join(", ")}`);
  const v = meta.variants[w]?.[style]?.latin?.url || meta.variants[w]?.[style]?.[meta.defSubset]?.url;
  if (!v) die(`${meta.family} ${w} ${style}: no latin file.`);
  const rec = { family: meta.family, id: meta.id, weight: w, style, licence: meta.license, source: meta.source || "fontsource" };
  for (const ext of ["ttf", "woff2"]) {
    const r = await fetch(v[ext]);
    if (!r.ok) die(`download failed: ${v[ext]}`);
    const name = `${meta.id}-${w}${style === "italic" ? "-italic" : ""}.${ext}`;
    writeFileSync(join(out, name), Buffer.from(await r.arrayBuffer()));
    rec[ext] = name;
  }
  const i = index.findIndex((x) => x.id === rec.id && x.weight === w && x.style === style);
  if (i >= 0) index[i] = rec; else index.push(rec);
  console.log(`${meta.family} ${w} ${style}: ${join(out, rec.ttf)} (${meta.license})`);
}
writeFileSync(indexPath, JSON.stringify(index, null, 2));
