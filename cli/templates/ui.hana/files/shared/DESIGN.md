---
version: "alpha"
name: "Hana"
description: "A speaker and advisor's site: a calm portrait on mint paper behind a pane of reeded glass rendered as live refraction."
colors:
  background: "#96b794"
  foreground: "#0e2b22"
  primary: "#0e2b22"
  primary-foreground: "#ffffff"
  secondary: "#cbdbca"
  secondary-foreground: "#0e2b22"
  muted: "#a9c4a7"
  muted-foreground: "#1d3a30"
  card: "#dfe9de"
  card-foreground: "#0e2b22"
  border: "#7f9f7d"
  ring: "#0e2b22"
typography:
  display:
    fontFamily: "Inter Tight"
    fontSize: "84px"
    fontWeight: 500
    lineHeight: 0.98
    letterSpacing: "-0.05em"
  headline-lg:
    fontFamily: "Inter Tight"
    fontSize: "52px"
    fontWeight: 500
    lineHeight: 1.02
    letterSpacing: "-0.045em"
  headline-md:
    fontFamily: "Inter Tight"
    fontSize: "24px"
    fontWeight: 500
    lineHeight: 1.2
    letterSpacing: "-0.02em"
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
    fontSize: "14px"
    fontWeight: 500
    lineHeight: 1
  label-sm:
    fontFamily: "JetBrains Mono"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: 1.2
    letterSpacing: "0.14em"
  phone:
    display:
      fontFamily: "Inter Tight"
      fontSize: "42px"
      fontWeight: 500
      lineHeight: 0.98
      letterSpacing: "-0.05em"
    headline-lg:
      fontFamily: "Inter Tight"
      fontSize: "32px"
      fontWeight: 500
      lineHeight: 1.02
      letterSpacing: "-0.045em"
    headline-md:
      fontFamily: "Inter Tight"
      fontSize: "20px"
      fontWeight: 500
      lineHeight: 1.2
      letterSpacing: "-0.02em"
    body-lg:
      fontFamily: "Inter Tight"
      fontSize: "15px"
      fontWeight: 400
      lineHeight: 1.5
    label-sm:
      fontFamily: "JetBrains Mono"
      fontSize: "11px"
      fontWeight: 500
      lineHeight: 1.2
      letterSpacing: "0.14em"
rounded:
  sm: "6px"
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
    timingFunction: "cubic-bezier(.3,1.3,.5,1)"
  entrance:
    duration: "900ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(.2,.7,.2,1)"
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

# Hana · speaker and advisor hero

> The design system of the Hana hero, carried to every page of the site. The YAML front matter is the normative token set in the open DESIGN.md format (`version: alpha`); `app/theme.css` or `src/theme.css` or `src/styles/theme.css` holds the same tokens as CSS variables and a Tailwind v4 theme, imported by `app/globals.css` or `src/index.css` or `src/styles/global.css` or `src/styles.css`. Change a token in both places.

## Overview

The first screen of Hana Okoye's site: a product leader who speaks and advises startups. A calm editorial portrait against a mint paper backdrop, and between her and the camera a tall panel of reeded (fluted) glass. The glass is the signature: it's rendered live as real refraction. Each flute is a small cylindrical lens, so wherever the panel passes, she breaks into soft, mirrored vertical strips with a highlight on every flute. The panel glides slowly across her face on its own and follows the pointer. The type is set in front of everything.

The hero is the first screen: `components/Hana.tsx` in Next.js, `src/components/Hana.tsx` in Vite, `src/components/Hana.vue` in Vue, `src/components/Hana.astro` in Astro, `src/app/components/hana.ts` in Angular (`.jsx` in JavaScript; each a thin wrapper around `hana-core.ts` beside it, `.js` in JavaScript, which holds the markup, the CSS and the scene). Everything after it is built from the tokens below, so a second page reads as the same site: a quiet personal brand. Inter Tight in deep green on mint paper, one Instrument Serif italic word, mono eyebrows and dark green pill buttons.

## Colors

| Token | Value | CSS variable | Tailwind | Use |
| --- | --- | --- | --- | --- |
| `background` | `#96b794` | `--background` | `bg-background` | Mint paper, the hero's ground, for every section. |
| `foreground` | `#0e2b22` | `--foreground` | `text-foreground` | Body text and headings on the background. |
| `primary` | `#0e2b22` | `--primary` | `bg-primary` | The one action colour: primary buttons, the selected state, key highlights. |
| `primary-foreground` | `#ffffff` | `--primary-foreground` | `text-primary-foreground` | Text and icons on primary. |
| `secondary` | `#cbdbca` | `--secondary` | `bg-secondary` | Frosted white on mint: the ghost button. |
| `secondary-foreground` | `#0e2b22` | `--secondary-foreground` | `text-secondary-foreground` | Text and icons on secondary. |
| `muted` | `#a9c4a7` | `--muted` | `bg-muted` | Alternate section background, quiet panels and inputs. |
| `muted-foreground` | `#1d3a30` | `--muted-foreground` | `text-muted-foreground` | Captions, metadata and secondary text on the background. |
| `card` | `#dfe9de` | `--card` | `bg-card` | Raised surfaces: cards, popovers, dialogs. |
| `card-foreground` | `#0e2b22` | `--card-foreground` | `text-card-foreground` | Text on card. |
| `border` | `#7f9f7d` | `--border` | `border-border` | Hairlines, dividers and input borders. |
| `ring` | `#0e2b22` | `--ring` | `ring-ring` | Keyboard focus ring. |

## Typography

- **Display** (`font-display`): Inter Tight, self-hosted in `public/fonts/inter-tight/` (OFL-1.1). Fallback: `ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`.
- **Body** (`font-sans`): Inter Tight, self-hosted in `public/fonts/inter-tight/` (OFL-1.1). Fallback: `ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`.
- **Mono** (`font-mono`): JetBrains Mono, self-hosted in `public/fonts/jetbrains-mono/` (OFL-1.1). Fallback: `ui-monospace, SFMono-Regular, Menlo, monospace`.
- **Used inside the hero only:** Instrument Serif (`public/fonts/instrument-serif/`). Reuse them only the way the hero does.

Each level is a utility class (`type-<level>`) that sets family, size, line height, tracking and weight together; `text-<level>` sets the size alone. Sizes are fluid between the phone value (390px wide) and the desktop value (1440px).

| Level | Class | Family | Size (phone → desktop) | Weight | Line height | Tracking | Use |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `display` | `type-display` | Inter Tight | 42px → 84px | 500 | 0.98 | -0.05em | Page titles. |
| `headline-lg` | `type-headline-lg` | Inter Tight | 32px → 52px | 500 | 1.02 | -0.045em | Section headings. |
| `headline-md` | `type-headline-md` | Inter Tight | 20px → 24px | 500 | 1.2 | -0.02em | Talk titles, card titles. |
| `body-lg` | `type-body-lg` | Inter Tight | 15px → 16px | 400 | 1.5 | 0 | Lead line. |
| `body-md` | `type-body-md` | Inter Tight | 15px | 400 | 1.5 | 0 | Running text. |
| `label-md` | `type-label-md` | Inter Tight | 14px | 500 | 1 | 0 | Buttons and nav. |
| `label-sm` | `type-label-sm` | JetBrains Mono | 11px → 12px | 500 | 1.2 | 0.14em | Eyebrows and footers. Uppercase. |

## Layout

- Spacing steps of 4px: `xs` 4px, `sm` 8px, `md` 16px, `lg` 24px, `xl` 40px, `2xl` 64px (Tailwind's own scale, `p-1` = 4px, covers these).
- Side gutter `px-gutter`: 20px on a phone to 44px at 1440px. Section rhythm `py-section`: 64px to 120px.
- Content width `max-w-content` (1200px), centred with `mx-auto`.

## Shapes

| Token | Value | Tailwind | Use |
| --- | --- | --- | --- |
| `sm` | 6px | `rounded-sm` | Small marks, tags, thumbnails. |
| `control` | 999px | `rounded-control` | Buttons, inputs, chips. |
| `surface` | 20px | `rounded-surface` | Cards, panels, dialogs. |
| `full` | 9999px | `rounded-full` | Avatars, dots, round icon buttons. |

## Motion

| Token | Duration | Easing | Tailwind | Use |
| --- | --- | --- | --- | --- |
| `state-change` | 180ms | `cubic-bezier(.3,1.4,.5,1)` | `duration-(--duration-state-change) ease-state-change` | Hover, press and focus feedback on controls. |
| `surface-enter` | 300ms | `cubic-bezier(.3,1.3,.5,1)` | `duration-(--duration-surface-enter) ease-surface-enter` | Menus, popovers and panels appearing. |
| `entrance` | 900ms | `cubic-bezier(.2,.7,.2,1)` | `duration-(--duration-entrance) ease-entrance` | A heading or block arriving once, as the hero's copy does. |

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
- One word per heading may switch to Instrument Serif italic, as "actually" does in the hero; never a whole line.
- Eyebrows and small print are JetBrains Mono, uppercase, widely tracked.

## Customising the hero

`components/Hana.tsx` in Next.js, `src/components/Hana.tsx` in Vite, `src/components/Hana.vue` in Vue, `src/components/Hana.astro` in Astro, `src/app/components/hana.ts` in Angular (`.jsx` in JavaScript; each a thin wrapper around `hana-core.ts` beside it, `.js` in JavaScript, which holds the markup, the CSS and the scene) takes these props. Pass them where the page renders it (`app/page.tsx` in Next.js, `src/App.tsx` in Vite, `src/App.vue` in Vue, `src/pages/index.astro` in Astro, `src/app/app.ts` in Angular). Pictures live in `public/design/websites/` (see `NOTICE`: their licence is not yet confirmed); fonts in `public/fonts/`.

| Prop | Type | Default | What it changes |
| --- | --- | --- | --- |
| `name` | `string` | `"Hana Okoye"` | the wordmark |
| `cta` | `string` | `"Book a talk"` | the main button |
| `flutes` | `number` | `14` | how many flutes across the glass |
| `drift` | `number` | `1` | how fast the glass glides (1 = as shown) |
| `backdrop` | `string` | `"/design/websites/hana/backdrop.webp"` | the clean mint backdrop |
| `portrait` | `string` | `"/design/websites/hana/hana.webp"` | Hana cut out, same frame, with alpha |
| `sound` | `boolean` | `false` | tiny synthesized sounds on interaction |
| `onBook` | `() => void` | — | called when "Book a talk" is pressed |

```tsx
<Hana />
<Hana flutes={18} drift={1.4} cta="Book Hana" />
```

`sound` is off by default. Turn it on only if the site owner wants interface sounds; even then the hero stays silent until the visitor interacts, and always when `<html data-cd-mute="1">`.

Text that is not a prop, such as the headline, is written in the component's JSX; change it there and keep the line breaks and lengths close to the original so the composition holds.

## Do's and Don'ts

- Do keep body text and its background at WCAG AA contrast (4.5:1); the token pairs in the front matter meet it.
- Do build new pages from the tokens and the `type-*` classes so they match the first screen.
- Don't load fonts from a third-party CDN; add new families to `public/fonts/` with their licence.
- Don't introduce new colours, radii or easings without adding them to the tokens here and in the theme.

## Hero reference

The full brief of the Hana hero: how its first screen is built, layer by layer.

### Image (one photo, split into two plates)

Prompt (landscape, 1536×1024, gpt-image class model):
"Fashion editorial photograph of a woman in her thirties with a sleek low bun and small gold earrings, wearing a crisp white shirt, three-quarter view looking toward camera, standing in front of a seamless mint green paper backdrop, soft large window light from the right, natural skin texture, Kodak Portra 400 film look, subject on the right third, lots of empty mint backdrop on the left."

- Upscaled to 2560×1707 (Lanczos, then a gentle unsharp: 1.45 × image − 0.45 × 1.4px blur).
- `hana.webp`: the same full frame with alpha, a cut-out of her from a subject-lift mask (Apple Vision foreground instance), left soft so the edge carries a little of the mint (it then sits invisibly on the backdrop).
- `backdrop.webp`: the clean plate. Her silhouette, dilated by 20px, is filled by push-pull diffusion from the wall around it, blurred 18px (the paper is soft), then given film grain matched to the photo's own (per-channel standard deviation of its high-pass).
- Both are cover-fitted with the frame held at x 62%, y 10% (so her head keeps its room at 16:9). On a phone the photo is bottom-aligned in the lower 58% of the screen, her face at about 56% across, and the wall continues above it (edge clamp).

### Layers (back to front)

1. Backdrop (mint paper). Parallax: −4px drift, −7px under the pointer.
2. Her soft shadow on the wall: her alpha sampled 30px toward the light (right) and 10px up, at a very blurred mip (level 5), darkening the wall by up to 20%, only outside her.
3. Hana, the cut-out. Parallax: −11px drift, −18px under the pointer (she moves 2.5× the wall, so the planes part).
4. The reeded glass panel, full height, 20.5% of the width (180–340px), 14 flutes.
5. Grain (SVG fractal noise, 9%, multiply), then the type and UI. The copy moves +5px drift and +9px under the pointer, the opposite way to her.

The drift is a slow Lissajous (sin 0.42t, sin 0.31t + 1.1), the pointer offsets ease in at 2.4/s.

### The glass (one WebGL fragment shader, all in one pass)

Inside the panel, per pixel: u = fract((x − left) / fluteWidth), s = 2u − 1, slope n = s / √(1 − 0.8s²).
- Refraction: sample the scene at x − n · fluteWidth · 0.9. The middle of each flute sees straight through, its shoulders see far to the side, so every flute shows a compressed, mirrored strip.
- Blur: sample with mip bias 1.8 (mipmapped textures; WebGL2).
- Chromatic fringe: red sampled at +2.4n px, blue at −2.4n px, so the colour edge grows toward the grooves.
- Frost: mix 7.5% toward #f0fbf5. Grooves: darken 20% where |s| > 0.74; a 5% roundness on each flute's body.
- Specular line from the window on the right: exp(−((s − 0.46)/0.09)²) × 0.2, strongest at the top of the frame, fading downward, with a slow vertical modulation. A weaker line at s = −0.6.
- A reflection of the room's window fixed in space (a soft diagonal band at x + 0.42y = 0.83 × width, 110px sigma, +0.09). The panel slides through it, as glass would.
- Polished edges: a 1.2px bright line on the right edge (lit side), a darker 2.5px line and a thin highlight on the left edge.
Outside the panel: its shadow on the wall to its left (16%, 42px falloff), and faint bright caustic lines in the shadow, one per flute.
A gentle corner vignette (12%).

### Motion

- On its own the panel glides from 52% to 90% of the width and back on a sine, 11 s per round trip (`drift` scales the speed), timed so it crosses her face around 3–6 s after load. It never stops hard and never overshoots.
- The pointer takes it: the panel follows the pointer x (clamped to 46%–94%), and the hand-off weight eases in at 3.2/s, so taking it and giving it back is a glide. The panel itself follows its target with exponential smoothing (4.2/s): critically damped, no wobble.
- Touch: drag across the picture to move it. Keyboard: the panel is a slider (Tab, arrows ±8%, Home/End, Escape returns it to the glide), with a quiet tick per step.
- Entrance: the copy rises 14px and fades in, 1.1 s; the canvas fades in over 0.5 s once the photo is loaded.
- Reduced motion: no entrance, one still frame with the glass resting at 62% of its travel, across her cheek.

### Copy

- Nav: "Hana Okoye" · Talks · Advisory · Writing · [Book Hana]
- Eyebrow: "Product leader · Speaker"
- Headline: "I build teams / that *actually* ship."
- Line: "Ex-Spotify, ex-Monzo. Now advising seven startups on the hard part: getting things out the door."
- Buttons: [Book a talk] (Read the newsletter)
- On press: the label rolls up to "✓ Request sent", and the line "Hana replies within two days · next open date 12 March" fades in under it. Two soft sine notes (E6, B6, 60 ms, ≤ 0.028 gain). It resets after 2.4 s.
- Footer evidence: "● Next talk · Mind the Product, London · 14.03" (mono, the dot pulses).

### Type

- Inter Tight 500 for the headline: 84px at 1440 (5.84cqi, clamp 44–96px), line-height .98, tracking −0.05em. "actually" in Instrument Serif italic 400, tracking −0.02em.
- Inter Tight 16px / 1.5 for the line, 15px 500 for buttons, 14px 500 for nav, 18px 600 for the wordmark.
- JetBrains Mono 500: eyebrow 12px, tracking .14em, uppercase; footer 11px, .08em.

### Colour

- Mint paper #96b794 (wall average), ink #0e2b22 (text, primary button), hover #163d31.
- Ghost button: white 50% with a white 55% hairline.
- Glass frost #f0fbf5; highlights neutral white.

### Layout (1440×810; 1440×900 the same)

- Nav: 44px sides, 30px top; links sit just after the wordmark (on the wall, not over her hair); Book Hana on the right.
- Copy: left 56px, vertically centred (−46%), max 600px wide.
- Footer line: left 56px, bottom 34px.
- She fills the right 45%; the glass travels from the open wall beside the headline across her face to her far shoulder.

### Responsive (container queries)

- ≤ 1100px: nav links hidden, copy max 470px.
- ≤ 640px (phone): nav 20px sides; copy at the top (left/right 22px, top 84px), headline 42px, line 15px, buttons 14px; the footer line is hidden; the photo sits in the lower 58%; the glass is 30% of the width (min 96px) and glides from 20% to 80%.

### Engineering

- One WebGL context (WebGL2, WebGL1 fallback without the mip blur), DPR ≤ 2, one full-screen triangle strip, 7 texture reads per pixel inside the panel and 3 outside. Paused off screen (IntersectionObserver) and in hidden tabs; textures and program deleted on unmount.
- Without WebGL the two plates are shown as images, still and finished.
- Sound is silent until a user gesture, when `sound` is false, and when `<html data-cd-mute="1">`.
