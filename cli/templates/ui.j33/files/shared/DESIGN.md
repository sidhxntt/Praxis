---
version: "alpha"
name: "J33"
description: "A design studio: glossy red rings fall in below a hard horizon as you scroll, and the line climbs until red has taken the page."
colors:
  background: "#ffffff"
  foreground: "#7d0000"
  primary: "#940000"
  primary-foreground: "#ffffff"
  secondary: "#f7e6e6"
  secondary-foreground: "#7d0000"
  muted: "#fbf3f3"
  muted-foreground: "#8a2b2b"
  card: "#ffffff"
  card-foreground: "#7d0000"
  border: "#940000"
  ring: "#940000"
typography:
  display:
    fontFamily: "Space Grotesk"
    fontSize: "92px"
    fontWeight: 600
    lineHeight: 1
    letterSpacing: "-0.045em"
  headline-lg:
    fontFamily: "Space Grotesk"
    fontSize: "64px"
    fontWeight: 600
    lineHeight: 0.95
    letterSpacing: "-0.03em"
  headline-md:
    fontFamily: "Space Grotesk"
    fontSize: "48px"
    fontWeight: 600
    lineHeight: 1
    letterSpacing: "-0.035em"
  body-lg:
    fontFamily: "Manrope"
    fontSize: "20px"
    fontWeight: 500
    lineHeight: 1.5
    letterSpacing: "-0.01em"
  body-md:
    fontFamily: "Manrope"
    fontSize: "16px"
    fontWeight: 500
    lineHeight: 1.45
    letterSpacing: "-0.01em"
  label-md:
    fontFamily: "Manrope"
    fontSize: "17px"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.01em"
  label-sm:
    fontFamily: "Manrope"
    fontSize: "15px"
    fontWeight: 500
    lineHeight: 1.3
    letterSpacing: "-0.01em"
  phone:
    display:
      fontFamily: "Space Grotesk"
      fontSize: "44px"
      fontWeight: 600
      lineHeight: 1
      letterSpacing: "-0.045em"
    headline-lg:
      fontFamily: "Space Grotesk"
      fontSize: "36px"
      fontWeight: 600
      lineHeight: 0.95
      letterSpacing: "-0.03em"
    headline-md:
      fontFamily: "Space Grotesk"
      fontSize: "28px"
      fontWeight: 600
      lineHeight: 1
      letterSpacing: "-0.035em"
    body-lg:
      fontFamily: "Manrope"
      fontSize: "16px"
      fontWeight: 500
      lineHeight: 1.5
      letterSpacing: "-0.01em"
    label-md:
      fontFamily: "Manrope"
      fontSize: "15px"
      fontWeight: 600
      lineHeight: 1.2
      letterSpacing: "-0.01em"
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
    duration: "200ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(.65,0,.35,1)"
  surface-enter:
    duration: "550ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(.16,1,.3,1)"
  entrance:
    duration: "900ms"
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

# J33 · landing page for a design studio

> The design system of the J33 landing page, carried to every page of the site. The YAML front matter is the normative token set in the open DESIGN.md format (`version: alpha`); `app/theme.css` or `src/theme.css` or `src/styles/theme.css` holds the same tokens as CSS variables and a Tailwind v4 theme, imported by `app/globals.css` or `src/index.css` or `src/styles/global.css` or `src/styles.css`. Change a token in both places.

## Overview

One horizontal line runs through the whole page: white above it, red below. A heap of glossy red rings pours in under the line, and the line climbs until the red has taken the screen. The words that meet it turn inside out exactly at its edge, red above and white below. There is one colour, few words, and they are enormous.

The home page is one component: `components/J33.tsx` in Next.js, `src/components/J33.tsx` in Vite, `src/components/J33.vue` in Vue, `src/components/J33.astro` in Astro, `src/app/components/j33.ts` in Angular (`.jsx` in JavaScript; each a thin wrapper around `j33-core.ts` beside it, `.js` in JavaScript, which holds the markup, the CSS and the film, with `template-kit` for starting and stopping it). Every other page is built from the tokens below, so the second page reads as the same site: flat, loud and exact. One deep red on pure white, split by hard horizontal lines; Space Grotesk set tight for statements, Manrope for reading, square corners, and no shadow, gradient or second colour.

## Colors

One more colour belongs to the landing page: night `#190000`, the ground of its last chapter. It is not a token, so it does not spread.

| Token | Value | CSS variable | Tailwind | Use |
| --- | --- | --- | --- | --- |
| `background` | `#ffffff` | `--background` | `bg-background` | Pure white, everything above the line. |
| `foreground` | `#7d0000` | `--foreground` | `text-foreground` | A slightly darker red for running text; there is no black or grey. |
| `primary` | `#940000` | `--primary` | `bg-primary` | The red: headings, primary buttons, the selected row, whole sections below the line. |
| `primary-foreground` | `#ffffff` | `--primary-foreground` | `text-primary-foreground` | Text and icons on primary. |
| `secondary` | `#f7e6e6` | `--secondary` | `bg-secondary` | The faintest wash of the red: secondary buttons and chips. |
| `secondary-foreground` | `#7d0000` | `--secondary-foreground` | `text-secondary-foreground` | Text and icons on secondary. |
| `muted` | `#fbf3f3` | `--muted` | `bg-muted` | Alternate section background, quiet panels and inputs. |
| `muted-foreground` | `#8a2b2b` | `--muted-foreground` | `text-muted-foreground` | Captions, metadata and secondary text on the background. |
| `card` | `#ffffff` | `--card` | `bg-card` | Raised surfaces: cards, popovers, dialogs. |
| `card-foreground` | `#7d0000` | `--card-foreground` | `text-card-foreground` | Text on card. |
| `border` | `#940000` | `--border` | `border-border` | Full-strength red. Lines are drawn 1.5px and never faded. |
| `ring` | `#940000` | `--ring` | `ring-ring` | Keyboard focus ring. |

## Typography

- **Display** (`font-display`): Space Grotesk, self-hosted in `public/fonts/space-grotesk/` (OFL-1.1). Fallback: `ui-sans-serif, system-ui, sans-serif`.
- **Body** (`font-sans`): Manrope, self-hosted in `public/fonts/manrope/` (OFL-1.1). Fallback: `ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`.
- **Mono** (`font-mono`): the system monospace, `ui-monospace, SFMono-Regular, Menlo, monospace`. Nothing to download.

Each level is a utility class (`type-<level>`) that sets family, size, line height, tracking and weight together; `text-<level>` sets the size alone. Sizes are fluid between the phone value (390px wide) and the desktop value (1440px).

| Level | Class | Family | Size (phone → desktop) | Weight | Line height | Tracking | Use |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `display` | `type-display` | Space Grotesk | 44px → 92px | 600 | 1 | -0.045em | Page titles, one or two words. |
| `headline-lg` | `type-headline-lg` | Space Grotesk | 36px → 64px | 600 | 0.95 | -0.03em | Section headings. |
| `headline-md` | `type-headline-md` | Space Grotesk | 28px → 48px | 600 | 1 | -0.035em | Prices, row and card titles. |
| `body-lg` | `type-body-lg` | Manrope | 16px → 20px | 500 | 1.5 | -0.01em | Lead paragraph. |
| `body-md` | `type-body-md` | Manrope | 16px | 500 | 1.45 | -0.01em | Running text. |
| `label-md` | `type-label-md` | Manrope | 15px → 17px | 600 | 1.2 | -0.01em | Buttons and navigation. |
| `label-sm` | `type-label-sm` | Manrope | 15px | 500 | 1.3 | -0.01em | Captions and units beside a number. |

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
| `state-change` | 200ms | `cubic-bezier(.65,0,.35,1)` | `duration-(--duration-state-change) ease-state-change` | Hover, press and focus feedback on controls. |
| `surface-enter` | 550ms | `cubic-bezier(.16,1,.3,1)` | `duration-(--duration-surface-enter) ease-surface-enter` | A red block sliding to the chosen row, a bar coming down. |
| `entrance` | 900ms | `cubic-bezier(.16,1,.3,1)` | `duration-(--duration-entrance) ease-entrance` | A heading widening into place once, from its left edge. |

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
- Choose with a full-width `primary` block behind the chosen row, its text in `primary-foreground`; never with a tick or a tint.
- Separate rows and sections with a 1.5px `border` line across the whole width.

## Customising the landing page

Pass these props where the page renders it (`app/page.tsx` in Next.js, `src/App.tsx` in Vite, `src/App.vue` in Vue, `src/pages/index.astro` in Astro, `src/app/app.ts` in Angular).

| Prop | Type | Default | What it changes |
| --- | --- | --- | --- |
| `brand` | `string` | `"j33"` | The brand name in texts and labels. The giant letters of the hero and its headline are drawings, in render(). |
| `cta` | `string` | `"Start with a"` | The label of the main button; the chosen plan's name follows it. |
| `href` | `string` | `"#contact"` | Where the main button leads. |
| `media` | `string` | `"/templates-media/j33"` | Folder of the film and pictures (the files in media.lock.json). |
| `onAction` | `(plan: string) => void` | — | Called with the chosen plan when the main button is pressed, before the link is followed. |

Headlines, sections, prices and other texts are written in `render` in `j33-core.ts` (`.js` in JavaScript); keep line breaks and lengths close to the original so the composition holds. The prices, people and numbers in it are placeholders: replace them before you publish.

**Media.** `media.lock.json` lists the film and pictures with their checksums, and `node scripts/fetch-media.mjs` (which `dev` and `build` run first) downloads them into `public/templates-media/j33/`. They are ignored by Git; the stills the page needs without them are committed. To use your own pictures, put a folder with the same file names under `public/` and pass it as `media`. Fonts live in `public/fonts/`. `NOTICE` says where both come from.

## Do's and Don'ts

- Do keep body text and its background at WCAG AA contrast (4.5:1); the token pairs in the front matter meet it.
- Do build new pages from the tokens and the `type-*` classes so they match the first screen.
- Don't load fonts from a third-party CDN; add new families to `public/fonts/` with their licence.
- Don't introduce new colours, radii or easings without adding them to the tokens here and in the theme.
- Don't round corners, cast shadows or fade a line.
- Don't set small text on a picture; give it a flat ground.

## Page reference

How the J33 landing page is built, section by section.

### The story, by scroll

1. **Hero.** The first screen holds still while the visitor scrolls. A film (77 frames, 39 on a phone) drops the rings in below the horizon; the name, "j33", stands across the line and is cut out of the white above it, so the rings show through its upper half. Its lower half is white wherever there is a ring behind it and red wherever there is not, so it can be read at every moment. The film ends on the still picture of the heap.
2. **About.** Two giant words, sliced along their middle, with one ring through them. The halves slide in from both sides and lock.
3. **The crossing.** The line rises from the foot of the screen to the menu bar, with two heaps of rings behind it on springs: they lag when the visitor scrolls fast, overshoot and settle. A white copy of About's words lies exactly on the red one and shows only below the line. This is the page's one big transition.
4. **Features.** Three chapters on three grounds: Marks on red, Pages on white with a hoop that drops around the word, Motion on night, where the same film rolls at the speed of the scroll.
5. **Pricing.** Three full-width rows between lines. A red block slides to the chosen one, turning its letters white at the block's edge, and a ring rolls along with it. It is a real radio group: arrow keys move between the plans, and the main button names the chosen one.
6. **Footer.** One line on red.

### Measures

- The hero is drawn on a board of 1600 by 1000 units, and one unit is 1/1600 of the page's width. The horizon is at 500 units. Under 700px it is recomposed for portrait: the horizon at 45% of the screen and the name across its whole width.
- The menu begins as a small stacked list in the top left corner. After the hero it lines up into a white bar whose lower edge is the horizon at rest. On a phone it moves to the bottom and arrives after the hero.
- With a mouse, the heap leans at most 7 units towards the pointer.
- The giant letters, the headline and the section titles are drawn as outlines in `render()`, each with its text beside it for assistive technology. To use another name, replace those paths and the cut in the white sheet above them.

### Without motion, script or film

With reduced motion, or without JavaScript, nothing is pinned or hidden: the page is a complete still document, with the rings already in place. Without the film (offline, or data saving) scrolling still works, and two stills take its place.
