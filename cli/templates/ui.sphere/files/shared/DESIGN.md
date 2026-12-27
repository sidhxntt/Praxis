---
version: "alpha"
name: "Smart/Sphere"
description: "A private club and forum: a furry teal sphere turns and splits open on a lit brain as you scroll, then a growing circle takes you inside it."
colors:
  background: "#e2e3dc"
  foreground: "#071a19"
  primary: "#005957"
  primary-foreground: "#ffffff"
  secondary: "#bad4ca"
  secondary-foreground: "#071a19"
  muted: "#d5dad2"
  muted-foreground: "#2f514e"
  card: "#eef0ea"
  card-foreground: "#071a19"
  border: "#c0cbc2"
  ring: "#005957"
typography:
  display:
    fontFamily: "Neue Haas Grotesk Display Pro"
    fontSize: "84px"
    fontWeight: 500
    lineHeight: 0.9
    letterSpacing: "-0.045em"
  headline-lg:
    fontFamily: "Neue Haas Grotesk Display Pro"
    fontSize: "52px"
    fontWeight: 500
    lineHeight: 1
    letterSpacing: "-0.035em"
  headline-md:
    fontFamily: "Neue Haas Grotesk Display Pro"
    fontSize: "22px"
    fontWeight: 500
    lineHeight: 1.1
    letterSpacing: "-0.015em"
  body-lg:
    fontFamily: "Neue Haas Grotesk Text Pro"
    fontSize: "24px"
    fontWeight: 500
    lineHeight: 1.35
    letterSpacing: "-0.012em"
  body-md:
    fontFamily: "Neue Haas Grotesk Text Pro"
    fontSize: "18px"
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: "-0.01em"
  label-md:
    fontFamily: "Neue Haas Grotesk Text Pro"
    fontSize: "16px"
    fontWeight: 500
    lineHeight: 1.1
    letterSpacing: "-0.01em"
  label-sm:
    fontFamily: "Neue Haas Grotesk Text Pro"
    fontSize: "15px"
    fontWeight: 500
    lineHeight: 1.3
  phone:
    display:
      fontFamily: "Neue Haas Grotesk Display Pro"
      fontSize: "40px"
      fontWeight: 500
      lineHeight: 0.9
      letterSpacing: "-0.045em"
    headline-lg:
      fontFamily: "Neue Haas Grotesk Display Pro"
      fontSize: "34px"
      fontWeight: 500
      lineHeight: 1
      letterSpacing: "-0.035em"
    headline-md:
      fontFamily: "Neue Haas Grotesk Display Pro"
      fontSize: "20px"
      fontWeight: 500
      lineHeight: 1.1
      letterSpacing: "-0.015em"
    body-lg:
      fontFamily: "Neue Haas Grotesk Text Pro"
      fontSize: "19px"
      fontWeight: 500
      lineHeight: 1.35
      letterSpacing: "-0.012em"
    body-md:
      fontFamily: "Neue Haas Grotesk Text Pro"
      fontSize: "17px"
      fontWeight: 500
      lineHeight: 1.4
      letterSpacing: "-0.01em"
    label-sm:
      fontFamily: "Neue Haas Grotesk Text Pro"
      fontSize: "14px"
      fontWeight: 500
      lineHeight: 1.3
rounded:
  sm: "6px"
  control: "999px"
  surface: "46px"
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
    duration: "300ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(.16,1,.3,1)"
  surface-enter:
    duration: "600ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(.16,1,.3,1)"
  travel:
    duration: "550ms"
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

# Smart/Sphere · landing page for a club and forum

> The design system of the Smart/Sphere landing page, carried to every page of the site. The YAML front matter is the normative token set in the open DESIGN.md format (`version: alpha`); `app/theme.css` or `src/theme.css` or `src/styles/theme.css` holds the same tokens as CSS variables and a Tailwind v4 theme, imported by `app/globals.css` or `src/index.css` or `src/styles/global.css` or `src/styles.css`. Change a token in both places.

## Overview

A furry teal sphere hangs between a deep teal disc and warm paper. It is closed until the visitor opens it: it turns, splits across the middle, and shows a brain between two lights. The page then goes inside. It is slow, large and quiet, with few words and one object.

The home page is one component: `components/Sphere.tsx` in Next.js, `src/components/Sphere.tsx` in Vite, `src/components/Sphere.vue` in Vue, `src/components/Sphere.astro` in Astro, `src/app/components/sphere.ts` in Angular (`.jsx` in JavaScript; each a thin wrapper around `sphere-core.ts` beside it, `.js` in JavaScript, which holds the markup, the CSS and the film, with `template-kit` for starting and stopping it). Every other page is built from the tokens below, so the second page reads as the same site: quiet, confident and a little surreal. Deep teal and mint on warm paper, tight Helvetica at poster sizes, glass pills, and dark cards that seem lit from inside.

## Colors

Two darker grounds belong to the landing page: deep `#003533` under Features and night `#071a19` under Pricing. On them headings are mint or white. Neither is a token, so neither spreads.

| Token | Value | CSS variable | Tailwind | Use |
| --- | --- | --- | --- | --- |
| `background` | `#e2e3dc` | `--background` | `bg-background` | Paper, the ground of the hero and of About, for every page. |
| `foreground` | `#071a19` | `--foreground` | `text-foreground` | Body text and headings on the background. |
| `primary` | `#005957` | `--primary` | `bg-primary` | Teal: primary buttons, the selected state, large words. |
| `primary-foreground` | `#ffffff` | `--primary-foreground` | `text-primary-foreground` | Text and icons on primary. |
| `secondary` | `#bad4ca` | `--secondary` | `bg-secondary` | Mint: secondary buttons, chips and the current item of a navigation pill. |
| `secondary-foreground` | `#071a19` | `--secondary-foreground` | `text-secondary-foreground` | Text and icons on secondary. |
| `muted` | `#d5dad2` | `--muted` | `bg-muted` | Alternate section background, quiet panels and inputs. |
| `muted-foreground` | `#2f514e` | `--muted-foreground` | `text-muted-foreground` | Captions, metadata and secondary text on the background. |
| `card` | `#eef0ea` | `--card` | `bg-card` | Raised surfaces: cards, popovers, dialogs. |
| `card-foreground` | `#071a19` | `--card-foreground` | `text-card-foreground` | Text on card. |
| `border` | `#c0cbc2` | `--border` | `border-border` | Hairlines and card edges. |
| `ring` | `#005957` | `--ring` | `ring-ring` | Keyboard focus ring. |

## Typography

- **Display** (`font-display`): the system UI typeface, `Neue Haas Grotesk Display Pro, Neue Haas Grotesk Display, "Helvetica Neue", Helvetica, Arial, sans-serif`. Nothing to download.
- **Body** (`font-sans`): the system UI typeface, `Neue Haas Grotesk Text Pro, "Helvetica Neue", Helvetica, Arial, sans-serif`. Nothing to download.
- **Mono** (`font-mono`): the system monospace, `ui-monospace, SFMono-Regular, Menlo, monospace`. Nothing to download.

Each level is a utility class (`type-<level>`) that sets family, size, line height, tracking and weight together; `text-<level>` sets the size alone. Sizes are fluid between the phone value (390px wide) and the desktop value (1440px).

| Level | Class | Family | Size (phone → desktop) | Weight | Line height | Tracking | Use |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `display` | `type-display` | Neue Haas Grotesk Display Pro | 40px → 84px | 500 | 0.9 | -0.045em | Page titles and section headings, a few words. |
| `headline-lg` | `type-headline-lg` | Neue Haas Grotesk Display Pro | 34px → 52px | 500 | 1 | -0.035em | Big numbers and the one short answer on a card. |
| `headline-md` | `type-headline-md` | Neue Haas Grotesk Display Pro | 20px → 22px | 500 | 1.1 | -0.015em | Card and plan titles. |
| `body-lg` | `type-body-lg` | Neue Haas Grotesk Text Pro | 19px → 24px | 500 | 1.35 | -0.012em | Lead paragraph, centred, at most 34em wide. |
| `body-md` | `type-body-md` | Neue Haas Grotesk Text Pro | 17px → 18px | 500 | 1.4 | -0.01em | Running text. |
| `label-md` | `type-label-md` | Neue Haas Grotesk Text Pro | 16px | 500 | 1.1 | -0.01em | Buttons and navigation. |
| `label-sm` | `type-label-sm` | Neue Haas Grotesk Text Pro | 14px → 15px | 500 | 1.3 | 0 | Captions and units under a number. |

## Layout

- Spacing steps of 4px: `xs` 4px, `sm` 8px, `md` 16px, `lg` 24px, `xl` 40px, `2xl` 64px (Tailwind's own scale, `p-1` = 4px, covers these).
- Side gutter `px-gutter`: 20px on a phone to 44px at 1440px. Section rhythm `py-section`: 64px to 120px.
- Content width `max-w-content` (1200px), centred with `mx-auto`.

## Shapes

| Token | Value | Tailwind | Use |
| --- | --- | --- | --- |
| `sm` | 6px | `rounded-sm` | Small marks, tags, thumbnails. |
| `control` | 999px | `rounded-control` | Buttons, inputs, chips. |
| `surface` | 46px | `rounded-surface` | Cards, panels, dialogs. |
| `full` | 9999px | `rounded-full` | Avatars, dots, round icon buttons. |

## Motion

| Token | Duration | Easing | Tailwind | Use |
| --- | --- | --- | --- | --- |
| `state-change` | 300ms | `cubic-bezier(.16,1,.3,1)` | `duration-(--duration-state-change) ease-state-change` | Hover, press and focus feedback on controls. |
| `surface-enter` | 600ms | `cubic-bezier(.16,1,.3,1)` | `duration-(--duration-surface-enter) ease-surface-enter` | Cards rising into place, 70ms apart. |
| `travel` | 550ms | `cubic-bezier(.16,1,.3,1)` | `duration-(--duration-travel) ease-travel` | One highlight moving from the old choice to the new one. |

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
- A group of choices has one highlight that travels between them; it is never switched off in one place and on in another.
- Numbers use tabular figures and sit close under their label.

## Customising the landing page

Pass these props where the page renders it (`app/page.tsx` in Next.js, `src/App.tsx` in Vite, `src/App.vue` in Vue, `src/pages/index.astro` in Astro, `src/app/app.ts` in Angular).

| Prop | Type | Default | What it changes |
| --- | --- | --- | --- |
| `brand` | `string` | `"Smart/Sphere"` | The brand name. The hero sets its two halves (split at a slash or a space) on each side of the sphere. |
| `cta` | `string` | `"Apply as a"` | The label of the main button; the chosen plan's name follows it. |
| `href` | `string` | `"#pricing"` | Where the main button leads. |
| `media` | `string` | `"/templates-media/sphere"` | Folder of the film and pictures (the files in media.lock.json). |
| `onAction` | `(plan: string) => void` | — | Called with the chosen plan when the main button is pressed, before the link is followed. |

Headlines, sections, prices and other texts are written in `render` in `sphere-core.ts` (`.js` in JavaScript); keep line breaks and lengths close to the original so the composition holds. The prices, people and numbers in it are placeholders: replace them before you publish.

**Media.** `media.lock.json` lists the film and pictures with their checksums, and `node scripts/fetch-media.mjs` (which `dev` and `build` run first) downloads them into `public/templates-media/sphere/`. They are ignored by Git; the stills the page needs without them are committed. To use your own pictures, put a folder with the same file names under `public/` and pass it as `media`. Fonts live in `public/fonts/`. `NOTICE` says where both come from.

## Do's and Don'ts

- Do keep body text and its background at WCAG AA contrast (4.5:1); the token pairs in the front matter meet it.
- Do build new pages from the tokens and the `type-*` classes so they match the first screen.
- Don't load fonts from a third-party CDN; add new families to `public/fonts/` with their licence.
- Don't introduce new colours, radii or easings without adding them to the tokens here and in the theme.
- Don't put body text on glass: glass is for navigation and one button.

## Page reference

How the Smart/Sphere landing page is built, section by section.

### The story, by scroll

1. **Hero.** The first screen holds still while the visitor scrolls. A film of the sphere (62 frames) turns it, splits it open and turns the brain once around. The words step aside while it opens and are back on their marks when it is open, with a glass button to join. Pressing "open" plays the same film by moving the page through it; Escape closes it.
2. **About.** A poster of type only. The paragraph is lit word by word as it is read, the seats count up once, and one huge word arrives from the right and is cut by the bottom edge. Then the page holds still.
3. **Going inside.** A circle grows from the middle of the poster and opens on Features, over the open sphere, far out of focus. This is the page's one big transition.
4. **Features.** Five cards lit from inside, each in its own green. The light leans towards the pointer; the members card has a ring that draws itself to 75%.
5. **Pricing.** Three rows on the night ground. One highlight travels to the chosen row, its tokens spread out like coins, and the main button names it. The rows are a radio group: arrow keys move between them.
6. **Footer.** One line.

### Measures

- The hero is drawn on a board of 1600 by 1000 units, and one unit is 1/1600 of the page's width. Under 700px it is recomposed for portrait: name, number, sphere, button, then the two notes at the foot.
- The navigation is one glass pill with a mint marker that travels to the section in view. On a phone it moves to the bottom and arrives after the hero.
- Every typeface comes from the visitor's system: Neue Haas Grotesk where it is installed, otherwise Helvetica or Arial. No font is downloaded.
- With a mouse, the sphere leans at most 9 units away from the pointer.

### Without motion, script or film

With reduced motion, or without JavaScript, nothing is pinned or hidden: the page is a complete still document, and with a script "open" still swaps the closed sphere for the open one. Without the film (offline, or data saving) scrolling still works, and the two stills take its place.
