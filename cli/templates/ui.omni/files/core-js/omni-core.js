/**
 * OMNI · landing page for an image-recognition product.
 *
 * A furry blue eye looks at the brand's two words, then at the claim, as the
 * visitor scrolls (a film of 63 frames); a blink closes over About and opens on
 * Features; three eyes are the three plans.
 *
 * render() is its whole markup as HTML (pure; it runs on the server), mount()
 * starts the film and the events on it, and the wrappers beside this file do
 * nothing else.
 */
import { EARLY_MOTION, escapeHtml, openStage, resetCss } from "./template-kit";
export const DEFAULTS = {
    brand: "Omni Vision",
    cta: "Start with",
    href: "#contact",
    media: "/templates-media/omni",
};
const CSS = `
@font-face{font-family:"Afacad";font-style:normal;font-weight:400 700;font-display:swap;src:url("/fonts/afacad/afacad-latin-ext-wght-normal.woff2") format("woff2");unicode-range:U+D,U+20,U+A0,U+100-130,U+132-148,U+14A-151,U+154-17E,U+18F,U+192,U+1A0-1A1,U+1AF-1B0,U+1B7,U+1C4-1CC,U+1E4-1EB,U+1EE-1EF,U+1FA-21B,U+22A-22D,U+230-233,U+237,U+259,U+292,U+2C7,U+2DD,U+300-301,U+303-304,U+308-309,U+323,U+1E80-1E85,U+1E9E,U+1EF2-1EF9,U+2020,U+20A1,U+20A6,U+20A8-20AB,U+20AD-20AE,U+20B1-20B2,U+20B4-20B5,U+20B8-20BA,U+20BC-20BF,U+2113}
@font-face{font-family:"Afacad";font-style:normal;font-weight:400 700;font-display:swap;src:url("/fonts/afacad/afacad-latin-wght-normal.woff2") format("woff2");unicode-range:U+D,U+20-7E,U+A0-AC,U+AE-FF,U+131,U+152-153,U+1FA-1FB,U+22A-22D,U+2C6,U+2DA,U+2DC,U+300-304,U+308-30A,U+323,U+1EA0-1EA1,U+1EA4-1EAD,U+1EB8-1EB9,U+1EBE-1EC7,U+1ECC-1ECD,U+1ED0-1ED9,U+2002,U+2009,U+2013-2014,U+2018-201A,U+201C-201E,U+2022,U+2026,U+2032-2033,U+2039-203A,U+2044,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215}
@font-face{font-family:"Figtree";font-style:normal;font-weight:300 900;font-display:swap;src:url("/fonts/figtree/figtree-latin-ext-wght-normal.woff2") format("woff2");unicode-range:U+D,U+20,U+A0,U+100-113,U+116-127,U+12A-12B,U+12E-130,U+132-137,U+139-13E,U+141-148,U+14A-14D,U+150-151,U+154-161,U+164-165,U+16A-17E,U+1CD-1CE,U+218-21B,U+237,U+2C7,U+2DD,U+300-301,U+303-304,U+308,U+1E80-1E85,U+1E9E,U+1EF2-1EF3,U+2020,U+20B9}
@font-face{font-family:"Figtree";font-style:normal;font-weight:300 900;font-display:swap;src:url("/fonts/figtree/figtree-latin-wght-normal.woff2") format("woff2");unicode-range:U+D,U+20-7E,U+A0-AC,U+AE-FF,U+131,U+152-153,U+2C6,U+2DA,U+2DC,U+300-301,U+303-304,U+308,U+2013-2014,U+2018-201A,U+201C-201E,U+2022,U+2026,U+2039-203A,U+2044,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215}
@keyframes omni-focus-in { from { filter: blur(26px); opacity: 0; } to { filter: blur(0); } }
@keyframes omni-draw { from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; } }
@keyframes omni-soft-in { from { opacity: 0; translate: 0 14px; } }
[data-template="omni"] {
  & {
    --blue: #003593; --deep: #00338d; --night: #001a52; --ice: #f8f9fd; --haze: #cdd7ea; --mid: #a7b6dc; --spark: #ffd000;
    --display: "Afacad", ui-sans-serif, system-ui, sans-serif;
    --text: "Figtree", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
    --arrive: cubic-bezier(.16, 1, .3, 1); --cross: cubic-bezier(.65, 0, .35, 1);
    --u: calc(100cqw / 1600);
    --gutter: clamp(20px, 5vw, 80px); --cap: .2085; --cap9: .1585; --cap8: .1085;
  }
  * { box-sizing: border-box; margin: 0; }
  & { -webkit-text-size-adjust: 100%; }
  & { background: var(--ice); color: var(--blue); font-family: var(--text); line-height: 1.4; -webkit-font-smoothing: antialiased; overflow-x: clip; }
  a { color: inherit; }
  img, svg, canvas { display: block; }
  h1, h2, h3, p { font-weight: inherit; }
  .num { font-variant-numeric: tabular-nums; }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  :focus-visible { outline: 3px solid var(--blue); outline-offset: 4px; border-radius: 6px; }
  main [tabindex="-1"]:focus { outline: none; }

  /* ---------- Navbar: the artboard's header. Its two-line mark underlines the section in view ---------- */
  .bar { position: fixed; z-index: 30; inset: 0 0 auto; pointer-events: none; display: flex; justify-content: space-between; align-items: center; padding: clamp(10px, 1.1vw, 18px) calc(var(--gutter) * .5 - 6px); font: 600 clamp(15px, 1vw, 17px)/1 var(--text); color: var(--blue); }
  .bar > * { pointer-events: auto; }
  .bar a { text-decoration: none; }
  .links { position: relative; display: flex; align-items: center; padding: 0 8px 0 6px; border-radius: 999px; }
  .links::before, .contact::before { content: ""; position: absolute; inset: 0; z-index: -1; border-radius: inherit; background: rgb(248 249 253 / .82); -webkit-backdrop-filter: blur(16px); backdrop-filter: blur(16px); box-shadow: 0 10px 34px -18px rgb(0 26 82 / .5); opacity: 0; transition: opacity .4s; }
  &.past .links::before, &.past .contact::before { opacity: 1; }
  .links .logo { width: 44px; height: 48px; display: grid; place-items: center; }
  .links .logo svg { width: 30px; height: 30px; }
  .links .slot { width: 62px; }
  &.past .links .slot { width: 4px; }
  .links a:not(.logo) { padding: 17px 13px; }
  .contact { position: relative; padding: 17px 18px; border-radius: 999px; }
  .mark { position: absolute; left: 0; top: 50%; width: 46px; height: 8px; border-block: 2px solid currentColor; transform: translate(60px, -50%); pointer-events: none; }

  /* ---------- Hero: the artboard, 1600 x 1000 ---------- */
  .hero { container-type: inline-size; }
  .stage {
    position: relative; width: 100cqw; height: calc(1000 * var(--u)); overflow: hidden; isolation: isolate; color: #fff;
    background: conic-gradient(from 341.9deg at calc(1285 * var(--u)) calc(600 * var(--u)), #cdd7ea 0%, var(--deep) 42%, var(--ice) 91.3%, #cdd7ea 100%);
  }
  .abs { position: absolute; }
  .lines { left: 0; top: 0; width: calc(1600 * var(--u)); height: calc(1000 * var(--u)); fill: none; stroke: #fff; stroke-width: 2; }
  .title { font-family: var(--display); font-weight: 500; font-size: calc(140 * var(--u)); line-height: 1; letter-spacing: -.03em; white-space: nowrap; margin-top: calc(-1 * var(--cap) * 1em); }
  .omni { left: calc(40 * var(--u)); top: calc(440 * var(--u)); color: var(--blue); }
  .vision { left: calc(1247 * var(--u)); top: calc(441 * var(--u)); }
  .say { left: calc(40 * var(--u)); top: calc(776 * var(--u)); width: calc(340 * var(--u)); font-family: var(--display); font-weight: 500; font-size: calc(60 * var(--u)); line-height: .9; margin-top: calc(-1 * var(--cap9) * 1em); }
  .read { width: calc(196 * var(--u)); font-size: calc(14 * var(--u)); font-weight: 500; line-height: 1.1; top: calc(776 * var(--u)); }
  .read strong { display: block; font-family: var(--display); font-weight: 500; font-size: calc(30 * var(--u)); line-height: .8; letter-spacing: -.03em; margin-top: calc(-1 * var(--cap8) * 1em); }
  .read span { position: absolute; left: 0; top: calc(100 * var(--u)); }
  .speed { left: calc(1060 * var(--u)); width: calc(172 * var(--u)); } .accuracy { left: calc(1300 * var(--u)); width: calc(186 * var(--u)); }
  .dot { width: calc(38 * var(--u)); height: calc(38 * var(--u)); top: calc(746 * var(--u)); border-radius: 50%; display: grid; place-items: center; }
  .dot svg { width: 42%; height: 42%; }
  .dot.a { left: calc(1222 * var(--u)); background: var(--blue); color: #fff; } .dot.b { left: calc(1462 * var(--u)); background: var(--spark); color: #121212; }
  .go { left: calc(28 * var(--u)); top: calc(935 * var(--u)); width: calc(44 * var(--u)); height: calc(48 * var(--u)); min-width: 44px; min-height: 44px; display: grid; place-items: center; color: #fff; }
  .go { left: calc(50 * var(--u) - 22px); }
  .go svg { width: calc(20 * var(--u)); min-width: 16px; height: auto; }
  .eye { left: calc(var(--ex) * var(--u)); top: calc(var(--ey) * var(--u)); width: calc(var(--ew) * var(--u)); aspect-ratio: 1; pointer-events: none; --ex: 380; --ey: 84; --ew: 800; }
  .eye > * { position: absolute; inset: 0; width: 100%; height: 100%; }
  .eye .start, .eye canvas { opacity: 0; }

  /* ---------- About: a claim beside a lit object, on the bright side of the beam ---------- */
  .about {
    position: relative; min-height: 100svh; overflow: hidden; isolation: isolate; display: grid; align-items: center;
    padding: 84px var(--gutter) 40px 0; grid-template-columns: minmax(0, 46fr) minmax(0, 54fr); column-gap: clamp(28px, 5vw, 90px);
    background: conic-gradient(from 210deg at 18% 50%, var(--ice), #dfe6f4 22%, var(--haze) 45%, #eef2fa 72%, var(--ice));
  }
  .globe { position: relative; justify-self: end; width: min(56vw, 84svh); aspect-ratio: 1; border-radius: 50%; }
  .globe::before { content: ""; position: absolute; inset: -16%; z-index: -1; border-radius: 50%; background: radial-gradient(closest-side, rgb(76 124 230 / .5), rgb(76 124 230 / 0)); }
  .globe .clip { position: absolute; inset: 0; border-radius: 50%; overflow: hidden; }
  .globe img { position: absolute; inset: 0; width: 100%; height: 100%; }
  .globe .soft { display: none; }
  .claim h2 { font-family: var(--display); font-weight: 500; font-size: clamp(46px, 6.6vw, 112px); line-height: .88; letter-spacing: -.035em; text-wrap: balance; }
  .claim p { margin-top: clamp(22px, 2.6vw, 40px); max-width: 29em; font-size: clamp(17px, 1.25vw, 21px); line-height: 1.45; color: #17387d; }

  /* ---------- Features: pale cards on the middle blue, one small drawing each ---------- */
  .features { position: relative; min-height: 100svh; padding: clamp(100px, 9vw, 140px) var(--gutter) clamp(90px, 9vw, 140px); background: linear-gradient(165deg, #b9c6e4 0%, #93a7d8 55%, #7a92cf 100%); }
  .bento { max-width: 1280px; margin: 0 auto; display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 14px; }
  .bento header { grid-column: 1 / 6; padding: 6px 24px 26px 0; }
  .bento h2 { font-family: var(--display); font-weight: 500; font-size: clamp(46px, 5.8vw, 92px); line-height: .88; letter-spacing: -.035em; color: var(--night); text-wrap: balance; }
  .bento header p { margin-top: 18px; max-width: 24em; font-size: 17px; color: #0b2766; }
  .card { position: relative; overflow: hidden; border-radius: 30px; padding: 26px 28px; min-height: 268px; background: linear-gradient(180deg, #fff 0%, #f4f7fd 52%, #d9e4fb 100%); box-shadow: 0 1px 1px rgb(0 26 82 / .05), 0 30px 50px -34px rgb(0 26 82 / .55); }
  .card h3 { font-weight: 600; font-size: 17px; }
  .card p { font-size: 15.5px; line-height: 1.4; color: #2b4583; max-width: 19em; margin-top: 6px; }
  .card .big { position: absolute; left: 28px; bottom: 22px; margin: 0; font-family: var(--display); font-weight: 500; font-size: clamp(54px, 5vw, 76px); line-height: .9; letter-spacing: -.04em; color: var(--blue); max-width: none; }
  .card .big small { font: 500 15.5px/1 var(--text); letter-spacing: 0; margin-left: 8px; color: #2b4583; }
  .c-acc { grid-column: 6 / 13; grid-row: 1 / 3; min-height: 540px; } .c-speed { grid-column: 1 / 6; } .c-scale { grid-column: 1 / 8; } .c-priv { grid-column: 8 / 13; }
  .art { position: absolute; pointer-events: none; fill: none; stroke: var(--blue); }
  .c-acc .art { width: 74%; right: -7%; top: 50%; translate: 0 -50%; aspect-ratio: 1; height: auto; }
  .c-acc .pupil { position: absolute; width: 25%; aspect-ratio: 1; border-radius: 50%; overflow: hidden; right: 17.5%; top: 50%; translate: 0 -50%; box-shadow: 0 16px 40px -14px rgb(0 26 82 / .7); }
  .c-acc .pupil img { width: 100%; height: 100%; }
  .c-speed .art { left: 0; right: 0; bottom: 84px; width: 100%; height: 84px; }
  .c-scale .art { right: 28px; top: 30px; width: 46%; height: auto; stroke: none; fill: var(--blue); }
  .c-scale p:not(.big) { max-width: min(19em, 44%); }
  .c-priv .art { right: 26px; bottom: 26px; width: 44%; height: auto; }

  /* ---------- Pricing: three eyes. The chosen one is wide open ---------- */
  .pricing { position: relative; overflow: hidden; color: #fff; padding: clamp(100px, 9vw, 140px) var(--gutter) 90px; background: conic-gradient(from 160deg at 50% 46%, #001a52, #00338d 24%, #0a49b8 34%, #00338d 46%, #001a52 72%, #001341 88%, #001a52); }
  .pricing h2 { text-align: center; text-wrap: balance; font-family: var(--display); font-weight: 500; font-size: clamp(46px, 5.8vw, 92px); line-height: .9; letter-spacing: -.035em; }
  .pricing .lede { margin: 16px auto 0; text-align: center; max-width: 30em; font-size: 17px; color: #c9d7f7; }
  .eyes { border: 0; padding: 0; margin: clamp(24px, 3vw, 44px) auto 0; max-width: 1240px; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
  .plan { position: relative; display: block; cursor: pointer; text-align: center; -webkit-tap-highlight-color: transparent; }
  .plan input { position: absolute; opacity: 0; width: 100%; height: 100%; inset: 0; margin: 0; cursor: pointer; z-index: 3; }
  .ball { position: relative; display: block; width: min(100%, 380px); aspect-ratio: 1; margin: 0 auto; border-radius: 50%; overflow: hidden; isolation: isolate; scale: .7; box-shadow: 0 50px 90px -40px #000, 0 0 0 1.5px rgb(255 255 255 / .35); transition: scale .7s var(--arrive), box-shadow .7s; }
  .ball img { position: absolute; inset: -14%; width: 128%; height: 128%; max-width: none; translate: calc(var(--gx, 0) * 5%) calc(var(--gy, 0) * 4%); transition: translate .5s var(--arrive); }
  .p-glance img { filter: saturate(.55) brightness(1.35); } .p-all img { filter: hue-rotate(188deg) saturate(1.25) brightness(1.12); }
  .ball .hole { position: absolute; left: 50%; top: 50%; width: 42%; aspect-ratio: 1; border-radius: 50%; background: radial-gradient(circle, #000 62%, rgb(0 0 0 / .85) 84%, transparent); translate: calc(-50% + var(--gx, 0) * 15%) calc(-50% + var(--gy, 0) * 12%); scale: .45; display: grid; place-items: center; transition: scale .7s var(--arrive), translate .5s var(--arrive); }
  .ball .hole b { font-family: var(--display); font-weight: 500; font-size: clamp(38px, 4.2vw, 62px); letter-spacing: -.04em; opacity: 0; transition: opacity .3s; }
  .ball::after { content: ""; position: absolute; inset: 0; border-radius: 50%; box-shadow: inset 0 0 50px rgb(0 20 70 / .55), inset 0 14px 34px rgb(255 255 255 / .4); }
  .lid { position: absolute; z-index: 1; left: -10%; width: 120%; height: 100%; background: linear-gradient(180deg, #001a52, #0b48b4 78%, #8fb0ff); transition: translate .7s var(--arrive); }
  .lid.up { top: 0; border-radius: 0 0 50% 50% / 0 0 34% 34%; translate: 0 -56%; } .lid.down { top: 0; border-radius: 50% 50% 0 0 / 30% 30% 0 0; translate: 0 68%; background: linear-gradient(0deg, #001a52, #0b48b4 78%, #8fb0ff); }
  .plan input:hover + .ball .lid.up { translate: 0 -66%; }
  .plan input:checked + .ball { scale: 1; box-shadow: 0 60px 110px -40px #000, 0 0 0 1.5px rgb(255 255 255 / .75), 0 0 90px -10px rgb(110 160 255 / .55); }
  .plan input:checked + .ball .lid.up { translate: 0 -101%; } .plan input:checked + .ball .lid.down { translate: 0 101%; }
  .plan input:checked + .ball .hole { scale: 1; } .plan input:checked + .ball .hole b { opacity: 1; transition: opacity .4s .2s; }
  .plan input:focus-visible + .ball { outline: 3px solid #fff; outline-offset: 7px; }
  .plan .name, .plan .cost, .plan .what { position: relative; z-index: 1; }
  .plan .name { display: block; margin-top: 18px; font-family: var(--display); font-weight: 500; font-size: 34px; line-height: 1; letter-spacing: -.02em; }
  .plan .cost { display: block; margin-top: 8px; font-size: 16px; color: #fff; }
  .plan .what { display: block; margin: 4px auto 0; max-width: 17em; font-size: 15.5px; color: #c9d7f7; }
  .act { margin-top: 40px; display: flex; flex-direction: column; align-items: center; gap: 16px; }
  .act a { display: inline-block; padding: 23px 42px; border-radius: 999px; background: #fff; color: var(--blue); font-weight: 600; font-size: 20px; line-height: 1.1; text-decoration: none; box-shadow: 0 24px 60px -24px rgb(130 170 255 / .8); }
  .act a:hover { background: #e9f0ff; } .act a:focus-visible { outline-color: #fff; border-radius: 999px; }
  .act p { font-size: 14px; color: #a9bfee; }
  footer { background: #001341; color: #a9bfee; padding: 26px var(--gutter) 34px; display: flex; flex-wrap: wrap; justify-content: space-between; gap: 10px 24px; font-size: 15px; }
  footer :focus-visible { outline-color: #fff; }

  .blink { display: none; }
  /* The page has left the screen: its fixed parts leave with it. */
  &.away .bar, &.away .blink { visibility: hidden; }
  @media (prefers-contrast: more) { .say, .read { color: var(--night); } .go { color: var(--night); }
  }

  /* ---------- Smaller screens ---------- */
  @media (max-width: 1000px) {
    .bento header { grid-column: 1 / -1; } .c-acc { grid-column: 1 / -1; grid-row: auto; min-height: 420px; } .c-speed, .c-priv { grid-column: span 6; } .c-scale { grid-column: 1 / -1; order: 3; }
    .c-acc .art { width: min(74%, 480px); } .c-acc .pupil { width: min(25%, 162px); right: calc(min(74%, 480px) * .5 - min(12.5%, 81px) - 7%); }
  }
  @media (max-width: 700px) {
    /* The bar sits at the bottom on a phone and arrives after the hero. */
    .bar { inset: auto 0 max(12px, env(safe-area-inset-bottom)); justify-content: center; padding: 0; transition: opacity .4s, translate .5s var(--arrive); }
    &:not(.past) .bar { opacity: 0; translate: 0 24px; visibility: hidden; }
    .links .slot, .contact { display: none; } .links { padding-right: 10px; }

    /* Recomposed in portrait: name above, eye, name below, then the claim and one box with both readings. */
    .stage { height: max(100svh, 186vw); --s: max(100svh, 186vw); background: conic-gradient(from 341.9deg at 88vw 63%, #cdd7ea 0%, var(--deep) 42%, var(--ice) 91.3%, #cdd7ea 100%); }
    .title { font-size: 25vw; } .omni { left: 5vw; top: 9vw; } .vision { left: auto; right: 5vw; top: calc(var(--s) * .5 + 30vw); z-index: 1; }
    .eye { left: -13vw; top: calc(var(--s) * .5 - 74vw); width: 126vw; }
    .lines, .dot { display: none; }
    .say { left: 5vw; top: auto; bottom: 37vw; width: 62vw; font-size: 7.6vw; color: var(--night); margin: 0; z-index: 1; }
    .read, .accuracy { top: auto; bottom: 6vw; width: 35vw; height: 27vw; font-size: 12.5px; line-height: 1.25; color: var(--night); z-index: 1; border-top: 1.5px solid #fff; padding-top: 3vw; }
    .read strong { font-size: 5.4vw; line-height: 1; margin: 0 0 1.4vw; white-space: nowrap; } .read strong br { display: none; } .read span { position: static; }
    .speed { left: 5vw; width: 35vw; } .accuracy { left: 44vw; }
    .accuracy, .accuracy + * { color: #fff; }
    .go { left: auto; right: 4vw; top: auto; bottom: 8vw; width: 48px; height: 48px; border-radius: 50%; background: var(--blue); z-index: 2; } .go svg { width: 16px; }

    .about { grid-template-columns: 1fr; align-content: end; padding: 0 20px 110px; row-gap: 34px; }
    .globe { justify-self: start; width: 104vw; margin: -14vw 0 0 -26vw; }
    .bento { gap: 12px; } .card, .c-acc { grid-column: 1 / -1 !important; min-height: 250px; } .c-acc { min-height: 410px; }
    .c-acc .art { width: 88%; right: -16%; top: 56%; } .c-acc .pupil { width: 28%; right: 14%; top: 56%; }
    .c-acc .big { font-size: 64px; }
    .eyes { grid-template-columns: 1fr; gap: 14px; } .plan { display: grid; grid-template-columns: 132px 1fr; column-gap: 18px; align-items: center; text-align: left; }
    .ball { grid-row: 1 / 4; width: 132px; scale: .82; } .plan .name { margin: 0; align-self: end; font-size: 30px; } .plan .cost { margin: 0; } .plan .what { margin: 0; align-self: start; font-size: 15px; }
    .ball .hole { width: 46%; } .ball .hole b { font-size: 24px; }
    footer { padding-bottom: 96px; }
  }
  &.fx .mark { transition: transform .5s var(--arrive), width .5s var(--arrive), height .5s var(--arrive); }
  @media (hover: hover) and (min-width: 701px) { &.fx .links { transform-origin: 0 0; transition: scale .45s var(--arrive); } &.fx .bar.small:not(:hover, :focus-within) .links { scale: .86; }
  }

  /* Hero */
  &.fx .stage { --mx: 0; --my: 0; --bo: 0; --bv: 0; --ds: 0; }
  &.fx.pin .hero::after { content: ""; display: block; height: 230svh; }
  &.fx.pin .stage { position: sticky; top: var(--hero-top, 0px); min-height: 100svh; }
  &.fx .eye { cursor: pointer; pointer-events: auto; border-radius: 50%; translate: calc(var(--mx) * 12 * var(--u)) calc(var(--my) * 9 * var(--u)); }
  &.fx .eye .start { opacity: 1; } &.fx .eye .end { opacity: 0; }
  &.fx .eye > * { transition: opacity .14s linear .08s; }
  &.fx .playing .eye canvas { opacity: 1; transition: opacity .08s linear; } &.fx .playing .eye img { opacity: 0; }
  &.fx .landed .eye .end { opacity: 1; transition: opacity .1s linear; } &.fx .landed .eye .start { opacity: 0; }
  /* What the eye is not looking at falls out of focus. */
  &.fx .omni { filter: blur(calc(var(--bo) * 9 * var(--u))); opacity: calc(1 - var(--bo) * .45); }
  &.fx .vision { filter: blur(calc(var(--bv) * 9 * var(--u))); opacity: calc(1 - var(--bv) * .45); }
  &.fx .stage:not(.playing) .title { filter: none; }
  &.fx .say, &.fx .read, &.fx .dot { opacity: calc(1 - var(--ds) * .72); }
  &.fx .title span { display: inline-block; animation: omni-focus-in 1.1s var(--arrive) both; } &.fx .vision span { animation-delay: .14s; }
  &.fx .lines path { stroke-dasharray: 1; animation: omni-draw 1.6s var(--cross) .25s both; }
  &.fx .say > span, &.fx .read > *, &.fx .dot > svg, &.fx .go > svg { animation: omni-soft-in .9s var(--arrive) .7s both; }

  /* Headings come into focus once. */
  &.fx .focus { filter: blur(14px); opacity: 0; transition: filter 1s var(--arrive), opacity .7s var(--arrive); } &.fx .focus.seen { filter: none; opacity: 1; }
  &.fx .after { opacity: 0; translate: 0 16px; transition: opacity .7s var(--arrive) .2s, translate .9s var(--arrive) .2s; } &.fx .after.seen { opacity: 1; translate: none; }

  /* About holds still, then the page blinks. */
  &.fx .about-track::after { content: ""; display: block; height: 160svh; }
  &.fx .about { position: sticky; top: var(--about-top, 0px); }
  &.fx .globe { translate: calc(var(--come, 0) * -14vw) 0; }
  &.fx .globe .clip img { scale: 1.12; translate: calc(var(--gx, 0) * 3.4%) calc(var(--gy, 0) * 3%); transition: translate .6s var(--arrive); }
  &.fx .globe .soft { display: block; opacity: var(--soft, 1); }
  &.fx .inside { position: relative; z-index: 1; margin-top: -260svh; pointer-events: none; }
  &.fx .inside::after { content: ""; display: block; height: 160svh; }
  &.fx .features { position: sticky; top: 0; opacity: 0; } &.fx .features.awake { opacity: 1; pointer-events: auto; }
  &.fx .blink { position: fixed; inset: 0; z-index: 20; width: 100%; height: 100%; pointer-events: none; }
  &.fx .blink.on { display: block; }
  &.fx .pricing, &.fx footer { z-index: 2; } &.fx footer { position: relative; }

  /* Features: cards rise, their drawings draw. */
  &.fx .card { opacity: 0; transform: translateY(40px); transition: opacity .6s var(--arrive) var(--d, 0s), transform .9s var(--arrive) var(--d, 0s); } &.fx .card.seen { opacity: 1; transform: none; }
  &.fx .art .line { stroke-dasharray: 1; stroke-dashoffset: 1; transition: stroke-dashoffset 1.5s var(--cross) calc(var(--d, 0s) + .25s); } &.fx .seen .art .line { stroke-dashoffset: 0; }
  &.fx .c-scale .art circle { opacity: .16; transition: opacity .4s calc(var(--d, 0s) + var(--i) * 9ms); } &.fx .c-scale.seen .art circle.on { opacity: 1; }
  &.fx .c-acc .target { transform-box: view-box; transform-origin: 50% 50%; rotate: -120deg; transition: rotate 1.8s var(--arrive) .3s; } &.fx .c-acc.seen .target { rotate: 0deg; }
  &.fx .c-acc .pupil img { scale: 1.2; translate: calc(var(--gx, 0) * 7%) calc(var(--gy, 0) * 7%); transition: translate .5s var(--arrive); }
  &.fx .c-priv .shut { transition: opacity .3s 1.5s; opacity: 0; } &.fx .c-priv.seen .shut { opacity: 1; } &.fx .c-priv .open { transition: opacity .3s 1.5s; } &.fx .c-priv.seen .open { opacity: 0; }

  &.fx .roll { display: inline-block; overflow: hidden; vertical-align: bottom; padding-block: .14em; margin-block: -.14em; } &.fx #tier { display: inline-block; }
  &.fx .act a { translate: var(--px, 0px) var(--py, 0px); transition: translate .45s var(--arrive), background-color .3s; }
  @media (max-width: 700px) { &.fx.pin .hero::after { height: 170svh; } &.fx .omni { filter: blur(calc(var(--bo) * 2vw)); } &.fx .vision { filter: blur(calc(var(--bv) * 2vw)); } &.fx .globe { translate: calc(var(--come, 0) * -22vw) 0; }
  }
}
`;
function values(props) {
    const given = Object.fromEntries(Object.entries(props).filter(([name, value]) => name in DEFAULTS && value !== undefined));
    return { ...DEFAULTS, ...given };
}
/** Scale card: a field of dots, most of them watching. */
const DOTS = Array.from({ length: 15 * 7 }, (_, i) => {
    const x = i % 15, y = Math.floor(i / 15), on = (x * 7 + y * 11) % 9 > 1;
    return `<circle cx="${10 + x * 20}" cy="${10 + y * 21}" r="${on ? 4.6 : 3}" ${on ? 'class="on"' : 'opacity=".22"'} style="--i:${x * 6 + y * 3}"/>`;
}).join("");
/** "Omni Vision" → ["Omni", "Vision"]: the words on each side of the eye. */
function sides(brand) {
    const [first = "", ...rest] = brand.trim().split(/\s+/);
    return [first, rest.join(" ")];
}
/** A picture with a small still in the page and a sharp version the stage loads where it is shown larger. */
const picture = (media, still, width, sharp, attributes) => `<img ${attributes} src="${media}/${still}" data-width="${width}" data-sharp="${media}/${sharp}">`;
export function render(props = {}) {
    const value = values(props);
    const media = escapeHtml(value.media);
    const brand = escapeHtml(value.brand);
    const [first, second] = sides(value.brand).map(escapeHtml);
    const ball = picture(media, "ball-480.webp", 480, "ball.webp", 'alt="" loading="lazy"');
    return `<div data-template="omni">${EARLY_MOTION}<style>${resetCss("omni")}${CSS}</style>
<header class="bar">
  <nav class="links" aria-label="Sections">
    <a class="logo" href="#top" aria-label="${brand}, back to top"><svg viewBox="0 0 30 30" fill="currentColor" aria-hidden="true"><path d="M14.97 0C22.92 0 29.42 6.18 29.93 14L20.88 14C20.41 11.16 17.94 9 14.97 9C11.99 9 9.53 11.16 9.05 14L0 14C0.51 6.18 7.02 0 14.97 0Z"/><path d="M9.05 16L0 16C0.51 23.82 7.02 30 14.97 30C22.92 30 29.42 23.82 29.93 16L20.88 16C20.41 18.84 17.94 21 14.97 21C11.99 21 9.53 18.84 9.05 16Z"/></svg></a>
    <span class="slot" aria-hidden="true"></span>
    <a href="#about">About</a><a href="#features">Features</a><a href="#pricing">Pricing</a>
    <span class="mark" aria-hidden="true"></span>
  </nav>
  <a class="contact" href="#contact">Contact us</a>
</header>

<main>
  <div class="hero">
    <section class="stage" id="stage" aria-labelledby="title">
      <svg class="abs lines" viewBox="0 0 1600 1000" aria-hidden="true"><path pathLength="1" d="M40 737H1240a29 29 0 0 1 29 29V970"/><path pathLength="1" d="M1510 737H1310a29 29 0 0 0 -29 29V970"/></svg>
      <p class="abs say"><span>The Intelligence Behind Vision</span></p>
      <p class="abs read speed"><strong class="num"><b data-n="0.02" style="font-weight:inherit">0.02</b>s <br>speed</strong><span>Lightning-fast processing for instant, real-time insights</span></p>
      <p class="abs read accuracy"><strong class="num"><b data-n="99.9" style="font-weight:inherit">99.9</b>% <br>accuracy</strong><span>Advanced AI algorithms ensure precise recognition and analysis</span></p>
      <span class="abs dot a" aria-hidden="true"><svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M6.4 1.1A6 6 0 1 0 12.9 7.7"/><path d="M6.6 7.6 11.8 2.5"/></svg></span>
      <span class="abs dot b" aria-hidden="true"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><circle cx="8" cy="8" r="5.3"/><path d="M8 .8v3.4M8 11.8v3.4M.8 8h3.4M11.8 8h3.4"/><circle cx="8" cy="8" r="1" fill="currentColor" stroke="none"/></svg></span>
      <div class="abs eye" id="eye">
        ${picture(media, "eye-end-800.webp", 800, "eye-end.webp", 'class="end" alt="" width="1600" height="1600"')}
        ${picture(media, "eye-start-800.webp", 800, "eye-start.webp", 'class="start" alt="A furry blue eye, looking around" width="1600" height="1600" fetchpriority="high"')}
        <canvas id="film" aria-hidden="true"></canvas>
      </div>
      <h1 id="title"><span class="abs title omni"><span data-slot="first">${first}</span></span> <span class="abs title vision"><span data-slot="second">${second}</span></span></h1>
      <a class="abs go" id="go" href="#about" aria-label="Watch the eye look around, then read on"><svg viewBox="0 0 20 22" fill="currentColor" aria-hidden="true"><path d="M11.25 1.22C11.25 0.55 10.69 0 10 0C9.31 0 8.75 0.55 8.75 1.22L8.75 17.83L2.13 11.36C1.65 10.88 0.85 10.88 0.37 11.36C-0.12 11.84 -0.12 12.61 0.37 13.09L9.12 21.64C9.6 22.12 10.4 22.12 10.88 21.64L19.63 13.09C20.12 12.61 20.12 11.84 19.63 11.36C19.15 10.88 18.35 10.88 17.87 11.36L11.25 17.83L11.25 1.22Z"/></svg></a>
    </section>
  </div>

  <div class="about-track">
    <section class="about" id="about" aria-labelledby="about-title">
      <div class="globe" aria-hidden="true"><div class="clip">${ball}<img class="soft" src="${media}/ball-soft.webp" alt="" width="80" height="80"></div></div>
      <div class="claim">
        <h2 id="about-title" class="focus">Seeing is easy. Noticing is the hard part.</h2>
        <p class="after">Cameras already see everything. Omni Vision looks at the same picture and tells you the one thing in it that matters: the crack in the weld, the empty shelf, the face that should not be there. Then it shows you exactly where it looked.</p>
      </div>
    </section>
  </div>

  <div class="inside">
    <section class="features" id="features" aria-labelledby="features-title">
      <div class="bento">
        <header>
          <h2 id="features-title" class="focus">What it does with a look</h2>
          <p class="after">Point it at a photo, a live camera or ten years of archive. It works the same way each time.</p>
        </header>
        <article class="card c-acc">
          <h3>Accuracy</h3><p>It finds what you asked for, and says so when it isn’t there.</p>
          <svg class="art" viewBox="0 0 400 400" stroke-width="1.4" aria-hidden="true"><circle class="line" pathLength="1" cx="200" cy="200" r="88"/><circle class="line" pathLength="1" cx="200" cy="200" r="118" opacity=".7"/><circle class="line" pathLength="1" cx="200" cy="200" r="150" opacity=".48"/><circle class="line" pathLength="1" cx="200" cy="200" r="184" opacity=".28"/><g class="target"><circle cx="93.9" cy="93.9" r="15" fill="#ffd000" stroke="none"/><circle cx="93.9" cy="93.9" r="5.4" stroke="#121212" stroke-width="1.8"/></g></svg>
          <div class="pupil" aria-hidden="true"><img src="${media}/iris.webp" alt="" width="520" height="520" loading="lazy"></div>
          <p class="big num"><b data-n="99.9" style="font-weight:inherit">99.9</b>%</p>
        </article>
        <article class="card c-speed">
          <h3>Speed</h3><p>An answer before the next frame arrives.</p>
          <svg class="art" viewBox="0 0 480 84" preserveAspectRatio="none" stroke-width="2" aria-hidden="true"><path class="line" pathLength="1" d="M0 58C40 58 52 20 92 20s52 50 92 50 46-58 92-58 54 44 96 44 60-30 108-30"/></svg>
          <p class="big num"><b data-n="0.02" style="font-weight:inherit">0.02</b>s<small>per image</small></p>
        </article>
        <article class="card c-scale">
          <h3>Scale</h3><p>One camera or a thousand, on the same plan.</p>
          <svg class="art" viewBox="0 0 300 150" aria-hidden="true">${DOTS}</svg>
          <p class="big num"><b data-n="12" style="font-weight:inherit">12</b>M<small>images a day</small></p>
        </article>
        <article class="card c-priv">
          <h3>Privacy</h3><p>It looks, it answers, it forgets. Pictures are never kept.</p>
          <svg class="art" viewBox="0 0 200 110" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path class="line" pathLength="1" d="M6 52C50 98 150 98 194 52"/><g class="open"><path d="M6 52C50 4 150 4 194 52" opacity=".5"/><circle cx="100" cy="52" r="18" fill="#003593" stroke="none"/></g><g class="shut"><path d="M36 74 26 90M66 86l-5 18M100 90v18M134 86l5 18M164 74l10 16"/></g></svg>
          <p class="big">0<small>stored</small></p>
        </article>
      </div>
    </section>
  </div>

  <section class="pricing" id="pricing" aria-labelledby="pricing-title">
    <h2 id="pricing-title" class="focus">How wide should it open?</h2>
    <p class="lede">Every plan has the same eye. You choose how much it watches.</p>
    <fieldset class="eyes"><legend class="sr">Choose a plan</legend>
      <label class="plan p-glance"><input type="radio" name="plan" value="Glance"><span class="ball" aria-hidden="true">${ball}<span class="hole"><b>$0</b></span><i class="lid up"></i><i class="lid down"></i></span><span class="name">Glance</span><span class="cost num">$0 a month</span><span class="what">1,000 images, one camera</span></label>
      <label class="plan p-watch"><input type="radio" name="plan" value="Watch" checked><span class="ball" aria-hidden="true">${ball}<span class="hole"><b>$49</b></span><i class="lid up"></i><i class="lid down"></i></span><span class="name">Watch</span><span class="cost num">$49 a month</span><span class="what">100,000 images, ten cameras, live alerts</span></label>
      <label class="plan p-all"><input type="radio" name="plan" value="All-seeing"><span class="ball" aria-hidden="true">${ball}<span class="hole"><b>$190</b></span><i class="lid up"></i><i class="lid down"></i></span><span class="name">All-seeing</span><span class="cost num">$190 a month</span><span class="what">A million images, every camera, your own model</span></label>
    </fieldset>
    <div class="act"><a href="${escapeHtml(value.href)}" id="apply"><span data-slot="cta">${escapeHtml(value.cta)}</span> <span class="roll"><span id="tier">Watch</span></span></a><p>Placeholder plans, prices and numbers for this template.</p></div>
  </section>
</main>
<footer id="contact"><span><span data-slot="brand">${brand}</span>. The intelligence behind vision.</span><a href="mailto:hello@example.com">hello@example.com</a></footer>
<canvas class="blink" id="blink" aria-hidden="true"></canvas>
</div>`;
}
export function mount(host, props = {}) {
    let current = props;
    const stage = openStage(host, "omni", () => render(props));
    const apply = () => {
        const value = values(current);
        const [first, second] = sides(value.brand);
        stage.setText("first", first);
        stage.setText("second", second);
        stage.setText("brand", value.brand);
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
/** The decimals a reading is shown with: "99.9" has one. */
const digits = (reading) => (reading.dataset["n"]?.split(".")[1] ?? "").length;
const amount = (reading) => Number(reading.dataset["n"]);
function run(stage, media) {
    const { root, fx, $, $$ } = stage;
    const fine = matchMedia("(hover: hover) and (pointer: fine)").matches;
    /* ---------- Layout facts ---------- */
    const track = $(".hero"), page = $("#stage"), about = $("#about"), aboutTrack = $(".about-track");
    const inside = $(".inside"), features = $("#features"), pricing = $("#pricing"), contact = $("#contact"), bar = $(".bar");
    const canPin = matchMedia("(max-width: 700px), (min-aspect-ratio: 5/4)");
    let pinned = false, vh = innerHeight, heroTop = 0, heroRun = 1, insideRun = 1;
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
    }
    /* ---------- Hero film: Blender's frames from last to first, so the fur settles and the eye lands on the artboard ---------- */
    const film = $("#film"), ctx = film.getContext("2d"), eye = $("#eye"), go = $("#go");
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
        // Frames are blended with their neighbour, so a slow scroll moves smoothly with half the frames.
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
    const readings = $$(".stage [data-n]").map((b) => ({ b, to: amount(b), d: digits(b) }));
    const bump = (p, a, b, c, d) => smooth(span(p, a, b)) * (1 - smooth(span(p, c, d)));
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
        // The eye looks left (Omni), right (Vision), then ahead (the claim). Attention goes with it.
        const env = bump(p, .02, .1, .84, .97), omni = bump(p, .02, .1, .24, .34), vision = bump(p, .28, .38, .54, .64), claim = smooth(span(p, .56, .7));
        page.style.setProperty("--bo", (env * (1 - omni)).toFixed(3));
        page.style.setProperty("--bv", (env * (1 - vision)).toFixed(3));
        page.style.setProperty("--ds", (env * (1 - claim)).toFixed(3));
        const n = p < .02 ? 1 : smooth(span(p, .58, .84));
        for (const { b, to, d } of readings) {
            const t = (to === .02 ? mix(.9, .02, n) : to * n).toFixed(d);
            if (b.textContent !== t)
                b.textContent = t;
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
    function look() {
        if (state === "landed")
            return goTo("about", true);
        if (pinned)
            return rideTo(stage.pageTop(track) - heroTop + heroRun * .92, 5600);
        if (!fx || reel.loaded < 6)
            return goTo("about", fx);
        const start = performance.now();
        stage.cancelFrame(timed);
        const step = (now) => {
            const p = clamp((now - start) / 5600);
            showFilm(p);
            if (p < 1)
                timed = stage.frame(step);
        };
        timed = stage.frame(step);
    }
    if (fx)
        stage.on(eye, "click", look);
    stage.on(window, "keydown", (e) => {
        const box = track.getBoundingClientRect();
        if (e.key === "Escape" && pinned && box.top < 0 && box.bottom > vh * .5)
            rideTo(stage.pageTop(root), 1400);
    });
    /* ---------- The blink: two furred lids. The fur is painted once, then bent along the lid's curve in thin columns ---------- */
    const lids = $("#blink"), pen = lids.getContext("2d");
    const BAND = 460, EDGE = 300, STEP = 4;
    let W = 0, Hh = 0, dpr = 1, fur = null;
    function paintFur(seed) {
        // A strip of upper-lid fur: the lid's edge is at EDGE, the hairs hang past it.
        const c = document.createElement("canvas"), g = c.getContext("2d");
        c.width = W * dpr;
        c.height = BAND * dpr;
        g.scale(dpr, dpr);
        g.lineCap = "round";
        const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
        const base = g.createLinearGradient(0, 0, 0, EDGE);
        base.addColorStop(0, "#00216a");
        base.addColorStop(.5, "#0a3fae");
        base.addColorStop(1, "#2f66e4");
        g.fillStyle = base;
        g.fillRect(0, 0, W, EDGE - 8);
        const tones = [["#00184f", "#06308f", "#0d45bd"], ["#0a3aa6", "#1f5be0", "#3f78f0"], ["#3f78f0", "#7ba2ff", "#b4ccff"], ["#a9c4ff", "#dbe7ff", "#ffffff"]];
        const rows = 26, per = Math.round(W / 3.1);
        for (let r = 0; r < rows; r++) {
            const depth = r / (rows - 1), hang = mix(-10, EDGE - 14, depth);
            for (let n = 0; n < per; n++) {
                const x = (n + rnd()) / per * (W + 80) - 40;
                // Neighbouring hairs lean together, which is what makes it read as fur and not as scratches.
                const comb = Math.sin(x * .011 + r * .35) * 13 + Math.sin(x * .037 - r * .8) * 7 + (x / W - .5) * 46;
                const len = mix(34, 74, depth) * (.55 + rnd() * .7), lean = comb * (len / 60) + (rnd() - .5) * 9;
                const lit = Math.floor(clamp(depth * 2.5 + Math.sin(x * .006 + 1.3) * .8 + rnd() * 1.1, 0, 3.4)), y = hang + rnd() * 14;
                g.fillStyle = tones[lit]?.[Math.floor(rnd() * 3)] ?? "#3f78f0";
                g.globalAlpha = .55 + depth * .4;
                const w = .7 + rnd() * .9; // tapered: wide at the root, a point at the tip
                g.beginPath();
                g.moveTo(x - w, y);
                g.quadraticCurveTo(x - w * .5 + lean * .25, y + len * .6, x + lean, y + len);
                g.quadraticCurveTo(x + w * .5 + lean * .25, y + len * .6, x + w, y);
                g.fill();
            }
        }
        return c;
    }
    const paintLids = () => (fur ??= { up: paintFur(11), down: paintFur(97) });
    function sizeLids() {
        dpr = Math.min(devicePixelRatio || 1, 2);
        const w = innerWidth;
        Hh = innerHeight;
        lids.width = w * dpr;
        lids.height = Hh * dpr;
        pen.setTransform(dpr, 0, 0, dpr, 0, 0);
        if (w !== W) {
            W = w;
            fur = null;
        }
    }
    function lid(up, k) {
        const strip = up ? paintLids().up : paintLids().down, c = Hh * .53, ends = smooth(clamp(k * 1.7)), meet = c + Hh * .05;
        const out = BAND, e = mix(up ? -out : Hh + out, c + (up ? 14 : 0), ends), m = mix(up ? -Hh * .5 - out : Hh * 1.5 + out, meet * 2 - c + (up ? 14 : 0), k);
        pen.save();
        if (!up) {
            pen.translate(0, Hh);
            pen.scale(1, -1);
        }
        pen.fillStyle = "#00216a";
        for (let x = 0; x < W; x += STEP) {
            const t = (x + STEP / 2) / W;
            let y = (1 - t) * (1 - t) * e + 2 * t * (1 - t) * m + t * t * e;
            if (!up)
                y = Hh - y;
            const top = y - EDGE;
            if (top > 0)
                pen.fillRect(x, 0, STEP + .5, top + 1);
            if (y > -(BAND - EDGE))
                pen.drawImage(strip, x * dpr, 0, STEP * dpr, BAND * dpr, x, top, STEP + .5, BAND);
        }
        pen.restore();
    }
    let lastK = -1;
    function blink(t) {
        // 0 to .34 is for reading, then the lids close, rest, and open on Features.
        const k = t < .67 ? smooth(span(t, .34, .63)) : 1 - smooth(span(t, .7, .99));
        features.classList.toggle("awake", t >= .665);
        lids.classList.toggle("on", k > .001);
        if (k > .001 && Math.abs(k - lastK) > .0004) {
            pen.clearRect(0, 0, W, Hh);
            lid(false, k);
            lid(true, k);
        }
        lastK = k > .001 ? k : -1;
    }
    /* ---------- Things that happen once ---------- */
    function count(b) {
        const to = amount(b), d = digits(b), from = to < 1 ? .9 : 0, start = performance.now();
        const step = (now) => {
            const t = clamp((now - start) / 1300);
            b.textContent = mix(from, to, 1 - Math.pow(1 - t, 3)).toFixed(d);
            if (t < 1)
                stage.frame(step);
        };
        stage.frame(step);
    }
    let waiting = fx ? $$(".focus, .after, .card") : [];
    function reveal(awake) {
        if (!waiting.length)
            return;
        const now = waiting.filter((el) => (awake || !features.contains(el)) && el.getBoundingClientRect().top < vh * .9 && el.getBoundingClientRect().bottom > 0);
        now.filter((el) => el.matches(".card")).forEach((card, i) => {
            card.style.setProperty("--d", i * .08 + "s");
            $$("[data-n]", card).forEach(count);
        });
        for (const el of now)
            el.classList.add("seen");
        if (now.length)
            waiting = waiting.filter((el) => !now.includes(el));
    }
    /* ---------- Navigation ---------- */
    const links = new Map($$(".links a:not(.logo)").map((a) => [a.hash.slice(1), a]));
    const mark = $(".mark");
    let shown;
    function placeMark() {
        const a = shown ? links.get(shown) : undefined;
        // At rest it is the artboard's two-line mark; under a section's name it becomes a flat double line.
        mark.style.width = a ? a.offsetWidth - 26 + "px" : "";
        mark.style.height = a ? "5px" : "";
        mark.style.transform = a ? `translate(${a.offsetLeft + 13}px, 9px)` : "";
        mark.style.opacity = !a && innerWidth <= 700 ? "0" : "1";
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
                return look();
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
    let frame = 0, lastY = scrollY, turnY = scrollY, past = false;
    const lean = { x: 0, y: 0, tx: 0, ty: 0 };
    const wake = () => { if (!frame)
        frame = stage.frame(tick); };
    function tick() {
        frame = 0;
        let busy = false;
        const y = scrollY, whole = root.getBoundingClientRect(), hero = track.getBoundingClientRect(), a = about.getBoundingClientRect(), i = inside.getBoundingClientRect(), price = pricing.getBoundingClientRect().top;
        root.classList.toggle("away", whole.bottom <= 0 || whole.top >= vh);
        if (pinned) {
            const target = span((heroTop - hero.top) / heroRun, FROM, TO);
            const next = Math.abs(target - position) < .0012 ? target : position + (target - position) * .18;
            if (next !== position || !drawn)
                showFilm(next);
            busy ||= next !== target;
        }
        if (fx && fine) {
            lean.x += (lean.tx - lean.x) * .07;
            lean.y += (lean.ty - lean.y) * .07;
            if (hero.bottom > 0) {
                page.style.setProperty("--mx", lean.x.toFixed(3));
                page.style.setProperty("--my", lean.y.toFixed(3));
            }
            busy ||= Math.abs(lean.tx - lean.x) + Math.abs(lean.ty - lean.y) > .004;
        }
        const t = fx ? clamp(-i.top / insideRun) : 1;
        if (fx) {
            const arrive = 1 - smooth(span(vh - a.top, vh * .25, vh * .98));
            about.style.setProperty("--soft", arrive.toFixed(3));
            about.style.setProperty("--come", arrive.toFixed(3));
            blink(t);
            reveal(t > .8);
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
        setCurrent(price < vh * .5 ? "pricing" : (fx ? t > .66 : i.top < vh * .5) ? "features" : a.top < vh * .35 ? "about" : null);
        if (past !== (hero.bottom < vh * .35)) {
            past = !past;
            root.classList.toggle("past", past);
            placeMark();
        }
        if (busy)
            wake();
    }
    stage.on(window, "scroll", wake, { passive: true });
    if (fx && fine) {
        const watchers = [$(".globe"), $(".c-acc .pupil"), ...$$(".ball")];
        stage.on(window, "pointermove", (e) => {
            lean.tx = (e.clientX / innerWidth) * 2 - 1;
            lean.ty = (e.clientY / innerHeight) * 2 - 1;
            wake();
            // Every other eye on the page looks at the pointer too.
            for (const w of watchers) {
                const r = w.getBoundingClientRect();
                if (r.bottom < 0 || r.top > innerHeight)
                    continue;
                const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2), d = Math.hypot(dx, dy) || 1, f = Math.min(1, d / (r.width * .9));
                w.style.setProperty("--gx", ((dx / d) * f).toFixed(3));
                w.style.setProperty("--gy", ((dy / d) * f).toFixed(3));
            }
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
    const tier = $("#tier");
    let roll = 0;
    for (const choice of $$(".plan input"))
        stage.on(choice, "change", async () => {
            const mine = ++roll;
            for (const animation of tier.getAnimations())
                animation.cancel();
            if (fx)
                await tier.animate({ transform: ["none", "translateY(-115%)"] }, { duration: 140, easing: "ease-in", fill: "forwards" }).finished.catch(() => undefined);
            if (mine !== roll || stage.signal.aborted)
                return;
            tier.textContent = choice.value;
            for (const animation of tier.getAnimations())
                animation.cancel();
            if (fx)
                tier.animate({ transform: ["translateY(115%)", "none"] }, { duration: 320, easing: "cubic-bezier(.16, 1, .3, 1)" });
        });
    /* ---------- Start ---------- */
    function layout() { measure(); sizeLids(); lastK = -1; placeMark(); wake(); }
    layout();
    let width = innerWidth;
    // A phone's address bar only changes the height: ignore that, so the page never jumps mid-scroll.
    stage.on(window, "resize", () => { if (innerWidth !== width || fine) {
        width = innerWidth;
        layout();
    } });
    stage.fontsReady(layout);
    if (fx)
        stage.idle(paintLids);
    stage.sharpen();
    stage.loaded(() => {
        void loadReel();
        stage.frame(() => goTo(location.hash.slice(1), false));
    });
}
