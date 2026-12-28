# Motion

Contents: [five rules](#five-rules) · [times and easing](#times-and-easing) · [quiet interactions](#quiet-interactions) · [the scroll film](#the-scroll-film) · [reduced motion](#reduced-motion) · [what not to do](#what-not-to-do) · [checks](#checks)

This file says what should move and how a page stays fast and usable while it does. For easing craft, overshoot, motion direction and animated charts, read the `web-motion` skill. For 3D scenes, read `threejs`.

## Five rules

1. **Motion explains.** It shows where something came from, what changed, or what the product does. Write one sentence before coding: "The visitor ___, and the page ___." ("The visitor opens the sphere, and the page takes them inside.") No sentence, no motion.
2. **Two large movements on a page at most.** On our pages these are the hero and one crossing between two sections. Everything else is small, quick, and happens once.
3. **If removing it loses nothing, remove it.**
4. **The visitor is in charge.** A scroll, tap or key takes over from anything the page is playing, at once.
5. **The page is complete without it:** with reduced motion, without JavaScript, and before the media has arrived.

App screens get feedback and state changes only. No large movements.

## Times and easing

Take the values from the `motion` tokens in `DESIGN.md`. If it has none:

| For | Time | Easing |
|---|---|---|
| Feedback: hover, press, focus | 120 to 200 ms | arrive |
| A change: menu, tab, card, dialog | 250 to 600 ms | arrive |
| Leaving | about two thirds of arriving | `cubic-bezier(.4, 0, 1, 1)` |
| Something crossing from A to B | 300 to 600 ms | cross |
| One of the two large movements | as long as the scroll, or up to about 1.3 s for a single arrival | cross |

- Arrive: `cubic-bezier(.16, 1, .3, 1)`. Cross: `cubic-bezier(.65, 0, .35, 1)`.
- `linear` is for progress, rotation, and anything tied to the scroll position. Not for a thing that travels.
- Cards that arrive together: 60 to 80 ms apart, 6 at most, then all the rest at once.
- Animate `transform`, `translate`, `scale`, `rotate`, `opacity`; `clip-path` for a reveal. `width`, `height`, `top`, `left` and `margin` make the browser lay out the page on every frame. <https://web.dev/articles/animations-guide>
- `will-change` only on an element that stutters without it, and only while it moves.

## Quiet interactions

Choose two or three that fit. A page with all of them is restless. Values are from our pages.

| Effect | Behaviour |
|---|---|
| Moving highlight | One highlight glides from the old choice to the new one, in 550 ms. Never off in one place and on in another. |
| Changed word | The old word rolls out in 140 ms, the new one rolls in within 320 ms. The button then names the chosen plan. |
| Count up | Once, when first seen, 1.2 to 1.5 s. Write the final number in the HTML. |
| Drawn line | A gauge or an underline draws once, 1.5 s or less. |
| Words lit by reading | A paragraph brightens word by word with the scroll, and is always fully lit before it is held still. |
| Lean to the pointer | The object moves 7 to 12 px at most, only with a mouse. |
| Navigation bar | Steps back on the way down, returns after a small move up. |

Pointer effects sit behind `@media (hover: hover) and (pointer: fine)`. Nothing is available only on hover.
A pressed control answers at once, before the network does.

## The scroll film

The landing-page templates of Praxis open with a film the visitor plays by scrolling: rendered frames, drawn on a canvas, while the first screen is held in place. Use it when an object has to be seen changing. It costs megabytes and days. A still picture is the right answer more often.

To change the film in a template, read "Media" in `DESIGN.md` first: file names and the manifest are a contract with the core file.

### How it is built

```text
.hero                   as tall as the board plus the scroll run
  .stage                position: sticky; one screen; overflow: hidden
    img.start           the first state, sharp, in the HTML
    img.end             the last state, sharp, in the HTML
    canvas              the frames in between, aria-hidden
    title, action       real HTML over it
```

1. **Hold the screen** with `position: sticky`. Never stop or replace the page's own scrolling. A sticky element fails when a parent has `overflow: hidden` or `auto`; use `overflow: clip` there.
2. **Length:** 190 to 300svh of extra scroll on a desktop, 150 to 240svh on a phone. Leave the first 2 to 5% and the last 10 to 20% still, so both ends rest.
3. **Pin only where the composition fills the screen:** `(max-width: 700px), (min-aspect-ratio: 5/4)`. On an upright tablet the first screen scrolls as usual, and the button plays the film in place.
4. **Position to frame.** Read the scroll once per animation frame and ease the shown position towards it by 20% per frame, because wheel steps are coarse. When it comes to rest, settle on a whole frame: a blend of two frames is soft.
5. **Blend neighbours.** Between two frames draw both (`globalAlpha` 1 - t and t, the second with `globalCompositeOperation = "lighter"`). A slow scroll is then smooth with half the frames. For a fast movement keep every frame, because blending shows it double.
6. **Uneven frames.** Keep many frames where much happens and few where little does. A manifest lists the place of each file in the film; scroll maps to the place, not to the file number.
7. **Sharp ends.** The stills are the ends of the film. Swap to them without a dip in brightness.
8. **Also play it on click.** The button moves the page through the same scroll range. `wheel`, `touchstart`, `pointerdown` and `keydown` cancel it at once. Escape goes back where that makes sense.
9. **One loop** reads the scroll and writes the page, and stops when nothing changes. Everything it starts (listeners, frames, timers, loads) ends when the component goes away.
10. **Ignore resizes that change only the height** on touch screens. The address bar causes them, and the page would jump.

### Loading

- The start still is in the HTML with `fetchpriority="high"`. The page can be read and used before any frame arrives.
- After the page's `load` event, fetch the manifest, then the frames from coarse to fine: every 8th, 4th, 2nd, then the rest, six at a time. An early scroll already has a film.
- Decode each picture (`image.decode()`) before it is drawn, or the first pass stutters.
- Until about seven frames are there, show the stills. If a frame is missing, draw the nearest one.
- With `navigator.connection?.saveData` true, load no film. Not every browser has it, so treat it as an extra: <https://developer.mozilla.org/en-US/docs/Web/API/NetworkInformation/saveData>.

### Budgets

| | Aim | What our ten pages ship |
|---|---|---|
| Frames, desktop | 60 to 100 | 42 to 118 |
| Desktop set, 1600px wide | 5 MB | 3.1 to 6.6 MB |
| Phone set | 1.5 MB, about half the frames | 1.0 to 1.9 MB |
| First screen before the film | 500 KB | |
| Smoothness | 60 frames a second on a full scroll | |

- The phone gets its own set, made for portrait, not the desktop set scaled down.
- WebP frames keep transparency, so the page can show through. If the ground is part of the picture, a video is lighter: in one test the same film was 19 MB as WebP frames and 3 to 6.5 MB as H.264. It needs a key frame every 5 frames or fewer to scrub well. Test it in Safari before you commit to it.

### Around the film

- Text steps aside while the object acts, and returns to the same place.
- After a pinned part, leave a pause for reading: the first 30% of the hold, before the next movement starts.
- A moving edge never cuts through a text that is being read. The heading appears after the edge has passed.
- A link to `#features` must land where the section is readable, not where its pinned container starts. Compute the stop, and use the same one for a direct link and for the back button.

## Reduced motion

Some visitors get dizzy or sick from large movement. When they ask for less, the page is still.

- Put all motion under one class that is set only when it is wanted, so stillness is the default and a missing script is harmless:

```html
<script>
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) document.documentElement.classList.add("fx");
</script>
```

```css
.fx .card { opacity: 0; transform: translateY(1rem); transition: opacity .5s, transform .5s; }
.fx .card.in { opacity: 1; transform: none; }
```

  In the `<head>` this runs before the first paint, so nothing flashes. It needs a fallback: if the page's own script never starts, remove `fx` after a few seconds, or the cards stay hidden.
- In Tailwind write `motion-safe:animate-entrance`, or `motion-reduce:transition-none` on a single control.
- With reduced motion: no pinning, no hidden content, no counting, no parallax, no smooth scrolling. Show the final state, or the first and last picture one under the other. Controls still work and change at once.
- A short fade or a colour change may stay. A loading indicator may stay if it shows real work; prefer a text or a pulse in opacity.
- Anything that moves by itself for more than five seconds beside other content needs a pause control, for everybody (WCAG 2.2.2). Nothing flashes more than three times a second (2.3.1).

## What not to do

- No fade-up on every block. The page feels slow, and a fast scroller sees blank space.
- No scroll hijacking: no snapping between full screens, no changed scroll speed, no smooth-scroll library.
- No custom cursor. No endless decoration: floating blobs, moving gradients, bouncing arrows.
- No loading screen in front of a page that could already be read.
- No content that exists only after an animation has run.
- No autoplaying sound.
- No animation library for a few transitions. Plain CSS and one script did all ten pages. If the project already has a library, use it and do not add another.

## Checks

- [ ] `look.mjs --stops 8` shows no empty or half-hidden screen, and no motion with reduced motion on.
- [ ] Scroll slowly, fast, backwards, and stop in the middle: the picture is sharp and the text readable each time.
- [ ] Press the button that plays the film, then turn the wheel: the page follows you at once.
- [ ] Reload in the middle of the page and at a `#section` link: both land right.
- [ ] Turn off JavaScript: the content is all there.
- [ ] Record a scroll in the browser's performance panel with the processor slowed 4 times: no long gaps between frames.
- [ ] Leave the page and come back in a single-page app: no doubled listeners, no errors.
- [ ] Try it in Safari and on one real phone. If you cannot, tell the person.
