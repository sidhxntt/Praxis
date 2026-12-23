---
version: "alpha"
name: "Vesper"
description: "A personal system that reads your day, shown as thirteen live tiles floating at three depths around a figure on a black stage."
colors:
  background: "#e2e2e0"
  foreground: "#0b0b0c"
  primary: "#0b0b0c"
  primary-foreground: "#ffffff"
  secondary: "#ffffff"
  secondary-foreground: "#0b0b0c"
  muted: "#ececea"
  muted-foreground: "#585856"
  card: "#030303"
  card-foreground: "#ffffff"
  border: "#d3d3d1"
  ring: "#0b0b0c"
typography:
  display:
    fontFamily: "Inter Tight"
    fontSize: "60px"
    fontWeight: 700
    lineHeight: 0.96
    letterSpacing: "-0.038em"
  headline-lg:
    fontFamily: "Inter Tight"
    fontSize: "44px"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "-0.035em"
  headline-md:
    fontFamily: "Inter Tight"
    fontSize: "21px"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.02em"
  body-lg:
    fontFamily: "Inter Tight"
    fontSize: "16px"
    fontWeight: 500
    lineHeight: 1.32
    letterSpacing: "-0.008em"
  body-md:
    fontFamily: "Inter Tight"
    fontSize: "15px"
    fontWeight: 500
    lineHeight: 1.45
    letterSpacing: "-0.005em"
  label-md:
    fontFamily: "Inter Tight"
    fontSize: "15px"
    fontWeight: 600
    lineHeight: 1
    letterSpacing: "-0.01em"
  label-sm:
    fontFamily: "Inter Tight"
    fontSize: "13.5px"
    fontWeight: 500
    lineHeight: 1.2
  phone:
    display:
      fontFamily: "Inter Tight"
      fontSize: "40px"
      fontWeight: 700
      lineHeight: 0.96
      letterSpacing: "-0.038em"
    headline-lg:
      fontFamily: "Inter Tight"
      fontSize: "30px"
      fontWeight: 700
      lineHeight: 1
      letterSpacing: "-0.035em"
    headline-md:
      fontFamily: "Inter Tight"
      fontSize: "19px"
      fontWeight: 600
      lineHeight: 1.2
      letterSpacing: "-0.02em"
    body-lg:
      fontFamily: "Inter Tight"
      fontSize: "15px"
      fontWeight: 500
      lineHeight: 1.32
      letterSpacing: "-0.008em"
rounded:
  sm: "6px"
  control: "24px"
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
    duration: "520ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(.3,1.4,.5,1)"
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

# Vesper: a board of floating tiles around one figure

> The design system of the Vesper hero, carried to every page of the site. The YAML front matter is the normative token set in the open DESIGN.md format (`version: alpha`); `app/theme.css` or `src/theme.css` or `src/styles/theme.css` holds the same tokens as CSS variables and a Tailwind v4 theme, imported by `app/globals.css` or `src/index.css` or `src/styles/global.css` or `src/styles.css`. Change a token in both places.

## Overview

Build the first screen of **Vesper**, a personal system that reads your day (light, sleep, focus, meetings) and shows it as live tiles. One screen, no scroll. The idea is **depth**: a black stage in the middle of a pale page, and thirteen small objects floating around it and over its edges at three distances from the viewer.

The hero is the first screen: `components/Vesper.tsx` in Next.js, `src/components/Vesper.tsx` in Vite, `src/components/Vesper.vue` in Vue, `src/components/Vesper.astro` in Astro, `src/app/components/vesper.ts` in Angular (`.jsx` in JavaScript; each a thin wrapper around `vesper-core.ts` beside it, `.js` in JavaScript, which holds the markup, the CSS and the scene). Everything after it is built from the tokens below, so a second page reads as the same site: a personal system shown as objects in space. Inter Tight in ink on pale grey, a black stage with floating rounded tiles, white and black pill actions.

## Colors

The light `#ff2a1f` and the marker yellow `#ffd94a` are signals inside tiles (a live dot, a needle), never backgrounds or text.

| Token | Value | CSS variable | Tailwind | Use |
| --- | --- | --- | --- | --- |
| `background` | `#e2e2e0` | `--background` | `bg-background` | Page background for every section after the hero. |
| `foreground` | `#0b0b0c` | `--foreground` | `text-foreground` | Body text and headings on the background. |
| `primary` | `#0b0b0c` | `--primary` | `bg-primary` | The one action colour: primary buttons, the selected state, key highlights. |
| `primary-foreground` | `#ffffff` | `--primary-foreground` | `text-primary-foreground` | Text and icons on primary. |
| `secondary` | `#ffffff` | `--secondary` | `bg-secondary` | Secondary buttons and solid chips. |
| `secondary-foreground` | `#0b0b0c` | `--secondary-foreground` | `text-secondary-foreground` | Text and icons on secondary. |
| `muted` | `#ececea` | `--muted` | `bg-muted` | Alternate section background, quiet panels and inputs. |
| `muted-foreground` | `#585856` | `--muted-foreground` | `text-muted-foreground` | Captions, metadata and secondary text on the background. |
| `card` | `#030303` | `--card` | `bg-card` | The black stage: tiles and feature panels float on it. |
| `card-foreground` | `#ffffff` | `--card-foreground` | `text-card-foreground` | Text on card. |
| `border` | `#d3d3d1` | `--border` | `border-border` | Hairlines, dividers and input borders. |
| `ring` | `#0b0b0c` | `--ring` | `ring-ring` | Keyboard focus ring. |

## Typography

- **Display** (`font-display`): Inter Tight, self-hosted in `public/fonts/inter-tight/` (OFL-1.1). Fallback: `ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`.
- **Body** (`font-sans`): Inter Tight, self-hosted in `public/fonts/inter-tight/` (OFL-1.1). Fallback: `ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`.
- **Mono** (`font-mono`): the system monospace, `ui-monospace, SFMono-Regular, Menlo, monospace`. Nothing to download.

Each level is a utility class (`type-<level>`) that sets family, size, line height, tracking and weight together; `text-<level>` sets the size alone. Sizes are fluid between the phone value (390px wide) and the desktop value (1440px).

| Level | Class | Family | Size (phone → desktop) | Weight | Line height | Tracking | Use |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `display` | `type-display` | Inter Tight | 40px → 60px | 700 | 0.96 | -0.038em | Page titles. |
| `headline-lg` | `type-headline-lg` | Inter Tight | 30px → 44px | 700 | 1 | -0.035em | Section headings. |
| `headline-md` | `type-headline-md` | Inter Tight | 19px → 21px | 600 | 1.2 | -0.02em | Tile and card titles. |
| `body-lg` | `type-body-lg` | Inter Tight | 15px → 16px | 500 | 1.32 | -0.008em | Lead line. |
| `body-md` | `type-body-md` | Inter Tight | 15px | 500 | 1.45 | -0.005em | Running text. |
| `label-md` | `type-label-md` | Inter Tight | 15px | 600 | 1 | -0.01em | Buttons. |
| `label-sm` | `type-label-sm` | Inter Tight | 13.5px | 500 | 1.2 | 0 | Kickers, tabs, metadata. |

## Layout

- Spacing steps of 4px: `xs` 4px, `sm` 8px, `md` 16px, `lg` 24px, `xl` 40px, `2xl` 64px (Tailwind's own scale, `p-1` = 4px, covers these).
- Side gutter `px-gutter`: 20px on a phone to 44px at 1440px. Section rhythm `py-section`: 64px to 120px.
- Content width `max-w-content` (1200px), centred with `mx-auto`.

## Shapes

| Token | Value | Tailwind | Use |
| --- | --- | --- | --- |
| `sm` | 6px | `rounded-sm` | Small marks, tags, thumbnails. |
| `control` | 24px | `rounded-control` | Buttons, inputs, chips. |
| `surface` | 22px | `rounded-surface` | Cards, panels, dialogs. |
| `full` | 9999px | `rounded-full` | Avatars, dots, round icon buttons. |

## Motion

| Token | Duration | Easing | Tailwind | Use |
| --- | --- | --- | --- | --- |
| `state-change` | 200ms | `cubic-bezier(.2,.8,.2,1)` | `duration-(--duration-state-change) ease-state-change` | Hover, press and focus feedback on controls. |
| `surface-enter` | 520ms | `cubic-bezier(.3,1.4,.5,1)` | `duration-(--duration-surface-enter) ease-surface-enter` | Menus, popovers and panels appearing. |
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
- Depth is the idea: tiles float at a few depths on the black stage, with soft blurred shadows; the page around the stage stays pale grey.
- Big numbers are Inter Tight Light (300); headings are Bold (700).

## Customising the hero

`components/Vesper.tsx` in Next.js, `src/components/Vesper.tsx` in Vite, `src/components/Vesper.vue` in Vue, `src/components/Vesper.astro` in Astro, `src/app/components/vesper.ts` in Angular (`.jsx` in JavaScript; each a thin wrapper around `vesper-core.ts` beside it, `.js` in JavaScript, which holds the markup, the CSS and the scene) takes these props. Pass them where the page renders it (`app/page.tsx` in Next.js, `src/App.tsx` in Vite, `src/App.vue` in Vue, `src/pages/index.astro` in Astro, `src/app/app.ts` in Angular). Pictures live in `public/design/websites/` (see `NOTICE`: their licence is not yet confirmed); fonts in `public/fonts/`.

| Prop | Type | Default | What it changes |
| --- | --- | --- | --- |
| `brand` | `string` | `"Vesper"` | the wordmark |
| `line` | `string` | `"Vesper reads\nyour day."` | the headline on the stage (\n breaks the line) |
| `cta` | `string` | `"Get early access"` | the white button |
| `figure` | `string` | `"/design/websites/vesper/figure.webp"` | the person, on pure black |
| `light` | `string` | `"#ff2a1f"` | the colour of the light behind the person: "#ff2a1f" \| "#ff2d8a" \| "#ff8a1f" \| "#2f6bff" |
| `depth` | `number` | `1` | how far the tiles part, 1 = normal |
| `sound` | `boolean` | `false` | a soft tap when a tile is pressed |
| `onCta` | `() => void` | — | called when the white button is pressed |

```tsx
<Vesper />
<Vesper line={"Your day,\nread for you."} light="#2f6bff" depth={1.4} />
```

`sound` is off by default. Turn it on only if the site owner wants interface sounds; even then the hero stays silent until the visitor interacts, and always when `<html data-cd-mute="1">`.

## Do's and Don'ts

- Do keep body text and its background at WCAG AA contrast (4.5:1); the token pairs in the front matter meet it.
- Do build new pages from the tokens and the `type-*` classes so they match the first screen.
- Don't load fonts from a third-party CDN; add new families to `public/fonts/` with their licence.
- Don't introduce new colours, radii or easings without adding them to the tokens here and in the theme.

## Hero reference

The full brief of the Vesper hero: how its first screen is built, layer by layer.

### The picture (one, generated)
`figure.webp`, square, 1100 px:

> Studio photograph of a young man with short curly dark hair, no hat, head and shoulders, three-quarter view turned toward camera right, chin slightly down, against a pure black background. Lit ONLY by one saturated deep red rim light from behind and camera left: a glowing red edge along the back of the head, the ear, the jaw line, the neck and the top of the shoulders, with soft red light wrapping onto the cheekbone, the bridge of the nose and the lips; the rest of the face stays in deep black shadow, eyes barely visible. He wears a plain black crew-neck sweater whose shoulders catch the red light. Low-key, very high contrast, real skin texture with pores, fine film grain, 85mm at f/2. The head sits in the left-centre of the frame, empty pure black on the right third and above the head. No text, no logos, no border, no other light sources, no blue.

It must be a photograph (skin, grain), never a 3D mannequin. Because it is red on pure black, another light colour is the same file with `filter: hue-rotate()` (rose −38°, amber +26°, blue +222°).

### The board
Draw everything on a fixed board of **1440×900** and scale the whole board to the space (`scale = min(width/1440, height/900)`), so every distance below is in board pixels.

- **Page**: `#e2e2e0`, with a soft radial lift to `#ececea` in the middle and `#d3d3d1` at the corners.
- **Corners of the page** (15 px, Inter Tight 500): top left `Vesper` (21 px, 600, `#0b0b0c`) + `beta` in `#9a9a98`; top right `Tiles  Sources  Privacy` in `#8a8a88` and `Sign in` in ink 600; bottom left `Main board` grey; bottom right `Vesper` ink + `thirteen live tiles` grey.
- **Stage**: 976×624 at (232, 138), radius 30, `#030303`, a long soft shadow under it. Inside, back to front:
  1. a red glow behind the head: an ellipse of the light colour at 46% → 16% → 0, breathing (opacity .42 ↔ .9, scale .94 ↔ 1.05, 5.2 s, alternate);
  2. the photograph, 104% of the stage height, left edge at 156 px, its right 30% faded out with a mask; its opacity breathes .82 ↔ 1 on the same clock;
  3. a veil: black from the bottom (0 at 56% to .82 at 98%) and a little from both sides, so type reads;
  4. small tabs at (304, 28): **Today** white, `Week  Sources  Notes` at 50% white, 13.5 px 600;
  5. the copy, bottom left (44 px in, 44 px up, 420 wide): a kicker `● Reading 13 signals` (13.5 px, 62% white, the dot in the light colour with a pulsing ring); the headline **Vesper reads / your day.** (60 px, 700, line-height .96, tracking −.038em, two lines); one line `Light, sleep, focus and meetings, as live tiles on your desk.` (16 px, 62% white, 300 wide); a white pill button `Get early access →` (48 px high, 15.5 px 600, ink text).

### The tiles
One tile is **182×218, radius 22**, drawn once and scaled. Its ground is a flat gradient plus two or three big soft radial lobes that drift on their own clocks (9, 11, 13 s, alternate) and a film-grain overlay at 34%; a hairline of white at 10% and a brighter top edge. Top left a two-line label, 13.5 px: the name in 600, a second line at 56% white. Bottom left a word at 62% white, 12.5 px. In the middle ONE instrument.

Readings are set in **round dots** on a 6×9 matrix per glyph (pitch 3.9 px, dot 80% of the pitch, white with a faint glow); when a reading changes the dots flicker in over 520 ms.

| Tile | Place (x, y), scale, depth | Ground | Instrument and copy |
|---|---|---|---|
| Steadiness / Heart, at rest | (812, 304), 1, far | violet `#7767cf` → `#c49ccc` | dots `62`; two fine cream sine waves on a hairline, a yellow triangle riding the main one; `Even` |
| Sleep / Last night | (1006, 304), 1, far | teal `#18a7a0` → `#0c6f78` | a thin ring (r 44) filled to the percentage, a leaf-like yellow curve swaying across; dots `81` + small `%`; `7 h 12` |
| Mood / Lift since noon | (812, 532), 1, far | magenta `#e0186c`, a dark plum heart | dots `+4`; 25 thin bars flickering, the middle five amber; `Bright` |
| Movement / By the hour | (1006, 532), 1, far | navy `#0a1a3c` with a blue glow | a crosshair and 13 soft blue bubbles that wander; `Early` … `Late` |
| Whole day / All tiles (wide, 300×118) | (246, 744), 1, middle | sand `#8a6a4e` → `#b98c60` | dots `93%`; 13 yellow lines whose widths draw a lens, breathing; a yellow triangle; `An even day` |
| Room light / Colour | (300, 34), 1.16, middle | bottle green `#33705a` → `#0b241b` | a mint disc with 18 tiny rays, on a stem, riding a cool-blue ruler with a triangle under it (±35 px, 9 s); `Neutral 4,200 K` |
| Meetings / Next: Design review | (1000, 78), 1, middle | wine `#2a0716` → fire `#ff7a1f` | dots `14:30`; tall red lines sliding left, four brighter ones breathing; a small ring top right |
| Outside / Right now | (86, 172), 1.06, near | crimson `#d81f3f`, a dark heart, a hot floor | dots `19°`; a ruler of ticks (1 px every 4 px, a taller one every 20) with a yellow needle wandering; `Clear` |
| Focus / Score today | (806, 62), .98, near | dusk: grey `#343a44`, a warm band `#b5633c`, dark below | dots `2.4`; the same ruler and needle; `Deep work` |
| Daylight / Variability | (40, 512), 1.04, near | slate `#5b7a96` → ember `#b95e36`, a dark heart | a ring of 60 fine ticks and a wedge of nine longer yellow ones that sweeps; dots `40`; `Steady` |
| Sun vs screen / Share of your light | (606, 646), 1.04, near | olive `#4d5a0a` with a lime sun | `75%` in light 46 px type; a 2 px track, the filled part and a triangle in `#f3ff7a`; `Screen` … `Sun`; `Mostly daylight` |
| Glass plate (176×176, radius 44) | (1176, 214), near | white glass over the stage's corner (blur 18 px) | four round icons of our own: a clock on mint, a signal on gold, a spark on ember, a white dot on black with a violet rim. Under the glass each has a pool of its colour; the pools light in turn, clockwise, 1.6 s apart |
| App icon (150×150, radius 40) | (1200, 668), near | mint with drifting sky-blue and lemon lobes | a black disc with a lemon crescent and a small star |

Each tile cycles through three readings (for example Outside: 19° Clear, 21° Warm, 17° Breezy).

### Motion (one idea: depth)
- Every floating thing has a depth from 0 to 1 (far .16, middle .42–.55, near .78–1). One loop places them all: `x = pointerX × depth × 30 + sin(t × .34 + phase) × 5 × depth`, `y = pointerY × depth × 22 + cos(t × .42 + phase × 1.7) × 7 × depth`, with the pointer as −1…1 across the screen, eased (6/s under a real pointer, 2.4/s otherwise).
- Under each tile lies a blurred dark copy as its shadow (blur 14–26 px by depth). It slides the OTHER way: `x = −pointerX × depth × 16`, `y = 10 + depth × 20 − pointerY × depth × 12`.
- The stage itself moves 3 px, the photograph 9 px.
- With no pointer, an invisible one travels a slow path (`sin(t × .52) × .9`, `cos(t × .41) × .75`), so the depth shows by itself.
- **Coming forward**: the tile springs to scale 1.1 (520 ms, `cubic-bezier(.3,1.4,.5,1)`), its shadow grows to 1.16 and fades a little, it goes above the others. This happens on hover, on keyboard focus, and by itself: every 2.5 s the next tile in a fixed tour comes forward, 620 ms later its reading changes, at 1.75 s it goes back. Self-play is silent and pauses for 6 s after any press or key.
- A press dips the tile to .965 for 100 ms, changes its reading, and plays a soft two-note tap. On the wave tile the waves run fast and settle; on the bubbles they scatter and regroup; on the plate the next icon sinks and its colour floods the glass.
- Everything pauses off screen. With reduced motion nothing floats or plays by itself; hover, focus and press still work.

### Phone (under 700 px wide)
Recompose on a 390×844 board. The stage becomes the top: 366×348 at (12, 58), radius 26, the photograph filling it from the left, the copy at its lower left without the long line (headline 31 px, button 40 px high); only `Sign in` stays in the nav. Five tiles at scale .8 stand in two staggered columns over the stage's lower edge: right column Room light (216, 290), Movement (216, 470), Sun vs screen (216, 650); left column Outside (28, 420), Sleep (28, 606). They part a third as far as on the desktop.

### Type and colour
Inter Tight (300 for the big percentage, 500 body, 600 labels, 700 headline). Ink `#0b0b0c`, page `#e2e2e0`, stage `#030303`, the light `#ff2a1f`, needle and markers `#ffd94a`.
