---
version: "alpha"
name: "Alpina"
description: "A night train crossing a stone viaduct at sunrise, alive like footage: the train runs car by car while mist and light move through the valley."
colors:
  background: "#ffffff"
  foreground: "#1a1208"
  primary: "#d4321c"
  primary-foreground: "#ffffff"
  secondary: "#1a1208"
  secondary-foreground: "#ffffff"
  muted: "#f3f1ee"
  muted-foreground: "#6a655e"
  card: "#ffffff"
  card-foreground: "#1a1208"
  border: "#e9e6e1"
  ring: "#d4321c"
typography:
  display:
    fontFamily: "Archivo"
    fontSize: "132px"
    fontWeight: 800
    lineHeight: 0.86
    letterSpacing: "-0.01em"
    fontVariation: "'wdth' 72"
  headline-lg:
    fontFamily: "Archivo"
    fontSize: "64px"
    fontWeight: 800
    lineHeight: 0.92
    letterSpacing: "-0.005em"
    fontVariation: "'wdth' 72"
  headline-md:
    fontFamily: "Inter Tight"
    fontSize: "24px"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.01em"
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
    fontFamily: "Inter Tight"
    fontSize: "14px"
    fontWeight: 500
    lineHeight: 1
  label-sm:
    fontFamily: "Inter Tight"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: 1.2
  phone:
    display:
      fontFamily: "Archivo"
      fontSize: "68px"
      fontWeight: 800
      lineHeight: 0.86
      letterSpacing: "-0.01em"
      fontVariation: "'wdth' 72"
    headline-lg:
      fontFamily: "Archivo"
      fontSize: "36px"
      fontWeight: 800
      lineHeight: 0.92
      letterSpacing: "-0.005em"
      fontVariation: "'wdth' 72"
    headline-md:
      fontFamily: "Inter Tight"
      fontSize: "20px"
      fontWeight: 600
      lineHeight: 1.2
      letterSpacing: "-0.01em"
    body-lg:
      fontFamily: "Inter Tight"
      fontSize: "15.5px"
      fontWeight: 400
      lineHeight: 1.45
rounded:
  sm: "14px"
  control: "999px"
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
    gutter: "16px"
    section: "64px"
motion:
  state-change:
    duration: "180ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(.3,1.4,.5,1)"
  surface-enter:
    duration: "320ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(.3,1.3,.5,1)"
  entrance:
    duration: "1050ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(.16,.84,.24,1)"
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

# Alpina · night-train hero

> The design system of the Alpina hero, carried to every page of the site. The YAML front matter is the normative token set in the open DESIGN.md format (`version: alpha`); `app/theme.css` or `src/theme.css` or `src/styles/theme.css` holds the same tokens as CSS variables and a Tailwind v4 theme, imported by `app/globals.css` or `src/index.css` or `src/styles/global.css` or `src/styles.css`. Change a token in both places.

## Overview

The first screen of a night-train company running sleepers from Zurich to Venice through the Alps. The picture is a real place at sunrise: a curved stone viaduct high over a gorge, snow peaks lit pink behind, mist lying in the valley and a village with a white church far below. It is alive, like footage: the red train really travels across the viaduct, car by car, getting larger as it comes towards you and slipping behind the trees at both ends so the loop never shows; mist rolls through the valley, wisps of cloud drift on the peaks, shafts of low sun fan across the valley, and the scene is built in planes that part slowly on their own and more under the pointer. The one piece of product UI is the booking pill: pick a departure and the fare updates, Book holds the cabin.

The hero is the first screen: `components/Alpina.tsx` in Next.js, `src/components/Alpina.tsx` in Vite, `src/components/Alpina.vue` in Vue, `src/components/Alpina.astro` in Astro, `src/app/components/alpina.ts` in Angular (`.jsx` in JavaScript; each a thin wrapper around `alpina-core.ts` beside it, `.js` in JavaScript, which holds the markup, the CSS and the scene). Everything after it is built from the tokens below, so a second page reads as the same site: a warm, cinematic travel brand. Condensed uppercase Archivo headlines, quiet Inter Tight text, white pill controls with warm ink, and signal red only where the visitor commits.

## Colors

| Token | Value | CSS variable | Tailwind | Use |
| --- | --- | --- | --- | --- |
| `background` | `#ffffff` | `--background` | `bg-background` | Page background for every section after the hero. |
| `foreground` | `#1a1208` | `--foreground` | `text-foreground` | Body text and headings on the background. |
| `primary` | `#d4321c` | `--primary` | `bg-primary` | Signal red: Book and other commit actions, low-availability counts, the focus ring. |
| `primary-foreground` | `#ffffff` | `--primary-foreground` | `text-primary-foreground` | Text and icons on primary. |
| `secondary` | `#1a1208` | `--secondary` | `bg-secondary` | Warm ink: the selected date, solid secondary buttons. |
| `secondary-foreground` | `#ffffff` | `--secondary-foreground` | `text-secondary-foreground` | Text and icons on secondary. |
| `muted` | `#f3f1ee` | `--muted` | `bg-muted` | Alternate section background, quiet panels and inputs. |
| `muted-foreground` | `#6a655e` | `--muted-foreground` | `text-muted-foreground` | Captions, metadata and secondary text on the background. |
| `card` | `#ffffff` | `--card` | `bg-card` | Raised surfaces: cards, popovers, dialogs. |
| `card-foreground` | `#1a1208` | `--card-foreground` | `text-card-foreground` | Text on card. |
| `border` | `#e9e6e1` | `--border` | `border-border` | Hairlines, dividers and input borders. |
| `ring` | `#d4321c` | `--ring` | `ring-ring` | Keyboard focus ring. |

## Typography

- **Display** (`font-display`): Archivo, self-hosted in `public/fonts/archivo/` (OFL-1.1). Fallback: `ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`.
- **Body** (`font-sans`): Inter Tight, self-hosted in `public/fonts/inter-tight/` (OFL-1.1). Fallback: `ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`.
- **Mono** (`font-mono`): the system monospace, `ui-monospace, SFMono-Regular, Menlo, monospace`. Nothing to download.

Each level is a utility class (`type-<level>`) that sets family, size, line height, tracking and weight together; `text-<level>` sets the size alone. Sizes are fluid between the phone value (390px wide) and the desktop value (1440px).

| Level | Class | Family | Size (phone → desktop) | Weight | Line height | Tracking | Use |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `display` | `type-display` | Archivo ('wdth' 72) | 68px → 132px | 800 | 0.86 | -0.01em | Page titles, set like the hero headline. Uppercase. |
| `headline-lg` | `type-headline-lg` | Archivo ('wdth' 72) | 36px → 64px | 800 | 0.92 | -0.005em | Section headings. Uppercase. |
| `headline-md` | `type-headline-md` | Inter Tight | 20px → 24px | 600 | 1.2 | -0.01em | Card titles, route names. |
| `body-lg` | `type-body-lg` | Inter Tight | 15.5px → 17px | 400 | 1.45 | 0 | Lead line under a heading. |
| `body-md` | `type-body-md` | Inter Tight | 15px | 400 | 1.5 | 0 | Running text. |
| `label-md` | `type-label-md` | Inter Tight | 14px | 500 | 1 | 0 | Buttons, nav, pill segments. |
| `label-sm` | `type-label-sm` | Inter Tight | 12px | 500 | 1.2 | 0 | Captions, fares, seat counts. |

## Layout

- Spacing steps of 4px: `xs` 4px, `sm` 8px, `md` 16px, `lg` 24px, `xl` 40px, `2xl` 64px (Tailwind's own scale, `p-1` = 4px, covers these).
- Side gutter `px-gutter`: 16px on a phone to 44px at 1440px. Section rhythm `py-section`: 64px to 120px.
- Content width `max-w-content` (1200px), centred with `mx-auto`.

## Shapes

| Token | Value | Tailwind | Use |
| --- | --- | --- | --- |
| `sm` | 14px | `rounded-sm` | Small marks, tags, thumbnails. |
| `control` | 999px | `rounded-control` | Buttons, inputs, chips. |
| `surface` | 20px | `rounded-surface` | Cards, panels, dialogs. |
| `full` | 9999px | `rounded-full` | Avatars, dots, round icon buttons. |

## Motion

| Token | Duration | Easing | Tailwind | Use |
| --- | --- | --- | --- | --- |
| `state-change` | 180ms | `cubic-bezier(.3,1.4,.5,1)` | `duration-(--duration-state-change) ease-state-change` | Hover, press and focus feedback on controls. |
| `surface-enter` | 320ms | `cubic-bezier(.3,1.3,.5,1)` | `duration-(--duration-surface-enter) ease-surface-enter` | Menus, popovers and panels appearing. |
| `entrance` | 1050ms | `cubic-bezier(.16,.84,.24,1)` | `duration-(--duration-entrance) ease-entrance` | A heading or block arriving once, as the hero's copy does. |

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
- Photography carries the brand: full-bleed, warm, natural colour. Type on a picture is white with a soft shadow and sits in open sky.
- Booking controls look like the hero's pill: white, ink text, rounded fully; red appears only on the commit action and on scarcity.

## Customising the hero

`components/Alpina.tsx` in Next.js, `src/components/Alpina.tsx` in Vite, `src/components/Alpina.vue` in Vue, `src/components/Alpina.astro` in Astro, `src/app/components/alpina.ts` in Angular (`.jsx` in JavaScript; each a thin wrapper around `alpina-core.ts` beside it, `.js` in JavaScript, which holds the markup, the CSS and the scene) takes these props. Pass them where the page renders it (`app/page.tsx` in Next.js, `src/App.tsx` in Vite, `src/App.vue` in Vue, `src/pages/index.astro` in Astro, `src/app/app.ts` in Angular). Pictures live in `public/design/websites/` (see `NOTICE`: their licence is not yet confirmed); fonts in `public/fonts/`.

| Prop | Type | Default | What it changes |
| --- | --- | --- | --- |
| `brand` | `string` | `"Alpina"` | the wordmark |
| `cta` | `string` | `"Book a cabin"` | the button in the nav |
| `accent` | `string` | `"#d4321c"` | the Book button, the selected date, focus |
| `speed` | `number` | `1` | how fast the train runs (1 = 11 m/s) |
| `plate` | `string` | `"/design/websites/alpina/plate.webp"` | the scene with an empty viaduct |
| `train` | `string` | `"/design/websites/alpina/train.webp"` | the train, cut out (as it sits in the plate) |
| `fg` | `string` | `"/design/websites/alpina/fg.webp"` | the trees in front of the track, cut out |
| `masks` | `string` | `"/design/websites/alpina/masks.webp"` | R depth, G mist, B clouds |
| `sound` | `boolean` | `false` | tiny synthesized sounds on interaction |
| `onBook` | `(d: { date: string; fare: number }) => void` | — | called with the chosen departure when Book is pressed |

```tsx
<Alpina />
<Alpina speed={1.4} accent="#1f5fae" cta="See the cabins" />
```

`sound` is off by default. Turn it on only if the site owner wants interface sounds; even then the hero stays silent until the visitor interacts, and always when `<html data-cd-mute="1">`.

Text that is not a prop, such as the headline, is written in the component's JSX; change it there and keep the line breaks and lengths close to the original so the composition holds.

## Do's and Don'ts

- Do keep body text and its background at WCAG AA contrast (4.5:1); the token pairs in the front matter meet it.
- Do build new pages from the tokens and the `type-*` classes so they match the first screen.
- Don't load fonts from a third-party CDN; add new families to `public/fonts/` with their licence.
- Don't introduce new colours, radii or easings without adding them to the tokens here and in the theme.

## Hero reference

The full brief of the Alpina hero: how its first screen is built, layer by layer.

### Images (one generated plate, three files cut from it)

Plate prompt (landscape, 1536×1024, gpt-image class model):
"Golden-hour aerial photograph of a curved stone railway viaduct high over a forested Alpine gorge, a red Swiss electric train (locomotive and three red coaches) crossing it, snow-capped peaks lit pink and gold behind under a clear blue sky, the sun rising at the far left horizon with a warm peach glow, a green valley with a village and white church far below on the left with low mist lying in it, a river, conifers in the foreground lower left, a sunlit limestone cliff at the right. 35 mm, drone height, crisp, natural colour, Kodak Portra warmth, real photography. Open sky in the upper left third for a headline. No text, no logos."

Then the same photo edited to remove the train (an image-edit pass: "remove the red train from the viaduct so the empty track, parapet and overhead line continue along the curve, keep everything else identical"). The two are pixel-aligned (phase correlation < 0.2 px).

- `plate.webp`: the empty plate, Lanczos ×1.875 to 2880×1920, unsharp 1.4px 45%, cwebp q86.
- `train.webp` (1387×415, alpha): the train lifted out of the ORIGINAL photo (Apple Vision subject lift on a 4× crop), so its light and grain are the plate's own. It sits at plate (960.5, 492.75) at 4 sprite px per plate px.
- `fg.webp` (1312×1151, alpha): plate pixels cut with painted masks (zones × a foliage key: HSV saturation > .38, hue 35–110°). Rows 0–617 = things at viaduct depth that stand in front of the track (the trees where the track enters the forest at the hairpin, the catenary pole at x 773); rows 618–1150 = the near trees and rock lower left (plate 560–1260 × 740–1024).
- `masks.webp` (768×512): R = depth (0 sky and peaks, 1 everything nearer, feathered 14px), G = where mist may live (five soft ellipses along the valley floor and the slope), B = where cloud may live (two ellipses on the peaks, one on the far ridge).

### Layers (back to front)

1. **Still**: the plate as a CSS background (shown until WebGL draws, kept if WebGL is missing).
2. **WebGL canvas** (one WebGL1 context, DPR ≤ 2, paused off screen). The plate is mapped like `cover` ×1.06 overscan (phone ×1.08, focus x .68 on the viaduct). Fragment shader, ≤ 8 texture reads in any pixel:
   - Parallax: plate uv shifted by mix(far, mid, depth).
   - Mist: fbm of a 256² 4-channel value-noise texture (16 smooth quintic cells per repeat, one octave per channel at ×1, 2.03, 4.11, 8.27), q = (u·.32 − .0034t, v·1.05), domain-warped by one coarse tap, `smoothstep(.38,.68)` × G × .82, colour from cool (.82,.85,.89) to sunlit (1,.92,.82) towards the sun.
   - Cloud: the same at q = (u·.38 + .0026t, v·1.5), `smoothstep(.40,.66)` × B × .78, colour (1,.95,.93).
   - Sun shafts: two taps of the noise along the angle from the sun (−.02, .33), `smoothstep(.48,.82)` × exp(−2.1·dist) below the sun line, + rgb(1,.76,.46) × .2; the sun glow breathes (.09 ± .035, sin .45t).
3. **Train canvas** (2D, DPR ≤ 2). The track is a Catmull-Rom line of 31 hand-placed plate points under the train's near side, each with g (plate px per metre: 6.8 at the near end → 2.3 on the hairpin) and h (train height px: 52 → 25). Distances are integrated in metres, so the train slows and shrinks as it goes away. Each car (locomotive + 7 coaches cycling the three coach cut-outs, 166 m) is cut into 8 vertical strips; each strip is drawn with its own affine matrix that maps its source baseline (where it sat in the photo) and vertical onto the track chord and the local height. Speed 11 m/s × `speed`; trains follow 60 m apart; at 3 s after mount the locomotive sits exactly where the photo had it. Two warm headlamp glows (`lighter`). Then the viaduct-depth occluders from fg.webp.
4. **Near trees** (fg.webp lower part, DOM layer).
5. **Shade** (top 36% → 0 at 42%, bottom 42% dark) and a 9% multiply grain.
6. **Copy, pill, nav.**

Parallax (px at 1440, eased with 1 − e^(−2.6dt)): far 3/2, mid 12/6, near trees 30/12, headline −10/−5 (moves the other way). Ambient dolly with no pointer: x = .42 sin .39t + .18 sin(.17t + 1.3), y = .3 sin(.27t + .6); with a pointer, 85% pointer + 35% dolly.

### Copy

Nav: mountain mark + "Alpina" · Routes · Cabins · Dining · white pill "Book a cabin". Headline "Sleep through / the Alps." Line: "Zurich to Venice overnight. Board at 21:40, wake up at the lagoon." Pill: "Zurich → Venice" | "Fri 14 Mar ⌄" | "Sleeper for 2 · €340" | red "Book" → "✓ Held". Departures (popover above the pill, "Departures · 21:40 from Zürich HB"): Thu 13 €310 4 left · Fri 14 €340 2 left · Sat 15 €385 1 left (red) · Sun 16 €295 6 left · Mon 17 €260 9 left · Tue 18 €260 8 left · Wed 19 €275 7 left.

### Type and colour

Headline **Archivo** 800 at wdth 72, `clamp(56px, 9.17cqi, 140px)` (132px at 1440), line-height .86, uppercase, word-spacing .08em, a soft drop-shadow filter. UI **Inter Tight** 400–600: logo 18/600, nav 14/500, line 17/1.45, pill 14, day chips 11/19/12/10. White on the picture; pill ink #1a1208 on #fff; accent signal red #d4321c (Book, low-seat count, focus ring); selected day #1a1208.

### Layout

1440×810 is the composition: nav 30px from the top, 44px sides; headline at 56/150 over the sky; line 20px below (max 420px); pill 56px left, 44px from the bottom. The viaduct and train fill the centre right. Phone (≤ 640px container): the picture re-framed on the viaduct, headline 17.4cqi in three lines at top 96px, the pill becomes a card (route, date | fare, full-width Book), the departures scroll sideways.

### Motion timings

Entrance (done by 1.5 s): headline lines rise out of masks 1.05 s cubic-bezier(.16,.84,.24,1) at .15/.27 s; nav fades .1 s; line .5 s; pill rises .45 s. Popover pops .32 s cubic-bezier(.3,1.3,.5,1); the fare rolls in .42 s; Book flips to Held .36 s and resets after 2.2 s. Sounds: a 620 Hz tick on open, an 880→1320 Hz triangle blip on pick, a 659 + 988 Hz two-note chime on Book (≤ 60 ms each, peak ≤ .04).

Reduced motion: no entrance, the train stands where the photo has it, nothing drifts.
