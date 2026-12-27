import{a as e,i as t,n,o as r,r as i,s as a,t as o}from"./jsx-runtime-p0B3CGWp.js";var s=a(),c=r(),l={brand:`Smart/Sphere`,cta:`Apply as a`,href:`#pricing`,media:`/templates-media/sphere`},u=`

@keyframes sphere-breathe { 50% { scale: 1.05; opacity: .5; } }
@keyframes sphere-disc-in { from { transform: translate(-14%, -10%) scale(.86); } }
@keyframes sphere-rise-in { from { opacity: 0; transform: translateY(.5em); } }
@keyframes sphere-limit-in { from { opacity: 0; transform: translateY(20px); } }
[data-template="sphere"] {
  & {
    --paper: #e2e3dc;
    --teal: #005957;
    --deep: #003533;
    --night: #071a19;
    --mint: #bad4ca;
    --halo: #53bdb8;
    --ease-out: cubic-bezier(.16, 1, .3, 1);
    --ease-in-out: cubic-bezier(.65, 0, .35, 1);
    --u: calc(100cqw / 1600);
    --gutter: clamp(20px, 6.25vw, 100px);
  }
  * { box-sizing: border-box; margin: 0; }
  & {
    background: var(--paper);
    color: var(--teal);
    font-family: "Neue Haas Grotesk Display Pro", "Neue Haas Grotesk Display", "Helvetica Neue", Helvetica, Arial, sans-serif;
    font-weight: 500;
    letter-spacing: -0.02em;
    line-height: 1;
    overflow-x: clip;
  }
  a { color: inherit; }
  .num { font-variant-numeric: tabular-nums; }

  /* ---------- Navigation: one glass pill, fixed, the current section lit ---------- */
  .nav {
    position: fixed; z-index: 20; top: 18px; left: 50%; translate: -50% 0;
    display: flex; gap: 4px; padding: 6px;
    border-radius: 999px;
    background: rgb(7 26 25 / .32);
    -webkit-backdrop-filter: blur(18px) saturate(1.2); backdrop-filter: blur(18px) saturate(1.2);
    box-shadow: inset 0 0 0 1px rgb(186 212 202 / .18), 0 12px 40px -18px rgb(0 0 0 / .5);
  }
  .nav a {
    display: block; padding: 12px 20px; border-radius: 999px;
    color: var(--mint); text-decoration: none; font-size: 16px; letter-spacing: -.01em;
    transition: background-color .3s, color .3s;
  }
  .nav .pill { display: none; }
  .nav a:hover { background: rgb(186 212 202 / .1); }
  .nav a[aria-current="true"] { background: var(--mint); color: var(--night); }
  .nav a:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }

  /* ---------- Hero: the Figma artboard, 1600 x 1000, scaled with the width ---------- */
  .hero { container-type: inline-size; }
  .stage { position: relative; width: 100cqw; aspect-ratio: 1600 / 1000; overflow: hidden; background: var(--paper); isolation: isolate; }
  .abs { position: absolute; }
  .disc {
    left: calc(-2037 * var(--u)); top: calc(-1033 * var(--u));
    width: calc(3066 * var(--u)); height: calc(3066 * var(--u));
    border-radius: 50%; background: var(--teal);
  }
  /* The pictures and the film are the middle of the artboard, 880 of its 1600 units: the rest of the render is empty. */
  .sphere { left: calc(360 * var(--u)); top: 0; width: calc(880 * var(--u)); height: calc(1000 * var(--u)); pointer-events: none; }
  .sphere.closed { transition: opacity .9s var(--ease-in-out), transform 1.4s var(--ease-out), filter 1.2s var(--ease-out); }
  .sphere.open {
    opacity: 0; transform: scale(.94); filter: brightness(1.6) saturate(.8);
    transition: opacity 1.1s var(--ease-in-out) .15s, transform 1.6s var(--ease-out) .1s, filter 1.8s var(--ease-out) .2s;
  }
  .sphere.film { opacity: 0; transition: opacity .35s linear; }
  .stage.is-playing .sphere.film { opacity: 1; }
  .stage.is-playing .sphere.closed { opacity: 0; transition-duration: .2s; }
  .stage.is-playing .sphere.open { opacity: 0 !important; transition: none; }
  .stage.is-playing .glow { opacity: 0; }
  .glow {
    left: 50%; top: 52%; width: calc(520 * var(--u)); height: calc(520 * var(--u));
    translate: -50% -50%; border-radius: 50%;
    background: radial-gradient(closest-side, rgb(214 255 250 / .55), rgb(83 189 184 / .18) 55%, transparent 75%);
    opacity: 0; scale: .6; pointer-events: none; mix-blend-mode: screen;
    transition: opacity 1.2s var(--ease-out) .25s, scale 1.6s var(--ease-out) .25s;
  }
  .ink-mint { color: var(--mint); }
  .ink-teal { color: var(--teal); }
  .top { left: calc(100 * var(--u)); top: calc(80 * var(--u)); width: calc(1400 * var(--u)); display: flex; justify-content: space-between; font-size: calc(60 * var(--u)); }
  .top { font-weight: 500; }
  .top a { text-decoration: none; }
  .top a:empty { display: none; }
  .count { left: calc(100 * var(--u)); top: calc(230 * var(--u)); }
  .count strong {
    display: block; font-weight: 500; font-size: calc(200 * var(--u)); line-height: .72;
    background: linear-gradient(98deg, #fff 8%, rgb(186 212 202 / .3) 92%);
    -webkit-background-clip: text; background-clip: text; color: transparent;
  }
  .count span { display: block; margin: calc(19 * var(--u)) 0 0 calc(34 * var(--u)); font-size: calc(20 * var(--u)); }
  .about-line { left: calc(100 * var(--u)); top: calc(748 * var(--u)); width: calc(477 * var(--u)); }
  .about-line svg { width: calc(70 * var(--u)); height: calc(56 * var(--u)); display: block; }
  .about-line p { margin-top: calc(29 * var(--u)); font-size: calc(34 * var(--u)); }
  .limit { left: calc(1292 * var(--u)); top: calc(761 * var(--u)); width: calc(178 * var(--u)); font-size: calc(20 * var(--u)); }
  .limit strong { display: block; font-weight: 500; font-size: calc(100 * var(--u)); line-height: .72; margin: calc(15 * var(--u)) 0 calc(13 * var(--u)); }
  .glass {
    background: rgb(255 255 255 / .02);
    -webkit-backdrop-filter: blur(calc(25 * var(--u))); backdrop-filter: blur(calc(25 * var(--u)));
    box-shadow: inset 0 0 0 1px rgb(186 212 202 / .14), 0 calc(4 * var(--u)) calc(30 * var(--u)) rgb(0 0 0 / .18);
  }
  .opener {
    left: calc(642 * var(--u)); top: calc(342 * var(--u));
    width: calc(316 * var(--u)); height: calc(316 * var(--u));
    border: 0; padding: 0; background: none; cursor: pointer; border-radius: 50%;
    font: inherit; color: var(--mint);
    transition: opacity .5s var(--ease-out), scale .7s var(--ease-out);
  }
  .opener .halo { position: absolute; border-radius: 50%; border: 1px solid var(--halo); inset: calc(45 * var(--u)); transition: inset .6s var(--ease-out), opacity .6s; }
  .opener .halo.outer { inset: 0; opacity: .3; animation: sphere-breathe 4.8s var(--ease-in-out) infinite; }
  .opener .core { position: absolute; inset: calc(70 * var(--u)); border-radius: 50%; display: grid; place-items: center; font-size: calc(50 * var(--u)); transition: scale .6s var(--ease-out); }
  .opener:hover .halo:not(.outer) { inset: calc(34 * var(--u)); }
  .opener:hover .core { scale: 1.06; }
  .opener:focus-visible { outline: calc(3 * var(--u)) solid #fff; outline-offset: calc(8 * var(--u)); }
  .join {
    left: calc(550 * var(--u)); top: calc(773 * var(--u));
    width: calc(500 * var(--u)); height: calc(120 * var(--u));
    border-radius: calc(100 * var(--u));
    display: grid; place-items: center;
    color: var(--mint); text-decoration: none; font-size: calc(60 * var(--u));
    opacity: 0; translate: 0 calc(30 * var(--u)); visibility: hidden;
    transition: opacity .8s var(--ease-out) .55s, translate 1s var(--ease-out) .55s, visibility 0s linear 1.4s, background-color .3s;
  }
  .join:hover { background-color: rgb(255 255 255 / .07); }
  .join:focus-visible { outline: calc(3 * var(--u)) solid #fff; outline-offset: calc(6 * var(--u)); }
  .stage.is-open .sphere.closed { opacity: 0; transform: scale(1.06); filter: brightness(1.3); }
  .stage.is-open .sphere.open { opacity: 1; transform: none; filter: none; }
  .stage.is-open .glow { opacity: 1; scale: 1; }
  .stage.is-open .opener { opacity: 0; scale: .7; pointer-events: none; }
  .stage.is-open .join { opacity: 1; translate: 0 0; visibility: visible; transition: opacity .8s var(--ease-out) .55s, translate 1s var(--ease-out) .55s, visibility 0s, background-color .3s; }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }

  /* ---------- About: poster page (type only), huge word cut by the edge ---------- */
  .poster {
    position: relative; min-height: 100svh; overflow: hidden;
    padding: clamp(28px, 3vw, 44px) var(--gutter) 0;
    background: var(--paper); color: var(--teal);
    display: grid; grid-template-rows: auto 1fr auto auto;
  }
  .edge { display: grid; grid-template-columns: 1fr auto 1fr; gap: 24px; font-size: 15px; letter-spacing: -.005em; line-height: 1.3; }
  .edge > :nth-child(2) { text-align: center; }
  .edge > :last-child { text-align: right; }
  .edge small { display: block; color: rgb(0 89 87 / .86); font-size: 15px; }
  .manifesto { align-self: center; justify-self: center; max-width: 34em; text-align: center; padding: 72px 0 48px; }
  .manifesto h2 { font-size: 13px; letter-spacing: .14em; text-transform: uppercase; font-weight: 600; margin-bottom: 22px; }
  .manifesto p { font-size: clamp(19px, 1.6vw, 24px); line-height: 1.35; letter-spacing: -.012em; }
  .poster .stat { justify-self: end; text-align: right; font-size: 15px; line-height: 1.3; margin-bottom: 28px; }
  .poster .stat strong { display: block; font-weight: 600; font-size: clamp(56px, 6vw, 96px); letter-spacing: -.045em; line-height: .9; margin: 4px 0; color: var(--night); }
  .word {
    font-weight: 700; text-transform: uppercase; color: var(--night);
    font-size: clamp(120px, 27.5vw, 520px); line-height: .74; letter-spacing: -.055em;
    margin: 0 calc(var(--gutter) * -0.35) -0.06em; white-space: nowrap;
  }
  .word span { color: var(--teal); }

  /* ---------- Features: aura cards, lit from inside, over the defocused sphere ---------- */
  .features {
    position: relative; overflow: hidden; isolation: isolate;
    padding: clamp(96px, 10vw, 150px) var(--gutter);
    background: var(--deep); color: #fff;
  }
  .features .backdrop {
    position: absolute; inset: -6%; z-index: -2;
    background: var(--deep) center 40% / 115% auto no-repeat;
    filter: blur(38px) saturate(1.25); opacity: .9;
  }
  .features::after { content: ""; position: absolute; inset: 0; z-index: -1; background: linear-gradient(180deg, rgb(0 53 51 / .25), rgb(0 53 51 / .55)); }
  .features header { display: flex; justify-content: space-between; align-items: end; gap: 32px; max-width: 1120px; margin: 0 auto 44px; }
  .features h2 { font-size: clamp(40px, 5.2vw, 84px); line-height: .9; letter-spacing: -.045em; font-weight: 500; color: var(--mint); max-width: 9ch; }
  .features header p { max-width: 24em; font-size: 18px; line-height: 1.4; color: rgb(255 255 255 / .78); letter-spacing: -.01em; }
  .cards { max-width: 1120px; margin: 0 auto; display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; }
  .aura {
    position: relative; overflow: hidden; isolation: isolate;
    border-radius: 46px; padding: 30px 32px; min-height: 236px; color: #fff;
    box-shadow: inset 0 1px 0 rgb(255 255 255 / .28), inset 0 0 30px rgb(0 0 0 / .18), 0 30px 60px -30px rgb(0 0 0 / .55);
  }
  .aura::before { content: ""; position: absolute; inset: -20px; z-index: -1; filter: blur(18px); }
  .aura .lbl { font-size: 20px; font-weight: 400; letter-spacing: -.005em; }
  .aura .lbl small { display: block; margin-top: 8px; font-size: 16px; line-height: 1.35; color: rgb(255 255 255 / .72); max-width: 19em; }
  .aura .val { position: absolute; left: 32px; bottom: 28px; font-size: 52px; font-weight: 400; letter-spacing: -.035em; line-height: 1; }
  .aura .val small { font-size: 22px; margin-left: 8px; letter-spacing: 0; }
  .aura.wide { grid-column: span 2; }
  .a-pool::before { background: radial-gradient(ellipse 46% 52% at 70% 58%, #021b1a 0%, #04403e 38%, transparent 76%), linear-gradient(160deg, #1d7d78, #005957); }
  .a-glass::before { background: radial-gradient(ellipse 40% 44% at 56% 46%, #e9fffb 0%, #9ad9cf 32%, transparent 76%), linear-gradient(160deg, #5bb7ae, #2f8c86); }
  .a-moss::before { background: radial-gradient(ellipse 42% 46% at 40% 56%, #0b2a1f 0%, #1d4d3b 40%, transparent 78%), linear-gradient(160deg, #5f8f74, #3f6f58); }
  .a-ice::before { background: radial-gradient(ellipse 36% 40% at 62% 40%, #ffffff 0%, #d6ece6 40%, transparent 80%), linear-gradient(160deg, #bad4ca, #8fb8ad); }
  .a-ice, .a-glass { color: var(--night); }
  .a-ice .lbl small, .a-glass .lbl small { color: rgb(7 26 25 / .7); }
  .a-dusk::before { background: radial-gradient(ellipse 50% 50% at 30% 40%, #071a19 0%, #0b2e2c 45%, transparent 80%), linear-gradient(160deg, #2a4f63, #13303a); }
  .ringgauge { position: absolute; right: 32px; top: 30px; width: 150px; height: 150px; display: grid; place-items: center; }
  .ringgauge svg { position: absolute; inset: 0; width: 100%; height: 100%; rotate: -90deg; }
  .ringgauge b { font-size: 40px; font-weight: 500; letter-spacing: -.03em; color: rgb(255 255 255 / .9); }
  /* The gauge owns the right side of the card; the text never runs under it. */
  .aura.wide .lbl { padding-right: 190px; }

  /* ---------- Pricing: aura rows on the night ground, the chosen one lifted, a white pill ---------- */
  .pricing { padding: clamp(96px, 10vw, 150px) var(--gutter) clamp(72px, 8vw, 120px); background: var(--night); color: #a7b8b3; }
  .pricing .head { max-width: 1000px; margin: 0 auto 40px; display: flex; justify-content: space-between; align-items: end; gap: 24px; }
  .pricing h2 { font-size: clamp(40px, 5.2vw, 84px); line-height: .9; letter-spacing: -.045em; font-weight: 500; color: #fff; }
  .pricing .head p { font-size: 17px; line-height: 1.4; max-width: 22em; }
  .rows { max-width: 1000px; margin: 0 auto; display: grid; gap: 10px; }
  .row {
    display: grid; grid-template-columns: 70px 1fr 160px 170px; align-items: center; gap: 18px;
    min-height: 118px; padding: 0 28px; border-radius: 999px;
    background: #0e2422; color: #a7b8b3; font-size: 17px; cursor: pointer;
    transition: background-color .35s, transform .35s var(--ease-out), box-shadow .35s;
  }
  .row:hover { background: #132d2b; }
  .row:focus-visible { outline: 2px solid var(--mint); outline-offset: 3px; }
  .row.on { background: #1f4643; color: #fff; transform: translateY(-4px); box-shadow: 0 24px 50px -24px rgb(0 0 0 / .7), inset 0 1px 0 rgb(186 212 202 / .2); }
  .tok { display: flex; }
  .tok i { width: 44px; height: 44px; border-radius: 50%; display: block; border: 3px solid #0e2422; margin-right: -14px; }
  .row.on .tok i { border-color: #1f4643; }
  .tok .t1 { background: radial-gradient(circle at 35% 30%, #d9fff8, #53bdb8 60%, #005957); }
  .tok .t2 { background: radial-gradient(circle at 35% 30%, #bad4ca, #2f8c86 65%, #003533); }
  .tok .t3 { background: radial-gradient(circle at 35% 30%, #fff, #bad4ca 55%, #5f8f74); }
  .row .name { color: #fff; font-size: 22px; letter-spacing: -.015em; }
  .row .name small { display: block; color: #8fa6a0; font-size: 15px; margin-top: 5px; letter-spacing: -.005em; line-height: 1.3; }
  .row.on .name small { color: #c4d6d1; }
  .row .price { text-align: right; line-height: 1.2; }
  .row .price b { display: block; color: #fff; font-size: 28px; font-weight: 500; letter-spacing: -.03em; }
  .row .price small { font-size: 14px; }
  .row .pick {
    justify-self: end; padding: 14px 22px; border-radius: 999px; font-size: 16px;
    background: rgb(186 212 202 / .1); color: var(--mint);
    transition: background-color .3s, color .3s;
  }
  .row.on .pick { background: var(--mint); color: var(--night); }
  .cta { max-width: 1000px; margin: 40px auto 0; display: flex; align-items: center; justify-content: space-between; gap: 24px; flex-wrap: wrap; }
  .cta a {
    display: inline-block; padding: 26px 46px; border-radius: 999px; background: #fff; color: var(--night);
    font-size: 24px; text-decoration: none; letter-spacing: -.02em;
    box-shadow: 0 20px 50px -20px rgb(186 212 202 / .55);
    transition: transform .3s var(--ease-out), box-shadow .3s;
  }
  .cta a:hover { transform: translateY(-2px); box-shadow: 0 26px 60px -20px rgb(186 212 202 / .7); }
  .cta a:focus-visible { outline: 2px solid var(--mint); outline-offset: 4px; }
  .cta p { font-size: 14px; color: #7f9690; }
  footer { background: var(--night); color: #6f8a84; padding: 28px var(--gutter) 36px; display: flex; justify-content: space-between; gap: 16px; font-size: 14px; border-top: 1px solid rgb(186 212 202 / .08); }

  @media (max-width: 860px) {
    .cards { grid-template-columns: 1fr; }
    .aura.wide { grid-column: auto; }
    .ringgauge { width: 88px; height: 88px; top: auto; bottom: 26px; right: 26px; }
    .ringgauge b { font-size: 24px; }
    .aura.wide .lbl { padding-right: 0; }
    .aura.wide { min-height: 260px; }
    .row { grid-template-columns: 1fr auto; border-radius: 36px; padding: 22px 24px; gap: 14px; }
    .row .tok { display: none; }
    .row .pick { grid-column: 1 / -1; justify-self: stretch; text-align: center; }
    .features header, .pricing .head { flex-direction: column; align-items: start; }
    .edge { grid-template-columns: 1fr 1fr; } .edge > :nth-child(2) { display: none; }
    .nav a { padding: 10px 14px; font-size: 15px; }
  }
  @media (max-width: 480px) {
    .aura.wide .val small { display: block; margin: 8px 0 0 2px; }
    .ringgauge { width: 80px; height: 80px; }
  }
  /* ---------- Hero on a phone: recomposed in portrait, not the desktop board shrunk ---------- */
  @media (max-width: 700px) {
    .nav { top: auto; bottom: max(14px, env(safe-area-inset-bottom)); background: rgb(7 26 25 / .82); transition: opacity .4s, translate .5s var(--ease-out); }
    &:not(.past-hero) .nav { opacity: 0; translate: -50% 24px; pointer-events: none; }
    /* The disc covers the top right on a phone, so the wordmark's second half is mint too. */
    .top a.ink-teal { color: var(--mint); }
    /* The join pill sits across the disc's edge here: solid mint so it reads on teal and on paper. */
    .stage .join.glass { background: var(--mint); color: var(--night); -webkit-backdrop-filter: none; backdrop-filter: none; box-shadow: 0 14px 34px -14px rgb(0 0 0 / .45); }
    .stage { aspect-ratio: auto; height: 214vw; }
    /* The disc, as on desktop: teal from the top left, its edge curving down to the right. */
    .disc { left: -145vw; top: -70vw; width: 250vw; height: 250vw; }
    /* The sphere: the 1600 x 1000 render, cropped around the object and centred. */
    .sphere { left: 3.25vw; top: 44vw; width: 93.5vw; height: 106.25vw; }
    .glow { left: 50vw; top: 95vw; width: 60vw; height: 60vw; }
    .top { left: 6vw; top: 8vw; width: 88vw; font-size: 7.6vw; }
    .count { left: 6vw; top: 24vw; }
    .count strong { font-size: 19vw; }
    .count span { margin: 2.6vw 0 0 2.4vw; font-size: 3.4vw; }
    .opener { left: 27vw; top: 72vw; width: 46vw; height: 46vw; }
    .opener .halo { inset: 6.5vw; }
    .opener:hover .halo:not(.outer) { inset: 5vw; }
    .opener .core { inset: 10.2vw; font-size: 6.6vw; }
    .opener:focus-visible { outline-width: 3px; outline-offset: 6px; }
    .join { left: 12vw; top: 148vw; width: 76vw; height: 17vw; border-radius: 999px; font-size: 7vw; translate: 0 4vw; }
    .join:focus-visible { outline-width: 3px; outline-offset: 4px; }
    .about-line { left: 6vw; top: 184vw; width: 52vw; color: var(--teal); }
    .about-line svg { width: 10vw; height: 8vw; }
    .about-line p { margin-top: 3vw; font-size: 4.6vw; line-height: 1.05; }
    .limit { left: auto; right: 6vw; top: 182vw; width: auto; text-align: right; font-size: 3.4vw; }
    .limit strong { font-size: 15vw; margin: 1.6vw 0 1.2vw; }
    .glass { -webkit-backdrop-filter: blur(14px); backdrop-filter: blur(14px); box-shadow: inset 0 0 0 1px rgb(186 212 202 / .18), 0 6px 24px rgb(0 0 0 / .22); }
    footer { flex-direction: column; padding-bottom: 96px; }
    .pricing { padding-bottom: 110px; }
  }
  /* ==================================================================
     Motion. Everything below applies only under .fx on the root, set
     when the visitor has not asked for reduced motion.
     Without it the page is the still layout above, complete and usable.
     ================================================================== */
  .glide { display: none; }
  main [tabindex="-1"]:focus { outline: none; }

  /* Hero: the stage pins and the scroll plays the film (script: hero). */
  &.fx .stage { --a: 0; --fp: 0; --mx: 0; --my: 0; }
  &.fx.pin .hero::after { content: ""; display: block; height: 190svh; }
  &.fx.pin .stage { position: sticky; top: var(--hero-top, 0px); min-height: 100svh; }
  &.fx .sphere { translate: calc(var(--mx) * -9 * var(--u)) calc(var(--my) * -7 * var(--u)); }
  /* Stills and film swap in place, so scrubbing either way never dips to the ground colour. */
  &.fx .sphere.closed, &.fx .stage.is-open .sphere.closed { transform: none; filter: none; transition: opacity .16s linear .1s; }
  &.fx .sphere.open { transform: none; filter: none; transition: opacity .16s linear .1s; }
  &.fx .stage.is-open .sphere.open { transition: opacity .16s linear; }
  &.fx .sphere.film { transition: opacity .16s linear .12s; }
  &.fx .stage.is-playing .sphere.film { transition: opacity .1s linear; }
  &.fx .stage.is-playing .sphere.closed { transition: opacity .1s linear .1s; }
  &.fx .stage.is-playing .sphere.open { opacity: 0 !important; transition: opacity .1s linear .1s; }
  &.fx .stage.no-film .sphere { transition: opacity .7s var(--ease-in-out); }
  &.fx .glow { translate: calc(-50% + var(--mx) * 22 * var(--u)) calc(-50% + var(--my) * 18 * var(--u)); }
  &.fx .stage.is-playing .glow { opacity: calc(var(--fp) * .55); scale: calc(.6 + var(--fp) * .35); transition: none; }
  &.fx .stage.is-open .glow { transition: opacity .6s var(--ease-out), scale .9s var(--ease-out); }
  &.fx .stage.is-playing .opener { opacity: 0; scale: .8; pointer-events: none; }
  &.fx .stage.is-open .join { transition: opacity .6s var(--ease-out) .05s, translate .8s var(--ease-out) .05s, visibility 0s, background-color .3s; }
  &.fx .stage:not(.is-open) .join { transition: opacity .25s, translate .4s var(--ease-out), visibility 0s linear .4s; }
  /* The words step aside while the sphere opens and are back on the artboard's marks when it is open. */
  &.fx .top { opacity: calc(1 - var(--a) * .55); translate: 0 calc(var(--a) * -26 * var(--u)); }
  &.fx .count { opacity: calc(1 - var(--a) * .8);  translate: calc(var(--a) * -90 * var(--u)) calc(var(--a) * -40 * var(--u)); }
  &.fx .about-line { opacity: calc(1 - var(--a) * .8);  translate: calc(var(--a) * -60 * var(--u)) calc(var(--a) * 56 * var(--u)); }
  &.fx .limit { opacity: calc(1 - var(--a) * .8);  translate: calc(var(--a) * 46 * var(--u)) calc(var(--a) * 80 * var(--u)); }
  /* Arrival, once. */
  &.fx .disc { animation: sphere-disc-in 1.3s var(--ease-out) both; }
  &.fx .top a, &.fx .count strong, &.fx .count span, &.fx .about-line svg, &.fx .about-line p, &.fx .limit { animation: sphere-rise-in .9s var(--ease-out) both; }
  &.fx .top a + a { animation-delay: .08s; } &.fx .count strong { animation-delay: .16s; } &.fx .count span { animation-delay: .24s; }
  &.fx .about-line svg { animation-delay: .3s; } &.fx .about-line p { animation-delay: .36s; } &.fx .limit { animation-delay: .42s; }
  &.fx .limit { animation-name: sphere-limit-in; }

  /* About: the paragraph is lit by reading, the word arrives from the edge, the page then holds still. */
  &.fx .about-track::after { content: ""; display: block; height: 145svh; }
  &.fx .poster { position: sticky; top: var(--about-top, 0px); }
  &.fx .manifesto .w { opacity: .2; transition: opacity .3s linear; }
  &.fx .manifesto .w.lit { opacity: 1; }
  &.fx .word { transform: translateX(calc(var(--word, 0) * 62%)); will-change: transform; }

  /* Going inside: Features sits over the held About page and opens through a growing circle. */
  &.fx .inside { position: relative; z-index: 1; margin-top: -245svh; }
  &.fx .inside::after { content: ""; display: block; height: 145svh; }
  &.fx .features { position: sticky; top: 0; min-height: 100svh; clip-path: circle(0px at 50% 50svh); }
  &.fx .features.is-in { clip-path: none; }
  &.fx .features .backdrop { inset: -14%; will-change: transform; transform: translateY(var(--drift, 0px)) scale(var(--dive, 1)); }
  &.fx .pricing, &.fx footer { position: relative; z-index: 1; }

  /* Features: cards come up in a short stagger, and the light inside each one moves. */
  &.fx .aura { opacity: 0; transform: translateY(44px) scale(.975); transition: opacity .6s var(--ease-out) var(--d, 0s), transform .9s var(--ease-out) var(--d, 0s); }
  &.fx .aura.in { opacity: 1; transform: none; }
  &.fx .aura::before { inset: -26%; translate: calc(var(--lx, 0) * 15%) calc(var(--ly, 0) * 15%); transition: translate .7s var(--ease-out); }
  &.fx .ringgauge circle + circle { stroke-dashoffset: 330; transition: stroke-dashoffset 1.5s var(--ease-in-out) .3s; }
  &.fx .aura.in .ringgauge circle + circle { stroke-dashoffset: 0; }

  /* Pricing: one highlight travels between the rows. */
  &.fx .rows { position: relative; isolation: isolate; }
  &.fx .glide {
    display: block; position: absolute; z-index: 0; left: -5px; right: -5px; top: -5px; height: calc(var(--gh, 118px) + 10px);
    border-radius: 999px; background: #1f4643; pointer-events: none;
    box-shadow: 0 24px 50px -24px rgb(0 0 0 / .7), inset 0 1px 0 rgb(186 212 202 / .2);
    transform: translateY(var(--gy, 0px));
  }
  &.fx .rows.ready .glide { transition: transform .55s var(--ease-out), height .55s var(--ease-out); }
  &.fx .row { transition: color .35s, background-color .35s; }
  &.fx .row.on { background: #0e2422; transform: none; box-shadow: none; }
  &.fx .row > * { position: relative; z-index: 1; }
  &.fx .tok i { transition: translate .55s var(--ease-out), border-color .35s; }
  &.fx .row:not(.on) .tok i:nth-child(2) { translate: -16px 0; }
  &.fx .row:not(.on) .tok i:nth-child(3) { translate: -32px 0; }
  &.fx .cta a { translate: var(--px, 0px) var(--py, 0px); transition: translate .45s var(--ease-out), transform .3s var(--ease-out), box-shadow .3s; }
  &.fx #tier { display: inline-block; }
  &.fx .roll { display: inline-block; overflow: hidden; vertical-align: bottom; padding-block: .14em; margin-block: -.14em; }

  /* Navigation: the mint pill travels; the bar steps back while you read down. */
  &.fx .nav a { position: relative; z-index: 1; transition: color .3s, background-color .3s; }
  &.fx .nav a[aria-current="true"] { background: none; }
  &.fx .nav .pill {
    display: block; position: absolute; z-index: 0; left: 0; top: 6px; bottom: 6px; width: var(--pw, 80px); border-radius: 999px; background: var(--mint);
    transform: translateX(var(--pxl, 0px)); opacity: 0; transition: transform .5s var(--ease-out), width .5s var(--ease-out), opacity .3s;
  }
  &.fx .nav.has-pill .pill { opacity: 1; }
  @media (hover: hover) and (min-width: 701px) {
    &.fx .nav { transform-origin: 50% 0; transition: scale .45s var(--ease-out); }
    &.fx .nav.small:not(:hover, :focus-within) { scale: .84; }
  }

  @media (min-width: 701px) {
    /* The stage can be taller than the artboard here: the object keeps the artboard's box. */
    &.fx.pin .glow { top: calc(520 * var(--u)); }
  }
  @media (max-width: 860px) { &.fx .glide { border-radius: 40px; }
  }
  @media (max-width: 700px) {
    &.fx.pin .hero::after { height: 150svh; }
    &.fx .count { translate: calc(var(--a) * -8vw) calc(var(--a) * -4vw); }
    &.fx .about-line { translate: calc(var(--a) * -5vw) calc(var(--a) * 5vw); }
    &.fx .limit { translate: calc(var(--a) * 5vw) calc(var(--a) * 5vw); }
  }
  /* The heading waits until the circle has passed it, so it is never cut by the edge. */
  &.fx .features header { opacity: 0; transform: translateY(24px); transition: opacity .5s var(--ease-out), transform .8s var(--ease-out); }
  &.fx .features.lit header { opacity: 1; transform: none; }
  /* On the paper ground the glass needs more ink for its labels to read. */
  &.fx .nav { transition: background-color .4s, scale .45s var(--ease-out); }
  &.fx .nav.on-light { background: rgb(7 26 25 / .8); }
  @media (min-width: 861px) and (max-width: 1180px) { &.fx .aura:not(.wide) .val { font-size: 38px; }
  }
  @media (max-width: 700px) {
    &.fx .nav { transition: opacity .4s, translate .5s var(--ease-out); }
    /* One screen of the sphere behind the opening circle, not one stretched over the whole tall section. */
    &.fx .features .backdrop { inset: -12svh -30% auto; height: 124svh; background-size: auto 96%; background-position: center; }
  }

  /* The page has left the screen: its fixed part leaves with it. */
  &.away .nav { visibility: hidden; }

  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after { transition-duration: .01ms !important; transition-delay: 0s !important; animation: none !important; }
  }
}
`;function d(e){let t=Object.fromEntries(Object.entries(e).filter(([e,t])=>e in l&&t!==void 0));return{...l,...t}}function f(e){let[t=``,...n]=e.trim().split(/\s*\/\s*|\s+/);return n.length?[`${t}/`,`/${n.join(` `)}`]:[t,``]}var p=`Technology moves faster than the thinking around it. {brand} is a small, closed room for people who want to slow down and ask what the things we build are for: engineers, designers, researchers and writers who argue in good faith, read before they reply and leave with better questions.`.split(` `),m=(e,t,n,r)=>`<img src="${e}/${t}" data-width="880" data-sharp="${e}/${n}" alt="" width="880" height="1000" ${r}>`;function h(t={}){let r=d(t),a=i(r.media),o=i(r.brand),s=i(r.cta),[c,l]=f(r.brand).map(i);return`<div data-template="sphere">${n}<style>${e(`sphere`)}${u}</style>
<nav class="nav" aria-label="Sections">
  <span class="pill" aria-hidden="true"></span>
  <a href="#about">About</a>
  <a href="#features">Features</a>
  <a href="#pricing">Pricing</a>
</nav>

<main>
  <div class="hero">
    <section class="stage" id="stage" aria-labelledby="title">
      <div class="abs disc" aria-hidden="true"></div>
      ${m(a,`closed-880.webp`,`closed.webp`,`class="abs sphere closed" fetchpriority="high"`)}
      <div class="abs glow" aria-hidden="true"></div>
      ${m(a,`open-880.webp`,`open.webp`,`class="abs sphere open"`)}
      <canvas class="abs sphere film" id="film" width="880" height="1000" aria-hidden="true"></canvas>

      <h1 class="abs top" id="title" aria-label="${o}"><a class="ink-mint" href="#top" data-slot="first">${c}</a><a class="ink-teal" href="#top" data-slot="second">${l}</a></h1>
      <p class="abs count ink-mint"><strong class="num">150+</strong><span>active thinkers inside</span></p>
      <div class="abs about-line ink-mint">
        <svg viewBox="0 0 70 56" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M 63.46 7.3 L 55.64 15.0 C 57.18 17.36 58.31 20.01 58.94 22.84 L 70.0 22.84 L 70.0 33.16 L 58.94 33.16 C 56.53 43.99 46.73 52.1 35.0 52.1 C 30.13 52.1 25.6 50.71 21.79 48.3 L 13.96 56.0 L 6.54 48.7 L 14.36 41.0 C 12.82 38.64 11.69 35.99 11.06 33.16 L 0.0 33.16 L 0.0 22.84 L 11.06 22.84 C 13.47 12.01 23.27 3.9 35.0 3.9 C 39.87 3.9 44.4 5.29 48.21 7.7 L 56.04 0.0 L 63.46 7.3 Z  M 35.0 14.23 C 27.27 14.23 21.0 20.39 21.0 28.0 C 21.0 35.61 27.27 41.77 35.0 41.77 C 42.73 41.77 49.0 35.61 49.0 28.0 C 49.0 20.39 42.73 14.23 35.0 14.23 Z "/></svg>
        <p>A club and forum for technological reflection</p>
      </div>
      <p class="abs limit ink-teal">Limited to<strong class="num">200</strong>members</p>

      <button class="abs opener" id="opener" type="button" aria-controls="stage" aria-expanded="false">
        <span class="halo outer" aria-hidden="true"></span>
        <span class="halo" aria-hidden="true"></span>
        <span class="core glass">open</span>
      </button>
      <a class="abs join glass" id="join" href="#pricing" tabindex="-1">Join the club</a>
      <p class="sr" aria-live="polite" id="status"></p>
    </section>
  </div>

  <div class="about-track">
  <section class="poster" id="about" aria-labelledby="about-title">
    <div class="edge">
      <div><b data-slot="brand">${o}</b><small>A club, not a feed</small></div>
      <div><b>About the club</b></div>
      <div><b>Members only</b><small>By invitation and application</small></div>
    </div>
    <div class="manifesto">
      <h2 id="about-title">Why a sphere</h2>
      <p>${p.map(e=>e===`{brand}`?`<span class="w" data-slot="brand">${o}</span>`:`<span class="w">${e}</span>`).join(` `)}</p>
    </div>
    <p class="stat">Seats in the room<strong class="num">200</strong>and never more</p>
    <p class="word" aria-hidden="true">Thi<span>nk</span></p>
  </section>
  </div>

  <div class="inside">
  <section class="features" id="features" aria-labelledby="features-title">
    <div class="backdrop" style="background-image:url(&quot;${a}/backdrop.webp&quot;)" aria-hidden="true"></div>
    <header>
      <h2 id="features-title">Inside the sphere</h2>
      <p>Everything in the club is built for slow, careful conversation: fewer posts, longer threads, people who show up.</p>
    </header>
    <div class="cards">
      <article class="aura a-pool wide">
        <h3 class="lbl">The members<small>Every member is read in by a person, not an algorithm. The room stays small on purpose.</small></h3>
        <div class="ringgauge" aria-hidden="true">
          <svg viewBox="0 0 150 150"><circle cx="75" cy="75" r="70" fill="none" stroke="rgb(255 255 255 / .22)" stroke-width="1.5"/><circle cx="75" cy="75" r="70" fill="none" stroke="#bad4ca" stroke-width="3" stroke-linecap="round" stroke-dasharray="329.9 439.8"/></svg>
          <b class="num">75%</b>
        </div>
        <p class="val num">150<small>of 200 seats</small></p>
      </article>
      <article class="aura a-ice">
        <h3 class="lbl">The forum<small>Threads that run for weeks, not hours.</small></h3>
        <p class="val">Always on</p>
      </article>
      <article class="aura a-glass">
        <h3 class="lbl">Salons<small>A live evening around one question.</small></h3>
        <p class="val">Weekly</p>
      </article>
      <article class="aura a-moss">
        <h3 class="lbl">Reading room<small>One essay, one book, one paper a month.</small></h3>
        <p class="val">Curated</p>
      </article>
      <article class="aura a-dusk">
        <h3 class="lbl">Retreats<small>Two days offline with the people from the threads.</small></h3>
        <p class="val">Twice a year</p>
      </article>
    </div>
  </section>
  </div>

  <section class="pricing" id="pricing" aria-labelledby="pricing-title">
    <div class="head">
      <h2 id="pricing-title">Pick your seat</h2>
      <p>Three ways in. Every seat counts toward the 200, so the room stays the size it was made for.</p>
    </div>
    <div class="rows" role="radiogroup" aria-label="Membership">
      <span class="glide" aria-hidden="true"></span>
      <div class="row" role="radio" aria-checked="false" tabindex="-1" data-tier="Reader">
        <span class="tok" aria-hidden="true"><i class="t3"></i></span>
        <span class="name">Reader<small>The forum and the reading room</small></span>
        <span class="price"><b class="num">$9</b><small>a month</small></span>
        <span class="pick" aria-hidden="true">Reader</span>
      </div>
      <div class="row on" role="radio" aria-checked="true" tabindex="0" data-tier="Member">
        <span class="tok" aria-hidden="true"><i class="t3"></i><i class="t1"></i></span>
        <span class="name">Member<small>Everything in Reader, plus the weekly salons</small></span>
        <span class="price"><b class="num">$29</b><small>a month</small></span>
        <span class="pick" aria-hidden="true">Member</span>
      </div>
      <div class="row" role="radio" aria-checked="false" tabindex="-1" data-tier="Founding member">
        <span class="tok" aria-hidden="true"><i class="t3"></i><i class="t1"></i><i class="t2"></i></span>
        <span class="name">Founding member<small>Everything, plus both retreats and a vote on who joins</small></span>
        <span class="price"><b class="num">$79</b><small>a month</small></span>
        <span class="pick" aria-hidden="true">Founding</span>
      </div>
    </div>
    <div class="cta">
      <a href="${i(r.href)}" id="apply"><span data-slot="cta">${s}</span> <span class="roll"><span id="tier">Member</span></span></a>
      <p>Placeholder prices for this template. Membership opens by application.</p>
    </div>
  </section>
</main>
<footer><span data-slot="brand">${o}</span><span>A club and forum for technological reflection</span></footer>
</div>`}function g(e,n={}){let r=n,i=t(e,`sphere`,()=>h(n)),a=()=>{let e=d(r),[t,n]=f(e.brand);i.setText(`brand`,e.brand),i.setText(`first`,t),i.setText(`second`,n),i.setText(`cta`,e.cta),i.$(`#title`).setAttribute(`aria-label`,e.brand),i.$(`#apply`).setAttribute(`href`,e.href)};return a(),i.alive&&(b(i,d(n).media),i.on(i.$(`#apply`),`click`,()=>{let e=i.$(`.row.on`).dataset.tier??``;r.onAction?.(e),i.emit(`action`,e)})),{update(e){r=e,a()},destroy:i.destroy}}var _=(e,t=0,n=1)=>Math.min(n,Math.max(t,e)),v=(e,t,n)=>_((e-t)/(n-t)),y=e=>1-(1-e)**3,ee=e=>e<.5?4*e*e*e:1-(-2*e+2)**3/2;function b(e,t){let{root:n,fx:r,$:i,$$:a}=e,o=matchMedia(`(hover: hover) and (pointer: fine)`).matches,s=i(`.hero`),c=i(`#stage`),l=i(`.about-track`),u=i(`.poster`),d=i(`.inside`),f=i(`.features`),p=i(`.pricing`),m=i(`.nav`),h=matchMedia(`(max-width: 700px), (min-aspect-ratio: 5/4)`),g=!1,b=innerHeight,x=0,S=1,C=1;function w(){g=r&&h.matches,n.classList.toggle(`pin`,g);let e=document.createElement(`div`);e.style.cssText=`position:fixed;visibility:hidden;height:100svh;width:0`,n.append(e),b=e.offsetHeight||innerHeight,e.remove(),x=Math.min(0,b-c.offsetHeight),c.style.setProperty(`--hero-top`,x+`px`),u.style.setProperty(`--about-top`,Math.min(0,b-u.offsetHeight)+`px`),S=Math.max(1,s.offsetHeight-c.offsetHeight),C=Math.max(1,d.offsetHeight-f.offsetHeight)}let T=i(`#opener`),E=i(`#join`),D=i(`#status`),O=i(`#film`),k=O.getContext(`2d`),te=matchMedia(`(max-width: 700px)`).matches,ne=`${t}/${te?`film-m`:`film`}/`,A={at:[],images:[],loaded:0},j=`closed`,M=0,N=0,P=``,re=()=>A.at[A.at.length-1]??0;async function ie(){if(!r||e.saveData)return;let t=await e.json(`${ne}manifest.json`);if(!t)return;A.at=t.at,A.images=Array(A.at.length);let n=new Set([A.at.length-1]);for(let e of[8,4,2,1])for(let t=0;t<A.at.length;t+=e)n.add(t);let i=[...n];await Promise.all(Array.from({length:6},async()=>{for(let n=i.shift();n!==void 0;n=i.shift())try{A.images[n]=await e.picture(ne+t.frames[n]),A.loaded++,P=``,Y()}catch{}}))}function ae(e){let t=-1;return A.at.forEach((n,r)=>{A.images[r]&&(t<0||Math.abs(n-e)<Math.abs(A.at[t]-e))&&(t=r)}),t}let oe=e=>A.at[ae(e*re())]??0;function se(e){let t=0;for(;t<A.at.length-1&&A.at[t+1]<=e;)t++;let n=Math.min(t+1,A.at.length-1);A.images[t]&&A.images[n]||(t=n=ae(e));let r=A.images[t],i=A.images[n];if(!r||!i)return;let a=t===n?0:Math.round(v(e,A.at[t],A.at[n])*8)/8,o=`${t}:${n}:${a}`;o!==P&&(P=o,O.width!==r.naturalWidth&&(O.width=r.naturalWidth,O.height=r.naturalHeight),k.globalCompositeOperation=`copy`,k.globalAlpha=1-a,k.drawImage(r,0,0),a&&(k.globalCompositeOperation=`lighter`,k.globalAlpha=a,k.drawImage(i,0,0)),k.globalAlpha=1)}function F(e){e!==j&&(j=e,c.classList.toggle(`is-playing`,e===`playing`),c.classList.toggle(`is-open`,e===`open`),T.setAttribute(`aria-expanded`,String(e===`open`)),T.tabIndex=e===`open`?-1:0,E.tabIndex=e===`open`?0:-1,e!==`open`&&(D.textContent=``))}function I(e,t=e*re()){M=e,N=t;let n=A.loaded>6;c.classList.toggle(`no-film`,!n),n?(e>.002&&se(t),F(e<=.004?`closed`:e>=.996?`open`:`playing`),c.style.setProperty(`--fp`,e.toFixed(4)),c.style.setProperty(`--a`,Math.sin(Math.PI*e).toFixed(4))):F(e>.5?`open`:`closed`)}let L=()=>{D.textContent=`The sphere is open. Join the club.`,E.focus({preventScroll:!0})},R=0,z=()=>{e.cancelFrame(R),R=0};for(let t of[`wheel`,`touchstart`,`pointerdown`,`keydown`])e.on(window,t,z,{passive:!0,capture:!0});function ce(t,n,r){z();let i=scrollY,a=performance.now(),o=s=>{let c=_((s-a)/n);scrollTo({top:i+(t-i)*(c<.5?2*c*c:1-(-2*c+2)**2/2),behavior:`instant`}),c<1?R=e.frame(o):(R=0,r())};R=e.frame(o)}let B=0;function le(){e.cancelFrame(B),g?ce(e.pageTop(n),1400,()=>T.focus({preventScroll:!0})):(r&&I(0),F(`closed`),T.focus({preventScroll:!0}))}e.on(T,`click`,function(){if(g){ce(e.pageTop(s)-x+S*.86,4600,()=>e.later(L,350));return}if(!r||A.loaded<7){F(`open`),e.later(L,700);return}let t=performance.now();e.cancelFrame(B);let n=r=>{let i=_((r-t)/7300);I(i),i<1?B=e.frame(n):L()};B=e.frame(n)}),e.on(document,`keydown`,e=>{let t=c.getBoundingClientRect();e.key===`Escape`&&j===`open`&&t.bottom>Math.min(b,t.height)*.5&&t.top<b*.5&&le()});function V(t,n,r,i,a=``){let o=t.firstChild,s=performance.now(),c=t=>{let l=_((t-s)/i);o.nodeValue=Math.round(n+(r-n)*y(l))+a,l<1&&e.frame(c)};e.frame(c)}let ue=i(`.manifesto p`),de=a(`.manifesto .w`),et=i(`.word`),tt=i(`.poster .stat strong`),H=a(`.aura`),nt=-1,U=r?[...H]:[],rt=!r,it=new Map(a(`.nav a`).map(e=>[e.hash.slice(1),e])),W=null;function at(){let e=W?it.get(W):void 0;m.classList.toggle(`has-pill`,!!e),e&&(m.style.setProperty(`--pxl`,e.offsetLeft+`px`),m.style.setProperty(`--pw`,e.offsetWidth+`px`))}let ot={top:()=>e.pageTop(n),about:()=>e.pageTop(l),features:()=>e.pageTop(d)+(r?C:0),pricing:()=>e.pageTop(p)};function G(e,t){let n=ot[e];n&&(z(),scrollTo({top:n(),behavior:t&&r?`smooth`:`instant`}))}for(let t of a(`a`))e.on(t,`click`,r=>{let i=t.getAttribute(`href`)?.match(/^#(.+)$/)?.[1];if(!i||!ot[i]||r.metaKey||r.ctrlKey||r.shiftKey)return;r.preventDefault(),e.visit(i),G(i,!0);let a=t.id===`apply`?null:n.querySelector(`#${i}`);a&&(a.tabIndex=-1,a.focus({preventScroll:!0}))});e.on(window,`popstate`,()=>G(location.hash.slice(1),!1));let st=0,K=scrollY,q=scrollY,J={x:0,y:0,tx:0,ty:0},Y=()=>{st||=e.frame(ct)};function ct(){st=0;let t=!1,a=scrollY,l=n.getBoundingClientRect(),h=s.getBoundingClientRect();if(n.classList.toggle(`away`,l.bottom<=0||l.top>=b),g){let e=v((x-h.top)/S,.05,.8),n=oe(e),r=Math.abs(e-M)<.0015?e:M+(e-M)*.2,i=Math.abs(n-N)<.1?n:N+(n-N)*.2;r===M&&i===N&&P&&e!==0&&e!==1||I(r,i),t||=r!==e||i!==n}o&&r&&h.bottom>0&&(J.x+=(J.tx-J.x)*.08,J.y+=(J.ty-J.y)*.08,c.style.setProperty(`--mx`,J.x.toFixed(3)),c.style.setProperty(`--my`,J.y.toFixed(3)),t||=Math.abs(J.tx-J.x)+Math.abs(J.ty-J.y)>.004);let w=u.getBoundingClientRect().top,T=d.getBoundingClientRect(),E=p.getBoundingClientRect().top,D=r?v(-T.top/C,.3,1):1;if(r){let t=b*.84-(ue.getBoundingClientRect().top-w),n=Math.min(0,b-u.offsetHeight)+b*.05,r=Math.round(_((t-w)/Math.max(1,t-n))*de.length);r!==nt&&(nt=r,de.forEach((e,t)=>e.classList.toggle(`lit`,t<r)));let s=et.getBoundingClientRect();et.style.setProperty(`--word`,(1-y(v(b-s.top,0,s.height*1.02))).toFixed(4)),!rt&&tt.getBoundingClientRect().top<b*.9&&(rt=!0,V(tt,0,200,1200));let c=D>=1;f.classList.toggle(`is-in`,c),f.classList.toggle(`lit`,D>.62);let d=Math.hypot(innerWidth/2,Math.max(b,innerHeight)/2)*1.04;if(f.style.clipPath=c?``:`circle(${(ee(D)*d).toFixed(1)}px at 50% 50svh)`,f.style.setProperty(`--dive`,(1.4-.4*y(D)).toFixed(4)),f.style.setProperty(`--drift`,(Math.max(0,-f.getBoundingClientRect().top)*.14).toFixed(1)+`px`),U.length&&D>.58){let t=U.filter(e=>e.getBoundingClientRect().top<b*.96);t.forEach((t,n)=>{t.style.setProperty(`--d`,n*.07+`s`),t.classList.add(`in`),t.matches(`.wide`)&&V(i(`.val`,t),0,150,1500),e.later(()=>t.style.setProperty(`--d`,`0s`),1200)}),U=U.filter(e=>!t.includes(e))}if(!o&&T.bottom>0&&D>.5)for(let e of H){let t=e.getBoundingClientRect(),n=_((t.top+t.height/2)/b)*2-1;e.style.setProperty(`--ly`,(-n).toFixed(3)),e.style.setProperty(`--lx`,(n*.5).toFixed(3))}a>K&&(a-q>80&&m.classList.add(`small`),K<q&&(q=K)),a<K&&((q-a>24||l.top>-40)&&m.classList.remove(`small`),K>q&&(q=K)),K=a}(function(e){e!==W&&(W=e,it.forEach((t,n)=>{n===e?t.setAttribute(`aria-current`,`true`):t.removeAttribute(`aria-current`)}),m.classList.toggle(`on-light`,e===`about`),at())})(E<b*.5?`pricing`:(r?D>.5:T.top<b*.5)?`features`:w<b*.35?`about`:null),n.classList.toggle(`past-hero`,h.bottom<b*.35),t&&Y()}if(e.on(window,`scroll`,Y,{passive:!0}),r&&o){e.on(c,`pointermove`,e=>{J.tx=e.clientX/innerWidth*2-1,J.ty=e.clientY/innerHeight*2-1,Y()}),e.on(c,`pointerleave`,()=>{J.tx=J.ty=0,Y()});for(let t of H)e.on(t,`pointermove`,e=>{let n=t.getBoundingClientRect();t.style.setProperty(`--lx`,((e.clientX-n.left)/n.width*2-1).toFixed(3)),t.style.setProperty(`--ly`,((e.clientY-n.top)/n.height*2-1).toFixed(3))}),e.on(t,`pointerleave`,()=>{t.style.setProperty(`--lx`,`0`),t.style.setProperty(`--ly`,`0`)});let t=i(`#apply`),n=i(`.cta`),r=0,a=0,o=(e,n)=>{r=e,a=n,t.style.setProperty(`--px`,e+`px`),t.style.setProperty(`--py`,n+`px`)};e.on(n,`pointermove`,e=>{let n=t.getBoundingClientRect(),i=e.clientX-(n.left-r+n.width/2),s=e.clientY-(n.top-a+n.height/2);Math.abs(i)<n.width/2+60&&Math.abs(s)<n.height/2+40?o(_(i*.08,-10,10),_(s*.14,-6,6)):o(0,0)}),e.on(n,`pointerleave`,()=>o(0,0))}let X=i(`.rows`),Z=a(`.row`),Q=i(`#tier`);function lt(){let e=i(`.row.on`);X.style.setProperty(`--gy`,e.offsetTop+`px`),X.style.setProperty(`--gh`,e.offsetHeight+`px`)}let ut=0,dt=Q.textContent;async function en(t){if(dt===t)return;dt=t;let n=++ut;for(let e of Q.getAnimations())e.cancel();if(r&&await Q.animate({transform:[`none`,`translateY(-115%)`]},{duration:140,easing:`ease-in`,fill:`forwards`}).finished.catch(()=>void 0),!(n!==ut||e.signal.aborted)){Q.textContent=t;for(let e of Q.getAnimations())e.cancel();r&&Q.animate({transform:[`translateY(115%)`,`none`]},{duration:320,easing:`cubic-bezier(.16, 1, .3, 1)`})}}function tn(e){for(let t of Z){let n=t===e;t.classList.toggle(`on`,n),t.setAttribute(`aria-checked`,String(n)),t.tabIndex=n?0:-1}lt(),en(e.dataset.tier??``)}let nn={ArrowDown:1,ArrowRight:1,ArrowUp:-1,ArrowLeft:-1};Z.forEach((t,n)=>{e.on(t,`click`,()=>tn(t)),e.on(t,`keydown`,e=>{let r=nn[e.key];if((e.key===` `||e.key===`Enter`)&&(e.preventDefault(),tn(t)),r){e.preventDefault();let t=Z[(n+r+Z.length)%Z.length];tn(t),t.focus()}})});function $(){w(),lt(),at(),Y()}$();let rn=innerWidth;e.on(window,`resize`,()=>{(innerWidth!==rn||o)&&(rn=innerWidth,$())}),e.fontsReady($),e.frame(()=>e.frame(()=>X.classList.add(`ready`)));let an=n.getBoundingClientRect().top;if(r&&an>-40&&an<b&&V(i(`.count strong`),100,150,1300,`+`),te)for(let e of a(`img[data-sharp]`))e.removeAttribute(`data-sharp`);e.sharpen(),e.loaded(()=>{ie(),e.frame(()=>G(location.hash.slice(1),!1))})}var x=o();c.createRoot(document.getElementById(`root`)).render(x.jsx(s.StrictMode,{children:x.jsx(function(e){let t=s.useRef(null),n=s.useRef(null),[r]=s.useState(()=>h(e));return s.useLayoutEffect(()=>{let r=g(t.current,e);return n.current=r,()=>{n.current=null,r.destroy()}},[]),s.useLayoutEffect(()=>{n.current?.update(e)}),x.jsx(`div`,{ref:t,suppressHydrationWarning:!0,dangerouslySetInnerHTML:{__html:r}})},{})}));