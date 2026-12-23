---
version: "alpha"
name: "Leo"
description: "A film photographer's portfolio: an enormous red greeting and a black-and-white cut-out who turns his head to follow the pointer."
colors:
  background: "#f2f1ee"
  foreground: "#111111"
  primary: "#111111"
  primary-foreground: "#ffffff"
  secondary: "#ffffff"
  secondary-foreground: "#111111"
  muted: "#e9e8e4"
  muted-foreground: "#4a4a48"
  card: "#ffffff"
  card-foreground: "#111111"
  border: "#dddddd"
  ring: "#111111"
typography:
  display:
    fontFamily: "Archivo"
    fontSize: "300px"
    fontWeight: 900
    lineHeight: 0.82
    letterSpacing: "-0.01em"
    fontVariation: "'wdth' 62"
  headline-lg:
    fontFamily: "Archivo"
    fontSize: "80px"
    fontWeight: 900
    lineHeight: 0.86
    letterSpacing: "-0.01em"
    fontVariation: "'wdth' 62"
  headline-md:
    fontFamily: "Inter Tight"
    fontSize: "24px"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.01em"
  body-lg:
    fontFamily: "Inter Tight"
    fontSize: "15px"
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
    fontWeight: 500
    lineHeight: 1
  label-sm:
    fontFamily: "JetBrains Mono"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: 1.2
    letterSpacing: "0.1em"
  phone:
    display:
      fontFamily: "Archivo"
      fontSize: "96px"
      fontWeight: 900
      lineHeight: 0.82
      letterSpacing: "-0.01em"
      fontVariation: "'wdth' 62"
    headline-lg:
      fontFamily: "Archivo"
      fontSize: "44px"
      fontWeight: 900
      lineHeight: 0.86
      letterSpacing: "-0.01em"
      fontVariation: "'wdth' 62"
    headline-md:
      fontFamily: "Inter Tight"
      fontSize: "20px"
      fontWeight: 600
      lineHeight: 1.2
      letterSpacing: "-0.01em"
    body-lg:
      fontFamily: "Inter Tight"
      fontSize: "13.5px"
      fontWeight: 400
      lineHeight: 1.4
rounded:
  sm: "1px"
  control: "999px"
  surface: "4px"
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
    duration: "180ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(.3,1.4,.5,1)"
  surface-enter:
    duration: "300ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(.3,1.4,.5,1)"
  entrance:
    duration: "800ms"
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

# Leo · film photographer hero

> The design system of the Leo hero, carried to every page of the site. The YAML front matter is the normative token set in the open DESIGN.md format (`version: alpha`); `app/theme.css` or `src/theme.css` or `src/styles/theme.css` holds the same tokens as CSS variables and a Tailwind v4 theme, imported by `app/globals.css` or `src/index.css` or `src/styles/global.css` or `src/styles.css`. Change a token in both places.

## Overview

The first screen of a film photographer's portfolio, Leo Marchetti. A pale wall (#f2f1ee with a faint paper grain), his greeting set enormous in signal red, "HI, I'M LEO", and Leo himself in front of it: a black-and-white waist-up cut-out of a bearded man in a worn canvas work jacket over a flannel shirt, holding a 35 mm SLR at his chest. The idea is the glance. Leo turns his head to look at the visitor: the pointer moves and he follows it (far left, left, centre, right, far right); left alone he glances slowly around the room on his own. The turn must look like a real person turning, never a skew: it is a set of real photographs of the same man at five head angles, and the in-between frames are morphed with optical flow, so the nose, beard and curls rotate.

The hero is the first screen: `components/Leo.tsx` in Next.js, `src/components/Leo.tsx` in Vite, `src/components/Leo.vue` in Vue, `src/components/Leo.astro` in Astro, `src/app/components/leo.ts` in Angular (`.jsx` in JavaScript; each a thin wrapper around `leo-core.ts` beside it, `.js` in JavaScript, which holds the markup, the CSS and the scene). Everything after it is built from the tokens below, so a second page reads as the same site: a playful photographer's site. Enormous condensed red Archivo, black-and-white prints with white borders, small Inter Tight text and black pill buttons on warm off-white.

## Colors

The greeting red `#e8321e` is a display colour, not a token for UI: use it only for type at headline size and above (`text-[#e8321e]`, or pass `ink` to the hero), never for small text or buttons.

| Token | Value | CSS variable | Tailwind | Use |
| --- | --- | --- | --- | --- |
| `background` | `#f2f1ee` | `--background` | `bg-background` | Page background for every section after the hero. |
| `foreground` | `#111111` | `--foreground` | `text-foreground` | Body text and headings on the background. |
| `primary` | `#111111` | `--primary` | `bg-primary` | The one action colour: primary buttons, the selected state, key highlights. |
| `primary-foreground` | `#ffffff` | `--primary-foreground` | `text-primary-foreground` | Text and icons on primary. |
| `secondary` | `#ffffff` | `--secondary` | `bg-secondary` | Secondary buttons and solid chips. |
| `secondary-foreground` | `#111111` | `--secondary-foreground` | `text-secondary-foreground` | Text and icons on secondary. |
| `muted` | `#e9e8e4` | `--muted` | `bg-muted` | Alternate section background, quiet panels and inputs. |
| `muted-foreground` | `#4a4a48` | `--muted-foreground` | `text-muted-foreground` | Captions, metadata and secondary text on the background. |
| `card` | `#ffffff` | `--card` | `bg-card` | Raised surfaces: cards, popovers, dialogs. |
| `card-foreground` | `#111111` | `--card-foreground` | `text-card-foreground` | Text on card. |
| `border` | `#dddddd` | `--border` | `border-border` | Hairlines, dividers and input borders. |
| `ring` | `#111111` | `--ring` | `ring-ring` | Keyboard focus ring. |

## Typography

- **Display** (`font-display`): Archivo, self-hosted in `public/fonts/archivo/` (OFL-1.1). Fallback: `"Arial Narrow", sans-serif`.
- **Body** (`font-sans`): Inter Tight, self-hosted in `public/fonts/inter-tight/` (OFL-1.1). Fallback: `ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`.
- **Mono** (`font-mono`): JetBrains Mono, self-hosted in `public/fonts/jetbrains-mono/` (OFL-1.1). Fallback: `ui-monospace, SFMono-Regular, Menlo, monospace`.

Each level is a utility class (`type-<level>`) that sets family, size, line height, tracking and weight together; `text-<level>` sets the size alone. Sizes are fluid between the phone value (390px wide) and the desktop value (1440px).

| Level | Class | Family | Size (phone → desktop) | Weight | Line height | Tracking | Use |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `display` | `type-display` | Archivo ('wdth' 62) | 96px → 300px | 900 | 0.82 | -0.01em | The greeting and page titles, sized to the page width. |
| `headline-lg` | `type-headline-lg` | Archivo ('wdth' 62) | 44px → 80px | 900 | 0.86 | -0.01em | Section headings. |
| `headline-md` | `type-headline-md` | Inter Tight | 20px → 24px | 600 | 1.2 | -0.01em | Series titles. |
| `body-lg` | `type-body-lg` | Inter Tight | 13.5px → 15px | 400 | 1.4 | 0 | Lead line. |
| `body-md` | `type-body-md` | Inter Tight | 15px | 400 | 1.5 | 0 | Running text. |
| `label-md` | `type-label-md` | Inter Tight | 14px | 500 | 1 | 0 | Buttons and nav. |
| `label-sm` | `type-label-sm` | JetBrains Mono | 12px | 500 | 1.2 | 0.1em | Frame counters and captions. |

## Layout

- Spacing steps of 4px: `xs` 4px, `sm` 8px, `md` 16px, `lg` 24px, `xl` 40px, `2xl` 64px (Tailwind's own scale, `p-1` = 4px, covers these).
- Side gutter `px-gutter`: 20px on a phone to 44px at 1440px. Section rhythm `py-section`: 64px to 120px.
- Content width `max-w-content` (1200px), centred with `mx-auto`.

## Shapes

| Token | Value | Tailwind | Use |
| --- | --- | --- | --- |
| `sm` | 1px | `rounded-sm` | Prints (with a white border). |
| `control` | 999px | `rounded-control` | Buttons, inputs, chips. |
| `surface` | 4px | `rounded-surface` | Cards and panels: almost square. |
| `full` | 9999px | `rounded-full` | Avatars, dots, round icon buttons. |

## Motion

| Token | Duration | Easing | Tailwind | Use |
| --- | --- | --- | --- | --- |
| `state-change` | 180ms | `cubic-bezier(.3,1.4,.5,1)` | `duration-(--duration-state-change) ease-state-change` | Hover, press and focus feedback on controls. |
| `surface-enter` | 300ms | `cubic-bezier(.3,1.4,.5,1)` | `duration-(--duration-surface-enter) ease-surface-enter` | Menus, popovers and panels appearing. |
| `entrance` | 800ms | `cubic-bezier(.2,.8,.2,1)` | `duration-(--duration-entrance) ease-entrance` | A heading or block arriving once, as the hero's copy does. |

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
- Headings are enormous condensed Archivo Black in the greeting red, sized to the page width; everything else is small and black.
- Photographs are black-and-white prints with a white border, slightly rotated, as if laid on the wall.

## Customising the hero

`components/Leo.tsx` in Next.js, `src/components/Leo.tsx` in Vite, `src/components/Leo.vue` in Vue, `src/components/Leo.astro` in Astro, `src/app/components/leo.ts` in Angular (`.jsx` in JavaScript; each a thin wrapper around `leo-core.ts` beside it, `.js` in JavaScript, which holds the markup, the CSS and the scene) takes these props. Pass them where the page renders it (`app/page.tsx` in Next.js, `src/App.tsx` in Vite, `src/App.vue` in Vue, `src/pages/index.astro` in Astro, `src/app/app.ts` in Angular). Pictures live in `public/design/websites/` (see `NOTICE`: their licence is not yet confirmed); fonts in `public/fonts/`.

| Prop | Type | Default | What it changes |
| --- | --- | --- | --- |
| `ink` | `string` | `"#e8321e"` | the colour of the giant name |
| `ground` | `string` | `"#f2f1ee"` | the wall |
| `name` | `string` | `"Leo"` | the first name in |
| `fullName` | `string` | `"Leo Marchetti"` | the wordmark |
| `line` | `string` | `"I shoot people and places on 35 mm film. Ten years, forty countries, one camera."` | the one line about him |
| `cta` | `string` | `"Commission"` | the main button |
| `body` | `string` | `"/design/websites/leo/body.webp"` | cut-out of the body, head zone erased |
| `heads` | `string` | `"/design/websites/leo/heads.webp"` | sprite of the head-turn frames, left→right |
| `prints` | `string` | `"/design/websites/leo/prints.webp"` | sprite of four prints, 2 × 2 |
| `roll` | `number` | `214` | the roll number on the counter |
| `sound` | `boolean` | `false` | tiny synthesized sounds on interaction |
| `onCta` | `() => void` | — | called when the main button is pressed |

```tsx
<Leo />
<Leo ink="#1f3fd6" name="Leo" />
```

`sound` is off by default. Turn it on only if the site owner wants interface sounds; even then the hero stays silent until the visitor interacts, and always when `<html data-cd-mute="1">`.

## Do's and Don'ts

- Do keep body text and its background at WCAG AA contrast (4.5:1); the token pairs in the front matter meet it.
- Do build new pages from the tokens and the `type-*` classes so they match the first screen.
- Don't load fonts from a third-party CDN; add new families to `public/fonts/` with their licence.
- Don't introduce new colours, radii or easings without adding them to the tokens here and in the theme.

## Hero reference

The full brief of the Leo hero: how its first screen is built, layer by layer.

### Images (three files)

1. **The five angles.** Generate the centre photo first (portrait 2:3, gpt-image class): "Black and white documentary-style photograph of a bearded man in his late twenties holding a vintage 35mm film camera at chest height, wearing a canvas work jacket, slight smile, looking at the viewer, natural light, real film grain, plain light grey background, framed from the waist up." Then make four image-to-image EDITS of that photo (feed it in as the input image; do not generate from scratch): "the man turns his head about 15° / 30° toward the left / right side of the frame. Only the head and neck rotate, his eyes lead the turn. Everything else stays pixel-identical: same face identity, beard, curls, mole, expression, jacket, strap, camera and hands, same light, same grey background, same crop." Check identity across the five.
2. **body.webp** (1024×1536, alpha): the centre photo cut out (Vision "lift subject"), edges refined with a luminance key against the grey and the grey unmixed out of the soft edge (no light halo on red), with the head zone erased above the collar.
3. **heads.webp** (sprite 5 × 5, 25 frames of 504×512, alpha): the head + neck crop (x 200–830, y 0–640 of the 1024×1536 canvas) for 25 angles, far left → far right. Frames 0, 6, 12, 18, 24 are the five photographs (registered to the body with ORB + RANSAC; all greyscale, tone-matched). The 5 frames between each pair are a turn, not a cross-dissolve: an affine fit of one head onto the other, DIS optical flow (medium preset, both directions) on the residual, then the first photograph alone warped along the flow for the first two frames, the second alone for the last two, and one 50/50 frame in the middle, so every frame is sharp. Edges are cleaned (largest shape kept, alpha smoothed). Each frame fades into the body across the collar (rows 505–600 at the neck, 430–500 at the shoulders) so the seam is invisible. On the page two neighbouring frames are shown at once and added exactly (A × (1 − f) + B × f, `mix-blend-mode: plus-lighter` in an isolated group), so the outline never pops.
4. **prints.webp** (1440×960, 2 × 2 of 720×480): four colour film prints. Procida harbour at sunset (Portra 400, Leica M6 35 mm), a red night train on an Alpine viaduct, a freckled woman behind pink peonies in sun, a woman in a white shirt on mint green.

### Layers (back to front)

1. Wall #f2f1ee + a soft white light top-left + paper grain (SVG fractal noise, multiply 10%).
2. **The name** "HI, I'M LEO": Archivo 900, width 62 (variable `wdth`), 20.83cqi (300 px at 1440), line-height .82, tracking −0.01em, #e8321e, centred, top 14.8%.
3. **Leo's shadow** on the wall and letters: the body + centre head, `filter: brightness(0) blur(12px)`, opacity .22, offset 34 / 16 px (scaled), moving less than Leo so it slides across the letters with the dolly.
4. **Leo**: 2:3 box, height 86.4% of the hero, centre at 46.1cqi, bottom −4.9%. The body image, then two head layers from the sprite crossfading between neighbouring frames.
5. **The line** bottom-left (Inter Tight 16/1.45, max 330 px): "I shoot people and places on 35 mm film. Ten years, forty countries, one camera."
6. **The prints** bottom-right (13.2cqi × 9.03cqi each, 6 px white border, two-layer shadow), four fanned slots: (172, 26, 5°) on top, (0, 64, −6°), (96, 8, −1.5°), (130, 0, 2.5°).
7. "ROLL 214 · FRAME 17", JetBrains Mono 12 px, 0.1em, bottom-right; the frame advances with every shuffle.
8. Nav: "Leo Marchetti" (Inter Tight 600 18 px) · Work, Prints, Workshops (14 px 500, 80%) · black pill "Commission".

### Motion

- **The head** (the signature): an angle −1…1, driven by a critically damped spring (k 30 under the pointer, 17 on its own), so it eases in and out like a neck and never overshoots. The angle picks the two nearest frames and crossfades them. Under the pointer the target is the pointer's x relative to his face, snapped to the five photographed angles with hysteresis, so he only ever rests on a real photograph; the morph frames are seen only in motion. With no pointer he glances: centre 1.0 s → far right 1.5 s → centre 0.9 s → far left 1.5 s, each move ~0.95 s. Arrow keys turn him (Home recentres).
- **The dolly**: the name, Leo, his shadow and the prints drift apart on slow sines (15 s horizontal, 11 s vertical) and a little more under the pointer: name +9 px, Leo −10 px, shadow −3 px, prints −26 px per unit.
- **The shuffle**: every 3.2 s the top print lifts clear (168 px up, 70 px right, +7°), swings over and slides in at the back while the others advance one slot (1.15 s, cubic in-out). Hover a print: the shuffle waits, the print lifts 16 px and scales 1.06 with a deeper shadow. Press it: it rises from the pile and lands on top with a soft synthesized shutter (noise curtain + two clicks, peak .05).
- **Entrance** (done by 1.5 s): the three words rise out of masks (1 s, 80 ms stagger), Leo fades in from 1.025 scale, the line and prints follow.
- Paused off screen and in hidden tabs. Reduced motion: no entrance, no drift, no shuffle, he looks at the camera (and still turns to the arrow keys).

### Responsive

- 1440×810 is the composition; at 1440×900 Leo keeps his height ratio and stands lower.
- Phone (≤ 640 px container): nav keeps the name and pill; the line moves under the nav (13.5 px); the name stacks, "HI, I'M" at 34cqi over a huge "LEO" at 66cqi; Leo stands centred-left at 66% height in front of "LEO"; the prints shrink to 27cqi at the bottom right; the roll counter hides.
