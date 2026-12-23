<!-- construct-placeholder: temporary content, replace before release -->

# Performance

A page that stutters is a page that looks cheap, however good its stills
are. The design library this skill learned from got "way too laggy" once:
dozens of live pieces running at once, each fine alone. The fix was a
handful of rules, below. They matter most on the visitor who matters most:
a mid-range phone, opened from a link inside an app, on 4G (phone.md).

Read this at Step 2 (choosing a live signature), Step 4 (building it) and
Step 5 (measuring it).

## 1. Budgets

| What | Budget | Why |
|---|---|---|
| Largest paint (LCP) | under 2.5 s on a slow phone, never over 4 s | Core Web Vitals "good" and "poor" |
| Layout shift (CLS) | under 0.1 | things that jump read as broken |
| Interaction (INP) | under 200 ms | a tap that waits feels dead; keep long tasks short |
| Hero picture | at most 2000px wide, about 300 KB; phone crop near 1000px, about 150 KB | imagery.md §4 |
| Fonts | two families, the weights used, woff2, subset; one file preloaded | each file delays text |
| Video at phone width | under 2 MB, 720px, no audio track if silent | 4G |
| Live things on screen | **one** heavy one at a time | §2 |

Measure them, do not guess:

```bash
node <skill>/scripts/perf.mjs <file | folder | http://localhost:3000/> --out shots/r1/perf
```

It loads the page at 390×844 on a CPU slowed 4x and a network shaped like
a slow 4G phone, then reports the largest paint, layout shift, long tasks,
bytes by kind, the heaviest files, and the live things: how many move on
one screen, whether they stop off screen and when the tab hides, the
canvas pixel ratio, full-screen blur, video attributes and hydration
errors. FAILs block like the scan's; answer every warn. For a framework
project, measure a production build (`next build && next start`, `vite
preview`), not the dev server, and say which one you measured.

## 2. One heavy live thing at a time

A canvas loop, a WebGL scene, a shader, a playing video, a particle field:
each is "heavy". **Only one runs on screen at a time.** The others show a
still (a poster frame) until it is their turn.

- **Below the fold, a poster first.** Every heavy piece below the first
  screen loads as an `<img>` of its own resting frame (motion-craft.md §1,
  "The poster comes from the scene"), and goes live only when it matters:
  - on a desktop, **on hover** (or when it is the one in view);
  - on a phone, **when it is centred** on the screen, one at a time.
- **Pause it off screen and when the tab hides.** One small controller
  does both, for every live piece on the page:

  ```js
  // live.js: start/stop each live piece by visibility; one at a time on phones.
  const pieces = new Map(); // element -> { start(), stop() }
  let shown = new Set();
  const phone = matchMedia("(hover: none)").matches;
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches || navigator.connection?.saveData;
  const io = new IntersectionObserver((es) => {
    for (const e of es) e.isIntersecting ? shown.add(e.target) : shown.delete(e.target);
    run();
  }, { rootMargin: phone ? "-35% 0px -35% 0px" : "0px" }); // phone: only the centred band counts
  function run() {
    const on = document.hidden || still ? [] : phone ? [...shown].slice(0, 1) : [...shown];
    for (const [el, p] of pieces) on.includes(el) ? p.start() : p.stop();
  }
  document.addEventListener("visibilitychange", run);
  export function live(el, start, stop) { pieces.set(el, { start, stop }); io.observe(el); }
  ```

  Each piece's `start` begins its `requestAnimationFrame` loop (or
  `video.play()`), and `stop` cancels it (or `video.pause()`). Under reduced
  motion and Save-Data nothing starts, and the poster stays.
- **A smooth-scroll library** (one that replaces native scrolling) runs
  a frame loop on every page forever and fights touch scrolling: leave it
  out unless the project already depends on it.

## 3. Canvas and WebGL

- **Cap the pixel ratio at 2**, and at 1.5 for full-screen effects:
  `const dpr = Math.min(devicePixelRatio, 2); canvas.width = Math.round(w * dpr);`
  (three.js: `renderer.setPixelRatio(Math.min(devicePixelRatio, 2))`). A 3x
  phone drawing at 3x does 2.25 times the work of 2x for a difference
  nobody sees **[perf]**.
- Resize with a `ResizeObserver`, not on every frame; no layout reads
  (`getBoundingClientRect`, `offsetWidth`) inside the loop.
- Particles: under about 5,000 on canvas 2D; more only on the GPU.
- **Load the heavy library after the first paint**: `import("three")` when
  the piece nears the screen, not in the page's first script. The poster
  carries the first screen until then.

## 4. Video

```html
<video muted playsinline autoplay loop preload="metadata" poster="assets/loop-poster.webp" width="1080" height="1350">
  <source src="assets/loop-720.mp4" type="video/mp4">
</video>
```

- `muted` and `playsinline` or iPhones will not autoplay it inline **[perf
  FAIL]**. A `poster` always **[perf]**, `width` and `height` so nothing
  shifts.
- Below the fold: `preload="none"`, and start it from the controller in §2.
- Under reduced motion or Save-Data: pause it and leave the poster.
- `record.mjs` makes `loop.mp4` and `poster.jpg` from a live piece
  (motion-craft.md §4).

## 5. Blur, glass and shadows

- `backdrop-filter` **only on small pieces** (a floating nav, a chip, a
  card over a photo), never on a full-screen layer or a whole section
  **[perf warns over 40% of the screen]**. Never animate the blur radius.
- `filter: blur()` on a big element costs real frames on a cheap laptop:
  bake the blur into the picture, or use a gradient (finish.md §3).
- Big soft shadows on many moving elements: prefer one shadow image or a
  pseudo-element that does not animate.

## 6. Loading

- The first-screen picture: `fetchpriority="high"`, never
  `loading="lazy"` **[perf FAIL]**; `srcset` and `sizes` so a phone gets
  the phone file.
- Everything below the fold: `loading="lazy"` **[perf]**.
- Fonts: woff2, subset, `font-display: swap` with metric-matched fallbacks
  (`fallback.mjs`), the display face preloaded.
- Animate `transform` and `opacity` only (motion.md §1).

## 7. Numbers that go into inline styles (React, Vue, Svelte with SSR)

Server and browser must print the same HTML. A position or angle computed
with `Math.sin`, a division, or a long float can come out with different
last digits on the server and in the browser, and the framework throws a
**hydration mismatch** (and may re-render the whole tree) **[perf FAIL]**.

- Round anything that goes into a `style`: `Math.round(x)`, or
  `+x.toFixed(2)`.
- Never read `window`, `Date.now()` or `Math.random()` while rendering;
  seed random layouts with a fixed number, or compute them in an effect
  after mount.

## 8. What the lab cannot tell you

`perf.mjs` runs on your machine with a simulated slow CPU and network. A
real mid-range Android, a real in-app browser and a real GPU are slower in
ways it cannot show. Say in the report that perf was measured in the lab,
and which build.
