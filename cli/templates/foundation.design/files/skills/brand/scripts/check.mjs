#!/usr/bin/env node
// construct-placeholder: temporary content, replace before release
// /brand check: measures a brand folder against the rules a brand designer would check by hand.
//   node check.mjs <brand-dir>          writes <brand-dir>/check/report.md and report.json
// Exit 0 clean (warnings allowed), 1 a FAIL remains, 2 could not run.
// It measures what can be measured (contrast, distance from competitors' colours, outlines, node
// counts, whether the favicon survives 16 px). Taste is not measured here: that is the eye review.
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { args, contrast, deltaE, die, dumpDom, gradientColours, gradientProblems, hexToRgb, hueName, oklch, readJson } from "./lib.mjs";

const a = args(process.argv.slice(2), ["no-pixels"]);
const dir = a._[0];
if (!dir || !existsSync(join(dir, "brand.json"))) die("usage: node check.mjs <brand-dir>   (the folder with brand.json)");
let b;
try { b = readJson(join(dir, "brand.json")); } catch (e) { die(`brand.json is not valid JSON: ${e.message}`); }

const out = [];
const add = (level, area, msg) => out.push({ level, area, msg });
const fail = (area, msg) => add("FAIL", area, msg);
const warn = (area, msg) => add("WARN", area, msg);
const pass = (area, msg) => add("PASS", area, msg);
const words = (s) => String(s || "").trim().split(/\s+/).filter(Boolean);
const has = (v) => (Array.isArray(v) ? v.length > 0 : typeof v === "string" ? v.trim().length > 0 && !/\[\[.*\]\]/.test(v) : v != null);

// ---------------------------------------------------------------- strategy
const s = b.strategy || {};
for (const k of ["audience", "category", "onliness", "idea"]) if (!has(s[k])) fail("strategy", `strategy.${k} is empty.`);
if (has(s.onliness) && !/\bonly\b|\bsolo\b|\bunic[oa]\b|\bseul[e]?\b|\beinzig|\búnic[oa]\b/i.test(s.onliness)) fail("strategy", 'strategy.onliness must be an "only" sentence: "The only <category> that <difference>".');
if (has(s.idea)) {
  const n = words(s.idea).length;
  if (n > 12) fail("strategy", `the idea is ${n} words. One idea fits in 12.`);
  else pass("strategy", `one idea, ${n} words: "${s.idea}"`);
}
const comps = s.competitors || [];
if (comps.length < 3) fail("strategy", `name at least 3 real competitors with the colour each one uses (found ${comps.length}). You cannot be distinct from nobody.`);
if (!Array.isArray(s.personality) || s.personality.length !== 3) fail("strategy", "strategy.personality is exactly 3 traits, each written as \"this, not that\".");
else if (s.personality.some((p) => !/,\s*not\b|\bnot\b|\bnon\b|\bpas\b|\bnicht\b|\bno\b/i.test(p))) warn("strategy", 'write each personality trait as a tension: "warm, not cute". A bare adjective fits every company.');
if (!has(s.proof)) warn("strategy", "strategy.proof is empty: list the real facts the idea stands on, or say there are none yet.");

// Words that fit every company, so they say nothing about this one.
const EMPTY = ["innovative", "innovation", "seamless", "seamlessly", "cutting-edge", "world-class", "best-in-class", "next-generation", "next-gen", "revolutionary", "revolutionize", "game-changing", "game-changer", "unlock", "unleash", "elevate", "empower", "empowering", "synergy", "holistic", "bespoke solutions", "solutions", "passionate", "passion for", "leverage", "state-of-the-art", "one-stop", "trusted partner", "your journey", "reimagine", "reimagined", "redefine", "redefining", "effortless", "effortlessly", "tailored", "curated", "delight", "supercharge", "transformative"];
const scan = (label, text) => {
  const t = ` ${String(text || "").toLowerCase()} `;
  const hits = EMPTY.filter((w) => new RegExp(`[^a-z]${w.replace(/[-]/g, "[- ]")}[^a-z]`).test(t));
  if (hits.length) fail("voice", `${label} uses words any company could use: ${hits.join(", ")}. Say the specific thing.`);
  if (/—/.test(String(text || ""))) warn("voice", `${label} has an em dash. Use a full stop or a comma.`);
};
scan("the idea", s.idea); scan("the onliness sentence", s.onliness); scan("the promise", s.promise);

// ---------------------------------------------------------------- colour
const pal = b.colour?.palette || [];
const byRole = (r) => pal.filter((c) => c.role === r);
if (!pal.length) fail("colour", "colour.palette is empty.");
for (const c of pal) if (!hexToRgb(c.hex)) fail("colour", `"${c.name}" has no valid hex (${c.hex}).`);
const okPal = pal.filter((c) => hexToRgb(c.hex));
const main = byRole("brand")[0];
if (byRole("brand").length !== 1) fail("colour", `exactly one colour has role "brand" (found ${byRole("brand").length}). A brand owns one colour.`);
if (!byRole("ink").length || !byRole("ground").length) fail("colour", 'the palette needs one "ink" (text) and one "ground" (background).');
if (okPal.length > 8) fail("colour", `${okPal.length} colours. Eight is the ceiling: the brand colour, ink, ground and up to five with a job.`);
if (okPal.length < 4) warn("colour", `${okPal.length} colours. The identities this skill is measured against carry a second tier (two to four companions from colour.mjs) so imagery and applications have range.`);
const shares = okPal.map((c) => Number(c.share) || 0);
if (okPal.length && Math.abs(shares.reduce((x, y) => x + y, 0) - 100) > 1) warn("colour", `colour shares add up to ${shares.reduce((x, y) => x + y, 0)}, not 100. Say how much of a page each colour takes.`);
for (let i = 0; i < okPal.length; i++) for (let j = i + 1; j < okPal.length; j++) {
  const d = deltaE(okPal[i].hex, okPal[j].hex);
  if (d < 4) fail("colour", `"${okPal[i].name}" and "${okPal[j].name}" are the same colour to the eye (distance ${d.toFixed(1)}). Drop one.`);
}
if (main && hexToRgb(main.hex)) {
  const m = oklch(main.hex);
  const withCol = comps.filter((c) => hexToRgb(c.colour));
  if (comps.length && withCol.length < comps.length) warn("colour", "some competitors have no colour hex: read it from their site or sign.");
  let nearest = null;
  for (const c of withCol) {
    const d = deltaE(main.hex, c.colour);
    if (!nearest || d < nearest.d) nearest = { d, c };
  }
  if (nearest) {
    if (nearest.d < 8) fail("colour", `the brand colour ${main.hex} (${hueName(main.hex)}) is ${nearest.c.name}'s colour ${nearest.c.colour} (distance ${nearest.d.toFixed(1)}). Pick a colour nobody in the category owns.`);
    else if (nearest.d < 16 || (m.C > 0.04 && withCol.some((c) => oklch(c.colour).C > 0.04 && Math.min(Math.abs(oklch(c.colour).h - m.h), 360 - Math.abs(oklch(c.colour).h - m.h)) < 18))) warn("colour", `the brand colour ${main.hex} (${hueName(main.hex)}) sits close to ${nearest.c.name} (${nearest.c.colour}, distance ${nearest.d.toFixed(1)}). On a street or a results page they will read as one company.`);
    else pass("colour", `the brand colour ${main.hex} (${hueName(main.hex)}) is clear of all ${withCol.length} competitors (nearest: ${nearest.c.name}, distance ${nearest.d.toFixed(1)}).`);
  }
  if (m.C < 0.04 && !b.colour?.neutralOnPurpose) warn("colour", "the brand colour is a neutral. That can be right (set colour.neutralOnPurpose with the reason), but then the logo shape and the fifth element must carry all the recognition.");
  // The machine-made defaults.
  const ground = byRole("ground")[0];
  if (ground && hexToRgb(ground.hex)) {
    const g = oklch(ground.hex);
    const cream = g.L > 0.92 && g.C > 0.008 && g.C < 0.05 && g.h > 50 && g.h < 110;
    const terracotta = m.h > 25 && m.h < 65 && m.C > 0.09 && m.L > 0.5 && m.L < 0.78;
    if (cream && terracotta) fail("colour", "cream ground with an orange or terracotta brand colour is the default look of machine-made design. Choose from the category, not from habit.");
  }
  if (m.h > 265 && m.h < 310 && m.C > 0.12) warn("colour", "violet or indigo is the default colour of AI products and generated design. Keep it only if no competitor uses it and the strategy asks for it.");
}
const pairs = b.colour?.pairs || [];
if (!pairs.length) fail("colour", "colour.pairs is empty: list every text-on-background combination the brand allows.");
for (const p of pairs) {
  if (!hexToRgb(p.fg) || !hexToRgb(p.bg)) { fail("colour", `pair ${p.fg} on ${p.bg}: not valid hex.`); continue; }
  const r = contrast(p.fg, p.bg);
  const need = p.use === "text" ? 4.5 : 3;
  if (r < need) fail("colour", `${p.fg} on ${p.bg} for ${p.use || "large"}: contrast ${r.toFixed(2)}, needs ${need}.`);
  else pass("colour", `${p.fg} on ${p.bg} (${p.use || "large"}): ${r.toFixed(2)}`);
}

// ---------------------------------------------------------------- type
const WORN_FONTS = ["figtree", "instrument serif", "instrument sans", "bricolage grotesque", "familjen grotesk", "fraunces", "unbounded", "syne", "sora", "urbanist", "lexend", "work sans", "rubik", "oswald", "bebas neue", "anton", "archivo", "geist", "aeonik", "cormorant garamond", "cormorant", "dm serif display", "onest", "hanken grotesk", "schibsted grotesk", "young serif", "gloock", "newsreader", "be vietnam pro", "red hat display", "inter", "poppins", "montserrat", "roboto", "open sans", "lato", "arial", "helvetica", "nunito", "raleway", "playfair display", "dm sans", "space grotesk", "plus jakarta sans", "manrope", "outfit", "system-ui", "sf pro"];
const t = b.type || {};
for (const k of ["display", "text"]) {
  const f = t[k];
  if (!f || !has(f.family)) { fail("type", `type.${k}.family is empty.`); continue; }
  if (!has(f.licence)) fail("type", `type.${k} (${f.family}) has no licence recorded. A brand cannot ship on a font it has no right to use.`);
  if (k === "display" && WORN_FONTS.includes(f.family.toLowerCase()) && !f.supplied) fail("type", `${f.family} as the display face is one of the faces every generated brand uses. Choose from "font.mjs shortlist" (or a face the user supplied: set type.display.supplied).`);
  if (k === "display" && !f.supplied && (f.chosenFrom || []).length < 5) fail("type", `type.display.chosenFrom is empty: run "font.mjs shortlist" with the brand's name, look at the sheet, and list the five or more families you compared. The face is chosen for this name, not remembered.`);
  if (k === "display" && !has(f.why)) fail("type", "type.display.why is empty: say what in this face's letters fits this name and this idea.");
  if (false) warn("type", `${f.family} as the display face is what everyone gets by default. Keep it only with a written reason (type.display.why).`);
  for (const file of [].concat(f.files || [])) if (!existsSync(join(dir, file))) fail("type", `font file missing: ${file}`);
}
if (t.display && t.text && [t.display.family, t.text.family, t.accent?.family].filter(Boolean).length > 3) fail("type", "more than three families.");

// ---------------------------------------------------------------- logo
const L = b.logo || {};
const files = L.files || {};
if (!has(L.idea)) fail("logo", "logo.idea is empty: one sentence on what the mark is and why it is this company's.");
if (!["wordmark", "symbol+wordmark", "monogram", "emblem"].includes(L.type)) fail("logo", 'logo.type is one of: wordmark, symbol+wordmark, monogram, emblem.');
const required = ["primary", "mono", "reversed", "favicon"];
if (L.type !== "wordmark") required.push("symbol");
if (L.type === "wordmark" && !has(L.whyNoSymbol)) fail("logo", "a wordmark with no symbol needs logo.whyNoSymbol. The standard here is a mark that can stand alone (avatar, app icon, stamp, pattern); say why this brand is the exception, or draw one.");
const palHex = new Set(okPal.map((c) => c.hex.toLowerCase().replace(/^#(.)(.)(.)$/, "#$1$1$2$2$3$3")));
const svgs = {};
const colourList = (svg) => [...new Set([...svg.matchAll(/(?:fill|stroke|stop-color)\s*[:=]\s*["']?\s*(#[0-9a-fA-F]{3,8}|[a-zA-Z]+)/g)].map((m) => m[1].toLowerCase()).filter((c) => !["none", "currentcolor", "transparent", "inherit", "evenodd", "nonzero", "round", "butt", "square", "miter", "bevel"].includes(c)))];
const nodes = (svg) => [...svg.matchAll(/\sd\s*=\s*["']([^"']+)["']/g)].reduce((n, m) => n + (m[1].match(/[MLHVCSQTAZmlhvcsqtaz]/g) || []).length, 0) + (svg.match(/<(circle|rect|ellipse|line|polygon|polyline)\b/g) || []).length * 4;
for (const k of required) {
  const f = files[k];
  if (!has(f) || !existsSync(join(dir, f))) { fail("logo", `logo.files.${k} is missing${f ? ` (${f})` : ""}.`); continue; }
  const svg = readFileSync(join(dir, f), "utf8");
  svgs[k] = svg;
  if (!/viewBox\s*=/.test(svg)) fail("logo", `${f}: no viewBox, so it will not scale.`);
  if (/<text\b|<tspan\b/.test(svg)) fail("logo", `${f}: contains <text>. A logo is outlines (scripts/wordmark.mjs), or it changes on every machine without the font.`);
  if (/<image\b|data:image\/(png|jpe?g|webp)/.test(svg)) fail("logo", `${f}: contains a raster image. A logo is vector.`);
  if (/<filter\b|feGaussianBlur|drop-shadow|<mask\b.*<image/.test(svg)) fail("logo", `${f}: uses a filter or shadow. It will not print, stitch or engrave.`);
  if (/<foreignObject\b|<script\b/.test(svg)) fail("logo", `${f}: contains foreignObject or script.`);
  const cols = colourList(svg);
  if (k === "mono") {
    if (/Gradient\b/.test(svg)) fail("logo", `${f}: the one-colour version has a gradient.`);
    if (cols.length > 1) fail("logo", `${f}: the one-colour version uses ${cols.length} colours (${cols.join(", ")}).`);
    if (/opacity\s*[:=]\s*["']?0?\.\d/.test(svg)) fail("logo", `${f}: the one-colour version uses opacity for a second tone. One colour means one.`);
  } else {
    if (/Gradient\b/.test(svg) && k !== "favicon") warn("logo", `${f}: uses a gradient. It must also work flat; make sure nothing is lost in the one-colour version.`);
    const stray = cols.filter((c) => c.startsWith("#") && !palHex.has(c.replace(/^#(.)(.)(.)$/, "#$1$1$2$2$3$3")));
    if (stray.length) fail("logo", `${f}: uses colours that are not in the palette: ${stray.join(", ")}.`);
  }
  if (/stroke-width/.test(svg) && !/vector-effect/.test(svg) && k !== "favicon") warn("logo", `${f}: has live strokes. Fine while working; for handover expand strokes to shapes so line weight cannot change.`);
}
if (svgs.symbol || (svgs.favicon && L.type !== "wordmark")) {
  const n = nodes(svgs.symbol || svgs.favicon);
  if (n > 140) fail("logo", `the symbol has ${n} points. That is an illustration, not a mark; a mark can be drawn from memory.`);
  else if (n > 70) warn("logo", `the symbol has ${n} points. Marks that last are simpler; check that every point earns its place.`);
  else pass("logo", `the symbol has ${n} points.`);
}
if (svgs.primary && svgs.mono && nodes(svgs.mono) < nodes(svgs.primary) * 0.5) warn("logo", "the one-colour version has far fewer points than the primary: something was dropped instead of redrawn.");
if (L.type && L.type !== "wordmark" && !has(L.symbolIdea)) fail("logo", "logo.symbolIdea is empty: one sentence on what the mark is, what it is built from, and why it is this company's.");
if (!has(L.minSize)) fail("logo", "logo.minSize is empty (the smallest width the primary logo may be used at, in px).");
if (!has(L.clearspace)) fail("logo", "logo.clearspace is empty (tie it to a part of the logo, for example the height of the first letter).");
if (!has(L.custom)) fail("logo", "logo.custom is empty: say what was drawn or changed by hand. A name typed in a font is not yet a logo.");
// the wordmark must not be the font as typed: at least one letter's outline differs from what wordmark.mjs printed
{
  const wm = join(dir, ".work", "wm.svg"), pri = L.files?.primary && join(dir, L.files.primary);
  if (existsSync(wm) && pri && existsSync(pri)) {
    const ds = (f) => [...readFileSync(f, "utf8").matchAll(/\sd\s*=\s*["']([^"']+)["']/g)].map((m) => m[1].replace(/\s+/g, " ").trim());
    const raw = ds(wm), mine = new Set(ds(pri));
    if (raw.length && raw.every((d) => mine.has(d))) fail("logo", "every letter in the logo is the font's own outline, untouched. Draw the move you described in logo.custom with shape.mjs: the wordmark has to be this brand's, not the typeface's.");
    else if (raw.length) pass("logo", "the wordmark's letters are redrawn, not typed.");
  }
}

// ---------------------------------------------------------------- pixels (in Chrome)
if (!a["no-pixels"] && (svgs.favicon || svgs.mono)) {
  const tmp = mkdtempSync(join(tmpdir(), "brand-px-"));
  const page = join(tmp, "px.html");
  const enc = (svg) => `data:image/svg+xml;base64,${Buffer.from(svg.replace(/currentColor/g, "#000")).toString("base64")}`;
  const items = Object.fromEntries(Object.entries({ favicon: svgs.favicon, mono: svgs.mono, primary: svgs.primary }).filter(([, v]) => v).map(([k, v]) => [k, enc(v)]));
  writeFileSync(page, `<!doctype html><meta charset="utf-8"><pre id="out"></pre><script>
const items=${JSON.stringify(items)};const minW=${Number(L.minSize) || 0};
const load=(src)=>new Promise((ok,no)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=()=>no(new Error("svg did not load"));i.src=src;});
// ink map: a pixel is ink when it is opaque enough and differs from the corner colour
function ink(img,w,h){const c=document.createElement("canvas");c.width=w;c.height=h;const x=c.getContext("2d");x.drawImage(img,0,0,w,h);const d=x.getImageData(0,0,w,h).data;const bg=[d[0],d[1],d[2],d[3]];const m=new Uint8Array(w*h);let n=0;for(let i=0;i<w*h;i++){const a=d[i*4+3];const diff=Math.abs(d[i*4]-bg[0])+Math.abs(d[i*4+1]-bg[1])+Math.abs(d[i*4+2]-bg[2])+Math.abs(a-bg[3]);if(a>110&&(bg[3]<40||diff>90)){m[i]=1;n++;}}return{m,n,w,h,bgOpaque:bg[3]>200};}
function erode(o,r){const{m,w,h}=o;const e=new Uint8Array(w*h);let n=0;for(let y=0;y<h;y++)for(let x=0;x<w;x++){if(!m[y*w+x])continue;let keep=1;for(let dy=-r;dy<=r&&keep;dy++)for(let dx=-r;dx<=r;dx++){const xx=x+dx,yy=y+dy;if(xx<0||yy<0||xx>=w||yy>=h||!m[yy*w+xx]){keep=0;break;}}if(keep){e[y*w+x]=1;n++;}}return n;}
(async()=>{const r={};try{
 if(items.favicon){const i=await load(items.favicon);const big=ink(i,128,128);const small=ink(i,16,16);
  // background plate: when the favicon has its own ground, measure the shape on it instead
  r.favicon={coverage128:big.n/(128*128),coverage16:small.n/256,survive:big.n?erode(big,4)/big.n:0,plate:big.bgOpaque,ratio:i.naturalWidth/i.naturalHeight};}
 if(items.mono){const i=await load(items.mono);const w=512,h=Math.max(1,Math.round(512*i.naturalHeight/i.naturalWidth));const big=ink(i,w,h);r.mono={ink:big.n/(w*h),ratio:i.naturalWidth/i.naturalHeight};
  if(minW){const sw=Math.max(8,Math.round(minW)),sh=Math.max(4,Math.round(sw*i.naturalHeight/i.naturalWidth));const s4=ink(i,sw*4,sh*4);r.min={w:sw,h:sh,survive:s4.n?erode(s4,2)/s4.n:0};}}
}catch(e){r.error=String(e.message||e);}document.getElementById("out").textContent="PX="+JSON.stringify(r)+"=PX";})();
</script>`);
  let px = null;
  try {
    const m = dumpDom(page, { budget: 4000 }).match(/PX=(\{.*\})=PX/s);
    if (m) px = JSON.parse(m[1].replace(/&quot;/g, '"'));
  } catch {}
  rmSync(tmp, { recursive: true, force: true });
  if (!px || px.error) warn("pixels", `the render check did not run (${px?.error || "no browser output"}). Look at the test sheet yourself at 16 px.`);
  else {
    if (px.favicon) {
      const f = px.favicon;
      if (Math.abs(f.ratio - 1) > 0.02) fail("pixels", `the favicon is not square (ratio ${f.ratio.toFixed(2)}). Draw it in a square viewBox.`);
      if (f.plate) pass("pixels", "the favicon has its own ground plate.");
      if (f.coverage16 < 0.08) fail("pixels", `at 16 px the favicon is ${(f.coverage16 * 100).toFixed(0)}% ink: it disappears in a browser tab. Make the shape bigger and heavier.`);
      else if (!f.plate && f.coverage16 > 0.85) fail("pixels", "at 16 px the favicon is a filled block: no shape is left.");
      else if (f.survive < 0.3) fail("pixels", `the favicon's strokes are too thin: only ${(f.survive * 100).toFixed(0)}% of the shape is thicker than half a pixel at 16 px. Thicken it or simplify it for small sizes.`);
      else if (f.survive < 0.5) warn("pixels", `the favicon is thin at 16 px (${(f.survive * 100).toFixed(0)}% of the shape survives). Look at it in a tab.`);
      else pass("pixels", `the favicon holds at 16 px (${(f.coverage16 * 100).toFixed(0)}% ink, ${(f.survive * 100).toFixed(0)}% survives).`);
    }
    if (px.mono) {
      if (px.mono.ink < 0.02) fail("pixels", "the one-colour logo renders almost empty. Check its fills.");
      if (px.mono.ratio > 7) warn("pixels", `the logo is ${px.mono.ratio.toFixed(1)} times wider than tall. It will be tiny in a square avatar and on a phone header: a stacked or compact version is needed.`);
    }
    if (px.min) {
      if (px.min.survive < 0.18) fail("pixels", `at the stated minimum size (${px.min.w} px wide) the logo's strokes fall under half a pixel (${(px.min.survive * 100).toFixed(0)}% survives). Raise logo.minSize or thicken the mark.`);
      else pass("pixels", `the logo holds at its minimum size of ${px.min.w} px (${(px.min.survive * 100).toFixed(0)}% survives).`);
    }
  }
}

// ---------------------------------------------------------------- the fifth element, voice, applications
const el = b.element || {};
if (!has(el.name) || !has(el.rule)) fail("element", "element is empty. Beyond logo, colour and type the brand needs one more thing it owns (a shape, a pattern, a crop, a way of framing, a line style), with the rule for using it.");
const v = b.voice || {};
const pr = v.principles || [];
if (pr.length < 3) fail("voice", `voice.principles needs at least 3 (found ${pr.length}).`);
for (const p of pr) {
  if (!has(p.we) || !has(p.not) || !has(p.example)) fail("voice", `voice principle "${p.we || "?"}" needs "we", "not" and a real "example" line.`);
  scan(`voice example "${String(p.example).slice(0, 30)}"`, p.example);
}
if (has(v.tagline)) {
  if (words(v.tagline).length > 7) warn("voice", `the tagline is ${words(v.tagline).length} words. Seven is long.`);
  scan("the tagline", v.tagline);
}
for (const [k, line] of Object.entries(v.lines || {})) scan(`voice.lines.${k}`, line);
if (Object.keys(v.lines || {}).length < 4) fail("voice", "voice.lines needs at least 4 real lines written in the voice (headline, about, a button, an error or an out-of-office, a sign).");
if (!has(v.words?.never)) warn("voice", "voice.words.never is empty: name the words this brand never uses.");
const pngSize = (p) => { try { const d = readFileSync(p); return d.length > 24 && d.toString("ascii", 1, 4) === "PNG" ? { w: d.readUInt32BE(16), h: d.readUInt32BE(20) } : null; } catch { return null; } };
const vis = b.visuals || [];
if (vis.length < 2) fail("imagery", `the brand needs a world, not only a logo: at least 2 visuals (found ${vis.length}). A key visual (a grain gradient, treated artwork or photograph) and a pattern or second image, each a 1600x900 tile.`);
for (const x of vis) {
  if (!has(x.file) || !existsSync(join(dir, x.file))) { fail("imagery", `visual "${x.name}": file missing (${x.file}).`); continue; }
  const png = /\.html?$/i.test(x.file) ? x.png || x.file.replace(/\.html?$/i, ".png") : x.file;
  const sz = existsSync(join(dir, png)) ? pngSize(join(dir, png)) : null;
  if (!sz) fail("imagery", `visual "${x.name}": not rendered (${png}). Run guide.mjs.`);
  else if (Array.isArray(x.size) ? Math.abs(sz.w / sz.h - x.size[0] / x.size[1]) > 0.03 || sz.w / sz.h < 0.97 || sz.w / sz.h > 2.5 : Math.abs(sz.w / sz.h - 16 / 9) > 0.03) fail("imagery", `visual "${x.name}" is ${sz.w}x${sz.h}. A visual is a 16:9 tile (1600x900), or a tile with its own "size" on its entry: [1600, 680] for one wide frame that takes a whole row, [900, 900] for a square detail (never wider than 2.5 to 1, never taller than square).`);
}
// ---- gradients: written out in full, from the palette, with grain
const grads = b.gradients || [];
const hexNear = (h) => okPal.some((c) => deltaE(c.hex, h) < 30 || Math.abs(oklch(c.hex).h - oklch(h).h) < 18 || oklch(h).C < 0.04);
for (const g of grads) {
  const bad = gradientProblems(g);
  if (bad.length) fail("gradients", `gradient "${g.name || "?"}": ${bad.join("; ")}.`);
  else {
    const stray = gradientColours(g).filter((h) => !hexNear(h));
    if (stray.length) fail("gradients", `gradient "${g.name}" uses ${stray.join(", ")}, which is not in the palette's hues. Build it from colour.mjs ramps of palette colours.`);
    else pass("gradients", `"${g.name}" is defined in full (${g.type}, grain ${g.grain}).`);
  }
}
if (grads.length > 6) fail("gradients", `${grads.length} gradients. Six is the ceiling; most brands need two or three.`);
// ---- tiles: nothing tilted, gradients only from the definitions
const tileFiles = [...vis, ...(b.applications || [])].map((x) => x.file).filter((f) => f && /\.html?$/i.test(f) && existsSync(join(dir, f)));
let gradientInTiles = false;
for (const f of tileFiles) {
  const h = readFileSync(join(dir, f), "utf8").replace(/<svg[\s\S]*?<\/svg>/g, " ");   // a drawn shape may have a diagonal; an object on the tile may not
  const tilt = [...h.matchAll(/rotate[XYZ3d]*\(\s*(-?[\d.]+)(deg|turn|rad)?|skew[XY]?\(\s*(-?[\d.]+)|(?:^|[;{\s"'])rotate\s*:\s*(-?[\d.]+)|perspective\s*[:(]|matrix(?:3d)?\(/g)].filter((m) => { const v = m[1] ?? m[3] ?? m[4]; if (v === undefined) return true; const deg = Number(v) * (m[2] === "turn" ? 360 : 1); return Math.abs(deg % 90) > 0.01; });
  if (tilt.length) fail("tiles", `${f} tilts something (${tilt[0][0].trim()}). Nothing on a tile is rotated, skewed or set in perspective: cards, posters, phones and products stand straight, and depth comes from light, grain and shadow (kit.css).`);
  const lit = /(linear|radial|conic)-gradient\(/.test(h.replace(/var\(--gradient-[a-z0-9-]+\)/g, ""));
  if (/var\(--gradient-|imagery\//.test(h)) gradientInTiles = true;
  const rawBrandGradient = [...h.matchAll(/(linear|radial|conic)-gradient\(([^;}]*)/g)].some((m) => (m[2].match(/#[0-9a-fA-F]{6}\b/g) || []).filter((x) => oklch(x).C > 0.05).length >= 2);
  if (rawBrandGradient) fail("tiles", `${f} writes a colour gradient by hand. Define it in brand.json → gradients and use var(--gradient-<name>) from tokens.css, so the tile, the tokens and the guidelines show the same gradient.`);
  if (/box-shadow|drop-shadow/.test(h) === false && !/kit\.css/.test(h) && !/imagery\//.test(h)) warn("tiles", `${f} is flat: no light, no shadow, no picture. Link ../kit.css and give it depth (lit, grain, rest/float), or build it on a picture.`);
}
if (grads.length && tileFiles.length && !gradientInTiles) warn("gradients", "gradients are defined but no tile uses one (var(--gradient-…)).");
// ---- pictures: which image model, and every picture's prompt on record
const imG = b.imagery || {};
if (!has(imG.model)) fail("imagery", 'imagery.model is empty. Write which image model made the pictures ("openai:…", "gemini:…", "tool:<name>", "manual:<what the user used>"), or "none" if the user chose to go without one.');
else if (imG.model === "none") warn("imagery", "made without an image model: no rendered symbol, no photographs. The board is flatter than the standard. Say so in the hand-over.");
else {
  if (!has(imG.style)) fail("imagery", "imagery.style is empty: the one paragraph every picture's prompt carries, word for word.");
  const gen = imG.generated || [];
  if (gen.length < 3) fail("imagery", `with an image model the brand needs at least 3 pictures: the symbol as a lit object, the key picture of the brand world, and one photograph or product (found ${gen.length}).`);
  if (!gen.some((x) => x.kind === "symbol3d")) fail("imagery", "no symbol3d picture: the real symbol, rendered as a lit object from logo/png/symbol.png.");
  for (const x of gen) {
    if (!has(x.file) || !existsSync(join(dir, x.file))) fail("imagery", `picture "${x.id}": file missing (${x.file}).`);
    else { const z = pngSize(join(dir, x.file)); if (z && z.w < 900) fail("imagery", `picture "${x.id}" is ${z.w}px wide. Too small for a tile.`); }
    if (!has(x.prompt)) fail("imagery", `picture "${x.id}" has no prompt on record. Nobody can make the next one.`);
  }
  const usedText = tileFiles.map((f) => readFileSync(join(dir, f), "utf8")).join(" ") + JSON.stringify([vis, b.applications || []]);
  const unused = gen.filter((x) => x.kind !== "symbol3d" && !usedText.includes(x.file.replace(/^imagery\//, "")));
  if (unused.length) warn("imagery", `made but not used on any tile: ${unused.map((x) => x.id).join(", ")}.`);
}
if (!has(b.imagery?.idea) || !has(b.imagery?.rule)) fail("imagery", "imagery.idea and imagery.rule are empty: say what the brand's pictures are and the rule that makes any new one belong.");
// any photograph or artwork used must have a named source and licence
const rasterUsed = [...vis, ...(b.applications || [])].some((x) => { try { return /\.(jpe?g|webp)\b/i.test(/\.html?$/i.test(x.file || "") ? readFileSync(join(dir, x.file), "utf8") : x.file || ""); } catch { return false; } }) || existsSync(join(dir, "imagery")) && readdirSync(join(dir, "imagery")).some((f) => /\.(jpe?g|webp)$/i.test(f));
if (rasterUsed && !(b.imagery?.generated || []).length && !(b.imagery?.sources || []).some((x) => has(x.licence) && (has(x.credit) || has(x.url)))) fail("imagery", "a photograph or artwork is used but imagery.sources names no source with a licence. Record the credit art.mjs printed, or the user's own file.");
const apps = b.applications || [];
if (apps.length < 4) fail("applications", `show the brand on at least 4 real things this business uses (found ${apps.length}).`);
for (const ap of apps) {
  if (!has(ap.file) || !existsSync(join(dir, ap.file))) fail("applications", `"${ap.name}": file missing (${ap.file}).`);
  else if (/\.html?$/.test(ap.file)) {
    const h = readFileSync(join(dir, ap.file), "utf8");
    if (/lorem ipsum/i.test(h)) fail("applications", `"${ap.name}" has lorem ipsum. Write the real words.`);
    scan(`application "${ap.name}"`, h.replace(/<style[\s\S]*?<\/style>|<svg[\s\S]*?<\/svg>|<[^>]+>/g, " "));
  }
  const apng = /\.html?$/i.test(ap.file || "") ? ap.png || ap.file.replace(/\.html?$/i, ".png") : ap.file;
  const asz = apng && existsSync(join(dir, apng)) ? pngSize(join(dir, apng)) : null;
  if (!asz) fail("applications", `"${ap.name}": not rendered (${apng || "no png"}). Run guide.mjs and look at it.`);
  else if (Array.isArray(ap.size) ? Math.abs(asz.w / asz.h - ap.size[0] / ap.size[1]) > 0.03 || asz.w / asz.h < 0.7 || asz.w / asz.h > 1.8 : Math.abs(asz.w / asz.h - 16 / 9) > 0.03) fail("applications", `"${ap.name}" is ${asz.w}x${asz.h}. An application is a 16:9 tile (1600x900), or a portrait tile for one tall photographed object with "size": [720, 900] on its entry (never wider than 16:9, never narrower than 7:10).`);
}
// ---- measured: depth, grain, light, palette and the symbol's shape, from the pixels (analyse.mjs)
if (!a["no-pixels"] && existsSync(join(dir, "board.png"))) {
  spawnSync(process.execPath, [join(fileURLToPath(new URL(".", import.meta.url)), "analyse.mjs"), dir], { encoding: "utf8", timeout: 120000 });
  const af = join(dir, "check", "analysis.json");
  if (!existsSync(af)) warn("measured", "the pixel analysis did not run (analyse.mjs).");
  else {
    const an = readJson(af), onBoard = new Set(b.board?.tiles || []);
    for (const t of an.tiles) {
      const shown = onBoard.has(t.key) || t.kind === "tile";
      if (t.verdict.includes("flat")) (shown ? fail : warn)("measured", `${t.key} (${t.file}) is flat: ${(t.flat * 100).toFixed(0)}% of it is four plain colours and it has no grain (${t.grain}). Give it light, grain and shadow from kit.css, or build it on a picture.`);
      if (t.verdict.includes("no grain")) warn("measured", `${t.key} (${t.file}) has no grain (${t.grain}; film grain is 0.6 to 3). Put the grain class on its root.`);
      if (t.verdict.includes("grain too strong")) warn("measured", `${t.key} (${t.file}): grain ${t.grain} reads as noise. Lower --grain-amount.`);
      if (t.verdict.includes("evenly lit")) warn("measured", `${t.key} (${t.file}) is evenly lit (luminance travels ${t.light} of 255 across it). Let light fall across the ground: the lit class, or a gradient.`);
      if (t.verdict.includes("off palette")) fail("measured", `picture ${t.key}: only ${(t.palette * 100).toFixed(0)}% of its colour is in the palette's hues. Make it again, or treat it with visual.mjs duotone.`);
    }
    if (an.shape) {
      if (an.shape.iou < 0.6) fail("measured", `the symbol as a lit object is no longer the symbol: its silhouette agrees ${(an.shape.iou * 100).toFixed(0)}% with logo symbol (60% is the floor, 80%+ is right). Make the picture again with the symbol attached, or use visual.mjs emboss.`);
      else if (an.shape.iou < 0.78) warn("measured", `the symbol as a lit object has drifted: silhouette agreement ${(an.shape.iou * 100).toFixed(0)}%. Look at it beside the logo.`);
      else pass("measured", `the lit symbol keeps the symbol's silhouette (${(an.shape.iou * 100).toFixed(0)}% agreement).`);
    }
    for (const n of an.notes || []) warn("measured", n + " Alternate the grounds.");
    if (!an.tiles.some((t) => t.verdict.length)) pass("measured", `every tile has depth and grain (${an.tiles.length} measured, see check/analysis.md).`);
  }
}
const symbolMask = [...(b.visuals || []), ...(b.applications || [])].some((e) => e.file && /\.html?$/i.test(e.file) && existsSync(join(dir, e.file)) && /mask:\s*url\([^)]*symbol[^)]*\)[^"]*"[^>]*>\s*<img/i.test(readFileSync(join(dir, e.file), "utf8")));
if (!(b.board?.tiles || []).some((k) => ["silhouette", "crop", "deboss"].includes(k)) && !symbolMask) warn("board", "no tile shows the symbol's silhouette at work (the symbol as a window onto a picture or gradient, or cropped huge). Add \"silhouette\" or \"crop\" to board.tiles, or let a picture sit inside the symbol's shape on a poster (a mask of logo/symbol.svg around an <img>).");
// ---------------------------------------------------------------- the board as a studio would post it
{
  const keys = b.board?.tiles || [], apps = b.applications || [], vis = b.visuals || [];
  const fileOf = (k) => { const m = /^(app|visual)(\d+)$/.exec(k); if (!m) return null; const e = (m[1] === "app" ? apps : vis)[Number(m[2])]; return e && /\.html?$/i.test(e.file || "") && existsSync(join(dir, e.file)) ? e.file : null; };
  const html = Object.fromEntries(keys.map((k) => [k, fileOf(k) ? readFileSync(join(dir, fileOf(k)), "utf8") : ""]));
  const alone = keys.filter((k) => ["symbol", "symbol3d", "silhouette", "crop", "deboss", "construction", "element"].includes(k));
  if (alone.length > 2) fail("board", `the symbol stands alone on ${alone.length} tiles (${alone.join(", ")}). Twice is the most: the lit object and one silhouette. Give the other places to the brand on real things.`);
  if (keys.filter((k) => ["silhouette", "crop", "deboss"].includes(k)).length > 1) fail("board", "two silhouette tiles on the board (silhouette, crop, deboss). Keep one.");
  const uses = {};
  for (const k of keys) for (const m of new Set([...html[k].matchAll(/imagery\/([\w.-]+\.(?:png|jpe?g|webp))/gi)].map((x) => x[1]))) (uses[m] = uses[m] || []).push(k);
  if (keys.includes("symbol3d")) (uses["symbol3d.png"] = uses["symbol3d.png"] || []).push("symbol3d");
  const fill = b.board?.silhouetteFill;
  if (keys.includes("silhouette") && fill !== "gradient") { const g = b.imagery?.generated || []; const f = (fill || (g.find((x) => x.kind === "world") || g.find((x) => x.kind === "scene"))?.file || "").split("/").pop(); if (f) (uses[f] = uses[f] || []).push("silhouette"); }
  for (const [f, ks] of Object.entries(uses)) if (ks.length > 1) fail("board", `the picture ${f} is on ${ks.length} tiles of the board (${ks.join(", ")}). Each picture has one tile: make another picture, or set board.silhouetteFill to "gradient".`);
  if (b.imagery?.model && b.imagery.model !== "none") {
    const placed = keys.filter((k) => /class="placed"/.test(html[k]) && /imagery\//.test(html[k]));
    if (placed.length < 4) fail("board", `the real logo is on ${placed.length} photographed thing${placed.length === 1 ? "" : "s"} on the board (${placed.join(", ") || "none"}); four is the floor with an image model. Shoot blank things this business owns and paint the logo on with .placed (references/image.md).`);
    else pass("board", `the logo is on ${placed.length} photographed things.`);
    const floating = keys.filter((k) => html[k] && !/imagery\//.test(html[k]) && /class="[^"]*\b(float|rest)\b/.test(html[k]));
    if (floating.length) warn("board", `${floating.join(", ")}: printed matter floating on a colour. With an image model it is pasted on a photographed wall or lies on a photographed surface (.pasted, references/image.md).`);
    if ((b.imagery.shots || []).length < 10) warn("imagery", `${(b.imagery.shots || []).length} shots written; a full board needs ten (references/image.md, The pictures a board needs).`);
  }
  const all = keys.map((k) => html[k]).join(" ").toLowerCase();
  for (const c of b.colour?.palette || b.palette || []) { if (!c?.hex || !c?.name) continue; const v = "--" + String(c.name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""); const role = String(c.role || "").toLowerCase(); if (/brand|ink|ground|main|text|background/.test(role)) continue; const inGr = (b.gradients || []).filter((g) => JSON.stringify(g).toLowerCase().includes(String(c.hex).toLowerCase())).reduce((n2, g) => n2 + all.split("var(--gradient-" + String(g.name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") + ")").length - 1, 0);
    const n = (all.split(`var(${v})`).length - 1) + (all.split(String(c.hex).toLowerCase()).length - 1) + inGr; if (n === 1) warn("board", `${c.name} is used once on the board. Give it a job you can see on several tiles, or take it out of the palette.`); }
  for (const k of keys) if (/background-repeat\s*:\s*repeat-x/.test(html[k]) || /repeat-x/.test(html[k])) warn("board", `${k}: a strip repeats with repeat-x and is cut at an arbitrary point. Use background-repeat: round so it shows whole units.`);
}
for (const f of ["board.png", "guidelines.pdf", "tokens.css"]) if (!existsSync(join(dir, f))) fail("handover", `${f} is missing. Run guide.mjs.`);
if (!has(b.review?.blind)) warn("review", "review.blind is empty: the blind test has not been recorded.");
else if (b.review.blind.matched === false) fail("review", "the blind test did not match the strategy, and no later test is recorded.");

// ---------------------------------------------------------------- report
const fails = out.filter((o) => o.level === "FAIL");
const warns = out.filter((o) => o.level === "WARN");
const passes = out.filter((o) => o.level === "PASS");
mkdirSync(join(dir, "check"), { recursive: true });
const md = [`# ${b.name || "Brand"}: check`, "", `**${fails.length} fail, ${warns.length} warn, ${passes.length} pass**`, "", ...["FAIL", "WARN", "PASS"].flatMap((lv) => {
  const rows = out.filter((o) => o.level === lv);
  return rows.length ? [`## ${lv}`, ...rows.map((o) => `- [${o.area}] ${o.msg}`), ""] : [];
})].join("\n");
writeFileSync(join(dir, "check", "report.md"), md);
writeFileSync(join(dir, "check", "report.json"), JSON.stringify({ name: b.name, fails: fails.length, warns: warns.length, passes: passes.length, results: out }, null, 2));
for (const o of [...fails, ...warns]) console.log(`${o.level} [${o.area}] ${o.msg}`);
console.log(`\n${fails.length} fail, ${warns.length} warn, ${passes.length} pass. Report: ${join(dir, "check", "report.md")}`);
process.exit(fails.length ? 1 : 0);
