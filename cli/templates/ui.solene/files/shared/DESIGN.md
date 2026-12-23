---
version: "alpha"
name: "Solène"
description: "A thermal bath house: one rounded, living photograph on a sage page, with a quiet statement and the name set large and thin along the bottom."
colors:
  background: "#bfc2b2"
  foreground: "#2c3028"
  primary: "#ffffff"
  primary-foreground: "#2c3028"
  secondary: "#2c3028"
  secondary-foreground: "#ffffff"
  muted: "#cdd0c2"
  muted-foreground: "#474c41"
  card: "#e9eae2"
  card-foreground: "#2c3028"
  border: "#a5a998"
  ring: "#2c3028"
typography:
  display:
    fontFamily: "Outfit"
    fontSize: "190px"
    fontWeight: 100
    lineHeight: 0.9
    letterSpacing: "-0.02em"
  headline-lg:
    fontFamily: "Outfit"
    fontSize: "40px"
    fontWeight: 300
    lineHeight: 1.15
    letterSpacing: "-0.005em"
  headline-md:
    fontFamily: "Outfit"
    fontSize: "23px"
    fontWeight: 300
    lineHeight: 1.22
  body-lg:
    fontFamily: "Outfit"
    fontSize: "22px"
    fontWeight: 300
    lineHeight: 1.3
  body-md:
    fontFamily: "Outfit"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.55
  label-md:
    fontFamily: "Outfit"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1
    letterSpacing: "0.09em"
  label-sm:
    fontFamily: "Outfit"
    fontSize: "11px"
    fontWeight: 400
    lineHeight: 1.2
    letterSpacing: "0.1em"
  phone:
    display:
      fontFamily: "Outfit"
      fontSize: "64px"
      fontWeight: 100
      lineHeight: 0.9
      letterSpacing: "-0.02em"
    headline-lg:
      fontFamily: "Outfit"
      fontSize: "28px"
      fontWeight: 300
      lineHeight: 1.15
      letterSpacing: "-0.005em"
    headline-md:
      fontFamily: "Outfit"
      fontSize: "19px"
      fontWeight: 300
      lineHeight: 1.22
    body-lg:
      fontFamily: "Outfit"
      fontSize: "17px"
      fontWeight: 300
      lineHeight: 1.3
rounded:
  sm: "4px"
  control: "99px"
  surface: "28px"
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
    duration: "300ms"
    delay: "0ms"
    timingFunction: "ease"
  surface-enter:
    duration: "450ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(.3,.6,.2,1)"
  entrance:
    duration: "900ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(.3,.6,.2,1)"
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

# Solène · thermal bath house, first screen

> The design system of the Solène hero, carried to every page of the site. The YAML front matter is the normative token set in the open DESIGN.md format (`version: alpha`); `app/theme.css` or `src/theme.css` or `src/styles/theme.css` holds the same tokens as CSS variables and a Tailwind v4 theme, imported by `app/globals.css` or `src/index.css` or `src/styles/global.css` or `src/styles.css`. Change a token in both places.

## Overview

Build the first screen of a thermal bath house called Solène. It is one rounded photograph on a sage-grey page, with very little on it: a glass pill of four words, one quiet statement, one white button, three thin circles that touch, and the name set very large and very thin along the bottom, cut by the frame. The page is not a poster: the room in the photograph is alive.

The hero is the first screen: `components/Solene.tsx` in Next.js, `src/components/Solene.tsx` in Vite, `src/components/Solene.vue` in Vue, `src/components/Solene.astro` in Astro, `src/app/components/solene.ts` in Angular (`.jsx` in JavaScript; each a thin wrapper around `solene-core.ts` beside it, `.js` in JavaScript, which holds the markup, the CSS and the scene). Everything after it is built from the tokens below, so a second page reads as the same site: a thermal bath house. Thin Outfit on a sage page, one rounded living photograph, white pill actions and slow, calm motion.

## Colors

| Token | Value | CSS variable | Tailwind | Use |
| --- | --- | --- | --- | --- |
| `background` | `#bfc2b2` | `--background` | `bg-background` | Sage, the hero's ground, for every section. |
| `foreground` | `#2c3028` | `--foreground` | `text-foreground` | Body text and headings on the background. |
| `primary` | `#ffffff` | `--primary` | `bg-primary` | White pill with ink text: the booking action. |
| `primary-foreground` | `#2c3028` | `--primary-foreground` | `text-primary-foreground` | Text and icons on primary. |
| `secondary` | `#2c3028` | `--secondary` | `bg-secondary` | Secondary buttons and solid chips. |
| `secondary-foreground` | `#ffffff` | `--secondary-foreground` | `text-secondary-foreground` | Text and icons on secondary. |
| `muted` | `#cdd0c2` | `--muted` | `bg-muted` | Alternate section background, quiet panels and inputs. |
| `muted-foreground` | `#474c41` | `--muted-foreground` | `text-muted-foreground` | Captions, metadata and secondary text on the background. |
| `card` | `#e9eae2` | `--card` | `bg-card` | Raised surfaces: cards, popovers, dialogs. |
| `card-foreground` | `#2c3028` | `--card-foreground` | `text-card-foreground` | Text on card. |
| `border` | `#a5a998` | `--border` | `border-border` | Hairlines, dividers and input borders. |
| `ring` | `#2c3028` | `--ring` | `ring-ring` | Keyboard focus ring. |

## Typography

- **Display** (`font-display`): Outfit, self-hosted in `public/fonts/outfit/` (OFL-1.1). Fallback: `"Avenir Next", "Segoe UI", system-ui, sans-serif`.
- **Body** (`font-sans`): Outfit, self-hosted in `public/fonts/outfit/` (OFL-1.1). Fallback: `"Avenir Next", "Segoe UI", system-ui, sans-serif`.
- **Mono** (`font-mono`): the system monospace, `ui-monospace, SFMono-Regular, Menlo, monospace`. Nothing to download.

Each level is a utility class (`type-<level>`) that sets family, size, line height, tracking and weight together; `text-<level>` sets the size alone. Sizes are fluid between the phone value (390px wide) and the desktop value (1440px).

| Level | Class | Family | Size (phone → desktop) | Weight | Line height | Tracking | Use |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `display` | `type-display` | Outfit | 64px → 190px | 100 | 0.9 | -0.02em | The name, large and thin. |
| `headline-lg` | `type-headline-lg` | Outfit | 28px → 40px | 300 | 1.15 | -0.005em | Section headings and statements. |
| `headline-md` | `type-headline-md` | Outfit | 19px → 23px | 300 | 1.22 | 0 | Card titles. |
| `body-lg` | `type-body-lg` | Outfit | 17px → 22px | 300 | 1.3 | 0 | Lead line. |
| `body-md` | `type-body-md` | Outfit | 15px | 400 | 1.55 | 0 | Running text. |
| `label-md` | `type-label-md` | Outfit | 12px | 400 | 1 | 0.09em | Pill buttons and nav. Uppercase. |
| `label-sm` | `type-label-sm` | Outfit | 11px | 400 | 1.2 | 0.1em | Captions. Uppercase. |

## Layout

- Spacing steps of 4px: `xs` 4px, `sm` 8px, `md` 16px, `lg` 24px, `xl` 40px, `2xl` 64px (Tailwind's own scale, `p-1` = 4px, covers these).
- Side gutter `px-gutter`: 20px on a phone to 44px at 1440px. Section rhythm `py-section`: 64px to 120px.
- Content width `max-w-content` (1200px), centred with `mx-auto`.

## Shapes

| Token | Value | Tailwind | Use |
| --- | --- | --- | --- |
| `sm` | 4px | `rounded-sm` | Small marks, tags, thumbnails. |
| `control` | 99px | `rounded-control` | Buttons, inputs, chips. |
| `surface` | 28px | `rounded-surface` | Cards, panels, dialogs. |
| `full` | 9999px | `rounded-full` | Avatars, dots, round icon buttons. |

## Motion

| Token | Duration | Easing | Tailwind | Use |
| --- | --- | --- | --- | --- |
| `state-change` | 300ms | `ease` | `duration-(--duration-state-change) ease-state-change` | Hover, press and focus feedback on controls. |
| `surface-enter` | 450ms | `cubic-bezier(.3,.6,.2,1)` | `duration-(--duration-surface-enter) ease-surface-enter` | Menus, popovers and panels appearing. |
| `entrance` | 900ms | `cubic-bezier(.3,.6,.2,1)` | `duration-(--duration-entrance) ease-entrance` | A heading or block arriving once, as the hero's copy does. |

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
- Photographs are rounded (`rounded-surface`) and warm; the page around them stays sage.
- Everything is thin and slow: Outfit 100–400, long easings, nothing bounces.

## Customising the hero

`components/Solene.tsx` in Next.js, `src/components/Solene.tsx` in Vite, `src/components/Solene.vue` in Vue, `src/components/Solene.astro` in Astro, `src/app/components/solene.ts` in Angular (`.jsx` in JavaScript; each a thin wrapper around `solene-core.ts` beside it, `.js` in JavaScript, which holds the markup, the CSS and the scene) takes these props. Pass them where the page renders it (`app/page.tsx` in Next.js, `src/App.tsx` in Vite, `src/App.vue` in Vue, `src/pages/index.astro` in Astro, `src/app/app.ts` in Angular). Pictures live in `public/design/websites/` (see `NOTICE`: their licence is not yet confirmed); fonts in `public/fonts/`.

| Prop | Type | Default | What it changes |
| --- | --- | --- | --- |
| `mark` | `string` | `"SØ"` | the two letters, top left |
| `word` | `string` | `"solène"` | the name along the bottom (short, lower-case) |
| `statement` | `string` | `"Warm water, slow light,\nand nowhere to be.\nThree hours that give you\nthe week back."` | the sentence ("\n" breaks it) |
| `cta` | `string` | `"Book a bath"` | the button |
| `nav` | `string[]` | `["Baths", "Rituals", "The house", "Visit"]` | the four words in the glass pill |
| `water` | `string` | `"36°"` | the reading in the round badge |
| `hours` | `[string, string]` | `["Open daily, 7 to 23", "Rue des Sources 14"]` | the two small lines over the picture, right |
| `photo` | `string` | `"/design/websites/solene/bath.webp"` | the hall, landscape 3:2 |
| `light` | `string` | `"#ffe7b8"` | the colour of the light on the water |
| `pace` | `number` | `1.6` | seconds between two rings |
| `autoplay` | `boolean` | `true` | now and then a drop falls somewhere else |
| `sound` | `boolean` | `false` | a small drop when you touch the water |
| `onCta` | `() => void` | — | called when the button is pressed |

```tsx
<Solene />
<Solene word="thermes" light="#ffd9c7" pace={2.2} onCta={() => openBooking()} />
```

`sound` is off by default. Turn it on only if the site owner wants interface sounds; even then the hero stays silent until the visitor interacts, and always when `<html data-cd-mute="1">`.

## Do's and Don'ts

- Do keep body text and its background at WCAG AA contrast (4.5:1); the token pairs in the front matter meet it.
- Do build new pages from the tokens and the `type-*` classes so they match the first screen.
- Don't load fonts from a third-party CDN; add new families to `public/fonts/` with their licence.
- Don't introduce new colours, radii or easings without adding them to the tokens here and in the theme.

## Hero reference

The full brief of the Solène hero: how its first screen is built, layer by layer.

### The photograph
One picture, landscape 3:2, about 1536 px wide, WebP under 300 KB. Generation prompt:

"Architectural interior photograph of an old thermal bath hall: a wide barrel-vaulted room of pale honey limestone with a single round oculus in the ceiling, placed left of centre. ONE soft shaft of warm sunlight falls from the oculus through thin steam onto still green-gold water, making a bright oval patch of light on the water left of centre. The pool fills the whole lower half of the frame, calm, with only a few faint ripples and soft reflections, dark jade and gold. On the far stone edge of the pool at the right side, small in the frame, a person wrapped in a thick white linen bathrobe with a towel around their hair sits with their back to the camera, feet in the water, looking toward the far wall. Arched niches in the far wall, worn stone steps on the right, drifting steam. Shot on a 24mm lens at eye level just above the water, natural light only, warm muted colours, soft contrast, fine film grain, real photograph, quiet. The lower third of the image is only calm water. No text, no logos, no candles, no other people, no border."

Note four places on it as fractions of its width and height, because the drawing sits on them: the oculus (0.215, 0.085), the shaft (from x 0.14–0.29 at the top to 0.16–0.31 at the water), where the light lands (0.228, 0.676), and the far edge of the pool (y 0.65 on the left, rising to 0.70 at the right edge).

### Layout (1440×900)
- Page: #bfc2b2. Ink for the small text on it: #2c3028.
- Two small lines above the picture, 12px, weight 400, the first line at 58% opacity: left "Thermal baths / Lyon, since 1896", right "Open daily, 7 to 23 / Rue des Sources 14".
- The picture: inset 29px left, right and bottom, 66px from the top, radius 29px. The photograph covers it; it is anchored near its top so the oculus stays in view. Over it two veils: 30% warm dark at the top fading out by 20%, 50% dark green at the bottom fading out by 40%.
- Top row, 36px inside the picture: the mark "SØ" at the left (28px, weight 300); in the middle a glass pill 52% wide and 48px high (white at 10%, a 1px white line at 40%, background blur 12px) holding BATHS · RITUALS · THE HOUSE · VISIT in 13px capitals, tracking 0.09em; at the right a 48px outlined circle with the pool's temperature, "36°".
- The statement, centred in the picture at 21% of its height, 36% wide, 27px, weight 300, line height 1.2, white with a soft warm shadow: "Warm water, slow light, / and nowhere to be. / Three hours that give you / the week back."
- The button, right, at 36% of the height: a white pill, ink text "BOOK A BATH", 14px, weight 500, tracking 0.08em.
- The name "solène" in lower-case along the bottom, centred, white, font size about 31% of the picture's width (433px), weight 150, so it spans about 84% of the width. Its baseline sits just under the picture's lower edge: the frame cuts the last tenth of the letters.
- Type: Outfit (variable, weights 100 to 500) for everything.

### The circles (an orrery)
Three 1px white circles at 56% opacity, centred on a point at 50% / 49% of the picture. The middle one has a radius of 23% of the picture's width. The two outer ones (radius 21%) touch it from the left and the right. A small four-point spark sits on each point of touch and a white dot 26px wide sits on the middle circle.
- The outer circles roll along the middle one: the right one swings between −17° and +15° in 17 s, the left one between 196° and 166° in 21 s, both ease-in-out, back and forth. The sparks ride with them and twinkle (scale 0.62 to 1.18 with a 45° turn, 3.4 s).
- The dot goes round the middle circle once in 24 s, linear.
- On load the middle circle draws itself once in 2.2 s (a conic mask from 0 to 360°).
- All of it leans a few pixels toward the pointer.

### The room (the signature motion)
1. **The shaft.** A soft body of light over the photograph's own shaft (a blurred trapezoid in the light colour #ffe7b8, blended as screen) that breathes between 16% and 62% opacity and sways about 1.7° each way, 5.6 s per breath. Inside it, on a small canvas (176×340, stretched, blended as screen): 84 short bright streaks falling at different speeds, flickering, and 9 soft blobs of steam climbing slowly and drifting sideways. The canvas fades out at its top and bottom.
2. **The rings.** Every 1.6 s a ring leaves the place where the light lands and the patch of light swells for a moment. A ring is an ellipse (the pool is seen almost from its surface: height is 10% of the width far away, up to 30% near) that grows to 43% of the picture's width in 5.6 s and fades; it is drawn as a light crest with a dark line just outside it, on a canvas that covers the water and is cut along the far edge of the pool. Every three seconds or so another drop falls somewhere else on the water. The whole surface also carries slow glints: bands of light worked out on a 176×44 grid and stretched, denser far away, brighter under the shaft.
3. **The name rides the water.** Each letter lifts and settles as a ring passes its place (up to 3% of the font size, a damped wave), and the part of each letter that stands in the water bends: the letter is cut into fourteen thin strips below 61% of its box and each strip slides sideways on a sine, more the lower it is and more while a ring is passing.
4. **Touch.** Moving the pointer over the water starts a small ring under it (at most three a second); a press starts a strong one with a soft drop sound. The photograph shifts a few pixels against the pointer and the circles a few pixels with it.

The first painted frame is the finished room; nothing fades in from black. Everything stops off screen and in a hidden tab. With reduced motion there are no loops: three rings stand on the water, and a press leaves one more.

### Phone (390×844)
The picture is the whole screen, with no margin and no round corners, cropped on the shaft of light (the oculus top left, the light landing left of centre; the seated figure is out of frame). Top row at 62px: "SØ" left, the round "36°" and a glass "MENU" key right; the pill of words is gone. The statement sits at 146px, 23px, 84% wide, centred; the button is centred under it at 284px. The middle circle grows to 44% of the width, so the sparks sit at the screen's edges. The name stays along the bottom at about 32% of the width per letter count, still cut by the edge. The two small lines above the picture are hidden.

### Colours
Page #bfc2b2 · ink #2c3028 · light #ffe7b8 (alternatives: rose #ffd3c4, jade #d9ffe6) · white type and lines · the ring's dark line rgba(14,34,26,.34).

### Sound
One short sine that falls from 620 to 250 Hz in 60 ms when the water is pressed, and one that rises when the button is pressed; quiet (peak gain 0.035). Nothing sounds by itself or before the visitor has interacted.
