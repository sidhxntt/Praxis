---
version: "alpha"
name: "OQO"
description: "A precision-medicine company: loose teal cells gather into one long capsule as you scroll, and a giant arrow pushes the page on to its features."
colors:
  background: "#ebebeb"
  foreground: "#000000"
  primary: "#000000"
  primary-foreground: "#ffffff"
  secondary: "#c0c2c4"
  secondary-foreground: "#000000"
  muted: "#d3d6d8"
  muted-foreground: "#3f4447"
  card: "#0a3f45"
  card-foreground: "#ffffff"
  border: "#c0c2c4"
  ring: "#000000"
typography:
  display:
    fontFamily: "Red Hat Display"
    fontSize: "96px"
    fontWeight: 700
    lineHeight: 0.96
    letterSpacing: "-0.035em"
  headline-lg:
    fontFamily: "Red Hat Display"
    fontSize: "72px"
    fontWeight: 600
    lineHeight: 1.16
    letterSpacing: "-0.03em"
  headline-md:
    fontFamily: "Red Hat Display"
    fontSize: "30px"
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: "-0.02em"
  body-lg:
    fontFamily: "Red Hat Display"
    fontSize: "23px"
    fontWeight: 500
    lineHeight: 1.3
  body-md:
    fontFamily: "Red Hat Display"
    fontSize: "17px"
    fontWeight: 500
    lineHeight: 1.35
    letterSpacing: "0.008em"
  label-md:
    fontFamily: "Red Hat Display"
    fontSize: "19px"
    fontWeight: 600
    lineHeight: 1.1
  label-sm:
    fontFamily: "Red Hat Display"
    fontSize: "15px"
    fontWeight: 600
    lineHeight: 1.25
  phone:
    display:
      fontFamily: "Red Hat Display"
      fontSize: "42px"
      fontWeight: 700
      lineHeight: 0.96
      letterSpacing: "-0.035em"
    headline-lg:
      fontFamily: "Red Hat Display"
      fontSize: "36px"
      fontWeight: 600
      lineHeight: 1.16
      letterSpacing: "-0.03em"
    headline-md:
      fontFamily: "Red Hat Display"
      fontSize: "22px"
      fontWeight: 700
      lineHeight: 1.1
      letterSpacing: "-0.02em"
    body-lg:
      fontFamily: "Red Hat Display"
      fontSize: "17px"
      fontWeight: 500
      lineHeight: 1.3
    label-md:
      fontFamily: "Red Hat Display"
      fontSize: "15px"
      fontWeight: 600
      lineHeight: 1.1
    label-sm:
      fontFamily: "Red Hat Display"
      fontSize: "14px"
      fontWeight: 600
      lineHeight: 1.25
rounded:
  sm: "8px"
  control: "999px"
  surface: "64px"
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
    duration: "350ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(.16,1,.3,1)"
  surface-enter:
    duration: "500ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(.65,0,.35,1)"
  entrance:
    duration: "1300ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(.65,0,.35,1)"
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

# OQO · landing page for precision medicine

> The design system of the OQO landing page, carried to every page of the site. The YAML front matter is the normative token set in the open DESIGN.md format (`version: alpha`); `app/theme.css` or `src/theme.css` or `src/styles/theme.css` holds the same tokens as CSS variables and a Tailwind v4 theme, imported by `app/globals.css` or `src/index.css` or `src/styles/global.css` or `src/styles.css`. Change a token in both places.

## Overview

A cloud of loose teal cells on plain grey, and one black arrow. As the visitor scrolls, the arrow crosses the screen and the cells are drawn into a long capsule behind it. The page is exact and quiet: few words, black on grey, and colour only where something is alive.

The home page is one component: `components/Oqo.tsx` in Next.js, `src/components/Oqo.tsx` in Vite, `src/components/Oqo.vue` in Vue, `src/components/Oqo.astro` in Astro, `src/app/components/oqo.ts` in Angular (`.jsx` in JavaScript; each a thin wrapper around `oqo-core.ts` beside it, `.js` in JavaScript, which holds the markup, the CSS and the film, with `template-kit` for starting and stopping it). Every other page is built from the tokens below, so the second page reads as the same site: clinical, exact and alive. Black type and one black arrow on plain laboratory greys, deep teal where something is lit from inside, and one shape, the capsule, for everything that can be chosen or measured.

## Colors

Two more colours belong to the landing page: teal `#14737a`, the light inside its capsules, and mist `#9fd6d6`, the pale capsule of a finished dose. Neither is a token, so neither spreads.

| Token | Value | CSS variable | Tailwind | Use |
| --- | --- | --- | --- | --- |
| `background` | `#ebebeb` | `--background` | `bg-background` | Paper grey, the ground of the header and of pricing, for every page. |
| `foreground` | `#000000` | `--foreground` | `text-foreground` | Body text and headings on the background. |
| `primary` | `#000000` | `--primary` | `bg-primary` | Black: primary buttons, the arrow, headings and the outline of the selected item. |
| `primary-foreground` | `#ffffff` | `--primary-foreground` | `text-primary-foreground` | Text and icons on primary. |
| `secondary` | `#c0c2c4` | `--secondary` | `bg-secondary` | Bench grey, the hero's ground: secondary buttons and chips. |
| `secondary-foreground` | `#000000` | `--secondary-foreground` | `text-secondary-foreground` | Text and icons on secondary. |
| `muted` | `#d3d6d8` | `--muted` | `bg-muted` | Alternate section background, quiet panels and inputs. |
| `muted-foreground` | `#3f4447` | `--muted-foreground` | `text-muted-foreground` | Captions, metadata and secondary text on the background. |
| `card` | `#0a3f45` | `--card` | `bg-card` | Deep teal: panels and measurements, always with white text. |
| `card-foreground` | `#ffffff` | `--card-foreground` | `text-card-foreground` | Text on card. |
| `border` | `#c0c2c4` | `--border` | `border-border` | Bench grey: hairlines and field edges. |
| `ring` | `#000000` | `--ring` | `ring-ring` | Keyboard focus ring. |

## Typography

- **Display** (`font-display`): Red Hat Display, self-hosted in `public/fonts/red-hat-display/` (OFL-1.1). Fallback: `ui-sans-serif, system-ui, sans-serif`.
- **Body** (`font-sans`): Red Hat Display, self-hosted in `public/fonts/red-hat-display/` (OFL-1.1). Fallback: `ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`.
- **Mono** (`font-mono`): the system monospace, `ui-monospace, SFMono-Regular, Menlo, monospace`. Nothing to download.

Each level is a utility class (`type-<level>`) that sets family, size, line height, tracking and weight together; `text-<level>` sets the size alone. Sizes are fluid between the phone value (390px wide) and the desktop value (1440px).

| Level | Class | Family | Size (phone → desktop) | Weight | Line height | Tracking | Use |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `display` | `type-display` | Red Hat Display | 42px → 96px | 700 | 0.96 | -0.035em | Page titles, one statement. |
| `headline-lg` | `type-headline-lg` | Red Hat Display | 36px → 72px | 600 | 1.16 | -0.03em | A sentence on a teal panel, and section headings. |
| `headline-md` | `type-headline-md` | Red Hat Display | 22px → 30px | 700 | 1.1 | -0.02em | Capsule and plan titles. |
| `body-lg` | `type-body-lg` | Red Hat Display | 17px → 23px | 500 | 1.3 | 0 | Lead paragraph. |
| `body-md` | `type-body-md` | Red Hat Display | 17px | 500 | 1.35 | 0.008em | Running text. |
| `label-md` | `type-label-md` | Red Hat Display | 15px → 19px | 600 | 1.1 | 0 | Buttons and navigation. |
| `label-sm` | `type-label-sm` | Red Hat Display | 14px → 15px | 600 | 1.25 | 0 | Captions and units beside a number. |

## Layout

- Spacing steps of 4px: `xs` 4px, `sm` 8px, `md` 16px, `lg` 24px, `xl` 40px, `2xl` 64px (Tailwind's own scale, `p-1` = 4px, covers these).
- Side gutter `px-gutter`: 20px on a phone to 44px at 1440px. Section rhythm `py-section`: 64px to 120px.
- Content width `max-w-content` (1200px), centred with `mx-auto`.

## Shapes

| Token | Value | Tailwind | Use |
| --- | --- | --- | --- |
| `sm` | 8px | `rounded-sm` | Small marks, tags, thumbnails. |
| `control` | 999px | `rounded-control` | Buttons, inputs, chips. |
| `surface` | 64px | `rounded-surface` | Cards, panels, dialogs. |
| `full` | 9999px | `rounded-full` | Avatars, dots, round icon buttons. |

## Motion

| Token | Duration | Easing | Tailwind | Use |
| --- | --- | --- | --- | --- |
| `state-change` | 350ms | `cubic-bezier(.16,1,.3,1)` | `duration-(--duration-state-change) ease-state-change` | Hover, press and focus feedback: the arrow in a button moves 7px. |
| `surface-enter` | 500ms | `cubic-bezier(.65,0,.35,1)` | `duration-(--duration-surface-enter) ease-surface-enter` | Something pushed into place from the left, in one straight line. |
| `entrance` | 1300ms | `cubic-bezier(.65,0,.35,1)` | `duration-(--duration-entrance) ease-entrance` | A capsule drawn once round the word that matters. |

`animate-entrance` lifts a block into place once, with the `entrance` timing. Use it as `motion-safe:animate-entrance`, animate only `transform` and `opacity`, and never loop. Under `prefers-reduced-motion: reduce` nothing moves: the theme turns `animate-entrance` off and the landing page is complete and still.

## Components

The front matter's `components` entries are the contract. The starter's `components/ui/button.tsx` (`.jsx` in JavaScript) in Next.js, `src/components/ui/button.tsx` (`.jsx` in JavaScript) in Vite, `src/components/ui/Button.vue` in Vue, `src/components/ui/Button.astro` in Astro, `src/app/components/ui/button.ts` in Angular already follows it: `bg-primary text-primary-foreground rounded-control`, with `variant="outline"` and `variant="ghost"` for quieter actions.

- **Primary button:** `bg-primary text-primary-foreground type-label-md rounded-control h-11 px-5`, hover `bg-primary/90`, focus `ring-2 ring-ring ring-offset-2`. One per section.
- **Secondary button:** `bg-secondary text-secondary-foreground`, same size and shape.
- **Outline button and inputs:** `bg-background text-foreground border border-border rounded-control h-11`.
- **Card:** `bg-card text-card-foreground rounded-surface p-6`; separate cards with space or a `border-border` hairline before reaching for a shadow.
- **Section:** `bg-background` by default, `bg-muted` to set one apart; inside, `max-w-content mx-auto px-gutter py-section`.
- **Caption and metadata:** `type-label-sm text-muted-foreground`.

## Building the rest of the site

- Keep the landing page as the home page. Its props (below) cover the brand, the main action and the media folder; its other texts are plain HTML in the core's `render` function.
- Section headings use `type-headline-lg`, sub-headings `type-headline-md`, running text `type-body-md` at most 68 characters wide (`max-w-prose`).
- Use only the colour tokens. `primary` is for actions and the one highlight per screen, never for large backgrounds.
- Stack sections with `py-section`; alternate `bg-background` and `bg-muted` rather than adding borders between them.
- New components reuse `rounded-control` for anything clickable and `rounded-surface` for anything that contains content.
- Every interactive element has a visible focus state (`focus-visible:ring-2 ring-ring`) and a hit area of at least 44px.
- A measurement is a full capsule: its title and one line at the top, one instrument in the middle, one large number at the bottom left.
- The arrow always means onward. It points right on a wide screen and down on a phone.

## Customising the landing page

Pass these props where the page renders it (`app/page.tsx` in Next.js, `src/App.tsx` in Vite, `src/App.vue` in Vue, `src/pages/index.astro` in Astro, `src/app/app.ts` in Angular).

| Prop | Type | Default | What it changes |
| --- | --- | --- | --- |
| `brand` | `string` | `"OQO"` | The brand name: the two wordmarks, the footer and the small print. OQO has its own drawn letters; any other name is set in the page's typeface. |
| `cta` | `string` | `"Start with"` | The label of the main button; the chosen plan's name follows it. |
| `href` | `string` | `"#contact"` | Where the main button leads. |
| `media` | `string` | `"/templates-media/oqo"` | Folder of the film and pictures (the files in media.lock.json). |
| `onAction` | `(plan: string) => void` | — | Called with the chosen plan when the main button is pressed, before the link is followed. |

Headlines, sections, prices and other texts are written in `render` in `oqo-core.ts` (`.js` in JavaScript); keep line breaks and lengths close to the original so the composition holds. The prices, people and numbers in it are placeholders: replace them before you publish.

**Media.** `media.lock.json` lists the film and pictures with their checksums, and `node scripts/fetch-media.mjs` (which `dev` and `build` run first) downloads them into `public/templates-media/oqo/`. They are ignored by Git; the stills the page needs without them are committed. To use your own pictures, put a folder with the same file names under `public/` and pass it as `media`. Fonts live in `public/fonts/`. `NOTICE` says where both come from.

## Do's and Don'ts

- Do keep body text and its background at WCAG AA contrast (4.5:1); the token pairs in the front matter meet it.
- Do build new pages from the tokens and the `type-*` classes so they match the first screen.
- Don't load fonts from a third-party CDN; add new families to `public/fonts/` with their licence.
- Don't introduce new colours, radii or easings without adding them to the tokens here and in the theme.
- Don't round a corner halfway: a shape is a full capsule or a large panel.
- Don't put body text on the teal cells; keep it on a flat ground.

## Page reference

How the OQO landing page is built, section by section.

### The story, by scroll

1. **Hero.** The first screen holds still while the visitor scrolls. A film of the cells (57 frames) moves closer; the picture melts into a blurred glow of itself, and a window onto the sharp cells is born round at the arrow's tail and stretched into a capsule as the arrow travels left. Then the name, the quotation and the small capitals arrive, on the composition the page ends on.
2. **About.** One full-colour panel in deep teal, one sentence, and one phrase with a capsule drawn round it. It holds still long enough to be read.
3. **The crossing.** The hero's arrow returns as tall as the screen. Its tip touches the panel and pushes it off the page, and Features comes in behind it. This is the page's one big transition; nothing else crosses the screen.
4. **Features.** Four capsules lit from inside, over the hero's glow, in the order the work is done: Scan, Match, Dose, Follow. Each has one instrument (a beam that finds three cells, a row of samples, a slide, a gauge) and one number that counts up once.
5. **Pricing.** Three glass capsules, each marked with how full the plan makes it. The chosen one fills with cells to the top. It is a real radio group: arrow keys move between the plans, and the main button names the chosen one.
6. **Footer.** One line.

### Measures

- The hero is drawn on a board of 1600 by 1000 units. One unit is 1/1600 of the page's width, or 1/1000 of the screen's height where that is smaller; on a wider screen the capsule simply grows longer.
- Under 700px it is recomposed upright, one unit being 1/400 of the width: name above, a standing capsule, then the arrow, which points down and travels down.
- Navigation sits at the top, with a capsule drawn round the section in view. On a phone it moves to the bottom and arrives after the hero.
- On an upright tablet the hero does not hold still: it shows the finished board, and the first press of the arrow plays the film in place.

### The name

OQO has its own drawn letters, large in the hero and small in the header. Any other `brand` is set in Red Hat Display, bold, as large as the same space allows; short names look best.

### Without motion, script or film

With reduced motion, or without JavaScript, nothing is pinned or hidden: the page is a complete still document. Without the film (offline, or data saving) scrolling still works: the arrow travels, and the stills of the loose cells and of the capsule take the film's place.
