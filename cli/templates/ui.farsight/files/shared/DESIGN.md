---
version: "alpha"
name: "Farsight"
description: "A magazine of places seen from far away: seven aerial photographs turn on a ring in real 3D under a thin serif headline."
colors:
  background: "#000000"
  foreground: "#ffffff"
  primary: "#ffffff"
  primary-foreground: "#0a0a0a"
  secondary: "#111111"
  secondary-foreground: "#ffffff"
  muted: "#0a0a0a"
  muted-foreground: "#8f8f8f"
  card: "#111111"
  card-foreground: "#ffffff"
  border: "#262626"
  ring: "#ffffff"
typography:
  display:
    fontFamily: "Fraunces"
    fontSize: "54px"
    fontWeight: 300
    lineHeight: 1.085
    letterSpacing: "-0.022em"
    fontVariation: "'opsz' 144"
  headline-lg:
    fontFamily: "Fraunces"
    fontSize: "44px"
    fontWeight: 300
    lineHeight: 1.1
    letterSpacing: "-0.02em"
    fontVariation: "'opsz' 144"
  headline-md:
    fontFamily: "Fraunces"
    fontSize: "24px"
    fontWeight: 400
    lineHeight: 1.2
    letterSpacing: "-0.01em"
    fontVariation: "'opsz' 60"
  body-lg:
    fontFamily: "Inter Tight"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.4
  body-md:
    fontFamily: "Inter Tight"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.5
  label-md:
    fontFamily: "Inter Tight"
    fontSize: "14px"
    fontWeight: 600
    lineHeight: 1
    letterSpacing: "-0.005em"
  label-sm:
    fontFamily: "Inter Tight"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: 1.3
  phone:
    display:
      fontFamily: "Fraunces"
      fontSize: "40px"
      fontWeight: 300
      lineHeight: 1.085
      letterSpacing: "-0.022em"
      fontVariation: "'opsz' 144"
    headline-lg:
      fontFamily: "Fraunces"
      fontSize: "30px"
      fontWeight: 300
      lineHeight: 1.1
      letterSpacing: "-0.02em"
      fontVariation: "'opsz' 144"
    headline-md:
      fontFamily: "Fraunces"
      fontSize: "20px"
      fontWeight: 400
      lineHeight: 1.2
      letterSpacing: "-0.01em"
      fontVariation: "'opsz' 60"
    body-lg:
      fontFamily: "Inter Tight"
      fontSize: "15px"
      fontWeight: 400
      lineHeight: 1.4
rounded:
  sm: "6px"
  control: "99px"
  surface: "22px"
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
    duration: "400ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(.3,1.6,.5,1)"
  entrance:
    duration: "900ms"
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

# Farsight · magazine hero with a ring of photographs

> The design system of the Farsight hero, carried to every page of the site. The YAML front matter is the normative token set in the open DESIGN.md format (`version: alpha`); `app/theme.css` or `src/theme.css` or `src/styles/theme.css` holds the same tokens as CSS variables and a Tailwind v4 theme, imported by `app/globals.css` or `src/index.css` or `src/styles/global.css` or `src/styles.css`. Change a token in both places.

## Overview

Build the first screen of "Farsight", a quarterly magazine of places photographed from very far away (orbit, aircraft). The page is black and the pictures are its only light: seven tall aerial photographs stand on a ring in real 3D under a thin serif headline. The one in the middle faces the reader, its neighbours turn away, the outer two are slivers. The ring never stops turning, so every picture takes the middle in turn. One screen, no scroll.

The hero is the first screen: `components/Farsight.tsx` in Next.js, `src/components/Farsight.tsx` in Vite, `src/components/Farsight.vue` in Vue, `src/components/Farsight.astro` in Astro, `src/app/components/farsight.ts` in Angular (`.jsx` in JavaScript; each a thin wrapper around `farsight-core.ts` beside it, `.js` in JavaScript, which holds the markup, the CSS and the scene). Everything after it is built from the tokens below, so a second page reads as the same site: a magazine at night. Thin Fraunces headlines on pure black, small Inter Tight text, white pill actions, and photographs as the only colour.

## Colors

| Token | Value | CSS variable | Tailwind | Use |
| --- | --- | --- | --- | --- |
| `background` | `#000000` | `--background` | `bg-background` | Page background for every section after the hero. |
| `foreground` | `#ffffff` | `--foreground` | `text-foreground` | Body text and headings on the background. |
| `primary` | `#ffffff` | `--primary` | `bg-primary` | The one action colour: primary buttons, the selected state, key highlights. |
| `primary-foreground` | `#0a0a0a` | `--primary-foreground` | `text-primary-foreground` | Text and icons on primary. |
| `secondary` | `#111111` | `--secondary` | `bg-secondary` | Secondary buttons and solid chips. |
| `secondary-foreground` | `#ffffff` | `--secondary-foreground` | `text-secondary-foreground` | Text and icons on secondary. |
| `muted` | `#0a0a0a` | `--muted` | `bg-muted` | Alternate section background, quiet panels and inputs. |
| `muted-foreground` | `#8f8f8f` | `--muted-foreground` | `text-muted-foreground` | Captions, metadata and secondary text on the background. |
| `card` | `#111111` | `--card` | `bg-card` | Raised surfaces: cards, popovers, dialogs. |
| `card-foreground` | `#ffffff` | `--card-foreground` | `text-card-foreground` | Text on card. |
| `border` | `#262626` | `--border` | `border-border` | Hairlines, dividers and input borders. |
| `ring` | `#ffffff` | `--ring` | `ring-ring` | Keyboard focus ring. |

## Typography

- **Display** (`font-display`): Fraunces, self-hosted in `public/fonts/fraunces/` (OFL-1.1). Fallback: `ui-serif, Georgia, "Times New Roman", serif`.
- **Body** (`font-sans`): Inter Tight, self-hosted in `public/fonts/inter-tight/` (OFL-1.1). Fallback: `ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`.
- **Mono** (`font-mono`): the system monospace, `ui-monospace, SFMono-Regular, Menlo, monospace`. Nothing to download.

Each level is a utility class (`type-<level>`) that sets family, size, line height, tracking and weight together; `text-<level>` sets the size alone. Sizes are fluid between the phone value (390px wide) and the desktop value (1440px).

| Level | Class | Family | Size (phone → desktop) | Weight | Line height | Tracking | Use |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `display` | `type-display` | Fraunces ('opsz' 144) | 40px → 54px | 300 | 1.085 | -0.022em | Page titles, centred. |
| `headline-lg` | `type-headline-lg` | Fraunces ('opsz' 144) | 30px → 44px | 300 | 1.1 | -0.02em | Section headings. |
| `headline-md` | `type-headline-md` | Fraunces ('opsz' 60) | 20px → 24px | 400 | 1.2 | -0.01em | Place names and captions on pictures. |
| `body-lg` | `type-body-lg` | Inter Tight | 15px → 16px | 400 | 1.4 | 0 | Standfirst. |
| `body-md` | `type-body-md` | Inter Tight | 15px | 400 | 1.5 | 0 | Running text. |
| `label-md` | `type-label-md` | Inter Tight | 14px | 600 | 1 | -0.005em | Buttons and nav. |
| `label-sm` | `type-label-sm` | Inter Tight | 12px | 500 | 1.3 | 0 | Counters and metadata. |

## Layout

- Spacing steps of 4px: `xs` 4px, `sm` 8px, `md` 16px, `lg` 24px, `xl` 40px, `2xl` 64px (Tailwind's own scale, `p-1` = 4px, covers these).
- Side gutter `px-gutter`: 20px on a phone to 44px at 1440px. Section rhythm `py-section`: 64px to 120px.
- Content width `max-w-content` (1200px), centred with `mx-auto`.

## Shapes

| Token | Value | Tailwind | Use |
| --- | --- | --- | --- |
| `sm` | 6px | `rounded-sm` | Small marks, tags, thumbnails. |
| `control` | 99px | `rounded-control` | Buttons, inputs, chips. |
| `surface` | 22px | `rounded-surface` | Cards, panels, dialogs. |
| `full` | 9999px | `rounded-full` | Avatars, dots, round icon buttons. |

## Motion

| Token | Duration | Easing | Tailwind | Use |
| --- | --- | --- | --- | --- |
| `state-change` | 200ms | `cubic-bezier(.2,.8,.2,1)` | `duration-(--duration-state-change) ease-state-change` | Hover, press and focus feedback on controls. |
| `surface-enter` | 400ms | `cubic-bezier(.3,1.6,.5,1)` | `duration-(--duration-surface-enter) ease-surface-enter` | Menus, popovers and panels appearing. |
| `entrance` | 900ms | `cubic-bezier(.2,.8,.2,1)` | `duration-(--duration-entrance) ease-entrance` | A heading or block arriving once, as the hero's copy does. |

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
- Photographs are portrait 2:3 with rounded corners and a 1px inner white hairline, on pure black.
- Headlines are thin Fraunces at a large optical size, centred; everything else is small Inter Tight.

## Customising the hero

`components/Farsight.tsx` in Next.js, `src/components/Farsight.tsx` in Vite, `src/components/Farsight.vue` in Vue, `src/components/Farsight.astro` in Astro, `src/app/components/farsight.ts` in Angular (`.jsx` in JavaScript; each a thin wrapper around `farsight-core.ts` beside it, `.js` in JavaScript, which holds the markup, the CSS and the scene) takes these props. Pass them where the page renders it (`app/page.tsx` in Next.js, `src/App.tsx` in Vite, `src/App.vue` in Vue, `src/pages/index.astro` in Astro, `src/app/app.ts` in Angular). Pictures live in `public/design/websites/` (see `NOTICE`: their licence is not yet confirmed); fonts in `public/fonts/`.

| Prop | Type | Default | What it changes |
| --- | --- | --- | --- |
| `brand` | `string` | `"Farsight"` | the wordmark |
| `cta` | `string` | `"Subscribe"` | the button in the nav |
| `places` | `Place[]` | `PLACES` | the pictures: { slug, src, title: [line, line], hue } |
| `pace` | `number` | `1` | how fast the ring travels (1 = a picture every 2.2 s) |
| `glow` | `number` | `1` | how much light the pictures throw (0.4 to 1.6) |
| `turn` | `number` | `1` | how far the side cards turn away (0.7 to 1.2) |
| `sound` | `boolean` | `false` | a tiny tick as a picture passes under your hand |
| `onCta` | `() => void` | — | called when the nav button is pressed |
| `onOpen` | `(place: Place) => void` | — | called with the place when the middle card is pressed |

```tsx
<Farsight />
<Farsight pace={1.4} glow={1.2} onOpen={(place) => router.push(`/places/${place.slug}`)} />
```

`sound` is off by default. Turn it on only if the site owner wants interface sounds; even then the hero stays silent until the visitor interacts, and always when `<html data-cd-mute="1">`.

Text that is not a prop, such as the headline, is written in the component's JSX; change it there and keep the line breaks and lengths close to the original so the composition holds.

## Do's and Don'ts

- Do keep body text and its background at WCAG AA contrast (4.5:1); the token pairs in the front matter meet it.
- Do build new pages from the tokens and the `type-*` classes so they match the first screen.
- Don't load fonts from a third-party CDN; add new families to `public/fonts/` with their licence.
- Don't introduce new colours, radii or easings without adding them to the tokens here and in the theme.

## Hero reference

The full brief of the Farsight hero: how its first screen is built, layer by layer.

### Pictures (seven, portrait 2:3, 640×960 webp, about 100 to 290 KB each)

One prompt tail for all of them: "Real aerial photograph, true nadir view straight down from very high altitude, vertical portrait frame filled edge to edge, vivid saturated natural colour, crisp fine detail, slight film grain, no horizon, no sky, no text, no labels, no border, no people, no overlay graphics."

1. `delta` (glow `#35bfb0`): "A branching river delta seen from orbit: dozens of teal and turquoise water channels dividing like the bronchi of a lung through rust-red and ochre silt flats, with fine dark green veins of mangrove along the channels and milky sediment plumes where they meet a deep blue sea at the bottom of the frame."
2. `salt` (`#ff4d7d`): "Salt evaporation ponds seen from above: a mosaic of large geometric ponds in vivid magenta pink, coral, rust orange, lime green, emerald and milky white, separated by thin pale straight dikes, with fine crystalline salt crusts and swirling mineral patterns inside the ponds."
3. `glacier` (`#6fc9f0`): "A glacier tongue seen from high above: a wide river of luminous blue-white ice with long curved dark moraine stripes and fine crevasse patterns, flowing from the top of the frame between dark charcoal rock walls dusted with snow, ending in a milky turquoise meltwater lake with small white icebergs at the bottom."
4. `dunes` (`#ff7a1f`): "A sand sea seen from orbit: endless long curved orange and deep amber dunes with razor-sharp crests, one side of every dune glowing warm orange in low sun and the other in deep violet-brown shadow, fine wind ripples, a few pale flat salt pans between the dune chains."
5. `reef` (`#12c8c4`): "A coral reef and atoll seen from high above: a ring of pale sand and electric turquoise shallow lagoon with darker teal coral patterns and veins, surrounded by deep saturated cobalt blue ocean, small white wave lines breaking on the outer reef edge."
6. `fields` (`#d6d21f`): "A patchwork of farm fields seen from very high: hundreds of small irregular plots in bright yellow rapeseed, emerald green, lime, terracotta ploughed earth and purple lavender, stitched together by thin pale tracks and dark hedgerows, a few perfect green crop circles, one silver river curling through."
7. `city` (`#ffb14a`): "A dense city at night seen from orbit straight down: a glowing web of amber-gold and warm white street lights, bright arterial roads radiating from a brilliant centre, cool blue-white districts, a dark river with lit bridges winding through, black unlit parks and water. Sharp points of light, deep black between them."

Pick each by one test: at thumbnail size it reads as an abstract painting, at full size as a real photograph. Each picture has one glow colour (above), taken from its most saturated third.

### The unit

Everything is sized from one unit `u = min(1% of the width, 1.6% of the height)`, so 1440×900 gives `u = 14.4px` and a shorter screen shrinks the whole composition instead of cropping it. The composition is a box of 100u × 62.5u centred on the screen; only the nav is pinned to the real edges. All numbers below are in `u` unless they say px.

### Layers (back to front)

1. **Ground**: `#000`.
2. **Room light**: seven stacked radial gradients (86 × 56, centred at y = 41), one per picture: its glow colour at 42% in the middle, 17% at 42% of the radius, transparent at the edge. The opacity of each is the weight `w` of its picture (1 when it is in the middle, 0 one card away), so the room changes colour as the ring turns.
3. **Headline** (centred, top at 8.9): three lines, "Seven places / you can only see / from far away". Fraunces 300 at optical size 144, 3.72 (53.5px), line-height 1.085, tracking −0.022em, white.
4. **Floor**: a strip 6.3 high from y = 56.2, white 5.5% fading down, faded out at both ends. On it, one **pool** of colour under every card: a 34 × 9.2 radial gradient (the glow colour at 70% lifted 8% toward white in the middle, 38% at a third, transparent), blended `screen`, placed at the card's x after perspective and squeezed as the card turns.
5. **The ring** (a 3D context: perspective 112, origin 50% 42%, the row starts at y = 24.6). Seven cards, each 23.2 × 31 with a 1.55 radius. A card that is `a` cards from the middle (the ring position is a real number, so `a` is too) stands at:

   | a | x | z | turned | visible | shade |
   |---|---|---|---|---|---|
   | 0 | 0 | 0 | 0° | 1 | 0 |
   | 1 | 27 | −5 | 28° | 1 | 14% black |
   | 2 | 49 | −17 | 48° | 0.92 | 34% |
   | 3 | 59 | −30 | 64° | 0 | 66% |

   Interpolate straight between rows. Cards on the right turn their right edge away, cards on the left their left edge (a ring seen from outside). With `w = smoothstep(1 − a)`:
   - the card is scaled by `1 + 0.035w` and its face is `0.9 + 0.1w` as wide (the picture and the caption are counter-scaled, so only the frame opens);
   - the photograph is bigger than its frame (scale `1.16 + 0.07w`) and slides inside it by `−5.2% × d` (d is the signed distance), plus a slow drift of ±1.6% and ±2.2% on two sine clocks of about 30 s and 37 s with a different phase per card: like a view through a window;
   - a band of light (a 100° white gradient, peak 62%, blended `screen`) crosses the card as it passes the middle: its x is `−150% × d`, its opacity `0.6 × max(0, 1 − 1.5|d|)`;
   - the caption (two centred lines at the foot, Fraunces 400, 1.5 (21.6px), line-height 1.08, on a black gradient to 62%) rises 0.9 and goes from 62% to full white as the card arrives;
   - behind the face a halo of the glow colour (36%), and under it the **mirror**: the same picture upside down, 0.42 below the card, 50% opacity, masked from 62% at the card's edge to nothing at 21% of its height.
   - hairline: inset 1px white 16%, with a brighter top edge (28%).
   The whole ring also sways (±0.9° on a 20 s sine) and leans with the pointer (up to 3.2° around y, 1.6° around x).
6. **UI** (Inter Tight)
   - Nav, 2.9 from the top, 4.1 from the sides: "Farsight" 1.16 (16.7px) 600 followed by a white dash 1.9 long; links Issues, Places, Photographers, About at 0.98 (14px) 500, white 86%; a white pill "Subscribe" 0.98 600, ink `#0a0a0a`, padding 0.72 × 1.35.
   - Bottom left (4.1 in, 2.5 up, 21 wide): "**Issue 14** · Winter. A quarterly of places photographed from orbit, from aircraft and from very tall ladders." 0.92 (13.2px), line-height 1.38, white 56%, "Issue 14" in white 600.
   - Bottom right: a rolling counter "02 — 07" in tabular figures (the first number is a column of 01…07,01 moved by the ring position, so it rolls exactly as the ring turns), then a hairline divider and "Drag to turn". 0.98, white 56%, the live number white.

### Motion

- **Travel**: the ring position `p` obeys `dp/dt = (1 − 0.8·cos 2πp) · 1.667 / 2.2 s`. It never stops: it crawls as a picture reaches the middle (about 0.15 cards a second) and runs between two (about 1.36), one picture every 2.2 s. `pace` divides the 2.2.
- **In the hand**: dragging the row moves `p` by the pointer's travel divided by one card step (27u, in screen pixels). On release it goes on to `round(p + 0.28 × speed)` (at most three cards), easing with `1 − e^(−6.5·dt)`. A click on a side card brings it to the middle; a click on the middle card opens it (a short dip of the card, 0.5 s, and the `onOpen` callback).
- **Pointer**: its position in the hero (−1…1) is eased with `1 − e^(−6·dt)`; it leans the ring, tilts the middle card (7° and 5°), nudges the band of light, and moves the headline against it by 0.5 × 0.3.
- **After a touch** (drag, click, key) the travel waits 6 s, then comes back over 1.2 s.
- **Entrance**: the three headline lines rise 1.2 and fade in over 0.9 s, 70 ms apart. The ring, the light and the floor are there from the first frame.
- **Sound**: one triangle tick (880 → 620 Hz, 70 ms, gain 0.035) each time a new picture reaches the middle while the visitor is driving; a higher one (1320 → 1760 Hz) on open. Never during the travel by itself, never before a user gesture.
- Paused off screen and in a hidden tab. Reduced motion: no travel, no drift, no entrance; drag, click and keys move the ring at once.

### Keyboard

One tab stop in the row: the card in the middle (it moves with the ring, and focus follows it). Left/Right step, Home/End go to the first and last, Enter or Space opens. Focus ring: 2px black then 2px white around the card. A polite live region reads "3 of 7: A glacier, one day from the sea".

### Phone (container under 640px)

`u = min(2.564% of the width, 1.185% of the height)` (10px at 390×844), composition 39 × 84.4. Nav: wordmark 1.7 and the pill only. Headline at y = 15.2, size 4.25. The row starts at 32.2 with perspective 78; cards 25.2 × 34.4; the side cards stand 0.6 as far apart and turn 2.15 times as much, so the neighbours are slivers at the screen's edges and the next ones face away and are hidden (`backface-visibility: hidden`). Note and counter at the bottom, 1.22 and 1.3; "Drag to turn" is dropped.
