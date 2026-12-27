import{a as e,i as t,n,o as r,r as i,s as a,t as o}from"./jsx-runtime-p0B3CGWp.js";var s=a(),c=r(),l={brand:`Verde S`,cta:`Reserve the`,href:`#contact`,media:`/templates-media/turbo`},u=`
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
`;function d(e){let t=Object.fromEntries(Object.entries(e).filter(([e,t])=>e in l&&t!==void 0));return{...l,...t}}function f(e){let[t=``,...n]=e.trim().split(/\s+/);return[t,n.join(` `)]}var p=e=>Math.min(1,5/Math.max(1,...e.map(e=>e.length))).toFixed(3),m=`0 to 100 km/h in 2.6&nbsp;seconds. Do try to keep up.`.split(` `).map((e,t)=>`<span style="--i:${t}">${e}</span>`).join(` `);function h(t={}){let r=d(t),a=i(r.media),o=i(r.href),s=i(r.brand),[c,l]=f(r.brand).map(i);return`<div data-template="turbo">${n}<style>${e(`turbo`)}${u}</style>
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
    <a class="logo" href="#top" aria-label="${s}, back to top"><svg viewBox="0 0 26 20" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true"><path d="M2 4.5 13 15.5 24 4.5"/></svg></a>
    <a href="#about">About</a><a href="#features">Features</a><a href="#pricing">Pricing</a>
  </nav>
  <a class="reserve" href="#contact">Reserve</a>
</header>

<main>
  <div class="hero">
    <section class="stage" id="stage" aria-labelledby="title">
      <div class="scene" id="scene">
        <img class="s30 show" src="${a}/profile-1600.webp" data-big="${a}/profile.webp" width="3200" height="2000" alt="A green sports car seen from the side, climbing a dark rock" fetchpriority="high">
        <canvas class="film" id="film" width="1600" height="1000" aria-hidden="true"></canvas>
        <img class="s80" src="${a}/line-1600.webp" data-big="${a}/line.webp" width="3200" height="2000" alt="" loading="lazy">
        <img class="s250" src="${a}/drive-1600.webp" data-big="${a}/drive.webp" width="3200" height="2000" alt="The same car from behind, driving down an endless pale road" loading="lazy">
        <svg class="dial" id="dial" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
          <defs><filter id="turbo-blur25" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="16"/></filter><filter id="turbo-blur15" x="-300%" y="-300%" width="700%" height="700%"><feGaussianBlur stdDeviation="9"/></filter><mask id="turbo-iris" maskUnits="userSpaceOnUse" x="600" y="650" width="400" height="350"><circle cx="800.5" cy="851.5" r="106" fill="#fff" filter="url(#turbo-blur25)"/><circle cx="800" cy="794" r="34"/></mask></defs>
          <g mask="url(#turbo-iris)" fill="none" stroke="#fff"><circle class="spin" cx="800.5" cy="1268.5" r="432.5" stroke-width="60" stroke-dasharray="1.2 6.7"/><circle cx="800.5" cy="1268.5" r="474" stroke-width="3" opacity=".6"/></g>
          <circle cx="801" cy="794" r="10" fill="#fffd7f" filter="url(#turbo-blur15)"/><circle cx="801" cy="794" r="8" fill="#fffd7f"/>
          <text x="798" y="752" id="speed">174</text><text class="unit" x="800" y="940">km/h</text>
        </svg>
      </div>
      <div class="mark-word" aria-hidden="true"><svg class="word" viewBox="0 0 240 16"><use href="#turbo-word"/></svg></div>
      <div class="b1"><h1 id="title" data-slot="brand">${s}</h1><a class="pill" id="go" href="#about">Scroll down</a></div>
      <button class="pill off" id="start" type="button">Start</button>
      <div class="b3" id="b3">
        <p class="say">${m}</p>
        <div class="panel" aria-hidden="true">
          <div class="card-logo"><img src="${a}/gloss.webp" alt="" width="360" height="348" loading="lazy"><svg class="word" viewBox="0 0 240 16"><use href="#turbo-word"/></svg></div>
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
    <section class="about" id="about" aria-labelledby="about-title" style="--fit:${p(f(r.brand))}">
      <h2 class="giant" id="about-title" aria-label="About the ${s}"><span aria-hidden="true" data-slot="first">${c}</span></h2>
      <div class="streaks" aria-hidden="true"><i style="top:36%;width:24%"></i><i style="top:58.5%;width:41%"></i><i style="top:66%;width:33%"></i><i style="top:82%;width:52%"></i></div>
      <div class="cut" aria-hidden="true"><img src="${a}/cutout-1100.webp" data-width="1100" data-sharp="${a}/cutout.webp" alt="" width="2200" height="760" loading="lazy"></div>
      <p class="giant over" aria-hidden="true"><span data-slot="first">${c}</span><span data-slot="second">${l}</span></p>
      <p class="about-text">The <span data-slot="brand">${s}</span> has two doors, four driven wheels and one colour. It has four instruments, because four is what you can read at 200 km/h. The money we saved on screens went into the brakes.</p>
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
          <div class="act"><a href="${o}" id="apply"><span data-slot="cta">${i(r.cta)}</span> <span class="roll"><span id="tier">Verde S</span></span></a></div>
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
<footer id="contact"><span><span data-slot="brand">${s}</span>. A fictional car for a template page.</span><a href="mailto:hello@example.com">hello@example.com</a></footer>
<div class="dawn" id="dawn" aria-hidden="true"><div class="air"></div><div class="shafts"></div>
  <svg class="lane" id="lane" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="turbo-haze" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="0" y2="1"><stop offset=".16" stop-color="#1c5c41" stop-opacity="0"/><stop offset=".36" stop-color="#1c5c41" stop-opacity=".2"/><stop offset="1" stop-color="#123f2c" stop-opacity=".5"/></linearGradient></defs><path fill="url(#turbo-haze)"/><g fill="#2f8a63" fill-opacity=".5"></g></svg>
  <div class="tail" id="tail"><img src="${a}/tail.webp" alt="" width="820" height="580" loading="lazy"></div>
  <svg class="ghost" id="ghost" viewBox="0 0 600 600"></svg></div>
</div>`}function ee(e,n={}){let r=n,i=t(e,`turbo`,()=>h(n)),a=()=>{let e=d(r),[t,n]=f(e.brand);i.setText(`brand`,e.brand),i.setText(`first`,t),i.setText(`second`,n),i.setText(`cta`,e.cta),i.$(`.logo`).setAttribute(`aria-label`,`${e.brand}, back to top`),i.$(`#about-title`).setAttribute(`aria-label`,`About the ${e.brand}`),i.$(`#about`).style.setProperty(`--fit`,p([t,n])),i.$(`#apply`).setAttribute(`href`,e.href)};return a(),i.alive&&(E(i,d(n).media),i.on(i.$(`#apply`),`click`,()=>{let e=i.$(`#road input:checked`).value;r.onAction?.(e),i.emit(`action`,e)})),{update(e){r=e,a()},destroy:i.destroy}}var g=(e,t=0,n=1)=>Math.min(n,Math.max(t,e)),_=(e,t,n)=>g((e-t)/(n-t)),v=(e,t,n)=>e+(t-e)*n,y=e=>e*e*(3-2*e),te=e=>e<.5?2*e*e:1-(-2*e+2)**2/2;function ne(e){let t=.14,n=.2,r=1/(1-t/2-n/2);return e<t?r*e*e/(2*t):e>.8?1-r*(1-e)*(1-e)/(2*n):r*(e-t/2)}var re=e=>320*(1-Math.exp(-e/6.94)),ie=.03,b=.3,ae=.37,x=.42,oe=.92,S=30,C=80,w=250;function T(e){if(e<b)return e<.25?v(S,60,y(_(e,ie,.25))):v(60,C,y(_(e,.25,b)));if(e<x)return C;let t=_(e,x,oe);return v(96,w,t**1.12)-16*(1-_(t,0,.05))}var se=.00123,ce=27e-5,le=58e-5,ue=.00117;function E(e,t){let{root:n,fx:r,$:i,$$:a}=e,o=matchMedia(`(hover: hover) and (pointer: fine)`).matches,s=matchMedia(`(max-width: 700px)`),c=i(`.hero`),l=i(`#stage`),u=i(`#scene`),d=i(`#about`),f=i(`.about-track`),p=i(`.inside`),m=i(`#features`),h=i(`#pricing`),ee=i(`#contact`),b=i(`.bar`),S=i(`#dawn`),C=matchMedia(`(max-width: 700px), (min-aspect-ratio: 1/1)`),w=!1,E=innerHeight,D=1,O=1;function de(){w=r&&C.matches,n.classList.toggle(`pin`,w);let e=document.createElement(`div`);e.style.cssText=`position:fixed;visibility:hidden;height:100svh;width:0`,n.append(e),E=e.offsetHeight||innerHeight,e.remove(),d.style.setProperty(`--about-top`,Math.min(0,E-d.offsetHeight)+`px`),D=Math.max(1,c.offsetHeight-l.offsetHeight),O=Math.max(1,p.offsetHeight-m.offsetHeight)}let k=i(`#film`).getContext(`2d`),et=`${t}/${s.matches?`film-m`:`film`}/`,A={at:[],images:[],crop:[],loaded:0},j=``,M=0,tt=``;async function nt(){if(!r||e.saveData)return;let t=await e.json(`${et}manifest.json`);if(!t)return;let n=t.frames;A.at=n.map(e=>e[0]),A.crop=n.map(e=>[e[2],e[3]]),A.images=Array(n.length);let i=new Set;for(let e of[12,6,3,1])for(let t=0;t<n.length;t+=e)i.add(t);let a=[...i];await Promise.all(Array.from({length:6},async()=>{for(let t=a.shift();t!==void 0;t=a.shift())try{A.images[t]=await e.picture(et+n[t][1]),A.loaded++,j=``,Q()}catch{}}))}let rt=(e,t)=>{for(let n=e;n>=0&&n<A.at.length;n+=t)if(A.images[n])return n;return-1};function it(e,t){let[n,r]=A.crop[e];k.globalAlpha=t,k.drawImage(A.images[e],n,0,r,1e3)}function at(e){let t=A.at.findIndex(t=>t>=e);t<0&&(t=A.at.length-1);let n=rt(A.at[t]===e?t:t-1,-1),r=rt(t,1);if(n<0&&(n=r),r<0&&(r=n),n<0)return;let i=A.at[n],a=A.at[r],o=n===r?0:g((e-i)/(a-i));(e<60||a-i===1)&&(o=Math.round(o)),o=Math.round(o*8)/8;let s=n+`:`+r+`:`+o+(e>152?`:`+e.toFixed(2):``);s!==j&&(j=s,it(n,1),o&&it(r,o),ot(e))}function ot(e){let t=g((e-152)/6);if(!t)return;k.fillStyle=`#e2de72`;let n=ue+(250-e)*le;for(let e=Math.ceil((.0007699999999999999-n)/se);e<40;e++){let r=n+e*se,i=1/Math.max(r,.00108),a=1/(r+ce);if(i<96)break;let o=.66*t*g((i-96)/90);k.globalAlpha=1-(1-o)**(1/12);for(let e=0;e<12;e++){let t=1-e/6,n=i*(1+.05*t),r=a*(1-.05*t),o=1+.015*t,s=.93-.015*t;k.beginPath(),k.moveTo(792-.757*n,142+n*o),k.lineTo(792-.757*r,142+r*o),k.lineTo(792-.757*r,142+r*s),k.lineTo(792-.757*n,142+n*s),k.fill()}}}function st(e){if(A.loaded<6)return e;let t=T(e);if(t<=30.5||t>=249.5||e>.25&&e<x)return e;let n=A.at.reduce((e,n)=>Math.abs(n-t)<Math.abs(e-t)?n:e),r=Math.max(0,e-.03),i=Math.min(1,e+.03);for(let e=0;e<14;e++){let e=(r+i)/2;T(e)<n?r=e:i=e}return(r+i)/2}let ct={profile:i(`.s30`),line:i(`.s80`),drive:i(`.s250`)},lt=i(`#start`),ut=i(`#go`),dt=i(`.b1`),en=i(`#b3`),tn=i(`#dial`),nn=i(`#speed`),rn=i(`#secs`),an=a(`#gears i`),on=new WeakMap;function N(e,t,n){let r=typeof n==`number`?String(+n.toFixed(3)):n,i=on.get(e);i||on.set(e,i={}),i[t]!==r&&(i[t]=r,e.style.setProperty(t,r))}let sn=(e,t)=>{e.textContent!==t&&(e.textContent=t)},cn=(e,t)=>{for(let n of e)n.classList.toggle(`on`,n.textContent===t)};function P(e){M=e;let t=A.loaded>5,n=T(e),r=``;if(t?e<=.032?r=`profile`:e>=.296&&e<=x?r=`line`:e>=.919&&(r=`drive`):r=n<48?`profile`:n<120?`line`:`drive`,t&&(r===``||j===``)&&at(n),r!==tt){tt=r;for(let[e,t]of Object.entries(ct))t.classList.toggle(`show`,e===r)}let i=1-y(_(e,.035,.11)),a=y(_(e,.27,.31))*(1-y(_(e,.415,.44999999999999996))),o=y(_(e,.45,.52));N(l,`--one`,i),N(l,`--go`,a),N(l,`--on`,o),N(l,`--say`,_(e,.47,.6)),N(l,`--bye`,y(_(e,.7,.75))),N(l,`--facts`,_(e,.77,.9)),dt.classList.toggle(`off`,i<.02),lt.classList.toggle(`off`,a<.5),en.classList.toggle(`off`,o<.01);let c=5.4*_(e,.435,oe);if(sn(rn,c.toFixed(1)),sn(nn,String(Math.round(re(c)))),N(tn,`--spin`,(-re(c)*.16).toFixed(2)+`deg`),cn(an,c>0?`D`:`P`),s.matches){let t=y(_(e,ie,.22)),n=v(innerWidth/E,1,t),r=v(-150,0,t)*n*E/1e3,i=v(E*.2+innerWidth/2-E/2,0,t);N(u,`transform`,`translate(${r.toFixed(1)}px, ${i.toFixed(1)}px) scale(${n.toFixed(4)})`)}else N(u,`transform`,`none`)}let F=0,I=0,L=()=>{e.cancelFrame(F),F=0};for(let t of[`wheel`,`touchstart`,`pointerdown`,`keydown`])e.on(window,t,L,{passive:!0,capture:!0});function R(t,n,r=te){L();let i=scrollY,a=performance.now(),o=s=>{let c=g((s-a)/n);scrollTo({top:v(i,t,r(c)),behavior:`instant`}),F=c<1?e.frame(o):0};F=e.frame(o)}function ln(t,n,r=te){if(w)return R(e.pageTop(c)+D*t,n,r);let i=M,a=performance.now();e.cancelFrame(I);let o=s=>{let c=g((s-a)/n);P(v(i,t,r(c))),c<1&&(I=e.frame(o))};I=e.frame(o)}e.on(lt,`click`,()=>ln(.97,6200,ne)),e.on(window,`keydown`,t=>{let r=c.getBoundingClientRect();t.key===`Escape`&&w&&r.top<0&&r.bottom>E*.5&&R(e.pageTop(n),1600)});function un(e){let t=y(_(e,.22,.64)),n=y(_(e,.52,.94)),r=t>.001&&n<.999;S.classList.toggle(`on`,r),m.classList.toggle(`awake`,e>=.575),N(d,`--leave`,_(e,.2,.56)**1.6),N(m,`--lit`,y(_(e,.72,.95))),r&&(rr(e),N(S,`--sx`,v(.34,1,t)*v(1,.52,n)),N(S,`--sy`,v(.03,1,t)*v(1,.05,1-(1-n)**2)),N(S,`--air`,Math.min(1,t*5)*(1-y(_(n,.8,1)))),N(S,`--shaft`,.55*y(_(t,.02,.5))*(1-y(_(t,.72,1)))+.3*y(_(n,.3,.7))*(1-y(_(n,.72,1)))),N(S,`--rs`,v(.35,1.15,t)),N(S,`--ray`,v(-3,3,t).toFixed(2)+`deg`))}let z=i(`#lane`),dn=i(`g`,z),B=i(`#tail`),V=i(`#ghost`),er=i(`.power`);r&&V.append(...[`ticks`,`marks`].map(e=>i(`.`+e,er).cloneNode(!0)));let H=1,U=1,tr=.16;function nr(){H=innerWidth,U=innerHeight;let e=er.getBoundingClientRect(),t=m.getBoundingClientRect();V.style.width=e.width+`px`,V.style.left=e.left+`px`,V.style.top=e.top-t.top+`px`,z.setAttribute(`viewBox`,`0 0 ${H} ${U}`);let n=U*tr,r=H/2,a=Math.max(H*.46,U*.42);i(`path`,z).setAttribute(`d`,[-1,1].map(e=>`M${r+e*a*.035} ${n}L${r+e*H} ${n}L${r+e*H} ${U}L${r+e*a} ${U}Z`).join(``)),i(`linearGradient`,z).setAttribute(`y2`,String(U))}function rr(e){let t=U*tr,n=U-t,r=_(e,.3,.66);N(S,`--lane`,y(_(e,.33,.46))*(1-y(_(e,.62,.74))));let i=``,a=r*5%1;for(let e=0;e<9;e++){let r=1/(.9+(e-a)*.55),o=1/(.9+(e-a+.22)*.55);if(r<0||r>1.4||o<.04)continue;let s=H/2,c=Math.max(H*.46,U*.42)*.86;i+=`<path d="M${s-c*r} ${t+n*r}L${s-c*.95*r} ${t+n*r}L${s-c*.95*o} ${t+n*o}L${s-c*o} ${t+n*o}Z"/>`}dn.innerHTML=i;let o=1/v(.98,9,r**1.9),s=B.offsetWidth,c=B.offsetHeight;B.style.transform=`translate(${(H/2-s/2).toFixed(1)}px, ${(t+n*o*.94-c).toFixed(1)}px) scale(${o.toFixed(4)})`,N(S,`--tail`,.7*y(_(e,.4,.48))*(1-y(_(e,.56,.68)))),N(S,`--ghost`,.8*y(_(e,.5,.62))*(1-y(_(e,.7,.8))))}function ir(t){let n=t.dataset.n??``,r=Number(n),i=(n.split(`.`)[1]??``).length,a=performance.now(),o=n=>{let s=g((n-a)/1700);t.textContent=(r*(1-(1-s)**3)).toFixed(i),s<1&&e.frame(o)};e.frame(o)}let W=r?a(`.power, .grip, .gearbox, .charge`,i(`#cluster`)):[];function ar(e){if(!W.length||e<.8)return;let t=W.filter(e=>{let t=e.getBoundingClientRect();return t.top<E*.82&&t.bottom>0});for(let e of t)e.classList.add(`seen`),a(`[data-n]`,e).forEach(ir);t.length&&(W=W.filter(e=>!t.includes(e)))}let or=new Map(a(`.links a:not(.logo)`).map(e=>[e.hash.slice(1),e])),G=i(`.gate`),K;function q(){let e=K?or.get(K):void 0;G.style.opacity=e?`1`:`0`,e&&(G.style.width=e.offsetWidth+`px`,G.style.transform=`translateX(${e.offsetLeft}px)`)}let sr={top:()=>e.pageTop(n),about:()=>e.pageTop(f),features:()=>e.pageTop(p)+(r?O:0),pricing:()=>e.pageTop(h),contact:()=>Math.min(e.pageTop(ee),e.pageTop(n)+n.offsetHeight-E)};function J(e,t){let n=sr[e];if(!n)return;L();let i=n();if(!t||!r)return scrollTo({top:i,behavior:`instant`});R(i,g(500+Math.abs(i-scrollY)*.22,700,2e3))}for(let t of a(`a`))e.on(t,`click`,i=>{let a=t.getAttribute(`href`)?.match(/^#(.+)$/)?.[1];if(!a||!sr[a]||i.metaKey||i.ctrlKey||i.shiftKey)return;if(i.preventDefault(),t===ut&&r)return ln(ae,3400);e.visit(a),J(a,!0);let o=n.querySelector(`#${a}`);o&&(o.tabIndex=-1,o.focus({preventScroll:!0}))});e.on(window,`popstate`,()=>J(location.hash.slice(1),!1));let cr=0,Y=scrollY,X=scrollY,lr=0,Z=!1,Q=()=>{cr||=e.frame(ur)};function ur(e){cr=0;let t=!1,i=scrollY,a=n.getBoundingClientRect(),o=c.getBoundingClientRect(),s=d.getBoundingClientRect(),l=p.getBoundingClientRect(),u=h.getBoundingClientRect().top;if(n.classList.toggle(`away`,a.bottom<=0||a.top>=E),i!==Y&&(lr=e),w&&o.bottom<=0){let e=g(-o.top/D);e!==M&&P(e)}else if(w){let n=g(-o.top/D),r=e-lr>120,i=r?st(n):n,a=Math.abs(i-M)<6e-4?i:M+(i-M)*.18;a===M&&j||P(a),t||=a!==i||!r}let f=r?g(-l.top/O):1;r&&(N(d,`--come`,1-y(_(E-s.top,E*.2,E*.98))),un(f),ar(f),i>Y&&(i-X>80&&b.classList.add(`small`),Y<X&&(X=Y)),i<Y&&((X-i>24||a.top>-40)&&b.classList.remove(`small`),Y>X&&(X=Y)),Y=i),function(e){e!==K&&(K=e,or.forEach((t,n)=>{n===e?t.setAttribute(`aria-current`,`true`):t.removeAttribute(`aria-current`)}),q())}(u<E*.5?`pricing`:(r?f>.6:l.top<E*.5)?`features`:s.top<E*.35?`about`:null),Z!==o.bottom<E*.35&&(Z=!Z,n.classList.toggle(`past`,Z),q()),t&&Q()}e.on(window,`scroll`,Q,{passive:!0});let $=i(`#tier`),dr=i(`#road`),ei=a(`#shift i`),ti=a(`#road input`),ni=0,ri=ti.findIndex(e=>e.checked),ii=0;ti.forEach((t,n)=>e.on(t,`change`,async()=>{let i=++ni,a=n-ri,o=700+Math.abs(a)*350;if(ri=n,!r)$.textContent=t.value;else{dr.style.setProperty(`--drive`,o+`ms`),dr.classList.add(`moving`),cn(ei,a>0?`D`:`R`),clearTimeout(ii),ii=e.later(()=>{dr.classList.remove(`moving`),cn(ei,`P`)},o*.86);for(let e of $.getAnimations())e.cancel();if(await $.animate({transform:[`none`,`translateY(-115%)`]},{duration:140,easing:`ease-in`,fill:`forwards`}).finished.catch(()=>void 0),!(i!==ni||e.signal.aborted)){$.textContent=t.value;for(let e of $.getAnimations())e.cancel();$.animate({transform:[`translateY(115%)`,`none`]},{duration:320,easing:`cubic-bezier(.16, 1, .3, 1)`})}}})),$.textContent=ti[ri]?.value??``;function ai(){for(let t of Object.values(ct)){let n=t.dataset.big;!n||Math.max(t.clientWidth,t.clientHeight*1.6)*devicePixelRatio<=1600||(delete t.dataset.big,e.picture(n).then(()=>{t.src=n},()=>{}))}}function oi(){de(),q(),r&&(nr(),P(M)),ai(),Q()}oi();let si=innerWidth;e.on(window,`resize`,()=>{(innerWidth!==si||o)&&(si=innerWidth,oi())}),e.fontsReady(oi),e.sharpen(),e.loaded(()=>{nt(),e.frame(()=>J(location.hash.slice(1),!1))})}var D=o();c.createRoot(document.getElementById(`root`)).render(D.jsx(s.StrictMode,{children:D.jsx(function(e){let t=s.useRef(null),n=s.useRef(null),[r]=s.useState(()=>h(e));return s.useLayoutEffect(()=>{let r=ee(t.current,e);return n.current=r,()=>{n.current=null,r.destroy()}},[]),s.useLayoutEffect(()=>{n.current?.update(e)}),D.jsx(`div`,{ref:t,suppressHydrationWarning:!0,dangerouslySetInnerHTML:{__html:r}})},{})}));