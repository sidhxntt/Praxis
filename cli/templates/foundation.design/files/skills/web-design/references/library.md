<!-- construct-placeholder: temporary content, replace before release -->

# Techniques the library proved

These come from the Construct Design library: each one was built from a real
reference, checked side by side over several rounds, and kept because it
works. They are recipes with numbers, not looks to copy. Borrow the technique;
the words, names and pictures stay your own.

If the Construct Design MCP is connected, `design_guide` with topic
`library` holds the newest of these (it grows with every design added), and
every `get_design` result ends with "Why it works" for that design.

## 1. Plant the product in a photograph (Tessel)

The product's window stands IN the landscape instead of floating over it.

- Three layers, back to front: the photo plate (sky and far hills), the app
  window, then a **separate transparent cut-out** of the near foreground
  (a treeline, a dune, a wall). Generate the cut-out with
  `image.mjs --transparent`; never try to mask it out of the plate.
- The foreground covers the window from about 70% of the hero's height at
  the sides to about 82% in a central dip, so the window's top half and its
  key action stay clear.
- **Grade the photo to the brand.** Generated dusk comes back orange.
  Desaturate the sky 55 to 65% and the land about 40%, push the top toward
  the brand hue and darken it, then add a faint warm glow on the horizon
  right behind the window, where it helps.
- A light serif over it needs its display optical size and negative
  tracking (for example Fraunces 300, `font-variation-settings: "opsz" 144`,
  `letter-spacing: -0.045em`, line height 1.0). A regular-weight serif at
  the same size looks heavy and cheap.
- Size the whole UI with one unit:
  `--u: min(100cqw / 1440, 100cqh / 900)` and every value as
  `calc(n * var(--u))`. On a phone change only `--u` and crop to the
  working part of the window instead of shrinking all of it.
- A workflow that runs itself: two copies of each connector, grey
  underneath and the accent on top drawn in with `pathLength="1"` and a
  moving `stroke-dashoffset`, plus a 3 to 4px dot with a soft halo riding
  the path (`getPointAtLength`). 420 to 780 ms per connector, 650 to 950 ms
  per node.

## 2. A portrait printed as a dot screen (Orla)

- **A soft duotone base, then the dots at partial alpha.** Draw the photo
  slightly blurred as a duotone (ink colour to a light tint), then the dot
  screen on top at about 80% alpha. Dots alone read as newsprint.
- Numbers that look printed: a 45 degree grid, cell about the card width
  divided by 65 (3 to 4px), radius = cell x (0.04 + 0.5 x luminance)
  capped at 0.74 cell, luminance levelled from the 4th to the 99th
  percentile. One path and one `fill()` per card.
- Redraw only what is near the centre of attention, at 30 fps; the rest is
  a still.
- **Cards on the inside of a ring:** `x = R sin a`, `z = R (1 - cos a)`,
  `rotateY(-a)`, a step of about 14 degrees, perspective near 5.4 card
  widths with its origin at the cards' feet, so near cards grow upward.
  Past the second slot, fade the print into frosted glass instead of hiding
  the card.
- **Light streaks that read as light:** draw them at a third of the
  resolution and let CSS scale them up with a 1.2px blur, additive blending
  (`globalCompositeOperation = "lighter"`), a white core on the thick ones.
  Full-resolution lines look like interface.

## 3. Show a product as a board (Ondo)

- The app window about 86% wide and 65% tall on a cool mid-grey, square
  corners; tiny caps labels near the top, thin L-shaped ticks just outside
  the corners, three short paragraphs below. It reads as an award board,
  not a screenshot. On a phone, drop the board to a thin grey edge.
- **A live card rises, it does not zoom.** Every card in the rail keeps the
  same width with bottoms aligned; the live one only gets taller, and its
  photo stops short so the caption sits under it, never on it.
- Big light captions over tiny wide labels: 400 white for who, 300 at 42%
  white for what; labels around 9.5px at 0.26em. Scale makes the hierarchy.
- One saturated paper colour per portrait (orange, cobalt, acid green)
  makes a rail of different people one family. Let the one soft light
  behind the nav take the live card's colour.
- **An endless carousel without clones:** one position number on a spring,
  written to one CSS variable; render the cards within three of it, keyed
  by absolute index (data = index mod n); flip which card is live at the
  halfway point.

## 4. Traps the builders fell into

- **A container query never styles its own container.** `container-type`
  on the root, the variables the query changes on its first child
  (phone.md). Two builders lost a round to this on the same day.
- A reset like `.root p { padding: 0 }` beats a pill's own padding on
  specificity. Write resets inside `:where()`.
- Generate pictures one at a time, and open each one: two generations at
  once have come back with each other's picture.
