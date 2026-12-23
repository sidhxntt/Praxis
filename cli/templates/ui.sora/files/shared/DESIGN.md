---
version: "alpha"
name: "Sora"
description: "A travel-money card floating over a 3D field of enamel tiles that swell red, hopping and flipping to pay while the receipt rolls through cities."
colors:
  background: "#f7f7f5"
  foreground: "#121214"
  primary: "#c8102e"
  primary-foreground: "#ffffff"
  secondary: "#121214"
  secondary-foreground: "#ffffff"
  muted: "#efefec"
  muted-foreground: "#57575b"
  card: "#ffffff"
  card-foreground: "#121214"
  border: "#e4e4e0"
  ring: "#c8102e"
typography:
  display:
    fontFamily: "DM Serif Display"
    fontSize: "132px"
    fontWeight: 400
    lineHeight: 0.9
    letterSpacing: "-0.03em"
  headline-lg:
    fontFamily: "DM Serif Display"
    fontSize: "64px"
    fontWeight: 400
    lineHeight: 1
    letterSpacing: "-0.02em"
  headline-md:
    fontFamily: "Inter Tight"
    fontSize: "22px"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.01em"
  body-lg:
    fontFamily: "Inter Tight"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.45
  body-md:
    fontFamily: "Inter Tight"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.5
  label-md:
    fontFamily: "Inter Tight"
    fontSize: "13.5px"
    fontWeight: 500
    lineHeight: 1
  label-sm:
    fontFamily: "JetBrains Mono"
    fontSize: "11.5px"
    fontWeight: 500
    lineHeight: 1.2
    letterSpacing: "0.08em"
  phone:
    display:
      fontFamily: "DM Serif Display"
      fontSize: "55px"
      fontWeight: 400
      lineHeight: 0.9
      letterSpacing: "-0.03em"
    headline-lg:
      fontFamily: "DM Serif Display"
      fontSize: "36px"
      fontWeight: 400
      lineHeight: 1
      letterSpacing: "-0.02em"
    headline-md:
      fontFamily: "Inter Tight"
      fontSize: "19px"
      fontWeight: 600
      lineHeight: 1.2
      letterSpacing: "-0.01em"
    body-lg:
      fontFamily: "Inter Tight"
      fontSize: "14px"
      fontWeight: 400
      lineHeight: 1.45
rounded:
  sm: "14px"
  control: "999px"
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
    duration: "320ms"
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

# Sora · travel-money card hero

> The design system of the Sora hero, carried to every page of the site. The YAML front matter is the normative token set in the open DESIGN.md format (`version: alpha`); `app/theme.css` or `src/theme.css` or `src/styles/theme.css` holds the same tokens as CSS variables and a Tailwind v4 theme, imported by `app/globals.css` or `src/index.css` or `src/styles/global.css` or `src/styles.css`. Change a token in both places.

## Overview

The first screen of a consumer card for spending abroad: "Money that moves with you". A big red serif headline sits over a field of enamel tiles seen in perspective, drawn as real 3D columns. Slow swells roll across the field: where a swell is high the tiles rise and glaze into enamel red, where it is low they settle back to white. A navy payment card floats above the field in the same 3D space. It hovers, picks up a moving sheen, and its shadow and reflection slide over the tiles under it. Every 2.8 s the card hops to pay: a crouch, a spring up with a full flip over its long axis (edge and back flash past), a drop, and a landing on a damped spring with two small bounces. The landing kicks the field: a ring of tiles pops up, overshoots below and settles as it runs outward, and the receipt in the corner rolls to the next purchase in the next city. No photographs: everything is drawn.

The hero is the first screen: `components/Sora.tsx` in Next.js, `src/components/Sora.tsx` in Vite, `src/components/Sora.vue` in Vue, `src/components/Sora.astro` in Astro, `src/app/components/sora.ts` in Angular (`.jsx` in JavaScript; each a thin wrapper around `sora-core.ts` beside it, `.js` in JavaScript, which holds the markup, the CSS and the scene). Everything after it is built from the tokens below, so a second page reads as the same site: a confident travel-money brand. Red DM Serif Display headlines with an italic turn, Inter Tight UI, red pill actions on near-white.

## Colors

| Token | Value | CSS variable | Tailwind | Use |
| --- | --- | --- | --- | --- |
| `background` | `#f7f7f5` | `--background` | `bg-background` | Page background for every section after the hero. |
| `foreground` | `#121214` | `--foreground` | `text-foreground` | Body text and headings on the background. |
| `primary` | `#c8102e` | `--primary` | `bg-primary` | Enamel red (the hero's `tone`): headlines, the logo, the main action. |
| `primary-foreground` | `#ffffff` | `--primary-foreground` | `text-primary-foreground` | Text and icons on primary. |
| `secondary` | `#121214` | `--secondary` | `bg-secondary` | Secondary buttons and solid chips. |
| `secondary-foreground` | `#ffffff` | `--secondary-foreground` | `text-secondary-foreground` | Text and icons on secondary. |
| `muted` | `#efefec` | `--muted` | `bg-muted` | Alternate section background, quiet panels and inputs. |
| `muted-foreground` | `#57575b` | `--muted-foreground` | `text-muted-foreground` | Captions, metadata and secondary text on the background. |
| `card` | `#ffffff` | `--card` | `bg-card` | Raised surfaces: cards, popovers, dialogs. |
| `card-foreground` | `#121214` | `--card-foreground` | `text-card-foreground` | Text on card. |
| `border` | `#e4e4e0` | `--border` | `border-border` | Hairlines, dividers and input borders. |
| `ring` | `#c8102e` | `--ring` | `ring-ring` | Keyboard focus ring. |

## Typography

- **Display** (`font-display`): DM Serif Display, self-hosted in `public/fonts/dm-serif-display/` (OFL-1.1). Fallback: `ui-serif, Georgia, "Times New Roman", serif`.
- **Body** (`font-sans`): Inter Tight, self-hosted in `public/fonts/inter-tight/` (OFL-1.1). Fallback: `ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`.
- **Mono** (`font-mono`): JetBrains Mono, self-hosted in `public/fonts/jetbrains-mono/` (OFL-1.1). Fallback: `ui-monospace, SFMono-Regular, Menlo, monospace`.

Each level is a utility class (`type-<level>`) that sets family, size, line height, tracking and weight together; `text-<level>` sets the size alone. Sizes are fluid between the phone value (390px wide) and the desktop value (1440px).

| Level | Class | Family | Size (phone → desktop) | Weight | Line height | Tracking | Use |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `display` | `type-display` | DM Serif Display | 55px → 132px | 400 | 0.9 | -0.03em | Page titles; the second line may turn italic. |
| `headline-lg` | `type-headline-lg` | DM Serif Display | 36px → 64px | 400 | 1 | -0.02em | Section headings. |
| `headline-md` | `type-headline-md` | Inter Tight | 19px → 22px | 600 | 1.2 | -0.01em | Card titles, amounts. |
| `body-lg` | `type-body-lg` | Inter Tight | 14px → 15px | 400 | 1.45 | 0 | Lead line. |
| `body-md` | `type-body-md` | Inter Tight | 15px | 400 | 1.5 | 0 | Running text. |
| `label-md` | `type-label-md` | Inter Tight | 13.5px | 500 | 1 | 0 | Buttons and nav. |
| `label-sm` | `type-label-sm` | JetBrains Mono | 11.5px | 500 | 1.2 | 0.08em | Card numbers, rates, receipts. |

## Layout

- Spacing steps of 4px: `xs` 4px, `sm` 8px, `md` 16px, `lg` 24px, `xl` 40px, `2xl` 64px (Tailwind's own scale, `p-1` = 4px, covers these).
- Side gutter `px-gutter`: 20px on a phone to 44px at 1440px. Section rhythm `py-section`: 64px to 120px.
- Content width `max-w-content` (1200px), centred with `mx-auto`.

## Shapes

| Token | Value | Tailwind | Use |
| --- | --- | --- | --- |
| `sm` | 14px | `rounded-sm` | Small marks, tags, thumbnails. |
| `control` | 999px | `rounded-control` | Buttons, inputs, chips. |
| `surface` | 22px | `rounded-surface` | Cards, panels, dialogs. |
| `full` | 9999px | `rounded-full` | Avatars, dots, round icon buttons. |

## Motion

| Token | Duration | Easing | Tailwind | Use |
| --- | --- | --- | --- | --- |
| `state-change` | 200ms | `cubic-bezier(.2,.8,.2,1)` | `duration-(--duration-state-change) ease-state-change` | Hover, press and focus feedback on controls. |
| `surface-enter` | 320ms | `cubic-bezier(.3,1.4,.5,1)` | `duration-(--duration-surface-enter) ease-surface-enter` | Menus, popovers and panels appearing. |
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
- Headlines are red DM Serif Display, centred, with one italic line; body copy stays ink.
- Amounts and card numbers use tabular figures; currency gains are green (#188647, 4.6:1 on white), the only other colour.

## Customising the hero

`components/Sora.tsx` in Next.js, `src/components/Sora.tsx` in Vite, `src/components/Sora.vue` in Vue, `src/components/Sora.astro` in Astro, `src/app/components/sora.ts` in Angular (`.jsx` in JavaScript; each a thin wrapper around `sora-core.ts` beside it, `.js` in JavaScript, which holds the markup, the CSS and the scene) takes these props. Pass them where the page renders it (`app/page.tsx` in Next.js, `src/App.tsx` in Vite, `src/App.vue` in Vue, `src/pages/index.astro` in Astro, `src/app/app.ts` in Angular). It draws everything in code; its fonts live in `public/fonts/`.

| Prop | Type | Default | What it changes |
| --- | --- | --- | --- |
| `brand` | `string` | `"Sora"` | the wordmark |
| `cta` | `string` | `"Get the card"` | the main button |
| `tone` | `string` | `"#c8102e"` | the enamel colour (title, high tiles, button) |
| `waves` | `number` | `1` | how fast and high the field rolls (1 = as shown) |
| `last4` | `string` | `"4821"` | the digits on the card |
| `sound` | `boolean` | `false` | tiny synthesized sounds on interaction |
| `onCta` | `() => void` | — | called when the main button is pressed |

```tsx
<Sora />
<Sora tone="#0e8a63" waves={1.4} cta="Open an account" />
```

`sound` is off by default. Turn it on only if the site owner wants interface sounds; even then the hero stays silent until the visitor interacts, and always when `<html data-cd-mute="1">`.

Text that is not a prop, such as the headline, is written in the component's JSX; change it there and keep the line breaks and lengths close to the original so the composition holds.

## Do's and Don'ts

- Do keep body text and its background at WCAG AA contrast (4.5:1); the token pairs in the front matter meet it.
- Do build new pages from the tokens and the `type-*` classes so they match the first screen.
- Don't load fonts from a third-party CDN; add new families to `public/fonts/` with their licence.
- Don't introduce new colours, radii or easings without adding them to the tokens here and in the theme.

## Hero reference

The full brief of the Sora hero: how its first screen is built, layer by layer.

### Layers (back to front)

1. **Ground**: flat #f7f7f5.
2. **Tile field (WebGL2, instanced)**: 60 × 54 columns on a 1-unit pitch (0.86 tile, 0.14 grout), five faces each (top + four sides), plus a floor quad for the grout. Per instance: grid i, j and a random 0–1.
   - Height: `0.14 + pool·(0.95 + 0.40·w) + (1 − pool)·max(0, w)·0.62`, where `w` is three summed sines travelling in different directions (0.27x + 0.19z − 0.8t; −0.15x + 0.30z − 0.55t; a radial one centred far left), and `pool = exp(−|(p − cardXZ)/(8.5, 5.8)|²)`, the red pool that stays under the card.
   - Landing ripples (4 slots): every tile is a damped oscillator kicked when the wave front reaches it: `τ = age − d/7.5`, `h += amp · e^(−2.4τ) · sin(9τ) · e^(−0.045d)` for τ > 0 (amp 1.3, 1.6 when the visitor presses). Ripple and swell clocks run at 1.6× real time.
   - Colour from height: white #f6f3f2 → blush (30 % tone) → tone #c8102e → tone × 0.8 for the highest, ±3 % per tile.
   - Light from upper left behind: wrap diffuse, sides darker toward their base, a glazed white bevel on the top edges, a tight specular, the card mirrored faintly in the glaze (ray-plane hit of the reflected view ray), and the card's shadow (ray from the tile toward the light hits the card's rectangle; softness grows with distance) plus a broad contact shadow straight below.
   - Depth haze: tiles fade to the ground with distance (world z +5 → −31), and the upper half of the frame is hazed 80 % so the headline sits on calm ground.
   - Floor (grout) is ground × 0.8, darkened toward a deep tone inside the pool so tall columns read as solid.
3. **The card (same WebGL scene)**: a 5.5 × 3.47 unit quad (ISO card ratio 1.586) with a rounded-rect SDF edge (radius 5.5 % of width, anti-aliased with fwidth), a darker slab 0.07 behind it for thickness. Its face is drawn once into a 1024 × 646 canvas and uploaded as a texture: navy gradient #1c2142 → #2b3270 → #141731, faint brushed diagonal lines, a large embossed arc, "Sora" in DM Serif Display 92 px, a gold chip, contactless waves, "••••  4821" in JetBrains Mono, two network circles (#eb001b, #f79e1b). In the shader: a diagonal sheen band whose position follows the tilt and drifts slowly, a real specular from the reflected view ray, a soft rim.
   - Pose: lies back −58°, rolled 16°, yawed −6°; centre at (0.2, 3.5, 5.2) on desktop.
   - The back (seen mid-flip): navy enamel #1c2142 → #2b3266 with a near-black magnetic stripe at 16–33 % of the height, the same sheen and specular. It is the thickness slab, which wins the depth test when the card is turned over.
4. **Headline (DOM)**: "Money that" / *"moves with you"* centred, DM Serif Display 400 (second line italic), `clamp(56px, 9.17cqi, 140px)`, line-height .9, tracking −0.03em, colour = tone. Top 96 px.
5. **Foreground UI (DOM)**: receipt bottom-left (56 px / 52 px, 236 px wide, white, radius 14, soft red-tinted shadow): "Coffee · Lisbon" + "Just now" in 62 % ink, then "€3.20" Inter Tight 600 20 px tabular + "0% FX" in #188647 (both 4.5:1 on white). Right: "One card for 40 currencies. No fees abroad, ever." 15 px, right-aligned, with a white halo so it reads over the tiles.
6. **Nav**: "● Sora" (tone, 600 18 px) left; Card · Savings · Business (14 px, 80 % ink); "Get the card" pill in tone, white text.

Fonts: DM Serif Display (headline, card wordmark), Inter Tight 400/500/600 (UI), JetBrains Mono 500 (card number).

### Camera and depth

Perspective camera, vertical half-angle 19°, eye (0, 15.3, 22.1) looking at (0, 0.5, −4.2). The pointer moves the eye ±2.6 x and ±1.3 y (eased, `1 − e^(−3.2·dt)`), and a slow drift (sin 0.31 t · 0.55, sin 0.23 t · 0.3) keeps it moving without a pointer. Because the camera moves, the near tiles shift more than the far ones and the card, floating higher and closer, more again: true parallax. The headline is translated against the camera by 7 px per unit and the receipt by 1.5 × that, so the type planes sit in front.

### Motion

- Entrance (1.3 s): tiles rise from flat (smoothstep), the card fades in while settling 1.2 units down; the headline lines mask-rise (1 s, second line +120 ms); receipt and copy fade up at 0.5 s / 0.6 s.
- Always on: the swells (one full cycle ≈ 5 s), the card's hover (±0.32 at 1.5 rad/s), roll (±4°) and yaw (±5°), the sheen drifting across.
- Every 2.8 s (first at 1.5 s): the hop. 0–0.14 s crouch 0.32 down (half sine); 0.14–0.52 s rise 1.7 up (ease-out cubic), moving 0.7 toward the camera per unit of lift; 0.52–0.80 s fall (gravity, u²); from 0.14 to 0.80 s a full 360° flip about the card's long axis (smoothstep). On landing a damped spring: `lift = −0.42 · e^(−3.3τ) · sin(13τ)` and the card tips back by `9° · e^(−3.3τ) · sin(13τ + 0.6)`, so it bounces twice and settles. The ripple starts at the landing and the receipt rolls (0.5 s) through Lisbon, Paris, Tokyo, New York, Rome, Berlin, Madrid, Istanbul.
- Pointer: card tilts up to 9° back/forward and 14° sideways toward it on a spring (stiffness 70, damping 9: a small overshoot), the sheen and shadow move with it.
- Press the card (hit-tested against its projected corners) or Tab to it and press Enter: a hop with a bigger ripple and a two-note chime (1318 Hz then 1760 Hz sines, 60 ms each, peak gain 0.045).

### Responsive

- ≤ 900 px: links hidden, copy narrower.
- ≤ 640 px (phone): nav insets 20 px, headline 15.4cqi; the camera pulls up and back (eye y 17.5, z 22.5, a wider lens so the card fits); the card sits at (0.3, 6.6, 10) in the middle of the field; copy and a full-width receipt stack at the bottom.
- Reduced motion: one still frame, no entrance, receipt fixed; a press still pays and redraws once.
- No WebGL2: a CSS card over a soft radial red field.

### Props

brand, cta, tone (#c8102e), waves (1: speed and height of the swells), last4, sound, onCta.
