/**
 * FUTURA · landing page for a product that forecasts numbers.
 *
 * A coil of thousands of small links pulls back out of the dark and ties itself
 * into a knot as the visitor scrolls (a film of 42 frames); the same coil then
 * threads the word of About, bends into the forecast line of Features, and closes
 * into the ring that Pricing fills.
 *
 * render() is its whole markup as HTML (pure; it runs on the server), mount()
 * starts the film and the events on it, and the wrappers beside this file do
 * nothing else.
 */
import { EARLY_MOTION, escapeHtml, openStage, resetCss } from "./template-kit";
export const DEFAULTS = {
    brand: "Futura.ai",
    cta: "Open app",
    href: "#contact",
    media: "/templates-media/futura",
};
const CSS = `
@font-face{font-family:"Manrope";font-style:normal;font-weight:200 800;font-display:swap;src:url("/fonts/manrope/manrope-latin-ext-wght-normal.woff2") format("woff2");unicode-range:U+D,U+20,U+A0,U+100-113,U+116-12B,U+12E-130,U+134-137,U+139-13E,U+141-148,U+14A-14D,U+150-151,U+154-17E,U+192,U+1A0-1A1,U+1AF-1B0,U+218-21B,U+259,U+2C7,U+2DD,U+1E80-1E85,U+1E9E,U+1EF2-1EF9,U+2020,U+20A3,U+20A9-20AB,U+20AE,U+20B1,U+20B4,U+20B9-20BA,U+20BD,U+20BF}
@font-face{font-family:"Manrope";font-style:normal;font-weight:200 800;font-display:swap;src:url("/fonts/manrope/manrope-latin-wght-normal.woff2") format("woff2");unicode-range:U+D,U+20-7E,U+A0-FF,U+131,U+152-153,U+2C6,U+2DA,U+2DC,U+2013-2014,U+2018-201A,U+201C-201E,U+2022,U+2026,U+2039-203A,U+2044,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215}
@keyframes futura-in { from { opacity: 0; } }
[data-template="futura"] {
  & {
    --ground: #dddedf; --black: #000; --coal: #383838; --pale: #f1f1f1; --orange: #fe9c00;
    --arrive: cubic-bezier(.16, 1, .3, 1); --cross: cubic-bezier(.65, 0, .35, 1);
    /* One design pixel of the 1600 x 1000 artboard, small enough that the whole board fits the window. */
    --u: min(calc(100vw / 1600), calc(100svh / 1000));
    --left: max(calc(125 * var(--u)), 84px); --edge: max(20px, calc(20 * var(--u)));
    --rail: clamp(58px, calc(66 * var(--u)), 88px);
    --lit: linear-gradient(-118.3deg, var(--pale) 24.6%, var(--orange) 55.2%);
  }
  * { box-sizing: border-box; margin: 0; }
  & { color-scheme: light; -webkit-text-size-adjust: 100%; }
  & { background: var(--ground); color: #000; font: 500 17px/1.45 "Manrope", ui-sans-serif, system-ui, sans-serif; letter-spacing: -.02em; -webkit-font-smoothing: antialiased; overflow-x: clip; }
  a { color: inherit; } img, svg, canvas { display: block; } h1, h2, h3, p, ol { font: inherit; padding: 0; } button { font: inherit; letter-spacing: inherit; color: inherit; border: 0; background: none; padding: 0; cursor: pointer; }
  .num { font-variant-numeric: tabular-nums; }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  :focus-visible { outline: 3px solid #000; outline-offset: 4px; border-radius: 6px; }
  .caps { font-weight: 600; letter-spacing: -.04em; text-transform: uppercase; }
  .big { font-weight: 500; letter-spacing: -.03em; line-height: .88; }

  /* ---------- The charcoal block from the artboard is the navbar ---------- */
  .rail { position: fixed; z-index: 40; left: calc(20 * var(--u)); top: calc(20 * var(--u)); width: var(--rail); height: calc(var(--rail) * 180 / 66); border-radius: calc(var(--rail) * .152); background: var(--coal); color: #fff; }
  .rail .logo { position: absolute; left: 9.1%; top: 3.33%; width: 81.8%; aspect-ratio: 1; border-radius: calc(var(--rail) * .152); background: linear-gradient(157.5deg, var(--pale) 28.8%, var(--orange) 98.7%); }
  .rail .logo svg { position: absolute; left: 13%; top: 13%; width: 74.1%; opacity: .9; }
  .rail ul { position: absolute; inset: 34.5% 0 1.6%; list-style: none; padding: 0; display: grid; grid-template-rows: repeat(3, 1fr); }
  .rail li a { position: relative; z-index: 1; display: grid; place-items: center; height: 100%; font-size: calc(var(--rail) * .197); font-weight: 600; letter-spacing: -.04em; text-decoration: none; transition: color .25s; }
  .rail li a[aria-current] { color: #000; } .rail :focus-visible { outline-color: var(--orange); outline-offset: -3px; }
  .rail .mark { position: absolute; left: 9.1%; right: 9.1%; top: 34.5%; height: 21.3%; border-radius: calc(var(--rail) * .11); background: linear-gradient(157.5deg, var(--pale) 0%, var(--orange) 78%); opacity: 0; }
  &.away .rail, &.away .rail * { visibility: hidden !important; }
  .rail .menu { display: none; position: absolute; inset: 34.5% 0 0; width: 100%; }
  .rail .menu svg { position: absolute; left: 0; bottom: 0; width: 100%; height: auto; }

  /* ---------- Hero: the artboard. Things hold to the edge they rest on, so it fits any landscape window ---------- */
  .stage { position: relative; height: 100svh; min-height: calc(1000 * var(--u)); overflow: hidden; isolation: isolate; background: var(--ground); --e: 1; }
  .stage > * { position: absolute; }
  .night { inset: 0; background: #000; clip-path: inset(calc(var(--e) * (100% - var(--foot))) 0 0 calc(var(--e) * var(--notch)) round calc(var(--e) * 6px) 0 0 0); --foot: calc(120 * var(--u)); --notch: 39.375%; }
  .knot { left: calc(50% - 445 * var(--k)); top: calc(50% - 345 * var(--k)); width: calc(900 * var(--k)); height: calc(660 * var(--k)); --k: var(--u); }
  .film { inset: 0; width: 100%; height: 100%; opacity: 0; pointer-events: none; }
  .title { left: calc(125 * var(--u)); top: calc(20 * var(--u)); font-weight: 500; font-size: calc(100 * var(--u)); line-height: .8; letter-spacing: -.02em; white-space: nowrap; }
  .title i, .name i { font-style: normal; display: block; position: relative; }
  .name { right: calc(91 * var(--u)); bottom: calc(150 * var(--u)); width: 0; height: calc(397 * var(--u)); font-weight: 500; font-size: calc(100 * var(--fit, 1) * var(--u)); letter-spacing: -.02em; line-height: .72; white-space: nowrap; }
  .name i { position: absolute; left: 0; top: 0; width: calc(397 * var(--u)); transform-origin: 0 0; transform: translateX(calc(72 * var(--u))) rotate(90deg); margin-top: 0; }
  .name i > span:not(.sr) { position: relative; top: -.023em; }
  .open { display: grid; place-items: center; border-radius: calc(10 * var(--u)); background: var(--lit); color: #121212; text-decoration: none; }
  .stage .open { right: calc(20 * var(--u)); top: calc(20 * var(--u)); width: calc(220 * var(--u)); height: calc(70 * var(--u)); min-width: 132px; min-height: 44px; font-size: max(13px, calc(18 * var(--u))); }
  .tile { right: calc(131 * var(--u)); bottom: calc(158 * var(--u)); width: calc(220 * var(--u)); height: calc(380 * var(--u)); border-radius: calc(10 * var(--u)); overflow: hidden; background: linear-gradient(148.2deg, var(--pale) 46.2%, var(--orange) 67.1%); }
  .tile img { position: absolute; left: 0; top: 10%; width: 100%; height: auto; } .tile p { position: absolute; left: 9.1%; top: 7.1%; width: 9.9em; font-size: max(9.5px, calc(14 * var(--u))); line-height: 1.357; letter-spacing: -.04em; }
  .charts { left: calc(65 * var(--u)); bottom: calc(60 * var(--u)); translate: 0 50%; padding: 14px 0; font-size: max(12.5px, calc(18 * var(--u))); line-height: 1; text-decoration: none; }
  .down { right: calc(37 * var(--u)); bottom: calc(60 * var(--u)); translate: 0 50%; display: flex; align-items: center; gap: calc(20 * var(--u)); min-height: 44px; color: #fff; font-size: max(12.5px, calc(18 * var(--u))); line-height: 1; }
  .down svg { width: max(36px, calc(50 * var(--u))); height: auto; } .stage .down:focus-visible { outline-color: #fff; }
  .thumbs { left: calc(39.375% - 80 * var(--u)); bottom: calc(15 * var(--u)); display: flex; gap: calc(10 * var(--u)); }
  .thumbs a { display: block; width: calc(160 * var(--u)); height: calc(90 * var(--u)); border-radius: calc(8 * var(--u)); overflow: hidden; background: var(--ground); } .thumbs img { width: 100%; height: 100%; }
  .thumbs .here { position: absolute; left: 0; top: 0; width: calc(160 * var(--u)); height: calc(90 * var(--u)); border-radius: calc(8 * var(--u)); background: rgb(0 0 0 / .2); pointer-events: none; }
  .thumbs .here::after { content: ""; position: absolute; left: calc(6 * var(--u)); top: calc(80 * var(--u)); width: calc(100 * var(--u)); height: calc(4 * var(--u)); border-radius: 9px; background: linear-gradient(90deg, #d4d4d4, #fe9a00); transform: scaleX(var(--seen, 1)); transform-origin: 0 50%; }
  .thumbs a:focus-visible { outline-color: var(--orange); outline-offset: 2px; }

  /* ---------- About: one word, edge to edge, with the coil threaded through it ---------- */
  .about { position: relative; min-height: 100svh; overflow: hidden; isolation: isolate; display: flex; flex-direction: column; justify-content: center; gap: clamp(30px, 6.4svh, 84px); padding: calc(var(--rail) * 2.73 + 44 * var(--u)) 0 calc(150 * var(--u)); background: var(--ground); }
  .word { position: relative; margin: 0 1.4vw; }
  .word svg { width: 100%; height: auto; overflow: visible; } .word .pair { display: none; }
  .word .over { position: absolute; inset: 0; z-index: 2; } .about .coil { position: absolute; inset: 0; z-index: 1; width: 100%; height: 100%; pointer-events: none; }
  .still { position: absolute; z-index: 1; left: -1.4vw; width: 100vw; max-width: none; top: 34%; }
  .say { display: grid; grid-template-columns: repeat(3, minmax(0, 17.5em)); justify-content: space-between; gap: 28px; padding: 0 calc(131 * var(--u)) 0 var(--left); font-size: clamp(16.5px, 1.38vw, 25px); line-height: 1.32; letter-spacing: -.03em; text-wrap: pretty; }

  /* ---------- Features: the black bar, risen. The coil has become the forecast ---------- */
  .features { position: relative; min-height: 100svh; background: #000; color: #fff; overflow: hidden; display: grid; grid-template-columns: minmax(0, 1fr) minmax(330px, 34vw); grid-template-rows: auto minmax(200px, 1fr) auto; padding: calc(24 * var(--u) + 10px) 0 calc(34 * var(--u)); }
  .features :focus-visible { outline-color: var(--orange); }
  .features header { padding-left: var(--left); }
  .features h2 { font-size: clamp(46px, 6.3vw, 132px); text-wrap: balance; }
  .features header p { margin-top: calc(26 * var(--u) + 4px); max-width: 27em; color: #c9c9c9; }
  .noticed { list-style: none; padding-right: calc(37 * var(--u)); align-self: start; }
  .noticed li { border-top: 1px solid #383838; } .noticed li:first-child { border-top: 0; }
  .noticed button { width: 100%; min-height: 68px; padding: 11px 0; text-align: left; display: grid; grid-template-columns: 14px 5.2em 1fr; column-gap: 12px; align-items: baseline; font-size: 15.5px; line-height: 1.35; }
  .noticed button::before { content: ""; width: 14px; height: 14px; border-radius: 4px; background: #383838; translate: 0 2px; transition: background-color .25s, scale .5s var(--arrive); }
  .noticed .when { color: #a2a2a2; } .noticed b { font-weight: 600; display: block; } .noticed .what { color: #c9c9c9; } .noticed .wait { display: none; color: #8f8f8f; }
  .noticed .ahead b, .noticed .ahead .when { color: #8f8f8f; } .noticed .ahead .what { display: none; } .noticed .ahead .wait { display: inline; }
  .noticed .seen button::before { background: var(--pale); } .noticed .latest button::before { background: var(--orange); scale: 1.25; }
  .flow { position: relative; grid-column: 1 / -1; min-height: 200px; margin-top: 6px; } .flow canvas { position: absolute; inset: 0; width: 100%; height: 100%; } .flow .still { left: 0; top: 40%; height: 60px; object-fit: cover; }
  .time { grid-column: 1 / -1; position: relative; margin: 0 var(--edge); --now: .6; }
  .cells { height: 26px; margin-top: 14px; background: #4a4a4a; -webkit-mask: repeating-linear-gradient(90deg, #000 0 calc(100% / 84 - 2px), transparent 0 calc(100% / 84)); mask: repeating-linear-gradient(90deg, #000 0 calc(100% / 84 - 2px), transparent 0 calc(100% / 84)); border-radius: 5px; overflow: hidden; position: relative; }
  .cells i { position: absolute; top: 0; bottom: 0; background: linear-gradient(90deg, var(--orange), #ffc566); }
  .weeks { display: flex; justify-content: space-between; margin-top: 10px; font-size: 13.5px; color: #a2a2a2; }
  .time input { -webkit-appearance: none; appearance: none; position: absolute; z-index: 3; left: calc(50% / 84 - 22px); width: calc(100% - 100% / 84 + 44px); top: -9px; height: 44px; margin: 0; background: none; cursor: ew-resize; touch-action: pan-y; }
  .time input::-webkit-slider-runnable-track { height: 44px; background: none; } .time input::-moz-range-track { height: 44px; background: none; }
  .time input::-webkit-slider-thumb { -webkit-appearance: none; width: 44px; height: 44px; border-radius: 10px; border: 0; background: radial-gradient(circle, #000 1.4px, transparent 1.8px) 50% 50% / 7px 7px, linear-gradient(157.5deg, var(--pale) 20%, var(--orange) 98%); background-clip: content-box, border-box; padding: 11px; box-shadow: 0 0 0 4px #000; }
  .time input::-moz-range-thumb { box-sizing: border-box; width: 44px; height: 44px; border-radius: 10px; border: 0; background: linear-gradient(157.5deg, var(--pale) 20%, var(--orange) 98%); box-shadow: 0 0 0 4px #000; }
  .time input:focus-visible { outline: 0; } .time input:focus-visible::-webkit-slider-thumb { box-shadow: 0 0 0 3px #000, 0 0 0 6px var(--orange); } .time input:focus-visible::-moz-range-thumb { box-shadow: 0 0 0 3px #000, 0 0 0 6px var(--orange); }
  .flag { position: absolute; z-index: 2; left: calc(100% / 84 * .5 + var(--now) * (100% - 100% / 84)); bottom: calc(100% - 8px); width: 2px; height: var(--pole, 200px); margin-left: -1px; background: linear-gradient(var(--pale), var(--orange)); pointer-events: none; }
  .flag output { position: absolute; bottom: 100%; left: 0; translate: calc(var(--now) * -100%) 0; white-space: nowrap; padding: 9px 13px 10px; border-radius: 10px; background: var(--pale); color: #000; font-size: 14.5px; line-height: 1.25; } .flag output b { font-weight: 600; font-size: 19px; display: block; }

  /* ---------- Pricing: one wide card lit from inside. The ring fills as the slider moves ---------- */
  .pricing { position: relative; background: var(--ground); padding: calc(24 * var(--u) + 10px) var(--edge) calc(60 * var(--u)) var(--left); min-height: calc(100svh - 120 * var(--u)); display: flex; flex-direction: column; }
  .pricing h2 { font-size: clamp(46px, 6.3vw, 132px); }
  .card { position: relative; isolation: isolate; overflow: hidden; margin-top: calc(36 * var(--u) + 6px); flex: 1; min-height: 500px; border-radius: 12px; display: grid; grid-template-columns: minmax(0, 1fr) auto; grid-template-rows: 1fr auto; padding: calc(44 * var(--u)) calc(56 * var(--u)) calc(40 * var(--u)); background: linear-gradient(208deg, var(--pale) 47%, var(--orange) 84%); }
  .deal { display: flex; flex-direction: column; align-items: start; }
  .plan { font-size: clamp(34px, 3.3vw, 66px); line-height: 1.1; } .cost { margin-top: .12em; font-size: clamp(78px, 11vw, 220px); letter-spacing: -.05em; line-height: .86; } .cost small { font-size: 17px; letter-spacing: -.02em; line-height: 1; margin-left: .6em; }
  .has { margin-top: calc(26 * var(--u)); max-width: 27em; min-height: 2.9em; text-wrap: balance; }
  .go { display: inline-grid; place-items: center; margin-top: calc(26 * var(--u)); min-height: 62px; padding: 0 34px; border-radius: 10px; background: #000; color: #fff; text-decoration: none; font-size: 17px; transition: background-color .2s; } .go:hover { background: var(--coal); }
  .hoop { position: relative; align-self: center; width: min(35vw, 52svh, 640px); aspect-ratio: 860 / 800; } .hoop img { position: absolute; inset: 0; width: 100%; height: 100%; }
  .hoop .lit { --f: .5; -webkit-mask: conic-gradient(#000 calc(var(--f) * 360deg - 4deg), transparent calc(var(--f) * 360deg + 4deg)); mask: conic-gradient(#000 calc(var(--f) * 360deg - 4deg), transparent calc(var(--f) * 360deg + 4deg)); }
  .hoop p { position: absolute; inset: 0; display: grid; place-content: center; text-align: center; font-size: clamp(24px, 2.7vw, 48px); letter-spacing: -.05em; line-height: 1; }
  .dose { grid-column: 1 / -1; margin-top: calc(24 * var(--u)); } .dose label { display: flex; justify-content: space-between; gap: 12px; font-weight: 600; } .dose label span:last-child { font-weight: 500; }
  .slide { position: relative; height: 56px; margin-top: 6px; --p: .5; }
  .slide::before { content: ""; position: absolute; inset: 18px 0; border-radius: 6px; background: linear-gradient(#000, #000) 0 0 / calc(28px + var(--p) * (100% - 56px)) 100% no-repeat, rgb(0 0 0 / .16); }
  .slide input { -webkit-appearance: none; appearance: none; position: absolute; inset: 0; width: 100%; height: 56px; margin: 0; background: none; cursor: ew-resize; touch-action: pan-y; }
  .slide input::-webkit-slider-runnable-track { height: 56px; } .slide input::-webkit-slider-thumb { -webkit-appearance: none; width: 56px; height: 56px; border-radius: 10px; background: radial-gradient(circle, #fff 1.4px, transparent 1.8px) 50% 50% / 7px 7px content-box, var(--coal); padding: 17px; box-shadow: 0 0 0 4px var(--orange); }
  .slide input::-moz-range-thumb { box-sizing: border-box; width: 56px; height: 56px; border: 0; border-radius: 10px; background: var(--coal); box-shadow: 0 0 0 4px var(--orange); }
  .slide input:focus-visible { outline: 0; } .slide input:focus-visible::-webkit-slider-thumb { box-shadow: 0 0 0 3px var(--pale), 0 0 0 7px #000; } .slide input:focus-visible::-moz-range-thumb { box-shadow: 0 0 0 3px var(--pale), 0 0 0 7px #000; }
  .note { margin-top: 14px; font-size: 14.5px; }
  footer { position: relative; display: grid; grid-template-columns: 39.375% 1fr; align-items: center; height: max(76px, calc(120 * var(--u))); font-size: 15px; background: var(--ground); }
  footer > span { padding-left: var(--left); } footer a { align-self: stretch; display: flex; align-items: center; justify-content: flex-end; padding: 0 calc(37 * var(--u)) 0 24px; background: #000; color: #fff; border-radius: 6px 0 0; } footer a:focus-visible { outline-color: var(--orange); outline-offset: -6px; }

  /* Laptops with little height, and small landscape tablets. */
  @media (max-width: 1180px) and (min-aspect-ratio: 5/4) { .noticed button { grid-template-columns: 14px 1fr; } .noticed .when { grid-column: 2; grid-row: 1; } .noticed .txt { grid-column: 2; } .noticed button { min-height: 0; padding: 8px 0; font-size: 14.5px; } & { font-size: 16px; }
  }

  /* ---------- Portrait: phones and upright tablets get their own composition ---------- */
  @media (max-aspect-ratio: 5/4), (max-width: 700px) {
    & { --v: min(calc(100vw / 390), calc(100svh / 720)); --left: calc(20 * var(--v)); --edge: calc(20 * var(--v)); }
    .rail { left: 50%; top: auto; bottom: max(12px, env(safe-area-inset-bottom)); width: 330px; height: 62px; margin-left: -165px; border-radius: 12px; transition: opacity .35s, translate .5s var(--arrive); box-shadow: 0 0 0 1px rgb(255 255 255 / .12); }
    &:not(.past) .rail { opacity: 0; translate: 0 24px; visibility: hidden; }
    .rail .logo { left: 6px; top: 6px; width: 50px; border-radius: 9px; }
    .rail ul { inset: 6px 6px 6px 62px; grid-template: none; grid-auto-flow: column; grid-auto-columns: 1fr; } .rail li a { font-size: 15px; }
    .rail .mark { left: 62px; right: auto; top: 6px; bottom: 6px; height: auto; width: calc((100% - 68px) / 3); border-radius: 9px; } .rail .menu { display: none !important; }

    .stage { min-height: 560px; }
    .night { --foot: calc(116 * var(--v)); --notch: 12%; }
    .knot { --k: calc(.475 * var(--v)); top: calc(50% - 20 * var(--v) - 345 * var(--k)); }
    .title { left: calc(20 * var(--v)); top: calc(22 * var(--v)); font-size: calc(58 * var(--v)); line-height: .86; }
    .stage .open { right: calc(16 * var(--v)); top: calc(20 * var(--v)); width: calc(118 * var(--v)); min-width: 104px; height: calc(46 * var(--v)); font-size: calc(14.5 * var(--v)); border-radius: calc(9 * var(--v)); }
    .tile { left: calc(20 * var(--v)); right: auto; bottom: calc(166 * var(--v)); width: calc(200 * var(--v)); height: auto; background: none; overflow: visible; border-radius: 0; } .tile img { display: none; } .tile p { position: static; width: auto; font-size: calc(15.5 * var(--v)); line-height: 1.3; }
    .thumbs { left: calc(20 * var(--v)); right: calc(20 * var(--v)); bottom: calc(83 * var(--v)); gap: calc(8 * var(--v)); } .thumbs a, .thumbs .here { flex: 1; width: calc((100% - 16 * var(--v)) / 3); height: calc(66 * var(--v)); border-radius: calc(8 * var(--v)); } .thumbs img { object-fit: cover; }
    .thumbs .here::after { left: 6%; top: auto; bottom: 8%; width: 62%; height: 4px; }
    .name { left: calc(12% + 18 * var(--v)); right: auto; bottom: calc(26 * var(--v)); width: auto; height: auto; color: #fff; font-size: calc(52 * var(--fit, 1) * var(--v)); } .name i { position: relative; width: auto; transform: none; }
    .charts { display: none; } .down { right: calc(18 * var(--v)); bottom: calc(44 * var(--v)); } .down span { display: none; } .down svg { width: calc(46 * var(--v)); }

    .about { padding: calc(40 * var(--v)) 0 calc(112 * var(--v)); gap: calc(54 * var(--v)); }
    .word { margin: 0 calc(14 * var(--v)); } .word .one { display: none; } .word .pair { display: block; } .word .pair + .pair { margin-top: calc(22 * var(--v)); } .word .still { top: 62%; }
    .say { grid-template-columns: 1fr; padding: 0 calc(20 * var(--v)); gap: calc(14 * var(--v)); font-size: clamp(17px, calc(20 * var(--v)), 27px); line-height: 1.3; }
    .features { display: flex; flex-direction: column; padding: calc(26 * var(--v)) 0 100px; } .features header, .noticed { padding: 0 calc(20 * var(--v)); } .features h2, .pricing h2 { font-size: calc(48 * var(--v)); }
    .flow { height: calc(280 * var(--v)); flex: none; margin-top: calc(56 * var(--v)); } .noticed { align-self: stretch; margin-top: calc(26 * var(--v)); order: 3; } .noticed button { font-size: 16px; min-height: 72px; }
    .weeks span:nth-child(even) { display: none; }
    .pricing { padding: calc(30 * var(--v)) calc(12 * var(--v)) calc(40 * var(--v)); min-height: 0; } .pricing h2 { padding-left: calc(8 * var(--v)); }
    .card { grid-template-columns: minmax(0, 1fr); grid-template-rows: none; padding: calc(24 * var(--v)) calc(18 * var(--v)); background: linear-gradient(176deg, var(--pale) 54%, var(--orange) 90%); }
    .hoop { width: min(100%, 420px); justify-self: center; order: 2; margin: calc(14 * var(--v)) 0; } .dose { order: 3; margin: 0; } .cost { font-size: calc(96 * var(--v)); } .plan { font-size: calc(34 * var(--v)); } .deal { display: contents; } .deal > :first-child { order: 0; } .cost { order: 1; } .has { order: 4; margin-top: 18px; } .go { order: 5; width: 100%; }
    .hoop p { font-size: min(8.6vw, 38px); }
    footer { grid-template-columns: 1fr; height: auto; padding: 0 0 86px; background: #000; } footer > span { padding: 22px calc(20 * var(--v)) 0; color: #c9c9c9; } footer a { background: none; justify-content: flex-start; padding: 6px calc(20 * var(--v)) 18px; min-height: 44px; }
  }

  @media (max-aspect-ratio: 5/4) and (min-width: 701px) { .say { grid-template-columns: repeat(3, 1fr); font-size: clamp(17px, 2.35vw, 26px); gap: 24px; } .about { gap: 5svh; }
  }
  &.fx .rail .mark { transition: transform .5s var(--arrive), opacity .3s; } .rail .mark.on { opacity: 1; }
  /* On the finished artboard the three links fold back into MENU, as designed. A pointer, a tap or a key brings them out. */
  &.fx .rail .menu { display: block; opacity: 0; pointer-events: none; visibility: hidden; transition: opacity .3s, visibility 0s .3s; } &.fx .rail ul { transition: opacity .3s, visibility 0s; }
  &.fx .rail.shut:not(:hover, .out) .menu { opacity: 1; visibility: visible; pointer-events: auto; transition-delay: 0s; } &.fx .rail.shut:not(:hover, .out) ul { opacity: 0; visibility: hidden; transition-delay: 0s, .3s; }

  &.fx .hero::after { content: ""; display: block; height: 260svh; }
  &.fx .stage { position: sticky; top: 0; --t: 0; --n: 0; --rise: 1; --card: 0; --e: 0; }
  &.fx .film { opacity: 1; } &.fx .knot { opacity: 0; } &.fx .landed .knot, &.fx .nofilm .knot { opacity: 1; } &.fx .landed .film { opacity: 0; transition: opacity .12s linear .1s; } &.fx .film.wait { opacity: 0; } &.fx .film { transition: opacity .5s; } &.fx .playing .film { transition: none; }
  /* The type arrives letter by letter, each growing from nothing to full size, as in the film. */
  &.fx .split span[style] { position: absolute; top: 0; transform-origin: 50% 62%; scale: clamp(0, (var(--t) * (var(--of) + 4) - var(--i)) / 4, 1); } &.fx .name .split span[style] { scale: clamp(0, (var(--n) * (var(--of) + 4) - var(--i)) / 4, 1); top: -.023em; }
  &.fx .title i:not(.split) { opacity: 0; }
  &.fx .split { min-height: .8em; } &.fx .name .split { min-height: .72em; }
  &.fx .title.early { color: #fff; transform: translateY(calc(100svh - 312 * var(--u))); }
  &.fx .thumbs, &.fx .charts { transform: translateY(calc(var(--rise) * 130 * var(--u))); } &.fx .charts { opacity: calc(1 - var(--rise)); } &.fx .tile { opacity: var(--card); }
  &.fx .stage .open, &.fx .rail, &.fx .down { animation: futura-in 1s var(--arrive) .35s backwards; }
  &.fx .thumbs .here { transition: transform .5s var(--arrive); }
  &.fx .stage .open:hover { filter: brightness(1.04); }

  &.fx .about-track::after { content: ""; display: block; height: 200svh; }
  /* A layer of its own, so its text sits on whole pixels wherever the page around it starts. */
  &.fx .about { position: sticky; top: var(--about-top, 0px); will-change: transform; }
  &.fx .word .over { opacity: var(--over, 1); } &.fx .say { opacity: var(--say, 1); }
  &.fx .inside { position: relative; z-index: 1; margin-top: -300svh; pointer-events: none; } &.fx .inside::after { content: ""; display: block; height: 200svh; }
  &.fx .features { position: sticky; top: 0; opacity: 0; visibility: hidden; } &.fx .features.awake { opacity: 1; visibility: visible; pointer-events: auto; }
  &.fx .features :is(header > *, .noticed li, .time) { transition: opacity .6s var(--arrive), transform .8s var(--arrive); } &.fx .features:not(.told) :is(header > *, .noticed li, .time) { opacity: 0; transform: translateY(22px); }
  &.fx .noticed li:nth-child(1) { transition-delay: .1s; } &.fx .noticed li:nth-child(2) { transition-delay: .16s; } &.fx .noticed li:nth-child(3) { transition-delay: .22s; } &.fx .noticed li:nth-child(4) { transition-delay: .28s; }
  &.fx .pricing, &.fx footer { z-index: 2; }
  &.fx .roll { display: inline-block; overflow: hidden; vertical-align: bottom; } &.fx .roll > span { display: inline-block; }
  @media (max-aspect-ratio: 5/4), (max-width: 700px) {
    &.fx .hero::after { height: 190svh; }
    &.fx .title.early { transform: translateY(calc(100svh - 330 * var(--v))); }
    &.fx .thumbs { transform: translateY(calc(var(--rise) * 190 * var(--v))); }
  }
}
`;
function values(props) {
    const given = Object.fromEntries(Object.entries(props).filter(([name, value]) => name in DEFAULTS && value !== undefined));
    return { ...DEFAULTS, ...given };
}
/** "Futura.ai" → "Futura": how running text says the name. */
const short = (brand) => brand.replace(/\.[a-z]{2,}$/i, "");
/** Roughly how wide a name is set, in ems: "Futura.ai" is 4.4. */
const width = (name) => [...name].reduce((sum, c) => sum + (/[iljtfrI.,:;'|! ]/.test(c) ? .32 : /[mwMW@]/.test(c) ? .9 : /[A-Z]/.test(c) ? .72 : .6), 0);
/** The size of the name beside the coil: a brand longer than the artboard's is set smaller, so it keeps its length. */
const fit = (brand) => String(Math.round(Math.min(1, width(DEFAULTS.brand) / Math.max(1, width(brand))) * 1000) / 1000);
export function render(props = {}) {
    const value = values(props);
    const media = escapeHtml(value.media), brand = escapeHtml(value.brand), name = escapeHtml(short(value.brand)), cta = escapeHtml(value.cta);
    return `<div data-template="futura">${EARLY_MOTION}<style>${resetCss("futura")}${CSS}</style>
<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
  <pattern id="dots" width="5.22" height="39.2" patternUnits="userSpaceOnUse"><path d="M0.00 37.45a1.75 1.75 0 1 1 3.5 0a1.75 1.75 0 1 1-3.5 0M0.20 32.85a1.55 1.55 0 1 1 3.1 0a1.55 1.55 0 1 1-3.1 0M0.35 28.20a1.40 1.40 0 1 1 2.8 0a1.40 1.40 0 1 1-2.8 0M0.55 23.50a1.20 1.20 0 1 1 2.4 0a1.20 1.20 0 1 1-2.4 0M0.70 18.95a1.05 1.05 0 1 1 2.1 0a1.05 1.05 0 1 1-2.1 0M0.90 14.25a0.85 0.85 0 1 1 1.7 0a0.85 0.85 0 1 1-1.7 0M1.05 9.60a0.70 0.70 0 1 1 1.4 0a0.70 0.70 0 1 1-1.4 0M1.20 5.05a0.55 0.55 0 1 1 1.1 0a0.55 0.55 0 1 1-1.1 0M1.40 0.35a0.35 0.35 0 1 1 0.7 0a0.35 0.35 0 1 1-0.7 0"/></pattern>
  <path id="fore" d="M70 0V-720H490V-631H159V-404.5H430V-315.5H159V0ZM765 15Q684.5 15 626.2 -21.5Q568 -58 536.5 -122.5Q505 -187 505 -270.5Q505 -355.5 537 -419.5Q569 -483.5 627.5 -519.2Q686 -555 765 -555Q846 -555 904.5 -518.8Q963 -482.5 994.2 -418.2Q1025.5 -354 1025.5 -270.5Q1025.5 -186 994 -121.8Q962.5 -57.5 904 -21.2Q845.5 15 765 15ZM765 -69.5Q849 -69.5 890 -125.5Q931 -181.5 931 -270.5Q931 -362 889.5 -416.2Q848 -470.5 765 -470.5Q708.5 -470.5 672 -445Q635.5 -419.5 617.5 -374.5Q599.5 -329.5 599.5 -270.5Q599.5 -179.5 641.5 -124.5Q683.5 -69.5 765 -69.5ZM1105.5 0V-540H1185V-409.5L1172 -426.5Q1181.5 -451.5 1196.8 -472.5Q1212 -493.5 1231 -507Q1252 -524 1278.5 -533Q1305 -542 1332.5 -543.8Q1360 -545.5 1384 -540V-456.5Q1356 -464 1322.5 -460.5Q1289 -457 1260.5 -436Q1234.5 -417.5 1220.2 -391Q1206 -364.5 1200.5 -333.8Q1195 -303 1195 -271V0ZM1673 15Q1593.5 15 1534.2 -20.2Q1475 -55.5 1442 -118.8Q1409 -182 1409 -266.5Q1409 -355 1441.5 -419.8Q1474 -484.5 1532.2 -519.8Q1590.5 -555 1669 -555Q1750.5 -555 1807.8 -517.5Q1865 -480 1893.8 -410.5Q1922.5 -341 1918.5 -245H1828.5V-277Q1827 -376.5 1788 -425.8Q1749 -475 1672 -475Q1589.5 -475 1546.5 -422Q1503.5 -369 1503.5 -270Q1503.5 -174.5 1546.5 -122Q1589.5 -69.5 1669 -69.5Q1722.5 -69.5 1762 -94Q1801.5 -118.5 1824 -164.5L1909.5 -135Q1878 -63.5 1814.8 -24.2Q1751.5 15 1673 15ZM1473.5 -245V-316.5H1872.5V-245ZM2203.5 14.5Q2107 14.5 2045.2 -27.8Q1983.5 -70 1969.5 -146L2060.5 -160.5Q2071.5 -116.5 2111 -90.8Q2150.5 -65 2209 -65Q2264.5 -65 2296 -88Q2327.5 -111 2327.5 -150.5Q2327.5 -173.5 2317 -187.8Q2306.5 -202 2273.8 -214.5Q2241 -227 2175 -244.5Q2103.5 -263.5 2062.5 -284Q2021.5 -304.5 2004 -331.5Q1986.5 -358.5 1986.5 -397Q1986.5 -444.5 2012.5 -480.2Q2038.5 -516 2085.2 -535.5Q2132 -555 2194 -555Q2255.5 -555 2304 -535.5Q2352.5 -516 2382.2 -480.2Q2412 -444.5 2417.5 -397L2326.5 -380.5Q2320 -424 2284.8 -449Q2249.5 -474 2194 -475.5Q2141.5 -477.5 2108.8 -457Q2076 -436.5 2076 -401.5Q2076 -382 2088.2 -368Q2100.5 -354 2133.8 -341.5Q2167 -329 2230.5 -313Q2302 -295 2343.2 -273.8Q2384.5 -252.5 2402 -223.8Q2419.5 -195 2419.5 -153Q2419.5 -75 2362 -30.2Q2304.5 14.5 2203.5 14.5ZM2510 -635.5V-727.5H2599V-635.5ZM2510 0V-540H2599V0ZM2937.5 255Q2895 255 2854.5 242Q2814 229 2780.2 202.8Q2746.5 176.5 2724 136.5L2805.5 93.5Q2825.5 133 2862.2 151Q2899 169 2938 169Q2989.5 169 3023.5 150.2Q3057.5 131.5 3073.8 94.5Q3090 57.5 3089.5 2.5V-145H3100V-540H3179V3.5Q3179 25.5 3177.8 46Q3176.5 66.5 3172.5 86.5Q3162 144 3131 181.2Q3100 218.5 3051 236.8Q3002 255 2937.5 255ZM2931 15Q2855.5 15 2801.5 -22.8Q2747.5 -60.5 2718.2 -125Q2689 -189.5 2689 -270.5Q2689 -351.5 2718.2 -416Q2747.5 -480.5 2801.5 -517.8Q2855.5 -555 2930.5 -555Q3007 -555 3059 -518Q3111 -481 3137.8 -416.5Q3164.5 -352 3164.5 -270.5Q3164.5 -190 3137.8 -125.2Q3111 -60.5 3059 -22.8Q3007 15 2931 15ZM2942 -66.5Q2996.5 -66.5 3031.5 -92.8Q3066.5 -119 3083.2 -165.2Q3100 -211.5 3100 -270.5Q3100 -330.5 3083.2 -376.2Q3066.5 -422 3032 -447.8Q2997.5 -473.5 2944.5 -473.5Q2889.5 -473.5 2853.8 -446.5Q2818 -419.5 2800.8 -373.5Q2783.5 -327.5 2783.5 -270.5Q2783.5 -213 2801 -166.8Q2818.5 -120.5 2853.8 -93.5Q2889 -66.5 2942 -66.5ZM3673.5 0V-270.5Q3673.5 -309 3666.8 -344.5Q3660 -380 3643.2 -408.2Q3626.5 -436.5 3598.2 -453Q3570 -469.5 3527 -469.5Q3493.5 -469.5 3466.2 -458.2Q3439 -447 3419.5 -424Q3400 -401 3389.2 -366.2Q3378.5 -331.5 3378.5 -284.5L3320 -302.5Q3320 -381 3348.2 -437.2Q3376.5 -493.5 3427.8 -523.8Q3479 -554 3548.5 -554Q3601 -554 3638 -537.5Q3675 -521 3699.5 -493.8Q3724 -466.5 3738 -432.8Q3752 -399 3757.8 -364.2Q3763.5 -329.5 3763.5 -298.5V0ZM3288.5 0V-720H3368.5V-322.5H3378.5V0ZM4165 0Q4117 9.5 4070.2 7.8Q4023.5 6 3987 -11.2Q3950.5 -28.5 3931.5 -65Q3915.5 -97 3914.2 -129.8Q3913 -162.5 3913 -204V-690H4002V-208Q4002 -175 4002.8 -151.5Q4003.5 -128 4013 -111Q4031 -79 4070.2 -73.5Q4109.5 -68 4165 -76.5ZM3803.5 -466.5V-540H4165V-466.5Z"/>
  <!-- The parts of the letters that pass in front of the coil. Everywhere else the coil is in front. -->
  <clipPath id="front"><path d="M50-740H500V20H50zM770-740H1390V20H770zM1395-740H1650V20H1395zM1960-740H2430V20H1960zM2935-740H3240V270H2935zM3270-740H3400V20H3270zM3790-740H4180V20H3790z"/></clipPath>
</defs></svg>
<header>
  <nav class="rail" id="rail" aria-label="Sections">
    <a class="logo" href="#top" aria-label="${brand}, back to top"><svg viewBox="0 0 40 39.2" aria-hidden="true"><rect width="40.3" height="39.2" fill="url(#dots)"/></svg></a>
    <span class="mark" aria-hidden="true"></span>
    <ul><li><a href="#about">About</a></li><li><a href="#features">Features</a></li><li><a href="#pricing">Pricing</a></li></ul>
    <button class="menu" type="button" aria-label="Show the menu"><svg viewBox="0 62 66 118" fill="#fff" aria-hidden="true"><path transform="translate(12.8 126.2)" d="M1 0V-10.2H3.8L5.7 -4.9Q5.8 -4.6 5.9 -4.2Q6.1 -3.7 6.2 -3.2Q6.3 -2.6 6.4 -2.1Q6.6 -1.6 6.7 -1.2H6.3Q6.4 -1.6 6.5 -2.1Q6.6 -2.6 6.7 -3.2Q6.9 -3.7 7 -4.2Q7.1 -4.6 7.2 -4.9L9.1 -10.2H11.9V0H10.1V-5.1Q10.1 -5.5 10.1 -5.9Q10.1 -6.4 10.1 -6.9Q10.1 -7.5 10.1 -8Q10.1 -8.6 10.1 -9H10.3Q10.1 -8.5 10 -7.9Q9.8 -7.4 9.7 -6.8Q9.5 -6.3 9.4 -5.9Q9.2 -5.4 9.1 -5.1L7.2 0H5.7L3.8 -5.1Q3.7 -5.4 3.5 -5.9Q3.4 -6.3 3.2 -6.8Q3.1 -7.3 2.9 -7.9Q2.7 -8.5 2.6 -9H2.7Q2.7 -8.6 2.8 -8Q2.8 -7.5 2.8 -7Q2.8 -6.4 2.8 -6Q2.8 -5.5 2.8 -5.1V0ZM13.4 0V-10.2H20V-8.6H15.2V-5.9H19.6V-4.4H15.2V-1.5H20V0ZM21.3 0V-10.2H23.4L26.9 -4.6Q27.1 -4.2 27.3 -3.8Q27.6 -3.3 27.9 -2.8Q28.1 -2.3 28.4 -1.6H28.2Q28.1 -2.2 28.1 -2.8Q28.1 -3.4 28 -3.9Q28 -4.5 28 -4.8V-10.2H29.9V0H27.8L24.6 -5.1Q24.3 -5.5 24.1 -6Q23.8 -6.5 23.5 -7.1Q23.2 -7.7 22.7 -8.5H23Q23 -7.8 23.1 -7.1Q23.1 -6.4 23.1 -5.9Q23.2 -5.4 23.2 -5.1V0ZM35.5 0.2Q34.2 0.2 33.3 -0.3Q32.4 -0.8 31.9 -1.6Q31.4 -2.4 31.4 -3.5V-10.2H33.2V-3.7Q33.2 -3 33.5 -2.5Q33.8 -2.1 34.3 -1.8Q34.8 -1.5 35.5 -1.5Q36.2 -1.5 36.7 -1.8Q37.2 -2.1 37.5 -2.5Q37.8 -3 37.8 -3.7V-10.2H39.6V-3.5Q39.6 -2.4 39.1 -1.6Q38.6 -0.8 37.7 -0.3Q36.7 0.2 35.5 0.2Z"/><path d="M25 140a1 1 0 1 1 2 0a1 1 0 1 1-2 0M32 140a1 1 0 1 1 2 0a1 1 0 1 1-2 0M39 140a1 1 0 1 1 2 0a1 1 0 1 1-2 0M25 147a1 1 0 1 1 2 0a1 1 0 1 1-2 0M32 147a1 1 0 1 1 2 0a1 1 0 1 1-2 0M39 147a1 1 0 1 1 2 0a1 1 0 1 1-2 0M25 154a1 1 0 1 1 2 0a1 1 0 1 1-2 0M32 154a1 1 0 1 1 2 0a1 1 0 1 1-2 0M39 154a1 1 0 1 1 2 0a1 1 0 1 1-2 0"/></svg></button>
  </nav>
</header>

<main id="top">
  <div class="hero">
    <section class="stage" id="stage" aria-labelledby="title">
      <div class="night" id="night" aria-hidden="true"></div>
      <img class="knot" id="knot" src="${media}/knot-900.webp" data-width="900" data-sharp="${media}/knot.webp" alt="A knot made of thousands of small grey links, with one glowing orange band" width="1800" height="1320" fetchpriority="low">
      <canvas class="film wait" id="film" aria-hidden="true"></canvas>
      <h1 class="title early" id="title"><i>Predict. </i><i>Analyze. </i><i>Optimize.</i></h1>
      <div class="tile" id="tile"><img src="${media}/card.webp" alt="" width="220" height="372"><p>AI-powered insights for smarter decisions.</p></div>
      <p class="name" id="name" style="--fit:${fit(value.brand)}"><i><span data-slot="brand">${brand}</span></i></p>
      <a class="open caps" href="#pricing"><span data-slot="cta">${cta}</span></a>
      <a class="charts caps" href="#features">Open charts</a>
      <div class="thumbs" id="thumbs">
        <a href="#top" aria-label="The knot: back to the start"><img src="${media}/thumb-1.webp" alt="" width="480" height="270"></a>
        <a href="#about" aria-label="The straight coil: go to About"><img src="${media}/thumb-2.webp" alt="" width="480" height="270"></a>
        <a href="#pricing" aria-label="The ring: go to Pricing"><img src="${media}/thumb-3.webp" alt="" width="480" height="270"></a>
        <span class="here" aria-hidden="true"></span>
      </div>
      <button class="down caps" id="down" type="button" aria-label="Scroll down"><span>Scroll down</span><svg viewBox="0 0 50 50" fill="#fff" aria-hidden="true"><circle cx="25" cy="25" r="24" fill="none" stroke="#fff" stroke-width="2"/><path transform="translate(19.5 15)" d="M4.57 0.93L4.57 16.88L1.56 13.9C1.39 13.73 1.15 13.63 0.91 13.63C0.09 13.63 -0.31 14.62 0.27 15.18L4.84 19.73C5.2 20.09 5.78 20.09 6.14 19.73L10.7 15.18C11.6 14.33 10.27 13.01 9.41 13.9L6.39 16.9L6.4 0.93C6.41 0.41 5.99 -0.01 5.48 0C4.97 0 4.56 0.42 4.57 0.93Z"/></svg></button>
    </section>
  </div>

  <div class="about-track">
    <section class="about" id="about" aria-labelledby="about-title">
      <div class="word">
        <h2 id="about-title" class="sr">Foresight</h2>
        <svg class="one" viewBox="70 -728 4095 983" aria-hidden="true"><use href="#fore"/></svg><svg class="pair" viewBox="70 -728 1849 743" aria-hidden="true" style="overflow:hidden"><use href="#fore"/></svg><svg class="pair" viewBox="1969 -728 2196 983" aria-hidden="true" style="overflow:hidden"><use href="#fore"/></svg>
        <noscript><img class="still" src="${media}/thumb-2.webp" alt=""></noscript>
        <div class="over" aria-hidden="true"><svg class="one" viewBox="70 -728 4095 983"><use href="#fore" clip-path="url(#front)"/></svg><svg class="pair" viewBox="70 -728 1849 743" style="overflow:hidden"><use href="#fore" clip-path="url(#front)"/></svg><svg class="pair" viewBox="1969 -728 2196 983" style="overflow:hidden"><use href="#fore" clip-path="url(#front)"/></svg></div>
      </div>
      <div class="say">
        <p>Sales, stock, tickets, weather. Every day adds a few thousand links to the tangle.</p>
        <p><span data-slot="short">${name}</span> reads them all and finds the one that is about to change.</p>
        <p>Then it tells you what, when and why, in one sentence, while there is time to act.</p>
      </div>
      <canvas class="coil" id="coil" aria-hidden="true"></canvas>
    </section>
  </div>

  <div class="inside">
    <section class="features" id="features" aria-labelledby="features-title">
      <header>
        <h2 id="features-title" class="big">Ten days ahead, every day</h2>
        <p>Drag the marker through a quarter at a six-branch bike shop. Grey is what happened. Orange is what <span data-slot="short">${name}</span> expects next.</p>
      </header>
      <ol class="noticed" id="noticed" aria-label="What ${name} had noticed by the chosen day">
        <li data-day="11"><button type="button"><span class="when num">16 Jan</span><span class="txt"><b>Demand</b><span class="what">Brake pads will sell 40% faster from the 24th.</span><span class="wait">Not noticed yet</span></span></button></li>
        <li data-day="28"><button type="button"><span class="when num">2 Feb</span><span class="txt"><b>Stock</b><span class="what">Medium helmets run out in nine days.</span><span class="wait">Not noticed yet</span></span></button></li>
        <li data-day="45"><button type="button"><span class="when num">19 Feb</span><span class="txt"><b>Cost</b><span class="what">Tyres go up 8% on the 28th. Order now.</span><span class="wait">Not noticed yet</span></span></button></li>
        <li data-day="64"><button type="button"><span class="when num">10 Mar</span><span class="txt"><b>Risk</b><span class="what">Returns will climb. One batch, one supplier.</span><span class="wait">Not noticed yet</span></span></button></li>
      </ol>
      <div class="flow" id="flow"><canvas aria-hidden="true"></canvas><noscript><img class="still" src="${media}/tube-826.webp" alt=""></noscript></div>
      <div class="time" id="time">
        <div class="flag" aria-hidden="true"><output class="num"><span>24 Feb</span><b>214 orders</b></output></div>
        <input type="range" min="0" max="83" value="50" aria-label="Day in the quarter">
        <div class="cells" aria-hidden="true"><i style="left:22.62%;width:8.33%"></i><i style="left:44.05%;width:5.95%"></i><i style="left:64.29%;width:8.33%"></i><i style="left:85.71%;width:9.52%"></i></div>
        <div class="weeks num" aria-hidden="true"><span>5 Jan</span><span>19 Jan</span><span>2 Feb</span><span>16 Feb</span><span>2 Mar</span><span>16 Mar</span><span>29 Mar</span></div>
      </div>
    </section>
  </div>

  <section class="pricing" id="pricing" aria-labelledby="pricing-title">
    <h2 id="pricing-title" class="big">Pay by the prediction</h2>
    <div class="card">
      <div class="deal">
        <p class="plan"><span class="roll"><span id="plan">Team</span></span></p>
        <p class="cost"><span id="cost">$149</span><small>a month</small></p>
        <p class="has" id="has">Every data source, ten seats, alerts by email and chat.</p>
        <a class="go caps" id="go" href="${escapeHtml(value.href)}"><span data-slot="cta">${cta}</span></a>
      </div>
      <div class="hoop" aria-hidden="true"><img src="${media}/ring-400.webp" data-width="300" data-sharp="${media}/ring.webp" alt="" loading="lazy" width="860" height="800"><img class="lit" id="lit" src="${media}/ring-lit-400.webp" data-width="300" data-sharp="${media}/ring-lit.webp" alt="" loading="lazy" width="860" height="800"><p class="num" id="dose">50k</p></div>
      <div class="dose">
        <label for="amount"><span>Predictions a month</span><span class="num" id="amountText">50,000</span></label>
        <div class="slide" id="slide"><input type="range" id="amount" min="0" max="60" value="34"></div>
      </div>
    </div>
    <p class="note"><span data-slot="brand">${brand}</span> is a fictional product. Plans, prices, people and numbers on this page are placeholders.</p>
  </section>
</main>
<footer id="contact"><span><span data-slot="brand">${brand}</span>. Predict, analyze, optimize.</span><a href="mailto:hello@example.com">hello@example.com</a></footer>
</div>`;
}
export function mount(host, props = {}) {
    let current = props;
    const stage = openStage(host, "futura", () => render(props));
    const apply = () => {
        const value = values(current);
        stage.setText("brand", value.brand);
        stage.setText("short", short(value.brand));
        stage.setText("cta", value.cta);
        stage.$("#name").style.setProperty("--fit", fit(value.brand));
        stage.$(".logo").setAttribute("aria-label", `${value.brand}, back to top`);
        stage.$("#noticed").setAttribute("aria-label", `What ${short(value.brand)} had noticed by the chosen day`);
        stage.$("#go").setAttribute("href", value.href);
    };
    apply();
    const page = stage.alive ? run(stage, values(props).media) : null;
    if (page)
        stage.on(stage.$("#go"), "click", () => {
            const plan = page.plan();
            current.onAction?.(plan);
            stage.emit("action", plan);
        });
    return {
        update(next) {
            const before = values(current).brand;
            current = next;
            apply();
            if (values(next).brand !== before)
                page?.rename(values(next).brand);
        },
        destroy: stage.destroy,
    };
}
const clamp = (n, a = 0, b = 1) => Math.min(b, Math.max(a, n));
const span = (n, a, b) => clamp((n - a) / (b - a));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);
const cross = (t) => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const hump = (d, at, wide) => Math.exp(-(((d - at) / wide) ** 2));
/** Orders a day, as a share of the chart. The four rises are the four things that were noticed. */
const level = (d) => clamp(.34 + .1 * Math.sin(d * .16 + .5) + .07 * Math.sin(d * .39 + 2) + .46 * hump(d, 22, 5) - .24 * hump(d, 39, 5) + .42 * hump(d, 57, 6) + .3 * hump(d, 77, 7), .02, 1);
const date = (d) => new Date(Date.UTC(2026, 0, 5 + d)).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const PLANS = [
    { most: 10000, title: "Solo", text: "Three data sources, one seat, a daily summary by email." },
    { most: 200000, title: "Team", text: "Every data source, ten seats, alerts by email and chat." },
    { most: 1e9, title: "Fleet", text: "Your own model, any number of seats, a person to call." },
];
/** Predictions a month and their price; amounts between two of them are priced between. */
const PRICE = [[1e3, 0], [5e3, 0], [1e4, 29], [5e4, 149], [2e5, 390], [1e6, 1200]];
function priceAt(n) {
    let [a, p] = PRICE[0];
    for (const [b, q] of PRICE) {
        if (n <= b)
            return b === a ? q : Math.round(mix(p, q, (n - a) / (b - a)));
        a = b;
        p = q;
    }
    return p;
}
/** The slider's 0 to 60 is 1,000 to 1,000,000, in round steps. */
function amountAt(v) {
    const raw = 1000 * Math.pow(1000, v / 60), unit = Math.pow(10, Math.floor(Math.log10(raw))) / 2;
    return Math.round(raw / unit) * unit;
}
function run(stage, media) {
    const { root, fx, $, $$ } = stage;
    const fine = matchMedia("(hover: hover) and (pointer: fine)").matches;
    const upright = matchMedia("(max-aspect-ratio: 5/4), (max-width: 700px)");
    const track = $(".hero"), board = $("#stage"), aboutTrack = $(".about-track"), about = $("#about");
    const inside = $(".inside"), features = $("#features"), pricing = $("#pricing"), contact = $("#contact"), rail = $("#rail");
    /* ---------- Layout facts ---------- */
    let W = 0, vh = innerHeight, dpr = 1, heroRun = 1, insideRun = 1, tall = false;
    let end = { s: 1, x: 0, y: 0 }, rows = [], bandHome = { x: 0, w: 0 };
    let flow = { top: 0, H: 0, h: 0, cell: 1, x: (d) => d, y: (x) => x };
    const film = $("#film"), knot = $("#knot"), coil = $("#coil"), flowBox = $("#flow"), flowCanvas = $("canvas", flowBox), time = $("#time");
    function measure() {
        tall = upright.matches;
        W = root.clientWidth;
        dpr = Math.min(devicePixelRatio || 1, 2);
        const probe = document.createElement("div");
        probe.style.cssText = "position:fixed;visibility:hidden;height:100svh;width:0";
        root.append(probe);
        vh = probe.offsetHeight || innerHeight;
        probe.remove();
        about.style.setProperty("--about-top", Math.min(0, vh - about.offsetHeight) + "px");
        heroRun = Math.max(1, track.offsetHeight - board.offsetHeight);
        insideRun = Math.max(1, inside.offsetHeight - features.offsetHeight);
        const size = (c, w, h) => {
            const cw = Math.round(w * dpr), ch = Math.round(h * dpr);
            if (c.width !== cw || c.height !== ch) {
                c.width = cw;
                c.height = ch;
            }
        };
        size(film, W, board.offsetHeight);
        size(coil, W, about.offsetHeight);
        size(flowCanvas, W, flowBox.offsetHeight);
        // Where the coil rests: the still's box, which CSS places on the artboard's marks. The still is a 900 x 660 crop from 355, 155.
        const s = knot.offsetWidth / 900;
        end = { s, x: knot.offsetLeft - 355 * s, y: knot.offsetTop - 155 * s };
        // The coil runs through the middle of the small letters, a little thinner than the opening in an "o".
        const top = about.getBoundingClientRect().top;
        rows = $$(".word > svg").filter((el) => el.getBoundingClientRect().height).map((el) => {
            const r = el.getBoundingClientRect(), v = el.viewBox.baseVal, k = r.width / v.width;
            return { y: r.top - top + (-272 - v.y) * k, h: 400 * k, k, left: r.left - v.x * k, base: r.top - top - v.y * k, box: { left: r.left, top: r.top - top, width: r.width, height: r.height } };
        });
        bandHome = tall ? { x: W * .2, w: W * .36 } : { x: W * .545, w: W * .2 };
        // The forecast: the coil bends along the quarter, day by day, between the two ends of the track.
        const t = time.getBoundingClientRect(), f = flowBox.getBoundingClientRect(), H = flowBox.offsetHeight;
        const h = tall ? H * .32 : clamp(H * .36, 62, 128), cell = t.width / 84;
        // A phone has a quarter of the width for the same quarter, so the line is calmed: a coil cannot turn that sharply.
        const around = W < 700 ? [-9, -6, -3, 0, 3, 6, 9] : [0], swing = clamp(W / 1000, .55, 1);
        flow = {
            top: f.top - features.getBoundingClientRect().top, H, h, cell,
            x: (d) => t.left + (d + .5) * cell,
            y: (x) => {
                const d = (x - t.left) / cell - .5;
                let v = 0;
                for (const o of around)
                    v += level(d + o);
                return h * .44 + (1 - mix(.42, v / around.length, swing)) * (H - h * .9);
            },
        };
    }
    /* ---------- Type that arrives letter by letter ---------- */
    function split(line, from) {
        // Kerned positions are measured first, so the letters land exactly where the browser would have set them.
        const whole = line.textContent ?? "", text = whole.trimEnd(), css = getComputedStyle(line), ruler = document.createElement("canvas").getContext("2d");
        const size = 200, gap = parseFloat(css.letterSpacing) / parseFloat(css.fontSize);
        ruler.font = `${css.fontWeight} ${size}px Manrope`;
        const copy = document.createElement("span");
        copy.setAttribute("aria-hidden", "true");
        [...text].forEach((c, i) => {
            const s = document.createElement("span");
            s.textContent = c;
            s.style.setProperty("--i", String(from + i));
            s.style.left = ((ruler.measureText(text.slice(0, i + 1)).width - ruler.measureText(c).width) / size + i * gap).toFixed(4) + "em";
            copy.append(s);
        });
        line.classList.add("split");
        line.style.width = (ruler.measureText(text).width / size + text.length * gap).toFixed(3) + "em";
        line.replaceChildren(copy, whole.slice(text.length));
        return from + text.length;
    }
    const title = $("#title"), nameBox = $("#name"), nameLine = $("i", nameBox), typed = { early: 0, late: 0 };
    let typeSet = false;
    function setName() {
        const plain = document.createElement("span");
        plain.className = "sr";
        plain.textContent = nameLine.textContent;
        nameBox.style.setProperty("--of", String(split(nameLine, 0)));
        nameLine.prepend(plain);
    }
    function setType() {
        typeSet = true;
        // Screen readers get the words, not the letters.
        title.setAttribute("aria-label", (title.textContent ?? "").trim());
        let n = 0;
        for (const line of $$("i", title))
            n = split(line, n);
        title.style.setProperty("--of", String(n));
        setName();
    }
    function rename(brand) {
        if (!typeSet)
            return; // still a slot, already written
        const word = document.createElement("span");
        word.textContent = brand;
        nameLine.replaceChildren(word);
        setName();
    }
    /* ---------- Hero film: Blender's frames, cropped to the coil, each with its own box ---------- */
    const pen = film.getContext("2d");
    const FROM = .02, TO = .86, LAST = 250, OUT = 52;
    const folder = `${media}/${upright.matches && innerWidth <= 1000 ? "film-m" : "film"}/`;
    const reel = { list: [], img: [], loaded: 0 };
    let position = 0, drawn = "", state = null, calm = 1;
    async function loadReel() {
        if (!fx)
            return;
        const none = () => { board.classList.add("nofilm"); };
        if (stage.saveData)
            return none();
        const list = await stage.json(`${folder}manifest.json`);
        if (stage.signal.aborted)
            return;
        if (!list)
            return none(); // not downloaded: the still carries the page
        reel.list = list;
        reel.img = new Array(list.length);
        const order = new Set(); // coarse to fine
        for (const step of [12, 6, 3, 1])
            for (let i = 0; i < list.length; i += step)
                order.add(i);
        const queue = [...order];
        const worker = async () => {
            for (let i = queue.shift(); i !== undefined; i = queue.shift()) {
                try {
                    reel.img[i] = await stage.picture(folder + String(list[i][0]).padStart(3, "0") + ".webp");
                    reel.loaded++;
                    drawn = "";
                    if (i === 0)
                        film.classList.remove("wait");
                    wake();
                }
                catch {
                    if (stage.signal.aborted)
                        return; // otherwise a missing frame is skipped
                }
            }
        };
        await Promise.all(Array.from({ length: 6 }, worker));
        if (!reel.loaded && !stage.signal.aborted)
            none();
    }
    const near = (i, by) => {
        for (let k = i; k >= 0 && k < reel.list.length; k += by)
            if (reel.img[k])
                return k;
        return -1;
    };
    /** Scroll to film frame: half the scroll for the fast pull back, half for the slow turn, meeting at the same speed. */
    function frameAt(p) {
        const cut = .54, first = tall ? 12 : 10;
        if (p < cut)
            return mix(first, OUT, p / cut);
        const s = (p - cut) / (1 - cut), a = (OUT - first) / cut * (1 - cut), rest = LAST - OUT;
        return OUT + a * s + (rest - a) * s * s;
    }
    function boxAt(f) {
        // While the coil still leaves the picture at the top and right, those edges stay on the window's own edges.
        const k = smooth(span(f, 15, 34)), H = board.offsetHeight, s = tall ? Math.min(W / 700, H / 1400) : Math.max(W / 1600, H / 1000) * 1.04;
        return { s: mix(s, end.s, k), x: mix(tall ? -445 * s : W - 1600 * s, end.x, k), y: mix(0, end.y, k) };
    }
    function drawFilm(f) {
        const list = reel.list;
        let i = 0;
        while (i < list.length - 1 && list[i + 1][0] <= f)
            i++;
        let a = near(i, -1), b = near(Math.min(i + 1, list.length - 1), 1);
        if (a < 0)
            a = b;
        if (b < 0)
            b = a;
        const A = list[a], B = list[b];
        if (!A || !B)
            return;
        // Neighbouring frames are blended, so a slow scroll moves smoothly with half the frames. In the fast pull back
        // the blend is kept short, and whenever the page rests it resolves to one clean frame: no double edges.
        let t = a === b ? 0 : span(f, A[0], B[0]);
        if (f < 38)
            t = span(t, .36, .64);
        t = Math.round(mix(t, Math.round(t), smooth(calm)) * 16) / 16;
        const box = boxAt(f), key = [a, b, t, box.s.toFixed(4), box.x.toFixed(1)].join();
        if (key === drawn)
            return;
        drawn = key;
        pen.setTransform(1, 0, 0, 1, 0, 0);
        pen.clearRect(0, 0, film.width, film.height);
        pen.setTransform(box.s * dpr, 0, 0, box.s * dpr, box.x * dpr, box.y * dpr);
        const put = (n, [, x, y, w, h], how, alpha) => {
            pen.globalCompositeOperation = how;
            pen.globalAlpha = alpha;
            pen.drawImage(reel.img[n], x, y, w, h);
        };
        if (t < 1)
            put(a, A, "source-over", 1 - t);
        if (t)
            put(b, B, "lighter", t);
        pen.globalAlpha = 1;
        pen.globalCompositeOperation = "source-over";
    }
    const born = performance.now();
    function showFilm(p) {
        position = p;
        const f = frameAt(p), slide = f < 24 ? 0 : 1 - Math.exp(-.125 * (f - 24) - Math.max(0, f - 60) * .1);
        if (reel.loaded)
            drawFilm(f);
        const next = p >= .998 ? "landed" : p <= .003 ? "" : "playing";
        if (next !== state) {
            state = next;
            board.classList.toggle("playing", next === "playing");
            board.classList.toggle("landed", next === "landed");
        }
        const set = (name, value, digits = 3) => board.style.setProperty(name, value.toFixed(digits));
        // The title steps aside for the coil. It leaves white on black and comes back black on grey.
        typed.late = span(f, 44, 118);
        const early = f < 40;
        title.classList.toggle("early", early);
        set("--e", p >= .998 ? 1 : slide, 4);
        set("--t", early ? typed.early * (1 - span(p, .008, .06)) : typed.late);
        set("--n", span(f, 50, 125));
        set("--rise", 1 - smooth(span(f, 46, 72)));
        set("--card", smooth(span(f, 46, 82)));
        set("--seen", span(p, .6, 1));
        rail.classList.toggle("shut", next === "landed" && !tall && track.getBoundingClientRect().bottom > vh * .6);
    }
    /* ---------- Riding the page: a click moves the scroll, and any input takes it back ---------- */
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
    stage.on($("#down"), "click", () => {
        if (!fx || position > .97)
            goTo("about", true);
        else
            rideTo(stage.pageTop(track) + heroRun * .93, 5600 * (1 - position * .6));
    });
    stage.on(window, "keydown", (e) => {
        if (e.key === "Escape" && fx && root.getBoundingClientRect().top < 0 && track.getBoundingClientRect().bottom > vh * .5)
            rideTo(stage.pageTop(root), 1400);
    });
    /* ---------- The coil: a strip of the real tube, laid along any line in thin slices ---------- */
    let strips = null;
    async function loadStrip(sharp, small) {
        // The small copy is in every project; the sharp one comes with the media.
        const i = await stage.picture(`${media}/${sharp}`).catch(() => stage.picture(`${media}/${small}`));
        // A canvas is much quicker to slice than a compressed picture, above all in Safari.
        const c = document.createElement("canvas");
        c.width = i.naturalWidth;
        c.height = i.naturalHeight;
        c.getContext("2d").drawImage(i, 0, 0);
        return c;
    }
    async function loadStrips() {
        try {
            const [grey, glow] = await Promise.all([loadStrip("tube.webp", "tube-826.webp"), loadStrip("tube-lit.webp", "tube-lit-826.webp")]);
            strips = { grey, lit: glow };
            painted = flowKey = "";
            wake();
        }
        catch { /* without the strips the word and the chart stand alone */ }
    }
    function lay(g, { y, h, slide: start = 0, band, dim = 1 }) {
        if (!strips)
            return;
        // Slices one pixel wide and never sheared: sheared pictures make Safari drop frames.
        const step = 1, from = -6, to = W + 6, { grey, lit: glow } = strips, len = grey.width, high = grey.height, k = high / h;
        let ran = start, last = y(from);
        for (let x = from; x < to; x += step) {
            const now = y(x + step), slope = clamp((now - last) / step, -2.2, 2.2), long = Math.hypot(1, slope);
            const cut = Math.max(1, step * long * k), at = (((ran * k) % len) + len) % len, sx = Math.min(at, len - cut), tallness = h * Math.min(long, 1.7);
            const inBand = smooth(span(x, band.x - band.soft, band.x + band.soft)) * (1 - smooth(span(x, band.x + band.w - band.soft, band.x + band.w + band.soft)));
            // Past the lit stretch nothing is known yet, so the coil falls into the dark.
            const known = mix(1, dim, smooth(span(x, band.x + band.w, band.x + band.w + 90)));
            g.setTransform(dpr, 0, 0, dpr, x * dpr, last * dpr);
            if (inBand < 1) {
                g.globalAlpha = known;
                g.drawImage(grey, sx, 0, cut, high, 0, -tallness / 2, step + .6, tallness);
            }
            if (inBand > 0) {
                g.globalAlpha = inBand;
                g.drawImage(glow, sx, 0, cut, high, 0, -tallness / 2, step + .6, tallness);
            }
            ran += step * long;
            last = now;
        }
        g.globalAlpha = 1;
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    /* ---------- About and the crossing ----------
       The ground rises under the coil, takes it out of the word and carries it up. The coil settles as the forecast
       line of Features; the black runs on past it as a row of bars, the way a chart fills in. */
    const ink = coil.getContext("2d"), letters = new Path2D($("#fore").getAttribute("d")), front = new Path2D($("#front path").getAttribute("d"));
    function castShade(r) {
        // Painted once per layout: a blurred shadow is far too slow to draw again on every frame.
        const c = document.createElement("canvas"), g = c.getContext("2d"), d = r.k * dpr;
        c.width = Math.round(W * dpr);
        c.height = Math.round(r.box.height * dpr);
        g.shadowColor = "rgb(0 0 0 / .75)";
        g.shadowBlur = 26 * d;
        g.shadowOffsetX = 12 * d;
        g.shadowOffsetY = 16 * d;
        g.beginPath();
        g.rect(0, 0, c.width, c.height);
        g.clip();
        g.setTransform(d, 0, 0, d, r.left * dpr, (r.base - r.box.top) * dpr);
        g.clip(front);
        g.fill(letters);
        return c;
    }
    let painted = "";
    function paintAbout(come, t) {
        const row = rows.at(-1);
        if (!strips || !row)
            return;
        const key = come.toFixed(3) + t.toFixed(4) + W;
        if (key === painted)
            return;
        painted = key;
        const A = about.offsetHeight, oy = A - vh, g = ink, glide = come * W * .55;
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.clearRect(0, 0, W, A);
        const lift = smooth(span(t, .2, .3)), band = { x: bandHome.x + glide, w: bandHome.w, soft: row.h * .2 };
        about.style.setProperty("--over", (1 - lift).toFixed(3));
        about.style.setProperty("--say", (1 - span(t, .19, .27)).toFixed(3));
        const shade = (r) => {
            // The letters in front throw a short shadow on the coil, which is what makes the weave believable.
            if (lift >= 1)
                return;
            g.save();
            g.globalCompositeOperation = "source-atop";
            g.globalAlpha = 1 - lift;
            g.drawImage(r.shade ??= castShade(r), 0, r.box.top, W, r.box.height);
            g.restore();
        };
        const upper = rows.length > 1 ? rows[0] : undefined;
        if (upper) {
            lay(g, { y: () => upper.y, h: upper.h, slide: 300 - glide, band: { x: W * 2, w: 1, soft: 1 } });
            shade(upper);
        }
        if (t < .06) {
            lay(g, { y: () => row.y, h: row.h, slide: -glide, band });
            shade(row);
            return;
        }
        const wave = (x) => .1 * (1 - x / W), notch = tall ? .12 : .39375, foot = tall ? .9 : .88;
        const reach = (x) => cross(span(t, .22 + wave(x), .44 + wave(x))), ease = (x) => smooth(span(t, .34 + wave(x), .64 + wave(x)));
        const line = (x) => { const q = ease(x); return mix(row.y, oy + flow.top + flow.y(x), q) - Math.sin(Math.PI * q) * vh * .09; };
        const h = mix(row.h * (1 + .1 * lift), flow.h, ease(W / 2)), left = W * notch * (1 - cross(span(t, .2, .36))), rest = oy + vh * mix(1.02, foot, smooth(span(t, .06, .19)));
        // The ground under the coil.
        g.fillStyle = "#000";
        g.beginPath();
        g.moveTo(left, A + 2);
        for (let x = left; x <= W + 8; x += 6)
            g.lineTo(x, mix(rest, line(x) + h * .16, reach(x)));
        g.lineTo(W + 8, A + 2);
        g.fill();
        // The bars that finish the ground above it. Each carries the small orange scale from the first thumbnail.
        const n = tall ? 14 : 36, w = W / n;
        for (let i = 0; i < n; i++) {
            const x = i * w, late = .17 * (1 - i / n) + .06 * ((Math.sin(i * 12.9898) * 43758.5453) % 1 + 1) % 1, q = cross(span(t, .53 + late, .72 + late));
            if (q <= 0)
                continue;
            const base = Math.max(line(x), line(x + w)), top = mix(line(x + w / 2), oy - 14, q), gap = 3.4 * (1 - span(q, 0, .6)) - .6;
            g.fillStyle = "#000";
            g.beginPath();
            if (typeof g.roundRect === "function")
                g.roundRect(x + gap / 2, top, w - gap, base - top + h * .2, [6, 6, 0, 0]);
            else
                g.rect(x + gap / 2, top, w - gap, base - top + h * .2);
            g.fill();
            const cap = g.createLinearGradient(x, 0, x + w, 0);
            cap.addColorStop(0, "#d4d4d4");
            cap.addColorStop(1, "#fe9a00");
            g.fillStyle = cap;
            g.fillRect(x + gap / 2 + 5, top + 7, w - gap - 10, 4);
        }
        const q = ease(W / 2), goal = lit();
        lay(g, { y: line, h, slide: -glide * (1 - q), dim: mix(1, DIM, span(t, .7, .92)), band: { x: mix(band.x, goal.x, q), w: mix(band.w, goal.w, q), soft: mix(band.soft, goal.soft, q) } });
        if (lift < 1)
            shade(row);
    }
    /* ---------- Features: the forecast ---------- */
    const DIM = .34, input = $("input", time), flag = $(".flag", time), flagText = $("output", flag), flagDate = $("span", flagText), flagOrders = $("b", flagText);
    const notes = $$("#noticed li").map((li) => ({ li, day: Number(li.dataset["day"]), text: `${$("b", li).textContent}. ${$(".what", li).textContent}` }));
    let day = Number(input.value), shown = day, flowKey = "";
    const lit = () => ({ x: flow.x(shown), w: flow.cell * 10, soft: Math.min(16, flow.cell * 2) });
    const chart = flowCanvas.getContext("2d");
    function paintFlow() {
        const key = shown.toFixed(2) + W + flow.H;
        if (key === flowKey || !strips)
            return;
        flowKey = key;
        chart.setTransform(dpr, 0, 0, dpr, 0, 0);
        chart.clearRect(0, 0, W, flow.H);
        lay(chart, { y: flow.y, h: flow.h, band: lit(), dim: DIM });
        time.style.setProperty("--now", (shown / 83).toFixed(4));
        // The label sits clear of the coil, whatever the coil does beneath its width.
        const at = flow.x(shown), wide = flagText.offsetWidth;
        let high = 1e4;
        for (let x = at - wide * shown / 83 - 10; x < at + wide * (1 - shown / 83) + 10; x += 8)
            high = Math.min(high, flow.y(x));
        flag.style.setProperty("--pole", (flow.H - high + flow.h * .52 + (time.offsetTop - flowBox.offsetTop - flow.H) + 6).toFixed(0) + "px");
    }
    function setDay(d) {
        day = d;
        const orders = Math.round(70 + level(d) * 260), latest = notes.filter((n) => n.day <= d).at(-1);
        flagDate.textContent = date(d);
        flagOrders.textContent = orders + " orders";
        for (const n of notes) {
            n.li.classList.toggle("ahead", n.day > d);
            n.li.classList.toggle("seen", n.day <= d);
            n.li.classList.toggle("latest", n === latest);
        }
        input.setAttribute("aria-valuetext", `${date(d)}, ${orders} orders. ${latest ? "Latest notice: " + latest.text : "Nothing noticed yet."}`);
        wake();
    }
    stage.on(input, "input", () => setDay(Number(input.value)));
    for (const n of notes)
        stage.on($("button", n.li), "click", () => { input.value = String(n.day); setDay(n.day); });
    /* ---------- Pricing ---------- */
    const amount = $("#amount"), slide = $("#slide"), cost = $("#cost"), ringLit = $("#lit"), plan = $("#plan"), has = $("#has"), amountText = $("#amountText"), dose = $("#dose");
    const deal = { price: 0, fill: 0, toPrice: 0, toFill: 0, seen: !fx };
    let chosen = "Team", roll = 0;
    async function setPlan(next) {
        if (next === chosen)
            return;
        chosen = next;
        const mine = ++roll;
        for (const animation of plan.getAnimations())
            animation.cancel();
        if (fx)
            await plan.animate({ transform: ["none", "translateY(-110%)"] }, { duration: 140, easing: "ease-in", fill: "forwards" }).finished.catch(() => undefined);
        if (mine !== roll || stage.signal.aborted)
            return;
        plan.textContent = next;
        for (const animation of plan.getAnimations())
            animation.cancel();
        if (fx)
            plan.animate({ transform: ["translateY(110%)", "none"] }, { duration: 320, easing: "cubic-bezier(.16, 1, .3, 1)" });
    }
    function setAmount() {
        const v = Number(amount.value), n = amountAt(v), { title: name, text } = PLANS.find(({ most }) => n <= most), p = priceAt(n);
        slide.style.setProperty("--p", String(v / 60));
        amountText.textContent = n.toLocaleString("en-US");
        dose.textContent = n >= 1e6 ? "1M" : n / 1000 + "k";
        has.textContent = text;
        void setPlan(name);
        amount.setAttribute("aria-valuetext", `${n.toLocaleString("en-US")} predictions, ${name} plan, ${p} dollars a month`);
        deal.toPrice = p;
        deal.toFill = mix(.04, 1, v / 60);
        wake();
    }
    stage.on(amount, "input", setAmount);
    function settlePrice() {
        if (!deal.seen)
            return false;
        const k = fx ? .16 : 1;
        deal.price = Math.abs(deal.toPrice - deal.price) < .6 ? deal.toPrice : mix(deal.price, deal.toPrice, k);
        deal.fill = Math.abs(deal.toFill - deal.fill) < .001 ? deal.toFill : mix(deal.fill, deal.toFill, k);
        cost.textContent = "$" + Math.round(deal.price).toLocaleString("en-US");
        ringLit.style.setProperty("--f", (deal.fill >= .999 ? 1.02 : deal.fill).toFixed(4));
        return deal.price !== deal.toPrice || deal.fill !== deal.toFill;
    }
    /* ---------- Navigation ---------- */
    const links = new Map($$("ul a", rail).map((a) => [a.hash.slice(1), a])), mark = $(".mark", rail);
    let section;
    function placeMark() {
        const i = [...links.keys()].indexOf(section ?? ""), a = links.get(section ?? "");
        mark.classList.toggle("on", !!a);
        if (a)
            mark.style.transform = tall ? `translateX(${i * 100}%)` : `translateY(${a.offsetHeight * i}px)`;
    }
    function setCurrent(id) {
        if (id === section)
            return;
        section = id;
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
            stage.visit(id);
            goTo(id, true);
            const target = id === "top" ? null : root.querySelector(`#${id}`);
            if (target) {
                target.tabIndex = -1;
                target.focus({ preventScroll: true });
            }
        });
    stage.on(window, "popstate", () => goTo(location.hash.slice(1), false));
    stage.on($(".menu", rail), "click", () => { rail.classList.add("out"); $("ul a", rail).focus({ preventScroll: true }); });
    stage.on(rail, "focusout", (e) => { if (!rail.contains(e.relatedTarget))
        rail.classList.remove("out"); });
    // One highlight for the three thumbnails: it rests on the knot and glides to whichever you point at.
    const thumbs = $("#thumbs"), here = $(".here", thumbs), point = (a) => { here.style.transform = a ? `translateX(${a.offsetLeft}px)` : ""; };
    for (const a of $$("a", thumbs)) {
        stage.on(a, "pointerenter", () => point(a));
        stage.on(a, "focus", () => point(a));
        stage.on(a, "blur", () => point());
    }
    stage.on(thumbs, "pointerleave", () => point());
    /* ---------- One loop: reads the scroll, writes the page, sleeps when nothing moves ---------- */
    let frame = 0;
    const wake = () => { if (!frame)
        frame = stage.frame(tick); };
    function tick() {
        frame = 0;
        let busy = false;
        const whole = root.getBoundingClientRect(), hero = track.getBoundingClientRect(), a = about.getBoundingClientRect(), i = inside.getBoundingClientRect(), price = pricing.getBoundingClientRect().top;
        root.classList.toggle("away", whole.bottom <= 0 || whole.top >= vh);
        if (fx) {
            if (typed.early < 1) {
                typed.early = span(performance.now() - born, 350, 1500);
                busy = true;
            }
            const target = span(-hero.top / heroRun, FROM, TO), next = Math.abs(target - position) < .0008 ? target : position + (target - position) * .18;
            calm = next !== position ? 0 : Math.min(1, calm + .09);
            if (hero.bottom > -vh || next !== position)
                showFilm(next);
            busy ||= next !== target || (calm < 1 && hero.bottom > 0);
        }
        const t = fx ? clamp(-i.top / insideRun) : 0;
        if (a.top < vh * 1.1 && a.bottom > -10 && !(fx && t > .97))
            paintAbout(fx ? 1 - smooth(span(vh - a.top, vh * .1, vh)) : 0, t);
        if (fx) {
            features.classList.toggle("awake", t >= .955);
            if (t >= .955)
                features.classList.add("told");
            else if (t < .5)
                features.classList.remove("told");
        }
        if (Math.abs(day - shown) > .02) {
            shown = fx ? shown + (day - shown) * .22 : day;
            painted = "";
            busy = true;
        }
        else
            shown = day;
        paintFlow();
        if (price < vh * .75)
            deal.seen = true;
        busy = settlePrice() || busy;
        setCurrent(price < vh * .5 ? "pricing" : (fx ? t > .7 : i.top < vh * .5) ? "features" : a.top < vh * .35 ? "about" : null);
        root.classList.toggle("past", hero.bottom < vh * .35);
        if (busy)
            wake();
    }
    stage.on(window, "scroll", wake, { passive: true });
    /* ---------- Start ---------- */
    function layout() { measure(); drawn = painted = flowKey = ""; placeMark(); wake(); }
    setDay(day);
    setAmount();
    layout();
    stage.sharpen();
    let width = innerWidth;
    // A phone's address bar only changes the height: ignore that, so the page never jumps mid-scroll.
    stage.on(window, "resize", () => { if (innerWidth !== width || fine) {
        width = innerWidth;
        layout();
    } });
    // Two frames after the title took its place: moving it and cutting it into letters in one frame counts as a layout shift.
    const typeReady = () => stage.frame(() => stage.frame(() => { if (fx)
        setType(); layout(); }));
    (document.fonts?.load('500 100px "Manrope"') ?? Promise.resolve()).then(typeReady, typeReady);
    void loadReel();
    // The coil strips are needed one screen further down, so they wait for the first screen.
    stage.loaded(() => {
        void loadStrips();
        layout();
        if (stops[location.hash.slice(1)])
            stage.frame(() => goTo(location.hash.slice(1), false));
    });
    return { plan: () => chosen, rename };
}
