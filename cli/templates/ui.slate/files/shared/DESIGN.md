---
version: "alpha"
name: "Slate"
description: "An architecture studio showing one house, its name set huge across the sky behind the roofline with a script word in front."
colors:
  background: "#08090b"
  foreground: "#efe6d6"
  primary: "#ffffff"
  primary-foreground: "#14161a"
  secondary: "#1b222b"
  secondary-foreground: "#efe6d6"
  muted: "#14161a"
  muted-foreground: "#aea89d"
  card: "#14161a"
  card-foreground: "#efe6d6"
  border: "#2e3238"
  ring: "#efe6d6"
typography:
  display:
    fontFamily: "Montserrat"
    fontSize: "140px"
    fontWeight: 700
    lineHeight: 1.02
    letterSpacing: "0.02em"
  headline-lg:
    fontFamily: "Montserrat"
    fontSize: "44px"
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: "0.01em"
  headline-md:
    fontFamily: "Montserrat"
    fontSize: "20px"
    fontWeight: 500
    lineHeight: 1.3
    letterSpacing: "-0.005em"
  body-lg:
    fontFamily: "Montserrat"
    fontSize: "16px"
    fontWeight: 500
    lineHeight: 1.48
  body-md:
    fontFamily: "Montserrat"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.55
  label-md:
    fontFamily: "Montserrat"
    fontSize: "12px"
    fontWeight: 600
    lineHeight: 1
    letterSpacing: "0.07em"
  label-sm:
    fontFamily: "Montserrat"
    fontSize: "11px"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "0.08em"
  phone:
    display:
      fontFamily: "Montserrat"
      fontSize: "56px"
      fontWeight: 700
      lineHeight: 1.02
      letterSpacing: "0.02em"
    headline-lg:
      fontFamily: "Montserrat"
      fontSize: "28px"
      fontWeight: 600
      lineHeight: 1.1
      letterSpacing: "0.01em"
    headline-md:
      fontFamily: "Montserrat"
      fontSize: "17px"
      fontWeight: 500
      lineHeight: 1.3
      letterSpacing: "-0.005em"
    body-lg:
      fontFamily: "Montserrat"
      fontSize: "14px"
      fontWeight: 500
      lineHeight: 1.48
    label-md:
      fontFamily: "Montserrat"
      fontSize: "11px"
      fontWeight: 600
      lineHeight: 1
      letterSpacing: "0.07em"
rounded:
  sm: "6px"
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
    timingFunction: "cubic-bezier(.3,1.4,.5,1)"
  surface-enter:
    duration: "400ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(.2,.6,.3,1)"
  entrance:
    duration: "900ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(.6,.1,.2,1)"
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

# Slate · an architecture studio showing one house

> The design system of the Slate hero, carried to every page of the site. The YAML front matter is the normative token set in the open DESIGN.md format (`version: alpha`); `app/theme.css` or `src/theme.css` or `src/styles/theme.css` holds the same tokens as CSS variables and a Tailwind v4 theme, imported by `app/globals.css` or `src/index.css` or `src/styles/global.css` or `src/styles.css`. Change a token in both places.

## Overview

Build the first screen of "Nordhus architects" presenting the "SLATE house". The house's name is set very large across the sky BEHIND the house, so the roof cuts into the letters, and a script word lies in front.

The hero is the first screen: `components/Slate.tsx` in Next.js, `src/components/Slate.tsx` in Vite, `src/components/Slate.vue` in Vue, `src/components/Slate.astro` in Astro, `src/app/components/slate.ts` in Angular (`.jsx` in JavaScript; each a thin wrapper around `slate-core.ts` beside it, `.js` in JavaScript, which holds the markup, the CSS and the scene). Everything after it is built from the tokens below, so a second page reads as the same site: an architecture studio's quiet luxury. Wide Montserrat in warm cream on near-black, one Pinyon Script word, thin pill navigation and framed photography.

## Colors

| Token | Value | CSS variable | Tailwind | Use |
| --- | --- | --- | --- | --- |
| `background` | `#08090b` | `--background` | `bg-background` | Page background for every section after the hero. |
| `foreground` | `#efe6d6` | `--foreground` | `text-foreground` | Warm cream (the hero's `tone`): the giant name, headings and text. |
| `primary` | `#ffffff` | `--primary` | `bg-primary` | The one action colour: primary buttons, the selected state, key highlights. |
| `primary-foreground` | `#14161a` | `--primary-foreground` | `text-primary-foreground` | Text and icons on primary. |
| `secondary` | `#1b222b` | `--secondary` | `bg-secondary` | Secondary buttons and solid chips. |
| `secondary-foreground` | `#efe6d6` | `--secondary-foreground` | `text-secondary-foreground` | Text and icons on secondary. |
| `muted` | `#14161a` | `--muted` | `bg-muted` | Alternate section background, quiet panels and inputs. |
| `muted-foreground` | `#aea89d` | `--muted-foreground` | `text-muted-foreground` | Captions, metadata and secondary text on the background. |
| `card` | `#14161a` | `--card` | `bg-card` | Raised surfaces: cards, popovers, dialogs. |
| `card-foreground` | `#efe6d6` | `--card-foreground` | `text-card-foreground` | Text on card. |
| `border` | `#2e3238` | `--border` | `border-border` | Hairlines, dividers and input borders. |
| `ring` | `#efe6d6` | `--ring` | `ring-ring` | Keyboard focus ring. |

## Typography

- **Display** (`font-display`): Montserrat, self-hosted in `public/fonts/montserrat/` (OFL-1.1). Fallback: `"Avenir Next", "Segoe UI", system-ui, sans-serif`.
- **Body** (`font-sans`): Montserrat, self-hosted in `public/fonts/montserrat/` (OFL-1.1). Fallback: `"Avenir Next", "Segoe UI", system-ui, sans-serif`.
- **Mono** (`font-mono`): the system monospace, `ui-monospace, SFMono-Regular, Menlo, monospace`. Nothing to download.
- **Used inside the hero only:** Pinyon Script (`public/fonts/pinyon-script/`). Reuse them only the way the hero does.

Each level is a utility class (`type-<level>`) that sets family, size, line height, tracking and weight together; `text-<level>` sets the size alone. Sizes are fluid between the phone value (390px wide) and the desktop value (1440px).

| Level | Class | Family | Size (phone → desktop) | Weight | Line height | Tracking | Use |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `display` | `type-display` | Montserrat | 56px → 140px | 700 | 1.02 | 0.02em | The studio or project name. Uppercase. |
| `headline-lg` | `type-headline-lg` | Montserrat | 28px → 44px | 600 | 1.1 | 0.01em | Section headings. Uppercase. |
| `headline-md` | `type-headline-md` | Montserrat | 17px → 20px | 500 | 1.3 | -0.005em | Project notes, card titles. |
| `body-lg` | `type-body-lg` | Montserrat | 14px → 16px | 500 | 1.48 | 0 | Lead line. |
| `body-md` | `type-body-md` | Montserrat | 14px | 400 | 1.55 | 0 | Running text. |
| `label-md` | `type-label-md` | Montserrat | 11px → 12px | 600 | 1 | 0.07em | Pills, nav and buttons. Uppercase. |
| `label-sm` | `type-label-sm` | Montserrat | 11px | 600 | 1.2 | 0.08em | Kickers and facts. Uppercase. |

## Layout

- Spacing steps of 4px: `xs` 4px, `sm` 8px, `md` 16px, `lg` 24px, `xl` 40px, `2xl` 64px (Tailwind's own scale, `p-1` = 4px, covers these).
- Side gutter `px-gutter`: 20px on a phone to 44px at 1440px. Section rhythm `py-section`: 64px to 120px.
- Content width `max-w-content` (1200px), centred with `mx-auto`.

## Shapes

| Token | Value | Tailwind | Use |
| --- | --- | --- | --- |
| `sm` | 6px | `rounded-sm` | Small marks, tags, thumbnails. |
| `control` | 999px | `rounded-control` | Buttons, inputs, chips. |
| `surface` | 22px | `rounded-surface` | Cards, panels, dialogs. |
| `full` | 9999px | `rounded-full` | Avatars, dots, round icon buttons. |

## Motion

| Token | Duration | Easing | Tailwind | Use |
| --- | --- | --- | --- | --- |
| `state-change` | 200ms | `cubic-bezier(.3,1.4,.5,1)` | `duration-(--duration-state-change) ease-state-change` | Hover, press and focus feedback on controls. |
| `surface-enter` | 400ms | `cubic-bezier(.2,.6,.3,1)` | `duration-(--duration-surface-enter) ease-surface-enter` | Menus, popovers and panels appearing. |
| `entrance` | 900ms | `cubic-bezier(.6,.1,.2,1)` | `duration-(--duration-entrance) ease-entrance` | A heading or block arriving once, as the hero's copy does. |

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
- Photography is framed: a rounded inset frame on near-black, one house per view.
- One word per page may be set in Pinyon Script over the corner of a heading, as "house" is in the hero; never for text that must be read quickly.

## Customising the hero

`components/Slate.tsx` in Next.js, `src/components/Slate.tsx` in Vite, `src/components/Slate.vue` in Vue, `src/components/Slate.astro` in Astro, `src/app/components/slate.ts` in Angular (`.jsx` in JavaScript; each a thin wrapper around `slate-core.ts` beside it, `.js` in JavaScript, which holds the markup, the CSS and the scene) takes these props. Pass them where the page renders it (`app/page.tsx` in Next.js, `src/App.tsx` in Vite, `src/App.vue` in Vue, `src/pages/index.astro` in Astro, `src/app/app.ts` in Angular). Pictures live in `public/design/websites/` (see `NOTICE`: their licence is not yet confirmed); fonts in `public/fonts/`.

| Prop | Type | Default | What it changes |
| --- | --- | --- | --- |
| `brand` | `string` | `"Nordhus"` | the studio's name |
| `word` | `string` | `"SLATE"` | the house's name, set behind the house |
| `script` | `string` | `"house"` | the word written in front of the roof |
| `cta` | `string` | `"Start a house"` | the action at the top right |
| `house` | `string` | `"/design/websites/slate/house.webp"` | the house and its ground, cut out (alpha) |
| `sky` | `string` | `"/design/websites/slate/sky.webp"` | the sky, the mountain and the water |
| `clouds` | `string` | `"/design/websites/slate/clouds.webp"` | a strip of cloud that tiles sideways |
| `tone` | `string` | `"#efe6d6"` | the colour of the type |
| `weather` | `number` | `1` | how fast the weather moves (1 = calm storm) |
| `rain` | `boolean` | `true` | a thin rain in front of the picture |
| `autoplay` | `boolean` | `true` | the card walks the three points by itself |
| `sound` | `boolean` | `false` | a tick when you choose a point |
| `onCta` | `() => void` | — | called when the action is pressed |

```tsx
<Slate />
<Slate word="FJELL" weather={1.5} onCta={() => openBrief()} />
```

`sound` is off by default. Turn it on only if the site owner wants interface sounds; even then the hero stays silent until the visitor interacts, and always when `<html data-cd-mute="1">`.

## Do's and Don'ts

- Do keep body text and its background at WCAG AA contrast (4.5:1); the token pairs in the front matter meet it.
- Do build new pages from the tokens and the `type-*` classes so they match the first screen.
- Don't load fonts from a third-party CDN; add new families to `public/fonts/` with their licence.
- Don't introduce new colours, radii or easings without adding them to the tokens here and in the theme.

## Hero reference

The full brief of the Slate hero: how its first screen is built, layer by layer.

**Pictures (generate, real photographs, no text).** (1) Sky plate: heavy grey cloud tearing on a dark mountain, with one break of pale light. (2) A separate wide strip of cloud that can slide. (3) The house and its ground as a cut-out on a transparent ground: a long, low house of dark timber and slate on black rock above a fjord, tufts of yellow grass, one corner of glass lit warm from inside. The roofline must be a clean edge.

**Layers, back to front.** Sky, sliding cloud, the giant word, the house cut-out, the script word, mist and a thin rain, the interface.

**Words.** Pills top left: Home (filled white) · Studio · Houses · Journal · Fees. Logo centred: a 3×3 grid of squares with one missing + "NORDHUS architects". Right: "Contact" and "Start a house" with a long arrow. Giant word "SLATE" in a wide grotesk, cream #efe6d8, about 27% of the width high. Script word "house" (Pinyon Script or an italic display serif) over its lower right. Notes: "2026 / A house that keeps the weather outside" and three right-aligned lines "— Low", "— Sheltered", "— Quiet". A glass info card: Studio: Nordhus architects · Architects: Ingrid Vaa, Tomás Reyes · Place: Lofoten, Norway · Area: 164 m² · Year: 2024 · Type: Private house. Three hotspot dots on the house (the roof, the glass corner, the stilts), each with one line of its own. Two short paragraphs bottom right. Three small squares bottom left with an arrow, an envelope and a grid.

**Motion.** The camera never stands still: it drifts sideways on a slow loop, the sky and the house move by different amounts, and the name slides behind the roof. Cloud crosses the sky, mist crosses the mountain, a band of light travels over the rock and the glass corner glows as it passes, a thin rain falls in front. The three hotspots pulse in turn; the glass card springs from one to the next, redraws its hairline and rewrites itself. The pointer adds to the parallax; hovering or tabbing to a hotspot holds its card. With reduced motion, one still frame with the first card.

**Phone.** The house fills the lower two thirds, the word runs behind it at a size that fits, the card becomes a sheet at the bottom.
