---
version: "alpha"
name: "Limelight"
description: "A brand studio on a yellow halftone ground: a black silhouette before a giant word, with a moving light revealing the colour photograph."
colors:
  background: "#f6b90c"
  foreground: "#17130a"
  primary: "#ffffff"
  primary-foreground: "#17130a"
  secondary: "#17130a"
  secondary-foreground: "#ffffff"
  muted: "#ffd23a"
  muted-foreground: "#4a3a0a"
  card: "#ffffff"
  card-foreground: "#17130a"
  border: "#d99f00"
  ring: "#17130a"
typography:
  display:
    fontFamily: "Archivo"
    fontSize: "292px"
    fontWeight: 800
    lineHeight: 0.8
  headline-lg:
    fontFamily: "Archivo"
    fontSize: "72px"
    fontWeight: 800
    lineHeight: 0.9
    letterSpacing: "-0.02em"
  headline-md:
    fontFamily: "Archivo"
    fontSize: "24px"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.015em"
  body-lg:
    fontFamily: "Archivo"
    fontSize: "19.5px"
    fontWeight: 500
    lineHeight: 1.3
    letterSpacing: "-0.012em"
  body-md:
    fontFamily: "Archivo"
    fontSize: "16px"
    fontWeight: 500
    lineHeight: 1.45
  label-md:
    fontFamily: "Archivo"
    fontSize: "13.5px"
    fontWeight: 600
    lineHeight: 1
  label-sm:
    fontFamily: "Archivo"
    fontSize: "12.5px"
    fontWeight: 600
    lineHeight: 1.2
  phone:
    display:
      fontFamily: "Archivo"
      fontSize: "96px"
      fontWeight: 800
      lineHeight: 0.8
    headline-lg:
      fontFamily: "Archivo"
      fontSize: "40px"
      fontWeight: 800
      lineHeight: 0.9
      letterSpacing: "-0.02em"
    headline-md:
      fontFamily: "Archivo"
      fontSize: "20px"
      fontWeight: 700
      lineHeight: 1.2
      letterSpacing: "-0.015em"
    body-lg:
      fontFamily: "Archivo"
      fontSize: "17px"
      fontWeight: 500
      lineHeight: 1.3
      letterSpacing: "-0.012em"
rounded:
  sm: "8px"
  control: "999px"
  surface: "18px"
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
    duration: "250ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(.2,.8,.2,1)"
  surface-enter:
    duration: "350ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(.2,.8,.2,1)"
  entrance:
    duration: "700ms"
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

# Limelight · brand studio hero

> The design system of the Limelight hero, carried to every page of the site. The YAML front matter is the normative token set in the open DESIGN.md format (`version: alpha`); `app/theme.css` or `src/theme.css` or `src/styles/theme.css` holds the same tokens as CSS variables and a Tailwind v4 theme, imported by `app/globals.css` or `src/index.css` or `src/styles/global.css` or `src/styles.css`. Change a token in both places.

## Overview

The first screen of a brand studio whose pitch is being seen ("We put brands where the light is"). On a saturated yellow ground printed as a halftone, a woman with a sharp black bob stands in front of one giant white word, SPOTTED, as a pure black silhouette. (The word is chosen so it still reads with her head over its middle: the hidden letter is one of the two Ts. NOTICED and VISIBLE are the other options.) One soft warm light travels slowly over her, and wherever it falls the real colour photograph appears inside the black: an eye, the other eye, a cheek, the mouth, the fringe, and back. It must read as light, not as a hole in a mask: brightest in its middle, falling off to black, slightly warm, shaped by the face. Everything else answers the same light: the halftone dots swell and glow under it, the letters fill in solid white near it, a thin warm rim runs along the edge of her hair that faces it, and her head throws a soft shadow onto the letters on the far side. The pointer is a torch in the visitor's hand; a press fires a studio flash that shows the whole portrait for a moment.

The hero is the first screen: `components/Limelight.tsx` in Next.js, `src/components/Limelight.tsx` in Vite, `src/components/Limelight.vue` in Vue, `src/components/Limelight.astro` in Astro, `src/app/components/limelight.ts` in Angular (`.jsx` in JavaScript; each a thin wrapper around `limelight-core.ts` beside it, `.js` in JavaScript, which holds the markup, the CSS and the scene). Everything after it is built from the tokens below, so a second page reads as the same site: a loud brand studio. A yellow halftone ground, giant Archivo ExtraBold words, white pill actions and near-black type.

## Colors

| Token | Value | CSS variable | Tailwind | Use |
| --- | --- | --- | --- | --- |
| `background` | `#f6b90c` | `--background` | `bg-background` | Halftone yellow: the ground of every section. |
| `foreground` | `#17130a` | `--foreground` | `text-foreground` | Body text and headings on the background. |
| `primary` | `#ffffff` | `--primary` | `bg-primary` | White pill on yellow: the main action. |
| `primary-foreground` | `#17130a` | `--primary-foreground` | `text-primary-foreground` | Text and icons on primary. |
| `secondary` | `#17130a` | `--secondary` | `bg-secondary` | Secondary buttons and solid chips. |
| `secondary-foreground` | `#ffffff` | `--secondary-foreground` | `text-secondary-foreground` | Text and icons on secondary. |
| `muted` | `#ffd23a` | `--muted` | `bg-muted` | Alternate section background, quiet panels and inputs. |
| `muted-foreground` | `#4a3a0a` | `--muted-foreground` | `text-muted-foreground` | Captions, metadata and secondary text on the background. |
| `card` | `#ffffff` | `--card` | `bg-card` | Raised surfaces: cards, popovers, dialogs. |
| `card-foreground` | `#17130a` | `--card-foreground` | `text-card-foreground` | Text on card. |
| `border` | `#d99f00` | `--border` | `border-border` | Hairlines, dividers and input borders. |
| `ring` | `#17130a` | `--ring` | `ring-ring` | Keyboard focus ring. |

## Typography

- **Display** (`font-display`): Archivo, self-hosted in `public/fonts/archivo/` (OFL-1.1). Fallback: `"Arial Black", sans-serif`.
- **Body** (`font-sans`): Archivo, self-hosted in `public/fonts/archivo/` (OFL-1.1). Fallback: `ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`.
- **Mono** (`font-mono`): the system monospace, `ui-monospace, SFMono-Regular, Menlo, monospace`. Nothing to download.

Each level is a utility class (`type-<level>`) that sets family, size, line height, tracking and weight together; `text-<level>` sets the size alone. Sizes are fluid between the phone value (390px wide) and the desktop value (1440px).

| Level | Class | Family | Size (phone → desktop) | Weight | Line height | Tracking | Use |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `display` | `type-display` | Archivo | 96px → 292px | 800 | 0.8 | 0 | Giant single words. |
| `headline-lg` | `type-headline-lg` | Archivo | 40px → 72px | 800 | 0.9 | -0.02em | Section headings. |
| `headline-md` | `type-headline-md` | Archivo | 20px → 24px | 700 | 1.2 | -0.015em | Card titles, stats. |
| `body-lg` | `type-body-lg` | Archivo | 17px → 19.5px | 500 | 1.3 | -0.012em | Lead line. |
| `body-md` | `type-body-md` | Archivo | 16px | 500 | 1.45 | 0 | Running text. |
| `label-md` | `type-label-md` | Archivo | 13.5px | 600 | 1 | 0 | Buttons and nav. |
| `label-sm` | `type-label-sm` | Archivo | 12.5px | 600 | 1.2 | 0 | Card keys and captions. |

## Layout

- Spacing steps of 4px: `xs` 4px, `sm` 8px, `md` 16px, `lg` 24px, `xl` 40px, `2xl` 64px (Tailwind's own scale, `p-1` = 4px, covers these).
- Side gutter `px-gutter`: 20px on a phone to 44px at 1440px. Section rhythm `py-section`: 64px to 120px.
- Content width `max-w-content` (1200px), centred with `mx-auto`.

## Shapes

| Token | Value | Tailwind | Use |
| --- | --- | --- | --- |
| `sm` | 8px | `rounded-sm` | Small marks, tags, thumbnails. |
| `control` | 999px | `rounded-control` | Buttons, inputs, chips. |
| `surface` | 18px | `rounded-surface` | Cards, panels, dialogs. |
| `full` | 9999px | `rounded-full` | Avatars, dots, round icon buttons. |

## Motion

| Token | Duration | Easing | Tailwind | Use |
| --- | --- | --- | --- | --- |
| `state-change` | 250ms | `cubic-bezier(.2,.8,.2,1)` | `duration-(--duration-state-change) ease-state-change` | Hover, press and focus feedback on controls. |
| `surface-enter` | 350ms | `cubic-bezier(.2,.8,.2,1)` | `duration-(--duration-surface-enter) ease-surface-enter` | Menus, popovers and panels appearing. |
| `entrance` | 700ms | `cubic-bezier(.2,.8,.2,1)` | `duration-(--duration-entrance) ease-entrance` | A heading or block arriving once, as the hero's copy does. |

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
- Yellow is the ground, not an accent: sections stay on yellow or its orange halftone, with white type over photographs and near-black type on flat yellow.
- One word per section may be set enormous in Archivo ExtraBold and run behind a cut-out.

## Customising the hero

`components/Limelight.tsx` in Next.js, `src/components/Limelight.tsx` in Vite, `src/components/Limelight.vue` in Vue, `src/components/Limelight.astro` in Astro, `src/app/components/limelight.ts` in Angular (`.jsx` in JavaScript; each a thin wrapper around `limelight-core.ts` beside it, `.js` in JavaScript, which holds the markup, the CSS and the scene) takes these props. Pass them where the page renders it (`app/page.tsx` in Next.js, `src/App.tsx` in Vite, `src/App.vue` in Vue, `src/pages/index.astro` in Astro, `src/app/app.ts` in Angular). Pictures live in `public/design/websites/` (see `NOTICE`: their licence is not yet confirmed); fonts in `public/fonts/`.

| Prop | Type | Default | What it changes |
| --- | --- | --- | --- |
| `brand` | `string` | `"Limelight"` | the wordmark |
| `word` | `string` | `"SPOTTED"` | the giant word behind her |
| `cta` | `string` | `"Start a project"` | the nav button |
| `tone` | `string` | `"#f6b90c"` | the ground colour |
| `light` | `number` | `1` | the size of the light, 1 = normal |
| `portrait` | `string` | `"/design/websites/limelight/portrait.webp"` | the person, a transparent cut-out |
| `faces` | `string` | `"/design/websites/limelight/faces.webp"` | three square avatars side by side |
| `sound` | `boolean` | `false` | a tiny synthesized pop on the flash |
| `onCta` | `() => void` | — | called when the nav button is pressed |

```tsx
<Limelight />
<Limelight word="NOTICED" tone="#fb8b1e" light={1.3} />
```

`sound` is off by default. Turn it on only if the site owner wants interface sounds; even then the hero stays silent until the visitor interacts, and always when `<html data-cd-mute="1">`.

## Do's and Don'ts

- Do keep body text and its background at WCAG AA contrast (4.5:1); the token pairs in the front matter meet it.
- Do build new pages from the tokens and the `type-*` classes so they match the first screen.
- Don't load fonts from a third-party CDN; add new families to `public/fonts/` with their licence.
- Don't introduce new colours, radii or easings without adding them to the tokens here and in the theme.

## Hero reference

The full brief of the Limelight hero: how its first screen is built, layer by layer.

### Images (two)

1. `portrait.webp` (3046×2206, RGBA). Prompt (square, gpt-image class model):
   "Studio portrait photograph of an East Asian woman in her early thirties with a sharp, glossy, jet black blunt bob cut at jaw length with a heavy straight fringe just above the eyebrows, wearing a black fine-knit turtleneck. Evenly lit by one large soft key light from the front, slightly above, with gentle fill, so the whole face is clearly visible. Real skin texture with visible pores and tiny imperfections, natural unretouched look, sharp catchlights in the eyes. Calm, direct, confident gaze straight into the lens, mouth closed, head perfectly upright and symmetrical, facing the camera square on. Pure seamless bright white studio backdrop, evenly lit, no shadow on the backdrop, no vignette, no gradient. Editorial studio photograph shot on a medium format digital camera with a 110mm lens at f/8, everything in sharp focus including the hair edges. Framing: head and shoulders, the head centred and large, the whole hair inside the frame with a little white margin above it, both shoulders fully inside the frame with white margin left and right, the shoulders running out of the bottom edge. No jewelry, no text, no logo."
   Pick the person by two tests: the black silhouette alone is iconic at thumbnail size, and the lit face reads as a real studio photograph.
   Cut-out: because hair and jumper are black on white, key it by brightness instead of a subject mask. Background = the white region connected to the border; alpha in a 18 px band inside the edge = `(white − darkest channel) / (white − 105)` (so fine hairs keep partial alpha), fully opaque deeper in and on anything skin-coloured; un-mix the white out of the edge pixels and clamp them dark (no halo when the flash shows the hair). Small pockets of backdrop seen through the hair by her jaw are keyed the same way. Lanczos ×1.6, unsharp (radius 1.6, 60%). Then give the picture room: 200 more rows of jumper under the frame, and 520 px more on each side where every new column is the edge column slid down by `0.5k + 0.0009k²` px, so the shoulders keep sloping out of the bottom corners instead of ending in a vertical cut. cwebp q90, alpha q100, `-exact`.
   Where things are, in units of the picture's height, x from its centre line, y from its top: eyes (∓0.086, 0.365), cheeks (±0.115, 0.465), mouth (0, 0.562), fringe (0, 0.27), hair top 0.02, chin 0.61.
2. `faces.webp` (432×144): three square avatars side by side, cropped from one generated triptych of founder headshots on flat teal, coral and cobalt backdrops.

### Layers (back to front)

1. **Still fallback** (shown until WebGL2 draws, kept if it is missing): yellow `#f6b90c`; a CSS halftone (two offset radial-gradient dot layers, 1.1 px dots of `rgba(240,112,16,.8)` on a 10 px grid); an orange-red radial glow behind the head; the word as real text, white, masked from solid at 12% to 12% opacity at 88% of its height; the photo twice: once with `filter: brightness(0)` (the silhouette), once in colour under a radial mask centred on the eyes; a soft dark-olive gradient over the bottom 16%. The WebGL pass reads the boxes of the word and the photo from these DOM elements, so the layout is defined once, in CSS.
2. **WebGL2 canvas** (one context, DPR ≤ 2, one full-screen fragment pass, about 11 texture taps a pixel, paused off screen and in a hidden tab). All maths in layout px (when the hero is shown scaled down, the canvas resolution follows the scale).
   - The light `L`, radius `R = 0.127 × photo height × light` (about 98 px at 1440×810).
   - **Idle path**: a closed Catmull-Rom loop through seven points on her (left eye, right eye, right cheek, mouth, left cheek, left temple, fringe over the right eye), one lap 17.5 s. Within each leg the parameter is `s − (0.55/2π)·sin(2πs)`, so it slows to about 45% at each point and never stops. It starts between the eyes. It always stays on the face, so in any two seconds something of her is appearing or leaving.
   - **Pointer**: `L` eases to the pointer with `1 − e^(−k·dt)`, `k` gliding between 9 (in the hand) and 2.2 (returning to the path) at rate 3, so there is no overshoot and no jump when the pointer leaves.
   - **Ground**: a 45° screen, 7 px cells (6 px on phones). Light per cell `I = .02 + .22·n² + .74·halo² + .16·halo + .46·bell(L, 2.5R) + .26·flash`, where `n` is two octaves of value noise (140 px and 43 px, the unevenness of a print) and `halo` is a Gaussian behind her head (radii .59 × .53 of the photo height, so the heat shows well past the edges of her hair while the corners stay clean yellow, its centre pulled 20% toward the light). Dot radius `cell·(.07 + .43·√I)`, then the grit of a real print: each dot × `(.74 + .5·random)` and 3% of the dots at 60% size, plus ±1.5% grain on the ground; anti-aliased by 0.75 device px. Ink runs from orange (`tone × (.98,.74,.6)` mixed 42% with `#f25712`) to red (`tone × .9` mixed 78% with `#e82912`) as `I` rises, and toward `#ff781a` under the light. Under the dots the ground is the tone, mixed up to 50% with `#fc851a` across a slightly wider halo (radii .64 × .57) and a further 42% × halo³ with `#f24d12` at its core, and 50% with `#ffd657` in a pool under the light.
   - **Word**: Archivo 800, fitted in JS so it runs edge to edge (width = 101.2% of the hero, 20.3cqi for SPOTTED), line-height .8, centred at 58% of the height. Drawn white into a canvas texture with the page's font (waits for the font, redraws on `loadingdone`). Opacity runs from 1 at the cap top to .14 at the baseline (smoothstep from 14%); near the light it fills to solid (`+ .9·bell(L, 3.1R)`, less inside her shadow); colour `#fff9e6` to pure white near the light. Her shadow: the photo's alpha from a blurred mip (about 13 px), offset away from the light by `min(.24·d, 7.5% of the photo height)`, multiplies the letters by `(.70,.47,.25)` at 40 to 80%.
   - **Person**: black by default: 3.6% of the photo (warm tinted) plus a backlit wrap at the edges (`(1 − blurred alpha)² × (.55,.27,.05) × .34`). The light adds the photo back: `E = 1.5 · e^(−(d/R)^2.4) · mix(.6, 1, n·l)`, where `n` is a normal from the photo's own blurred brightness (brighter is nearer: gradient × 3 over 0.8% of the height) and `l` points to the light held `.95R` above the picture; lit colour `photo^1.05 × (1.07,.985,.87) × min(E, 1.32)`, faded to nothing between 84.5% and 91.5% of the picture's height, so the drawn-in rows under the photograph's own frame stay black even in the flash. Rim: `1 − alpha` sampled 3.2 px toward the light (plus 35% of a 9 px soft sample), × `bell(L, 3.6R)` × 1.25, colour `#ffcc6b`.
   - A dark-olive floor over the bottom 16% (48% on phones) so the copy reads; static grain ±1%.
   - **Flash** (press anywhere on the picture, or Enter/Space on the light button): `f = min(1, t/50 ms) · e^(−4.3·(t − 50 ms))`, about 0.9 s. It adds `1.06·f` to the exposure of the whole portrait (neutral white instead of warm), swells every dot, fills the word and lifts the frame by `.10·f²`. Sound: band-passed noise 3200→700 Hz for 110 ms, a 170→55 Hz thump for 90 ms and a 12 ms tick, all under 6% gain.
   - **Parallax**: camera `c = (sin(.23t)·9, sin(.17t+1)·4.5) px` plus the eased pointer (±18, ±10 px); × .45 on phones. Ground moves −.12c, word −.42c, person −1c, copy −1.4c, cards −1.7c.
   - **Entrance** (done by 1.2 s): the light fades up, the word rises 40 px, the copy 18 px, the cards 26 px; the canvas fades in over .4 s. The silhouette and ground are there from the first frame.
3. **UI** (Archivo for everything)
   - Nav at 28 px: mark (a dark disc with a white disc inside, upper right) + "Limelight" 21/700 −.025em; links Work, Services, Studio, Contact 14.5/500; white pill "Start a project" 13.5/600, ink `#17130a`, padding 12/20.
   - Bottom left, 42 px from the bottom, 372 px wide: three 38 px avatar discs (2 px white ring, overlapping by 12 px), "Rated 4.9 by / 212 founders" 13.5/500; then the paragraph 19.5/1.3/500 −.012em, white: "We put brands where the light is. Identity, campaigns and launch films for founders done with being overlooked."
   - Bottom right, two cards 178×138, radius 18, gap 14. White card: "Brand recall" 12.5/600 with a three-dot mark, "+38%" 36/600 −.04em, "average after a relaunch" 11.5 at 62%. Dark card: a deep tint of the ground, `color-mix(in srgb, tone 27%, #170f03)` at 82% opacity (`rgba(72,54,10,.80)` on yellow), with a 14 px backdrop blur and a 1 px warm inner line: "Next opening" with a yellow dot, "March" 30/600, "2 slots left".
   - 38 and 212 count up once (0.3 to 1.5 s, ease-out cubic) and hold.

Colours: ground `#f6b90c`, ink `#17130a`, white, olive `rgba(72,54,10,.8)`, accent dot `#ffd23a`. The ground is a prop; tangerine `#fb8b1e` and rose `#f4628c` also work because the dot inks are derived from it.

### Responsive

- ≤ 900 px: nav links hidden; copy 300 px wide at 17 px; cards 150×126.
- ≤ 640 px (phone): the word moves above her (centred at 16.2% of the height, still edge to edge) with the top of her hair over its lower edge; the photo starts at 17.5% and is 66% of the height tall, so her head fills most of the width; the copy (17 px) and the two cards (side by side, flexible, 120 px tall) stack over her jumper, with the dark floor rising to 48%.

### Keyboard and reduced motion

A visually hidden button after the nav ("Move the light with the arrow keys, Enter fires the flash") becomes visible on focus: arrows move the light by 5% of the photo height, Enter or Space fires the flash, blur gives the light back to its path. Reduced motion: no entrance, no count-up, no path, no parallax: one finished frame with a slightly larger light resting between her eyes.
