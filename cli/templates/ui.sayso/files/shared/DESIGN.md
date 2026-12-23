---
version: "alpha"
name: "Sayso"
description: "A product that builds a small app from one spoken sentence: a red moulded device like a toy radio alone on warm paper."
colors:
  background: "#f0ebe4"
  foreground: "#1d1a19"
  primary: "#d0200f"
  primary-foreground: "#ffffff"
  secondary: "#e4dfd8"
  secondary-foreground: "#1d1a19"
  muted: "#f6f4f1"
  muted-foreground: "#5d5853"
  card: "#ffffff"
  card-foreground: "#1d1a19"
  border: "#d6d0c8"
  ring: "#ee2b1c"
typography:
  display:
    fontFamily: "Inter Tight"
    fontSize: "56px"
    fontWeight: 700
    lineHeight: 1.05
    letterSpacing: "-0.04em"
  headline-lg:
    fontFamily: "Inter Tight"
    fontSize: "36px"
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: "-0.035em"
  headline-md:
    fontFamily: "Inter Tight"
    fontSize: "21px"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.02em"
  body-lg:
    fontFamily: "Inter Tight"
    fontSize: "19px"
    fontWeight: 500
    lineHeight: 1.35
    letterSpacing: "-0.01em"
  body-md:
    fontFamily: "Inter Tight"
    fontSize: "15px"
    fontWeight: 500
    lineHeight: 1.5
  label-md:
    fontFamily: "Inter Tight"
    fontSize: "13px"
    fontWeight: 600
    lineHeight: 1
    letterSpacing: "-0.005em"
  label-sm:
    fontFamily: "JetBrains Mono"
    fontSize: "11px"
    fontWeight: 500
    lineHeight: 1.2
    letterSpacing: "0.16em"
  phone:
    display:
      fontFamily: "Inter Tight"
      fontSize: "34px"
      fontWeight: 700
      lineHeight: 1.05
      letterSpacing: "-0.04em"
    headline-lg:
      fontFamily: "Inter Tight"
      fontSize: "26px"
      fontWeight: 700
      lineHeight: 1.1
      letterSpacing: "-0.035em"
    headline-md:
      fontFamily: "Inter Tight"
      fontSize: "19px"
      fontWeight: 600
      lineHeight: 1.2
      letterSpacing: "-0.02em"
    body-lg:
      fontFamily: "Inter Tight"
      fontSize: "17px"
      fontWeight: 500
      lineHeight: 1.35
      letterSpacing: "-0.01em"
rounded:
  sm: "6px"
  control: "10px"
  surface: "30px"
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
    timingFunction: "cubic-bezier(.3,1.35,.5,1)"
  surface-enter:
    duration: "320ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(.3,1.3,.5,1)"
  entrance:
    duration: "500ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(.3,.9,.3,1)"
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

# Sayso · the first screen of a product that builds a small app from one spoken sentence

> The design system of the Sayso hero, carried to every page of the site. The YAML front matter is the normative token set in the open DESIGN.md format (`version: alpha`); `app/theme.css` or `src/theme.css` or `src/styles/theme.css` holds the same tokens as CSS variables and a Tailwind v4 theme, imported by `app/globals.css` or `src/index.css` or `src/styles/global.css` or `src/styles.css`. Change a token in both places.

## Overview

Build ONE screen (a hero, no scrolling): an almost empty warm paper page with a single object in the middle, a red moulded device like a toy radio. The device is the page. Everything is drawn in CSS and SVG plus one small canvas; there are no pictures.

The hero is the first screen: `components/Sayso.tsx` in Next.js, `src/components/Sayso.tsx` in Vite, `src/components/Sayso.vue` in Vue, `src/components/Sayso.astro` in Astro, `src/app/components/sayso.ts` in Angular (`.jsx` in JavaScript; each a thin wrapper around `sayso-core.ts` beside it, `.js` in JavaScript, which holds the markup, the CSS and the scene). Everything after it is built from the tokens below, so a second page reads as the same site: a tactile product on warm paper. A red moulded device, tight Inter Tight type in ink and grey, rounded keys and one red.

## Colors

The device red is `#ee2b1c` (the hero's `tone`). `primary` deepens it to `#d0200f` so white text on it meets 4.5:1; use the brighter red for the logo, the caret and focus.

| Token | Value | CSS variable | Tailwind | Use |
| --- | --- | --- | --- | --- |
| `background` | `#f0ebe4` | `--background` | `bg-background` | Page background for every section after the hero. |
| `foreground` | `#1d1a19` | `--foreground` | `text-foreground` | Body text and headings on the background. |
| `primary` | `#d0200f` | `--primary` | `bg-primary` | The one action colour: primary buttons, the selected state, key highlights. |
| `primary-foreground` | `#ffffff` | `--primary-foreground` | `text-primary-foreground` | Text and icons on primary. |
| `secondary` | `#e4dfd8` | `--secondary` | `bg-secondary` | Secondary buttons and solid chips. |
| `secondary-foreground` | `#1d1a19` | `--secondary-foreground` | `text-secondary-foreground` | Text and icons on secondary. |
| `muted` | `#f6f4f1` | `--muted` | `bg-muted` | Alternate section background, quiet panels and inputs. |
| `muted-foreground` | `#5d5853` | `--muted-foreground` | `text-muted-foreground` | Captions, metadata and secondary text on the background. |
| `card` | `#ffffff` | `--card` | `bg-card` | Raised surfaces: cards, popovers, dialogs. |
| `card-foreground` | `#1d1a19` | `--card-foreground` | `text-card-foreground` | Text on card. |
| `border` | `#d6d0c8` | `--border` | `border-border` | Hairlines, dividers and input borders. |
| `ring` | `#ee2b1c` | `--ring` | `ring-ring` | Keyboard focus ring. |

## Typography

- **Display** (`font-display`): Inter Tight, self-hosted in `public/fonts/inter-tight/` (OFL-1.1). Fallback: `ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`.
- **Body** (`font-sans`): Inter Tight, self-hosted in `public/fonts/inter-tight/` (OFL-1.1). Fallback: `ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`.
- **Mono** (`font-mono`): JetBrains Mono, self-hosted in `public/fonts/jetbrains-mono/` (OFL-1.1). Fallback: `ui-monospace, SFMono-Regular, Menlo, monospace`.

Each level is a utility class (`type-<level>`) that sets family, size, line height, tracking and weight together; `text-<level>` sets the size alone. Sizes are fluid between the phone value (390px wide) and the desktop value (1440px).

| Level | Class | Family | Size (phone → desktop) | Weight | Line height | Tracking | Use |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `display` | `type-display` | Inter Tight | 34px → 56px | 700 | 1.05 | -0.04em | Page titles, set as tight as the logo. |
| `headline-lg` | `type-headline-lg` | Inter Tight | 26px → 36px | 700 | 1.1 | -0.035em | Section headings. |
| `headline-md` | `type-headline-md` | Inter Tight | 19px → 21px | 600 | 1.2 | -0.02em | The spoken request, card titles. |
| `body-lg` | `type-body-lg` | Inter Tight | 17px → 19px | 500 | 1.35 | -0.01em | Lead line. |
| `body-md` | `type-body-md` | Inter Tight | 15px | 500 | 1.5 | 0 | Running text. |
| `label-md` | `type-label-md` | Inter Tight | 13px | 600 | 1 | -0.005em | Tabs, buttons, nav. |
| `label-sm` | `type-label-sm` | JetBrains Mono | 11px | 500 | 1.2 | 0.16em | Device labels and status. Uppercase. |

## Layout

- Spacing steps of 4px: `xs` 4px, `sm` 8px, `md` 16px, `lg` 24px, `xl` 40px, `2xl` 64px (Tailwind's own scale, `p-1` = 4px, covers these).
- Side gutter `px-gutter`: 20px on a phone to 44px at 1440px. Section rhythm `py-section`: 64px to 120px.
- Content width `max-w-content` (1200px), centred with `mx-auto`.

## Shapes

| Token | Value | Tailwind | Use |
| --- | --- | --- | --- |
| `sm` | 6px | `rounded-sm` | Small marks, tags, thumbnails. |
| `control` | 10px | `rounded-control` | Buttons, inputs, chips. |
| `surface` | 30px | `rounded-surface` | Cards, panels, dialogs. |
| `full` | 9999px | `rounded-full` | Avatars, dots, round icon buttons. |

## Motion

| Token | Duration | Easing | Tailwind | Use |
| --- | --- | --- | --- | --- |
| `state-change` | 200ms | `cubic-bezier(.3,1.35,.5,1)` | `duration-(--duration-state-change) ease-state-change` | Hover, press and focus feedback on controls. |
| `surface-enter` | 320ms | `cubic-bezier(.3,1.3,.5,1)` | `duration-(--duration-surface-enter) ease-surface-enter` | Menus, popovers and panels appearing. |
| `entrance` | 500ms | `cubic-bezier(.3,.9,.3,1)` | `duration-(--duration-entrance) ease-entrance` | A heading or block arriving once, as the hero's copy does. |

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
- The product is an object: moulded surfaces with a soft inner highlight and a short drop shadow, alone on warm paper.
- Red is the brand's one colour (logo, selected tab, caret); everything else is ink, grey and paper.

## Customising the hero

`components/Sayso.tsx` in Next.js, `src/components/Sayso.tsx` in Vite, `src/components/Sayso.vue` in Vue, `src/components/Sayso.astro` in Astro, `src/app/components/sayso.ts` in Angular (`.jsx` in JavaScript; each a thin wrapper around `sayso-core.ts` beside it, `.js` in JavaScript, which holds the markup, the CSS and the scene) takes these props. Pass them where the page renders it (`app/page.tsx` in Next.js, `src/App.tsx` in Vite, `src/App.vue` in Vue, `src/pages/index.astro` in Astro, `src/app/app.ts` in Angular). It draws everything in code; its fonts live in `public/fonts/`.

| Prop | Type | Default | What it changes |
| --- | --- | --- | --- |
| `brand` | `string` | `"Sayso"` | the wordmark |
| `line` | `string` | `"Say what you need."` | the one line above the device |
| `line2` | `string` | `"It builds the app."` | its second, quieter half |
| `cta` | `string` | `"Hold to speak"` | the label on the white key |
| `tone` | `string` | `"#ee2b1c"` | the colour of the device, the logo and the switch |
| `set` | `"everyday" \| "work"` | `"everyday"` | which requests it plays: "everyday" \| "work" |
| `sound` | `boolean` | `false` | tiny synthesized sounds on interaction |
| `autoplay` | `boolean` | `true` | plays requests by itself while nobody touches it |
| `onSpeak` | `() => void` | — | called when a person starts holding the white key |
| `onSend` | `(text: string) => void` | — | called with the request when it is sent by a person |

```tsx
<Sayso />
<Sayso tone="#1f4fff" set="work" onSpeak={() => recorder.start()} onSend={(text) => build(text)} />
```

`sound` is off by default. Turn it on only if the site owner wants interface sounds; even then the hero stays silent until the visitor interacts, and always when `<html data-cd-mute="1">`.

## Do's and Don'ts

- Do keep body text and its background at WCAG AA contrast (4.5:1); the token pairs in the front matter meet it.
- Do build new pages from the tokens and the `type-*` classes so they match the first screen.
- Don't load fonts from a third-party CDN; add new families to `public/fonts/` with their licence.
- Don't introduce new colours, radii or easings without adding them to the tokens here and in the theme.

## Hero reference

The full brief of the Sayso hero: how its first screen is built, layer by layer.

### The page (designed at 1440×900)
- Ground `#f0ebe4`. Over it one band of window light: a 78% wide, 170% tall strip, `linear-gradient(96deg, transparent 6%, rgba(255,253,248,.9) 34%, rgba(255,253,248,.78) 58%, transparent 86%)`, rotated 24°, blurred 34px, anchored top left. It drifts sideways about 6% of its width over 16 s, back and forth.
- Type: Inter Tight (500, 600, 700). Tiny labels in JetBrains Mono 500.
- Top left, 34px from the top and 44px from the side: the logo. A red speech bubble (rounded square with a small tail bottom left) holding three vertical bars of different heights cut out in the paper colour, then the word "sayso" in lower case, 25px, weight 700, tracking -0.045em, red.
- Top centre: a three-way switch, "Speak", "Gallery", "Your apps". Track `rgba(29,26,25,.06)`, radius 13px, 4px padding. Labels 13px weight 600, 62% ink. The chosen one sits on a red thumb (radius 10px) that slides between them on a spring (420 ms, `cubic-bezier(.3,1.35,.5,1)`) and turns its label white.
- Top right: "Sign in", 14px weight 600, 72% ink.
- Above the device, centred: one line, 21px weight 600, tracking -0.02em: "Say what you need." in ink `#1d1a19`, then "It builds the app." in 42% ink.
- Bottom, centred, 13px weight 500, 50% ink, 34px apart: Examples, Pricing, What's new, Questions, Help, Privacy, Terms.

### The device (348×516 at scale 1; on the page it is scaled to the room left: about 1.16 at 1440×900)
- Body: red `#ee2b1c`, radius 46px. It must read as moulded plastic: a thin bright inner edge on the top and left (`inset 0 2px 1.5px rgba(255,255,255,.38)`), a dark inner edge on the bottom and right (`inset 0 -4px 3px rgba(60,0,0,.26)`), a soft highlight in the top left corner (radial, white 26% to nothing), and a side wall made of three hard shadows 2.5, 5 and 7.5px below it in a darker red (the body colour mixed 66% with `#2a0500`).
- A soft shadow on the paper under and to the right of it (`rgba(86,32,16,.42)`, blurred 30px, offset 10px right and 22px down).
- Screen: 304×316, 22px from the top and sides, radius 30px, `linear-gradient(#f6f4f1, #f1eeea)`, set into the body with an inner shadow (`inset 0 3px 8px rgba(50,10,0,.24)`) and a faint light lip under it. A soft diagonal glare lies across it.
- On the screen, centred: the request in 25px weight 600, tracking -0.025em, grey `#8a8580`, two lines, with a 2.5px red caret after the last letter. At the bottom of the screen a tiny mono label (9.5px, tracking .16em, upper case, `#a09a93`) with a 5px dot before it.
- Speaker grill under the screen: 30 columns by 7 rows of punched holes, 9.6px apart, 2.5px radius, dark red (`rgba(48,0,0,.52)`), each with a hairline of light on its lower edge.
- Three keys in a row at the bottom, each 50px tall with radius 15px, each sitting on a 4px hard shadow so it has travel: a pale keyboard key (46px wide, `#f3f0ec`, keyboard icon), a wide white key (`#fbfaf8`) with a microphone icon and "Hold to speak" in 15px weight 600, and a dark send key (50px, `#2b2221`, white arrow up). Pressed, a key drops 3.5px and its hard shadow closes.

### The one motion: it listens and builds (it plays by itself, about 6.5 s a request)
1. Listen (about 1.7 s). The request types onto the screen one letter every 46 ms. The white key is down, its microphone turns red and its label reads "Listening"; the label on the screen reads "LISTENING" with a red dot. The grill is a level meter: each column is a bar that rises from the bottom row, fast up and slow down, with one hole held at its peak; lit holes run from hot red to warm white (`rgb(255,118,84)` to `rgb(255,246,236)`) with a faint glow around them.
2. Send (0.4 s). The dark key goes down; the request lifts 16px, shrinks to 94% and fades.
3. Build (1.65 s). The screen label reads "BUILDING" with a blinking ink dot. A tiny app assembles in six strokes, one every 210 ms, each rising 9px on a springy curve (`cubic-bezier(.3,1.45,.5,1)`).
4. Show (2.1 s). A ring of lit holes runs out from the middle of the grill. The label reads "BUILT IN 4 SECONDS" with a green dot. The app finishes itself: boxes tick, a bar fills, days light up, one after another every 380 ms.
5. Clear (0.44 s), then the next request.
While idle between steps a faint ring keeps leaving the middle of the grill (holes get shallower as it passes).

The four requests and their apps (all drawn with rounded rectangles, circles and short text; accents in the body colour):
- "A packing list that knows the weather": a white strip "Lisbon, Fri to Sun / 24° and clear" with a red dot, then four rows with a box: "Linen shirts, three", "Sunglasses", "A jacket for the evenings", and "Umbrella" struck through in grey with "NO RAIN" in mono at the right. The first two boxes tick themselves.
- "Track the water I drink today": "Water today", a 13px ring that draws to five eighths in red around "1.5" (38px, weight 700) and "of 2.4 litres", a row of eight small glasses (five red, a sixth fills itself), a dark pill "Add a glass".
- "Split the rent between the four of us": "Rent, December" and "€1,680", then four rows (Ines, Tomás, Wren, You) with a round initial, a thin bar and "€420"; three of the bars fill.
- "Tell me when the plants are thirsty": "Watering", "December", the letters M T W T F S S, four rows of seven rounded day squares, every third or fourth day turns red with a white dot, and a white strip "Next: Thursday" with "Fern and basil".

The device leans toward the pointer: up to 8° left and right and 6° up and down, with the perspective inside the transform (`perspective(1500px) rotateX() rotateY()`, no preserve-3d, so the type stays sharp). The corner highlight, the side wall, the glare on the screen and the shadow on the paper all shift with the lean. With no pointer it sways slowly on two sine waves.

### Interaction
- Press and hold the white key: step 1 runs for as long as it is held (no microphone is opened; the levels are made up). Letting go sends. Space or Enter held on the key does the same.
- The keyboard key and a tap on the screen type the next request without the grill (label "TYPING").
- The send key sends what is there, or clears a finished app.
- "Gallery" and "Your apps" move the thumb and show the next finished app straight away.
- After any touch, self-play waits 6 s before it carries on.
- Sound: a small rising blip when the key goes down, a tick per typed letter, a falling blip on send, two soft notes when the app is built. Quiet (peak 0.045), silent before the first user gesture and when the page is muted.

### Phone (390×844)
The logo and "Sign in" stay on the first row; the switch drops to a second row, centred. The line wraps into two (19px), the second half on its own line. The device is scaled to the width (about 0.89) and stays centred. The footer keeps the first four links.

### Reduced motion
Nothing plays by itself, the device does not lean, the light does not drift. The request is shown whole; pressing the white key shows the finished app at once.
