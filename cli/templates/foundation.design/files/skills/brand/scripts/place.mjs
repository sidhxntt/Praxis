#!/usr/bin/env node
// construct-placeholder: temporary content, replace before release
// Fits a logo to a photographed surface, the way a retoucher does: the logo is skewed to the surface's angle,
// bent by the picture's own light and shadow (folds in cloth, boards, dents) and chipped where paint would wear.
// The result is one SVG the size of the tile, used as the mask of a .placed layer:
//   node place.mjs <brand-dir> --picture imagery/apron.png --logo logo/symbol.svg --at 283,354,150 --size 720x900 \
//        [--skew -4] [--rotate 1.5] [--squeeze 0.94] [--fold 16] [--wear 0.25] [--out logo/placed/apron.svg]
//   --at x,y,width   where the logo sits in the tile, before bending
//   --skew           degrees the surface leans (vertical shear: positive drops the right side); --rotate degrees
//   --squeeze        horizontal foreshortening of a surface seen at an angle (1 = flat to the camera)
//   --fold           how far, in px, the picture's shading pushes the logo (cloth 12-22, wood and metal 4-8, 0 = off)
//   --wear           0-1, how much of the paint is chipped away
// In the tile:  mask:url(../logo/placed/apron.svg) 0 0/100% 100% no-repeat  (and the same with -webkit-mask)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, extname, join } from "node:path";
import { args, die } from "./lib.mjs";

const a = args(process.argv.slice(2));
const dir = a._[0];
if (!dir || !a.picture || !a.logo || !a.at) die("usage: place.mjs <brand-dir> --picture imagery/x.png --logo logo/mono.svg --at x,y,width [--size 1600x900] [--skew deg] [--rotate deg] [--squeeze 1] [--fold 12] [--wear 0.2] [--out logo/placed/x.svg]");
const [W, H] = String(a.size || "1600x900").split("x").map(Number);
const [x, y, w] = String(a.at).split(",").map(Number);
const pic = join(dir, a.picture), logo = join(dir, a.logo);
for (const f of [pic, logo]) if (!existsSync(f)) die(`${f} does not exist`);
const svg = readFileSync(logo, "utf8");
const vb = svg.match(/viewBox\s*=\s*["']\s*([-\d.eE]+)[\s,]+([-\d.eE]+)[\s,]+([-\d.eE]+)[\s,]+([-\d.eE]+)/);
if (!vb) die(`${logo} has no viewBox`);
const h = (w * Number(vb[4])) / Number(vb[3]);
const skew = Number(a.skew || 0), rot = Number(a.rotate || 0), squeeze = Number(a.squeeze || 1);
const fold = Number(a.fold ?? 12), wear = Math.max(0, Math.min(1, Number(a.wear ?? 0.2)));
const mime = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp" }[extname(pic).toLowerCase()] || "image/png";
const picUri = `data:${mime};base64,${readFileSync(pic).toString("base64")}`;
const logoUri = `data:image/svg+xml;base64,${Buffer.from(svg.replace(/currentColor/g, "#000")).toString("base64")}`;
const cx = x + w / 2, cy = y + h / 2;
// Chips: coarse noise cut to a hard edge; `wear` moves the cut. Scratches run with the surface, so the noise is stretched.
const cut = (0.78 - wear * 0.4).toFixed(3);
const out = join(dir, a.out || `logo/placed/${a.picture.split("/").pop().replace(/\.\w+$/, "")}.svg`);
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
<filter id="f" x="0" y="0" width="${W}" height="${H}" filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" color-interpolation-filters="sRGB">
  <feImage href="${picUri}" xlink:href="${picUri}" x="0" y="0" width="${W}" height="${H}" preserveAspectRatio="xMidYMid slice" result="p"/>
  <feColorMatrix in="p" type="matrix" values="0.3 0.6 0.1 0 0  0 0 0 0 0.5  0 0 0 0 0  0 0 0 1 0" result="lx"/>
  <feGaussianBlur in="lx" stdDeviation="${fold > 10 ? 5 : 2.5}" result="lb"/>
  <feDisplacementMap in="SourceGraphic" in2="lb" scale="${fold}" xChannelSelector="R" yChannelSelector="G" result="bent"/>
  <feTurbulence type="fractalNoise" baseFrequency="0.045 0.11" numOctaves="3" seed="7" result="n"/>
  <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  40 0 0 0 ${(-40 * Number(cut)).toFixed(2)}" result="chips"/>
  <feComposite in="bent" in2="chips" operator="${wear > 0 ? "out" : "over"}" result="worn"/>
  <feGaussianBlur in="worn" stdDeviation="0.35"/>
</filter>
<g filter="url(#f)"><g transform="translate(${cx} ${cy}) rotate(${rot}) skewY(${skew}) scale(${squeeze} 1) translate(${-cx} ${-cy})">
  <image href="${logoUri}" xlink:href="${logoUri}" x="${x}" y="${y}" width="${w}" height="${h.toFixed(2)}"/>
</g></g></svg>
`);
console.log(`${out}: ${a.logo} at ${x},${y} width ${w}, skew ${skew}, fold ${fold}, wear ${wear}. Use it as the mask of a .placed layer (0 0/100% 100%), render the tile and look.`);
