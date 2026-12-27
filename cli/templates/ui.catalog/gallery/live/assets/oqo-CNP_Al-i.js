import{a as e,i as t,n,o as r,r as i,s as a,t as o}from"./jsx-runtime-p0B3CGWp.js";var s=a(),c=r(),l={brand:`OQO`,cta:`Start with`,href:`#contact`,media:`/templates-media/oqo`},u=`
@font-face{font-family:"Red Hat Display";font-style:normal;font-weight:300 900;font-display:swap;src:url("/fonts/red-hat-display/red-hat-display-latin-ext-wght-normal.woff2") format("woff2");unicode-range:U+D,U+20,U+A0,U+100-130,U+132-13E,U+141-148,U+14A-151,U+154-17E,U+218-21B,U+237,U+2BC,U+2C7,U+2DD,U+300-301,U+303-304,U+308,U+1E80-1E85,U+1E9E,U+1EF2-1EF3,U+2020}
@font-face{font-family:"Red Hat Display";font-style:normal;font-weight:300 900;font-display:swap;src:url("/fonts/red-hat-display/red-hat-display-latin-wght-normal.woff2") format("woff2");unicode-range:U+D,U+20-7E,U+A0-AC,U+AE-FF,U+131,U+152-153,U+2BB-2BC,U+2C6,U+2DA,U+2DC,U+300-301,U+303-304,U+308,U+2002,U+2009,U+200B,U+2013-2014,U+2018-201A,U+201C-201E,U+2022,U+2026,U+2032-2033,U+2039-203A,U+2044,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD}
@keyframes oqo-beam { 0% { transform: translateX(-62%); opacity: 1; } 92% { opacity: 1; } 100% { transform: translateX(3%); opacity: 0; } }
[data-template="oqo"] {
  & {
    --grey: #c0c2c4; --head: #ebebeb; --ink: #000; --deep: #0a3f45; --teal: #14737a; --mist: #9fd6d6;
    --text: "Red Hat Display", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
    --arrive: cubic-bezier(.16, 1, .3, 1); --cross: cubic-bezier(.65, 0, .35, 1);
    --u: calc(100vw / 1600); --bar: max(56px, min(calc(76 * var(--u)), 7.6svh)); --gutter: max(20px, calc(30 * var(--u)));
  }
  * { box-sizing: border-box; margin: 0; }
  & { -webkit-text-size-adjust: 100%; }
  & { background: var(--grey); color: var(--ink); font-family: var(--text); font-weight: 500; line-height: 1.35; letter-spacing: .008em; -webkit-font-smoothing: antialiased; overflow-x: clip; }
  a { color: inherit; }
  img, svg, canvas { display: block; }
  h1, h2, h3, p { font-weight: inherit; }
  h2 { font-weight: 700; font-size: clamp(42px, min(5.6vw, 9.2svh), 96px); line-height: .96; letter-spacing: -.035em; text-wrap: balance; }
  .num { font-variant-numeric: tabular-nums; }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  :focus-visible { outline: 3px solid #000; outline-offset: 4px; border-radius: 8px; }
  main [tabindex="-1"]:focus { outline: none; }

  /* ---------- Navbar: the artboard's header. A capsule is drawn round the section in view ---------- */
  .bar { position: fixed; z-index: 30; inset: 0 0 auto; height: var(--bar); padding: 0 calc(30 * var(--u)); display: flex; justify-content: space-between; align-items: center; font-size: clamp(14px, calc(14 * var(--u)), 18px); line-height: 1.1; pointer-events: none; }
  .bar::before { content: ""; position: absolute; inset: 0; z-index: -1; background: var(--head); }
  .bar a { text-decoration: none; pointer-events: auto; }
  .home { display: flex; align-items: center; min-height: 44px; }
  .home .star { width: calc(34 * var(--u)); min-width: 28px; height: auto; margin-right: calc(14 * var(--u)); }
  .home .word { position: absolute; left: 50%; top: 50%; width: calc(70 * var(--u)); min-width: 58px; height: auto; overflow: visible; translate: -50% -50%; }
  .side { display: flex; align-items: center; gap: calc(16 * var(--u)); }
  .links { position: relative; display: flex; }
  .links a { padding: 13px 14px; border-radius: 99px; }
  .mark { position: absolute; left: 0; top: 50%; height: 32px; margin-top: -16px; width: 60px; border: 1.5px solid #000; border-radius: 99px; opacity: 0; pointer-events: none; }
  .lines { width: calc(40 * var(--u)); min-width: 32px; height: 44px; display: grid; align-content: center; gap: max(2px, calc(2 * var(--u))); }
  .lines i { height: max(1.2px, calc(1.4 * var(--u))); background: #000; }

  /* ---------- Hero: board 2, 1600 x 1000. Everything is placed in the artboard's own numbers ---------- */
  /* On a screen wider than the board, the unit follows the height and the capsule simply grows longer. */
  .stage { --u: min(calc(100vw / 1600), calc(100svh / 1000)); position: relative; width: 100%; height: calc(1000 * var(--u)); overflow: hidden; isolation: isolate; background: var(--grey); }
  .scene { position: absolute; left: 0; top: 0; width: 100%; height: calc(1000 * var(--u)); }
  .abs { position: absolute; }
  .stage canvas, .glow { position: absolute; inset: 0; width: 100%; height: 100%; }
  .stage canvas, .loose { opacity: 0; }
  .loose { position: absolute; left: calc(50% - 460 * var(--u)); top: calc(30 * var(--u)); width: calc(920 * var(--u)); height: calc(940 * var(--u)); }
  .cap { left: calc(190 * var(--u)); top: calc(350 * var(--u)); right: calc(30 * var(--u)); height: calc(300 * var(--u)); border-radius: calc(150 * var(--u)); overflow: hidden; background: var(--grey); }
  .cap img { width: 100%; height: 100%; object-fit: cover; }
  .name { right: calc(30 * var(--u)); top: calc(105.2 * var(--u)); width: calc(696.4 * var(--u)); height: auto; }
  .go { left: calc(30 * var(--u)); top: calc(409.5 * var(--u)); width: calc(121 * var(--u)); height: calc(181 * var(--u)); }
  .go svg { width: 100%; height: 100%; overflow: visible; }
  .mark-q { left: calc(100% - 528 * var(--u)); top: calc(740 * var(--u)); width: calc(34 * var(--u)); height: auto; }
  .quote { left: calc(100% - 480 * var(--u)); top: calc(777 * var(--u)); width: calc(336 * var(--u)); font-size: calc(24 * var(--u)); line-height: 1.09; letter-spacing: .012em; font-weight: 540; }
  .who { left: calc(100% - 480 * var(--u)); top: calc(921 * var(--u)); font-size: max(11px, calc(14 * var(--u))); line-height: 1.1; white-space: nowrap; }
  .caps { top: calc(918.5 * var(--u)); font-size: max(11px, calc(14 * var(--u))); font-weight: 600; line-height: 1.2; text-transform: uppercase; white-space: nowrap; letter-spacing: -.038em; }
  .caps.a { left: calc(30 * var(--u)); } .caps.b { left: calc(300 * var(--u)); }

  /* ---------- About: one full-colour panel, one sentence, one word in a capsule ---------- */
  .about { position: relative; min-height: 100svh; padding: calc(var(--bar) + var(--gutter)) var(--gutter) var(--gutter); display: grid; background: var(--grey); overflow: hidden; }
  .panel { position: relative; overflow: hidden; isolation: isolate; border-radius: calc(150 * var(--u)); color: #fff; padding: calc(96 * var(--u)) calc(110 * var(--u)) calc(70 * var(--u)); display: flex; flex-direction: column; justify-content: space-between; gap: 40px;
    background: radial-gradient(60% 70% at 84% 4%, #2f9296, rgb(47 146 150 / 0)), radial-gradient(70% 90% at 34% 112%, #032a30, rgb(3 42 48 / 0)), linear-gradient(120deg, #0b4f56, #126a71 60%, #0c545b); }
  .panel .cells { --w: min(calc(830 * var(--u)), 83svh); position: absolute; z-index: -1; right: calc(var(--w) * -.23); bottom: calc(var(--w) * -.4); width: var(--w); height: auto; }
  .panel h2 { font-weight: 600; font-size: clamp(36px, min(4.9vw, 8.4svh), 96px); line-height: 1.24; letter-spacing: -.03em; max-width: 17.2em; text-wrap: pretty; }
  /* Not "ring": Tailwind has a utility of that name, and a project that scans this file would draw it. */
  .drawn { position: relative; white-space: nowrap; padding: 0 .34em .06em; margin: 0 -.06em; }
  .drawn svg { position: absolute; left: 0; top: 0; width: 100%; height: 100%; overflow: visible; fill: none; stroke: #fff; stroke-width: max(2px, calc(3.5 * var(--u))); }
  .panel .foot { display: flex; gap: calc(80 * var(--u)); font-size: clamp(14px, calc(15 * var(--u)), 19px); font-weight: 600; line-height: 1.25; text-transform: uppercase; }
  .panel .foot p { max-width: 17em; }

  /* ---------- Features: four capsules lit from inside, over the hero's glow ---------- */
  .features { position: relative; min-height: 100svh; background: var(--grey); }
  .features::before { content: ""; position: absolute; inset: 0; background: var(--glow) center / cover; opacity: .75; }
  .plane { position: relative; min-height: inherit; padding: calc(var(--bar) + clamp(30px, 3.6vw, 64px)) var(--gutter) var(--gutter); display: flex; flex-direction: column; justify-content: space-between; gap: clamp(24px, 2.4vw, 44px); }
  .plane header { display: flex; justify-content: space-between; align-items: end; gap: 24px 60px; padding-right: 6vw; }
  .plane header p { max-width: 20em; font-size: clamp(17px, 1.3vw, 23px); line-height: 1.3; }
  .doses { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: clamp(10px, .9vw, 16px); }
  .dose { --q: min(1vw, 1.6svh); position: relative; isolation: isolate; overflow: hidden; height: clamp(214px, min(15.6vw, 25svh), 290px); border-radius: 999px; color: #fff; }
  .dose h3 { position: absolute; left: clamp(64px, 5vw, 92px); top: clamp(30px, calc(2.3 * var(--q)), 42px); font-weight: 700; font-size: clamp(22px, calc(1.7 * var(--q)), 30px); letter-spacing: -.02em; line-height: 1.1; }
  .dose .d { position: absolute; left: clamp(64px, 5vw, 92px); top: clamp(60px, calc(4.5 * var(--q)), 82px); right: 56px; text-wrap: balance; font-size: clamp(15px, calc(1.08 * var(--q)), 19px); line-height: 1.3; }
  .dose .v { position: absolute; left: clamp(64px, 5vw, 92px); bottom: clamp(24px, calc(1.9 * var(--q)), 34px); display: flex; align-items: baseline; gap: 9px; font-weight: 700; font-size: clamp(42px, calc(3.5 * var(--q)), 64px); line-height: .9; letter-spacing: -.04em; white-space: nowrap; }
  .dose .v small { font-weight: 500; font-size: clamp(15px, calc(1.08 * var(--q)), 19px); letter-spacing: 0; }
  .d-scan { grid-column: 1 / -1; height: clamp(230px, min(17.6vw, 28.4svh), 330px); background: linear-gradient(90deg, #07353b 50%, var(--grey) 50%); }
  .d-scan .band { position: absolute; z-index: -2; inset: 0; width: 100%; height: 100%; object-fit: cover; }
  .d-scan::before { content: ""; position: absolute; inset: 0; z-index: -1; background: linear-gradient(90deg, #07353b 22%, rgb(7 53 59 / .92) 32%, rgb(7 53 59 / 0) 58%); }
  .d-scan .d { right: auto; max-width: 19em; }
  .d-scan .v { font-size: clamp(56px, calc(5.4 * var(--q)), 100px); }
  .found { position: absolute; width: clamp(46px, 3.9vw, 70px); aspect-ratio: 1; border-radius: 50%; border: max(4px, .32vw) solid #000; box-shadow: 0 0 0 2px #fff, inset 0 0 0 2px #fff; translate: -50% -50%; }
  .found.one { width: clamp(76px, 6.6vw, 118px); }
  .beam { display: none; }
  .d-match { background: radial-gradient(58% 90% at 62% 52%, #062d33 0%, rgb(6 45 51 / .7) 40%, transparent 78%), linear-gradient(160deg, #1b7f86, #125f66); }
  .d-dose { color: #000; background: radial-gradient(56% 80% at 56% 58%, #e8fbfa 0%, rgb(214 246 245 / .7) 42%, transparent 80%), linear-gradient(160deg, #79c2c4, #8fcfcf); }
  .d-follow { background: radial-gradient(50% 78% at 76% 56%, #2b9095 0%, rgb(39 134 140 / .75) 38%, transparent 82%), linear-gradient(160deg, #0a3a40, #072c31); }
  .row { position: absolute; left: clamp(64px, 5vw, 92px); right: clamp(48px, 4vw, 70px); top: 51%; display: flex; justify-content: space-between; align-items: center; }
  .row i { width: 7px; height: 7px; border-radius: 50%; background: #fff; }
  .row i.hit { width: 22px; height: 22px; background: none; border: 2.5px solid #fff; display: grid; place-items: center; } .row i.hit::after { content: ""; width: 9px; height: 9px; border-radius: 50%; background: #fff; }
  .slide { position: absolute; left: clamp(64px, 5vw, 92px); right: clamp(64px, 5vw, 92px); top: 55%; height: 3px; background: linear-gradient(90deg, #000 62%, rgb(0 0 0 / .28) 62%); }
  .slide svg { position: absolute; left: 62%; top: 50%; height: 26px; width: 17px; translate: -50% -50%; }
  .gauge { position: absolute; right: clamp(34px, 2.7vw, 50px); top: 50%; height: 62%; aspect-ratio: 1; translate: 0 -50%; fill: none; stroke: #fff; }
  .d-follow .d { max-width: 11.5em; right: auto; }

  /* ---------- Pricing: three glass capsules filled with the hero's cells ---------- */
  .pricing { position: relative; min-height: 100svh; overflow: hidden; background: var(--head); padding: calc(var(--bar) + clamp(34px, 4vw, 70px)) var(--gutter) clamp(34px, 3vw, 56px); display: grid; grid-template-columns: minmax(0, 40fr) minmax(0, 60fr); column-gap: clamp(28px, 5vw, 90px); }
  .pick { display: flex; flex-direction: column; justify-content: space-between; gap: 32px; }
  .now .tier { display: block; font-weight: 700; font-size: clamp(24px, 1.9vw, 34px); letter-spacing: -.02em; }
  .now .price .roll { padding-right: .07em; margin-right: -.07em; } .now .price { display: flex; align-items: baseline; gap: 10px; margin-top: 6px; font-weight: 700; font-size: clamp(64px, 7.4vw, 132px); line-height: .95; letter-spacing: -.05em; }
  .now .price small { font-weight: 500; font-size: clamp(16px, 1.2vw, 21px); letter-spacing: 0; }
  .now .what { margin-top: 14px; min-height: 2.7em; max-width: 25em; font-size: clamp(17px, 1.2vw, 21px); }
  .start { display: inline-flex; align-items: center; gap: 22px; margin-top: 26px; height: 68px; padding: 0 30px 0 34px; border-radius: 99px; background: #000; color: #fff; font-weight: 600; font-size: 19px; text-decoration: none; }
  .start svg { width: 17px; height: 26px; transition: translate .35s var(--arrive); } .start:hover svg { translate: 7px 0; }
  .fine { font-size: 14px; color: #3f4447; max-width: 34em; }
  .tubes { border: 0; padding: 0; min-width: 0; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: clamp(8px, 1.6vw, 28px); }
  .tube { position: relative; display: flex; flex-direction: column; cursor: pointer; -webkit-tap-highlight-color: transparent; }
  .tube input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; z-index: 3; }
  .glass { position: relative; display: block; flex: 1; min-height: clamp(330px, 60svh, 640px); border-radius: 999px; overflow: hidden; isolation: isolate; background: linear-gradient(180deg, #d3d6d8, #c0c2c4); transition: box-shadow .8s var(--arrive); }
  .tube::before { content: ""; position: absolute; inset: -3% -62% 4%; border-radius: 999px; background: radial-gradient(closest-side, rgb(30 150 156 / .8), rgb(47 160 165 / .35) 60%, rgb(47 160 165 / 0)); opacity: 0; scale: .8; transition: opacity .8s, scale 1s var(--arrive); }
  .glass .fill { position: absolute; inset: 0; translate: 0 calc(100% - var(--level)); transition: translate 1.1s var(--arrive), filter .6s; filter: saturate(.45) brightness(1.06) contrast(.86); }
  .glass .fill img { position: absolute; left: 0; top: -13%; width: 100%; height: 126%; object-fit: cover; object-position: 50% 0; }
  .line { position: absolute; z-index: 1; left: 0; bottom: var(--level); width: 22%; height: 3px; background: #000; }
  .tube .n { margin-top: 16px; font-weight: 700; font-size: clamp(19px, 1.7vw, 30px); letter-spacing: -.02em; line-height: 1.1; text-align: center; }
  .tube .c { margin-top: 4px; font-size: clamp(14px, 1.08vw, 18px); text-align: center; }
  .tube input:checked ~ .glass .fill { translate: 0 0; filter: none; }
  .tube input:hover:not(:checked) ~ .glass .fill { filter: saturate(.8); }
  .tube:has(input:checked)::before { opacity: 1; scale: 1; }
  .tube input:focus-visible ~ .glass { outline: 3px solid #000; outline-offset: 5px; }
  .tube .glass, .tube .n, .tube .c { z-index: 1; }

  footer { position: relative; background: #000; color: #d5d8da; padding: 26px var(--gutter); display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px 24px; font-size: 15px; }
  footer a { color: #fff; } footer :focus-visible { outline-color: #fff; }
  .push { display: none; }
  &.away .bar, &.away .push { display: none !important; }

  /* ---------- Upright tablets: the board is short, so it moves down to clear the bar ---------- */
  @media (max-aspect-ratio: 5/4) and (min-width: 701px) {
    .stage { height: calc(1000 * var(--u) + 24px); } .scene { top: 24px; }
    .pricing { min-height: calc(100svh - 74px); }
    .panel { justify-content: flex-start; } .panel h2 { font-size: 7vw; } .panel .cells { width: 96vw; right: -20vw; bottom: -30vw; }
    .panel .foot { max-width: none !important; }
    .dose { height: 21svh; } .d-scan { height: 25svh; }
  }
  @media (max-width: 1100px) and (min-width: 701px) {
    .home .tag { display: none; }
    .plane header { align-items: start; flex-direction: column; }
    .doses { grid-template-columns: repeat(2, minmax(0, 1fr)); } .d-follow { grid-column: 1 / -1; }
    .panel { border-radius: 90px; padding: 60px 64px 50px; }
    .panel .foot { gap: 6px 36px; flex-wrap: wrap; max-width: 60%; } .panel .foot p { max-width: none; }
  }

  /* ---------- Phone: recomposed upright. One unit is 1/400 of the width ---------- */
  @media (max-width: 700px) {
    & { --v: calc(100vw / 400); --bar: 0px; }
    .bar { inset: auto 0 max(12px, env(safe-area-inset-bottom)); height: 50px; padding: 0; justify-content: center; font-size: 15px; font-weight: 600; transition: opacity .4s, translate .5s var(--arrive); }
    .bar::before { inset: 0 auto; left: 50%; width: 296px; translate: -50% 0; border-radius: 99px; background: rgb(235 235 235 / .95); box-shadow: 0 12px 34px -14px rgb(0 0 0 / .5); }
    .home, .lines { display: none; } .links a { padding: 15px 16px; } .mark { height: 36px; margin-top: -18px; }
    &:not(.past) .bar { opacity: 0; translate: 0 24px; visibility: hidden; }

    .stage { --ch: min(calc(456 * var(--v)), calc(100svh - 164 * var(--v) - 212px)); height: max(100svh, calc(384 * var(--v) + 212px)); min-height: 0; } .scene { height: 100%; } .glow { object-fit: cover; }
    .name { right: auto; left: calc(16 * var(--v)); top: calc(24 * var(--v)); width: calc(368 * var(--v)); }
    .cap { right: auto; --c: max(var(--ch), calc(220 * var(--v))); top: calc(164 * var(--v)); height: var(--c); width: min(calc(240 * var(--v)), calc(var(--c) * .53)); left: 50%; translate: -50% 0; border-radius: 999px; }
    .cap img { position: absolute; left: 50%; top: 50%; translate: -50% -50%; width: calc(253 * var(--v)); height: calc(460 * var(--v)); max-width: none; }
    .loose { width: calc(423.2 * var(--v)); height: calc(432.4 * var(--v)); left: 50%; translate: -50% -50%; top: calc(164 * var(--v) + max(var(--ch), 220 * var(--v)) / 2); }
    .go { left: calc(50% - 31px); top: calc(164 * var(--v) + max(var(--ch), 220 * var(--v)) + 1px); width: 62px; height: 92px; }
    .go svg { rotate: 90deg; }
    .mark-q, .caps, .quote br { display: none; }
    /* The words sit on the page's own grey, whatever the glow does behind them. */
    .scene::after { content: ""; position: absolute; inset: auto 0 0; height: 200px; background: linear-gradient(rgb(192 194 196 / 0), rgb(192 194 196 / .92) 46%); }
    .go, .quote, .who { z-index: 1; }
    .quote { left: calc(24 * var(--v)); right: calc(24 * var(--v)); width: auto; top: auto; bottom: 46px; text-align: center; font-size: 17px; line-height: 1.2; text-wrap: balance; }
    .who { left: 0; right: 0; text-align: center; top: auto; bottom: 20px; font-size: 13.5px; }

    .about { padding: 14px 14px 78px; }
    .panel { border-radius: 64px; padding: 52px 30px 40px; justify-content: flex-start; gap: 28px; }
    .panel h2 { font-size: clamp(32px, 9.3vw, 42px); line-height: 1.16; }
    .panel .foot { flex-direction: column; gap: 12px; font-size: 14px; } .panel .foot p { max-width: none; }
    .panel .cells { width: 128vw; right: -52vw; bottom: -66vw; }
    .plane { padding: 56px 14px 90px; justify-content: flex-start; } .plane header { flex-direction: column; align-items: start; padding: 0 8px; gap: 14px; }
    .doses { grid-template-columns: minmax(0, 1fr); }
    .dose { height: 214px; } .dose h3, .dose .d, .dose .v, .row, .slide { left: 58px; } .row { right: 50px; } .slide { right: 58px; }
    .d-scan { height: 420px; border-radius: 120px; } .d-scan .band { object-position: 62% 50%; }
    .d-scan::before { background: linear-gradient(180deg, #07353b 26%, rgb(7 53 59 / .9) 38%, rgb(7 53 59 / 0) 64%); }
    .d-scan .v { bottom: auto; top: 112px; } .d-scan .d { max-width: 15.5em; } .d-follow .d { max-width: 9.6em; } .gauge { height: 54%; right: 30px; }
    .found:nth-of-type(2) { left: 26% !important; top: 72% !important; } .found:nth-of-type(3) { left: 58% !important; top: 78% !important; } .found:nth-of-type(4) { left: 80% !important; top: 58% !important; }
    .pricing { grid-template-columns: minmax(0, 1fr); padding: 60px 16px 40px; row-gap: 28px; min-height: 0; }
    .pick { display: contents; } .tubes { order: 2; } .tube::before { inset: -5% -24% 6%; } .now { order: 3; } .glass { min-height: 300px; flex: none; }
    .start { width: 100%; justify-content: space-between; } .fine { order: 4; }
    footer { padding-bottom: 88px; }
  }

  @media (max-width: 700px) and (max-height: 720px) { .panel { padding-top: 40px; } .panel .cells { bottom: -94vw; }
  }

  /* ==================================================================
     Motion. Everything below needs the class fx on the root.
     ================================================================== */
  &.fx .mark { transition: transform .5s var(--cross), width .5s var(--cross), opacity .3s; }
  &.fx .bar::before { transition: opacity .4s; }

  /* Hero: --nm name, --tx small text, --pl header plate, --ax/--ay arrow offset. All default to the finished board. */
  @media (max-width: 700px), (min-aspect-ratio: 5/4) {
    &.fx .hero::after { content: ""; display: block; height: 260svh; }
    &.fx .stage { position: sticky; top: var(--hero-top, 0px); min-height: 100svh; }
    /* The first frame, before the script has run: loose cells, and the arrow at the start of its way. */
    &.fx .stage:not(.playing, .landed) { .loose { opacity: 1; } .glow, .cap { opacity: 0; } }
  }
  @media (min-width: 701px) and (min-aspect-ratio: 5/4) {
    &.fx { --pl: 0; }
    &.fx .scene { top: calc(50% - 500 * var(--u)); }
    &.fx .stage { --nm: 0; --tx: 0; --ax: calc(100vw - 181 * var(--u)); }
    &.fx .bar::before { translate: 0 calc((var(--pl, 1) - 1) * 100%); }
  }
  @media (max-width: 700px) { &.fx .stage { --ay: calc(-1 * max(var(--ch), 220 * var(--v)) - 5 * var(--v) - 15.5px); } }
  &.fx .go { transform: translate(var(--ax, 0px), var(--ay, 0px)); }
  &.fx .go svg { transition: translate .35s var(--arrive); } @media (hover: hover) { &.fx .go:hover svg { translate: 8% 0; }
  }
  &.fx .quote, &.fx .who, &.fx .caps, &.fx .mark-q { opacity: var(--tx, 1); }
  &.fx .name { opacity: var(--nm, 1); }
  &.fx .loose { transition: opacity .12s linear; }
  &.fx .raw .loose { opacity: 1; } &.fx .raw :is(.glow, .cap) { opacity: 0; }
  &.fx .playing canvas { opacity: 1; } &.fx .playing :is(.glow, .cap, .loose) { opacity: 0; }
  &.fx .landed :is(.glow, .cap) { transition: opacity .16s linear; }
  &.fx .landed canvas { opacity: 1; }

  /* About stands still for reading, then the giant arrow pushes it off the page. */
  &.fx .about-track::after { content: ""; display: block; height: 170svh; }
  &.fx .about { position: sticky; top: var(--about-top, 0px); }
  &.fx .inside { position: relative; z-index: 1; margin-top: -270svh; pointer-events: none; }
  &.fx .inside::after { content: ""; display: block; height: 170svh; }
  &.fx .features { position: sticky; top: 0; opacity: 0; } &.fx .features.awake { opacity: 1; pointer-events: auto; }
  &.fx .push { position: fixed; left: 0; top: 0; z-index: 20; background: #000; pointer-events: none; will-change: transform; } &.fx .push.on { display: block; }
  &.fx .pricing, &.fx footer { z-index: 2; }
  &.fx .drawn rect { stroke-dasharray: 1; stroke-dashoffset: 1; transition: stroke-dashoffset 1.3s var(--cross) .25s; } &.fx .drawn.seen rect { stroke-dashoffset: 0; }

  /* Features: the instruments start once the arrow has left. */
  &.fx .beam { display: block; position: absolute; top: 0; bottom: 0; left: 0; width: 100%; opacity: 0; } &.fx .beam::after { content: ""; position: absolute; right: 0; top: 0; bottom: 0; width: 3px; background: #fff; box-shadow: -30px 0 60px 10px rgb(190 245 245 / .55); }
  &.fx .seen .beam { animation: oqo-beam 1.7s var(--cross) both; }
  &.fx .found { scale: 1.7; opacity: 0; transition: scale .5s var(--arrive) var(--t), opacity .25s var(--t); } &.fx .seen .found { scale: 1; opacity: 1; }
  &.fx .row i { opacity: .2; transition: opacity .2s calc(.2s + var(--i) * 70ms); } &.fx .seen .row i { opacity: 1; }
  &.fx .slide svg { transform: translateX(-90px); transition: transform 1.2s var(--cross) .3s; } &.fx .seen .slide svg { transform: none; }
  &.fx .gauge .arc { stroke-dashoffset: 1; transition: stroke-dashoffset 1.5s var(--cross) .3s; } &.fx .seen .gauge .arc { stroke-dashoffset: .36; }
  .gauge .arc { stroke-dasharray: 1; stroke-dashoffset: .36; }

  &.fx .tubes:not(.seen) .fill { translate: 0 100% !important; }
  &.fx .roll { display: inline-block; overflow: hidden; vertical-align: bottom; padding-block: .14em; margin-block: -.14em; } &.fx .roll > span { display: inline-block; }
  @media (max-width: 700px) { &.fx .hero::after { height: 190svh; } }
}
`;function d(e){let t=Object.fromEntries(Object.entries(e).filter(([e,t])=>e in l&&t!==void 0));return{...l,...t}}var f={word:`<path fill-rule="evenodd" d="M18.60 18.63L18.60 18.63Q15.45 21.78 10.89 21.78L10.89 21.78Q6.33 21.78 3.15 18.63L3.15 18.63Q0 15.45 0 10.89L0 10.89Q0 6.33 3.15 3.18L3.15 3.18Q6.33 0 10.89 0Q15.45 0 18.60 3.18L18.60 3.18Q21.78 6.33 21.78 10.89Q21.78 15.45 18.60 18.63ZM5.58 16.29L5.58 16.29Q7.77 18.42 10.89 18.42L10.89 18.42Q14.04 18.42 16.17 16.29L16.17 16.29Q18.33 14.13 18.33 10.89Q18.33 7.65 16.17 5.52L16.17 5.52Q14.04 3.36 10.89 3.36Q7.74 3.36 5.58 5.52L5.58 5.52Q3.45 7.65 3.45 10.89L3.45 10.89Q3.45 14.10 5.58 16.29ZM45.66 10.89L45.66 10.89Q45.66 15.06 42.90 18.15L42.90 18.15L45.12 20.43L42.69 22.62L40.38 20.25Q37.71 21.78 34.77 21.78L34.77 21.78Q30.27 21.78 27.06 18.63L27.06 18.63Q23.88 15.45 23.88 10.89Q23.88 6.33 27.06 3.18L27.06 3.18Q30.24 0 34.77 0Q39.30 0 42.48 3.18L42.48 3.18Q45.66 6.33 45.66 10.89ZM34.77 18.42L34.77 18.42Q36.39 18.42 37.92 17.73L37.92 17.73L34.08 13.80L36.51 11.61L40.53 15.72Q42.21 13.62 42.21 10.89L42.21 10.89Q42.21 7.68 40.05 5.52Q37.89 3.36 34.77 3.36Q31.65 3.36 29.49 5.52Q27.33 7.68 27.33 10.89Q27.33 14.10 29.49 16.26Q31.65 18.42 34.77 18.42ZM66.51 18.63L66.51 18.63Q63.36 21.78 58.80 21.78L58.80 21.78Q54.24 21.78 51.06 18.63L51.06 18.63Q47.91 15.45 47.91 10.89L47.91 10.89Q47.91 6.33 51.06 3.18L51.06 3.18Q54.24 0 58.80 0Q63.36 0 66.51 3.18L66.51 3.18Q69.69 6.33 69.69 10.89Q69.69 15.45 66.51 18.63ZM53.49 16.29L53.49 16.29Q55.68 18.42 58.80 18.42L58.80 18.42Q61.95 18.42 64.08 16.29L64.08 16.29Q66.24 14.13 66.24 10.89Q66.24 7.65 64.08 5.52L64.08 5.52Q61.95 3.36 58.80 3.36Q55.65 3.36 53.49 5.52L53.49 5.52Q51.36 7.65 51.36 10.89L51.36 10.89Q51.36 14.10 53.49 16.29Z"/>`,name:`<path fill-rule="evenodd" d="M186.30 186.90L186.30 186.90Q154.50 218.40 108.90 218.40Q63.30 218.40 31.50 186.90L31.50 186.90Q0 154.80 0 109.20L0 109.20Q0 63.30 31.50 31.80L31.50 31.80Q63.30 0 108.90 0Q154.50 0 186.30 31.80L186.30 31.80Q218.10 63.30 218.10 109.20Q218.10 155.10 186.30 186.90ZM60.60 158.70L60.60 158.70Q79.80 177.90 108.90 177.90Q138 177.90 157.20 158.70L157.20 158.70Q176.70 139.20 176.70 109.20Q176.70 79.20 157.20 59.70Q137.70 40.20 108.90 40.20Q80.10 40.20 60.60 59.70Q41.10 79.20 41.10 109.20Q41.10 139.20 60.60 158.70ZM455.70 109.20L455.70 109.20Q455.70 149.70 429.90 180L429.90 180L451.50 202.50L422.10 228.60L399.30 204.90Q375 218.40 346.50 218.40L346.50 218.40Q301.50 218.40 269.40 186.90L269.40 186.90Q237.60 155.10 237.60 109.20Q237.60 63.30 269.40 31.80L269.40 31.80Q301.20 0 346.50 0Q391.80 0 423.60 31.80L423.60 31.80Q455.70 63.30 455.70 109.20ZM346.50 177.90L346.50 177.90Q358.50 177.90 369.90 174L369.90 174L335.40 138L364.80 111.90L401.70 150.30Q414.30 132.30 414.30 109.20L414.30 109.20Q414.30 79.20 394.80 59.70Q375.30 40.20 346.50 40.20Q317.70 40.20 298.20 59.70Q278.70 79.20 278.70 109.20L278.70 109.20Q278.70 138.90 298.20 158.40Q317.70 177.90 346.50 177.90ZM663 186.90L663 186.90Q631.20 218.40 585.60 218.40Q540 218.40 508.20 186.90L508.20 186.90Q476.70 154.80 476.70 109.20L476.70 109.20Q476.70 63.30 508.20 31.80L508.20 31.80Q540 0 585.60 0Q631.20 0 663 31.80L663 31.80Q694.80 63.30 694.80 109.20Q694.80 155.10 663 186.90ZM537.30 158.70L537.30 158.70Q556.50 177.90 585.60 177.90Q614.70 177.90 633.90 158.70L633.90 158.70Q653.40 139.20 653.40 109.20Q653.40 79.20 633.90 59.70Q614.40 40.20 585.60 40.20Q556.80 40.20 537.30 59.70Q517.80 79.20 517.80 109.20Q517.80 139.20 537.30 158.70Z"/>`};function p(e,t){if(e===l.brand)return f[t];let n=[...e].reduce((e,t)=>e+(/[ijlt1I .,']/.test(t)?.32:/[mwMW]/.test(t)?.88:/[A-Z0-9]/.test(t)?.68:.57),0),r=`font-weight="700" letter-spacing="-.03em"`;return t===`word`?`<text x="34.85" y="18.5" text-anchor="middle" font-size="22" ${r}>${i(e)}</text>`:`<text x="694.8" y="218.4" text-anchor="end" font-size="${Math.min(300,694.8/Math.max(1,n)).toFixed(1)}" ${r}>${i(e)}</text>`}var m=Array.from({length:11},(e,t)=>`<i style="--i:${t}"${t===7?` class="hit"`:``}></i>`).join(``);function h(t={}){let r=d(t),a=i(r.media),o=i(r.brand);return`<div data-template="oqo">${n}<style>${e(`oqo`)}${u}</style>
<header class="bar">
  <a class="home" href="#top"><span class="sr"><span data-slot="brand">${o}</span>, back to top.</span>
    <svg class="star" viewBox="0 0 34 34" aria-hidden="true"><path d="M22.89 16.66S17.34 16.54 17.34 10.58V0h-.69v10.58c0 5.96-5.55 6.08-5.55 6.08H0v.68h11.11s5.55.12 5.55 6.08V34h.68V23.42c0-5.96 5.55-6.08 5.55-6.08H34v-.68H22.89Z"/></svg>
    <span class="tag">The future of medicine<br>is already here</span>
    <svg class="word" viewBox="0 0 69.69 22.62" aria-hidden="true">${p(r.brand,`word`)}</svg>
  </a>
  <div class="side">
    <nav class="links" aria-label="Sections"><a href="#about">About</a><a href="#features">Features</a><a href="#pricing">Pricing</a><span class="mark" aria-hidden="true"></span></nav>
    <a class="lines" href="#contact" aria-label="Contact"><i></i><i></i></a>
  </div>
</header>

<main>
  <div class="hero">
    <section class="stage" id="stage" aria-labelledby="title">
      <img class="glow" src="${a}/glow.webp" alt="" width="160" height="100">
      <canvas id="film" aria-hidden="true"></canvas>
      <div class="scene" id="scene">
        <div class="abs cap" id="cap"><picture><source media="(max-width: 700px)" srcset="${a}/capsule-tall-380.webp" data-sharp="${a}/capsule-tall.webp"><img src="${a}/capsule-1380.webp" data-width="1380" data-sharp="${a}/capsule.webp" alt="Thousands of small teal cells packed into a capsule" width="1380" height="300"></picture></div>
        <img class="loose" src="${a}/cluster-920.webp" data-width="920" data-sharp="${a}/cluster.webp" fetchpriority="high" alt="" width="920" height="940">
        <h1 id="title"><span class="sr" data-slot="brand">${o}</span><svg class="abs name" viewBox="0 0 694.8 228.6" aria-hidden="true">${p(r.brand,`name`)}</svg></h1>
        <svg class="abs mark-q" viewBox="0 0 34 30" aria-hidden="true"><path d="M10.46 30H0L7.85 0h7.84ZM28.77 30H18.31L26.15 0H34Z"/></svg>
        <p class="abs quote">Revolutionary diagnostic <br>and treatment technologies <br>— precision, speed, <br>personalization.</p>
        <p class="abs who">John Smith (CEO), placeholder</p>
        <p class="abs caps a">Precision ensures<br>accurate diagnosis</p>
        <p class="abs caps b">Personalization provides<br>tailored treatment</p>
        <a class="abs go" id="go" href="#about" aria-label="Gather the cells into the capsule, then read on"><svg viewBox="0 0 121 181" aria-hidden="true"><path d="M0 0H38.3L121 90.5 38.3 181H0V140.2H20.3L65.6 90.5 20.3 40.8H0Z"/></svg></a>
      </div>
    </section>
  </div>

  <div class="about-track">
    <section class="about" id="about" aria-labelledby="about-title">
      <div class="panel" id="panel">
        <img class="cells" src="${a}/loose-400.webp" data-width="400" data-sharp="${a}/loose.webp" alt="" width="1100" height="1124" loading="lazy">
        <h2 id="about-title">Every dose starts as a few of your own cells, read one by one, and ends as a capsule made for <span class="drawn">one person<svg aria-hidden="true"><rect pathLength="1" width="100%" height="100%" rx=".68em"/></svg></span></h2>
        <div class="foot"><p>One small sample</p><p>One reading of every cell</p><p>Fictional company, placeholder medicine</p></div>
      </div>
    </section>
  </div>

  <div class="inside">
    <section class="features" id="features" style="--glow:url('${a}/glow.webp')" aria-labelledby="features-title">
      <div class="plane" id="plane">
        <header><h2 id="features-title">From loose cells<br>to one dose</h2><p>Four steps, always in this order. Numbers here are placeholders.</p></header>
        <div class="doses">
          <article class="dose d-scan"><img class="band" src="${a}/capsule-1380.webp" data-width="1380" data-sharp="${a}/capsule.webp" alt="" width="1380" height="300" loading="lazy">
            <h3>Scan</h3><p class="d">Every cell in the sample, counted and measured.</p><p class="v num"><b data-n="48210" style="font-weight:inherit">48,210</b><small>cells read</small></p>
            <i class="beam" aria-hidden="true"></i>
            <i class="found" aria-hidden="true" style="--t:1s;left:63%;top:34%"></i><i class="found one" aria-hidden="true" style="--t:1.2s;left:76%;top:58%"></i><i class="found" aria-hidden="true" style="--t:1.35s;left:87%;top:30%"></i>
          </article>
          <article class="dose d-match"><h3>Match</h3><p class="d">One pattern against all the rest.</p><span class="row" aria-hidden="true">${m}</span><p class="v num"><b data-n="1204" style="font-weight:inherit">1,204</b><small>compared</small></p></article>
          <article class="dose d-dose"><h3>Dose</h3><p class="d">Set to a tenth of a millilitre.</p><span class="slide" aria-hidden="true"><svg viewBox="0 0 121 181"><path d="M0 0H38.3L121 90.5 38.3 181H0V140.2H20.3L65.6 90.5 20.3 40.8H0Z"/></svg></span><p class="v num"><b data-n="6.2" style="font-weight:inherit">6.2</b><small>ml</small></p></article>
          <article class="dose d-follow"><h3>Follow</h3><p class="d">Read again, until the numbers settle.</p><svg class="gauge" viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="54" stroke-width="1.5" opacity=".5"/><circle class="arc" pathLength="1" cx="60" cy="60" r="54" stroke-width="7" transform="rotate(-90 60 60)"/><text x="60" y="60" text-anchor="middle" dominant-baseline="central" fill="#fff" stroke="none" font-size="25" font-weight="700">64%</text></svg><p class="v num"><b data-n="14" style="font-weight:inherit">14</b><small>days</small></p></article>
        </div>
      </div>
    </section>
  </div>

  <section class="pricing" id="pricing" aria-labelledby="pricing-title">
    <div class="pick">
      <h2 id="pricing-title">How full should it be?</h2>
      <div class="now" aria-live="polite">
        <span class="roll tier"><span id="tier">Clinic</span></span>
        <p class="price num"><span class="roll"><span id="price">$2,400</span></span><small>a month</small></p>
        <p class="what" id="what">Up to 900 people, three labs, results the next morning.</p>
        <a class="start" id="start" href="${i(r.href)}"><span><span data-slot="cta">${i(r.cta)}</span> <span id="tier2">Clinic</span></span><svg viewBox="0 0 121 181" fill="#fff" aria-hidden="true"><path d="M0 0H38.3L121 90.5 38.3 181H0V140.2H20.3L65.6 90.5 20.3 40.8H0Z"/></svg></a>
      </div>
      <p class="fine">Placeholder plans, prices and numbers. <span data-slot="brand">${o}</span> is a fictional company and nothing here is medical advice.</p>
    </div>
    <fieldset class="tubes" id="tubes"><legend class="sr">Choose a plan</legend>
      <label class="tube" style="--level:34%"><input type="radio" name="plan" value="Pilot" data-price="$600" data-what="Up to 100 people, one lab, results in three days."><span class="glass" aria-hidden="true"><span class="fill"><img src="${a}/pile-300.webp" data-width="230" data-sharp="${a}/pile.webp" alt="" loading="lazy"></span><i class="line"></i></span><span class="n">Pilot</span><span class="c num">100 people<span class="sr">, $600 a month</span></span></label>
      <label class="tube" style="--level:67%"><input type="radio" name="plan" value="Clinic" checked data-price="$2,400" data-what="Up to 900 people, three labs, results the next morning."><span class="glass" aria-hidden="true"><span class="fill"><img src="${a}/pile-300.webp" data-width="230" data-sharp="${a}/pile.webp" alt="" loading="lazy"></span><i class="line"></i></span><span class="n">Clinic</span><span class="c num">900 people<span class="sr">, $2,400 a month</span></span></label>
      <label class="tube" style="--level:94%"><input type="radio" name="plan" value="Hospital" data-price="$9,800" data-what="No limit on people or labs, results the same day."><span class="glass" aria-hidden="true"><span class="fill"><img src="${a}/pile-300.webp" data-width="230" data-sharp="${a}/pile.webp" alt="" loading="lazy"></span><i class="line"></i></span><span class="n">Hospital</span><span class="c num">No limit<span class="sr">, $9,800 a month</span></span></label>
    </fieldset>
  </section>
</main>
<footer id="contact"><span><span data-slot="brand">${o}</span>. A fictional company on a template page.</span><a href="mailto:hello@example.com">hello@example.com</a></footer>
<div class="push" id="push" aria-hidden="true"></div>
</div>`}function ee(e,n={}){let r=n,i=d(n).brand,a=t(e,`oqo`,()=>h(n)),o=()=>{let e=d(r);a.setText(`brand`,e.brand),a.setText(`cta`,e.cta),e.brand!==i&&(i=e.brand,a.$(`.word`).innerHTML=p(i,`word`),a.$(`.name`).innerHTML=p(i,`name`)),a.$(`#start`).setAttribute(`href`,e.href)};return o(),a.alive&&(x(a,d(n).media),a.on(a.$(`#start`),`click`,()=>{let e=a.$(`.tube input:checked`).value;r.onAction?.(e),a.emit(`action`,e)})),{update(e){r=e,o()},destroy:a.destroy}}var g=(e,t=0,n=1)=>Math.min(n,Math.max(t,e)),_=(e,t,n)=>g((e-t)/(n-t)),v=(e,t,n)=>e+(t-e)*n,y=e=>e*e*(3-2*e),b=(e,t)=>t?e.toFixed(t):Math.round(e).toLocaleString(`en-US`);function x(e,t){let{root:n,fx:r,$:i,$$:a}=e,o=matchMedia(`(hover: hover) and (pointer: fine)`).matches,s=matchMedia(`(max-width: 700px)`),c=matchMedia(`(max-width: 700px), (min-aspect-ratio: 5/4)`),l=i(`.hero`),u=i(`#stage`),d=i(`#scene`),f=i(`#cap`),p=i(`#go`),m=i(`#about`),h=i(`.about-track`),ee=i(`#panel`),x=i(`.inside`),S=i(`#features`),te=i(`#plane`),ne=i(`#pricing`),re=i(`#contact`),C=i(`#push`),w=!1,T=!1,E=innerHeight,D=innerWidth,O=0,ie=1,ae=1,oe=0,k=1,A=1600,j=1e3,M={x:190,y:350,w:1380,h:300},N={k:1,x:800,y:500,k2:1,x2:800},P=i(`#film`),F=P.getContext(`2d`),I=0,L=``,se=``,ce=!1;function le(){w=r&&c.matches,T=s.matches,D=n.clientWidth;let e=document.createElement(`div`);e.style.cssText=`position:fixed;visibility:hidden;height:100svh;width:0`,n.append(e),E=e.offsetHeight||innerHeight,e.remove(),O=Math.min(0,E-u.offsetHeight),u.style.setProperty(`--hero-top`,O+`px`),m.style.setProperty(`--about-top`,Math.min(0,E-m.offsetHeight)+`px`),ie=Math.max(1,l.offsetHeight-u.offsetHeight),ae=Math.max(1,x.offsetHeight-S.offsetHeight),oe=ee.offsetLeft,k=T?D/400:Math.min(D/1600,E/1e3),A=D/k,j=u.offsetHeight/k;let t=f.offsetWidth/k,a=f.offsetHeight/k;M={x:T?200-t/2:f.offsetLeft/k,y:(d.offsetTop+f.offsetTop)/k,w:t,h:a},N=T?{k:.46,x:200,y:M.y+a/2,k2:.46,x2:200}:{k:1,x:A/2,y:M.y+a/2,k2:t/1380,x2:M.x+610*t/1380};let o=T?2:1,p=Math.round(A*o),h=Math.round(j*o);(P.width!==p||P.height!==h)&&(P.width=p,P.height=h),F.setTransform(o,0,0,o,0,0),L=``;let g=i(`.drawn`),_=i(`rect`,g),v=g.offsetWidth,y=g.offsetHeight,b=parseFloat(getComputedStyle(i(`svg`,g)).strokeWidth)/2;for(let[e,t]of Object.entries({x:b,y:b,width:v-b*2,height:y-b*2,rx:y/2-b}))_.setAttribute(e,String(t));st()}let R=[1,1.003,1.027,1.074,1.143,1.233,1.343,1.469,1.602,1.719,1.792,1.803],ue=e=>{let t=g((e-79)/2,0,R.length-1),n=Math.floor(t);return v(R[n],R[Math.min(n+1,R.length-1)],t-n)},de=e=>e<.3?v(1,79,e/.3):e<.64?v(79,101,_(e,.3,.64)):v(101,299,_(e,.64,1)),z={list:[],images:[],glow:[],loaded:0};async function et(){if(!r||e.saveData)return;let n=`${t}/${T?`film-m`:`film`}/`,i=await e.json(`${n}manifest.json`);if(!i)return;let a=await e.picture(`${t}/glow-reel.webp`).catch(()=>null);if(!a)return;z.glow=i.frames.map((e,t)=>{let n=e.g??t,r=document.createElement(`canvas`);return r.width=80,r.height=50,r.getContext(`2d`).drawImage(a,n%8*80,Math.floor(n/8)*50,80,50,0,0,80,50),r}),z.list=i.frames,z.images=Array(z.list.length);let o=new Set;for(let e of[8,4,2,1])for(let t=0;t<z.list.length;t+=e)o.add(t);let s=[...o];await Promise.all(Array.from({length:6},async()=>{for(let t=s.shift();t!==void 0;t=s.shift())try{z.images[t]=await e.picture(n+z.list[t].f),z.loaded++,L=``,Z()}catch{}}))}let tt=(e,t)=>{for(let n=e;n>=0&&n<z.list.length;n+=t)if(z.images[n])return n;return-1};function B(e,t,n){let{r,n:i}=z.list[e],a=y(_(t,79,101)),o=ue(t)/ue(i)*v(N.k,N.k2,a),s=v(N.x,N.x2,a);F.globalAlpha=n,F.drawImage(z.images[e],s+(r[0]-800)*o,N.y+(r[1]-500)*o,r[2]*o,r[3]*o)}function nt(e,t){let n=de(e),r=z.list,i=0;for(;i<r.length-2&&r[i+1].n<=n;)i++;let a=tt(i,-1),o=tt(i+1,1);if(a<0&&(a=o),o<0&&(o=a),a<0)return;let s=a===o?0:Math.round(_(n,r[a].n,r[o].n)*16)/16,c=y(_(e,.16,.44)),l=[a,o,s,c.toFixed(3),t.toFixed(1),n.toFixed(2)].join();if(l===L)return;if(L=l,F.globalAlpha=1,F.fillStyle=`#c0c2c4`,F.fillRect(0,0,A,j),c<1&&(B(a,n,1),s&&B(o,n,s)),c>0){F.imageSmoothingQuality=`high`;let e=T?j*1.6:A,t=(A-e)/2;F.globalAlpha=c,F.drawImage(z.glow[a],t,0,e,j),s&&(F.globalAlpha=c*s,F.drawImage(z.glow[o],t,0,e,j))}let u=_(n,79,101),d,f,p,m;T?(f=M.y,m=Math.min(M.h,t-20-f),p=Math.min(M.w,m),d=200-p/2):(d=t+160,p=v(A/2+460,M.x+M.w,y(u))-d,m=Math.min(M.h,p),f=M.y+(M.h-m)/2),p>2&&m>2&&(F.save(),F.globalAlpha=1,F.beginPath(),F.roundRect(d,f,p,m,Math.min(p,m)/2),F.clip(),F.fillStyle=`#c0c2c4`,F.fillRect(d,f,p,m),B(a,n,1),s&&B(o,n,s),F.restore()),F.globalAlpha=1}let V=(e,t)=>u.style.setProperty(e,t);function H(e){I=e;let t=z.loaded>6,r=_(e,.07,.62),i=r<.5?2*r*r:1-(2-2*r)**2/2,a=T?(p.offsetTop+14.5)/k:30,o=v(T?M.y-5:A-151,a,i);V(`--ax`,T?`0px`:(o-a)*k+`px`),V(`--ay`,T?(o-a)*k+`px`:`0px`),V(`--nm`,T?`1`:y(_(e,.56,.74)).toFixed(3)),V(`--tx`,T?`1`:y(_(e,.6,.78)).toFixed(3));let s=y(_(e,.62,.8)).toFixed(3);n.style.getPropertyValue(`--pl`)!==s&&n.style.setProperty(`--pl`,s),t&&e>.002&&nt(e,o);let c=e>=.998||!t&&e>.4?`landed`:e<=.003||!t?`raw`:`playing`;if(c!==se){se=c;for(let e of[`raw`,`playing`,`landed`])u.classList.toggle(e,e===c)}}let U=0,rt=()=>{e.cancelFrame(U),U=0};for(let t of[`wheel`,`touchstart`,`pointerdown`,`keydown`])e.on(window,t,rt,{passive:!0,capture:!0});function it(t,n){rt();let r=scrollY,i=performance.now(),a=o=>{let s=g((o-i)/n);scrollTo({top:v(r,t,s<.5?2*s*s:1-(-2*s+2)**2/2),behavior:`instant`}),U=s<1?e.frame(a):0};U=e.frame(a)}let W=0;function at(){if(w)return se===`landed`?Y(`about`,!0):it(e.pageTop(l)-O+ie*.95,5200);if(ce||z.loaded<7)return Y(`about`,r);ce=!0;let t=performance.now();e.cancelFrame(W);let n=r=>{let i=g((r-t)/5200);H(i),i<1&&(W=e.frame(n))};W=e.frame(n)}e.on(window,`keydown`,t=>{let r=l.getBoundingClientRect();t.key===`Escape`&&w&&r.top<0&&r.bottom>E*.5&&it(e.pageTop(n),1400)});let ot=[[0,0],[38.3,0],[121,90.5],[38.3,181],[0,181],[0,140.2],[20.3,140.2],[65.6,90.5],[20.3,40.8],[0,40.8]],G=1,K=1;function st(){let e=innerHeight+4,t=e/181;G=Math.min(t,D*1.2/121),K=121*G,C.style.width=K+`px`,C.style.height=e+`px`,C.style.top=`-2px`,C.style.clipPath=`polygon(`+ot.map(([e,n])=>`${(e*G).toFixed(1)}px ${(n*t).toFixed(1)}px`).join()+`)`}let ct=-1;function lt(e){if(e===ct)return;ct=e;let t=_(e,.26,.97),n=v(t,y(t),.6),r=D+K+8,i=n*r,a=t>0&&t<1;C.classList.toggle(`on`,a),C.style.transform=`translate3d(${i-K}px,0,0)`,ee.style.transform=i>oe&&t>0?`translate3d(${Math.min(i-oe,D)}px,0,0)`:``,S.classList.toggle(`awake`,t>0),te.style.transform=a?`translate3d(${i-r}px,0,0)`:``;let o=i-100*G,s=i-28*G,c=innerHeight;S.style.clipPath=a?`polygon(-1px 0, ${o}px 0, ${s}px ${c/2}px, ${o}px ${c}px, ${o}px 100%, -1px 100%)`:``}function ut(t){let n=t.dataset.n??`0`,r=Number(n),i=(n.split(`.`)[1]??``).length,a=performance.now(),o=n=>{let s=g((n-a)/1300);t.textContent=b(r*(1-(1-s)**3),i),s<1&&e.frame(o)};e.frame(o)}let q=r?a(`.drawn, .dose, .tubes`):[];function dt(e){if(!q.length)return;let t=q.filter(t=>{if(S.contains(t)&&e<.9)return!1;let n=t.getBoundingClientRect();return n.top<E*.86&&n.bottom>0});for(let e of t)e.classList.add(`seen`),a(`[data-n]`,e).forEach(ut);t.length&&(q=q.filter(e=>!t.includes(e)))}let en=new Map(a(`.links a`).map(e=>[e.hash.slice(1),e])),tn=i(`.mark`),J;function nn(){let e=J?en.get(J):void 0;tn.style.opacity=e?`1`:`0`,e&&(tn.style.width=e.offsetWidth+`px`,tn.style.transform=`translateX(${e.offsetLeft}px)`)}let rn={top:()=>e.pageTop(n),about:()=>e.pageTop(h),features:()=>e.pageTop(x)+(r?ae:0),pricing:()=>e.pageTop(ne),contact:()=>e.pageTop(re)};function Y(e,t){let n=rn[e];n&&(rt(),scrollTo({top:n(),behavior:t&&r?`smooth`:`instant`}))}for(let t of a(`a`))e.on(t,`click`,i=>{let a=t.getAttribute(`href`)?.match(/^#(.+)$/)?.[1];if(!a||!rn[a]||i.metaKey||i.ctrlKey||i.shiftKey)return;if(i.preventDefault(),t===p&&r)return at();e.visit(a),Y(a,!0);let o=n.querySelector(`#${a}`);o&&(o.tabIndex=-1,o.focus({preventScroll:!0}))});e.on(window,`popstate`,()=>Y(location.hash.slice(1),!1));let an=0,X=!1,Z=()=>{an||=e.frame(on)};function on(){an=0;let e=!1,t=n.getBoundingClientRect(),i=l.getBoundingClientRect(),a=h.getBoundingClientRect(),o=x.getBoundingClientRect(),s=ne.getBoundingClientRect().top;if(n.classList.toggle(`away`,t.bottom<1||t.top>E-1),w){let t=_((O-i.top)/ie,.02,.9),n=Math.abs(t-I)<.0012?t:I+(t-I)*.18;n===I&&L||H(n),e=n!==t}let c=r?g(-o.top/ae):1;r&&(lt(c),dt(c)),function(e){e!==J&&(J=e,en.forEach((t,n)=>{n===e?t.setAttribute(`aria-current`,`true`):t.removeAttribute(`aria-current`)}),nn())}(s<E*.5?`pricing`:(r?c>.62:o.top<E*.5)?`features`:a.top<E*.35?`about`:null),X!==i.bottom<E*.35&&(X=!X,n.classList.toggle(`past`,X),nn()),e&&Z()}e.on(window,`scroll`,Z,{passive:!0});let Q=i(`#tier`),$=i(`#price`),sn=i(`#what`),cn=i(`#tier2`),ln=()=>{for(let e of[Q,$])for(let t of e.getAnimations())t.cancel()},un=0;for(let t of a(`.tube input`))e.on(t,`change`,async()=>{let n=++un;if(ln(),sn.textContent=t.dataset.what??``,cn.textContent=t.value,r&&await Promise.all([Q,$].map(e=>e.animate({transform:[`none`,`translateY(-125%)`]},{duration:140,easing:`ease-in`,fill:`forwards`}).finished)).catch(()=>void 0),!(n!==un||e.signal.aborted)&&(Q.textContent=t.value,$.textContent=t.dataset.price??``,ln(),r))for(let e of[Q,$])e.animate({transform:[`translateY(125%)`,`none`]},{duration:320,easing:`cubic-bezier(.16, 1, .3, 1)`})});function dn(){le(),ct=-1,nn(),r&&!w?(e.cancelFrame(W),H(1)):w&&H(I),Z()}dn();let er=innerWidth;e.on(window,`resize`,()=>{(innerWidth!==er||o)&&(er=innerWidth,dn())}),e.fontsReady(dn),e.sharpen();let tr=i(`source`,f),nr=tr.dataset.sharp;T&&nr&&i(`img`,f).clientWidth*devicePixelRatio>380&&e.picture(nr).then(()=>{tr.srcset=nr},()=>{}),e.loaded(()=>{et(),e.frame(()=>Y(location.hash.slice(1),!1))})}var S=o();c.createRoot(document.getElementById(`root`)).render(S.jsx(s.StrictMode,{children:S.jsx(function(e){let t=s.useRef(null),n=s.useRef(null),[r]=s.useState(()=>h(e));return s.useLayoutEffect(()=>{let r=ee(t.current,e);return n.current=r,()=>{n.current=null,r.destroy()}},[]),s.useLayoutEffect(()=>{n.current?.update(e)}),S.jsx(`div`,{ref:t,suppressHydrationWarning:!0,dangerouslySetInnerHTML:{__html:r}})},{})}));