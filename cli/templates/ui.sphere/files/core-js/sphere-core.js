/**
 * SPHERE · landing page for a club and forum.
 *
 * A furry sphere turns and splits open on a lit brain as the visitor scrolls
 * (a film of 62 frames); About is a poster lit by reading; a growing circle goes
 * inside the sphere, to Features; one highlight travels between the plans.
 *
 * render() is its whole markup as HTML (pure; it runs on the server), mount()
 * starts the film and the events on it, and the wrappers beside this file do
 * nothing else.
 */
import { EARLY_MOTION, escapeHtml, openStage, resetCss } from "./template-kit";
export const DEFAULTS = {
    brand: "Smart/Sphere",
    cta: "Apply as a",
    href: "#pricing",
    media: "/templates-media/sphere",
};
const CSS = `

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
`;
function values(props) {
    const given = Object.fromEntries(Object.entries(props).filter(([name, value]) => name in DEFAULTS && value !== undefined));
    return { ...DEFAULTS, ...given };
}
/** "Smart/Sphere" or "Smart Sphere" → ["Smart/", "/Sphere"]: the two halves of the wordmark. One word stays whole. */
function halves(brand) {
    const [first = "", ...rest] = brand.trim().split(/\s*\/\s*|\s+/);
    return rest.length ? [`${first}/`, `/${rest.join(" ")}`] : [first, ""];
}
/** About's paragraph, a span for each word: reading it lights them one after another. "{brand}" is the brand's place. */
const MANIFESTO = "Technology moves faster than the thinking around it. {brand} is a small, closed room for people who want to slow down and ask what the things we build are for: engineers, designers, researchers and writers who argue in good faith, read before they reply and leave with better questions.".split(" ");
/** A still in two sizes: the small one is in the page, the stage loads the sharp one where it is shown larger. */
const picture = (media, small, sharp, attributes) => `<img src="${media}/${small}" data-width="880" data-sharp="${media}/${sharp}" alt="" width="880" height="1000" ${attributes}>`;
export function render(props = {}) {
    const value = values(props);
    const media = escapeHtml(value.media);
    const brand = escapeHtml(value.brand);
    const cta = escapeHtml(value.cta);
    const [first, second] = halves(value.brand).map(escapeHtml);
    return `<div data-template="sphere">${EARLY_MOTION}<style>${resetCss("sphere")}${CSS}</style>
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
      ${picture(media, "closed-880.webp", "closed.webp", 'class="abs sphere closed" fetchpriority="high"')}
      <div class="abs glow" aria-hidden="true"></div>
      ${picture(media, "open-880.webp", "open.webp", 'class="abs sphere open"')}
      <canvas class="abs sphere film" id="film" width="880" height="1000" aria-hidden="true"></canvas>

      <h1 class="abs top" id="title" aria-label="${brand}"><a class="ink-mint" href="#top" data-slot="first">${first}</a><a class="ink-teal" href="#top" data-slot="second">${second}</a></h1>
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
      <div><b data-slot="brand">${brand}</b><small>A club, not a feed</small></div>
      <div><b>About the club</b></div>
      <div><b>Members only</b><small>By invitation and application</small></div>
    </div>
    <div class="manifesto">
      <h2 id="about-title">Why a sphere</h2>
      <p>${MANIFESTO.map((word) => word === "{brand}" ? `<span class="w" data-slot="brand">${brand}</span>` : `<span class="w">${word}</span>`).join(" ")}</p>
    </div>
    <p class="stat">Seats in the room<strong class="num">200</strong>and never more</p>
    <p class="word" aria-hidden="true">Thi<span>nk</span></p>
  </section>
  </div>

  <div class="inside">
  <section class="features" id="features" aria-labelledby="features-title">
    <div class="backdrop" style="background-image:url(&quot;${media}/backdrop.webp&quot;)" aria-hidden="true"></div>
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
      <a href="${escapeHtml(value.href)}" id="apply"><span data-slot="cta">${cta}</span> <span class="roll"><span id="tier">Member</span></span></a>
      <p>Placeholder prices for this template. Membership opens by application.</p>
    </div>
  </section>
</main>
<footer><span data-slot="brand">${brand}</span><span>A club and forum for technological reflection</span></footer>
</div>`;
}
export function mount(host, props = {}) {
    let current = props;
    const stage = openStage(host, "sphere", () => render(props));
    const apply = () => {
        const value = values(current);
        const [first, second] = halves(value.brand);
        stage.setText("brand", value.brand);
        stage.setText("first", first);
        stage.setText("second", second);
        stage.setText("cta", value.cta);
        stage.$("#title").setAttribute("aria-label", value.brand);
        stage.$("#apply").setAttribute("href", value.href);
    };
    apply();
    if (stage.alive) {
        run(stage, values(props).media);
        stage.on(stage.$("#apply"), "click", () => {
            const plan = stage.$(".row.on").dataset["tier"] ?? "";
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
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const easeInOut = (t) => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
function run(stage, media) {
    const { root, fx, $, $$ } = stage;
    const fine = matchMedia("(hover: hover) and (pointer: fine)").matches;
    /* ---------- Layout facts, measured on load and resize ---------- */
    const track = $(".hero"), board = $("#stage"), aboutTrack = $(".about-track"), poster = $(".poster");
    const inside = $(".inside"), features = $(".features"), pricing = $(".pricing"), nav = $(".nav");
    // Pin the hero where its artboard fills the screen: landscape screens and phones. Portrait tablets keep click only.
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
        heroTop = Math.min(0, vh - board.offsetHeight);
        board.style.setProperty("--hero-top", heroTop + "px");
        poster.style.setProperty("--about-top", Math.min(0, vh - poster.offsetHeight) + "px");
        heroRun = Math.max(1, track.offsetHeight - board.offsetHeight);
        insideRun = Math.max(1, inside.offsetHeight - features.offsetHeight);
    }
    /* ---------- Hero: the film, driven by scroll, or by time where the hero is not pinned ---------- */
    const opener = $("#opener"), join = $("#join"), status = $("#status");
    const film = $("#film"), ctx = film.getContext("2d");
    const FROM = .05, TO = .8, PLAY_MS = 7300;
    const small = matchMedia("(max-width: 700px)").matches;
    const folder = `${media}/${small ? "film-m" : "film"}/`;
    // "at" is each frame's place in the film: they lie close together where the sphere splits, further apart where it only turns.
    const reel = { at: [], images: [], loaded: 0 };
    let state = "closed", position = 0, turn = 0, drawn = "";
    const length = () => reel.at[reel.at.length - 1] ?? 0;
    // Coarse frames first, so an early scroll already has a film; the gaps fill in behind it.
    async function loadReel() {
        if (!fx || stage.saveData)
            return;
        const manifest = await stage.json(`${folder}manifest.json`);
        if (!manifest)
            return; // not downloaded: the stills carry the page
        reel.at = manifest.at;
        reel.images = new Array(reel.at.length);
        const order = new Set([reel.at.length - 1]);
        for (const step of [8, 4, 2, 1])
            for (let i = 0; i < reel.at.length; i += step)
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
    /** The loaded frame nearest to a place in the film, or -1. */
    function nearest(place) {
        let best = -1;
        reel.at.forEach((at, i) => { if (reel.images[i] && (best < 0 || Math.abs(at - place) < Math.abs(reel.at[best] - place)))
            best = i; });
        return best;
    }
    /** Where the film comes to rest: on a whole frame, so a paused sphere is always sharp. */
    const settled = (p) => reel.at[nearest(p * length())] ?? 0;
    function draw(place) {
        let a = 0;
        while (a < reel.at.length - 1 && reel.at[a + 1] <= place)
            a++;
        let b = Math.min(a + 1, reel.at.length - 1);
        // While frames are still arriving, two that lie far apart are not blended.
        if (!reel.images[a] || !reel.images[b])
            a = b = nearest(place);
        const A = reel.images[a], B = reel.images[b];
        if (!A || !B)
            return;
        // Between two frames both are shown, so a slow scroll turns smoothly with half the frames.
        const t = a === b ? 0 : Math.round(span(place, reel.at[a], reel.at[b]) * 8) / 8, key = `${a}:${b}:${t}`;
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
    function setState(next) {
        if (next === state)
            return;
        state = next;
        board.classList.toggle("is-playing", next === "playing");
        board.classList.toggle("is-open", next === "open");
        opener.setAttribute("aria-expanded", String(next === "open"));
        opener.tabIndex = next === "open" ? -1 : 0;
        join.tabIndex = next === "open" ? 0 : -1;
        if (next !== "open")
            status.textContent = "";
    }
    /** p: how far the hero has come, for the words; place: the film's. */
    function showFilm(p, place = p * length()) {
        position = p;
        turn = place;
        const ready = reel.loaded > 6;
        board.classList.toggle("no-film", !ready);
        if (!ready) {
            setState(p > .5 ? "open" : "closed");
            return;
        }
        if (p > .002)
            draw(place);
        setState(p <= .004 ? "closed" : p >= .996 ? "open" : "playing");
        board.style.setProperty("--fp", p.toFixed(4));
        board.style.setProperty("--a", Math.sin(Math.PI * p).toFixed(4));
    }
    const announce = () => { status.textContent = "The sphere is open. Join the club."; join.focus({ preventScroll: true }); };
    // Clicking plays the same film by moving the page through it. Any input from the visitor takes over at once.
    let ride = 0;
    const stopRide = () => { stage.cancelFrame(ride); ride = 0; };
    for (const type of ["wheel", "touchstart", "pointerdown", "keydown"])
        stage.on(window, type, stopRide, { passive: true, capture: true });
    function rideTo(y, ms, done) {
        stopRide();
        const from = scrollY, start = performance.now();
        const step = (now) => {
            const t = clamp((now - start) / ms);
            scrollTo({ top: from + (y - from) * (t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2), behavior: "instant" });
            if (t < 1)
                ride = stage.frame(step);
            else {
                ride = 0;
                done();
            }
        };
        ride = stage.frame(step);
    }
    let timed = 0;
    function open() {
        if (pinned) {
            rideTo(stage.pageTop(track) - heroTop + heroRun * .86, 4600, () => stage.later(announce, 350));
            return;
        }
        if (!fx || reel.loaded < 7) {
            setState("open");
            stage.later(announce, 700);
            return;
        }
        const start = performance.now();
        stage.cancelFrame(timed);
        const step = (now) => {
            const p = clamp((now - start) / PLAY_MS);
            showFilm(p);
            if (p < 1)
                timed = stage.frame(step);
            else
                announce();
        };
        timed = stage.frame(step);
    }
    function close() {
        stage.cancelFrame(timed);
        if (pinned) {
            rideTo(stage.pageTop(root), 1400, () => opener.focus({ preventScroll: true }));
            return;
        }
        if (fx)
            showFilm(0);
        setState("closed");
        opener.focus({ preventScroll: true });
    }
    stage.on(opener, "click", open);
    stage.on(document, "keydown", (e) => {
        const box = board.getBoundingClientRect();
        if (e.key === "Escape" && state === "open" && box.bottom > Math.min(vh, box.height) * .5 && box.top < vh * .5)
            close();
    });
    /* ---------- Numbers that count up once ---------- */
    function count(element, from, to, ms, suffix = "") {
        const text = element.firstChild, start = performance.now();
        const step = (now) => {
            const t = clamp((now - start) / ms);
            text.nodeValue = Math.round(from + (to - from) * easeOut(t)) + suffix;
            if (t < 1)
                stage.frame(step);
        };
        stage.frame(step);
    }
    /* ---------- About: words to light ---------- */
    const paragraph = $(".manifesto p"), words = $$(".manifesto .w"), word = $(".word"), seats = $(".poster .stat strong");
    const cards = $$(".aura");
    let litCount = -1, waiting = fx ? [...cards] : [], seatsDone = !fx;
    /* ---------- Navigation ---------- */
    const links = new Map($$(".nav a").map((a) => [a.hash.slice(1), a]));
    let shown = null;
    function placePill() {
        const a = shown ? links.get(shown) : undefined;
        nav.classList.toggle("has-pill", !!a);
        if (a) {
            nav.style.setProperty("--pxl", a.offsetLeft + "px");
            nav.style.setProperty("--pw", a.offsetWidth + "px");
        }
    }
    function setCurrent(id) {
        if (id === shown)
            return;
        shown = id;
        links.forEach((a, key) => { if (key === id)
            a.setAttribute("aria-current", "true");
        else
            a.removeAttribute("aria-current"); });
        nav.classList.toggle("on-light", id === "about");
        placePill();
    }
    // Two sections are pinned, so an anchor's own position is not where it reads: these are the real stops.
    const stops = {
        top: () => stage.pageTop(root),
        about: () => stage.pageTop(aboutTrack),
        features: () => stage.pageTop(inside) + (fx ? insideRun : 0),
        pricing: () => stage.pageTop(pricing),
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
            stage.visit(id);
            goTo(id, true);
            const target = a.id === "apply" ? null : root.querySelector(`#${id}`);
            if (target) {
                target.tabIndex = -1;
                target.focus({ preventScroll: true });
            }
        });
    stage.on(window, "popstate", () => goTo(location.hash.slice(1), false));
    /* ---------- One loop: reads the scroll, writes the scene, sleeps when nothing moves ---------- */
    let frame = 0, lastY = scrollY, turnY = scrollY;
    const lean = { x: 0, y: 0, tx: 0, ty: 0 };
    const wake = () => { if (!frame)
        frame = stage.frame(tick); };
    function tick() {
        frame = 0;
        let busy = false;
        const y = scrollY, whole = root.getBoundingClientRect(), hero = track.getBoundingClientRect();
        root.classList.toggle("away", whole.bottom <= 0 || whole.top >= vh);
        if (pinned) {
            const target = span((heroTop - hero.top) / heroRun, FROM, TO), rest = settled(target);
            // Wheel steps are coarse: ease towards the scroll position so the sphere turns smoothly.
            const next = Math.abs(target - position) < .0015 ? target : position + (target - position) * .2;
            const place = Math.abs(rest - turn) < .1 ? rest : turn + (rest - turn) * .2;
            if (next !== position || place !== turn || !drawn || target === 0 || target === 1)
                showFilm(next, place);
            busy ||= next !== target || place !== rest;
        }
        if (fine && fx && hero.bottom > 0) {
            lean.x += (lean.tx - lean.x) * .08;
            lean.y += (lean.ty - lean.y) * .08;
            board.style.setProperty("--mx", lean.x.toFixed(3));
            board.style.setProperty("--my", lean.y.toFixed(3));
            busy ||= Math.abs(lean.tx - lean.x) + Math.abs(lean.ty - lean.y) > .004;
        }
        const posterTop = poster.getBoundingClientRect().top, into = inside.getBoundingClientRect(), price = pricing.getBoundingClientRect().top;
        // The first part of the hold is for reading; then the circle opens.
        const through = fx ? span(-into.top / insideRun, .3, 1) : 1;
        if (fx) {
            // Starts as the paragraph enters and always ends just before the page is held, whatever the screen height.
            const from = vh * .84 - (paragraph.getBoundingClientRect().top - posterTop), to = Math.min(0, vh - poster.offsetHeight) + vh * .05;
            const lit = Math.round(clamp((from - posterTop) / Math.max(1, from - to)) * words.length);
            if (lit !== litCount) {
                litCount = lit;
                words.forEach((w, i) => w.classList.toggle("lit", i < lit));
            }
            const w = word.getBoundingClientRect();
            word.style.setProperty("--word", (1 - easeOut(span(vh - w.top, 0, w.height * 1.02))).toFixed(4));
            if (!seatsDone && seats.getBoundingClientRect().top < vh * .9) {
                seatsDone = true;
                count(seats, 0, 200, 1200);
            }
            const isIn = through >= 1;
            features.classList.toggle("is-in", isIn);
            features.classList.toggle("lit", through > .62);
            const reach = Math.hypot(innerWidth / 2, Math.max(vh, innerHeight) / 2) * 1.04;
            features.style.clipPath = isIn ? "" : `circle(${(easeInOut(through) * reach).toFixed(1)}px at 50% 50svh)`;
            features.style.setProperty("--dive", (1.4 - .4 * easeOut(through)).toFixed(4));
            features.style.setProperty("--drift", (Math.max(0, -features.getBoundingClientRect().top) * .14).toFixed(1) + "px");
            if (waiting.length && through > .58) {
                const now = waiting.filter((card) => card.getBoundingClientRect().top < vh * .96);
                now.forEach((card, i) => {
                    card.style.setProperty("--d", i * .07 + "s");
                    card.classList.add("in");
                    if (card.matches(".wide"))
                        count($(".val", card), 0, 150, 1500);
                    stage.later(() => card.style.setProperty("--d", "0s"), 1200);
                });
                waiting = waiting.filter((card) => !now.includes(card));
            }
            if (!fine && into.bottom > 0 && through > .5)
                for (const card of cards) {
                    const r = card.getBoundingClientRect(), t = clamp((r.top + r.height / 2) / vh) * 2 - 1;
                    card.style.setProperty("--ly", (-t).toFixed(3));
                    card.style.setProperty("--lx", (t * .5).toFixed(3));
                }
            // The bar steps back on the way down and returns after a small move up.
            if (y > lastY) {
                if (y - turnY > 80)
                    nav.classList.add("small");
                if (lastY < turnY)
                    turnY = lastY;
            }
            if (y < lastY) {
                if (turnY - y > 24 || whole.top > -40)
                    nav.classList.remove("small");
                if (lastY > turnY)
                    turnY = lastY;
            }
            lastY = y;
        }
        setCurrent(price < vh * .5 ? "pricing" : (fx ? through > .5 : into.top < vh * .5) ? "features" : posterTop < vh * .35 ? "about" : null);
        // On a phone the bar sits at the bottom and appears once the hero has scrolled up.
        root.classList.toggle("past-hero", hero.bottom < vh * .35);
        if (busy)
            wake();
    }
    stage.on(window, "scroll", wake, { passive: true });
    if (fx && fine) {
        stage.on(board, "pointermove", (e) => { lean.tx = (e.clientX / innerWidth) * 2 - 1; lean.ty = (e.clientY / innerHeight) * 2 - 1; wake(); });
        stage.on(board, "pointerleave", () => { lean.tx = lean.ty = 0; wake(); });
        for (const card of cards) {
            stage.on(card, "pointermove", (e) => {
                const r = card.getBoundingClientRect();
                card.style.setProperty("--lx", (((e.clientX - r.left) / r.width) * 2 - 1).toFixed(3));
                card.style.setProperty("--ly", (((e.clientY - r.top) / r.height) * 2 - 1).toFixed(3));
            });
            stage.on(card, "pointerleave", () => { card.style.setProperty("--lx", "0"); card.style.setProperty("--ly", "0"); });
        }
        const button = $("#apply"), act = $(".cta");
        let pullX = 0, pullY = 0;
        const pull = (x, y) => {
            pullX = x;
            pullY = y;
            button.style.setProperty("--px", x + "px");
            button.style.setProperty("--py", y + "px");
        };
        stage.on(act, "pointermove", (e) => {
            const r = button.getBoundingClientRect(), dx = e.clientX - (r.left - pullX + r.width / 2), dy = e.clientY - (r.top - pullY + r.height / 2);
            if (Math.abs(dx) < r.width / 2 + 60 && Math.abs(dy) < r.height / 2 + 40)
                pull(clamp(dx * .08, -10, 10), clamp(dy * .14, -6, 6));
            else
                pull(0, 0);
        });
        stage.on(act, "pointerleave", () => pull(0, 0));
    }
    /* ---------- Pricing: one chosen row; the highlight, the tokens and the button follow it ---------- */
    const rowsBox = $(".rows"), rows = $$(".row"), tier = $("#tier");
    function placeGlide() {
        const on = $(".row.on");
        rowsBox.style.setProperty("--gy", on.offsetTop + "px");
        rowsBox.style.setProperty("--gh", on.offsetHeight + "px");
    }
    let roll = 0, named = tier.textContent;
    async function nameTier(name) {
        if (named === name)
            return;
        named = name;
        const mine = ++roll;
        for (const animation of tier.getAnimations())
            animation.cancel();
        if (fx)
            await tier.animate({ transform: ["none", "translateY(-115%)"] }, { duration: 140, easing: "ease-in", fill: "forwards" }).finished.catch(() => undefined);
        if (mine !== roll || stage.signal.aborted)
            return;
        tier.textContent = name;
        for (const animation of tier.getAnimations())
            animation.cancel();
        if (fx)
            tier.animate({ transform: ["translateY(115%)", "none"] }, { duration: 320, easing: "cubic-bezier(.16, 1, .3, 1)" });
    }
    function choose(row) {
        for (const other of rows) {
            const on = other === row;
            other.classList.toggle("on", on);
            other.setAttribute("aria-checked", String(on));
            other.tabIndex = on ? 0 : -1;
        }
        placeGlide();
        void nameTier(row.dataset["tier"] ?? "");
    }
    const MOVES = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 };
    rows.forEach((row, i) => {
        stage.on(row, "click", () => choose(row));
        stage.on(row, "keydown", (e) => {
            const move = MOVES[e.key];
            if (e.key === " " || e.key === "Enter") {
                e.preventDefault();
                choose(row);
            }
            if (move) {
                e.preventDefault();
                const next = rows[(i + move + rows.length) % rows.length];
                choose(next);
                next.focus();
            }
        });
    });
    /* ---------- Start ---------- */
    function layout() { measure(); placeGlide(); placePill(); wake(); }
    layout();
    let width = innerWidth;
    // A phone's address bar changes only the height: ignore that, so the page never jumps mid-scroll.
    stage.on(window, "resize", () => { if (innerWidth !== width || fine) {
        width = innerWidth;
        layout();
    } });
    stage.fontsReady(layout);
    stage.frame(() => stage.frame(() => rowsBox.classList.add("ready")));
    const top = root.getBoundingClientRect().top;
    if (fx && top > -40 && top < vh)
        count($(".count strong"), 100, 150, 1300, "+");
    // A phone shows the stills a little above their own size, and keeps them: the sharp ones are far heavier.
    if (small)
        for (const image of $$("img[data-sharp]"))
            image.removeAttribute("data-sharp");
    stage.sharpen();
    stage.loaded(() => {
        void loadReel();
        stage.frame(() => goTo(location.hash.slice(1), false));
    });
}
