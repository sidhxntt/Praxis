#!/usr/bin/env node
// construct-placeholder: temporary content, replace before release
// The colour engine. One brand colour in, a whole system out, built in OKLCH so steps look even
// to the eye and every value exists in sRGB.
//   node colour.mjs "#ff5fcf" [--competitors "#0a65fc,#502edf"] [--preview <out.png>] [--json <out.json>]
//
// It gives you:  scale      11 steps of the brand hue (50 … 950), for tints, plates and UI states
//                ink/ground the darkest and lightest neutrals, tinted with the brand hue, with contrast
//                companions second-tier colours by rule (analogous, complement, split, triad), each tuned
//                           to sit beside the brand colour, each with a light and a deep partner
//                ramps      gradient recipes as ordered stops (for visual.mjs gradient), named by feel
//                against    distance from each competitor colour, so you see what is still free
// It proposes; you choose. Take the brand colour, ink, ground and two to four companions into brand.json.
import { writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { args, contrast, deltaE, die, hexToRgb, hueName, oklch, oklchToHex, screenshot } from "./lib.mjs";

const a = args();
const base = a._[0];
if (!base || !hexToRgb(base)) die('usage: node colour.mjs "#rrggbb" [--competitors "#..,#.."] [--preview out.png] [--json out.json]');
const hex = "#" + hexToRgb(base).map((v) => v.toString(16).padStart(2, "0")).join("");
const { L, C, h } = oklch(hex);
const H = (x) => ((x % 360) + 360) % 360;

// scale: lightness steps fixed, chroma follows a bell so the ends stay clean
const steps = [[50, 0.975], [100, 0.94], [200, 0.88], [300, 0.8], [400, 0.71], [500, 0.62], [600, 0.53], [700, 0.44], [800, 0.35], [900, 0.27], [950, 0.19]];
const scale = steps.map(([name, l]) => ({ step: name, hex: oklchToHex(l, C * (0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, Math.max(0, (l - 0.08) / 0.92)))), h) }));
const nearest = scale.reduce((m, s) => (Math.abs(oklch(s.hex).L - L) < Math.abs(oklch(m.hex).L - L) ? s : m));
nearest.hex = hex; nearest.brand = true;

const ink = oklchToHex(0.17, Math.min(0.035, C * 0.25), h);
const ground = oklchToHex(0.972, Math.min(0.012, C * 0.08), h);
const groundWarm = oklchToHex(0.955, 0.02, H(h + (h > 90 && h < 270 ? -40 : 40)));
const text = (bg) => (contrast(ink, bg) >= contrast(ground, bg) ? ink : ground);

const tune = (hue, l = L, c = C) => oklchToHex(l, c, H(hue));
const comp = (name, hue, why) => {
  const main = tune(hue, Math.min(0.82, Math.max(0.5, L)), Math.max(0.11, C * 0.9));
  return { name, hue: hueName(main), hex: main, light: tune(hue, 0.9, 0.07), deep: tune(hue, 0.32, 0.09), text: text(main), why };
};
const companions = [
  comp("analogous-a", h + 35, "next to the brand colour on the wheel: calm, reads as one family"),
  comp("analogous-b", h - 35, "the other neighbour"),
  comp("complement", h + 180, "opposite: the strongest contrast, use small"),
  comp("split-a", h + 150, "near-opposite, softer than the complement"),
  comp("split-b", h + 210, "the other near-opposite"),
  comp("triad-a", h + 120, "a third of the wheel away: lively, three equal voices"),
  comp("triad-b", h + 240, "the other third"),
];
const ramps = [
  { name: "dusk", feel: "brand colour falling into its deep neighbour", stops: [tune(h + 40, 0.9, 0.09), hex, tune(h - 30, 0.4, C * 0.9), tune(h - 50, 0.2, 0.06)] },
  { name: "dawn", feel: "light warm top, brand colour, soft opposite at the foot", stops: [tune(h + 60, 0.93, 0.08), tune(h + 25, 0.8, C * 0.8), hex, tune(h + 180, 0.78, 0.1)] },
  { name: "heat", feel: "three neighbours at full strength, no dark", stops: [tune(h - 45, 0.72, Math.max(C, 0.16)), hex, tune(h + 45, 0.82, Math.max(C, 0.15)), tune(h + 80, 0.92, 0.1)] },
  { name: "deep", feel: "almost black with the brand colour glowing through", stops: [ink, tune(h, 0.3, C * 0.7), hex, tune(h + 30, 0.86, 0.1)] },
  { name: "prism", feel: "brand colour between two distant hues, for iridescent surfaces", stops: [tune(h - 110, 0.75, 0.13), tune(h - 40, 0.7, 0.16), hex, tune(h + 70, 0.85, 0.13), tune(h + 140, 0.8, 0.11)] },
  { name: "mist", feel: "ground colour with a breath of the brand: for quiet backgrounds", stops: [ground, tune(h, 0.92, 0.05), tune(h + 30, 0.88, 0.07), ground] },
];
const competitors = String(a.competitors || "").split(",").map((x) => x.trim()).filter((x) => hexToRgb(x));
const against = competitors.map((c) => ({ colour: c, hue: hueName(c), distance: Math.round(deltaE(hex, c) * 10) / 10 })).sort((x, y) => x.distance - y.distance);
// hues nobody in the list uses (30-degree sectors with no competitor within 30 degrees)
const taken = competitors.filter((c) => oklch(c).C > 0.04).map((c) => oklch(c).h);
const free = [];
for (let deg = 0; deg < 360; deg += 30) if (!taken.some((t) => Math.min(Math.abs(t - deg), 360 - Math.abs(t - deg)) < 30)) free.push({ hue: deg, name: hueName(tune(deg, 0.65, 0.17)), example: tune(deg, 0.65, 0.17) });

const result = {
  brand: { hex, hue: hueName(hex), oklch: { L: +L.toFixed(3), C: +C.toFixed(3), h: +h.toFixed(1) }, text: text(hex), contrastWithInk: +contrast(ink, hex).toFixed(2), contrastWithGround: +contrast(ground, hex).toFixed(2) },
  ink, ground, groundWarm, scale, companions, ramps,
  against: against.length ? against : undefined,
  freeHues: competitors.length ? free : undefined,
  note: "Distance under 8 is the same colour to a customer, under 16 is too close. Pick companions that have a job; four colours with shares beat eight without.",
};
if (a.json) writeFileSync(a.json, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 1));

if (a.preview) {
  const tmp = mkdtempSync(join(tmpdir(), "brand-col-"));
  const sw = (c, label, wide) => `<div style="background:${c};color:${text(c)};flex:${wide || 1};padding:10px;min-height:92px;display:flex;flex-direction:column;justify-content:flex-end;font:11px ui-monospace,monospace"><b>${label}</b>${c}</div>`;
  writeFileSync(join(tmp, "p.html"), `<!doctype html><meta charset="utf-8"><body style="margin:0;padding:28px;background:#2b2b2b;color:#ddd;font:12px system-ui;width:1344px">
<div style="display:flex">${sw(hex, "brand", 3)}${sw(ink, "ink")}${sw(ground, "ground")}${sw(groundWarm, "ground warm")}</div>
<p>scale</p><div style="display:flex">${scale.map((s) => sw(s.hex, s.step + (s.brand ? " ●" : ""))).join("")}</div>
<p>companions (main / light / deep)</p><div style="display:grid;grid-template-columns:repeat(7,1fr);gap:6px">${companions.map((c) => `<div>${sw(c.hex, c.name)}<div style="display:flex">${sw(c.light, "")}${sw(c.deep, "")}</div></div>`).join("")}</div>
<p>ramps</p><div style="display:grid;grid-template-columns:repeat(6,1fr);gap:6px">${ramps.map((r) => `<div><div style="height:150px;background:linear-gradient(180deg in oklab,${r.stops.join(",")})"></div>${r.name}</div>`).join("")}</div>
${competitors.length ? `<p>against the competitors, and hues nobody uses</p><div style="display:flex">${competitors.map((c) => sw(c, "theirs")).join("")}${sw(hex, "yours", 2)}${free.map((f) => sw(f.example, "free " + f.name)).join("")}</div>` : ""}</body>`);
  screenshot(join(tmp, "p.html"), a.preview, { width: 1400, scale: 1 });
  rmSync(tmp, { recursive: true, force: true });
  console.error(`${a.preview}  <- open it and look`);
}
