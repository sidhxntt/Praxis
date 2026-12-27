/**
 * VOID · landing page for a computer-security product.
 *
 * The word VOID in solid metal: its toothed O swallows a chain of steel crosses
 * as the visitor drags a switch or scrolls (a film of 101 frames, sharp when it
 * rests); the light goes out across About and returns across Features; the
 * chosen plan is the slab the light falls on.
 *
 * render() is its whole markup as HTML (pure; it runs on the server), mount()
 * starts the film and the events on it, and the wrappers beside this file do
 * nothing else.
 */
import { EARLY_MOTION, escapeHtml, openStage, resetCss } from "./template-kit";
export const DEFAULTS = {
    brand: "Void Security",
    cta: "Start with",
    href: "#contact",
    media: "/templates-media/void",
};
const CSS = `
/* Both files have a space: the Latin one comes last, so it draws it and a page in English never loads the other. */
@font-face{font-family:"Inter Tight";font-style:normal;font-weight:100 900;font-display:swap;src:url("/fonts/inter-tight/inter-tight-latin-ext-wght-normal.woff2") format("woff2");unicode-range:U+20,U+A0,U+100-130,U+132-148,U+14A-151,U+154-1C3,U+1C5-2BA,U+2BC-2C5,U+2C7-2CC,U+2CE-2D7,U+2DD-301,U+303-304,U+308,U+323,U+329,U+1D43,U+1D47-1D49,U+1D4D,U+1D4F-1D50,U+1D52,U+1D56-1D58,U+1D5B,U+1D62-1D65,U+1D9C,U+1DA0,U+1DBB,U+1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20BF,U+2113,U+2C7C,U+2C7F,U+A7FF}
@font-face{font-family:"Inter Tight";font-style:normal;font-weight:100 900;font-display:swap;src:url("/fonts/inter-tight/inter-tight-latin-wght-normal.woff2") format("woff2");unicode-range:U+20-7E,U+A0-FF,U+131,U+152-153,U+1D5-1D8,U+1DB-1DC,U+1DE-1DF,U+1FA-1FB,U+22A-22D,U+2BB-2BC,U+2C6,U+2DA,U+2DC,U+300-304,U+308,U+30A,U+323,U+327,U+329,U+1E08-1E09,U+1E2E-1E2F,U+1E4C-1E4F,U+1EA0-1EA1,U+1EA4-1EA7,U+1EAA-1EAD,U+1EB8-1EB9,U+1EBE-1EC1,U+1EC4-1EC7,U+1ECC-1ECD,U+1ED0-1ED3,U+1ED6-1ED9,U+2002,U+2009,U+200B,U+2013-2014,U+2018-201A,U+201C-201E,U+2022,U+2026,U+2032-2033,U+2039-203A,U+2044,U+20AC,U+2122,U+2191,U+2193,U+2212,U+FEFF}
@keyframes void-part { to { transform: scaleX(0); } }
@keyframes void-lift { from { clip-path: inset(50% 0); } to { clip-path: inset(0); } }
@keyframes void-slab { from { translate: -110% 0; } }
@keyframes void-down { from { transform: translateY(calc(50vh - 105 * var(--n))); } }
@keyframes void-up { from { transform: translateY(calc(-50vh + 130 * var(--q))); } }
@keyframes void-char { from { opacity: 0; transform: translateY(1.6em); } }
@keyframes void-seen { from { opacity: 0; } }
@keyframes void-rise { from { transform: translateY(110%); } }
@keyframes void-line { from { opacity: 0; transform: translateY(22px); } }
@keyframes void-tick { from { transform: scale(0); } }
[data-template="void"] {
  & {
    --lime: #e7fb62; --lime2: #e9fa67; --coal: #151515; --track: #1d1d1d; --knob: #393939; --night: #060606; --wall: #bcbcbb; --ink: #121212; --line: #373737;
    --text: "Inter Tight", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
    --arrive: cubic-bezier(.16, 1, .3, 1); --cross: cubic-bezier(.65, 0, .35, 1);
    --gutter: clamp(20px, 4vw, 64px);
    --n: clamp(.8px, calc(100vw / 1600), 1.1px); /* the navbar's unit */
  }
  * { box-sizing: border-box; margin: 0; }
  & { -webkit-text-size-adjust: 100%; background: var(--night); }
  & { background: var(--night); color: #fff; font-family: var(--text); line-height: 1.4; letter-spacing: -.012em; -webkit-font-smoothing: antialiased; overflow-x: clip; }
  a { color: inherit; } button { font: inherit; letter-spacing: inherit; color: inherit; background: none; border: 0; padding: 0; cursor: pointer; }
  img, svg, canvas { display: block; }
  h1, h2, h3, p { font-weight: inherit; }
  .num { font-variant-numeric: tabular-nums; }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  :focus-visible { outline: 3px solid var(--ink); outline-offset: 2px; box-shadow: 0 0 0 8px var(--lime); }
  main [tabindex="-1"]:focus { outline: none; box-shadow: none; }
  h2 { font-weight: 600; font-size: clamp(42px, 5.4vw, 88px); line-height: .94; letter-spacing: -.045em; text-wrap: balance; }

  /* ---------- Navbar: the artboard's white capsule. It is a switch too: it opens, and a lime key slides to the section in view ---------- */
  .bar { position: fixed; z-index: 30; inset: calc(30 * var(--n)) 0 auto; height: 0; display: flex; justify-content: center; pointer-events: none; }
  .bar nav { --shut: calc((430px - 300 * var(--n)) / 2); position: relative; flex: none; width: 430px; height: calc(60 * var(--n)); color: var(--ink); font-weight: 600; font-size: 15px; }
  .bar .plate { position: absolute; inset: 0; border-radius: 99px; background: #fff; clip-path: inset(0 var(--shut) round 99px); pointer-events: auto; }
  .bar .logo { position: absolute; z-index: 2; left: calc(2 * var(--n)); top: calc(2 * var(--n)); width: calc(56 * var(--n)); height: calc(56 * var(--n)); border-radius: 50%; background: var(--lime); display: grid; place-items: center; translate: var(--shut) 0; pointer-events: auto; }
  .bar .logo svg { width: calc(30 * var(--n)); height: auto; }
  .bar .word { position: absolute; left: calc(var(--shut) + 112 * var(--n)); top: calc(24 * var(--n)); width: calc(77.3 * var(--n)); height: auto; pointer-events: none; }
  .bar .menu { position: absolute; z-index: 2; right: calc(40 * var(--n) - 22px); top: 50%; width: 44px; height: 44px; margin-top: -22px; display: grid; place-items: center; translate: calc(var(--shut) * -1) 0; pointer-events: auto; border-radius: 50%; }
  .bar .menu svg { width: calc(20 * var(--n)); height: auto; }
  .bar .links { position: absolute; z-index: 1; left: calc(66 * var(--n)); right: 8px; top: 0; bottom: 0; display: flex; align-items: center; justify-content: space-between; opacity: 0; }
  .bar .links a { position: relative; z-index: 1; flex: 1; text-align: center; text-decoration: none; padding: 13px 0; border-radius: 99px; }
  .bar .key { position: absolute; left: 0; top: calc(6 * var(--n)); bottom: calc(6 * var(--n)); width: 33.333%; border-radius: 99px; background: var(--lime); opacity: 0; }
  .bar.has .key { opacity: 1; }
  .bar.open nav, .bar nav:focus-within, &:not(.fx) .bar nav { --shut: 0px; }
  .bar.open .links, .bar nav:focus-within .links, &:not(.fx) .bar .links { opacity: 1; } .bar.open .links a, &:not(.fx) .bar .links a { pointer-events: auto; }
  @media (hover: hover) { .bar .links a { pointer-events: auto; }
  }
  .bar.open .word, .bar nav:focus-within .word, &:not(.fx) .bar .word { opacity: 0; }
  .bar.past .menu, &:not(.fx) .bar .menu { opacity: 0; pointer-events: none; visibility: hidden; }
  @media (hover: hover) { .bar nav:hover { --shut: 0px; } .bar nav:hover .links { opacity: 1; } .bar nav:hover .word { opacity: 0; } .bar nav:hover .menu { opacity: 0; translate: calc((430px - 300 * var(--n)) / -2) 0; } .bar.armed .menu { pointer-events: none; }
  }

  /* ---------- Hero: board 2, 1600 x 1000. The scene has its own wall and fills the screen ---------- */
  .hero { container-type: inline-size; }
  .stage { --u: calc(100cqw / 1600); --q: max(var(--u), .8px); --p: 1; position: relative; width: 100cqw; height: 100vh; height: 100svh; min-height: 480px; overflow: hidden; background: var(--coal); isolation: isolate; }
  .abs { position: absolute; }
  .scene { inset: 0; z-index: -1; }
  .scene > *, .scene img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: 50% 50%; }
  .scene .open, .scene canvas { opacity: 0; }
  .tag { left: calc(1100 * var(--u)); top: calc(38.4 * var(--n)); font-weight: 600; font-size: max(18 * var(--u), 15px); line-height: 1.22; letter-spacing: -.018em; }
  .tag span { display: block; white-space: nowrap; }
  .panel { --u: max(100cqw / 1600, .9px); left: calc(10 * var(--u)); top: 50%; margin-top: calc(-280 * var(--u)); width: calc(210 * var(--u)); height: calc(560 * var(--u)); border-radius: calc(30 * var(--u)); background: var(--coal); overflow: hidden; font-size: calc(14 * var(--u)); line-height: 1; letter-spacing: 0; }
  .panel b { position: absolute; left: calc(20 * var(--u)); font-weight: 600; } .panel .t1 { top: calc(21 * var(--u)); } .panel .t2 { top: calc(208 * var(--u)); }
  .panel i { position: absolute; left: 0; right: 0; top: calc(53 * var(--u)); height: 1px; background: var(--line); }
  .panel .strip { position: absolute; left: 0; top: calc(17 * var(--u)); width: 100%; height: auto; }
  .panel ul { position: absolute; left: calc(20 * var(--u)); top: calc(236 * var(--u)); width: calc(173 * var(--u)); display: flex; flex-wrap: wrap; gap: calc(6 * var(--u)); padding: 0; list-style: none; }
  .panel li { height: calc(17 * var(--u)); padding: 0 calc(8 * var(--u) - 1px); letter-spacing: .018em; border: 1px solid #606060; border-radius: 99px; color: #858585; font-size: calc(10 * var(--u)); line-height: calc(15 * var(--u)); white-space: nowrap; }
  .panel .cube { position: absolute; left: calc(20 * var(--u)); top: calc(341 * var(--u)); width: calc(79 * var(--u)); height: auto; opacity: .62; }
  .panel p { position: absolute; left: calc(19.5 * var(--u)); top: calc(458 * var(--u)); width: calc(158 * var(--u)); font-size: calc(12 * var(--u)); line-height: 1.25; font-weight: 500; letter-spacing: .012em; }

  /* The switch. The styling is drawn; the control is a real range on top of it, with the same knob size so a drag never slips. */
  .switch { left: 50%; bottom: calc(30 * var(--q)); width: calc(300 * var(--q)); height: calc(60 * var(--q)); translate: -50% 0; border-radius: 99px; background: var(--track); overflow: hidden; isolation: isolate; --k: var(--q); } /* not a container: --u and --q are shares of the hero's */
  .switch .fill { position: absolute; inset: calc(5 * var(--k)); border-radius: 99px; background: var(--lime2); clip-path: inset(0 calc((1 - var(--p)) * (100% - 80 * var(--k))) 0 0 round 99px); }
  .switch .shade { position: absolute; inset: 0; border-radius: 99px; box-shadow: inset 0 calc(15 * var(--k)) calc(3 * var(--k)) rgb(0 0 0 / .6), inset 0 0 0 calc(4 * var(--k)) #161616; }
  .switch .say { position: absolute; right: calc(34 * var(--k)); top: 0; line-height: calc(62 * var(--k)); font-size: calc(14 * var(--k)); font-weight: 600; letter-spacing: -.02em; color: #8a8a8a; clip-path: inset(0 0 0 calc((var(--p) - .3) * 260%)); }
  .switch .slide { position: absolute; inset: calc(5 * var(--k)); translate: calc(var(--p) * (100% - 80 * var(--k))) 0; }
  .switch .knob { position: absolute; left: 0; top: 0; width: calc(80 * var(--k)); height: calc(50 * var(--k)); border-radius: 99px; background: var(--knob); box-shadow: inset 1px 1px 0 #a6a6a6, inset -1px -1px 0 #000, 0 4px 8px rgb(0 0 0 / .4); }
  .knob::before { content: ""; position: absolute; left: 50%; top: 50%; width: 9px; height: 20px; margin: -10px 0 0 -4.5px; background: linear-gradient(#fff, #fff) 0 50% / 1px 16px no-repeat, linear-gradient(#fff, #fff) 50% 50% / 1px 20px no-repeat, linear-gradient(#fff, #fff) 100% 50% / 1px 16px no-repeat; }
  .switch input { position: absolute; left: calc(5 * var(--k)); right: calc(5 * var(--k)); top: 0; width: calc(100% - 10 * var(--k)); height: 100%; margin: 0; background: transparent; -webkit-appearance: none; appearance: none; cursor: pointer; touch-action: pan-y; outline: none; box-shadow: none; -webkit-tap-highlight-color: transparent; }
  .switch input::-webkit-slider-runnable-track { height: 100%; background: transparent; } .switch input::-moz-range-track { height: 100%; background: transparent; }
  .switch input::-webkit-slider-thumb { -webkit-appearance: none; width: calc(80 * var(--k)); height: 100%; background: transparent; border: 0; cursor: grab; } .switch input::-moz-range-thumb { width: calc(80 * var(--k)); height: 100%; background: transparent; border: 0; border-radius: 0; cursor: grab; }
  .switch input:active::-webkit-slider-thumb { cursor: grabbing; }
  .switch:has(input:focus-visible) { outline: 3px solid var(--ink); outline-offset: 2px; box-shadow: 0 0 0 8px var(--lime); overflow: visible; }
  .note { left: calc(1100 * var(--u)); bottom: calc(32 * var(--q)); max-width: calc(100cqw - 1100 * var(--u) - 20px); font-size: max(13 * var(--u), 13px); line-height: 1.35; color: #a3a3a3; }
  .note a { display: inline-block; padding: 6px 0; color: #fff; font-weight: 600; text-underline-offset: 4px; text-decoration-color: var(--lime); text-decoration-thickness: 2px; }
  .cap2, .wire { display: none; }

  /* ---------- About: a word bolted to the lit wall, half of it already in the dark ---------- */
  .about { position: relative; height: 100vh; height: 100svh; min-height: 600px; overflow: hidden; isolation: isolate; color: var(--ink); background: var(--night); }
  .wall { position: absolute; z-index: -1; left: 50%; bottom: 0; translate: -50% 0; aspect-ratio: 16 / 13; width: max(100vw, 100svh * 16 / 13, 739px); }
  .wall img { position: absolute; inset: 0; width: 100%; height: 100%; }
  .wall .lit { clip-path: polygon(-1% 0, 89.25% 0, 53% 100%, -1% 100%); } .wall .face { clip-path: polygon(-1% 0, 98.4% 0, 62.2% 100%, -1% 100%); }
  .wall .lime, .wall .night { opacity: 0; } .wall .night { position: absolute; inset: 0; background: var(--night); }
  .state { position: absolute; left: var(--gutter); top: clamp(104px, 15svh, 160px); }
  .state p { margin-top: clamp(18px, 1.8vw, 28px); max-width: 33em; font-size: clamp(17px, 1.32vw, 21px); line-height: 1.42; font-weight: 500; color: #1c1c1c; }

  /* ---------- Features: five switches and the log they filter ---------- */
  .features { position: relative; min-height: 100vh; min-height: 100svh; overflow: hidden; isolation: isolate; background: #0b0b0b; padding: clamp(104px, 14svh, 150px) var(--gutter) clamp(40px, 6svh, 72px); display: grid; align-items: center; }
  .features .lit { position: absolute; inset: 0; z-index: -1; background: linear-gradient(180deg, #323232, #232323); --e: 74vw; clip-path: polygon(0 0, var(--e) 0, calc(var(--e) - 44.6svh) 100%, 0 100%); }
  .dusk { display: none; }
  .duty { width: 100%; max-width: 1440px; margin: 0 auto; display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, clamp(400px, 34vw, 500px)); column-gap: clamp(36px, 7vw, 120px); align-items: end; }
  .duty h2 { font-size: clamp(42px, 4.7vw, 76px); }
  .duty .lede { margin-top: 14px; font-size: 17px; color: #c4c4c4; max-width: 34em; }
  .set { margin-top: clamp(20px, 3.4svh, 36px); display: grid; gap: 10px; }
  .job { position: relative; display: block; width: 100%; height: clamp(68px, 9.2svh, 84px); border-radius: 99px; text-align: left; border: 1.5px solid #8b8b8b; overflow: hidden; }
  .job .fill { position: absolute; inset: 4px; border-radius: 99px; background: var(--lime2); clip-path: inset(0 100% 0 0 round 99px); visibility: hidden; }
  .job .knob { position: absolute; left: 6px; top: 6px; bottom: 6px; width: 92px; border-radius: 99px; background: var(--knob); box-shadow: inset 1px 1px 0 #a6a6a6, inset -1px -1px 0 #000, 0 4px 8px rgb(0 0 0 / .4); }
  .job .txt { position: absolute; left: 120px; right: 26px; top: 50%; translate: 0 -50%; }
  .job b { display: block; font-weight: 600; font-size: clamp(18px, 1.5vw, 22px); line-height: 1.15; letter-spacing: -.03em; } .job small { display: block; font-size: 15px; line-height: 1.25; color: #c4c4c4; margin-top: 2px; }
  .job[aria-pressed=true] { border-color: #000; background: var(--track); color: var(--ink); } .job[aria-pressed=true] small { color: #2c2c2c; }
  .job[aria-pressed=true] .fill { clip-path: inset(0 0 0 0 round 99px); visibility: visible; } .job[aria-pressed=true] .knob { left: calc(100% - 98px); } .job[aria-pressed=true] .txt { translate: -92px -50%; }
  .log { position: relative; height: clamp(500px, 70svh, 660px); border-radius: 30px; background: linear-gradient(114deg, #1d1d1d 0 34%, var(--coal) 34.1%); display: flex; flex-direction: column; }
  .log::before { content: ""; position: absolute; z-index: -1; --d: clamp(90px, 13vw, 190px); left: calc(-1 * var(--d)); right: 2px; top: 2px; bottom: calc(-1 * var(--d)); background: #050505; clip-path: polygon(calc(var(--d) + 8px) 8px, calc(100% - 32px) 0, 100% 32px, 100% calc(100% - var(--d) - 8px), calc(100% - var(--d)) 100%, 0 100%, 0 var(--d)); }
  .log header { display: flex; justify-content: space-between; align-items: center; padding: 20px 24px; border-bottom: 1px solid var(--line); font-weight: 600; font-size: 17px; }
  .log header span { font-weight: 500; font-size: 14px; color: #a9a9a9; }
  .log .shot { height: 124px; flex: none; overflow: hidden; } .log .shot img { width: 100%; height: 100%; object-fit: cover; object-position: 50% 42%; }
  .lines { flex: 1; min-height: 0; overflow: hidden; display: flex; flex-direction: column; justify-content: flex-end; padding: 0 24px; list-style: none; -webkit-mask-image: linear-gradient(180deg, transparent 0, #000 52%); mask-image: linear-gradient(180deg, transparent 0, #000 52%); }
  .lines li { display: grid; grid-template-columns: 48px 1fr 22px; column-gap: 12px; align-items: start; padding: 9px 0; font-size: 15px; line-height: 1.32; }
  .lines time { color: #9c9c9c; } .lines em { font-style: normal; display: block; color: #9c9c9c; }
  .lines u { width: 22px; height: 22px; border-radius: 50%; background: var(--lime); display: grid; place-items: center; } .lines u svg { width: 12px; }
  .log .again { margin: 14px 14px 14px; height: 56px; flex: none; border-radius: 99px; background: #000; font-weight: 600; font-size: 16px; display: flex; align-items: center; justify-content: center; gap: 10px; }
  .again i { width: 12px; height: 12px; border-radius: 2px; background: var(--lime); }

  /* ---------- Pricing: one dark panel on the lit wall, three slabs of metal in it. The light falls on the one you choose ---------- */
  .pricing { position: relative; isolation: isolate; overflow: hidden; color: var(--ink); background: linear-gradient(180deg, #c6c6c5, #a9a9a8); padding: clamp(150px, 15vw, 236px) var(--gutter) clamp(90px, 8vw, 130px); }
  .pricing::before { content: ""; position: absolute; z-index: -1; inset: 0 0 auto; height: 21vw; background: linear-gradient(90deg, #0b0b0b, #020202); clip-path: polygon(0 0, 100% 0, 100% 100%); }
  .pricing .in { max-width: 1320px; margin: 0 auto; }
  .pricing h2 { max-width: 8em; }
  .slab { position: relative; margin-top: clamp(26px, 3vw, 48px); border-radius: 30px; background: var(--coal); color: #fff; padding: clamp(16px, 1.8vw, 28px); }
  .slab::before { content: ""; position: absolute; z-index: -1; --d: clamp(60px, 8vw, 130px); left: calc(-1 * var(--d)); right: 2px; top: 2px; bottom: calc(-1 * var(--d)); background: linear-gradient(45deg, rgb(10 10 10 / .8), #0a0a0a 40%); clip-path: polygon(calc(var(--d) + 8px) 8px, calc(100% - 32px) 0, 100% 32px, 100% calc(100% - var(--d) - 8px), calc(100% - var(--d)) 100%, 0 100%, 0 var(--d)); }
  .slab > header { display: flex; align-items: center; justify-content: space-between; gap: 20px; padding: 0 8px clamp(16px, 1.8vw, 26px); }
  .slab > header p { font-size: 17px; color: #c4c4c4; }
  .year { position: relative; flex: none; width: 300px; height: 60px; border-radius: 99px; background: #0a0a0a; cursor: pointer; overflow: hidden; }
  .year .fill { position: absolute; inset: 5px; border-radius: 99px; background: var(--lime2); clip-path: inset(0 210px 0 0 round 99px); }
  .year .shade2 { position: absolute; inset: 0; border-radius: 99px; box-shadow: inset 0 15px 3px rgb(0 0 0 / .5), inset 0 0 0 4px #0a0a0a; }
  .year .knob { position: absolute; left: 5px; top: 5px; width: 80px; height: 50px; border-radius: 99px; background: var(--knob); box-shadow: inset 1px 1px 0 #a6a6a6, inset -1px -1px 0 #000, 0 4px 8px rgb(0 0 0 / .4); }
  .year .off, .year .on { position: absolute; top: 0; line-height: 62px; font-weight: 600; font-size: 15px; } .year .off { left: 102px; color: #c4c4c4; } .year .on { left: 28px; color: var(--ink); opacity: 0; }
  .year input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
  .year:has(:checked) .fill { clip-path: inset(0 0 0 0 round 99px); } .year:has(:checked) .knob { translate: 210px 0; } .year:has(:checked) .on { opacity: 1; } .year:has(:checked) .off { opacity: 0; }
  .year:has(:focus-visible), .plan:has(:focus-visible) { outline: 3px solid var(--lime); outline-offset: 3px; }
  .plans { --i: 1; clip-path: inset(-8px); position: relative; border: 0; padding: 0; min-width: 0; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; isolation: isolate; }
  .beam { position: absolute; z-index: 1; left: 0; top: 0; bottom: 0; width: calc((100% - 20px) / 3); translate: calc(var(--i) * (100% + 10px)) 0; }
  .beam::after { content: ""; position: absolute; inset: 0; z-index: -1; background: linear-gradient(114deg, #fff 0 38%, #dadada 38.2% 74%, #c2c2c2 74.2%); }
  .beam::before { content: ""; position: absolute; z-index: -2; right: 50%; top: 0; bottom: 0; width: calc(50% + 74px); background: #0a0a0a; clip-path: polygon(74px 0, 100% 0, 100% 100%, 0 100%, 0 78px); }
  .plate2 { position: absolute; z-index: 0; top: 0; bottom: 0; width: calc((100% - 20px) / 3); background: linear-gradient(114deg, #333 0 30%, #292929 30.2% 66%, #212121 66.2%); box-shadow: inset 0 1px 0 #4d4d4d, inset -1px 0 0 #000; overflow: hidden; }
  .plan { position: relative; z-index: 2; display: flex; flex-direction: column; align-items: center; text-align: center; padding: clamp(22px, 2.2vw, 34px) 18px clamp(24px, 2.4vw, 36px); cursor: pointer; -webkit-tap-highlight-color: transparent; }
  .plan input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; z-index: 3; }
  .plan .name { font-weight: 600; font-size: clamp(26px, 2.4vw, 36px); line-height: 1; letter-spacing: -.045em; }
  .gear { position: relative; width: min(100% + 24px, 400px); aspect-ratio: 1; margin: calc(-1 * min(52px, 4vw)) -12px 0; display: grid; place-items: center; }
  .gear img { position: absolute; inset: 0; width: 100%; height: 100%; } .gear .hot { opacity: 0; }
  .gear b { position: relative; font-weight: 600; font-size: clamp(32px, 3vw, 46px); letter-spacing: -.05em; line-height: 1; }
  .plan .name, .plan .per, .plan .what { position: relative; z-index: 1; }
  .plan .per { font-size: 15px; color: #c4c4c4; } .plan .what { text-wrap: balance; margin-top: 10px; font-size: 17px; line-height: 1.35; max-width: 17em; }
  .plan:has(:checked) { color: var(--ink); } .plan:has(:checked) .per { color: #2c2c2c; } .plan:has(:checked) .hot { opacity: 1; }
  .act { display: flex; align-items: center; justify-content: space-between; gap: 20px; padding: clamp(18px, 1.8vw, 28px) 8px 4px; }
  .act p { font-size: 15px; color: #b5b5b5; }
  .act a { flex: none; min-width: 300px; text-align: center; padding: 20px 34px; border-radius: 99px; background: var(--lime); color: var(--ink); font-weight: 600; font-size: 19px; line-height: 1.1; text-decoration: none; letter-spacing: -.03em; }
  .act a:hover { background: #fff; }
  footer { background: var(--night); color: #b5b5b5; padding: 26px var(--gutter) 30px; display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px 24px; font-size: 15px; position: relative; } footer a { padding: 4px 0; }

  @media (prefers-contrast: more) { .panel li { color: #fff; border-color: #fff; } .switch .say { color: #fff; }
  }

  /* ---------- Narrower landscape ---------- */
  @media (max-width: 1240px) and (min-aspect-ratio: 5/4) { .scene > *, .scene img { object-position: 0 50%; } .tag, .note { left: auto; right: 20px; width: max-content; } .note { max-width: 250px; }
  }
  @media (max-height: 540px) and (min-aspect-ratio: 5/4) { .panel, .note { display: none; }
  }

  /* ---------- Upright screens: the O fills the picture, the controls sit on the design's own dark panel ---------- */
  @media (max-aspect-ratio: 5/4) {
    .stage { --q: 1px; min-height: 560px; }
    .scene { inset: -11% 0 0; }
    .panel { display: none; }
    .sheet { position: absolute; left: 10px; right: 10px; bottom: 10px; max-width: 480px; margin: 0 auto; padding: 20px 14px 12px; border-radius: 30px; background: var(--coal); }
    .tag, .note, .switch { position: relative; left: auto; right: auto; top: auto; bottom: auto; translate: none; width: auto; max-width: none; }
    .tag { font-size: clamp(24px, 6.7vw, 30px); line-height: 1.06; letter-spacing: -.045em; padding: 0 8px; }
    .switch { margin-top: 16px; width: 100%; height: 64px; --k: 1.0667px; } .switch .say { font-size: 16px; color: #a3a3a3; }
    .note { margin-top: 8px; padding: 0 8px; font-size: 13px; display: flex; justify-content: space-between; align-items: center; gap: 14px; } .note a { font-size: 15px; padding: 11px 0; white-space: nowrap; }

    .duty { grid-template-columns: minmax(0, 1fr); row-gap: 40px; max-width: 640px; } .log { height: 560px; }
    .features { padding-top: 110px; padding-bottom: 90px; }
    .features .lit { --e: 118vw; clip-path: polygon(0 0, var(--e) 0, calc(var(--e) - 90svh) 100%, 0 100%); }
    .state { right: var(--gutter); }
  }
  @media (max-aspect-ratio: 4/5) {
    .wall { aspect-ratio: 900 / 1950; width: max(100vw, 100svh * 900 / 1950); }
    .wall .lit { clip-path: polygon(-1% 0, 137.8% 0, 41.1% 100%, -1% 100%); } .wall .face { clip-path: polygon(-1% 0, 158% 0, 61.7% 100%, -1% 100%); }
  }
  @media (min-aspect-ratio: 11/20) and (max-aspect-ratio: 4/5) { .wall { bottom: -14svh; }
  }
  @media (max-width: 860px) {
    .plans { grid-template-columns: 1fr; grid-auto-rows: 1fr; } .beam { width: auto; right: 0; bottom: auto; height: calc((100% - 20px) / 3); translate: 0 calc(var(--i) * (100% + 10px)); } .beam::before { display: none; }
    .plate2 { width: auto; left: 0 !important; right: 0; bottom: auto; height: calc((100% - 20px) / 3); top: calc(var(--n2) * (100% + 10px) / 3) !important; }
    .plan { display: grid; grid-template-columns: min(42%, 210px) 1fr; grid-template-rows: 1fr auto 1fr; column-gap: 12px; align-items: center; text-align: left; padding: 6px 14px 6px 4px; } .gear { grid-row: 1 / 4; width: calc(100% + 24px); margin: -10px -12px; } .gear b { font-size: clamp(22px, 5.8vw, 34px); }
    .plan .name { align-self: end; } .plan .per { padding: 4px 0; } .plan .what { margin: 0; align-self: start; font-size: 15px; }
    .slab > header, .act { flex-direction: column; align-items: stretch; } .year { align-self: center; max-width: 100%; } .act { gap: 12px; } .act a { min-width: 0; } .act p, .slab > header p { text-align: center; }
  }
  @media (max-width: 700px) {
    /* The bar sits at the bottom on a phone and arrives after the hero. Until then the stage carries the capsule. */
    .bar { inset: auto 0 calc(max(12px, env(safe-area-inset-bottom)) + 56px); --n: .9333px; } .bar nav { width: min(calc(100vw - 28px), 380px); --shut: 0px; box-shadow: 0 12px 26px rgb(0 0 0 / .5); border-radius: 99px; } .bar .links { opacity: 1; } .bar .links a { pointer-events: auto; } .bar .word, .bar .menu { display: none; }
    &.fx .bar:not(.past) { visibility: hidden; opacity: 0; translate: 0 24px; }
    .cap2 { display: block; position: absolute; left: 50%; top: 14px; width: 260px; height: 52px; margin-left: -130px; background: #fff; border-radius: 99px; } .cap2 i { position: absolute; left: 2px; top: 2px; width: 48px; height: 48px; border-radius: 50%; background: var(--lime); display: grid; place-items: center; } .cap2 i svg { width: 26px; } .cap2 > svg { position: absolute; left: 97px; top: 19px; width: 82px; }
    &:not(.fx) .cap2 { display: block; }
    .scene { inset: -11% 0 11%; } .sheet { left: 0; right: 0; bottom: 0; max-width: none; border-radius: 30px 30px 0 0; padding: 22px 20px max(16px, env(safe-area-inset-bottom)); }
    .state { top: 84px; } .state p { font-size: 17px; }
    .job { height: 76px; } .job .knob { width: 60px; } .job .txt { left: 82px; right: 16px; } .job small { font-size: 14px; } .job[aria-pressed=true] .knob { left: calc(100% - 66px); } .job[aria-pressed=true] .txt { translate: -58px -50%; }
    .log { border-radius: 26px; } .log::before { display: none; } .lines { padding: 0 18px; } .log header { padding: 18px; }
    .pricing { padding-top: 140px; } .slab { margin-left: -10px; margin-right: -10px; padding: 14px 10px; } .slab::before { display: none; } .slab > header { padding-top: 8px; }
    footer { padding-bottom: 96px; }
  }
  &.fx .bar nav .plate { transition: clip-path .5s var(--arrive); } &.fx .bar .logo, &.fx .bar .menu { transition: translate .5s var(--arrive), opacity .2s; } &.fx .bar .links { transition: opacity .25s; } &.fx .bar .word { transition: opacity .2s; }
  &.fx .bar .key { transition: translate .5s var(--arrive), opacity .25s; }
  @media (max-width: 700px) { &.fx .bar { transition: opacity .4s, translate .5s var(--arrive), visibility 0s .4s; } &.fx .bar.past { transition: opacity .4s, translate .5s var(--arrive); }
  }

  /* Hero */
  &.fx .stage { --p: 0; }
  &.fx.pin .hero::after { content: ""; display: block; height: 260svh; }
  &.fx.pin .stage { position: sticky; top: 0; }
  &.fx .scene .open { opacity: 1; } &.fx .scene .end { opacity: 0; } &.fx .scene .open { transition: opacity .1s linear; }
  &.fx .playing .scene canvas { opacity: 1; } &.fx .playing .scene .open { opacity: 0; transition-delay: .06s; } &.fx .landed .scene .end { opacity: 1; } &.fx .landed .scene .open { opacity: 0; }

  /* Arrival, from the designer's film: capsule and switch in the dark, a lime line parts, the wall opens and the light swings on. */
  &.fx .wire { display: block; position: absolute; z-index: 1; left: 0; right: 0; top: 50%; height: calc(9 * var(--u)); margin-top: calc(-4.5 * var(--u)); opacity: 0; } .wire::before, .wire::after { content: ""; position: absolute; top: 0; bottom: 0; width: 50%; background: var(--lime); }
  .wire::before { left: 0; } .wire::after { right: 0; }
  &.fx.arrive .wire { opacity: 1; } &.fx.arrive .wire::before { transform-origin: 0 0; animation: void-part .75s var(--cross) .15s both; } &.fx.arrive .wire::after { transform-origin: 100% 0; animation: void-part .75s var(--cross) .15s both; }
  &.fx.arrive .scene { animation: void-lift 1s var(--cross) .7s both; }
  &.fx.arrive .panel { animation: void-slab .7s var(--arrive) 1.35s both; }
  &.fx.arrive .bar nav { animation: void-down 1s var(--cross) .7s both; }
  &.fx.arrive .switch { animation: void-up 1s var(--cross) .7s both; }
  &.fx.arrive .tag i { animation: void-char .5s var(--arrive) calc(1.3s + var(--i) * 16ms) both; } .tag i { font-style: normal; display: inline-block; white-space: pre; }
  &.fx.arrive .note { animation: void-seen .5s linear 1.9s both; }
  &.fx.hold .tag > span:not([role]) { visibility: hidden; } /* the server's markup, before its letters are split */
  &.fx.hold *, &.fx.hold *::before, &.fx.hold *::after { animation-play-state: paused !important; }
  @media (max-aspect-ratio: 5/4) { &.fx.arrive .switch, &.fx.arrive .bar nav { animation: none; } &.fx.arrive .sheet { animation: void-rise .9s var(--arrive) .9s both; } &.fx.arrive .scene { animation-delay: .5s; }
  }

  /* Headings slide up from behind an edge, once: weight, not a fade. */
  &.fx .set-in { clip-path: inset(-10% -5% 100% -5%); transform: translateY(.45em); transition: clip-path .9s var(--arrive), transform .9s var(--arrive); } &.fx .set-in.seen { clip-path: inset(-10% -5% -20% -5%); transform: none; }
  &.fx .after { opacity: 0; transition: opacity .6s linear .3s; } &.fx .after.seen { opacity: 1; }

  /* The crossing: the light goes out across About, the O flares in the dark, and the light returns across Features. */
  &.fx .about-track::after { content: ""; display: block; height: 220svh; }
  &.fx .about { position: sticky; top: 0; }
  &.fx .wall .lit, &.fx .wall .face { clip-path: polygon(-2% 0, var(--a, 0%) 0, var(--b, 0%) 100%, -2% 100%); } &.fx .wall .face { --a: var(--fa, 0%); --b: var(--fb, 0%); }
  &.fx .wall img { will-change: opacity; } &.fx .wall .lime { opacity: var(--flare, 0); } &.fx .wall .night { opacity: var(--gone, 0); }
  &.fx .state { transition: opacity .18s linear; } &.fx .about.dim .state { opacity: 0; }
  &.fx .inside { position: relative; z-index: 1; margin-top: calc(-220svh - max(100svh, 600px)); pointer-events: none; }
  &.fx .inside::after { content: ""; display: block; height: 220svh; }
  &.fx .features { position: sticky; top: 0; opacity: 0; } &.fx .features.awake { opacity: 1; pointer-events: auto; } /* not visibility: the keyboard must still find it */
  &.fx .dusk { display: block; position: absolute; z-index: 5; inset: 0; background: var(--night); pointer-events: none; clip-path: polygon(calc(var(--x, 0) * 1px) 0, 101% 0, 101% 100%, calc(var(--y, 0) * 1px) 100%); }
  &.fx .features:not(.crossing) .dusk { display: none; }
  &.fx .pricing, &.fx footer { z-index: 2; }

  &.fx .job { transition: border-color .3s, color .25s .1s, background-color .3s; } &.fx .job .fill { transition: clip-path .55s var(--cross), visibility .55s; } &.fx .job .knob { transition: transform .55s var(--cross); }
  &.fx .job .txt { transition: translate .55s var(--cross), opacity .22s linear; }
  &.fx .log .wait { transition: opacity .22s linear; } &.fx .features.crossing .wait:not(.on) { opacity: 0; } /* words appear once the edge has passed them */ &.fx .job small { transition: color .25s .1s; }
  &.fx .job[aria-pressed=true] .knob { left: 6px; transform: translateX(var(--go, 0)); }
  @media (max-width: 700px) { &.fx .job[aria-pressed=true] .knob { left: 6px; }
  }
  &.fx .lines li { animation: void-line .45s var(--arrive); } &.fx .lines u { animation: void-tick .3s var(--arrive) .42s both; }
  .again:active { background: #2a2a2a; }

  &.fx .beam { transition: translate .55s var(--cross); } &.fx .plan { transition: color .2s .22s; } &.fx .plan .per { transition: color .2s .22s; }
  &.fx .gear img { transition: rotate .5s var(--cross), opacity .3s; rotate: calc(var(--turn, 0) * 8.1818deg); }
  &.fx .year .fill { transition: clip-path .5s var(--cross); } &.fx .year .knob { transition: translate .5s var(--cross); } &.fx .year span { transition: opacity .2s .12s; }
  &.fx .roll { display: inline-block; overflow: hidden; vertical-align: bottom; padding-block: .14em; margin-block: -.14em; } &.fx .roll > span { display: inline-block; }
  &.fx .act a { transition: background-color .2s; }

  /* The navbar is fixed to the screen; it leaves with the page. */
  &.away .bar { visibility: hidden; }
}
`;
function values(props) {
    const given = Object.fromEntries(Object.entries(props).filter(([name, value]) => name in DEFAULTS && value !== undefined));
    return { ...DEFAULTS, ...given };
}
/** The brand without its trade: "Void" of "Void Security". */
const short = (brand) => brand.replace(/\s+security$/i, "");
/**
 * The page opens on an arrival: the switch alone in the dark until the film's
 * first frames are in. In a page the server rendered this prepares it before
 * the first paint, right after EARLY_MOTION; run() decides for itself. If that
 * never comes, EARLY_MOTION takes "fx" away, and the arrival's rules with it.
 */
const EARLY_ARRIVAL = `<script>(function(r){var t=r.getBoundingClientRect().top;if(!r.classList.contains("fx")||location.hash.length>1||t< -8||t>=innerHeight)return;r.classList.add("arrive","hold")})(document.currentScript.parentElement)</script>`;
/** One picture in two crops, each a small still that sharpenArt() replaces where it is shown larger. */
function art(media, upright, tall, wide, attributes) {
    const facts = (s) => `data-width="${s.width}" data-height="${s.height}" data-full="${media}/${s.full}"`;
    return `<picture><source media="(max-aspect-ratio: ${upright})" srcset="${media}/${tall.still}" ${facts(tall)}><img src="${media}/${wide.still}" ${facts(wide)} ${attributes}></picture>`;
}
const LOG = [
    ["01:12", "wall", "Port 3389 was open", "Closed"], ["01:40", "monitor", "214 processes read", "All known"], ["02:03", "malware", "invoice_0417.pdf.exe", "Taken apart"],
    ["02:04", "malware", "Two copies in Downloads", "Removed"], ["02:31", "recover", "Desk 7 set back to 01:00", "Clean"], ["02:58", "data", "1,204 files sealed", "Key stays with you"],
    ["03:15", "monitor", "New driver on Desk 2", "Signed, allowed"], ["03:22", "wall", "Unknown caller, 40 tries", "Turned away"], ["03:47", "malware", "macro in budget.xlsm", "Cut out"],
    ["04:10", "data", "Backup copy checked", "Matches"], ["04:36", "recover", "Restore point made", "Kept 30 days"], ["05:00", "monitor", "Night shift finished", "Nothing got through"],
];
const MARK = '<u role="img" aria-label="done"><svg viewBox="0 0 12 12" fill="none" stroke="#121212" stroke-width="2" aria-hidden="true"><path d="M2 6.4 4.8 9 10 3"/></svg></u>';
const row = ([time, , what, end]) => `<li><time>${time}</time><span>${what}<em>${end}</em></span>${MARK}</li>`;
export function render(props = {}) {
    const value = values(props);
    const media = escapeHtml(value.media);
    const brand = escapeHtml(value.brand), name = escapeHtml(short(value.brand)), cta = escapeHtml(value.cta);
    return `<div data-template="void">${EARLY_MOTION}${EARLY_ARRIVAL}<style>${resetCss("void")}${CSS}</style>
<header class="bar" id="bar">
  <nav aria-label="Sections">
    <span class="plate" aria-hidden="true"></span>
    <a class="logo" href="#top" aria-label="${brand}, back to top"><svg viewBox="0 0 30 30" fill="#121212" aria-hidden="true"><path d="M11.28 11.77C11.35 11.83 11.43 11.86 11.51 11.86C11.58 11.86 11.66 11.83 11.72 11.77C11.84 11.66 11.84 11.47 11.72 11.34C10.07 9.36 14.26 5.96 15.4 3.32C15.91 2.13 16.14 1.6 16.14 1.43C16.14 1.05 16.03 0.7 15.82 0.43C15.6 0.15 15.31 0 14.99 0C14.36 0 13.85 0.64 13.85 1.43C13.85 1.54 13.69 2.13 13.51 2.81C12.76 5.72 8.94 9.87 11.27 11.78L11.28 11.77ZM10.39 13.22C10.43 13.24 10.47 13.25 10.51 13.25C10.64 13.25 10.75 13.18 10.8 13.07C10.87 12.93 10.81 12.75 10.66 12.66C8.41 11.36 11.18 6.75 11.33 3.89C11.4 2.6 11.43 2.02 11.37 1.86C11.24 1.51 11.01 1.21 10.72 1.03C10.42 0.84 10.09 0.8 9.8 0.9C9.5 1.01 9.28 1.25 9.18 1.59C9.07 1.91 9.09 2.28 9.22 2.63C9.26 2.73 9.32 3.34 9.39 4.04C9.68 7.03 7.54 12.22 10.39 13.22L10.39 13.22ZM5.92 6.6C7.23 9.3 7.01 14.89 10.04 14.89L10.05 14.89C10.23 14.89 10.37 14.77 10.38 14.6C10.4 14.44 10.28 14.3 10.1 14.27C7.54 13.8 8.54 8.54 7.69 5.79C7.31 4.56 7.14 4.01 7.03 3.88C6.78 3.59 6.47 3.39 6.13 3.32C5.78 3.25 5.46 3.31 5.22 3.51C4.74 3.91 4.76 4.73 5.27 5.33C5.34 5.41 5.61 5.96 5.92 6.6ZM2.51 9.19C2.6 9.25 3.04 9.68 3.56 10.17C5.58 12.12 6.5 16.67 9.67 16.67C9.9 16.67 10.11 16.64 10.31 16.56C10.48 16.5 10.57 16.34 10.53 16.18C10.48 16.02 10.32 15.93 10.14 15.96C10.07 15.97 10 15.98 9.93 15.98C7.26 15.98 6.64 11.04 4.94 8.81C4.16 7.78 3.8 7.32 3.65 7.23C3.32 7.05 2.95 6.97 2.61 7.01C2.26 7.06 1.98 7.23 1.82 7.5C1.67 7.76 1.66 8.09 1.79 8.42C1.92 8.73 2.18 9 2.5 9.19L2.51 9.19ZM1.24 13.76C1.36 13.78 1.92 14.03 2.57 14.32C4.83 15.33 5.63 18.56 9.25 18.56C10.06 18.56 10.71 18.41 11.13 18.05C11.27 17.93 11.3 17.75 11.2 17.62C11.11 17.49 10.93 17.45 10.77 17.54C10.53 17.68 10.22 17.74 9.86 17.74C6.84 17.74 5.58 13.98 3.4 12.58C2.3 11.87 1.81 11.56 1.64 11.53C1.26 11.46 0.89 11.52 0.59 11.67C0.27 11.83 0.07 12.09 0.01 12.39C-0.09 13.01 0.46 13.62 1.24 13.76L1.24 13.76ZM3.08 18.55C4.4 18.65 8.86 21.76 12.42 19.17C12.57 19.07 12.48 18.84 12.34 18.75C12.21 18.65 12.04 18.7 11.91 18.82C10.86 19.76 8.86 19.73 7.04 18.86C5.62 18.19 4.51 16.92 3.26 16.64C1.99 16.35 1.42 16.22 1.24 16.25C0.87 16.32 0.54 16.49 0.31 16.74C0.07 16.99 -0.03 17.3 0.02 17.61C0.13 18.22 0.86 18.61 1.64 18.47C1.75 18.45 2.37 18.5 3.08 18.55ZM14.03 19.79C14.06 19.62 13.96 19.46 13.8 19.41C13.64 19.37 13.48 19.46 13.42 19.63C12.51 22.03 7.42 20.15 4.54 20.49C3.24 20.65 2.66 20.72 2.51 20.81C2.18 21 1.92 21.27 1.79 21.58C1.66 21.91 1.67 22.23 1.83 22.5C1.99 22.77 2.27 22.94 2.62 22.99C2.68 23 2.74 23 2.8 23C3.09 23 3.38 22.92 3.65 22.77C3.75 22.71 4.35 22.55 5.03 22.36C7.97 21.55 13.52 22.73 14.03 19.79L14.03 19.79ZM15.75 19.83C15.71 19.66 15.57 19.54 15.41 19.55C15.24 19.57 15.12 19.71 15.12 19.89C15.1 22.45 9.67 22.4 7.08 23.7C5.91 24.28 5.39 24.54 5.27 24.68C5.03 24.96 4.89 25.31 4.87 25.64C4.86 25.99 4.98 26.3 5.22 26.5C5.4 26.64 5.63 26.71 5.86 26.71C6.26 26.71 6.71 26.51 7.03 26.13C7.1 26.04 7.6 25.69 8.18 25.28C10.66 23.53 16.29 22.77 15.74 19.83L15.75 19.83ZM17.38 19.29C17.29 19.13 17.11 19.07 16.96 19.14C16.81 19.21 16.75 19.38 16.81 19.55C17.68 21.97 12.56 23.75 10.57 25.85C9.68 26.79 9.28 27.21 9.22 27.38C9.09 27.73 9.08 28.1 9.18 28.42C9.29 28.76 9.51 29 9.8 29.1C9.91 29.14 10.02 29.16 10.13 29.16C10.33 29.16 10.53 29.1 10.73 28.97C11.02 28.79 11.25 28.5 11.38 28.15C11.42 28.05 11.77 27.54 12.17 26.96C13.89 24.48 18.92 21.87 17.39 19.29L17.38 19.29ZM18.72 18.23C18.58 18.12 18.4 18.12 18.28 18.23C18.16 18.34 18.16 18.53 18.28 18.66C19.93 20.64 15.74 24.04 14.6 26.68C14.09 27.87 13.86 28.4 13.86 28.57C13.86 28.95 13.98 29.3 14.18 29.57C14.4 29.85 14.69 30 15.01 30C15.64 30 16.15 29.36 16.15 28.57C16.15 28.46 16.31 27.87 16.49 27.19C17.24 24.28 21.06 20.13 18.73 18.22L18.72 18.23ZM19.62 16.78C19.45 16.72 19.27 16.78 19.2 16.93C19.13 17.08 19.19 17.25 19.35 17.34C21.59 18.64 18.83 23.25 18.67 26.12C18.6 27.4 18.57 27.98 18.63 28.14C18.76 28.5 18.99 28.79 19.28 28.97C19.48 29.09 19.68 29.16 19.89 29.16C19.99 29.16 20.1 29.14 20.21 29.1C20.8 28.89 21.06 28.11 20.79 27.37C20.75 27.27 20.69 26.66 20.62 25.96C20.33 22.97 22.47 17.78 19.62 16.78L19.62 16.78ZM24.08 23.4C22.77 20.7 22.99 15.12 19.97 15.12L19.96 15.12C19.78 15.12 19.64 15.24 19.62 15.4C19.61 15.56 19.72 15.7 19.9 15.74C22.46 16.2 21.46 21.46 22.31 24.21C22.69 25.44 22.86 25.99 22.98 26.13C23.22 26.41 23.54 26.61 23.87 26.68C23.97 26.7 24.06 26.71 24.15 26.71C24.39 26.71 24.61 26.64 24.79 26.49C25.27 26.09 25.25 25.27 24.73 24.67C24.66 24.59 24.39 24.04 24.09 23.4L24.08 23.4ZM27.5 20.81C27.4 20.76 26.96 20.33 26.45 19.84C24.27 17.74 22.53 12.4 19.7 13.44C19.53 13.5 19.43 13.66 19.48 13.82C19.52 13.98 19.68 14.07 19.86 14.04C22.43 13.61 23.31 18.9 25.06 21.19C25.85 22.22 26.2 22.68 26.35 22.77C26.62 22.93 26.92 23 27.2 23C27.27 23 27.33 23 27.39 22.99C27.74 22.94 28.02 22.77 28.18 22.5C28.49 21.97 28.19 21.21 27.5 20.81ZM28.76 16.24C28.65 16.23 28.09 15.98 27.44 15.68C24.66 14.44 21.18 10.01 18.87 11.95C18.73 12.07 18.7 12.25 18.8 12.38C18.89 12.51 19.07 12.55 19.23 12.46C21.49 11.19 24.16 15.86 26.6 17.43C27.69 18.13 28.19 18.44 28.36 18.47C28.47 18.49 28.57 18.5 28.68 18.5C28.94 18.5 29.19 18.44 29.41 18.33C29.72 18.17 29.93 17.91 29.98 17.61C30.09 17 29.54 16.39 28.76 16.25L28.76 16.24ZM26.92 11.45C23.88 11.22 19.08 8.23 17.58 10.83C17.49 10.98 17.53 11.17 17.66 11.26C17.79 11.35 17.98 11.32 18.09 11.18C19.78 9.23 23.91 12.71 26.74 13.36C27.89 13.63 28.47 13.76 28.7 13.76C28.72 13.76 28.74 13.76 28.76 13.76C29.13 13.69 29.47 13.52 29.7 13.27C29.94 13.01 30.04 12.7 29.99 12.39C29.93 12.09 29.73 11.83 29.41 11.67C29.11 11.52 28.74 11.46 28.36 11.53C28.25 11.55 27.64 11.5 26.92 11.45ZM15.98 10.21C15.95 10.39 16.04 10.55 16.2 10.59C16.23 10.6 16.26 10.6 16.28 10.6C16.41 10.6 16.54 10.52 16.59 10.38C17.5 7.97 22.58 9.86 25.47 9.51C26.77 9.35 27.35 9.28 27.5 9.2C27.83 9.01 28.08 8.73 28.21 8.42C28.34 8.1 28.33 7.77 28.18 7.5C28.02 7.24 27.74 7.06 27.39 7.02C27.05 6.97 26.68 7.05 26.35 7.24C26.25 7.29 25.66 7.45 24.97 7.65C22.04 8.45 16.48 7.27 15.98 10.22L15.98 10.21ZM14.26 10.17C14.29 10.34 14.42 10.45 14.57 10.45C14.58 10.45 14.59 10.45 14.6 10.45C14.76 10.44 14.88 10.3 14.89 10.12C14.91 7.55 20.34 7.61 22.93 6.31C24.1 5.72 24.62 5.46 24.73 5.33C24.97 5.04 25.12 4.7 25.13 4.36C25.15 4.01 25.02 3.71 24.78 3.51C24.3 3.11 23.49 3.27 22.98 3.87C22.9 3.96 22.4 4.31 21.82 4.72C19.34 6.47 13.71 7.23 14.26 10.17L14.26 10.17ZM12.63 10.72C12.7 10.83 12.8 10.89 12.92 10.89C12.96 10.89 13 10.88 13.04 10.86C13.19 10.79 13.26 10.62 13.2 10.45C12.33 8.03 17.45 6.25 19.43 4.16C20.33 3.22 20.72 2.79 20.78 2.63C20.91 2.28 20.93 1.9 20.82 1.58C20.72 1.25 20.5 1.01 20.2 0.9C19.91 0.79 19.58 0.84 19.28 1.03C19 1.21 18.76 1.5 18.63 1.86C18.6 1.96 18.24 2.46 17.84 3.04C16.12 5.52 11.09 8.14 12.62 10.71L12.63 10.72Z"/></svg></a>
    <svg class="word" viewBox="0 0 77.3 13.1" fill="#121212" aria-hidden="true"><path d="M8.08 13.10L5.11 13.10L0.44 0L3.01 0L5.33 6.81Q5.66 7.83 6.04 9.16Q6.42 10.49 6.86 12.17L6.36 12.17Q6.80 10.46 7.17 9.14Q7.53 7.83 7.85 6.81L10.10 0L12.67 0M30.82 13.28Q29.10 13.28 27.74 12.48Q26.37 11.68 25.59 10.17Q24.80 8.67 24.80 6.56Q24.80 4.44 25.59 2.94Q26.37 1.43 27.74 0.63Q29.10-0.17 30.82-0.17Q32.54-0.17 33.89 0.63Q35.25 1.43 36.04 2.94Q36.82 4.44 36.82 6.56Q36.82 8.67 36.04 10.18Q35.25 11.68 33.89 12.48Q32.54 13.28 30.82 13.28M30.82 11.18Q31.88 11.18 32.71 10.64Q33.53 10.11 33.99 9.08Q34.46 8.05 34.46 6.56Q34.46 5.06 33.99 4.03Q33.53 2.99 32.71 2.46Q31.88 1.93 30.82 1.93Q29.75 1.93 28.92 2.47Q28.10 3 27.63 4.03Q27.16 5.07 27.16 6.56Q27.16 8.05 27.63 9.07Q28.10 10.10 28.92 10.64Q29.75 11.18 30.82 11.18M49.85 0L52.19 0L52.19 13.10L49.85 13.10M70.06 13.10L66.75 13.10L66.75 11.07L69.95 11.07Q71.32 11.07 72.24 10.56Q73.15 10.06 73.62 9.05Q74.09 8.05 74.09 6.53Q74.09 5.04 73.62 4.04Q73.15 3.04 72.25 2.54Q71.35 2.03 70.01 2.03L66.68 2.03L66.68 0L70.15 0Q72.10 0 73.50 0.79Q74.90 1.57 75.65 3.04Q76.40 4.50 76.40 6.53Q76.40 8.58 75.65 10.05Q74.90 11.53 73.48 12.31Q72.06 13.10 70.06 13.10M65.63 0L67.98 0L67.98 13.10L65.63 13.10"/></svg>
    <span class="links"><span class="key" aria-hidden="true"></span><a href="#about">About</a><a href="#features">Features</a><a href="#pricing">Pricing</a></span>
    <button class="menu" type="button" aria-label="Menu" aria-expanded="false"><svg viewBox="0 0 20 9" fill="#151515" aria-hidden="true"><rect x="2" width="16" height="1" rx=".5"/><rect y="4" width="20" height="1" rx=".5"/><rect x="2" y="8" width="16" height="1" rx=".5"/></svg></button>
  </nav>
</header>

<main>
  <div class="hero">
    <section class="stage landed" id="stage" aria-labelledby="title">
      <div class="abs scene" id="scene">
        ${art(media, "7/10", { still: "end-m-720.webp", width: 720, height: 1000, full: "end-m-1440.webp" }, { still: "end-1600.webp", width: 1600, height: 1000, full: "end-3200.webp" }, 'class="end" alt="The word VOID in solid metal letters on a wall. A chain of steel crosses is being pulled into its toothed O, which glows green." width="1600" height="1000"')}
        ${art(media, "7/10", { still: "open-m-720.webp", width: 720, height: 1000, full: "open-m-1440.webp" }, { still: "open-1600.webp", width: 1600, height: 1000, full: "open-3200.webp" }, 'class="open" alt="" width="1600" height="1000" fetchpriority="high"')}
        <canvas id="film" aria-hidden="true"></canvas>
      </div>
      <span class="wire" aria-hidden="true"></span>
      <div class="cap2" aria-hidden="true"><i><svg viewBox="0 0 30 30" fill="#121212"><path d="M11.28 11.77C11.35 11.83 11.43 11.86 11.51 11.86C11.58 11.86 11.66 11.83 11.72 11.77C11.84 11.66 11.84 11.47 11.72 11.34C10.07 9.36 14.26 5.96 15.4 3.32C15.91 2.13 16.14 1.6 16.14 1.43C16.14 1.05 16.03 0.7 15.82 0.43C15.6 0.15 15.31 0 14.99 0C14.36 0 13.85 0.64 13.85 1.43C13.85 1.54 13.69 2.13 13.51 2.81C12.76 5.72 8.94 9.87 11.27 11.78L11.28 11.77ZM10.39 13.22C10.43 13.24 10.47 13.25 10.51 13.25C10.64 13.25 10.75 13.18 10.8 13.07C10.87 12.93 10.81 12.75 10.66 12.66C8.41 11.36 11.18 6.75 11.33 3.89C11.4 2.6 11.43 2.02 11.37 1.86C11.24 1.51 11.01 1.21 10.72 1.03C10.42 0.84 10.09 0.8 9.8 0.9C9.5 1.01 9.28 1.25 9.18 1.59C9.07 1.91 9.09 2.28 9.22 2.63C9.26 2.73 9.32 3.34 9.39 4.04C9.68 7.03 7.54 12.22 10.39 13.22L10.39 13.22ZM5.92 6.6C7.23 9.3 7.01 14.89 10.04 14.89L10.05 14.89C10.23 14.89 10.37 14.77 10.38 14.6C10.4 14.44 10.28 14.3 10.1 14.27C7.54 13.8 8.54 8.54 7.69 5.79C7.31 4.56 7.14 4.01 7.03 3.88C6.78 3.59 6.47 3.39 6.13 3.32C5.78 3.25 5.46 3.31 5.22 3.51C4.74 3.91 4.76 4.73 5.27 5.33C5.34 5.41 5.61 5.96 5.92 6.6ZM2.51 9.19C2.6 9.25 3.04 9.68 3.56 10.17C5.58 12.12 6.5 16.67 9.67 16.67C9.9 16.67 10.11 16.64 10.31 16.56C10.48 16.5 10.57 16.34 10.53 16.18C10.48 16.02 10.32 15.93 10.14 15.96C10.07 15.97 10 15.98 9.93 15.98C7.26 15.98 6.64 11.04 4.94 8.81C4.16 7.78 3.8 7.32 3.65 7.23C3.32 7.05 2.95 6.97 2.61 7.01C2.26 7.06 1.98 7.23 1.82 7.5C1.67 7.76 1.66 8.09 1.79 8.42C1.92 8.73 2.18 9 2.5 9.19L2.51 9.19ZM1.24 13.76C1.36 13.78 1.92 14.03 2.57 14.32C4.83 15.33 5.63 18.56 9.25 18.56C10.06 18.56 10.71 18.41 11.13 18.05C11.27 17.93 11.3 17.75 11.2 17.62C11.11 17.49 10.93 17.45 10.77 17.54C10.53 17.68 10.22 17.74 9.86 17.74C6.84 17.74 5.58 13.98 3.4 12.58C2.3 11.87 1.81 11.56 1.64 11.53C1.26 11.46 0.89 11.52 0.59 11.67C0.27 11.83 0.07 12.09 0.01 12.39C-0.09 13.01 0.46 13.62 1.24 13.76L1.24 13.76ZM3.08 18.55C4.4 18.65 8.86 21.76 12.42 19.17C12.57 19.07 12.48 18.84 12.34 18.75C12.21 18.65 12.04 18.7 11.91 18.82C10.86 19.76 8.86 19.73 7.04 18.86C5.62 18.19 4.51 16.92 3.26 16.64C1.99 16.35 1.42 16.22 1.24 16.25C0.87 16.32 0.54 16.49 0.31 16.74C0.07 16.99 -0.03 17.3 0.02 17.61C0.13 18.22 0.86 18.61 1.64 18.47C1.75 18.45 2.37 18.5 3.08 18.55ZM14.03 19.79C14.06 19.62 13.96 19.46 13.8 19.41C13.64 19.37 13.48 19.46 13.42 19.63C12.51 22.03 7.42 20.15 4.54 20.49C3.24 20.65 2.66 20.72 2.51 20.81C2.18 21 1.92 21.27 1.79 21.58C1.66 21.91 1.67 22.23 1.83 22.5C1.99 22.77 2.27 22.94 2.62 22.99C2.68 23 2.74 23 2.8 23C3.09 23 3.38 22.92 3.65 22.77C3.75 22.71 4.35 22.55 5.03 22.36C7.97 21.55 13.52 22.73 14.03 19.79L14.03 19.79ZM15.75 19.83C15.71 19.66 15.57 19.54 15.41 19.55C15.24 19.57 15.12 19.71 15.12 19.89C15.1 22.45 9.67 22.4 7.08 23.7C5.91 24.28 5.39 24.54 5.27 24.68C5.03 24.96 4.89 25.31 4.87 25.64C4.86 25.99 4.98 26.3 5.22 26.5C5.4 26.64 5.63 26.71 5.86 26.71C6.26 26.71 6.71 26.51 7.03 26.13C7.1 26.04 7.6 25.69 8.18 25.28C10.66 23.53 16.29 22.77 15.74 19.83L15.75 19.83ZM17.38 19.29C17.29 19.13 17.11 19.07 16.96 19.14C16.81 19.21 16.75 19.38 16.81 19.55C17.68 21.97 12.56 23.75 10.57 25.85C9.68 26.79 9.28 27.21 9.22 27.38C9.09 27.73 9.08 28.1 9.18 28.42C9.29 28.76 9.51 29 9.8 29.1C9.91 29.14 10.02 29.16 10.13 29.16C10.33 29.16 10.53 29.1 10.73 28.97C11.02 28.79 11.25 28.5 11.38 28.15C11.42 28.05 11.77 27.54 12.17 26.96C13.89 24.48 18.92 21.87 17.39 19.29L17.38 19.29ZM18.72 18.23C18.58 18.12 18.4 18.12 18.28 18.23C18.16 18.34 18.16 18.53 18.28 18.66C19.93 20.64 15.74 24.04 14.6 26.68C14.09 27.87 13.86 28.4 13.86 28.57C13.86 28.95 13.98 29.3 14.18 29.57C14.4 29.85 14.69 30 15.01 30C15.64 30 16.15 29.36 16.15 28.57C16.15 28.46 16.31 27.87 16.49 27.19C17.24 24.28 21.06 20.13 18.73 18.22L18.72 18.23ZM19.62 16.78C19.45 16.72 19.27 16.78 19.2 16.93C19.13 17.08 19.19 17.25 19.35 17.34C21.59 18.64 18.83 23.25 18.67 26.12C18.6 27.4 18.57 27.98 18.63 28.14C18.76 28.5 18.99 28.79 19.28 28.97C19.48 29.09 19.68 29.16 19.89 29.16C19.99 29.16 20.1 29.14 20.21 29.1C20.8 28.89 21.06 28.11 20.79 27.37C20.75 27.27 20.69 26.66 20.62 25.96C20.33 22.97 22.47 17.78 19.62 16.78L19.62 16.78ZM24.08 23.4C22.77 20.7 22.99 15.12 19.97 15.12L19.96 15.12C19.78 15.12 19.64 15.24 19.62 15.4C19.61 15.56 19.72 15.7 19.9 15.74C22.46 16.2 21.46 21.46 22.31 24.21C22.69 25.44 22.86 25.99 22.98 26.13C23.22 26.41 23.54 26.61 23.87 26.68C23.97 26.7 24.06 26.71 24.15 26.71C24.39 26.71 24.61 26.64 24.79 26.49C25.27 26.09 25.25 25.27 24.73 24.67C24.66 24.59 24.39 24.04 24.09 23.4L24.08 23.4ZM27.5 20.81C27.4 20.76 26.96 20.33 26.45 19.84C24.27 17.74 22.53 12.4 19.7 13.44C19.53 13.5 19.43 13.66 19.48 13.82C19.52 13.98 19.68 14.07 19.86 14.04C22.43 13.61 23.31 18.9 25.06 21.19C25.85 22.22 26.2 22.68 26.35 22.77C26.62 22.93 26.92 23 27.2 23C27.27 23 27.33 23 27.39 22.99C27.74 22.94 28.02 22.77 28.18 22.5C28.49 21.97 28.19 21.21 27.5 20.81ZM28.76 16.24C28.65 16.23 28.09 15.98 27.44 15.68C24.66 14.44 21.18 10.01 18.87 11.95C18.73 12.07 18.7 12.25 18.8 12.38C18.89 12.51 19.07 12.55 19.23 12.46C21.49 11.19 24.16 15.86 26.6 17.43C27.69 18.13 28.19 18.44 28.36 18.47C28.47 18.49 28.57 18.5 28.68 18.5C28.94 18.5 29.19 18.44 29.41 18.33C29.72 18.17 29.93 17.91 29.98 17.61C30.09 17 29.54 16.39 28.76 16.25L28.76 16.24ZM26.92 11.45C23.88 11.22 19.08 8.23 17.58 10.83C17.49 10.98 17.53 11.17 17.66 11.26C17.79 11.35 17.98 11.32 18.09 11.18C19.78 9.23 23.91 12.71 26.74 13.36C27.89 13.63 28.47 13.76 28.7 13.76C28.72 13.76 28.74 13.76 28.76 13.76C29.13 13.69 29.47 13.52 29.7 13.27C29.94 13.01 30.04 12.7 29.99 12.39C29.93 12.09 29.73 11.83 29.41 11.67C29.11 11.52 28.74 11.46 28.36 11.53C28.25 11.55 27.64 11.5 26.92 11.45ZM15.98 10.21C15.95 10.39 16.04 10.55 16.2 10.59C16.23 10.6 16.26 10.6 16.28 10.6C16.41 10.6 16.54 10.52 16.59 10.38C17.5 7.97 22.58 9.86 25.47 9.51C26.77 9.35 27.35 9.28 27.5 9.2C27.83 9.01 28.08 8.73 28.21 8.42C28.34 8.1 28.33 7.77 28.18 7.5C28.02 7.24 27.74 7.06 27.39 7.02C27.05 6.97 26.68 7.05 26.35 7.24C26.25 7.29 25.66 7.45 24.97 7.65C22.04 8.45 16.48 7.27 15.98 10.22L15.98 10.21ZM14.26 10.17C14.29 10.34 14.42 10.45 14.57 10.45C14.58 10.45 14.59 10.45 14.6 10.45C14.76 10.44 14.88 10.3 14.89 10.12C14.91 7.55 20.34 7.61 22.93 6.31C24.1 5.72 24.62 5.46 24.73 5.33C24.97 5.04 25.12 4.7 25.13 4.36C25.15 4.01 25.02 3.71 24.78 3.51C24.3 3.11 23.49 3.27 22.98 3.87C22.9 3.96 22.4 4.31 21.82 4.72C19.34 6.47 13.71 7.23 14.26 10.17L14.26 10.17ZM12.63 10.72C12.7 10.83 12.8 10.89 12.92 10.89C12.96 10.89 13 10.88 13.04 10.86C13.19 10.79 13.26 10.62 13.2 10.45C12.33 8.03 17.45 6.25 19.43 4.16C20.33 3.22 20.72 2.79 20.78 2.63C20.91 2.28 20.93 1.9 20.82 1.58C20.72 1.25 20.5 1.01 20.2 0.9C19.91 0.79 19.58 0.84 19.28 1.03C19 1.21 18.76 1.5 18.63 1.86C18.6 1.96 18.24 2.46 17.84 3.04C16.12 5.52 11.09 8.14 12.62 10.71L12.63 10.72Z"/></svg></i><svg viewBox="0 0 77.3 13.1" fill="#121212"><path d="M8.08 13.10L5.11 13.10L0.44 0L3.01 0L5.33 6.81Q5.66 7.83 6.04 9.16Q6.42 10.49 6.86 12.17L6.36 12.17Q6.80 10.46 7.17 9.14Q7.53 7.83 7.85 6.81L10.10 0L12.67 0M30.82 13.28Q29.10 13.28 27.74 12.48Q26.37 11.68 25.59 10.17Q24.80 8.67 24.80 6.56Q24.80 4.44 25.59 2.94Q26.37 1.43 27.74 0.63Q29.10-0.17 30.82-0.17Q32.54-0.17 33.89 0.63Q35.25 1.43 36.04 2.94Q36.82 4.44 36.82 6.56Q36.82 8.67 36.04 10.18Q35.25 11.68 33.89 12.48Q32.54 13.28 30.82 13.28M30.82 11.18Q31.88 11.18 32.71 10.64Q33.53 10.11 33.99 9.08Q34.46 8.05 34.46 6.56Q34.46 5.06 33.99 4.03Q33.53 2.99 32.71 2.46Q31.88 1.93 30.82 1.93Q29.75 1.93 28.92 2.47Q28.10 3 27.63 4.03Q27.16 5.07 27.16 6.56Q27.16 8.05 27.63 9.07Q28.10 10.10 28.92 10.64Q29.75 11.18 30.82 11.18M49.85 0L52.19 0L52.19 13.10L49.85 13.10M70.06 13.10L66.75 13.10L66.75 11.07L69.95 11.07Q71.32 11.07 72.24 10.56Q73.15 10.06 73.62 9.05Q74.09 8.05 74.09 6.53Q74.09 5.04 73.62 4.04Q73.15 3.04 72.25 2.54Q71.35 2.03 70.01 2.03L66.68 2.03L66.68 0L70.15 0Q72.10 0 73.50 0.79Q74.90 1.57 75.65 3.04Q76.40 4.50 76.40 6.53Q76.40 8.58 75.65 10.05Q74.90 11.53 73.48 12.31Q72.06 13.10 70.06 13.10M65.63 0L67.98 0L67.98 13.10L65.63 13.10"/></svg></div>
      <div class="abs panel">
        <img class="strip" src="${media}/strip-420.webp" data-width="420" data-sharp="${media}/strip.webp" alt="" width="210" height="200"><b class="t1">Void services</b><i></i><b class="t2">List</b>
        <ul><li>Malware Removal</li><li>Monitoring</li><li>System Recovery</li><li>Data Protection</li><li>Firewall Setup</li></ul>
        <img class="cube" src="${media}/cube-160.webp" data-width="160" data-sharp="${media}/cube.svg" alt="" width="79" height="97">
        <p>We detect, analyze, and eliminate malicious software, ensuring the safety of your systems, data, and operations.</p>
      </div>
      <div class="sheet">
        <h1 class="abs tag" id="title"><span>Eliminate threats.</span> <span>Protect what matters.</span></h1>
        <div class="abs switch" id="switch">
          <span class="fill"></span><span class="shade"></span><span class="say" aria-hidden="true">Scan my system</span><span class="slide"><span class="knob"></span></span>
          <input type="range" id="scan" min="0" max="100" value="100" step="1" aria-label="Scan my system, a demonstration" aria-valuetext="Scan finished">
        </div>
        <p class="abs note"><span>A demonstration. It does not read your computer.</span> <a href="#pricing"><span data-slot="cta">${cta}</span> <span data-slot="name">${name}</span></a></p>
      </div>
    </section>
  </div>

  <div class="about-track">
    <section class="about" id="about" aria-labelledby="about-title">
      <div class="wall" id="wall" aria-hidden="true">
        ${art(media, "4/5", { still: "p-dark-s.webp", width: 810, height: 1755, full: "p-dark.webp" }, { still: "w-dark-s.webp", width: 1600, height: 1300, full: "w-dark.webp" }, 'class="dark" alt="" loading="lazy"')}
        ${art(media, "4/5", { still: "p-lit-s.webp", width: 810, height: 1755, full: "p-lit.webp" }, { still: "w-lit-s.webp", width: 1600, height: 1300, full: "w-lit.webp" }, 'class="lit" alt="" loading="lazy"')}
        ${art(media, "4/5", { still: "p-shade-s.webp", width: 810, height: 1755, full: "p-shade.webp" }, { still: "w-shade-s.webp", width: 1600, height: 1300, full: "w-shade.webp" }, 'class="shadeface" alt="" loading="lazy"')}
        ${art(media, "4/5", { still: "p-face-s.webp", width: 810, height: 1755, full: "p-face.webp" }, { still: "w-face-s.webp", width: 1600, height: 1300, full: "w-face.webp" }, 'class="face" alt="" loading="lazy"')}
        ${art(media, "4/5", { still: "p-lime-s.webp", width: 810, height: 1755, full: "p-lime.webp" }, { still: "w-lime-s.webp", width: 1600, height: 1300, full: "w-lime.webp" }, 'class="lime" alt="" loading="lazy"')}
        <span class="night"></span>
      </div>
      <div class="state">
        <h2 id="about-title" class="set-in">Nothing gets through.</h2>
        <p class="after"><span data-slot="name">${name}</span> stands between your machines and everything that arrives. Each file is opened in the dark, taken apart and read to the end. If it means harm, that is where it stays.</p>
      </div>
    </section>
  </div>

  <div class="inside">
    <section class="features" id="features" aria-labelledby="features-title">
      <span class="lit" aria-hidden="true"></span>
      <div class="duty">
        <div>
          <h2 id="features-title" class="set-in">Five duties. No&nbsp;days off.</h2>
          <p class="lede after">Throw a switch to see what that one did last night.</p>
          <div class="set" role="group" aria-label="Filter the log by duty">
            <button class="job" type="button" aria-pressed="false" data-job="malware"><span class="fill"></span><span class="txt wait"><b>Malware Removal</b><small>Takes infected files apart, then proves they are gone.</small></span><span class="knob"></span></button>
            <button class="job" type="button" aria-pressed="false" data-job="monitor"><span class="fill"></span><span class="txt wait"><b>Monitoring</b><small>Watches every process, day and night.</small></span><span class="knob"></span></button>
            <button class="job" type="button" aria-pressed="false" data-job="recover"><span class="fill"></span><span class="txt wait"><b>System Recovery</b><small>Puts a machine back to its last clean hour.</small></span><span class="knob"></span></button>
            <button class="job" type="button" aria-pressed="false" data-job="data"><span class="fill"></span><span class="txt wait"><b>Data Protection</b><small>Locks what leaves, and keeps the only key with you.</small></span><span class="knob"></span></button>
            <button class="job" type="button" aria-pressed="false" data-job="wall"><span class="fill"></span><span class="txt wait"><b>Firewall Setup</b><small>Closes every door you never meant to open.</small></span><span class="knob"></span></button>
          </div>
        </div>
        <div class="log">
          <header class="wait">Scan log <span>Sample data</span></header>
          <div class="shot" aria-hidden="true"><img src="${media}/maw-550.webp" data-width="550" data-sharp="${media}/maw.webp" alt="" loading="lazy" width="1000" height="400"></div>
          <ol class="lines num" id="lines">${LOG.map(row).join("")}</ol>
          <button class="again wait" id="again" type="button"><i aria-hidden="true"></i>Play it again</button>
        </div>
      </div>
      <span class="dusk" aria-hidden="true"></span>
    </section>
  </div>

  <section class="pricing" id="pricing" aria-labelledby="pricing-title">
    <div class="in">
      <h2 id="pricing-title" class="set-in">How thick a wall?</h2>
      <div class="slab">
        <header><p>Every plan does all five duties. You choose how much it guards.</p>
          <label class="year"><span class="fill"></span><span class="shade2"></span><span class="on">Yearly, 2 months free</span><span class="off">Pay yearly, 2 months free</span><span class="knob"></span><input type="checkbox" role="switch" id="year" aria-label="Pay yearly, two months free"></label></header>
        <fieldset class="plans" id="plans"><legend class="sr">Choose a plan</legend>
          <span class="plate2" style="left:0;--n2:0;top:0"></span><span class="plate2" style="left:calc((100% + 10px) / 3);--n2:1"></span><span class="plate2" style="left:calc((100% + 10px) / 3 * 2);--n2:2"></span><span class="beam"></span>
          <label class="plan"><input type="radio" name="plan" value="Door"><span class="name">Door</span><span class="gear" aria-hidden="true"><img src="${media}/ring-lit-360.webp" data-width="360" data-sharp="${media}/ring-lit.webp" alt="" loading="lazy" width="600" height="600"><img class="hot" src="${media}/ring-lime-360.webp" data-width="360" data-sharp="${media}/ring-lime.webp" alt="" loading="lazy" width="600" height="600"><b class="num roll"><span data-m="0" data-y="0">$0</span></b></span><span class="per num" data-m="$0, for good" data-y="$0, for good">$0, for good</span><span class="what">One machine, scanned every night</span></label>
          <label class="plan"><input type="radio" name="plan" value="Wall" checked><span class="name">Wall</span><span class="gear" aria-hidden="true"><img src="${media}/ring-lit-360.webp" data-width="360" data-sharp="${media}/ring-lit.webp" alt="" loading="lazy" width="600" height="600"><img class="hot" src="${media}/ring-lime-360.webp" data-width="360" data-sharp="${media}/ring-lime.webp" alt="" loading="lazy" width="600" height="600"><b class="num roll"><span data-m="24" data-y="20">$24</span></b></span><span class="per num" data-m="$24 a month" data-y="$20 a month, $240 a year">$24 a month</span><span class="what">Ten machines, watched all the time</span></label>
          <label class="plan"><input type="radio" name="plan" value="Vault"><span class="name">Vault</span><span class="gear" aria-hidden="true"><img src="${media}/ring-lit-360.webp" data-width="360" data-sharp="${media}/ring-lit.webp" alt="" loading="lazy" width="600" height="600"><img class="hot" src="${media}/ring-lime-360.webp" data-width="360" data-sharp="${media}/ring-lime.webp" alt="" loading="lazy" width="600" height="600"><b class="num roll"><span data-m="90" data-y="75">$90</span></b></span><span class="per num" data-m="$90 a month" data-y="$75 a month, $900 a year">$90 a month</span><span class="what">A hundred machines, and a person on call</span></label>
        </fieldset>
        <div class="act"><p><span data-slot="name">${name}</span> is a fictional brand. Plans, prices and log lines are placeholders.</p><a href="${escapeHtml(value.href)}" id="apply"><span data-slot="cta">${cta}</span> <span class="roll"><span id="tier">Wall</span></span></a></div>
      </div>
    </div>
  </section>
</main>
<footer id="contact"><span><span data-slot="brand">${brand}</span>. Eliminate threats, protect what matters.</span><a href="mailto:hello@example.com">hello@example.com</a></footer>
</div>`;
}
export function mount(host, props = {}) {
    let current = props;
    // Left by EARLY_ARRIVAL: run() sets them again, and the copy the stage puts back on destroy must not have them.
    host.querySelector('[data-template="void"]')?.classList.remove("arrive", "hold");
    const stage = openStage(host, "void", () => render(props));
    const apply = () => {
        const value = values(current);
        stage.setText("brand", value.brand);
        stage.setText("name", short(value.brand));
        stage.setText("cta", value.cta);
        stage.$(".logo").setAttribute("aria-label", `${value.brand}, back to top`);
        stage.$("#apply").setAttribute("href", value.href);
    };
    apply();
    if (stage.alive) {
        run(stage, values(props).media);
        stage.on(stage.$("#apply"), "click", () => {
            const plan = stage.$(".plan input:checked").value;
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
const LEAN = .446; // how far the edge of the light leans, sideways per pixel down
function run(stage, media) {
    const { root, fx, $, $$ } = stage;
    const fine = matchMedia("(hover: hover) and (pointer: fine)").matches;
    /* ---------- Layout facts ---------- */
    const track = $(".hero"), page = $("#stage"), about = $("#about"), aboutTrack = $(".about-track"), wall = $("#wall");
    const inside = $(".inside"), features = $("#features"), pricing = $("#pricing"), contact = $("#contact"), bar = $("#bar");
    const upright = matchMedia("(max-aspect-ratio: 4/5)");
    const jobs = $$(".job");
    let vh = innerHeight, heroRun = 1, insideRun = 1, featW = 1, featH = 1;
    function measure() {
        root.classList.toggle("pin", fx); // the scene fills the screen at every shape, so the hero is always pinned
        const probe = document.createElement("div");
        probe.style.cssText = "position:fixed;visibility:hidden;height:100svh;width:0";
        root.append(probe);
        vh = probe.offsetHeight || innerHeight;
        probe.remove();
        heroRun = Math.max(1, track.offsetHeight - page.offsetHeight);
        insideRun = Math.max(1, inside.offsetHeight - features.offsetHeight);
        featW = features.offsetWidth;
        featH = features.offsetHeight;
        for (const job of jobs)
            job.style.setProperty("--go", job.clientWidth - $(".knob", job).offsetWidth - 12 + "px");
    }
    // Where each piece of text in Features ends, so it can wait until the edge of the light has passed it.
    let texts = [];
    function measureTexts() {
        const f = features.getBoundingClientRect();
        texts = $$(".wait", features).map((el) => {
            const range = document.createRange();
            range.selectNodeContents(el);
            const r = range.getBoundingClientRect();
            return { el, at: r.right - f.left + LEAN * (r.bottom - f.top) + 24 };
        });
    }
    /* ---------- Stills in two crops: the sharp file replaces the one that is shown, when it comes near the screen ---------- */
    const pictures = $$("picture > img"); // the image has the size; its <picture> has none
    const watcher = new IntersectionObserver((entries) => {
        for (const { target, isIntersecting } of entries) {
            if (!isIntersecting)
                continue;
            watcher.unobserve(target);
            const image = target, source = image.previousElementSibling;
            const shown = matchMedia(source.media).matches ? source : image, full = shown.dataset["full"];
            const width = Number(shown.dataset["width"]), height = Number(shown.dataset["height"]);
            if (!full || Math.max(image.clientWidth, image.clientHeight * width / height) * devicePixelRatio <= width)
                continue;
            delete shown.dataset["full"];
            stage.picture(full).then(() => {
                if (shown === image)
                    image.src = full;
                else
                    source.srcset = full;
            }, () => { });
        }
    }, { rootMargin: "100% 0px" });
    stage.cleanup(() => watcher.disconnect());
    function sharpenArt() {
        for (const picture of pictures) {
            watcher.unobserve(picture);
            watcher.observe(picture);
        }
    }
    /* ---------- Hero film ---------- */
    const film = $("#film"), ctx = film.getContext("2d"), scene = $("#scene"), scan = $("#scan"), box = $("#switch");
    const FROM = .02, TO = .9, CUT = .97; // past CUT the film cuts to the artboard, the way the designer's film ends
    const phone = matchMedia("(max-aspect-ratio: 7/10)").matches;
    const folder = `${media}/${phone ? "film-m" : "film"}/`;
    const FULL = phone ? 1080 : 2400; // how wide the full-size frames are
    const HD = devicePixelRatio >= 1.5 && !stage.saveData ? `${media}/${phone ? "film-hd-m" : "film-hd"}/` : ""; // one sharp frame, fetched only when the film rests
    const reel = { total: 0, intro: 0, frames: [], images: [], loaded: 0 };
    const top = root.getBoundingClientRect().top;
    let arriving = fx && location.hash.length < 2 && top >= -8 && top < innerHeight;
    let position = fx ? 0 : 1, drawn = "", state = "landed", dragging = false;
    let introReady = () => undefined;
    const introLoaded = new Promise((done) => { introReady = done; });
    async function loadReel() {
        if (!fx || stage.saveData)
            return introReady(false);
        const manifest = await stage.json(`${folder}manifest.json`);
        if (!manifest)
            return introReady(false); // not downloaded: the stills carry the page
        reel.frames = manifest.frames;
        reel.total = manifest.frames.length;
        reel.intro = manifest.intro;
        reel.images = new Array(reel.total);
        const get = async (i) => {
            try {
                reel.images[i] = await stage.picture(folder + manifest.frames[i]);
                reel.loaded++;
                if (!resting)
                    drawn = "";
                wake();
            }
            catch { /* a missing frame is skipped */ }
        };
        if (arriving)
            await Promise.all(Array.from({ length: reel.intro }, (_, i) => get(i)));
        introReady(true);
        const order = new Set(); // coarse to fine
        for (const step of [12, 6, 3, 1])
            for (let i = reel.intro; i < reel.total; i += step)
                order.add(i);
        const queue = [...order];
        const worker = async () => {
            for (let i = queue.shift(); i !== undefined && !stage.signal.aborted; i = queue.shift())
                await get(i);
        };
        await Promise.all(Array.from({ length: 6 }, worker));
    }
    const near = (i, by, low) => {
        for (let k = i; k >= low && k < reel.total; k += by)
            if (reel.images[k])
                return k;
        return -1;
    };
    function draw(f, low) {
        // Neighbouring frames are blended, so a slow scroll moves smoothly with half the frames.
        let a = near(Math.floor(f), -1, low), b = near(Math.ceil(f), 1, low);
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
        sizeFilm(A);
        paint(A, 1);
        if (t)
            paint(B, t); // both are opaque, so this is a true mix
    }
    function paint(image, alpha) { ctx.globalAlpha = alpha; ctx.drawImage(image, 0, 0, film.width, film.height); }
    let wanted = { w: 1, h: 1 }; // the scene's size in device pixels
    function measureFilm() { wanted = { w: scene.clientWidth * devicePixelRatio, h: scene.clientHeight * devicePixelRatio }; drawn = ""; }
    function sizeFilm(image) {
        const ratio = image.naturalWidth / image.naturalHeight, w = Math.round(Math.min(HD ? FULL : image.naturalWidth, Math.max(wanted.w, wanted.h * ratio))), h = Math.round(w / ratio);
        if (film.width !== w || film.height !== h) {
            film.width = w;
            film.height = h;
            ctx.imageSmoothingQuality = "high";
        } // sizing clears the canvas, so it only happens when the shown size changes
    }
    /* When the film has been still for a moment it eases onto the nearest real frame, and that one frame is fetched at full size. */
    let resting = false, nudge = 0, restTimer = 0, restRun = 0;
    const sharp = new Map();
    const indexAt = (p) => reel.intro + span(p, 0, .955) * (reel.total - 1 - reel.intro);
    function leaveRest() {
        clearTimeout(restTimer);
        restTimer = 0;
        if (resting) {
            resting = false;
            restRun++;
            drawn = "";
        }
    }
    function askRest() { if (!resting && !restTimer && state === "playing" && !arriving)
        restTimer = stage.later(() => void rest(), 120); }
    async function rest() {
        restTimer = 0;
        if (state !== "playing")
            return;
        const mine = ++restRun, f = indexAt(position), n = Math.round(f), from = nudge;
        resting = true;
        const ease = (ms, show) => new Promise((done) => {
            const start = performance.now();
            const step = (now) => {
                if (mine !== restRun)
                    return done(false);
                const t = clamp((now - start) / ms);
                show(smooth(t));
                if (t < 1)
                    stage.frame(step);
                else
                    done(true);
            };
            stage.frame(step);
        });
        const picture = HD ? sharpFrame(n) : null;
        const settled = await ease(140, (t) => { nudge = mix(from, n - f, t); draw(f + nudge, reel.intro); });
        if (!settled || !picture)
            return;
        const image = await picture;
        if (!image || mine !== restRun)
            return; // no sharp frame: the film's own stays
        const under = reel.images[near(n, -1, reel.intro)] ?? image;
        if (await ease(180, (t) => { paint(under, 1); paint(image, t); })) {
            drawn = "sharp";
            film.dataset["sharp"] = String(n);
        }
    }
    function sharpFrame(n) {
        const known = sharp.get(n);
        if (known)
            return known;
        const picture = stage.picture(HD + reel.frames[n]).catch(() => { sharp.delete(n); return null; });
        sharp.set(n, picture);
        const oldest = sharp.keys().next().value;
        if (sharp.size > 4 && oldest !== undefined)
            sharp.delete(oldest); // only the last few stay in memory
        return picture;
    }
    function setState(next) {
        if (next === state)
            return;
        state = next;
        page.classList.toggle("playing", next === "playing");
        page.classList.toggle("landed", next === "landed");
    }
    let spoken = "", knobAt = -1;
    function knob(p) {
        if (p !== knobAt) {
            knobAt = p;
            box.style.setProperty("--p", p.toFixed(4));
        }
        if (!dragging && !press)
            scan.value = String(Math.round(p * 100));
        const say = p < .02 ? "Ready to scan" : p < .3 ? "Scanning, first threat found" : p < .45 ? "Scanning, first threat swallowed" : p < .82 ? "Scanning, second threat found" : p < CUT ? "Scanning, second threat swallowed" : "Scan finished";
        if (say !== spoken) {
            spoken = say;
            scan.setAttribute("aria-valuetext", say + ". This is a demonstration.");
        }
    }
    function showFilm(p) {
        if (p !== position) {
            leaveRest();
            delete film.dataset["sharp"];
            nudge *= .75;
            if (Math.abs(nudge) < .02)
                nudge = 0;
        }
        position = p;
        const ready = reel.loaded > reel.intro + 5 || (!arriving && reel.loaded > 5);
        if (ready && p > .001 && !resting)
            draw(indexAt(p) + nudge, reel.intro);
        setState(p >= CUT || (!ready && p > .5) ? "landed" : p <= .003 || !ready ? "" : "playing");
        if (!dragging)
            knob(p < .002 ? 0 : p > .998 ? 1 : p);
    }
    // The page is moved for the visitor; any input of theirs takes it back at once.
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
    const scrollFor = (p) => stage.pageTop(track) + heroRun * mix(FROM, TO, p);
    function runScan() {
        if (!fx) {
            const on = state !== "landed";
            setState(on ? "landed" : "");
            position = on ? 1 : 0;
            return knob(position);
        }
        if (position > .9)
            rideTo(stage.pageTop(track), 1500);
        else
            rideTo(stage.pageTop(track) + heroRun * .94, 6400 * (1 - position * .8));
    }
    /* The switch: one native range. Dragging the knob drives the page; a click on the track runs the whole scan; arrows step it. */
    let press = null;
    stage.on(scan, "pointerdown", (e) => { press = { x: e.clientX, y: e.clientY, moved: false }; });
    stage.on(window, "pointermove", (e) => { if (press && Math.abs(e.clientX - press.x) > 6)
        press.moved = true; }, { passive: true });
    function slide() {
        if (press && !press.moved) {
            scan.value = String(Math.round(position * 100));
            return;
        } // the browser jumps to the pointer; the scan should run there instead
        const v = Number(scan.value) / 100;
        if (!fx) {
            setState(v >= .5 ? "landed" : "");
            position = v;
            return knob(v);
        }
        dragging = !!press;
        knob(v);
        scrollTo({ top: v === 0 ? stage.pageTop(track) : scrollFor(v), behavior: "instant" });
        wake();
    }
    stage.on(scan, "input", slide);
    const release = (e) => {
        if (!press)
            return;
        const p = press;
        press = null;
        dragging = false;
        wake();
        // A vertical swipe that starts on the switch ends in pointercancel: that is a scroll, not a click.
        if (e.type === "pointerup" && !p.moved && Math.abs(e.clientY - p.y) < 8 && scan.contains(e.target))
            runScan();
    };
    stage.on(window, "pointerup", release);
    stage.on(window, "pointercancel", release);
    const STEPS = { ArrowRight: 5, ArrowUp: 5, ArrowLeft: -5, ArrowDown: -5 };
    stage.on(scan, "keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            return runScan();
        }
        const by = STEPS[e.key];
        if (!by)
            return;
        e.preventDefault();
        scan.value = String(Number(scan.value) + by);
        slide();
    });
    stage.on(window, "keydown", (e) => {
        const hero = track.getBoundingClientRect();
        if (e.key === "Escape" && fx && hero.top < 0 && hero.bottom > vh * .5)
            rideTo(stage.pageTop(track), 1500);
    });
    /* ---------- Arrival: capsule and switch in the dark, a lime line parts, the wall opens and the light swings on ---------- */
    function endArrival() {
        if (!arriving)
            return;
        arriving = false;
        root.classList.remove("arrive", "hold");
        drawn = "";
        setState("");
        wake();
    }
    function arrive() {
        root.classList.add("arrive", "hold");
        let n = 0;
        for (const line of $$(".tag > span")) {
            const text = line.textContent ?? "";
            line.setAttribute("aria-label", text);
            line.setAttribute("role", "text");
            line.innerHTML = text.split(" ").map((word) => `<span aria-hidden="true" style="display:inline-block">${[...word].map((c) => `<i style="--i:${n++}">${escapeHtml(c)}</i>`).join("")}</span>`).join(" ");
        }
        const late = new Promise((done) => { stage.later(() => done(false), 1800); });
        void Promise.race([introLoaded, late]).then((ok) => {
            if (!arriving || stage.signal.aborted)
                return;
            root.classList.remove("hold");
            const start = performance.now();
            const step = (now) => {
                if (!arriving)
                    return;
                const t = now - start;
                if (t < 2250) {
                    if (ok) {
                        setState("playing");
                        draw(smooth(span(t, 800, 2150)) * (reel.intro - 1), 0);
                    }
                }
                else
                    setState("");
                if (t < 2900)
                    stage.frame(step);
                else
                    endArrival();
            };
            stage.frame(step);
        });
        for (const type of ["wheel", "touchmove", "keydown"])
            stage.on(window, type, endArrival, { once: true, passive: true });
        stage.on(scan, "pointerdown", endArrival, { once: true });
    }
    /* ---------- The crossing: the light goes out across About, the O flares in the dark, the light returns across Features ---------- */
    // The edge of the light is a flat sheet, so it meets the letters' faces further along than the wall behind them.
    // These numbers are the scene's camera and sun; with them the two edges move as they would in it.
    const DEEP = 170, SHIFT = { x: DEEP * .62 / .47, y: -DEEP * .66 / .47 };
    const WIDE = { w: 1600, h: 1300, ex: 480, ey: 676, far: 2100, rest: 1428 }, TALL = { w: 900, h: 1950, ex: 270, ey: 1014, far: 2300, rest: 1240 };
    let lastX = null;
    function light(x0) {
        if (x0 === lastX)
            return;
        lastX = x0;
        const b = upright.matches ? TALL : WIDE, m = b.far / (b.far - DEEP);
        const face = (y) => { const py = b.ey + (y - b.ey) / m; return b.ex + (x0 + SHIFT.x - LEAN * (py - SHIFT.y) - b.ex) * m; };
        const pc = (x) => (x / b.w * 100).toFixed(2) + "%";
        wall.style.setProperty("--a", pc(x0));
        wall.style.setProperty("--b", pc(x0 - LEAN * b.h));
        wall.style.setProperty("--fa", pc(face(0)));
        wall.style.setProperty("--fb", pc(face(b.h)));
    }
    function cross(t, come) {
        // 0 to .24 is for reading.
        const b = upright.matches ? TALL : WIDE, out = smooth(span(t, .24, .5));
        light(mix(b.rest + 420 * (1 - come), -300, out));
        about.classList.toggle("dim", out > .02);
        const flare = smooth(span(t, .44, .5)) * (1 - smooth(span(t, .6, .655)));
        wall.style.setProperty("--flare", flare.toFixed(3));
        wall.style.setProperty("--gone", smooth(span(t, .58, .66)).toFixed(3));
        const awake = t >= .66, crossing = awake && t < .985;
        features.classList.toggle("awake", awake);
        features.classList.toggle("crossing", crossing);
        if (!crossing)
            return;
        const x = mix(-40, featW + LEAN * featH + 40, smooth(span(t, .675, .98)));
        features.style.setProperty("--x", x.toFixed(1));
        features.style.setProperty("--y", (x - LEAN * featH).toFixed(1));
        for (const { el, at } of texts)
            el.classList.toggle("on", x > at);
    }
    /* ---------- Things that happen once ---------- */
    let waiting = fx ? $$(".set-in, .after") : [];
    function reveal(t) {
        if (!waiting.length)
            return;
        const now = waiting.filter((el) => {
            const own = el.getBoundingClientRect(), parent = el.parentElement?.getBoundingClientRect() ?? own;
            return (t > .85 || !features.contains(el)) && parent.top < vh * .82 && own.top < vh && own.bottom > 0;
        });
        for (const el of now)
            el.classList.add("seen");
        if (now.length)
            waiting = waiting.filter((el) => !now.includes(el));
    }
    /* ---------- Features: the log. Lines arrive in turn, once, and get their lime mark when they are done ---------- */
    const list = $("#lines");
    let turnOfLog = 0, started = !fx;
    function play(job) {
        const mine = ++turnOfLog, rows = LOG.filter((line) => !job || line[1] === job).map(row);
        if (!fx) {
            list.innerHTML = rows.join("");
            return;
        }
        list.replaceChildren();
        const next = () => {
            const line = mine === turnOfLog ? rows.shift() : undefined;
            if (!line)
                return;
            list.insertAdjacentHTML("beforeend", line);
            stage.later(next, job ? 340 : 460);
        };
        next();
    }
    if (fx)
        list.replaceChildren(); // the markup has them all; they arrive when Features does
    for (const job of jobs)
        stage.on(job, "click", () => {
            const on = job.getAttribute("aria-pressed") !== "true";
            started = true;
            for (const other of jobs)
                other.setAttribute("aria-pressed", String(other === job && on));
            play(on ? job.dataset["job"] : undefined);
        });
    stage.on($("#again"), "click", () => play(jobs.find((job) => job.getAttribute("aria-pressed") === "true")?.dataset["job"]));
    /* ---------- Navigation ---------- */
    const nav = $("nav", bar), menu = $(".menu", bar), key = $(".key", bar);
    const links = new Map($$(".links a", bar).map((a) => [a.hash.slice(1), a]));
    let shown, opened = false, past = false;
    const openBar = () => { bar.classList.toggle("open", opened || past); menu.setAttribute("aria-expanded", String(opened)); };
    // Under a mouse the capsule opens by itself. The menu mark stays in place, unseen, for a moment longer, so a click aimed at it cannot hit a link.
    let arm = 0;
    stage.on(nav, "pointerenter", (e) => { if (e.pointerType === "mouse")
        arm = stage.later(() => bar.classList.add("armed"), 320); });
    stage.on(nav, "pointerleave", () => { clearTimeout(arm); bar.classList.remove("armed"); });
    stage.on(menu, "click", () => { opened = !opened; openBar(); });
    function setCurrent(id) {
        if (id === shown)
            return;
        shown = id;
        links.forEach((a, k) => { if (k === id)
            a.setAttribute("aria-current", "true");
        else
            a.removeAttribute("aria-current"); });
        bar.classList.toggle("has", !!id);
        if (id)
            key.style.translate = [...links.keys()].indexOf(id) * 100 + "% 0";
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
            endArrival();
            opened = false;
            openBar();
            stage.visit(id);
            goTo(id, true);
            const target = root.querySelector(`#${id}`);
            if (target) {
                target.tabIndex = -1;
                target.focus({ preventScroll: true });
            }
        });
    // Features waits, unseen, behind About. A keyboard that reaches into it brings the page along.
    stage.on(features, "focusin", (e) => { if (e.target !== features && !features.classList.contains("awake"))
        goTo("features", false); });
    stage.on(window, "popstate", () => goTo(location.hash.slice(1), false));
    /* ---------- One loop: reads the scroll, writes the page, sleeps when nothing moves ---------- */
    let frame = 0;
    const wake = () => { if (!frame)
        frame = stage.frame(tick); };
    function tick() {
        frame = 0;
        let busy = false;
        const whole = root.getBoundingClientRect(), hero = track.getBoundingClientRect(), a = about.getBoundingClientRect(), i = inside.getBoundingClientRect(), price = pricing.getBoundingClientRect().top;
        root.classList.toggle("away", whole.bottom <= 0 || whole.top >= vh);
        if (fx && !arriving && hero.bottom > -vh) {
            const target = span(-hero.top / heroRun, FROM, TO);
            const next = Math.abs(target - position) < .0012 ? target : position + (target - position) * (dragging ? .32 : .18);
            if (next !== position || (!drawn && !resting))
                showFilm(next);
            if (next === target)
                askRest();
            busy ||= next !== target;
        }
        const t = fx ? clamp(-i.top / insideRun) : 1;
        if (fx) {
            cross(t, smooth(span(vh - a.top, vh * .3, vh)));
            reveal(t);
            if (!started && t > .9) {
                started = true;
                play();
            }
        }
        setCurrent(price < vh * .5 ? "pricing" : (fx ? t > .66 : i.top < vh * .5) ? "features" : a.top < vh * .35 ? "about" : null);
        if (past !== (hero.bottom < vh * .35)) {
            past = !past;
            bar.classList.toggle("past", past);
            openBar();
        }
        if (busy)
            wake();
    }
    stage.on(window, "scroll", () => {
        if (arriving && root.getBoundingClientRect().top < -8)
            endArrival();
        wake();
    }, { passive: true });
    /* ---------- Pricing: the light moves to the slab you choose; its ring turns one notch ---------- */
    const tier = $("#tier"), plans = $("#plans"), radios = $$(".plan input"), year = $("#year");
    const rolls = new Map();
    async function roll(el, text) {
        if (el.textContent === text)
            return;
        const mine = (rolls.get(el) ?? 0) + 1;
        rolls.set(el, mine);
        for (const animation of el.getAnimations())
            animation.cancel();
        if (fx)
            await el.animate({ transform: ["none", "translateY(-115%)"] }, { duration: 140, easing: "cubic-bezier(.65, 0, .35, 1)", fill: "forwards" }).finished.catch(() => undefined);
        if (mine !== rolls.get(el) || stage.signal.aborted)
            return;
        el.textContent = text;
        for (const animation of el.getAnimations())
            animation.cancel();
        if (fx)
            el.animate({ transform: ["translateY(115%)", "none"] }, { duration: 320, easing: "cubic-bezier(.16, 1, .3, 1)" });
    }
    let turn = 0;
    function choose() {
        const n = radios.findIndex((radio) => radio.checked), chosen = radios[n];
        if (!chosen)
            return;
        plans.style.setProperty("--i", String(n));
        chosen.parentElement?.style.setProperty("--turn", String(++turn));
        void roll(tier, chosen.value);
    }
    function bill() {
        const period = year.checked ? "y" : "m";
        for (const el of $$(".gear [data-m]"))
            void roll(el, "$" + el.dataset[period]);
        for (const el of $$(".per"))
            el.textContent = el.dataset[period] ?? "";
    }
    for (const radio of radios)
        stage.on(radio, "change", choose);
    stage.on(year, "change", bill);
    // A browser may bring back an earlier choice when the page is reloaded.
    const chosen = radios.findIndex((radio) => radio.checked);
    plans.style.setProperty("--i", String(chosen));
    tier.textContent = radios[chosen]?.value ?? tier.textContent;
    if (year.checked)
        bill();
    /* ---------- Start ---------- */
    function layout() { leaveRest(); measureFilm(); measure(); measureTexts(); sharpenArt(); lastX = null; wake(); }
    if (arriving)
        arrive();
    layout();
    if (fx)
        setState("");
    knob(position);
    let width = innerWidth;
    // A phone's address bar only changes the height: ignore that, so the page never jumps mid-scroll.
    stage.on(window, "resize", () => { if (innerWidth !== width || fine) {
        width = innerWidth;
        layout();
    } });
    stage.fontsReady(layout);
    stage.sharpen();
    void loadReel();
    stage.loaded(() => stage.frame(() => goTo(location.hash.slice(1), false)));
}
