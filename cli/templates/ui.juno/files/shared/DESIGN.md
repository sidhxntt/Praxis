---
version: "alpha"
name: "Juno"
description: "A designer's portfolio as a page of her notebook, with polaroids and notes stuck on lined paper that visitors can pick up."
colors:
  background: "#f1f2ee"
  foreground: "#17181a"
  primary: "#17181a"
  primary-foreground: "#ffffff"
  secondary: "#ffffff"
  secondary-foreground: "#17181a"
  muted: "#fdfdfb"
  muted-foreground: "#55575c"
  card: "#ffffff"
  card-foreground: "#17181a"
  border: "#d9dad5"
  ring: "#2f6bff"
typography:
  display:
    fontFamily: "Inter Tight"
    fontSize: "37px"
    fontWeight: 600
    lineHeight: 1.16
    letterSpacing: "-0.022em"
  headline-lg:
    fontFamily: "Inter Tight"
    fontSize: "32px"
    fontWeight: 600
    lineHeight: 1.16
    letterSpacing: "-0.022em"
  headline-md:
    fontFamily: "Inter Tight"
    fontSize: "21px"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.015em"
  body-lg:
    fontFamily: "Inter Tight"
    fontSize: "17px"
    fontWeight: 400
    lineHeight: 1.45
  body-md:
    fontFamily: "Inter Tight"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.5
  label-md:
    fontFamily: "Silkscreen"
    fontSize: "11px"
    fontWeight: 400
    lineHeight: 1
    letterSpacing: "0.08em"
  label-sm:
    fontFamily: "Silkscreen"
    fontSize: "10px"
    fontWeight: 400
    lineHeight: 1.2
    letterSpacing: "0.06em"
  phone:
    display:
      fontFamily: "Inter Tight"
      fontSize: "28px"
      fontWeight: 600
      lineHeight: 1.16
      letterSpacing: "-0.022em"
    headline-lg:
      fontFamily: "Inter Tight"
      fontSize: "26px"
      fontWeight: 600
      lineHeight: 1.16
      letterSpacing: "-0.022em"
    headline-md:
      fontFamily: "Inter Tight"
      fontSize: "18px"
      fontWeight: 600
      lineHeight: 1.25
      letterSpacing: "-0.015em"
    body-lg:
      fontFamily: "Inter Tight"
      fontSize: "15px"
      fontWeight: 400
      lineHeight: 1.45
rounded:
  sm: "0px"
  control: "0px"
  surface: "0px"
  full: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "40px"
  2xl: "64px"
  gutter: "44px"
  section: "120px"
  content-max: "1200px"
  phone:
    gutter: "20px"
    section: "64px"
motion:
  state-change:
    duration: "200ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(.3,1.5,.5,1)"
  surface-enter:
    duration: "350ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(.3,1.5,.5,1)"
  entrance:
    duration: "500ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(.2,.8,.2,1)"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.primary-foreground}"
    typography: "{typography.label-md}"
    rounded: "{rounded.control}"
    padding: "12px"
    height: "44px"
  button-secondary:
    backgroundColor: "{colors.secondary}"
    textColor: "{colors.secondary-foreground}"
    typography: "{typography.label-md}"
    rounded: "{rounded.control}"
    padding: "12px"
    height: "44px"
  button-outline:
    backgroundColor: "{colors.background}"
    textColor: "{colors.foreground}"
    typography: "{typography.label-md}"
    rounded: "{rounded.control}"
    padding: "12px"
    height: "44px"
  card:
    backgroundColor: "{colors.card}"
    textColor: "{colors.card-foreground}"
    rounded: "{rounded.surface}"
    padding: "24px"
  section-muted:
    backgroundColor: "{colors.muted}"
    textColor: "{colors.foreground}"
  caption:
    backgroundColor: "{colors.background}"
    textColor: "{colors.muted-foreground}"
    typography: "{typography.label-sm}"
  input:
    backgroundColor: "{colors.background}"
    textColor: "{colors.foreground}"
    typography: "{typography.body-md}"
    rounded: "{rounded.control}"
    height: "44px"
  divider:
    backgroundColor: "{colors.border}"
    height: "1px"
  focus-ring:
    backgroundColor: "{colors.ring}"
    width: "2px"
---

# Juno — a designer's portfolio as a page of her notebook (hero, one screen)

> The design system of the Juno hero, carried to every page of the site. The YAML front matter is the normative token set in the open DESIGN.md format (`version: alpha`); `app/theme.css` or `src/theme.css` or `src/styles/theme.css` holds the same tokens as CSS variables and a Tailwind v4 theme, imported by `app/globals.css` or `src/index.css` or `src/styles/global.css` or `src/styles.css`. Change a token in both places.

## Overview

Build the first screen of a product designer's portfolio. It is a sheet of pale lined paper with things stuck on it, and the whole point is that you can pick those things up. No scrolling, no sections: one screen, 1440×900 on desktop, recomposed at 390×844.

The hero is the first screen: `components/Juno.tsx` in Next.js, `src/components/Juno.tsx` in Vite, `src/components/Juno.vue` in Vue, `src/components/Juno.astro` in Astro, `src/app/components/juno.ts` in Angular (`.jsx` in JavaScript; each a thin wrapper around `juno-core.ts` beside it, `.js` in JavaScript, which holds the markup, the CSS and the scene). Everything after it is built from the tokens below, so a second page reads as the same site: a designer's notebook. Lined paper, square ink-bordered UI with Silkscreen pixel labels, a confident Inter Tight statement and handwritten asides.

## Colors

| Token | Value | CSS variable | Tailwind | Use |
| --- | --- | --- | --- | --- |
| `background` | `#f1f2ee` | `--background` | `bg-background` | Page background for every section after the hero. |
| `foreground` | `#17181a` | `--foreground` | `text-foreground` | Body text and headings on the background. |
| `primary` | `#17181a` | `--primary` | `bg-primary` | The one action colour: primary buttons, the selected state, key highlights. |
| `primary-foreground` | `#ffffff` | `--primary-foreground` | `text-primary-foreground` | Text and icons on primary. |
| `secondary` | `#ffffff` | `--secondary` | `bg-secondary` | Secondary buttons and solid chips. |
| `secondary-foreground` | `#17181a` | `--secondary-foreground` | `text-secondary-foreground` | Text and icons on secondary. |
| `muted` | `#fdfdfb` | `--muted` | `bg-muted` | Alternate section background, quiet panels and inputs. |
| `muted-foreground` | `#55575c` | `--muted-foreground` | `text-muted-foreground` | Captions, metadata and secondary text on the background. |
| `card` | `#ffffff` | `--card` | `bg-card` | Raised surfaces: cards, popovers, dialogs. |
| `card-foreground` | `#17181a` | `--card-foreground` | `text-card-foreground` | Text on card. |
| `border` | `#d9dad5` | `--border` | `border-border` | Hairlines, dividers and input borders. |
| `ring` | `#2f6bff` | `--ring` | `ring-ring` | Selection blue, as on the hero's frame handles and button icon. |

## Typography

- **Display** (`font-display`): Inter Tight, self-hosted in `public/fonts/inter-tight/` (OFL-1.1). Fallback: `ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`.
- **Body** (`font-sans`): Inter Tight, self-hosted in `public/fonts/inter-tight/` (OFL-1.1). Fallback: `ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`.
- **Mono** (`font-mono`): Silkscreen, self-hosted in `public/fonts/silkscreen/` (OFL-1.1). Fallback: `ui-monospace, SFMono-Regular, Menlo, monospace`.
- **Used inside the hero only:** Reenie Beanie (`public/fonts/reenie-beanie/`). Reuse them only the way the hero does.

Each level is a utility class (`type-<level>`) that sets family, size, line height, tracking and weight together; `text-<level>` sets the size alone. Sizes are fluid between the phone value (390px wide) and the desktop value (1440px).

| Level | Class | Family | Size (phone → desktop) | Weight | Line height | Tracking | Use |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `display` | `type-display` | Inter Tight | 28px → 37px | 600 | 1.16 | -0.022em | Page statements. |
| `headline-lg` | `type-headline-lg` | Inter Tight | 26px → 32px | 600 | 1.16 | -0.022em | Section headings. |
| `headline-md` | `type-headline-md` | Inter Tight | 18px → 21px | 600 | 1.25 | -0.015em | Project titles. |
| `body-lg` | `type-body-lg` | Inter Tight | 15px → 17px | 400 | 1.45 | 0 | Lead line. |
| `body-md` | `type-body-md` | Inter Tight | 15px | 400 | 1.5 | 0 | Running text. |
| `label-md` | `type-label-md` | Silkscreen | 11px | 400 | 1 | 0.08em | Buttons, tabs, nav (pixel face). Uppercase. |
| `label-sm` | `type-label-sm` | Silkscreen | 10px | 400 | 1.2 | 0.06em | Sizes, captions (pixel face). Uppercase. |

## Layout

- Spacing steps of 4px: `xs` 4px, `sm` 8px, `md` 16px, `lg` 24px, `xl` 40px, `2xl` 64px (Tailwind's own scale, `p-1` = 4px, covers these).
- Side gutter `px-gutter`: 20px on a phone to 44px at 1440px. Section rhythm `py-section`: 64px to 120px.
- Content width `max-w-content` (1200px), centred with `mx-auto`.

## Shapes

| Token | Value | Tailwind | Use |
| --- | --- | --- | --- |
| `sm` | 0px | `rounded-sm` | Small marks, tags, thumbnails. |
| `control` | 0px | `rounded-control` | Square: buttons, tabs and inputs are rectangles. |
| `surface` | 0px | `rounded-surface` | Square: frames, cards and polaroids. |
| `full` | 9999px | `rounded-full` | Avatars, dots, round icon buttons. |

## Motion

| Token | Duration | Easing | Tailwind | Use |
| --- | --- | --- | --- | --- |
| `state-change` | 200ms | `cubic-bezier(.3,1.5,.5,1)` | `duration-(--duration-state-change) ease-state-change` | Hover, press and focus feedback on controls. |
| `surface-enter` | 350ms | `cubic-bezier(.3,1.5,.5,1)` | `duration-(--duration-surface-enter) ease-surface-enter` | Menus, popovers and panels appearing. |
| `entrance` | 500ms | `cubic-bezier(.2,.8,.2,1)` | `duration-(--duration-entrance) ease-entrance` | A heading or block arriving once, as the hero's copy does. |

`animate-entrance` lifts a block into place once, with the `entrance` timing. Use it as `motion-safe:animate-entrance`, animate only `transform` and `opacity`, and never loop. Under `prefers-reduced-motion: reduce` nothing moves: the theme turns `animate-entrance` off and the hero shows its finished frame. Sound is off unless the hero's `sound` prop is set.

## Components

The front matter's `components` entries are the contract. The starter's `components/ui/button.tsx` (`.jsx` in JavaScript) in Next.js, `src/components/ui/button.tsx` (`.jsx` in JavaScript) in Vite, `src/components/ui/Button.vue` in Vue, `src/components/ui/Button.astro` in Astro, `src/app/components/ui/button.ts` in Angular already follows it: `bg-primary text-primary-foreground rounded-control`, with `variant="outline"` and `variant="ghost"` for quieter actions.

- **Primary button:** `bg-primary text-primary-foreground type-label-md rounded-control h-11 px-5`, hover `bg-primary/90`, focus `ring-2 ring-ring ring-offset-2`. One per section.
- **Secondary button:** `bg-secondary text-secondary-foreground`, same size and shape.
- **Outline button and inputs:** `bg-background text-foreground border border-border rounded-control h-11`.
- **Card:** `bg-card text-card-foreground rounded-surface p-6`; separate cards with space or a `border-border` hairline before reaching for a shadow.
- **Section:** `bg-background` by default, `bg-muted` to set one apart; inside, `max-w-content mx-auto px-gutter py-section`.
- **Caption and metadata:** `type-label-sm text-muted-foreground`.

## Building the rest of the site

- Keep the hero as the first screen and change its words through its props (below), not by editing the component's internals.
- Section headings use `type-headline-lg`, sub-headings `type-headline-md`, running text `type-body-md` at most 68 characters wide (`max-w-prose`).
- Use only the colour tokens. `primary` is for actions and the one highlight per screen, never for large backgrounds.
- Stack sections with `py-section`; alternate `bg-background` and `bg-muted` rather than adding borders between them.
- New components reuse `rounded-control` for anything clickable and `rounded-surface` for anything that contains content.
- Every interactive element has a visible focus state (`focus-visible:ring-2 ring-ring`) and a hit area of at least 44px.
- Square corners everywhere: buttons, frames and the nav are rectangles with 1px ink borders, like a design tool laid on lined paper.
- Small labels are Silkscreen pixel type, uppercase; handwriting (Reenie Beanie) is for asides only, never for controls.

## Customising the hero

`components/Juno.tsx` in Next.js, `src/components/Juno.tsx` in Vite, `src/components/Juno.vue` in Vue, `src/components/Juno.astro` in Astro, `src/app/components/juno.ts` in Angular (`.jsx` in JavaScript; each a thin wrapper around `juno-core.ts` beside it, `.js` in JavaScript, which holds the markup, the CSS and the scene) takes these props. Pass them where the page renders it (`app/page.tsx` in Next.js, `src/App.tsx` in Vite, `src/App.vue` in Vue, `src/pages/index.astro` in Astro, `src/app/app.ts` in Angular). Pictures live in `public/design/websites/` (see `NOTICE`: their licence is not yet confirmed); fonts in `public/fonts/`.

| Prop | Type | Default | What it changes |
| --- | --- | --- | --- |
| `name` | `string` | `"JUNO"` | the name in the frame (A–Z, 0–9) |
| `line` | `[string, string]` | `["I make software you stop noticing", "because it just works."]` | the statement, two lines |
| `cta` | `string` | `"See the work"` | the button |
| `frame` | `string` | `"#f0452e"` | the selection frame's colour |
| `paper` | `"lined" \| "grid" \| "plain"` | `"lined"` | "lined" \| "grid" \| "plain" |
| `portrait` | `string` | `"/design/websites/juno/juno.webp"` | polaroid 1 (square) |
| `street` | `string` | `"/design/websites/juno/tram.webp"` | polaroid 2 (square) |
| `desk` | `string` | `"/design/websites/juno/desk.webp"` | polaroid 3 (square) |
| `sound` | `boolean` | `false` | tiny synthesized paper sounds |
| `onCta` | `() => void` | — | called when the button is pressed |

```tsx
<Juno />
<Juno name="MIRA" frame="#2f6bff" paper="grid" />
```

`sound` is off by default. Turn it on only if the site owner wants interface sounds; even then the hero stays silent until the visitor interacts, and always when `<html data-cd-mute="1">`.

## Do's and Don'ts

- Do keep body text and its background at WCAG AA contrast (4.5:1); the token pairs in the front matter meet it.
- Do build new pages from the tokens and the `type-*` classes so they match the first screen.
- Don't load fonts from a third-party CDN; add new families to `public/fonts/` with their licence.
- Don't introduce new colours, radii or easings without adding them to the tokens here and in the theme.

## Hero reference

The full brief of the Juno hero: how its first screen is built, layer by layer.

### Pictures (three square photographs, shown as polaroids)
Generate them as real, candid 35mm snapshots with soft grain, no readable text, no logos:
1. `juno.webp` — "a woman product designer in her early thirties with short dark curly hair, mustard yellow beanie, dark green overshirt, seen in three-quarter view from behind so only her cheek shows, standing in a bright studio looking at a white wall covered with paper sketches of phone screens and pastel sticky notes with no writing, soft daylight from a window on the left, shallow depth of field".
2. `tram.webp` — "close view of a hand holding a smartphone at a tram stop in Lisbon on a bright day, the screen shows a pale map with one bold red route line and a round marker, a yellow tram passing out of focus behind, pastel tiled buildings".
3. `desk.webp` — "a designer's wooden desk by a window in warm late-afternoon light, a smartphone showing a colourful map with one route line lying on pencil wireframe sketches, a pencil, blank pastel sticky notes, a ceramic coffee cup, a roll of masking tape, three-quarter angle from above".
Export at 640 px wide.

### Type
- Pixel face for small labels: **Silkscreen** 400/700 (self-hosted, SIL Open Font License), uppercase, letter-spacing .04–.08em, 10–11 px at 1440.
- Handwriting: **Reenie Beanie** (self-hosted, SIL Open Font License), 23–30 px at 1440.
- Statement: **Inter Tight** 600, 37 px at 1440, tracking −0.022em, line-height 1.16.
- The NAME is not a font. Draw it from a pixel alphabet you define yourself: each letter is 9 rows by 6 columns (M and W 8, N 7), strokes two cells thick, corners notched by one cell, one empty column between letters. Render the lit cells as SVG rects in an `<svg viewBox="0 0 cols 9" preserveAspectRatio="none" shape-rendering="crispEdges">` so the word can be squashed and stretched and stays sharp.

### Colours
Paper `#f1f2ee`; rules `rgba(64,92,140,.13)`, one every 27 px; a faint red margin line `rgba(240,69,46,.16)` at 75 px from the left. Ink `#17181a`. Frame red `#f0452e`. Yellow `#f6d048` / tape yellow `#f6d667`. Mint `#a9e5c5`. Pink `#ff7eb0`. Blue `#2f6bff` (button icon) and `#b9cdf6` (note). Green `#37c47c`. Polaroid white `#fdfdfb`.

### Layers, top to bottom of the screen (1440×900)
1. **Nav**: a white bar with a 1 px ink hairline, 39 px high, inset 32 px from the sides, 22 px from the top. Left: a pink round button, then four pixel tabs with tiny pixel icons: HOME (yellow fill, active), ABOUT, WORK, PLAYGROUND. Right: three round buttons (yellow, pink, green, each with a dark pixel mark) and a bordered CONTACT pill.
2. **"my name is"** in handwriting, centred at y≈173, with a drawn curved underline.
3. **The selection frame**, centred, 389×150 at y≈221: a 1.7 px red rule, a half-transparent white fill, eight 11 px square handles (white, red border) on the corners and edge middles, and a red readout tag under it ("389 × 150", pixel face, white). Inside, with 14×18 px padding, the name **JUNO** in the pixel alphabet, ink.
4. **Four washi-tape labels** around the frame, each a strip with torn zigzag ends at a small angle: "MAKES THINGS" (mint, pixel face, top left), "SWEATS THE DETAILS" (yellow, pixel face, top right), "Product designer" (yellow, handwriting, left of the frame), "Lisbon, PT" (mint, handwriting, right of the frame). Three hand-drawn ink arrows curve from the labels to the frame.
5. A status line under the readout: a pulsing green dot and "OPEN TO NEW WORK FROM JANUARY" in the pixel face.
6. **The statement**, centred at y≈454, two lines: "I make software you stop noticing" + a small green target sticker, "because it just works." + a pink pixel flower. Both stickers turn slowly.
7. **The button** at y≈569: a dark rectangle, no radius, a blue square with a white pixel arrow, "SEE THE WORK" in the pixel face, a hard offset shadow (4 px, 4 px, 18% ink). Hover lifts it 1.5 px, press pushes it into its shadow.
8. **Three polaroids**, each 193 px wide (the third 176), white with a square photograph, a handwritten caption and one strip of translucent tape with torn ends across the top edge: "that's me" (left, −5°), "Tramline, 2026" (top right, +4.5°), "desk, most days" (lower right, −3°).
9. **Three torn notes** along the bottom (blue, yellow, green, torn left and right edges, small angles), each a big figure, one line and a tiny pixel caption: "3.2× more trips planned · TRAMLINE", "−41% taps to split a bill · TALLY", "11 apps shipped since 2019 · AND COUNTING".
10. **A sticker** at the lower left: a yellow twelve-point scalloped badge with an ink outline and a pixel smiley; and in handwriting "pick anything up" with a drawn arrow to it.

### Motion (one idea: the page is a desk you can touch)
- **Pick up anything** that is taped or framed (labels, polaroids, notes, sticker, the frame itself). While held it follows the pointer, casts a deeper, softer shadow and tilts with its speed (up to ±9°). On release a spring takes it home (stiffness 96, damping 11.5: one small overshoot).
- **Polaroids hang from their tape**: `transform-origin: 50% 1%`, and the angle is a pendulum driven by the hinge's horizontal acceleration: `ω += (−46·θ − 4.2·ω + a·0.0042)·dt`. They swing behind the hand and settle in about a second.
- **The frame's handles** resize it like a design tool: each of the four sides is its own spring; a handle pulls one or two sides, the name stretches with the frame, the readout counts. On release the sides return (stiffness 210, damping 13, a visible bounce). Limits: −32% to +50% wide, +70% tall.
- **Tape labels peel** on hover and focus: the label is two clipped copies of itself, the free 62% turns around the fold with `rotateY(−52deg) rotateZ(−3deg)` under a parent `perspective`, brightens 8% and uncovers a blurred shadow; 500 ms, `cubic-bezier(.3,1.5,.5,1)`.
- **Self-play** when nobody has touched it for 6 s, in a 14 s loop, silent: 0.7 s a polaroid is pulled 144 px down-left and let go; 3.1 s the frame's bottom-right handle is pulled out and let go; 5.5 s the labels peel one after another, 230 ms apart; 7.5 s the smiley winks and hops; 8.3 s the left polaroid is pulled up-right; 10.3 s a note; 11.7 s the frame's left handle.
- Everything stops off screen and in a hidden tab. Reduced motion: no self-play, no peel, no bounce (a dropped thing is simply back).
- Sound: a short noise tick on pick-up, a softer one on release, a low tap when the frame lets go; each under 60 ms and quiet, never before a user gesture.

### Keyboard
Every piece is a Tab stop with a label. Arrow keys nudge it (it springs back); on the frame the arrows push its right and bottom sides instead.

### Phone (390×844)
Nav: the pink button, HOME, WORK and CONTACT only, 39 px high. "my name is" at y≈128, the frame 242×94 at y≈174 with "MAKES THINGS" above its left corner and "Lisbon, PT" above its right. Status line under the readout. The statement at 28 px in three centred lines, the button 41 px high. At the bottom two polaroids (152 px wide) overlap, −6° and +5°, with the sticker between their top corners. The notes, the arrows, two labels and the third polaroid are left out.
