#!/usr/bin/env node
// construct-placeholder: temporary content, replace before release
// Finds public-domain artwork and photographs to build the brand's imagery from (open-access
// museum collections, CC0). Treat what you download with visual.mjs duotone so it becomes the brand's.
//   node art.mjs search "<words>" [--limit 12] [--sheet <contact.png>]      list candidates (id, title, artist, date)
//   node art.mjs get <id> --out <brand>/imagery/<name>.jpg                  download one and print its credit
// Source: the Art Institute of Chicago's public API; only works it marks public domain are returned.
// Record the printed credit in brand.json → imagery.sources. Never use an image whose rights you cannot name.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { args, die, esc, screenshot } from "./lib.mjs";

const a = args();
const [cmd, q] = a._;
const UA = { "AIC-User-Agent": "brand-skill (open-access artwork lookup)" };
const img = (id, w = 1686) => `https://www.artic.edu/iiif/2/${id}/full/${w},/0/default.jpg`;
const get = async (url) => { const r = await fetch(url, { headers: UA }).catch((e) => die(`no network: ${e.message}`)); if (!r.ok) die(`the collection answered ${r.status} for ${url}`); return r; };

if (cmd === "search") {
  if (!q) die('usage: node art.mjs search "<words>"');
  const limit = Math.min(40, Number(a.limit || 12));
  const url = `https://api.artic.edu/api/v1/artworks/search?q=${encodeURIComponent(q)}&limit=${limit}&fields=id,title,artist_title,date_display,image_id,is_public_domain,classification_title&query[term][is_public_domain]=true`;
  const data = (await (await get(url)).json()).data.filter((d) => d.image_id && d.is_public_domain);
  if (!data.length) die(`nothing in the public domain for "${q}". Try plainer words (a subject, a place, a material).`, 1);
  for (const d of data) console.log(`${d.id}\t${d.title}\t${d.artist_title || "unknown"}\t${d.date_display || ""}\t${d.classification_title || ""}`);
  if (a.sheet) {
    const tmp = mkdtempSync(join(tmpdir(), "brand-art-"));
    writeFileSync(join(tmp, "s.html"), `<!doctype html><meta charset="utf-8"><body style="margin:0;padding:16px;background:#222;color:#ddd;font:12px system-ui;display:grid;grid-template-columns:repeat(4,1fr);gap:12px;width:1368px">${data.map((d) => `<figure style="margin:0"><img src="${img(d.image_id, 400)}" style="width:100%;height:240px;object-fit:cover;display:block"><figcaption>${d.id} · ${esc(d.title)}</figcaption></figure>`).join("")}</body>`);
    screenshot(join(tmp, "s.html"), a.sheet, { width: 1400, scale: 1, budget: 15000 });
    rmSync(tmp, { recursive: true, force: true });
    console.error(`${a.sheet}  <- open it and choose by eye`);
  }
} else if (cmd === "get") {
  if (!q || !a.out) die("usage: node art.mjs get <id> --out <file.jpg>");
  const d = (await (await get(`https://api.artic.edu/api/v1/artworks/${q}?fields=id,title,artist_display,artist_title,date_display,image_id,is_public_domain,credit_line`)).json()).data;
  if (!d.is_public_domain || !d.image_id) die("this work is not marked public domain. Choose another.", 1);
  const r = await get(img(d.image_id));
  mkdirSync(dirname(a.out), { recursive: true });
  writeFileSync(a.out, Buffer.from(await r.arrayBuffer()));
  console.log(JSON.stringify({ file: a.out, title: d.title, artist: d.artist_title || d.artist_display || "unknown", date: d.date_display, credit: `${d.title}, ${d.artist_title || "unknown artist"}, ${d.date_display || "n.d."}. The Art Institute of Chicago, public domain (CC0).`, url: `https://www.artic.edu/artworks/${d.id}`, licence: "CC0" }, null, 1));
} else die('usage: node art.mjs search "<words>" [--sheet out.png]   |   node art.mjs get <id> --out <file.jpg>');
