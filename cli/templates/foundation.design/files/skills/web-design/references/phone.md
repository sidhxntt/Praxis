<!-- construct-placeholder: temporary content, replace before release -->

# The phone

About half the visitors are on a phone, and most of those did not type the
address: they tapped a link inside Instagram, X or TikTok. That opens the
app's **in-app browser**: about 390×660 of usable page under the app's own
bar, no hover, a slow network, often a mid-range Android. Design for that
visitor first; the desktop is the easier screen.

Read this at Step 2 (the phone first screen of every exploration), Step 4
(build it) and Step 5 (check it).

## 1. The first screen, three times

The phone's first screen must hold **what it is, the evidence and the one
action** at all three of:

| Viewport | Who |
|---|---|
| 390×844 | an iPhone in Safari (shoot.mjs at 390) |
| 375×667 | the smallest iPhone still common (matrix `phone-se`) |
| 390×660 | a link opened in Instagram, X or TikTok (matrix `phone-inapp`) |

```bash
node <skill>/scripts/matrix.mjs <page> --only phone --out shots/r1/matrix   # phone-se + phone-inapp, fast
```

A partial run writes into a subfolder (`shots/r1/matrix/only-phone/`), so
the full matrix's sheet beside it survives.

If the action falls off at 660: shorten the hero (it is `100svh`, not
taller), tighten the headline, move the action up, or carry it in the
bottom bar (§3). A tall nav or a pill above the headline is the usual
culprit.

## 2. Type and fields

- **Headline sized by the width**, not by a breakpoint: two to four lines,
  40 to 64px on a phone, filling the width with intent.

  ```css
  .hero { container-type: inline-size; }
  .hero h1 { font-size: clamp(40px, 13cqi, 168px); line-height: .9; letter-spacing: -.035em; }
  ```

  `cqi` follows the hero's own width, so the same rule holds inside a
  card or a sidebar. Check the longest word at 320px (the matrix's
  `reflow-320` pass).
- **A container query never styles its own container.** Put
  `container-type` on the root and the variables the query changes
  (a `--u` unit, card widths) on its first child. Set on the root, the
  rules silently never apply and the phone keeps the desktop sizes.
- Body 16px or more. **Every input, select and textarea at 16px or more**:
  under that, iOS Safari zooms the whole page on focus **[scan]**.
- Labels above fields. `type="email"`, `type="tel"`, `inputmode="numeric"`,
  `autocomplete` on every field. The keyboard covers the lower half: the
  focused field and its button must stay visible (test by focusing it in
  the 390×660 pass).

## 3. Thumbs

- **The nav on a phone:** the name, one action, a menu button. About 56 to
  64px tall **[scan warns above 14% of the screen]**. Nothing important in
  the top corners.
- **The menu opens as a sheet from the bottom**, where the thumb is:

  ```html
  <button class="menu-btn" aria-haspopup="dialog" onclick="menu.showModal()">Menu</button>
  <dialog id="menu" class="sheet" aria-label="Menu"> … links … <button onclick="menu.close()">Close</button></dialog>
  ```
  ```css
  .sheet { margin: auto 0 0; width: 100%; max-width: none; border: 0; border-radius: 24px 24px 0 0;
    padding: 24px 24px calc(24px + env(safe-area-inset-bottom)); }
  .sheet::backdrop { background: rgb(0 0 0 / .4); }
  @media (prefers-reduced-motion: no-preference) {
    .sheet[open] { animation: up .32s cubic-bezier(.2,.8,.2,1); }
    @keyframes up { from { transform: translateY(100%); } }
  }
  ```
  `<dialog>` gives focus trapping, Escape and the backdrop for free.
- **A sticky bottom action after the hero.** Once the hero has scrolled
  away, one bar carries the one action: one button, the same words as the
  hero's, safe-area padding, gone while the keyboard is open.

  ```html
  <div class="dock" hidden><a class="btn" href="#book">Book a table</a></div>
  ```
  ```css
  .dock { position: fixed; inset: auto 12px calc(12px + env(safe-area-inset-bottom)); z-index: 20; }
  @media (min-width: 768px) { .dock { display: none; } }
  body:has(:is(input, textarea, select):focus) .dock { display: none; }
  ```
  ```js
  const dock = document.querySelector(".dock"), hero = document.querySelector(".hero");
  new IntersectionObserver(([e]) => { dock.hidden = e.isIntersecting; }).observe(hero);
  ```
  It is a convenience: the page must still work with it hidden, and it
  must not cover the footer's own action (give the last section bottom
  padding equal to the bar).
- Targets 44px where possible, 24px at the least, 8px apart **[scan]**.

## 4. Recompose, never stack

finish.md §2 ("Layering on a phone") holds; in addition:

- A side-by-side becomes **one picture with the words over or under it**,
  never two halves stacked.
- A rail becomes a **swipe row** **[scan warns without snap]**:

  ```css
  .rail { display: flex; gap: 12px; overflow-x: auto; scroll-snap-type: x mandatory;
    scroll-padding-inline: 16px; padding-inline: 16px; overscroll-behavior-x: contain; scrollbar-width: none; }
  .rail > * { flex: 0 0 82%; scroll-snap-align: center; }
  ```
- A grid of four becomes two by two, or a rail. Never four full-width
  blocks in a column.
- Something that crosses an edge on the desktop still crosses it, smaller.
- **Hover reveals become visible** (or tap-revealed). Guard hover styles
  with `@media (hover: hover) and (pointer: fine)`; on a touch screen a
  hover style sticks after the tap.
- The picture's subject is **re-cropped for the tall frame**
  (`object-position`, or a phone file in `<picture>`, imagery.md §4). The
  face never under the headline.

## 5. The viewport

- `100svh` for the hero (it stays put while the browser bars move); `dvh`
  only for overlays and sheets; never `100vh` or `100vw` **[scan]**.
- `env(safe-area-inset-*)` on anything fixed to an edge, and
  `viewport-fit=cover` in the viewport meta only if the design runs under
  the notch on purpose.
- **No sideways scroll.** `overflow-x: clip` on the page wrapper (not
  `hidden`, which breaks `position: sticky`) for decorations that bleed
  past the edge **[scan, matrix]**.
- **Horizontal drags** (a slider, a before/after handle, a 3D object you
  turn): `touch-action: pan-y` on the dragged thing, so a vertical swipe
  still scrolls the page. Never `touch-action: none` on something large.

## 6. In-app browsers

Things that work in Safari and break inside Instagram, X or TikTok:

- **Less height** (about 660px usable) and a bottom bar of their own: the
  sticky dock sits above it with the safe-area padding.
- **Sign-in with Google is refused inside embedded web views** (Google's
  policy). Offer email or a magic link beside it.
- `target="_blank"` and `window.open` may open in the same view or be
  blocked; downloads may not start. Do not hang the one action on either.
- Autoplay video plays only `muted playsinline` (performance.md §4).
- Device-orientation effects ask for permission on iOS; skip them.
- What else each app's browser blocks changes often: check the current
  behaviour before promising a payment or a file download inside one.

## 7. Motion on a phone

Scroll is the main input: **never hijack it** (no scroll-jacking, no
smooth-scroll library that replaces the native scroll on touch). Parallax
small (2 to 6% of the element's size). Every self-playing loop stops under
reduced motion. On a phone there is no pointer: pointer-driven motion
needs a calm resting state or a scroll-driven version.

## 8. Check, and say what you could not

1. `shoot.mjs` at 390 (the full page slices too), and
   `matrix.mjs --only phone` (375×667 and 390×660). Open every phone PNG.
2. `perf.mjs` (performance.md): the page on a mid-range phone over a slow
   network.
3. Landscape at 844×390 once: does the hero still show the action?
4. Long words and tight widths: the matrix's `l10n-phone` and
   `reflow-320` passes (a full matrix run includes them).
5. A real phone, if the user can open a preview link on theirs. Say in the
   report what was not tried on a real device (in-app browsers, touch
   latency, real GPU).
