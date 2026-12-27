---
version: "alpha"
name: "Jovi Bot"
description: "An AI support droid: a glossy robot head nods awake as you scroll, then one small card fills the page and is cut into its three instruments."
colors:
  background: "#cbcbcb"
  foreground: "#000000"
  primary: "#d44413"
  primary-foreground: "#ffffff"
  secondary: "#000000"
  secondary-foreground: "#ffffff"
  muted: "#d9d9d9"
  muted-foreground: "#3d3d3d"
  card: "#eaeaea"
  card-foreground: "#000000"
  border: "#b4b4b4"
  ring: "#000000"
typography:
  display:
    fontFamily: "Outfit"
    fontSize: "90px"
    fontWeight: 500
    lineHeight: 1
    letterSpacing: "-0.055em"
  headline-lg:
    fontFamily: "Outfit"
    fontSize: "84px"
    fontWeight: 500
    lineHeight: 0.94
    letterSpacing: "-0.045em"
  headline-md:
    fontFamily: "Outfit"
    fontSize: "24px"
    fontWeight: 500
    lineHeight: 1.1
    letterSpacing: "-0.035em"
  body-lg:
    fontFamily: "Outfit"
    fontSize: "22px"
    fontWeight: 400
    lineHeight: 1.35
    letterSpacing: "-0.02em"
  body-md:
    fontFamily: "Outfit"
    fontSize: "19px"
    fontWeight: 400
    lineHeight: 1.3
    letterSpacing: "-0.02em"
  label-md:
    fontFamily: "Outfit"
    fontSize: "20px"
    fontWeight: 500
    lineHeight: 1.1
    letterSpacing: "-0.03em"
  label-sm:
    fontFamily: "Outfit"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.3
    letterSpacing: "-0.02em"
  phone:
    display:
      fontFamily: "Outfit"
      fontSize: "50px"
      fontWeight: 500
      lineHeight: 1
      letterSpacing: "-0.055em"
    headline-lg:
      fontFamily: "Outfit"
      fontSize: "38px"
      fontWeight: 500
      lineHeight: 0.94
      letterSpacing: "-0.045em"
    headline-md:
      fontFamily: "Outfit"
      fontSize: "18px"
      fontWeight: 500
      lineHeight: 1.1
      letterSpacing: "-0.035em"
    body-lg:
      fontFamily: "Outfit"
      fontSize: "17px"
      fontWeight: 400
      lineHeight: 1.35
      letterSpacing: "-0.02em"
    body-md:
      fontFamily: "Outfit"
      fontSize: "16px"
      fontWeight: 400
      lineHeight: 1.3
      letterSpacing: "-0.02em"
    label-md:
      fontFamily: "Outfit"
      fontSize: "16px"
      fontWeight: 500
      lineHeight: 1.1
      letterSpacing: "-0.03em"
    label-sm:
      fontFamily: "Outfit"
      fontSize: "14px"
      fontWeight: 400
      lineHeight: 1.3
      letterSpacing: "-0.02em"
rounded:
  sm: "8px"
  control: "14px"
  surface: "28px"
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
    duration: "1200ms"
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

# Jovi Bot · landing page for an AI support droid

> The design system of the Jovi Bot landing page, carried to every page of the site. The YAML front matter is the normative token set in the open DESIGN.md format (`version: alpha`); `app/theme.css` or `src/theme.css` or `src/styles/theme.css` holds the same tokens as CSS variables and a Tailwind v4 theme, imported by `app/globals.css` or `src/index.css` or `src/styles/global.css` or `src/styles.css`. Change a token in both places.

## Overview

A glossy black robot head with an orange visor, on flat grey, between two words cut out of coloured glass. It is asleep when the page opens and awake when the visitor has scrolled past it. Everything after that is an object that shows one thing: a card, a dial, a capsule, a pile of balls.

The home page is one component: `components/Jovi.tsx` in Next.js, `src/components/Jovi.tsx` in Vite, `src/components/Jovi.vue` in Vue, `src/components/Jovi.astro` in Astro, `src/app/components/jovi.ts` in Angular (`.jsx` in JavaScript; each a thin wrapper around `jovi-core.ts` beside it, `.js` in JavaScript, which holds the markup, the CSS and the film, with `template-kit` for starting and stopping it). Every other page is built from the tokens below, so the second page reads as the same site: a well-made object on a grey table. Flat fog-grey ground, pale panels with large corners, black Outfit set tight and medium, and one hot orange that means "awake".

## Colors

Two more colours belong to the landing page: night `#0b0b0b`, the ground its three instruments are bedded in, and the brighter orange `#e35111`, the fill of the mood tile, which only carries black text. Neither is a token, so neither spreads.

| Token | Value | CSS variable | Tailwind | Use |
| --- | --- | --- | --- | --- |
| `background` | `#cbcbcb` | `--background` | `bg-background` | Fog, the flat grey the droid sits on, for every page. |
| `foreground` | `#000000` | `--foreground` | `text-foreground` | Body text and headings on the background. |
| `primary` | `#d44413` | `--primary` | `bg-primary` | Droid orange: the one main action on a screen, and nothing that merely decorates. |
| `primary-foreground` | `#ffffff` | `--primary-foreground` | `text-primary-foreground` | Text and icons on primary. |
| `secondary` | `#000000` | `--secondary` | `bg-secondary` | The droid's black: small buttons, such as the questions a visitor can ask. |
| `secondary-foreground` | `#ffffff` | `--secondary-foreground` | `text-secondary-foreground` | Text and icons on secondary. |
| `muted` | `#d9d9d9` | `--muted` | `bg-muted` | Alternate section background, quiet panels and inputs. |
| `muted-foreground` | `#3d3d3d` | `--muted-foreground` | `text-muted-foreground` | Captions, metadata and secondary text on the background. |
| `card` | `#eaeaea` | `--card` | `bg-card` | The hanging panel's pale grey: cards, bars and tiles. |
| `card-foreground` | `#000000` | `--card-foreground` | `text-card-foreground` | Text on card. |
| `border` | `#b4b4b4` | `--border` | `border-border` | Hairlines on a card; panels themselves have none. |
| `ring` | `#000000` | `--ring` | `ring-ring` | Keyboard focus ring. |

## Typography

- **Display** (`font-display`): Outfit, self-hosted in `public/fonts/outfit/` (OFL-1.1). Fallback: `ui-sans-serif, system-ui, sans-serif`.
- **Body** (`font-sans`): Outfit, self-hosted in `public/fonts/outfit/` (OFL-1.1). Fallback: `ui-sans-serif, system-ui, sans-serif`.
- **Mono** (`font-mono`): the system monospace, `ui-monospace, SFMono-Regular, Menlo, monospace`. Nothing to download.

Each level is a utility class (`type-<level>`) that sets family, size, line height, tracking and weight together; `text-<level>` sets the size alone. Sizes are fluid between the phone value (390px wide) and the desktop value (1440px).

| Level | Class | Family | Size (phone → desktop) | Weight | Line height | Tracking | Use |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `display` | `type-display` | Outfit | 50px → 90px | 500 | 1 | -0.055em | Prices and page titles, a few characters. |
| `headline-lg` | `type-headline-lg` | Outfit | 38px → 84px | 500 | 0.94 | -0.045em | Section headings. |
| `headline-md` | `type-headline-md` | Outfit | 18px → 24px | 500 | 1.1 | -0.035em | Tile and plan titles. |
| `body-lg` | `type-body-lg` | Outfit | 17px → 22px | 400 | 1.35 | -0.02em | Lead paragraph. |
| `body-md` | `type-body-md` | Outfit | 16px → 19px | 400 | 1.3 | -0.02em | Running text. |
| `label-md` | `type-label-md` | Outfit | 16px → 20px | 500 | 1.1 | -0.03em | Buttons and navigation. |
| `label-sm` | `type-label-sm` | Outfit | 14px → 16px | 400 | 1.3 | -0.02em | Captions, speakers and units beside a number. |

## Layout

- Spacing steps of 4px: `xs` 4px, `sm` 8px, `md` 16px, `lg` 24px, `xl` 40px, `2xl` 64px (Tailwind's own scale, `p-1` = 4px, covers these).
- Side gutter `px-gutter`: 20px on a phone to 44px at 1440px. Section rhythm `py-section`: 64px to 120px.
- Content width `max-w-content` (1200px), centred with `mx-auto`.

## Shapes

| Token | Value | Tailwind | Use |
| --- | --- | --- | --- |
| `sm` | 8px | `rounded-sm` | Small marks, tags, thumbnails. |
| `control` | 14px | `rounded-control` | Buttons, inputs, chips. |
| `surface` | 28px | `rounded-surface` | Cards, panels, dialogs. |
| `full` | 9999px | `rounded-full` | Avatars, dots, round icon buttons. |

## Motion

| Token | Duration | Easing | Tailwind | Use |
| --- | --- | --- | --- | --- |
| `state-change` | 200ms | `cubic-bezier(.16,1,.3,1)` | `duration-(--duration-state-change) ease-state-change` | Hover, press and focus feedback on controls. |
| `surface-enter` | 900ms | `cubic-bezier(.16,1,.3,1)` | `duration-(--duration-surface-enter) ease-surface-enter` | A heading or panel rising 26px into place, once. |
| `entrance` | 1200ms | `cubic-bezier(.16,1,.3,1)` | `duration-(--duration-entrance) ease-entrance` | One large object arriving, once per page. |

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
- Orange marks what is on: one orange action per screen, and an orange light on whatever is active.
- Panels are flat `card` with `rounded.surface` corners and 14px between them; only objects have shading.
- Show a value as an object where you can (a ball's place, a bar's height) and print it beside the object.

## Customising the landing page

Pass these props where the page renders it (`app/page.tsx` in Next.js, `src/App.tsx` in Vite, `src/App.vue` in Vue, `src/pages/index.astro` in Astro, `src/app/app.ts` in Angular).

| Prop | Type | Default | What it changes |
| --- | --- | --- | --- |
| `brand` | `string` | `"jovi"` | The droid's name, wherever it is live text. The logo and the hero's giant words are drawings, in render(). |
| `cta` | `string` | `"Start work with"` | The label of the main button; the chosen plan's name follows it. |
| `href` | `string` | `"#contact"` | Where the main button leads. |
| `media` | `string` | `"/templates-media/jovi"` | Folder of the film and pictures (the files in media.lock.json). |
| `onAction` | `(plan: string) => void` | — | Called with the chosen plan when the main button is pressed, before the link is followed. |

Headlines, sections, prices and other texts are written in `render` in `jovi-core.ts` (`.js` in JavaScript); keep line breaks and lengths close to the original so the composition holds. The prices, people and numbers in it are placeholders: replace them before you publish.

**Media.** `media.lock.json` lists the film and pictures with their checksums, and `node scripts/fetch-media.mjs` (which `dev` and `build` run first) downloads them into `public/templates-media/jovi/`. They are ignored by Git; the stills the page needs without them are committed. To use your own pictures, put a folder with the same file names under `public/` and pass it as `media`. Fonts live in `public/fonts/`. `NOTICE` says where both come from.

## Do's and Don'ts

- Do keep body text and its background at WCAG AA contrast (4.5:1); the token pairs in the front matter meet it.
- Do build new pages from the tokens and the `type-*` classes so they match the first screen.
- Don't load fonts from a third-party CDN; add new families to `public/fonts/` with their licence.
- Don't introduce new colours, radii or easings without adding them to the tokens here and in the theme.
- Don't put white text on `#e35111`; white needs `primary`.
- Don't outline a panel or lift it with a shadow to separate it from the ground.

## Page reference

How the Jovi Bot landing page is built, section by section.

### The story, by scroll

1. **Hero.** The first screen holds still while the visitor scrolls. A film of the droid (70 frames) plays with the scroll: it nods, small balls drift in, and its eyes light on the last frame. At rest the film always stops on a whole frame. The giant words are windows: the glass behind the letters slides, the letters do not. "Scroll down" plays the film by itself, and Escape returns to the top.
2. **About.** One claim, the small card from the hero again, and a live conversation. Its last exchange plays when the section arrives, older lines dissolve upwards, and three buttons ask the droid something.
3. **The crossing.** The small card grows until it is the whole screen. Its photo fills the left piece and its number stands huge beside it. Then the screen is cut in three, and each piece lands exactly on one of the instruments. This is the page's one big transition. The pieces are measured from the tiles themselves on every layout, so a change to a tile's size or place needs no change to the motion.
4. **Features.** Three instruments on the droid's black: a dial with the ball on the visitor's own hour, the figure with a week of bars, and the queue's mood, a ball in a glass capsule that can be dragged or moved with the arrow keys.
5. **Pricing.** One ball is one chat at a time: 1, 5 or 40 of them, piled in the card. The chosen plan's balls light up. It is a real radio group, and the main button names the chosen plan.
6. **Footer.** One line.

### Measures

- The hero is drawn on a board of 1600 by 1000 units, and one unit is 1/1600 of the page's width. Upright screens recompose it: "jovi" above, the head in the middle, "bot" below.
- Navigation is the panel that hangs from the top edge. A small ball leaves its dot icon and rolls to the section in view. On a phone the panel moves to the bottom and arrives after the hero.
- With a mouse, the droid leans at most 11 units towards the pointer.

### Changing it

- `brand` renames the droid in every sentence. The logo, the two giant words and the figure 95 are drawings in `render()`: replace their paths when the name or the number changes.
- The balls in each pile come from `PILES`, the bars from `WEEK`, the droid's replies from the `data-a` of the three buttons.

### Without motion, script or film

With reduced motion, or without JavaScript, nothing is pinned or hidden: the page is a complete still document with the droid awake. The dial then shows half past two until the script sets the visitor's hour, and the three questions appear only with the script that answers them. Without the film (offline, or data saving) scrolling still works, and the two stills of the droid take its place.
