---
version: "alpha"
name: "Ritaglio"
description: "A paper-cut animation studio on black: two huge words beside a cut-paper swimming pool whose pieces move in stop-motion and can be picked up."
colors:
  background: "#0e0d0c"
  foreground: "#f3ecdc"
  primary: "#f3ecdc"
  primary-foreground: "#0e0d0c"
  secondary: "#e9462f"
  secondary-foreground: "#0e0d0c"
  muted: "#161513"
  muted-foreground: "#c1bbae"
  card: "#161513"
  card-foreground: "#f3ecdc"
  border: "#33312d"
  ring: "#f5c63c"
typography:
  display:
    fontFamily: "Archivo"
    fontSize: "178px"
    fontWeight: 900
    lineHeight: 0.92
    letterSpacing: "-0.035em"
    fontVariation: "'wdth' 125"
  headline-lg:
    fontFamily: "Archivo"
    fontSize: "72px"
    fontWeight: 900
    lineHeight: 0.95
    letterSpacing: "-0.03em"
    fontVariation: "'wdth' 125"
  headline-md:
    fontFamily: "Archivo"
    fontSize: "20px"
    fontWeight: 700
    lineHeight: 1.15
    fontVariation: "'wdth' 125"
  body-lg:
    fontFamily: "Archivo"
    fontSize: "17px"
    fontWeight: 400
    lineHeight: 1.42
  body-md:
    fontFamily: "Archivo"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.5
  label-md:
    fontFamily: "Archivo"
    fontSize: "15px"
    fontWeight: 700
    lineHeight: 1
    fontVariation: "'wdth' 125"
  label-sm:
    fontFamily: "Archivo"
    fontSize: "12px"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "0.05em"
    fontVariation: "'wdth' 125"
  phone:
    display:
      fontFamily: "Archivo"
      fontSize: "80px"
      fontWeight: 900
      lineHeight: 0.92
      letterSpacing: "-0.035em"
      fontVariation: "'wdth' 125"
    headline-lg:
      fontFamily: "Archivo"
      fontSize: "40px"
      fontWeight: 900
      lineHeight: 0.95
      letterSpacing: "-0.03em"
      fontVariation: "'wdth' 125"
    headline-md:
      fontFamily: "Archivo"
      fontSize: "16px"
      fontWeight: 700
      lineHeight: 1.15
      fontVariation: "'wdth' 125"
    body-lg:
      fontFamily: "Archivo"
      fontSize: "15px"
      fontWeight: 400
      lineHeight: 1.42
    label-md:
      fontFamily: "Archivo"
      fontSize: "13px"
      fontWeight: 700
      lineHeight: 1
      fontVariation: "'wdth' 125"
rounded:
  sm: "2px"
  control: "99px"
  surface: "10px"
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
    duration: "150ms"
    delay: "0ms"
    timingFunction: "ease-out"
  surface-enter:
    duration: "240ms"
    delay: "0ms"
    timingFunction: "steps(3, end)"
  entrance:
    duration: "480ms"
    delay: "0ms"
    timingFunction: "steps(4, end)"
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

# Ritaglio: a paper-cut animation studio, first screen

> The design system of the Ritaglio hero, carried to every page of the site. The YAML front matter is the normative token set in the open DESIGN.md format (`version: alpha`); `app/theme.css` or `src/theme.css` or `src/styles/theme.css` holds the same tokens as CSS variables and a Tailwind v4 theme, imported by `app/globals.css` or `src/index.css` or `src/styles/global.css` or `src/styles.css`. Change a token in both places.

## Overview

Build the first screen of "Ritaglio", a stop-motion studio in Bologna that cuts its films out of paper. One screen, no scroll. A black field with an oval tag, two huge words and a button; beside it, the film on the table right now, a swimming pool made of cut paper whose loose pieces move in stop-motion and can be picked up.

The hero is the first screen: `components/Ritaglio.tsx` in Next.js, `src/components/Ritaglio.tsx` in Vite, `src/components/Ritaglio.vue` in Vue, `src/components/Ritaglio.astro` in Astro, `src/app/components/ritaglio.ts` in Angular (`.jsx` in JavaScript; each a thin wrapper around `ritaglio-core.ts` beside it, `.js` in JavaScript, which holds the markup, the CSS and the scene). Everything after it is built from the tokens below, so a second page reads as the same site: a paper-cut animation studio. Cream Archivo at its widest on black, cut-paper shapes with soft shadows, a tomato tag and stop-motion movement.

## Colors

| Token | Value | CSS variable | Tailwind | Use |
| --- | --- | --- | --- | --- |
| `background` | `#0e0d0c` | `--background` | `bg-background` | Page background for every section after the hero. |
| `foreground` | `#f3ecdc` | `--foreground` | `text-foreground` | Body text and headings on the background. |
| `primary` | `#f3ecdc` | `--primary` | `bg-primary` | Cream paper: the main button and the headline letters. |
| `primary-foreground` | `#0e0d0c` | `--primary-foreground` | `text-primary-foreground` | Text and icons on primary. |
| `secondary` | `#e9462f` | `--secondary` | `bg-secondary` | Tomato: the tilted tag and small marks. |
| `secondary-foreground` | `#0e0d0c` | `--secondary-foreground` | `text-secondary-foreground` | Text and icons on secondary. |
| `muted` | `#161513` | `--muted` | `bg-muted` | Alternate section background, quiet panels and inputs. |
| `muted-foreground` | `#c1bbae` | `--muted-foreground` | `text-muted-foreground` | Captions, metadata and secondary text on the background. |
| `card` | `#161513` | `--card` | `bg-card` | Raised surfaces: cards, popovers, dialogs. |
| `card-foreground` | `#f3ecdc` | `--card-foreground` | `text-card-foreground` | Text on card. |
| `border` | `#33312d` | `--border` | `border-border` | Hairlines, dividers and input borders. |
| `ring` | `#f5c63c` | `--ring` | `ring-ring` | Butter yellow: focus, numbers, the asterisk. |

## Typography

- **Display** (`font-display`): Archivo, self-hosted in `public/fonts/archivo/` (OFL-1.1). Fallback: `"Helvetica Neue", Arial, sans-serif`.
- **Body** (`font-sans`): Archivo, self-hosted in `public/fonts/archivo/` (OFL-1.1). Fallback: `"Helvetica Neue", Arial, sans-serif`.
- **Mono** (`font-mono`): the system monospace, `ui-monospace, SFMono-Regular, Menlo, monospace`. Nothing to download.

Each level is a utility class (`type-<level>`) that sets family, size, line height, tracking and weight together; `text-<level>` sets the size alone. Sizes are fluid between the phone value (390px wide) and the desktop value (1440px).

| Level | Class | Family | Size (phone → desktop) | Weight | Line height | Tracking | Use |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `display` | `type-display` | Archivo ('wdth' 125) | 80px → 178px | 900 | 0.92 | -0.035em | Page titles. |
| `headline-lg` | `type-headline-lg` | Archivo ('wdth' 125) | 40px → 72px | 900 | 0.95 | -0.03em | Section headings. |
| `headline-md` | `type-headline-md` | Archivo ('wdth' 125) | 16px → 20px | 700 | 1.15 | 0 | Film titles. |
| `body-lg` | `type-body-lg` | Archivo | 15px → 17px | 400 | 1.42 | 0 | Lead line. |
| `body-md` | `type-body-md` | Archivo | 15px | 400 | 1.5 | 0 | Running text. |
| `label-md` | `type-label-md` | Archivo ('wdth' 125) | 13px → 15px | 700 | 1 | 0 | Buttons and nav. |
| `label-sm` | `type-label-sm` | Archivo ('wdth' 125) | 12px | 600 | 1.2 | 0.05em | Tags. Uppercase. |

## Layout

- Spacing steps of 4px: `xs` 4px, `sm` 8px, `md` 16px, `lg` 24px, `xl` 40px, `2xl` 64px (Tailwind's own scale, `p-1` = 4px, covers these).
- Side gutter `px-gutter`: 20px on a phone to 44px at 1440px. Section rhythm `py-section`: 64px to 120px.
- Content width `max-w-content` (1200px), centred with `mx-auto`.

## Shapes

| Token | Value | Tailwind | Use |
| --- | --- | --- | --- |
| `sm` | 2px | `rounded-sm` | Small marks, tags, thumbnails. |
| `control` | 99px | `rounded-control` | Buttons, inputs, chips. |
| `surface` | 10px | `rounded-surface` | Cards, panels, dialogs. |
| `full` | 9999px | `rounded-full` | Avatars, dots, round icon buttons. |

## Motion

| Token | Duration | Easing | Tailwind | Use |
| --- | --- | --- | --- | --- |
| `state-change` | 150ms | `ease-out` | `duration-(--duration-state-change) ease-state-change` | Hover, press and focus feedback on controls. |
| `surface-enter` | 240ms | `steps(3, end)` | `duration-(--duration-surface-enter) ease-surface-enter` | Menus, popovers and panels appearing. |
| `entrance` | 480ms | `steps(4, end)` | `duration-(--duration-entrance) ease-entrance` | A heading or block arriving once, as the hero's copy does. |

`animate-entrance` lifts a block into place once, with the `entrance` timing. Use it as `motion-safe:animate-entrance`, animate only `transform` and `opacity`, and never loop. Under `prefers-reduced-motion: reduce` nothing moves: the theme turns `animate-entrance` off and the hero shows its finished frame. Sound is off unless the hero's `sound` prop is set.

## Components

The front matter's `components` entries are the contract. The starter's `components/ui/button.tsx` (`.jsx` in JavaScript) in Next.js, `src/components/ui/button.tsx` (`.jsx` in JavaScript) in Vite, `src/components/ui/Button.vue` in Vue, `src/components/ui/Button.astro` in Astro, `src/app/components/ui/button.ts` in Angular already follows it: `bg-primary text-primary-foreground rounded-control`, with `variant="outline"` and `variant="ghost"` for quieter actions.

- **Primary button:** `bg-primary text-primary-foreground type-label-md rounded-control h-11 px-5`, hover `bg-primary/90`, focus `ring-2 ring-ring ring-offset-2`. One per section.
- **Secondary button:** `bg-secondary text-secondary-foreground`, same size and shape.
- **Outline button and inputs:** `bg-background text-foreground border border-border rounded-control h-11`.
- **Card:** `bg-card text-card-foreground rounded-surface p-6`; separate cards with space or a `border-border` hairline before reaching for a shadow.
- **Section:** `bg-background` by default, `bg-muted` to set one apart; inside, `max-w-content mx-auto px-gutter py-section`.
- **Caption and metadata:** `type-label-sm text-muted-foreground`.

## Building the rest of the site

- Keep the hero as the first screen and change its words through its props (below), not by editing the component's internals.
- Section headings use `type-headline-lg`, sub-headings `type-headline-md`, running text `type-body-md` at most 68 characters wide (`max-w-prose`).
- Use only the colour tokens. `primary` is for actions and the one highlight per screen, never for large backgrounds.
- Stack sections with `py-section`; alternate `bg-background` and `bg-muted` rather than adding borders between them.
- New components reuse `rounded-control` for anything clickable and `rounded-surface` for anything that contains content.
- Every interactive element has a visible focus state (`focus-visible:ring-2 ring-ring`) and a hit area of at least 44px.
- Motion is stop-motion: things jump between a few poses (`steps()`), they never glide.
- Paper is the material: cream letters with paper grain, cut shapes with small soft shadows, flat colours on black; small text at normal width, everything loud at width 125.

## Customising the hero

`components/Ritaglio.tsx` in Next.js, `src/components/Ritaglio.tsx` in Vite, `src/components/Ritaglio.vue` in Vue, `src/components/Ritaglio.astro` in Astro, `src/app/components/ritaglio.ts` in Angular (`.jsx` in JavaScript; each a thin wrapper around `ritaglio-core.ts` beside it, `.js` in JavaScript, which holds the markup, the CSS and the scene) takes these props. Pass them where the page renders it (`app/page.tsx` in Next.js, `src/App.tsx` in Vite, `src/App.vue` in Vue, `src/pages/index.astro` in Astro, `src/app/app.ts` in Angular). Pictures live in `public/design/websites/` (see `NOTICE`: their licence is not yet confirmed); fonts in `public/fonts/`.

| Prop | Type | Default | What it changes |
| --- | --- | --- | --- |
| `brand` | `string` | `"Ritaglio"` | the wordmark |
| `tag` | `string` | `"Paper-cut / animation studio"` | the oval tag, " / " breaks the line |
| `line1` | `string` | `"paper"` | the headline's first word(s) |
| `line2` | `string` | `"Moves"` | the headline's second word(s) |
| `lede` | `string` | `"A stop-motion studio in Bologna. Every film is cut from paper and moved by hand, twelve frames a second."` | the line under it |
| `cta` | `string` | `"Watch the reel"` | the button |
| `accent` | `string` | `"#e9462f"` | the colour of the oval tag |
| `fps` | `number` | `12` | poses a second, 6 to 14 |
| `pool` | `string` | `` `${BASE}pool.webp` `` | the sheet the film lies on |
| `swimmer` | `string` | `` `${BASE}swimmer.webp` `` | the six cut-outs (transparent) |
| `floater` | `string` | `` `${BASE}floater.webp` `` | the six cut-outs (transparent) |
| `diver` | `string` | `` `${BASE}diver.webp` `` | the six cut-outs (transparent) |
| `ball` | `string` | `` `${BASE}ball.webp` `` | the six cut-outs (transparent) |
| `ring` | `string` | `` `${BASE}ring.webp` `` | the six cut-outs (transparent) |
| `umbrella` | `string` | `` `${BASE}umbrella.webp` `` | the six cut-outs (transparent) |
| `lido` | `string` | `` `${BASE}lido.webp` `` | three square stills for the film list |
| `market` | `string` | `` `${BASE}market.webp` `` | three square stills for the film list |
| `parade` | `string` | `` `${BASE}parade.webp` `` | three square stills for the film list |
| `sound` | `boolean` | `false` | a tiny paper tap when a piece lands |
| `onCta` | `() => void` | — | called when the button is pressed |

```tsx
<Ritaglio />
<Ritaglio line1="made by" line2="Hand" accent="#f5c63c" fps={8} />
```

`sound` is off by default. Turn it on only if the site owner wants interface sounds; even then the hero stays silent until the visitor interacts, and always when `<html data-cd-mute="1">`.

## Do's and Don'ts

- Do keep body text and its background at WCAG AA contrast (4.5:1); the token pairs in the front matter meet it.
- Do build new pages from the tokens and the `type-*` classes so they match the first screen.
- Don't load fonts from a third-party CDN; add new families to `public/fonts/` with their licence.
- Don't introduce new colours, radii or easings without adding them to the tokens here and in the theme.

## Hero reference

The full brief of the Ritaglio hero: how its first screen is built, layer by layer.

### The pictures (all hand-cut paper collage, felt-like matte paper, visible fibres, uneven scissor edges, small soft shadows between layers, naive children's-book figures with very simple faces, flat colours)

1. `pool.webp` (portrait 2:3, 1024 px wide): "Top-down view of an outdoor swimming pool made entirely as a hand-cut paper collage, photographed flat from directly above in soft even daylight. A large sheet of matte turquoise-blue paper is the water and fills the frame. A few short wavy strips of lighter blue paper as ripples near the edges; one lane rope straight across the lower third made of alternating tomato-red and cream paper discs; along the top edge a band of pale butter-yellow paper cut into square tiles; a small red-and-cream striped paper towel on the tiles top right. No people, no text. The middle of the water is empty."
2. Six loose pieces, generated together on a TRANSPARENT background in a 3 by 2 grid with wide gaps, then cut apart into separate transparent files: `swimmer` (front crawl, body horizontal pointing left, red-and-cream striped swimsuit, yellow cap), `floater` (on her back, arms wide, pink cap, navy swimsuit), `diver` (upright, both arms straight up, mint swimsuit, red cap), `ball` (beach ball, red, yellow, cream), `ring` (red-and-cream lifebuoy), `umbrella` (sun umbrella from above, yellow and cream).
3. Three 360 px square stills for the film list: `lido` (a crop of the pool with swimmer, ball, ring on it), `market` (night market: navy sheet, two rows of paper lanterns, three stalls with striped awnings, figures with baskets, a cream crescent moon), `parade` (five children on paper bicycles on butter yellow, bunting, one cream flag).

### Layout at 1440 × 900

- Ground #0e0d0c. Right 40% of the width, full height: the pool sheet (object-fit cover, anchored to the top). Left 60%: the black field, padding 3.3% of the width.
- Pieces on the sheet, centre in % of the sheet and width in % of its width: umbrella 21/10.5 w37, diver 70/18.5 w12.5 (standing on the tile edge), swimmer 50/38.5 w47, floater 29/62 w45, ball 77/60 w25, ring 70/89 w29 (below the rope). Bottom left of the sheet, a cream paper label turned −2°: **LIDO** · FRAME 0031 · 12 FPS, the number counting every pose.
- Nav (86 px): a tomato square turned −6° + "Ritaglio" (Archivo 800, width 125, 18 px); links Films, Workshop, Studio (13 px, cream 60%); outlined pill "Commission a film".
- Middle, left aligned: a tomato (#e9462f) ellipse turned −4° with two centred lines "PAPER-CUT / ANIMATION STUDIO" (Archivo 600 width 125, 12 px, +5% tracking, cream). Under it the headline, two lines: "paper" / "Moves" in Archivo 900 at width 125, 178 px, line-height .92, tracking −3.5%, cream #f3ecdc. A butter-yellow (#f5c63c) six-arm asterisk, 60 px, floats at the headline's top right.
- Under the headline, one row: "A stop-motion studio in Bologna. Every film is cut from paper and moved by hand, twelve frames a second." (17 px / 1.42, cream 78%, max 430 px) and the button: cream pill, black text "▶ Watch the reel" (Archivo 700 width 125, 15 px).
- Bottom strip, hairline on top (cream 16%), three columns divided by hairlines: a 63 px square still turned −2° / +1.5°, then a yellow number (01, 02, 03), a title (Archivo 700 width 125, 14 px) and a grey line: Lido, "4 min · on the table now"; Night market, "7 min · 2025"; The parade, "11 min · 2024".
- Behind everything on the black, a giant asterisk in #161513 (490 px) bleeding off the bottom right of the field.

One typeface only: Archivo (variable, width 62–125, weight 400–900). Small text at normal width, everything loud at width 125.

### Motion: stop-motion, never a glide

A clock ticks 12 times a second (prop `fps`, 6–14). On every tick each piece is PUT at a new place and held; there are no transitions on the pieces. Poses are held for two ticks ("on twos").

- Swimmer: lengths. 60 ticks across (22% of the sheet width each side of the middle), body rocking ±3° and ±0.45% every stroke, a 12-tick pause at the wall in which it flips, 60 ticks back.
- Diver: every 48 ticks a hop of 8 poses (up to 3.6% of the width, with a small lean).
- Floater: drifts a little and turns 2.5° every third tick. Lifebuoy: −4° every third tick. Umbrella: sways ±3°. Ball: bobs and turns 6° per pose.
- The performance, every 16 s: the ball is lifted (4 ticks: scale to 1.06, its shadow goes from 1 px / 1.4 px / blur 0.7 to 6 px / 10 px / blur 7), carried 14% to the left in 12 steps, put down; later carried back.
- Shadows are `drop-shadow` on a wrapper that is only translated; the picture inside it is rotated and flipped, so the light always comes from the top left.
- The pointer is a hand: the piece under it lifts; drag it and it follows, read once a tick (stepped), and it stays where you put it. A paper tap (45 ms of band-passed noise, peak 0.045) when it lands. After 6 quiet seconds it is lifted and stepped back home, and the performance resumes.
- The asterisk turns 30° every 0.4 s (`steps(12)`, 4.8 s a turn). The headline arrives once: each letter falls 0.5 em with its own slant (−9°…+10°) in 5 held steps over 0.42 s, 85 ms apart.
- Paused off screen and in a hidden tab. Reduced motion: one finished frame, no entrance; pieces can still be lifted and moved (changes show at once).
- Keyboard: every piece is a button ("Move the beach ball"); focus lifts it and shows a dashed box, arrows move it 3%, Enter or Space makes it hop.

### Phone (390 × 844)

Nav 58 px (brand + the outlined pill, links hidden). The sheet lies across the full width under it, 332 px tall, anchored to the top (tiles visible), pieces re-laid for a wide sheet: umbrella 14/22 w24, diver 84/30 w7.5, swimmer 50/49 w31 (lane ±30%), floater 20/72 w29, ball 73/77 w15, ring 91/80 w17; the label moves to the bottom right. The tag overlaps the sheet's bottom edge on the left. Headline 80 px with the asterisk beside "paper"; the line, then the button, stacked; one film row (01 Lido) under a hairline.

### Colours

Black #0e0d0c · cream #f3ecdc · tomato #e9462f · butter #f5c63c · pool #1fa5ba · watermark #161513.
