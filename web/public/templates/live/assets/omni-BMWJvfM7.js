import{a as e,i as t,n,o as r,r as i,s as a,t as o}from"./jsx-runtime-p0B3CGWp.js";var s=a(),c=r(),l={brand:`Omni Vision`,cta:`Start with`,href:`#contact`,media:`/templates-media/omni`},u=`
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
`;function d(e){let t=Object.fromEntries(Object.entries(e).filter(([e,t])=>e in l&&t!==void 0));return{...l,...t}}var f=Array.from({length:105},(e,t)=>{let n=t%15,r=Math.floor(t/15),i=(n*7+r*11)%9>1;return`<circle cx="${10+n*20}" cy="${10+r*21}" r="${i?4.6:3}" ${i?`class="on"`:`opacity=".22"`} style="--i:${n*6+r*3}"/>`}).join(``);function p(e){let[t=``,...n]=e.trim().split(/\s+/);return[t,n.join(` `)]}var m=(e,t,n,r,i)=>`<img ${i} src="${e}/${t}" data-width="${n}" data-sharp="${e}/${r}">`;function h(t={}){let r=d(t),a=i(r.media),o=i(r.brand),[s,c]=p(r.brand).map(i),l=m(a,`ball-480.webp`,480,`ball.webp`,`alt="" loading="lazy"`);return`<div data-template="omni">${n}<style>${e(`omni`)}${u}</style>
<header class="bar">
  <nav class="links" aria-label="Sections">
    <a class="logo" href="#top" aria-label="${o}, back to top"><svg viewBox="0 0 30 30" fill="currentColor" aria-hidden="true"><path d="M14.97 0C22.92 0 29.42 6.18 29.93 14L20.88 14C20.41 11.16 17.94 9 14.97 9C11.99 9 9.53 11.16 9.05 14L0 14C0.51 6.18 7.02 0 14.97 0Z"/><path d="M9.05 16L0 16C0.51 23.82 7.02 30 14.97 30C22.92 30 29.42 23.82 29.93 16L20.88 16C20.41 18.84 17.94 21 14.97 21C11.99 21 9.53 18.84 9.05 16Z"/></svg></a>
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
        ${m(a,`eye-end-800.webp`,800,`eye-end.webp`,`class="end" alt="" width="1600" height="1600"`)}
        ${m(a,`eye-start-800.webp`,800,`eye-start.webp`,`class="start" alt="A furry blue eye, looking around" width="1600" height="1600" fetchpriority="high"`)}
        <canvas id="film" aria-hidden="true"></canvas>
      </div>
      <h1 id="title"><span class="abs title omni"><span data-slot="first">${s}</span></span> <span class="abs title vision"><span data-slot="second">${c}</span></span></h1>
      <a class="abs go" id="go" href="#about" aria-label="Watch the eye look around, then read on"><svg viewBox="0 0 20 22" fill="currentColor" aria-hidden="true"><path d="M11.25 1.22C11.25 0.55 10.69 0 10 0C9.31 0 8.75 0.55 8.75 1.22L8.75 17.83L2.13 11.36C1.65 10.88 0.85 10.88 0.37 11.36C-0.12 11.84 -0.12 12.61 0.37 13.09L9.12 21.64C9.6 22.12 10.4 22.12 10.88 21.64L19.63 13.09C20.12 12.61 20.12 11.84 19.63 11.36C19.15 10.88 18.35 10.88 17.87 11.36L11.25 17.83L11.25 1.22Z"/></svg></a>
    </section>
  </div>

  <div class="about-track">
    <section class="about" id="about" aria-labelledby="about-title">
      <div class="globe" aria-hidden="true"><div class="clip">${l}<img class="soft" src="${a}/ball-soft.webp" alt="" width="80" height="80"></div></div>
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
          <div class="pupil" aria-hidden="true"><img src="${a}/iris.webp" alt="" width="520" height="520" loading="lazy"></div>
          <p class="big num"><b data-n="99.9" style="font-weight:inherit">99.9</b>%</p>
        </article>
        <article class="card c-speed">
          <h3>Speed</h3><p>An answer before the next frame arrives.</p>
          <svg class="art" viewBox="0 0 480 84" preserveAspectRatio="none" stroke-width="2" aria-hidden="true"><path class="line" pathLength="1" d="M0 58C40 58 52 20 92 20s52 50 92 50 46-58 92-58 54 44 96 44 60-30 108-30"/></svg>
          <p class="big num"><b data-n="0.02" style="font-weight:inherit">0.02</b>s<small>per image</small></p>
        </article>
        <article class="card c-scale">
          <h3>Scale</h3><p>One camera or a thousand, on the same plan.</p>
          <svg class="art" viewBox="0 0 300 150" aria-hidden="true">${f}</svg>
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
      <label class="plan p-glance"><input type="radio" name="plan" value="Glance"><span class="ball" aria-hidden="true">${l}<span class="hole"><b>$0</b></span><i class="lid up"></i><i class="lid down"></i></span><span class="name">Glance</span><span class="cost num">$0 a month</span><span class="what">1,000 images, one camera</span></label>
      <label class="plan p-watch"><input type="radio" name="plan" value="Watch" checked><span class="ball" aria-hidden="true">${l}<span class="hole"><b>$49</b></span><i class="lid up"></i><i class="lid down"></i></span><span class="name">Watch</span><span class="cost num">$49 a month</span><span class="what">100,000 images, ten cameras, live alerts</span></label>
      <label class="plan p-all"><input type="radio" name="plan" value="All-seeing"><span class="ball" aria-hidden="true">${l}<span class="hole"><b>$190</b></span><i class="lid up"></i><i class="lid down"></i></span><span class="name">All-seeing</span><span class="cost num">$190 a month</span><span class="what">A million images, every camera, your own model</span></label>
    </fieldset>
    <div class="act"><a href="${i(r.href)}" id="apply"><span data-slot="cta">${i(r.cta)}</span> <span class="roll"><span id="tier">Watch</span></span></a><p>Placeholder plans, prices and numbers for this template.</p></div>
  </section>
</main>
<footer id="contact"><span><span data-slot="brand">${o}</span>. The intelligence behind vision.</span><a href="mailto:hello@example.com">hello@example.com</a></footer>
<canvas class="blink" id="blink" aria-hidden="true"></canvas>
</div>`}function g(e,n={}){let r=n,i=t(e,`omni`,()=>h(n)),a=()=>{let e=d(r),[t,n]=p(e.brand);i.setText(`first`,t),i.setText(`second`,n),i.setText(`brand`,e.brand),i.setText(`cta`,e.cta),i.$(`.logo`).setAttribute(`aria-label`,`${e.brand}, back to top`),i.$(`#apply`).setAttribute(`href`,e.href)};return a(),i.alive&&(x(i,d(n).media),i.on(i.$(`#apply`),`click`,()=>{let e=i.$(`.plan input:checked`).value;r.onAction?.(e),i.emit(`action`,e)})),{update(e){r=e,a()},destroy:i.destroy}}var _=(e,t=0,n=1)=>Math.min(n,Math.max(t,e)),v=(e,t,n)=>_((e-t)/(n-t)),y=(e,t,n)=>e+(t-e)*n,b=e=>e*e*(3-2*e),ee=e=>(e.dataset.n?.split(`.`)[1]??``).length,te=e=>Number(e.dataset.n);function x(e,t){let{root:n,fx:r,$:i,$$:a}=e,o=matchMedia(`(hover: hover) and (pointer: fine)`).matches,s=i(`.hero`),c=i(`#stage`),l=i(`#about`),u=i(`.about-track`),d=i(`.inside`),f=i(`#features`),p=i(`#pricing`),m=i(`#contact`),h=i(`.bar`),g=matchMedia(`(max-width: 700px), (min-aspect-ratio: 5/4)`),x=!1,S=innerHeight,C=0,w=1,ne=1;function re(){x=r&&g.matches,n.classList.toggle(`pin`,x);let e=document.createElement(`div`);e.style.cssText=`position:fixed;visibility:hidden;height:100svh;width:0`,n.append(e),S=e.offsetHeight||innerHeight,e.remove(),C=Math.min(0,S-c.offsetHeight),c.style.setProperty(`--hero-top`,C+`px`),l.style.setProperty(`--about-top`,Math.min(0,S-l.offsetHeight)+`px`),w=Math.max(1,s.offsetHeight-c.offsetHeight),ne=Math.max(1,d.offsetHeight-f.offsetHeight)}let T=i(`#film`),E=T.getContext(`2d`),ie=i(`#eye`),ae=i(`#go`),oe=`${t}/${matchMedia(`(max-width: 700px)`).matches?`film-m`:`film`}/`,D={total:0,images:[],loaded:0},O=0,k=``,A=``;async function se(){if(!r||e.saveData)return;let t=await e.json(`${oe}manifest.json`);if(!t)return;D.total=t.frames.length,D.images=Array(D.total);let n=new Set;for(let e of[12,6,3,1])for(let t=0;t<D.total;t+=e)n.add(t);let i=[...n];await Promise.all(Array.from({length:6},async()=>{for(let n=i.shift();n!==void 0;n=i.shift())try{D.images[n]=await e.picture(oe+t.frames[n]),D.loaded++,k=``,Z()}catch{}}))}let ce=(e,t)=>{for(let n=e;n>=0&&n<D.total;n+=t)if(D.images[n])return n;return-1};function le(e){let t=e*(D.total-1),n=ce(Math.floor(t),-1),r=ce(Math.ceil(t),1);n<0&&(n=r),r<0&&(r=n);let i=D.images[n],a=D.images[r];if(!i||!a)return;let o=n===r?0:Math.round((t-n)/(r-n)*8)/8,s=n+`:`+r+`:`+o;s!==k&&(k=s,T.width!==i.naturalWidth&&(T.width=i.naturalWidth,T.height=i.naturalHeight),E.globalCompositeOperation=`copy`,E.globalAlpha=1-o,E.drawImage(i,0,0),o&&(E.globalCompositeOperation=`lighter`,E.globalAlpha=o,E.drawImage(a,0,0)),E.globalAlpha=1)}let ue=a(`.stage [data-n]`).map(e=>({b:e,to:te(e),d:ee(e)})),j=(e,t,n,r,i)=>b(v(e,t,n))*(1-b(v(e,r,i)));function de(e){O=e;let t=D.loaded>5;t&&e>.002&&le(e);let n=e>=.997||!t&&e>.5?`landed`:e<=.003||!t?``:`playing`;n!==A&&(A=n,c.classList.toggle(`playing`,n===`playing`),c.classList.toggle(`landed`,n===`landed`));let r=j(e,.02,.1,.84,.97),i=j(e,.02,.1,.24,.34),a=j(e,.28,.38,.54,.64),o=b(v(e,.56,.7));c.style.setProperty(`--bo`,(r*(1-i)).toFixed(3)),c.style.setProperty(`--bv`,(r*(1-a)).toFixed(3)),c.style.setProperty(`--ds`,(r*(1-o)).toFixed(3));let s=e<.02?1:b(v(e,.58,.84));for(let{b:e,to:t,d:n}of ue){let r=(t===.02?y(.9,.02,s):t*s).toFixed(n);e.textContent!==r&&(e.textContent=r)}}let M=0,N=()=>{e.cancelFrame(M),M=0};for(let t of[`wheel`,`touchstart`,`pointerdown`,`keydown`])e.on(window,t,N,{passive:!0,capture:!0});function et(t,n){N();let r=scrollY,i=performance.now(),a=o=>{let s=_((o-i)/n);scrollTo({top:y(r,t,s<.5?2*s*s:1-(-2*s+2)**2/2),behavior:`instant`}),M=s<1?e.frame(a):0};M=e.frame(a)}let P=0;function tt(){if(A===`landed`)return K(`about`,!0);if(x)return et(e.pageTop(s)-C+w*.92,5600);if(!r||D.loaded<6)return K(`about`,r);let t=performance.now();e.cancelFrame(P);let n=r=>{let i=_((r-t)/5600);de(i),i<1&&(P=e.frame(n))};P=e.frame(n)}r&&e.on(ie,`click`,tt),e.on(window,`keydown`,t=>{let r=s.getBoundingClientRect();t.key===`Escape`&&x&&r.top<0&&r.bottom>S*.5&&et(e.pageTop(n),1400)});let F=i(`#blink`),I=F.getContext(`2d`),L=0,R=0,z=1,nt=null;function rt(e){let t=document.createElement(`canvas`),n=t.getContext(`2d`);t.width=L*z,t.height=460*z,n.scale(z,z),n.lineCap=`round`;let r=()=>(e=e*16807%0x7fffffff)/0x7fffffff,i=n.createLinearGradient(0,0,0,300);i.addColorStop(0,`#00216a`),i.addColorStop(.5,`#0a3fae`),i.addColorStop(1,`#2f66e4`),n.fillStyle=i,n.fillRect(0,0,L,292);let a=[[`#00184f`,`#06308f`,`#0d45bd`],[`#0a3aa6`,`#1f5be0`,`#3f78f0`],[`#3f78f0`,`#7ba2ff`,`#b4ccff`],[`#a9c4ff`,`#dbe7ff`,`#ffffff`]],o=Math.round(L/3.1);for(let e=0;e<26;e++){let t=e/25,i=y(-10,286,t);for(let s=0;s<o;s++){let c=(s+r())/o*(L+80)-40,l=Math.sin(c*.011+e*.35)*13+Math.sin(c*.037-e*.8)*7+(c/L-.5)*46,u=y(34,74,t)*(.55+r()*.7),d=u/60*l+(r()-.5)*9,f=Math.floor(_(t*2.5+Math.sin(c*.006+1.3)*.8+r()*1.1,0,3.4)),p=i+r()*14;n.fillStyle=a[f]?.[Math.floor(r()*3)]??`#3f78f0`,n.globalAlpha=.55+t*.4;let m=.7+r()*.9;n.beginPath(),n.moveTo(c-m,p),n.quadraticCurveTo(c-m*.5+d*.25,p+u*.6,c+d,p+u),n.quadraticCurveTo(c+m*.5+d*.25,p+u*.6,c+m,p),n.fill()}}return t}let B=()=>nt??={up:rt(11),down:rt(97)};function it(e,t){let n=e?B().up:B().down,r=R*.53,i=b(_(t*1.7)),a=r+R*.05,o=y(e?-460:R+460,r+(e?14:0),i),s=y(e?-R*.5-460:R*1.5+460,a*2-r+(e?14:0),t);I.save(),e||(I.translate(0,R),I.scale(1,-1)),I.fillStyle=`#00216a`;for(let t=0;t<L;t+=4){let r=(t+2)/L,i=(1-r)*(1-r)*o+2*r*(1-r)*s+r*r*o;e||(i=R-i);let a=i-300;a>0&&I.fillRect(t,0,4.5,a+1),i>-160&&I.drawImage(n,t*z,0,4*z,460*z,t,a,4.5,460)}I.restore()}let V=-1;function at(e){let t=e<.67?b(v(e,.34,.63)):1-b(v(e,.7,.99));f.classList.toggle(`awake`,e>=.665),F.classList.toggle(`on`,t>.001),t>.001&&Math.abs(t-V)>4e-4&&(I.clearRect(0,0,L,R),it(!1,t),it(!0,t)),V=t>.001?t:-1}function ot(t){let n=te(t),r=ee(t),i=n<1?.9:0,a=performance.now(),o=s=>{let c=_((s-a)/1300);t.textContent=y(i,n,1-(1-c)**3).toFixed(r),c<1&&e.frame(o)};e.frame(o)}let H=r?a(`.focus, .after, .card`):[];function st(e){if(!H.length)return;let t=H.filter(t=>(e||!f.contains(t))&&t.getBoundingClientRect().top<S*.9&&t.getBoundingClientRect().bottom>0);t.filter(e=>e.matches(`.card`)).forEach((e,t)=>{e.style.setProperty(`--d`,t*.08+`s`),a(`[data-n]`,e).forEach(ot)});for(let e of t)e.classList.add(`seen`);t.length&&(H=H.filter(e=>!t.includes(e)))}let ct=new Map(a(`.links a:not(.logo)`).map(e=>[e.hash.slice(1),e])),U=i(`.mark`),W;function G(){let e=W?ct.get(W):void 0;U.style.width=e?e.offsetWidth-26+`px`:``,U.style.height=e?`5px`:``,U.style.transform=e?`translate(${e.offsetLeft+13}px, 9px)`:``,U.style.opacity=!e&&innerWidth<=700?`0`:`1`}let lt={top:()=>e.pageTop(n),about:()=>e.pageTop(u),features:()=>e.pageTop(d)+(r?ne:0),pricing:()=>e.pageTop(p),contact:()=>e.pageTop(m)};function K(e,t){let n=lt[e];n&&(N(),scrollTo({top:n(),behavior:t&&r?`smooth`:`instant`}))}for(let t of a(`a`))e.on(t,`click`,i=>{let a=t.getAttribute(`href`)?.match(/^#(.+)$/)?.[1];if(!a||!lt[a]||i.metaKey||i.ctrlKey||i.shiftKey)return;if(i.preventDefault(),t===ae&&r)return tt();e.visit(a),K(a,!0);let o=n.querySelector(`#${a}`);o&&(o.tabIndex=-1,o.focus({preventScroll:!0}))});e.on(window,`popstate`,()=>K(location.hash.slice(1),!1));let ut=0,q=scrollY,J=scrollY,Y=!1,X={x:0,y:0,tx:0,ty:0},Z=()=>{ut||=e.frame(dt)};function dt(){ut=0;let e=!1,t=scrollY,i=n.getBoundingClientRect(),a=s.getBoundingClientRect(),u=l.getBoundingClientRect(),f=d.getBoundingClientRect(),m=p.getBoundingClientRect().top;if(n.classList.toggle(`away`,i.bottom<=0||i.top>=S),x){let t=v((C-a.top)/w,.03,.86),n=Math.abs(t-O)<.0012?t:O+(t-O)*.18;n===O&&k||de(n),e||=n!==t}r&&o&&(X.x+=(X.tx-X.x)*.07,X.y+=(X.ty-X.y)*.07,a.bottom>0&&(c.style.setProperty(`--mx`,X.x.toFixed(3)),c.style.setProperty(`--my`,X.y.toFixed(3))),e||=Math.abs(X.tx-X.x)+Math.abs(X.ty-X.y)>.004);let g=r?_(-f.top/ne):1;if(r){let e=1-b(v(S-u.top,S*.25,S*.98));l.style.setProperty(`--soft`,e.toFixed(3)),l.style.setProperty(`--come`,e.toFixed(3)),at(g),st(g>.8),t>q&&(t-J>80&&h.classList.add(`small`),q<J&&(J=q)),t<q&&((J-t>24||i.top>-40)&&h.classList.remove(`small`),q>J&&(J=q)),q=t}(function(e){e!==W&&(W=e,ct.forEach((t,n)=>{n===e?t.setAttribute(`aria-current`,`true`):t.removeAttribute(`aria-current`)}),G())})(m<S*.5?`pricing`:(r?g>.66:f.top<S*.5)?`features`:u.top<S*.35?`about`:null),Y!==a.bottom<S*.35&&(Y=!Y,n.classList.toggle(`past`,Y),G()),e&&Z()}if(e.on(window,`scroll`,Z,{passive:!0}),r&&o){let t=[i(`.globe`),i(`.c-acc .pupil`),...a(`.ball`)];e.on(window,`pointermove`,e=>{X.tx=e.clientX/innerWidth*2-1,X.ty=e.clientY/innerHeight*2-1,Z();for(let n of t){let t=n.getBoundingClientRect();if(t.bottom<0||t.top>innerHeight)continue;let r=e.clientX-(t.left+t.width/2),i=e.clientY-(t.top+t.height/2),a=Math.hypot(r,i)||1,o=Math.min(1,a/(t.width*.9));n.style.setProperty(`--gx`,(r/a*o).toFixed(3)),n.style.setProperty(`--gy`,(i/a*o).toFixed(3))}},{passive:!0});let n=i(`#apply`),r=i(`.act`),o=0,s=0,c=(e,t)=>{o=e,s=t,n.style.setProperty(`--px`,e+`px`),n.style.setProperty(`--py`,t+`px`)};e.on(r,`pointermove`,e=>{let t=n.getBoundingClientRect(),r=e.clientX-(t.left-o+t.width/2),i=e.clientY-(t.top-s+t.height/2);Math.abs(r)<t.width/2+60&&Math.abs(i)<t.height/2+40?c(_(r*.08,-10,10),_(i*.14,-6,6)):c(0,0)}),e.on(r,`pointerleave`,()=>c(0,0))}let Q=i(`#tier`),en=0;for(let t of a(`.plan input`))e.on(t,`change`,async()=>{let n=++en;for(let e of Q.getAnimations())e.cancel();if(r&&await Q.animate({transform:[`none`,`translateY(-115%)`]},{duration:140,easing:`ease-in`,fill:`forwards`}).finished.catch(()=>void 0),!(n!==en||e.signal.aborted)){Q.textContent=t.value;for(let e of Q.getAnimations())e.cancel();r&&Q.animate({transform:[`translateY(115%)`,`none`]},{duration:320,easing:`cubic-bezier(.16, 1, .3, 1)`})}});function $(){re(),function(){z=Math.min(devicePixelRatio||1,2);let e=innerWidth;R=innerHeight,F.width=e*z,F.height=R*z,I.setTransform(z,0,0,z,0,0),e!==L&&(L=e,nt=null)}(),V=-1,G(),Z()}$();let tn=innerWidth;e.on(window,`resize`,()=>{(innerWidth!==tn||o)&&(tn=innerWidth,$())}),e.fontsReady($),r&&e.idle(B),e.sharpen(),e.loaded(()=>{se(),e.frame(()=>K(location.hash.slice(1),!1))})}var S=o();c.createRoot(document.getElementById(`root`)).render(S.jsx(s.StrictMode,{children:S.jsx(function(e){let t=s.useRef(null),n=s.useRef(null),[r]=s.useState(()=>h(e));return s.useLayoutEffect(()=>{let r=g(t.current,e);return n.current=r,()=>{n.current=null,r.destroy()}},[]),s.useLayoutEffect(()=>{n.current?.update(e)}),S.jsx(`div`,{ref:t,suppressHydrationWarning:!0,dangerouslySetInnerHTML:{__html:r}})},{})}));