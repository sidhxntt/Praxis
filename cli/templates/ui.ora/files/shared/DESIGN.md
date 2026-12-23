---
version: "alpha"
name: "Ora"
description: "An AI voice receptionist on electric blue, with a glossy glass ball drifting across the headline and bending the words like a real lens."
colors:
  background: "#0846c4"
  foreground: "#ffffff"
  primary: "#ffffff"
  primary-foreground: "#0846c4"
  secondary: "#2a5fcc"
  secondary-foreground: "#ffffff"
  muted: "#0a3ea8"
  muted-foreground: "#d6e3fa"
  card: "#ffffff"
  card-foreground: "#0846c4"
  border: "#3d6fd4"
  ring: "#c6f0ff"
typography:
  display:
    fontFamily: "Inter Tight"
    fontSize: "74px"
    fontWeight: 500
    lineHeight: 1
    letterSpacing: "-0.045em"
  headline-lg:
    fontFamily: "Inter Tight"
    fontSize: "52px"
    fontWeight: 500
    lineHeight: 1.04
    letterSpacing: "-0.04em"
  headline-md:
    fontFamily: "Inter Tight"
    fontSize: "22px"
    fontWeight: 500
    lineHeight: 1.25
    letterSpacing: "-0.015em"
  body-lg:
    fontFamily: "Inter Tight"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.5
  body-md:
    fontFamily: "Inter Tight"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.5
  label-md:
    fontFamily: "Inter Tight"
    fontSize: "14.5px"
    fontWeight: 500
    lineHeight: 1
  label-sm:
    fontFamily: "Inter Tight"
    fontSize: "12.5px"
    fontWeight: 500
    lineHeight: 1.2
  phone:
    display:
      fontFamily: "Inter Tight"
      fontSize: "38px"
      fontWeight: 500
      lineHeight: 1
      letterSpacing: "-0.045em"
    headline-lg:
      fontFamily: "Inter Tight"
      fontSize: "30px"
      fontWeight: 500
      lineHeight: 1.04
      letterSpacing: "-0.04em"
    headline-md:
      fontFamily: "Inter Tight"
      fontSize: "19px"
      fontWeight: 500
      lineHeight: 1.25
      letterSpacing: "-0.015em"
    body-lg:
      fontFamily: "Inter Tight"
      fontSize: "15px"
      fontWeight: 400
      lineHeight: 1.5
rounded:
  sm: "8px"
  control: "999px"
  surface: "24px"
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
    timingFunction: "ease"
  surface-enter:
    duration: "300ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(.2,.8,.2,1)"
  entrance:
    duration: "500ms"
    delay: "0ms"
    timingFunction: "ease"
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

# Ora · AI voice receptionist hero

> The design system of the Ora hero, carried to every page of the site. The YAML front matter is the normative token set in the open DESIGN.md format (`version: alpha`); `app/theme.css` or `src/theme.css` or `src/styles/theme.css` holds the same tokens as CSS variables and a Tailwind v4 theme, imported by `app/globals.css` or `src/index.css` or `src/styles/global.css` or `src/styles.css`. Change a token in both places.

## Overview

The first screen of Ora, an AI receptionist that answers a small business's phone, books, reschedules and takes messages in the business's name. One saturated electric blue, a centred white headline, and one glossy glass ball in front of it, warm inside (deep red through orange to coral, marbled with paler streaks). The ball is the product's voice and the page's signature: it drifts slowly on a lazy figure-eight across the headline and behaves like a real lens, so the words under it swell, bend and split into a faint rainbow at its rim, then settle as it passes. "Hear it answer" plays a short ring and pick-up and types Ora's greeting.

The hero is the first screen: `components/OraCall.tsx` in Next.js, `src/components/OraCall.tsx` in Vite, `src/components/OraCall.vue` in Vue, `src/components/OraCall.astro` in Astro, `src/app/components/ora-call.ts` in Angular (`.jsx` in JavaScript; each a thin wrapper around `ora-core.ts` beside it, `.js` in JavaScript, which holds the markup, the CSS and the scene). Everything after it is built from the tokens below, so a second page reads as the same site: a bold AI product on electric blue. Tight Inter Tight headlines, an ice-blue Instrument Serif italic line, white pill buttons with blue text.

## Colors

The hero's ground `#0c7bf6` is lit by its glass ball; for text-bearing sections the deeper blue `#0846c4` (the hero's button ink) keeps white text above 4.5:1.

| Token | Value | CSS variable | Tailwind | Use |
| --- | --- | --- | --- | --- |
| `background` | `#0846c4` | `--background` | `bg-background` | Page background for every section after the hero. |
| `foreground` | `#ffffff` | `--foreground` | `text-foreground` | Body text and headings on the background. |
| `primary` | `#ffffff` | `--primary` | `bg-primary` | The one action colour: primary buttons, the selected state, key highlights. |
| `primary-foreground` | `#0846c4` | `--primary-foreground` | `text-primary-foreground` | Text and icons on primary. |
| `secondary` | `#2a5fcc` | `--secondary` | `bg-secondary` | Secondary buttons and solid chips. |
| `secondary-foreground` | `#ffffff` | `--secondary-foreground` | `text-secondary-foreground` | Text and icons on secondary. |
| `muted` | `#0a3ea8` | `--muted` | `bg-muted` | Alternate section background, quiet panels and inputs. |
| `muted-foreground` | `#d6e3fa` | `--muted-foreground` | `text-muted-foreground` | Captions, metadata and secondary text on the background. |
| `card` | `#ffffff` | `--card` | `bg-card` | Raised surfaces: cards, popovers, dialogs. |
| `card-foreground` | `#0846c4` | `--card-foreground` | `text-card-foreground` | Text on card. |
| `border` | `#3d6fd4` | `--border` | `border-border` | Hairlines, dividers and input borders. |
| `ring` | `#c6f0ff` | `--ring` | `ring-ring` | Keyboard focus ring. |

## Typography

- **Display** (`font-display`): Inter Tight, self-hosted in `public/fonts/inter-tight/` (OFL-1.1). Fallback: `ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`.
- **Body** (`font-sans`): Inter Tight, self-hosted in `public/fonts/inter-tight/` (OFL-1.1). Fallback: `ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`.
- **Mono** (`font-mono`): the system monospace, `ui-monospace, SFMono-Regular, Menlo, monospace`. Nothing to download.
- **Used inside the hero only:** Instrument Serif (`public/fonts/instrument-serif/`). Reuse them only the way the hero does.

Each level is a utility class (`type-<level>`) that sets family, size, line height, tracking and weight together; `text-<level>` sets the size alone. Sizes are fluid between the phone value (390px wide) and the desktop value (1440px).

| Level | Class | Family | Size (phone → desktop) | Weight | Line height | Tracking | Use |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `display` | `type-display` | Inter Tight | 38px → 74px | 500 | 1 | -0.045em | Page titles. |
| `headline-lg` | `type-headline-lg` | Inter Tight | 30px → 52px | 500 | 1.04 | -0.04em | Section headings. |
| `headline-md` | `type-headline-md` | Inter Tight | 19px → 22px | 500 | 1.25 | -0.015em | Card titles. |
| `body-lg` | `type-body-lg` | Inter Tight | 15px → 16px | 400 | 1.5 | 0 | Lead line. |
| `body-md` | `type-body-md` | Inter Tight | 15px | 400 | 1.5 | 0 | Running text. |
| `label-md` | `type-label-md` | Inter Tight | 14.5px | 500 | 1 | 0 | Buttons and nav. |
| `label-sm` | `type-label-sm` | Inter Tight | 12.5px | 500 | 1.2 | 0 | Footers and stats. |

## Layout

- Spacing steps of 4px: `xs` 4px, `sm` 8px, `md` 16px, `lg` 24px, `xl` 40px, `2xl` 64px (Tailwind's own scale, `p-1` = 4px, covers these).
- Side gutter `px-gutter`: 20px on a phone to 44px at 1440px. Section rhythm `py-section`: 64px to 120px.
- Content width `max-w-content` (1200px), centred with `mx-auto`.

## Shapes

| Token | Value | Tailwind | Use |
| --- | --- | --- | --- |
| `sm` | 8px | `rounded-sm` | Small marks, tags, thumbnails. |
| `control` | 999px | `rounded-control` | Buttons, inputs, chips. |
| `surface` | 24px | `rounded-surface` | Cards, panels, dialogs. |
| `full` | 9999px | `rounded-full` | Avatars, dots, round icon buttons. |

## Motion

| Token | Duration | Easing | Tailwind | Use |
| --- | --- | --- | --- | --- |
| `state-change` | 180ms | `ease` | `duration-(--duration-state-change) ease-state-change` | Hover, press and focus feedback on controls. |
| `surface-enter` | 300ms | `cubic-bezier(.2,.8,.2,1)` | `duration-(--duration-surface-enter) ease-surface-enter` | Menus, popovers and panels appearing. |
| `entrance` | 500ms | `ease` | `duration-(--duration-entrance) ease-entrance` | A heading or block arriving once, as the hero's copy does. |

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
- A second line or key phrase may be set in Instrument Serif italic in ice blue (#c6f0ff), as the hero's second headline line is.
- White pill buttons with blue text for the main action; translucent white pills with a hairline for the second.

## Customising the hero

`components/OraCall.tsx` in Next.js, `src/components/OraCall.tsx` in Vite, `src/components/OraCall.vue` in Vue, `src/components/OraCall.astro` in Astro, `src/app/components/ora-call.ts` in Angular (`.jsx` in JavaScript; each a thin wrapper around `ora-core.ts` beside it, `.js` in JavaScript, which holds the markup, the CSS and the scene) takes these props. Pass them where the page renders it (`app/page.tsx` in Next.js, `src/App.tsx` in Vite, `src/App.vue` in Vue, `src/pages/index.astro` in Astro, `src/app/app.ts` in Angular). Pictures live in `public/design/websites/` (see `NOTICE`: their licence is not yet confirmed); fonts in `public/fonts/`.

| Prop | Type | Default | What it changes |
| --- | --- | --- | --- |
| `brand` | `string` | `"Ora"` | the wordmark |
| `cta` | `string` | `"Hear it answer"` | the main button |
| `accent` | `string` | `"#c6f0ff"` | the italic line and the caption's name |
| `drift` | `number` | `1` | how fast the ball drifts (1 = as shown) |
| `ground` | `string` | `"#0c7bf6"` | the blue |
| `orb` | `string` | `"/design/websites/ora-call/orb.webp"` | the ball's marbling (square, transparent; it is recoloured warm in the shader) |
| `sound` | `boolean` | `false` | tiny synthesized sounds on interaction |
| `onCta` | `() => void` | — | called when the main button is pressed |

```tsx
<OraCall />
<OraCall accent="#ff5a4e" drift={1.4} />
```

`sound` is off by default. Turn it on only if the site owner wants interface sounds; even then the hero stays silent until the visitor interacts, and always when `<html data-cd-mute="1">`.

Text that is not a prop, such as the headline, is written in the component's JSX; change it there and keep the line breaks and lengths close to the original so the composition holds.

## Do's and Don'ts

- Do keep body text and its background at WCAG AA contrast (4.5:1); the token pairs in the front matter meet it.
- Do build new pages from the tokens and the `type-*` classes so they match the first screen.
- Don't load fonts from a third-party CDN; add new families to `public/fonts/` with their licence.
- Don't introduce new colours, radii or easings without adding them to the tokens here and in the theme.

## Hero reference

The full brief of the Ora hero: how its first screen is built, layer by layer.

### Image (one)

- `orb.webp` (1024², transparent): a marbled glass sphere used only as the ball's swirl structure and its fixed gloss (window highlight, sparkles). Prompt: "an iridescent glass marble, marbled swirling interior, rainbow caustic sparkles at the rim, a soft window reflection at the upper left, studio product shot, isolated on transparency." The shader recolours it: a key per pixel `smoothstep(0.38, 0.93, luma − 0.5·(r − b))`, squeezed to 0.1–0.9, mapped through a warm ramp #6e0a0c → #c0230f → #ed4f1c → #ff8a61 → #ffd6c2. Its circle in the image: centre (0.497, 0.503), radius 0.4634 of the width (masked analytically, so no edge halo).

### Layers (back to front)

1. **Ground** (WebGL, far plane): one blue (#0c7bf6), a very soft lift toward white over the bottom 40 % (≤ 22 %), and a wide faint pool of light at (50 %, 42 %). It moves 0.4× the camera offset and drifts ±2.2 % of the width over ~84 s, so the light shifts behind the type.
2. **Type plane**: the headline is real HTML (kept for selection and screen readers, opacity 0 once WebGL is live) and drawn word by word into a canvas texture at the exact DOM positions (font, letter-spacing, colour read from computed style, baseline from the font's ascent/descent), so the shader can refract it. Paragraph, buttons and footer stay HTML on this plane.
3. **The ball** (same shader, nearest plane, moves 1.0× the camera the other way): inside the disc the type is sampled at `c + (p − c)·m`, `m = 0.5 + 0.3·d²` (≈2× at the centre), R/G/B at `m ∓ 0.04·d²` for a chromatic edge, and shows through as warm white (82 %). Interior: the marbling sampled through a slow turn (0.07 rad/s), a swirl that winds and unwinds (`0.55·sin(0.16 t)·(1 − d)²`) and a gentle sine flow, recoloured warm; shaded as a sphere lit from the upper left (0.62–1.12), deeper wine toward the lower-right rim, a soft gloss spot at (−0.36, −0.44), the image's window highlight and sparkles unrotated at 42 %, a thin warm rim light upper left. Outside it, a swell zone to 1.75 R magnifies up to 13 % with a 0.35 % rainbow split.
4. **Light and shadow**: a pale ice halo around the ball on the blue (34 % at the rim, falling off over ~0.4 R), a soft blue shadow offset (0.2 R, 0.5 R) down-right on the type, a small warm orange caustic below it.
5. Film grain: SVG fractal noise at 12 %, overlay.

### Copy

- Nav: ● Ora · Product · Use cases · Pricing · [Try a call]
- H1: "Your phone, answered" / *"before the second ring."*
- Line: "An AI receptionist that books, reschedules and takes messages in your business's name."
- Buttons: [Hear it answer] (phone glyph) · [Get a number]
- Footer: "● 1,284 calls answered today" (ticks up every 4.2 s) · "Avg. pick-up 0.8 s · 31 languages · Keeps your number"
- After the pick-up: **Ora** "Good afternoon, Bianchi Dental. This is Ora, how can I help?"

### Type

Inter Tight 500 74 px (min with 9.6cqi), tracking −0.045em, line-height 1, white; Instrument Serif italic 96 px (min with 11.8cqi), −0.02em, ice #c6f0ff. Body 16/1.5 white at 84 %; buttons 15 px 500; nav 14 px white, logo 18 px 600 with a white dot; footer 12.5 px white at 78 %.

### Colour

Ground #0c7bf6; white #fff; ice #c6f0ff; primary button white with #0846c4 text; secondary button white 14 % with a 1 px white 42 % inner line; live dot #7dffc4; ball #6e0a0c / #c0230f / #ed4f1c / #ff8a61 / #ffd6c2.

### Motion

- Figure-eight drift, period 30 s: `x = centre + 0.4·headlineWidth·sin(ωt)`, `y = rest + (low − rest)·(0.5 + 0.5·sin(2ωt − 0.6))`; the low point keeps the ball's bottom 10 px above the paragraph, the rest point is the slot above the headline (where it sits under reduced motion). Starts mid-path so it's crossing the headline within the first seconds; entrance 1.1 s (fade + scale 0.94 → 1 + rise 18 px).
- Camera parallax: ambient ±6/±3 px, pointer ±16/±10 px, critically damped (k = 1 − e^(−2.6 dt), no overshoot). The pointer also tugs the ball toward it (28 %/22 % of the distance, clamped 130/70 px).
- Hear it answer: two rings (nine 50 ms trills alternating 440/480 Hz, 0.75 s apart), a filtered-noise pick-up click and two rising triangle notes (660, 990 Hz). The ball breathes with each ring (scale ≤ 1.04, a cosine, no overshoot), two white ripples leave its rim per ring, the button reads "Ringing…" then "Ora picked up", and the greeting is typed word by word (85 ms). Resets after 5.2 s.

### Responsive

Container queries. ≤ 860 px: nav links and the footer's right line hide. ≤ 640 px (phone): ball 50cqi (150–220 px), the headline scales by cqi so both lines hold on one line each at 390 px (37 / 46 px), paragraph 15 px in 310 px, buttons 14.5 px, the drift amplitude drops to 0.26 of the headline width. Reduced motion: one still frame, the ball at rest above the headline. No WebGL: the CSS blue, the marbling image warmed with a CSS hue-rotate/saturate and a drop shadow, the HTML headline.
