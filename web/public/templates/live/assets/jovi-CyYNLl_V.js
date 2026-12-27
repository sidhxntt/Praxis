import{a as e,i as t,n,o as r,r as i,s as a,t as o}from"./jsx-runtime-p0B3CGWp.js";var s=a(),c=r(),l={brand:`jovi`,cta:`Start work with`,href:`#contact`,media:`/templates-media/jovi`},u=`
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
`;function d(e){let t=Object.fromEntries(Object.entries(e).filter(([e,t])=>e in l&&t!==void 0));return{...l,...t}}var f=`<path d="M30.58 25.13C25.74 25.13 21.67 26.67 18.48 29.86C15.29 33.05 13.75 37.13 13.75 41.96C13.75 46.80 15.29 50.88 18.48 54.06C21.67 57.25 25.74 58.79 30.58 58.79C35.42 58.79 39.49 57.25 42.68 54.06C45.87 50.88 47.41 46.80 47.41 41.96C47.41 37.13 45.87 33.05 42.68 29.86C39.49 26.67 35.42 25.13 30.58 25.13M30.58 69.47C22.55 69.47 15.84 66.83 10.67 61.66C5.39 56.48 2.75 49.88 2.75 41.96C2.75 34.04 5.39 27.44 10.67 22.27C15.84 17.11 22.55 14.47 30.58 14.47C38.61 14.47 45.32 17.11 50.49 22.27C55.77 27.44 58.41 34.04 58.41 41.96C58.41 49 56.32 55.05 52.03 60L26.51 92.56L12.65 92.56M89.32 38.66C96.91 38.66 103.18 41.30 108.13 46.47C113.08 51.64 115.50 58.24 115.50 66.16C115.50 74.08 112.86 80.69 107.69 85.86C102.41 91.02 95.70 93.66 87.67 93.66C80.08 93.66 73.70 91.25 68.53 86.52C63.36 81.78 60.61 75.73 60.06 68.36L71.06 68.36C71.61 72.66 73.37 76.17 76.34 78.92C79.42 81.67 83.16 83 87.67 83C92.51 83 96.58 81.45 99.77 78.27C102.96 75.08 104.50 71 104.50 66.16C104.50 61.33 102.96 57.25 99.77 54.06C96.58 50.88 92.51 49.34 87.67 49.34C79.53 49.34 74.14 52.74 71.50 59.56L60.39 59.56L64.57 15.56L110.77 15.56L110.77 26.02L74.58 26.02L72.93 44.38C77.55 40.53 83.05 38.66 89.32 38.66"/>`,p=`<svg viewBox="0 0 19.5 19.5" fill="#fff" aria-hidden="true"><path fill-rule="evenodd" d="M0.75 0C0.34 0 0 0.34 0 0.75L0 18.75C0 19.16 0.34 19.5 0.75 19.5L18.75 19.5C19.16 19.5 19.5 19.16 19.5 18.75L19.5 0.75C19.5 0.34 19.16 0 18.75 0L0.75 0ZM10.5 11.41L10.5 5.22L9 5.22L9 11.41L7.28 9.69L6.22 10.75L9.75 14.28L13.28 10.75L12.22 9.69L10.5 11.41Z"/></svg>`,m=Array.from({length:24},(e,t)=>`<line x1="200" y1="${t%6?19:13}" x2="200" y2="33" stroke="#000" stroke-width="${t%6?2:4}" stroke-linecap="round" transform="rotate(${t*15} 200 200)" style="--i:${t}"/>`).join(``),h=[[`M`,1],[`T`,.86],[`W`,.9],[`T`,.74],[`F`,.82],[`S`,.5],[`S`,.4]].map(([e,t],n)=>`<span><i style="--v:${t};--i:${n}"></i>${e}</span>`).join(``),g={1:{w:66,rows:[1],ar:1.55,drop:24,stray:()=>0},5:{w:35,rows:[3,2],ar:1.45,drop:2,stray:e=>Math.sin(e*5.1)*1.6},40:{w:10.4,rows:[10,9,8,7,6],ar:1.5,drop:2,stray:e=>Math.sin(e*12.9)*1.1}};function _(e,t){let{w:n,rows:r,ar:i,drop:a,stray:o}=g[t],s=Math.max(...r),c=s>1?(100-n)/(s-1):0,l=0,u=``;return r.forEach((t,r)=>{let s=(100-c*(t-1)-n)/2;for(let d=0;d<t;d++,l++){let t=o(l);u+=`<span style="--x:${(s+d*c+t).toFixed(2)};--y:${(r*n*.84*i-a+Math.abs(t)).toFixed(2)};--w:${n};--i:${l};--r:${(Math.sin(l*7.7)*60).toFixed(0)}deg"><img src="${e}/ball.webp" alt="" width="204" height="204" loading="lazy"></span>`}}),`<span class="pile" style="--ar:${i}" aria-hidden="true">${u}</span>`}function ee(t={}){let r=d(t),a=i(r.media),o=i(r.brand),s=`<img class="pic" src="${a}/eye-asleep.webp" alt="" width="812" height="812"><svg class="num" viewBox="0 15.56 118 77" role="img" aria-label="95">${f}</svg><p class="cap95">percent of <br>routine questions <br>handled <br>automatically</p>`;return`<div data-template="jovi">${n}<style>${e(`jovi`)}${u}</style>
<header class="bar">
  <nav class="panel" aria-label="Sections">
    <a class="logo" href="#top" aria-label="${o}, back to top"><svg class="icon" viewBox="0 0 34 34" aria-hidden="true"><circle cx="17" cy="17" r="17"/><path transform="translate(6 6)" fill="#eaeaea" d="M11 0C15.72 0 19.74 2.97 21.3 7.14C20.51 8.53 19.56 10.75 17 11L22 11C22 15.72 19.03 19.74 14.86 21.3C13.47 20.51 11.25 19.56 11 17C14.31 17 17 14.31 17 11C17 7.69 14.31 5 11 5C7.69 5 5 7.69 5 11C5 14.31 7.69 17 11 17L11 22C6.28 22 2.26 19.03 0.7 14.86C1.49 13.47 2.44 11.25 5 11L0 11C0 6.28 2.97 2.26 7.14 0.7C8.53 1.49 10.75 2.44 11 5L11 0Z"/></svg><svg class="word" viewBox="0 0 29 20" aria-hidden="true"><path d="M1.30 6.83L3.30 6.83L3.30 20.83L1.30 20.83M3.90 4.23L2.30 5.83L0.70 4.23L2.30 2.63M9.76 15.09C10.70 15.09 11.48 14.79 12.10 14.17C12.72 13.55 13.02 12.77 13.02 11.83C13.02 10.89 12.72 10.11 12.10 9.49C11.48 8.87 10.70 8.57 9.76 8.57C8.82 8.57 8.04 8.87 7.42 9.49C6.80 10.11 6.50 10.89 6.50 11.83C6.50 12.77 6.80 13.55 7.42 14.17C8.04 14.79 8.82 15.09 9.76 15.09M9.76 6.63C11.28 6.63 12.54 7.13 13.52 8.11C14.52 9.09 15.02 10.33 15.02 11.83C15.02 13.33 14.52 14.57 13.52 15.55C12.54 16.53 11.28 17.03 9.76 17.03C8.24 17.03 6.98 16.53 6 15.55C5 14.57 4.50 13.33 4.50 11.83C4.50 10.33 5 9.09 6 8.11C6.98 7.13 8.24 6.63 9.76 6.63M24.82 6.83L20.82 16.83L18.62 16.83L14.62 6.83L16.72 6.83L19.72 14.33L22.72 6.83M25.42 6.83L27.42 6.83L27.42 16.83L25.42 16.83M28.02 4.23L26.42 5.83L24.82 4.23L26.42 2.63"/></svg></a>
    <div class="menu"><a href="#about">About</a><a href="#features">Features</a><a href="#pricing">Pricing</a></div>
    <svg class="grid4" viewBox="0 0 15 15" aria-hidden="true"><circle cx="1.5" cy="7.5" r="1.5"/><circle cx="7.5" cy="1.5" r="1.5"/><circle cx="7.5" cy="7.5" r="1.5"/><circle cx="13.5" cy="7.5" r="1.5"/><circle cx="7.5" cy="13.5" r="1.5"/></svg>
    <span class="marker" aria-hidden="true"></span>
  </nav>
  <a class="start" href="#pricing">Start of work ${p}</a>
</header>

<main>
  <div class="hero">
    <section class="stage" id="stage" aria-labelledby="title">
      <h1 class="hush" id="title"><span data-slot="brand">${o}</span> bot</h1>
      <div class="board">
        <div class="scene" id="scene">
          <img class="awake" src="${a}/droid-awake-1600.webp" data-width="1600" data-sharp="${a}/droid-awake.webp" alt="A glossy robot head with an orange visor, its eyes lit" width="1600" height="1000">
          <img class="asleep" src="${a}/droid-asleep-1600.webp" data-width="1600" data-sharp="${a}/droid-asleep.webp" alt="" width="1600" height="1000" fetchpriority="high">
          <canvas id="film" aria-hidden="true"></canvas>
        </div>
        <div class="word w-jovi" aria-hidden="true"><svg viewBox="0 0 374 260"><clipPath id="cut-jovi"><path d="M16.90 88.79L42.90 88.79L42.90 270.79L16.90 270.79M50.70 54.99L29.90 75.79L9.10 54.99L29.90 34.19M126.88 196.17C139.10 196.17 149.24 192.27 157.30 184.21C165.36 176.15 169.26 166.01 169.26 153.79C169.26 141.57 165.36 131.43 157.30 123.37C149.24 115.31 139.10 111.41 126.88 111.41C114.66 111.41 104.52 115.31 96.46 123.37C88.40 131.43 84.50 141.57 84.50 153.79C84.50 166.01 88.40 176.15 96.46 184.21C104.52 192.27 114.66 196.17 126.88 196.17M126.88 86.19C146.64 86.19 163.02 92.69 175.76 105.43C188.76 118.17 195.26 134.29 195.26 153.79C195.26 173.29 188.76 189.41 175.76 202.15C163.02 214.89 146.64 221.39 126.88 221.39C107.12 221.39 90.74 214.89 78 202.15C65 189.41 58.50 173.29 58.50 153.79C58.50 134.29 65 118.17 78 105.43C90.74 92.69 107.12 86.19 126.88 86.19M322.66 88.79L270.66 218.79L242.06 218.79L190.06 88.79L217.36 88.79L256.36 186.29L295.36 88.79M330.46 88.79L356.46 88.79L356.46 218.79L330.46 218.79M364.26 54.99L343.46 75.79L322.66 54.99L343.46 34.19"/></clipPath><g clip-path="url(#cut-jovi)"><image class="glass" data-from="-30 148" data-to="-228 124" transform="translate(-228 124)" x="-53.4" y="-185.3" width="987" height="493.5" href="${a}/glass-988.webp"/></g></svg></div>
        <div class="word w-bot" aria-hidden="true"><svg viewBox="0 0 392 260"><clipPath id="cut-bot"><path d="M116.74 184.73C124.80 176.67 128.70 166.53 128.70 153.79C128.70 141.05 124.80 130.91 116.74 122.85C108.68 114.79 98.54 110.89 85.80 110.89C73.06 110.89 62.92 114.79 54.86 122.85C46.80 130.91 42.90 141.05 42.90 153.79C42.90 166.53 46.80 176.67 54.86 184.73C62.92 192.79 73.06 196.69 85.80 196.69C98.54 196.69 108.68 192.79 116.74 184.73M42.90 36.79L42.90 105.95C55.38 92.69 70.98 86.19 89.70 86.19C108.16 86.19 123.76 92.69 135.98 105.43C148.46 118.43 154.70 134.55 154.70 153.79C154.70 173.03 148.46 189.15 135.98 202.15C123.76 214.89 108.16 221.39 89.70 221.39C70.98 221.39 55.38 214.89 42.90 201.63L42.90 218.79L16.90 218.79L16.90 36.79M230.88 196.17C243.10 196.17 253.24 192.27 261.30 184.21C269.36 176.15 273.26 166.01 273.26 153.79C273.26 141.57 269.36 131.43 261.30 123.37C253.24 115.31 243.10 111.41 230.88 111.41C218.66 111.41 208.52 115.31 200.46 123.37C192.40 131.43 188.50 141.57 188.50 153.79C188.50 166.01 192.40 176.15 200.46 184.21C208.52 192.27 218.66 196.17 230.88 196.17M230.88 86.19C250.64 86.19 267.02 92.69 279.76 105.43C292.76 118.17 299.26 134.29 299.26 153.79C299.26 173.29 292.76 189.41 279.76 202.15C267.02 214.89 250.64 221.39 230.88 221.39C211.12 221.39 194.74 214.89 182 202.15C169 189.41 162.50 173.29 162.50 153.79C162.50 134.29 169 118.17 182 105.43C194.74 92.69 211.12 86.19 230.88 86.19M355.16 88.79L386.36 88.79L386.36 113.49L355.16 113.49L355.16 218.79L329.16 218.79L329.16 113.49L300.56 113.49L300.56 88.79L329.16 88.79L329.16 60.19L355.16 52.39"/></clipPath><g clip-path="url(#cut-bot)"><image class="glass" data-from="-150 130" data-to="-308 88" transform="translate(-308 88)" x="-212.4" y="-267.3" width="987" height="493.5" href="${a}/glass-988.webp"/></g></svg></div>
        <p class="say" id="say">Your AI <br>support droid <br>is here</p>
        <div class="card95">${s}</div>
        <a class="down" id="go" href="#about">Scroll down<svg viewBox="0 0 30 12" fill="currentColor" aria-hidden="true"><path d="M29.23 6.02L0.62 6.02C0.28 6.02 0 5.74 0 5.4C0 5.06 0.28 4.79 0.62 4.79L27.74 4.79L24.01 1.05C23.77 0.81 23.77 0.42 24.01 0.18C24.25 -0.06 24.64 -0.06 24.88 0.18L29.67 4.97C29.84 5.14 29.9 5.41 29.8 5.64C29.7 5.87 29.48 6.02 29.23 6.02Z"/><path transform="translate(23.8 4.8)" d="M0.61 6.02C0.46 6.02 0.3 5.96 0.18 5.84C-0.06 5.6 -0.06 5.21 0.18 4.97L4.97 0.18C5.21 -0.06 5.6 -0.06 5.84 0.18C6.08 0.42 6.08 0.81 5.84 1.05L1.05 5.84C0.93 5.96 0.77 6.02 0.61 6.02Z"/></svg></a>
      </div>
    </section>
  </div>

  <div class="about-track">
    <section class="about" id="about" aria-labelledby="about-title">
      <div class="tell">
        <div class="words">
          <h2 id="about-title" class="rise">It takes the easy ones. You keep the hard ones.</h2>
          <p class="body rise after"><span data-slot="brand">${o}</span> reads your help pages and past replies, then answers in your tone. When it isn’t sure, it says so and passes the chat to a person, notes attached.</p>
        </div>
        <div class="card95" id="card">${s}</div>
      </div>
      <div class="talk">
        <div class="log" id="log"><ol aria-live="polite" aria-label="Example conversation">
          <li class="you"><small>Mara</small>Hi, is this a real person?</li>
          <li><small data-slot="brand">${o}</small>No, I’m the droid. I can fetch a person if you like.</li>
          <li class="you"><small>Mara</small>You’ll do. Do you ship to the islands?</li>
          <li><small data-slot="brand">${o}</small>Every Tuesday and Friday. It takes three days.</li>
          <li class="you"><small>Mara</small>My parcel says delivered. It isn’t here.</li>
          <li><small data-slot="brand">${o}</small>Your neighbour at number 14 signed for it at 9:12. Shall I ask them to keep it until six?</li>
          <li class="you"><small>Mara</small>Oh! Yes, please.</li>
          <li><small data-slot="brand">${o}</small>Done. They’ll be home all afternoon.</li>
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
      <header><h2 id="features-title">Three things to&nbsp;watch</h2><p><span data-slot="brand">${o}</span> has no dashboard to learn. One look tells you it is awake, working and in a good mood.</p></header>
      <div class="tiles">
        <article class="tile t-lens">
          <h3 class="late">Always on</h3>
          <div class="dial" aria-hidden="true">
            <svg class="marks late" viewBox="0 0 400 400">${m}</svg>
            <div class="lens shared" id="s-pic"><div class="zoom"><img src="${a}/eye-awake.webp" alt="" width="812" height="812"><img class="asleep" src="${a}/eye-asleep.webp" alt="" width="812" height="812"></div></div>
            <div class="rim late"></div>
            <div class="hour late"><img src="${a}/ball.webp" alt="" width="240" height="240"></div>
          </div>
          <p class="late" id="clock">Twenty-four marks, one for each hour. It has never missed one.</p>
        </article>
        <article class="tile t-bars">
          <h3 class="late">Questions handled</h3>
          <div class="n shared" id="s-num" role="img" aria-label="95"><svg viewBox="0 15.56 118 77" aria-hidden="true">${f}</svg><svg class="white" viewBox="0 15.56 118 77" aria-hidden="true">${f}</svg></div>
          <p class="cap95 shared" id="s-cap">percent of <br>routine questions <br>handled <br>automatically</p>
          <div class="week late" id="week" role="img" aria-label="Questions per day: busiest on Monday, quietest on Sunday">${h}</div>
        </article>
        <article class="tile t-mood">
          <div class="head late"><h3 id="mood-label">Mood of the queue</h3><output id="mood" for="mood-range">Calm</output></div>
          <div class="capsule late" id="capsule"><span class="glow"></span><img class="ball" src="${a}/ball.webp" alt="" width="240" height="240"><input type="range" id="mood-range" min="0" max="100" value="8" aria-labelledby="mood-label" aria-valuetext="Calm"></div>
          <p class="then late" id="then"><span data-slot="brand">${o}</span> answers everything itself.</p>
        </article>
      </div>
    </section>
  </div>

  <section class="pricing" id="pricing" aria-labelledby="pricing-title">
    <div class="top"><h2 id="pricing-title" class="rise">One ball, one chat at&nbsp;a&nbsp;time</h2><p class="rise after">Pick how many people <span data-slot="brand">${o}</span> can talk to at once. Everything else is the same on every plan.</p></div>
    <fieldset class="plans"><legend class="hush">Plan</legend>
      <label class="plan"><input type="radio" name="plan" value="Solo"><span class="name">Solo<span class="eye" aria-hidden="true"></span></span><span class="cost">$19<small>a month</small></span><span class="what">One chat at a time. The next visitor waits a moment.</span>${_(a,1)}</label>
      <label class="plan"><input type="radio" name="plan" value="Crew" checked><span class="name">Crew<span class="eye" aria-hidden="true"></span></span><span class="cost">$79<small>a month</small></span><span class="what">Five at once. Enough for most shops.</span>${_(a,5)}</label>
      <label class="plan"><input type="radio" name="plan" value="Crowd"><span class="name">Crowd<span class="eye" aria-hidden="true"></span></span><span class="cost">$290<small>a month</small></span><span class="what">Forty at once, for launch days and bad days.</span>${_(a,40)}</label>
    </fieldset>
    <div class="end">
      <div class="act"><p class="close rise">It’s awake. Give it something to do.</p><a id="apply" href="${i(r.href)}"><span><span data-slot="cta">${i(r.cta)}</span> <span id="tier">Crew</span></span>${p}</a><p><span data-slot="brand">${o}</span> is a made-up product. The prices, numbers and people on this page are placeholders.</p></div>
      <div class="peek" aria-hidden="true"><img src="${a}/droid-awake-1600.webp" data-width="1600" data-sharp="${a}/droid-awake.webp" alt="" width="1600" height="1000" loading="lazy"></div>
    </div>
  </section>
</main>
<footer id="contact"><span><span data-slot="brand">${o}</span> bot, 2026</span><a href="mailto:hello@example.com">hello@example.com</a></footer>
</div>`}function v(e,n={}){let r=n,i=t(e,`jovi`,()=>ee(n)),a=()=>{let e=d(r);i.setText(`brand`,e.brand),i.setText(`cta`,e.cta),i.$(`.logo`).setAttribute(`aria-label`,`${e.brand}, back to top`),i.$(`#apply`).setAttribute(`href`,e.href)};return a(),i.alive&&(E(i,d(n).media,()=>d(r).brand),i.on(i.$(`#apply`),`click`,()=>{let e=i.$(`.plan input:checked`).value;r.onAction?.(e),i.emit(`action`,e)})),{update(e){r=e,a()},destroy:i.destroy}}var y=(e,t=0,n=1)=>Math.min(n,Math.max(t,e)),b=(e,t,n)=>y((e-t)/(n-t)),x=(e,t,n)=>e+(t-e)*n,S=e=>e*e*(3-2*e),C=e=>e<.5?4*e*e*e:1-(-2*e+2)**3/2,te=[`lens`,`bars`,`mood`],w=(e,t,n)=>({x:x(e.x,t.x,n),y:x(e.y,t.y,n),w:x(e.w,t.w,n),h:x(e.h,t.h,n)}),T=[{below:34,name:`Calm`,then:`{brand} answers everything itself.`},{below:69,name:`Busy`,then:`{brand} answers first. The long ones wait for a person.`},{below:101,name:`Heated`,then:`Straight to a person, with the whole story attached.`}];function E(e,t,n){let{root:r,fx:i,$:a,$$:o}=e,s=matchMedia(`(hover: hover) and (pointer: fine)`).matches;function c(e,t){e.replaceChildren(...t.split(`{brand}`).flatMap((e,t)=>{if(!t)return[e];let r=document.createElement(`span`);return r.dataset.slot=`brand`,r.textContent=n(),[r,e]}))}let l=new Date;a(`.hour`).style.setProperty(`--hour`,String(l.getHours()+l.getMinutes()/60)),c(a(`#clock`),`It is ${l.toLocaleTimeString(`en-GB`,{hour:`2-digit`,minute:`2-digit`})} where you are. {brand} is awake, and it will be at three in the morning.`);let u=a(`.hero`),d=a(`#stage`),f=a(`#about`),p=a(`.about-track`),m=a(`.inside`),h=a(`#features`),g=a(`#pricing`),_=a(`#contact`),ee=a(`.bar`),v=a(`.panel`),E=matchMedia(`(max-width: 700px), (min-aspect-ratio: 5/4)`),D=!1,O=innerHeight,k=0,A=1,j=1,M=null;function N(){D=i&&E.matches,r.classList.toggle(`pin`,D);let e=document.createElement(`div`);e.style.cssText=`position:fixed;visibility:hidden;height:100svh;width:0`,r.append(e),O=e.offsetHeight||innerHeight,e.remove(),k=Math.min(0,O-d.offsetHeight);let t=Math.min(0,O-f.offsetHeight);d.style.setProperty(`--hero-top`,k+`px`),f.style.setProperty(`--about-top`,t+`px`),A=Math.max(1,u.offsetHeight-d.offsetHeight),j=Math.max(1,m.offsetHeight-h.offsetHeight),i&&ct(t)}let P=a(`#film`),F=P.getContext(`2d`),I=a(`#go`),L=`${t}/${matchMedia(`(max-width: 700px)`).matches?`film-m`:`film`}/`,R={total:0,images:[],loaded:0},z=0,B=``,V=``;async function ne(){if(!i||e.saveData)return;let t=await e.json(`${L}manifest.json`);if(!t)return;P.style.left=t.x*100+`%`,P.style.width=t.w*100+`%`,R.total=t.frames.length,R.images=Array(R.total);let n=new Set;for(let e of[12,6,3,1])for(let t=0;t<R.total;t+=e)n.add(t);let r=[...n];await Promise.all(Array.from({length:6},async()=>{for(let n=r.shift();n!==void 0;n=r.shift())try{R.images[n]=await e.picture(L+t.frames[n]),R.loaded++,B=``,lr()}catch{}}))}let re=(e,t)=>{for(let n=e;n>=0&&n<R.total;n+=t)if(R.images[n])return n;return-1};function ie(e){let t=e*(R.total-1),n=re(Math.floor(t),-1),r=re(Math.ceil(t),1);n<0&&(n=r),r<0&&(r=n);let i=R.images[n],a=R.images[r];if(!i||!a)return;let o=n===r?0:Math.round((t-n)/(r-n)*8)/8,s=n+`:`+r+`:`+o;s!==B&&(B=s,P.width!==i.naturalWidth&&(P.width=i.naturalWidth,P.height=i.naturalHeight),F.globalCompositeOperation=`copy`,F.globalAlpha=1-o,F.drawImage(i,0,0),o&&(F.globalCompositeOperation=`lighter`,F.globalAlpha=o,F.drawImage(a,0,0)),F.globalAlpha=1)}let ae=(e,t)=>{let[n=0,r=0]=(e.getAttribute(t)??``).split(` `).map(Number);return{x:n,y:r}},oe=o(`.glass`).map(e=>({el:e,a:ae(e,`data-from`),b:ae(e,`data-to`)}));function se(e){z=e;let t=R.loaded>5;t&&e>.002&&ie(e);let n=e>=.997||!t&&e>.5?`landed`:e<=.003||!t?``:`playing`;n!==V&&(V=n,d.classList.toggle(`playing`,n===`playing`),d.classList.toggle(`landed`,n===`landed`));for(let{el:t,a:n,b:r}of oe)t.setAttribute(`transform`,`translate(${x(n.x,r.x,e).toFixed(1)} ${x(n.y,r.y,e).toFixed(1)})`)}let H=0,ce=0,U=()=>{e.cancelFrame(H),H=0};for(let t of[`wheel`,`touchstart`,`pointerdown`,`keydown`])e.on(window,t,U,{passive:!0,capture:!0});function le(t,n){U();let r=scrollY,i=performance.now(),a=o=>{let s=y((o-i)/n);scrollTo({top:x(r,t,s<.5?2*s*s:1-(-2*s+2)**2/2),behavior:`instant`}),H=s<1?e.frame(a):0};H=e.frame(a)}function W(){if(V===`landed`)return or(`about`,!0);if(D)return le(e.pageTop(u)-k+A*.92,5e3);if(!i||R.loaded<6)return or(`about`,i);let t=performance.now(),n=z;e.cancelFrame(ce);let r=i=>{let a=x(n,1,y((i-t)/5e3));se(a),a<1&&(ce=e.frame(r))};ce=e.frame(r)}if(e.on(window,`keydown`,t=>{let n=u.getBoundingClientRect();t.key===`Escape`&&D&&n.top<0&&n.bottom>O*.5&&le(e.pageTop(r),1400)}),i){let e=a(`#say`),t=(e.textContent??``).replace(/\s+/g,` `).trim(),n=0;e.innerHTML=`<span class="hush">${t}</span><span aria-hidden="true">${e.innerHTML.split(`<br>`).map(e=>[...e.trim()].map(e=>e===` `?` `:`<i style="--t:${((Math.sin(++n*91.7)+1)/2).toFixed(2)}">${e}</i>`).join(``)).join(` <br>`)}</span>`}let ue=.24,de=.47,et=.58,tt={lens:a(`.p-lens`),bars:a(`.p-bars`),mood:a(`.p-mood`),whole:a(`.p-whole`)},G=a(`#card`),K=a(`#s-pic`),nt=a(`.zoom`,K),rt=a(`.asleep`,K),it=a(`#s-num`),at=a(`.white`,it),ot=a(`svg`,it),st=a(`#s-cap`);function ct(e){let t=[K,it,st];for(let e of t)e.style.transform=`none`;let n=h.getBoundingClientRect(),r=f.getBoundingClientRect(),i=n.width,o=n.height,s=(e,t=n,r=0)=>{let i=e.getBoundingClientRect();return{x:i.left-t.left,y:i.top-t.top+r,w:i.width,h:i.height}},c=G.style.cssText;G.style.cssText=``;let l=parseFloat(getComputedStyle(G).width)/322,u=s(G,r,e),d=s(a(`.t-lens`)),p=s(a(`.t-bars`)),m=s(a(`.t-mood`)),g=p.x<d.x+d.w/2,_=(d.x+d.w+p.x)/2,b=(p.y+p.h+m.y)/2,x=(d.y+d.h+p.y)/2,S=g&&Math.abs(p.y-m.y)<2,C=(p.x+p.w+m.x)/2,te=s(a(`.num`,G),r,e),w=s(it),T={a:s(a(`.cap95`,G),r,e),b:s(st),k:20*l/parseFloat(getComputedStyle(st).fontSize)},E=ee.getBoundingClientRect().top<O/2?parseFloat(getComputedStyle(v).height):0,D=E?0:76,k=77/118,A=g?{x:0,y:0,w:i,h:O*.5}:{x:0,y:0,w:_,h:o},j=g?y(i/330,1.15,1.7):2,N=g?y(O*.025,14,30):i*.03,P=T.b.h*j,F=g?O-A.h-D-P-N*3:b-E-60,I=Math.min(F/k,(g?i:i-_)*.78),L=g?20:_+N,R=g?A.h+N:E+(b-E-I*k)/2;M={W:i,H:o,c:l,from:u,radius:parseFloat(getComputedStyle(a(`.t-lens`)).borderTopLeftRadius),tiles:{lens:d,bars:p,mood:m},full:S?{lens:{x:0,y:0,w:i,h:x},bars:{x:0,y:x,w:C,h:o-x},mood:{x:C,y:x,w:i-C,h:o-x}}:g?{lens:{x:0,y:0,w:i,h:x},bars:{x:0,y:x,w:i,h:b-x},mood:{x:0,y:b,w:i,h:o-b}}:{lens:{x:0,y:0,w:_,h:o},bars:{x:_,y:0,w:i-_,h:b},mood:{x:_,y:b,w:i-_,h:o-b}},pic:{a:s(a(`.pic`,G),r,e),b:s(K)},num:{a:{x:te.x+te.w/2,y:te.y+te.h/2,w:118*l},b:{x:w.x+w.w/2,y:w.y+w.h/2,w:w.w,h:w.h}},cap:T,beat:{eye:A,stacked:g,num:{x:L+I/2,y:R+I*k/2,w:I},cap:{x:L+I*.023,y:g?R+I*k+N:b+N*.6,k:j}}},G.style.cssText=c;for(let e of t)e.style.transform=``;lt=-1}let lt=-1;function ut(e){if(e===lt||!M)return;lt=e;let{W:t,H:n,c:r,from:i,radius:a,tiles:o,full:s}=M,c=(e,r,i)=>{e.style.visibility=`visible`,e.style.clipPath=`inset(${r.y.toFixed(2)}px ${(t-r.x-r.w).toFixed(2)}px ${(n-r.y-r.h).toFixed(2)}px ${r.x.toFixed(2)}px round ${i.toFixed(1)}px)`},l=e>ue,u=e>=.55,d=e>=.93;if(h.classList.toggle(`on`,l),h.classList.toggle(`dark`,u),h.classList.toggle(`landed`,d),G.style.visibility=l?`hidden`:``,f.style.setProperty(`--gone`,S(b(e,.19,.32)).toFixed(3)),f.style.setProperty(`--fog`,S(b(e,.26,.41000000000000003)).toFixed(3)),h.style.setProperty(`--late`,S(b(e,.86,.97)).toFixed(3)),h.style.setProperty(`--head`,S(b(e,.84,.95)).toFixed(3)),!l||d){for(let e of[K,it,st])e.style.transform=``;for(let e of[K,at,ot])e.style.clipPath=``;nt.style.transform=ot.style.opacity=``,rt.style.opacity=at.style.opacity=d?`0`:`1`;return}let p={x:0,y:0,w:t,h:n},m=C(b(e,ue,de));if(e<et){for(let e of te)tt[e].style.visibility=`hidden`;c(tt.whole,w(i,p,m),30*r*(1-m))}else tt.whole.style.visibility=`hidden`,te.forEach((t,n)=>{let r=Math.max(.012*S(b(e,et,.61)),C(b(e,.6+n*.025,.88+n*.025)));c(tt[t],w(s[t],o[t],r),a*Math.min(1,r*1.6)),tt[t].style.setProperty(`--tint`,S(b(r,.1,.85)).toFixed(3))});let g=M.beat,_=M.pic.b,ee=C(b(e,.56,.85)),v=w(w(M.pic.a,g.eye,m),_,ee),T=Math.max(v.w,v.h),E=v.x+(v.w-T)/2,D=v.y+(v.h-T)/2,O=Math.max(m,ee);K.style.transform=`translate(${(E-_.x).toFixed(2)}px, ${(D-_.y).toFixed(2)}px) scale(${(T/_.w).toFixed(4)})`;let k=(T-v.w)/2/T*100,A=(T-v.h)/2/T*100;K.style.clipPath=`inset(${A.toFixed(3)}% ${k.toFixed(3)}% round ${x(x(13.33,0,m),50,ee).toFixed(2)}%)`;let j=x(.739,1,O),N=x(8.11,0,O);nt.style.transform=`translate(${N.toFixed(3)}%, ${x(12.05,0,O).toFixed(3)}%) scale(${j.toFixed(4)})`,rt.style.opacity=(1-S(b(e,.44,.57))).toFixed(3);let P=M.num,F=M.pic.a,I=Math.min(v.w,v.h)/F.w,L=S(b(e,.395,.448)),R=C(b(e,.56,.74)),z=C(b(e,.64,.84)),B=P.b.h/P.b.w,V={x:v.x+v.w*(P.a.x-F.x)/F.w,y:v.y+v.h*(P.a.y-F.y)/F.h,w:P.a.w*I},ne=x(x(V.w,g.num.w,L),P.b.w,R),re=ne/P.b.w,ie=x(g.num.x-g.num.w/2,P.b.x-P.b.w/2,z),ae=x(g.num.y-g.num.w*B/2,P.b.y-P.b.h/2,z),oe=L<1?x(V.x,g.num.x,L):ie+ne/2,se=L<1?x(V.y,g.num.y,L):ae+ne*B/2,H=x(-90,0,L);it.style.transform=`translate(${(oe-P.b.x+P.b.w/2).toFixed(2)}px, ${(se-P.b.y+P.b.h/2).toFixed(2)}px) rotate(${H.toFixed(2)}deg) scale(${re.toFixed(4)}) translate(${-P.b.w/2}px, ${-P.b.h/2}px)`;let ce=g.stacked?v.y+v.h:Math.min(v.x+v.w,E+T*(N/100+j*.973)),U=4e3,le=H*Math.PI/180,W=(e,t)=>{let n=(e-oe)/re,r=(t-se)/re;return`${(n*Math.cos(le)+r*Math.sin(le)+P.b.w/2).toFixed(1)}px ${(r*Math.cos(le)-n*Math.sin(le)+P.b.h/2).toFixed(1)}px`},ct=(e,t)=>`polygon(${(g.stacked?[W(-4e3,e),W(U,e),W(U,t),W(-4e3,t)]:[W(e,-4e3),W(t,-4e3),W(t,U),W(e,U)]).join(`, `)})`,ut=L>0&&L<1;at.style.opacity=L<1?`1`:`0`,ot.style.opacity=L>0?`1`:`0`,at.style.clipPath=ut?ct(-4e3,ce):``,ot.style.clipPath=ut?ct(ce,U):``;let q=M.cap,J=C(b(e,ue,.44)),dt=g.stacked?C(b(e,ue,.34)):J,en=g.stacked?C(b(e,.3,.44)):J,tn=C(b(e,.57,.74)),nn=C(b(e,.67,.84)),Y=x(x(q.a.y,g.cap.y,dt),q.b.y,nn),X=x(x(q.a.x,g.cap.x,en),q.b.x,tn);if(g.stacked&&e<de){X=x(X,Math.max(X,v.x+v.w+8),y((v.y+v.h+8-Y)/24));let e=w(i,p,m),t=x(q.k,g.cap.k,J);X=Math.min(X,e.x+e.w-q.b.w*t-10),Y=Math.min(Y,e.y+e.h-q.b.h*t-14)}st.style.transform=`translate(${(X-q.b.x).toFixed(2)}px, ${(Y-q.b.y).toFixed(2)}px) scale(${x(x(q.k,g.cap.k,J),1,tn).toFixed(4)})`}let q=a(`#log ol`),J=a(`#ask`),dt=!1,en=t=>new Promise(n=>{e.later(n,t)}),tn=`cubic-bezier(.16, 1, .3, 1)`;function nn(e){for(q.append(e),i&&(q.animate({transform:[`translateY(${e.offsetHeight}px)`,`none`]},{duration:620,easing:tn}),e.animate({opacity:[0,1]},{duration:320}));q.children.length>12;)q.firstElementChild?.remove()}function Y(e,...t){let r=document.createElement(`li`),i=document.createElement(`small`);return e===null?i.dataset.slot=`brand`:r.className=`you`,i.textContent=e??n(),r.append(i,...t),r}async function X(r){let a=document.createElement(`img`),o=document.createElement(`span`);a.src=`${t}/ball.webp`,a.alt=`${n()} is answering`,a.className=`ball`;let s=Y(null,a);if(nn(s),i?await a.animate({transform:[`none`,`translateY(-22%)`,`none`]},{duration:620,iterations:2,easing:`cubic-bezier(.45, 0, .4, 1)`}).finished.catch(()=>void 0):await en(300),e.signal.aborted)return;let c=r.split(` `);c.forEach((e,t)=>{let n=document.createElement(`span`);n.textContent=e+` `,o.append(n),i&&n.animate({opacity:[0,1]},{duration:200,delay:t*55,fill:`backwards`})});let l=Y(null,o),u=s.offsetHeight;s.replaceWith(l),i&&l.offsetHeight>u&&q.animate({transform:[`translateY(${l.offsetHeight-u}px)`,`none`]},{duration:500,easing:tn}),i&&await en(c.length*55)}e.on(J,`click`,async e=>{let t=e.target.closest(`button`);if(t&&!dt){dt=!0;for(let e of o(`button`,J))e.setAttribute(`aria-disabled`,`true`);nn(Y(`You`,t.textContent??``)),await en(i?420:0),await X(t.dataset.a??``),dt=!1;for(let e of o(`button`,J))e.removeAttribute(`aria-disabled`)}});let rn=i?o(`li`,q).slice(-2):[];for(let e of rn)e.remove();async function an(){let[e,t]=rn;rn=[],e&&t&&(dt=!0,await en(350),nn(e),await en(700),await X(t.lastChild?.textContent??``),dt=!1)}let on=a(`#mood-range`),sn=a(`#capsule`),cn=a(`#mood`),ln=a(`#then`),Z={at:.08,to:.08};e.on(on,`focus`,()=>{i&&!h.classList.contains(`landed`)&&or(`features`,!1)}),e.on(on,`input`,()=>{let e=T.find(({below:e})=>Number(on.value)<e);e&&(cn.textContent=e.name,c(ln,e.then),on.setAttribute(`aria-valuetext`,e.name),Z.to=Number(on.value)/100,i||(Z.at=Z.to,sn.style.setProperty(`--m`,String(Z.at))),lr())});let un=i?o(`.rise, .plan, .peek`):[];function dn(){if(rn.length){let e=q.getBoundingClientRect();e.bottom<O*1.02&&e.bottom>0&&an()}if(!un.length)return;let e=un.filter(e=>{let t=e.getBoundingClientRect();return t.top<O*(e.matches(`.plan`)?.72:.9)&&t.bottom>0});for(let t of e)t.classList.add(`seen`);e.length&&(un=un.filter(t=>!e.includes(t)))}let er=new Map(o(`.menu a`).map(e=>[e.hash.slice(1),e])),tr=a(`.marker`),nr=a(`.grid4`),rr;function ir(){let e=rr?er.get(rr):void 0,t=v.getBoundingClientRect(),n=(e??nr).getBoundingClientRect(),r=innerWidth<=700,i=e?r?n.left-t.left+n.width/2-3.5:n.left-t.left-15:n.left-t.left+n.width/2-4.5;(e||!r)&&(tr.style.transform=`translate(${i.toFixed(1)}px, 0) rotate(${(i*3).toFixed(0)}deg) scale(${e?1:.3})`),tr.style.opacity=e?`1`:`0`}let ar={top:()=>e.pageTop(r),about:()=>e.pageTop(p),features:()=>e.pageTop(m)+(i?j:0),pricing:()=>e.pageTop(g),contact:()=>e.pageTop(_)};function or(e,t){let n=ar[e];n&&(U(),scrollTo({top:n(),behavior:t&&i?`smooth`:`instant`}))}for(let t of o(`a`))e.on(t,`click`,n=>{let a=t.getAttribute(`href`)?.match(/^#(.+)$/)?.[1];if(!a||!ar[a]||n.metaKey||n.ctrlKey||n.shiftKey)return;if(n.preventDefault(),t===I&&i)return W();e.visit(a),or(a,!0);let o=r.querySelector(`#${a}`);o&&(o.tabIndex=-1,o.focus({preventScroll:!0}))});e.on(window,`popstate`,()=>or(location.hash.slice(1),!1));let sr=0,Q=-1,cr=!1,$={x:0,y:0,tx:0,ty:0},lr=()=>{sr||=e.frame(ur)};function ur(){sr=0;let e=!1,t=r.getBoundingClientRect(),n=u.getBoundingClientRect(),a=f.getBoundingClientRect(),o=m.getBoundingClientRect(),c=g.getBoundingClientRect().top;if(r.classList.toggle(`away`,t.bottom<=0||t.top>=O),D){let t=Math.max(1,R.total-1),r=Math.round(b((k-n.top)/A,.03,.86)*t)/t,i=Math.abs(r-z)<.0012?r:z+(r-z)*.18;i===z&&B||se(i),e||=i!==r}i&&s&&n.bottom>0&&($.x+=($.tx-$.x)*.07,$.y+=($.ty-$.y)*.07,d.style.setProperty(`--mx`,$.x.toFixed(3)),d.style.setProperty(`--my`,$.y.toFixed(3)),e||=Math.abs($.tx-$.x)+Math.abs($.ty-$.y)>.004),Z.at!==Z.to&&(Z.at=Math.abs(Z.to-Z.at)<.002?Z.to:Z.at+(Z.to-Z.at)*.16,sn.style.setProperty(`--m`,Z.at.toFixed(4)),e||=Z.at!==Z.to);let l=1;if(i){let t=y(-o.top/j);Q=Q<0||Math.abs(t-Q)>.4||Math.abs(t-Q)<.001?t:Q+(t-Q)*.22,l=Q,e||=l!==t,ut(l),dn()}(function(e){e!==rr&&(rr=e,er.forEach((t,n)=>{n===e?t.setAttribute(`aria-current`,`true`):t.removeAttribute(`aria-current`)}),ir())})(c<O*.5?`pricing`:(i?l>et:o.top<O*.5)?`features`:a.top<O*.35?`about`:null),cr!==n.bottom<O*.35&&(cr=!cr,r.classList.toggle(`past`,cr),ir()),e&&lr()}if(e.on(window,`scroll`,lr,{passive:!0}),i&&s){e.on(window,`pointermove`,e=>{$.tx=e.clientX/innerWidth*2-1,$.ty=e.clientY/innerHeight*2-1,lr()},{passive:!0});let t=a(`#apply`),n=a(`.act`),r=0,i=0,o=(e,n)=>{r=e,i=n,t.style.setProperty(`--px`,e+`px`),t.style.setProperty(`--py`,n+`px`)};e.on(n,`pointermove`,e=>{let n=t.getBoundingClientRect(),a=e.clientX-(n.left-r+n.width/2),s=e.clientY-(n.top-i+n.height/2);Math.abs(a)<n.width/2+60&&Math.abs(s)<n.height/2+40?o(y(a*.06,-10,10),y(s*.14,-6,6)):o(0,0)}),e.on(n,`pointerleave`,()=>o(0,0))}let dr=a(`#tier`);for(let t of o(`.plan input`))e.on(t,`change`,()=>{dr.textContent=t.value});function ei(){N(),ir(),lr()}i&&se(0),ei();let ti=innerWidth;e.on(window,`resize`,()=>{(innerWidth!==ti||s)&&(ti=innerWidth,ei())}),e.fontsReady(ei),e.sharpen(),function(){let n=a(`.w-jovi svg`).getBoundingClientRect();if(e.saveData||n.width/374*987*devicePixelRatio<=988)return;let r=`${t}/glass.webp`;e.picture(r).then(()=>{for(let{el:e}of oe)e.setAttribute(`href`,r)},()=>{})}(),e.loaded(()=>{ne(),e.frame(()=>or(location.hash.slice(1),!1))})}var D=o();c.createRoot(document.getElementById(`root`)).render(D.jsx(s.StrictMode,{children:D.jsx(function(e){let t=s.useRef(null),n=s.useRef(null),[r]=s.useState(()=>ee(e));return s.useLayoutEffect(()=>{let r=v(t.current,e);return n.current=r,()=>{n.current=null,r.destroy()}},[]),s.useLayoutEffect(()=>{n.current?.update(e)}),D.jsx(`div`,{ref:t,suppressHydrationWarning:!0,dangerouslySetInnerHTML:{__html:r}})},{})}));