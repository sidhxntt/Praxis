---
version: "alpha"
name: "Verde S"
description: "A sports car launch: the camera walks round a green car, the visitor presses Start and follows it down a pale road, and it drives into the light that opens on its instruments."
colors:
  background: "#f3f3f3"
  foreground: "#07130e"
  primary: "#0c3b26"
  primary-foreground: "#ffffff"
  secondary: "#e6fdef"
  secondary-foreground: "#0b2e1f"
  muted: "#e4ebe7"
  muted-foreground: "#43534b"
  card: "#ffffff"
  card-foreground: "#07130e"
  border: "#c9d2cc"
  ring: "#0f6b3f"
typography:
  display:
    fontFamily: "Inter Tight"
    fontSize: "184px"
    fontWeight: 600
    lineHeight: 0.82
    letterSpacing: "-0.075em"
  headline-lg:
    fontFamily: "Inter Tight"
    fontSize: "68px"
    fontWeight: 500
    lineHeight: 0.98
    letterSpacing: "-0.055em"
  headline-md:
    fontFamily: "Inter Tight"
    fontSize: "30px"
    fontWeight: 500
    lineHeight: 1.15
    letterSpacing: "-0.05em"
  body-lg:
    fontFamily: "Inter Tight"
    fontSize: "19px"
    fontWeight: 400
    lineHeight: 1.42
    letterSpacing: "-0.02em"
  body-md:
    fontFamily: "Inter Tight"
    fontSize: "17px"
    fontWeight: 400
    lineHeight: 1.4
    letterSpacing: "-0.015em"
  label-md:
    fontFamily: "Inter Tight"
    fontSize: "18px"
    fontWeight: 500
    lineHeight: 1.3
    letterSpacing: "-0.03em"
  label-sm:
    fontFamily: "Inter Tight"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.4
    letterSpacing: "-0.01em"
  phone:
    display:
      fontFamily: "Inter Tight"
      fontSize: "76px"
      fontWeight: 600
      lineHeight: 0.82
      letterSpacing: "-0.075em"
    headline-lg:
      fontFamily: "Inter Tight"
      fontSize: "38px"
      fontWeight: 500
      lineHeight: 0.98
      letterSpacing: "-0.055em"
    headline-md:
      fontFamily: "Inter Tight"
      fontSize: "22px"
      fontWeight: 500
      lineHeight: 1.15
      letterSpacing: "-0.05em"
    body-lg:
      fontFamily: "Inter Tight"
      fontSize: "17px"
      fontWeight: 400
      lineHeight: 1.42
      letterSpacing: "-0.02em"
    label-md:
      fontFamily: "Inter Tight"
      fontSize: "15px"
      fontWeight: 500
      lineHeight: 1.3
      letterSpacing: "-0.03em"
rounded:
  sm: "8px"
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
    duration: "200ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(.16,1,.3,1)"
  surface-enter:
    duration: "500ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(.16,1,.3,1)"
  entrance:
    duration: "1000ms"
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

# Verde S · landing page for a sports car

> The design system of the Verde S landing page, carried to every page of the site. The YAML front matter is the normative token set in the open DESIGN.md format (`version: alpha`); `app/theme.css` or `src/theme.css` or `src/styles/theme.css` holds the same tokens as CSS variables and a Tailwind v4 theme, imported by `app/globals.css` or `src/index.css` or `src/styles/global.css` or `src/styles.css`. Change a token in both places.

## Overview

A green car on a dark rock, seen from the side, then from behind on an endless pale road. The visitor decides when it leaves: scroll, or press Start. Everything on the page is something you could read at speed: few words, large figures, one yellow needle. The car, its versions and every figure are fictional placeholders.

The home page is one component: `components/Turbo.tsx` in Next.js, `src/components/Turbo.tsx` in Vite, `src/components/Turbo.vue` in Vue, `src/components/Turbo.astro` in Astro, `src/app/components/turbo.ts` in Angular (`.jsx` in JavaScript; each a thin wrapper around `turbo-core.ts` beside it, `.js` in JavaScript, which holds the markup, the CSS and the film, with `template-kit` for starting and stopping it). Every other page is built from the tokens below, so the second page reads as the same site: fast, dry and exact. Deep racing green on pale grey panels, one tight grotesque from huge posters to small readings, full pills for controls, soft instrument-like panels, and yellow only for what is being read in the dark.

## Colors

Two more colours belong to the landing page: night `#050c09`, the ground of the instrument cluster, and signal yellow `#fffd7f`, which is only for needles and readings on that dark ground. Neither is a token, and yellow never appears on a light one.

| Token | Value | CSS variable | Tailwind | Use |
| --- | --- | --- | --- | --- |
| `background` | `#f3f3f3` | `--background` | `bg-background` | Panel grey, the material of the dashboard and the pricing section, for every page. |
| `foreground` | `#07130e` | `--foreground` | `text-foreground` | Body text and headings on the background. |
| `primary` | `#0c3b26` | `--primary` | `bg-primary` | Racing green: primary buttons, the selected state, the section in view. |
| `primary-foreground` | `#ffffff` | `--primary-foreground` | `text-primary-foreground` | Text and icons on primary. |
| `secondary` | `#e6fdef` | `--secondary` | `bg-secondary` | Mint, the light on the horizon: secondary buttons and chips. |
| `secondary-foreground` | `#0b2e1f` | `--secondary-foreground` | `text-secondary-foreground` | Text and icons on secondary. |
| `muted` | `#e4ebe7` | `--muted` | `bg-muted` | Alternate section background, quiet panels and inputs. |
| `muted-foreground` | `#43534b` | `--muted-foreground` | `text-muted-foreground` | Captions, metadata and secondary text on the background. |
| `card` | `#ffffff` | `--card` | `bg-card` | Raised surfaces: cards, popovers, dialogs. |
| `card-foreground` | `#07130e` | `--card-foreground` | `text-card-foreground` | Text on card. |
| `border` | `#c9d2cc` | `--border` | `border-border` | Hairlines above a row of figures, and card edges. |
| `ring` | `#0f6b3f` | `--ring` | `ring-ring` | Keyboard focus ring. |

## Typography

- **Display** (`font-display`): Inter Tight, self-hosted in `public/fonts/inter-tight/` (OFL-1.1). Fallback: `ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`.
- **Body** (`font-sans`): Inter Tight, self-hosted in `public/fonts/inter-tight/` (OFL-1.1). Fallback: `ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`.
- **Mono** (`font-mono`): the system monospace, `ui-monospace, SFMono-Regular, Menlo, monospace`. Nothing to download.

Each level is a utility class (`type-<level>`) that sets family, size, line height, tracking and weight together; `text-<level>` sets the size alone. Sizes are fluid between the phone value (390px wide) and the desktop value (1440px).

| Level | Class | Family | Size (phone → desktop) | Weight | Line height | Tracking | Use |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `display` | `type-display` | Inter Tight | 76px → 184px | 600 | 0.82 | -0.075em | A name as a poster, one or two words. |
| `headline-lg` | `type-headline-lg` | Inter Tight | 38px → 68px | 500 | 0.98 | -0.055em | Page titles and section headings. |
| `headline-md` | `type-headline-md` | Inter Tight | 22px → 30px | 500 | 1.15 | -0.05em | Card titles and figures in a table. |
| `body-lg` | `type-body-lg` | Inter Tight | 17px → 19px | 400 | 1.42 | -0.02em | Lead paragraph. |
| `body-md` | `type-body-md` | Inter Tight | 17px | 400 | 1.4 | -0.015em | Running text. |
| `label-md` | `type-label-md` | Inter Tight | 15px → 18px | 500 | 1.3 | -0.03em | Buttons and navigation. |
| `label-sm` | `type-label-sm` | Inter Tight | 14px | 400 | 1.4 | -0.01em | The name above a figure, and captions. |

## Layout

- Spacing steps of 4px: `xs` 4px, `sm` 8px, `md` 16px, `lg` 24px, `xl` 40px, `2xl` 64px (Tailwind's own scale, `p-1` = 4px, covers these).
- Side gutter `px-gutter`: 20px on a phone to 44px at 1440px. Section rhythm `py-section`: 64px to 120px.
- Content width `max-w-content` (1200px), centred with `mx-auto`.

## Shapes

| Token | Value | Tailwind | Use |
| --- | --- | --- | --- |
| `sm` | 8px | `rounded-sm` | Small marks, tags, thumbnails. |
| `control` | 999px | `rounded-control` | Buttons, inputs, chips. |
| `surface` | 30px | `rounded-surface` | Cards, panels, dialogs. |
| `full` | 9999px | `rounded-full` | Avatars, dots, round icon buttons. |

## Motion

| Token | Duration | Easing | Tailwind | Use |
| --- | --- | --- | --- | --- |
| `state-change` | 200ms | `cubic-bezier(.16,1,.3,1)` | `duration-(--duration-state-change) ease-state-change` | Hover, press and focus feedback on controls. |
| `surface-enter` | 500ms | `cubic-bezier(.16,1,.3,1)` | `duration-(--duration-surface-enter) ease-surface-enter` | A panel or a set of figures replacing another. |
| `entrance` | 1000ms | `cubic-bezier(.16,1,.3,1)` | `duration-(--duration-entrance) ease-entrance` | The page's title rising 14px into place, once. |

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
- Figures are `type-headline-md` with tabular numbers and their name above in `type-label-sm`, in one row under a hairline.
- A reading moves once, when it is reached: a needle sweeps, a bar fills, a line draws. Then it stays still.

## Customising the landing page

Pass these props where the page renders it (`app/page.tsx` in Next.js, `src/App.tsx` in Vite, `src/App.vue` in Vue, `src/pages/index.astro` in Astro, `src/app/app.ts` in Angular).

| Prop | Type | Default | What it changes |
| --- | --- | --- | --- |
| `brand` | `string` | `"Verde S"` | The car's name in titles and texts; the poster in About sets its first word above the rest. The drawn wordmark and the three versions keep theirs. |
| `cta` | `string` | `"Reserve the"` | The label of the main button; the chosen version's name follows it. |
| `href` | `string` | `"#contact"` | Where the main button leads. |
| `media` | `string` | `"/templates-media/turbo"` | Folder of the film and pictures (the files in media.lock.json). |
| `onAction` | `(version: string) => void` | — | Called with the chosen version when the main button is pressed, before the link is followed. |

Headlines, sections, prices and other texts are written in `render` in `turbo-core.ts` (`.js` in JavaScript); keep line breaks and lengths close to the original so the composition holds. The prices, people and numbers in it are placeholders: replace them before you publish.

**Media.** `media.lock.json` lists the film and pictures with their checksums, and `node scripts/fetch-media.mjs` (which `dev` and `build` run first) downloads them into `public/templates-media/turbo/`. They are ignored by Git; the stills the page needs without them are committed. To use your own pictures, put a folder with the same file names under `public/` and pass it as `media`. Fonts live in `public/fonts/`. `NOTICE` says where both come from.

## Do's and Don'ts

- Do keep body text and its background at WCAG AA contrast (4.5:1); the token pairs in the front matter meet it.
- Do build new pages from the tokens and the `type-*` classes so they match the first screen.
- Don't load fonts from a third-party CDN; add new families to `public/fonts/` with their licence.
- Don't introduce new colours, radii or easings without adding them to the tokens here and in the theme.
- Don't use yellow for buttons, links or text on light grounds; it is the needle's colour.

## Page reference

How the Verde S landing page is built, section by section.

### The story, by scroll

1. **Hero.** The first screen holds still while a film plays under the scroll. In the first third the camera walks round the car to its back. Then it waits at the line: the film rests on a sharp still and a white Start button appears. From there the car pulls away, slowly and then evenly, while a claim arrives word by word, the dial turns, the seconds count and a small table lists the figures. "Scroll down" plays the walk to the line; Start plays the drive; Escape returns to the top.
2. **About.** The name as a poster, two lines cut by thin speed lines, with the car driving across it. It holds still long enough to be read.
3. **The crossing.** Light comes down from the horizon until it is everything. Inside it the road runs on and the car drives away down it; then the first marks of the big dial appear in green ink, exactly where the lit dial will stand. The light shrinks back to a glow above the instruments.
4. **Features.** An instrument cluster in the dark: a needle for power, a needle for grip, eight bars for the gears and a green light for the charge. Each switches on once, when it is reached.
5. **Pricing.** The same road from above with three stops. It is a real radio group: arrow keys work, and the small car drives to the chosen stop, forwards or in reverse, while its figures and the main button change with it. On a phone the road turns upright.
6. **Footer.** One line.

### Measures

- The hero is drawn on a board of 1600 by 1000 units. The picture always fills the screen and crops only sky; the instruments over it always fit inside the screen. The two scales are the same at 1600 by 1000.
- The film's frames are unevenly spaced: every one in the turn and the launch, every sixth on the open road, hardly any while the car waits. Scroll maps to the frame's number, not to its place in the list. When the visitor stops, the film settles on a whole frame.
- On the open road the yellow marks are drawn live over the film in true perspective, because they pass faster than the film has frames for.
- Navigation is a pale pill at the top with the section in view on green; it shrinks a little on the way down. On a phone it moves to the bottom and arrives after the hero, whose picture starts as a wide frame and opens to the full screen.

### Without motion, script or film

With reduced motion, or without JavaScript, nothing is pinned or hidden: the hero shows the first and the last picture one under the other with the claim's figures, and the page is a complete still document. Without the film (offline, or data saving) scrolling still works, and three stills of the car take its place.
