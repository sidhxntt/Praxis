/**
 * DUCK · landing page for a small creative studio.
 *
 * A rubber duck goes down a slide and up into a storm of pink confetti as the
 * visitor scrolls (a film whose frames sit closer together where it is fast);
 * the confetti covers About, turns black and becomes Features; three panels in
 * one pile are the three plans.
 *
 * render() is its whole markup as HTML (pure; it runs on the server), mount()
 * starts the film and the events on it, and the wrappers beside this file do
 * nothing else.
 */
import { EARLY_MOTION, escapeHtml, openStage, resetCss } from "./template-kit";
export const DEFAULTS = {
    brand: "Fly Duck",
    cta: "Let’s talk",
    href: "#contact",
    media: "/templates-media/duck",
};
const CSS = `
@font-face{font-family:"Archivo";font-style:normal;font-weight:100 900;font-stretch:62% 125%;font-display:swap;src:url("/fonts/archivo/archivo-latin-ext-wdth-normal.woff2") format("woff2");unicode-range:U+D,U+20,U+A0,U+100-130,U+132-151,U+154-17F,U+18F,U+192,U+19D,U+1A0-1A1,U+1AF-1B0,U+1C4-1DC,U+1E6-1E7,U+1EA-1EB,U+1FA-21B,U+22A-22D,U+230-233,U+237,U+259,U+272,U+2B9-2BA,U+2BC,U+2C7,U+2C9,U+2DD,U+300-301,U+303-304,U+308-309,U+323,U+1E24-1E25,U+1E62-1E63,U+1E6C-1E6D,U+1E80-1E85,U+1E9E,U+1EF2-1EF9,U+2020,U+20A1,U+20A3-20A4,U+20A6-20A7,U+20A9,U+20AB,U+20AD,U+20B1-20B2,U+20B5,U+20B9-20BA,U+20BC-20BD,U+2113}
@font-face{font-family:"Archivo";font-style:normal;font-weight:100 900;font-stretch:62% 125%;font-display:swap;src:url("/fonts/archivo/archivo-latin-wdth-normal.woff2") format("woff2");unicode-range:U+D,U+20-7E,U+A0-FF,U+131,U+152-153,U+1D5-1D8,U+1DB-1DC,U+1FA-1FB,U+22A-22D,U+2BC,U+2C6,U+2DA,U+2DC,U+300-304,U+308-30A,U+323,U+1EA0-1EA1,U+1EA4-1EAD,U+1EB8-1EB9,U+1EBE-1EC7,U+1ECC-1ECD,U+1ED0-1ED9,U+2009,U+2013-2014,U+2018-201A,U+201C-201E,U+2022,U+2026,U+2032-2033,U+2039-203A,U+2044,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF}
@font-face{font-family:"Raleway";font-style:normal;font-weight:100 900;font-display:swap;src:url("/fonts/raleway/raleway-latin-ext-wght-normal.woff2") format("woff2");unicode-range:U+0,U+D,U+20,U+A0,U+100-130,U+132-151,U+154-17E,U+18F,U+192,U+1A0-1A1,U+1AF-1B0,U+1C4-1CC,U+1E6-1E7,U+1EA-1EB,U+1F1-1F5,U+1FA-21B,U+22A-22D,U+230-233,U+237,U+259,U+2B9-2BA,U+2BC,U+2BE-2BF,U+2C7-2CC,U+2DD,U+300-301,U+303-304,U+308-309,U+323,U+1E08-1E09,U+1E0C-1E0F,U+1E14-1E17,U+1E1C-1E1D,U+1E20-1E21,U+1E24-1E25,U+1E2A-1E2B,U+1E2E-1E2F,U+1E36-1E37,U+1E3A-1E3B,U+1E42-1E49,U+1E4C-1E53,U+1E5A-1E5B,U+1E5E-1E69,U+1E6C-1E6F,U+1E78-1E7B,U+1E80-1E85,U+1E8E-1E8F,U+1E92-1E93,U+1E97,U+1E9E,U+1EF2-1EF9,U+2020,U+20A1,U+20A3-20A4,U+20A6-20A7,U+20A9,U+20AB,U+20AD-20AE,U+20B1-20B2,U+20B4-20B5,U+20B8-20BA,U+20BC-20BD,U+2113}
@font-face{font-family:"Raleway";font-style:normal;font-weight:100 900;font-display:swap;src:url("/fonts/raleway/raleway-latin-wght-normal.woff2") format("woff2");unicode-range:U+0,U+D,U+20-7E,U+A0-FF,U+131,U+152-153,U+1FA-1FB,U+22A-22D,U+2BB-2BC,U+2C6,U+2DA,U+2DC,U+300-304,U+308-30A,U+323,U+327,U+1E08-1E09,U+1E2E-1E2F,U+1E4C-1E4F,U+1EA0-1EA1,U+1EA4-1EAD,U+1EB8-1EB9,U+1EBE-1EC7,U+1ECC-1ECD,U+1ED0-1ED9,U+2002,U+2009,U+200B,U+2013-2014,U+2018-201A,U+201C-201E,U+2022,U+2026,U+2032-2033,U+2039-203A,U+2044,U+20AC,U+2122,U+2212,U+2215}
@keyframes duck-header-in { from { transform: translateY(-80px); } }
@keyframes duck-pop { from { scale: 0; } }
@keyframes duck-drop { from { transform: translateY(-70vh) rotate(38deg) scale(1.5); } 62% { transform: translateY(0) rotate(-3deg) scale(1); } 74% { transform: scale(1.045, .955); } to { transform: none; } }
@keyframes duck-wait { from { visibility: hidden; } }
[data-template="duck"] {
  & {
    --pink: #e37da6; --hot: #e3308f; --pale: #f8c4de; --grey: #2a2a2a; --ink: #121212;
    --text: "Raleway", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
    --slab: "Archivo", "Arial Black", ui-sans-serif, system-ui, sans-serif;
    --arrive: cubic-bezier(.16, 1, .3, 1); --cross: cubic-bezier(.65, 0, .35, 1);
    --u: calc(100vw / 1600);
    --v: clamp(.9px, 100vw / 1600, 1.25px);         /* the header's own unit: it stops shrinking while it can still be read */
    --bar: calc(32 * var(--v)); --open: calc(312 * var(--v)); --shut: calc(130 * var(--v));
  }
  * { box-sizing: border-box; margin: 0; }
  & { -webkit-text-size-adjust: 100%; }
  & { background: #000; color: #fff; font-family: var(--text); font-weight: 500; line-height: 1.4; letter-spacing: -.02em; -webkit-font-smoothing: antialiased; overflow-x: clip; }
  a { color: inherit; } button { font: inherit; letter-spacing: inherit; color: inherit; background: none; border: 0; padding: 0; cursor: pointer; }
  img, svg, canvas { display: block; }
  h1, h2, h3, p { font-weight: inherit; }
  .num { font-variant-numeric: lining-nums tabular-nums; }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  .slab { font-family: var(--slab); font-weight: 900; font-stretch: 125%; text-transform: uppercase; letter-spacing: -.035em; line-height: .9; }
  :focus-visible { outline: 3px solid #fff; outline-offset: 3px; }
  main [tabindex="-1"]:focus { outline: none; }

  /* ---------- Header: the artboard's logo, pink button and grey Menu block. The grey block opens into the three links ---------- */
  .logo, .talk, .nav { position: fixed; z-index: 30; }
  .logo { left: calc(20 * var(--u)); top: calc(14 * var(--u)); width: calc(50 * var(--v)); height: calc(50 * var(--v)); }
  .logo svg { width: 100%; height: 100%; fill: #fff; transition: fill .25s; } .logo g { fill: #000; transition: fill .25s; }
  &.on-light .logo svg { fill: #000; } &.on-light .logo g { fill: #fff; } &.on-light .logo:focus-visible, &.on-light .talk:focus-visible { outline-color: #000; }
  .talk, .nav { top: calc(20 * var(--u)); height: var(--bar); font-size: calc(16 * var(--v)); line-height: 1; font-weight: 400; }
  .talk { right: calc(20 * var(--u) + var(--open) + 10 * var(--v)); width: calc(193 * var(--v)); background: var(--pink); color: var(--ink); text-decoration: none; }
  .talk svg { position: absolute; left: calc(10 * var(--v)); top: 50%; translate: 0 -50%; width: calc(16 * var(--v)); height: auto; }
  .talk span { position: absolute; left: calc(66 * var(--v)); top: 50%; translate: 0 -50%; white-space: nowrap; }
  .talk:hover { background: #f29bbd; }
  .nav { right: calc(20 * var(--u)); width: var(--open); background: var(--grey); color: #fff; }
  .nav .lines { position: absolute; left: calc(10 * var(--v)); top: 50%; width: calc(26 * var(--v)); height: 4px; margin-top: -2px; border-block: 1px solid currentColor; }
  .nav .menu { position: absolute; right: 0; top: 0; width: var(--shut); height: 100%; text-align: right; padding-right: calc(10 * var(--v)); visibility: hidden; }
  .nav ul { position: absolute; inset: 0 0 0 calc(46 * var(--v)); list-style: none; padding: 0; display: flex; justify-content: space-between; padding-right: calc(4 * var(--v)); }
  .nav li { position: relative; }
  .nav li a { position: relative; z-index: 1; height: 100%; padding: 0 calc(14 * var(--v)) calc(1 * var(--v)); display: grid; place-items: center; text-decoration: none; transition: color .3s; }
  .nav li a[aria-current] { color: var(--ink); } .nav li a:focus-visible { outline-offset: -3px; }
  .nav .drop { position: absolute; left: 0; top: 50%; width: 100px; height: calc(26 * var(--v)); margin-top: calc(-13 * var(--v)); border-radius: 50%; background: radial-gradient(60% 70% at 40% 40%, #ffc4da, var(--pink) 80%); opacity: 0; }

  /* ---------- Hero: the artboard, 1600 x 1000. Only the picture window takes up spare height ---------- */
  .stage { --H: clamp(760 * var(--u), 100svh, 1240 * var(--u)); position: relative; height: var(--H); overflow: hidden; background: #000; isolation: isolate; }
  .abs { position: absolute; }
  .note { font-size: max(calc(12 * var(--u)), 11px); font-weight: 400; line-height: 1.17; top: calc(24 * var(--u)); margin-top: -.2em; white-space: nowrap; }
  .n1 { left: calc(580 * var(--u)); } .n2 { left: calc(780 * var(--u)); }
  .win { --t0: calc(73 * var(--u)); --b0: calc(12 * var(--u)); --t1: calc(318 * var(--u)); --b1: calc(12 * var(--u)); left: calc(10 * var(--u)); right: calc(10 * var(--u)); top: var(--t1); bottom: var(--b1); overflow: hidden; background: #b9489c; }
  .pic { position: absolute; inset: 0; }
  .pic > *, .pic img { position: absolute; inset: 0; width: 100%; height: 100%; }
  .pic img { object-fit: cover; object-position: 50% 25%; }
  .pic .start, .pic canvas { display: none; }
  .grain { position: absolute; inset: 0; pointer-events: none; }
  .fly { left: calc(20 * var(--u)); top: calc(160 * var(--u)); width: calc(110 * var(--u)); height: calc(70 * var(--u)); overflow: visible; }
  .duck { left: calc(568 * var(--u)); top: calc(160 * var(--u)); width: calc(1012 * var(--u)); height: calc(140 * var(--u)); }
  .duck svg { position: absolute; top: 0; height: 100%; width: auto; overflow: visible; }
  .duck svg, .fly path { fill: #fff; }
  .say { left: calc(20 * var(--u)); top: calc(250 * var(--u)); width: calc(217 * var(--u)); font-weight: 600; font-size: calc(20 * var(--u)); line-height: 1; margin-top: -.143em; }
  .go { left: calc(522 * var(--u)); top: calc(260 * var(--u)); width: calc(40 * var(--u)); height: calc(40 * var(--u)); color: #fff; }
  .go::before { content: ""; position: absolute; left: 50%; top: 50%; width: max(100%, 48px); height: max(100%, 48px); translate: -50% -50%; }
  .go svg { width: 100%; height: 100%; } .go:focus-visible { border-radius: 50%; }
  .push { display: none; }

  /* ---------- About: the scene's own wall, a short manifesto, and one word too big for the page ---------- */
  .about { position: relative; min-height: 100svh; overflow: hidden; isolation: isolate; color: #000; padding: calc(118 * var(--u)) calc(20 * var(--u));
    background: radial-gradient(78% 110% at 18% -8%, #fbcfe9 0%, #f0a9d6 34%, rgb(226 122 187 / .7) 60%, transparent 88%), linear-gradient(100deg, #8d2a7f 0%, #c23f97 40%, #c42a7f 72%, #98115a 100%); }
  .about h2 { position: relative; z-index: 2; margin-left: -.055em; font-size: clamp(44px, 8.7vw, 165px); }
  .about .claim { position: relative; z-index: 2; margin-top: clamp(20px, 2.2vw, 38px); width: min(27em, 90vw); font-size: clamp(17px, 1.44vw, 25px); font-weight: 600; line-height: 1.28; }
  .quack { left: calc(10 * var(--u)); bottom: calc(26 * var(--u)); width: calc(1700 * var(--u)); height: auto; overflow: visible; fill: #000; z-index: 0; }
  .honk { z-index: 1; right: calc(150 * var(--u)); bottom: calc(258 * var(--u)); width: auto; height: min(calc(610 * var(--u)), 62svh); }

  /* ---------- Features: a track list, and the picture it drops on the word ---------- */
  .features { position: relative; overflow: clip; min-height: 100svh; background: #000; color: #fff; padding: max(calc(100 * var(--u)), 80px) calc(10 * var(--u)) calc(40 * var(--u)); display: flex; flex-direction: column; isolation: isolate; }
  .word { position: relative; z-index: 2; margin: 0 calc(4 * var(--u)); }
  .word > svg { width: 100%; height: auto; fill: #fff; }
  .drops { position: absolute; inset: 0; pointer-events: none; }
  .drops img { position: absolute; top: 50%; left: var(--x); width: calc(196 * var(--u)); aspect-ratio: 4 / 5; object-fit: cover; translate: -50% -45%; rotate: var(--r); box-shadow: 0 calc(26 * var(--u)) calc(50 * var(--u)) calc(-14 * var(--u)) #000; opacity: 0; }
  .drops img.on { opacity: 1; }
  .feat-top { display: flex; justify-content: space-between; align-items: end; gap: 24px; padding: calc(66 * var(--u)) calc(10 * var(--u)) calc(16 * var(--u)); font-size: clamp(15px, 1.25vw, 21px); font-weight: 600; line-height: 1.2; position: relative; z-index: 3; }
  .feat-top span { font-size: max(calc(12 * var(--u)), 12px); font-weight: 400; color: #cfcfcf; }
  .list { list-style: none; padding: 0; margin: 0; flex: 1; display: flex; flex-direction: column; }
  .list li { flex: 1; display: flex; border-top: 1px solid #3a3a3a; }
  .list button { position: relative; isolation: isolate; width: 100%; min-height: 56px; text-align: left; display: grid; grid-template-columns: calc(558 * var(--u)) 1fr auto; align-items: center; padding: 6px calc(10 * var(--u)); transition: color .2s; }
  .list button::before { content: ""; position: absolute; inset: -1px 0 0; z-index: -1; background: var(--pink); clip-path: inset(50% 0); transition: clip-path .4s var(--arrive); }
  .list button[aria-pressed="true"] { color: #000; } .list button[aria-pressed="true"]::before { clip-path: inset(0); }
  .list b { font-weight: 600; font-size: clamp(26px, 3.1vw, 58px); line-height: 1; letter-spacing: -.035em; transition: translate .5s var(--arrive); }
  .list button[aria-pressed="true"] b { translate: calc(14 * var(--u)) 0; }
  .list .line { font-size: clamp(15px, 1.2vw, 20px); font-weight: 500; line-height: 1.25; } .list .time { font-size: clamp(14px, 1vw, 17px); font-weight: 500; }
  .list button:focus-visible { outline-offset: -4px; } .list button[aria-pressed="true"]:focus-visible { outline-color: #000; }

  /* ---------- Pricing: three panels in one pile. The chosen one is on top ---------- */
  .pricing { position: relative; overflow: hidden; color: #000; padding: calc(98 * var(--u)) calc(20 * var(--u)) calc(64 * var(--u)); background: radial-gradient(80% 60% at 30% 0%, #fff 0%, #ffeef7 45%, #fbdcec 100%); }
  .pricing h2 { font-size: clamp(42px, 5.4vw, 104px); margin-left: -.05em; white-space: nowrap; }
  .price-top { display: grid; grid-template-columns: auto minmax(0, 22em); justify-content: space-between; align-items: end; gap: 24px; }
  .price-top p { font-size: clamp(16px, 1.25vw, 21px); font-weight: 600; line-height: 1.28; }
  .pile { --strip: calc(112 * var(--u)); --ph: calc(500 * var(--u)); position: relative; border: 0; padding: 0; min-width: 0; margin-top: calc(38 * var(--u)); height: calc(var(--strip) * 2 + var(--ph)); }
  .panel { --s: 0; position: absolute; left: 0; right: 0; top: 0; height: var(--ph); overflow: hidden; cursor: pointer; z-index: var(--s); transform-origin: 50% 0; transform: translateY(calc(var(--s) * var(--strip))) scale(calc(.92 + var(--s) * .04)); transition: transform .7s var(--arrive); -webkit-tap-highlight-color: transparent; box-shadow: 0 calc(-14 * var(--u)) calc(50 * var(--u)) calc(-22 * var(--u)) rgb(90 0 50 / .6); }
  .panel input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
  .p1 { background: radial-gradient(70% 90% at 25% 0%, #ffe3f1, var(--pale) 70%, #f2aed1); } .p2 { background: radial-gradient(70% 100% at 25% 0%, #f985c0, var(--hot) 62%, #da2c88); } .p3 { background: #000; color: #fff; }
  /* Who is on top is decided here, so the pile works without any script. */
  .p1 { --s: 0; } .p3 { --s: 1; } .p2 { --s: 2; }
  .pile:has(.p1 input:checked) .p1, .pile:has(.p3 input:checked) .p3 { --s: 2; }
  .pile:has(.p1 input:checked) .p3 { --s: 0; } .pile:has(.p1 input:checked) .p2 { --s: 1; }
  .pile:has(.p3 input:checked) .p1 { --s: 0; } .pile:has(.p3 input:checked) .p2 { --s: 1; }
  .panel .name { position: absolute; left: calc(30 * var(--u)); top: calc(26 * var(--u)); height: calc(62 * var(--u)); width: auto; fill: currentColor; }
  .cost { position: absolute; right: calc(40 * var(--u)); top: calc(20 * var(--u)); text-align: right; font-size: clamp(14px, 1.1vw, 18px); font-weight: 600; line-height: 1.2; display: flex; align-items: center; gap: calc(34 * var(--u)); }
  .cost b { position: relative; font-family: var(--slab); font-weight: 900; font-stretch: 125%; font-size: calc(66 * var(--u)); line-height: 1.08; letter-spacing: -.05em; }
  .loop { position: absolute; left: -11%; top: -24%; width: 122%; height: 146%; overflow: visible; fill: none; stroke: currentColor; stroke-width: 3.5; opacity: 0; } .loop path { vector-effect: non-scaling-stroke; stroke-linecap: round; }
  .p1 .loop { stroke: var(--hot); } .p2 .loop { stroke: #fff; } .p3 .loop { stroke: var(--pink); }
  .panel input:checked ~ .cost .loop { opacity: 1; }
  .panel .pitch { position: absolute; left: calc(30 * var(--u)); top: calc(158 * var(--u)); width: calc(780 * var(--u)); font-weight: 600; font-size: clamp(24px, 3.2vw, 60px); line-height: 1.02; letter-spacing: -.035em; }
  .panel .gets { position: absolute; left: calc(30 * var(--u)); bottom: calc(34 * var(--u)); font-size: clamp(15px, 1.2vw, 20px); font-weight: 600; line-height: 1.45; } .gets span { display: block; }
  .panel .birds { position: absolute; right: 0; bottom: 0; width: calc(800 * var(--u)); height: calc(420 * var(--u)); pointer-events: none; }
  .birds img { position: absolute; bottom: calc(var(--y, 0) * var(--u)); left: calc(var(--x) * var(--u)); height: calc(var(--h) * var(--u)); width: auto; }
  .panel:has(input:focus-visible) { outline: 4px solid #000; outline-offset: 4px; }
  .act { margin-top: calc(40 * var(--u)); display: flex; align-items: center; justify-content: space-between; gap: 20px 40px; flex-wrap: wrap; }
  .act a { position: relative; display: inline-flex; align-items: center; gap: clamp(30px, 4vw, 70px); padding: 0 26px 0 22px; min-height: 72px; background: var(--pink); color: #000; font-size: clamp(20px, 1.6vw, 27px); font-weight: 600; line-height: 1; text-decoration: none; }
  .act a:hover { background: #f29bbd; } .act a svg { width: 22px; height: 22px; } .act :focus-visible { outline-color: #000; }
  .act p { font-size: 15px; font-weight: 600; }
  footer { background: #000; color: #fff; padding: 26px calc(20 * var(--u)) 30px; display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px 24px; font-size: 15px; }
  .rain { display: none; }
  &.away .logo, &.away .talk, &.away .nav { transition: none; visibility: hidden; }

  @media (max-width: 1240px) { .n2 { display: none; }
  } @media (max-width: 900px) and (min-width: 701px) { .n1 { display: none; }
  }
  /* Upright tablets: the stage is short, so the sections below size themselves by width with a floor. */
  @media (max-width: 1100px) and (min-width: 701px) {
    .list button { grid-template-columns: 34vw 1fr auto; column-gap: 16px; }
    .say { width: calc(260 * var(--u)); font-size: calc(24 * var(--u)); }
    .pile { --ph: calc(640 * var(--u)); --strip: calc(140 * var(--u)); } .panel .pitch { width: 48vw; }
    .about { padding-inline: 20px; } .honk { right: 2vw; }
  }
  @media (max-aspect-ratio: 1/1) and (min-width: 701px) { .honk { height: calc(880 * var(--u)); right: calc(60 * var(--u)); } .list button { min-height: 92px; }
  }

  @media (max-width: 700px) {
    & { --v: 1px; --bar: 44px; --open: 316px; }
    .logo { left: 16px; top: 12px; width: 42px; height: 42px; } .talk { top: 12px; right: 12px; width: 176px; } .talk span { left: auto; right: 12px; }
    .logo, .talk { transition: opacity .3s, visibility .3s; } &.past .logo, &.past .talk { opacity: 0; visibility: hidden; }
    /* The bar moves to the bottom and arrives after the hero. */
    .nav { top: auto; bottom: max(12px, env(safe-area-inset-bottom)); left: 50%; right: auto; margin-left: -158px; width: 316px; height: 52px; transition: opacity .3s, translate .5s var(--arrive), visibility .3s; box-shadow: 0 14px 34px -12px #000; }
    .nav ul { inset: 0; padding: 0; } .nav li { flex: 1; } .nav .lines { display: none; } .nav .drop { height: 38px; margin-top: -19px; }
    &:not(.past) .nav { opacity: 0; translate: 0 26px; visibility: hidden; }

    /* Recomposed in portrait: FLY, then the duck, then DUCK edge to edge. */
    .stage { --H: max(100svh, 620px); --low: calc(13.9vw + 100px); }
    .n1 { left: 78px; top: auto; bottom: 26px; margin: 0; font-size: 14px; line-height: 1.15; font-weight: 500; }
    .win { --t0: 66px; --b0: 10px; --t1: calc(66px + 21vw + 16px); --b1: calc(var(--low) + 16px); left: 8px; right: 8px; }
    .fly { left: 16px; top: 74px; width: 33vw; height: 21vw; } .say { left: auto; right: 16px; top: 74px; width: 44vw; font-size: 17px; line-height: 1.12; margin: 0; text-align: right; }
    .duck { left: 8px; width: calc(100vw - 16px); top: auto; bottom: 84px; height: calc((100vw - 16px) * .13834); }
    .go { left: 16px; top: auto; bottom: 18px; width: 48px; height: 48px; }
    .push { display: block; bottom: 32px; left: 76px; font-size: 16px; font-weight: 600; line-height: 20px; }

    .about { padding: 84px 16px 0; min-height: max(100svh, 680px); }
    .about h2 { font-size: 12.4vw; } .about .claim { font-size: 17px; width: auto; max-width: 21em; }
    .quack { left: 8px; width: 132vw; bottom: 84px; } .honk { right: -3vw; bottom: calc(84px + 17.7vw); height: min(92vw, 43svh); }

    .features { padding: 64px 8px 90px; min-height: 100svh; }
    .word { margin: 0; } .drops img { width: 27vw; }
    .feat-top { padding: 15vw 8px 18px; display: block; font-size: 17px; } .feat-top span { display: none; }
    .list button { grid-template-columns: 1fr auto; gap: 4px 12px; min-height: 76px; padding: 12px 8px; align-content: center; } .list b { font-size: 30px; } .list .line { grid-row: 2; grid-column: 1 / -1; font-size: 15px; } .list .time { font-size: 14px; }
    .list button[aria-pressed="true"] b { translate: none; }

    .pricing { padding: 76px 12px 56px; } .pricing h2 { font-size: 12.4vw; white-space: normal; } .price-top { grid-template-columns: 1fr; gap: 16px; }
    .pile { --strip: calc(40px + 15vw); --ph: 500px; margin-top: 28px; }
    .panel .name { left: 14px; top: 14px; height: 5.6vw; } .cost { left: 14px; right: auto; top: calc(26px + 5.6vw); flex-direction: row-reverse; gap: 22px; } .cost b { font-size: 7.6vw; }
    .panel .pitch { left: 14px; top: calc(66px + 15vw); width: auto; right: 14px; font-size: 27px; } .p1 .pitch, .p2 .pitch, .p3 .pitch { max-width: 11.5em; }
    .panel .gets { left: 14px; bottom: 20px; font-size: 15px; width: 46vw; }
    .panel .birds { --u: min(.56px, .137vw); width: 60vw; height: 260px; } .birds img { left: auto; right: calc(var(--mx, 0) * 1vw); }
    .p3 .gets { bottom: 214px; width: auto; } .drops img { left: min(var(--x), 85%); }
    .act { margin-top: 28px; } .act a { width: 100%; justify-content: space-between; } footer { padding: 24px 16px 92px; }
  }
  /* Drawn in the browser, the hero would show its still composition for one frame and then jump: it waits for the core, a second at most. */
  @media (scripting: enabled) and (prefers-reduced-motion: no-preference) { &:not(.fx, [data-ready]) .stage { animation: duck-wait 1s step-end; } }
  &.fx.pin .hero::after { content: ""; display: block; height: 280svh; }
  &.fx.pin .stage { position: sticky; top: var(--hero-top, 0px); }
  &.fx .win { top: var(--t0); bottom: var(--b0); background: none; will-change: clip-path; }
  &.fx .pic { inset: auto; left: 0; top: 0; transform-origin: 0 0; will-change: transform; }
  &.fx .pic img { object-fit: fill; }
  &.fx .pic .start, &.fx .pic canvas { display: block; }
  &.fx .pic .end, &.fx .pic canvas { opacity: 0; }
  &.fx .playing .pic #film { opacity: 1; } &.fx .playing .pic #sharp.on { opacity: 1; transition: opacity .18s linear; } &.fx .playing .pic .start { opacity: 0; transition: opacity .01s .06s; }
  &.fx .landed .pic .end { opacity: 1; transition: opacity .16s linear; } &.fx .landed.filmed .pic #film { opacity: 1; } &.fx .landed .pic .start { opacity: 0; }
  &.fx .duck { perspective: calc(900 * var(--u)); } &.fx .fly { perspective: calc(500 * var(--u)); }
  &.fx .duck svg, &.fx .fly path { will-change: transform; transform-box: fill-box; transform-origin: 50% 50%; }
  &.fx .landed .duck svg { transition: translate .5s var(--arrive), rotate .5s var(--arrive); }
  @media (hover: hover) { &.fx .landed .duck svg:hover { translate: 0 calc(-12 * var(--u)); rotate: -4deg; }
  }
  &.fx .push { display: block; white-space: nowrap; font-weight: 600; }
  @media (min-width: 701px) { &.fx .push { left: calc(800 * var(--u) + 44px); top: calc(var(--H) - 82 * var(--u)); translate: 0 -50%; font-size: max(calc(20 * var(--u)), 16px); line-height: 1; }
  }
  &.fx .logo, &.fx .talk, &.fx .nav, &.fx .n1, &.fx .n2 { animation: duck-header-in .8s var(--arrive) .15s both; } &.fx .talk { animation-delay: .22s; } &.fx .nav { animation-delay: .29s; }
  &.fx .go svg { animation: duck-pop .6s var(--arrive) .7s both; }

  /* Landed on the artboard, the grey block folds up into "Menu", and the pink button moves over. */
  @media (min-width: 701px) {
    &.fx .nav { clip-path: inset(0); transition: clip-path .5s var(--arrive); } &.fx .talk { transition: translate .5s var(--arrive), background-color .2s; } &.fx .nav .lines { transition: translate .5s var(--arrive); } &.fx .nav ul, &.fx .nav .menu { transition: opacity .25s, visibility .25s; } &.fx .nav .menu { opacity: 0; }
    &.fold .nav:not(:hover, :focus-within) { clip-path: inset(0 0 0 calc(var(--open) - var(--shut))); } &.fold .nav:not(:hover, :focus-within) .lines { translate: calc(var(--open) - var(--shut)) 0; }
    &.fold .nav:not(:hover, :focus-within) ul { opacity: 0; visibility: hidden; } &.fold .nav:not(:hover, :focus-within) .menu { opacity: 1; visibility: visible; z-index: 2; }
    /* The keyboard opens the block by landing on Menu, which must stay focusable while its label is gone. */
    &.fx .nav .menu:focus { visibility: visible; pointer-events: none; }
    &.fold:not(:has(.nav:hover, .nav:focus-within)) .talk { translate: calc(var(--open) - var(--shut)) 0; }
  }
  &.fx .nav .drop { transition: transform .5s var(--arrive), width .5s var(--arrive), opacity .3s; }

  /* About holds still while the confetti covers it. */
  &.fx .about-track::after { content: ""; display: block; height: 190svh; }
  &.fx .about { position: sticky; top: var(--about-top, 0px); }
  &.fx .quack { translate: calc(var(--come, 0) * 46vw) 0; } &.fx .honk { translate: 0 calc(var(--come, 0) * 34vh); rotate: calc(var(--come, 0) * 14deg); transform-origin: 50% 100%; }
  &.fx .inside { position: relative; z-index: 1; margin-top: -290svh; pointer-events: none; }
  &.fx .inside::after { content: ""; display: block; height: 190svh; }
  &.fx .features { position: sticky; top: 0; opacity: 0; } &.fx .features.awake { opacity: 1; pointer-events: auto; }
  &.fx .rain { position: fixed; inset: 0; z-index: 20; width: 100%; height: 100%; pointer-events: none; } &.fx .rain.on { display: block; }
  &.fx .pricing { z-index: 2; } &.fx footer { position: relative; z-index: 2; }

  /* The list deals itself out once; the chosen picture is dropped on its letter. */
  &.fx .features .feat-top, &.fx .list li { opacity: 0; transform: translateY(36px); } &.fx .word > svg { opacity: 0; }
  &.fx .open .word > svg { opacity: 1; transition: opacity .25s; }
  &.fx .open .feat-top, &.fx .open .list li { opacity: 1; transform: none; transition: opacity .4s, transform .7s var(--arrive); transition-delay: calc(var(--i, 0) * 55ms); }
  &.fx .drops img { transition: opacity .25s; } &.fx .features:not(.open) .drops img { opacity: 0; }
  &.fx .drops img.on { animation: duck-drop .62s var(--arrive); } &.fx .features:not(.open) .drops img { animation: none; }

  &.fx .deal { opacity: 0; transform: translateY(80px); } &.fx .deal.seen { opacity: 1; transform: none; transition: opacity .4s, transform .9s var(--arrive); }
  &.fx .loop path { stroke-dasharray: 1; stroke-dashoffset: 1; } &.fx .seen .panel input:checked ~ .cost .loop path { stroke-dashoffset: 0; transition: stroke-dashoffset .7s var(--cross) .35s; }
  &.fx .birds img { translate: 0 110%; transition: translate .3s; } &.fx .seen .panel input:checked ~ .birds img { translate: 0 0; transition: translate .8s var(--arrive) calc(.18s + var(--n, 0) * 60ms); }
  .roll { display: inline-block; overflow: hidden; vertical-align: bottom; padding-block: .2em; margin-block: -.2em; } #tier { display: inline-block; }
  @media (max-width: 700px) { &.fx.pin .hero::after { height: 200svh; } &.fx .push { bottom: 32px; }
  }
}
`;
function values(props) {
    const given = Object.fromEntries(Object.entries(props).filter(([name, value]) => name in DEFAULTS && value !== undefined));
    return { ...DEFAULTS, ...given };
}
/** One of the hero's two stills: upright on a phone, wide elsewhere, with a sharp version the stage loads where it is shown larger. */
const still = (media, wide, sharp, upright, attributes) => `<picture><source media="(max-width: 700px)" srcset="${media}/${upright}"><img ${attributes} src="${media}/${wide}" data-width="1580" data-sharp="${media}/${sharp}" width="1580" height="917"></picture>`;
export function render(props = {}) {
    const value = values(props);
    const media = escapeHtml(value.media);
    const brand = escapeHtml(value.brand);
    return `<div data-template="duck">${EARLY_MOTION}<style>${resetCss("duck")}${CSS}</style>
<header>
  <a class="logo" href="#top" aria-label="${brand}, back to top"><svg viewBox="0 0 50 50" aria-hidden="true"><path transform="translate(9.5 45.5)" d="M16.22 0C9.36 0 3.36 1.99 0.02 1.72C0.09 2.21 -0.11 1.75 0.09 2.21C1.84 6.18 8.59 3.85 16.22 3.54C24.5 3.21 30.95 6.26 32.38 1.91C32.4 1.85 32.4 1.79 32.41 1.72C29.07 1.99 23.07 0 16.22 0Z"/><path transform="translate(3.4 30.8)" d="M43.9 9.48C41.51 4.03 32.73 0 22.28 0C10.75 0 1.27 4.9 0.12 11.19C0.04 11.61 0 12.04 0 12.48C0 14.87 1.2 15.77 3.28 15.93C7.2 16.24 14.24 13.91 22.28 13.91C30.31 13.91 37.36 16.24 41.27 15.93C43.35 15.77 44.55 14.87 44.55 12.48C44.55 11.44 44.33 10.44 43.9 9.48ZM17.43 3.83C16.63 3.83 15.98 3.17 15.98 2.35C15.98 1.53 16.63 0.86 17.43 0.86C18.23 0.86 18.87 1.53 18.87 2.35C18.87 3.17 18.23 3.83 17.43 3.83ZM25.73 3.83C24.93 3.83 24.29 3.17 24.29 2.35C24.29 1.53 24.93 0.86 25.73 0.86C26.53 0.86 27.18 1.53 27.18 2.35C27.18 3.17 26.53 3.83 25.73 3.83Z" fill-rule="evenodd"/><path d="M29.28 4.83C29.82 4.55 30.26 4.38 30.49 3.79C30.72 3.22 30.64 2.54 30.49 2.49C30.37 2.46 30.27 2.85 29.92 3.21C29.22 3.93 28.04 3.98 27.96 3.79C27.91 3.66 28.47 3.48 29.04 2.88C30.01 1.86 30.38 0.26 30.05 0.03C29.73 -0.2 29.08 1.11 27.4 1.97C25.29 3.06 24.28 2.05 22.1 3.01C21.62 3.22 20.26 3.82 19.41 5.09C8.29 7.63 0 17.59 0 29.49C0 33.71 1.05 37.69 2.89 41.18C4.08 34.71 13.84 29.66 25.7 29.66C36.46 29.66 45.49 33.82 47.95 39.42C49.27 36.37 50 33.01 50 29.48C50 17.12 41.05 6.86 29.28 4.83ZM11.02 28.44C9.32 28.44 7.95 25.92 7.95 22.82C7.95 19.72 9.32 17.21 11.02 17.21C12.72 17.21 14.1 19.72 14.1 22.82C14.1 25.92 12.72 28.44 11.02 28.44ZM39.9 28.44C38.2 28.44 36.82 25.92 36.82 22.82C36.82 19.72 38.2 17.21 39.9 17.21C41.6 17.21 42.98 19.72 42.98 22.82C42.98 25.92 41.6 28.44 39.9 28.44Z" fill-rule="evenodd"/><g><ellipse cx="11" cy="22.8" rx="3.1" ry="5.6"/><ellipse cx="39.9" cy="22.8" rx="3.1" ry="5.6"/><circle cx="20.8" cy="33.1" r="1.45"/><circle cx="29.1" cy="33.1" r="1.45"/></g></svg></a>
  <a class="talk" href="#contact"><svg viewBox="0 0 16 16" stroke="#121212" aria-hidden="true"><path d="M0 7.5H16M8.5 0V16"/></svg><span>Let’s talk project</span></a>
  <nav class="nav" aria-label="Sections">
    <span class="lines" aria-hidden="true"></span><span class="drop" aria-hidden="true"></span>
    <button class="menu" type="button" aria-label="Menu: show the sections">Menu</button>
    <ul><li><a href="#about">About</a></li><li><a href="#features">Features</a></li><li><a href="#pricing">Pricing</a></li></ul>
  </nav>
</header>

<main>
  <div class="hero">
    <section class="stage" id="stage" aria-labelledby="title">
      <h1 class="sr" id="title"><span data-slot="brand">${brand}</span></h1>
      <p class="abs note n1">We don’t do boring. <br>We do brilliant</p>
      <p class="abs note n2">From branding to digital campaigns — we build <br>stories your audience actually wants to hear</p>
      <div class="abs win"><div class="pic">
        ${still(media, "end.webp", "end-2x.webp", "end-m.webp", 'class="end" alt="A rubber duck hovering in a storm of pink confetti, beak wide open"')}
        ${still(media, "start.webp", "start-2x.webp", "start-m.webp", 'class="start" alt="" fetchpriority="high"')}
        <canvas id="film" aria-hidden="true"></canvas><canvas id="sharp" aria-hidden="true"></canvas>
      </div><i class="grain" id="grain" aria-hidden="true"></i></div>
      <svg class="abs fly" viewBox="0 0 110 70" aria-hidden="true"><path d="M.7 0H33.8V4.8H5.5V31.8H30.7V36.6H5.5V70H.7Z"/><path d="M42 0H46.8V65.2H74V70H42Z"/><path d="M64.8 0H70.1L86.3 32.6L102.5 0H107.7L88.7 37.7V70H83.9V37.7Z"/></svg>
      <div class="abs duck" id="duck" aria-hidden="true"><svg viewBox="0 0 272.6 140" style="left:0.047%"><path d="M205.4 139.8L205.4 140L14 140L14 0L205.4 0Q216.4 0 226.1 4.2Q235.8 8.4 243 15.6L243 15.6Q250.2 22.8 254.4 32.4Q258.6 42 258.6 53.2L258.6 53.2L258.6 86.6Q258.6 97.6 254.4 107.3Q250.2 117 243 124.2Q235.8 131.4 226.1 135.6Q216.4 139.8 205.4 139.8L205.4 139.8ZM153.6 119.2L153.6 20.8Q153.6 19.4 152.7 18.5Q151.8 17.6 150.6 17.6L150.6 17.6L118.6 17.6L118.6 122.4L150.6 122.4Q151.8 122.4 152.7 121.5Q153.6 120.6 153.6 119.2L153.6 119.2Z"/></svg><svg viewBox="0 0 272.4 140" style="left:25.735%"><path d="M153.8 119.2L153.8 0L258.4 0L258.4 87Q258.4 98 254.2 107.6Q250 117.2 242.8 124.4Q235.6 131.6 225.9 135.8Q216.2 140 205.2 140L205.2 140L67.2 140Q56.2 140 46.5 135.8Q36.8 131.6 29.6 124.4Q22.4 117.2 18.2 107.5Q14 97.8 14 86.8L14 86.8L14 0L118.4 0L118.4 119.2Q118.4 122.4 121.6 122.4L121.6 122.4L150.8 122.4Q152 122.4 152.9 121.5Q153.8 120.6 153.8 119.2L153.8 119.2Z"/></svg><svg viewBox="0 0 270.2 140" style="left:51.403%"><path d="M204.4 140L66.4 140Q55.4 140 45.7 135.8Q36 131.6 28.7 124.3Q21.4 117 17.2 107.3Q13 97.6 13 86.6L13 86.6L13 53.2Q13 42.2 17.2 32.5Q21.4 22.8 28.6 15.6Q35.8 8.4 45.5 4.2Q55.2 0 66.2 0L66.2 0L204.4 0Q215.4 0 225 4.1Q234.6 8.2 241.8 15.3Q249 22.4 253.2 32Q257.4 41.6 257.6 52.6L257.6 52.6L152.8 52.6L152.8 20.8Q152.8 17.6 149.6 17.6L149.6 17.6L121 17.6Q117.8 17.6 117.8 20.8L117.8 20.8L117.8 119.2Q117.8 122.4 121 122.4L121 122.4L149.6 122.4Q152.8 122.4 152.8 119.2L152.8 119.2L152.8 87.6L257.6 87.6Q257.4 98.4 253.1 107.9Q248.8 117.4 241.6 124.6Q234.4 131.8 224.8 135.9Q215.2 140 204.4 140L204.4 140Z"/></svg><svg viewBox="0 0 232.8 140" style="left:76.995%"><path d="M181.2 0L206.4 0L136.4 70.2L179.8 70.2L224.2 140L162.2 140L121 75L121 140L14.6 140L14.6 0L121 0L121 60.2L181.2 0Z"/></svg></div>
      <p class="abs say">Creating visuals that make people pause</p>
      <a class="abs go" id="go" href="#about" aria-label="Send the duck down the slide"><svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="20" fill="#fff"/><path transform="translate(13.4 10.3)" d="M7.33 19.09L12.95 13.47C13.34 13.08 13.34 12.45 12.95 12.06C12.56 11.66 11.93 11.66 11.54 12.06L7.63 15.97L7.63 1C7.63 0.45 7.18 0 6.62 0C6.07 0 5.62 0.45 5.62 1L5.62 15.96L1.7 12.05C1.31 11.66 0.69 11.66 0.29 12.05C-0.1 12.44 -0.1 13.07 0.29 13.46L5.91 19.08C6.11 19.27 6.36 19.37 6.62 19.37C6.88 19.37 7.14 19.28 7.33 19.09Z"/></svg></a>
      <p class="abs push" aria-hidden="true">Give him a push</p>
    </section>
  </div>

  <div class="about-track">
    <section class="about" id="about" aria-labelledby="about-title">
      <h2 id="about-title" class="slab">Boring is <br>for geese</h2>
      <p class="claim">We make brands, films and websites for people who would rather be remembered than approved of. Six of us, one pond, no meetings before ten.</p>
      <svg class="abs quack" viewBox="0 0 1193.2 166.6" aria-hidden="true"><path d="M233.8 15L233.8 15Q241 22.2 245.2 31.9Q249.4 41.6 249.4 52.8L249.4 52.8L249.4 86.6Q249.4 97 245.6 106.4Q241.8 115.8 235.2 123Q228.6 130.2 219.6 134.7Q210.6 139.2 200.2 140L200.2 140L217.2 166.6L154.8 166.6L138 140L53.4 140Q42.4 140 32.7 135.8Q23 131.6 15.7 124.3Q8.4 117 4.2 107.3Q0 97.6 0 86.6L0 86.6L0 52.8Q0 41.6 4.2 31.9Q8.4 22.2 15.7 15Q23 7.8 32.7 3.6Q42.4-0.6 53.4-0.6L53.4-0.6L196-0.6Q207.2-0.6 216.9 3.6Q226.6 7.8 233.8 15ZM142.2 119.4L142.2 20.2Q142.2 18.8 141.2 17.9Q140.2 17 139 17L139 17L110 17Q108.8 17 107.9 17.9Q107 18.8 107 20.2L107 20.2L107 119.4Q107 120.8 107.9 121.7Q108.8 122.6 110 122.6L110 122.6L139 122.6Q140.2 122.6 141.2 121.7Q142.2 120.8 142.2 119.4L142.2 119.4ZM404.6 119.2L404.6 0L509.2 0L509.2 87Q509.2 98 505.0 107.6Q500.8 117.2 493.6 124.4Q486.4 131.6 476.7 135.8Q467.0 140 456.0 140L456.0 140L318.0 140Q307.0 140 297.3 135.8Q287.6 131.6 280.4 124.4Q273.2 117.2 269.0 107.5Q264.8 97.8 264.8 86.8L264.8 86.8L264.8 0L369.2 0L369.2 119.2Q369.2 122.4 372.4 122.4L372.4 122.4L401.6 122.4Q402.8 122.4 403.7 121.5Q404.6 120.6 404.6 119.2L404.6 119.2ZM541.8 113L531.6 140L512.6 140L565.8 0L672.4 0L725.6 140L619.4 140L609 113L541.8 113ZM575.4 24.4L548.6 95.4L602.4 95.4L575.4 24.4ZM914.4 140L776.4 140Q765.4 140 755.7 135.8Q746.0 131.6 738.7 124.3Q731.4 117 727.2 107.3Q723.0 97.6 723.0 86.6L723.0 86.6L723.0 53.2Q723.0 42.2 727.2 32.5Q731.4 22.8 738.6 15.6Q745.8 8.4 755.5 4.2Q765.2 0 776.2 0L776.2 0L914.4 0Q925.4 0 935.0 4.1Q944.6 8.2 951.8 15.3Q959.0 22.4 963.2 32Q967.4 41.6 967.6 52.6L967.6 52.6L862.8 52.6L862.8 20.8Q862.8 17.6 859.6 17.6L859.6 17.6L831.0 17.6Q827.8 17.6 827.8 20.8L827.8 20.8L827.8 119.2Q827.8 122.4 831.0 122.4L831.0 122.4L859.6 122.4Q862.8 122.4 862.8 119.2L862.8 119.2L862.8 87.6L967.6 87.6Q967.4 98.4 963.1 107.9Q958.8 117.4 951.6 124.6Q944.4 131.8 934.8 135.9Q925.2 140 914.4 140L914.4 140ZM1150.2 0L1175.4 0L1105.4 70.2L1148.8 70.2L1193.2 140L1131.2 140L1090 75L1090 140L983.6 140L983.6 0L1090 0L1090 60.2L1150.2 0Z"/></svg>
      <img class="abs honk" src="${media}/duck-fly.webp" width="630" height="915" alt="" loading="lazy">
    </section>
  </div>

  <div class="inside">
    <section class="features" id="features" aria-labelledby="features-title">
      <div class="word"><h2 class="sr" id="features-title">Tricks</h2>
        <svg viewBox="0 0 1298.6 140" aria-hidden="true"><path d="M0 0L209.6 0L209.6 17.6L157.2 17.6L157.2 140L52.4 140L52.4 17.6L0 17.6L0 0ZM398.2 87.2L448.6 140L383.8 140L336.6 87.8L336.6 140L230.2 140L230.2 0L386.4 0Q398.6 0 410.1 3Q421.6 6 430.5 11.6Q439.4 17.2 444.8 25.4Q450.2 33.6 450.2 43.8L450.2 43.8Q450.2 53.6 445.9 61.1Q441.6 68.6 434.4 73.9Q427.2 79.2 417.8 82.4Q408.4 85.6 398.2 87.2L398.2 87.2ZM365 66.8L365 20.8Q365 19.6 364.1 18.6Q363.2 17.6 361.8 17.6L361.8 17.6L336.6 17.6L336.6 70L361.8 70Q365 70 365 66.8L365 66.8ZM463.8 140L463.8 0L568.6 0L568.6 140L463.8 140ZM779.2 140L641.2 140Q630.2 140 620.5 135.8Q610.8 131.6 603.5 124.3Q596.2 117 592.0 107.3Q587.8 97.6 587.8 86.6L587.8 86.6L587.8 53.2Q587.8 42.2 592.0 32.5Q596.2 22.8 603.4 15.6Q610.6 8.4 620.3 4.2Q630.0 0 641.0 0L641.0 0L779.2 0Q790.2 0 799.8 4.1Q809.4 8.2 816.6 15.3Q823.8 22.4 828.0 32Q832.2 41.6 832.4 52.6L832.4 52.6L727.6 52.6L727.6 20.8Q727.6 17.6 724.4 17.6L724.4 17.6L695.8 17.6Q692.6 17.6 692.6 20.8L692.6 20.8L692.6 119.2Q692.6 122.4 695.8 122.4L695.8 122.4L724.4 122.4Q727.6 122.4 727.6 119.2L727.6 119.2L727.6 87.6L832.4 87.6Q832.2 98.4 827.9 107.9Q823.6 117.4 816.4 124.6Q809.2 131.8 799.6 135.9Q790.0 140 779.2 140L779.2 140ZM1015 0L1040.2 0L970.2 70.2L1013.6 70.2L1058 140L996 140L954.8 75L954.8 140L848.4 140L848.4 0L954.8 0L954.8 60.2L1015 0ZM1069.6 15.6L1069.6 15.6Q1076.6 8.4 1086.2 4.2Q1095.8 0 1106.6 0L1106.6 0L1246.8 0Q1249.2 0 1251.6 0.2Q1254 0.4 1256.2 0.8L1256.2 0.8Q1264 2.4 1270.9 6.3Q1277.8 10.2 1283.3 15.9Q1288.8 21.6 1292.6 28.7Q1296.4 35.8 1297.8 43.6L1297.8 43.6L1194 43.6L1194 20.8Q1194 17.6 1190.8 17.6L1190.8 17.6L1162.2 17.6Q1160.8 17.6 1159.9 18.6Q1159 19.6 1159 20.8L1159 20.8L1159 58Q1159 61.2 1162.2 61.2L1162.2 61.2L1298.6 61.2Q1298.6 88.6 1298.6 89.6L1298.6 89.6Q1298.6 99 1294.2 108.3Q1289.8 117.6 1283.2 124.4L1283.2 124.4Q1276 131.6 1266.5 135.8Q1257 140 1246 140L1246 140L1105.2 140Q1100 140 1096 139.2L1096 139.2Q1088.2 137.6 1081.2 133.7Q1074.2 129.8 1068.7 124.1Q1063.2 118.4 1059.5 111.3Q1055.8 104.2 1054.4 96.4L1054.4 96.4L1159 96.4L1159 119.2Q1159 122.4 1162.2 122.4L1162.2 122.4L1190.8 122.4Q1192.2 122.4 1193.1 121.4Q1194 120.4 1194 119.2L1194 119.2L1194 82Q1194 78.8 1190.8 78.8L1190.8 78.8L1054.2 78.8L1054.2 50.4Q1054.8 40.2 1058.8 31.3Q1062.8 22.4 1069.6 15.6Z"/></svg>
        <div class="drops" id="drops" aria-hidden="true"><img src="${media}/trick-1.webp" alt="" loading="lazy" style="--x:8.1%;--r:-7deg"><img src="${media}/trick-2.webp" alt="" loading="lazy" style="--x:25.6%;--r:5deg"><img src="${media}/trick-3.webp" alt="" loading="lazy" style="--x:39.4%;--r:-4deg" class="on"><img src="${media}/trick-4.webp" alt="" loading="lazy" style="--x:54.2%;--r:8deg"><img src="${media}/trick-5.webp" alt="" loading="lazy" style="--x:72.2%;--r:-6deg"><img src="${media}/trick-6.webp" alt="" loading="lazy" style="--x:90.1%;--r:6deg"></div>
      </div>
      <div class="feat-top"><p>Six things we do on land, <br>on water and on deadline.</p><span>Usual flight time</span></div>
      <ul class="list" id="list">
        <li style="--i:1"><button type="button" aria-pressed="false"><b>Branding</b><span class="line">A face people remember, including the ones who tried not to.</span><span class="time num">6 weeks</span></button></li>
        <li style="--i:2"><button type="button" aria-pressed="false"><b>Campaigns</b><span class="line">One good joke, told everywhere at once.</span><span class="time num">5 weeks</span></button></li>
        <li style="--i:3"><button type="button" aria-pressed="true"><b>Motion</b><span class="line">Things that move. Standing still is a goose habit.</span><span class="time num">4 weeks</span></button></li>
        <li style="--i:4"><button type="button" aria-pressed="false"><b>Packaging</b><span class="line">The box gets kept. The thing inside gets jealous.</span><span class="time num">4 weeks</span></button></li>
        <li style="--i:5"><button type="button" aria-pressed="false"><b>Websites</b><span class="line">You are looking at the sample. Hello.</span><span class="time num">8 weeks</span></button></li>
        <li style="--i:6"><button type="button" aria-pressed="false"><b>Naming</b><span class="line">We called ourselves <span data-slot="brand">${brand}</span>, so you are in safe hands.</span><span class="time num">9 days</span></button></li>
      </ul>
    </section>
  </div>

  <section class="pricing" id="pricing" aria-labelledby="pricing-title">
    <div class="price-top"><h2 id="pricing-title" class="slab">How much duck?</h2><p>Three sizes. All of them float. Change your mind whenever you like, we change ours hourly.</p></div>
    <fieldset class="pile deal"><legend class="sr">Choose a plan</legend>
      <label class="panel p1"><input type="radio" name="plan" value="Duckling"><svg class="name" viewBox="0 0 1843.4 140" aria-hidden="true"><path d="M191.4 139.8L191.4 140L0 140L0 0L191.4 0Q202.4 0 212.1 4.2Q221.8 8.4 229 15.6L229 15.6Q236.2 22.8 240.4 32.4Q244.6 42 244.6 53.2L244.6 53.2L244.6 86.6Q244.6 97.6 240.4 107.3Q236.2 117 229 124.2Q221.8 131.4 212.1 135.6Q202.4 139.8 191.4 139.8L191.4 139.8ZM139.6 119.2L139.6 20.8Q139.6 19.4 138.7 18.5Q137.8 17.6 136.6 17.6L136.6 17.6L104.6 17.6L104.6 122.4L136.6 122.4Q137.8 122.4 138.7 121.5Q139.6 120.6 139.6 119.2L139.6 119.2ZM399.8 119.2L399.8 0L504.4 0L504.4 87Q504.4 98 500.2 107.6Q496 117.2 488.8 124.4Q481.6 131.6 471.9 135.8Q462.2 140 451.2 140L451.2 140L313.2 140Q302.2 140 292.5 135.8Q282.8 131.6 275.6 124.4Q268.4 117.2 264.2 107.5Q260 97.8 260 86.8L260 86.8L260 0L364.4 0L364.4 119.2Q364.4 122.4 367.6 122.4L367.6 122.4L396.8 122.4Q398 122.4 398.9 121.5Q399.8 120.6 399.8 119.2L399.8 119.2ZM710.2 140L572.2 140Q561.2 140 551.5 135.8Q541.8 131.6 534.5 124.3Q527.2 117 523.0 107.3Q518.8 97.6 518.8 86.6L518.8 86.6L518.8 53.2Q518.8 42.2 523.0 32.5Q527.2 22.8 534.4 15.6Q541.6 8.4 551.3 4.2Q561.0 0 572.0 0L572.0 0L710.2 0Q721.2 0 730.8 4.1Q740.4 8.2 747.6 15.3Q754.8 22.4 759.0 32Q763.2 41.6 763.4 52.6L763.4 52.6L658.6 52.6L658.6 20.8Q658.6 17.6 655.4 17.6L655.4 17.6L626.8 17.6Q623.6 17.6 623.6 20.8L623.6 20.8L623.6 119.2Q623.6 122.4 626.8 122.4L626.8 122.4L655.4 122.4Q658.6 122.4 658.6 119.2L658.6 119.2L658.6 87.6L763.4 87.6Q763.2 98.4 758.9 107.9Q754.6 117.4 747.4 124.6Q740.2 131.8 730.6 135.9Q721.0 140 710.2 140L710.2 140ZM946 0L971.2 0L901.2 70.2L944.6 70.2L989 140L927 140L885.8 75L885.8 140L779.4 140L779.4 0L885.8 0L885.8 60.2L946 0ZM1003.8 0L1108.2 0L1108.2 122.4L1195.8 122.4L1195.8 140L1003.6 140L1003.6 0.2L1003.8 0.2L1003.8 0ZM1212.2 140L1212.2 0L1317 0L1317 140L1212.2 140ZM1477.4 0L1582.2 0L1582.2 140L1477.4 140L1477.4 139.8L1442.4 49.2L1442.4 140L1337.8 140L1337.8 0L1442.4 0L1477.4 90.6L1477.4 0ZM1790.2 140L1652.2 140Q1641.2 140 1631.5 135.8Q1621.8 131.6 1614.5 124.3Q1607.2 117 1603.0 107.3Q1598.8 97.6 1598.8 86.6L1598.8 86.6L1598.8 53.2Q1598.8 42.2 1603.0 32.5Q1607.2 22.8 1614.4 15.6Q1621.6 8.4 1631.3 4.2Q1641.0 0 1652.0 0L1652.0 0L1790.2 0Q1801.2 0 1810.8 4.1Q1820.4 8.2 1827.6 15.3Q1834.8 22.4 1839.0 32Q1843.2 41.6 1843.4 52.6L1843.4 52.6L1738.6 52.6L1738.6 20.8Q1738.6 17.6 1735.4 17.6L1735.4 17.6L1706.8 17.6Q1703.6 17.6 1703.6 20.8L1703.6 20.8L1703.6 119.2Q1703.6 122.4 1706.8 122.4L1706.8 122.4L1735.4 122.4Q1738.6 122.4 1738.6 119.2L1738.6 119.2L1738.6 90.6Q1738.6 89.4 1737.7 88.5Q1736.8 87.6 1735.4 87.6L1735.4 87.6L1721.2 87.6L1721.2 69.8L1843.2 69.8L1843.2 87.6Q1843.2 98.4 1838.9 107.9Q1834.6 117.4 1827.4 124.6Q1820.2 131.8 1810.6 135.9Q1801.0 140 1790.2 140L1790.2 140Z"/></svg><span class="sr">Duckling</span>
        <span class="cost"><span>once</span><b class="num">$900<svg class="loop" viewBox="0 0 200 80" preserveAspectRatio="none" aria-hidden="true"><path pathLength="1" d="M118 7C172 5 197 21 195 41C193 64 148 76 95 75C42 74 4 61 5 39C6 17 50 3 108 5C140 6 168 11 184 21"/></svg></b></span>
        <span class="pitch">One idea, done properly. Small, loud and oddly hard to ignore.</span>
        <span class="gets"><span>One logo, poster or page</span><span>Two rounds of changes</span><span>Ready in ten days</span></span>
        <span class="birds" aria-hidden="true"><img src="${media}/duck-sit.webp" alt="" loading="lazy" style="--x:440;--h:190;--y:24;--mx:9"></span></label>
      <label class="panel p2"><input type="radio" name="plan" value="Duck" checked><svg class="name" viewBox="0 0 989 140" aria-hidden="true"><path d="M191.4 139.8L191.4 140L0 140L0 0L191.4 0Q202.4 0 212.1 4.2Q221.8 8.4 229 15.6L229 15.6Q236.2 22.8 240.4 32.4Q244.6 42 244.6 53.2L244.6 53.2L244.6 86.6Q244.6 97.6 240.4 107.3Q236.2 117 229 124.2Q221.8 131.4 212.1 135.6Q202.4 139.8 191.4 139.8L191.4 139.8ZM139.6 119.2L139.6 20.8Q139.6 19.4 138.7 18.5Q137.8 17.6 136.6 17.6L136.6 17.6L104.6 17.6L104.6 122.4L136.6 122.4Q137.8 122.4 138.7 121.5Q139.6 120.6 139.6 119.2L139.6 119.2ZM399.8 119.2L399.8 0L504.4 0L504.4 87Q504.4 98 500.2 107.6Q496 117.2 488.8 124.4Q481.6 131.6 471.9 135.8Q462.2 140 451.2 140L451.2 140L313.2 140Q302.2 140 292.5 135.8Q282.8 131.6 275.6 124.4Q268.4 117.2 264.2 107.5Q260 97.8 260 86.8L260 86.8L260 0L364.4 0L364.4 119.2Q364.4 122.4 367.6 122.4L367.6 122.4L396.8 122.4Q398 122.4 398.9 121.5Q399.8 120.6 399.8 119.2L399.8 119.2ZM710.2 140L572.2 140Q561.2 140 551.5 135.8Q541.8 131.6 534.5 124.3Q527.2 117 523.0 107.3Q518.8 97.6 518.8 86.6L518.8 86.6L518.8 53.2Q518.8 42.2 523.0 32.5Q527.2 22.8 534.4 15.6Q541.6 8.4 551.3 4.2Q561.0 0 572.0 0L572.0 0L710.2 0Q721.2 0 730.8 4.1Q740.4 8.2 747.6 15.3Q754.8 22.4 759.0 32Q763.2 41.6 763.4 52.6L763.4 52.6L658.6 52.6L658.6 20.8Q658.6 17.6 655.4 17.6L655.4 17.6L626.8 17.6Q623.6 17.6 623.6 20.8L623.6 20.8L623.6 119.2Q623.6 122.4 626.8 122.4L626.8 122.4L655.4 122.4Q658.6 122.4 658.6 119.2L658.6 119.2L658.6 87.6L763.4 87.6Q763.2 98.4 758.9 107.9Q754.6 117.4 747.4 124.6Q740.2 131.8 730.6 135.9Q721.0 140 710.2 140L710.2 140ZM946 0L971.2 0L901.2 70.2L944.6 70.2L989 140L927 140L885.8 75L885.8 140L779.4 140L779.4 0L885.8 0L885.8 60.2L946 0Z"/></svg><span class="sr">Duck</span>
        <span class="cost"><span>a month</span><b class="num">$4,800<svg class="loop" viewBox="0 0 200 80" preserveAspectRatio="none" aria-hidden="true"><path pathLength="1" d="M92 5C150 2 197 17 196 40C195 63 150 77 97 75C44 73 5 62 4 40C3 19 44 6 102 6C138 6 166 12 188 24"/></svg></b></span>
        <span class="pitch">A new thing every week, and one human who answers emails.</span>
        <span class="gets"><span>Brand, film and web</span><span>Changes until you smile</span><span>Pause any month</span></span>
        <span class="birds" aria-hidden="true"><img src="${media}/duck-fly.webp" alt="" loading="lazy" style="--x:330;--h:500;--y:-128;--mx:-8"></span></label>
      <label class="panel p3"><input type="radio" name="plan" value="Flock"><svg class="name" viewBox="0 0 1137.8 140" aria-hidden="true"><path d="M0 0L192.2 0L192.2 17.6L104.6 17.6L104.6 61L192.2 61L192.2 78.8L104.6 78.8L104.6 140L0 140L0 0ZM209.8 0L314.2 0L314.2 122.4L401.8 122.4L401.8 140L209.6 140L209.6 0.2L209.8 0.2L209.8 0ZM459.0 0L600.6 0Q611.6 0 621.2 4.2Q630.8 8.4 638 15.6L638 15.6Q645.2 22.8 649.4 32.4Q653.6 42 653.6 53.2L653.6 53.2L653.6 86.6Q653.6 97.6 649.4 107.3Q645.2 117 638 124.3Q630.8 131.6 621.2 135.8Q611.6 140 600.6 140L600.6 140L459.0 140Q448.0 139.8 438.3 135.6Q428.6 131.4 421.4 124.2Q414.2 117 410.0 107.3Q405.8 97.6 405.8 86.6L405.8 86.6L405.8 53.2Q405.8 42.2 410.0 32.5Q414.2 22.8 421.4 15.6Q428.6 8.4 438.3 4.2Q448.0 0 459.0 0L459.0 0ZM547 119.4L547 20.6Q547 19.4 546.1 18.5Q545.2 17.6 543.8 17.6L543.8 17.6L515.2 17.6Q513.8 17.6 512.9 18.5Q512 19.4 512 20.6L512 20.6L512 119.4Q512 120.6 512.9 121.5Q513.8 122.4 515.2 122.4L515.2 122.4L543.8 122.4Q545.2 122.4 546.1 121.5Q547 120.6 547 119.4L547 119.4ZM859 140L721 140Q710 140 700.3 135.8Q690.6 131.6 683.3 124.3Q676 117 671.8 107.3Q667.6 97.6 667.6 86.6L667.6 86.6L667.6 53.2Q667.6 42.2 671.8 32.5Q676 22.8 683.2 15.6Q690.4 8.4 700.1 4.2Q709.8 0 720.8 0L720.8 0L859 0Q870 0 879.6 4.1Q889.2 8.2 896.4 15.3Q903.6 22.4 907.8 32Q912 41.6 912.2 52.6L912.2 52.6L807.4 52.6L807.4 20.8Q807.4 17.6 804.2 17.6L804.2 17.6L775.6 17.6Q772.4 17.6 772.4 20.8L772.4 20.8L772.4 119.2Q772.4 122.4 775.6 122.4L775.6 122.4L804.2 122.4Q807.4 122.4 807.4 119.2L807.4 119.2L807.4 87.6L912.2 87.6Q912 98.4 907.7 107.9Q903.4 117.4 896.2 124.6Q889 131.8 879.4 135.9Q869.8 140 859 140L859 140ZM1094.8 0L1120 0L1050 70.2L1093.4 70.2L1137.8 140L1075.8 140L1034.6 75L1034.6 140L928.2 140L928.2 0L1034.6 0L1034.6 60.2L1094.8 0Z"/></svg><span class="sr">Flock</span>
        <span class="cost"><span>a month</span><b class="num">$12,000<svg class="loop" viewBox="0 0 200 80" preserveAspectRatio="none" aria-hidden="true"><path pathLength="1" d="M110 6C166 4 198 20 196 40C194 61 152 76 100 76C46 76 3 62 4 41C5 18 48 5 100 4C134 4 160 9 180 17"/></svg></b></span>
        <span class="pitch">The whole studio, facing the same way. Geese will talk.</span>
        <span class="gets"><span>Everything in Duck, times five</span><span>A launch a month</span><span>Your own seat at the pond</span></span>
        <span class="birds" aria-hidden="true"><img src="${media}/duck-sit.webp" alt="" loading="lazy" style="--x:20;--h:170;--y:30;--n:1;--mx:38"><img src="${media}/duck-sit.webp" alt="" loading="lazy" style="--x:150;--h:215;--y:12;--n:2;--mx:27"><img src="${media}/duck-sit.webp" alt="" loading="lazy" style="--x:300;--h:250;--y:-12;--n:3;--mx:14"><img src="${media}/duck-sit.webp" alt="" loading="lazy" style="--x:470;--h:220;--y:16;--n:4;--mx:3"><img src="${media}/duck-sit.webp" alt="" loading="lazy" style="--x:620;--h:180;--y:34;--n:5;--mx:-9"></span></label>
    </fieldset>
    <div class="act"><a href="${escapeHtml(value.href)}" id="apply"><svg viewBox="0 0 16 16" stroke="#000" stroke-width="1.2" aria-hidden="true"><path d="M0 7.5H16M8.5 0V16"/></svg><span><span data-slot="cta">${escapeHtml(value.cta)}</span> <span class="roll"><span id="tier">Duck</span></span></span></a><p>Placeholder studio, plans and prices. The duck is a placeholder too.</p></div>
  </section>
</main>
<footer id="contact"><span><span data-slot="brand">${brand}</span>. No geese were consulted.</span><a href="mailto:hello@example.com">hello@example.com</a></footer>
<canvas class="rain" id="rain" aria-hidden="true"></canvas>
</div>`;
}
export function mount(host, props = {}) {
    let current = props;
    const stage = openStage(host, "duck", () => render(props));
    const apply = () => {
        const value = values(current);
        stage.setText("brand", value.brand);
        stage.setText("cta", value.cta);
        stage.$(".logo").setAttribute("aria-label", `${value.brand}, back to top`);
        stage.$("#apply").setAttribute("href", value.href);
    };
    apply();
    if (stage.alive) {
        run(stage, values(props).media);
        stage.on(stage.$("#apply"), "click", () => {
            const plan = stage.$(".panel input:checked").value;
            current.onAction?.(plan);
            stage.emit("action", plan);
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
const clamp = (n, a = 0, b = 1) => Math.min(b, Math.max(a, n));
const span = (n, a, b) => clamp((n - a) / (b - a));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);
/** Scroll progress and the film's frame there: down the slide, take-off, the party, then a slow hover. */
const CUE = [[0, 1], [.04, 1], [.27, 40], [.39, 66], [.68, 128], [.96, 250], [1, 250]];
function frameAt(p) {
    for (let i = 1; i < CUE.length; i++) {
        const [from, first] = CUE[i - 1], [to, last] = CUE[i];
        if (p <= to)
            return mix(first, last, (p - from) / (to - from));
    }
    return 250;
}
/** When each letter of DUCK and FLY enters and lands, in frames. */
const DROP = [[74, 97], [81, 104], [86, 111], [91, 124]];
const TYPE = [[84, 103], [88, 111], [92, 124]];
/** Frames always kept open: one in POST, and NEAR on each side of the visitor. */
const POST = 8, NEAR = 7;
/** The pink faces on the confetti sheet, by how often each is thrown. */
const PINKS = [0, 1, 3, 4, 6, 7, 0, 1, 3, 4, 6, 7, 2, 5];
function run(stage, media) {
    const { root, fx, $, $$ } = stage;
    const fine = matchMedia("(hover: hover) and (pointer: fine)").matches;
    const small = matchMedia("(max-width: 700px)");
    /* ---------- Layout facts ---------- */
    const track = $(".hero"), page = $("#stage"), about = $("#about"), aboutTrack = $(".about-track");
    const inside = $(".inside"), features = $("#features"), pricing = $("#pricing"), contact = $("#contact");
    const canPin = matchMedia("(max-width: 700px), (min-aspect-ratio: 5/4)");
    const win = $(".win"), pic = $(".pic"), go = $("#go"), push = $(".push"), say = $(".say"), line = $(".n1");
    const letters = $$("#duck svg"), thin = $$(".fly path");
    const NOWHERE = { w: 1, h0: 1, dt: 0, db: 0, iw: 1, ih: 1, s0: 1, s1: 1, u: 1, phone: false, go: null };
    let pinned = false, vh = innerHeight, heroTop = 0, heroRun = 1, insideRun = 1, box = NOWHERE;
    function measure() {
        pinned = fx && canPin.matches;
        root.classList.toggle("pin", pinned);
        const probe = document.createElement("div");
        probe.style.cssText = "position:fixed;visibility:hidden;height:100svh;width:0";
        root.append(probe);
        vh = probe.offsetHeight || innerHeight;
        probe.remove();
        heroTop = Math.min(0, vh - page.offsetHeight);
        page.style.setProperty("--hero-top", heroTop + "px");
        about.style.setProperty("--about-top", Math.min(0, vh - about.offsetHeight) + "px");
        heroRun = Math.max(1, track.offsetHeight - page.offsetHeight);
        insideRun = Math.max(1, inside.offsetHeight - features.offsetHeight);
        if (!fx)
            return;
        // The picture window at the start and at the end, and how large the picture is in each.
        const length = (name) => {
            const d = document.createElement("i");
            d.style.cssText = `position:absolute;visibility:hidden;width:0;height:var(${name})`;
            win.append(d);
            const h = d.getBoundingClientRect().height;
            d.remove();
            return h;
        };
        const t0 = length("--t0"), t1 = length("--t1"), b0 = length("--b0"), b1 = length("--b1");
        const w = win.clientWidth, h0 = win.clientHeight, phone = small.matches, iw = phone ? 700 : 1580, ih = 917, u = page.clientWidth / 1600;
        const h1 = h0 - (t1 - t0) - (b1 - b0), s0 = Math.max(w / iw, h0 / ih);
        pic.style.width = iw * s0 + "px";
        pic.style.height = ih * s0 + "px";
        go.style.transform = "none";
        const g = go.getBoundingClientRect(), s = page.getBoundingClientRect();
        box = {
            w, h0, dt: t1 - t0, db: b1 - b0, iw, ih, s0, s1: Math.max(w / iw, h1 / ih), u, phone,
            // The round button waits under the slide and rides to its artboard place with the window, going round the duck.
            go: phone ? null : { x: s.width / 2 - (g.left - s.left + g.width / 2), y: s.height - 82 * u - (g.top - s.top + g.height / 2), k: Math.max(1.5, 52 / g.width) },
        };
        shown = "";
        drawn = "";
        moved();
    }
    /* ---------- Hero film ---------- */
    const film = $("#film"), ctx = film.getContext("2d", { alpha: false });
    const sharp = $("#sharp"), over = sharp.getContext("2d", { alpha: false });
    const folder = `${media}/${small.matches ? "film-m" : "film"}/`, pausedFolder = `${media}/${small.matches ? "film-hd-m" : "film-hd"}/`;
    /** at[i] is the film's frame that file names[i] shows: they are close together where the duck is fast. */
    const reel = {
        total: 0, at: [], names: [], blobs: [],
        open: new Map(), busy: new Set(), here: 0, way: 1,
    };
    let position = 0, drawn = "", state = "", shown = "";
    // Every frame is kept as a small file. Only the ones near the visitor, and one in eight as a safety net, are kept as open pictures:
    // all of them open at once would take over a gigabyte.
    const wanted = (i) => i % POST === 0 || i === reel.total - 1 || Math.abs(i - reel.here) <= NEAR;
    const cost = (i) => {
        const d = (i - reel.here) * reel.way;
        return Math.abs(d) + (d < 0 ? 3 : 0) + (reel.open.size < 6 && i % POST === 0 ? -99 : 0);
    };
    async function openFrame(i, blob) {
        reel.busy.add(i);
        try {
            const picture = await createImageBitmap(blob);
            if (wanted(i) && !stage.signal.aborted) {
                reel.open.set(i, picture);
                drawn = "";
                shown = "";
            }
            else
                picture.close();
        }
        catch {
            reel.blobs[i] = undefined; // not a picture: the frame is skipped
        }
        reel.busy.delete(i);
        pump();
        wake();
    }
    function pump() {
        if (stage.signal.aborted)
            return;
        for (const [i, picture] of reel.open)
            if (!wanted(i)) {
                reel.open.delete(i);
                picture.close();
            }
        const list = [];
        for (let i = 0; i < reel.total; i++) {
            const blob = reel.blobs[i];
            if (blob && wanted(i) && !reel.open.has(i) && !reel.busy.has(i))
                list.push([i, blob]);
        }
        list.sort(([a], [b]) => cost(a) - cost(b));
        for (const [i, blob] of list.slice(0, Math.max(0, 4 - reel.busy.size)))
            void openFrame(i, blob);
    }
    async function loadReel() {
        if (!fx || stage.saveData)
            return;
        const manifest = await stage.json(`${folder}manifest.json`);
        if (!manifest)
            return; // not downloaded: the stills carry the page
        reel.total = manifest.frames.length;
        reel.at = manifest.at;
        reel.names = manifest.frames;
        const order = new Set(); // coarse to fine
        for (const step of [POST, 4, 2, 1])
            for (let i = 0; i < reel.total; i += step)
                order.add(i);
        const queue = [...order];
        const worker = async () => {
            for (let i = queue.shift(); i !== undefined && !stage.signal.aborted; i = queue.shift()) {
                try {
                    const response = await fetch(folder + reel.names[i], { signal: stage.signal });
                    if (response.ok) {
                        reel.blobs[i] = await response.blob();
                        pump();
                    }
                }
                catch { /* a missing frame is skipped */ }
            }
        };
        await Promise.all(Array.from({ length: 6 }, worker));
    }
    const near = (i, by) => {
        for (let k = i; k >= 0 && k < reel.total; k += by)
            if (reel.open.has(k))
                return k;
        return -1;
    };
    const at = (i) => reel.at[i] ?? 1;
    const nearest = (f) => {
        let best = 0;
        reel.at.forEach((n, i) => { if (Math.abs(n - f) < Math.abs(at(best) - f))
            best = i; });
        return best;
    };
    function draw(f) {
        // Frames are blended with their neighbour, so a slow scroll moves smoothly. Most of the time one frame is alone, or the confetti would look doubled.
        let i = 0;
        while (i < reel.total - 1 && at(i + 1) <= f + .001)
            i++;
        if (i !== reel.here) {
            reel.way = i > reel.here ? 1 : -1;
            reel.here = i;
            pump();
        }
        let a = near(i, -1), b = near(Math.min(i + 1, reel.total - 1), 1);
        if (a < 0)
            a = b;
        if (b < 0)
            b = a;
        // While the exact pair is still opening, show the closer neighbour alone rather than mixing two distant frames.
        if (b - a > 1) {
            if (f - at(a) < at(b) - f)
                b = a;
            else
                a = b;
        }
        const A = reel.open.get(a), B = reel.open.get(b);
        if (!A || !B)
            return;
        const t = a === b ? 0 : Math.round(smooth(span((f - at(a)) / (at(b) - at(a)), .2, .8)) * 8) / 8, key = !t ? `${a}` : t === 1 ? `${b}` : `${a}:${b}:${t}`;
        if (key === drawn)
            return;
        drawn = key;
        const w = Math.min(A.width, Math.round(box.iw * box.s0 * (devicePixelRatio || 1))), h = Math.round(w * A.height / A.width);
        if (film.width !== w || film.height !== h) {
            film.width = w;
            film.height = h;
            ctx.imageSmoothingQuality = "high";
        }
        ctx.globalAlpha = 1;
        ctx.drawImage(A, 0, 0, w, h);
        page.classList.add("filmed"); // until now the canvas is black, and would hide the last still
        if (t) {
            ctx.globalAlpha = t;
            ctx.drawImage(B, 0, 0, w, h);
            ctx.globalAlpha = 1;
        }
    }
    /* Image compression turns the long pink gradient into faint flat squares. A grain of one or two levels, far too weak to see, breaks them up. */
    if (fx) {
        const c = document.createElement("canvas"), g = c.getContext("2d"), n = 256;
        c.width = c.height = n;
        const noise = g.createImageData(n, n);
        for (let i = 0; i < noise.data.length; i += 4) {
            noise.data[i] = noise.data[i + 1] = noise.data[i + 2] = Math.random() < .5 ? 0 : 255;
            noise.data[i + 3] = Math.random() * 5;
        }
        g.putImageData(noise, 0, 0);
        const grain = $("#grain");
        grain.style.backgroundImage = `url(${c.toDataURL()})`;
        grain.style.backgroundSize = n / (devicePixelRatio || 1) + "px";
    }
    /* When the film stops, it settles on one real frame, and that frame alone is fetched at full size and laid over the canvas. */
    const wantPaused = (devicePixelRatio || 1) >= 1.5 && !stage.saveData, paused = new Map();
    let resting = false, offset = 0, restAt = 0, restTimer = 0, sharpFor = -1, fetching;
    function moved() {
        clearTimeout(restTimer);
        restTimer = 0;
        resting = false;
        if (sharpFor < 0)
            return;
        sharpFor = -1;
        fetching?.abort(); // one at a time: a frame nobody rests on any more is not waited for
        sharp.classList.remove("on");
    }
    function stopped() {
        if (restTimer || resting || state !== "playing")
            return;
        restTimer = stage.later(() => { restTimer = 0; resting = true; restAt = nearest(frameAt(position)); wake(); }, 120);
    }
    async function pausedFrame(i) {
        const kept = paused.get(i);
        if (kept)
            return kept;
        fetching = new AbortController();
        const response = await fetch(pausedFolder + reel.names[i], { signal: fetching.signal });
        if (!response.ok)
            return undefined;
        const picture = await createImageBitmap(await response.blob());
        if (stage.signal.aborted) {
            picture.close();
            return undefined;
        }
        paused.set(i, picture);
        if (paused.size > 3)
            for (const [old, first] of paused) {
                first.close();
                paused.delete(old);
                break;
            }
        return picture;
    }
    async function sharpen(i) {
        if (!wantPaused || sharpFor === i || !reel.names[i])
            return;
        sharpFor = i;
        try {
            const picture = await pausedFrame(i);
            if (!picture || sharpFor !== i)
                return;
            // Sized to the screen's own pixels at this moment, so the browser resamples once, at its best quality.
            const w = Math.round(box.iw * scaleAt(at(i)) * devicePixelRatio), h = Math.round(w * box.ih / box.iw);
            if (sharp.width !== w || sharp.height !== h) {
                sharp.width = w;
                sharp.height = h;
            }
            over.imageSmoothingQuality = "high";
            over.drawImage(picture, 0, 0, w, h);
            sharp.classList.add("on");
        }
        catch { /* not downloaded, or offline: the film's frame stays */ }
    }
    stage.cleanup(() => {
        fetching?.abort();
        for (const picture of [...reel.open.values(), ...paused.values()])
            picture.close();
        reel.open.clear();
        paused.clear();
        reel.blobs = [];
    });
    const slideAt = (f) => smooth(span(f, 64, 101)), scaleAt = (f) => mix(box.s0, box.s1, slideAt(f));
    function tumble(el, f, [from, to], big) {
        const t = span(f, from, to), e = Math.pow(1 - t, 1.7), u = box.phone ? innerWidth / 1000 : box.u;
        el.style.visibility = t ? "" : "hidden";
        if (t === 1) {
            el.style.transform = "";
            el.style.fill = "";
            return;
        }
        // On a phone DUCK sits below the picture, so its letters are thrown up from the floor instead.
        const y = box.phone && big ? 230 * e : -330 * e, x = 70 * e;
        el.style.transform = `translate(${(x * u).toFixed(1)}px, ${(y * u).toFixed(1)}px) rotateZ(${(24 * e).toFixed(1)}deg) rotateY(${(-46 * Math.sin(e * 3.1)).toFixed(1)}deg) rotateX(${(-165 * e).toFixed(1)}deg)`;
        const c = Math.pow(1 - t, .8); // pink in the air, white when it lands
        el.style.fill = `rgb(${Math.round(255 - 24 * c)} ${Math.round(255 - 95 * c)} ${Math.round(255 - 50 * c)})`;
    }
    function showFilm(p) {
        position = p;
        const f = frameAt(p), ready = reel.open.size > 5;
        const next = f >= 249.9 || (!ready && f > 60) ? "landed" : f <= 1.05 || !ready ? "" : "playing";
        const key = f.toFixed(2) + next + offset.toFixed(2);
        if (key === shown)
            return;
        shown = key;
        if (ready && f > 1)
            draw(clamp(f + offset, 1, 250));
        if (next !== state) {
            state = next;
            page.classList.toggle("playing", next === "playing");
            page.classList.toggle("landed", next === "landed");
        }
        // The window leaves the full screen for its place on the artboard; the picture keeps a quarter of its spare height above.
        const q = slideAt(f), s = scaleAt(f), top = box.dt * q, h = box.h0 - (box.dt + box.db) * q;
        win.style.clipPath = `inset(${top.toFixed(2)}px 0 ${(box.db * q).toFixed(2)}px 0)`;
        pic.style.transform = `translate(${((box.w - box.iw * s) / 2).toFixed(2)}px, ${(top - (box.ih * s - h) * .25).toFixed(2)}px) scale(${(s / box.s0).toFixed(5)})`;
        letters.forEach((l, i) => tumble(l, f, DROP[i], true));
        thin.forEach((l, i) => tumble(l, f, TYPE[i], false));
        say.style.opacity = smooth(span(f, 85, 104)).toFixed(3);
        if (box.phone)
            line.style.opacity = say.style.opacity;
        push.style.opacity = (box.phone ? 1 - span(f, 60, 70) : 1 - span(f, 2, 9)).toFixed(3);
        if (box.go) {
            const g = 1 - smooth(span(f, 60, 102)), arc = -Math.sin(g * Math.PI) * 250 * box.u;
            go.style.transform = g ? `translate(${(box.go.x * g + arc).toFixed(1)}px, ${(box.go.y * g).toFixed(1)}px) scale(${mix(1, box.go.k, g).toFixed(3)})` : "";
        }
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
    function letGo() {
        if (state === "landed" || !fx)
            return goTo("about", true);
        if (pinned)
            return rideTo(stage.pageTop(track) - heroTop + heroRun, 6800);
        // Upright tablets do not pin: the film plays on its own clock.
        const start = performance.now();
        stage.cancelFrame(timed);
        const step = (now) => {
            const p = clamp((now - start) / 6800);
            showFilm(p);
            fold();
            if (p < 1)
                timed = stage.frame(step);
        };
        timed = stage.frame(step);
    }
    if (fx)
        stage.on(pic, "click", () => { if (state !== "landed")
            letGo(); });
    stage.on(window, "keydown", (e) => {
        const hero = track.getBoundingClientRect();
        if (e.key === "Escape" && pinned && hero.top < 0 && hero.bottom > vh * .5)
            rideTo(stage.pageTop(root), 1400);
    });
    /* ---------- The crossing: confetti lands like tiles, flips from pink to black, then turns edge-on and is gone ---------- */
    const rain = $("#rain"), pen = rain.getContext("2d");
    let faces, tiles = [], loose = [], W = 0, Hh = 0, lastT = -1;
    if (fx) {
        // The small sheet is in every project; the sharp one comes with the media.
        stage.picture(`${media}/confetti.webp`).catch(() => stage.picture(`${media}/confetti-1200.webp`))
            .then((sheet) => { faces = sheet; lastT = -1; wake(); }, () => { });
    }
    function layTiles() {
        const dpr = Math.min(devicePixelRatio || 1, innerWidth > 1700 ? 1.6 : 2);
        W = innerWidth;
        Hh = innerHeight;
        rain.width = W * dpr;
        rain.height = Hh * dpr;
        pen.setTransform(dpr, 0, 0, dpr, 0, 0);
        let seed = 7;
        const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
        const pink = () => PINKS[Math.floor(rnd() * PINKS.length)] ?? 0, dark = () => 8 + Math.floor(rnd() * 3);
        // A honeycomb with overlap: the short side of every oval still reaches its neighbours, so a full floor has no holes.
        const s = clamp(W / 10.5, 96, 190), row = s * .82;
        tiles = [];
        for (let r = -1; r * row < Hh + s; r++)
            for (let c = -1; c * s < W + s; c++) {
                const x = c * s + (r & 1 ? s / 2 : 0) + (rnd() - .5) * s * .1, y = r * row + (rnd() - .5) * s * .1;
                const wave = clamp(((1 - x / W) * .62 + (y / Hh) * .38) * .82 + rnd() * .18); // from the top right, where DUCK's letters came from
                tiles.push({
                    x, y, a: s * .88, b: s * .72, r: mix(-1.05, -.25, rnd()), wave, late: clamp((x / W * .5 + y / Hh * .5) * .8 + rnd() * .2), pink: pink(), dark: dark(),
                    spin: 1 + Math.floor(rnd() * 2), dx: mix(.1, .75, rnd()) * W, dy: -mix(.7, 1.3, rnd()) * Hh, big: mix(1.2, 2.6, rnd()),
                });
            }
        tiles.sort((a, b) => a.wave - b.wave);
        loose = Array.from({ length: Math.round(clamp(W / 70, 9, 22)) }, () => ({
            x: rnd() * W, from: rnd() * .3, a: s * mix(.3, 1.5, rnd() ** 2), r: rnd() * 3, turn: mix(4, 11, rnd()), pink: pink(), dark: dark(), dx: -mix(.05, .35, rnd()) * W,
        }));
        lastT = -1;
    }
    function oval(sheet, x, y, a, b, r, turn, pink, dark) {
        // turn: 0 shows the pink face, half a turn shows the black one, a quarter is edge-on.
        const cell = sheet.naturalWidth / 4, face = cell * .8; // a sheet of four by three cells, each with one oval drawn as a circle
        const c = Math.cos(turn), n = c >= 0 ? pink : dark, w = b * Math.max(Math.abs(c), .045) / face * 2, h = a / face * 2;
        pen.save();
        pen.translate(x, y);
        pen.rotate(r);
        pen.scale(w, h);
        pen.drawImage(sheet, (n % 4) * cell, Math.floor(n / 4) * cell, cell, cell, -cell / 2, -cell / 2, cell, cell);
        const graze = Math.abs(Math.sin(turn)); // the studio light runs across a face just before it goes edge-on
        if (graze > .5) {
            pen.globalAlpha = (c >= 0 ? .62 : .34) * smooth(span(graze, .5, .85)) * (1 - span(graze, .97, 1) * .5);
            pen.fillStyle = c >= 0 ? "#fff" : "#ff8fc6";
            pen.beginPath();
            pen.arc(0, 0, face / 2, 0, 7);
            pen.fill();
        }
        pen.restore();
    }
    const settle = (t) => 1 - Math.pow(1 - t, 2.4);
    function party(t) {
        // 0 to .2 is for reading. Covered at .54, all black by .78, gone at .94.
        features.classList.toggle("awake", t >= .545);
        const sheet = t > .2 && t < .945 ? faces : undefined;
        rain.classList.toggle("on", !!sheet);
        if (!sheet) {
            lastT = t;
            return;
        }
        if (Math.abs(t - lastT) < .0003)
            return;
        lastT = t;
        pen.clearRect(0, 0, W, Hh);
        for (const o of tiles) {
            const e = settle(span(t, .2 + o.wave * .19, .35 + o.wave * .19));
            if (e <= 0)
                continue;
            const flip = smooth(span(t, .55 + o.wave * .12, .66 + o.wave * .12)), out = span(t, .785 + o.late * .09, .85 + o.late * .09);
            if (out >= 1)
                continue;
            const g = 1 - e, k = mix(1, o.big, g) * (1 + Math.sin(flip * Math.PI) * .16) * (1 - out * .25);
            oval(sheet, o.x + o.dx * g, o.y + o.dy * g + out * out * 60, o.a * k, o.b * k, o.r + g * 1.4, g * Math.PI * 2 * o.spin + flip * Math.PI + out * Math.PI / 2, o.pink, o.dark);
        }
        // A few strays pass in front, so the storm has depth.
        for (const o of loose) {
            const q = span(t, .2 + o.from, .5 + o.from);
            if (q <= 0 || q >= 1)
                continue;
            oval(sheet, o.x + o.dx * q, mix(-o.a * 1.2, Hh + o.a * 1.2, q), o.a, o.a * .72, o.r + q, q * o.turn, o.pink, o.dark);
        }
    }
    /* ---------- Features: pick a trick, its picture lands on its letter ---------- */
    const tricks = $$("#list button"), drops = $$("#drops img");
    function pick(i) {
        if (tricks[i]?.getAttribute("aria-pressed") === "true")
            return;
        tricks.forEach((b, k) => b.setAttribute("aria-pressed", String(k === i)));
        drops.forEach((d, k) => d.classList.toggle("on", k === i));
    }
    tricks.forEach((b, i) => {
        stage.on(b, "click", () => pick(i));
        stage.on(b, "focus", () => {
            if (!b.matches(":focus-visible"))
                return;
            pick(i);
            // The list lies unseen under About until the confetti has passed: the keyboard goes straight to it.
            if (fx && !features.classList.contains("open"))
                goTo("features", false);
        });
        // A short wait, so moving the mouse across the list does not throw five pictures at once.
        let hold = 0;
        stage.on(b, "pointerenter", (e) => { if (e.pointerType === "mouse")
            hold = stage.later(() => pick(i), 90); });
        stage.on(b, "pointerleave", () => clearTimeout(hold));
    });
    /* ---------- Things that happen once ---------- */
    let waiting = fx ? $$(".deal") : [];
    function reveal() {
        const now = waiting.filter((el) => el.getBoundingClientRect().top < vh * .82);
        for (const el of now)
            el.classList.add("seen");
        if (now.length)
            waiting = waiting.filter((el) => !now.includes(el));
    }
    /* ---------- Navigation ---------- */
    const links = new Map($$(".nav li a").map((a) => [a.hash.slice(1), a]));
    const spot = $(".nav .drop"), menu = $(".nav .menu");
    let current;
    function placeSpot() {
        const a = current ? links.get(current) : undefined, li = a?.parentElement, ul = li?.parentElement;
        if (li && ul) {
            spot.style.width = li.offsetWidth - 4 + "px";
            spot.style.transform = `translateX(${ul.offsetLeft + li.offsetLeft + 2}px)`;
        }
        spot.style.opacity = a ? "1" : "0";
    }
    function setCurrent(id) {
        if (id === current)
            return;
        current = id;
        links.forEach((a, key) => { if (key === id)
            a.setAttribute("aria-current", "true");
        else
            a.removeAttribute("aria-current"); });
        placeSpot();
    }
    // Hover and keyboard focus open the folded block in CSS; a tap has neither for sure, so it unfolds it until the hero is left.
    let opened = false;
    stage.on(menu, "click", () => { opened = true; fold(); stage.later(() => links.get("about")?.focus({ preventScroll: true }), 80); });
    function fold() {
        const rest = fx && !small.matches && state === "landed" && track.getBoundingClientRect().bottom > vh * .6;
        if (!rest)
            opened = false;
        root.classList.toggle("fold", rest && !opened);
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
                return letGo();
            stage.visit(id);
            goTo(id, true);
            const target = root.querySelector(`#${id}`);
            if (target) {
                target.tabIndex = -1;
                target.focus({ preventScroll: true });
            }
            else
                a.blur();
        });
    stage.on(window, "popstate", () => goTo(location.hash.slice(1), false));
    /* ---------- One loop: reads the scroll, writes the page, sleeps when nothing moves ---------- */
    let frame = 0, past = false;
    const wake = () => { if (!frame)
        frame = stage.frame(tick); };
    function tick() {
        frame = 0;
        let busy = false;
        const whole = root.getBoundingClientRect(), hero = track.getBoundingClientRect(), a = about.getBoundingClientRect(), i = inside.getBoundingClientRect(), price = pricing.getBoundingClientRect();
        root.classList.toggle("away", whole.bottom <= 0 || whole.top >= vh);
        if (pinned) {
            const target = clamp((heroTop - hero.top) / heroRun);
            const next = Math.abs(target - position) < .0008 ? target : position + (target - position) * .18;
            if (next !== position)
                moved();
            // At rest the film eases the last fraction onto a real frame; when it moves again, that small shift melts away.
            const goal = resting ? at(restAt) - frameAt(next) : 0;
            offset = Math.abs(goal - offset) < .02 ? goal : offset + (goal - offset) * .22;
            if (hero.bottom > -vh)
                showFilm(next);
            else
                position = next;
            busy ||= next !== target || offset !== goal;
            if (next === target && hero.bottom > 0) {
                stopped();
                if (resting && offset === goal && drawn === `${restAt}`)
                    void sharpen(restAt);
            }
        }
        else if (fx)
            showFilm(position);
        const t = fx ? clamp(-i.top / insideRun) : 1;
        if (fx) {
            about.style.setProperty("--come", (1 - smooth(span(vh - a.top, vh * .2, vh))).toFixed(3));
            party(t);
            features.classList.toggle("open", t > .915);
            reveal();
            fold();
        }
        setCurrent(price.top < vh * .5 ? "pricing" : (fx ? t > .55 : i.top < vh * .5) ? "features" : a.top < vh * .35 ? "about" : null);
        if (past !== (hero.bottom < vh * .35)) {
            past = !past;
            root.classList.toggle("past", past);
            placeSpot();
        }
        root.classList.toggle("on-light", !small.matches && price.top < 40 && price.bottom > 60);
        if (busy)
            wake();
    }
    stage.on(window, "scroll", wake, { passive: true });
    /* ---------- Pricing ---------- */
    const tier = $("#tier");
    let roll = 0;
    for (const choice of $$(".panel input"))
        stage.on(choice, "change", async () => {
            const mine = ++roll;
            for (const animation of tier.getAnimations())
                animation.cancel();
            if (fx)
                await tier.animate({ transform: ["none", "translateY(-125%)"] }, { duration: 140, easing: "ease-in", fill: "forwards" }).finished.catch(() => undefined);
            if (mine !== roll || stage.signal.aborted)
                return;
            tier.textContent = choice.value;
            for (const animation of tier.getAnimations())
                animation.cancel();
            if (fx)
                tier.animate({ transform: ["translateY(125%)", "none"] }, { duration: 320, easing: "cubic-bezier(.16, 1, .3, 1)" });
        });
    /* ---------- Start ---------- */
    function layout() { measure(); if (fx)
        layTiles(); placeSpot(); wake(); }
    layout();
    let width = innerWidth;
    // A phone's address bar only changes the height: ignore that, so the page never jumps mid-scroll.
    stage.on(window, "resize", () => { if (innerWidth !== width || fine) {
        width = innerWidth;
        layout();
    } });
    stage.fontsReady(layout);
    // A phone shows the portrait stills, which are sharp enough: the wide sharp files are not for it.
    if (small.matches)
        for (const still of $$(".pic img"))
            still.removeAttribute("data-sharp");
    stage.sharpen();
    stage.loaded(() => {
        void loadReel();
        stage.frame(() => goTo(location.hash.slice(1), false));
    });
}
