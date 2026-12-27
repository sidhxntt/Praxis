---
version: "alpha"
name: "Gem Scan Pro"
description: "A palm-sized gemstone scanner: a ring of green light grows out of it as you scroll, stones rise into the ring, and a band of the same glass scans the page into its read-out."
colors:
  background: "#f0f8e8"
  foreground: "#14271a"
  primary: "#14271a"
  primary-foreground: "#ffffff"
  secondary: "#c6d9b9"
  secondary-foreground: "#14271a"
  muted: "#e2edd9"
  muted-foreground: "#2b4431"
  card: "#ffffff"
  card-foreground: "#14271a"
  border: "#c3d2bd"
  ring: "#2b4431"
typography:
  display:
    fontFamily: "Archivo"
    fontSize: "86px"
    fontWeight: 800
    lineHeight: 0.94
    letterSpacing: "-0.035em"
  headline-lg:
    fontFamily: "Archivo"
    fontSize: "66px"
    fontWeight: 800
    lineHeight: 0.94
    letterSpacing: "-0.035em"
  headline-md:
    fontFamily: "Archivo"
    fontSize: "26px"
    fontWeight: 800
    lineHeight: 1
    letterSpacing: "-0.035em"
  body-lg:
    fontFamily: "Archivo"
    fontSize: "19px"
    fontWeight: 500
    lineHeight: 1.42
  body-md:
    fontFamily: "Archivo"
    fontSize: "17px"
    fontWeight: 500
    lineHeight: 1.42
  label-md:
    fontFamily: "Archivo"
    fontSize: "18px"
    fontWeight: 800
    lineHeight: 1.1
    letterSpacing: "-0.03em"
  label-sm:
    fontFamily: "Archivo"
    fontSize: "16px"
    fontWeight: 700
    lineHeight: 1.3
    letterSpacing: "-0.02em"
  phone:
    display:
      fontFamily: "Archivo"
      fontSize: "36px"
      fontWeight: 800
      lineHeight: 0.94
      letterSpacing: "-0.035em"
    headline-lg:
      fontFamily: "Archivo"
      fontSize: "30px"
      fontWeight: 800
      lineHeight: 0.94
      letterSpacing: "-0.035em"
    headline-md:
      fontFamily: "Archivo"
      fontSize: "22px"
      fontWeight: 800
      lineHeight: 1
      letterSpacing: "-0.035em"
    body-lg:
      fontFamily: "Archivo"
      fontSize: "17px"
      fontWeight: 500
      lineHeight: 1.42
    label-md:
      fontFamily: "Archivo"
      fontSize: "15px"
      fontWeight: 800
      lineHeight: 1.1
      letterSpacing: "-0.03em"
    label-sm:
      fontFamily: "Archivo"
      fontSize: "14px"
      fontWeight: 700
      lineHeight: 1.3
      letterSpacing: "-0.02em"
rounded:
  sm: "4px"
  control: "0px"
  surface: "40px"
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
    timingFunction: "cubic-bezier(.16,1,.3,1)"
  surface-enter:
    duration: "900ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(.16,1,.3,1)"
  entrance:
    duration: "1050ms"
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

# Gem Scan Pro · landing page for a precision instrument

> The design system of the Gem Scan Pro landing page, carried to every page of the site. The YAML front matter is the normative token set in the open DESIGN.md format (`version: alpha`); `app/theme.css` or `src/theme.css` or `src/styles/theme.css` holds the same tokens as CSS variables and a Tailwind v4 theme, imported by `app/globals.css` or `src/index.css` or `src/styles/global.css` or `src/styles.css`. Change a token in both places.

## Overview

A palm-sized scanner that reads a gemstone, on a ground of sage running into teal. The scanner is the one thing on the first screen; everything after it is what the scanner sees. Few words, set wide, heavy and in lower case, and lime light wherever something has been read.

The home page is one component: `components/Scan.tsx` in Next.js, `src/components/Scan.tsx` in Vite, `src/components/Scan.vue` in Vue, `src/components/Scan.astro` in Astro, `src/app/components/scan.ts` in Angular (`.jsx` in JavaScript; each a thin wrapper around `scan-core.ts` beside it, `.js` in JavaScript, which holds the markup, the CSS and the film, with `template-kit` for starting and stopping it). Every other page is built from the tokens below, so the second page reads as the same site: exact, bright and a little electric. Sage and pale green grounds, near-black green ink, one wide heavy grotesque set in lower case, square dark buttons, rounded machine-like panels, and lime for what the scanner has read.

## Colors

Two more colours belong to the landing page: night `#0f1511`, the ground of its read-out and footer, and lime `#b7dc4a`, which marks a reading on that dark ground. Neither is a token, and lime never carries text on a light one.

| Token | Value | CSS variable | Tailwind | Use |
| --- | --- | --- | --- | --- |
| `background` | `#f0f8e8` | `--background` | `bg-background` | The palest sage, the lit side of the landing page's gradient, for every page. |
| `foreground` | `#14271a` | `--foreground` | `text-foreground` | Body text and headings on the background. |
| `primary` | `#14271a` | `--primary` | `bg-primary` | Ink: primary buttons, the selected state, headings that must be seen first. |
| `primary-foreground` | `#ffffff` | `--primary-foreground` | `text-primary-foreground` | Text and icons on primary. |
| `secondary` | `#c6d9b9` | `--secondary` | `bg-secondary` | Sage: secondary buttons and chips. |
| `secondary-foreground` | `#14271a` | `--secondary-foreground` | `text-secondary-foreground` | Text and icons on secondary. |
| `muted` | `#e2edd9` | `--muted` | `bg-muted` | Alternate section background, quiet panels and inputs. |
| `muted-foreground` | `#2b4431` | `--muted-foreground` | `text-muted-foreground` | Captions, metadata and secondary text on the background. |
| `card` | `#ffffff` | `--card` | `bg-card` | Raised surfaces: cards, popovers, dialogs. |
| `card-foreground` | `#14271a` | `--card-foreground` | `text-card-foreground` | Text on card. |
| `border` | `#c3d2bd` | `--border` | `border-border` | Mist: hairlines and card edges. |
| `ring` | `#2b4431` | `--ring` | `ring-ring` | Keyboard focus ring. |

## Typography

- **Display** (`font-display`): Archivo, self-hosted in `public/fonts/archivo/` (OFL-1.1). Fallback: `ui-sans-serif, system-ui, sans-serif`.
- **Body** (`font-sans`): Archivo, self-hosted in `public/fonts/archivo/` (OFL-1.1). Fallback: `ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`.
- **Mono** (`font-mono`): the system monospace, `ui-monospace, SFMono-Regular, Menlo, monospace`. Nothing to download.

Each level is a utility class (`type-<level>`) that sets family, size, line height, tracking and weight together; `text-<level>` sets the size alone. Sizes are fluid between the phone value (390px wide) and the desktop value (1440px).

| Level | Class | Family | Size (phone → desktop) | Weight | Line height | Tracking | Use |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `display` | `type-display` | Archivo | 36px → 86px | 800 | 0.94 | -0.035em | Page titles, one lower-case statement. |
| `headline-lg` | `type-headline-lg` | Archivo | 30px → 66px | 800 | 0.94 | -0.035em | Section headings and readings. |
| `headline-md` | `type-headline-md` | Archivo | 22px → 26px | 800 | 1 | -0.035em | Card and plan titles. |
| `body-lg` | `type-body-lg` | Archivo | 17px → 19px | 500 | 1.42 | 0 | Lead paragraph. |
| `body-md` | `type-body-md` | Archivo | 17px | 500 | 1.42 | 0 | Running text. |
| `label-md` | `type-label-md` | Archivo | 15px → 18px | 800 | 1.1 | -0.03em | Buttons and navigation. |
| `label-sm` | `type-label-sm` | Archivo | 14px → 16px | 700 | 1.3 | -0.02em | Captions, and the name above a reading. |

## Layout

- Spacing steps of 4px: `xs` 4px, `sm` 8px, `md` 16px, `lg` 24px, `xl` 40px, `2xl` 64px (Tailwind's own scale, `p-1` = 4px, covers these).
- Side gutter `px-gutter`: 20px on a phone to 44px at 1440px. Section rhythm `py-section`: 64px to 120px.
- Content width `max-w-content` (1200px), centred with `mx-auto`.

## Shapes

| Token | Value | Tailwind | Use |
| --- | --- | --- | --- |
| `sm` | 4px | `rounded-sm` | Small marks, tags, thumbnails. |
| `control` | 0px | `rounded-control` | Buttons, inputs, chips. |
| `surface` | 40px | `rounded-surface` | Cards, panels, dialogs. |
| `full` | 9999px | `rounded-full` | Avatars, dots, round icon buttons. |

## Motion

| Token | Duration | Easing | Tailwind | Use |
| --- | --- | --- | --- | --- |
| `state-change` | 200ms | `cubic-bezier(.16,1,.3,1)` | `duration-(--duration-state-change) ease-state-change` | Hover, press and focus feedback on controls. |
| `surface-enter` | 900ms | `cubic-bezier(.16,1,.3,1)` | `duration-(--duration-surface-enter) ease-surface-enter` | Headings, facts and panels rising into place, 60ms apart. |
| `entrance` | 1050ms | `cubic-bezier(.65,0,.35,1)` | `duration-(--duration-entrance) ease-entrance` | The hero's letters turning over like cards, once. |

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
- A reading is `type-headline-lg` with its name above it in `type-label-sm`, over a hairline whose first quarter is thicker.
- The hexagon of a cut stone marks a choice: hollow when it is open, filled when it is taken.

## Customising the landing page

Pass these props where the page renders it (`app/page.tsx` in Next.js, `src/App.tsx` in Vite, `src/App.vue` in Vue, `src/pages/index.astro` in Astro, `src/app/app.ts` in Angular).

| Prop | Type | Default | What it changes |
| --- | --- | --- | --- |
| `brand` | `string` | `"gem scan pro"` | The brand name, in the bar and the footer. The default is drawn as the logo; any other name is set in its place. |
| `cta` | `string` | `"shop"` | The label of the main button; the chosen kit's name follows it. |
| `href` | `string` | `"#contact"` | Where the main button leads. |
| `media` | `string` | `"/templates-media/scan"` | Folder of the film and pictures (the files in media.lock.json). |
| `onAction` | `(kit: string) => void` | — | Called with the chosen kit when the main button is pressed, before the link is followed. |

Headlines, sections, prices and other texts are written in `render` in `scan-core.ts` (`.js` in JavaScript); keep line breaks and lengths close to the original so the composition holds. The prices, people and numbers in it are placeholders: replace them before you publish.

**Media.** `media.lock.json` lists the film and pictures with their checksums, and `node scripts/fetch-media.mjs` (which `dev` and `build` run first) downloads them into `public/templates-media/scan/`. They are ignored by Git; the stills the page needs without them are committed. To use your own pictures, put a folder with the same file names under `public/` and pass it as `media`. Fonts live in `public/fonts/`. `NOTICE` says where both come from.

## Do's and Don'ts

- Do keep body text and its background at WCAG AA contrast (4.5:1); the token pairs in the front matter meet it.
- Do build new pages from the tokens and the `type-*` classes so they match the first screen.
- Don't load fonts from a third-party CDN; add new families to `public/fonts/` with their licence.
- Don't introduce new colours, radii or easings without adding them to the tokens here and in the theme.
- Don't set headings in capitals or in a narrow width; the wide lower case is the voice.

## Page reference

How the Gem Scan Pro landing page is built, section by section.

### The story, by scroll

1. **Hero.** On arrival the headline's letters turn over like cards, once. The first screen then holds still while the visitor scrolls: a film of 58 frames grows a ring of green plasma out of the scanner, and cut stones rise into it. The headline is wider than the screen on purpose. It rests with "Precision" in view and travels left with the scroll, so every word is read.
2. **About.** The scanner lies on its side with four parts named by thin wires: ring, lens, sensor, dock. One part is explained at a time; each hexagon is a button. On a phone the scanner stands up and the parts are a row to swipe, which moves the mark on the device.
3. **The crossing.** A band of the hero's plasma glass travels down the pinned page. Inside the band the page is magnified; above it the page is left as the scanner saw it, in contour lines on near-black. That X-ray then gives way to the read-out. This is the page's one big transition.
4. **Features.** The scanner's own screen beside three facts: authenticity, weight, quality. A log fills line by line, and each fact is written when its line arrives. One button scans the next stone; three stones take turns.
5. **Pricing.** One lit stone, or tray of stones, for the chosen kit, its price as the largest type on the page, and three kits with a lamp inside each card. It is a real radio group: arrow keys move between the kits, and the main button names the chosen one.
6. **Footer.** One line.

### Measures

- The hero is drawn on a board of 1600 by 1000 units, and one unit is 1/1600 of the page's width. Under 700px it is recomposed for portrait and the headline moves one word at a time.
- The navigation starts as the board's column of links and lies down into one row once the hero has passed. The logo's thick underline marks the section in view. The bar turns dark at the moment the band goes under it. On a phone it is a bar at the bottom that arrives after the hero.
- With a mouse, the scanner leans at most 9 units towards the pointer, and the lamp in each kit leans with it.
- The crossing's two copies of About are hidden from assistive technology, cannot take the focus and carry no ids.

### Without motion, script or film

With reduced motion, or without JavaScript, nothing is pinned or hidden: the page is a complete still document, its headline set on two lines and its scan log filled in. Without the film (offline, or data saving) scrolling still works: the scanner's first and last stills take its place, and the crossing shows the scanner itself in inverted light instead of the X-ray drawing.
