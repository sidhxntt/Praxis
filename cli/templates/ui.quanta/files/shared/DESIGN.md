---
version: "alpha"
name: "Quanta"
description: "A fast reasoning model launch: a ring of light made of thousands of particles orbits a live console, all drawn in code."
colors:
  background: "#1230d0"
  foreground: "#f4f7ff"
  primary: "#d4ff3a"
  primary-foreground: "#081462"
  secondary: "#2843d5"
  secondary-foreground: "#f4f7ff"
  muted: "#0e27b0"
  muted-foreground: "#acb9f2"
  card: "#040b2e"
  card-foreground: "#f4f7ff"
  border: "#3a52dc"
  ring: "#d4ff3a"
typography:
  display:
    fontFamily: "Space Grotesk"
    fontSize: "62px"
    fontWeight: 500
    lineHeight: 1.02
    letterSpacing: "-0.04em"
  headline-lg:
    fontFamily: "Space Grotesk"
    fontSize: "44px"
    fontWeight: 500
    lineHeight: 1.05
    letterSpacing: "-0.035em"
  headline-md:
    fontFamily: "Space Grotesk"
    fontSize: "20px"
    fontWeight: 500
    lineHeight: 1.25
    letterSpacing: "-0.01em"
  body-lg:
    fontFamily: "Space Grotesk"
    fontSize: "16.5px"
    fontWeight: 400
    lineHeight: 1.45
  body-md:
    fontFamily: "Space Grotesk"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.52
  label-md:
    fontFamily: "Space Grotesk"
    fontSize: "14.5px"
    fontWeight: 600
    lineHeight: 1
  label-sm:
    fontFamily: "JetBrains Mono"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1
  phone:
    display:
      fontFamily: "Space Grotesk"
      fontSize: "33px"
      fontWeight: 500
      lineHeight: 1.02
      letterSpacing: "-0.04em"
    headline-lg:
      fontFamily: "Space Grotesk"
      fontSize: "28px"
      fontWeight: 500
      lineHeight: 1.05
      letterSpacing: "-0.035em"
    headline-md:
      fontFamily: "Space Grotesk"
      fontSize: "17px"
      fontWeight: 500
      lineHeight: 1.25
      letterSpacing: "-0.01em"
    body-lg:
      fontFamily: "Space Grotesk"
      fontSize: "15px"
      fontWeight: 400
      lineHeight: 1.45
rounded:
  sm: "8px"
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
    duration: "200ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(.2,.8,.2,1)"
  surface-enter:
    duration: "320ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(.3,1.2,.4,1)"
  entrance:
    duration: "600ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(.2,.7,.3,1)"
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

# Quanta: fast reasoning model / inference API launch hero

> The design system of the Quanta hero, carried to every page of the site. The YAML front matter is the normative token set in the open DESIGN.md format (`version: alpha`); `app/theme.css` or `src/theme.css` or `src/styles/theme.css` holds the same tokens as CSS variables and a Tailwind v4 theme, imported by `app/globals.css` or `src/index.css` or `src/styles/global.css` or `src/styles.css`. Change a token in both places.

## Overview

Build the first screen of an AI lab launching a fast reasoning model (it works for any inference API). The speed is the scene: a ring of light made of thousands of particles orbits the live console. You sit low beside the ring, so its far side is a razor line on the horizon and its near side sweeps past the lens out of focus, in front of the console. The idea you feel: **press a prompt, the whole answer lands in a blink, and a bright bunch whips round the ring.** No pictures: everything is drawn in code.

The hero is the first screen: `components/Quanta.tsx` in Next.js, `src/components/Quanta.tsx` in Vite, `src/components/Quanta.vue` in Vue, `src/components/Quanta.astro` in Astro, `src/app/components/quanta.ts` in Angular (`.jsx` in JavaScript; each a thin wrapper around `quanta-core.ts` beside it, `.js` in JavaScript, which holds the markup, the CSS and the scene). Everything after it is built from the tokens below, so a second page reads as the same site: a fast model launch. Space Grotesk on a saturated blue stage, JetBrains Mono for numbers and code, one lime action.

## Colors

| Token | Value | CSS variable | Tailwind | Use |
| --- | --- | --- | --- | --- |
| `background` | `#1230d0` | `--background` | `bg-background` | The stage blue, for every section. |
| `foreground` | `#f4f7ff` | `--foreground` | `text-foreground` | Body text and headings on the background. |
| `primary` | `#d4ff3a` | `--primary` | `bg-primary` | Lime: the one action, the live dot, focus. |
| `primary-foreground` | `#081462` | `--primary-foreground` | `text-primary-foreground` | Text and icons on primary. |
| `secondary` | `#2843d5` | `--secondary` | `bg-secondary` | Secondary buttons and solid chips. |
| `secondary-foreground` | `#f4f7ff` | `--secondary-foreground` | `text-secondary-foreground` | Text and icons on secondary. |
| `muted` | `#0e27b0` | `--muted` | `bg-muted` | Alternate section background, quiet panels and inputs. |
| `muted-foreground` | `#acb9f2` | `--muted-foreground` | `text-muted-foreground` | Captions, metadata and secondary text on the background. |
| `card` | `#040b2e` | `--card` | `bg-card` | The console: deep blue panels for code and results. |
| `card-foreground` | `#f4f7ff` | `--card-foreground` | `text-card-foreground` | Text on card. |
| `border` | `#3a52dc` | `--border` | `border-border` | Hairlines, dividers and input borders. |
| `ring` | `#d4ff3a` | `--ring` | `ring-ring` | Keyboard focus ring. |

## Typography

- **Display** (`font-display`): Space Grotesk, self-hosted in `public/fonts/space-grotesk/` (OFL-1.1). Fallback: `ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`.
- **Body** (`font-sans`): Space Grotesk, self-hosted in `public/fonts/space-grotesk/` (OFL-1.1). Fallback: `ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`.
- **Mono** (`font-mono`): JetBrains Mono, self-hosted in `public/fonts/jetbrains-mono/` (OFL-1.1). Fallback: `ui-monospace, SFMono-Regular, Menlo, monospace`.

Each level is a utility class (`type-<level>`) that sets family, size, line height, tracking and weight together; `text-<level>` sets the size alone. Sizes are fluid between the phone value (390px wide) and the desktop value (1440px).

| Level | Class | Family | Size (phone → desktop) | Weight | Line height | Tracking | Use |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `display` | `type-display` | Space Grotesk | 33px → 62px | 500 | 1.02 | -0.04em | Page titles. |
| `headline-lg` | `type-headline-lg` | Space Grotesk | 28px → 44px | 500 | 1.05 | -0.035em | Section headings. |
| `headline-md` | `type-headline-md` | Space Grotesk | 17px → 20px | 500 | 1.25 | -0.01em | Prompts, card titles. |
| `body-lg` | `type-body-lg` | Space Grotesk | 15px → 16.5px | 400 | 1.45 | 0 | Lead line. |
| `body-md` | `type-body-md` | Space Grotesk | 15px | 400 | 1.52 | 0 | Running text and answers. |
| `label-md` | `type-label-md` | Space Grotesk | 14.5px | 600 | 1 | 0 | Buttons and nav. |
| `label-sm` | `type-label-sm` | JetBrains Mono | 12px | 400 | 1 | 0 | Timings, model names, code. |

## Layout

- Spacing steps of 4px: `xs` 4px, `sm` 8px, `md` 16px, `lg` 24px, `xl` 40px, `2xl` 64px (Tailwind's own scale, `p-1` = 4px, covers these).
- Side gutter `px-gutter`: 20px on a phone to 44px at 1440px. Section rhythm `py-section`: 64px to 120px.
- Content width `max-w-content` (1200px), centred with `mx-auto`.

## Shapes

| Token | Value | Tailwind | Use |
| --- | --- | --- | --- |
| `sm` | 8px | `rounded-sm` | Small marks, tags, thumbnails. |
| `control` | 999px | `rounded-control` | Buttons, inputs, chips. |
| `surface` | 20px | `rounded-surface` | Cards, panels, dialogs. |
| `full` | 9999px | `rounded-full` | Avatars, dots, round icon buttons. |

## Motion

| Token | Duration | Easing | Tailwind | Use |
| --- | --- | --- | --- | --- |
| `state-change` | 200ms | `cubic-bezier(.2,.8,.2,1)` | `duration-(--duration-state-change) ease-state-change` | Hover, press and focus feedback on controls. |
| `surface-enter` | 320ms | `cubic-bezier(.3,1.2,.4,1)` | `duration-(--duration-surface-enter) ease-surface-enter` | Menus, popovers and panels appearing. |
| `entrance` | 600ms | `cubic-bezier(.2,.7,.3,1)` | `duration-(--duration-entrance) ease-entrance` | A heading or block arriving once, as the hero's copy does. |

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
- Numbers, timings and code are JetBrains Mono with tabular figures.
- Everything but the lime action is white at reduced opacity on the blue stage; panels are the deep console blue.

## Customising the hero

`components/Quanta.tsx` in Next.js, `src/components/Quanta.tsx` in Vite, `src/components/Quanta.vue` in Vue, `src/components/Quanta.astro` in Astro, `src/app/components/quanta.ts` in Angular (`.jsx` in JavaScript; each a thin wrapper around `quanta-core.ts` beside it, `.js` in JavaScript, which holds the markup, the CSS and the scene) takes these props. Pass them where the page renders it (`app/page.tsx` in Next.js, `src/App.tsx` in Vite, `src/App.vue` in Vue, `src/pages/index.astro` in Astro, `src/app/app.ts` in Angular). It draws everything in code; its fonts live in `public/fonts/`.

| Prop | Type | Default | What it changes |
| --- | --- | --- | --- |
| `brand` | `string` | `"Quanta"` | the wordmark |
| `model` | `string` | `"Quanta 3"` | the model's name (console, lane, eyebrow) |
| `tps` | `number` | `1240` | tokens per second it serves |
| `tone` | `string` | `"#1230d0"` | the colour of the whole stage (any colour) |
| `accent` | `string` | `"#d4ff3a"` | the live colour (dot, bunch, your lane) |
| `ask` | `number` | `0` | which prompt runs first (0–3) |
| `cta` | `string` | `"Get an API key"` | the main button |
| `onCta` | `() => void` | — | called when the button is pressed |
| `sound` | `boolean` | `false` | a soft click on a prompt, a short burst of ticks when the answer lands (only after a first click or key, silent while html[data-cd-mute="1"]) |

```tsx
<Quanta />
<Quanta model="Quanta 3 Mini" tps={2400} tone="#0a7d4b" accent="#ffe14a" />
```

`sound` is off by default. Turn it on only if the site owner wants interface sounds; even then the hero stays silent until the visitor interacts, and always when `<html data-cd-mute="1">`.

Text that is not a prop, such as the headline, is written in the component's JSX; change it there and keep the line breaks and lengths close to the original so the composition holds.

## Do's and Don'ts

- Do keep body text and its background at WCAG AA contrast (4.5:1); the token pairs in the front matter meet it.
- Do build new pages from the tokens and the `type-*` classes so they match the first screen.
- Don't load fonts from a third-party CDN; add new families to `public/fonts/` with their licence.
- Don't introduce new colours, radii or easings without adding them to the tokens here and in the theme.

## Hero reference

The full brief of the Quanta hero: how its first screen is built, layer by layer.

### Stage (one colour, lit from the horizon)
`--tone: #1230d0` (cobalt) is a prop; every stage colour is mixed from it, so any brand colour works.
- Ground: `color-mix(in oklab, tone, #000 78%)`.
- Sky layer (4% larger than the hero, shifts with the pointer by 1.2% / 0.8%): a soft light where the ring meets the horizon, `radial-gradient(54% 17% at 50% 60%, mix(tone, #fff 38%), transparent)`, over `radial-gradient(92% 74% at 50% 66%, tone 0%, mix(tone, #000 22%) 40%, mix(tone, #000 56%) 74%, ground 100%)`.
- Film grain on top of everything (SVG fractal noise, overlay, 20%).
- Ink #f4f7ff, secondary `rgba(232,238,255,.72)`, live accent `#d4ff3a` (lime; a prop).

### The ring (two canvases: the far half behind the console, the near half in front of it)
A real perspective projection, not a drawn ellipse. World: a ring of radius 1 lying flat. Camera 2.25 radii from the centre and 0.31 radii above the plane, pitched down to look at the centre. Focal length = (the ring's half-width on screen) × 2.27; the half-width is 56% of the hero's width on desktop, so the ring is wider than the screen. The ring's centre sits at 64.5% of the hero's height. Points with z > 0 go to the back canvas, the rest to the front canvas (z-index above the console, `pointer-events: none`). Both use additive blending.

- **10,500 particles** (5,200 on a phone), seeded so the still frame never changes, in bands of (radius, width, share, brightness): (1.0, .003, 36%, 1) the razor core · (1.0, .03, 18%, .55) its halo · (.905, .011, 12%, .6) · (1.09, .016, 11%, .5) · (.79, .045, 8%, .32) · and a wide outer ring (2.5, .12, 15%, .62) that you sit inside: only its near half is drawn, so it passes right by the lens as giant soft discs.
- Each orbits at `0.34 rad/s × (tps/1240)^0.6 × radius^-1.5`. So the near side crosses the screen at about 500 px/s and the far side at 170.
- **Depth of field**: circle of confusion `0.009 × f × |1/z − 0.345|` px. In focus (under 1.9 px) a particle is a fine streak from where it was 24 ms ago to where it is (three brightness levels, widths 1 / 1.25 / 1.7 px). Out of focus it is a soft white disc stretched along its own path (a 64 px radial sprite drawn through a rotated, scaled transform), alpha `brightness × 1.5 / (1 + size²/3.2)`; 7% of the particles are 3.5–7.5× brighter, and those are the bokeh you notice.
- **Lines of light**: the ring itself is also stroked in 150 segments whose width grows as it nears the lens: a wide bloom (5% white), a narrower one (10%) and a thin core (34%). One more faint ring at radius 4.4 draws a horizon line behind the console. 420 dust points far beyond (radius 6–13) fill the sky.
- **Pointer**: the camera orbits ±4.3° and rises or sinks 0.05 radii, eased at 0.06 per frame, so the dust, the far side and the near side slide against each other.
- **A run**: the ring surges (speed ×2.7, decaying with τ 0.5 s) and a bunch of 640 accent-coloured particles is fired from the left side at 10.5 rad/s, slowing toward the ring's speed (τ 0.7 s) and fading over 4 s: a dense head, a long tail, a line of accent light along the ring behind the head and a glow on the head. It whips across the front of the console as the answer lands, goes round the back, and comes back slowly.
- On load the ring spins up 3.4× fast and settles over a second while it fades in.

### Layout (1440×900)
- **Nav** (24px / 40px): a tilted ellipse with a dot + "Quanta" (600, 19px); Models · API · Pricing · Research · Docs; "Sign in" right.
- **Centre column** (680px, from 92px down to just above the ring's near side): an eyebrow pill "● Quanta 3 is live in the API"; H1 "Frontier reasoning," / "at the speed of autocomplete." (Space Grotesk 500, `clamp(33px, 4.05cqi, 62px)`, line-height 1.02, tracking −.04em); copy "Quanta 3 thinks like the largest models and answers at 1,240 tokens a second, so agents, voice and search feel instant. It speaks the OpenAI API: change one line." (16.5px, 72%); white pill button "Get an API key →" (46px, text in the tone darkened 62%) + link "Read the benchmarks".
- **The console** (680px, radius 20, the ground colour at 70% with a 20px backdrop blur, 1px inner ring white 13%, a soft white light rising from its bottom edge as if the ring lit it): header "● Quanta 3" and, right, "Racing…" then "Answered 5.6× sooner" in the accent; the question with an accent "›"; the answer (15px/1.52); two lanes in JetBrains Mono 12px, each a name, a 4px track and a time: "Quanta 3 ━━━ 61 tokens · 0.23 s" (accent, glowing) and "Typical frontier model ━━ 34 of 61 tokens" → "61 tokens · 1.28 s"; four prompt chips (the current one white): Primes proof · Refund reply · Two-sum in O(n) · Blue sky.
- **Bottom left**: "● Live, per stream", the reading "1,245 tok/s" (46px, 500, tabular) and a trace of the last 28 readings as bars (newest in the accent).
- **Bottom right**: First token, p50 180 ms · Context 400k tokens · Per million tokens $0.60 in · $2.40 out · Uptime, 90 days 99.99%.

### The console's behaviour
- Answers are split into tokens (words; words over 7 letters in two). A run: 180 ms to first token, then tokens appear at `tps` (61 tokens in about 50 ms: three or four frames). Each token lands in the accent colour with a glow and cools to white over 750 ms, so the arrival is visible. When the last one lands the console's border flashes the accent for 900 ms.
- The second lane is a typical model: first token after 620 ms, then 92 tokens a second, counting "34 of 61 tokens" until it is done. Then the header says how many times sooner (total time ÷ total time).
- It runs once 0.9 s after it appears, then the next prompt every ~7 s (not while off screen, and not within 6.4 s of a click). Clicking a chip runs that prompt at once.
- The reading: `tps ×` a fixed list of 28 factors between 0.976 and 1.024, one every 1.1 s. Each digit is a column of 0–9 that slides to its value (700 ms, `cubic-bezier(.3,1.2,.4,1)`).
- Prompts and answers (real, correct): the proof that there are infinitely many primes; a reply to a customer who was charged twice (order 4417, $48.00 refunded, $10 credit); two-sum in O(n) with a hash map; why the sky is blue and sunsets red.

### Sound
WebAudio, created on the first click or key press, silent while `html[data-cd-mute="1"]`: a chip = one 40 ms triangle tap at 620 Hz (gain .05); the answer landing = five sine ticks inside 55 ms, rising from 1,900 Hz in 240 Hz steps (gain .03 each).

### Responsive
- Under 1160px: nav links and both bottom blocks go; the live reading moves into the console's header.
- Phone (≤ 640px): the headline wraps on three centred lines at 8.5cqi, one sentence of copy, the button and link, then the console anchored to the bottom (question on up to two lines, answer 13.5px, lanes stacked with the time on the right, chips in one scrolling row). The camera rises to 0.75 radii and the ring grows to 150% of the width, centred 318px above the bottom, so its far side arcs just above the console and its near side passes just under it.
- Short screens (≤ 800px tall): the second sentence of the copy goes; ≤ 700px: the copy goes.

### Reduced motion
One still frame of the ring with the bunch resting in front, a finished answer, both lanes full, nothing loops. Chips still swap the answer.
