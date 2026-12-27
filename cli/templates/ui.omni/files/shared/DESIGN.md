---
version: "alpha"
name: "Omni Vision"
description: "An image-recognition product: a furry blue eye looks from word to word as you scroll, and a blink turns the page to its features."
colors:
  background: "#f8f9fd"
  foreground: "#17387d"
  primary: "#003593"
  primary-foreground: "#ffffff"
  secondary: "#d9e4fb"
  secondary-foreground: "#001a52"
  muted: "#eef2fa"
  muted-foreground: "#2b4583"
  card: "#ffffff"
  card-foreground: "#003593"
  border: "#cdd7ea"
  ring: "#003593"
typography:
  display:
    fontFamily: "Afacad"
    fontSize: "112px"
    fontWeight: 500
    lineHeight: 0.88
    letterSpacing: "-0.035em"
  headline-lg:
    fontFamily: "Afacad"
    fontSize: "92px"
    fontWeight: 500
    lineHeight: 0.9
    letterSpacing: "-0.035em"
  headline-md:
    fontFamily: "Afacad"
    fontSize: "34px"
    fontWeight: 500
    lineHeight: 1
    letterSpacing: "-0.02em"
  body-lg:
    fontFamily: "Figtree"
    fontSize: "21px"
    fontWeight: 400
    lineHeight: 1.45
  body-md:
    fontFamily: "Figtree"
    fontSize: "17px"
    fontWeight: 400
    lineHeight: 1.45
  label-md:
    fontFamily: "Figtree"
    fontSize: "17px"
    fontWeight: 600
    lineHeight: 1.1
  label-sm:
    fontFamily: "Figtree"
    fontSize: "15px"
    fontWeight: 500
    lineHeight: 1.3
  phone:
    display:
      fontFamily: "Afacad"
      fontSize: "46px"
      fontWeight: 500
      lineHeight: 0.88
      letterSpacing: "-0.035em"
    headline-lg:
      fontFamily: "Afacad"
      fontSize: "46px"
      fontWeight: 500
      lineHeight: 0.9
      letterSpacing: "-0.035em"
    headline-md:
      fontFamily: "Afacad"
      fontSize: "30px"
      fontWeight: 500
      lineHeight: 1
      letterSpacing: "-0.02em"
    body-lg:
      fontFamily: "Figtree"
      fontSize: "17px"
      fontWeight: 400
      lineHeight: 1.45
    label-md:
      fontFamily: "Figtree"
      fontSize: "15px"
      fontWeight: 600
      lineHeight: 1.1
    label-sm:
      fontFamily: "Figtree"
      fontSize: "14px"
      fontWeight: 500
      lineHeight: 1.3
rounded:
  sm: "6px"
  control: "999px"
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
    duration: "300ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(.16,1,.3,1)"
  surface-enter:
    duration: "600ms"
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

# Omni Vision · landing page for image recognition

> The design system of the Omni Vision landing page, carried to every page of the site. The YAML front matter is the normative token set in the open DESIGN.md format (`version: alpha`); `app/theme.css` or `src/theme.css` or `src/styles/theme.css` holds the same tokens as CSS variables and a Tailwind v4 theme, imported by `app/globals.css` or `src/index.css` or `src/styles/global.css` or `src/styles.css`. Change a token in both places.

## Overview

A single furry blue eye that looks around, on a beam of light that sweeps from royal blue to near-white. The visitor catches its attention, and everything it looks at comes into focus. The page is calm and wide, with few words and large ones.

The home page is one component: `components/Omni.tsx` in Next.js, `src/components/Omni.tsx` in Vite, `src/components/Omni.vue` in Vue, `src/components/Omni.astro` in Astro, `src/app/components/omni.ts` in Angular (`.jsx` in JavaScript; each a thin wrapper around `omni-core.ts` beside it, `.js` in JavaScript, which holds the markup, the CSS and the film, with `template-kit` for starting and stopping it). Every other page is built from the tokens below, so the second page reads as the same site: watchful, clean and a little strange. Royal blue on near-white, large Afacad statements, Figtree for reading, pale cards with 30px corners and one small drawing each, and a single spark of yellow.

## Colors

Two more colours belong to the landing page: night `#001a52`, the deep ground of its pricing section, and the spark `#ffd000`, used once per screen for the one thing that was found. Neither is a token, so neither spreads.

| Token | Value | CSS variable | Tailwind | Use |
| --- | --- | --- | --- | --- |
| `background` | `#f8f9fd` | `--background` | `bg-background` | Ice, the bright side of the hero's beam, for every page. |
| `foreground` | `#17387d` | `--foreground` | `text-foreground` | Body text and headings on the background. |
| `primary` | `#003593` | `--primary` | `bg-primary` | Royal blue: primary buttons, the selected state, headings that must be seen first. |
| `primary-foreground` | `#ffffff` | `--primary-foreground` | `text-primary-foreground` | Text and icons on primary. |
| `secondary` | `#d9e4fb` | `--secondary` | `bg-secondary` | Pale blue, the foot of a card: secondary buttons and chips. |
| `secondary-foreground` | `#001a52` | `--secondary-foreground` | `text-secondary-foreground` | Text and icons on secondary. |
| `muted` | `#eef2fa` | `--muted` | `bg-muted` | Alternate section background, quiet panels and inputs. |
| `muted-foreground` | `#2b4583` | `--muted-foreground` | `text-muted-foreground` | Captions, metadata and secondary text on the background. |
| `card` | `#ffffff` | `--card` | `bg-card` | Raised surfaces: cards, popovers, dialogs. |
| `card-foreground` | `#003593` | `--card-foreground` | `text-card-foreground` | Text on card. |
| `border` | `#cdd7ea` | `--border` | `border-border` | Haze: hairlines and card edges. |
| `ring` | `#003593` | `--ring` | `ring-ring` | Keyboard focus ring. |

## Typography

- **Display** (`font-display`): Afacad, self-hosted in `public/fonts/afacad/` (OFL-1.1). Fallback: `ui-sans-serif, system-ui, sans-serif`.
- **Body** (`font-sans`): Figtree, self-hosted in `public/fonts/figtree/` (OFL-1.1). Fallback: `ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`.
- **Mono** (`font-mono`): the system monospace, `ui-monospace, SFMono-Regular, Menlo, monospace`. Nothing to download.

Each level is a utility class (`type-<level>`) that sets family, size, line height, tracking and weight together; `text-<level>` sets the size alone. Sizes are fluid between the phone value (390px wide) and the desktop value (1440px).

| Level | Class | Family | Size (phone → desktop) | Weight | Line height | Tracking | Use |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `display` | `type-display` | Afacad | 46px → 112px | 500 | 0.88 | -0.035em | Page titles, one statement. |
| `headline-lg` | `type-headline-lg` | Afacad | 46px → 92px | 500 | 0.9 | -0.035em | Section headings. |
| `headline-md` | `type-headline-md` | Afacad | 30px → 34px | 500 | 1 | -0.02em | Card and plan titles. |
| `body-lg` | `type-body-lg` | Figtree | 17px → 21px | 400 | 1.45 | 0 | Lead paragraph. |
| `body-md` | `type-body-md` | Figtree | 17px | 400 | 1.45 | 0 | Running text. |
| `label-md` | `type-label-md` | Figtree | 15px → 17px | 600 | 1.1 | 0 | Buttons and navigation. |
| `label-sm` | `type-label-sm` | Figtree | 14px → 15px | 500 | 1.3 | 0 | Captions and units beside a number. |

## Layout

- Spacing steps of 4px: `xs` 4px, `sm` 8px, `md` 16px, `lg` 24px, `xl` 40px, `2xl` 64px (Tailwind's own scale, `p-1` = 4px, covers these).
- Side gutter `px-gutter`: 20px on a phone to 44px at 1440px. Section rhythm `py-section`: 64px to 120px.
- Content width `max-w-content` (1200px), centred with `mx-auto`.

## Shapes

| Token | Value | Tailwind | Use |
| --- | --- | --- | --- |
| `sm` | 6px | `rounded-sm` | Small marks, tags, thumbnails. |
| `control` | 999px | `rounded-control` | Buttons, inputs, chips. |
| `surface` | 30px | `rounded-surface` | Cards, panels, dialogs. |
| `full` | 9999px | `rounded-full` | Avatars, dots, round icon buttons. |

## Motion

| Token | Duration | Easing | Tailwind | Use |
| --- | --- | --- | --- | --- |
| `state-change` | 300ms | `cubic-bezier(.16,1,.3,1)` | `duration-(--duration-state-change) ease-state-change` | Hover, press and focus feedback on controls. |
| `surface-enter` | 600ms | `cubic-bezier(.16,1,.3,1)` | `duration-(--duration-surface-enter) ease-surface-enter` | Cards and panels rising into place, 80ms apart. |
| `entrance` | 900ms | `cubic-bezier(.16,1,.3,1)` | `duration-(--duration-entrance) ease-entrance` | A heading coming into focus once. |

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
- Each card carries one small line drawing in `primary`; only one drawing on a page may use the yellow spark.
- Big numbers are `type-display` in `primary` with their unit beside them in `type-label-sm`.

## Customising the landing page

Pass these props where the page renders it (`app/page.tsx` in Next.js, `src/App.tsx` in Vite, `src/App.vue` in Vue, `src/pages/index.astro` in Astro, `src/app/app.ts` in Angular).

| Prop | Type | Default | What it changes |
| --- | --- | --- | --- |
| `brand` | `string` | `"Omni Vision"` | The brand name. The hero sets its first word left of the eye and the rest right of it. |
| `cta` | `string` | `"Start with"` | The label of the main button; the chosen plan's name follows it. |
| `href` | `string` | `"#contact"` | Where the main button leads. |
| `media` | `string` | `"/templates-media/omni"` | Folder of the film and pictures (the files in media.lock.json). |
| `onAction` | `(plan: string) => void` | — | Called with the chosen plan when the main button is pressed, before the link is followed. |

Headlines, sections, prices and other texts are written in `render` in `omni-core.ts` (`.js` in JavaScript); keep line breaks and lengths close to the original so the composition holds. The prices, people and numbers in it are placeholders: replace them before you publish.

**Media.** `media.lock.json` lists the film and pictures with their checksums, and `node scripts/fetch-media.mjs` (which `dev` and `build` run first) downloads them into `public/templates-media/omni/`. They are ignored by Git; the stills the page needs without them are committed. To use your own pictures, put a folder with the same file names under `public/` and pass it as `media`. Fonts live in `public/fonts/`. `NOTICE` says where both come from.

## Do's and Don'ts

- Do keep body text and its background at WCAG AA contrast (4.5:1); the token pairs in the front matter meet it.
- Do build new pages from the tokens and the `type-*` classes so they match the first screen.
- Don't load fonts from a third-party CDN; add new families to `public/fonts/` with their licence.
- Don't introduce new colours, radii or easings without adding them to the tokens here and in the theme.
- Don't animate blur on anything larger than a short heading, and only once.

## Page reference

How the Omni Vision landing page is built, section by section.

### The story, by scroll

1. **Hero.** The first screen holds still while the visitor scrolls. A film of the eye (63 frames, played from last to first) looks left at the first word, right at the second, then straight ahead at the claim. The word it is not looking at goes out of focus. The film always lands on the composition it started from: two words of 140 units, one on each side of the eye, over two boxes drawn with 2-unit white lines.
2. **About.** One large statement beside a lit eyeball, on the bright side of the beam. It holds still long enough to be read.
3. **The blink.** Two lids of painted fur close over About, rest, and open on Features. This is the page's one big transition; nothing else crosses the screen.
4. **Features.** Four pale cards in an uneven grid on the middle blue, each with one small drawing: rings for accuracy, a wave for speed, a field of dots for scale, a closing eye for privacy. Numbers count up once, lines draw once.
5. **Pricing.** Three eyes on the deepest blue. The chosen plan's eye opens wide and shows its price in the pupil; the others stay half closed. It is a real radio group: arrow keys move between the plans, and the main button names the chosen one.
6. **Footer.** One line.

### Measures

- The hero is drawn on a board of 1600 by 1000 units, and one unit is 1/1600 of the page's width. Under 700px it is recomposed for portrait: name above, eye, name below, then the claim and one box with both readings.
- Navigation sits at the top with the two-line mark from the hero underlining the section in view. On a phone it moves to the bottom and arrives after the hero.
- With a mouse, the eye leans at most 12 units towards the pointer, and every other eye on the page looks at it.

### Without motion, script or film

With reduced motion, or without JavaScript, nothing is pinned or hidden: the page is a complete still document. Without the film (offline, or data saving) scrolling still works, and the two stills of the eye take its place.
