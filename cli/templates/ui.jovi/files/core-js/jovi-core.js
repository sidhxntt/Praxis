/**
 * JOVI · landing page for an AI support droid.
 *
 * As the visitor scrolls, a glossy droid nods and its eyes light up (a film of
 * 70 frames); the small card from the hero then grows over the page and is cut
 * into the three instruments of Features. A conversation that answers, a
 * control for the queue's mood and piles of balls for the plans carry the rest.
 *
 * render() is its whole markup as HTML (pure; it runs on the server), mount()
 * starts the film and the events on it, and the wrappers beside this file do
 * nothing else.
 */
import { EARLY_MOTION, escapeHtml, openStage, resetCss } from "./template-kit";
export const DEFAULTS = {
    brand: "jovi",
    cta: "Start work with",
    href: "#contact",
    media: "/templates-media/jovi",
};
const CSS = `
/* The Latin file comes last, so the space is its own: otherwise "ones. You" loses its kerning. */
@font-face{font-family:"Outfit";font-style:normal;font-weight:100 900;font-display:swap;src:url("/fonts/outfit/outfit-latin-ext-wght-normal.woff2") format("woff2");unicode-range:U+D,U+20,U+A0,U+100-107,U+10A-113,U+116-11B,U+11E-123,U+126-127,U+12A-12B,U+12E-130,U+132-133,U+136-137,U+139-13E,U+141-148,U+14A-14D,U+150-151,U+154-15B,U+15E-161,U+164-165,U+16A-17E,U+1CD-1CE,U+218-21B,U+237,U+2BC,U+2C7,U+2DD,U+300-301,U+303-304,U+308,U+1E80-1E85,U+1E9E,U+1EF2-1EF3}
@font-face{font-family:"Outfit";font-style:normal;font-weight:100 900;font-display:swap;src:url("/fonts/outfit/outfit-latin-wght-normal.woff2") format("woff2");unicode-range:U+D,U+20-7E,U+A0-AC,U+AE-FF,U+131,U+152-153,U+2BC,U+2C6,U+2DA,U+2DC,U+300-301,U+303-304,U+308,U+2013-2014,U+2018-201A,U+201C-201E,U+2022,U+2026,U+2039-203A,U+2044,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215}
@keyframes jovi-drop { from { translate: 0 -110%; } }
@keyframes jovi-wake { from { opacity: 0; scale: .62; } }
@keyframes jovi-from-left { from { opacity: 0; translate: -9vw 0; } }
@keyframes jovi-from-right { from { opacity: 0; translate: 9vw 0; } }
@keyframes jovi-fade { from { opacity: 0; } }
@keyframes jovi-flip { from { transform: scaleX(-1); opacity: 0; } 45% { opacity: 1; } }
[data-template="jovi"] {
  & {
    --ground: #cbcbcb; --panel: #eaeaea; --ink: #000; --soft: #4a4a4a; --orange: #e35111; --night: #0b0b0b;
    /* The orange a shade deeper than the ball's: small white text on it passes 4.5 : 1. */
    --button: #d44413;
    --arrive: cubic-bezier(.16, 1, .3, 1); --cross: cubic-bezier(.65, 0, .35, 1);
    --gutter: max(20px, 2.5vw); --round: clamp(22px, 1.9vw, 32px);
  }
  * { box-sizing: border-box; margin: 0; }
  & { -webkit-text-size-adjust: 100%; }
  & { background: var(--ground); color: var(--ink); font-family: "Outfit", ui-sans-serif, system-ui, sans-serif; line-height: 1.3; letter-spacing: -.02em; -webkit-font-smoothing: antialiased; overflow-x: clip; }
  a { color: inherit; } button { font: inherit; letter-spacing: inherit; }
  img, svg, canvas { display: block; } img { height: auto; }
  h1, h2, h3, p { font-weight: inherit; }
  .hush { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  :focus-visible { outline: 3px solid #000; outline-offset: 4px; border-radius: 8px; }
  [tabindex="-1"]:focus { outline: none; }
  h2 { font-weight: 500; font-size: clamp(38px, 4.9vw, 84px); line-height: .94; letter-spacing: -.045em; text-wrap: balance; }

  /* ---------- Navbar: the artboard's own hanging panel, and its orange button ---------- */
  .bar { position: fixed; z-index: 30; inset: 0 0 auto; height: 0; font-weight: 500; font-size: clamp(15.5px, 1.125vw, 20px); letter-spacing: -.03em; --h: clamp(52px, 3.75vw, 72px); }
  .panel, .start { position: absolute; top: 0; height: var(--h); border-radius: 0 0 14px 14px; }
  .panel { left: 2.5vw; width: 62.94vw; background: var(--panel); display: flex; align-items: center; padding: 0 max(16px, 1.25vw); }
  .panel::after { content: ""; position: absolute; inset: 0; z-index: -1; border-radius: inherit; box-shadow: 0 14px 30px -18px rgb(0 0 0 / .45); opacity: 0; transition: opacity .4s; }
  &.past .panel::after { opacity: 1; }
  .logo { display: flex; align-items: center; gap: .5em; height: 44px; }
  .logo .icon { width: max(28px, 2.125vw); height: auto; } .logo .word { height: max(17px, 1.25vw); width: auto; overflow: visible; }
  .menu { position: absolute; left: 50.9%; display: flex; gap: max(20px, 1.875vw); }
  .menu a { text-decoration: none; padding: 12px 0; } .menu a:hover { opacity: .6; }
  .grid4 { position: absolute; right: max(16px, 1.25vw); width: 15px; height: 15px; }
  .marker { position: absolute; left: 0; top: 50%; width: 9px; height: 9px; margin-top: -4.5px; border-radius: 50%; background: radial-gradient(circle at 36% 30%, #ff9c6e, var(--orange) 45%, #8f2c04); pointer-events: none; opacity: 0; }
  .start { left: 77.375vw; width: 20.125vw; background: var(--button); color: #fff; text-decoration: none; display: flex; align-items: center; justify-content: space-between; padding: 0 max(16px, 1.25vw); }
  .start svg { width: max(18px, 1.22vw); height: auto; rotate: -90deg; }
  .start:hover { background: #bd3a0d; }

  /* ---------- The small card: the same part in the hero, in About and at the start of the crossing ---------- */
  .card95 { position: relative; width: calc(322 * var(--c)); height: calc(170 * var(--c)); border-radius: calc(30 * var(--c)); background: var(--panel); }
  .card95 .pic { position: absolute; left: calc(10 * var(--c)); top: calc(10 * var(--c)); width: calc(150 * var(--c)); height: calc(150 * var(--c)); border-radius: calc(20 * var(--c)); }
  .card95 .num { position: absolute; left: calc(30.5 * var(--c)); top: calc(143.5 * var(--c)); width: calc(118 * var(--c)); height: calc(77 * var(--c)); transform-origin: 0 0; rotate: -90deg; fill: #fff; overflow: visible; }
  .cap95 { white-space: nowrap; font-weight: 500; line-height: 1; letter-spacing: -.04em; }
  .card95 .cap95 { position: absolute; left: calc(150 * var(--c)); top: calc(45 * var(--c)); font-size: calc(20 * var(--c)); }

  /* ---------- Hero: the artboard, 1600 x 1000 ---------- */
  .hero { container-type: inline-size; }
  .stage { position: relative; width: 100cqw; overflow: hidden; background: var(--ground); display: grid; align-items: center; isolation: isolate; --u: calc(100cqw / 1600); }
  .board { position: relative; width: 100cqw; height: calc(1000 * var(--u)); }
  .board > * { position: absolute; }
  .scene { left: 0; top: 0; width: calc(1600 * var(--u)); height: calc(1000 * var(--u)); pointer-events: none; }
  .scene > * { position: absolute; left: 0; top: 0; width: 100%; height: 100%; }
  .scene .asleep, .scene canvas { opacity: 0; }
  .word svg { width: 100%; height: auto; overflow: visible; }
  .w-jovi { left: calc(40 * var(--u)); top: calc(300 * var(--u)); width: calc(374 * var(--u)); }
  .w-bot { left: calc(1168 * var(--u)); top: calc(450 * var(--u)); width: calc(392 * var(--u)); }
  .say { left: calc(211 * var(--u)); top: calc(220 * var(--u)); font-weight: 500; font-size: calc(30 * var(--u)); line-height: 1; letter-spacing: -.04em; }
  .say i { display: inline-block; font-style: normal; }
  .down { left: calc(211 * var(--u)); top: calc(730 * var(--u)); font-weight: 500; font-size: max(15px, calc(20 * var(--u))); line-height: 1; letter-spacing: -.04em; text-decoration: none; }
  .down::before { content: ""; position: absolute; inset: -14px -18px; }
  .down svg { width: calc(30 * var(--u)); height: calc(30 * var(--u)); rotate: 90deg; margin: calc(34 * var(--u)) 0 0 calc(0 * var(--u)); }
  .stage .card95 { --c: max(var(--u), .84px); right: calc(40 * var(--u)); top: calc(730 * var(--u)); }

  /* ---------- About: the droid at work. A live conversation whose older lines dissolve upwards ---------- */
  .about { position: relative; min-height: 100svh; overflow: hidden; background: var(--ground); display: grid; grid-template-columns: minmax(0, 41fr) minmax(0, 59fr); column-gap: clamp(28px, 5vw, 96px); padding: calc(clamp(52px, 3.75vw, 72px) + clamp(40px, 5vw, 84px)) var(--gutter) var(--gutter); }
  .tell { display: flex; flex-direction: column; justify-content: space-between; gap: 40px; }
  .tell p.body { margin-top: clamp(18px, 1.9vw, 30px); max-width: 25em; font-size: clamp(17px, 1.3vw, 22px); line-height: 1.35; color: #2b2b2b; }
  .about .card95 { --c: clamp(.98px, .0764vw, 1.35px); }
  .talk { position: relative; min-height: 0; display: flex; flex-direction: column; border-radius: calc(var(--round) * 1.3); padding: 0 clamp(22px, 2.6vw, 44px) clamp(22px, 2.2vw, 36px); background: linear-gradient(180deg, rgb(234 234 234 / 0) 0%, rgb(234 234 234 / .75) 38%, var(--panel) 62%); }
  .log { flex: 1 1 0; min-height: 300px; overflow: hidden; display: flex; flex-direction: column; justify-content: flex-end; -webkit-mask-image: linear-gradient(180deg, transparent 3%, rgb(0 0 0 / .2) 22%, #000 58%); mask-image: linear-gradient(180deg, transparent 3%, rgb(0 0 0 / .2) 22%, #000 58%); }
  .log ol { list-style: none; padding: 0; }
  .log li { display: grid; grid-template-columns: clamp(58px, 5.4vw, 92px) minmax(0, 1fr); padding: clamp(9px, .85vw, 15px) 0; font-weight: 500; font-size: clamp(20px, 1.95vw, 34px); line-height: 1.12; letter-spacing: -.035em; }
  .log li small { font-size: clamp(15px, 1.05vw, 18px); line-height: 1; padding-top: .36em; letter-spacing: -.02em; color: var(--soft); }
  .log li.you { color: #5b5b5b; }
  .log li .ball { width: 1.35em; margin: -.16em 0 -.16em -.18em; }
  .ask { border: 0; padding: clamp(16px, 1.6vw, 26px) 0 0; display: none; flex-wrap: wrap; gap: 8px; border-top: 1.5px solid rgb(0 0 0 / .14); margin-top: clamp(12px, 1.2vw, 20px); }
  /* Buttons that need the script appear with it. */
  &:is(.fx, [data-ready]) .ask { display: flex; }
  .ask legend { float: left; width: 100%; font-size: 15px; color: var(--soft); margin-bottom: 6px; padding: 0; }
  .ask button { min-height: 46px; padding: 0 18px; border: 0; border-radius: 14px; background: #000; color: #fff; font-size: 16px; font-weight: 500; cursor: pointer; transition: background-color .2s; }
  .ask button:hover { background: var(--button); } .ask button[aria-disabled="true"] { background: #6b6b6b; cursor: default; }

  /* ---------- Features: three instruments, bedded in the droid's black ---------- */
  .features { position: relative; min-height: 100svh; background: var(--night); color: #fff; padding: calc(clamp(52px, 3.75vw, 72px) + clamp(24px, 2.6vw, 48px)) var(--gutter) var(--gutter); display: flex; flex-direction: column; gap: clamp(20px, 2.2vw, 40px); }
  .features header { display: grid; grid-template-columns: minmax(0, 41fr) minmax(0, 59fr); align-items: end; column-gap: 14px; }
  .features h2 { font-size: clamp(38px, 4.4vw, 76px); }
  .features header p { font-size: clamp(17px, 1.25vw, 21px); color: #c9c9c9; max-width: 27em; padding-left: clamp(0px, 1.6vw, 28px); }
  .tiles { flex: 1; display: grid; gap: 14px; grid-template-columns: minmax(0, 41fr) minmax(0, 59fr); grid-template-rows: minmax(250px, 53fr) minmax(230px, 47fr); }
  .tile { position: relative; border-radius: var(--round); --pad: clamp(20px, 1.8vw, 32px); padding: var(--pad); color: #000; }
  .tile h3 { font-weight: 500; font-size: clamp(18px, 1.4vw, 24px); line-height: 1.1; letter-spacing: -.035em; }
  /* The light on a tile is its own layer: the landing pieces are flat, and the light then comes up on them. */
  .tile { isolation: isolate; } .tile::before { content: ""; position: absolute; inset: 0; z-index: -1; border-radius: inherit; background: var(--sheen, none); }
  .t-lens { grid-row: 1 / 3; background: #cecece; --sheen: linear-gradient(170deg, #e4e4e4, #b9b9b9); display: flex; flex-direction: column; justify-content: space-between; min-height: 480px; }
  .t-bars { background: var(--panel); } .t-mood { background: var(--orange); --sheen: linear-gradient(165deg, #ef6a26, var(--orange) 45%, #cf4207); display: flex; flex-direction: column; justify-content: space-between; }
  .t-lens p { font-size: clamp(16px, 1.2vw, 20px); line-height: 1.25; max-width: 19em; color: #1e1e1e; }
  .dial { position: absolute; left: 50%; top: 48%; width: min(78%, 60svh, 620px); aspect-ratio: 1; translate: -50% -50%; }
  .dial .marks { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
  .lens { position: absolute; inset: 11%; clip-path: inset(0 round 50%); }
  .lens .zoom { position: absolute; inset: 0; transform-origin: 0 0; }
  /* The dial shows the card's picture closer up, with the pupil in the middle. */
  .lens img { position: absolute; left: -10.98%; top: -16.3%; width: 135.3%; height: 135.3%; max-width: none; } .lens .asleep { opacity: 0; }
  .rim { position: absolute; inset: 11%; border-radius: 50%; box-shadow: inset 0 0 0 1.5px rgb(255 255 255 / .75), inset 0 -20px 50px rgb(0 0 0 / .35), 0 34px 50px -26px rgb(0 0 0 / .65); pointer-events: none; }
  .hour { position: absolute; inset: 0; rotate: calc(var(--hour, 14.5) * 15deg); } .hour img { position: absolute; left: 50%; top: -5.5%; width: 13.5%; translate: -50% 0; }
  .t-bars .n { position: absolute; left: var(--pad); bottom: calc(var(--pad) + 4px); width: clamp(150px, 17.6vw, 300px); aspect-ratio: 118 / 77; }
  .t-bars .n svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; } .t-bars .n .white { fill: #fff; opacity: 0; }
  .t-bars .cap95 { position: absolute; left: calc(var(--pad) + clamp(150px, 17.6vw, 300px) + 20px); bottom: var(--pad); font-size: clamp(16px, 1.4vw, 24px); }
  .week { position: absolute; right: var(--pad); top: var(--pad); bottom: var(--pad); width: 36%; display: grid; grid-template-columns: repeat(7, 1fr); gap: 7px; align-items: end; }
  .week span { position: relative; display: flex; flex-direction: column; justify-content: flex-end; height: 100%; font-size: 14px; text-align: center; color: var(--soft); }
  .week i { display: block; height: calc(var(--v) * (100% - 24px)); margin-bottom: 6px; border-radius: 9px; background: linear-gradient(180deg, var(--orange) 0%, #f0834f 26%, #f5cdb9 58%, #dcdcdc 82%); }
  .capsule { position: relative; height: clamp(92px, 9.2vw, 164px); border-radius: 999px; container-type: inline-size; overflow: hidden; background: linear-gradient(180deg, #fff 0%, #ecebea 32%, #d9d6d4 78%, #f6f3f1 100%); box-shadow: inset 0 2px 1px #fff, inset 0 -14px 26px rgb(120 40 10 / .28), inset 0 10px 24px rgb(0 0 0 / .12), 0 26px 40px -24px rgb(60 14 0 / .8); --b: clamp(76px, 7.6vw, 138px); --pos: calc(var(--m, .08) * (100cqw - var(--b) - 18px) + 9px); }
  .capsule .glow { position: absolute; left: 0; top: 50%; width: calc(var(--b) * 3.4); aspect-ratio: 1.5; margin: calc(var(--b) * -1.13) 0 0 calc(var(--b) * -1.2); background: radial-gradient(closest-side, rgb(255 106 46 / .95), rgb(255 130 80 / .55) 45%, transparent); translate: var(--pos) 0; }
  .capsule .ball { position: absolute; left: 0; top: 50%; width: var(--b); margin-top: calc(var(--b) / -2); translate: var(--pos) 0; rotate: calc(var(--m, .08) * 300deg); }
  .capsule::after { content: ""; position: absolute; left: 4%; right: 4%; top: 7%; height: 26%; border-radius: 999px; background: linear-gradient(180deg, rgb(255 255 255 / .9), rgb(255 255 255 / 0)); pointer-events: none; }
  .capsule input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: grab; z-index: 2; touch-action: pan-y; }
  .capsule:has(:focus-visible) { outline: 3px solid #000; outline-offset: 4px; }
  .t-mood .head { display: flex; justify-content: space-between; gap: 20px; } .t-mood output { font-weight: 500; font-size: clamp(18px, 1.4vw, 24px); line-height: 1.1; letter-spacing: -.035em; }
  .t-mood .then { font-weight: 500; font-size: clamp(16px, 1.25vw, 21px); line-height: 1.2; min-height: 1.2em; }
  .pieces { display: none; }

  /* ---------- Pricing: one ball is one chat at a time ---------- */
  .pricing { position: relative; background: linear-gradient(180deg, #d9d9d9, var(--ground) 40%); padding: clamp(96px, 8.6vw, 150px) var(--gutter) 0; overflow: hidden; }
  .pricing .top { display: grid; grid-template-columns: minmax(0, 59fr) minmax(0, 41fr); align-items: end; gap: 14px; }
  .pricing .top p { font-size: clamp(17px, 1.25vw, 21px); color: #2b2b2b; max-width: 25em; }
  .plans { border: 0; padding: 0; margin: clamp(28px, 3.2vw, 56px) 0 0; display: grid; grid-template-columns: 27fr 32fr 41fr; gap: 14px; min-width: 0; }
  .plan { position: relative; display: flex; flex-direction: column; min-height: clamp(440px, 36vw, 620px); padding: clamp(20px, 1.8vw, 32px); border-radius: var(--round); background: linear-gradient(180deg, #fff 0%, #fdf6f2 45%, #fbd9c8 100%); cursor: pointer; overflow: hidden; -webkit-tap-highlight-color: transparent; }
  .plan input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; z-index: 3; }
  .plan::after { content: ""; position: absolute; inset: 0; border-radius: inherit; box-shadow: inset 0 0 0 3px #000; opacity: 0; transition: opacity .25s; pointer-events: none; }
  .plan:has(:checked)::after { opacity: 1; } .plan:has(:focus-visible) { outline: 3px solid #000; outline-offset: 5px; }
  .plan .name { font-weight: 500; font-size: clamp(18px, 1.4vw, 24px); display: flex; justify-content: space-between; align-items: center; letter-spacing: -.035em; }
  .plan .eye { width: 26px; height: 26px; border-radius: 50%; border: 6px solid #000; background: #8d8d8d; transition: background-color .3s; } .plan :checked ~ .name .eye { background: #ff8a56; }
  .plan .cost { font-weight: 500; font-size: clamp(50px, 5.2vw, 90px); line-height: 1; letter-spacing: -.055em; margin-top: .14em; }
  .plan .cost small { font-size: 17px; letter-spacing: -.02em; margin-left: 8px; color: var(--soft); }
  .plan .what { font-size: clamp(16px, 1.15vw, 19px); line-height: 1.3; color: #2b2b2b; max-width: 17em; margin-top: 10px; text-wrap: balance; }
  .pile { position: absolute; left: 0; right: 0; bottom: 0; aspect-ratio: var(--ar); }
  .pile span { position: absolute; left: calc(var(--x) * 1%); bottom: calc(var(--y) * 1%); width: calc(var(--w) * 1%); aspect-ratio: 1; }
  .pile img { width: 100%; height: 100%; rotate: var(--r); }
  /* Switched on, a ball shows the same warm disc as the droid's eyes. */
  .pile span::after { content: ""; position: absolute; inset: 20%; border-radius: 50%; background: radial-gradient(circle, #ffa67c 0 30%, #ff9464 47%, #ffc4a6 49.5%, rgb(40 8 0 / .82) 51% 55%, rgb(255 140 90 / .8) 56.5% 58%, rgb(40 8 0 / .6) 59.5% 66%, transparent 70%); box-shadow: 0 0 calc(var(--w) * .8px) calc(var(--w) * .1px) rgb(255 120 60 / .7); opacity: 0; transition: opacity .28s calc(var(--i) * 16ms); }
  .plan :checked ~ .pile span::after { opacity: 1; }
  .end { position: relative; display: grid; grid-template-columns: minmax(0, 59fr) minmax(0, 41fr); gap: 14px; margin-top: clamp(40px, 4vw, 70px); min-height: clamp(300px, 27vw, 480px); }
  .act .close { font-weight: 500; font-size: clamp(34px, 3.6vw, 62px); line-height: .98; letter-spacing: -.045em; color: #000; max-width: 11em; margin-bottom: auto; text-wrap: balance; padding-bottom: 28px; }
    .act { position: relative; z-index: 1; display: flex; flex-direction: column; align-items: flex-start; gap: 18px; padding-bottom: 48px; }
  .act a { display: flex; align-items: center; justify-content: space-between; gap: 40px; min-width: min(100%, 420px); padding: 24px 26px; border-radius: 14px; background: var(--button); color: #fff; font-weight: 500; font-size: clamp(20px, 1.6vw, 26px); line-height: 1.1; letter-spacing: -.035em; text-decoration: none; }
  .act a:hover { background: #bd3a0d; } .act a svg { width: 24px; height: 24px; rotate: -90deg; flex: none; }
  .act p { font-size: 16px; color: #2b2b2b; max-width: 30em; }
  .peek { position: relative; clip-path: inset(-14vw -5vw 0 -14vw); } .peek img { position: absolute; left: 50%; top: 0; width: 215%; max-width: none; margin: -10% 0 0 -107.5%; }
  footer { position: relative; background: #000; color: #c9c9c9; padding: 24px var(--gutter) 28px; display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px 24px; font-size: 15px; }
  footer :focus-visible { outline-color: #fff; }

  /* ---------- Portrait: jovi above, the head in the middle, bot below ---------- */
  @media (max-width: 700px), (max-aspect-ratio: 4/5) {
    /* --w is 1% of the composition's width; short screens shrink it, so title, head and action always fit. */
    .stage { height: 100svh; --w: min(1vw, 100svh / 209); --u: calc(var(--w) * .1431); }
    .board { width: 100%; height: calc(206 * var(--w)); }
    .say { left: 5vw; top: calc(6 * var(--w)); font-size: calc(6.1 * var(--w)); } .say br { display: none; }
    .w-jovi { left: calc(5vw - 4 * var(--w)); top: calc(5.5 * var(--w)); width: calc(97 * var(--w)); }
    .w-bot { left: auto; right: calc(5vw - 1.5 * var(--w)); top: calc(147 * var(--w)); width: calc(95 * var(--w)); }
    .scene { z-index: 1; left: calc(50% - 114.4 * var(--w)); top: calc(44 * var(--w)); }
    .stage .card95 { display: none; }
    .down { z-index: 2; left: auto; right: 5vw; top: calc(143 * var(--w)); width: 52px; height: 52px; border-radius: 50%; background: #000; color: #fff; display: grid; place-items: center; font-size: 0; }
    .down::before { inset: 0; } .down svg { position: absolute; left: 15px; top: 15px; width: 22px; height: 22px; margin: 0; }
  }
  /* An upright tablet keeps its navbar on top, so the composition starts below it. */
  @media (min-width: 701px) and (max-aspect-ratio: 4/5) { .stage { --w: min(1vw, (100svh - 70px) / 209); padding-top: 62px; }
  }
  @media (max-width: 1000px) {
    .menu { left: auto; right: 48px; gap: 22px; }
    .about { grid-template-columns: 1fr; row-gap: 32px; } .tell { gap: 26px; } .talk { min-height: 520px; } .about .card95 { order: 3; }
    .features header, .pricing .top { grid-template-columns: 1fr; row-gap: 14px; } .features header p { padding: 0; }
    .plan .what { font-size: 16px; }
    .tell { display: contents; } .about .card95 { --c: 1.1px; }
  }
  @media (min-width: 701px) and (max-width: 1000px) {
    .tiles { grid-template-columns: 1fr 1fr; grid-template-rows: minmax(440px, 1fr) 360px; } .t-lens { grid-row: 1; grid-column: 1 / 3; } .dial { width: min(66%, 47svh); }
  }
  @media (max-width: 1000px) {
    /* The number sits on top and the week runs below it, full width. */
    .t-bars .n { width: 150px; bottom: auto; top: calc(var(--pad) + 40px); } .t-bars .cap95 { left: calc(var(--pad) + 168px); bottom: auto; top: calc(var(--pad) + 72px); font-size: 16px; }
    .week { width: auto; left: var(--pad); top: calc(var(--pad) + 158px); }
  }
  @media (max-width: 700px) {
    /* The panel moves to the thumb and arrives after the hero, with the orange button inside it. */
    .bar { inset: auto 0 max(12px, env(safe-area-inset-bottom)); height: 56px; display: flex; justify-content: center; font-size: 16px; }
    .panel { position: relative; left: auto; width: min(350px, 100vw - 24px); height: 56px; border-radius: 16px; padding: 0 0 0 20px; } .panel::after { z-index: -1; opacity: 1; }
    .logo, .grid4 { display: none; } .menu { position: static; gap: 0; flex: 1; justify-content: space-between; padding-right: 74px; } .menu a { padding: 13px 0; }
    .start { left: auto; right: calc(50% - min(175px, 50vw - 12px) + 5px); top: 5px; width: 46px; height: 46px; border-radius: 12px; padding: 0; justify-content: center; font-size: 0; }
    .marker { top: auto; bottom: 7px; width: 7px; height: 7px; margin: 0; }
    .about { padding: 72px 20px 96px; row-gap: 26px; align-content: start; } .talk { min-height: 470px; margin: 0 -8px; padding-inline: 18px; } .about .card95 { --c: 1.04px; }
    .log li { grid-template-columns: 54px minmax(0, 1fr); font-size: 21px; } .ask button { font-size: 15.5px; padding: 0 14px; }
    .features { padding: 64px 12px 100px; } .features header { padding: 0 8px; }
    .tiles { grid-template-columns: 1fr; grid-template-rows: none; gap: 10px; } .t-lens { grid-row: auto; min-height: 392px; } .dial { width: min(72%, 268px); top: 47%; }
    .t-bars { min-height: 350px; }
    .t-mood { min-height: 260px; }
    .pricing { padding-top: 80px; } .plans { grid-template-columns: 1fr; gap: 10px; } .plan { min-height: 0; height: 300px; }
    .plan .cost { font-size: 52px; } .plan .what { max-width: 11.5em; } .pile { left: auto; width: var(--pw, 56%); }
    .end { grid-template-columns: 1fr; } .act { padding-bottom: 0; } .act a { width: 100%; } .peek { height: 74vw; margin: 48px -20px 0; } .peek img { width: 205%; margin-left: -102.5%; }
    footer { padding-bottom: 92px; }
  }
  @media (max-width: 700px) { &.fx .bar { transition: opacity .4s, translate .5s var(--arrive), visibility .4s; } &:is(.fx, [data-ready]):not(.past) .bar { opacity: 0; translate: 0 24px; visibility: hidden; }
  }
  &.fx .marker { transition: transform .55s var(--arrive), opacity .3s; }
  &.fx .panel, &.fx .start { transition: translate .45s var(--arrive), background-color .2s; }

  /* Hero: arrival as in the designer's film. The panels drop in, the head grows out of the fog, the words slide in from the sides. */
  @media (min-width: 701px) { &.fx .panel, &.fx .start { animation: jovi-drop .9s var(--arrive) .35s backwards; }
  }
  &.fx .scene { animation: jovi-wake 1.2s var(--arrive) both; }
  &.fx .w-jovi { animation: jovi-from-left 1.3s var(--arrive) .1s both; }
  &.fx .w-bot, &.fx .stage .card95 { animation: jovi-from-right 1.3s var(--arrive) .16s both; } &.fx .stage .card95 { animation-delay: .28s; }
  &.fx .down { animation: jovi-fade .8s .7s both; }
  &.fx .say i { animation: jovi-flip .5s var(--cross) calc(.5s + var(--t) * .7s) both; }
  &.fx .stage { --mx: 0; --my: 0; }
  &.fx.pin .hero::after { content: ""; display: block; height: 200svh; }
  &.fx.pin .stage { position: sticky; top: var(--hero-top, 0px); min-height: 100svh; }
  &.fx .scene > * { translate: calc(var(--mx) * 11 * var(--u)) calc(var(--my) * 8 * var(--u)); transition: opacity .14s linear .08s; }
  &.fx .scene .asleep { opacity: 1; } &.fx .scene .awake { opacity: 0; }
  &.fx .playing .scene canvas { opacity: 1; transition: opacity .06s linear; } &.fx .playing .scene img { opacity: 0; }
  &.fx .landed .scene .awake { opacity: 1; transition: opacity .1s linear; } &.fx .landed .scene .asleep { opacity: 0; }

  &.fx .rise { opacity: 0; translate: 0 26px; transition: opacity .6s var(--arrive), translate .9s var(--arrive); } &.fx .rise.seen { opacity: 1; translate: none; }
  &.fx .after { transition-delay: .1s; }

  /* About holds still. Then the small card takes over the page and is cut into the instruments. */
  &.fx .about-track::after { content: ""; display: block; height: 215svh; }
  &.fx .about { position: sticky; top: var(--about-top, 0px); }
  &.fx .tell .words { opacity: calc(1 - var(--gone, 0)); } &.fx .talk { opacity: calc(1 - var(--fog, 0)); transform: translateY(calc(var(--fog, 0) * 30px)); }
  &.fx .inside { position: relative; z-index: 1; margin-top: -315svh; pointer-events: none; }
  &.fx .inside::after { content: ""; display: block; height: 215svh; }
  &.fx .features { position: sticky; top: 0; opacity: 0; background: none; } &.fx .features.on { opacity: 1; } &.fx .features.dark { background: var(--night); } &.fx .features.landed { pointer-events: auto; }
  &.fx .features:not(.landed) .pieces { display: block; position: absolute; inset: 0; } .pieces div { position: absolute; inset: 0; background: var(--panel); visibility: hidden; } .pieces div::after { content: ""; position: absolute; inset: 0; opacity: var(--tint, 0); }
  .pieces .p-lens::after { background: #cecece; } .pieces .p-bars::after { background: var(--panel); } .pieces .p-mood::after { background: var(--orange); }
  &.fx .features:not(.landed) .tile { background: none; }
  &.fx .tile::before { transition: opacity .6s; } &.fx .features:not(.landed) .tile::before { opacity: 0; }
  &.fx .features .late { opacity: var(--late, 0); }
  &.fx .features header { opacity: var(--head, 0); transform: translateY(calc((1 - var(--head, 0)) * 18px)); }
  &.fx .shared { transform-origin: 0 0; } /* no will-change: it would keep the number's small bitmap and show it blurred at full size */
  &.fx .marks line { transition: opacity .3s calc(var(--i) * 26ms); } &.fx .features:not(.landed) .marks line { opacity: 0; }
  &.fx .hour { transition: rotate 1.7s var(--arrive); } &.fx .features:not(.landed) .hour { rotate: 0deg; }
  &.fx .week i { transform-origin: 50% 100%; transition: transform .8s var(--arrive) calc(var(--i) * 50ms); } &.fx .features:not(.landed) .week i { transform: scaleY(.04); }
  &.fx .pricing, &.fx footer { z-index: 2; }

  &.fx .pile span { transition: transform .9s cubic-bezier(.3, 1.25, .5, 1) calc(var(--i) * 18ms), opacity .2s calc(var(--i) * 18ms); } &.fx .plan:not(.seen) .pile span { transform: translateY(-220%); opacity: 0; }
  &.fx .peek img { translate: 0 60%; transition: translate 1.2s var(--arrive) .1s; } &.fx .peek.seen img { translate: none; }
  &.fx .act a { translate: var(--px, 0px) var(--py, 0px); transition: translate .45s var(--arrive), background-color .2s; }
  @media (max-width: 700px) { &.fx.pin .hero::after { height: 150svh; }
  }
  /* The page has left the screen: its fixed part leaves with it, at once. */
  &.away .bar { transition: none; visibility: hidden; }
}
`;
function values(props) {
    const given = Object.fromEntries(Object.entries(props).filter(([name, value]) => name in DEFAULTS && value !== undefined));
    return { ...DEFAULTS, ...given };
}
/** The figure 95, drawn. */
const NINETY_FIVE = `<path d="M30.58 25.13C25.74 25.13 21.67 26.67 18.48 29.86C15.29 33.05 13.75 37.13 13.75 41.96C13.75 46.80 15.29 50.88 18.48 54.06C21.67 57.25 25.74 58.79 30.58 58.79C35.42 58.79 39.49 57.25 42.68 54.06C45.87 50.88 47.41 46.80 47.41 41.96C47.41 37.13 45.87 33.05 42.68 29.86C39.49 26.67 35.42 25.13 30.58 25.13M30.58 69.47C22.55 69.47 15.84 66.83 10.67 61.66C5.39 56.48 2.75 49.88 2.75 41.96C2.75 34.04 5.39 27.44 10.67 22.27C15.84 17.11 22.55 14.47 30.58 14.47C38.61 14.47 45.32 17.11 50.49 22.27C55.77 27.44 58.41 34.04 58.41 41.96C58.41 49 56.32 55.05 52.03 60L26.51 92.56L12.65 92.56M89.32 38.66C96.91 38.66 103.18 41.30 108.13 46.47C113.08 51.64 115.50 58.24 115.50 66.16C115.50 74.08 112.86 80.69 107.69 85.86C102.41 91.02 95.70 93.66 87.67 93.66C80.08 93.66 73.70 91.25 68.53 86.52C63.36 81.78 60.61 75.73 60.06 68.36L71.06 68.36C71.61 72.66 73.37 76.17 76.34 78.92C79.42 81.67 83.16 83 87.67 83C92.51 83 96.58 81.45 99.77 78.27C102.96 75.08 104.50 71 104.50 66.16C104.50 61.33 102.96 57.25 99.77 54.06C96.58 50.88 92.51 49.34 87.67 49.34C79.53 49.34 74.14 52.74 71.50 59.56L60.39 59.56L64.57 15.56L110.77 15.56L110.77 26.02L74.58 26.02L72.93 44.38C77.55 40.53 83.05 38.66 89.32 38.66"/>`;
const ARROW = `<svg viewBox="0 0 19.5 19.5" fill="#fff" aria-hidden="true"><path fill-rule="evenodd" d="M0.75 0C0.34 0 0 0.34 0 0.75L0 18.75C0 19.16 0.34 19.5 0.75 19.5L18.75 19.5C19.16 19.5 19.5 19.16 19.5 18.75L19.5 0.75C19.5 0.34 19.16 0 18.75 0L0.75 0ZM10.5 11.41L10.5 5.22L9 5.22L9 11.41L7.28 9.69L6.22 10.75L9.75 14.28L13.28 10.75L12.22 9.69L10.5 11.41Z"/></svg>`;
/** The dial: 24 marks round the lens, one for each hour. */
const RING = Array.from({ length: 24 }, (_, i) => `<line x1="200" y1="${i % 6 ? 19 : 13}" x2="200" y2="33" stroke="#000" stroke-width="${i % 6 ? 2 : 4}" stroke-linecap="round" transform="rotate(${i * 15} 200 200)" style="--i:${i}"/>`).join("");
const DAYS = [["M", 1], ["T", .86], ["W", .9], ["T", .74], ["F", .82], ["S", .5], ["S", .4]];
const WEEK = DAYS.map(([day, share], i) => `<span><i style="--v:${share};--i:${i}"></i>${day}</span>`).join("");
/** How the balls of each plan are piled: their width in %, the rows from the floor up, the pile's shape and how far a ball strays. */
const PILES = {
    1: { w: 66, rows: [1], ar: 1.55, drop: 24, stray: () => 0 },
    5: { w: 35, rows: [3, 2], ar: 1.45, drop: 2, stray: (i) => Math.sin(i * 5.1) * 1.6 },
    40: { w: 10.4, rows: [10, 9, 8, 7, 6], ar: 1.5, drop: 2, stray: (i) => Math.sin(i * 12.9) * 1.1 },
};
/** Balls in rows, like oranges: each row rests in the gaps of the one below. A small offset keeps it natural. */
function pile(media, balls) {
    const { w, rows, ar, drop, stray } = PILES[balls];
    const most = Math.max(...rows), step = most > 1 ? (100 - w) / (most - 1) : 0;
    let i = 0, html = "";
    rows.forEach((count, row) => {
        const left = (100 - step * (count - 1) - w) / 2;
        for (let k = 0; k < count; k++, i++) {
            const j = stray(i);
            html += `<span style="--x:${(left + k * step + j).toFixed(2)};--y:${(row * w * .84 * ar - drop + Math.abs(j)).toFixed(2)};--w:${w};--i:${i};--r:${(Math.sin(i * 7.7) * 60).toFixed(0)}deg"><img src="${media}/ball.webp" alt="" width="204" height="204" loading="lazy"></span>`;
        }
    });
    return `<span class="pile" style="--ar:${ar}" aria-hidden="true">${html}</span>`;
}
export function render(props = {}) {
    const value = values(props);
    const media = escapeHtml(value.media);
    const brand = escapeHtml(value.brand);
    // The small card is the same part in the hero, in About and at the start of the crossing.
    const card = `<img class="pic" src="${media}/eye-asleep.webp" alt="" width="812" height="812"><svg class="num" viewBox="0 15.56 118 77" role="img" aria-label="95">${NINETY_FIVE}</svg><p class="cap95">percent of <br>routine questions <br>handled <br>automatically</p>`;
    return `<div data-template="jovi">${EARLY_MOTION}<style>${resetCss("jovi")}${CSS}</style>
<header class="bar">
  <nav class="panel" aria-label="Sections">
    <a class="logo" href="#top" aria-label="${brand}, back to top"><svg class="icon" viewBox="0 0 34 34" aria-hidden="true"><circle cx="17" cy="17" r="17"/><path transform="translate(6 6)" fill="#eaeaea" d="M11 0C15.72 0 19.74 2.97 21.3 7.14C20.51 8.53 19.56 10.75 17 11L22 11C22 15.72 19.03 19.74 14.86 21.3C13.47 20.51 11.25 19.56 11 17C14.31 17 17 14.31 17 11C17 7.69 14.31 5 11 5C7.69 5 5 7.69 5 11C5 14.31 7.69 17 11 17L11 22C6.28 22 2.26 19.03 0.7 14.86C1.49 13.47 2.44 11.25 5 11L0 11C0 6.28 2.97 2.26 7.14 0.7C8.53 1.49 10.75 2.44 11 5L11 0Z"/></svg><svg class="word" viewBox="0 0 29 20" aria-hidden="true"><path d="M1.30 6.83L3.30 6.83L3.30 20.83L1.30 20.83M3.90 4.23L2.30 5.83L0.70 4.23L2.30 2.63M9.76 15.09C10.70 15.09 11.48 14.79 12.10 14.17C12.72 13.55 13.02 12.77 13.02 11.83C13.02 10.89 12.72 10.11 12.10 9.49C11.48 8.87 10.70 8.57 9.76 8.57C8.82 8.57 8.04 8.87 7.42 9.49C6.80 10.11 6.50 10.89 6.50 11.83C6.50 12.77 6.80 13.55 7.42 14.17C8.04 14.79 8.82 15.09 9.76 15.09M9.76 6.63C11.28 6.63 12.54 7.13 13.52 8.11C14.52 9.09 15.02 10.33 15.02 11.83C15.02 13.33 14.52 14.57 13.52 15.55C12.54 16.53 11.28 17.03 9.76 17.03C8.24 17.03 6.98 16.53 6 15.55C5 14.57 4.50 13.33 4.50 11.83C4.50 10.33 5 9.09 6 8.11C6.98 7.13 8.24 6.63 9.76 6.63M24.82 6.83L20.82 16.83L18.62 16.83L14.62 6.83L16.72 6.83L19.72 14.33L22.72 6.83M25.42 6.83L27.42 6.83L27.42 16.83L25.42 16.83M28.02 4.23L26.42 5.83L24.82 4.23L26.42 2.63"/></svg></a>
    <div class="menu"><a href="#about">About</a><a href="#features">Features</a><a href="#pricing">Pricing</a></div>
    <svg class="grid4" viewBox="0 0 15 15" aria-hidden="true"><circle cx="1.5" cy="7.5" r="1.5"/><circle cx="7.5" cy="1.5" r="1.5"/><circle cx="7.5" cy="7.5" r="1.5"/><circle cx="13.5" cy="7.5" r="1.5"/><circle cx="7.5" cy="13.5" r="1.5"/></svg>
    <span class="marker" aria-hidden="true"></span>
  </nav>
  <a class="start" href="#pricing">Start of work ${ARROW}</a>
</header>

<main>
  <div class="hero">
    <section class="stage" id="stage" aria-labelledby="title">
      <h1 class="hush" id="title"><span data-slot="brand">${brand}</span> bot</h1>
      <div class="board">
        <div class="scene" id="scene">
          <img class="awake" src="${media}/droid-awake-1600.webp" data-width="1600" data-sharp="${media}/droid-awake.webp" alt="A glossy robot head with an orange visor, its eyes lit" width="1600" height="1000">
          <img class="asleep" src="${media}/droid-asleep-1600.webp" data-width="1600" data-sharp="${media}/droid-asleep.webp" alt="" width="1600" height="1000" fetchpriority="high">
          <canvas id="film" aria-hidden="true"></canvas>
        </div>
        <div class="word w-jovi" aria-hidden="true"><svg viewBox="0 0 374 260"><clipPath id="cut-jovi"><path d="M16.90 88.79L42.90 88.79L42.90 270.79L16.90 270.79M50.70 54.99L29.90 75.79L9.10 54.99L29.90 34.19M126.88 196.17C139.10 196.17 149.24 192.27 157.30 184.21C165.36 176.15 169.26 166.01 169.26 153.79C169.26 141.57 165.36 131.43 157.30 123.37C149.24 115.31 139.10 111.41 126.88 111.41C114.66 111.41 104.52 115.31 96.46 123.37C88.40 131.43 84.50 141.57 84.50 153.79C84.50 166.01 88.40 176.15 96.46 184.21C104.52 192.27 114.66 196.17 126.88 196.17M126.88 86.19C146.64 86.19 163.02 92.69 175.76 105.43C188.76 118.17 195.26 134.29 195.26 153.79C195.26 173.29 188.76 189.41 175.76 202.15C163.02 214.89 146.64 221.39 126.88 221.39C107.12 221.39 90.74 214.89 78 202.15C65 189.41 58.50 173.29 58.50 153.79C58.50 134.29 65 118.17 78 105.43C90.74 92.69 107.12 86.19 126.88 86.19M322.66 88.79L270.66 218.79L242.06 218.79L190.06 88.79L217.36 88.79L256.36 186.29L295.36 88.79M330.46 88.79L356.46 88.79L356.46 218.79L330.46 218.79M364.26 54.99L343.46 75.79L322.66 54.99L343.46 34.19"/></clipPath><g clip-path="url(#cut-jovi)"><image class="glass" data-from="-30 148" data-to="-228 124" transform="translate(-228 124)" x="-53.4" y="-185.3" width="987" height="493.5" href="${media}/glass-988.webp"/></g></svg></div>
        <div class="word w-bot" aria-hidden="true"><svg viewBox="0 0 392 260"><clipPath id="cut-bot"><path d="M116.74 184.73C124.80 176.67 128.70 166.53 128.70 153.79C128.70 141.05 124.80 130.91 116.74 122.85C108.68 114.79 98.54 110.89 85.80 110.89C73.06 110.89 62.92 114.79 54.86 122.85C46.80 130.91 42.90 141.05 42.90 153.79C42.90 166.53 46.80 176.67 54.86 184.73C62.92 192.79 73.06 196.69 85.80 196.69C98.54 196.69 108.68 192.79 116.74 184.73M42.90 36.79L42.90 105.95C55.38 92.69 70.98 86.19 89.70 86.19C108.16 86.19 123.76 92.69 135.98 105.43C148.46 118.43 154.70 134.55 154.70 153.79C154.70 173.03 148.46 189.15 135.98 202.15C123.76 214.89 108.16 221.39 89.70 221.39C70.98 221.39 55.38 214.89 42.90 201.63L42.90 218.79L16.90 218.79L16.90 36.79M230.88 196.17C243.10 196.17 253.24 192.27 261.30 184.21C269.36 176.15 273.26 166.01 273.26 153.79C273.26 141.57 269.36 131.43 261.30 123.37C253.24 115.31 243.10 111.41 230.88 111.41C218.66 111.41 208.52 115.31 200.46 123.37C192.40 131.43 188.50 141.57 188.50 153.79C188.50 166.01 192.40 176.15 200.46 184.21C208.52 192.27 218.66 196.17 230.88 196.17M230.88 86.19C250.64 86.19 267.02 92.69 279.76 105.43C292.76 118.17 299.26 134.29 299.26 153.79C299.26 173.29 292.76 189.41 279.76 202.15C267.02 214.89 250.64 221.39 230.88 221.39C211.12 221.39 194.74 214.89 182 202.15C169 189.41 162.50 173.29 162.50 153.79C162.50 134.29 169 118.17 182 105.43C194.74 92.69 211.12 86.19 230.88 86.19M355.16 88.79L386.36 88.79L386.36 113.49L355.16 113.49L355.16 218.79L329.16 218.79L329.16 113.49L300.56 113.49L300.56 88.79L329.16 88.79L329.16 60.19L355.16 52.39"/></clipPath><g clip-path="url(#cut-bot)"><image class="glass" data-from="-150 130" data-to="-308 88" transform="translate(-308 88)" x="-212.4" y="-267.3" width="987" height="493.5" href="${media}/glass-988.webp"/></g></svg></div>
        <p class="say" id="say">Your AI <br>support droid <br>is here</p>
        <div class="card95">${card}</div>
        <a class="down" id="go" href="#about">Scroll down<svg viewBox="0 0 30 12" fill="currentColor" aria-hidden="true"><path d="M29.23 6.02L0.62 6.02C0.28 6.02 0 5.74 0 5.4C0 5.06 0.28 4.79 0.62 4.79L27.74 4.79L24.01 1.05C23.77 0.81 23.77 0.42 24.01 0.18C24.25 -0.06 24.64 -0.06 24.88 0.18L29.67 4.97C29.84 5.14 29.9 5.41 29.8 5.64C29.7 5.87 29.48 6.02 29.23 6.02Z"/><path transform="translate(23.8 4.8)" d="M0.61 6.02C0.46 6.02 0.3 5.96 0.18 5.84C-0.06 5.6 -0.06 5.21 0.18 4.97L4.97 0.18C5.21 -0.06 5.6 -0.06 5.84 0.18C6.08 0.42 6.08 0.81 5.84 1.05L1.05 5.84C0.93 5.96 0.77 6.02 0.61 6.02Z"/></svg></a>
      </div>
    </section>
  </div>

  <div class="about-track">
    <section class="about" id="about" aria-labelledby="about-title">
      <div class="tell">
        <div class="words">
          <h2 id="about-title" class="rise">It takes the easy ones. You keep the hard ones.</h2>
          <p class="body rise after"><span data-slot="brand">${brand}</span> reads your help pages and past replies, then answers in your tone. When it isn’t sure, it says so and passes the chat to a person, notes attached.</p>
        </div>
        <div class="card95" id="card">${card}</div>
      </div>
      <div class="talk">
        <div class="log" id="log"><ol aria-live="polite" aria-label="Example conversation">
          <li class="you"><small>Mara</small>Hi, is this a real person?</li>
          <li><small data-slot="brand">${brand}</small>No, I’m the droid. I can fetch a person if you like.</li>
          <li class="you"><small>Mara</small>You’ll do. Do you ship to the islands?</li>
          <li><small data-slot="brand">${brand}</small>Every Tuesday and Friday. It takes three days.</li>
          <li class="you"><small>Mara</small>My parcel says delivered. It isn’t here.</li>
          <li><small data-slot="brand">${brand}</small>Your neighbour at number 14 signed for it at 9:12. Shall I ask them to keep it until six?</li>
          <li class="you"><small>Mara</small>Oh! Yes, please.</li>
          <li><small data-slot="brand">${brand}</small>Done. They’ll be home all afternoon.</li>
        </ol></div>
        <fieldset class="ask" id="ask"><legend>Ask it something</legend>
          <button type="button" data-a="Of course. It stays open until the 30th, and I won’t charge you again.">Cancel my plan</button>
          <button type="button" data-a="It’s on the van now, eleven stops away. Look out for it around 15:40.">Where is my order?</button>
          <button type="button" data-a="Right away. Ines has your notes already, so you won’t have to explain it twice.">Get me a person</button>
        </fieldset>
      </div>
    </section>
  </div>

  <div class="inside">
    <section class="features" id="features" aria-labelledby="features-title">
      <div class="pieces" aria-hidden="true"><div class="p-lens"></div><div class="p-bars"></div><div class="p-mood"></div><div class="p-whole"></div></div>
      <header><h2 id="features-title">Three things to&nbsp;watch</h2><p><span data-slot="brand">${brand}</span> has no dashboard to learn. One look tells you it is awake, working and in a good mood.</p></header>
      <div class="tiles">
        <article class="tile t-lens">
          <h3 class="late">Always on</h3>
          <div class="dial" aria-hidden="true">
            <svg class="marks late" viewBox="0 0 400 400">${RING}</svg>
            <div class="lens shared" id="s-pic"><div class="zoom"><img src="${media}/eye-awake.webp" alt="" width="812" height="812"><img class="asleep" src="${media}/eye-asleep.webp" alt="" width="812" height="812"></div></div>
            <div class="rim late"></div>
            <div class="hour late"><img src="${media}/ball.webp" alt="" width="240" height="240"></div>
          </div>
          <p class="late" id="clock">Twenty-four marks, one for each hour. It has never missed one.</p>
        </article>
        <article class="tile t-bars">
          <h3 class="late">Questions handled</h3>
          <div class="n shared" id="s-num" role="img" aria-label="95"><svg viewBox="0 15.56 118 77" aria-hidden="true">${NINETY_FIVE}</svg><svg class="white" viewBox="0 15.56 118 77" aria-hidden="true">${NINETY_FIVE}</svg></div>
          <p class="cap95 shared" id="s-cap">percent of <br>routine questions <br>handled <br>automatically</p>
          <div class="week late" id="week" role="img" aria-label="Questions per day: busiest on Monday, quietest on Sunday">${WEEK}</div>
        </article>
        <article class="tile t-mood">
          <div class="head late"><h3 id="mood-label">Mood of the queue</h3><output id="mood" for="mood-range">Calm</output></div>
          <div class="capsule late" id="capsule"><span class="glow"></span><img class="ball" src="${media}/ball.webp" alt="" width="240" height="240"><input type="range" id="mood-range" min="0" max="100" value="8" aria-labelledby="mood-label" aria-valuetext="Calm"></div>
          <p class="then late" id="then"><span data-slot="brand">${brand}</span> answers everything itself.</p>
        </article>
      </div>
    </section>
  </div>

  <section class="pricing" id="pricing" aria-labelledby="pricing-title">
    <div class="top"><h2 id="pricing-title" class="rise">One ball, one chat at&nbsp;a&nbsp;time</h2><p class="rise after">Pick how many people <span data-slot="brand">${brand}</span> can talk to at once. Everything else is the same on every plan.</p></div>
    <fieldset class="plans"><legend class="hush">Plan</legend>
      <label class="plan"><input type="radio" name="plan" value="Solo"><span class="name">Solo<span class="eye" aria-hidden="true"></span></span><span class="cost">$19<small>a month</small></span><span class="what">One chat at a time. The next visitor waits a moment.</span>${pile(media, 1)}</label>
      <label class="plan"><input type="radio" name="plan" value="Crew" checked><span class="name">Crew<span class="eye" aria-hidden="true"></span></span><span class="cost">$79<small>a month</small></span><span class="what">Five at once. Enough for most shops.</span>${pile(media, 5)}</label>
      <label class="plan"><input type="radio" name="plan" value="Crowd"><span class="name">Crowd<span class="eye" aria-hidden="true"></span></span><span class="cost">$290<small>a month</small></span><span class="what">Forty at once, for launch days and bad days.</span>${pile(media, 40)}</label>
    </fieldset>
    <div class="end">
      <div class="act"><p class="close rise">It’s awake. Give it something to do.</p><a id="apply" href="${escapeHtml(value.href)}"><span><span data-slot="cta">${escapeHtml(value.cta)}</span> <span id="tier">Crew</span></span>${ARROW}</a><p><span data-slot="brand">${brand}</span> is a made-up product. The prices, numbers and people on this page are placeholders.</p></div>
      <div class="peek" aria-hidden="true"><img src="${media}/droid-awake-1600.webp" data-width="1600" data-sharp="${media}/droid-awake.webp" alt="" width="1600" height="1000" loading="lazy"></div>
    </div>
  </section>
</main>
<footer id="contact"><span><span data-slot="brand">${brand}</span> bot, 2026</span><a href="mailto:hello@example.com">hello@example.com</a></footer>
</div>`;
}
export function mount(host, props = {}) {
    let current = props;
    const stage = openStage(host, "jovi", () => render(props));
    const apply = () => {
        const value = values(current);
        stage.setText("brand", value.brand);
        stage.setText("cta", value.cta);
        stage.$(".logo").setAttribute("aria-label", `${value.brand}, back to top`);
        stage.$("#apply").setAttribute("href", value.href);
    };
    apply();
    if (stage.alive) {
        run(stage, values(props).media, () => values(current).brand);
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
const cross = (t) => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const PIECES = ["lens", "bars", "mood"];
const between = (a, b, t) => ({ x: mix(a.x, b.x, t), y: mix(a.y, b.y, t), w: mix(a.w, b.w, t), h: mix(a.h, b.h, t) });
/** The queue's mood up to each value of the control. */
const MOODS = [
    { below: 34, name: "Calm", then: "{brand} answers everything itself." },
    { below: 69, name: "Busy", then: "{brand} answers first. The long ones wait for a person." },
    { below: 101, name: "Heated", then: "Straight to a person, with the whole story attached." },
];
function run(stage, media, brand) {
    const { root, fx, $, $$ } = stage;
    const fine = matchMedia("(hover: hover) and (pointer: fine)").matches;
    /** Writes a text whose {brand} keeps following the prop. */
    function write(el, text) {
        el.replaceChildren(...text.split("{brand}").flatMap((part, i) => {
            if (!i)
                return [part];
            const name = document.createElement("span");
            name.dataset["slot"] = "brand";
            name.textContent = brand();
            return [name, part];
        }));
    }
    /* ---------- The dial: the ball sits on the visitor's own hour ---------- */
    const now = new Date();
    $(".hour").style.setProperty("--hour", String(now.getHours() + now.getMinutes() / 60));
    write($("#clock"), `It is ${now.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })} where you are. {brand} is awake, and it will be at three in the morning.`);
    /* ---------- Layout facts ---------- */
    const track = $(".hero"), page = $("#stage"), about = $("#about"), aboutTrack = $(".about-track");
    const inside = $(".inside"), features = $("#features"), pricing = $("#pricing"), contact = $("#contact"), bar = $(".bar"), panel = $(".panel");
    const canPin = matchMedia("(max-width: 700px), (min-aspect-ratio: 5/4)");
    let pinned = false, vh = innerHeight, heroTop = 0, heroRun = 1, insideRun = 1, plan = null;
    function measure() {
        pinned = fx && canPin.matches;
        root.classList.toggle("pin", pinned);
        const probe = document.createElement("div");
        probe.style.cssText = "position:fixed;visibility:hidden;height:100svh;width:0";
        root.append(probe);
        vh = probe.offsetHeight || innerHeight;
        probe.remove();
        heroTop = Math.min(0, vh - page.offsetHeight);
        const aboutTop = Math.min(0, vh - about.offsetHeight);
        page.style.setProperty("--hero-top", heroTop + "px");
        about.style.setProperty("--about-top", aboutTop + "px");
        heroRun = Math.max(1, track.offsetHeight - page.offsetHeight);
        insideRun = Math.max(1, inside.offsetHeight - features.offsetHeight);
        if (fx)
            measureSplit(aboutTop);
    }
    /* ---------- Hero film: the droid nods, balls drift in, and its eyes light at the end ---------- */
    const film = $("#film"), ctx = film.getContext("2d"), go = $("#go");
    const FROM = .03, TO = .86;
    const folder = `${media}/${matchMedia("(max-width: 700px)").matches ? "film-m" : "film"}/`;
    const reel = { total: 0, images: [], loaded: 0 };
    let position = 0, drawn = "", state = "";
    async function loadReel() {
        if (!fx || stage.saveData)
            return;
        const manifest = await stage.json(`${folder}manifest.json`);
        if (!manifest)
            return; // not downloaded: the stills carry the page
        // The phone film is cropped to the head, so the canvas covers only that part of the scene.
        film.style.left = manifest.x * 100 + "%";
        film.style.width = manifest.w * 100 + "%";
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
        // Neighbouring frames are blended, so a slow scroll moves smoothly between them.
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
        ctx.drawImage(A, 0, 0);
        if (t) {
            ctx.globalCompositeOperation = "lighter";
            ctx.globalAlpha = t;
            ctx.drawImage(B, 0, 0);
        }
        ctx.globalAlpha = 1;
    }
    // The letters are windows: the glass picture behind them slides, the letters stay.
    const place = (el, name) => {
        const [x = 0, y = 0] = (el.getAttribute(name) ?? "").split(" ").map(Number);
        return { x, y };
    };
    const glass = $$(".glass").map((el) => ({ el, a: place(el, "data-from"), b: place(el, "data-to") }));
    function showFilm(p) {
        position = p;
        const ready = reel.loaded > 5;
        if (ready && p > .002)
            draw(p);
        const next = p >= .997 || (!ready && p > .5) ? "landed" : p <= .003 || !ready ? "" : "playing";
        if (next !== state) {
            state = next;
            page.classList.toggle("playing", next === "playing");
            page.classList.toggle("landed", next === "landed");
        }
        for (const { el, a, b } of glass)
            el.setAttribute("transform", `translate(${mix(a.x, b.x, p).toFixed(1)} ${mix(a.y, b.y, p).toFixed(1)})`);
    }
    /** The glass is an SVG picture, which the stage cannot sharpen: the same rule, by hand. */
    function sharpenGlass() {
        const box = $(".w-jovi svg").getBoundingClientRect();
        if (stage.saveData || (box.width / 374) * 987 * devicePixelRatio <= 988)
            return;
        const sharp = `${media}/glass.webp`;
        stage.picture(sharp).then(() => { for (const { el } of glass)
            el.setAttribute("href", sharp); }, () => { });
    }
    let ride = 0, timed = 0;
    const stopRide = () => { stage.cancelFrame(ride); ride = 0; };
    for (const type of ["wheel", "touchstart", "pointerdown", "keydown"])
        stage.on(window, type, stopRide, { passive: true, capture: true });
    function rideTo(y, ms) {
        stopRide();
        const from = scrollY, start = performance.now();
        const step = (time) => {
            const t = clamp((time - start) / ms);
            scrollTo({ top: mix(from, y, t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2), behavior: "instant" });
            ride = t < 1 ? stage.frame(step) : 0;
        };
        ride = stage.frame(step);
    }
    function wakeDroid() {
        if (state === "landed")
            return goTo("about", true);
        if (pinned)
            return rideTo(stage.pageTop(track) - heroTop + heroRun * .92, 5000);
        if (!fx || reel.loaded < 6)
            return goTo("about", fx);
        const start = performance.now(), from = position;
        stage.cancelFrame(timed);
        const step = (time) => {
            const p = mix(from, 1, clamp((time - start) / 5000));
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
    // The tagline arrives letter by letter, each one turning over. The spoken text stays whole.
    if (fx) {
        const say = $("#say"), spoken = (say.textContent ?? "").replace(/\s+/g, " ").trim();
        let n = 0;
        const lines = say.innerHTML.split("<br>").map((line) => [...line.trim()].map((c) => (c === " " ? " " : `<i style="--t:${((Math.sin(++n * 91.7) + 1) / 2).toFixed(2)}">${c}</i>`)).join(""));
        say.innerHTML = `<span class="hush">${spoken}</span><span aria-hidden="true">${lines.join(" <br>")}</span>`;
    }
    /* ---------- The crossing: the small card grows over the page, is cut in three, and every piece lands on an instrument ---------- */
    const GROW = .24, FULL = .47, WHOLE = .55, CUT = .58, LAND = .93;
    const parts = { lens: $(".p-lens"), bars: $(".p-bars"), mood: $(".p-mood"), whole: $(".p-whole") };
    const card = $("#card"), sPic = $("#s-pic"), zoom = $(".zoom", sPic), grey = $(".asleep", sPic), sNum = $("#s-num"), white = $(".white", sNum), black = $("svg", sNum), sCap = $("#s-cap");
    function measureSplit(aboutTop) {
        // While both sections are pinned, About sits at aboutTop and Features at 0, so everything shares one set of coordinates.
        const shared = [sPic, sNum, sCap];
        for (const el of shared)
            el.style.transform = "none";
        const f = features.getBoundingClientRect(), a = about.getBoundingClientRect(), W = f.width, H = f.height;
        const rect = (el, o = f, dy = 0) => { const r = el.getBoundingClientRect(); return { x: r.left - o.left, y: r.top - o.top + dy, w: r.width, h: r.height }; };
        const old = card.style.cssText;
        card.style.cssText = "";
        const c = parseFloat(getComputedStyle(card).width) / 322, from = rect(card, a, aboutTop);
        const lens = rect($(".t-lens")), bars = rect($(".t-bars")), mood = rect($(".t-mood")), stacked = bars.x < lens.x + lens.w / 2;
        const cutX = (lens.x + lens.w + bars.x) / 2, cutY = (bars.y + bars.h + mood.y) / 2, cutTop = (lens.y + lens.h + bars.y) / 2;
        const paired = stacked && Math.abs(bars.y - mood.y) < 2, midX = (bars.x + bars.w + mood.x) / 2; // tablets: the lens above, the other two side by side
        // The number stands on its side in the card; its centre and length are what travels.
        const lying = rect($(".num", card), a, aboutTop), upright = rect(sNum);
        const cap = { a: rect($(".cap95", card), a, aboutTop), b: rect(sCap), k: (20 * c) / parseFloat(getComputedStyle(sCap).fontSize) };
        // The full-screen beat: the eye fills the left piece (the top half on upright screens) and the number stands huge beside it.
        const top = bar.getBoundingClientRect().top < vh / 2 ? parseFloat(getComputedStyle(panel).height) : 0, foot = top ? 0 : 76, ratio = 77 / 118;
        const eye = stacked ? { x: 0, y: 0, w: W, h: vh * .5 } : { x: 0, y: 0, w: cutX, h: H };
        const k = stacked ? clamp(W / 330, 1.15, 1.7) : 2, gap = stacked ? clamp(vh * .025, 14, 30) : W * .03, capH = cap.b.h * k;
        const room = stacked ? vh - eye.h - foot - capH - gap * 3 : cutY - top - 60;
        const nw = Math.min(room / ratio, (stacked ? W : W - cutX) * .78), nx = stacked ? 20 : cutX + gap, ny = stacked ? eye.h + gap : top + (cutY - top - nw * ratio) / 2;
        plan = {
            W, H, c, from, radius: parseFloat(getComputedStyle($(".t-lens")).borderTopLeftRadius),
            tiles: { lens, bars, mood },
            full: paired
                ? { lens: { x: 0, y: 0, w: W, h: cutTop }, bars: { x: 0, y: cutTop, w: midX, h: H - cutTop }, mood: { x: midX, y: cutTop, w: W - midX, h: H - cutTop } }
                : stacked
                    ? { lens: { x: 0, y: 0, w: W, h: cutTop }, bars: { x: 0, y: cutTop, w: W, h: cutY - cutTop }, mood: { x: 0, y: cutY, w: W, h: H - cutY } }
                    : { lens: { x: 0, y: 0, w: cutX, h: H }, bars: { x: cutX, y: 0, w: W - cutX, h: cutY }, mood: { x: cutX, y: cutY, w: W - cutX, h: H - cutY } },
            pic: { a: rect($(".pic", card), a, aboutTop), b: rect(sPic) },
            num: { a: { x: lying.x + lying.w / 2, y: lying.y + lying.h / 2, w: 118 * c }, b: { x: upright.x + upright.w / 2, y: upright.y + upright.h / 2, w: upright.w, h: upright.h } },
            cap,
            beat: { eye, stacked, num: { x: nx + nw / 2, y: ny + nw * ratio / 2, w: nw }, cap: { x: nx + nw * .023, y: stacked ? ny + nw * ratio + gap : cutY + gap * .6, k } },
        };
        card.style.cssText = old;
        for (const el of shared)
            el.style.transform = "";
        lastT = -1;
    }
    let lastT = -1;
    function split(t) {
        if (t === lastT || !plan)
            return;
        lastT = t;
        const { W, H, c, from, radius, tiles, full } = plan;
        const cut = (el, r, round) => {
            el.style.visibility = "visible";
            el.style.clipPath = `inset(${r.y.toFixed(2)}px ${(W - r.x - r.w).toFixed(2)}px ${(H - r.y - r.h).toFixed(2)}px ${r.x.toFixed(2)}px round ${round.toFixed(1)}px)`;
        };
        const on = t > GROW, dark = t >= WHOLE, landed = t >= LAND;
        features.classList.toggle("on", on);
        features.classList.toggle("dark", dark);
        features.classList.toggle("landed", landed);
        card.style.visibility = on ? "hidden" : "";
        // Words leave before the card's edge reaches them.
        about.style.setProperty("--gone", smooth(span(t, GROW - .05, GROW + .08)).toFixed(3));
        about.style.setProperty("--fog", smooth(span(t, GROW + .02, GROW + .17)).toFixed(3));
        features.style.setProperty("--late", smooth(span(t, .86, .97)).toFixed(3));
        features.style.setProperty("--head", smooth(span(t, .84, .95)).toFixed(3));
        if (!on || landed) {
            for (const el of [sPic, sNum, sCap])
                el.style.transform = "";
            for (const el of [sPic, white, black])
                el.style.clipPath = "";
            zoom.style.transform = black.style.opacity = "";
            grey.style.opacity = white.style.opacity = landed ? "0" : "1";
            return;
        }
        const whole = { x: 0, y: 0, w: W, h: H }, g = cross(span(t, GROW, FULL));
        if (t < CUT) {
            for (const k of PIECES)
                parts[k].style.visibility = "hidden";
            cut(parts.whole, between(from, whole, g), 30 * c * (1 - g));
        }
        else {
            parts.whole.style.visibility = "hidden";
            PIECES.forEach((k, i) => {
                // First a hairline opens along the cuts, then the pieces draw back one after another.
                const e = Math.max(.012 * smooth(span(t, CUT, CUT + .03)), cross(span(t, CUT + .02 + i * .025, LAND - .05 + i * .025)));
                cut(parts[k], between(full[k], tiles[k], e), radius * Math.min(1, e * 1.6));
                parts[k].style.setProperty("--tint", smooth(span(e, .1, .85)).toFixed(3));
            });
        }
        // What was printed on the card grows with it, holds as one big picture, then goes to the tiles: the photo into the dial, the number and its line into the second.
        const M = plan.beat, B = plan.pic.b, p = cross(span(t, WHOLE + .01, .85));
        const V = between(between(plan.pic.a, M.eye, g), B, p), side = Math.max(V.w, V.h); // V is what shows of the photo; the photo itself is a square
        const px = V.x + (V.w - side) / 2, py = V.y + (V.h - side) / 2, close = Math.max(g, p);
        sPic.style.transform = `translate(${(px - B.x).toFixed(2)}px, ${(py - B.y).toFixed(2)}px) scale(${(side / B.w).toFixed(4)})`;
        const cx = (side - V.w) / 2 / side * 100, cy = (side - V.h) / 2 / side * 100;
        sPic.style.clipPath = `inset(${cy.toFixed(3)}% ${cx.toFixed(3)}% round ${mix(mix(13.33, 0, g), 50, p).toFixed(2)}%)`;
        const zk = mix(.739, 1, close), zx = mix(8.11, 0, close);
        zoom.style.transform = `translate(${zx.toFixed(3)}%, ${mix(12.05, 0, close).toFixed(3)}%) scale(${zk.toFixed(4)})`;
        grey.style.opacity = (1 - smooth(span(t, .44, .57))).toFixed(3);
        // The number stays printed on the photo while that grows, steps off it in one quick move, and only then shrinks into its tile.
        const N = plan.num, A = plan.pic.a, u = Math.min(V.w, V.h) / A.w, off = smooth(span(t, .395, .448)), shrink = cross(span(t, WHOLE + .01, .74)), n = cross(span(t, .64, .84)), ratio = N.b.h / N.b.w;
        const printed = { x: V.x + V.w * (N.a.x - A.x) / A.w, y: V.y + V.h * (N.a.y - A.y) / A.h, w: N.a.w * u };
        // On the way to its tile it first gets smaller towards its own top left corner, then drops into place: that leaves room for its line.
        const w = mix(mix(printed.w, M.num.w, off), N.b.w, shrink), k = w / N.b.w, left = mix(M.num.x - M.num.w / 2, N.b.x - N.b.w / 2, n), up = mix(M.num.y - M.num.w * ratio / 2, N.b.y - N.b.h / 2, n);
        const x = off < 1 ? mix(printed.x, M.num.x, off) : left + w / 2, y = off < 1 ? mix(printed.y, M.num.y, off) : up + w * ratio / 2, turn = mix(-90, 0, off);
        sNum.style.transform = `translate(${(x - N.b.x + N.b.w / 2).toFixed(2)}px, ${(y - N.b.y + N.b.h / 2).toFixed(2)}px) rotate(${turn.toFixed(2)}deg) scale(${k.toFixed(4)}) translate(${-N.b.w / 2}px, ${-N.b.h / 2}px)`;
        // White on the photo, black on the panel: the photo's edge divides the two inks, so the number can be read at every point of the step.
        const edge = M.stacked ? V.y + V.h : Math.min(V.x + V.w, px + side * (zx / 100 + zk * .973)), far = 4000, r = turn * Math.PI / 180;
        const local = (wx, wy) => { const dx = (wx - x) / k, dy = (wy - y) / k; return `${(dx * Math.cos(r) + dy * Math.sin(r) + N.b.w / 2).toFixed(1)}px ${(dy * Math.cos(r) - dx * Math.sin(r) + N.b.h / 2).toFixed(1)}px`; };
        const strip = (a, b) => `polygon(${(M.stacked ? [local(-far, a), local(far, a), local(far, b), local(-far, b)] : [local(a, -far), local(b, -far), local(b, far), local(a, far)]).join(", ")})`;
        const stepping = off > 0 && off < 1;
        white.style.opacity = off < 1 ? "1" : "0";
        black.style.opacity = off > 0 ? "1" : "0";
        white.style.clipPath = stepping ? strip(-far, edge) : "";
        black.style.clipPath = stepping ? strip(edge, far) : "";
        // The line goes round the number and the photo, never through them: sideways first and then up, or down first and then sideways.
        const C = plan.cap, h = cross(span(t, GROW, .44)), hy = M.stacked ? cross(span(t, GROW, .34)) : h, hx = M.stacked ? cross(span(t, .3, .44)) : h, across = cross(span(t, .57, .74)), down = cross(span(t, .67, .84));
        let capY = mix(mix(C.a.y, M.cap.y, hy), C.b.y, down), capX = mix(mix(C.a.x, M.cap.x, hx), C.b.x, across);
        if (M.stacked && t < FULL) {
            capX = mix(capX, Math.max(capX, V.x + V.w + 8), clamp((V.y + V.h + 8 - capY) / 24));
            // It never leaves the card while that is still small.
            const box = between(from, whole, g), s = mix(C.k, M.cap.k, h);
            capX = Math.min(capX, box.x + box.w - C.b.w * s - 10);
            capY = Math.min(capY, box.y + box.h - C.b.h * s - 14);
        }
        sCap.style.transform = `translate(${(capX - C.b.x).toFixed(2)}px, ${(capY - C.b.y).toFixed(2)}px) scale(${mix(mix(C.k, M.cap.k, h), 1, across).toFixed(4)})`;
    }
    /* ---------- The conversation ---------- */
    const log = $("#log ol"), ask = $("#ask");
    let talking = false;
    const wait = (ms) => new Promise((resolve) => { stage.later(resolve, ms); });
    const SETTLE = "cubic-bezier(.16, 1, .3, 1)";
    function push(li) {
        // The new line lifts everything above it, so older lines drift up into the fog.
        log.append(li);
        if (fx) {
            log.animate({ transform: [`translateY(${li.offsetHeight}px)`, "none"] }, { duration: 620, easing: SETTLE });
            li.animate({ opacity: [0, 1] }, { duration: 320 });
        }
        while (log.children.length > 12)
            log.firstElementChild?.remove();
    }
    function line(who, ...content) {
        const li = document.createElement("li"), speaker = document.createElement("small");
        if (who === null)
            speaker.dataset["slot"] = "brand";
        else
            li.className = "you";
        speaker.textContent = who ?? brand();
        li.append(speaker, ...content);
        return li;
    }
    async function answer(text) {
        const ball = document.createElement("img"), said = document.createElement("span");
        ball.src = `${media}/ball.webp`;
        ball.alt = `${brand()} is answering`;
        ball.className = "ball";
        const thinking = line(null, ball);
        push(thinking);
        if (fx)
            await ball.animate({ transform: ["none", "translateY(-22%)", "none"] }, { duration: 620, iterations: 2, easing: "cubic-bezier(.45, 0, .4, 1)" }).finished.catch(() => undefined);
        else
            await wait(300);
        if (stage.signal.aborted)
            return;
        const words = text.split(" ");
        words.forEach((word, i) => {
            const s = document.createElement("span");
            s.textContent = word + " ";
            said.append(s);
            if (fx)
                s.animate({ opacity: [0, 1] }, { duration: 200, delay: i * 55, fill: "backwards" });
        });
        const li = line(null, said), before = thinking.offsetHeight;
        thinking.replaceWith(li);
        if (fx && li.offsetHeight > before)
            log.animate({ transform: [`translateY(${li.offsetHeight - before}px)`, "none"] }, { duration: 500, easing: SETTLE });
        if (fx)
            await wait(words.length * 55);
    }
    stage.on(ask, "click", async (e) => {
        const button = e.target.closest("button");
        if (!button || talking)
            return;
        talking = true;
        for (const other of $$("button", ask))
            other.setAttribute("aria-disabled", "true");
        push(line("You", button.textContent ?? ""));
        await wait(fx ? 420 : 0);
        await answer(button.dataset["a"] ?? "");
        talking = false;
        for (const other of $$("button", ask))
            other.removeAttribute("aria-disabled");
    });
    // The last exchange plays once when the section arrives.
    let opening = fx ? $$("li", log).slice(-2) : [];
    for (const li of opening)
        li.remove();
    async function open() {
        const [question, reply] = opening;
        opening = [];
        if (!question || !reply)
            return;
        talking = true;
        await wait(350);
        push(question);
        await wait(700);
        await answer(reply.lastChild?.textContent ?? "");
        talking = false;
    }
    /* ---------- The queue's mood: a ball in a glass capsule ---------- */
    const range = $("#mood-range"), capsule = $("#capsule"), moodName = $("#mood"), then = $("#then");
    const mood = { at: .08, to: .08 };
    // Reached with the Tab key before the crossing has played: go to where it can be seen.
    stage.on(range, "focus", () => { if (fx && !features.classList.contains("landed"))
        goTo("features", false); });
    stage.on(range, "input", () => {
        const now = MOODS.find(({ below }) => Number(range.value) < below);
        if (!now)
            return;
        moodName.textContent = now.name;
        write(then, now.then);
        range.setAttribute("aria-valuetext", now.name);
        mood.to = Number(range.value) / 100;
        if (!fx) {
            mood.at = mood.to;
            capsule.style.setProperty("--m", String(mood.at));
        }
        wake();
    });
    /* ---------- Things that happen once ---------- */
    let waiting = fx ? $$(".rise, .plan, .peek") : [];
    function reveal() {
        if (opening.length) {
            const r = log.getBoundingClientRect();
            if (r.bottom < vh * 1.02 && r.bottom > 0)
                void open();
        }
        if (!waiting.length)
            return;
        const seen = waiting.filter((el) => { const r = el.getBoundingClientRect(); return r.top < vh * (el.matches(".plan") ? .72 : .9) && r.bottom > 0; });
        for (const el of seen)
            el.classList.add("seen");
        if (seen.length)
            waiting = waiting.filter((el) => !seen.includes(el));
    }
    /* ---------- Navigation ---------- */
    const links = new Map($$(".menu a").map((a) => [a.hash.slice(1), a]));
    const marker = $(".marker"), rest = $(".grid4");
    let current;
    function placeMarker() {
        // The ball leaves the middle of the panel's dot icon and rolls to the current section's name.
        const a = current ? links.get(current) : undefined, base = panel.getBoundingClientRect(), r = (a ?? rest).getBoundingClientRect(), phone = innerWidth <= 700;
        const x = a ? (phone ? r.left - base.left + r.width / 2 - 3.5 : r.left - base.left - 15) : r.left - base.left + r.width / 2 - 4.5;
        if (a || !phone)
            marker.style.transform = `translate(${x.toFixed(1)}px, 0) rotate(${(x * 3).toFixed(0)}deg) scale(${a ? 1 : .3})`;
        marker.style.opacity = a ? "1" : "0";
    }
    function setCurrent(id) {
        if (id === current)
            return;
        current = id;
        links.forEach((a, key) => { if (key === id)
            a.setAttribute("aria-current", "true");
        else
            a.removeAttribute("aria-current"); });
        placeMarker();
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
                return wakeDroid();
            stage.visit(id);
            goTo(id, true);
            const target = root.querySelector(`#${id}`);
            if (target) {
                target.tabIndex = -1;
                target.focus({ preventScroll: true });
            }
        });
    stage.on(window, "popstate", () => goTo(location.hash.slice(1), false));
    /* ---------- One loop: reads the scroll, writes the page, sleeps when nothing moves ---------- */
    let frame = 0, crossing = -1, past = false;
    const lean = { x: 0, y: 0, tx: 0, ty: 0 };
    const wake = () => { if (!frame)
        frame = stage.frame(tick); };
    function tick() {
        frame = 0;
        let busy = false;
        const whole = root.getBoundingClientRect(), hero = track.getBoundingClientRect(), a = about.getBoundingClientRect(), i = inside.getBoundingClientRect(), price = pricing.getBoundingClientRect().top;
        root.classList.toggle("away", whole.bottom <= 0 || whole.top >= vh);
        if (pinned) {
            // At rest the film stops on a real frame: a blend is right while moving, but standing still it would show every ball twice.
            const last = Math.max(1, reel.total - 1), target = Math.round(span((heroTop - hero.top) / heroRun, FROM, TO) * last) / last;
            const next = Math.abs(target - position) < .0012 ? target : position + (target - position) * .18;
            if (next !== position || !drawn)
                showFilm(next);
            busy ||= next !== target;
        }
        if (fx && fine && hero.bottom > 0) {
            lean.x += (lean.tx - lean.x) * .07;
            lean.y += (lean.ty - lean.y) * .07;
            page.style.setProperty("--mx", lean.x.toFixed(3));
            page.style.setProperty("--my", lean.y.toFixed(3));
            busy ||= Math.abs(lean.tx - lean.x) + Math.abs(lean.ty - lean.y) > .004;
        }
        if (mood.at !== mood.to) {
            mood.at = Math.abs(mood.to - mood.at) < .002 ? mood.to : mood.at + (mood.to - mood.at) * .16;
            capsule.style.setProperty("--m", mood.at.toFixed(4));
            busy ||= mood.at !== mood.to;
        }
        let t = 1;
        if (fx) {
            const target = clamp(-i.top / insideRun);
            // The wheel moves in steps; the cut should not. A jump (a menu link) is not smoothed.
            crossing = crossing < 0 || Math.abs(target - crossing) > .4 || Math.abs(target - crossing) < .001 ? target : crossing + (target - crossing) * .22;
            t = crossing;
            busy ||= t !== target;
            split(t);
            reveal();
        }
        setCurrent(price < vh * .5 ? "pricing" : (fx ? t > CUT : i.top < vh * .5) ? "features" : a.top < vh * .35 ? "about" : null);
        if (past !== (hero.bottom < vh * .35)) {
            past = !past;
            root.classList.toggle("past", past);
            placeMarker();
        }
        if (busy)
            wake();
    }
    stage.on(window, "scroll", wake, { passive: true });
    if (fx && fine) {
        stage.on(window, "pointermove", (e) => { lean.tx = (e.clientX / innerWidth) * 2 - 1; lean.ty = (e.clientY / innerHeight) * 2 - 1; wake(); }, { passive: true });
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
                pull(clamp(dx * .06, -10, 10), clamp(dy * .14, -6, 6));
            else
                pull(0, 0);
        });
        stage.on(act, "pointerleave", () => pull(0, 0));
    }
    /* ---------- Pricing ---------- */
    const tier = $("#tier");
    for (const choice of $$(".plan input"))
        stage.on(choice, "change", () => { tier.textContent = choice.value; });
    /* ---------- Start ---------- */
    function layout() { measure(); placeMarker(); wake(); }
    if (fx)
        showFilm(0);
    layout();
    let width = innerWidth;
    // A phone's address bar only changes the height: ignore that, so the page never jumps mid-scroll.
    stage.on(window, "resize", () => { if (innerWidth !== width || fine) {
        width = innerWidth;
        layout();
    } });
    stage.fontsReady(layout);
    stage.sharpen();
    sharpenGlass();
    stage.loaded(() => {
        void loadReel();
        stage.frame(() => goTo(location.hash.slice(1), false));
    });
}
