/**
 * SCAN · landing page for a palm-sized gemstone scanner.
 *
 * As the visitor scrolls, a ring of green plasma grows out of the scanner and
 * stones rise into it (a film of 58 frames); a band of the same glass then
 * scans the page itself, leaving About as an X-ray that gives way to the
 * read-out in Features; three kits share one lit stone.
 *
 * render() is its whole markup as HTML (pure; it runs on the server), mount()
 * starts the film and the events on it, and the wrappers beside this file do
 * nothing else.
 */
import { EARLY_MOTION, escapeHtml, openStage, resetCss } from "./template-kit";
export const DEFAULTS = {
    brand: "gem scan pro",
    cta: "shop",
    href: "#contact",
    media: "/templates-media/scan",
};
const CSS = `
@font-face{font-family:"Archivo";font-style:normal;font-weight:100 900;font-stretch:62% 125%;font-display:swap;src:url("/fonts/archivo/archivo-latin-ext-wdth-normal.woff2") format("woff2");unicode-range:U+D,U+20,U+A0,U+100-130,U+132-151,U+154-17F,U+18F,U+192,U+19D,U+1A0-1A1,U+1AF-1B0,U+1C4-1DC,U+1E6-1E7,U+1EA-1EB,U+1FA-21B,U+22A-22D,U+230-233,U+237,U+259,U+272,U+2B9-2BA,U+2BC,U+2C7,U+2C9,U+2DD,U+300-301,U+303-304,U+308-309,U+323,U+1E24-1E25,U+1E62-1E63,U+1E6C-1E6D,U+1E80-1E85,U+1E9E,U+1EF2-1EF9,U+2020,U+20A1,U+20A3-20A4,U+20A6-20A7,U+20A9,U+20AB,U+20AD,U+20B1-20B2,U+20B5,U+20B9-20BA,U+20BC-20BD,U+2113}
@font-face{font-family:"Archivo";font-style:normal;font-weight:100 900;font-stretch:62% 125%;font-display:swap;src:url("/fonts/archivo/archivo-latin-wdth-normal.woff2") format("woff2");unicode-range:U+D,U+20-7E,U+A0-FF,U+131,U+152-153,U+1D5-1D8,U+1DB-1DC,U+1FA-1FB,U+22A-22D,U+2BC,U+2C6,U+2DA,U+2DC,U+300-304,U+308-30A,U+323,U+1EA0-1EA1,U+1EA4-1EAD,U+1EB8-1EB9,U+1EBE-1EC7,U+1ECC-1ECD,U+1ED0-1ED9,U+2009,U+2013-2014,U+2018-201A,U+201C-201E,U+2022,U+2026,U+2032-2033,U+2039-203A,U+2044,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF}
@keyframes scan-slide-in { from { transform: translateX(1.5em); } }
@keyframes scan-turn { from { transform: perspective(4em) rotateY(-200deg); opacity: 0; } 30% { opacity: 1; } to { transform: perspective(4em) rotateY(0deg); } }
@keyframes scan-lift { from { opacity: 0; transform: translateY(18px); } }
@keyframes scan-drop { from { opacity: 0; transform: translateY(-40px); } }
[data-template="scan"] {
  & {
    --green: #a3c295; --teal: #9cc2ba; --ink: #14271a; --soft: #2b4431; --night: #0f1511; --body: #1b2320; --lime: #b7dc4a; --glow: #ecffb0; --mist: #c3d2bd;
    --arrive: cubic-bezier(.16, 1, .3, 1); --cross: cubic-bezier(.65, 0, .35, 1);
    --u: calc(100cqw / 1600);
    --gutter: clamp(20px, 3.125vw, 64px);
  }
  * { box-sizing: border-box; margin: 0; }
  & { -webkit-text-size-adjust: 100%; }
  & { background: var(--night); color: var(--ink); font-family: "Archivo", ui-sans-serif, system-ui, sans-serif; font-stretch: 112%; font-size: 17px; font-weight: 500; line-height: 1.42; -webkit-font-smoothing: antialiased; overflow-x: clip; }
  a { color: inherit; } img, svg { display: block; } button { font: inherit; color: inherit; background: none; border: 0; padding: 0; cursor: pointer; }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  .num { font-variant-numeric: tabular-nums; }
  /* The live stand-in for the pack's wide face: Archivo at full width. */
  .wide { font-stretch: 125%; font-weight: 800; letter-spacing: -.035em; line-height: .94; }
  p { text-wrap: pretty; } .lede { text-wrap: balance; }
  h2 { font-size: clamp(36px, 5vw, 86px); text-wrap: balance; }
  :focus-visible { outline: 3px solid currentColor; outline-offset: 4px; }
  main [tabindex="-1"]:focus { outline: none; }

  /* ---------- Navbar: the artboard's header. Its column of links lies down into a row once the hero has passed ---------- */
  .bar { position: fixed; z-index: 40; inset: 0 0 auto; height: 0; container-type: inline-size; color: #fff; --lift: 11px; --rowh: max(23 * var(--u), 21px); transition: color .35s; }
  .bar .pane { position: absolute; inset: 0 0 auto; height: 62px; background: rgb(181 207 172 / .86); -webkit-backdrop-filter: blur(18px); backdrop-filter: blur(18px); opacity: 0; translate: 0 -100%; transition: opacity .35s, translate .5s var(--arrive), background-color .35s; }
  .bar .logo { position: absolute; left: calc(50 * var(--u)); top: calc(50 * var(--u)); width: calc(412 * var(--u)); transform-origin: 0 0; transition: transform .6s var(--arrive); }
  .bar .logo svg { width: 100%; height: auto; overflow: visible; fill: currentColor; }
  /* Another brand's name is set in the drawn logo's box, over the same underline. */
  .bar .logo { --l: var(--u); text-decoration: none; } .bar .logo b { display: none; height: calc(53 * var(--l)); border-bottom: calc(6 * var(--l)) solid; font-size: calc(min(46, 580 / var(--len)) * var(--l)); line-height: calc(42 * var(--l)); white-space: nowrap; }
  .bar .logo.named svg { display: none; } .bar .logo.named b { display: block; }
  .menu { position: absolute; left: calc(50 * var(--u)); top: calc(135 * var(--u)); font-size: clamp(12px, calc(14 * var(--u)), 17px); font-stretch: 114%; font-weight: 750; letter-spacing: -.03em; word-spacing: .12em; line-height: 1; text-transform: uppercase; }
  .menu > * { position: absolute; left: 0; top: calc(var(--n) * var(--rowh)); padding: 5px 0; margin-top: -6px; white-space: nowrap; text-decoration: none; transition: transform .6s var(--arrive), opacity .3s; }
  .menu .word { left: calc(177 * var(--u)); }
  .menu a[aria-current] { text-decoration: none; }
  .menu .mark { left: 0; top: 0; margin: 0; padding: 0; height: 4px; width: 100px; background: currentColor; transform-origin: 0 0; opacity: 0; }
  .shop { position: absolute; right: calc(50 * var(--u)); top: calc(50 * var(--u)); width: max(204 * var(--u), 124px); height: max(47 * var(--u), 38px); display: grid; place-items: center; border: 1px solid currentColor; font-size: clamp(12px, calc(14 * var(--u)), 17px); font-stretch: 114%; font-weight: 750; letter-spacing: -.03em; word-spacing: .12em; text-transform: uppercase; text-decoration: none; transition: transform .6s var(--arrive), background-color .2s, color .2s; }
  .shop:hover { background: #fff; color: var(--ink); }
  &.past .bar { color: var(--ink); } &.night .bar { color: var(--glow); }
  &.past .bar .pane { opacity: 1; translate: none; } &.night .bar .pane { background: rgb(19 26 22 / .86); }
  &.past .bar .logo { transform: translateY(calc(17px - 50 * var(--u))) scale(var(--small, .5)); }
  &.past .menu a { transform: translate(var(--rx, 0px), var(--ry, 0px)); }
  &.past .menu a::after { content: ""; position: absolute; inset: -14px -10px; }
  &.past .menu .home, &.past .menu .word { opacity: 0; visibility: hidden; }
  &.past .shop { transform: translateY(calc(12px - 50 * var(--u))); height: 38px; }

  /* The fixed parts leave with the page, when the site shows something else. */
  &.away .bar { visibility: hidden; } &.away .cross { display: none; }

  /* ---------- Hero: the artboard, 1600 x 1000 ---------- */
  .hero { container-type: inline-size; }
  .stage { position: relative; width: 100cqw; height: calc(1000 * var(--u)); overflow: hidden; isolation: isolate; color: #fff; background: linear-gradient(122deg, var(--green) 20.7%, var(--teal) 77.4%); }
  .abs { position: absolute; }
  .dev { left: calc(260 * var(--u)); top: calc(40 * var(--u)); width: calc(1080 * var(--u)); aspect-ratio: 1080 / 905; }
  .dev > * { position: absolute; inset: 0; width: 100%; height: 100%; }
  .dev .off, .dev canvas { opacity: 0; }
  .claim-s { left: calc(1090 * var(--u)); top: calc(53 * var(--u)); width: calc(290 * var(--u)); font-stretch: 125%; font-weight: 700; font-size: max(24 * var(--u), 13px); letter-spacing: -.028em; line-height: 1; }
  .claim-s svg { width: calc(86 * var(--u)); height: auto; fill: currentColor; margin-bottom: calc(29 * var(--u)); }
  .giant { left: 0; top: calc(710 * var(--u)); font-size: calc(200 * var(--u)); height: .8em; line-height: 0; white-space: nowrap; }
  .giant .w { position: relative; display: inline-block; vertical-align: top; height: .8em; width: calc(var(--w) * 1em); margin-right: .3em; }
  .giant i { position: absolute; top: -.02em; left: calc(var(--x) * 1em); width: calc(var(--w) * 1em); height: .84em; }
  .giant svg { width: 100%; height: 100%; overflow: visible; fill: #fff; }
  .down { left: calc(1090 * var(--u)); top: calc(910 * var(--u)); width: calc(346 * var(--u)); }
  .down svg { width: 100%; height: auto; overflow: visible; fill: currentColor; }
  .down::before { content: ""; position: absolute; inset: calc(-16 * var(--u)) calc(-16 * var(--u)); min-height: 44px; }
  .down::after { content: ""; position: absolute; left: 0; right: 0; bottom: calc(-9 * var(--u)); height: calc(6 * var(--u)); background: currentColor; scale: 0 1; transform-origin: 0 0; transition: scale .4s var(--arrive); }
  .down:hover::after { scale: 1 1; }
  /* Still page: the sentence is set on two lines, so all of it can be read. */
  &:not(.fx) .giant { left: calc(50 * var(--u)); width: calc(1500 * var(--u)); top: calc(560 * var(--u)); white-space: normal; height: auto; font-size: calc(178 * var(--u)); line-height: 0; }
  &:not(.fx) .giant .w { margin-bottom: .1em; } &:not(.fx) .giant .w:last-child { margin-right: 0; }

  /* ---------- About: the device laid on its side, with its parts named ---------- */
  .about { position: relative; min-height: 100svh; overflow: hidden; isolation: isolate; background: linear-gradient(122deg, #c6d9b9 12%, #b6d3c0 55%, #aed0c9 92%); color: var(--ink); }
  .about .in { position: relative; min-height: 100svh; --rw: min(72vw, 114svh, 1500px); }
  .about h2 { position: absolute; left: var(--gutter); top: max(94px, 11svh); max-width: 14.5em; }
  .rig { position: absolute; width: var(--rw); aspect-ratio: 1889 / 1005; right: calc(var(--rw) * -.07); top: calc(50svh + 26px - var(--rw) * .21); }
  .rig img { width: 100%; height: 100%; }
  .rig .shade { position: absolute; left: 3%; right: 0; bottom: -7%; height: 26%; border-radius: 50%; background: radial-gradient(closest-side, rgb(20 45 26 / .5), rgb(20 45 26 / 0)); z-index: -1; }
  .wire { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; fill: none; stroke: currentColor; stroke-width: 1.5; }
  .wire path { vector-effect: non-scaling-stroke; }
  .pin-b { position: absolute; left: calc(var(--x) * 100%); top: calc(var(--y) * 100%); width: 44px; height: 44px; margin: -22px 0 0 -22px; }
  .pin-b .gemdot { position: absolute; width: 30px; height: 30px; left: 7px; top: 7px; fill: rgb(255 255 255 / .92); stroke: var(--ink); stroke-width: 1.6; transition: scale .4s var(--arrive); }
  .pin-b .gemdot .core { fill: var(--ink); stroke: none; scale: .45; transform-origin: 50% 50%; transform-box: fill-box; transition: scale .4s var(--arrive); }
  .pin-b[aria-pressed="true"] .gemdot { scale: 1.3; } .pin-b[aria-pressed="true"] .core { scale: 1; fill: #5b8a12; }
  .pin-b .tag { position: absolute; left: calc(22px + var(--tx)); top: calc(22px + var(--ty)); padding: 10px 12px; white-space: nowrap; font-stretch: 125%; font-weight: 800; font-size: clamp(16px, 1.5vw, 24px); letter-spacing: -.03em; line-height: 1; }
  .pin-b .tag::after { content: ""; position: absolute; left: 12px; right: 12px; bottom: 4px; height: 3px; background: currentColor; scale: 0 1; transform-origin: 0 0; transition: scale .4s var(--arrive); }
  .pin-b[aria-pressed="true"] .tag::after, .pin-b:hover .tag::after { scale: 1 1; }
  .parts { position: absolute; left: var(--gutter); top: calc(50svh + 6px); width: min(24vw, 340px); list-style: none; padding: 0; display: grid; }
  .part { font-size: clamp(16px, 1.2vw, 19px); color: var(--soft); }
  .part b { display: block; margin-bottom: 14px; font-size: clamp(24px, 2.2vw, 36px); color: var(--ink); }
  &:is(.fx, [data-ready]) .part { grid-area: 1 / 1; opacity: 0; visibility: hidden; transition: opacity .15s, visibility 0s .15s; } &:is(.fx, [data-ready]) .part.on { opacity: 1; visibility: visible; transition: opacity .4s .12s; }
  &:not(.fx, [data-ready]) .parts { gap: 18px; top: 34svh; }

  /* ---------- Features: the scanner's own read-out ---------- */
  .features { position: relative; min-height: 100svh; overflow: hidden; background: radial-gradient(60% 70% at 78% 46%, #2a3a24 0%, rgb(42 58 36 / 0) 100%), linear-gradient(180deg, var(--night), #161e1a 60%, #101612); color: #eef5e6; display: grid; grid-template-columns: minmax(0, 1fr) clamp(340px, 33vw, 500px); column-gap: clamp(36px, 7vw, 120px); align-items: center; padding: 96px clamp(20px, 7vw, 140px) 56px var(--gutter); }
  .features .lede { margin-top: 20px; max-width: 31em; color: var(--mist); }
  .facts { margin-top: clamp(22px, 4.4svh, 48px); }
  .fact { position: relative; display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr); column-gap: 28px; align-items: end; padding: clamp(16px, 2.5svh, 26px) 0; }
  .fact::before { content: ""; position: absolute; left: 0; right: 0; top: 0; height: 2px; background: rgb(205 230 160 / .28); }
  .fact::after { content: ""; position: absolute; left: 0; width: 25%; top: 0; height: 4px; background: var(--lime); }
  .fact h3 { font-size: 16px; font-weight: 700; font-stretch: 125%; letter-spacing: -.02em; color: var(--lime); line-height: 1; }
  .fact .val { margin-top: 10px; font-size: clamp(30px, 4vw, 66px); color: #fff; white-space: nowrap; }
  .fact .why { font-size: 16px; line-height: 1.38; color: var(--mist); }
  .slab { position: relative; width: 100%; height: min(80svh, 760px); min-height: 560px; border-radius: 150px; background: linear-gradient(155deg, #d3d8d1 0%, #a9b2aa 14%, #4b5651 38%, #1d2623 66%, #0e1312 100%); box-shadow: -13px 5px 0 -2px #a9cb52, -15px 6px 0 -1px #5d7a1c, 0 60px 90px -30px #000; }
  .collar { position: absolute; inset: 22px; border-radius: 128px; background: linear-gradient(160deg, #d6ea8d 0%, #a9cc3b 24%, #7ea31d 60%, #c0dc6a 100%); box-shadow: inset 0 2px 3px rgb(255 255 255 / .7), 0 14px 30px -12px #000; }
  .screen { position: absolute; inset: 15px; border-radius: 113px; overflow: hidden; background: #0c110e; display: flex; flex-direction: column; box-shadow: inset 0 0 0 2px #35470d, inset 0 16px 34px #000; }
  .well { position: relative; flex: 0 0 46%; background: repeating-radial-gradient(circle at 50% 54%, #26351a 0 2px, #0f1610 3px 9px); }
  .well::before { content: ""; position: absolute; inset: 0; background: radial-gradient(circle at 50% 54%, rgb(214 255 110 / .55) 0, rgb(170 220 60 / .18) 32%, transparent 58%), linear-gradient(180deg, transparent 58%, #0c110e 98%); }
  .well img { position: absolute; left: 50%; top: 54%; height: 62%; width: auto; translate: -50% -50%; }
  .beam { position: absolute; left: 0; right: 0; top: 0; height: 100%; opacity: 0; background: linear-gradient(180deg, transparent 72%, rgb(214 255 120 / .3) 98.6%, #fbffe8 99%, #fbffe8 100%); }
  .log { flex: 1; min-height: 0; list-style: none; padding: 0 34px; overflow: hidden; display: flex; flex-direction: column; justify-content: flex-end; -webkit-mask-image: linear-gradient(180deg, transparent 0, rgb(0 0 0 / .45) 26%, #000 56%); mask-image: linear-gradient(180deg, transparent 0, rgb(0 0 0 / .45) 26%, #000 56%); }
  .log li { flex: none; display: flex; justify-content: space-between; gap: 12px; padding: 7px 0; font-size: 16px; line-height: 1.3; color: #e9f4d8; font-variant-numeric: tabular-nums; }
  .log li b { font-weight: 800; font-stretch: 125%; letter-spacing: -.02em; color: #fff; }
  .log li:last-child b { color: var(--lime); }
  .next { flex: none; margin: 14px 44px 34px; height: 58px; border-radius: 29px; background: linear-gradient(180deg, #e8f7b4, #b7dc4a); color: #14210a; font-size: clamp(15px, 1.25vw, 18px); font-stretch: 125%; font-weight: 800; letter-spacing: -.03em; white-space: nowrap; transition: filter .2s; }
  .next:hover { filter: brightness(1.08); } .next:focus-visible { outline-color: #fff; }

  /* ---------- Pricing: one claim, one lit stone, three kits ---------- */
  .pricing { position: relative; z-index: 3; overflow: hidden; isolation: isolate; min-height: 100svh; padding: 96px var(--gutter) 34px; background: linear-gradient(122deg, #b4d0a4 10%, #a3c8b4 52%, #9cc2ba 88%); display: grid; grid-template-columns: minmax(0, 1fr) clamp(300px, 26vw, 400px); grid-template-rows: auto 1fr auto; column-gap: 40px; }
  .pricing h2 { grid-column: 1 / 3; max-width: 13em; }
  .pricing .lede { margin-top: 18px; max-width: 27em; color: var(--soft); }
  .lit { position: absolute; z-index: -1; left: 46%; top: 55%; width: min(34vw, 56svh); aspect-ratio: 1; translate: -50% -50%; }
  .lit::before { content: ""; position: absolute; inset: -34%; border-radius: 50%; background: radial-gradient(closest-side, #fbffe2 0%, rgb(236 255 160 / .85) 26%, rgb(214 240 130 / .4) 52%, rgb(200 230 140 / 0) 100%); }
  .lit img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; opacity: 0; filter: drop-shadow(0 40px 34px rgb(30 60 20 / .38)); }
  .pricing:has([value="Pocket"]:checked) .g-pocket, .pricing:has([value="Pro"]:checked) .g-pro, .pricing:has([value="Lab"]:checked) .g-lab { opacity: 1; }
  .kits { grid-column: 2; grid-row: 2; align-self: end; border: 0; padding: 0; margin: 14px 0 22px; display: grid; gap: 12px; min-width: 0; }
  .kit { position: relative; display: block; cursor: pointer; border-radius: 40px; padding: 18px 26px; min-height: 112px; overflow: hidden; isolation: isolate; color: #fff; background: #26302c; box-shadow: 0 26px 40px -28px rgb(12 34 18 / .9), inset 0 1px 0 rgb(255 255 255 / .28); -webkit-tap-highlight-color: transparent; }
  .kit::before { content: ""; position: absolute; z-index: -1; width: 86%; aspect-ratio: 1; border-radius: 50%; left: calc(58% + var(--lx, 0) * 14%); top: calc(-20% + var(--ly, 0) * 14%); background: radial-gradient(closest-side, var(--lamp), transparent); transition: left .7s var(--arrive), top .7s var(--arrive), scale .7s var(--arrive); }
  .k-pocket { --lamp: rgb(222 234 226 / .5); } .k-pro { background: #46630f; --lamp: rgb(214 246 96 / .8); } .k-lab { background: #0e1512; --lamp: rgb(150 205 190 / .55); }
  .kit input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; z-index: 2; }
  .kit b { display: block; font-size: 26px; line-height: 1; } .kit .is { display: block; margin-top: 9px; font-size: 16px; line-height: 1.3; max-width: 15em; color: #f0f5ea; }
  .kit .hex { position: absolute; right: 22px; top: 18px; width: 28px; height: 28px; fill: rgb(10 18 12 / .4); stroke: #fff; stroke-width: 1.6; } .kit .hex .core { fill: #fff; stroke: none; transform-box: fill-box; transform-origin: 50% 50%; scale: 0; transition: scale .4s var(--arrive); }
  .kit input:checked ~ .hex .core { scale: 1; } .kit:has(:checked)::before { scale: 1.5; } .kit:has(:checked) { box-shadow: 0 30px 44px -26px rgb(12 34 18 / .95), 0 0 0 3px var(--ink), 0 0 0 6px #eaf6c9; } .kit:has(:focus-visible) { outline: 3px solid var(--ink); outline-offset: 9px; }
  .cost { grid-column: 1; grid-row: 3; font-size: clamp(76px, min(12.5vw, 21svh), 220px); line-height: .78; margin-left: -.03em; }
  .cost span { display: inline-block; }
  .buy { grid-column: 2; grid-row: 3; align-self: end; }
  .buy a { display: grid; place-items: center; height: 66px; background: var(--ink); color: #fff; text-decoration: none; font-size: 21px; } .buy a:hover { background: #24452e; }
  .buy p { margin-top: 12px; font-size: 14.5px; line-height: 1.35; color: var(--ink); }
  footer { position: relative; z-index: 3; background: var(--night); color: var(--mist); padding: 24px var(--gutter); display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px 24px; font-size: 15px; }

  .xray, .glass { display: none; }
  @media (prefers-contrast: more) { .bar, .claim-s, .down { color: var(--ink); }
  }

  @media (max-width: 1200px) { .next { margin: 14px 26px 30px; }
  }
  /* ---------- Upright tablets ---------- */
  @media (max-width: 1000px) and (min-width: 701px) and (max-aspect-ratio: 1/1) {
    .about .in { --rw: 112vw; } .about h2 { top: 110px; font-size: 58px; } .rig { top: 330px; right: -16vw; } .parts { top: auto; bottom: 70px; width: 60vw; }
    .features { grid-template-columns: 1fr; row-gap: 44px; padding: 110px 48px 80px; } .features h2 { font-size: 58px; } .slab { max-width: 460px; justify-self: center; height: 720px; } .fact .val { font-size: 52px; }
    .pricing { grid-template-columns: minmax(0, 1fr) 320px; } .pricing h2 { font-size: 58px; } .lit { left: 28%; top: 56%; width: 48vw; }
  }
  /* ---------- Phones ---------- */
  @media (max-width: 700px) {
    .bar { inset: 0 0 auto; color: #fff; }
    .bar .logo { left: 20px; top: 20px; width: 58vw; --l: calc(58vw / 412); transition: opacity .3s; } &.past .bar .logo { transform: none; opacity: 0; visibility: hidden; }
    .shop, .menu .home, .menu .word { display: none; }
    .menu { position: fixed; left: 20px; right: 20px; top: auto; bottom: max(12px, env(safe-area-inset-bottom)); height: 54px; font-size: 14px; display: grid; grid-template-columns: repeat(3, 1fr); background: rgb(195 218 184 / .94); -webkit-backdrop-filter: blur(16px); backdrop-filter: blur(16px); box-shadow: 0 16px 34px -14px rgb(6 18 10 / .7); transition: opacity .35s, translate .5s var(--arrive), background-color .35s; }
    &.night .menu { background: rgb(38 50 42 / .95); }
    .menu a:not(.home), &.past .menu a:not(.home) { position: static; transform: none; margin: 0; padding: 0; display: grid; place-items: center; }
    .menu .mark { top: auto; bottom: 11px; }
    &:not(.past) .menu { opacity: 0; translate: 0 24px; visibility: hidden; }
    .bar .pane { display: none; }

    .stage { height: 100svh; min-height: 560px; background: linear-gradient(165deg, var(--green) 20%, var(--teal) 80%); --dh: min(66svh, 172vw); }
    .claim-s { left: 20px; top: calc(20px + 12vw); width: 64vw; font-size: 15px; line-height: 1.08; color: var(--ink); } .claim-s svg { display: none; }
    .dev { height: var(--dh); width: calc(var(--dh) * 1080 / 905); left: 50%; margin-left: calc(var(--dh) * -.596); top: calc(50svh - var(--dh) * .43); }
    .giant { font-size: 15.9vw; top: calc(50svh + var(--dh) * .27); }
    &:not(.fx) .giant { left: 20px; width: 92vw; font-size: 11vw; top: calc(50svh + var(--dh) * .22); }
    .down { left: 20px; top: auto; bottom: max(26px, env(safe-area-inset-bottom)); width: 47vw; color: var(--ink); }
    h2, .about h2, .features h2, .pricing h2 { font-size: min(9.4vw, 42px); }

    .about .in { --rh: clamp(300px, 100svh - 396px, 540px); min-height: 100svh; display: flex; flex-direction: column; padding: 44px 0 92px; }
    .about h2 { position: static; margin: 0 20px; }
    .rig { position: relative; inset: auto; height: var(--rh); width: calc(var(--rh) * 1005 / 1889); margin: 26px auto 22px; aspect-ratio: auto; flex: none; left: 11vw; }
    .rig .shade, .wire, .pin-b .tag { display: none; }
    .pin-b { left: calc(var(--px) * 100%); top: calc(var(--py) * 100%); }
    .parts, &:not(.fx, [data-ready]) .parts { position: static; width: 100%; display: flex; gap: 12px; overflow-x: auto; scroll-snap-type: x mandatory; scrollbar-width: none; padding: 0 20px; scroll-padding: 0 20px; margin-top: auto; }
    .parts::-webkit-scrollbar { display: none; }
    &:is(.fx, [data-ready]) .part, .part { flex: 0 0 74%; scroll-snap-align: start; opacity: 1; visibility: visible; background: rgb(240 248 232 / .55); padding: 18px 20px; font-size: 16px; transition: background-color .3s; } &:is(.fx, [data-ready]) .part.on { background: rgb(248 252 242 / .92); transition: background-color .3s; } .part b { font-size: 22px; margin-bottom: 8px; }

    .features { grid-template-columns: 1fr; padding: 52px 20px 110px; row-gap: 40px; }
    .fact { grid-template-columns: 1fr; row-gap: 10px; } .fact .val { font-size: 39px; } .fact .why { max-width: 24em; }
    .slab { height: 620px; border-radius: 120px; width: calc(100% - 14px); margin-left: 14px; } .collar { inset: 16px; border-radius: 104px; } .screen { inset: 12px; border-radius: 92px; } .log { padding: 0 26px; } .next { font-size: 15.5px; margin: 14px 24px 26px; } .log li { font-size: 15.5px; }

    .pricing { grid-template-columns: 1fr; grid-template-rows: none; padding: 60px 20px 96px; }
    .pricing > * { grid-column: 1 !important; grid-row: auto !important; }
    .lit { position: relative; left: 50%; top: 0; translate: -50% 0; width: 62vw; margin: 34px 0 20px; }
    .cost { font-size: 25vw; margin-bottom: 16px; order: 2; } .kits { margin: 18px 0 30px; order: 1; } .buy { order: 3; } .kit { min-height: 0; border-radius: 34px; }
    footer { padding-bottom: 90px; }
  }
  &.fx .stage { --mx: 0; --my: 0; --hx: 323; }
  &.fx.pin .hero::after { content: ""; display: block; height: 220svh; }
  &.fx.pin .stage { position: sticky; top: var(--hero-top, 0px); min-height: 100svh; }
  &.fx .dev { translate: calc(var(--mx) * 9 * var(--u)) calc(var(--my) * 6 * var(--u)); }
  &.fx .dev .off { opacity: 1; } &.fx .dev .on { opacity: 0; } &.fx .dev > * { transition: opacity .16s linear .06s; }
  &.fx .playing .dev canvas { opacity: 1; transition: opacity .06s linear; } &.fx .playing .dev img { opacity: 0; }
  &.fx .landed .dev .on { opacity: 1; transition: opacity .1s linear; } &.fx .landed .dev .off { opacity: 0; }
  /* The letters turn over like cards, once, as in the designer's film. */
  &.fx .giant { translate: calc(var(--hx) * var(--u)) 0; will-change: translate; }
  &.fx .giant .slide { animation: scan-slide-in 1.7s var(--arrive) .15s both; }
  &.fx .giant i { animation: scan-turn 1.05s var(--cross) calc(.15s + var(--i) * 60ms) both; }
  &.fx .claim-s > *, &.fx .down > svg { animation: scan-lift .9s var(--arrive) .8s both; }
  &.fx .bar .logo > * { animation: scan-drop .9s var(--arrive) .35s both; }
  @media (max-width: 700px) { &.fx.pin .hero::after { height: 170svh; } &.fx .giant { translate: calc(var(--hx) * 1vw) 0; } &.fx .dev { translate: none; }
  }

  &.fx .come { opacity: 0; translate: 0 26px; transition: opacity .6s var(--arrive), translate .9s var(--arrive); } &.fx .come.seen { opacity: 1; translate: none; }
  &.fx .wire path { stroke-dasharray: 1; stroke-dashoffset: 1; transition: stroke-dashoffset .9s var(--cross) calc(.25s + var(--i) * .12s); } &.fx .drawn .wire path { stroke-dashoffset: 0; }
  &.fx .pin-b .tag { opacity: 0; transition: opacity .5s calc(.95s + var(--i) * .12s); } &.fx .drawn .pin-b .tag { opacity: 1; }
  &.fx .pin-b .gemdot { opacity: 0; transition: scale .4s var(--arrive), opacity .3s calc(.15s + var(--i) * .12s); } &.fx .drawn .pin-b .gemdot { opacity: 1; }
  &.fx .rig { translate: calc(var(--come, 0) * 13vw) 0; }

  /* The crossing. About is pinned; a band of the hero's plasma glass travels down it and leaves the scanned page behind. */
  &.fx .about-track::after { content: ""; display: block; height: 190svh; }
  &.fx .about { position: sticky; top: var(--about-top, 0px); }
  &.fx .inside { position: relative; z-index: 1; margin-top: -290svh; pointer-events: none; }
  &.fx .inside::after { content: ""; display: block; height: 190svh; }
  &.fx .features { position: sticky; top: 0; opacity: 0; } &.fx .features.awake { opacity: 1; pointer-events: auto; }
  &.fx .xray, &.fx .glass { position: fixed; left: 0; top: 0; width: 100%; height: var(--H, 100svh); z-index: 20; pointer-events: none; overflow: hidden; visibility: hidden; }
  &.fx .crossing .xray, &.fx .crossing .glass { display: block; visibility: visible; }
  &.fx .xray { background: none; }
  .xray .win, .glass .win { position: absolute; left: 0; right: 0; top: 0; overflow: hidden; will-change: transform; }
  .xray .win { height: 100%; background: var(--night); }
  .xray .hold, .glass .hold { position: absolute; inset: 0; will-change: transform; }
  .xray .about, .glass .about { position: absolute; inset: 0; min-height: 0; height: 100%; }
  .xray .about { background: linear-gradient(rgb(183 220 74 / .055) 1px, transparent 1px) 0 0 / 100% 7px; color: var(--glow); }
  .xray h2, .xray .part b, .xray .tag { color: var(--night) !important; -webkit-text-stroke: 2.4px #dff59c; paint-order: stroke fill; }
  .xray .part { color: #a8c47a; } &.fx .xray .part.on, &.fx .xray .part { background: none; } @media (max-width: 700px) { &.fx .xray .part { box-shadow: inset 0 0 0 1.5px rgb(223 245 156 / .5); }
  } .xray .shade, .glass .shade { display: none; } .xray .gemdot { fill: none; stroke: var(--glow); } .xray .core { fill: var(--glow) !important; }
  /* Until the X-ray picture is there, the device itself stands in for it. */
  .xray .plain img { filter: grayscale(1) invert(1) brightness(.62) contrast(1.5) sepia(1) hue-rotate(35deg) saturate(1.6); }
  .glass .band { position: absolute; left: 0; right: 0; top: 0; height: var(--B); will-change: transform; }
  .glass .win { height: 100%; clip-path: var(--arc); }
  .glass .hold { height: var(--H); transform-origin: 50% 0; }
  .glass .tint { position: absolute; inset: 0; clip-path: var(--arc); background: linear-gradient(180deg, rgb(120 160 40 / .62) 0%, rgb(178 220 80 / .34) 30%, rgb(226 255 150 / .4) 72%, rgb(250 255 220 / .85) 100%), linear-gradient(90deg, rgb(30 50 10 / .55), transparent 14% 24%, rgb(255 255 255 / .35) 30%, transparent 38% 63%, rgb(255 255 255 / .4) 70%, transparent 76% 88%, rgb(30 50 10 / .5)); }
  .glass svg { position: absolute; left: 0; top: 0; width: 100%; height: 100%; overflow: visible; fill: none; }
  .glass .plasma { stroke: #fbffe6; stroke-width: 1.7; }
  .glass .edge { stroke: #fff; stroke-width: 3; } .glass .halo { stroke: #e3ff8a; stroke-linecap: round; }

  &.fx .fact::after { scale: 0 1; transform-origin: 0 0; transition: scale .9s var(--cross) calc(var(--i) * .5s + .2s); } &.fx .run .fact::after { scale: 1 1; }
  &.fx .fact .val span { display: inline-block; }
  &.fx .lit img { scale: .82; rotate: -10deg; transition: opacity .3s, scale .8s var(--arrive), rotate .8s var(--arrive); }
  &.fx .pricing:has([value="Pocket"]:checked) .g-pocket, &.fx .pricing:has([value="Pro"]:checked) .g-pro, &.fx .pricing:has([value="Lab"]:checked) .g-lab { scale: 1; rotate: 0deg; }
  &.fx .cost { overflow: hidden; padding: .06em .04em .2em 0; } @media (min-width: 701px) { &.fx .cost { margin-block: -.06em -.2em; }
  }
}
`;
function values(props) {
    const given = Object.fromEntries(Object.entries(props).filter(([name, value]) => name in DEFAULTS && value !== undefined));
    return { ...DEFAULTS, ...given };
}
export function render(props = {}) {
    const value = values(props);
    const media = escapeHtml(value.media);
    const brand = escapeHtml(value.brand);
    return `<div data-template="scan">${EARLY_MOTION}<style>${resetCss("scan")}${CSS}</style>
<header class="bar">
  <div class="pane" aria-hidden="true"></div>
  <a class="logo${value.brand === DEFAULTS.brand ? "" : " named"}" href="#top" aria-label="${brand}, back to top" style="--len:${value.brand.length}"><svg viewBox="0 0 412 53" aria-hidden="true"><path transform="translate(0 40)" d="M18.5-7.9Q14.8-7.9 11.4-8.6Q11-8.1 11-7.7Q11-6.7 13.3-6.4Q16.6-5.8 22.2-5.8Q30.5-5.8 32.9-3.9Q35.3-2 35.3 2.1Q35.3 7.8 31.4 9.7Q27.5 11.7 15.3 11.7Q4.3 11.7 2.5 9.5Q0.8 7.3 0.8 5.7Q0.8 3.9 2.2 2L10.3 2Q9.9 2.6 9.9 3Q9.9 3.5 10.7 3.8Q11.4 4 15.4 4Q20.2 4 22.6 3.9Q24.9 3.7 24.9 2.5Q24.9 1.5 22.8 1.3Q20.7 1.1 11 1.1Q3.4 1.1 2-2.8Q1.6-3.7 1.6-4.7Q1.6-7.6 4.7-11Q1.4-13.1 1.4-17.2Q1.4-25 6.3-27.3Q11.3-29.7 17.7-29.7L36.1-29.7L36.1-22.2L26-22.2L26-21.6L27.8-21.6Q32.6-21.6 32.6-14.7Q32.6-7.9 18.5-7.9M20.8-22.2L17.9-22.2Q15.3-22.2 13.6-21.8Q11.9-21.4 11.9-18.3Q11.9-15.8 13.5-15.4Q15.2-14.9 18.4-14.9Q18.4-14.9 18.4-14.9Q23.4-14.9 23.4-18.2Q23.4-18.3 23.4-18.4Q23.3-21.2 20.8-22.2M62.8-10.3L73.3-10.3Q72.8-5.9 70.5-3.6Q68.3-1.4 65-0.5Q61.7 0.3 55.3 0.3Q55.3 0.3 55.3 0.3Q55.3 0.3 55.3 0.3Q44.3 0.3 40.5-3.3Q36.7-7 36.7-14.7Q36.7-22.5 40.5-26.1Q44.2-29.8 55-29.8Q65.8-29.8 69.5-26Q73.2-22.2 73.2-14.9L73.1-12.2L47-12.2Q47.4-8.6 48.8-7.6Q50.6-6.3 55.3-6.3Q58-6.3 59.1-6.5Q60.2-6.7 61.2-7.7Q62.2-8.6 62.8-10.3M47.1-17.9L62.6-17.9Q62.6-21.1 60.9-22.2Q59.2-23.2 55-23.2Q50.5-23.2 48.7-21.9Q47.5-21 47.1-17.9M95.3 0L95.3-15.6Q95.3-20.1 94.2-21.4Q93.2-22.6 90.7-22.6Q88.1-22.6 86.5-21Q85.3-19.8 85-17.1L85 0L74.3 0L74.3-29.6L85-29.6L85-27.3Q85-27.1 84.9-26.9L82.8-24.5L83.2-24.2Q83.9-25.1 84.7-25.9Q88.3-29.7 93.9-29.7Q94.2-29.7 94.4-29.7Q100.8-29.5 103.4-25.9Q103.7-25.4 104-24.9Q104.3-25.2 104.6-25.5Q109.2-29.7 114.9-29.7Q115.2-29.7 115.4-29.7Q121.8-29.5 124.2-25.9Q126.7-22.3 126.7-16.6L126.7 0L116.1 0L116.1-15.6Q116.1-20.1 115.1-21.4Q114.1-22.6 111.7-22.6Q109-22.6 107.4-21Q106.2-19.7 105.9-16.8Q105.9-16.7 105.9-16.6L105.9 0M161.6 0.3Q151.8 0.3 147.8-1.8Q143.8-3.9 143.8-10.1L153.9-10.1Q153.9-7.2 156.2-6.8Q158.4-6.4 162.1-6.4Q164.9-6.4 166.7-6.7Q168.4-6.9 168.4-8.9Q168.4-10.7 165.8-11Q163.2-11.2 158.7-11.5Q152.6-11.7 148.2-13.6Q143.8-15.5 143.8-20.9Q143.8-25.7 147.8-27.7Q151.9-29.8 160.3-29.8Q170.6-29.8 174.5-27.6Q178.5-25.5 178.5-19.5L168.4-19.5Q168.4-22.4 166.1-22.8Q163.9-23.2 159.9-23.2Q156.9-23.2 155.4-22.9Q154-22.6 154-20.6Q154-18.8 156.9-18.5Q159.9-18.3 164.4-18Q170.4-17.7 174.4-16.1Q178.5-14.5 178.5-9.5Q178.5-4 174.9-1.9Q171.3 0.3 161.6 0.3M197.4 0.3Q187.9 0.3 183.6-2.8Q179.4-5.9 179.4-14.7Q179.4-23.5 183.6-26.6Q187.9-29.8 197.4-29.8Q207-29.8 210.5-26.8Q214.1-23.8 214.7-16.7L204.5-16.7Q204.2-20.6 202.8-21.6Q201.3-22.6 197.4-22.6Q193.8-22.6 191.8-21.4Q189.8-20.2 189.8-14.7Q189.8-9.2 191.8-8Q193.8-6.8 197.4-6.8Q201.3-6.8 202.8-7.8Q204.2-8.8 204.5-12.7L214.7-12.7Q214.1-5.5 210.5-2.6Q207 0.3 197.4 0.3M241.6-3.5L242.9-5.1L242.4-5.4Q240.6-3.2 239.6-2.3Q238.5-1.4 237.1-0.8Q235.6-0.2 233.7 0.1Q231.8 0.4 229.6 0.4Q227.9 0.4 225.9 0.2Q223.9-0.1 222.1-0.7Q220.3-1.3 218.8-2.3Q217.4-3.4 216.5-4.9Q215.7-6.5 215.7-9Q215.7-11.3 216.5-12.7Q217.4-14.2 218.8-15.2Q220.2-16.3 222.1-16.9Q224.1-17.5 226.3-17.8Q228.5-18.1 230.5-18.1L240.6-18.1L240.6-18.9Q240.6-20.8 239.7-21.8Q238.8-22.8 237.1-23Q235.5-23.2 233.1-23.2Q231-23.2 229.4-23Q227.9-22.9 226.8-22Q225.7-21.2 225.6-19.2L215.8-19.2Q216-23.3 218-25.4Q220.1-27.5 222.6-28.4Q225.2-29.2 227.7-29.5Q230.1-29.8 233.6-29.8Q240.4-29.8 243.6-28.7Q246.8-27.6 249-25.1Q251.3-22.6 251.3-18.1L251.3 0L240.9 0L240.9-1.4Q240.9-2 241.1-2.5Q241.3-3.1 241.6-3.5M231.9-6.1Q233.2-6.1 234.6-6.3Q236-6.5 237.3-6.9Q238.7-7.4 239.5-8.1Q240.4-8.7 240.6-9.6L240.9-12.3L231.6-12.3Q230.5-12.3 229.6-12.2Q228.6-12.1 227.9-11.7Q227.3-11.4 226.9-10.8Q226.5-10.2 226.5-9.2Q226.5-8.1 227-7.5Q227.4-6.9 228.2-6.6Q229-6.3 229.9-6.2Q230.9-6.1 231.9-6.1M275.4 0L275.4-14.7Q275.4-20.1 274.2-21.3Q272.9-22.6 270-22.6Q266.8-22.6 264.7-20.7Q263.6-19.6 263.1-17.9L263.1 0L252.4 0L252.4-29.6L263.1-29.6L263.1-27.3Q263.1-27.1 263-26.9L260.9-24.6L261.2-24.3Q261.7-24.8 262.2-25.4Q266.4-29.8 273.2-29.8Q273.7-29.8 274.2-29.8Q280.5-29.4 283.3-25.7Q286.1-22 286.1-15.1L286.1 0M313.9-1.9L313.9 9.5L303.2 9.5L303.2-29.6L313.9-29.6L313.9-27.8Q313.9-27.6 313.7-27.4L311.4-25.6L311.8-25.2Q312.8-26.2 314.4-27.2Q318.6-29.9 324.8-29.9Q325.1-29.9 325.3-29.9Q332-29.7 335.4-25.7Q338.9-21.8 338.9-14.8Q338.9-7.7 335.4-3.9Q332-0.1 325.3 0.2Q324.9 0.2 324.6 0.2Q318.5 0.2 314.4-2.5Q312.8-3.5 311.8-4.5L311.3-4.2L313.7-2.2Q313.9-2.1 313.9-1.9M316-8.3Q318.1-7 321.3-7Q324.8-7 326.5-8.3Q328.1-9.7 328.1-14.9Q328.1-20.1 326.5-21.4Q324.8-22.7 321.3-22.7Q318.1-22.7 316-21.4Q314-20.2 313.9-17.1L313.9-12.7Q314-9.5 316-8.3M373.5-15.8L362.8-15.8Q362.8-20.5 361.7-21.6Q360.5-22.6 357.2-22.6Q354.1-22.6 352.3-21.1Q351-19.9 350.7-17.7L350.7 0L340 0L340-29.6L350.7-29.6L350.7-27.4Q350.7-27.1 350.6-27L348.5-24.8L348.9-24.4Q349.7-25.5 350.9-26.5Q354.6-29.8 361.2-29.8Q367.9-29.8 370.7-26.7Q373.5-23.7 373.5-15.8M392.4 0.3Q384.1 0.3 379.1-3.4Q374-7 374-15Q374-22.9 379.1-26.4Q384.1-29.9 392.4-29.9Q400.7-29.9 405.7-26.4Q410.8-22.9 410.8-15Q410.8-7 405.7-3.4Q400.7 0.3 392.4 0.3M392.4-6.8Q396-6.8 398-8Q400.1-9.3 400.1-14.9Q400.1-20.4 398-21.7Q396-22.9 392.4-22.9Q388.8-22.9 386.7-21.7Q384.6-20.4 384.6-14.9Q384.6-9.3 386.7-8Q388.8-6.8 392.4-6.8"/><path d="M39 47h371v6H39z"/></svg><b class="wide" aria-hidden="true" data-slot="brand">${brand}</b></a>
  <nav class="menu" aria-label="Sections">
    <a class="home" href="#top" style="--n:0">Home</a>
    <a href="#about" style="--n:1">About</a><a href="#features" style="--n:2">Features</a><a href="#pricing" style="--n:3">Pricing</a>
    <span class="word" aria-hidden="true" style="--n:0">Carat</span><span class="word" aria-hidden="true" style="--n:1">Clarity</span><span class="word" aria-hidden="true" style="--n:2">Cut</span>
    <span class="mark" aria-hidden="true"></span>
  </nav>
  <a class="shop" href="#pricing">Shop now</a>
</header>

<main>
  <div class="hero" id="top">
    <section class="stage" id="stage" aria-labelledby="title">
      <h1 class="sr" id="title">Precision Beyond Value</h1>
      <div class="abs dev" id="dev">
        <img class="on" src="${media}/on-800.webp" alt="" width="2160" height="1810">
        <img class="off" src="${media}/off-1080.webp" alt="A palm-sized gemstone scanner with a rounded grey and lime body" width="2160" height="1810" fetchpriority="high">
        <canvas id="film" aria-hidden="true"></canvas>
      </div>
      <p class="abs claim-s"><svg viewBox="0 0 86 40" aria-hidden="true"><path id="scan-cut" d="M34.7 0C33.33 0 9.81 0 8.3 0L0 11.38L21.59 40L43 11.38L34.7 0ZM11.8 12.63L17.88 30.91L4.1 12.63L11.8 12.63ZM14.45 12.63L28.56 12.63L21.55 33.97L14.45 12.63ZM31.2 12.63L38.92 12.63L25.17 31.01L31.2 12.63ZM33.43 2.53L38.96 10.11L31.21 10.11L28.73 2.53L33.43 2.53ZM26.09 2.53L28.56 10.11L14.44 10.11L16.91 2.53L26.09 2.53ZM9.57 2.53L14.27 2.53L11.8 10.11L4.05 10.11L9.57 2.53Z"/><use href="#scan-cut" transform="rotate(180 43 20)"/></svg><span style="display:block">authenticity, <br>weight, and quality <br>with jeweler’s <br>precision.</span></p>
      <div class="abs giant" aria-hidden="true"><div class="slide"><span class="w" style="--w:5.725"><i style="--i:0;--x:0.018;--w:0.694"><svg viewBox="0 -20 694 840"><path d="M1 792L1 0L437 0Q572 0 633 72Q694 145 694 300Q694 458 633 529Q572 601 437 601L216 601L216 792L1 792M216 431L386 431Q436 431 458 413Q481 396 481 300Q481 207 458 188Q436 170 386 170L216 170"/></svg></i><i style="--i:1;--x:0.73;--w:0.7"><svg viewBox="0 -20 700 840"><path d="M1 792L1 0L459 0Q583 0 641 73Q700 146 700 268Q700 383 639 453Q589 509 495 520L501 532L581 517L699 792L465 792L365 580L365 540L217 540L217 792L1 792M216 374L400 374Q440 374 462 347Q485 320 485 271Q485 221 462 191Q440 161 400 161L216 161"/></svg></i><i style="--i:2;--x:1.45;--w:0.605"><svg viewBox="0 -20 605 840"><path d="M0 792L0 0L605 0L605 179L216 179L216 304L596 304L596 482L216 482L216 613L605 613L605 792"/></svg></i><i style="--i:3;--x:2.074;--w:0.75"><svg viewBox="0 -20 750 840"><path d="M384 796Q177 796 89 705Q0 615 0 397Q0 179 89 90Q177 0 384 0Q591 0 670 84Q750 168 750 342L531 342Q531 216 499 192Q468 168 381 168Q293 168 256 200Q219 232 219 398Q219 562 256 595Q293 628 381 628Q467 628 499 603Q531 577 531 454L750 454Q750 624 670 710Q591 796 384 796"/></svg></i><i style="--i:4;--x:2.85;--w:0.214"><svg viewBox="0 -20 214 840"><path d="M0 792L0 0L214 0L214 792"/></svg></i><i style="--i:5;--x:3.09;--w:0.736"><svg viewBox="0 -20 736 840"><path d="M373 796Q175 796 88 743Q0 690 0 517L216 517Q216 602 260 616Q305 631 371 631Q436 631 481 622Q526 613 526 564Q526 514 463 503Q399 493 297 480Q133 454 67 410Q1 366 1 258Q1 99 90 50Q180 0 367 0Q555 0 645 56Q736 112 736 277L520 277Q520 194 473 180Q427 166 365 166Q297 166 252 174Q207 183 207 236Q207 288 273 297Q338 306 435 319Q609 346 672 387Q736 429 736 534Q736 696 650 746Q563 796 373 796"/></svg></i><i style="--i:6;--x:3.851;--w:0.214"><svg viewBox="0 -20 214 840"><path d="M0 792L0 0L214 0L214 792"/></svg></i><i style="--i:7;--x:4.092;--w:0.782"><svg viewBox="0 -20 782 840"><path d="M391 799Q214 799 107 712Q0 625 0 399Q0 174 107 87Q213 0 391 0Q568 0 675 87Q782 174 782 399Q782 625 675 712Q568 799 391 799M391 632Q471 632 519 595Q567 557 567 399Q567 241 519 204Q471 167 391 167Q311 167 263 204Q215 241 215 399Q215 557 263 595Q311 632 391 632"/></svg></i><i style="--i:8;--x:4.892;--w:0.81"><svg viewBox="0 -20 810 840"><path d="M215 329L215 792L1 792L1 0L378 0L615 618L628 618L599 464Q597 456 596 447Q595 437 595 429L595 0L810 0L810 792L449 792L198 144L185 144L212 298Q214 305 214 314Q215 322 215 329"/></svg></i></span><span class="w" style="--w:4.537"><i style="--i:9;--x:0.018;--w:0.715"><svg viewBox="0 -20 715 840"><path d="M1 792L1 0L443 0Q589 0 641 47Q692 95 693 194Q693 198 693 201Q693 283 657 320Q629 356 563 366L563 382Q620 384 668 425Q715 467 715 569Q715 689 664 741Q613 792 466 792L1 792M214 295L431 295Q466 295 478 278Q490 261 490 228Q490 195 479 181Q468 167 434 167L214 167L214 295M214 624L439 624Q477 624 488 605Q500 587 500 540Q500 493 487 473Q475 453 434 453L214 453"/></svg></i><i style="--i:10;--x:0.755;--w:0.605"><svg viewBox="0 -20 605 840"><path d="M0 792L0 0L605 0L605 179L216 179L216 304L596 304L596 482L216 482L216 613L605 613L605 792"/></svg></i><i style="--i:11;--x:1.376;--w:0.843"><svg viewBox="0 -20 843 840"><path d="M450 271L606 0L843 0L530 495L530 792L315 792L315 495L1 0L237 0L395 271Q403 281 409 296Q414 311 414 324L416 364L429 364L430 324Q431 311 436 296Q441 281 450 271"/></svg></i><i style="--i:12;--x:2.157;--w:0.782"><svg viewBox="0 -20 782 840"><path d="M391 799Q214 799 107 712Q0 625 0 399Q0 174 107 87Q213 0 391 0Q568 0 675 87Q782 174 782 399Q782 625 675 712Q568 799 391 799M391 632Q471 632 519 595Q567 557 567 399Q567 241 519 204Q471 167 391 167Q311 167 263 204Q215 241 215 399Q215 557 263 595Q311 632 391 632"/></svg></i><i style="--i:13;--x:2.956;--w:0.81"><svg viewBox="0 -20 810 840"><path d="M215 329L215 792L1 792L1 0L378 0L615 618L628 618L599 464Q597 456 596 447Q595 437 595 429L595 0L810 0L810 792L449 792L198 144L185 144L212 298Q214 305 214 314Q215 322 215 329"/></svg></i><i style="--i:14;--x:3.788;--w:0.729"><svg viewBox="0 -20 729 840"><path d="M1 792L1 0L414 0Q567 0 648 90Q729 180 729 396Q729 613 648 702Q567 792 414 792L1 792M216 624L373 624Q444 624 479 587Q514 549 514 396Q514 244 479 206Q444 168 373 168L216 168"/></svg></i></span><span class="w" style="--w:3.387"><i style="--i:15;--x:0.016;--w:0.772"><svg viewBox="0 -20 772 840"><path d="M403 572L555 0L772 0L539 792L233 792L0 0L218 0L369 572Q374 585 377 601Q380 618 380 631L380 678L393 678L393 631Q394 618 396 601Q399 585 403 572"/></svg></i><i style="--i:16;--x:0.626;--w:0.818"><svg viewBox="0 -20 818 840"><path d="M1 792L246 0L586 0L818 792L595 792L545 624L274 624L224 792L1 792M393 203L334 445L489 445L431 203Q425 186 422 164Q419 142 419 124L419 106L405 106L405 124Q405 143 402 164Q398 186 393 203"/></svg></i><i style="--i:17;--x:1.459;--w:0.541"><svg viewBox="0 -20 541 840"><path d="M167 594L157 594L157 609L541 609L541 792L1 792L1 0L216 0L216 545Q216 567 203 580Q190 594 167 594"/></svg></i><i style="--i:18;--x:1.996;--w:0.741"><svg viewBox="0 -20 741 840"><path d="M371 796Q185 796 92 719Q0 642 0 473L0 0L215 0L215 447Q215 543 251 579Q287 616 371 616Q454 616 490 579Q526 543 526 447L526 0L741 0L741 473Q741 642 649 719Q557 796 371 796"/></svg></i><i style="--i:19;--x:2.761;--w:0.605"><svg viewBox="0 -20 605 840"><path d="M0 792L0 0L605 0L605 179L216 179L216 304L596 304L596 482L216 482L216 613L605 613L605 792"/></svg></i></span></div></div>
      <a class="abs down" id="go" href="#about" aria-label="Scroll down: switch the scanner on"><svg viewBox="0 0 346 40" aria-hidden="true"><path transform="translate(0 40)" d="M18.8 0.3Q8.9 0.3 5-1.8Q1-3.9 1-10.1L11.1-10.1Q11.1-7.2 13.3-6.8Q15.6-6.4 19.3-6.4Q22.1-6.4 23.8-6.7Q25.6-6.9 25.6-8.9Q25.6-10.7 23-11Q20.4-11.2 15.8-11.5Q9.8-11.7 5.4-13.6Q1-15.5 1-20.9Q1-25.7 5-27.7Q9.1-29.8 17.5-29.8Q27.8-29.8 31.7-27.6Q35.6-25.5 35.6-19.5L25.6-19.5Q25.6-22.4 23.3-22.8Q21-23.2 17.1-23.2Q14.1-23.2 12.6-22.9Q11.1-22.6 11.1-20.6Q11.1-18.8 14.1-18.5Q17.1-18.3 21.6-18Q27.5-17.7 31.6-16.1Q35.7-14.5 35.7-9.5Q35.7-4 32.1-1.9Q28.5 0.3 18.8 0.3M54.6 0.3Q45.1 0.3 40.8-2.8Q36.5-5.9 36.5-14.7Q36.5-23.5 40.8-26.6Q45.1-29.8 54.6-29.8Q64.2-29.8 67.7-26.8Q71.2-23.8 71.8-16.7L61.7-16.7Q61.4-20.6 59.9-21.6Q58.5-22.6 54.6-22.6Q51-22.6 49-21.4Q47-20.2 47-14.7Q47-9.2 49-8Q51-6.8 54.6-6.8Q58.5-6.8 59.9-7.8Q61.4-8.8 61.7-12.7L71.8-12.7Q71.2-5.5 67.7-2.6Q64.2 0.3 54.6 0.3M106.5-15.8L95.8-15.8Q95.8-20.5 94.7-21.6Q93.5-22.6 90.3-22.6Q87.1-22.6 85.4-21.1Q84-19.9 83.7-17.7L83.7 0L73 0L73-29.6L83.7-29.6L83.7-27.4Q83.7-27.1 83.6-27L81.5-24.8L81.9-24.4Q82.7-25.5 83.9-26.5Q87.6-29.8 94.2-29.8Q100.9-29.8 103.7-26.7Q106.5-23.7 106.5-15.8M125.4 0.3Q117.1 0.3 112.1-3.4Q107-7 107-15Q107-22.9 112.1-26.4Q117.1-29.9 125.4-29.9Q133.7-29.9 138.7-26.4Q143.8-22.9 143.8-15Q143.8-7 138.7-3.4Q133.7 0.3 125.4 0.3M125.4-6.8Q129-6.8 131.1-8Q133.1-9.3 133.1-14.9Q133.1-20.4 131.1-21.7Q129-22.9 125.4-22.9Q121.8-22.9 119.7-21.7Q117.6-20.4 117.6-14.9Q117.6-9.3 119.7-8Q121.8-6.8 125.4-6.8M144.9 0L144.9-40.5L155.6-40.5L155.6 0M156.9 0L156.9-40.5L167.6-40.5L167.6 0M209.8-27.7L209.8-39.6L220.5-39.6L220.5 0L209.8 0L209.8-1.9Q209.8-2.1 210-2.2L212.3-4.1L211.9-4.4Q210.9-3.4 209.3-2.4Q205.2 0.2 199 0.2Q198.7 0.2 198.4 0.2Q191.7 0.1 188.2-3.8Q184.8-7.7 184.8-14.9Q184.8-22 188.2-25.8Q191.7-29.6 198.4-29.8Q198.7-29.8 199.1-29.8Q205.2-29.8 209.3-27.2Q210.9-26.2 211.9-25.2L212.3-25.5L210-27.4Q209.8-27.6 209.8-27.7M202.3-6.9Q205.5-6.9 207.7-8.2Q209.7-9.4 209.8-12.5L209.8-17Q209.7-20.2 207.7-21.4Q205.5-22.6 202.3-22.6Q198.9-22.6 197.2-21.4Q195.6-20.1 195.6-14.8Q195.6-9.4 197.2-8.2Q198.9-6.9 202.3-6.9M239.6 0.3Q231.3 0.3 226.2-3.4Q221.2-7 221.2-15Q221.2-22.9 226.2-26.4Q231.3-29.9 239.6-29.9Q247.8-29.9 252.9-26.4Q257.9-22.9 257.9-15Q257.9-7 252.9-3.4Q247.8 0.3 239.6 0.3M239.6-6.8Q243.1-6.8 245.2-8Q247.3-9.3 247.3-14.9Q247.3-20.4 245.2-21.7Q243.1-22.9 239.6-22.9Q236-22.9 233.9-21.7Q231.8-20.4 231.8-14.9Q231.8-9.3 233.9-8Q236-6.8 239.6-6.8M282.9-16L278.7 0L264.5 0L256.8-29.6L267.8-29.6L271.6-9.6Q271.7-9.3 271.7-9Q271.7-8.7 271.8-8.5L271.8-5.8L272.4-5.8L272.4-8.5Q272.4-8.7 272.5-9Q272.5-9.3 272.6-9.6L278.3-29.6L288.6-29.6L294.3-9.6Q294.3-9.3 294.4-9Q294.4-8.7 294.5-8.5L294.4-5.9L295.1-5.9L295.1-8.5Q295.1-8.7 295.1-9Q295.2-9.3 295.2-9.6L299-29.6L309.8-29.6L302.1 0L288.1 0L283.9-16Q283.8-16.3 283.8-16.6Q283.8-16.9 283.7-17.1L283.7-21.1L283.1-21.1L283-17.2Q283-16.9 283-16.6Q282.9-16.3 282.9-16M333.8 0L333.8-14.7Q333.8-20.1 332.5-21.3Q331.3-22.6 328.3-22.6Q325.1-22.6 323-20.7Q321.9-19.6 321.4-17.9L321.4 0L310.8 0L310.8-29.6L321.4-29.6L321.4-27.3Q321.4-27.1 321.3-26.9L319.2-24.6L319.6-24.3Q320-24.8 320.6-25.4Q324.8-29.8 331.5-29.8Q332-29.8 332.6-29.8Q338.8-29.4 341.6-25.7Q344.4-22 344.4-15.1L344.4 0"/></svg></a>
    </section>
  </div>

  <div class="about-track">
    <section class="about" id="about" aria-labelledby="about-title">
      <div class="in">
        <h2 class="wide" id="about-title">put the stone in. <br>read what it is.</h2>
        <div class="rig" id="rig">
          <span class="shade"></span>
          <picture><source media="(max-width: 700px)" srcset="${media}/device-up-400.webp"><img src="${media}/device-800.webp" alt="The scanner lying on its side" width="1889" height="1005" loading="lazy"></picture>
          <svg class="wire" viewBox="0 0 1000 532" preserveAspectRatio="none" aria-hidden="true"><path pathLength="1" style="--i:0" d="M742 250V-12"/><path pathLength="1" style="--i:1" d="M664 408V572"/><path pathLength="1" style="--i:2" d="M512 398V572"/><path pathLength="1" style="--i:3" d="M30 300V572"/></svg>
          <button class="pin-b" type="button" aria-pressed="true" aria-controls="p-ring" aria-label="ring" style="--i:0;--x:.742;--y:.47;--px:.47;--py:.26;--tx:-13px;--ty:calc(var(--rw) * -.302)"><svg class="gemdot" viewBox="0 0 30 30" aria-hidden="true"><path d="M15 2 26.3 8.5V21.5L15 28 3.7 21.5V8.5Z"/><path class="core" d="M15 9 20.2 12V18L15 21 9.8 18V12Z"/></svg><span class="tag">ring</span></button>
          <button class="pin-b" type="button" aria-pressed="false" aria-controls="p-lens" aria-label="lens" style="--i:1;--x:.664;--y:.767;--px:.767;--py:.336;--tx:-13px;--ty:calc(var(--rw) * .162)"><svg class="gemdot" viewBox="0 0 30 30" aria-hidden="true"><path d="M15 2 26.3 8.5V21.5L15 28 3.7 21.5V8.5Z"/><path class="core" d="M15 9 20.2 12V18L15 21 9.8 18V12Z"/></svg><span class="tag">lens</span></button>
          <button class="pin-b" type="button" aria-pressed="false" aria-controls="p-sensor" aria-label="sensor" style="--i:2;--x:.512;--y:.748;--px:.748;--py:.488;--tx:-13px;--ty:calc(var(--rw) * .172)"><svg class="gemdot" viewBox="0 0 30 30" aria-hidden="true"><path d="M15 2 26.3 8.5V21.5L15 28 3.7 21.5V8.5Z"/><path class="core" d="M15 9 20.2 12V18L15 21 9.8 18V12Z"/></svg><span class="tag">sensor</span></button>
          <button class="pin-b" type="button" aria-pressed="false" aria-controls="p-dock" aria-label="dock" style="--i:3;--x:.03;--y:.564;--px:.564;--py:.97;--tx:-13px;--ty:calc(var(--rw) * .27)"><svg class="gemdot" viewBox="0 0 30 30" aria-hidden="true"><path d="M15 2 26.3 8.5V21.5L15 28 3.7 21.5V8.5Z"/><path class="core" d="M15 9 20.2 12V18L15 21 9.8 18V12Z"/></svg><span class="tag">dock</span></button>
        </div>
        <ul class="parts" id="parts">
          <li class="part on" id="p-ring"><b class="wide">ring</b>Throws a hoop of green light around the stone and holds it still while the scanner looks.</li>
          <li class="part" id="p-lens"><b class="wide">lens</b>Ten times closer than a jeweler’s loupe, and it never blinks or gets tired.</li>
          <li class="part" id="p-sensor"><b class="wide">sensor</b>Listens to how light leaves the stone. Glass, moissanite and diamond each leave their own trace.</li>
          <li class="part" id="p-dock"><b class="wide">dock</b>One cable to charge it and to save the report. A full charge reads about 400 stones.</li>
        </ul>
      </div>
    </section>
  </div>

  <div class="inside">
    <section class="features" id="features" aria-labelledby="features-title">
      <div class="board">
        <h2 class="wide come" id="features-title">three answers from one scan.</h2>
        <p class="lede come">Four seconds in the ring, one reading at a time.</p>
        <div class="facts" id="facts">
          <article class="fact come" style="--i:0"><div><h3>Authenticity</h3><p class="val wide"><span id="v0">diamond</span></p></div><p class="why">Checks what the stone is made of, and whether it grew in the ground or in a lab.</p></article>
          <article class="fact come" style="--i:1"><div><h3>Weight</h3><p class="val wide num"><span id="v1">1.02</span> ct</p></div><p class="why">Measured from its volume, so a set stone never has to leave the ring.</p></article>
          <article class="fact come" style="--i:2"><div><h3>Quality</h3><p class="val wide"><span id="v2">VS1, F</span></p></div><p class="why">Clarity, color and cut, on the scale your buyers already use.</p></article>
        </div>
        <p class="sr" aria-live="polite" id="said"></p>
      </div>
      <div class="slab come" id="slab"><div class="collar"><div class="screen">
        <div class="well"><img id="stone" src="${media}/gem-1.webp" alt="A cut stone under the scanner’s light" width="560" height="560"><span class="beam" id="beam" aria-hidden="true"></span></div>
        <ul class="log" id="log" aria-label="Scan log"><li><span>stone found</span><b>1</b></li><li><span>light path</span><b>steady</b></li><li><span>growth lines</span><b>natural</b></li><li><span>authenticity</span><b>diamond</b></li><li><span>volume</span><b>58.1 mm³</b></li><li><span>weight</span><b>1.02 ct</b></li><li><span>clarity, color</span><b>VS1, F</b></li></ul>
        <button class="next" id="next" type="button">scan the next stone</button>
      </div></div></div>
    </section>
  </div>

  <section class="pricing" id="pricing" aria-labelledby="pricing-title">
    <div style="grid-column:1/3"><h2 class="wide come" id="pricing-title">how many stones are on your table?</h2>
    <p class="lede come">Every kit has the same scanner inside. Pick the one that keeps up with you.</p></div>
    <div class="lit" aria-hidden="true"><img class="g-pocket" src="${media}/kit-pocket.webp" alt="" loading="lazy"><img class="g-pro" src="${media}/kit-pro-400.webp" data-width="400" data-sharp="${media}/kit-pro.webp" alt="" loading="lazy"><img class="g-lab" src="${media}/kit-lab-400.webp" data-width="400" data-sharp="${media}/kit-lab.webp" alt="" loading="lazy"></div>
    <fieldset class="kits"><legend class="sr">Choose a kit</legend>
      <label class="kit k-pocket"><input type="radio" name="scan-kit" value="Pocket" data-cost="$190"><b class="wide">pocket</b><span class="is">$190. One stone at a time, for buying trips.</span><svg class="hex" viewBox="0 0 30 30" aria-hidden="true"><path d="M15 2 26.3 8.5V21.5L15 28 3.7 21.5V8.5Z"/><path class="core" d="M15 9 20.2 12V18L15 21 9.8 18V12Z"/></svg></label>
      <label class="kit k-pro"><input type="radio" name="scan-kit" value="Pro" data-cost="$390" checked><b class="wide">pro</b><span class="is">$390. A tray an hour, with printed reports.</span><svg class="hex" viewBox="0 0 30 30" aria-hidden="true"><path d="M15 2 26.3 8.5V21.5L15 28 3.7 21.5V8.5Z"/><path class="core" d="M15 9 20.2 12V18L15 21 9.8 18V12Z"/></svg></label>
      <label class="kit k-lab"><input type="radio" name="scan-kit" value="Lab" data-cost="$1,400"><b class="wide">lab</b><span class="is">$1,400. Three scanners that share one record.</span><svg class="hex" viewBox="0 0 30 30" aria-hidden="true"><path d="M15 2 26.3 8.5V21.5L15 28 3.7 21.5V8.5Z"/><path class="core" d="M15 9 20.2 12V18L15 21 9.8 18V12Z"/></svg></label>
    </fieldset>
    <p class="cost wide num" aria-live="polite"><span id="cost">$390</span></p>
    <div class="buy"><a class="wide" href="${escapeHtml(value.href)}" id="buy"><span><span data-slot="cta">${escapeHtml(value.cta)}</span> <span id="tier">pro</span></span></a><p>Paid once. Placeholder product, prices and readings for this template.</p></div>
  </section>
</main>
<footer id="contact"><span><span data-slot="brand">${brand}</span>. Precision beyond value.</span><a href="mailto:hello@example.com">hello@example.com</a></footer>
<div class="cross" id="cross" aria-hidden="true"><div class="xray"><div class="win plain"><div class="hold"></div></div></div><div class="glass"><div class="band"><div class="win"><div class="hold"></div></div><div class="tint"></div><svg id="lines"></svg></div></div></div>
</div>`;
}
export function mount(host, props = {}) {
    let current = props;
    const stage = openStage(host, "scan", () => render(props));
    const apply = () => {
        const value = values(current), logo = stage.$(".logo");
        stage.setText("brand", value.brand);
        stage.setText("cta", value.cta);
        logo.classList.toggle("named", value.brand !== DEFAULTS.brand);
        logo.style.setProperty("--len", String(value.brand.length));
        logo.setAttribute("aria-label", `${value.brand}, back to top`);
        stage.$("#buy").setAttribute("href", value.href);
    };
    apply();
    if (stage.alive) {
        run(stage, values(props).media);
        stage.on(stage.$("#buy"), "click", () => {
            const kit = stage.$(".kit input:checked").value;
            current.onAction?.(kit);
            stage.emit("action", kit);
        });
    }
    return {
        update(next) {
            current = next;
            apply();
        },
        destroy: stage.destroy,
    };
}
const ON = [["on-1080.webp", 1080], ["on.webp", 2160]];
const OFF = [["off-1080.webp", 1080], ["off.webp", 2160]];
const DEVICE = [["device-1000.webp", 1000], ["device.webp", 1889]];
const XRAY = [["xray-1000.webp", 1000], ["xray.webp", 1889]];
const DEVICE_UP = [["device-up.webp", 638]];
const XRAY_UP = [["xray-up.webp", 638]];
const STONES = [
    { picture: "gem-1.webp", kind: "diamond", carats: 1.02, grade: "VS1, F", log: [["stone found", "1"], ["light path", "steady"], ["growth lines", "natural"], ["authenticity", "diamond", 0], ["volume", "58.1 mm³"], ["weight", "1.02 ct", 1], ["clarity, color", "VS1, F", 2]] },
    { picture: "gem-2.webp", kind: "lab-grown", carats: .86, grade: "VVS2, E", log: [["stone found", "2"], ["light path", "steady"], ["growth lines", "layered"], ["authenticity", "lab-grown", 0], ["volume", "49.0 mm³"], ["weight", "0.86 ct", 1], ["clarity, color", "VVS2, E", 2]] },
    { picture: "gem-3.webp", kind: "moissanite", carats: 1.35, grade: "no grade", log: [["stone found", "3"], ["light path", "doubled"], ["growth lines", "none"], ["authenticity", "moissanite", 0], ["volume", "84.1 mm³"], ["weight", "1.35 ct", 1], ["clarity, color", "no grade", 2]] },
];
const clamp = (n, a = 0, b = 1) => Math.min(b, Math.max(a, n));
const span = (n, a, b) => clamp((n - a) / (b - a));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);
function run(stage, media) {
    const { root, fx, $, $$ } = stage;
    const fine = matchMedia("(hover: hover) and (pointer: fine)").matches;
    const phone = matchMedia("(max-width: 700px)");
    /* ---------- Layout facts ---------- */
    const track = $(".hero"), page = $("#stage"), about = $("#about"), aboutTrack = $(".about-track");
    const inside = $(".inside"), features = $("#features"), pricing = $("#pricing"), contact = $("#contact"), bar = $(".bar"), row = $("#parts"), menu = $(".menu");
    const canPin = matchMedia("(max-width: 700px), (min-aspect-ratio: 5/4)");
    let pinned = false, vh = innerHeight, heroTop = 0, heroRun = 1, insideRun = 1, aboutTop = 0;
    function measure() {
        pinned = fx && canPin.matches;
        root.classList.toggle("pin", pinned);
        const probe = document.createElement("div");
        probe.style.cssText = "position:fixed;visibility:hidden;height:100svh;width:0";
        root.append(probe);
        vh = probe.offsetHeight || innerHeight;
        probe.remove();
        // On a phone the parts are a row to swipe, so the keyboard must reach it; elsewhere it is plain text.
        if (phone.matches)
            row.tabIndex = 0;
        else
            row.removeAttribute("tabindex");
        heroTop = Math.min(0, vh - page.offsetHeight);
        aboutTop = Math.min(0, vh - about.offsetHeight);
        page.style.setProperty("--hero-top", heroTop + "px");
        about.style.setProperty("--about-top", aboutTop + "px");
        heroRun = Math.max(1, track.offsetHeight - page.offsetHeight);
        insideRun = Math.max(1, inside.offsetHeight - features.offsetHeight);
    }
    /* ---------- Hero film: the ring grows out of the device, then the stones rise into it ---------- */
    const film = $("#film"), ctx = film.getContext("2d"), go = $("#go");
    const FROM = .02, TO = .84;
    const folder = `${media}/${phone.matches ? "film-m" : "film"}/`;
    const reel = { total: 0, images: [], loaded: 0, need: 6 };
    let position = 0, drawn = "", state = "";
    async function loadReel() {
        if (!fx || stage.saveData)
            return;
        const manifest = await stage.json(`${folder}manifest.json`);
        if (!manifest)
            return; // not downloaded: the stills carry the page
        reel.total = manifest.frames.length;
        reel.images = new Array(reel.total);
        reel.need = Math.min(6, reel.total);
        const order = new Set(); // coarse to fine
        for (const step of [12, 6, 3, 1])
            for (let i = 0; i < reel.total; i += step)
                order.add(i);
        const queue = [...order];
        const worker = async () => {
            for (let i = queue.shift(); i !== undefined; i = queue.shift()) {
                try {
                    reel.images[i] = await stage.picture(folder + manifest.frames[i]);
                    reel.loaded++;
                    drawn = "";
                    wake();
                }
                catch { /* a missing frame is skipped */ }
            }
        };
        await Promise.all(Array.from({ length: 6 }, worker));
    }
    const near = (i, by) => {
        for (let k = i; k >= 0 && k < reel.total; k += by)
            if (reel.images[k])
                return k;
        return -1;
    };
    function draw(p) {
        // Neighbouring frames are blended, so a slow scroll stays smooth with half the frames.
        const f = p * (reel.total - 1);
        let a = near(Math.floor(f), -1), b = near(Math.ceil(f), 1);
        if (a < 0)
            a = b;
        if (b < 0)
            b = a;
        const A = reel.images[a], B = reel.images[b];
        if (!A || !B)
            return;
        const t = a === b ? 0 : Math.round(((f - a) / (b - a)) * 8) / 8, key = a + ":" + b + ":" + t;
        if (key === drawn)
            return;
        drawn = key;
        if (film.width !== A.naturalWidth) {
            film.width = A.naturalWidth;
            film.height = A.naturalHeight;
        }
        ctx.globalCompositeOperation = "copy";
        ctx.globalAlpha = 1 - t;
        ctx.drawImage(A, 0, 0, film.width, film.height);
        if (t) {
            ctx.globalCompositeOperation = "lighter";
            ctx.globalAlpha = t;
            ctx.drawImage(B, 0, 0, film.width, film.height);
        }
        ctx.globalAlpha = 1;
    }
    function showFilm(p) {
        position = p;
        const ready = reel.loaded >= reel.need && reel.total > 0;
        if (ready && p > .002)
            draw(p);
        const next = p >= .997 || (!ready && p > .5) ? "landed" : p <= .003 || !ready ? "" : "playing";
        if (next !== state) {
            state = next;
            page.classList.toggle("playing", next === "playing");
            page.classList.toggle("landed", next === "landed");
        }
    }
    // The headline is wider than the screen on purpose. It rests on the artboard's mark, and as the hero leaves it travels on, so the last word is read too.
    const PRECISION = 1145, WHOLE = 2850;
    function moveHeadline(away) {
        let x;
        if (phone.matches) { // in vw: one word at a time fits the screen
            const w = 15.9 / 200, a = 4, b = 50 - (1205 + 454) * w, c = 96 - WHOLE * w, p = position;
            x = p < .5 ? mix(a, b, smooth(span(p, .08, .44))) : mix(b, c, smooth(span(p, .56, .94)));
        }
        else
            x = mix(mix(1600 - PRECISION - 132, 50, smooth(position)), 1550 - WHOLE, away * (2 - away) * .55 + away * .45);
        page.style.setProperty("--hx", x.toFixed(2));
    }
    let ride = 0;
    const stopRide = () => { stage.cancelFrame(ride); ride = 0; };
    for (const type of ["wheel", "touchstart", "pointerdown", "keydown"])
        stage.on(window, type, stopRide, { passive: true, capture: true });
    function rideTo(y, ms) {
        stopRide();
        const from = scrollY, start = performance.now();
        const step = (now) => {
            const t = clamp((now - start) / ms);
            scrollTo({ top: mix(from, y, t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2), behavior: "instant" });
            ride = t < 1 ? stage.frame(step) : 0;
        };
        ride = stage.frame(step);
    }
    let timed = 0;
    function switchOn() {
        if (state === "landed")
            return goTo("about", true);
        if (pinned)
            return rideTo(stage.pageTop(track) - heroTop + heroRun * .92, 5200);
        if (!fx || reel.loaded < reel.need)
            return goTo("about", fx);
        const start = performance.now();
        stage.cancelFrame(timed);
        const step = (now) => {
            const p = smooth(clamp((now - start) / 5200));
            showFilm(p);
            wake();
            if (p < 1)
                timed = stage.frame(step);
        };
        timed = stage.frame(step);
    }
    stage.on(window, "keydown", (e) => {
        const box = track.getBoundingClientRect();
        if (e.key === "Escape" && pinned && box.top < 0 && box.bottom > vh * .5)
            rideTo(stage.pageTop(root), 1400);
    });
    /* ---------- About: one part named at a time ---------- */
    const pins = $$(".pin-b", about), parts = $$(".part", about);
    function choose(i, scrollRow) {
        pins.forEach((pin, k) => pin.setAttribute("aria-pressed", String(k === i)));
        parts.forEach((part, k) => part.classList.toggle("on", k === i));
        if (scrollRow && phone.matches)
            row.scrollTo({ left: parts[i].offsetLeft - parts[0].offsetLeft, behavior: fx ? "smooth" : "instant" });
    }
    pins.forEach((pin, i) => stage.on(pin, "click", () => choose(i, true)));
    stage.on(row, "scroll", () => {
        if (!phone.matches)
            return;
        const w = parts[1].offsetLeft - parts[0].offsetLeft, end = row.scrollLeft > row.scrollWidth - row.clientWidth - 6;
        const i = end ? parts.length - 1 : clamp(Math.round(row.scrollLeft / w), 0, parts.length - 1);
        if (!parts[i].classList.contains("on"))
            choose(i, false);
    }, { passive: true });
    /* ---------- The crossing: a band of the hero's plasma glass scans the page ----------
       Two copies of About are laid exactly over the real one. The first is what the scanner saw (outlines and contour lines on the
       dark read-out) and shows above the band. The second is seen through the glass, magnified, inside the band. Only transforms move. */
    const cross = $("#cross"), xWin = $(".xray .win"), xHold = $(".xray .hold"), gBand = $(".band"), gHold = $(".glass .hold"), svg = $("#lines");
    let copies = [], B = 180, sag = 40, plasma = null;
    function buildCrossing() {
        if (!fx)
            return;
        cross.inert = true;
        copies = [xHold, gHold].map((hold) => {
            const copy = about.cloneNode(true);
            // Nothing in a copy may be found by its id, or point at the real section.
            for (const element of [copy, ...$$("*", copy)])
                for (const name of ["id", "aria-labelledby", "aria-controls"])
                    element.removeAttribute(name);
            copy.classList.add("drawn");
            copy.style.cssText = "";
            const picture = $("img", copy);
            picture.loading = "eager";
            picture.alt = "";
            hold.replaceChildren(copy);
            return copy;
        });
    }
    function matchCopies() {
        for (const copy of copies) {
            $$(".pin-b", copy).forEach((pin, i) => pin.setAttribute("aria-pressed", pins[i].getAttribute("aria-pressed")));
            $$(".part", copy).forEach((part, i) => part.classList.toggle("on", parts[i].classList.contains("on")));
            $(".parts", copy).scrollLeft = row.scrollLeft;
        }
    }
    function shapeBand() {
        const w = innerWidth;
        B = clamp(vh * .25, 150, 240);
        sag = Math.min(B * .3, w * .06);
        cross.style.setProperty("--H", vh + "px");
        cross.style.setProperty("--B", B + "px");
        for (const copy of copies)
            copy.style.height = about.offsetHeight + "px";
        const arch = (x) => sag * Math.pow((2 * x) / w - 1, 2), top = [], low = [];
        for (let i = 0; i <= 40; i++) {
            const x = (w * i) / 40;
            top.push([x, arch(x)]);
            low.push([x, arch(x) + B - sag]);
        }
        cross.style.setProperty("--arc", `polygon(${[...top, ...low.slice().reverse()].map(([x, y]) => `${x.toFixed(1)}px ${y.toFixed(1)}px`).join(",")})`);
        // Long, flat, wandering loops: the same drawing the plasma makes in the hero.
        let seed = 7;
        const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
        const at = ([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`;
        const middle = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
        let loops = "";
        const count = Math.round(w / 95) + 7, k = 14;
        for (let n = 0; n < count; n++) {
            const cx = rnd() * w * 1.3 - w * .15, cy = mix(.12, .88, rnd()) * (B - sag), rx = mix(50, 190, rnd()), ry = Math.min(mix(5, 24, rnd()), cy - 4, B - sag - cy - 4), pts = [];
            if (ry < 3)
                continue;
            for (let i = 0; i < k; i++) {
                const a = (i / k) * Math.PI * 2, r = 1 + (rnd() - .5) * .34, x = cx + Math.cos(a) * rx * r;
                pts.push([x, clamp(cy + Math.sin(a) * ry * (1 + (rnd() - .5) * .9), 3, B - sag - 3) + arch(clamp(x, 0, w))]);
            }
            let d = "";
            pts.forEach((p, i) => { const m = middle(p, pts[(i + 1) % k]); d += i ? `Q${at(p)} ${at(m)}` : `M${at(m)}`; });
            d += `Q${at(pts[0])} ${at(middle(pts[0], pts[1]))}Z`;
            loops += `<path class="plasma" d="${d}" opacity="${mix(.45, 1, rnd()).toFixed(2)}"/>`;
        }
        const line = (points) => "M" + points.map(at).join("L");
        const halo = (points, widths, opacity) => widths.map((s) => `<path class="halo" d="${line(points)}" stroke-width="${s}" opacity="${opacity}"/>`).join("");
        svg.innerHTML = `<g>${halo(low, [180, 150, 124, 100, 80, 62, 46, 33, 22, 14, 8], ".075")}${halo(top, [90, 64, 42, 24, 12], ".05")}</g><g class="move">${loops}</g><path class="edge" d="${line(low)}"/><path class="edge" d="${line(top)}" style="stroke-width:1.4;opacity:.8"/>`;
        plasma = $(".move", svg);
    }
    let crossing = false, lastT = -1;
    function scan(t) {
        // To .2: time to read. .2 to .72: the band goes down. Then the scanned page is held, and gives way to the read-out.
        const k = span(t, .2, .72), on = k > 0 && t < .885;
        if (on !== crossing) {
            crossing = on;
            cross.classList.toggle("crossing", on);
            if (on)
                matchCopies();
        }
        features.classList.toggle("awake", t >= .76);
        if (!on || t === lastT)
            return;
        lastT = t;
        const y = mix(-B - 60, vh + 60, k), cut = Math.min(vh, y + B / 2), c = y + B / 2;
        xWin.style.transform = `translateY(${(cut - vh).toFixed(1)}px)`;
        xHold.style.transform = `translateY(${(vh - cut + aboutTop).toFixed(1)}px)`;
        gBand.style.transform = `translateY(${y.toFixed(1)}px)`;
        gHold.style.transform = `translateY(${(B / 2).toFixed(1)}px) scale(1.025, 1.26) translateY(${(-c + aboutTop).toFixed(1)}px)`;
        if (plasma)
            plasma.style.transform = `translateX(${((k - .5) * innerWidth * -.16).toFixed(1)}px)`;
        xWin.style.opacity = (1 - smooth(span(t, .79, .875))).toFixed(3);
    }
    /* ---------- Sharp pictures: the stills in the page give way to the files that fit this screen ---------- */
    async function sharpen(target, files, width) {
        const [name] = files.find((file) => file[1] * 1.3 >= width * devicePixelRatio) ?? files[files.length - 1];
        const source = `${media}/${name}`, attribute = target instanceof HTMLImageElement ? "src" : "srcset";
        if (target.dataset["file"] === name || target.getAttribute(attribute) === source)
            return;
        target.dataset["file"] = name;
        try {
            await stage.picture(source);
            if (target.dataset["file"] !== name)
                return;
            target.setAttribute(attribute, source);
            target.closest(".plain")?.classList.remove("plain");
        }
        catch { /* not downloaded: the still stays */ }
    }
    function sharpenAll() {
        const wide = page.querySelector(".dev").offsetWidth;
        void sharpen($(".dev .on"), ON, wide);
        void sharpen($(".dev .off"), OFF, wide);
        const lying = $("#rig").offsetWidth;
        [about, ...copies].forEach((section, i) => {
            if (phone.matches)
                void sharpen($("source", section), i === 1 ? XRAY_UP : DEVICE_UP, lying);
            else
                void sharpen($("img", section), i === 1 ? XRAY : DEVICE, lying);
        });
    }
    /* ---------- Features: the read-out ---------- */
    const vals = [$("#v0"), $("#v1"), $("#v2")], log = $("#log"), stone = $("#stone"), beam = $("#beam"), facts = $("#facts"), said = $("#said");
    let at = 0, reading = 0;
    const wait = (ms) => new Promise((resolve) => { stage.later(resolve, ms); });
    function rowOf([label, value]) {
        const li = document.createElement("li"), s = document.createElement("span"), v = document.createElement("b");
        s.textContent = label;
        v.textContent = value;
        li.append(s, v);
        return li;
    }
    function setText(slot, text) {
        slot.textContent = text;
        if (fx)
            slot.animate({ transform: ["translateY(.5em)", "none"], opacity: [0, 1] }, { duration: 450, easing: "cubic-bezier(.16, 1, .3, 1)" });
    }
    function setWeight(carats) {
        if (!fx) {
            vals[1].textContent = carats.toFixed(2);
            return;
        }
        const start = performance.now(), mine = reading;
        const step = (now) => {
            if (mine !== reading)
                return;
            const t = clamp((now - start) / 900);
            vals[1].textContent = (carats * (1 - Math.pow(1 - t, 3))).toFixed(2);
            if (t < 1)
                stage.frame(step);
        };
        stage.frame(step);
    }
    function setFact(fact, s) {
        if (fact === 0)
            setText(vals[0], s.kind);
        else if (fact === 1)
            setWeight(s.carats);
        else
            setText(vals[2], s.grade);
    }
    async function readStone(i, first) {
        const mine = ++reading, s = STONES[i];
        at = i;
        if (!first) {
            stone.src = `${media}/${s.picture}`;
            said.textContent = `Stone ${i + 1}: ${s.kind}, ${s.carats.toFixed(2)} carats, ${s.grade}.`;
        }
        if (!fx) {
            log.replaceChildren(...s.log.map(rowOf));
            for (const fact of [0, 1, 2])
                setFact(fact, s);
            return;
        }
        log.replaceChildren();
        facts.classList.remove("run");
        vals[0].textContent = "–";
        vals[1].textContent = "0.00";
        vals[2].textContent = "–";
        if (!first)
            stone.animate({ transform: ["translateY(-46%) rotate(-40deg) scale(.7)", "none"], opacity: [0, 1] }, { duration: 700, easing: "cubic-bezier(.16, 1, .3, 1)" });
        await wait(first ? 350 : 250);
        if (mine !== reading)
            return;
        facts.classList.add("run");
        beam.animate([{ transform: "translateY(-100%)", opacity: 1 }, { transform: "none", opacity: 1, offset: .9 }, { transform: "none", opacity: 0 }], { duration: 1500, easing: "cubic-bezier(.65, 0, .35, 1)" });
        for (const line of s.log) {
            const li = rowOf(line);
            log.append(li);
            const h = li.offsetHeight; // the new line pushes the older ones up into the dark
            for (const old of $$("li", log))
                old.animate({ transform: [`translateY(${h}px)`, "none"] }, { duration: 380, easing: "cubic-bezier(.16, 1, .3, 1)" });
            li.animate({ opacity: [0, 1] }, { duration: 260 });
            if (line[2] !== undefined)
                setFact(line[2], s);
            await wait(line[2] === undefined ? 300 : 460);
            if (mine !== reading)
                return;
        }
    }
    stage.on($("#next"), "click", () => void readStone((at + 1) % STONES.length, false));
    /* ---------- Things that happen once ---------- */
    const rig = $("#rig"), slab = $("#slab");
    let waiting = fx ? [...$$(".come"), rig] : [], started = false;
    function reveal(awake) {
        if (!waiting.length)
            return;
        const now = waiting.filter((el) => {
            if (features.contains(el) && !awake)
                return false;
            const r = el.getBoundingClientRect();
            return r.top < vh * .86 && r.bottom > 0;
        });
        now.forEach((el, i) => { el.style.transitionDelay = el === rig ? "" : i * .06 + "s"; el.classList.add(el === rig ? "drawn" : "seen"); });
        if (now.length)
            waiting = waiting.filter((el) => !now.includes(el));
        if (!started && now.some((el) => el === slab || facts.contains(el))) {
            started = true;
            void readStone(0, true);
        }
    }
    /* ---------- Navigation ---------- */
    const links = new Map($$(".menu a:not(.home)").map((a) => [a.hash.slice(1), a]));
    const mark = $(".mark"), logo = $(".logo"), shop = $(".shop"), rowX = new Map();
    let shown;
    function placeRow() {
        // Where each link of the artboard's column goes when the bar lies flat.
        const w = innerWidth, box = menu.getBoundingClientRect();
        bar.style.setProperty("--small", (clamp(w * .15, 128, 200) / logo.offsetWidth).toFixed(3));
        if (phone.matches)
            return placeMark();
        let x = w - shop.offsetWidth - (w * 50) / 1600 - 34;
        for (const a of [...links.values()].reverse()) {
            x -= a.offsetWidth;
            a.style.setProperty("--rx", (x - box.left).toFixed(1) + "px");
            a.style.setProperty("--ry", (31 - box.top - a.offsetTop - a.offsetHeight / 2).toFixed(1) + "px");
            rowX.set(a, x - box.left);
            x -= 30;
        }
        placeMark();
    }
    function placeMark() {
        // The logo's thick underline is the only marker in the design, so it marks the section too.
        const a = shown ? links.get(shown) : undefined;
        if (!a || !root.classList.contains("past")) {
            mark.style.opacity = "0";
            return;
        }
        mark.style.opacity = "1";
        mark.style.transform = phone.matches
            ? `translate(${a.offsetLeft + a.offsetWidth * .2}px, 0px) scaleX(${(a.offsetWidth * .6) / 100})`
            : `translate(${rowX.get(a) ?? 0}px, ${42 - menu.getBoundingClientRect().top}px) scaleX(${a.offsetWidth / 100})`;
    }
    function setCurrent(id) {
        if (id === shown)
            return;
        shown = id;
        links.forEach((a, key) => { if (key === id)
            a.setAttribute("aria-current", "true");
        else
            a.removeAttribute("aria-current"); });
        placeMark();
    }
    const stops = {
        top: () => stage.pageTop(root),
        about: () => stage.pageTop(aboutTrack),
        features: () => stage.pageTop(inside) + (fx ? insideRun : 0),
        pricing: () => stage.pageTop(pricing),
        contact: () => stage.pageTop(contact),
    };
    function goTo(id, soft) {
        const stop = stops[id];
        if (!stop)
            return;
        stopRide();
        scrollTo({ top: stop(), behavior: soft && fx ? "smooth" : "instant" });
    }
    for (const a of $$("a"))
        stage.on(a, "click", (e) => {
            // Read when pressed: the main button's link is a prop.
            const id = a.getAttribute("href")?.match(/^#(.+)$/)?.[1];
            if (!id || !stops[id] || e.metaKey || e.ctrlKey || e.shiftKey)
                return;
            e.preventDefault();
            if (a === go && fx)
                return switchOn();
            stage.visit(id);
            goTo(id, true);
            const target = root.querySelector(`#${id}`);
            if (target) {
                target.tabIndex = -1;
                target.focus({ preventScroll: true });
            }
        });
    stage.on(window, "popstate", () => goTo(location.hash.slice(1), false));
    // About and Features share one screen while the crossing runs: the Tab key brings the one it enters into view.
    const progress = () => (fx ? clamp(-inside.getBoundingClientRect().top / insideRun) : 1);
    const enters = (e, section) => fx && e.target !== section && e.target.matches(":focus-visible");
    stage.on(features, "focusin", (e) => { if (enters(e, features) && progress() < .88)
        goTo("features", false); });
    stage.on(about, "focusin", (e) => { if (enters(e, about) && progress() > .2)
        goTo("about", false); });
    /* ---------- One loop: reads the scroll, writes the page, sleeps when nothing moves ---------- */
    let frame = 0;
    const lean = { x: 0, y: 0, tx: 0, ty: 0 };
    const wake = () => { if (!frame)
        frame = stage.frame(tick); };
    function tick() {
        frame = 0;
        let busy = false;
        const whole = root.getBoundingClientRect(), hero = track.getBoundingClientRect(), a = about.getBoundingClientRect(), i = inside.getBoundingClientRect(), price = pricing.getBoundingClientRect().top;
        root.classList.toggle("away", whole.bottom <= 0 || whole.top >= vh);
        if (pinned) {
            // The film always comes to rest on a real frame: half-way blends are only for movement, where the eye cannot see the double stones.
            const last = Math.max(1, reel.total - 1), target = Math.round(span((heroTop - hero.top) / heroRun, FROM, TO) * last) / last;
            const next = Math.abs(target - position) < .0015 ? target : position + (target - position) * .18;
            if (next !== position || !drawn)
                showFilm(next);
            busy ||= next !== target;
        }
        const gone = clamp((Math.min(vh, page.offsetHeight) - hero.bottom) / page.offsetHeight); // how much of the hero has left the screen
        if (fx && hero.bottom > 0)
            moveHeadline(smooth(span(gone, .04, .66)));
        if (fx && fine) {
            lean.x += (lean.tx - lean.x) * .07;
            lean.y += (lean.ty - lean.y) * .07;
            if (hero.bottom > 0) {
                page.style.setProperty("--mx", lean.x.toFixed(3));
                page.style.setProperty("--my", lean.y.toFixed(3));
            }
            busy ||= Math.abs(lean.tx - lean.x) + Math.abs(lean.ty - lean.y) > .004;
        }
        const t = progress();
        if (fx) {
            about.style.setProperty("--come", (1 - smooth(span(vh - a.top, vh * .1, vh * .96))).toFixed(3));
            scan(t);
            reveal(t > .87);
        }
        setCurrent(price < vh * .5 ? "pricing" : (fx ? t > .5 : i.top < vh * .5) ? "features" : a.top < vh * .4 ? "about" : null);
        const past = phone.matches ? hero.bottom < vh * .35 : gone > .12;
        if (past !== root.classList.contains("past")) {
            root.classList.toggle("past", past);
            placeMark();
        }
        // The bar is scanned along with the page: it turns dark when the band has gone under it.
        const edge = phone.matches ? vh - 40 : 34, scanned = fx ? t > 0 && mix(-B - 60, vh + 60, span(t, .2, .72)) + B / 2 > edge : i.top < edge;
        root.classList.toggle("night", scanned && price > edge);
        if (busy)
            wake();
    }
    stage.on(window, "scroll", wake, { passive: true });
    if (fx && fine) {
        const kits = $$(".kit");
        stage.on(window, "pointermove", (e) => {
            lean.tx = (e.clientX / innerWidth) * 2 - 1;
            lean.ty = (e.clientY / innerHeight) * 2 - 1;
            wake();
            const box = pricing.getBoundingClientRect();
            if (box.top > innerHeight || box.bottom < 0)
                return;
            for (const kit of kits) { // the lamp inside each card leans to the pointer
                const r = kit.getBoundingClientRect();
                kit.style.setProperty("--lx", clamp((e.clientX - r.left - r.width / 2) / r.width, -1, 1).toFixed(3));
                kit.style.setProperty("--ly", clamp((e.clientY - r.top - r.height / 2) / r.height, -1, 1).toFixed(3));
            }
        }, { passive: true });
    }
    /* ---------- Pricing ---------- */
    const cost = $("#cost"), tier = $("#tier");
    let roll = 0;
    for (const choice of $$(".kit input"))
        stage.on(choice, "change", async () => {
            const mine = ++roll;
            tier.textContent = choice.value.toLowerCase();
            for (const animation of cost.getAnimations())
                animation.cancel();
            if (fx)
                await cost.animate({ transform: ["none", "translateY(-115%)"] }, { duration: 150, easing: "ease-in", fill: "forwards" }).finished.catch(() => undefined);
            if (mine !== roll || stage.signal.aborted)
                return;
            cost.textContent = choice.dataset["cost"] ?? "";
            for (const animation of cost.getAnimations())
                animation.cancel();
            if (fx)
                cost.animate({ transform: ["translateY(115%)", "none"] }, { duration: 380, easing: "cubic-bezier(.16, 1, .3, 1)" });
        });
    /* ---------- Start ---------- */
    let ready = false;
    function layout() { measure(); if (fx)
        shapeBand(); lastT = -1; placeRow(); if (ready)
        sharpenAll(); wake(); }
    buildCrossing();
    layout();
    let width = innerWidth;
    // A phone's address bar only changes the height: ignore that, so the page never jumps mid-scroll.
    stage.on(window, "resize", () => { if (innerWidth !== width || fine) {
        width = innerWidth;
        layout();
    } });
    stage.fontsReady(layout);
    stage.sharpen();
    stage.loaded(() => {
        ready = true;
        sharpenAll();
        void loadReel();
        for (const { picture } of STONES.slice(1))
            stage.picture(`${media}/${picture}`).catch(() => undefined);
        stage.frame(() => goTo(location.hash.slice(1), false));
    });
}
