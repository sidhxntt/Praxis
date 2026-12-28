---
version: "alpha"
name: "Fly Duck"
description: "A creative studio with a sense of humour: a rubber duck takes a slide into a storm of pink confetti as you scroll, and the confetti tiles over the page and turns it black."
colors:
  background: "#000000"
  foreground: "#ffffff"
  primary: "#e37da6"
  primary-foreground: "#121212"
  secondary: "#2a2a2a"
  secondary-foreground: "#ffffff"
  muted: "#1c1c1c"
  muted-foreground: "#cfcfcf"
  card: "#141414"
  card-foreground: "#ffffff"
  border: "#3a3a3a"
  ring: "#ffffff"
typography:
  display:
    fontFamily: "Archivo"
    fontSize: "165px"
    fontWeight: 900
    lineHeight: 0.9
    letterSpacing: "-0.035em"
  headline-lg:
    fontFamily: "Archivo"
    fontSize: "104px"
    fontWeight: 900
    lineHeight: 0.9
    letterSpacing: "-0.035em"
  headline-md:
    fontFamily: "Raleway"
    fontSize: "58px"
    fontWeight: 600
    lineHeight: 1
    letterSpacing: "-0.035em"
  body-lg:
    fontFamily: "Raleway"
    fontSize: "25px"
    fontWeight: 600
    lineHeight: 1.28
    letterSpacing: "-0.02em"
  body-md:
    fontFamily: "Raleway"
    fontSize: "20px"
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: "-0.02em"
  label-md:
    fontFamily: "Raleway"
    fontSize: "20px"
    fontWeight: 500
    lineHeight: 1
    letterSpacing: "-0.02em"
  label-sm:
    fontFamily: "Raleway"
    fontSize: "17px"
    fontWeight: 500
    lineHeight: 1.3
    letterSpacing: "-0.02em"
  phone:
    display:
      fontFamily: "Archivo"
      fontSize: "44px"
      fontWeight: 900
      lineHeight: 0.9
      letterSpacing: "-0.035em"
    headline-lg:
      fontFamily: "Archivo"
      fontSize: "42px"
      fontWeight: 900
      lineHeight: 0.9
      letterSpacing: "-0.035em"
    headline-md:
      fontFamily: "Raleway"
      fontSize: "26px"
      fontWeight: 600
      lineHeight: 1
      letterSpacing: "-0.035em"
    body-lg:
      fontFamily: "Raleway"
      fontSize: "17px"
      fontWeight: 600
      lineHeight: 1.28
      letterSpacing: "-0.02em"
    body-md:
      fontFamily: "Raleway"
      fontSize: "15px"
      fontWeight: 500
      lineHeight: 1.4
      letterSpacing: "-0.02em"
    label-md:
      fontFamily: "Raleway"
      fontSize: "16px"
      fontWeight: 500
      lineHeight: 1
      letterSpacing: "-0.02em"
    label-sm:
      fontFamily: "Raleway"
      fontSize: "14px"
      fontWeight: 500
      lineHeight: 1.3
      letterSpacing: "-0.02em"
rounded:
  sm: "0px"
  control: "0px"
  surface: "0px"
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
    duration: "400ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(.16,1,.3,1)"
  surface-enter:
    duration: "700ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(.16,1,.3,1)"
  entrance:
    duration: "620ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(.16,1,.3,1)"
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

# Fly Duck · landing page for a creative studio

> The design system of the Fly Duck landing page, carried to every page of the site. The YAML front matter is the normative token set in the open DESIGN.md format (`version: alpha`); `app/theme.css` or `src/theme.css` or `src/styles/theme.css` holds the same tokens as CSS variables and a Tailwind v4 theme, imported by `app/globals.css` or `src/index.css` or `src/styles/global.css` or `src/styles.css`. Change a token in both places.

## Overview

A rubber duck sits at the top of a long pink slide. The visitor pushes him, and he goes down it, up into the air and into a storm of confetti, while the studio's name tumbles into place around him. The page is loud and dry: black, one pink, very wide capitals, and jokes told with a straight face.

The home page is one component: `components/Duck.tsx` in Next.js, `src/components/Duck.tsx` in Vite, `src/components/Duck.vue` in Vue, `src/components/Duck.astro` in Astro, `src/app/components/duck.ts` in Angular (`.jsx` in JavaScript; each a thin wrapper around `duck-core.ts` beside it, `.js` in JavaScript, which holds the markup, the CSS and the film, with `template-kit` for starting and stopping it). Every other page is built from the tokens below, so the second page reads as the same site: loud, dry and very pink. A black page with square corners, one candy pink for the thing to press, extra-wide black capitals for the few words that shout, and Raleway for everything said in a normal voice.

## Colors

Three more colours belong to the landing page: hot `#e3308f`, the top panel of the price pile, pale `#f8c4de`, the panel under it, and blush `#ffeef7`, the ground they lie on. None is a token, so none spreads.

| Token | Value | CSS variable | Tailwind | Use |
| --- | --- | --- | --- | --- |
| `background` | `#000000` | `--background` | `bg-background` | Black, the ground of the hero and the list, for every page. |
| `foreground` | `#ffffff` | `--foreground` | `text-foreground` | Body text and headings on the background. |
| `primary` | `#e37da6` | `--primary` | `bg-primary` | Duck pink: primary buttons and the chosen row, always with ink text. |
| `primary-foreground` | `#121212` | `--primary-foreground` | `text-primary-foreground` | Text and icons on primary. |
| `secondary` | `#2a2a2a` | `--secondary` | `bg-secondary` | The menu's grey block: secondary buttons and chips. |
| `secondary-foreground` | `#ffffff` | `--secondary-foreground` | `text-secondary-foreground` | Text and icons on secondary. |
| `muted` | `#1c1c1c` | `--muted` | `bg-muted` | Alternate section background, quiet panels and inputs. |
| `muted-foreground` | `#cfcfcf` | `--muted-foreground` | `text-muted-foreground` | Captions, metadata and secondary text on the background. |
| `card` | `#141414` | `--card` | `bg-card` | Raised surfaces: cards, popovers, dialogs. |
| `card-foreground` | `#ffffff` | `--card-foreground` | `text-card-foreground` | Text on card. |
| `border` | `#3a3a3a` | `--border` | `border-border` | Hairlines between the rows of a list. |
| `ring` | `#ffffff` | `--ring` | `ring-ring` | Keyboard focus ring. |

## Typography

- **Display** (`font-display`): Archivo, self-hosted in `public/fonts/archivo/` (OFL-1.1). Fallback: `"Arial Black", ui-sans-serif, system-ui, sans-serif`.
- **Body** (`font-sans`): Raleway, self-hosted in `public/fonts/raleway/` (OFL-1.1). Fallback: `ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`.
- **Mono** (`font-mono`): the system monospace, `ui-monospace, SFMono-Regular, Menlo, monospace`. Nothing to download.

Each level is a utility class (`type-<level>`) that sets family, size, line height, tracking and weight together; `text-<level>` sets the size alone. Sizes are fluid between the phone value (390px wide) and the desktop value (1440px).

| Level | Class | Family | Size (phone → desktop) | Weight | Line height | Tracking | Use |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `display` | `type-display` | Archivo | 44px → 165px | 900 | 0.9 | -0.035em | Page titles in capitals, three or four words. |
| `headline-lg` | `type-headline-lg` | Archivo | 42px → 104px | 900 | 0.9 | -0.035em | Section headings in capitals, and prices. |
| `headline-md` | `type-headline-md` | Raleway | 26px → 58px | 600 | 1 | -0.035em | The names in a list, and a plan's one sentence. |
| `body-lg` | `type-body-lg` | Raleway | 17px → 25px | 600 | 1.28 | -0.02em | Lead paragraph. |
| `body-md` | `type-body-md` | Raleway | 15px → 20px | 500 | 1.4 | -0.02em | Running text. |
| `label-md` | `type-label-md` | Raleway | 16px → 20px | 500 | 1 | -0.02em | Buttons and navigation. |
| `label-sm` | `type-label-sm` | Raleway | 14px → 17px | 500 | 1.3 | -0.02em | Captions and times at the end of a row. |

## Layout

- Spacing steps of 4px: `xs` 4px, `sm` 8px, `md` 16px, `lg` 24px, `xl` 40px, `2xl` 64px (Tailwind's own scale, `p-1` = 4px, covers these).
- Side gutter `px-gutter`: 20px on a phone to 44px at 1440px. Section rhythm `py-section`: 64px to 120px.
- Content width `max-w-content` (1200px), centred with `mx-auto`.

## Shapes

| Token | Value | Tailwind | Use |
| --- | --- | --- | --- |
| `sm` | 0px | `rounded-sm` | Small marks, tags, thumbnails. |
| `control` | 0px | `rounded-control` | Buttons, inputs, chips. |
| `surface` | 0px | `rounded-surface` | Cards, panels, dialogs. |
| `full` | 9999px | `rounded-full` | Avatars, dots, round icon buttons. |

## Motion

| Token | Duration | Easing | Tailwind | Use |
| --- | --- | --- | --- | --- |
| `state-change` | 400ms | `cubic-bezier(.16,1,.3,1)` | `duration-(--duration-state-change) ease-state-change` | A row filling with pink from its middle; hover and press feedback. |
| `surface-enter` | 700ms | `cubic-bezier(.16,1,.3,1)` | `duration-(--duration-surface-enter) ease-surface-enter` | Rows and panels rising into place, 55ms apart. |
| `entrance` | 620ms | `cubic-bezier(.16,1,.3,1)` | `duration-(--duration-entrance) ease-entrance` | A picture dropped onto the page: it lands, squashes a little and settles. |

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
- Set the display face at its full width (`font-stretch: 125%`) and in capitals; never use it for more than five words.
- Numbers in Raleway use lining, tabular figures (`font-variant-numeric: lining-nums tabular-nums`).
- Buttons, rows and panels are square blocks of flat colour; a choice is shown by filling the block with `primary`.

## Customising the landing page

Pass these props where the page renders it (`app/page.tsx` in Next.js, `src/App.tsx` in Vite, `src/App.vue` in Vue, `src/pages/index.astro` in Astro, `src/app/app.ts` in Angular).

| Prop | Type | Default | What it changes |
| --- | --- | --- | --- |
| `brand` | `string` | `"Fly Duck"` | The brand name where it is text: the page's title, the logo's label and the footer. The big FLY and DUCK are drawings in render(). |
| `cta` | `string` | `"Let’s talk"` | The label of the main button; the chosen plan's name follows it. |
| `href` | `string` | `"#contact"` | Where the main button leads. |
| `media` | `string` | `"/templates-media/duck"` | Folder of the film and pictures (the files in media.lock.json). |
| `onAction` | `(plan: string) => void` | — | Called with the chosen plan when the main button is pressed, before the link is followed. |

Headlines, sections, prices and other texts are written in `render` in `duck-core.ts` (`.js` in JavaScript); keep line breaks and lengths close to the original so the composition holds. The prices, people and numbers in it are placeholders: replace them before you publish.

**Media.** `media.lock.json` lists the film and pictures with their checksums, and `node scripts/fetch-media.mjs` (which `dev` and `build` run first) downloads them into `public/templates-media/duck/`. They are ignored by Git; the stills the page needs without them are committed. To use your own pictures, put a folder with the same file names under `public/` and pass it as `media`. Fonts live in `public/fonts/`. `NOTICE` says where both come from.

## Do's and Don'ts

- Do keep body text and its background at WCAG AA contrast (4.5:1); the token pairs in the front matter meet it.
- Do build new pages from the tokens and the `type-*` classes so they match the first screen.
- Don't load fonts from a third-party CDN; add new families to `public/fonts/` with their licence.
- Don't introduce new colours, radii or easings without adding them to the tokens here and in the theme.
- Don't put white text on `primary`; pink always carries ink.
- Don't round a corner; ovals are for confetti and for the mark behind the current section.

## Page reference

How the Fly Duck landing page is built, section by section.

### The story, by scroll

1. **Hero.** The first screen holds still while the visitor scrolls. A film plays in a window that fills the screen, then closes to its place on the artboard under the letters. The frames are not evenly spaced: every one is kept where the duck is fast, one in four where he hovers, and the manifest's `at` list says which moment each file shows. FLY and DUCK are thrown in letter by letter, pink in the air and white when they land.
2. **About.** A short manifesto on the scene's own pink wall, and one word too big for the page. It holds still long enough to be read.
3. **The crossing.** About 150 ovals of confetti fall onto the page like tiles, starting at the top right, until none of it shows. They turn over from pink to black in a wave, then turn edge-on and are gone. This is the page's one big transition.
4. **Features.** A list of six tricks under the word TRICKS. The chosen row fills with pink, and its picture is dropped onto its own letter. Mouse, tap and keyboard all choose.
5. **Pricing.** Three panels in one pile. Choosing a plan brings its panel to the top, draws a ring round the price and sends its ducks up from below the edge. It is a real radio group: arrow keys move between the plans, and the main button names the chosen one.
6. **Footer.** One line.

### Measures

- The hero is drawn on a board of 1600 by 1000 units, and one unit is 1/1600 of the page's width. Under 700px it is recomposed for portrait: FLY, the duck, then DUCK from edge to edge.
- The header is a logo, a pink button and a grey block with the three links. When the duck has landed, the block folds up to the one word Menu and opens again on hover, focus or tap. On a phone the links move to the bottom and arrive after the hero.
- When the film stops on a dense screen, it eases onto its nearest real frame, and that one frame is loaded at full size (`film-hd/`). Without those files the film's own frame stays.
- FLY, DUCK, QUACK, TRICKS and the plans' names are drawings, not text. For another name, replace the outlines in `render()`; the `brand` prop changes the text a screen reader and a search engine see.

### Without motion, script or film

With reduced motion, or without JavaScript, nothing is pinned or hidden: the page is a complete still document with the duck in the air. Without the film (offline, or data saving) scrolling still works, and the two stills of the duck take its place.
