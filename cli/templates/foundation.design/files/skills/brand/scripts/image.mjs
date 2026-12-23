#!/usr/bin/env node
// construct-placeholder: temporary content, replace before release
// The brand's pictures, made with an image model. One prompt recipe, whichever model makes them.
//
//   node image.mjs detect                       which image model this machine can call (keys in the environment)
//   node image.mjs brief  <brand-dir>           writes imagery/prompts.md: every shot's exact prompt, its reference file,
//                                               its size and the file name to save it under. For a model the user runs
//                                               themselves (ChatGPT, Gemini, Midjourney…) or an image tool Claude has connected.
//   node image.mjs make   <brand-dir> [--id a,b] [--force]   generates the shots with the detected API and saves them
//   node image.mjs ingest <brand-dir>           takes what was saved in imagery/in/<id>.(png|jpg|jpeg|webp), fits each to its
//                                               size, writes imagery/<id>.png and records it in brand.json
//
// Shots come from brand.json → imagery.shots: [{ id, kind, subject, ratio?, ref?, ground? }]
//   kind  symbol3d  the real symbol as a lit 3D object (ref = logo/png/symbol.png, always)
//         world     the brand world's key picture
//         object    a blank product, shot front-on, that the real logo is placed on afterwards by code
//         scene     a photograph of the place, the product or a person
//         mascot    the character, if the brand has one
// Every prompt = the subject + imagery.style (word for word, every time) + the palette + the fixed rules below.
// Keys: OPENAI_API_KEY or GEMINI_API_KEY (GOOGLE_API_KEY). Model: BRAND_IMAGE_MODEL overrides the default.
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { args, die, readJson, screenshot } from "./lib.mjs";

const a = args(process.argv.slice(2), ["force"]);
const cmd = a._[0], dir = a._[1];

const RATIOS = { "16:9": [1600, 900], "1:1": [1200, 1200], "4:5": [1200, 1500], "3:2": [1500, 1000], "9:16": [900, 1600] };
const RULES = {
  all: "No text, no letters, no numbers, no logos, no watermark, no border, no frame.",
  straight: "Camera exactly front-on and level: the subject is upright and square to the frame, not rotated, not tilted, not in perspective, no dutch angle.",
  symbol3d: "Keep the silhouette of the reference shape exactly: same parts, same proportions, same gaps, nothing added, nothing removed. One object, centred, filling about half the height.",
  object: "The product is completely blank: no print, no label, no text, no logo on it, so a logo can be placed on it later. Its front face is flat to the camera.",
};
const DEFAULTS = { openai: "gpt-image-2.6-flare", gemini: "gemini-nano-banana-3" };

function provider() {
  const env = process.env;
  if (env.OPENAI_API_KEY) return { name: "openai", key: env.OPENAI_API_KEY, model: env.BRAND_IMAGE_MODEL || DEFAULTS.openai };
  const g = env.GEMINI_API_KEY || env.GOOGLE_API_KEY;
  if (g) return { name: "gemini", key: g, model: env.BRAND_IMAGE_MODEL || DEFAULTS.gemini };
  return null;
}

if (cmd === "detect") {
  const p = provider();
  if (p) console.log(`api: ${p.name} (${p.model}). "image.mjs make <brand-dir>" will generate the shots.`);
  else console.log(`api: none. No OPENAI_API_KEY or GEMINI_API_KEY in the environment.
Next: if an image tool is connected to Claude (a tool that generates images), use it with the prompts from "image.mjs brief".
Otherwise ask the user, once, which image model they will use. See references/image.md.`);
  process.exit(0);
}

if (!["brief", "make", "ingest"].includes(cmd) || !dir || !existsSync(join(dir, "brand.json"))) die("usage: node image.mjs detect | brief <brand-dir> | make <brand-dir> [--id a,b] [--force] | ingest <brand-dir>");
const file = join(dir, "brand.json");
const b = readJson(file);
const im = (b.imagery ||= {});
const shots = im.shots || [];
if (!shots.length) die("brand.json → imagery.shots is empty. Write the shots first (see references/image.md).");
if (!String(im.style || "").trim()) die("brand.json → imagery.style is empty. Write the one style paragraph every picture shares (see references/image.md).");
const ids = new Set();
for (const s of shots) {
  if (!/^[a-z0-9-]+$/.test(s.id || "")) die(`shot id "${s.id}" must be lowercase letters, digits and dashes`);
  if (ids.has(s.id)) die(`two shots share the id "${s.id}"`);
  ids.add(s.id);
  if (!["symbol3d", "world", "object", "scene", "mascot"].includes(s.kind)) die(`shot "${s.id}": kind must be symbol3d, world, object, scene or mascot`);
  if (!String(s.subject || "").trim()) die(`shot "${s.id}" has no subject`);
  if (s.ratio && !RATIOS[s.ratio]) die(`shot "${s.id}": ratio must be one of ${Object.keys(RATIOS).join(", ")}`);
  if (s.kind === "symbol3d" && !s.ref) s.ref = "logo/png/symbol.png";
  if (s.ref && !existsSync(join(dir, s.ref))) die(`shot "${s.id}": reference ${s.ref} does not exist. Export the logo PNGs first (render.mjs --export).`);
}
const pal = (b.colour?.palette || []).map((c) => `${c.name} ${String(c.hex).toUpperCase()}`).join(", ");
const sizeOf = (s) => RATIOS[s.ratio || "16:9"];

// The prompt is built the same way every time, so the same brand.json gives the same words.
function prompt(s) {
  const parts = [String(s.subject).trim().replace(/\.?$/, ".")];
  if (s.ground) parts.push(`Background: one plain field of ${s.ground}, lit softly, nothing else in it.`);
  parts.push(`Style: ${String(im.style).trim().replace(/\.?$/, ".")}`);
  if (pal) parts.push(`Colours: only these, and their lighter and darker shades: ${pal}.`);
  if (s.kind === "symbol3d") parts.push(RULES.symbol3d);
  if (s.kind === "object") parts.push(RULES.object);
  if (s.kind !== "world" || s.straight) parts.push(RULES.straight);
  parts.push(RULES.all);
  parts.push(`Aspect ratio ${s.ratio || "16:9"}.`);
  return parts.join(" ");
}

mkdirSync(join(dir, "imagery", "in"), { recursive: true });
const want = a.id ? String(a.id).split(",") : null;
const todo = shots.filter((s) => !want || want.includes(s.id));
const record = (s, model) => {
  const g = (im.generated ||= []);
  const rec = { id: s.id, kind: s.kind, file: `imagery/${s.id}.png`, prompt: prompt(s), model, ...(s.ref ? { ref: s.ref } : {}), made: new Date().toISOString().slice(0, 10) };
  const i = g.findIndex((x) => x.id === s.id);
  if (i >= 0) g[i] = rec; else g.push(rec);
};
const save = () => writeFileSync(file, JSON.stringify(b, null, 2) + "\n");
// Fit any picture to the shot's exact size (cover, centred) by rendering it in the browser.
// trim: the share cut from every edge before fitting (0.02 removes the specks a screen capture leaves on the edges)
function fit(src, out, [w, h], position = "50% 50%", trim = 0) {
  const tmp = mkdtempSync(join(tmpdir(), "brand-i-"));
  writeFileSync(join(tmp, "f.html"), `<!doctype html><style>html,body{margin:0}body{width:${w}px;height:${h}px;overflow:hidden}img{display:block;width:${w}px;height:${h}px;object-fit:cover;object-position:${position};transform:scale(${1 + 2 * Number(trim || 0)})}</style><img src="${pathToFileURL(resolve(src)).href}">`);
  screenshot(join(tmp, "f.html"), out, { width: w, height: h, scale: 1, budget: 4000 });
  rmSync(tmp, { recursive: true, force: true });
}

if (cmd === "brief") {
  const md = [`# ${b.name}: the pictures`, "",
    "Make each picture below with your image model, exactly as written. Where a reference file is named, attach it with the prompt.",
    "Save each result into `imagery/in/` under the file name given (png, jpg or webp). Then tell Claude they are in.", "",
    ...todo.flatMap((s) => [`## ${s.id}  (${s.kind}, ${s.ratio || "16:9"})`, "",
      s.ref ? `Attach: \`${s.ref}\`` : "Attach: nothing", `Save as: \`imagery/in/${s.id}.png\``, "", "```", prompt(s), "```", ""])];
  writeFileSync(join(dir, "imagery", "prompts.md"), md.join("\n"));
  save();
  console.log(`${join(dir, "imagery", "prompts.md")}  (${todo.length} pictures). Results go in ${join(dir, "imagery", "in")}/<id>.png, then run: image.mjs ingest ${dir}`);
  process.exit(0);
}

if (cmd === "ingest") {
  const have = readdirSync(join(dir, "imagery", "in"));
  let n = 0; const missing = [];
  for (const s of todo) {
    const f = have.find((x) => x.replace(extname(x), "") === s.id && /\.(png|jpe?g|webp)$/i.test(x));
    if (!f) { missing.push(s.id); continue; }
    fit(join(dir, "imagery", "in", f), join(dir, "imagery", `${s.id}.png`), sizeOf(s), s.position, s.trim ?? (/^browser:|^manual/.test(im.model || "manual") ? 0.015 : 0));
    record(s, im.model || "manual");
    n++;
    console.log(`imagery/${s.id}.png  <- open it and look`);
  }
  save();
  if (missing.length) console.log(`Still missing in imagery/in/: ${missing.join(", ")}`);
  process.exit(missing.length && !n ? 1 : 0);
}

// ---------------------------------------------------------------- make: call the API
const p = provider();
if (!p) die("no image API key in the environment. Use \"image.mjs brief\" and a connected image tool or the user's own model, then \"image.mjs ingest\".");
const mime = (f) => ({ ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp" })[extname(f).toLowerCase()] || "image/png";

async function openai(s) {
  const [w, h] = sizeOf(s);
  const size = w === h ? "1024x1024" : w > h ? "1536x1024" : "1024x1536";
  const body = { model: p.model, prompt: prompt(s), size, quality: "high" };
  let url = "https://api.openai.com/v1/images/generations";
  if (s.ref) {
    url = "https://api.openai.com/v1/images/edits";
    body.images = [{ image_url: `data:${mime(s.ref)};base64,${readFileSync(join(dir, s.ref)).toString("base64")}` }];
  }
  const r = await fetch(url, { method: "POST", headers: { Authorization: `Bearer ${p.key}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error?.message || `HTTP ${r.status}`);
  const d = j.data?.[0]?.b64_json;
  if (!d) throw new Error("the API returned no image");
  return Buffer.from(d, "base64");
}
async function gemini(s) {
  const input = [{ type: "text", text: prompt(s) }];
  if (s.ref) input.push({ type: "image", mime_type: mime(s.ref), data: readFileSync(join(dir, s.ref)).toString("base64") });
  const r = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
    method: "POST", headers: { "x-goog-api-key": p.key, "Content-Type": "application/json", "Api-Revision": "2026-05-20" },
    body: JSON.stringify({ model: p.model, input, response_format: { type: "image", aspect_ratio: s.ratio || "16:9", image_size: "2K" } }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error?.message || `HTTP ${r.status}`);
  const blocks = (j.steps || []).filter((x) => x.type === "model_output").flatMap((x) => x.content || []);
  const d = blocks.find((x) => x.type === "image")?.data;
  if (!d) throw new Error("the API returned no image");
  return Buffer.from(d, "base64");
}

let failed = 0;
for (const s of todo) {
  const out = join(dir, "imagery", `${s.id}.png`);
  if (existsSync(out) && !a.force) { console.log(`imagery/${s.id}.png exists (use --force to make it again)`); continue; }
  try {
    const buf = await (p.name === "openai" ? openai(s) : gemini(s));
    const raw = join(dir, "imagery", "in", `${s.id}.png`);
    writeFileSync(raw, buf);
    fit(raw, out, sizeOf(s), s.position);
    record(s, `${p.name}:${p.model}`);
    im.model = `${p.name}:${p.model}`;
    save();
    console.log(`imagery/${s.id}.png  <- open it and look`);
  } catch (e) {
    failed++;
    console.error(`brand: shot "${s.id}" failed: ${e.message}${/model/i.test(e.message) ? `  (set BRAND_IMAGE_MODEL to a model your key can use)` : ""}`);
  }
}
process.exit(failed ? 1 : 0);
