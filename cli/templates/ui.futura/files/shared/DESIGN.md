---
version: "alpha"
name: "Futura"
description: "A forecasting product: a coil of thousands of small links ties itself into a knot as you scroll, then bends into a sales forecast you can drag through a quarter."
colors:
  background: "#dddedf"
  foreground: "#000000"
  primary: "#000000"
  primary-foreground: "#ffffff"
  secondary: "#383838"
  secondary-foreground: "#ffffff"
  muted: "#d0d1d3"
  muted-foreground: "#4a4a4a"
  card: "#f1f1f1"
  card-foreground: "#000000"
  border: "#bcbec0"
  ring: "#000000"
typography:
  display:
    fontFamily: "Manrope"
    fontSize: "132px"
    fontWeight: 500
    lineHeight: 0.88
    letterSpacing: "-0.03em"
  headline-lg:
    fontFamily: "Manrope"
    fontSize: "92px"
    fontWeight: 500
    lineHeight: 0.88
    letterSpacing: "-0.03em"
  headline-md:
    fontFamily: "Manrope"
    fontSize: "48px"
    fontWeight: 500
    lineHeight: 1.1
    letterSpacing: "-0.02em"
  body-lg:
    fontFamily: "Manrope"
    fontSize: "25px"
    fontWeight: 500
    lineHeight: 1.32
    letterSpacing: "-0.03em"
  body-md:
    fontFamily: "Manrope"
    fontSize: "17px"
    fontWeight: 500
    lineHeight: 1.45
    letterSpacing: "-0.02em"
  label-md:
    fontFamily: "Manrope"
    fontSize: "17px"
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: "-0.04em"
  label-sm:
    fontFamily: "Manrope"
    fontSize: "15px"
    fontWeight: 500
    lineHeight: 1.35
  phone:
    display:
      fontFamily: "Manrope"
      fontSize: "48px"
      fontWeight: 500
      lineHeight: 0.88
      letterSpacing: "-0.03em"
    headline-lg:
      fontFamily: "Manrope"
      fontSize: "46px"
      fontWeight: 500
      lineHeight: 0.88
      letterSpacing: "-0.03em"
    headline-md:
      fontFamily: "Manrope"
      fontSize: "34px"
      fontWeight: 500
      lineHeight: 1.1
      letterSpacing: "-0.02em"
    body-lg:
      fontFamily: "Manrope"
      fontSize: "17px"
      fontWeight: 500
      lineHeight: 1.32
      letterSpacing: "-0.03em"
    label-sm:
      fontFamily: "Manrope"
      fontSize: "14px"
      fontWeight: 500
      lineHeight: 1.35
rounded:
  sm: "6px"
  control: "10px"
  surface: "12px"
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
    duration: "250ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(.16,1,.3,1)"
  surface-enter:
    duration: "600ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(.16,1,.3,1)"
  entrance:
    duration: "800ms"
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

# Futura · landing page for a forecasting product

> The design system of the Futura landing page, carried to every page of the site. The YAML front matter is the normative token set in the open DESIGN.md format (`version: alpha`); `app/theme.css` or `src/theme.css` or `src/styles/theme.css` holds the same tokens as CSS variables and a Tailwind v4 theme, imported by `app/globals.css` or `src/index.css` or `src/styles/global.css` or `src/styles.css`. Change a token in both places.

## Overview

One coil of thousands of small grey links, with a single stretch that glows orange. It is tangled, then straight, then a chart, then a ring: the same object explains the product four times. The page is a cool grey ground held at its edges by black blocks, with few words and very large ones.

The home page is one component: `components/Futura.tsx` in Next.js, `src/components/Futura.tsx` in Vite, `src/components/Futura.vue` in Vue, `src/components/Futura.astro` in Astro, `src/app/components/futura.ts` in Angular (`.jsx` in JavaScript; each a thin wrapper around `futura-core.ts` beside it, `.js` in JavaScript, which holds the markup, the CSS and the film, with `template-kit` for starting and stopping it). Every other page is built from the tokens below, so the second page reads as the same site: exact, dark-edged and quietly warm. Cool grey ground, black blocks that hold the page's edges, large tight Manrope, and one orange that always means the same thing: what happens next.

## Colors

One more colour belongs to the landing page: orange `#fe9c00`, which marks the forecast, the newest notice and the filled part of a scale, often as a gradient from `#f1f1f1`. It is never a text colour on the grey ground, where it is too light to read. It is not a token, so it does not spread.

| Token | Value | CSS variable | Tailwind | Use |
| --- | --- | --- | --- | --- |
| `background` | `#dddedf` | `--background` | `bg-background` | Cool grey, the ground the coil lies on, for every page. |
| `foreground` | `#000000` | `--foreground` | `text-foreground` | Body text and headings on the background. |
| `primary` | `#000000` | `--primary` | `bg-primary` | Black: primary buttons, the selected state, and full-width blocks that carry white text. |
| `primary-foreground` | `#ffffff` | `--primary-foreground` | `text-primary-foreground` | Text and icons on primary. |
| `secondary` | `#383838` | `--secondary` | `bg-secondary` | Charcoal, the navigation block: secondary buttons and chips. |
| `secondary-foreground` | `#ffffff` | `--secondary-foreground` | `text-secondary-foreground` | Text and icons on secondary. |
| `muted` | `#d0d1d3` | `--muted` | `bg-muted` | Alternate section background, quiet panels and inputs. |
| `muted-foreground` | `#4a4a4a` | `--muted-foreground` | `text-muted-foreground` | Captions, metadata and secondary text on the background. |
| `card` | `#f1f1f1` | `--card` | `bg-card` | Raised surfaces: cards, popovers, dialogs. |
| `card-foreground` | `#000000` | `--card-foreground` | `text-card-foreground` | Text on card. |
| `border` | `#bcbec0` | `--border` | `border-border` | A darker step of the ground: hairlines and card edges. |
| `ring` | `#000000` | `--ring` | `ring-ring` | Keyboard focus ring. |

## Typography

- **Display** (`font-display`): Manrope, self-hosted in `public/fonts/manrope/` (OFL-1.1). Fallback: `ui-sans-serif, system-ui, sans-serif`.
- **Body** (`font-sans`): Manrope, self-hosted in `public/fonts/manrope/` (OFL-1.1). Fallback: `ui-sans-serif, system-ui, sans-serif`.
- **Mono** (`font-mono`): the system monospace, `ui-monospace, SFMono-Regular, Menlo, monospace`. Nothing to download.

Each level is a utility class (`type-<level>`) that sets family, size, line height, tracking and weight together; `text-<level>` sets the size alone. Sizes are fluid between the phone value (390px wide) and the desktop value (1440px).

| Level | Class | Family | Size (phone → desktop) | Weight | Line height | Tracking | Use |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `display` | `type-display` | Manrope | 48px → 132px | 500 | 0.88 | -0.03em | Page titles, one statement. |
| `headline-lg` | `type-headline-lg` | Manrope | 46px → 92px | 500 | 0.88 | -0.03em | Section headings. |
| `headline-md` | `type-headline-md` | Manrope | 34px → 48px | 500 | 1.1 | -0.02em | Card and plan titles. |
| `body-lg` | `type-body-lg` | Manrope | 17px → 25px | 500 | 1.32 | -0.03em | Lead paragraph. |
| `body-md` | `type-body-md` | Manrope | 17px | 500 | 1.45 | -0.02em | Running text. |
| `label-md` | `type-label-md` | Manrope | 17px | 600 | 1.1 | -0.04em | Buttons and navigation, in capitals on buttons. |
| `label-sm` | `type-label-sm` | Manrope | 14px → 15px | 500 | 1.35 | 0 | Captions, dates and units beside a number. |

## Layout

- Spacing steps of 4px: `xs` 4px, `sm` 8px, `md` 16px, `lg` 24px, `xl` 40px, `2xl` 64px (Tailwind's own scale, `p-1` = 4px, covers these).
- Side gutter `px-gutter`: 20px on a phone to 44px at 1440px. Section rhythm `py-section`: 64px to 120px.
- Content width `max-w-content` (1200px), centred with `mx-auto`.

## Shapes

| Token | Value | Tailwind | Use |
| --- | --- | --- | --- |
| `sm` | 6px | `rounded-sm` | Small marks, tags, thumbnails. |
| `control` | 10px | `rounded-control` | Buttons, inputs, chips. |
| `surface` | 12px | `rounded-surface` | Cards, panels, dialogs. |
| `full` | 9999px | `rounded-full` | Avatars, dots, round icon buttons. |

## Motion

| Token | Duration | Easing | Tailwind | Use |
| --- | --- | --- | --- | --- |
| `state-change` | 250ms | `cubic-bezier(.16,1,.3,1)` | `duration-(--duration-state-change) ease-state-change` | Hover, press and focus feedback on controls. |
| `surface-enter` | 600ms | `cubic-bezier(.16,1,.3,1)` | `duration-(--duration-surface-enter) ease-surface-enter` | Headings and rows rising 22px into place, 60ms apart. |
| `entrance` | 800ms | `cubic-bezier(.16,1,.3,1)` | `duration-(--duration-entrance) ease-entrance` | A large title arriving once. |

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
- Orange marks one thing on a screen: the forecast, the newest notice or the filled part of a scale.
- Big numbers are `type-display` in `foreground` with their unit beside them in `type-label-sm`.

## Customising the landing page

Pass these props where the page renders it (`app/page.tsx` in Next.js, `src/App.tsx` in Vite, `src/App.vue` in Vue, `src/pages/index.astro` in Astro, `src/app/app.ts` in Angular).

| Prop | Type | Default | What it changes |
| --- | --- | --- | --- |
| `brand` | `string` | `"Futura.ai"` | The brand name. It is set large beside the coil, one letter at a time; running text leaves out an ending such as ".ai". |
| `cta` | `string` | `"Open app"` | The label of the two main buttons, in the hero and in Pricing. |
| `href` | `string` | `"#contact"` | Where the button in Pricing leads. The one in the hero leads to Pricing. |
| `media` | `string` | `"/templates-media/futura"` | Folder of the film and pictures (the files in media.lock.json). |
| `onAction` | `(plan: string) => void` | — | Called with the chosen plan when the button in Pricing is pressed, before the link is followed. |

Headlines, sections, prices and other texts are written in `render` in `futura-core.ts` (`.js` in JavaScript); keep line breaks and lengths close to the original so the composition holds. The prices, people and numbers in it are placeholders: replace them before you publish.

**Media.** `media.lock.json` lists the film and pictures with their checksums, and `node scripts/fetch-media.mjs` (which `dev` and `build` run first) downloads them into `public/templates-media/futura/`. They are ignored by Git; the stills the page needs without them are committed. To use your own pictures, put a folder with the same file names under `public/` and pass it as `media`. Fonts live in `public/fonts/`. `NOTICE` says where both come from.

## Do's and Don'ts

- Do keep body text and its background at WCAG AA contrast (4.5:1); the token pairs in the front matter meet it.
- Do build new pages from the tokens and the `type-*` classes so they match the first screen.
- Don't load fonts from a third-party CDN; add new families to `public/fonts/` with their licence.
- Don't introduce new colours, radii or easings without adding them to the tokens here and in the theme.
- Don't put a gradient behind running text where it turns orange; text stays on its pale end.

## Page reference

How the Futura landing page is built, section by section.

### The story, by scroll

1. **Hero.** The first screen holds still while the visitor scrolls. A film of the coil (42 frames) starts close up on black, pulls back, and turns until the coil rests as a knot on the grey ground, with the black gone down to a bar at the foot. The three words of the title leave white and come back black, and the brand arrives beside the knot, all letter by letter. Three thumbnails, the knot, the straight coil and the ring, link to the parts of the page where each one is used.
2. **About.** One word from edge to edge, with the coil threaded in front of some letters and behind others. Three short paragraphs sit under it.
3. **The crossing.** The ground rises under the coil, lifts it out of the word and carries it up while it bends. Black bars fill in above it, the way a chart fills, and the coil comes to rest as the forecast line of Features. This is the page's one big transition.
4. **Features.** A quarter at a bike shop. Dragging the marker moves the glowing ten days along the coil, updates the number of orders, and lights the notices given by then. Pressing a notice jumps to its day.
5. **Pricing.** One wide card. A slider sets the predictions a month; the ring fills, the price counts, and the plan's name rolls over when a limit is passed.
6. **Footer.** One line, with the black block from the hero.

### Measures

- The hero is drawn on a board of 1600 by 1000 units, scaled so that the whole board fits the window. Things hold to the edge they rest on, so any landscape window works. A window taller than 4:5, or under 700px, gets a composition of its own, with the brand in the black bar.
- Navigation is the charcoal block at the top left. While the finished hero is on screen its three links fold into MENU, and a pointer, a tap or a key brings them out. In portrait it is a bar at the bottom that arrives after the hero.
- The coil in About, the crossing and Features is a photograph of the straight tube, laid along a line in slices one pixel wide. Frames of the film are blended while the page moves, and settle on one clean frame when it rests.
- A brand longer than the artboard's is set smaller beside the knot, so it keeps its length. Running text leaves out an ending such as ".ai".

### Controls

- The forecast and the predictions a month are native range inputs: arrow keys, Page Up, Page Down, Home and End work, and each step is announced in words with its day, orders and latest notice, or its amount, plan and price.
- Escape during the hero returns to the start of the page. Any scroll, tap or key takes over from the film when it plays by itself.

### Without motion, script or film

With reduced motion nothing is pinned or hidden: the finished knot, the threaded word, the forecast and the ring are all there, and the controls work. Without JavaScript the page is the same document with a plain picture of the coil. Without the film (offline, or data saving) scrolling still works, and the still of the knot takes its place.
