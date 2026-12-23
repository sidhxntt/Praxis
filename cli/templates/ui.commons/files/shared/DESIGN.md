---
version: "alpha"
name: "Commons"
description: "A guide to a city's parks drawn as a lawn seen from above, a grainy flat illustration where the afternoon carries on by itself."
colors:
  background: "#fbf6e6"
  foreground: "#1f4a1b"
  primary: "#1f4a1b"
  primary-foreground: "#ffffff"
  secondary: "#ffffff"
  secondary-foreground: "#1f4a1b"
  muted: "#f6ecd6"
  muted-foreground: "#4d6b47"
  card: "#ffffff"
  card-foreground: "#1f4a1b"
  border: "#e8dcc0"
  ring: "#1f4a1b"
typography:
  display:
    fontFamily: "Figtree"
    fontSize: "46px"
    fontWeight: 600
    lineHeight: 1.06
    letterSpacing: "-0.03em"
  headline-lg:
    fontFamily: "Figtree"
    fontSize: "36px"
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: "-0.03em"
  headline-md:
    fontFamily: "Figtree"
    fontSize: "22px"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.02em"
  body-lg:
    fontFamily: "Figtree"
    fontSize: "17px"
    fontWeight: 500
    lineHeight: 1.42
  body-md:
    fontFamily: "Figtree"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.55
  label-md:
    fontFamily: "Figtree"
    fontSize: "14px"
    fontWeight: 600
    lineHeight: 1
  label-sm:
    fontFamily: "Figtree"
    fontSize: "12px"
    fontWeight: 600
    lineHeight: 1.3
  phone:
    display:
      fontFamily: "Figtree"
      fontSize: "28px"
      fontWeight: 600
      lineHeight: 1.06
      letterSpacing: "-0.03em"
    headline-lg:
      fontFamily: "Figtree"
      fontSize: "26px"
      fontWeight: 600
      lineHeight: 1.1
      letterSpacing: "-0.03em"
    headline-md:
      fontFamily: "Figtree"
      fontSize: "19px"
      fontWeight: 600
      lineHeight: 1.25
      letterSpacing: "-0.02em"
    body-lg:
      fontFamily: "Figtree"
      fontSize: "15px"
      fontWeight: 500
      lineHeight: 1.42
rounded:
  sm: "8px"
  control: "99px"
  surface: "20px"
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
    timingFunction: "cubic-bezier(.2,.8,.2,1)"
  surface-enter:
    duration: "300ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(.2,.8,.2,1)"
  entrance:
    duration: "600ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(.5,0,.3,1)"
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

# Commons: a lawn seen from above

> The design system of the Commons hero, carried to every page of the site. The YAML front matter is the normative token set in the open DESIGN.md format (`version: alpha`); `app/theme.css` or `src/theme.css` or `src/styles/theme.css` holds the same tokens as CSS variables and a Tailwind v4 theme, imported by `app/globals.css` or `src/index.css` or `src/styles/global.css` or `src/styles.css`. Change a token in both places.

## Overview

Build the first screen of "Commons", a guide to a city's parks, lawn by lawn. The page IS a lawn on a summer afternoon, seen from straight above and drawn as a flat, grainy editorial illustration. No photograph, no cut paper, no 3D. Over it lies a quiet white nav; the words sit in the shade of a tree that stands just outside the picture, bottom left. The afternoon goes on by itself from the first frame.

The hero is the first screen: `components/Commons.tsx` in Next.js, `src/components/Commons.tsx` in Vite, `src/components/Commons.vue` in Vue, `src/components/Commons.astro` in Astro, `src/app/components/commons.ts` in Angular (`.jsx` in JavaScript; each a thin wrapper around `commons-core.ts` beside it, `.js` in JavaScript, which holds the markup, the CSS and the scene). Everything after it is built from the tokens below, so a second page reads as the same site: a sunny park guide. Figtree in deep green on cream paper, white pill controls, flat grainy illustration and soft greens from the lawn.

## Colors

| Token | Value | CSS variable | Tailwind | Use |
| --- | --- | --- | --- | --- |
| `background` | `#fbf6e6` | `--background` | `bg-background` | Page background for every section after the hero. |
| `foreground` | `#1f4a1b` | `--foreground` | `text-foreground` | Body text and headings on the background. |
| `primary` | `#1f4a1b` | `--primary` | `bg-primary` | Deep lawn green: the main action's icon disc and solid buttons. |
| `primary-foreground` | `#ffffff` | `--primary-foreground` | `text-primary-foreground` | Text and icons on primary. |
| `secondary` | `#ffffff` | `--secondary` | `bg-secondary` | Secondary buttons and solid chips. |
| `secondary-foreground` | `#1f4a1b` | `--secondary-foreground` | `text-secondary-foreground` | Text and icons on secondary. |
| `muted` | `#f6ecd6` | `--muted` | `bg-muted` | Alternate section background, quiet panels and inputs. |
| `muted-foreground` | `#4d6b47` | `--muted-foreground` | `text-muted-foreground` | Captions, metadata and secondary text on the background. |
| `card` | `#ffffff` | `--card` | `bg-card` | Raised surfaces: cards, popovers, dialogs. |
| `card-foreground` | `#1f4a1b` | `--card-foreground` | `text-card-foreground` | Text on card. |
| `border` | `#e8dcc0` | `--border` | `border-border` | Hairlines, dividers and input borders. |
| `ring` | `#1f4a1b` | `--ring` | `ring-ring` | Keyboard focus ring. |

## Typography

- **Display** (`font-display`): Figtree, self-hosted in `public/fonts/figtree/` (OFL-1.1). Fallback: `ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`.
- **Body** (`font-sans`): Figtree, self-hosted in `public/fonts/figtree/` (OFL-1.1). Fallback: `ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`.
- **Mono** (`font-mono`): the system monospace, `ui-monospace, SFMono-Regular, Menlo, monospace`. Nothing to download.

Each level is a utility class (`type-<level>`) that sets family, size, line height, tracking and weight together; `text-<level>` sets the size alone. Sizes are fluid between the phone value (390px wide) and the desktop value (1440px).

| Level | Class | Family | Size (phone → desktop) | Weight | Line height | Tracking | Use |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `display` | `type-display` | Figtree | 28px → 46px | 600 | 1.06 | -0.03em | Page titles. |
| `headline-lg` | `type-headline-lg` | Figtree | 26px → 36px | 600 | 1.1 | -0.03em | Section headings. |
| `headline-md` | `type-headline-md` | Figtree | 19px → 22px | 600 | 1.25 | -0.02em | Park names, card titles. |
| `body-lg` | `type-body-lg` | Figtree | 15px → 17px | 500 | 1.42 | 0 | Lead line. |
| `body-md` | `type-body-md` | Figtree | 16px | 400 | 1.55 | 0 | Running text. |
| `label-md` | `type-label-md` | Figtree | 14px | 600 | 1 | 0 | Buttons, chips, nav. |
| `label-sm` | `type-label-sm` | Figtree | 12px | 600 | 1.3 | 0 | Map labels and metadata. |

## Layout

- Spacing steps of 4px: `xs` 4px, `sm` 8px, `md` 16px, `lg` 24px, `xl` 40px, `2xl` 64px (Tailwind's own scale, `p-1` = 4px, covers these).
- Side gutter `px-gutter`: 20px on a phone to 44px at 1440px. Section rhythm `py-section`: 64px to 120px.
- Content width `max-w-content` (1200px), centred with `mx-auto`.

## Shapes

| Token | Value | Tailwind | Use |
| --- | --- | --- | --- |
| `sm` | 8px | `rounded-sm` | Small marks, tags, thumbnails. |
| `control` | 99px | `rounded-control` | Buttons, inputs, chips. |
| `surface` | 20px | `rounded-surface` | Cards, panels, dialogs. |
| `full` | 9999px | `rounded-full` | Avatars, dots, round icon buttons. |

## Motion

| Token | Duration | Easing | Tailwind | Use |
| --- | --- | --- | --- | --- |
| `state-change` | 200ms | `cubic-bezier(.2,.8,.2,1)` | `duration-(--duration-state-change) ease-state-change` | Hover, press and focus feedback on controls. |
| `surface-enter` | 300ms | `cubic-bezier(.2,.8,.2,1)` | `duration-(--duration-surface-enter) ease-surface-enter` | Menus, popovers and panels appearing. |
| `entrance` | 600ms | `cubic-bezier(.5,0,.3,1)` | `duration-(--duration-entrance) ease-entrance` | A heading or block arriving once, as the hero's copy does. |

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
- Pictures are flat, grainy illustrations seen from above, not photographs; greens come from the lawn (#a4c03a) and one coral (#e4553a) is kept for small accents.
- Controls are white pills with green ink; the main button carries a round ink disc with an arrow.

## Customising the hero

`components/Commons.tsx` in Next.js, `src/components/Commons.tsx` in Vite, `src/components/Commons.vue` in Vue, `src/components/Commons.astro` in Astro, `src/app/components/commons.ts` in Angular (`.jsx` in JavaScript; each a thin wrapper around `commons-core.ts` beside it, `.js` in JavaScript, which holds the markup, the CSS and the scene) takes these props. Pass them where the page renders it (`app/page.tsx` in Next.js, `src/App.tsx` in Vite, `src/App.vue` in Vue, `src/pages/index.astro` in Astro, `src/app/app.ts` in Angular). Pictures live in `public/design/websites/` (see `NOTICE`: their licence is not yet confirmed); fonts in `public/fonts/`.

| Prop | Type | Default | What it changes |
| --- | --- | --- | --- |
| `brand` | `string` | `"C."` | the letter mark |
| `title` | `string` | `"Somewhere to lie down, / ten minutes from anywhere."` | the headline, " / " breaks the line |
| `lede` | `string` | `"Every lawn in the city, with its shade, its crowd and its closing time. Pick a patch of grass and go."` | the line under it |
| `cta` | `string` | `"Open the map"` | the button |
| `chip` | `string` | `"Sunny until 19:40"` | the chip in the nav |
| `search` | `string` | `"Find a lawn near you"` | the search field's placeholder |
| `park` | `string` | `"Parco Sempione · east lawn"` | bottom label, the lawn you are over |
| `people` | `number` | `214` | how many are here now (it ticks) |
| `shade` | `string` | `"shade until 16:10"` | bottom label |
| `lawn` | `string` | `"#a4c03a"` | the colour of the grass |
| `pace` | `number` | `1` | how fast the afternoon goes, 0.6 to 1.6 |
| `reader` | `string` | `` `${BASE}reader.webp` `` | the twelve cut-outs (transparent) |
| `sleeper` | `string` | `` `${BASE}sleeper.webp` `` | the twelve cut-outs (transparent) |
| `eater` | `string` | `` `${BASE}eater.webp` `` | the twelve cut-outs (transparent) |
| `cyclist` | `string` | `` `${BASE}cyclist.webp` `` | the twelve cut-outs (transparent) |
| `bike` | `string` | `` `${BASE}bike.webp` `` | the twelve cut-outs (transparent) |
| `dog` | `string` | `` `${BASE}dog.webp` `` | the twelve cut-outs (transparent) |
| `playera` | `string` | `` `${BASE}playera.webp` `` | the twelve cut-outs (transparent) |
| `playerb` | `string` | `` `${BASE}playerb.webp` `` | the twelve cut-outs (transparent) |
| `flyer` | `string` | `` `${BASE}flyer.webp` `` | the twelve cut-outs (transparent) |
| `child` | `string` | `` `${BASE}child.webp` `` | the twelve cut-outs (transparent) |
| `cards` | `string` | `` `${BASE}cards.webp` `` | the twelve cut-outs (transparent) |
| `sunbather` | `string` | `` `${BASE}sunbather.webp` `` | the twelve cut-outs (transparent) |
| `sound` | `boolean` | `false` | a soft pop when you throw the ball |
| `onCta` | `() => void` | — | called when the button is pressed |
| `onSearch` | `(text: string) => void` | — | called with the text when the search is sent |

```tsx
<Commons />
<Commons lawn="#6fb35a" pace={1.3} park="Villa Borghese · the pine lawn" />
```

`sound` is off by default. Turn it on only if the site owner wants interface sounds; even then the hero stays silent until the visitor interacts, and always when `<html data-cd-mute="1">`.

## Do's and Don'ts

- Do keep body text and its background at WCAG AA contrast (4.5:1); the token pairs in the front matter meet it.
- Do build new pages from the tokens and the `type-*` classes so they match the first screen.
- Don't load fonts from a third-party CDN; add new families to `public/fonts/` with their licence.
- Don't introduce new colours, radii or easings without adding them to the tokens here and in the theme.

## Hero reference

The full brief of the Commons hero: how its first screen is built, layer by layer.

### The pictures

Twelve cut-outs with a transparent ground, generated as two sheets of six and split by connected alpha regions (then the outer half pixel of alpha is eroded so no pale fringe shows on the grass). Each is 200 to 600 px on its long side, WebP with alpha.

Style paragraph used for both sheets:

> Flat editorial vector illustration with a fine risograph grain texture, in the manner of a modern magazine illustration: simple flat colour shapes, no outlines, no gradients, no 3D, no paper, no drop shadows, no cast shadows. Limited palette: navy blue, cream white, tomato red, mustard yellow, sky blue, warm pink, and three skin tones, black and dark-brown hair. Every figure is seen from DIRECTLY ABOVE (bird's-eye view, as if from a drone looking straight down at people on a lawn), small simple faces or no faces, long simple limbs. Fully transparent background, a tidy 3 by 2 grid with wide gaps, nothing touching.

Sheet 1: a woman on her back reading a book held above her chest (tomato dress); a man asleep with an open newspaper over his face; someone cross-legged eating a sandwich, a thermos by the knee (mustard sweater); a cyclist on his back, hands behind his head, one knee up; a bicycle lying on its side (tomato frame); a white dog with a brown patch at full stretch.
Sheet 2: a badminton player lunging right, racket arm out; a second one reaching left; someone leaning back holding a kite spool, looking up (tomato jacket); a small child with both arms out (pink shirt, two pigtails); two friends facing each other playing cards; a sunbather face down with headphones (mustard shorts).

Everything else is drawn in code: the grass, the path, the blanket, the towel, the hat, the hoop, the ball, the shuttlecock, the kite and every shadow.

### Layers, back to front

1. Grass: flat `#a4c03a`. An SVG on top (viewBox 1600×1000, slice): five large flat ellipses a little lighter (grass mixed 18% with `#f3f08a`, 40% opacity), about 190 pairs of short blade strokes (grass mixed 30% with `#2a6a1a`, 1.5 px), about 50 daisies in loose groups (cream `#fbf6e6` dot, `#f0c23c` centre). All from one seeded generator so server and browser agree.
2. A gravel path across the bottom right corner: a 48 px cream band `#eadab0` with a darker rim `#d9c48d` and two rows of pebble dots. Box 30cqi × 33cqi anchored bottom right.
3. On the grass: a striped blanket (cream `#f6ecd6`, sky `#6fa5d8`, navy ends `#2c4a8a`, 10.4cqi wide, turned −8°) with a straw hat on its corner; a tomato towel with cream bands.
4. Ground shadows of the ball and the shuttlecock (flat discs in the cast colour).
5. The hoop: a tomato ring with cream dashes, 5cqi, under the child (so her arms are over it).
6. The eleven people. Each casts a HARD flat shadow down and to the left: `drop-shadow(-.4cqi .48cqi 0 cast)` where cast = grass mixed 44% with `#1b4a12`. The shadow is on the outer box and the turn on the inner one, so every shadow points the same way.
7. The dog, then the ball (a real button), then the shuttlecock.
8. The tree's shadow, `mix-blend-mode: multiply`, fill `#8db06a`, in a box 53% × 55% anchored bottom left. A solid mass inside a superellipse (exponent 3) whose corner is the tree, 40 overlapping blobs along its edge, two rings of loose dapples beyond it, and 16 white ellipses near the edge as holes of light (white is neutral under multiply). It lies over everything under the tree, people included.
9. Two cloud shadows: three soft radial gradients each, `rgba(38,84,22,.2)`, 56cqi wide.
10. The kite's shadow (a flat diamond, multiply), the string (1 px white line from the spool to the kite's lower tip), the kite (four flat quarters: tomato `#e4553a`, cream, mustard `#e9b53a`, navy, with a tail of three bows).
11. Grain over all of it: fractal noise, multiply, 55%.
12. The page.

Desktop positions (centre x%, y%, turn, width in cqi): reader 14.2, 31.5, −8°, 5.5 · eater 26, 45, 14°, 6 · player A 37.5, 27, 10.4 · player B 60.5, 23.5, 11.4 · cyclist 73.5, 27.5, 62°, 5.1 · bike 83.5, 19.5, −12°, 7.8 · kite flyer 89, 43, −18°, 4.7 · child 46, 50, 6.6 · card players 80.5, 68, −14°, 11.2 · sunbather 61, 80.5, 82°, 4.8 · sleeper 41, 66, −62°, 6.2 (in the shade).

### The page

Typeface Figtree (400 to 700). All text white except inside white pills, where it is `#1f4a1b`.

- Nav, 2.6cqi from the top, 4.4cqi from the sides: mark "C." (700, 1.95cqi) · links Parks, Today, Map (600, 1.06cqi, 4.2cqi apart) · pushed right: a white chip "Sunny until 19:40" with a pulsing yellow dot · a white search field, 23cqi wide, 1.5 px white border and a soft white ring, placeholder "Find a lawn near you", a magnifier at its right.
- Bottom left, in the shade: headline "Somewhere to lie down, / ten minutes from anywhere." (600, 2.72cqi, tracking −0.03em, line height 1.06) · lede "Every lawn in the city, with its shade, its crowd and its closing time. Pick a patch of grass and go." (500, 1.06cqi, 92% white) · white pill button "Open the map" with a dark round arrow.
- Footer row, 4.1% from the bottom: "Parco Sempione · east lawn" — hairline — "214 people here now" (the number is tabular and ticks) — hairline — "shade until 16:10". 600, 0.88cqi.

### Motion

Everything runs with no pointer, from the first frame. A `pace` number (0.6 to 1.6) scales all of it.

- Tree shadow: the mass turns ±0.4° in 9 s, the edge blobs ±1° in 6.4 s, the two rings of dapples ±1.8° in 4.9 s and 5.7 s the other way, the holes in 5.3 s, all about the bottom left corner, ease-in-out, alternating. The whole shadow also grows from 0.985 to 1.045 over 38 s and back (it creeps).
- Clouds: each crosses left to right in 18 s, linear; the second starts 9 s later, so one passes every 9 s.
- Kite: a figure of eight, x = sin(ωt)·6.5%, y = sin(2ωt + 0.6)·7.5%, period 12.5 s; it turns 16° ± 11°; its shadow follows 4.6cqi left and 6cqi down; the tail swings ±17° in 1.7 s; the flyer leans in held steps of 4°.
- Shuttlecock: 1.2 s each way between the two racket heads, on an arc 20% of the distance high (drawn higher, 1.3× bigger at the top, its shadow sliding on the grass). The hitter holds three poses (13°, 5°, 0°), the other winds up (−4°, −11°).
- Dog and ball, a loop of about 8 s: the child throws (poses −15°, 9°, 0°); the ball flies 1.45 s with three hops (heights 1, 0.36, 0.12 of 5.2cqi), spinning; the dog turns in 0.3 s, runs out at about 30cqi a second with a two-pose gallop at 7 Hz (stretch 1.04, gather 0.86), wags at the ball, turns, carries it back, the ball hops to her hand in 0.4 s, 1.25 s of wagging, then the next of three spots.
- Small lives: the hoop circles her waist every 0.9 s; the reader turns a page every 4.6 s (the right page folds over the spine); the sleeper's chest rises 3% every 4.2 s; the eater and the cyclist nod in held poses; two notes rise from the headphones.
- The count changes every 2.3 s by one or two.

Pointer: people within 8.5cqi of it turn 6° and grow 5% in two held steps. Press the ball (it is a button, with a wide hit area): it is thrown from wherever it is to the farthest of the three spots, with a soft pop (sine 540 → 230 Hz, 130 ms; silent before a gesture and when the page is muted), and the dog goes after it. The child's own throws wait six seconds after a press or a key.

Paused off screen and in a hidden tab. Reduced motion: one finished frame, nothing loops; pressing the ball still moves the ball and the dog, at once.

### Phone (390 × 844)

A tall crop of the same lawn with six of the people: the two players across the top (30 and 33cqi wide), the reader on her blanket at the left, the child with her hoop and the dog at the right, the sleeper lying across under the blanket, the kite flyer at the right edge with the kite over the middle. No path, no cyclist, no card players, no sunbather. The shade lies across the whole bottom (126% × 45%) with the headline (7.3cqi), the lede, the button and the first two footer labels in it. The nav is the mark, the chip and a round white search key that opens into a field when focused.
