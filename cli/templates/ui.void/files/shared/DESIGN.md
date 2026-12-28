---
version: "alpha"
name: "Void Security"
description: "A computer-security product: a steel O with teeth swallows a chain of crosses as you drag a switch, and the light goes out between one section and the next."
colors:
  background: "#0b0b0b"
  foreground: "#ffffff"
  primary: "#e7fb62"
  primary-foreground: "#121212"
  secondary: "#393939"
  secondary-foreground: "#ffffff"
  muted: "#1d1d1d"
  muted-foreground: "#b5b5b5"
  card: "#151515"
  card-foreground: "#ffffff"
  border: "#373737"
  ring: "#e7fb62"
typography:
  display:
    fontFamily: "Inter Tight"
    fontSize: "88px"
    fontWeight: 600
    lineHeight: 0.94
    letterSpacing: "-0.045em"
  headline-lg:
    fontFamily: "Inter Tight"
    fontSize: "76px"
    fontWeight: 600
    lineHeight: 0.94
    letterSpacing: "-0.045em"
  headline-md:
    fontFamily: "Inter Tight"
    fontSize: "36px"
    fontWeight: 600
    lineHeight: 1
    letterSpacing: "-0.045em"
  body-lg:
    fontFamily: "Inter Tight"
    fontSize: "21px"
    fontWeight: 500
    lineHeight: 1.42
  body-md:
    fontFamily: "Inter Tight"
    fontSize: "17px"
    fontWeight: 400
    lineHeight: 1.4
  label-md:
    fontFamily: "Inter Tight"
    fontSize: "19px"
    fontWeight: 600
    lineHeight: 1.1
  label-sm:
    fontFamily: "Inter Tight"
    fontSize: "15px"
    fontWeight: 500
    lineHeight: 1.3
  phone:
    display:
      fontFamily: "Inter Tight"
      fontSize: "42px"
      fontWeight: 600
      lineHeight: 0.94
      letterSpacing: "-0.045em"
    headline-lg:
      fontFamily: "Inter Tight"
      fontSize: "42px"
      fontWeight: 600
      lineHeight: 0.94
      letterSpacing: "-0.045em"
    headline-md:
      fontFamily: "Inter Tight"
      fontSize: "26px"
      fontWeight: 600
      lineHeight: 1
      letterSpacing: "-0.045em"
    body-lg:
      fontFamily: "Inter Tight"
      fontSize: "17px"
      fontWeight: 500
      lineHeight: 1.42
    label-md:
      fontFamily: "Inter Tight"
      fontSize: "15px"
      fontWeight: 600
      lineHeight: 1.1
    label-sm:
      fontFamily: "Inter Tight"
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
    timingFunction: "cubic-bezier(.65,0,.35,1)"
  surface-enter:
    duration: "550ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(.65,0,.35,1)"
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

# Void Security · landing page for computer security

> The design system of the Void Security landing page, carried to every page of the site. The YAML front matter is the normative token set in the open DESIGN.md format (`version: alpha`); `app/theme.css` or `src/theme.css` or `src/styles/theme.css` holds the same tokens as CSS variables and a Tailwind v4 theme, imported by `app/globals.css` or `src/index.css` or `src/styles/global.css` or `src/styles.css`. Change a token in both places.

## Overview

Four letters of solid metal on a grey wall. The O has teeth, and a chain of steel crosses is being pulled into it. One switch runs the scene. The page is dark, heavy and exact, and only what is switched on is lime.

The home page is one component: `components/Void.tsx` in Next.js, `src/components/Void.tsx` in Vite, `src/components/Void.vue` in Vue, `src/components/Void.astro` in Astro, `src/app/components/void.ts` in Angular (`.jsx` in JavaScript; each a thin wrapper around `void-core.ts` beside it, `.js` in JavaScript, which holds the markup, the CSS and the film, with `template-kit` for starting and stopping it). Every other page is built from the tokens below, so the second page reads as the same site: heavy, dark and exact. Coal panels on near-black, brushed grey metal, one acid lime for whatever is switched on, tight Inter Tight headings, and controls that look and move like real switches.

## Colors

Two more colours belong to the landing page: the lit wall `#bcbcbb`, the ground of its About and Pricing sections, and ink `#121212`, the text on it. Neither is a token, so neither spreads.

| Token | Value | CSS variable | Tailwind | Use |
| --- | --- | --- | --- | --- |
| `background` | `#0b0b0b` | `--background` | `bg-background` | Night, the dark the light has left, for every page. |
| `foreground` | `#ffffff` | `--foreground` | `text-foreground` | Body text and headings on the background. |
| `primary` | `#e7fb62` | `--primary` | `bg-primary` | Lime: the main button and whatever is on. Text on it is ink. |
| `primary-foreground` | `#121212` | `--primary-foreground` | `text-primary-foreground` | Text and icons on primary. |
| `secondary` | `#393939` | `--secondary` | `bg-secondary` | The metal of a switch's knob: secondary buttons and chips. |
| `secondary-foreground` | `#ffffff` | `--secondary-foreground` | `text-secondary-foreground` | Text and icons on secondary. |
| `muted` | `#1d1d1d` | `--muted` | `bg-muted` | Alternate section background, quiet panels and inputs. |
| `muted-foreground` | `#b5b5b5` | `--muted-foreground` | `text-muted-foreground` | Captions, metadata and secondary text on the background. |
| `card` | `#151515` | `--card` | `bg-card` | Raised surfaces: cards, popovers, dialogs. |
| `card-foreground` | `#ffffff` | `--card-foreground` | `text-card-foreground` | Text on card. |
| `border` | `#373737` | `--border` | `border-border` | Hairlines and panel edges. |
| `ring` | `#e7fb62` | `--ring` | `ring-ring` | Keyboard focus ring. |

## Typography

- **Display** (`font-display`): Inter Tight, self-hosted in `public/fonts/inter-tight/` (OFL-1.1). Fallback: `ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`.
- **Body** (`font-sans`): Inter Tight, self-hosted in `public/fonts/inter-tight/` (OFL-1.1). Fallback: `ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`.
- **Mono** (`font-mono`): the system monospace, `ui-monospace, SFMono-Regular, Menlo, monospace`. Nothing to download.

Each level is a utility class (`type-<level>`) that sets family, size, line height, tracking and weight together; `text-<level>` sets the size alone. Sizes are fluid between the phone value (390px wide) and the desktop value (1440px).

| Level | Class | Family | Size (phone → desktop) | Weight | Line height | Tracking | Use |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `display` | `type-display` | Inter Tight | 42px → 88px | 600 | 0.94 | -0.045em | Page titles, one short statement. |
| `headline-lg` | `type-headline-lg` | Inter Tight | 42px → 76px | 600 | 0.94 | -0.045em | Section headings. |
| `headline-md` | `type-headline-md` | Inter Tight | 26px → 36px | 600 | 1 | -0.045em | Card and plan titles. |
| `body-lg` | `type-body-lg` | Inter Tight | 17px → 21px | 500 | 1.42 | 0 | Lead paragraph. |
| `body-md` | `type-body-md` | Inter Tight | 17px | 400 | 1.4 | 0 | Running text. |
| `label-md` | `type-label-md` | Inter Tight | 15px → 19px | 600 | 1.1 | 0 | Buttons and navigation. |
| `label-sm` | `type-label-sm` | Inter Tight | 14px → 15px | 500 | 1.3 | 0 | Captions, log lines and units beside a number. |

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
| `state-change` | 300ms | `cubic-bezier(.65,0,.35,1)` | `duration-(--duration-state-change) ease-state-change` | Colour and border feedback on controls. |
| `surface-enter` | 550ms | `cubic-bezier(.65,0,.35,1)` | `duration-(--duration-surface-enter) ease-surface-enter` | A knob crossing its switch, or the light moving to another panel. |
| `entrance` | 900ms | `cubic-bezier(.16,1,.3,1)` | `duration-(--duration-entrance) ease-entrance` | A heading sliding up from behind an edge, once. |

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
- Lime means on: one lit thing per group, never decoration.
- Depth is a hard shadow cut at an angle, or a sheen of two or three flat greys at 114 degrees; never a soft glow.

## Customising the landing page

Pass these props where the page renders it (`app/page.tsx` in Next.js, `src/App.tsx` in Vite, `src/App.vue` in Vue, `src/pages/index.astro` in Astro, `src/app/app.ts` in Angular).

| Prop | Type | Default | What it changes |
| --- | --- | --- | --- |
| `brand` | `string` | `"Void Security"` | The brand name in texts and labels. The metal letters of the film and the wordmark in the navbar are drawn and stay VOID. |
| `cta` | `string` | `"Start with"` | The label of the main button; the chosen plan's name follows it. |
| `href` | `string` | `"#contact"` | Where the main button leads. |
| `media` | `string` | `"/templates-media/void"` | Folder of the film and pictures (the files in media.lock.json). |
| `onAction` | `(plan: string) => void` | — | Called with the chosen plan when the main button is pressed, before the link is followed. |

Headlines, sections, prices and other texts are written in `render` in `void-core.ts` (`.js` in JavaScript); keep line breaks and lengths close to the original so the composition holds. The prices, people and numbers in it are placeholders: replace them before you publish.

**Media.** `media.lock.json` lists the film and pictures with their checksums, and `node scripts/fetch-media.mjs` (which `dev` and `build` run first) downloads them into `public/templates-media/void/`. They are ignored by Git; the stills the page needs without them are committed. To use your own pictures, put a folder with the same file names under `public/` and pass it as `media`. Fonts live in `public/fonts/`. `NOTICE` says where both come from.

## Do's and Don'ts

- Do keep body text and its background at WCAG AA contrast (4.5:1); the token pairs in the front matter meet it.
- Do build new pages from the tokens and the `type-*` classes so they match the first screen.
- Don't load fonts from a third-party CDN; add new families to `public/fonts/` with their licence.
- Don't introduce new colours, radii or easings without adding them to the tokens here and in the theme.
- Don't fade a heading in; it slides from behind an edge.
- Don't put white text on lime or on the lit wall.

## Page reference

How the Void Security landing page is built, section by section.

### The story, by scroll

1. **Arrival.** The page opens on the navbar's capsule and the switch, alone in the dark. A lime line parts, the wall opens between them and the light swings on. Any input ends it at once.
2. **Hero.** The first screen holds still while the visitor scrolls, drags the switch, clicks it, or uses its keys: all four move the same film (101 frames) and the same knob. Two threats enter the O; at the end it glows. When the film rests on a dense screen, it eases onto the nearest frame and loads that one frame at full size.
3. **About.** One statement on the lit wall, with the letters bolted to it. It holds still long enough to be read.
4. **The crossing.** The edge of the light leaves the wall at an angle, a little later on the letters' faces than behind them. The O flares once in the dark. The light then comes back across Features, and each text appears once the edge has passed it.
5. **Features.** Five switches and a log of last night. Throwing a switch filters the log to its duty; lines arrive in turn and get a lime mark.
6. **Pricing.** Three slabs of metal in one dark panel. The light falls on the chosen one and its ring turns a notch. It is a real radio group, prices roll between monthly and yearly, and the main button names the plan.
7. **Footer.** One line.

### Measures

- The hero is drawn on a board of 1600 by 1000 units; one unit is 1/1600 of the page's width. The scene has its own wall and fills the screen at every shape. Below 5:4 the controls move onto a dark sheet at the bottom.
- The edge of the light always leans .446 across for each unit down, in the hero, the wall and Features.
- Navigation is a white capsule that opens to three links; a lime key slides to the section in view. On a phone it sits at the bottom and arrives after the hero.
- Every switch is a real control: the hero's is a range, the duties are toggle buttons, yearly billing is a switch.

### Without motion, script or film

With reduced motion, or without JavaScript, nothing is pinned or hidden: the page is a complete still document, with the whole log and the last picture of the scene, and the switch shows its two ends. Without the film (offline, or data saving) scrolling still works, and the two stills take its place. The full-size frames are only ever an improvement: where they are missing, the film's own frame stays.

The word VOID in the film and the wordmark in the capsule are drawn; the `brand` prop changes the texts and labels.
