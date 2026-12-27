/**
 * J33 · landing page for a design studio.
 *
 * The page is white above one horizontal line and red below it. As the visitor
 * scrolls, a heap of glossy red rings falls in under the line (a film of 77
 * frames); the line then climbs over About, turning its words from red to
 * white, and opens on three chapters. Pricing is three rows, the chosen one
 * under the line.
 *
 * render() is its whole markup as HTML (pure; it runs on the server), mount()
 * starts the film and the events on it, and the wrappers beside this file do
 * nothing else.
 */
import { EARLY_MOTION, escapeHtml, openStage, resetCss } from "./template-kit";
export const DEFAULTS = {
    brand: "j33",
    cta: "Start with a",
    href: "#contact",
    media: "/templates-media/j33",
};
const CSS = `
@font-face{font-family:"Manrope";font-style:normal;font-weight:200 800;font-display:swap;src:url("/fonts/manrope/manrope-latin-ext-wght-normal.woff2") format("woff2");unicode-range:U+D,U+20,U+A0,U+100-113,U+116-12B,U+12E-130,U+134-137,U+139-13E,U+141-148,U+14A-14D,U+150-151,U+154-17E,U+192,U+1A0-1A1,U+1AF-1B0,U+218-21B,U+259,U+2C7,U+2DD,U+1E80-1E85,U+1E9E,U+1EF2-1EF9,U+2020,U+20A3,U+20A9-20AB,U+20AE,U+20B1,U+20B4,U+20B9-20BA,U+20BD,U+20BF}
@font-face{font-family:"Manrope";font-style:normal;font-weight:200 800;font-display:swap;src:url("/fonts/manrope/manrope-latin-wght-normal.woff2") format("woff2");unicode-range:U+D,U+20-7E,U+A0-FF,U+131,U+152-153,U+2C6,U+2DA,U+2DC,U+2013-2014,U+2018-201A,U+201C-201E,U+2022,U+2026,U+2039-203A,U+2044,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215}
@font-face{font-family:"Space Grotesk";font-style:normal;font-weight:300 700;font-display:swap;src:url("/fonts/space-grotesk/space-grotesk-latin-ext-wght-normal.woff2") format("woff2");unicode-range:U+D,U+20,U+A0,U+100-130,U+132-151,U+154-180,U+18F,U+192,U+1A0-1A1,U+1AF-1B0,U+1C4-1DC,U+1E6-1E7,U+1EA-1EB,U+1FA-21B,U+22A-22D,U+230-233,U+237,U+243,U+251,U+259,U+2B9-2BA,U+2BC,U+2BE-2BF,U+2C7-2CC,U+2DD,U+300-301,U+303-304,U+308-309,U+323,U+1E08-1E09,U+1E0C-1E0F,U+1E14-1E17,U+1E1C-1E1D,U+1E20-1E21,U+1E24-1E25,U+1E2A-1E2B,U+1E2E-1E2F,U+1E36-1E3B,U+1E42-1E49,U+1E4C-1E53,U+1E5A-1E69,U+1E6C-1E6F,U+1E78-1E7B,U+1E80-1E85,U+1E8E-1E8F,U+1E92-1E93,U+1E97,U+1E9E,U+1EF2-1EF9,U+2020,U+20A1,U+20A3-20A4,U+20A6-20A7,U+20A9,U+20AB,U+20AD,U+20B1-20B2,U+20B5,U+20B9-20BA,U+20BC-20BD,U+20BF,U+2113}
@font-face{font-family:"Space Grotesk";font-style:normal;font-weight:300 700;font-display:swap;src:url("/fonts/space-grotesk/space-grotesk-latin-wght-normal.woff2") format("woff2");unicode-range:U+D,U+20-7E,U+A0-FF,U+131,U+152-153,U+1D5-1D8,U+1DB-1DC,U+1FA-1FB,U+22A-22D,U+2BB-2BC,U+2C6,U+2DA,U+2DC,U+300-304,U+308-30A,U+323,U+327,U+1E08-1E09,U+1E2E-1E2F,U+1E4C-1E4F,U+1EA0-1EA1,U+1EA4-1EAD,U+1EB8-1EB9,U+1EBE-1EC7,U+1ECC-1ECD,U+1ED0-1ED9,U+2009,U+200B,U+2013-2014,U+2018-201A,U+201C-201E,U+2022,U+2026,U+2032-2033,U+2039-203A,U+2044,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215}
@keyframes j33-settle { from { transform: translateY(calc(-30 * var(--u))); } }
@keyframes j33-widen { from { transform: scaleX(.3); opacity: 0; } }
@keyframes j33-show { from { opacity: 0; } }
@keyframes j33-toss { 0% { transform: translateY(-420px) rotate(-17deg); opacity: 0; animation-timing-function: cubic-bezier(.5, 0, .9, .6); } 30% { opacity: 1; } 48% { transform: translateY(0) rotate(2deg); animation-timing-function: cubic-bezier(.2, .6, .4, 1); } 68% { transform: translateY(-34px) rotate(1.5deg); animation-timing-function: cubic-bezier(.6, 0, .8, .5); } 86% { transform: translateY(0) rotate(-.7deg); } 100% { transform: none; } }
[data-template="j33"] {
  & {
    --red: #940000; --text-red: #7d0000; --night: #190000;
    --display: "Space Grotesk", ui-sans-serif, system-ui, sans-serif;
    --body: "Manrope", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
    --arrive: cubic-bezier(.16, 1, .3, 1); --cross: cubic-bezier(.65, 0, .35, 1);
    --u: calc(100cqw / 1600); --gutter: clamp(20px, 1.875vw, 30px); --bar: 60px;
  }
  * { box-sizing: border-box; margin: 0; }
  & { -webkit-text-size-adjust: 100%; }
  & { background: #fff; color: var(--red); font-family: var(--body); font-weight: 500; line-height: 1.45; letter-spacing: -.01em; -webkit-font-smoothing: antialiased; overflow-x: clip; }
  a { color: inherit; } img, svg, canvas { display: block; } h1, h2, h3, p { font-weight: inherit; }
  .abs { position: absolute; } .num { font-variant-numeric: tabular-nums; }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  :focus-visible { outline: 3px solid var(--red); outline-offset: 4px; } [tabindex="-1"]:focus { outline: none; }
  .btn { display: inline-flex; align-items: center; justify-content: center; gap: .6em; min-height: 52px; padding: 0 28px; background: var(--red); color: #fff; font-weight: 600; font-size: 17px; text-decoration: none; white-space: nowrap; }
  .btn:hover { background: #6d0000; }

  /* ---------- The menu: the artboard's stacked list. Past the hero it lines up into a white bar with a hard lower edge, the page's own horizon ---------- */
  .bar { position: fixed; inset: 0 0 auto; height: var(--bar); z-index: 30; container-type: inline-size; pointer-events: none; color: var(--red); }
  .bar::before { content: ""; position: absolute; inset: 0; background: #fff; translate: 0 -100%; }
  .bar a { position: absolute; left: 0; top: 0; pointer-events: auto; text-decoration: none; font-weight: 500; font-size: max(12px, calc(16 * var(--u))); line-height: 1.2; letter-spacing: -.03em; padding: calc(3.4 * var(--u)) 0; translate: calc(var(--x) * var(--u)) calc((var(--y) - 3.6) * var(--u)); }
  .bar a:hover { text-decoration: underline; text-underline-offset: .25em; text-decoration-thickness: 1.5px; }
  .bar .star { padding: 0; width: calc(70 * var(--u)); translate: calc(765 * var(--u)) calc(30 * var(--u)); } .star svg { width: 100%; height: auto; }
  .bar .cta { visibility: hidden; opacity: 0; }
  .mark { position: absolute; left: 0; bottom: 0; width: 40px; height: 4px; background: var(--red); transform-origin: 0 0; opacity: 0; }
  @media (min-width: 701px) {
    &.past .bar::before { translate: none; }
    &.past .bar a { font-size: 15px; line-height: 24px; padding: 10px 0; translate: var(--rx) 8px; }
    &.past .bar .home { opacity: 0; visibility: hidden; }
    &.past .bar .star { width: 36px; padding: 0; translate: calc(50cqw - 18px) 12px; }
    &.past .bar .cta { visibility: visible; opacity: 1; left: auto; right: var(--gutter); translate: 0 8px; font-weight: 700; }
    &.past .mark { opacity: 1; }
  }

  /* ---------- Hero: the artboard, 1600 x 1000. White above the horizon, rings below, and the name turns inside out as it crosses ---------- */
  .hero { container-type: inline-size; }
  .stage { position: relative; width: 100cqw; height: calc(1000 * var(--u)); min-height: 620px; overflow: hidden; isolation: isolate; background: #fff; --l: var(--u); --sky: calc(370 * var(--u)); --cut: calc(129.68 * var(--l)); }
  .scene { position: absolute; inset: var(--sky) 0 0; }
  .scene > * { position: absolute; }
  .sill { inset: 0 0 auto; height: calc(var(--cut) + 1.5px); background: var(--red); }     /* what shows through a letter when no ring is behind it */
  .ground { inset: var(--cut) 0 0; background: var(--red); }
  .pic { inset: 0; } .pic picture { display: contents; } .pic img, .pic canvas { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: 50% 0; }
  .pic canvas, .pic .start { display: none; }
  .sheet, .ink { left: 50%; } .sheet { top: 0; margin-left: calc(-800.5 * var(--l)); width: calc(1600 * var(--l)); height: var(--cut); fill: #fff; overflow: visible; }
  .ink { top: calc(130 * var(--l)); margin-left: calc(-240.5 * var(--l)); width: calc(481 * var(--l)); height: calc(178 * var(--l)); }
  .ink > * { position: absolute; inset: 0; width: 100%; height: 100%; } .ink svg { fill: #fff; } .ink canvas { display: none; }
  .plus { left: calc(1157 * var(--u)); top: calc(170 * var(--u)); width: calc(403 * var(--u)); height: calc(420 * var(--u)); }
  .say { left: calc(1240 * var(--u)); top: calc(30 * var(--u)); width: calc(330 * var(--u)); height: calc(230 * var(--u)); fill: var(--red); overflow: visible; }
  .circ { left: calc(106.68 * var(--u)); top: calc(368.42 * var(--u)); width: calc(270 * var(--u)); aspect-ratio: 1; --t: 167deg; }
  .circ > * { position: absolute; inset: 0; } .circ svg { width: 100%; height: 100%; overflow: visible; rotate: var(--t); }
  .circ .up { fill: var(--text-red); clip-path: inset(-10% -10% 51.27% -10%); } .circ .down { fill: #fff; clip-path: inset(48.73% -10% -10% -10%); }
  .go { left: calc(1157 * var(--u)); bottom: calc(100% - 500 * var(--u)); min-height: max(44px, calc(46 * var(--u))); padding: 0 max(14px, calc(16 * var(--u))); font-size: max(14px, calc(15 * var(--u))); }
  .go svg { width: .8em; height: auto; } .go .b, .go .a { grid-area: 1 / 1; } .go .swap { display: grid; justify-items: start; overflow: hidden; } .go .a { display: none; }
  .stage .star { display: none; }

  /* ---------- About: two giant words, sliced along the horizon, with one ring through them ---------- */
  .about { position: relative; min-height: 100svh; overflow: hidden; isolation: isolate; container-type: inline-size; display: grid; align-content: center; padding: calc(var(--bar) + 20px) 0 40px; background: #fff; }
  .words { position: relative; width: 100%; }
  .words h2 { display: contents; }
  .w { position: relative; fill: currentColor; overflow: visible; height: auto; }
  .w.dont { width: 94cqw; margin-left: 2.6cqw; z-index: 1; } .w.we, .w.do { display: none; }
  .w.follow { width: 65.3cqw; margin: 3.4cqw 2.6cqw 0 auto; z-index: 3; }
  .words .loop { position: absolute; z-index: 2; width: 27cqw; height: auto; left: 37cqw; top: 7.2cqw; rotate: -14deg; }
  .note { position: absolute; left: 2.8cqw; bottom: .4cqw; width: 25cqw; max-width: 26em; font-size: clamp(15px, 1.3cqw, 20px); line-height: 1.45; color: var(--text-red); z-index: 4; }

  /* ---------- Features: three chapters, three grounds ---------- */
  .features { position: relative; background: var(--red); }
  .ch { position: relative; overflow: hidden; container-type: inline-size; isolation: isolate; }
  .ch h3 { font-family: var(--display); font-weight: 600; letter-spacing: -.03em; line-height: .95; }
  .ch p:not(.note) { font-size: clamp(16px, 1.3cqw, 20px); line-height: 1.5; max-width: 24em; text-wrap: pretty; }
  .big { fill: currentColor; overflow: visible; display: block; }
  .c1 { min-height: 100svh; background: var(--red); color: #fff; }
  .c1 .txt { position: relative; z-index: 3; display: grid; grid-template-columns: 1fr minmax(0, 27cqw); column-gap: 5cqw; padding: calc(var(--bar) + 34px) var(--gutter) 0; }
  .lines { display: grid; row-gap: .55cqw; } .lines svg { height: auto; }
  .c1 .lines svg { width: calc(var(--w) * .0935cqw); }
  .c1 .lines svg:nth-of-type(2) { margin-left: 8cqw; } .c1 .lines svg:nth-of-type(3) { margin-left: 31cqw; }
  .c1 h3 { font-size: clamp(36px, 4cqw, 64px); } .c1 h3 + p { margin-top: 16px; }
  .heap { position: absolute; left: 50%; top: 0; z-index: 1; width: max(112cqw, 202svh); translate: -50% 0; transform: translateY(var(--hy, 52svh)); }
  .heap img { width: 100%; height: auto; } .heap.back { z-index: 0; --hy: 46svh; } .heap.back img { scale: -1 1; filter: brightness(.5); }
  .c2 { background: #fff; color: var(--red); padding: clamp(80px, 9cqw, 150px) var(--gutter); display: grid; grid-template-columns: 1fr 1fr; row-gap: 3cqw; }
  .c2 .lead { grid-column: 1; } .c2 .more { grid-column: 2; justify-self: end; }
  .hoop { grid-column: 1 / -1; position: relative; width: min(82cqw, 1320px); aspect-ratio: 1600 / 760; margin: 0 auto; }
  .hoop .back, .hoop .front { position: absolute; inset: 0; rotate: -5deg; } .hoop img { width: 100%; height: 100%; }
  .hoop .back { clip-path: inset(-20% -20% 50% -20%); } .hoop .front { clip-path: inset(49.6% -20% -20% -20%); }
  .hoop svg { position: absolute; width: 54%; left: 23.5%; top: 31.5%; height: auto; fill: currentColor; overflow: visible; }
  .c3 { background: var(--night); color: #fff; padding-bottom: clamp(70px, 7cqw, 120px); }
  .reel { position: relative; height: calc(var(--rh) + 13cqw); --rh: max(46cqw, 60svh); overflow: hidden; }
  .reel .pane { position: absolute; inset: 0; } .reel .pane > * { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
  .reel canvas { display: none; }
  .reel svg { position: absolute; left: 0; width: 100%; height: auto; fill: var(--night); overflow: visible; bottom: 0; }
  .c3 .txt { display: grid; grid-template-columns: 1fr 1fr; padding: 3cqw var(--gutter) 0; } .c3 .txt p { grid-column: 2; }

  /* ---------- Pricing: three wide rows. The chosen one is under the line ---------- */
  .pricing { position: relative; container-type: inline-size; background: #fff; padding: clamp(110px, 11vw, 180px) 0 clamp(70px, 8vw, 120px); overflow: hidden; }
  .pricing .lines { padding: 0 var(--gutter); } .pricing .lines svg { width: calc(var(--w) * .0935cqw); }
  .pricing .lines svg:nth-of-type(1) { margin-left: 16cqw; } .pricing .lines svg:nth-of-type(3) { margin-left: 45.6cqw; }
  .rows { position: relative; border: 0; padding: 0; margin: clamp(44px, 6cqw, 90px) 0 0; min-width: 0; }
  .row { position: relative; display: grid; grid-template-columns: 30cqw 1fr auto; align-items: center; column-gap: 24px; padding: 0 calc(var(--gutter) + 15cqw) 0 var(--gutter); height: clamp(104px, 10cqw, 150px); border-top: 1.5px solid var(--red); cursor: pointer; -webkit-tap-highlight-color: transparent; }
  .row:last-of-type { border-bottom: 1.5px solid var(--red); }
  .row input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
  .row b { font-family: var(--display); font-weight: 600; font-size: clamp(44px, 6cqw, 92px); letter-spacing: -.045em; line-height: 1; }
  .row .what { font-size: clamp(16px, 1.35cqw, 20px); line-height: 1.4; color: var(--text-red); max-width: 22em; }
  .row .cost { font-family: var(--display); font-weight: 600; font-size: clamp(28px, 3.2cqw, 48px); letter-spacing: -.035em; line-height: 1; text-align: right; } .row .cost small { display: block; font: 500 15px/1.3 var(--body); letter-spacing: -.01em; margin-top: 4px; }
  .row:has(:checked) { background: var(--red); color: #fff; } .row:has(:checked) .what { color: #fff; }
  .row:has(:focus-visible) { outline: 3px solid var(--red); outline-offset: 5px; z-index: 5; }
  .over { display: none; }
  .bead { position: absolute; right: calc(var(--gutter) + 1cqw); top: 0; width: 11cqw; height: auto; pointer-events: none; z-index: 4; translate: 0 calc(var(--at, 1) * 100% * var(--k, 1)); }
  .act { padding: 44px var(--gutter) 0; display: flex; align-items: center; justify-content: space-between; gap: 18px 32px; flex-wrap: wrap; } .act .btn { gap: .3em; min-height: 68px; padding: 0 36px; font-size: 20px; } .act p { font-size: 15px; color: var(--text-red); }
  footer { position: relative; background: var(--red); color: #fff; padding: 24px var(--gutter) 26px; display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px 24px; font-size: 16px; } footer :focus-visible { outline-color: #fff; }

  /* ---------- Upright screens: the words of About stack in three lines ---------- */
  @media (max-width: 700px), (max-width: 1100px) and (max-aspect-ratio: 5/4) {
    .about { container-type: normal; padding: calc(var(--bar) + 20px) 40px 60px; } .words { container-type: inline-size; }
    .w.dont { display: none; } .w.we, .w.do { display: block; margin: 0; width: 100cqw; } .w.we { z-index: 3; } .w.do { margin-top: 4cqw; z-index: 1; } .w.follow { width: 100cqw; margin: 4cqw 0 0; }
    .words .loop { width: 56cqw; left: 55cqw; top: -15cqw; rotate: -42deg; } .note { position: relative; left: 0; bottom: 0; width: 60cqw; max-width: 30em; margin-top: 44px; font-size: 19px; }
  }
  /* An upright tablet has no pinned hero, so the menu is a bar from the start and the picture grows downwards. */
  @media (min-width: 701px) and (max-width: 1100px) and (max-aspect-ratio: 5/4) { .hero { padding-top: var(--bar); } .stage { min-height: 74svh; }
  }

  /* ---------- Phone: the horizon sits at 45% and the name spans the screen ---------- */
  @media (max-width: 700px) {
    .bar { inset: auto 0 0; height: calc(var(--bar) + env(safe-area-inset-bottom)); visibility: hidden; translate: 0 100%; transition: translate .5s var(--arrive), visibility 0s .5s; }
    &.past .bar { visibility: visible; translate: none; transition: translate .5s var(--arrive); } .bar::before { translate: none; border-top: 1.5px solid var(--red); }
    .bar nav { display: flex; justify-content: space-between; align-items: center; height: var(--bar); padding: 0 8px 0 16px; position: relative; }
    .bar a { position: relative; translate: none; font-size: 16px; line-height: 24px; padding: 12px 12px; }
    .bar .star { order: -1; width: 44px; padding: 6px; translate: none; } .bar .home, .bar .contact, .bar .cta { display: none; }
    .mark { bottom: auto; top: 0; } &.past .mark { opacity: 1; }

    .stage { height: max(100svh, 150vw); min-height: 0; --h: max(100svh, 150vw); --l: calc((100cqw - 40px) / 481); --sky: calc(var(--h) * .45 - var(--cut)); }
    .plus { left: 46cqw; top: auto; bottom: -24px; width: 60cqw; height: auto; }
    .stage .star { display: block; left: 20px; top: 20px; width: 46px; }
    .say { left: auto; right: 20px; top: 22px; width: 57cqw; height: auto; }
    .circ { left: 14px; top: calc(var(--h) * .45 - var(--cut) - 146px); width: 138px; } .circ .up { clip-path: none; } .circ .down { display: none; }
    .go { left: auto; right: 20px; bottom: auto; top: calc(var(--h) * .45 - var(--cut) - 62px); min-height: 48px; padding: 0 18px; font-size: 16px; }

    .about { align-content: end; padding: 40px 20px calc(var(--bar) + 33.8px); } /* .8: the note rests clear of the half pixel, where its lines would round either way */
    .note { width: auto; margin-top: 30px; font-size: 17px; }

    .c1 .txt { grid-template-columns: 1fr; row-gap: 26px; padding: 34px 20px 0; } .c1 .lines svg, .pricing .lines svg { width: calc(var(--w) * .158cqw); }
    .lines { row-gap: 1.6cqw; } .c1 .lines svg:nth-of-type(2) { margin-left: 6cqw; } .c1 .lines svg:nth-of-type(3) { margin-left: 50cqw; }
    .c1 .txt p { max-width: 21em; }
    .c2 { grid-template-columns: 1fr; padding: 84px 20px; row-gap: 40px; } .c2 .more { grid-column: 1; justify-self: end; max-width: 17em; } .c2 .lead { max-width: 17em; }
    .hoop { width: 112cqw; margin: 0 -10cqw; aspect-ratio: 1600 / 900; } .hoop .back, .hoop .front { inset: 0; }
    .reel { --rh: 88cqw; } .c3 { padding-bottom: 76px; } .c3 .txt { grid-template-columns: 1fr; padding: 34px 20px 0; } .c3 .txt p { grid-column: 1; }
    .pricing { padding: 96.2px 0 70px; } .pricing .lines svg:nth-of-type(1) { margin-left: 8cqw; } .pricing .lines { padding: 0 20px; } .pricing .lines svg { width: calc(var(--w) * .142cqw); } .pricing .lines svg:nth-of-type(3) { margin-left: 71cqw; }
    .row { grid-template-columns: 1fr auto; grid-template-rows: auto auto; align-content: center; row-gap: 6px; height: 138px; padding: 0 20px; } .row b { font-size: 50px; } .row .what { grid-column: 1; grid-row: 2; font-size: 16px; } .row .cost { grid-column: 2; grid-row: 1; font-size: 32px; } .row .cost small { position: absolute; right: 20px; font-size: 15px; }
    .bead { width: 58px; right: auto; left: 44cqw; margin-top: -26px; }
    .act { padding: 34px 20px 0; } .act .btn { width: 100%; }
    footer { padding: 24px 20px calc(var(--bar) + 26px + env(safe-area-inset-bottom)); }
  }
  @media (min-width: 701px) {
    &.fx .bar::before { transition: translate .5s var(--arrive); } &.fx .bar a { transition: translate .6s var(--arrive), font-size .6s var(--arrive), width .6s var(--arrive), opacity .3s; }
    &.fx .bar a:nth-child(2) { transition-delay: .03s; } &.fx .bar a:nth-child(3) { transition-delay: .06s; } &.fx .bar .cta { transition: opacity .4s .2s; }
  }
  &.fx .mark { transition: transform .5s var(--arrive), opacity .3s; } &.fx .star svg { rotate: calc(var(--turn, 0) * 90deg); transition: rotate .9s var(--arrive); }

  /* Hero */
  &.fx .stage { --g: 0; --land: 0; --t: -40deg; --mx: 0; --my: 0; }
  &.fx.pin .hero::after { content: ""; display: block; height: round(240svh, 1px); } /* whole pixels, or About rests between two and its text lands on either */
  &.fx.pin .stage { position: sticky; top: var(--hero-top, 0px); min-height: 100svh; }
  &.fx .ground { opacity: var(--g); }
  &.fx .pic { translate: calc(var(--mx) * 7 * var(--u)) calc(var(--my) * 5 * var(--u)); scale: calc(1 + var(--lean, 0) * .012); }
  &.fx .pic .start, &.fx .pic canvas, &.fx .ink canvas { display: block; }
    /* The artboard's picture pours in from above with a soft edge: two heaps shown through each other everywhere would only look muddy. */
  &.fx .pic .land { opacity: min(1, var(--land) * 12); --m: linear-gradient(168deg, #000 calc(var(--land) * 128% - 28%), transparent calc(var(--land) * 128%)); -webkit-mask-image: var(--m); mask-image: var(--m); scale: calc(1.05 - var(--land) * .05); transform-origin: 50% 0; z-index: 1; }
  &.fx .landed .pic .land { -webkit-mask-image: none; mask-image: none; }
  &.fx .pic canvas { opacity: 0; } &.fx .playing .pic canvas { opacity: 1; } &.fx .playing .pic .start, &.fx .landed .pic .start { opacity: 0; }
  &.fx .ink svg { opacity: 0; } &.fx .landed .ink svg { opacity: 1; } &.fx .landed .ink canvas { opacity: 0; }
  &.fx .circ .down { fill: color-mix(in srgb, #fff calc(var(--w, 0) * 100%), var(--text-red)); }
  &.fx .go .a { display: block; } &.fx .go .b { opacity: 0; translate: 0 110%; } &.fx .go .a, &.fx .go .b { transition: translate .45s var(--arrive), opacity .2s; }
  &.fx .landed .go .a { translate: 0 -110%; opacity: 0; } &.fx .landed .go .b { translate: none; opacity: 1; }
  /* Arrival, from the designer's film: the horizon settles and the headline's letters widen into place. */
  &.fx .scene { animation: j33-settle 1.3s var(--arrive) both; }
  &.fx .say path { animation: j33-widen .75s var(--arrive) calc(.15s + var(--i) * 45ms) both; }
  &.fx .circ, &.fx .go { animation: j33-show .8s var(--cross) .5s both; }

  /* About: the slices slide in from both sides and lock. */
  &.fx .w g.sa, &.fx .w g.sb { transition: transform 1.1s var(--arrive); }
  &.fx .about:not(.seen, .flip) .w g.sa { transform: translateX(-70px); } &.fx .about:not(.seen, .flip) .w g.sb { transform: translateX(70px); }
  &.fx .about-track::after { content: ""; display: block; height: 190svh; }
  &.fx .about { position: sticky; top: var(--about-top, 0px); }
  &.fx .words .loop { transform: rotate(calc((1 - var(--in, 1)) * -70deg)) translateY(calc((1 - var(--in, 1)) * -12cqw)); }

  /* The crossing: Features lies over About, cut off at the horizon. As the horizon climbs, the white copy of the words appears below it. */
  &.fx .inside { position: relative; z-index: 1; margin-top: -290svh; pointer-events: none; }
  &.fx .inside::after { content: ""; display: block; height: 190svh; }
  &.fx .features { position: sticky; top: 0; clip-path: inset(var(--line, 100svh) 0 0 0); } &.fx .features.awake { pointer-events: auto; } &.fx .features.whole { clip-path: none; }
  &.fx .flip { position: absolute; left: 0; right: 0; top: var(--about-top, 0px); z-index: 2; height: var(--about-h, auto); min-height: 0; background: none; color: #fff; pointer-events: none; }
  &.fx .flip .note { color: #fff; background: var(--red); box-shadow: 0 0 0 14px var(--red); /* small white text needs a flat ground, not lit rings */ opacity: calc(1 - var(--gone, 0) * 5); } &.fx .flip .loop { translate: 0 calc(var(--gone, 0) * 115svh); }
  &.fx .flip .w g.sa, &.fx .flip .w g.sb { transition: none; } &.fx .flip .w g.sa { transform: translateX(calc(var(--gone, 0) * -620px)); } &.fx .flip .w g.sb { transform: translateX(calc(var(--gone, 0) * 620px)); }
  &.fx .heap { will-change: transform; transform: translateY(var(--hy, 52svh)) scaleY(var(--sq, 1)); transform-origin: 50% 100%; }
  &.fx .c1 .txt { opacity: 0; visibility: hidden; transition: opacity .3s var(--cross), visibility 0s .3s; } &.fx .open .c1 .txt { opacity: 1; visibility: visible; transition: opacity .3s var(--cross); } /* never on screen together with About's words */
  &.fx .pricing, &.fx footer { z-index: 2; }
  &.away .bar { visibility: hidden; }

  /* Quiet arrivals, once. */
  &.fx .widen svg { transform: scaleX(.55); transform-origin: 0 0; opacity: 0; transition: transform .9s var(--arrive), opacity .3s; } &.fx .widen svg:nth-of-type(2) { transition-delay: .08s; } &.fx .widen svg:nth-of-type(3) { transition-delay: .16s; } &.fx .widen.seen svg { transform: none; opacity: 1; }
  &.fx .after { opacity: 0; transition: opacity .7s var(--cross) .25s; } &.fx .after.seen { opacity: 1; }
  &.fx .toss .back img, &.fx .toss .front img { transform: translateY(-70cqh) rotate(-16deg); opacity: 0; }
  &.fx .toss.seen .back img, &.fx .toss.seen .front img { transform: none; opacity: 1; animation: j33-toss .95s both; }
  &.fx .reel canvas { display: block; opacity: 0; } &.fx .reel.on canvas { opacity: 1; }

  /* Pricing: a white copy of the rows is uncovered by the travelling red block, so letters flip exactly at its edge. */
  &.fx .rows.live .row:has(:checked) { background: none; color: inherit; } &.fx .rows.live .row:has(:checked) .what { color: var(--text-red); }
  /* The focus ring rides with the red block; a raised row would cover the white copy. */
  &.fx .rows.live .row:has(:focus-visible) { outline: none; z-index: auto; } &.fx .rows.live:has(:focus-visible)::after { content: ""; position: absolute; z-index: 5; inset: var(--a) 8px var(--b); outline: 3px solid var(--red); outline-offset: 5px; pointer-events: none; }
  &.fx .over { display: block; position: absolute; inset: 0; background: var(--red); color: #fff; pointer-events: none; z-index: 3; clip-path: inset(var(--a, 33.3%) 0 var(--b, 33.3%) 0); transition: clip-path .55s var(--arrive); } &.fx .over .row { border-color: transparent; } &.fx .over .row .what { color: #fff; } &.fx .over + .bead { z-index: 4; }
  &.fx .bead { transition: translate .7s var(--arrive), rotate .7s var(--arrive); rotate: calc(var(--at, 1) * 120deg); }
  &.fx .roll { display: inline-block; overflow: hidden; vertical-align: bottom; } &.fx #tier { display: inline-block; }
  &.fx .act .btn { translate: var(--px, 0px) var(--py, 0px); transition: translate .45s var(--arrive), background-color .2s; }
  @media (max-width: 700px) { &.fx.pin .hero::after { height: round(180svh, 1px); } &.fx .about-track::after, &.fx .inside::after { height: 170svh; } &.fx .inside { margin-top: -270svh; }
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
    return `<div data-template="j33">${EARLY_MOTION}<style>${resetCss("j33")}${CSS}</style>
<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
  <path id="j33-w-dont" d="M18.1 0L47.7 0L51.6-19.7C53.6-29.4 54.1-35.1 54.1-44.7L54.1-52.2L58.7-52.2L58.7-44.7C58.7-34.9 59.3-29.1 61.1-19.7L65 0L93.6 0L111.4-70L89.2-70L83.5-45.2C81.2-35.6 80.6-29.9 80.6-20.3L80.6-17.9L76-17.9L76-20.3C76-30.1 75.5-35.9 73.7-45.3L69.1-70L44-70L39.2-45.3C37.3-35.6 36.8-29.9 36.8-20.3L36.8-17.9L32.2-17.9L32.2-20.3C32.2-30.1 31.5-35.9 29.4-45.2L23.7-70L0.3-70M140.5 1.9C153.5 1.9 163.4-2.9 168.7-12L153.3-23.2L172-23.1C174.5-44.9 162.6-58.6 140.6-58.6C120.4-58.6 108-46.9 108-27.9C108-9.5 120.4 1.9 140.5 1.9M128.1-28.4L128.1-29.3L131.6-29.3C132.4-24.7 135-23.3 141-23.3L152.7-23.2C150.9-16.6 146.7-13.1 140.4-13.1C132.3-13.1 128.1-18.3 128.1-28.4M128.8-34.4C130.3-40.2 134.3-43.1 140.5-43.1C147.5-43.1 151.4-39.8 151.9-34.4M220.3 1.5C231.2 1.5 236-5.3 236.8-13.6L240.3-13.6L240.3 0L261.9 0L261.9-78L240.3-78L240.3-43.2L236.8-43.2C236-51.5 231.1-58.3 220.2-58.3C206.4-58.3 197.2-46.4 197.2-28.6C197.2-10.5 206.4 1.5 220.3 1.5M229.5-15C222.9-15 218.8-20.1 218.8-28.4C218.8-36.7 222.9-41.8 229.5-41.8C236.2-41.8 240.3-36.7 240.3-28.4C240.3-20.1 236.2-15 229.5-15M298.4 1.9C318 1.9 331-10.2 331-28.4C331-46.5 318-58.6 298.4-58.6C278.8-58.6 265.7-46.5 265.7-28.4C265.7-10.2 278.8 1.9 298.4 1.9M298.4-15C291.3-15 286.6-20.4 286.6-28.4C286.6-36.4 291.3-41.7 298.4-41.7C305.4-41.7 310.1-36.4 310.1-28.4C310.1-20.4 305.4-15 298.4-15M334.8 0L356.4 0L356.4-25.5C356.4-36.4 360.4-41.7 365.9-41.7C369.4-41.7 372.7-39.5 372.7-33.8L372.7 0L394.3 0L394.3-38.3C394.3-51.4 387.8-58.1 376.8-58.1C367.9-58.1 360-53.2 360-42.8L356.4-42.8L356.4-56.7L334.8-56.7M414.8-47.3L418.9-47.3L418.9-42.8C407-42.8 405-39 400.7-26.7L417.7-26.7L427.1-55.3L427-55.2C427.5-56.5 427.7-57.9 427.7-59.4C427.7-66.3 422.3-71.5 414.8-71.5C407.3-71.5 401.9-66.3 401.9-59.4C401.9-52.4 407.3-47.3 414.8-47.3M471.6 0L489.6 0L489.6-16.8L478.1-16.8C473.2-16.8 470.7-19.7 470.7-25.1L470.7-26C470.7-32.4 467.4-35.6 460.9-35.6L457.5-35.6L457.5-39.8L489.6-39.8L489.6-56.6L470.7-56.6L470.7-80L450.2-70L450.2-56.6L435.9-56.6L435.9-39.8L449.2-39.8L449.2-23.3C449.2-8.2 457.1 0 471.6 0"/><path id="j33-w-we" d="M18.1 0L47.7 0L51.6-19.7C53.6-29.4 54.1-35.1 54.1-44.7L54.1-52.2L58.7-52.2L58.7-44.7C58.7-34.9 59.3-29.1 61.1-19.7L65 0L93.6 0L111.4-70L89.2-70L83.5-45.2C81.2-35.6 80.6-29.9 80.6-20.3L80.6-17.9L76-17.9L76-20.3C76-30.1 75.5-35.9 73.7-45.3L69.1-70L44-70L39.2-45.3C37.3-35.6 36.8-29.9 36.8-20.3L36.8-17.9L32.2-17.9L32.2-20.3C32.2-30.1 31.5-35.9 29.4-45.2L23.7-70L0.3-70M140.5 1.9C153.5 1.9 163.4-2.9 168.7-12L153.3-23.2L172-23.1C174.5-44.9 162.6-58.6 140.6-58.6C120.4-58.6 108-46.9 108-27.9C108-9.5 120.4 1.9 140.5 1.9M128.1-28.4L128.1-29.3L131.6-29.3C132.4-24.7 135-23.3 141-23.3L152.7-23.2C150.9-16.6 146.7-13.1 140.4-13.1C132.3-13.1 128.1-18.3 128.1-28.4M128.8-34.4C130.3-40.2 134.3-43.1 140.5-43.1C147.5-43.1 151.4-39.8 151.9-34.4"/><path id="j33-w-do" d="M25.1 1.5C36 1.5 40.8-5.3 41.6-13.6L45.1-13.6L45.1 0L66.7 0L66.7-78L45.1-78L45.1-43.2L41.6-43.2C40.8-51.5 35.9-58.3 25-58.3C11.2-58.3 2-46.4 2-28.6C2-10.5 11.2 1.5 25.1 1.5M34.3-15C27.7-15 23.6-20.1 23.6-28.4C23.6-36.7 27.7-41.8 34.3-41.8C41-41.8 45.1-36.7 45.1-28.4C45.1-20.1 41-15 34.3-15M103.2 1.9C122.8 1.9 135.8-10.2 135.8-28.4C135.8-46.5 122.8-58.6 103.2-58.6C83.6-58.6 70.5-46.5 70.5-28.4C70.5-10.2 83.6 1.9 103.2 1.9M103.2-15C96.1-15 91.4-20.4 91.4-28.4C91.4-36.4 96.1-41.7 103.2-41.7C110.2-41.7 114.9-36.4 114.9-28.4C114.9-20.4 110.2-15 103.2-15M139.6 0L161.2 0L161.2-25.5C161.2-36.4 165.2-41.7 170.7-41.7C174.2-41.7 177.5-39.5 177.5-33.8L177.5 0L199.1 0L199.1-38.3C199.1-51.4 192.6-58.1 181.6-58.1C172.7-58.1 164.8-53.2 164.8-42.8L161.2-42.8L161.2-56.7L139.6-56.7M219.6-47.3L223.7-47.3L223.7-42.8C211.8-42.8 209.8-39 205.5-26.7L222.5-26.7L231.9-55.3L231.8-55.2C232.3-56.5 232.5-57.9 232.5-59.4C232.5-66.3 227.1-71.5 219.6-71.5C212.1-71.5 206.7-66.3 206.7-59.4C206.7-52.4 212.1-47.3 219.6-47.3M276.4 0L294.4 0L294.4-16.8L282.9-16.8C278-16.8 275.5-19.7 275.5-25.1L275.5-26C275.5-32.4 272.2-35.6 265.7-35.6L262.3-35.6L262.3-39.8L294.4-39.8L294.4-56.6L275.5-56.6L275.5-80L255-70L255-56.6L240.7-56.6L240.7-39.8L254-39.8L254-23.3C254-8.2 261.9 0 276.4 0"/><path id="j33-w-follow" d="M14.5-56.7L14.5-56.6L0.3-56.6L0.3-39.8L14.5-39.8L14.5 0L36.1 0L36.1-26C36.1-32.4 32.8-35.6 26.3-35.6L22.9-35.6L22.9-39.8L60.1-39.8L60.1-56.6L36.1-56.6L36.1-56.7C36.1-59.6 38-61.2 41.6-61.2L60.1-61.2L60.1-78L36.1-78C22.1-78 14.5-69.8 14.5-56.7M91.2 1.9C110.8 1.9 123.8-10.2 123.8-28.4C123.8-46.5 110.8-58.6 91.2-58.6C71.6-58.6 58.5-46.5 58.5-28.4C58.5-10.2 71.6 1.9 91.2 1.9M91.2-15C84.1-15 79.4-20.4 79.4-28.4C79.4-36.4 84.1-41.7 91.2-41.7C98.2-41.7 102.9-36.4 102.9-28.4C102.9-20.4 98.2-15 91.2-15M127.6 0L149.2 0L149.2-78L127.6-78M155.6 0L177.2 0L177.2-78L155.6-78M213.7 1.9C233.3 1.9 246.3-10.2 246.3-28.4C246.3-46.5 233.3-58.6 213.7-58.6C194.1-58.6 181-46.5 181-28.4C181-10.2 194.1 1.9 213.7 1.9M213.7-15C206.6-15 201.9-20.4 201.9-28.4C201.9-36.4 206.6-41.7 213.7-41.7C220.7-41.7 225.4-36.4 225.4-28.4C225.4-20.4 220.7-15 213.7-15M258.7 0L286.5 0L288.2-9.5C290-19.2 290.5-24.9 290.5-34.5L290.5-40.1L294.6-40.1L294.6-34.5C294.6-24.7 295.1-18.9 296.8-9.5L298.5 0L325.4 0L339.9-56.6L319.2-56.6L315.9-42.3C313.7-32.7 313.1-27 313.1-17.4L313.1-16.6L308.9-16.6L308.9-17.5C308.9-27.3 308.4-33.1 306.8-42.6L304.5-56.6L280.9-56.6L278.4-42.5C276.7-32.8 276.2-27.1 276.2-17.5L276.2-16.6L272-16.6L272-17.4C272-27.2 271.4-33 269.2-42.3L266-56.6L244.2-56.6"/>
  <path id="j33-star" d="M44.25 38.35C44.39 37.99 44.61 37.67 44.9 37.43C45.3 37.08 45.84 36.88 46.4 36.88L58.09 36.88L58.09 35.55L69.99 35.55L69.99 34.44L58.09 34.44L58.09 33.12L46.4 33.12C45.45 33.12 44.57 32.54 44.25 31.64C44.15 31.36 44.03 31.09 43.9 30.82C43.5 29.95 43.7 28.93 44.38 28.25L52.64 19.99L51.71 19.06L60.13 10.64L59.34 9.86L50.93 18.27L49.99 17.34L41.73 25.6C41.05 26.28 40.03 26.48 39.16 26.08C38.89 25.95 38.62 25.84 38.34 25.74C37.45 25.41 36.86 24.54 36.86 23.58L36.86 11.89L35.54 11.89L35.54 0L34.43 0L34.43 11.91L33.1 11.91L33.1 23.6C33.1 24.55 32.53 25.43 31.63 25.75C31.35 25.85 31.08 25.97 30.81 26.09C29.94 26.49 28.92 26.29 28.24 25.62L19.97 17.35L19.04 18.29L10.63 9.87L9.84 10.66L18.26 19.07L17.32 20.01L25.59 28.27C26.26 28.95 26.46 29.97 26.06 30.84C25.94 31.11 25.83 31.38 25.72 31.66C25.4 32.55 24.53 33.13 23.57 33.13L11.88 33.13L11.88 34.46L0 34.46L0 35.57L11.9 35.57L11.9 36.89L23.59 36.89C24.55 36.89 25.42 37.47 25.75 38.37C25.85 38.64 25.96 38.92 26.09 39.19C26.49 40.05 26.29 41.08 25.61 41.75L17.35 50.02L18.28 50.95L9.87 59.37L10.65 60.15L19.07 51.74L20 52.67L28.27 44.41C28.94 43.73 29.97 43.53 30.83 43.93C31.1 44.06 31.38 44.16 31.65 44.27C32.54 44.6 33.13 45.47 33.13 46.42L33.13 58.12L34.45 58.12L34.45 70.03L35.56 70.03L35.56 58.12L36.89 58.12L36.89 46.42C36.89 45.47 37.46 44.6 38.37 44.27C38.64 44.17 38.92 44.06 39.18 43.93C40.05 43.53 41.08 43.73 41.75 44.41L50.02 52.67L50.95 51.74L59.37 60.15L60.15 59.37L51.73 50.95L52.67 50.02L44.4 41.75C43.73 41.08 43.53 40.05 43.93 39.19C44.05 38.92 44.16 38.64 44.27 38.37L44.25 38.35Z"/><g id="j33-ringtext"><g transform="translate(-129.68 -129.42)"><path transform="translate(235.59 127.41) rotate(98.82)" d="M9.2 0L11.1 0L17.6-18.5C18-19.5 18.1-20.4 18.1-21.4L18.1-22.7L18.9-22.7L18.9-21.4C18.9-20.4 19-19.5 19.4-18.5L25.8 0L27.5 0L35.8-24.5L33.8-24.5L27.5-5.8C27.2-4.9 27.1-4 27.1-3L27.1-1.8L26.3-1.8L26.3-2.9C26.3-3.9 26.1-4.8 25.8-5.8L19.3-24.5L17.6-24.5L11.1-5.8C10.8-4.8 10.6-3.9 10.6-2.9L10.6-1.8L9.9-1.8L9.9-3C9.9-4 9.7-4.9 9.4-5.8L3.1-24.5L1-24.5"/><path transform="translate(229.74 161.03) rotate(113.35)" d="M10.7 0.4C14.6 0.4 17.6-1.4 19.1-4.4L17.8-6.3C16.9-3.3 14.4-1.1 10.7-1.1C6.2-1.1 3.2-4.2 3.2-8.9L3.2-9.5L3.9-9.5C4-8.9 4.4-8.6 5.1-8.6L19.9-8.6C20.2-14.4 16.5-18.2 10.7-18.2C5.1-18.2 1.3-14.4 1.3-8.9C1.3-3.2 5.1 0.4 10.7 0.4M3.3-10.1C3.7-14.1 6.6-16.6 10.7-16.6C14.6-16.6 17.8-14.3 18.1-10.1"/><path transform="translate(218.08 186.15) rotate(128.95)" d="M10.5 0.3C14 0.3 16.8-1.7 17.5-4.6L18.2-4.6L18.2 0L20.1 0L20.1-27.3L18.2-27.3L18.2-13.3L17.5-13.3C16.8-16.1 14-18.2 10.5-18.2C5.1-18.2 1.3-14.3 1.3-8.9C1.3-3.5 5.1 0.3 10.5 0.3M10.7-1.2C6.4-1.2 3.3-4.4 3.3-8.9C3.3-13.4 6.4-16.6 10.7-16.6C15.1-16.6 18.2-13.4 18.2-8.9C18.2-4.4 15.1-1.2 10.7-1.2"/><path transform="translate(205.13 202.39) rotate(139.78)" d="M10.7 0.4C16.2 0.4 20.1-3.5 20.1-8.9C20.1-14.3 16.2-18.2 10.7-18.2C5.3-18.2 1.3-14.3 1.3-8.9C1.3-3.5 5.3 0.4 10.7 0.4M10.7-1.2C6.4-1.2 3.2-4.4 3.2-8.9C3.2-13.4 6.4-16.6 10.7-16.6C15.1-16.6 18.2-13.4 18.2-8.9C18.2-4.4 15.1-1.2 10.7-1.2"/><path transform="translate(190.37 215.12) rotate(150.48)" d="M2.9 0L4.8 0L4.8-6.4C4.8-12.7 7.5-16.5 11.8-16.5C15.1-16.5 17.1-14.4 17.1-10.9L17.1 0L18.9 0L18.9-11.2C18.9-15.5 16.4-18.1 12.3-18.1C8.6-18.1 6-16 5.5-12.5L4.8-12.5L4.8-17.7L2.9-17.7"/><path transform="translate(172.81 224.72) rotate(158.14)" d="M4.4-20.9L5-20.9L5-20.3C3.7-20.3 3.5-19.1 2.1-14.8L3.9-14.8L6.3-22.1C6.4-22.4 6.4-22.6 6.4-22.9C6.4-24 5.6-24.9 4.4-24.9C3.2-24.9 2.3-24 2.3-22.9C2.3-21.7 3.2-20.9 4.4-20.9"/><path transform="translate(165.09 228.08) rotate(164.62)" d="M12.3 0L15.7 0L15.7-1.6L12.5-1.6C9.3-1.6 7.7-3.3 7.7-6.6L7.7-14.2C7.7-14.7 7.4-15.3 6.7-15.4L6.6-15.4L6.6-16.1L15.7-16.1L15.7-17.7L7.7-17.7L7.7-24.8L5.9-23.6L5.9-17.7L0.5-17.7L0.5-16.1L5.8-16.1L5.8-6.4C5.8-2.3 8.1 0 12.3 0"/><path transform="translate(142.66 233.51) rotate(177.79)" d="M5.5-20.9L5.5-17.7L0.4-17.7L0.4-16.1L5.5-16.1L5.5 0L7.4 0L7.4-14.2C7.4-14.7 7.1-15.3 6.4-15.4L6.3-15.4L6.3-16.1L16.9-16.1L16.9-17.7L7.4-17.7L7.4-20.8C7.4-24 9-25.7 12.1-25.7L16.9-25.7L16.9-27.3L11.9-27.3C7.8-27.3 5.5-25 5.5-20.9"/><path transform="translate(126.12 234.43) rotate(-172.27)" d="M10.7 0.4C16.2 0.4 20.1-3.5 20.1-8.9C20.1-14.3 16.2-18.2 10.7-18.2C5.3-18.2 1.3-14.3 1.3-8.9C1.3-3.5 5.3 0.4 10.7 0.4M10.7-1.2C6.4-1.2 3.2-4.4 3.2-8.9C3.2-13.4 6.4-16.6 10.7-16.6C15.1-16.6 18.2-13.4 18.2-8.9C18.2-4.4 15.1-1.2 10.7-1.2"/><path transform="translate(106.25 231.39) rotate(-165.05)" d="M2.9 0L4.8 0L4.8-27.3L2.9-27.3"/><path transform="translate(99.03 229.48) rotate(-160.72)" d="M2.9 0L4.8 0L4.8-27.3L2.9-27.3"/><path transform="translate(92.42 227.69) rotate(-153.44)" d="M10.7 0.4C16.2 0.4 20.1-3.5 20.1-8.9C20.1-14.3 16.2-18.2 10.7-18.2C5.3-18.2 1.3-14.3 1.3-8.9C1.3-3.5 5.3 0.4 10.7 0.4M10.7-1.2C6.4-1.2 3.2-4.4 3.2-8.9C3.2-13.4 6.4-16.6 10.7-16.6C15.1-16.6 18.2-13.4 18.2-8.9C18.2-4.4 15.1-1.2 10.7-1.2"/><path transform="translate(75.01 219.79) rotate(-140.62)" d="M7.4 0L9.2 0L14.1-12.5C14.5-13.4 14.7-14.3 14.7-15.3L14.7-16.1L15.3-16.1L15.3-15.3C15.3-14.3 15.5-13.4 15.9-12.5L20.7 0L22.4 0L29-17.7L27.2-17.7L22.4-5.1C22.1-4.2 21.9-3.3 21.9-2.3L21.9-1.6L21.2-1.6L21.2-2C21.2-3 21.1-4 20.7-4.9L15.8-17.7L14.2-17.7L9.3-4.9C8.9-4 8.7-3 8.7-2L8.8-1.6L8.1-1.6L8.1-2.3C8.1-3.3 7.9-4.2 7.5-5.1L2.8-17.7L0.8-17.7"/><path transform="translate(48.54 195.84) rotate(-124.77)" d="M12.3 0L15.7 0L15.7-1.6L12.5-1.6C9.3-1.6 7.7-3.3 7.7-6.6L7.7-14.2C7.7-14.7 7.4-15.3 6.7-15.4L6.6-15.4L6.6-16.1L15.7-16.1L15.7-17.7L7.7-17.7L7.7-24.8L5.9-23.6L5.9-17.7L0.5-17.7L0.5-16.1L5.8-16.1L5.8-6.4C5.8-2.3 8.1 0 12.3 0"/><path transform="translate(39.86 183.59) rotate(-116.33)" d="M2.9 0L4.8 0L4.8-5.6C4.8-12.4 7.5-16.1 13.1-16.1L15.6-16.1L15.6-17.7L13.3-17.7C8.6-17.7 6-15.7 5.5-11.6L4.8-11.6L4.8-17.7L2.9-17.7"/><path transform="translate(32.70 169.91) rotate(-106.68)" d="M10.7 0.4C14.6 0.4 17.6-1.4 19.1-4.4L17.8-6.3C16.9-3.3 14.4-1.1 10.7-1.1C6.2-1.1 3.2-4.2 3.2-8.9L3.2-9.5L3.9-9.5C4-8.9 4.4-8.6 5.1-8.6L19.9-8.6C20.2-14.4 16.5-18.2 10.7-18.2C5.1-18.2 1.3-14.4 1.3-8.9C1.3-3.2 5.1 0.4 10.7 0.4M3.3-10.1C3.7-14.1 6.6-16.6 10.7-16.6C14.6-16.6 17.8-14.3 18.1-10.1"/><path transform="translate(26.91 151.29) rotate(-95.96)" d="M2.9 0L4.8 0L4.8-6.4C4.8-12.7 7.5-16.5 11.8-16.5C15.1-16.5 17.1-14.4 17.1-10.9L17.1 0L18.9 0L18.9-11.2C18.9-15.5 16.4-18.1 12.3-18.1C8.6-18.1 6-16 5.5-12.5L4.8-12.5L4.8-17.7L2.9-17.7"/><path transform="translate(24.61 131.64) rotate(-84.92)" d="M10.5 0.3C14 0.3 16.8-1.7 17.5-4.6L18.2-4.6L18.2 0L20.1 0L20.1-27.3L18.2-27.3L18.2-13.3L17.5-13.3C16.8-16.1 14-18.2 10.5-18.2C5.1-18.2 1.3-14.3 1.3-8.9C1.3-3.5 5.1 0.3 10.5 0.3M10.7-1.2C6.4-1.2 3.3-4.4 3.3-8.9C3.3-13.4 6.4-16.6 10.7-16.6C15.1-16.6 18.2-13.4 18.2-8.9C18.2-4.4 15.1-1.2 10.7-1.2"/><path transform="translate(26.27 111.17) rotate(-74.19)" d="M10.3 0.4C15.1 0.4 18.4-1.9 18.4-5.2C18.4-9.8 13.4-9.8 10.4-10C7.2-10.3 4.2-10.4 4.2-13.1C4.2-15.3 6.4-16.7 9.9-16.7C13.8-16.7 16-14.7 16.5-12.2L18.1-13.6C17.2-16.2 14.3-18.2 9.9-18.2C5.5-18.2 2.3-16.2 2.3-13C2.3-8.8 7-8.7 10-8.5C13.1-8.3 16.5-8.1 16.5-5.1C16.5-2.7 14-1.1 10.4-1.1C5.9-1.1 3.7-3.7 3.1-6.7L1.6-5.2C2.5-2 5.4 0.4 10.3 0.4"/><path transform="translate(31.10 92.85) rotate(-63.03)" d="M0-8.5L23.5-8.5L23.5-10.1L0-10.1"/><path transform="translate(39.76 74.16) rotate(-50.01)" d="M7.4 0L9.2 0L14.1-12.5C14.5-13.4 14.7-14.3 14.7-15.3L14.7-16.1L15.3-16.1L15.3-15.3C15.3-14.3 15.5-13.4 15.9-12.5L20.7 0L22.4 0L29-17.7L27.2-17.7L22.4-5.1C22.1-4.2 21.9-3.3 21.9-2.3L21.9-1.6L21.2-1.6L21.2-2C21.2-3 21.1-4 20.7-4.9L15.8-17.7L14.2-17.7L9.3-4.9C8.9-4 8.7-3 8.7-2L8.8-1.6L8.1-1.6L8.1-2.3C8.1-3.3 7.9-4.2 7.5-5.1L2.8-17.7L0.8-17.7"/><path transform="translate(57.66 53.06) rotate(-37.30)" d="M10.7 0.4C14.6 0.4 17.6-1.4 19.1-4.4L17.8-6.3C16.9-3.3 14.4-1.1 10.7-1.1C6.2-1.1 3.2-4.2 3.2-8.9L3.2-9.5L3.9-9.5C4-8.9 4.4-8.6 5.1-8.6L19.9-8.6C20.2-14.4 16.5-18.2 10.7-18.2C5.1-18.2 1.3-14.4 1.3-8.9C1.3-3.2 5.1 0.4 10.7 0.4M3.3-10.1C3.7-14.1 6.6-16.6 10.7-16.6C14.6-16.6 17.8-14.3 18.1-10.1"/><path transform="translate(80.25 36.86) rotate(-22.29)" d="M10.7 0.4C14.9 0.4 18-1.8 19.3-5.3L17.9-7.1C17.3-3.7 14.7-1.2 10.7-1.2C6.2-1.2 3.2-4.3 3.2-8.9C3.2-13.5 6.2-16.6 10.7-16.6C14.7-16.6 17.3-14.2 17.9-10.7L19.3-12.5C18-16 14.9-18.2 10.7-18.2C5.1-18.2 1.3-14.6 1.3-8.9C1.3-3.2 5.1 0.4 10.7 0.4"/><path transform="translate(97.83 29.62) rotate(-12.77)" d="M2.9 0L4.8 0L4.8-5.6C4.8-12.4 7.5-16.1 13.1-16.1L15.6-16.1L15.6-17.7L13.3-17.7C8.6-17.7 6-15.7 5.5-11.6L4.8-11.6L4.8-17.7L2.9-17.7"/><path transform="translate(112.25 25.92) rotate(-3.32)" d="M10.7 0.4C14.6 0.4 17.6-1.4 19.1-4.4L17.8-6.3C16.9-3.3 14.4-1.1 10.7-1.1C6.2-1.1 3.2-4.2 3.2-8.9L3.2-9.5L3.9-9.5C4-8.9 4.4-8.6 5.1-8.6L19.9-8.6C20.2-14.4 16.5-18.2 10.7-18.2C5.1-18.2 1.3-14.4 1.3-8.9C1.3-3.2 5.1 0.4 10.7 0.4M3.3-10.1C3.7-14.1 6.6-16.6 10.7-16.6C14.6-16.6 17.8-14.3 18.1-10.1"/><path transform="translate(132.27 24.57) rotate(7.29)" d="M7.9 0.4C11.4 0.4 14.4-1.5 15-5.3L15.6-5.3L15.6 0L17.5 0L17.5-17.7L1.5-17.7L1.5-16.1L13.6-16.1L13.6-15.4L12.8-15.4C11.5-15.4 11.2-15.3 5.6-11.7C3-10.1 1.4-8.4 1.4-5.5C1.4-2.1 3.9 0.4 7.9 0.4M8.4-1.2C5.3-1.2 3.3-2.9 3.3-5.7C3.3-7.9 4.6-9.3 7.2-10.9L15.6-16.1L15.6-11.2C15.6-5 12.9-1.2 8.4-1.2"/><path transform="translate(151.45 27.02) rotate(16.69)" d="M12.3 0L15.7 0L15.7-1.6L12.5-1.6C9.3-1.6 7.7-3.3 7.7-6.6L7.7-14.2C7.7-14.7 7.4-15.3 6.7-15.4L6.6-15.4L6.6-16.1L15.7-16.1L15.7-17.7L7.7-17.7L7.7-24.8L5.9-23.6L5.9-17.7L0.5-17.7L0.5-16.1L5.8-16.1L5.8-6.4C5.8-2.3 8.1 0 12.3 0"/><path transform="translate(165.57 30.82) rotate(26.13)" d="M10.7 0.4C14.6 0.4 17.6-1.4 19.1-4.4L17.8-6.3C16.9-3.3 14.4-1.1 10.7-1.1C6.2-1.1 3.2-4.2 3.2-8.9L3.2-9.5L3.9-9.5C4-8.9 4.4-8.6 5.1-8.6L19.9-8.6C20.2-14.4 16.5-18.2 10.7-18.2C5.1-18.2 1.3-14.4 1.3-8.9C1.3-3.2 5.1 0.4 10.7 0.4M3.3-10.1C3.7-14.1 6.6-16.6 10.7-16.6C14.6-16.6 17.8-14.3 18.1-10.1"/><path transform="translate(190.08 43.96) rotate(40.01)" d="M12.3 0L15.7 0L15.7-1.6L12.5-1.6C9.3-1.6 7.7-3.3 7.7-6.6L7.7-14.2C7.7-14.7 7.4-15.3 6.7-15.4L6.6-15.4L6.6-16.1L15.7-16.1L15.7-17.7L7.7-17.7L7.7-24.8L5.9-23.6L5.9-17.7L0.5-17.7L0.5-16.1L5.8-16.1L5.8-6.4C5.8-2.3 8.1 0 12.3 0"/><path transform="translate(201.69 53.19) rotate(49.38)" d="M2.9 0L4.8 0L4.8-6.4C4.8-12.7 7.5-16.5 11.8-16.5C15.1-16.5 17.1-14.4 17.1-10.9L17.1 0L18.9 0L18.9-11.2C18.9-15.5 16.4-18.1 12.3-18.1C8.6-18.1 6-16 5.5-12.5L4.8-12.5L4.8-27.3L2.9-27.3"/><path transform="translate(214.70 68.04) rotate(60.07)" d="M10.7 0.4C14.6 0.4 17.6-1.4 19.1-4.4L17.8-6.3C16.9-3.3 14.4-1.1 10.7-1.1C6.2-1.1 3.2-4.2 3.2-8.9L3.2-9.5L3.9-9.5C4-8.9 4.4-8.6 5.1-8.6L19.9-8.6C20.2-14.4 16.5-18.2 10.7-18.2C5.1-18.2 1.3-14.4 1.3-8.9C1.3-3.2 5.1 0.4 10.7 0.4M3.3-10.1C3.7-14.1 6.6-16.6 10.7-16.6C14.6-16.6 17.8-14.3 18.1-10.1"/><path transform="translate(225.06 84.07) rotate(73.54)" d="M2.9 0L4.8 0L4.8-6.4C4.8-12.7 7.2-16.5 11-16.5C13.9-16.5 15.7-14.4 15.7-11L15.7 0L17.5 0L17.5-6.4C17.5-12.7 19.9-16.5 23.7-16.5C26.6-16.5 28.4-14.4 28.4-11L28.4 0L30.2 0L30.2-11.2C30.2-15.5 27.9-18.1 24.1-18.1C21-18.1 18.2-16 18.1-12.5L17.4-12.5C17-16 14.8-18.1 11.6-18.1C8.2-18.1 5.9-16 5.4-12.5L4.8-12.5L4.8-17.7L2.9-17.7"/></g></g>
  <clipPath id="j33-s-a"><rect x="-20" y="-100" width="540" height="62.4"/></clipPath><clipPath id="j33-s-b"><rect x="-20" y="-36.4" width="540" height="60"/></clipPath>
  <clipPath id="j33-f-a"><rect x="-20" y="-100" width="400" height="74.4"/></clipPath><clipPath id="j33-f-b"><rect x="-20" y="-24.4" width="400" height="50"/></clipPath>
</defs></svg>
<header class="bar">
  <nav aria-label="Sections">
    <a href="#about" style="--x:30;--y:30;--rx:var(--gutter)">About</a>
    <a href="#features" style="--x:30;--y:56;--rx:calc(var(--gutter) + 68px)">Features</a>
    <a href="#pricing" style="--x:30;--y:82;--rx:calc(var(--gutter) + 156px)">Pricing</a>
    <a class="home" href="#top" style="--x:180;--y:30;--rx:calc(var(--gutter) + 156px)">Home</a>
    <a class="contact" href="#contact" style="--x:180;--y:56;--rx:calc(var(--gutter) + 234px)">Contact</a>
    <a class="star" href="#top" aria-label="${brand}, back to top"><svg viewBox="0 0 70 70" fill="currentColor" aria-hidden="true"><use href="#j33-star"/></svg></a>
    <a class="cta" href="#pricing">Start a project</a>
    <span class="mark" aria-hidden="true"></span>
  </nav>
</header>

<main>
  <div class="hero" id="top">
    <section class="stage" id="stage" aria-labelledby="title">
      <div class="scene" id="scene">
        <div class="sill"></div><div class="ground"></div>
        <div class="pic" id="pic">
          <picture><source media="(max-width: 700px)" srcset="${media}/rings-m.webp"><img class="land" src="${media}/rings-1600.webp" data-width="1600" data-sharp="${media}/rings.webp" alt="A heap of soft, glossy red rings" width="1600" height="630"></picture>
          <picture><source media="(max-width: 700px)" srcset="${media}/start-m.webp"><img class="start" id="start" src="${media}/start.webp" alt="" width="1600" height="630" fetchpriority="high"></picture>
          <canvas id="film" aria-hidden="true"></canvas>
        </div>
        <svg class="sheet" viewBox="0 0 1600 129.68" preserveAspectRatio="none" aria-hidden="true"><path fill-rule="evenodd" d="M0 -60H1600V129.68H0ZM598.67 129.68V82.17H636.45V129.68ZM722.39 129.68L712.71 119.36L746.59 89.67C759.78 77.97 770.57 73.78 788.56 73.78L796.66 73.78L796.66 64.48L669.84 64.48L669.84 32.09L838.63 32.09L838.63 57.58L777.77 106.77C798.96 108.19 815.48 116.71 826.36 129.68ZM922.06 129.68L912.38 119.36L946.26 89.67C959.45 77.97 970.25 73.78 988.23 73.78L996.33 73.78L996.33 64.48L869.51 64.48L869.51 32.09L1038.3 32.09L1038.3 57.58L977.44 106.77C998.64 108.19 1015.16 116.71 1026.04 129.68ZM589.38 27.59C589.38 43.79 601.37 55.78 617.26 55.78C633.15 55.78 645.44 43.79 645.44 27.59C645.44 12 633.15 0 617.26 0C601.37 0 589.38 12 589.38 27.59Z"/></svg>
        <div class="ink" aria-hidden="true"><svg viewBox="0 0 481 178"><path id="j33-lower" d="M0 178L0 147.71L12.59 147.71C29.68 147.71 38.67 137.81 38.67 117.12L38.67 0L76.45 0L76.45 117.12C76.45 156.71 56.06 178 19.49 178L0 178ZM162.69 0L175.5 13.65C181.79 8.26 188.99 4.66 199.48 4.66C223.46 4.66 240.55 21.45 240.55 43.34C240.55 67.34 221.67 84.13 194.68 84.13C165.3 84.13 141.92 64.64 138.62 26.55L103.24 52.94C114.64 92.53 147.91 116.52 194.08 116.52C244.75 116.52 281.33 87.73 281.33 43.34C281.33 26.64 276.2 11.57 266.63 0L162.69 0ZM362.36 0L375.17 13.65C381.47 8.26 388.66 4.66 399.15 4.66C423.14 4.66 440.23 21.45 440.23 43.34C440.23 67.34 421.34 84.13 394.36 84.13C364.98 84.13 341.59 64.64 338.29 26.55L302.92 52.94C314.31 92.53 347.59 116.52 393.76 116.52C444.42 116.52 481 87.73 481 43.34C481 26.64 475.88 11.57 466.3 0L362.36 0Z"/></svg><canvas id="ink"></canvas></div>
        <svg class="plus" viewBox="0 0 403 420" fill="#fff" aria-hidden="true"><path d="M0.01 10.95h23.4v1.5h-23.4zM10.96 0.00h1.5v23.4h-1.5zM75.93 10.95h23.4v1.5h-23.4zM86.88 0.00h1.5v23.4h-1.5zM151.84 10.95h23.4v1.5h-23.4zM162.79 0.00h1.5v23.4h-1.5zM227.76 10.95h23.4v1.5h-23.4zM238.71 0.00h1.5v23.4h-1.5zM303.67 10.95h23.4v1.5h-23.4zM314.62 0.00h1.5v23.4h-1.5zM379.59 10.95h23.4v1.5h-23.4zM390.54 0.00h1.5v23.4h-1.5zM0.01 77.05h23.4v1.5h-23.4zM10.96 66.10h1.5v23.4h-1.5zM75.93 77.05h23.4v1.5h-23.4zM86.88 66.10h1.5v23.4h-1.5zM151.84 77.05h23.4v1.5h-23.4zM162.79 66.10h1.5v23.4h-1.5zM227.76 77.05h23.4v1.5h-23.4zM238.71 66.10h1.5v23.4h-1.5zM303.67 77.05h23.4v1.5h-23.4zM314.62 66.10h1.5v23.4h-1.5zM379.59 77.05h23.4v1.5h-23.4zM390.54 66.10h1.5v23.4h-1.5zM0.01 143.15h23.4v1.5h-23.4zM10.96 132.20h1.5v23.4h-1.5zM75.93 143.15h23.4v1.5h-23.4zM86.88 132.20h1.5v23.4h-1.5zM151.84 143.15h23.4v1.5h-23.4zM162.79 132.20h1.5v23.4h-1.5zM227.76 143.15h23.4v1.5h-23.4zM238.71 132.20h1.5v23.4h-1.5zM303.67 143.15h23.4v1.5h-23.4zM314.62 132.20h1.5v23.4h-1.5zM379.59 143.15h23.4v1.5h-23.4zM390.54 132.20h1.5v23.4h-1.5zM0.01 209.25h23.4v1.5h-23.4zM10.96 198.30h1.5v23.4h-1.5zM75.93 209.25h23.4v1.5h-23.4zM86.88 198.30h1.5v23.4h-1.5zM151.84 209.25h23.4v1.5h-23.4zM162.79 198.30h1.5v23.4h-1.5zM227.76 209.25h23.4v1.5h-23.4zM238.71 198.30h1.5v23.4h-1.5zM303.67 209.25h23.4v1.5h-23.4zM314.62 198.30h1.5v23.4h-1.5zM379.59 209.25h23.4v1.5h-23.4zM390.54 198.30h1.5v23.4h-1.5zM0.01 275.35h23.4v1.5h-23.4zM10.96 264.40h1.5v23.4h-1.5zM75.93 275.35h23.4v1.5h-23.4zM86.88 264.40h1.5v23.4h-1.5zM151.84 275.35h23.4v1.5h-23.4zM162.79 264.40h1.5v23.4h-1.5zM227.76 275.35h23.4v1.5h-23.4zM238.71 264.40h1.5v23.4h-1.5zM303.67 275.35h23.4v1.5h-23.4zM314.62 264.40h1.5v23.4h-1.5zM379.59 275.35h23.4v1.5h-23.4zM390.54 264.40h1.5v23.4h-1.5zM0.01 341.45h23.4v1.5h-23.4zM10.96 330.50h1.5v23.4h-1.5zM75.93 341.45h23.4v1.5h-23.4zM86.88 330.50h1.5v23.4h-1.5zM151.84 341.45h23.4v1.5h-23.4zM162.79 330.50h1.5v23.4h-1.5zM227.76 341.45h23.4v1.5h-23.4zM238.71 330.50h1.5v23.4h-1.5zM303.67 341.45h23.4v1.5h-23.4zM314.62 330.50h1.5v23.4h-1.5zM379.59 341.45h23.4v1.5h-23.4zM390.54 330.50h1.5v23.4h-1.5zM0.01 407.55h23.4v1.5h-23.4zM10.96 396.60h1.5v23.4h-1.5zM75.93 407.55h23.4v1.5h-23.4zM86.88 396.60h1.5v23.4h-1.5zM151.84 407.55h23.4v1.5h-23.4zM162.79 396.60h1.5v23.4h-1.5zM227.76 407.55h23.4v1.5h-23.4zM238.71 396.60h1.5v23.4h-1.5zM303.67 407.55h23.4v1.5h-23.4zM314.62 396.60h1.5v23.4h-1.5zM379.59 407.55h23.4v1.5h-23.4zM390.54 396.60h1.5v23.4h-1.5z"/></svg>
      </div>
      <h1 id="title" class="sr"><span data-slot="brand">${brand}</span>. Design that transforms the future.</h1>
      <svg class="abs say" viewBox="1240 30 330 230" aria-hidden="true"><g><path style="--i:0;transform-origin:1393.6px 0" d="M1397.3 70L1411.8 70C1423.1 70 1430.8 62.8 1430.8 52.5C1430.8 42.1 1423.1 35 1411.8 35L1397.3 35M1404 64.5L1404 40.4L1411.8 40.4C1419 40.4 1424 45.3 1424 52.5C1424 59.5 1419 64.5 1411.8 64.5"/><path style="--i:1;transform-origin:1433.0px 0" d="M1449.2 70.8C1455.1 70.8 1459.7 68.3 1462.1 63.8L1457.5 59.7C1456.4 63.6 1453.4 66.2 1449.1 66.2C1443.8 66.2 1440.5 62.5 1440.5 56.6L1440.5 55.5L1441.9 55.5C1442.1 57.7 1443.1 58.5 1445.5 58.5L1463.5 58.5C1464.2 48.6 1458.6 42.5 1449.2 42.5C1440.2 42.5 1434.5 48.1 1434.5 56.7C1434.5 65.3 1440.2 70.8 1449.2 70.8M1440.8 53.8C1441.6 49.6 1444.7 47.3 1449.2 47.3C1453.6 47.3 1456.9 49.6 1457.4 53.8"/><path style="--i:2;transform-origin:1464.6px 0" d="M1480.5 70.7C1488 70.7 1494.1 67.3 1494.1 61.5C1494.1 53.9 1485.1 53.8 1480.8 53.6C1476.4 53.4 1473.5 53.3 1473.5 50.8C1473.5 48.7 1475.8 47.3 1479.9 47.3C1484.2 47.3 1487.2 49.3 1488 52.3L1493.5 49C1491.7 45.3 1486.9 42.5 1480 42.5C1473.2 42.5 1467.4 45.6 1467.4 51.3C1467.4 58.3 1475.4 58.4 1479.9 58.6C1484.2 58.9 1487.8 59 1487.8 62C1487.8 64.3 1485 66 1480.7 66C1475.8 66 1472.3 63.6 1471.4 59.5L1466.2 63.3C1468.2 67.8 1472.9 70.7 1480.5 70.7"/><path style="--i:3;transform-origin:1495.5px 0" d="M1498.8 70L1505.1 70L1505.1 43.3L1498.8 43.3M1501.9 39C1504.6 39 1506.6 36.9 1506.6 34.3C1506.6 31.6 1504.6 29.6 1501.9 29.6C1499.3 29.6 1497.3 31.6 1497.3 34.3C1497.3 36.9 1499.3 39 1501.9 39"/><path style="--i:4;transform-origin:1507.8px 0" d="M1509.4 81L1536.7 81L1536.7 76L1515.8 76L1515.8 74.5L1516.6 74.5C1519.7 74.5 1521.5 73.8 1523.7 71.8L1530.8 65.5C1533.3 63.4 1535.1 60.8 1535.1 57.3C1535.1 53.6 1533.1 50 1528.3 49.7L1528.3 48.4L1537.6 48.4L1537.6 43.3L1523.2 43.3C1514.9 43.3 1509.2 48.6 1509.2 55.8C1509.2 62.4 1513.6 67.5 1520.4 67.9L1519.4 68.7L1509.4 76.8M1522.4 63.2C1518.2 63.2 1515.2 60.1 1515.2 55.8C1515.2 51.5 1518.2 48.5 1522.4 48.5C1526.5 48.5 1529.6 51.6 1529.6 55.8C1529.6 59.7 1527 63.2 1522.4 63.2"/><path style="--i:5;transform-origin:1538.0px 0" d="M1541.3 70L1547.6 70L1547.6 59.2C1547.6 51.8 1550.6 47.6 1555.3 47.6C1558.6 47.6 1560.9 49.8 1560.9 53.8L1560.9 70L1567.2 70L1567.2 52.6C1567.2 46.3 1563.8 42.7 1558.1 42.7C1553.2 42.7 1549.3 45.5 1548.9 50.6L1547.6 50.6L1547.6 43.3L1541.3 43.3"/></g><g><path style="--i:0;transform-origin:1457.3px 0" d="M1475.1 115L1481.9 115L1481.9 110L1476.8 110C1473.2 110 1471.3 108 1471.3 104.2L1471.3 98C1471.3 96.2 1470.4 95 1468.4 94.9L1467.5 94.9L1467.5 93.4L1481.9 93.4L1481.9 88.3L1471.3 88.3L1471.3 77.5L1465.3 80.8L1465.3 88.3L1457.8 88.3L1457.8 93.4L1465 93.4L1465 104.7C1465 111.4 1468.6 115 1475.1 115"/><path style="--i:1;transform-origin:1482.4px 0" d="M1485.7 115L1492 115L1492 104.2C1492 96.8 1495 92.7 1499.7 92.7C1503 92.7 1505.3 94.8 1505.3 98.8L1505.3 115L1511.6 115L1511.6 97.6C1511.6 91.3 1508.2 87.7 1502.5 87.7C1497.6 87.7 1493.7 90.5 1493.3 95.6L1492 95.6L1492 76L1485.7 76"/><path style="--i:2;transform-origin:1514.0px 0" d="M1524.8 115.7C1529.8 115.7 1533.7 112.9 1534.4 107.7L1535.7 107.7L1535.7 115L1542 115L1542 88.3L1516 88.3L1516 93.4L1531.7 93.4L1531.7 95L1528.1 95C1524.3 95 1523.3 95.2 1519.4 98.7C1517.5 100.3 1515.6 103 1515.6 106.7C1515.6 111.6 1519.2 115.7 1524.8 115.7M1527.9 110.8C1524.6 110.8 1522.4 108.8 1522.4 105.8C1522.4 103.5 1523.5 101.7 1526.5 99.6L1535.7 93.3L1535.7 99.3C1535.7 106.8 1532.5 110.8 1527.9 110.8"/><path style="--i:3;transform-origin:1544.4px 0" d="M1562.2 115L1569 115L1569 110L1563.8 110C1560.3 110 1558.4 108 1558.4 104.2L1558.4 98C1558.4 96.2 1557.5 95 1555.5 94.9L1554.6 94.9L1554.6 93.4L1569 93.4L1569 88.3L1558.4 88.3L1558.4 77.5L1552.4 80.8L1552.4 88.3L1544.9 88.3L1544.9 93.4L1552.1 93.4L1552.1 104.7C1552.1 111.4 1555.7 115 1562.2 115"/></g><g><path style="--i:0;transform-origin:1264.8px 0" d="M1282.6 160L1289.4 160L1289.4 154.9L1284.2 154.9C1280.7 154.9 1278.8 152.9 1278.8 149.2L1278.8 143C1278.8 141.2 1277.9 139.9 1275.9 139.9L1275 139.9L1275 138.4L1289.4 138.4L1289.4 133.3L1278.8 133.3L1278.8 122.5L1272.8 125.8L1272.8 133.3L1265.3 133.3L1265.3 138.4L1272.5 138.4L1272.5 149.7C1272.5 156.4 1276.1 160 1282.6 160"/><path style="--i:1;transform-origin:1289.9px 0" d="M1293.1 160L1299.5 160L1299.5 151.4C1299.5 143.2 1303 138.7 1310.6 138.7L1314.3 138.7L1314.3 133.1L1311 133.1C1305 133.1 1301.2 136.1 1300.8 142.6L1299.5 142.6L1299.5 133.3L1293.1 133.3"/><path style="--i:2;transform-origin:1314.7px 0" d="M1325.5 160.7C1330.5 160.7 1334.4 157.9 1335.1 152.7L1336.4 152.7L1336.4 160L1342.7 160L1342.7 133.3L1316.7 133.3L1316.7 138.4L1332.4 138.4L1332.4 139.9L1328.8 139.9C1325 139.9 1324 140.2 1320.1 143.7C1318.2 145.3 1316.3 148 1316.3 151.7C1316.3 156.6 1319.9 160.7 1325.5 160.7M1328.6 155.8C1325.3 155.8 1323.1 153.8 1323.1 150.8C1323.1 148.4 1324.2 146.7 1327.2 144.6L1336.4 138.3L1336.4 144.3C1336.4 151.8 1333.2 155.8 1328.6 155.8"/><path style="--i:3;transform-origin:1345.8px 0" d="M1349 160L1355.4 160L1355.4 149.2C1355.4 141.8 1358.4 137.7 1363 137.7C1366.3 137.7 1368.7 139.8 1368.7 143.8L1368.7 160L1375 160L1375 142.6C1375 136.3 1371.5 132.7 1365.8 132.7C1360.9 132.7 1357.1 135.5 1356.7 140.6L1355.4 140.6L1355.4 133.3L1349 133.3"/><path style="--i:4;transform-origin:1377.6px 0" d="M1393.4 160.7C1401 160.7 1407 157.3 1407 151.4C1407 143.9 1398.1 143.8 1393.7 143.6C1389.4 143.4 1386.4 143.3 1386.4 140.8C1386.4 138.7 1388.8 137.3 1392.9 137.3C1397.1 137.3 1400.2 139.3 1400.9 142.3L1406.5 139C1404.7 135.3 1399.8 132.6 1393 132.6C1386.2 132.6 1380.4 135.6 1380.4 141.3C1380.4 148.3 1388.4 148.4 1392.9 148.6C1397.2 148.8 1400.7 149 1400.7 152.1C1400.7 154.3 1398 155.9 1393.6 155.9C1388.8 155.9 1385.3 153.7 1384.3 149.6L1379.1 153.3C1381.1 157.8 1385.9 160.7 1393.4 160.7"/><path style="--i:5;transform-origin:1407.8px 0" d="M1415.4 130.8L1415.4 133.3L1408.2 133.3L1408.2 138.4L1415.4 138.4L1415.4 160L1421.7 160L1421.7 143C1421.7 141.2 1420.8 139.9 1418.8 139.9L1417.9 139.9L1417.9 138.4L1434.6 138.4L1434.6 133.3L1421.7 133.3L1421.7 130.9C1421.7 127.8 1423.4 126 1426.7 126L1434.6 126L1434.6 121L1425.3 121C1418.9 121 1415.4 124.6 1415.4 130.8"/><path style="--i:6;transform-origin:1433.7px 0" d="M1449.9 160.8C1458.6 160.8 1464.6 155 1464.6 146.6C1464.6 138.3 1458.6 132.6 1449.9 132.6C1441.2 132.6 1435.2 138.3 1435.2 146.6C1435.2 155 1441.2 160.8 1449.9 160.8M1449.9 155.7C1444.9 155.7 1441.4 151.9 1441.4 146.6C1441.4 141.3 1444.9 137.6 1449.9 137.6C1454.9 137.6 1458.4 141.3 1458.4 146.6C1458.4 151.9 1454.9 155.7 1449.9 155.7"/><path style="--i:7;transform-origin:1465.7px 0" d="M1469 160L1475.3 160L1475.3 151.4C1475.3 143.2 1478.8 138.7 1486.5 138.7L1490.2 138.7L1490.2 133.1L1486.8 133.1C1480.9 133.1 1477.1 136.1 1476.6 142.6L1475.3 142.6L1475.3 133.3L1469 133.3"/><path style="--i:8;transform-origin:1490.4px 0" d="M1493.6 160L1500 160L1500 148.9C1500 141.8 1502.6 137.7 1506.7 137.7C1509.6 137.7 1511.7 139.7 1511.7 143.6L1511.7 160L1518 160L1518 148.9C1518 141.8 1520.7 137.7 1524.7 137.7C1527.6 137.7 1529.7 139.7 1529.7 143.6L1529.7 160L1536 160L1536 142.6C1536 136.3 1532.8 132.7 1527.4 132.7C1523 132.7 1519.2 135.4 1519.1 140.6L1517.9 140.6C1517.2 135.6 1514.2 132.7 1509.7 132.7C1505.2 132.7 1501.6 135.4 1501.3 140.6L1500 140.6L1500 133.3L1493.6 133.3"/><path style="--i:9;transform-origin:1538.6px 0" d="M1554.5 160.7C1562 160.7 1568.1 157.3 1568.1 151.4C1568.1 143.9 1559.1 143.8 1554.8 143.6C1550.4 143.4 1547.5 143.3 1547.5 140.8C1547.5 138.7 1549.8 137.3 1553.9 137.3C1558.2 137.3 1561.2 139.3 1562 142.3L1567.5 139C1565.7 135.3 1560.9 132.6 1554 132.6C1547.2 132.6 1541.4 135.6 1541.4 141.3C1541.4 148.3 1549.4 148.4 1553.9 148.6C1558.2 148.8 1561.8 149 1561.8 152.1C1561.8 154.3 1559 155.9 1554.7 155.9C1549.8 155.9 1546.3 153.7 1545.4 149.6L1540.2 153.3C1542.2 157.8 1546.9 160.7 1554.5 160.7"/></g><g><path style="--i:0;transform-origin:1265.0px 0" d="M1282.8 206L1289.6 206L1289.6 200.9L1284.5 200.9C1280.9 200.9 1279 198.9 1279 195.2L1279 189C1279 187.2 1278.1 185.9 1276.1 185.9L1275.2 185.9L1275.2 184.4L1289.6 184.4L1289.6 179.3L1279 179.3L1279 168.5L1273 171.8L1273 179.3L1265.5 179.3L1265.5 184.4L1272.8 184.4L1272.8 195.7C1272.8 202.4 1276.3 206 1282.8 206"/><path style="--i:1;transform-origin:1290.1px 0" d="M1293.4 206L1299.7 206L1299.7 195.2C1299.7 187.8 1302.7 183.7 1307.4 183.7C1310.7 183.7 1313 185.8 1313 189.8L1313 206L1319.3 206L1319.3 188.6C1319.3 182.3 1315.9 178.7 1310.2 178.7C1305.3 178.7 1301.4 181.5 1301 186.6L1299.7 186.6L1299.7 167L1293.4 167"/><path style="--i:2;transform-origin:1322.1px 0" d="M1338.3 206.8C1344.2 206.8 1348.8 204.3 1351.2 199.8L1346.6 195.7C1345.5 199.7 1342.5 202.2 1338.2 202.2C1332.9 202.2 1329.6 198.6 1329.6 192.6L1329.6 191.4L1331 191.4C1331.2 193.7 1332.2 194.4 1334.6 194.4L1352.6 194.5C1353.3 184.6 1347.7 178.5 1338.3 178.5C1329.3 178.5 1323.6 184.2 1323.6 192.7C1323.6 201.3 1329.3 206.8 1338.3 206.8M1329.9 189.8C1330.7 185.7 1333.8 183.3 1338.3 183.3C1342.7 183.3 1346 185.7 1346.5 189.8"/></g><g><path style="--i:0;transform-origin:1399.8px 0" d="M1407.4 222.8L1407.4 225.3L1400.2 225.3L1400.2 230.4L1407.4 230.4L1407.4 252L1413.7 252L1413.7 235C1413.7 233.2 1412.7 231.9 1410.7 231.9L1409.8 231.9L1409.8 230.4L1426.6 230.4L1426.6 225.3L1413.7 225.3L1413.7 222.9C1413.7 219.8 1415.4 218.1 1418.6 218.1L1426.6 218.1L1426.6 213L1417.2 213C1410.9 213 1407.4 216.6 1407.4 222.8"/><path style="--i:1;transform-origin:1426.4px 0" d="M1438.3 252.7C1443.2 252.7 1447 249.8 1447.4 244.8L1448.8 244.8L1448.8 252L1455.1 252L1455.1 225.3L1448.8 225.3L1448.8 236.2C1448.8 243.5 1445.8 247.7 1441.1 247.7C1437.8 247.7 1435.5 245.6 1435.5 241.6L1435.5 225.3L1429.1 225.3L1429.1 242.8C1429.1 249.1 1432.6 252.7 1438.3 252.7"/><path style="--i:2;transform-origin:1457.4px 0" d="M1475.3 252L1482 252L1482 246.9L1476.9 246.9C1473.3 246.9 1471.5 244.9 1471.5 241.2L1471.5 235C1471.5 233.2 1470.5 231.9 1468.5 231.9L1467.6 231.9L1467.6 230.4L1482 230.4L1482 225.3L1471.5 225.3L1471.5 214.5L1465.4 217.8L1465.4 225.3L1458 225.3L1458 230.4L1465.2 230.4L1465.2 241.7C1465.2 248.4 1468.8 252 1475.3 252"/><path style="--i:3;transform-origin:1482.6px 0" d="M1494.5 252.7C1499.4 252.7 1503.3 249.8 1503.7 244.8L1505 244.8L1505 252L1511.3 252L1511.3 225.3L1505 225.3L1505 236.2C1505 243.5 1502 247.7 1497.3 247.7C1494 247.7 1491.7 245.6 1491.7 241.6L1491.7 225.3L1485.4 225.3L1485.4 242.8C1485.4 249.1 1488.8 252.7 1494.5 252.7"/><path style="--i:4;transform-origin:1514.4px 0" d="M1517.6 252L1524 252L1524 243.4C1524 235.2 1527.5 230.7 1535.1 230.7L1538.8 230.7L1538.8 225.1L1535.5 225.1C1529.5 225.1 1525.7 228.1 1525.3 234.6L1524 234.6L1524 225.3L1517.6 225.3"/><path style="--i:5;transform-origin:1538.0px 0" d="M1554.2 252.8C1560.2 252.8 1564.8 250.3 1567.2 245.8L1562.5 241.7C1561.5 245.7 1558.5 248.2 1554.2 248.2C1548.8 248.2 1545.5 244.6 1545.5 238.6L1545.6 237.4L1547 237.4C1547.1 239.7 1548.1 240.4 1550.5 240.4L1568.5 240.5C1569.3 230.6 1563.7 224.5 1554.2 224.5C1545.3 224.5 1539.5 230.2 1539.5 238.7C1539.5 247.3 1545.3 252.8 1554.2 252.8M1545.8 235.8C1546.7 231.7 1549.7 229.3 1554.2 229.3C1558.7 229.3 1562 231.7 1562.5 235.8"/></g></svg>
      <p class="sr">We don’t follow trends. We create them.</p>
      <div class="abs circ" aria-hidden="true"><div class="up"><svg viewBox="-135 -135 270 270"><use href="#j33-ringtext"/></svg></div><div class="down"><svg viewBox="-135 -135 270 270"><use href="#j33-ringtext"/></svg></div></div>
      <svg class="abs star" viewBox="0 0 70 70" fill="currentColor" aria-hidden="true"><use href="#j33-star"/></svg>
      <a class="abs btn go" id="go" href="#pricing"><span class="swap"><span class="a">Let it in</span> <span class="b">Start a project</span></span><svg viewBox="0 0 12 14" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M6 0v12M1 7.4 6 12.4 11 7.4"/></svg></a>
    </section>
  </div>

  <div class="about-track">
    <section class="about" id="about" aria-labelledby="about-title">
      <div class="words">
        <h2 id="about-title"><span class="sr">We don’t follow</span></h2>
        <svg class="w dont" viewBox="0 -80 489.6 82" aria-hidden="true"><g class="sa"><g clip-path="url(#j33-s-a)"><use href="#j33-w-dont"/></g></g><g class="sb"><g clip-path="url(#j33-s-b)"><use href="#j33-w-dont"/></g></g></svg>
        <svg class="w we" viewBox="0 -80 294.4 82" aria-hidden="true"><g class="sa"><g clip-path="url(#j33-s-a)"><use href="#j33-w-we"/></g></g><g class="sb"><g clip-path="url(#j33-s-b)"><use href="#j33-w-we"/></g></g></svg>
        <svg class="w do" viewBox="0 -80 294.4 82" aria-hidden="true"><g class="sa"><g clip-path="url(#j33-s-a)"><use href="#j33-w-do"/></g></g><g class="sb"><g clip-path="url(#j33-s-b)"><use href="#j33-w-do"/></g></g></svg>
        <img class="loop" src="${media}/ring.webp" alt="" width="740" height="650" fetchpriority="low">
        <svg class="w follow" viewBox="0 -80 340 82" aria-hidden="true"><g class="sa"><g clip-path="url(#j33-f-a)"><use href="#j33-w-follow"/></g></g><g class="sb"><g clip-path="url(#j33-f-b)"><use href="#j33-w-follow"/></g></g></svg>
        <p class="note">A trend is made for everyone, so it belongs to no one. We begin with one colour, one shape and one idea that is yours. Then we let it run through everything you make.</p>
      </div>
    </section>
  </div>

  <div class="inside">
    <section class="features" id="features" aria-labelledby="features-title">
      <article class="ch c1">
        <div class="heap back" aria-hidden="true"><img src="${media}/heap.webp" alt="" width="3200" height="1840" fetchpriority="low"></div>
        <div class="heap front" aria-hidden="true"><img src="${media}/heap.webp" alt="" width="3200" height="1840" fetchpriority="low"></div>
        <div class="txt">
          <h2 id="features-title" class="lines widen"><span class="sr">Where the colour goes</span><svg class="big" style="--w:337.4" viewBox="1.7 -72 337.4 76" aria-hidden="true"><path d="M22.7 0L38.9 0L50.5-38C52.2-43.8 52.8-47.8 52.8-53.7L52.8-59.2L56.1-59.2L56.1-53.7C56.1-47.7 56.7-43.7 58.4-38L69.8 0L85.4 0L106.4-70L93.2-70L81.1-29.6C79.4-23.8 78.8-19.7 78.8-13.8L78.8-10.9L75.5-10.9L75.5-13.7C75.5-19.7 74.9-23.8 73.3-29.4L61.5-70L47.5-70L35.6-29.4C33.8-23.6 33.3-19.6 33.3-13.7L33.3-10.9L30-10.9L30-13.8C30-19.9 29.4-23.9 27.7-29.6L15.6-70L1.7-70M113.3 0L126 0L126-21.6C126-36.3 132-44.7 141.3-44.7C147.9-44.7 152.6-40.4 152.6-32.4L152.6 0L165.2 0L165.2-34.8C165.2-47.5 158.3-54.6 146.9-54.6C137.1-54.6 129.4-49 128.6-38.8L126-38.8L126-78L113.3-78M202.1 1.5C214 1.5 223.2-3.5 228-12.4L218.7-20.6C216.6-12.7 210.6-7.7 202-7.7C191.3-7.7 184.7-14.9 184.7-26.8L184.8-29.1L187.6-29.1C187.9-24.6 189.9-23.1 194.7-23.1L230.7-23C232.2-42.8 221-55 202.1-55C184.2-55 172.7-43.7 172.7-26.6C172.7-9.3 184.2 1.5 202.1 1.5M185.3-32.3C187-40.7 193.1-45.5 202.1-45.5C211-45.5 217.6-40.7 218.6-32.3M238.2 0L250.9 0L250.9-17.1C250.9-33.6 257.9-42.7 273.2-42.7L280.6-42.7L280.6-53.8L273.9-53.8C262-53.8 254.4-47.9 253.5-34.9L250.9-34.9L250.9-53.3L238.2-53.3M310.4 1.5C322.3 1.5 331.5-3.5 336.3-12.4L327-20.6C324.9-12.7 318.9-7.7 310.3-7.7C299.6-7.7 293-14.9 293-26.8L293.1-29.1L295.9-29.1C296.2-24.6 298.2-23.1 303-23.1L339-23C340.5-42.8 329.3-55 310.4-55C292.5-55 281-43.7 281-26.6C281-9.3 292.5 1.5 310.4 1.5M293.6-32.3C295.3-40.7 301.4-45.5 310.4-45.5C319.3-45.5 325.9-40.7 326.9-32.3"/></svg><svg class="big" style="--w:521.3" viewBox="1.1 -72 521.3 76" aria-hidden="true"><path d="M35.7 0L49.2 0L49.2-10.1L38.9-10.1C31.8-10.1 28.1-14.1 28.1-21.7L28.1-34C28.1-37.6 26.2-40.1 22.2-40.2L20.4-40.2L20.4-43.2L49.2-43.2L49.2-53.3L28.1-53.3L28.1-75L16-68.5L16-53.3L1.1-53.3L1.1-43.2L15.5-43.2L15.5-20.6C15.5-7.2 22.7 0 35.7 0M55.7 0L68.4 0L68.4-21.6C68.4-36.3 74.4-44.7 83.7-44.7C90.3-44.7 95-40.4 95-32.4L95 0L107.6 0L107.6-34.8C107.6-47.5 100.7-54.6 89.3-54.6C79.5-54.6 71.8-49 71-38.8L68.4-38.8L68.4-78L55.7-78M144.5 1.5C156.4 1.5 165.6-3.5 170.4-12.4L161.1-20.6C159-12.7 153-7.7 144.4-7.7C133.7-7.7 127.1-14.9 127.1-26.8L127.2-29.1L130-29.1C130.3-24.6 132.3-23.1 137.1-23.1L173.1-23C174.6-42.8 163.4-55 144.5-55C126.6-55 115.1-43.7 115.1-26.6C115.1-9.3 126.6 1.5 144.5 1.5M127.7-32.3C129.4-40.7 135.5-45.5 144.5-45.5C153.4-45.5 160-40.7 161-32.3M232.4 1.4C245.2 1.4 254.9-4.7 259.2-15.1L249-23.4C247.4-14.2 241.6-8.7 232.6-8.7C222.4-8.7 215.6-15.9 215.6-26.8C215.6-37.7 222.4-44.9 232.6-44.9C241.6-44.9 247.4-39.4 249-30.2L259.2-38.4C254.9-48.9 245.2-55 232.4-55C214.9-55 203.2-44 203.2-26.8C203.2-9.5 214.9 1.4 232.4 1.4M292.8 1.5C310.3 1.5 322.3-10 322.3-26.8C322.3-43.4 310.3-54.9 292.8-54.9C275.4-54.9 263.4-43.4 263.4-26.8C263.4-10 275.4 1.5 292.8 1.5M292.8-8.6C282.8-8.6 275.8-16.1 275.8-26.8C275.8-37.4 282.8-44.8 292.8-44.8C302.8-44.8 309.9-37.4 309.9-26.8C309.9-16.1 302.8-8.6 292.8-8.6M330 0L342.7 0L342.7-78L330-78M379.9 1.5C397.4 1.5 409.4-10 409.4-26.8C409.4-43.4 397.4-54.9 379.9-54.9C362.5-54.9 350.5-43.4 350.5-26.8C350.5-10 362.5 1.5 379.9 1.5M379.9-8.6C369.9-8.6 362.9-16.1 362.9-26.8C362.9-37.4 369.9-44.8 379.9-44.8C389.9-44.8 397-37.4 397-26.8C397-16.1 389.9-8.6 379.9-8.6M434.8 1.3C444.6 1.3 452.3-4.3 453.1-14.5L455.8-14.5L455.8 0L468.4 0L468.4-53.3L455.8-53.3L455.8-31.7C455.8-17 449.8-8.6 440.4-8.6C433.8-8.6 429.2-12.9 429.2-20.9L429.2-53.3L416.5-53.3L416.5-18.5C416.5-5.8 423.4 1.3 434.8 1.3M480 0L492.7 0L492.7-17.1C492.7-33.6 499.7-42.7 515-42.7L522.4-42.7L522.4-53.8L515.7-53.8C503.8-53.8 496.2-47.9 495.3-34.9L492.7-34.9L492.7-53.3L480-53.3"/></svg><svg class="big" style="--w:241.2" viewBox="2.9 -72 241.2 76" aria-hidden="true"><path d="M3.2 22L57.9 22L57.9 11.9L16 11.9L16 8.9L17.7 8.9C23.8 8.9 27.4 7.5 31.8 3.6L46.1-9C51-13.3 54.7-18.4 54.7-25.5C54.7-32.8 50.6-40 41-40.6L41-43.2L59.7-43.2L59.7-53.3L30.8-53.3C14.2-53.3 2.9-42.8 2.9-28.4C2.9-15.3 11.7-5.1 25.3-4.2L23.2-2.6L3.2 13.5M29.3-13.6C20.9-13.6 14.8-19.8 14.8-28.4C14.8-36.9 20.9-43.1 29.3-43.1C37.5-43.1 43.7-36.7 43.7-28.4C43.7-20.6 38.4-13.6 29.3-13.6M91.5 1.5C109 1.5 121-10 121-26.8C121-43.4 109-54.9 91.5-54.9C74.1-54.9 62.1-43.4 62.1-26.8C62.1-10 74.1 1.5 91.5 1.5M91.5-8.6C81.5-8.6 74.5-16.1 74.5-26.8C74.5-37.4 81.5-44.8 91.5-44.8C101.5-44.8 108.6-37.4 108.6-26.8C108.6-16.1 101.5-8.6 91.5-8.6M155.3 1.5C167.2 1.5 176.4-3.5 181.2-12.4L171.9-20.6C169.8-12.7 163.8-7.7 155.2-7.7C144.5-7.7 137.9-14.9 137.9-26.8L138-29.1L140.8-29.1C141.1-24.6 143.1-23.1 147.9-23.1L183.9-23C185.4-42.8 174.2-55 155.3-55C137.4-55 125.9-43.7 125.9-26.6C125.9-9.3 137.4 1.5 155.3 1.5M138.5-32.3C140.2-40.7 146.3-45.5 155.3-45.5C164.2-45.5 170.8-40.7 171.8-32.3M216.9 1.4C232 1.4 244.1-5.5 244.1-17.1C244.1-32.2 226.2-32.5 217.5-32.8C208.8-33.2 202.9-33.4 202.9-38.4C202.9-42.6 207.6-45.3 215.8-45.3C224.3-45.3 230.4-41.5 231.9-35.5L243-42C239.4-49.5 229.7-54.9 216-54.9C202.4-54.9 190.8-48.8 190.8-37.4C190.8-23.4 206.8-23.2 215.8-22.8C224.4-22.3 231.5-22 231.5-15.9C231.5-11.5 226-8.1 217.3-8.1C207.6-8.1 200.6-12.7 198.7-20.9L188.3-13.4C192.3-4.4 201.8 1.4 216.9 1.4"/></svg></h2>
          <div class="after"><h3>Marks</h3><p>A name, a logo and one colour nobody else would dare to use. We draw it, test it at the size of a button, and hand it over with the rules.</p></div>
        </div>
      </article>
      <article class="ch c2">
        <p class="lead after">Sites that open with one strong picture and get to the point by the second screen.</p>
        <div class="hoop toss"><div class="back" aria-hidden="true"><img src="${media}/hoop.webp" alt="" width="1600" height="760" fetchpriority="low"></div>
          <h3><span class="sr">Pages</span><svg viewBox="4.6 -78 327 101" aria-hidden="true"><path d="M4.6 0L27.6 0L27.6-21.7L47.4-21.7C65.1-21.7 75-30.6 75-46.5C75-61.5 65.1-70 47.4-70L4.6-70M27.6-39.4L27.6-52.3L44-52.3C49.6-52.3 52.2-49.9 52.2-46C52.2-42.1 49.5-39.4 44-39.4M94.8 1.5C104.9 1.5 112-4.1 112.8-14.2L116.4-14.2L116.4 0.1L138 0.1L138-56.6L78.2-56.6L78.2-39.8L105.6-39.8L105.6-35.6L95.4-35.6C89.8-35.6 86.8-35.8 81.2-27.7C80-26 77.1-21.9 77.1-15.6C77.1-5.6 84.4 1.5 94.8 1.5M106.7-14.7C103-14.7 100-17 100-21.2C100-23.5 100.6-26.6 104.9-30.3L116.4-40.2L116.4-30.3C116.4-18.9 111.8-14.7 106.7-14.7M141.7 22L202.5 22L202.5 5.2L163.8 5.2L163.8 0.8L167.2 0.8C177 0.8 182-1.3 188.8-8L191.2-10.3C193.3-12.4 198.4-16.1 198.4-23.9C198.4-31 193.7-36 184.6-36L184.6-39.8L202.5-39.8L202.5-56.6L172.7-56.6C153.5-56.6 141-45.3 141-29.7C141-17.8 147.8-7.7 159.5-4.8C157.8-3.8 156-2.6 154.1-1.1L141.7 8.3M170.7-19.6C165.1-19.6 161-23.8 161-29.7C161-35.4 165.1-39.6 170.7-39.6C176.3-39.6 180.3-35.4 180.3-29.7C180.3-23.8 176.3-19.6 170.7-19.6M235.6 1.9C248.6 1.9 258.5-2.9 263.8-12L248.4-23.2L267.1-23.1C269.6-44.9 257.7-58.6 235.7-58.6C215.5-58.6 203.1-46.9 203.1-27.9C203.1-9.5 215.5 1.9 235.6 1.9M223.2-28.4L223.2-29.3L226.7-29.3C227.5-24.7 230.1-23.3 236.1-23.3L247.8-23.2C246-16.6 241.8-13.1 235.5-13.1C227.4-13.1 223.2-18.3 223.2-28.4M223.9-34.4C225.4-40.2 229.4-43.1 235.6-43.1C242.6-43.1 246.5-39.8 247-34.4M299.4 1.8C316.4 1.8 331.2-5.9 331.2-19.5C331.2-37 310.5-37.4 300.4-37.4C292-37.4 288.7-37.5 288.7-40.1C288.7-42.3 291.6-43.9 298.3-43.9C304.4-43.9 310.3-41.9 312.3-37.7L330-46.5C325.3-53.3 313.8-58.6 298.8-58.6C284.1-58.6 269.4-52.2 269.4-38.3C269.4-22 287.6-21.6 297.9-21.6C306.6-21.6 311.2-21.3 311.2-17.7C311.2-15.2 307.3-13.1 300-13.1C293.2-13.1 285.2-15.1 283.2-22.2L266.6-11.3C272.1-3.3 282.9 1.8 299.4 1.8"/></svg></h3>
          <div class="front" aria-hidden="true"><img src="${media}/hoop.webp" alt="" width="1600" height="760" fetchpriority="low"></div></div>
        <p class="more after">The people who design the page also build it, so what you approve is what goes live.</p>
      </article>
      <article class="ch c3">
        <div class="reel"><div class="pane" aria-hidden="true"><img src="${media}/rings-1600.webp" alt="" loading="lazy"><canvas id="film2"></canvas></div>
          <h3><span class="sr">Motion</span><svg viewBox="0 -88 440 110" aria-hidden="true"><defs><path id="j33-mo" transform="translate(25.4)" d="M4.6 0L26.1 0L26.1-52L30.8-52L30.8-42.3C30.8-32.5 31.9-26.9 35.5-18L42.6 0L63.2 0L70.2-17.9C73.8-27.1 74.8-32.7 74.8-42.3L74.8-52L79.5-52L79.5 0L100.9 0L100.9-70L70.3-70L60.1-44C56.5-34.8 55.5-29.2 55.5-19.6L55.5-17.8L51.1-17.8L51.1-19.8C51.1-29.6 50.1-35.3 46.7-44.3L37.3-70L4.6-70M138.1 1.9C157.7 1.9 170.7-10.2 170.7-28.4C170.7-46.5 157.7-58.6 138.1-58.6C118.5-58.6 105.4-46.5 105.4-28.4C105.4-10.2 118.5 1.9 138.1 1.9M138.1-15C131-15 126.3-20.4 126.3-28.4C126.3-36.4 131-41.7 138.1-41.7C145.1-41.7 149.8-36.4 149.8-28.4C149.8-20.4 145.1-15 138.1-15M204.8 0L222.8 0L222.8-16.8L211.3-16.8C206.4-16.8 203.9-19.7 203.9-25.1L203.9-26C203.9-32.4 200.6-35.6 194.1-35.6L190.7-35.6L190.7-39.8L222.8-39.8L222.8-56.6L203.9-56.6L203.9-80L183.4-70L183.4-56.6L169.1-56.6L169.1-39.8L182.4-39.8L182.4-23.3C182.4-8.2 190.3 0 204.8 0M226 0L247.6 0L247.6-56.6L226-56.6M236.8-60.4C244.7-60.4 250.4-66.1 250.4-73.9C250.4-81.5 244.7-87.2 236.8-87.2C228.9-87.2 223.2-81.5 223.2-73.9C223.2-66.1 228.9-60.4 236.8-60.4M284.1 1.9C303.7 1.9 316.7-10.2 316.7-28.4C316.7-46.5 303.7-58.6 284.1-58.6C264.5-58.6 251.4-46.5 251.4-28.4C251.4-10.2 264.5 1.9 284.1 1.9M284.1-15C277-15 272.3-20.4 272.3-28.4C272.3-36.4 277-41.7 284.1-41.7C291.1-41.7 295.8-36.4 295.8-28.4C295.8-20.4 291.1-15 284.1-15M320.5 0L342.1 0L342.1-25.5C342.1-36.4 346.1-41.7 351.6-41.7C355.1-41.7 358.4-39.5 358.4-33.8L358.4 0L380 0L380-38.3C380-51.4 373.5-58.1 362.5-58.1C353.6-58.1 345.7-53.2 345.7-42.8L342.1-42.8L342.1-56.7L320.5-56.7"/><clipPath id="j33-m-a"><rect x="0" y="-100" width="440" height="66"/></clipPath><mask id="j33-m-b" maskUnits="userSpaceOnUse" x="-5" y="-34" width="450" height="61"><rect x="-5" y="-34" width="450" height="99" fill="#fff"/><use href="#j33-mo" fill="#000"/></mask></defs><use href="#j33-mo" clip-path="url(#j33-m-a)"/><rect x="-5" y="-34" width="450" height="61" mask="url(#j33-m-b)"/></svg></h3></div>
        <div class="txt"><p class="after">Everything we make can move, and it moves for a reason. Keep scrolling: the heap above rolls at the speed of your hand.</p></div>
      </article>
    </section>
  </div>

  <section class="pricing" id="pricing" aria-labelledby="pricing-title">
    <h2 id="pricing-title" class="lines widen"><span class="sr">How deep do you want it?</span><svg class="big" style="--w:503.2" viewBox="7.4 -72 503.2 76" aria-hidden="true"><path d="M7.4 0L20.9 0L20.9-30.3L59.3-30.3L59.3 0L72.8 0L72.8-70L59.3-70L59.3-41.1L20.9-41.1L20.9-70L7.4-70M110.7 1.5C128.2 1.5 140.2-10 140.2-26.8C140.2-43.4 128.2-54.9 110.7-54.9C93.3-54.9 81.3-43.4 81.3-26.8C81.3-10 93.3 1.5 110.7 1.5M110.7-8.6C100.7-8.6 93.7-16.1 93.7-26.8C93.7-37.4 100.7-44.8 110.7-44.8C120.7-44.8 127.8-37.4 127.8-26.8C127.8-16.1 120.7-8.6 110.7-8.6M158.3 0L173.7 0L181.5-23.9C183.4-29.7 184.1-33.7 184-39.6L184-43.3L186.9-43.3L186.9-39.6C186.9-33.6 187.6-29.6 189.4-23.9L197.1 0L212 0L228.8-53.3L216.6-53.3L208.1-27.1C206.2-21.4 205.6-17.3 205.6-11.4L205.6-10L202.6-10L202.6-11.1C202.6-17.1 202-21.1 200.3-26.8L192.2-53.3L179-53.3L170.7-26.8C168.9-21 168.3-17 168.3-11.1L168.3-10L165.3-10L165.3-11.4C165.3-17.5 164.7-21.5 162.9-27.1L154.4-53.3L141.5-53.3M281.8 1.2C292.3 1.2 298.8-5 300.4-13.3L303-13.3L303 0L315.6 0L315.6-78L303-78L303-40.3L300.4-40.3C298.8-48.5 292.2-54.8 281.8-54.8C267.2-54.8 257.1-43.3 257.1-26.9C257.1-10.3 267.2 1.2 281.8 1.2M286.4-8.7C276.6-8.7 269.9-16 269.9-26.8C269.9-37.6 276.6-44.9 286.4-44.9C296.2-44.9 303-37.6 303-26.8C303-16 296.2-8.7 286.4-8.7M352.9 1.5C364.8 1.5 374-3.5 378.8-12.4L369.5-20.6C367.4-12.7 361.4-7.7 352.8-7.7C342.1-7.7 335.5-14.9 335.5-26.8L335.6-29.1L338.4-29.1C338.7-24.6 340.7-23.1 345.5-23.1L381.5-23C383-42.8 371.8-55 352.9-55C335-55 323.5-43.7 323.5-26.6C323.5-9.3 335 1.5 352.9 1.5M336.1-32.3C337.8-40.7 343.9-45.5 352.9-45.5C361.8-45.5 368.4-40.7 369.4-32.3M416 1.5C427.9 1.5 437.1-3.5 441.9-12.4L432.6-20.6C430.5-12.7 424.5-7.7 415.9-7.7C405.2-7.7 398.6-14.9 398.6-26.8L398.7-29.1L401.5-29.1C401.8-24.6 403.8-23.1 408.6-23.1L444.6-23C446.1-42.8 434.9-55 416-55C398.1-55 386.6-43.7 386.6-26.6C386.6-9.3 398.1 1.5 416 1.5M399.2-32.3C400.9-40.7 407-45.5 416-45.5C424.9-45.5 431.5-40.7 432.5-32.3M452.1 22L464.8 22L464.8-13.3L467.4-13.3C468.9-5 475.5 1.3 485.9 1.3C500.5 1.3 510.6-10.2 510.6-26.8C510.6-43.3 500.5-54.8 486-54.8C475.5-54.8 468.9-48.5 467.4-40.3L464.8-40.3L464.8-53.3L452.1-53.3M481.3-8.6C471.5-8.6 464.8-15.9 464.8-26.7C464.8-37.6 471.5-44.9 481.3-44.9C491.1-44.9 497.9-37.6 497.9-26.7C497.9-15.9 491.1-8.6 481.3-8.6"/></svg><svg class="big" style="--w:621.2" viewBox="3 -72 621.2 76" aria-hidden="true"><path d="M27.7 1.2C38.2 1.2 44.7-5 46.3-13.3L48.9-13.3L48.9 0L61.5 0L61.5-78L48.9-78L48.9-40.3L46.3-40.3C44.7-48.5 38.1-54.8 27.7-54.8C13.1-54.8 3-43.3 3-26.9C3-10.3 13.1 1.2 27.7 1.2M32.3-8.7C22.5-8.7 15.8-16 15.8-26.8C15.8-37.6 22.5-44.9 32.3-44.9C42.1-44.9 48.9-37.6 48.9-26.8C48.9-16 42.1-8.7 32.3-8.7M98.7 1.5C116.2 1.5 128.2-10 128.2-26.8C128.2-43.4 116.2-54.9 98.7-54.9C81.3-54.9 69.3-43.4 69.3-26.8C69.3-10 81.3 1.5 98.7 1.5M98.7-8.6C88.7-8.6 81.7-16.1 81.7-26.8C81.7-37.4 88.7-44.8 98.7-44.8C108.7-44.8 115.8-37.4 115.8-26.8C115.8-16.1 108.7-8.6 98.7-8.6M162.9 22L174.1 22C184.5 22 192.8 17 192.8 2.7L192.8-0.8L216.4-53.3L202.5-53.3L191.4-28.1C189-22.5 188.2-18.6 188.2-12.7L188.2-10.6L184.9-10.6L184.9-12.7C184.9-18.7 184.1-22.7 181.7-28.1L170.5-53.3L156.6-53.3L180.2-0.7L180.2 2.7C180.2 8.9 177 11.9 171.4 11.9L162.9 11.9M245.5 1.5C263 1.5 275-10 275-26.8C275-43.4 263-54.9 245.5-54.9C228.1-54.9 216.1-43.4 216.1-26.8C216.1-10 228.1 1.5 245.5 1.5M245.5-8.6C235.5-8.6 228.5-16.1 228.5-26.8C228.5-37.4 235.5-44.8 245.5-44.8C255.5-44.8 262.6-37.4 262.6-26.8C262.6-16.1 255.5-8.6 245.5-8.6M300.4 1.3C310.2 1.3 317.9-4.3 318.7-14.5L321.4-14.5L321.4 0L334 0L334-53.3L321.4-53.3L321.4-31.7C321.4-17 315.4-8.6 306-8.6C299.4-8.6 294.8-12.9 294.8-20.9L294.8-53.3L282.1-53.3L282.1-18.5C282.1-5.8 289 1.3 300.4 1.3M382.7 0L398.1 0L405.9-23.9C407.8-29.7 408.5-33.7 408.4-39.6L408.4-43.3L411.3-43.3L411.3-39.6C411.3-33.6 412-29.6 413.8-23.9L421.5 0L436.4 0L453.2-53.3L441-53.3L432.5-27.1C430.6-21.4 430-17.3 430-11.4L430-10L427-10L427-11.1C427-17.1 426.4-21.1 424.7-26.8L416.6-53.3L403.4-53.3L395.1-26.8C393.3-21 392.7-17 392.7-11.1L392.7-10L389.7-10L389.7-11.4C389.7-17.5 389.1-21.5 387.3-27.1L378.8-53.3L365.9-53.3M475 1.3C485.1 1.3 492.9-4.2 494.2-14.7L496.8-14.7L496.8 0L509.5 0L509.5-53.3L457.4-53.3L457.4-43.2L488.8-43.2L488.8-40.1L481.7-40.1C474-40.1 472.1-39.7 464.2-32.7C460.4-29.3 456.7-24 456.7-16.6C456.7-6.8 463.9 1.3 475 1.3M481.2-8.5C474.7-8.5 470.2-12.3 470.2-18.5C470.2-23.1 472.4-26.6 478.5-30.8L496.8-43.4L496.8-31.3C496.8-16.4 490.5-8.5 481.2-8.5M521.1 0L533.8 0L533.8-21.6C533.8-36.3 539.8-44.7 549.1-44.7C555.7-44.7 560.4-40.4 560.4-32.4L560.4 0L573 0L573-34.8C573-47.5 566.1-54.6 554.7-54.6C544.9-54.6 537.2-49 536.4-38.8L533.8-38.8L533.8-53.3L521.1-53.3M610.7 0L624.2 0L624.2-10.1L613.9-10.1C606.8-10.1 603.1-14.1 603.1-21.7L603.1-34C603.1-37.6 601.2-40.1 597.2-40.2L595.4-40.2L595.4-43.2L624.2-43.2L624.2-53.3L603.1-53.3L603.1-75L591-68.5L591-53.3L576.1-53.3L576.1-43.2L590.5-43.2L590.5-20.6C590.5-7.2 597.7 0 610.7 0"/></svg><svg class="big" style="--w:120.6" viewBox="3.5 -72 120.6 76" aria-hidden="true"><path d="M6.5 0L19.2 0L19.2-53.3L6.5-53.3M12.8-62.1C18.1-62.1 22.2-66.1 22.2-71.5C22.2-76.7 18.1-80.7 12.8-80.7C7.5-80.7 3.5-76.7 3.5-71.5C3.5-66.1 7.5-62.1 12.8-62.1M58.6 0L72.1 0L72.1-10.1L61.8-10.1C54.7-10.1 51-14.1 51-21.7L51-34C51-37.6 49.1-40.1 45.1-40.2L43.3-40.2L43.3-43.2L72.1-43.2L72.1-53.3L51-53.3L51-75L38.9-68.5L38.9-53.3L24-53.3L24-43.2L38.4-43.2L38.4-20.6C38.4-7.2 45.6 0 58.6 0M99.5 1.1C104.4 1.1 108.1-2.3 108.1-7.1C108.1-11.7 104.4-15.2 99.5-15.2C94.7-15.2 91-11.7 91-7.1C91-2.3 94.7 1.1 99.5 1.1M104.8-36.4L92.8-19.5L107.6-19.5L115.5-31C121.2-39 124.1-44.5 124.1-51.5C124.1-64 114.7-71.8 100.7-71.8C87.5-71.8 78.5-64.2 75.4-52.9L86.7-44C87.2-54.4 92.5-61 100-61C106.5-61 111-57.2 111-50.8C111-45.9 108.7-42.1 104.8-36.4"/></svg></h2>
    <fieldset class="rows" id="rows"><legend class="sr">Choose a plan</legend>
      <label class="row"><input type="radio" name="plan" value="Drop"><b>Drop</b><span class="what">One mark and one colour, in a week</span><span class="cost num">$900</span></label>
      <label class="row"><input type="radio" name="plan" value="Flood" checked><b>Flood</b><span class="what">Mark, website and motion, in six weeks</span><span class="cost num">$9,500</span></label>
      <label class="row"><input type="radio" name="plan" value="Tide"><b>Tide</b><span class="what">A standing team that keeps it all moving</span><span class="cost num">$3,800<small>a month</small></span></label>
      <img class="bead" id="bead" src="${media}/ring.webp" alt="" width="740" height="650" fetchpriority="low">
    </fieldset>
    <div class="act"><a class="btn" href="${escapeHtml(value.href)}" id="apply"><span data-slot="cta">${escapeHtml(value.cta)}</span> <span class="roll"><span id="tier">Flood</span></span></a><p><span data-slot="brand">${brand}</span> is a made-up studio. Plans and prices are placeholders.</p></div>
  </section>
</main>
<footer id="contact"><span><span data-slot="brand">${brand}</span>. Let the colour in.</span><a href="mailto:hello@example.com">hello@example.com</a></footer>
</div>`;
}
export function mount(host, props = {}) {
    let current = props;
    const stage = openStage(host, "j33", () => render(props));
    const apply = () => {
        const value = values(current);
        stage.setText("brand", value.brand);
        stage.setText("cta", value.cta);
        stage.$(".bar .star").setAttribute("aria-label", `${value.brand}, back to top`);
        stage.$("#apply").setAttribute("href", value.href);
    };
    apply();
    if (stage.alive) {
        run(stage, values(props).media);
        stage.on(stage.$("#apply"), "click", () => {
            const plan = stage.$(".row input:checked").value;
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
/** A copy for the eye only: it is never read out, reached with the keyboard or found by an id. */
function shadow(className) {
    const copy = document.createElement("div");
    copy.className = className;
    copy.inert = true;
    copy.setAttribute("aria-hidden", "true");
    return copy;
}
function run(stage, media) {
    const { root, fx, $, $$ } = stage;
    const fine = matchMedia("(hover: hover) and (pointer: fine)").matches;
    const small = matchMedia("(max-width: 700px)");
    const track = $(".hero"), page = $("#stage"), about = $("#about"), aboutTrack = $(".about-track"), bar = $(".bar");
    const inside = $(".inside"), features = $("#features"), pricing = $("#pricing"), contact = $("#contact"), rows = $("#rows");
    /* The crossing needs a second, white copy of About, and pricing a white copy of its rows. They are made here,
       so the page itself says everything once. */
    let flip = null, over = null;
    if (fx) {
        const words = $(".words").cloneNode(true);
        for (const element of words.querySelectorAll("[id]"))
            element.removeAttribute("id");
        flip = shadow("about flip");
        flip.append(words);
        $(".c1").append(flip);
        over = shadow("over");
        for (const row of $$(".row", rows)) {
            const copy = document.createElement("div");
            copy.className = "row";
            for (const part of row.children)
                if (part.tagName !== "INPUT")
                    copy.append(part.cloneNode(true));
            over.append(copy);
        }
        rows.insertBefore(over, $("#bead"));
        rows.classList.add("live");
    }
    /* ---------- Layout facts ---------- */
    const canPin = matchMedia("(max-width: 700px), (min-aspect-ratio: 5/4)");
    let pinned = false, vh = innerHeight, heroTop = 0, heroRun = 1, insideRun = 1, edge = 0, rest = .56, gutter = 20;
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
        const top = Math.min(0, vh - about.offsetHeight) + "px";
        about.style.setProperty("--about-top", top);
        if (flip) {
            flip.style.setProperty("--about-top", top);
            flip.style.setProperty("--about-h", about.getBoundingClientRect().height + "px"); // not rounded: the two copies meet along the line
        }
        heroRun = Math.max(1, track.offsetHeight - page.offsetHeight);
        insideRun = Math.max(1, inside.offsetHeight - features.offsetHeight);
        edge = small.matches ? 0 : bar.offsetHeight; // the horizon comes to rest on the white menu bar
        rest = !pinned && innerWidth <= 1100 ? .42 : .56;
        gutter = clamp(innerWidth * .01875, 20, 30);
        sizeInk();
    }
    const pic = $("#pic"), film = $("#film"), ctx = film.getContext("2d"), startImg = $("#start"), go = $("#go");
    const film2 = $("#film2"), ctx2 = film2.getContext("2d"), reelBox = $(".reel");
    const ink = $("#ink"), pen = ink.getContext("2d"), letters = new Path2D($("#j33-lower").getAttribute("d") ?? "");
    const FROM = .02, TO = .9, LAND = [.8, .97], GROUND = [.42, .6];
    const folder = `${media}/${small.matches ? "film-m" : "film"}/`;
    const reel = { total: 0, images: [], loaded: 0 };
    let position = 0, drawn = "", inked = "", state = "none";
    async function loadReel() {
        if (!fx || stage.saveData)
            return;
        const manifest = await stage.json(`${folder}manifest.json`);
        if (!manifest)
            return; // not downloaded: the stills carry the page
        reel.total = manifest.frames.length;
        reel.images = new Array(reel.total);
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
                    drawn = shown2 = "";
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
    /** Draws the film at p and returns what is on the canvas now, so the same picture is never drawn twice. */
    function draw(p, canvas, g, last) {
        // Frames are blended with their neighbour, so a slow scroll moves smoothly with half the frames.
        const f = p * (reel.total - 1);
        let a = near(Math.floor(f), -1), b = near(Math.ceil(f), 1);
        if (a < 0)
            a = b;
        if (b < 0)
            b = a;
        const A = reel.images[a], B = reel.images[b];
        if (!A || !B)
            return last;
        const t = a === b ? 0 : Math.round(((f - a) / (b - a)) * 8) / 8, key = a + ":" + b + ":" + t;
        if (key === last)
            return last;
        if (canvas.width !== A.naturalWidth) {
            canvas.width = A.naturalWidth;
            canvas.height = A.naturalHeight;
        }
        g.globalCompositeOperation = "copy";
        g.globalAlpha = 1 - t;
        g.drawImage(A, 0, 0);
        if (t) {
            g.globalCompositeOperation = "lighter";
            g.globalAlpha = t;
            g.drawImage(B, 0, 0);
        }
        g.globalAlpha = 1;
        return key;
    }
    /* The lower half of "j33" is white over a ring. Where there is no ring yet the ground is white too, so there it turns red:
       the name can always be read. Once the red ground is in, the crisp SVG letters take over. */
    function sizeInk() {
        const k = Math.min(devicePixelRatio || 1, 2);
        ink.width = Math.round(ink.offsetWidth * k);
        ink.height = Math.round(ink.offsetHeight * k);
        inked = "";
    }
    function drawInk(source, key, g) {
        const w = source instanceof HTMLImageElement ? source.naturalWidth : source.width, h = source instanceof HTMLImageElement ? source.naturalHeight : source.height;
        if (!w || !ink.width)
            return;
        const k = key + ":" + g.toFixed(2);
        if (k === inked)
            return;
        inked = k;
        const P = pic.getBoundingClientRect(), I = ink.getBoundingClientRect(), s = Math.max(P.width / w, P.height / h), z = ink.width / I.width;
        pen.setTransform(1, 0, 0, 1, 0, 0);
        pen.globalCompositeOperation = "copy";
        pen.drawImage(source, (P.left + (P.width - w * s) / 2 - I.left) * z, (P.top - I.top) * z, w * s * z, h * s * z);
        pen.globalCompositeOperation = "source-in";
        pen.fillStyle = "#fff";
        pen.fillRect(0, 0, ink.width, ink.height);
        pen.globalCompositeOperation = "destination-over";
        pen.fillStyle = `rgb(${mix(148, 255, g)} ${255 * g} ${255 * g})`;
        pen.fillRect(0, 0, ink.width, ink.height);
        pen.globalCompositeOperation = "destination-in";
        pen.setTransform(ink.width / 481, 0, 0, ink.height / 178, 0, 0);
        pen.fill(letters);
    }
    function showFilm(p) {
        position = p;
        const ready = reel.loaded > 5;
        if (ready && p > .002)
            drawn = draw(span(p, 0, LAND[1]), film, ctx, drawn);
        const next = p >= .995 || (!ready && p > .5) ? "landed" : p <= .003 || !ready ? "" : "playing";
        if (next !== state) {
            state = next;
            page.classList.toggle("playing", next === "playing");
            page.classList.toggle("landed", next === "landed");
            go.setAttribute("href", next === "landed" ? "#pricing" : "#about");
        }
        const ground = ready ? smooth(span(p, ...GROUND)) : +(p > .5), land = state === "landed" ? 1 : ready ? smooth(span(p, ...LAND)) : 0;
        page.style.setProperty("--g", ground.toFixed(3));
        page.style.setProperty("--land", land.toFixed(3));
        page.style.setProperty("--w", (ready ? smooth(span(p, .08, .22)) : ground).toFixed(3)); // white only over rings or red ground
        page.style.setProperty("--t", mix(-60, 167, p).toFixed(2) + "deg");
        if (state === "playing" && drawn)
            drawInk(film, drawn, ground);
        else if (state !== "landed")
            drawInk(startImg, "start", ground);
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
    function letItIn() {
        if (state === "landed")
            return goTo("pricing", true);
        if (pinned)
            return rideTo(stage.pageTop(track) - heroTop + heroRun * .95, 5200);
        if (reel.loaded < 6)
            return showFilm(1);
        const start = performance.now();
        stage.cancelFrame(timed);
        const step = (now) => {
            const p = clamp((now - start) / 5200);
            showFilm(p);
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
    const heaps = [
        { el: $(".heap.front"), y: NaN, v: 0, k: .085, d: .74, from: [.16, -.16], up: 0 },
        { el: $(".heap.back"), y: NaN, v: 0, k: .055, d: .78, from: [.02, -.13], up: .09 },
    ];
    let climb = 0;
    function cross(t) {
        // 0 to .24 is for reading. The line climbs until .68, the heap rests on the page until .76, then drops to its place in chapter one.
        const target = span(t, .24, .68);
        climb = Math.abs(target - climb) < .0008 ? target : climb + (target - climb) * .2;
        const c = climb * climb * (3 - 2 * climb) * .35 + climb * .65, line = mix(vh, edge, c);
        features.style.setProperty("--line", (c >= 1 ? edge : line).toFixed(1) + "px");
        const drop = span(t, .76, .97), fall = drop * drop * (1.6 - .6 * drop), gone = smooth(span(t, .74, .9));
        if (flip) {
            flip.style.setProperty("--gone", gone.toFixed(3));
            flip.style.visibility = gone >= 1 || t <= 0 ? "hidden" : "";
        }
        features.classList.toggle("whole", t >= 1);
        let moving = climb !== target;
        for (const h of heaps) {
            // Both heaps start below the line and catch up with it, so it cuts through solid rings by the time it reaches the words.
            const goal = mix(line + vh * mix(h.from[0], h.from[1], c), vh * (rest - h.up), fall);
            if (Number.isNaN(h.y) || Math.abs(goal - h.y) > vh * 1.2) {
                h.y = goal;
                h.v = 0;
            }
            h.v = (h.v + (goal - h.y) * h.k) * h.d;
            h.y += h.v;
            if (Math.abs(h.v) < .05 && Math.abs(goal - h.y) < .3) {
                h.y = goal;
                h.v = 0;
            }
            else
                moving = true;
            h.el.style.setProperty("--hy", h.y.toFixed(1) + "px");
            h.el.style.setProperty("--sq", clamp(1 - h.v * .0022, .93, 1.07).toFixed(4)); // squashed while it pushes up, stretched while it falls
        }
        return moving;
    }
    /* ---------- Things that happen once ---------- */
    let waiting = fx ? $$(".widen, .after, .toss") : [];
    function reveal(awake) {
        const now = waiting.filter((el) => {
            const r = el.getBoundingClientRect();
            return (awake || !features.contains(el)) && r.top < vh * (el.matches(".toss") ? .62 : .88) && r.bottom > 0;
        });
        for (const el of now)
            el.classList.add("seen");
        if (now.length)
            waiting = waiting.filter((el) => !now.includes(el));
    }
    /* ---------- Navigation ---------- */
    const order = ["about", "features", "pricing"], offsets = [0, 68, 156];
    const links = new Map($$(".bar a").filter((a) => !a.className).map((a) => [a.hash.slice(1), a]));
    const mark = $(".mark"), nav = $(".bar nav"), star = $(".bar .star");
    let shown, past = false;
    function placeMark() {
        const a = shown ? links.get(shown) : undefined;
        mark.style.opacity = a && past ? "" : "0";
        if (!a || !past)
            return;
        const r = a.getBoundingClientRect(), x = small.matches ? r.left - nav.getBoundingClientRect().left + 12 : (offsets[order.indexOf(shown ?? "")] ?? 0) + gutter;
        mark.style.transform = `translateX(${x}px) scaleX(${(small.matches ? r.width - 24 : r.width) / 40})`;
    }
    function setCurrent(id) {
        if (id === shown)
            return;
        shown = id;
        links.forEach((a, key) => { if (key === id)
            a.setAttribute("aria-current", "true");
        else
            a.removeAttribute("aria-current"); });
        star.style.setProperty("--turn", String(order.indexOf(id ?? "") + 1));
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
                return letItIn();
            stage.visit(id);
            goTo(id, true);
            const target = root.querySelector(`#${id}`);
            if (target) {
                target.tabIndex = -1;
                target.focus({ preventScroll: true });
            }
        });
    stage.on(window, "popstate", () => goTo(location.hash.slice(1) || "top", false));
    /* ---------- One loop: reads the scroll, writes the page, sleeps when nothing moves ---------- */
    let frame = 0, shown2 = "", roll2 = 0;
    const lean = { x: 0, y: 0, tx: 0, ty: 0, on: 0, ton: 0 };
    const wake = () => { if (!frame)
        frame = stage.frame(tick); };
    function tick() {
        frame = 0;
        let busy = false;
        const whole = root.getBoundingClientRect(), hero = track.getBoundingClientRect(), a = about.getBoundingClientRect(), i = inside.getBoundingClientRect(), price = pricing.getBoundingClientRect().top;
        root.classList.toggle("away", whole.bottom <= 0 || whole.top >= vh);
        if (pinned) {
            let target = span((heroTop - hero.top) / heroRun, FROM, TO);
            // Blending hides the steps while things move, but at rest two blended frames look like a double exposure: always stop on a whole one.
            const steps = (reel.total - 1) / LAND[1];
            if (steps > 0 && target < LAND[1])
                target = Math.round(target * steps) / steps;
            const next = Math.abs(target - position) < .0012 ? target : position + (target - position) * .18;
            if (next !== position || !drawn)
                showFilm(next);
            busy ||= next !== target;
        }
        if (fx && fine && hero.bottom > 0) {
            lean.x += (lean.tx - lean.x) * .07;
            lean.y += (lean.ty - lean.y) * .07;
            lean.on += (lean.ton - lean.on) * .07;
            page.style.setProperty("--mx", lean.x.toFixed(3));
            page.style.setProperty("--my", lean.y.toFixed(3));
            page.style.setProperty("--lean", lean.on.toFixed(3));
            busy ||= Math.abs(lean.tx - lean.x) + Math.abs(lean.ty - lean.y) + Math.abs(lean.ton - lean.on) > .004;
        }
        const t = fx ? clamp(-i.top / insideRun) : 1;
        if (fx) {
            if (a.top < vh * .55)
                about.classList.add("seen");
            about.style.setProperty("--in", smooth(span(vh - a.top, vh * .2, vh * .97)).toFixed(3));
            if (i.top < vh && features.getBoundingClientRect().bottom > 0)
                busy = cross(t) || busy;
            features.classList.toggle("awake", t > .84);
            features.classList.toggle("open", t > .9);
            reveal(t > .9);
            const r = reelBox.getBoundingClientRect();
            if (reel.loaded > 5 && r.top < vh && r.bottom > 0) {
                // The heap in the last chapter rolls with the scroll, on the later seven tenths of the same film.
                const last = reel.total - 1, n = last * .7, want = Math.round(clamp((vh - r.top) / (vh + r.height)) * n) / n;
                roll2 = Math.abs(want - roll2) < .001 ? want : roll2 + (want - roll2) * .16;
                busy ||= roll2 !== want;
                shown2 = draw((Math.round(.25 * last) + roll2 * n) / last, film2, ctx2, shown2);
                reelBox.classList.toggle("on", !!shown2);
            }
        }
        setCurrent(price < vh * .5 ? "pricing" : (fx ? t > .62 : i.top < vh * .5) ? "features" : a.top < vh * .35 ? "about" : null);
        if (past !== ((!canPin.matches && innerWidth <= 1100) || hero.bottom < vh * (small.matches ? .45 : .97))) {
            past = !past;
            root.classList.toggle("past", past);
            placeMark();
            stage.later(placeMark, 650); // once the links have moved into their row
        }
        if (busy)
            wake();
    }
    stage.on(window, "scroll", wake, { passive: true });
    if (fx && fine) {
        stage.on(window, "pointermove", (e) => {
            lean.tx = (e.clientX / innerWidth) * 2 - 1;
            lean.ty = (e.clientY / innerHeight) * 2 - 1;
            lean.ton = 1;
            wake();
        }, { passive: true });
        const apply = $("#apply"), act = $(".act");
        let pullX = 0, pullY = 0;
        const pull = (x, y) => {
            pullX = x;
            pullY = y;
            apply.style.setProperty("--px", x + "px");
            apply.style.setProperty("--py", y + "px");
        };
        stage.on(act, "pointermove", (e) => {
            const r = apply.getBoundingClientRect(), dx = e.clientX - (r.left - pullX + r.width / 2), dy = e.clientY - (r.top - pullY + r.height / 2);
            if (Math.abs(dx) < r.width / 2 + 60 && Math.abs(dy) < r.height / 2 + 40)
                pull(clamp(dx * .08, -10, 10), clamp(dy * .14, -6, 6));
            else
                pull(0, 0);
        });
        stage.on(act, "pointerleave", () => pull(0, 0));
    }
    /* ---------- Pricing ---------- */
    const tier = $("#tier"), choices = $$("input", rows), bead = $("#bead");
    let roll = 0;
    function pick() {
        const n = Math.max(0, choices.findIndex((choice) => choice.checked)), row = choices[n]?.parentElement;
        if (!row)
            return;
        if (over) {
            rows.style.setProperty("--a", row.offsetTop + "px");
            rows.style.setProperty("--b", rows.offsetHeight - row.offsetTop - row.offsetHeight + "px");
        }
        bead.style.setProperty("--at", String(n));
        bead.style.translate = `0 ${row.offsetTop + (row.offsetHeight - bead.offsetHeight) / 2}px`;
    }
    const rename = async (name) => {
        const mine = ++roll;
        for (const animation of tier.getAnimations())
            animation.cancel();
        if (fx)
            await tier.animate({ transform: ["none", "translateY(-115%)"] }, { duration: 140, easing: "cubic-bezier(.65, 0, .35, 1)", fill: "forwards" }).finished.catch(() => undefined);
        if (mine !== roll || stage.signal.aborted)
            return;
        tier.textContent = name;
        for (const animation of tier.getAnimations())
            animation.cancel();
        if (fx)
            tier.animate({ transform: ["translateY(115%)", "none"] }, { duration: 320, easing: "cubic-bezier(.16, 1, .3, 1)" });
    };
    for (const choice of choices)
        stage.on(choice, "change", () => {
            pick();
            void rename(choice.value);
        });
    /* ---------- Start ---------- */
    function layout() {
        measure();
        pick();
        placeMark();
        if (fx)
            showFilm(position);
        wake();
    }
    layout();
    let width = innerWidth;
    // A phone's address bar only changes the height: ignore that, so the page never jumps mid-scroll.
    stage.on(window, "resize", () => { if (innerWidth !== width || fine) {
        width = innerWidth;
        layout();
    } });
    stage.fontsReady(layout);
    startImg.decode().then(() => { if (!stage.signal.aborted)
        layout(); }, () => { });
    stage.on(bead, "load", pick);
    stage.sharpen();
    stage.loaded(() => {
        void loadReel();
        stage.frame(() => goTo(location.hash.slice(1), false));
    });
}
