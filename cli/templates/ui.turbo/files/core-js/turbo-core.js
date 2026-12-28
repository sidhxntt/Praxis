/**
 * VERDE S · landing page for a (fictional) sports car.
 *
 * The camera walks round a green car, waits for the visitor to press Start, and
 * follows it down a pale road (a film whose frames are unevenly spaced); the
 * car then drives into the light at the end of About, and the light fades to an
 * instrument cluster. Pricing is the road from above: the car stops at the
 * chosen version.
 *
 * render() is its whole markup as HTML (pure; it runs on the server), mount()
 * starts the film and the events on it, and the wrappers beside this file do
 * nothing else.
 */
import { EARLY_MOTION, escapeHtml, openStage, resetCss } from "./template-kit";
export const DEFAULTS = {
    brand: "Verde S",
    cta: "Reserve the",
    href: "#contact",
    media: "/templates-media/turbo",
};
const CSS = `
@font-face{font-family:"Inter Tight";font-style:normal;font-weight:100 900;font-display:swap;src:url("/fonts/inter-tight/inter-tight-latin-ext-wght-normal.woff2") format("woff2");unicode-range:U+20,U+A0,U+100-130,U+132-148,U+14A-151,U+154-1C3,U+1C5-2BA,U+2BC-2C5,U+2C7-2CC,U+2CE-2D7,U+2DD-301,U+303-304,U+308,U+323,U+329,U+1D43,U+1D47-1D49,U+1D4D,U+1D4F-1D50,U+1D52,U+1D56-1D58,U+1D5B,U+1D62-1D65,U+1D9C,U+1DA0,U+1DBB,U+1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20BF,U+2113,U+2C7C,U+2C7F,U+A7FF}
@font-face{font-family:"Inter Tight";font-style:normal;font-weight:100 900;font-display:swap;src:url("/fonts/inter-tight/inter-tight-latin-wght-normal.woff2") format("woff2");unicode-range:U+20-7E,U+A0-FF,U+131,U+152-153,U+1D5-1D8,U+1DB-1DC,U+1DE-1DF,U+1FA-1FB,U+22A-22D,U+2BB-2BC,U+2C6,U+2DA,U+2DC,U+300-304,U+308,U+30A,U+323,U+327,U+329,U+1E08-1E09,U+1E2E-1E2F,U+1E4C-1E4F,U+1EA0-1EA1,U+1EA4-1EA7,U+1EAA-1EAD,U+1EB8-1EB9,U+1EBE-1EC1,U+1EC4-1EC7,U+1ECC-1ECD,U+1ED0-1ED3,U+1ED6-1ED9,U+2002,U+2009,U+200B,U+2013-2014,U+2018-201A,U+201C-201E,U+2022,U+2026,U+2032-2033,U+2039-203A,U+2044,U+20AC,U+2122,U+2191,U+2193,U+2212,U+FEFF}
@keyframes turbo-lights { from { opacity: .72; } to { opacity: 0; } }
@keyframes turbo-up { from { opacity: 0; transform: translateY(14px); } }
[data-template="turbo"] {
  & {
    --ink: #07130e; --night: #050c09; --land: #14251e; --mint: #e6fdef; --sky: #edfff4; --panel: #f3f3f3; --signal: #fffd7f; --green: #128a50; --soft: #3d5449;
    --arrive: cubic-bezier(.16, 1, .3, 1); --cross: cubic-bezier(.65, 0, .35, 1);
    --H: 100svh;
    /* --u is one artboard pixel of the picture, which always fills the screen. --v is one artboard pixel of the
       interface on top, which must always fit inside it. At 1600 x 1000 they are the same. */
    --u: max(100vw / 1600, var(--H) / 1000); --v: max(.78px, min(100vw / 1600, var(--H) / 1000));
    --small: max(13px, calc(14 * var(--v)));
    --gutter: clamp(20px, 5vw, 80px);
  }
  * { box-sizing: border-box; margin: 0; }
  & { -webkit-text-size-adjust: 100%; }
  & { background: var(--night); color: var(--ink); font-family: "Inter Tight", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; line-height: 1.4; -webkit-font-smoothing: antialiased; overflow-x: clip; }
  a { color: inherit; } img, svg, canvas { display: block; } h1, h2, h3, p, dl, dd { font-weight: inherit; margin: 0; }
  button { font: inherit; color: inherit; background: none; border: 0; padding: 0; cursor: pointer; }
  .num { font-variant-numeric: tabular-nums; }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  :focus-visible { outline: 3px solid var(--green); outline-offset: 3px; }
  .big-h { font-weight: 500; font-size: clamp(38px, 4.3vw, 68px); line-height: .98; letter-spacing: -.055em; text-wrap: balance; }

  /* ---------- Navigation: the gear row from the dashboard panel, on the same light material ---------- */
  .bar { position: fixed; z-index: 50; inset: max(20px, calc(24 * var(--v))) calc(40 * var(--v)) auto; display: flex; justify-content: space-between; pointer-events: none; font-size: 15px; letter-spacing: -.02em; font-weight: 500; }
  .bar > * { pointer-events: auto; background: var(--panel); border-radius: 999px; box-shadow: 0 1px 0 rgb(255 255 255 / .8) inset, 0 14px 34px -18px rgb(0 30 18 / .55); }
  .links { position: relative; display: flex; align-items: center; height: 48px; padding: 0 5px; }
  .links a { position: relative; z-index: 1; padding: 13px 15px; line-height: 20px; border-radius: 999px; text-decoration: none; color: #4b5a53; }
  .links a:hover { color: var(--ink); } .links a[aria-current] { color: #fff; }
  .links .logo { padding: 13px 10px 13px 13px; color: var(--ink); } .links .logo svg { width: 26px; height: 20px; }
  .gate { position: absolute; left: 0; top: 5px; height: 38px; width: 60px; border-radius: 999px; background: #0c3b26; opacity: 0; }
  .reserve { height: 48px; padding: 14px 20px; line-height: 20px; text-decoration: none; } .reserve:hover { background: #fff; }

  /* ---------- Hero ---------- */
  .stage { position: relative; overflow: hidden; isolation: isolate; color: #fff; background: var(--night); height: calc(var(--H) * 2); }
  .scene { position: absolute; inset: 0; z-index: -1; }
  /* The ground of the picture stays put and only sky is cropped, because the instruments sit on the road. */
  .scene > * { position: absolute; left: 0; width: 100%; height: 50%; object-fit: cover; object-position: 50% 100%; }
  .s30 { top: 0; } .s250, .dial { bottom: 0; } .film, .s80 { display: none; }
  .mark-word { position: absolute; left: 50%; top: calc(40 * var(--v)); width: calc(240 * var(--v)); translate: -50% 0; }
  .word { fill: none; stroke: currentColor; stroke-width: 2.5; width: 100%; height: auto; }
  .b1 { position: absolute; left: 0; right: 0; top: calc(var(--H) - 190 * var(--u)); display: flex; flex-direction: column; align-items: center; }
  h1 { font-weight: 500; font-size: max(34px, calc(50 * var(--u))); line-height: .727; letter-spacing: -.054em; }
  .pill { display: inline-flex; align-items: center; justify-content: center; border-radius: 999px; min-height: 44px; height: calc(50 * var(--u)); font-size: max(14px, calc(14 * var(--u))); letter-spacing: -.035em; line-height: 1; text-decoration: none; }
  #go { margin-top: calc(34 * var(--u)); min-width: max(124px, calc(144 * var(--u))); border: 1px solid #fff; transition: background-color .2s, color .2s; } #go:hover { background: #fff; color: #000; }
  #go:focus-visible, #start:focus-visible, .reserve:focus-visible { outline-color: var(--signal); }
  #start { display: none; position: absolute; left: 50%; bottom: calc(159 * var(--u)); translate: -50% 0; min-width: max(100px, calc(108 * var(--u))); background: #fff; color: #000; transition: scale .2s; } #start:active { scale: .96; }

  .b3 { position: absolute; inset: auto 0 0; height: var(--H); pointer-events: none; }
  .say, .facts { position: absolute; left: calc(80 * var(--v)); top: 50%; translate: 0 -50%; }
  .say { font-weight: 500; font-size: max(30px, calc(40 * var(--v))); line-height: 1.16; letter-spacing: -.054em; width: 8.1em; display: none; }
  .facts h2 { font-weight: 400; font-size: max(30px, calc(40 * var(--v))); line-height: .727; letter-spacing: -.05em; }
  .facts dl { margin-top: calc(36 * var(--v)); display: grid; grid-template-columns: calc(160 * var(--v)) auto; row-gap: max(9px, calc(16 * var(--v))); font-size: var(--small); line-height: 1; letter-spacing: -.035em; }
  .facts dt { color: rgb(255 255 255 / .62); }
  .dial text { font-weight: 500; font-size: 50px; letter-spacing: -.075em; fill: var(--signal); text-anchor: middle; } .dial .unit { font-weight: 400; font-size: 14px; letter-spacing: -.03em; fill: #fff; }
  .panel { position: absolute; right: calc(40 * var(--v)); top: 50%; translate: 0 -50%; width: calc(180 * var(--v)); color: #000; }
  .card-logo { position: relative; height: calc(174 * var(--v)); border-radius: calc(30 * var(--v)); overflow: hidden; display: grid; place-items: center; color: #fff; }
  .card-logo img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; } .card-logo .word { position: relative; width: 78%; stroke-width: 3; }
  .info { position: relative; margin-top: calc(10 * var(--v)); height: calc(500 * var(--v)); border-radius: calc(30 * var(--v)); background: var(--panel); }
  .gears { position: absolute; left: 0; right: 0; top: calc(47 * var(--v)); display: flex; justify-content: center; gap: calc(6 * var(--v)); font-weight: 700; font-size: max(11px, calc(12 * var(--v))); line-height: 1.2; }
  .gears i { font-style: normal; opacity: .32; transition: opacity .25s; } .gears i.on { opacity: 1; }
  .info .car { position: absolute; left: 50%; top: calc(168 * var(--v)); width: calc(58 * var(--v)); translate: -50% 0; }
  .secs { position: absolute; left: 0; right: 0; top: calc(391 * var(--v)); text-align: center; font-weight: 500; font-size: calc(40 * var(--v)); line-height: .727; letter-spacing: -.054em; }
  .secs small { display: block; margin-top: calc(18 * var(--v)); font-weight: 400; font-size: var(--small); line-height: 1; letter-spacing: -.03em; }

  /* ---------- About: the name as a poster, sliced by speed lines, with the car driving through it ---------- */
  .about { position: relative; min-height: 100svh; overflow: hidden; isolation: isolate; background: linear-gradient(178deg, #f1fff6 0%, var(--mint) 46%, #c4dfd0 100%); --fs: min(31vw, 53svh); }
  .giant { position: absolute; left: calc(var(--gutter) - .03em); top: calc(50% - .69em); font-weight: 600; font-size: calc(var(--fs) * var(--fit, 1)); line-height: .8; letter-spacing: -.075em; color: #0b2e1f; white-space: nowrap; }
  .giant span { display: block; padding-right: .12em; } .giant.over { z-index: 2; } .giant.over span:first-child { visibility: hidden; }
  /* Slits are cut out of the letters, so the ground shows through them. */
  .giant span:first-child { -webkit-mask: linear-gradient(#000 0 39%, transparent 39% 40.6%, #000 40.6% 63%, transparent 63% 63.9%, #000 63.9%); mask: linear-gradient(#000 0 39%, transparent 39% 40.6%, #000 40.6% 63%, transparent 63% 63.9%, #000 63.9%); }
  .giant span:last-child { -webkit-mask: linear-gradient(#000 0 34%, transparent 34% 35.2%, #000 35.2% 61%, transparent 61% 62.8%, #000 62.8%); mask: linear-gradient(#000 0 34%, transparent 34% 35.2%, #000 35.2% 61%, transparent 61% 62.8%, #000 62.8%); }
  .streaks { position: absolute; inset: 0; } .streaks i { position: absolute; z-index: 0; left: 0; height: 2px; background: linear-gradient(90deg, transparent, #0b2e1f); transform-origin: 0 0; opacity: .55; }
  .cut { position: absolute; z-index: 1; width: 102vw; left: 10vw; top: calc(50% - 12.4vw); }
  .cut img { width: 100%; height: auto; }
  .about-text { position: absolute; z-index: 3; right: var(--gutter); bottom: clamp(34px, 6svh, 70px); width: min(400px, 34vw); font-size: clamp(16px, 1.2vw, 19px); line-height: 1.42; letter-spacing: -.02em; color: #1c3b2d; }

  /* ---------- Features: an instrument cluster in the dark. Only the needles are yellow ---------- */
  .features { position: relative; min-height: 100svh; overflow: hidden; color: #fff; background: radial-gradient(90% 34% at 50% -6%, rgb(190 245 214 / .34), rgb(60 120 92 / .12) 55%, transparent), linear-gradient(#0a1712, var(--night) 55%); display: grid; align-items: center; padding: 92px var(--gutter) 34px; }
  .cluster { position: relative; width: 100%; max-width: 1320px; margin: 0 auto; display: grid; grid-template-columns: minmax(0, 47fr) minmax(0, 37fr) minmax(0, 12fr); grid-template-rows: auto 1fr; column-gap: clamp(20px, 3vw, 46px); --big: min(47vw, calc(100svh - 140px), 660px); min-height: var(--big); }
  .cluster h3 { font-weight: 500; font-size: 17px; letter-spacing: -.03em; color: #fff; }
  .cluster p { font-size: 15.5px; line-height: 1.38; letter-spacing: -.015em; color: #a9bfb3; }
  .cluster .read { font-weight: 500; letter-spacing: -.055em; line-height: .9; color: #fff; } .cluster .read small { font-size: .36em; font-weight: 400; letter-spacing: -.03em; margin-left: .2em; color: #a9bfb3; }
  .cluster header { grid-column: 2; grid-row: 1; padding-top: 6px; } .cluster header p { margin-top: 16px; max-width: 23em; font-size: 17px; }
  .bezel { position: relative; aspect-ratio: 1; border-radius: 50%; background: radial-gradient(circle at 50% 30%, #13251d, #08110d 62%, #050a08); box-shadow: inset 0 0 0 1px rgb(214 255 232 / .09), inset 0 2px 1px rgb(214 255 232 / .34), inset 0 -26px 60px rgb(0 0 0 / .6), 0 40px 80px -30px #000; }
  .bezel::after { content: ""; position: absolute; inset: 3.4%; border-radius: 50%; background: linear-gradient(168deg, rgb(220 255 235 / .11), rgb(220 255 235 / .02) 36%, transparent 37%); pointer-events: none; }
  .bezel > svg { position: absolute; inset: 0; width: 100%; height: 100%; }
  .bezel .ticks { fill: none; stroke: #dff5e8; } .bezel .marks { fill: #a9bfb3; font-size: 21px; letter-spacing: -.03em; text-anchor: middle; }
  .needle { transform-origin: 300px 300px; } .hub { fill: #0b1612; stroke: rgb(214 255 232 / .22); }
  .power { grid-column: 1; grid-row: 1 / 3; width: var(--big); align-self: center; justify-self: start; }
  .power .in { position: absolute; left: 0; right: 0; bottom: 11%; text-align: center; } .power .read { font-size: calc(var(--big) * .125); } .power h3 { margin-bottom: 8px; } .power p:last-child { margin: 9px auto 0; }
  .lower { grid-column: 2; grid-row: 2; align-self: end; display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: clamp(16px, 2vw, 30px); align-items: end; margin-left: calc(var(--big) * -.055); position: relative; z-index: 2; }
  .grip .bezel { width: 100%; } .grip .read { position: absolute; left: 0; right: 0; bottom: 15%; text-align: center; font-size: clamp(28px, 2.9vw, 42px); }
  .grip h3, .gearbox h3 { margin-top: 18px; } .grip > p, .gearbox > p { margin-top: 4px; min-height: 4.2em; }
  .bars { display: flex; align-items: end; gap: 5px; height: clamp(150px, 15.5vw, 226px); } .bars i { flex: 1; height: calc(var(--h) * 1%); border-radius: 8px 8px 5px 5px; background: linear-gradient(#d9ffe9, #3fa273 46%, #10281d 92%); font: 500 12px/1 inherit; }
  .bars i:nth-child(n+7) { background: linear-gradient(#4b6558, #1c3027 50%, #0e1b16 92%); }
  .charge { grid-column: 3; grid-row: 1 / 3; position: relative; align-self: stretch; border-radius: 999px; overflow: hidden; isolation: isolate; color: var(--ink); background: linear-gradient(#f6f6f4, #dfe7e1); text-align: center; min-height: 420px; }
  .charge .fill { position: absolute; inset: 14% -10% -2%; z-index: -1; background: radial-gradient(70% 46% at 50% 62%, #14a45f, rgb(62 201 131 / .82) 42%, rgb(120 225 170 / .4) 70%, transparent 100%); }
  .charge svg { position: absolute; left: 0; width: 100%; top: 33%; height: 27%; fill: none; stroke: #fff; stroke-width: 3; stroke-linecap: round; }
  .charge h3 { color: var(--ink); position: absolute; left: 0; right: 0; top: 7.5%; } .charge .read { position: absolute; left: 0; right: 0; top: 13.5%; color: var(--ink); font-size: clamp(28px, 2.9vw, 42px); } .charge .read small { color: #33473d; margin-left: .06em; }
  .charge p:last-child { position: absolute; left: 12%; right: 12%; bottom: 8.5%; color: #06281a; font-weight: 500; font-size: 15px; line-height: 1.25; }

  /* ---------- Pricing: the road from above, with three stops ---------- */
  .pricing { position: relative; z-index: 2; background: var(--panel); min-height: 100svh; display: flex; flex-direction: column; padding-top: clamp(100px, 13svh, 136px); }
  .choice { width: 100%; max-width: 1440px; margin: 0 auto; padding: 0 var(--gutter) clamp(30px, 5svh, 56px); display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); column-gap: clamp(24px, 5vw, 80px); flex: 1; align-items: end; }
  .choice .lede { margin-top: 18px; max-width: 24em; font-size: 17px; letter-spacing: -.02em; color: #43534b; }
  .choice .act { margin-top: 28px; } .act a { display: inline-flex; align-items: center; height: 56px; padding: 0 28px; border-radius: 999px; background: #0c3b26; color: #fff; font-weight: 500; font-size: 18px; letter-spacing: -.03em; text-decoration: none; transition: background-color .2s; } .act a:hover { background: #0f5134; }
  .choice .fine { margin-top: 14px; font-size: 14px; color: #56655d; letter-spacing: -.01em; }
  .plates { display: grid; } .plate { grid-area: 1 / 1; visibility: hidden; opacity: 0; }
  .trip:has(#v1:checked) .plate:nth-child(1), .trip:has(#v2:checked) .plate:nth-child(2), .trip:has(#v3:checked) .plate:nth-child(3) { visibility: visible; opacity: 1; }
  .plate h3 { font-weight: 600; font-size: clamp(76px, 12vw, 184px); line-height: .82; letter-spacing: -.075em; color: #0b2e1f; white-space: nowrap; margin-left: -.04em; }
  .plate .what { margin-top: 20px; font-size: 19px; letter-spacing: -.025em; color: #24382e; }
  .plate dl { margin-top: clamp(16px, 2.6svh, 28px); display: grid; grid-template-columns: repeat(4, auto); justify-content: space-between; gap: 12px 20px; border-top: 1px solid #c9d2cc; padding-top: 16px; }
  .plate dt { font-size: 14px; color: #56655d; letter-spacing: -.01em; } .plate dd { font-weight: 500; font-size: clamp(22px, 2vw, 30px); letter-spacing: -.05em; line-height: 1.15; }
  .road { position: relative; border: 0; padding: 0; min-width: 0; margin: 0; color: #fff; overflow: hidden; --stop: 1; --turn: 90deg; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); height: clamp(300px, 39svh, 380px); background: linear-gradient(#101f19, #1c332a 40%, #0c1813); container-type: inline-size; --w: 116px; --top: 62px; }
  .trip:has(#v1:checked) .road { --stop: 0; } .trip:has(#v3:checked) .road { --stop: 2; }
  /* The land's long soft swells, as in the film. */
  .land { position: absolute; inset: 0; background: repeating-linear-gradient(94deg, rgb(150 210 180 / 0) 0 60px, rgb(150 210 180 / .055) 130px, rgb(0 0 0 / .13) 210px, rgb(150 210 180 / 0) 280px); }
  .tar { position: absolute; left: 0; right: 0; top: var(--top); height: var(--w); background: linear-gradient(#8ea89b, #b7d1c4 18%, #c3dccf 50%, #a9c4b6 84%, #82998d); box-shadow: 0 0 40px rgb(0 0 0 / .35); }
  .tar::before { content: ""; position: absolute; left: -200px; right: 0; top: 10px; height: 5px; background: repeating-linear-gradient(90deg, #e9e560 0 64px, transparent 64px 150px); }
  .stopline { position: absolute; top: var(--top); height: var(--w); left: calc((var(--i) + .5) * 33.333% + 136px); width: 6px; background: rgb(255 255 255 / .85); }
  .auto { position: absolute; left: 0; top: calc(var(--top) + 4px + var(--w) / 2); width: 100px; height: 220px; margin: -110px 0 0 -50px; transform: translateX(calc((var(--stop) + .5) * 33.333cqw)) rotate(var(--turn)); }
  .auto .car { position: absolute; inset: 0; width: 100%; } .auto .beam { position: absolute; left: -4%; width: 108%; bottom: 84%; height: 160%; background: radial-gradient(42% 100% at 24% 100%, rgb(255 255 255 / .85), transparent), radial-gradient(42% 100% at 76% 100%, rgb(255 255 255 / .85), transparent); opacity: .6; -webkit-mask: linear-gradient(90deg, transparent 8%, #000 34% 66%, transparent 92%); mask: linear-gradient(90deg, transparent 8%, #000 34% 66%, transparent 92%); }
  .auto .brake { position: absolute; left: 6%; right: 6%; top: 97%; height: 34px; background: radial-gradient(50% 100% at 50% 0, rgb(255 40 40 / .75), transparent); }
  .shift { position: absolute; left: 0; top: 14px; translate: -50% 0; } .shift b { display: flex; gap: 9px; padding: 9px 14px; background: var(--panel); color: #000; border-radius: 999px; font-size: 12px; line-height: 1; font-weight: 700; } .shift i { font-style: normal; opacity: .32; } .shift i.on { opacity: 1; }
  .shift { transform: translateX(calc((var(--stop) + .5) * 33.333cqw)); }
  .stop { position: relative; z-index: 2; cursor: pointer; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; padding-bottom: clamp(20px, 3.4svh, 34px); text-align: center; -webkit-tap-highlight-color: transparent; }
  .stop input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
  .stop .name { font-weight: 500; font-size: 26px; line-height: 1.1; letter-spacing: -.05em; opacity: .74; transition: opacity .3s; } .stop .cost { margin-top: 3px; font-size: 16px; letter-spacing: -.02em; color: #b9cdc2; }
  .stop:hover .name, .stop input:checked ~ .name { opacity: 1; } .stop input:checked ~ .cost { color: #fff; }
  .stop input:focus-visible ~ .name { outline: 3px solid var(--signal); outline-offset: 8px; border-radius: 6px; }
  footer { position: relative; z-index: 2; background: #0c1813; color: #a9bfb3; padding: 22px var(--gutter) 30px; display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px 24px; font-size: 15px; letter-spacing: -.015em; border-top: 1px solid rgb(214 255 232 / .1); } footer :focus-visible { outline-color: #fff; }
  .dawn { display: none; }
  /* The fixed parts leave with the page. */
  &.away .bar { visibility: hidden; } &.fx.away .dawn.on { display: none; }

  /* ---------- Between desktop and phone ---------- */
  @media (max-width: 1100px) and (min-width: 701px) {
    .mark-word { top: 96px; } .facts dl { grid-template-columns: 108px auto; } .facts, .say { left: 40px; } .say { font-size: 26px; }
    .cluster { --big: min(42.5vw, 560px); } .power p:last-child { display: none; } .power .in { bottom: 13%; }
    .lower { margin-left: 0; } .grip > p, .gearbox > p { min-height: 5.6em; }
  }
  @media (max-aspect-ratio: 1/1) and (min-width: 701px) {
    /* An upright tablet: a taller board, played by tap. */
    & { --H: min(100svh, 116vw); --v: .86px; }
    .features { padding-block: 130px 90px; } .pricing { min-height: 0; }
    .cluster { grid-template-columns: minmax(0, 1fr) 150px; grid-template-rows: auto; row-gap: 40px; --big: min(68vw, 600px); } .cluster header { grid-column: 1 / -1; grid-row: 1; } .power { grid-column: 1; grid-row: 2; } .charge { grid-column: 2; grid-row: 2; } .lower { grid-column: 1 / -1; grid-row: 3; } .grip .bezel { width: 80%; } .bars { height: 230px; } .power p:last-child { display: block; }
    .choice { grid-template-columns: 1fr; row-gap: 40px; }
    /* The pale road reaches the left edge here, so the words move to the sky and the table gets the panel's ground. */
    .say { left: 0; right: 0; top: 92px; width: auto; translate: none; text-align: center; color: var(--ink); }
    .facts { left: 34px; top: auto; bottom: 34px; translate: none; width: 236px; padding: 30px 24px 24px; border-radius: 26px; background: var(--panel); color: #000; } .facts dt { color: #56615b; } .facts dl { margin-top: 24px; grid-template-columns: 1fr auto; }
  }
  @media (max-height: 560px) and (min-width: 701px) { & { --v: .52px; } .panel .secs small, .gears { display: none; } .facts h2, .say { font-size: 24px; }
  }

  /* ---------- Phone ---------- */
  @media (max-width: 700px) {
    & { --H: 100svh; --v: .9px; --u: calc(var(--H) / 1000); }
    /* The bar moves to the bottom and arrives after the hero. */
    .bar { inset: auto 0 max(12px, env(safe-area-inset-bottom)); justify-content: center; transition: opacity .4s, translate .5s var(--arrive); } .reserve { display: none; }
    &:not(.past) .bar { opacity: 0; translate: 0 24px; visibility: hidden; }

    /* A letterboxed film frame that opens to the full screen when the car sets off. */
    .scene > * { left: 50%; width: calc(1600 * var(--u)); translate: -50% 0; } .scene > .s30 { width: 160vw; height: 100vw; top: 20svh; left: -44vw; translate: none; }
    .mark-word { width: 200px; top: 9svh; }
    .b1 { top: calc(20svh + 100vw + 9svh); } h1 { font-size: 15.5vw; } #go { margin-top: 36px; height: 50px; min-width: 144px; }
    #start { height: 54px; min-width: 124px; font-size: 16px; bottom: 15svh; }
    .say, .facts h2 { left: 0; right: 0; width: auto; text-align: center; color: var(--ink); font-size: 8.4vw; line-height: 1; } .say { top: 4.2svh; translate: none; padding: 0 5vw; text-wrap: balance; font-size: 6.9vw; line-height: 1.06; }
    .facts { left: 12px; right: 12px; top: auto; bottom: max(12px, env(safe-area-inset-bottom)); translate: none; height: 92px; color: #000; } .facts h2 { position: absolute; bottom: auto; top: calc(-1 * var(--H) + 104px + 7.4svh); }
    .facts dl { margin: 0; height: 100%; padding: 0 22px 18px; grid-template-columns: repeat(3, auto); grid-auto-flow: column; grid-template-rows: auto auto; justify-content: space-between; align-content: end; row-gap: 6px; } .facts dt { color: #56615b; } .facts dd { font-size: 17px; font-weight: 500; } .facts .xs { display: none; }
    .panel { right: 12px; left: 12px; width: auto; top: auto; bottom: max(12px, env(safe-area-inset-bottom)); translate: none; } .card-logo { display: none; }
    .info { height: 152px; border-radius: 30px; margin: 0; } .info::after { content: ""; position: absolute; left: 22px; right: 22px; top: 84px; height: 1px; background: #d5dad7; }
    .gears { left: 22px; right: auto; top: 35px; gap: 9px; font-size: 15px; line-height: 1; } .info .car { width: 34px; top: 4px; rotate: 90deg; }
    .secs { left: auto; right: 22px; top: 29px; font-size: 30px; line-height: 1; } .secs small { display: inline; margin: 0 0 0 6px; font-size: 14px; }
    .dial text { font-size: 92px; } .dial .unit { font-size: 21px; transform: translateY(-150px); } .dial g, .dial circle { display: none; }

    .about { min-height: 100svh; --fs: 43vw; --at: max(56px, calc(50svh - 74vw)); } .giant { left: 14px; top: var(--at); }
    .cut { width: 104vw; left: 9vw; top: calc(var(--at) + 26vw); } .streaks i:nth-child(1) { top: calc(var(--at) + 9vw) !important; } .streaks i:nth-child(2) { top: calc(var(--at) + 37vw) !important; } .streaks i:nth-child(3) { top: calc(var(--at) + 48vw) !important; } .streaks i:nth-child(4) { top: calc(var(--at) + 58vw) !important; }
    .about-text { left: 20px; right: 20px; width: auto; bottom: auto; top: calc(var(--at) + 84vw); font-size: 17px; }
    .features { padding: 64px 20px 110px; } .cluster { display: grid; grid-template-columns: minmax(0, 1fr) 104px; grid-template-rows: none; gap: 34px 16px; --big: calc(100vw - 40px); }
    .cluster header { grid-column: 1 / -1; grid-row: auto; order: -1; } .power { grid-column: 1 / -1; grid-row: auto; } .power .read { font-size: 54px; } .power .in { bottom: 9%; } .power p:last-child { font-size: 15px; margin-top: 5px; } .power h3 { margin-bottom: 3px; }
    .bezel .marks, .ghost .marks { font-size: 26px; }
    .lower { grid-column: 1; grid-row: auto; margin: 0; grid-template-columns: 1fr; gap: 30px; } .grip .read { font-size: 44px; } .grip > p, .gearbox > p { min-height: 0; } .bars { height: 170px; }
    .charge { grid-column: 2; grid-row: auto; } .charge p:last-child { left: 8%; right: 8%; font-size: 14px; } .charge h3 { top: 6%; } .charge .read { top: 10.5%; font-size: 34px; }

    .pricing { padding-top: 72px; } .choice { grid-template-columns: 1fr; row-gap: 40px; padding-bottom: 34px; } .plate h3 { font-size: 24.5vw; } .plate dl { grid-template-columns: 1fr 1fr; justify-content: stretch; }
    .choice .lead { order: 1; } .choice .plates { order: 2; } .act { order: 3; }
    /* The road turns upright, so the car drives down the screen from stop to stop. */
    .road { grid-template-columns: 1fr; grid-template-rows: repeat(3, 176px); height: 528px; background: linear-gradient(90deg, #101f19, #1c332a 40%, #0c1813); --turn: 180deg; }
    .land { transform: rotate(180deg); } .tar { left: 34px; right: auto; width: var(--w); top: 0; height: 100%; background: linear-gradient(90deg, #8ea89b, #b7d1c4 18%, #c3dccf 50%, #a9c4b6 84%, #82998d); } .tar::before { left: auto; right: 9px; top: -60px; bottom: 0; width: 5px; height: auto; background: repeating-linear-gradient(#e9e560 0 44px, transparent 44px 104px); }
    .stopline { left: 34px; width: var(--w); height: 5px; top: calc((var(--i) + .5) * 176px + 82px); }
    .auto { left: calc(34px + var(--w) / 2 - 4px); top: 0; width: 66px; height: 146px; margin: -73px 0 0 -33px; transform: translateY(calc((var(--stop) + .5) * 176px)) rotate(var(--turn)); }
    .shift { display: none; } .stop { align-items: flex-start; justify-content: center; padding: 0 20px 0 180px; text-align: left; } .stop .name { font-size: 30px; } .stop .cost { font-size: 17px; }
    footer { padding-bottom: 92px; }
  }

  @media (max-width: 700px) and (max-height: 800px) { .dial .unit { display: none; }
  }

  /* ==================================================================
     Motion. Everything below needs html.fx.
     ================================================================== */
  &.fx .stage { height: var(--H); }
  &.fx .scene > * { top: 0; bottom: auto; height: 100%; } &.fx .scene > .film, &.fx .scene > .s80 { display: block; }
  &.fx .scene > .film { z-index: -1; }
  &.fx .scene > img { opacity: 0; transition: opacity .16s linear; } &.fx .scene > img.show { opacity: 1; } &.fx .scene > .film { opacity: 1; }
  &.fx .hero::after { content: ""; display: block; height: 0; } &.fx.pin .hero::after { height: 300svh; }
  &.fx.pin .stage { position: sticky; top: 0; }
  &.fx #start, &.fx .say { display: inline-flex; } &.fx .say { display: block; }
  &.fx .stage { --one: 1; --go: 0; --on: 0; --say: 0; --bye: 0; --facts: 0; }
  &.fx .b1, &.fx .mark-word { opacity: var(--one); } &.fx #start { opacity: var(--go); } &.fx .off { visibility: hidden; }
  &.fx .dial, &.fx .panel { opacity: var(--on); } &.fx .panel { transform: translateY(calc((1 - var(--on)) * 16px)); }
  /* Words arrive one after another, as in the designer's film. */
  &.fx .say span { opacity: calc(var(--say) * 15 - var(--i)); } &.fx .say { opacity: calc(1 - var(--bye)); }
  @media (max-width: 700px) { &.fx .facts dl { opacity: var(--on); } &.fx .facts dl > * { opacity: 1 !important; }
  }
  @media (max-aspect-ratio: 1/1) and (min-width: 701px) { &.fx .facts { opacity: calc(var(--facts) * 6); }
  }
  &.fx .facts > h2 { opacity: calc(var(--facts) * 6); } &.fx .facts dl > * { opacity: calc(var(--facts) * 6 - .7 * var(--i, 0)); }
  &.fx .spin { transform-origin: 800.5px 1268.5px; transform: rotate(var(--spin, 0deg)); }
  /* Arrival: the light comes up on the car, then its name. */
  &.fx .stage::after { content: ""; position: absolute; inset: 0; background: var(--night); z-index: -1; pointer-events: none; animation: turbo-lights 1.7s var(--cross) both; }
  &.fx h1, &.fx #go, &.fx .mark-word .word { animation: turbo-up 1s var(--arrive) .45s both; } &.fx #go { animation-delay: .6s; }

  &.fx .gate { transition: transform .5s var(--arrive), width .5s var(--arrive), opacity .3s; }
  @media (hover: hover) and (min-width: 701px) { &.fx .bar > * { transition: scale .45s var(--arrive); } &.fx .links { transform-origin: 0 0; } &.fx .reserve { transform-origin: 100% 0; } &.fx .bar.small:not(:hover, :focus-within) > * { scale: .88; }
  }

  /* About: the car climbs into the page, then on into the light. */
  &.fx .about-track::after { content: ""; display: block; height: 190svh; } &.fx .about { position: sticky; top: var(--about-top, 0px); }
  &.fx .about { --come: 1; --leave: 0; } &.fx .giant span { transform: translateX(calc(var(--come) * -16vw)); } &.fx .giant span:last-child { transform: translateX(calc(var(--come) * -34vw)); }
  &.fx .cut { transform: translate(calc((var(--leave) * 1.5 - var(--come) * .6) * 60vw), calc((var(--leave) * 1.5 - var(--come) * .6) * -14.4vw)); }
  &.fx .streaks i { transform: scaleX(calc(1 - var(--come) + var(--leave) * 1.5)); }

  &.fx .inside { position: relative; z-index: 1; margin-top: -290svh; pointer-events: none; } &.fx .inside::after { content: ""; display: block; height: 190svh; }
  &.fx .features { position: sticky; top: 0; opacity: 0; } &.fx .features.awake { opacity: 1; pointer-events: auto; }
  /* The crossing: one sky. It grows down from the horizon until it is everything, then the eyes adjust and it shrinks back to a glow above the dials. */
  &.fx .dawn { position: fixed; inset: 0; z-index: 20; overflow: hidden; pointer-events: none; } &.fx .dawn.on { display: block; }
  .dawn .air, .dawn .shafts { position: absolute; left: 50%; top: -12vh; }
  .dawn .air { width: 400vw; height: 560vh; margin: -280vh 0 0 -200vw; background: radial-gradient(closest-side, #f3fff8 0 46%, #e2fdee 56%, rgb(170 240 203 / .82) 68%, rgb(84 178 131 / .42) 82%, rgb(30 96 64 / .12) 93%, transparent); transform: scale(var(--sx, 0), var(--sy, 0)); opacity: var(--air, 1); }
  .dawn .shafts { width: 300vmax; height: 300vmax; margin: -150vmax 0 0 -150vmax; background: repeating-conic-gradient(from 91deg, rgb(255 255 255 / 0) 0deg, rgb(255 255 255 / .8) 2.2deg, rgb(255 255 255 / 0) 5deg 8.5deg, rgb(255 255 255 / .5) 10deg, rgb(255 255 255 / 0) 13deg 17deg); -webkit-mask: radial-gradient(closest-side, #000, rgb(0 0 0 / .5) 40%, transparent 78%); mask: radial-gradient(closest-side, #000, rgb(0 0 0 / .5) 40%, transparent 78%); transform: rotate(var(--ray, 0deg)) scale(var(--rs, .4)); opacity: var(--shaft, 0); }
  /* Inside the light there is always something: the road running into the glare, the car driving off down it, and then
     the first marks of the big dial, in green ink on the exact spot where the lit dial will stand. */
  .dawn .lane { position: absolute; inset: 0; width: 100%; height: 100%; opacity: var(--lane, 0); }
  .dawn .tail { position: absolute; left: 0; top: 0; width: min(44vw, 640px); transform-origin: 50% 100%; opacity: var(--tail, 0); }
  .dawn .tail img { position: relative; left: auto; top: auto; width: 100%; height: auto; }
  .dawn .tail::after { content: ""; position: absolute; left: 3%; right: 3%; top: 98%; height: 62%; background: linear-gradient(rgb(6 38 24 / .72), rgb(18 90 58 / .3) 45%, transparent); -webkit-mask: linear-gradient(90deg, transparent, #000 9% 91%, transparent); mask: linear-gradient(90deg, transparent, #000 9% 91%, transparent); }
  .dawn .ghost { position: absolute; left: 0; top: 0; opacity: var(--ghost, 0); } .ghost .ticks { fill: none; stroke: #0d4a31; } .ghost .marks { fill: #0d4a31; font-size: 21px; letter-spacing: -.03em; text-anchor: middle; }
  @media (max-width: 700px) { .dawn .tail { width: 88vw; } .ghost .marks { font-size: 26px; }
  }
  &.fx .cluster { opacity: var(--lit, 0); }

  /* Instruments switch on: needles sweep once, bars fill, the charge line draws. Nothing floats. */
  &.fx .needle { rotate: var(--rest); transition: rotate 1.9s cubic-bezier(.3, .9, .25, 1) .1s; } &.fx .seen .needle { rotate: 0deg; }
  &.fx .bars i { transform: scaleY(.04); transform-origin: 0 100%; transition: transform .8s var(--arrive) calc(var(--n) * 70ms + .2s); } &.fx .seen .bars i { transform: none; }
  &.fx .charge .fill { transform: translateY(72%); transition: transform 1.8s var(--arrive) .2s; } &.fx .charge.seen .fill { transform: none; }
  &.fx .charge path { stroke-dasharray: 1; stroke-dashoffset: 1; transition: stroke-dashoffset 1.5s var(--cross) .5s; } &.fx .charge.seen path { stroke-dashoffset: 0; }

  &.fx .auto, &.fx .shift { transition: transform var(--drive, 1.1s) var(--cross); } &.fx .auto .brake { transition: opacity .2s; } &.fx .moving .brake { opacity: 0; }
  &.fx .plate { transition: opacity .18s linear, visibility 0s .18s; } &.fx .trip:has(#v1:checked) .plate:nth-child(1), &.fx .trip:has(#v2:checked) .plate:nth-child(2), &.fx .trip:has(#v3:checked) .plate:nth-child(3) { transition: opacity .5s var(--arrive) .3s, visibility 0s .2s; }
  .roll { display: inline-block; overflow: hidden; vertical-align: bottom; padding: .14em .06em; margin: -.14em -.02em -.14em .2em; } #tier { display: inline-block; }
  @media (max-width: 700px) {
    &.fx.pin .hero::after { height: 240svh; } &.fx .scene > *, &.fx .scene > .s30 { left: 50%; top: 0; translate: -50% 0; width: calc(1600 * var(--u)); height: 100%; }
    &.fx .b1 { top: calc(20svh + 100vw + 9svh); }
  }
}
`;
function values(props) {
    const given = Object.fromEntries(Object.entries(props).filter(([name, value]) => name in DEFAULTS && value !== undefined));
    return { ...DEFAULTS, ...given };
}
/** "Verde S" → ["Verde", "S"]: the two lines of the poster in About. */
function sides(brand) {
    const [first = "", ...rest] = brand.trim().split(/\s+/);
    return [first, rest.join(" ")];
}
/** The poster is set for five letters; a longer line is drawn smaller. */
const fit = (lines) => Math.min(1, 5 / Math.max(1, ...lines.map((line) => line.length))).toFixed(3);
/** The hero's line, word by word: each arrives after the one before. */
const SAY = "0 to 100 km/h in 2.6&nbsp;seconds. Do try to keep up.".split(" ").map((word, i) => `<span style="--i:${i}">${word}</span>`).join(" ");
export function render(props = {}) {
    const value = values(props);
    const media = escapeHtml(value.media);
    const href = escapeHtml(value.href);
    const brand = escapeHtml(value.brand);
    const [first, second] = sides(value.brand).map(escapeHtml);
    return `<div data-template="turbo">${EARLY_MOTION}<style>${resetCss("turbo")}${CSS}</style>
<svg width="0" height="0" style="position:absolute" aria-hidden="true">
  <defs>
    <symbol id="turbo-word" viewBox="0 0 240 16"><path d="M1.4 1.3 13.5 14.7 25.6 1.3M62 1.3H37.3V14.7H62M37.3 8H59M74.3 16V1.3H91.5a4.6 4.6 0 0 1 0 9.2H74.3M87 10.5 99 15.6M111.3 1.3H126.5c13 0 13 13.4 0 13.4H111.3ZM176 1.3H151.3V14.7H176M151.3 8H173M238.5 1.3H219.4a3.35 3.35 0 0 0 0 6.7H234a3.35 3.35 0 0 1 0 6.7H214.4"/></symbol>
    <linearGradient id="turbo-c-body" x1="0" x2="1"><stop offset="0" stop-color="#042416"/><stop offset=".1" stop-color="#0b6a3d"/><stop offset=".24" stop-color="#23a266"/><stop offset=".36" stop-color="#0f7d49"/><stop offset=".5" stop-color="#0c6c3f"/><stop offset=".64" stop-color="#0f7d49"/><stop offset=".76" stop-color="#2bb074"/><stop offset=".9" stop-color="#0b6a3d"/><stop offset="1" stop-color="#042416"/></linearGradient>
    <linearGradient id="turbo-c-shade" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#01140b" stop-opacity=".7"/><stop offset=".12" stop-color="#01140b" stop-opacity="0"/><stop offset=".8" stop-color="#01140b" stop-opacity="0"/><stop offset="1" stop-color="#01140b" stop-opacity=".8"/></linearGradient>
    <linearGradient id="turbo-c-roof" x1="0" x2="1"><stop offset="0" stop-color="#0c5a36"/><stop offset=".25" stop-color="#58c793"/><stop offset=".5" stop-color="#3aa873"/><stop offset=".8" stop-color="#7ddcae"/><stop offset="1" stop-color="#0c5a36"/></linearGradient>
    <linearGradient id="turbo-c-glass" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#0a1411"/><stop offset=".45" stop-color="#22352e"/><stop offset=".55" stop-color="#050a08"/><stop offset="1" stop-color="#020504"/></linearGradient>
    <symbol id="turbo-car" viewBox="0 0 120 264">
      <path d="M12 60h10v32H9zM98 60h10l3 32H98zM8 188h12v38H8zM100 188h12v38h-12z" fill="#030806"/>
      <path d="M13 106 2 110c-2 1-2 9 0 10l12 1zM107 106l11 4c2 1 2 9 0 10l-12 1z" fill="#0a4a2c"/>
      <path d="M60 4c21 0 37 5 44 20 6 14 6 34 4 58-1 20-3 40 0 62 3 21 6 48 3 74-3 27-15 41-51 41S12 245 9 218c-3-26 0-53 3-74 3-22 1-42 0-62-2-24-2-44 4-58C23 9 39 4 60 4Z" fill="url(#turbo-c-body)"/>
      <path d="M60 4c21 0 37 5 44 20 6 14 6 34 4 58-1 20-3 40 0 62 3 21 6 48 3 74-3 27-15 41-51 41S12 245 9 218c-3-26 0-53 3-74 3-22 1-42 0-62-2-24-2-44 4-58C23 9 39 4 60 4Z" fill="url(#turbo-c-shade)"/>
      <path d="M38 10c-5 26-7 52-6 82M82 10c5 26 7 52 6 82" fill="none" stroke="#03301c" stroke-width="1.3" opacity=".75"/><path d="M34 16c10-4 42-4 52 0" fill="none" stroke="#03301c" opacity=".7"/>
      <path d="M17 26c3-7 9-11 13-11 2 7-1 18-8 23-5 1-7-5-5-12ZM103 26c-3-7-9-11-13-11-2 7 1 18 8 23 5 1 7-5 5-12Z" fill="#dff3e8"/><path d="M19 28c2-5 5-8 8-9 1 5-2 12-6 15-2 0-3-3-2-6ZM101 28c-2-5-5-8-8-9-1 5 2 12 6 15 2 0 3-3 2-6Z" fill="#23382f"/>
      <path d="M19 108c5-15 18-22 41-22s36 7 41 22l-9 28c-7-6-18-8-32-8s-25 2-32 8Z" fill="url(#turbo-c-glass)"/>
      <path d="M17 116c5 9 8 18 9 29v36c-4 6-7 12-10 14-2-20-1-54 1-79ZM103 116c-5 9-8 18-9 29v36c4 6 7 12 10 14 2-20 1-54-1-79Z" fill="#050b09"/>
      <path d="M28 136c7-6 18-8 32-8s25 2 32 8c1 15 1 32-3 50-8 4-18 5-29 5s-21-1-29-5c-4-18-4-35-3-50Z" fill="url(#turbo-c-roof)"/>
      <path d="M31 186c8 4 18 5 29 5s21-1 29-5l-6 32c-7 3-39 3-46 0Z" fill="url(#turbo-c-glass)"/>
      <path d="M38 223h44M37 227h46M36 231h48M36 235h48" stroke="#02160d" stroke-width="1.8"/>
      <path d="M17 240c14 5 72 5 86 0l-4 9c-14 5-64 5-78 0Z" fill="#0d6a3f"/><path d="M17 240c14 5 72 5 86 0" fill="none" stroke="#7ddcae" stroke-width=".9" opacity=".8"/>
      <path d="M23 252c16 5 58 5 74 0" fill="none" stroke="#ff3b3b" stroke-width="2.2" stroke-linecap="round"/>
    </symbol>
  </defs>
</svg>
<header class="bar">
  <nav class="links" aria-label="Sections">
    <span class="gate" aria-hidden="true"></span>
    <a class="logo" href="#top" aria-label="${brand}, back to top"><svg viewBox="0 0 26 20" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true"><path d="M2 4.5 13 15.5 24 4.5"/></svg></a>
    <a href="#about">About</a><a href="#features">Features</a><a href="#pricing">Pricing</a>
  </nav>
  <a class="reserve" href="#contact">Reserve</a>
</header>

<main>
  <div class="hero">
    <section class="stage" id="stage" aria-labelledby="title">
      <div class="scene" id="scene">
        <img class="s30 show" src="${media}/profile-1600.webp" data-big="${media}/profile.webp" width="3200" height="2000" alt="A green sports car seen from the side, climbing a dark rock" fetchpriority="high">
        <canvas class="film" id="film" width="1600" height="1000" aria-hidden="true"></canvas>
        <img class="s80" src="${media}/line-1600.webp" data-big="${media}/line.webp" width="3200" height="2000" alt="" loading="lazy">
        <img class="s250" src="${media}/drive-1600.webp" data-big="${media}/drive.webp" width="3200" height="2000" alt="The same car from behind, driving down an endless pale road" loading="lazy">
        <svg class="dial" id="dial" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
          <defs><filter id="turbo-blur25" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="16"/></filter><filter id="turbo-blur15" x="-300%" y="-300%" width="700%" height="700%"><feGaussianBlur stdDeviation="9"/></filter><mask id="turbo-iris" maskUnits="userSpaceOnUse" x="600" y="650" width="400" height="350"><circle cx="800.5" cy="851.5" r="106" fill="#fff" filter="url(#turbo-blur25)"/><circle cx="800" cy="794" r="34"/></mask></defs>
          <g mask="url(#turbo-iris)" fill="none" stroke="#fff"><circle class="spin" cx="800.5" cy="1268.5" r="432.5" stroke-width="60" stroke-dasharray="1.2 6.7"/><circle cx="800.5" cy="1268.5" r="474" stroke-width="3" opacity=".6"/></g>
          <circle cx="801" cy="794" r="10" fill="#fffd7f" filter="url(#turbo-blur15)"/><circle cx="801" cy="794" r="8" fill="#fffd7f"/>
          <text x="798" y="752" id="speed">174</text><text class="unit" x="800" y="940">km/h</text>
        </svg>
      </div>
      <div class="mark-word" aria-hidden="true"><svg class="word" viewBox="0 0 240 16"><use href="#turbo-word"/></svg></div>
      <div class="b1"><h1 id="title" data-slot="brand">${brand}</h1><a class="pill" id="go" href="#about">Scroll down</a></div>
      <button class="pill off" id="start" type="button">Start</button>
      <div class="b3" id="b3">
        <p class="say">${SAY}</p>
        <div class="panel" aria-hidden="true">
          <div class="card-logo"><img src="${media}/gloss.webp" alt="" width="360" height="348" loading="lazy"><svg class="word" viewBox="0 0 240 16"><use href="#turbo-word"/></svg></div>
          <div class="info"><p class="gears" id="gears"><i>P</i><i class="on">D</i><i>N</i><i>R</i></p><svg class="car" viewBox="0 0 120 264"><use href="#turbo-car"/></svg><p class="secs num"><span id="secs">5.4</span><small>Seconds</small></p></div>
        </div>
        <div class="facts">
          <h2>Already gone</h2>
          <dl class="num"><dt style="--i:1">0–100 km/h</dt><dd style="--i:1">2.6 s</dd><dt style="--i:2">Top speed</dt><dd style="--i:2">320 km/h</dd><dt style="--i:3">Power</dt><dd style="--i:3">640 hp</dd><dt class="xs" style="--i:4">0–200 km/h</dt><dd class="xs" style="--i:4">6.8 s</dd><dt class="xs" style="--i:5">Drive</dt><dd class="xs" style="--i:5">All-wheel</dd></dl>
        </div>
      </div>
    </section>
  </div>

  <div class="about-track">
    <section class="about" id="about" aria-labelledby="about-title" style="--fit:${fit(sides(value.brand))}">
      <h2 class="giant" id="about-title" aria-label="About the ${brand}"><span aria-hidden="true" data-slot="first">${first}</span></h2>
      <div class="streaks" aria-hidden="true"><i style="top:36%;width:24%"></i><i style="top:58.5%;width:41%"></i><i style="top:66%;width:33%"></i><i style="top:82%;width:52%"></i></div>
      <div class="cut" aria-hidden="true"><img src="${media}/cutout-1100.webp" data-width="1100" data-sharp="${media}/cutout.webp" alt="" width="2200" height="760" loading="lazy"></div>
      <p class="giant over" aria-hidden="true"><span data-slot="first">${first}</span><span data-slot="second">${second}</span></p>
      <p class="about-text">The <span data-slot="brand">${brand}</span> has two doors, four driven wheels and one colour. It has four instruments, because four is what you can read at 200 km/h. The money we saved on screens went into the brakes.</p>
    </section>
  </div>

  <div class="inside">
    <section class="features" id="features" aria-labelledby="features-title">
      <div class="cluster" id="cluster">
        <article class="bezel power">
          <svg viewBox="0 0 600 600" aria-hidden="true"><g class="ticks"><path pathLength="240.5" d="M76.6 429A258 258 0 1 1 523.4 429" stroke-width="16" stroke-dasharray=".5 4.5" opacity=".5"/><path pathLength="241" d="M83.5 425A250 250 0 1 1 516.5 425" stroke-width="32" stroke-dasharray="1 29"/><path d="M61 438A276 276 0 1 1 539 438" stroke-width="2" opacity=".28"/></g><g class="marks"><text x="121.6" y="410.0">0</text><text x="94" y="307.0">100</text><text x="121.6" y="204.0">200</text><text x="197" y="128.6">300</text><text x="300" y="101.0">400</text><text x="403" y="128.6">500</text><text x="478.4" y="204.0">600</text><text x="506" y="307.0">700</text><text x="478.4" y="410.0">800</text></g><g class="needle" style="--rest:-192.0deg"><path d="M247.7 307.5L520.1 226.8L521.1 229.8L253.3 324.7Z" fill="#fffd7f"/></g><circle class="hub" cx="300" cy="300" r="30" stroke-width="2"/><circle cx="300" cy="300" r="5" fill="#fffd7f"/></svg>
          <div class="in"><h3>Power</h3><p class="read num"><b data-n="640" style="font-weight:inherit">640</b><small>hp</small></p><p>All of it from 2,300 rpm.</p></div>
        </article>
        <header><h2 class="big-h" id="features-title">Four things to read at speed</h2><p>No menus and no modes. A needle, a needle, a row of bars and a light.</p></header>
        <div class="lower">
          <article class="grip"><div class="bezel"><svg viewBox="0 0 600 600" aria-hidden="true"><g class="ticks"><path pathLength="240.5" d="M76.6 429A258 258 0 1 1 523.4 429" stroke-width="16" stroke-dasharray=".5 7.5" opacity=".5"/><path pathLength="241" d="M83.5 425A250 250 0 1 1 516.5 425" stroke-width="32" stroke-dasharray="1 39"/><path d="M61 438A276 276 0 1 1 539 438" stroke-width="2" opacity=".28"/></g><g class="marks"></g><g class="needle" style="--rest:-208.0deg"><path d="M247.7 292.8L525.8 290.5L526 293.7L248.3 310.8Z" fill="#fffd7f"/></g><circle class="hub" cx="300" cy="300" r="40" stroke-width="2"/><circle cx="300" cy="300" r="5" fill="#fffd7f"/></svg><p class="read num"><b data-n="1.3" style="font-weight:inherit">1.3</b><small>g</small></p></div><h3>Grip</h3><p>What the tyres are holding, and how much is left.</p></article>
          <article class="gearbox"><div class="bars" aria-hidden="true"><i style="--h:26;--n:0"></i><i style="--h:37;--n:1"></i><i style="--h:48;--n:2"></i><i style="--h:59;--n:3"></i><i style="--h:69;--n:4"></i><i style="--h:80;--n:5"></i><i style="--h:90;--n:6"></i><i style="--h:100;--n:7"></i></div><h3>Eight gears</h3><p>You are in sixth. Each change takes 80 milliseconds.</p></article>
        </div>
        <article class="charge"><div class="fill" aria-hidden="true"></div><h3>Charge</h3><p class="read num"><b data-n="86" style="font-weight:inherit">86</b><small>%</small></p><svg viewBox="0 0 150 170" preserveAspectRatio="none" aria-hidden="true"><path pathLength="1" vector-effect="non-scaling-stroke" d="M16 128C44 128 44 42 72 42S98 108 114 94 126 44 136 38"/></svg><p>Topped up by braking</p></article>
      </div>
    </section>
  </div>

  <section class="pricing" id="pricing" aria-labelledby="pricing-title">
    <div class="trip" id="trip" style="display:contents">
      <div class="choice">
        <div class="lead">
          <h2 class="big-h" id="pricing-title">How far down the road?</h2>
          <p class="lede">Three versions, one road. Pick a stop.</p>
          <div class="act"><a href="${href}" id="apply"><span data-slot="cta">${escapeHtml(value.cta)}</span> <span class="roll"><span id="tier">Verde S</span></span></a></div>
          <p class="fine">A fictional car. Versions, figures and prices are placeholders.</p>
        </div>
        <div class="plates">
          <div class="plate"><h3>Verde</h3><p class="what">The quiet one. Two driven wheels, four seats, a boot that fits a dog.</p><dl class="num"><div><dt>Price</dt><dd>$118,000</dd></div><div><dt>0–100 km/h</dt><dd>3.4 s</dd></div><div><dt>Power</dt><dd>480 hp</dd></div><div><dt>Seats</dt><dd>4</dd></div></dl></div>
          <div class="plate"><h3>Verde S</h3><p class="what">The one on this page. Four driven wheels and bigger brakes.</p><dl class="num"><div><dt>Price</dt><dd>$164,000</dd></div><div><dt>0–100 km/h</dt><dd>2.6 s</dd></div><div><dt>Power</dt><dd>640 hp</dd></div><div><dt>Seats</dt><dd>4</dd></div></dl></div>
          <div class="plate"><h3>Verde R</h3><p class="what">The loud one. Two seats, 170 kg lighter, happiest on a circuit.</p><dl class="num"><div><dt>Price</dt><dd>$212,000</dd></div><div><dt>0–100 km/h</dt><dd>2.4 s</dd></div><div><dt>Power</dt><dd>710 hp</dd></div><div><dt>Seats</dt><dd>2</dd></div></dl></div>
        </div>
      </div>
      <fieldset class="road" id="road"><legend class="sr">Choose a version</legend>
        <span class="land" aria-hidden="true"></span><span class="tar" aria-hidden="true"></span><span class="stopline" style="--i:0" aria-hidden="true"></span><span class="stopline" style="--i:1" aria-hidden="true"></span><span class="stopline" style="--i:2" aria-hidden="true"></span>
        <span class="auto" aria-hidden="true"><span class="beam"></span><span class="brake"></span><svg class="car" viewBox="0 0 120 264"><use href="#turbo-car"/></svg></span>
        <span class="shift" aria-hidden="true"><b id="shift"><i class="on">P</i><i>D</i><i>N</i><i>R</i></b></span>
        <label class="stop"><input type="radio" name="turbo-version" id="v1" value="Verde"><span class="name">Verde</span><span class="cost num">$118,000</span></label>
        <label class="stop"><input type="radio" name="turbo-version" id="v2" value="Verde S" checked><span class="name">Verde S</span><span class="cost num">$164,000</span></label>
        <label class="stop"><input type="radio" name="turbo-version" id="v3" value="Verde R"><span class="name">Verde R</span><span class="cost num">$212,000</span></label>
      </fieldset>
    </div>
  </section>
</main>
<footer id="contact"><span><span data-slot="brand">${brand}</span>. A fictional car for a template page.</span><a href="mailto:hello@example.com">hello@example.com</a></footer>
<div class="dawn" id="dawn" aria-hidden="true"><div class="air"></div><div class="shafts"></div>
  <svg class="lane" id="lane" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="turbo-haze" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="0" y2="1"><stop offset=".16" stop-color="#1c5c41" stop-opacity="0"/><stop offset=".36" stop-color="#1c5c41" stop-opacity=".2"/><stop offset="1" stop-color="#123f2c" stop-opacity=".5"/></linearGradient></defs><path fill="url(#turbo-haze)"/><g fill="#2f8a63" fill-opacity=".5"></g></svg>
  <div class="tail" id="tail"><img src="${media}/tail.webp" alt="" width="820" height="580" loading="lazy"></div>
  <svg class="ghost" id="ghost" viewBox="0 0 600 600"></svg></div>
</div>`;
}
export function mount(host, props = {}) {
    let current = props;
    const stage = openStage(host, "turbo", () => render(props));
    const apply = () => {
        const value = values(current);
        const [first, second] = sides(value.brand);
        stage.setText("brand", value.brand);
        stage.setText("first", first);
        stage.setText("second", second);
        stage.setText("cta", value.cta);
        stage.$(".logo").setAttribute("aria-label", `${value.brand}, back to top`);
        stage.$("#about-title").setAttribute("aria-label", `About the ${value.brand}`);
        stage.$("#about").style.setProperty("--fit", fit([first, second]));
        stage.$("#apply").setAttribute("href", value.href);
    };
    apply();
    if (stage.alive) {
        run(stage, values(props).media);
        stage.on(stage.$("#apply"), "click", () => {
            const plan = stage.$("#road input:checked").value;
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
const glide = (t) => (t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
/** A launch: a short push, then steady speed, then a soft stop. */
function steady(t) {
    const a = .14, b = .2, v = 1 / (1 - a / 2 - b / 2);
    if (t < a)
        return (v * t * t) / (2 * a);
    return t > 1 - b ? 1 - (v * (1 - t) * (1 - t)) / (2 * b) : v * (t - a / 2);
}
/** One formula gives the needle, the seconds and the table: 100 km/h at 2.6 s, 200 at 6.8 s, never past 320. */
const kmh = (s) => 320 * (1 - Math.exp(-s / 6.94));
/* The ride, in three parts. p runs 0 to 1 over the hero:
   the camera walks round the car, waits at the line, then the car drives. */
const TURN = .03, LINE = .3, WAIT = .37, LEAVE = .42, END = .92;
const FIRST = 30, STILL = 80, LAST = 250;
/** The film's frame number at p. */
function frameAt(p) {
    if (p < LINE)
        return p < .25 ? mix(FIRST, 60, smooth(span(p, TURN, .25))) : mix(60, STILL, smooth(span(p, .25, LINE)));
    if (p < LEAVE)
        return STILL;
    // Pulling away is slow for a moment, then even: a launch, without rushing the road past.
    const t = span(p, LEAVE, END);
    return mix(STILL + 16, LAST, Math.pow(t, 1.12)) - 16 * (1 - span(t, 0, .05));
}
/* The yellow road marks. On the open road they pass faster than the film has frames for, so the film there has none
   and they are drawn here, in true perspective: a mark's distance is 1 / Y, with Y the height below the horizon. */
const GAP = .00123, LENGTH = .00027, PER_FRAME = .00058, AT_250 = .00117;
function run(stage, media) {
    const { root, fx, $, $$ } = stage;
    const fine = matchMedia("(hover: hover) and (pointer: fine)").matches;
    const phone = matchMedia("(max-width: 700px)");
    /* ---------- Layout facts ---------- */
    const track = $(".hero"), page = $("#stage"), scene = $("#scene"), about = $("#about"), aboutTrack = $(".about-track");
    const inside = $(".inside"), features = $("#features"), pricing = $("#pricing"), contact = $("#contact"), bar = $(".bar"), dawn = $("#dawn");
    const canPin = matchMedia("(max-width: 700px), (min-aspect-ratio: 1/1)");
    let pinned = false, vh = innerHeight, heroRun = 1, insideRun = 1;
    function measure() {
        pinned = fx && canPin.matches;
        root.classList.toggle("pin", pinned);
        const probe = document.createElement("div");
        probe.style.cssText = "position:fixed;visibility:hidden;height:100svh;width:0";
        root.append(probe);
        vh = probe.offsetHeight || innerHeight;
        probe.remove();
        about.style.setProperty("--about-top", Math.min(0, vh - about.offsetHeight) + "px");
        heroRun = Math.max(1, track.offsetHeight - page.offsetHeight);
        insideRun = Math.max(1, inside.offsetHeight - features.offsetHeight);
    }
    /* ---------- Film. Frames are not evenly spaced (every one in the turn and the launch, every 6th on the open road,
       hardly any while it waits), so everything below works in real frame numbers, never in positions in the list. ---------- */
    const film = $("#film"), ctx = film.getContext("2d");
    const folder = `${media}/${phone.matches ? "film-m" : "film"}/`;
    const reel = { at: [], images: [], crop: [], loaded: 0 };
    let drawn = "", position = 0, shown = "";
    async function loadReel() {
        if (!fx || stage.saveData)
            return;
        // One entry is [frame number, file, left edge, width]; phone frames are cut to the middle of the picture.
        const manifest = await stage.json(`${folder}manifest.json`);
        if (!manifest)
            return; // not downloaded: the stills carry the page
        const frames = manifest.frames;
        reel.at = frames.map((f) => f[0]);
        reel.crop = frames.map((f) => [f[2], f[3]]);
        reel.images = new Array(frames.length);
        const order = new Set(); // coarse to fine
        for (const step of [12, 6, 3, 1])
            for (let i = 0; i < frames.length; i += step)
                order.add(i);
        const queue = [...order];
        const worker = async () => {
            for (let i = queue.shift(); i !== undefined; i = queue.shift()) {
                try {
                    reel.images[i] = await stage.picture(folder + frames[i][1]);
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
        for (let k = i; k >= 0 && k < reel.at.length; k += by)
            if (reel.images[k])
                return k;
        return -1;
    };
    function paint(i, alpha) {
        const [x, width] = reel.crop[i];
        ctx.globalAlpha = alpha;
        ctx.drawImage(reel.images[i], x, 0, width, 1000);
    }
    function draw(f) {
        let hi = reel.at.findIndex((n) => n >= f);
        if (hi < 0)
            hi = reel.at.length - 1;
        let a = near(reel.at[hi] === f ? hi : hi - 1, -1), b = near(hi, 1);
        if (a < 0)
            a = b;
        if (b < 0)
            b = a;
        if (a < 0)
            return;
        const from = reel.at[a], to = reel.at[b];
        let t = a === b ? 0 : clamp((f - from) / (to - from));
        // Every frame of the turn and the launch exists: show whole frames there, because a blend would show doubled edges.
        if (f < 60 || to - from === 1)
            t = Math.round(t);
        t = Math.round(t * 8) / 8;
        const key = a + ":" + b + ":" + t + (f > 152 ? ":" + f.toFixed(2) : "");
        if (key === drawn)
            return;
        drawn = key;
        // The frames are opaque, so the second is simply laid over the first.
        paint(a, 1);
        if (t)
            paint(b, t);
        paintMarks(f);
    }
    function paintMarks(f) {
        const seen = clamp((f - 152) / 6);
        if (!seen)
            return;
        ctx.fillStyle = "#e2de72";
        const first = AT_250 + (250 - f) * PER_FRAME;
        for (let n = Math.ceil((.00104 - LENGTH - first) / GAP); n < 40; n++) {
            const d = first + n * GAP, nearY = 1 / Math.max(d, .00108), farY = 1 / (d + LENGTH);
            if (nearY < 96)
                break;
            const strength = .66 * seen * clamp((nearY - 96) / 90);
            // The marks are low upright posts, drawn out along the road by the camera's shutter: a slanted shape with upright
            // ends. Nested shapes give it soft edges.
            ctx.globalAlpha = 1 - Math.pow(1 - strength, 1 / 12);
            for (let s = 0; s < 12; s++) {
                const k = 1 - s / 6, a = nearY * (1 + .05 * k), b = farY * (1 - .05 * k), low = 1 + .015 * k, top = .93 - .015 * k;
                ctx.beginPath();
                ctx.moveTo(792 - .757 * a, 142 + a * low);
                ctx.lineTo(792 - .757 * b, 142 + b * low);
                ctx.lineTo(792 - .757 * b, 142 + b * top);
                ctx.lineTo(792 - .757 * a, 142 + a * top);
                ctx.fill();
            }
        }
    }
    // At rest, settle on a whole frame: two blended frames would leave a double image of the road markings.
    function settle(p) {
        if (reel.loaded < 6)
            return p;
        const f = frameAt(p);
        if (f <= FIRST + .5 || f >= LAST - .5 || (p > .25 && p < LEAVE))
            return p;
        const best = reel.at.reduce((held, n) => (Math.abs(n - f) < Math.abs(held - f) ? n : held));
        let lo = Math.max(0, p - .03), up = Math.min(1, p + .03);
        for (let i = 0; i < 14; i++) {
            const middle = (lo + up) / 2;
            if (frameAt(middle) < best)
                lo = middle;
            else
                up = middle;
        }
        return (lo + up) / 2;
    }
    /* ---------- What the page says while the film runs ---------- */
    const stills = { profile: $(".s30"), line: $(".s80"), drive: $(".s250") };
    const start = $("#start"), go = $("#go"), b1 = $(".b1"), b3 = $("#b3"), dial = $("#dial"), speed = $("#speed"), secs = $("#secs");
    const gears = $$("#gears i");
    const written = new WeakMap();
    /** Writes a style only when it changed. */
    function put(el, name, value) {
        const next = typeof value === "number" ? String(+value.toFixed(3)) : value;
        let last = written.get(el);
        if (!last)
            written.set(el, last = {});
        if (last[name] === next)
            return;
        last[name] = next;
        el.style.setProperty(name, next);
    }
    const write = (el, text) => { if (el.textContent !== text)
        el.textContent = text; };
    const shift = (row, to) => { for (const gear of row)
        gear.classList.toggle("on", gear.textContent === to); };
    function show(p) {
        position = p;
        const ready = reel.loaded > 5, f = frameAt(p);
        let still = "";
        if (!ready)
            still = f < 48 ? "profile" : f < 120 ? "line" : "drive"; // before the film arrives, or with data saving on
        else if (p <= TURN + .002)
            still = "profile";
        else if (p >= LINE - .004 && p <= LEAVE)
            still = "line";
        else if (p >= END - .001)
            still = "drive";
        if (ready && (still === "" || drawn === ""))
            draw(f);
        if (still !== shown) {
            shown = still;
            for (const [name, image] of Object.entries(stills))
                image.classList.toggle("show", name === still);
        }
        const one = 1 - smooth(span(p, .035, .11)), waiting = smooth(span(p, .27, .31)) * (1 - smooth(span(p, LEAVE - .005, LEAVE + .03))), on = smooth(span(p, .45, .52));
        put(page, "--one", one);
        put(page, "--go", waiting);
        put(page, "--on", on);
        put(page, "--say", span(p, .47, .6));
        put(page, "--bye", smooth(span(p, .7, .75)));
        put(page, "--facts", span(p, .77, .9));
        b1.classList.toggle("off", one < .02);
        start.classList.toggle("off", waiting < .5);
        b3.classList.toggle("off", on < .01);
        const s = 5.4 * span(p, LEAVE + .015, END);
        write(secs, s.toFixed(1));
        write(speed, String(Math.round(kmh(s))));
        put(dial, "--spin", (-kmh(s) * .16).toFixed(2) + "deg");
        shift(gears, s > 0 ? "D" : "P");
        if (phone.matches) {
            // The picture starts as a wide film frame and opens to fill the screen as the camera goes round.
            const z = smooth(span(p, TURN, .22)), k = mix(innerWidth / vh, 1, z);
            const x = mix(-150, 0, z) * k * vh / 1000, y = mix(vh * .2 + innerWidth / 2 - vh / 2, 0, z);
            put(scene, "transform", `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${k.toFixed(4)})`);
        }
        else
            put(scene, "transform", "none");
    }
    let ride = 0, timed = 0;
    const stopRide = () => { stage.cancelFrame(ride); ride = 0; };
    for (const type of ["wheel", "touchstart", "pointerdown", "keydown"])
        stage.on(window, type, stopRide, { passive: true, capture: true });
    function rideTo(y, ms, ease = glide) {
        stopRide();
        const from = scrollY, began = performance.now();
        const step = (now) => {
            const t = clamp((now - began) / ms);
            scrollTo({ top: mix(from, y, ease(t)), behavior: "instant" });
            ride = t < 1 ? stage.frame(step) : 0;
        };
        ride = stage.frame(step);
    }
    function play(p, ms, ease = glide) {
        if (pinned)
            return rideTo(stage.pageTop(track) + heroRun * p, ms, ease);
        const from = position, began = performance.now();
        stage.cancelFrame(timed);
        const step = (now) => {
            const t = clamp((now - began) / ms);
            show(mix(from, p, ease(t)));
            if (t < 1)
                timed = stage.frame(step);
        };
        timed = stage.frame(step);
    }
    stage.on(start, "click", () => play(.97, 6200, steady));
    stage.on(window, "keydown", (e) => {
        const box = track.getBoundingClientRect();
        if (e.key === "Escape" && pinned && box.top < 0 && box.bottom > vh * .5)
            rideTo(stage.pageTop(root), 1600);
    });
    /* ---------- The crossing: a tunnel exit. The sky comes down until there is only light, then the eyes adjust ---------- */
    function cross(t) {
        // 0 to .24 is for reading. Light rises to about .56, holds for a breath, and falls away by .94. Both slopes are long: no flash.
        const up = smooth(span(t, .22, .64)), down = smooth(span(t, .52, .94)), on = up > .001 && down < .999;
        dawn.classList.toggle("on", on);
        features.classList.toggle("awake", t >= .575);
        put(about, "--leave", Math.pow(span(t, .2, .56), 1.6));
        put(features, "--lit", smooth(span(t, .72, .95)));
        if (!on)
            return;
        drive(t);
        put(dawn, "--sx", mix(.34, 1, up) * mix(1, .52, down));
        put(dawn, "--sy", mix(.03, 1, up) * mix(1, .05, 1 - Math.pow(1 - down, 2)));
        put(dawn, "--air", Math.min(1, up * 5) * (1 - smooth(span(down, .8, 1))));
        put(dawn, "--shaft", .55 * smooth(span(up, .02, .5)) * (1 - smooth(span(up, .72, 1))) + .3 * smooth(span(down, .3, .7)) * (1 - smooth(span(down, .72, 1))));
        put(dawn, "--rs", mix(.35, 1.15, up));
        put(dawn, "--ray", mix(-3, 3, up).toFixed(2) + "deg");
    }
    /* What stays visible in the light: land, road marks, the car and the dial's first marks. */
    const lane = $("#lane"), posts = $("g", lane), tail = $("#tail"), ghost = $("#ghost"), power = $(".power");
    if (fx)
        ghost.append(...["ticks", "marks"].map((name) => $("." + name, power).cloneNode(true)));
    let W = 1, Hh = 1;
    const HORIZON = .16;
    function sizeLight() {
        W = innerWidth;
        Hh = innerHeight;
        const d = power.getBoundingClientRect(), f = features.getBoundingClientRect();
        ghost.style.width = d.width + "px";
        ghost.style.left = d.left + "px";
        ghost.style.top = d.top - f.top + "px";
        lane.setAttribute("viewBox", `0 0 ${W} ${Hh}`);
        // The land either side, faint; the road between is the light itself, as wide as in the hero.
        const y = Hh * HORIZON, m = W / 2, out = Math.max(W * .46, Hh * .42);
        $("path", lane).setAttribute("d", [-1, 1].map((s) => `M${m + s * out * .035} ${y}L${m + s * W} ${y}L${m + s * W} ${Hh}L${m + s * out} ${Hh}Z`).join(""));
        $("linearGradient", lane).setAttribute("y2", String(Hh));
    }
    function drive(t) {
        const top = Hh * HORIZON, depth = Hh - top, gone = span(t, .3, .66);
        put(dawn, "--lane", smooth(span(t, .33, .46)) * (1 - smooth(span(t, .62, .74))));
        // Marks slide towards the visitor; the car goes the other way, quickly at first and then slowly, as distance does.
        let shapes = "";
        const phase = (gone * 5) % 1;
        for (let n = 0; n < 9; n++) {
            const a = 1 / (.9 + (n - phase) * .55), b = 1 / (.9 + (n - phase + .22) * .55);
            if (a < 0 || a > 1.4 || b < .04)
                continue;
            const m = W / 2, x = Math.max(W * .46, Hh * .42) * .86, w = .05;
            shapes += `<path d="M${m - x * a} ${top + depth * a}L${m - x * (1 - w) * a} ${top + depth * a}L${m - x * (1 - w) * b} ${top + depth * b}L${m - x * b} ${top + depth * b}Z"/>`;
        }
        posts.innerHTML = shapes;
        const size = 1 / mix(.98, 9, Math.pow(gone, 1.9)), w = tail.offsetWidth, h = tail.offsetHeight;
        tail.style.transform = `translate(${(W / 2 - w / 2).toFixed(1)}px, ${(top + depth * size * .94 - h).toFixed(1)}px) scale(${size.toFixed(4)})`;
        put(dawn, "--tail", .7 * smooth(span(t, .4, .48)) * (1 - smooth(span(t, .56, .68))));
        put(dawn, "--ghost", .8 * smooth(span(t, .5, .62)) * (1 - smooth(span(t, .7, .8))));
    }
    /* ---------- Things that happen once ---------- */
    function count(b) {
        const goal = b.dataset["n"] ?? "", to = Number(goal), d = (goal.split(".")[1] ?? "").length, began = performance.now();
        const step = (now) => {
            const t = clamp((now - began) / 1700);
            b.textContent = (to * (1 - Math.pow(1 - t, 3))).toFixed(d);
            if (t < 1)
                stage.frame(step);
        };
        stage.frame(step);
    }
    // On a phone the instruments are stacked, so each one switches on when it is reached.
    let sleeping = fx ? $$(".power, .grip, .gearbox, .charge", $("#cluster")) : [];
    function switchOn(t) {
        if (!sleeping.length || t < .8)
            return;
        const now = sleeping.filter((el) => { const r = el.getBoundingClientRect(); return r.top < vh * .82 && r.bottom > 0; });
        for (const el of now) {
            el.classList.add("seen");
            $$("[data-n]", el).forEach(count);
        }
        if (now.length)
            sleeping = sleeping.filter((el) => !now.includes(el));
    }
    /* ---------- Navigation ---------- */
    const links = new Map($$(".links a:not(.logo)").map((a) => [a.hash.slice(1), a]));
    const gate = $(".gate");
    let current;
    function placeGate() {
        const a = current ? links.get(current) : undefined;
        gate.style.opacity = a ? "1" : "0";
        if (!a)
            return;
        gate.style.width = a.offsetWidth + "px";
        gate.style.transform = `translateX(${a.offsetLeft}px)`;
    }
    function setCurrent(id) {
        if (id === current)
            return;
        current = id;
        links.forEach((a, key) => { if (key === id)
            a.setAttribute("aria-current", "true");
        else
            a.removeAttribute("aria-current"); });
        placeGate();
    }
    const stops = {
        top: () => stage.pageTop(root),
        about: () => stage.pageTop(aboutTrack),
        features: () => stage.pageTop(inside) + (fx ? insideRun : 0),
        pricing: () => stage.pageTop(pricing),
        contact: () => Math.min(stage.pageTop(contact), stage.pageTop(root) + root.offsetHeight - vh),
    };
    function goTo(id, soft) {
        const stop = stops[id];
        if (!stop)
            return;
        stopRide();
        const y = stop();
        if (!soft || !fx)
            return scrollTo({ top: y, behavior: "instant" });
        // Long trips pass through the crossing, so they take their time: its light must never flash by.
        rideTo(y, clamp(500 + Math.abs(y - scrollY) * .22, 700, 2000));
    }
    for (const a of $$("a"))
        stage.on(a, "click", (e) => {
            // Read when pressed: the main button's link is a prop.
            const id = a.getAttribute("href")?.match(/^#(.+)$/)?.[1];
            if (!id || !stops[id] || e.metaKey || e.ctrlKey || e.shiftKey)
                return;
            e.preventDefault();
            if (a === go && fx)
                return play(WAIT, 3400);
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
    let frame = 0, lastY = scrollY, turnY = scrollY, movedAt = 0, past = false;
    const wake = () => { if (!frame)
        frame = stage.frame(tick); };
    function tick(now) {
        frame = 0;
        let busy = false;
        const y = scrollY, whole = root.getBoundingClientRect(), hero = track.getBoundingClientRect(), a = about.getBoundingClientRect(), i = inside.getBoundingClientRect(), price = pricing.getBoundingClientRect().top;
        root.classList.toggle("away", whole.bottom <= 0 || whole.top >= vh);
        if (y !== lastY)
            movedAt = now;
        if (pinned && hero.bottom <= 0) {
            // Out of sight: keep the state right without playing the film behind the page.
            const at = clamp(-hero.top / heroRun);
            if (at !== position)
                show(at);
        }
        else if (pinned) {
            const at = clamp(-hero.top / heroRun), rest = now - movedAt > 120, target = rest ? settle(at) : at;
            const next = Math.abs(target - position) < .0006 ? target : position + (target - position) * .18;
            if (next !== position || !drawn)
                show(next);
            busy ||= next !== target || !rest;
        }
        const t = fx ? clamp(-i.top / insideRun) : 1;
        if (fx) {
            put(about, "--come", 1 - smooth(span(vh - a.top, vh * .2, vh * .98)));
            cross(t);
            switchOn(t);
            if (y > lastY) {
                if (y - turnY > 80)
                    bar.classList.add("small");
                if (lastY < turnY)
                    turnY = lastY;
            }
            if (y < lastY) {
                if (turnY - y > 24 || whole.top > -40)
                    bar.classList.remove("small");
                if (lastY > turnY)
                    turnY = lastY;
            }
            lastY = y;
        }
        setCurrent(price < vh * .5 ? "pricing" : (fx ? t > .6 : i.top < vh * .5) ? "features" : a.top < vh * .35 ? "about" : null);
        if (past !== (hero.bottom < vh * .35)) {
            past = !past;
            root.classList.toggle("past", past);
            placeGate();
        }
        if (busy)
            wake();
    }
    stage.on(window, "scroll", wake, { passive: true });
    /* ---------- Pricing: the car drives to the stop you pick, forwards or in reverse ---------- */
    const tier = $("#tier"), road = $("#road"), row = $$("#shift i"), choices = $$("#road input");
    let roll = 0, stop = choices.findIndex((choice) => choice.checked), parked = 0;
    choices.forEach((choice, n) => stage.on(choice, "change", async () => {
        const mine = ++roll, way = n - stop, ms = 700 + Math.abs(way) * 350;
        stop = n;
        if (!fx) {
            tier.textContent = choice.value;
            return;
        }
        road.style.setProperty("--drive", ms + "ms");
        road.classList.add("moving");
        shift(row, way > 0 ? "D" : "R");
        clearTimeout(parked);
        parked = stage.later(() => { road.classList.remove("moving"); shift(row, "P"); }, ms * .86);
        for (const animation of tier.getAnimations())
            animation.cancel();
        await tier.animate({ transform: ["none", "translateY(-115%)"] }, { duration: 140, easing: "ease-in", fill: "forwards" }).finished.catch(() => undefined);
        if (mine !== roll || stage.signal.aborted)
            return;
        tier.textContent = choice.value;
        for (const animation of tier.getAnimations())
            animation.cancel();
        tier.animate({ transform: ["translateY(115%)", "none"] }, { duration: 320, easing: "cubic-bezier(.16, 1, .3, 1)" });
    }));
    tier.textContent = choices[stop]?.value ?? ""; // the browser may restore an earlier choice
    /* ---------- Sharp stills. They fill the scene by covering it, so a tall screen shows them wider than their box ---------- */
    function sharpenScene() {
        for (const image of Object.values(stills)) {
            const sharp = image.dataset["big"];
            if (!sharp || Math.max(image.clientWidth, image.clientHeight * 1.6) * devicePixelRatio <= 1600)
                continue;
            delete image.dataset["big"];
            stage.picture(sharp).then(() => { image.src = sharp; }, () => { });
        }
    }
    /* ---------- Start ---------- */
    function layout() { measure(); placeGate(); if (fx) {
        sizeLight();
        show(position);
    } sharpenScene(); wake(); }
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
        void loadReel();
        stage.frame(() => goTo(location.hash.slice(1), false));
    });
}
