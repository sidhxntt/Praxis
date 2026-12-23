#!/usr/bin/env node
// construct-placeholder: temporary content, replace before release
// Measures the finished tiles and pictures, pixel by pixel, so depth, grain, colour and the symbol's shape are
// numbers and not opinions.
//   node analyse.mjs <brand-dir>      writes check/analysis.json and check/analysis.md, prints the table
//
// For every tile on the board and every picture in imagery/:
//   flat     share of the tile covered by its four most common colours. Flat vector on flat colour is 0.9 and up;
//            a tile with light, grain or a picture is far lower.
//   grain    the median difference between a pixel and its neighbours, in luminance steps of 255. 0 is none
//            (digital, smooth), 0.6 to 3 is film grain, above 5 is noise.
//   light    how far the luminance moves across the tile once detail is blurred away (5th to 95th percentile of
//            a 16 x 9 grid). Under 10 the tile is evenly lit: nothing falls across it.
//   palette  for pictures: the share of coloured pixels whose hue is one of the palette's hues.
// For the symbol as a lit object (imagery/symbol3d.png):
//   shape    how much of its silhouette agrees with logo symbol (intersection over union, both fitted to their
//            own box). 1 is identical. Under 0.6 it is another shape.
// And across the board: neighbours that share a ground.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { args, die, dumpDom, oklch, readJson } from "./lib.mjs";

const a = args();
const dir = a._[0];
if (!dir || !existsSync(join(dir, "brand.json"))) die("usage: node analyse.mjs <brand-dir>");
const b = readJson(join(dir, "brand.json"));
const pngOf = (x) => (/\.html?$/i.test(x.file || "") ? x.png || x.file.replace(/\.html?$/i, ".png") : x.file);
const items = [];
const push = (key, kind, rel) => { if (rel && existsSync(join(dir, rel)) && /\.png$/i.test(rel) && !items.some((i) => i.rel === rel)) items.push({ key, kind, rel }); };
for (const k of ["lockup", "symbol", "symbol3d", "silhouette", "crop", "palette", "gradients", "type"]) push(k, "made", `board/${k}.png`);
(b.visuals || []).forEach((x, i) => push(`visual${i}`, "tile", pngOf(x)));
(b.applications || []).forEach((x, i) => push(`app${i}`, "tile", pngOf(x)));
for (const g of b.imagery?.generated || []) push(g.id, "picture", g.file);
if (!items.length) die("nothing to measure yet. Run guide.mjs first.");
const data = (rel) => `data:image/png;base64,${readFileSync(join(dir, rel)).toString("base64")}`;
const symFile = b.logo?.files?.symbol || b.logo?.files?.favicon;
const sym = symFile && existsSync(join(dir, symFile)) ? `data:image/svg+xml;base64,${Buffer.from(readFileSync(join(dir, symFile), "utf8").replace(/currentColor/g, "#000")).toString("base64")}` : "";
const s3 = existsSync(join(dir, "imagery", "symbol3d.png")) ? data("imagery/symbol3d.png") : "";
const hues = (b.colour?.palette || []).map((c) => oklch(c.hex)).filter((o) => o.C > 0.04).map((o) => o.h);

const tmp = mkdtempSync(join(tmpdir(), "brand-an-"));
const page = join(tmp, "a.html");
writeFileSync(page, `<!doctype html><meta charset="utf-8"><pre id="out"></pre><script>
const items=${JSON.stringify(items.map((i) => ({ key: i.key, kind: i.kind, src: data(i.rel) })))};const hues=${JSON.stringify(hues)};const sym=${JSON.stringify(sym)};const s3=${JSON.stringify(s3)};
const load=(src)=>new Promise((ok,no)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=()=>no(new Error("image did not load"));i.src=src;});
const px=(img,w,h)=>{const c=document.createElement("canvas");c.width=w;c.height=h;const x=c.getContext("2d",{willReadFrequently:true});x.drawImage(img,0,0,w,h);return x.getImageData(0,0,w,h).data;};
const lum=(d,i)=>0.2126*d[i]+0.7152*d[i+1]+0.0722*d[i+2];
function hueOf(r,g,b){const f=(c)=>((c/=255)<=0.04045?c/12.92:((c+0.055)/1.055)**2.4);r=f(r);g=f(g);b=f(b);const l=Math.cbrt(0.4122214708*r+0.5363325363*g+0.0514459929*b),m=Math.cbrt(0.2119034982*r+0.6806995451*g+0.1073969566*b),s=Math.cbrt(0.0883024619*r+0.2817188376*g+0.6299787005*b);const A=1.9779984951*l-2.428592205*m+0.4505937099*s,B=0.0259040371*l+0.7827717662*m-0.808675766*s;return{C:Math.hypot(A,B),h:(Math.atan2(B,A)*180/Math.PI+360)%360};}
function measure(img){
  const W=400,H=Math.round(400*img.naturalHeight/img.naturalWidth),d=px(img,W,H),n=W*H;
  const count=new Map();let r=0,g=0,bl=0;for(let i=0;i<n;i++){const k=(d[i*4]>>3)<<10|(d[i*4+1]>>3)<<5|(d[i*4+2]>>3);count.set(k,(count.get(k)||0)+1);r+=d[i*4];g+=d[i*4+1];bl+=d[i*4+2];}
  const flat=[...count.values()].sort((x,y)=>y-x).slice(0,4).reduce((x,y)=>x+y,0)/n;
  // grain at full size, on a centre patch
  const fw=Math.min(img.naturalWidth,800),fh=Math.min(img.naturalHeight,450);const c=document.createElement("canvas");c.width=fw;c.height=fh;const x=c.getContext("2d");x.drawImage(img,(img.naturalWidth-fw)/2,(img.naturalHeight-fh)/2,fw,fh,0,0,fw,fh);const f=x.getImageData(0,0,fw,fh).data;const hf=[];
  for(let y=1;y<fh-1;y+=2)for(let xx=1;xx<fw-1;xx+=2){const i=(y*fw+xx)*4;hf.push(Math.abs(lum(f,i)-(lum(f,i-4)+lum(f,i+4)+lum(f,i-fw*4)+lum(f,i+fw*4))/4));}
  hf.sort((p,q)=>p-q);const grain=hf[hf.length>>1];
  const gd=px(img,16,9),ls=[];for(let i=0;i<144;i++)ls.push(lum(gd,i*4));ls.sort((p,q)=>p-q);const light=ls[136]-ls[7];
  let col=0,inPal=0;for(let i=0;i<n;i+=3){const o=hueOf(d[i*4],d[i*4+1],d[i*4+2]);if(o.C<0.05)continue;col++;if(hues.some((h)=>{const dd=Math.abs(h-o.h)%360;return Math.min(dd,360-dd)<=32;}))inPal++;}
  return{flat:+flat.toFixed(3),grain:+grain.toFixed(2),light:+light.toFixed(1),palette:col>n/3/25?+(inPal/col).toFixed(3):null,mean:[Math.round(r/n),Math.round(g/n),Math.round(bl/n)]};
}
// silhouette: pixels that differ from the corners' colour, cut to their box, both scaled to 96 x 96
function mask(img,fromAlpha){const W=320,H=Math.max(1,Math.round(320*(img.naturalHeight||img.height)/(img.naturalWidth||img.width))),c=document.createElement("canvas");c.width=W;c.height=H;const x=c.getContext("2d");if(fromAlpha){x.clearRect(0,0,W,H);}x.drawImage(img,0,0,W,H);const d=x.getImageData(0,0,W,H).data;
  const cs=[0,W-1,(H-1)*W,(H-1)*W+W-1].map((i)=>[d[i*4],d[i*4+1],d[i*4+2]]);const bg=[0,1,2].map((k)=>cs.map((q)=>q[k]).sort((p,q)=>p-q)[1]);
  const diff=new Float32Array(W*H);let mx=0;for(let i=0;i<W*H;i++){diff[i]=fromAlpha?d[i*4+3]:Math.abs(d[i*4]-bg[0])+Math.abs(d[i*4+1]-bg[1])+Math.abs(d[i*4+2]-bg[2]);if(diff[i]>mx)mx=diff[i];}
  const th=fromAlpha?110:Math.max(60,mx*0.42);let x0=W,y0=H,x1=0,y1=0;const m=new Uint8Array(W*H);for(let y=0;y<H;y++)for(let xx=0;xx<W;xx++){if(diff[y*W+xx]>th){m[y*W+xx]=1;if(xx<x0)x0=xx;if(xx>x1)x1=xx;if(y<y0)y0=y;if(y>y1)y1=y;}}
  if(x1<=x0||y1<=y0)return null;const S=96,o=new Uint8Array(S*S);for(let y=0;y<S;y++)for(let xx=0;xx<S;xx++){o[y*S+xx]=m[Math.min(H-1,Math.round(y0+(y+0.5)/S*(y1-y0)))*W+Math.min(W-1,Math.round(x0+(xx+0.5)/S*(x1-x0)))];}
  return{o,ratio:(x1-x0)/(y1-y0)};}
(async()=>{const out={tiles:[]};try{
  for(const it of items){const img=await load(it.src);out.tiles.push({key:it.key,kind:it.kind,...measure(img)});}
  if(sym&&s3){const A=mask(await load(sym),true),B=mask(await load(s3),false);if(A&&B){let inter=0,uni=0;for(let i=0;i<A.o.length;i++){if(A.o[i]&&B.o[i])inter++;if(A.o[i]||B.o[i])uni++;}out.shape={iou:+(inter/uni).toFixed(3),ratioSymbol:+A.ratio.toFixed(2),ratioObject:+B.ratio.toFixed(2)};}}
}catch(e){out.error=String(e.message||e);}
document.getElementById("out").textContent="AN="+JSON.stringify(out);})();
</script>`);
const dom = dumpDom(page, { budget: 30000 });
rmSync(tmp, { recursive: true, force: true });
const m = dom.match(/AN=(\{[\s\S]*?\})<\/pre>/);
if (!m) die("the measurement did not run.");
const res = JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, "&"));
if (res.error) die(`the measurement failed: ${res.error}`);
for (const t of res.tiles) t.file = items.find((i) => i.key === t.key).rel;

// verdicts
const notes = [];
for (const t of res.tiles) {
  t.verdict = [];
  const exempt = ["palette", "type", "gradients"].includes(t.key);
  if (!exempt && t.flat > 0.86 && t.grain < 0.3) t.verdict.push("flat");
  else if (!exempt && t.grain < 0.3 && t.kind !== "picture") t.verdict.push("no grain");
  if (t.grain > 6 && t.kind !== "picture") t.verdict.push("grain too strong");
  if (!exempt && t.kind !== "picture" && t.light < 10 && t.flat > 0.5) t.verdict.push("evenly lit");
  if (t.kind === "picture" && t.palette !== null && t.palette < 0.7) t.verdict.push("off palette");
}
// neighbours on the board that share a ground
const order = (b.board?.tiles || []).map((k) => res.tiles.find((t) => t.key === k)).filter(Boolean);
const colsN = b.board?.columns || (order.length >= 9 ? 3 : 2);
const near = (p, q) => Math.hypot(p.mean[0] - q.mean[0], p.mean[1] - q.mean[1], p.mean[2] - q.mean[2]) < 22;
for (let i = 0; i < order.length; i++) {
  if ((i + 1) % colsN && order[i + 1] && near(order[i], order[i + 1])) notes.push(`${order[i].key} and ${order[i + 1].key} sit side by side on almost the same ground.`);
  if (order[i + colsN] && near(order[i], order[i + colsN])) notes.push(`${order[i].key} and ${order[i + colsN].key} sit one above the other on almost the same ground.`);
}
res.notes = notes;
mkdirSync(join(dir, "check"), { recursive: true });
writeFileSync(join(dir, "check", "analysis.json"), JSON.stringify(res, null, 2));
const pad = (s, n) => String(s).padEnd(n);
const rows = res.tiles.map((t) => `${pad(t.key, 12)} ${pad(t.kind, 8)} ${pad(t.flat.toFixed(2), 6)} ${pad(t.grain.toFixed(2), 6)} ${pad(t.light.toFixed(0), 6)} ${pad(t.palette === null ? "-" : t.palette.toFixed(2), 8)} ${t.verdict.join(", ") || "ok"}`);
const table = [`${pad("tile", 12)} ${pad("kind", 8)} ${pad("flat", 6)} ${pad("grain", 6)} ${pad("light", 6)} ${pad("palette", 8)} verdict`, ...rows].join("\n");
const shape = res.shape ? `symbol as object: shape agreement ${res.shape.iou} (width to height ${res.shape.ratioSymbol} in the logo, ${res.shape.ratioObject} in the picture)` : "symbol as object: not measured (no imagery/symbol3d.png)";
writeFileSync(join(dir, "check", "analysis.md"), `# ${b.name}: measured\n\n\`\`\`\n${table}\n\`\`\`\n\n${shape}\n\n${notes.map((n) => `- ${n}`).join("\n")}\n\nflat: share of the four commonest colours (0.86+ with no grain is flat vector). grain: 0.6 to 3 is film grain. light: luminance travel across the tile, under 10 is evenly lit. palette: share of coloured pixels in the palette's hues.\n`);
console.log(`${table}\n\n${shape}${notes.length ? "\n" + notes.join("\n") : ""}\n\n${join(dir, "check", "analysis.md")}`);
