---
version: "alpha"
name: "Nocturne"
description: "A streaming service whose film is already playing: one picture fills the page and moves like a dolly shot under a floating interface."
colors:
  background: "#0b101c"
  foreground: "#ffffff"
  primary: "#ffffff"
  primary-foreground: "#0c1120"
  secondary: "#1c2232"
  secondary-foreground: "#ffffff"
  muted: "#121826"
  muted-foreground: "#c5c7cc"
  card: "#121826"
  card-foreground: "#ffffff"
  border: "#2c3344"
  ring: "#ffffff"
typography:
  display:
    fontFamily: "Hanken Grotesk"
    fontSize: "72px"
    fontWeight: 300
    lineHeight: 1.08
    letterSpacing: "-0.028em"
  headline-lg:
    fontFamily: "Hanken Grotesk"
    fontSize: "48px"
    fontWeight: 300
    lineHeight: 1.1
    letterSpacing: "-0.025em"
  headline-md:
    fontFamily: "Hanken Grotesk"
    fontSize: "22px"
    fontWeight: 500
    lineHeight: 1.25
    letterSpacing: "-0.01em"
  body-lg:
    fontFamily: "Hanken Grotesk"
    fontSize: "19px"
    fontWeight: 400
    lineHeight: 1.45
  body-md:
    fontFamily: "Hanken Grotesk"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.5
  label-md:
    fontFamily: "Hanken Grotesk"
    fontSize: "15px"
    fontWeight: 500
    lineHeight: 1
  label-sm:
    fontFamily: "Hanken Grotesk"
    fontSize: "12.5px"
    fontWeight: 400
    lineHeight: 1.2
    letterSpacing: "0.08em"
  phone:
    display:
      fontFamily: "Hanken Grotesk"
      fontSize: "40px"
      fontWeight: 300
      lineHeight: 1.08
      letterSpacing: "-0.028em"
    headline-lg:
      fontFamily: "Hanken Grotesk"
      fontSize: "30px"
      fontWeight: 300
      lineHeight: 1.1
      letterSpacing: "-0.025em"
    headline-md:
      fontFamily: "Hanken Grotesk"
      fontSize: "19px"
      fontWeight: 500
      lineHeight: 1.25
      letterSpacing: "-0.01em"
    body-lg:
      fontFamily: "Hanken Grotesk"
      fontSize: "15.5px"
      fontWeight: 400
      lineHeight: 1.45
rounded:
  sm: "2px"
  control: "999px"
  surface: "16px"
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
    duration: "350ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(.16,1,.3,1)"
  surface-enter:
    duration: "500ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(.16,1,.3,1)"
  entrance:
    duration: "900ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(.62,0,.2,1)"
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

# Nocturne · a streaming service whose film is already playing

> The design system of the Nocturne hero, carried to every page of the site. The YAML front matter is the normative token set in the open DESIGN.md format (`version: alpha`); `app/theme.css` or `src/theme.css` or `src/styles/theme.css` holds the same tokens as CSS variables and a Tailwind v4 theme, imported by `app/globals.css` or `src/index.css` or `src/styles/global.css` or `src/styles.css`. Change a token in both places.

## Overview

Build the first screen of "Nocturne", a streaming service for slow, beautiful films. One picture fills the page and moves like a dolly shot; the interface floats over it.

The hero is the first screen: `components/Nocturne.tsx` in Next.js, `src/components/Nocturne.tsx` in Vite, `src/components/Nocturne.vue` in Vue, `src/components/Nocturne.astro` in Astro, `src/app/components/nocturne.ts` in Angular (`.jsx` in JavaScript; each a thin wrapper around `nocturne-core.ts` beside it, `.js` in JavaScript, which holds the markup, the CSS and the scene). Everything after it is built from the tokens below, so a second page reads as the same site: cinema at home. Light Hanken Grotesk over full-frame pictures on midnight blue, frosted glass pills and a white play button.

## Colors

Warm amber `#ffb561` (the hero's `accent`) is for progress and live state only: the playback bar, a now-playing dot.

| Token | Value | CSS variable | Tailwind | Use |
| --- | --- | --- | --- | --- |
| `background` | `#0b101c` | `--background` | `bg-background` | Page background for every section after the hero. |
| `foreground` | `#ffffff` | `--foreground` | `text-foreground` | Body text and headings on the background. |
| `primary` | `#ffffff` | `--primary` | `bg-primary` | The one action colour: primary buttons, the selected state, key highlights. |
| `primary-foreground` | `#0c1120` | `--primary-foreground` | `text-primary-foreground` | Text and icons on primary. |
| `secondary` | `#1c2232` | `--secondary` | `bg-secondary` | Secondary buttons and solid chips. |
| `secondary-foreground` | `#ffffff` | `--secondary-foreground` | `text-secondary-foreground` | Text and icons on secondary. |
| `muted` | `#121826` | `--muted` | `bg-muted` | Alternate section background, quiet panels and inputs. |
| `muted-foreground` | `#c5c7cc` | `--muted-foreground` | `text-muted-foreground` | Captions, metadata and secondary text on the background. |
| `card` | `#121826` | `--card` | `bg-card` | Raised surfaces: cards, popovers, dialogs. |
| `card-foreground` | `#ffffff` | `--card-foreground` | `text-card-foreground` | Text on card. |
| `border` | `#2c3344` | `--border` | `border-border` | Hairlines, dividers and input borders. |
| `ring` | `#ffffff` | `--ring` | `ring-ring` | Keyboard focus ring. |

## Typography

- **Display** (`font-display`): Hanken Grotesk, self-hosted in `public/fonts/hanken-grotesk/` (OFL-1.1). Fallback: `"Helvetica Neue", Arial, sans-serif`.
- **Body** (`font-sans`): Hanken Grotesk, self-hosted in `public/fonts/hanken-grotesk/` (OFL-1.1). Fallback: `"Helvetica Neue", Arial, sans-serif`.
- **Mono** (`font-mono`): the system monospace, `ui-monospace, SFMono-Regular, Menlo, monospace`. Nothing to download.

Each level is a utility class (`type-<level>`) that sets family, size, line height, tracking and weight together; `text-<level>` sets the size alone. Sizes are fluid between the phone value (390px wide) and the desktop value (1440px).

| Level | Class | Family | Size (phone → desktop) | Weight | Line height | Tracking | Use |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `display` | `type-display` | Hanken Grotesk | 40px → 72px | 300 | 1.08 | -0.028em | Titles. |
| `headline-lg` | `type-headline-lg` | Hanken Grotesk | 30px → 48px | 300 | 1.1 | -0.025em | Section headings and rows. |
| `headline-md` | `type-headline-md` | Hanken Grotesk | 19px → 22px | 500 | 1.25 | -0.01em | Card titles. |
| `body-lg` | `type-body-lg` | Hanken Grotesk | 15.5px → 19px | 400 | 1.45 | 0 | Synopsis. |
| `body-md` | `type-body-md` | Hanken Grotesk | 15px | 400 | 1.5 | 0 | Running text. |
| `label-md` | `type-label-md` | Hanken Grotesk | 15px | 500 | 1 | 0 | Buttons. |
| `label-sm` | `type-label-sm` | Hanken Grotesk | 12.5px | 400 | 1.2 | 0.08em | Timecodes, metadata. |

## Layout

- Spacing steps of 4px: `xs` 4px, `sm` 8px, `md` 16px, `lg` 24px, `xl` 40px, `2xl` 64px (Tailwind's own scale, `p-1` = 4px, covers these).
- Side gutter `px-gutter`: 20px on a phone to 44px at 1440px. Section rhythm `py-section`: 64px to 120px.
- Content width `max-w-content` (1200px), centred with `mx-auto`.

## Shapes

| Token | Value | Tailwind | Use |
| --- | --- | --- | --- |
| `sm` | 2px | `rounded-sm` | Small marks, tags, thumbnails. |
| `control` | 999px | `rounded-control` | Buttons, inputs, chips. |
| `surface` | 16px | `rounded-surface` | Cards, panels, dialogs. |
| `full` | 9999px | `rounded-full` | Avatars, dots, round icon buttons. |

## Motion

| Token | Duration | Easing | Tailwind | Use |
| --- | --- | --- | --- | --- |
| `state-change` | 350ms | `cubic-bezier(.16,1,.3,1)` | `duration-(--duration-state-change) ease-state-change` | Hover, press and focus feedback on controls. |
| `surface-enter` | 500ms | `cubic-bezier(.16,1,.3,1)` | `duration-(--duration-surface-enter) ease-surface-enter` | Menus, popovers and panels appearing. |
| `entrance` | 900ms | `cubic-bezier(.62,0,.2,1)` | `duration-(--duration-entrance) ease-entrance` | A heading or block arriving once, as the hero's copy does. |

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
- Pictures fill the frame and carry the colour; interface floats over them as frosted pills (white at 12% with a 24% border and a 14px blur).
- Thumbnails are 16px-rounded with a thin white ring, like the hero's up-next cards.

## Customising the hero

`components/Nocturne.tsx` in Next.js, `src/components/Nocturne.tsx` in Vite, `src/components/Nocturne.vue` in Vue, `src/components/Nocturne.astro` in Astro, `src/app/components/nocturne.ts` in Angular (`.jsx` in JavaScript; each a thin wrapper around `nocturne-core.ts` beside it, `.js` in JavaScript, which holds the markup, the CSS and the scene) takes these props. Pass them where the page renders it (`app/page.tsx` in Next.js, `src/App.tsx` in Vite, `src/App.vue` in Vue, `src/pages/index.astro` in Astro, `src/app/app.ts` in Angular). Pictures live in `public/design/websites/` (see `NOTICE`: their licence is not yet confirmed); fonts in `public/fonts/`.

| Prop | Type | Default | What it changes |
| --- | --- | --- | --- |
| `brand` | `string` | `"Nocturne"` | the wordmark |
| `accent` | `string` | `"#ffb561"` | the progress line and the small lights |
| `pace` | `number` | `4.5` | seconds a film stays before the cut |
| `haze` | `number` | `0.6` | how much haze drifts over the picture, 0–1 |
| `salt` | `string` | `"/design/websites/nocturne/salt.webp"` | picture of film 1 (the scene) |
| `sisters` | `string` | `"/design/websites/nocturne/sisters.webp"` | film 1's foreground, a transparent cut-out |
| `tide` | `string` | `"/design/websites/nocturne/tide.webp"` | picture of film 2 |
| `north` | `string` | `"/design/websites/nocturne/north.webp"` | picture of film 3 |
| `sound` | `boolean` | `false` | a tiny synthesized click on the keys |
| `onPlay` | `(title: string) => void` | — | called with the film's title on "Play film" |

```tsx
<Nocturne />
<Nocturne accent="#9fd4ff" pace={6} onPlay={(title) => player.open(title)} />
```

`sound` is off by default. Turn it on only if the site owner wants interface sounds; even then the hero stays silent until the visitor interacts, and always when `<html data-cd-mute="1">`.

Text that is not a prop, such as the headline, is written in the component's JSX; change it there and keep the line breaks and lengths close to the original so the composition holds.

## Do's and Don'ts

- Do keep body text and its background at WCAG AA contrast (4.5:1); the token pairs in the front matter meet it.
- Do build new pages from the tokens and the `type-*` classes so they match the first screen.
- Don't load fonts from a third-party CDN; add new families to `public/fonts/` with their licence.
- Don't introduce new colours, radii or easings without adding them to the tokens here and in the theme.

## Hero reference

The full brief of the Nocturne hero: how its first screen is built, layer by layer.

**Pictures (generate, cinematic photographs, dusk light, haze, fine grain, no text).** Three films, each one strong shape and small figures. Film 1, "The Salt Road": a huge mirrored disc standing on a salt flat at blue hour, a parked car with its lamps on far away; and, as a separate cut-out with a transparent ground, two women seen from behind in the right foreground. Film 2, "Low Tide, Late Summer": a pier running to a round glass pavilion over a flat silver sea at dawn. Film 3, "A House with No North": a house-sized stone cube balanced in a wheat field under a pink sky. Also a small crop of each for the trailer thumbnail.

**Layout.** Top: logo mark + "NOCTURNE" in spaced caps; nav centred (Films · Series · Collections · Directors · Journal, the first marked with a dot); a glass "Search" pill and a round profile key right. Bottom left: a rounded trailer thumbnail with a play ring and the label TRAILER; a meta row with small icons (8.4/10 · 118 min · March 2026); the title in a large light grotesk (about 4.4% of the width); a thin progress line with "01 / 03"; one line of story ("Two sisters drive a lighthouse lamp across a dried sea."); a white pill "Play film" with a play dot and an outlined pill "More about it". Bottom right: outlined pills "Previous" and "Next".

**Type and colour.** One light grotesk (Outfit, Urbanist or similar; 300 for the title, 400 for the rest). White text; glass keys are white at 10% with a hairline border and a blur. Night blue #0b101c behind the picture.

**Motion.** From the first frame the picture pushes in slowly while the foreground cut-out comes nearer a little faster. Haze drifts across the horizon, a few birds cross, dust hangs in the light and the grain keeps moving. The progress line fills in about 4.5 seconds; then the page cuts to the next film: the new picture wipes in behind a soft light leak, the title's letters roll up and the new ones roll in, the rating and minutes count to their new values, the thumbnail swaps. Previous, Next and the arrow keys do the same by hand. The pointer parts the layers; pointing at the thumbnail plays a slow pan inside it. "Play film" draws cinema bars in for a moment. With reduced motion, show film 1 still.

**Phone.** The picture fills the screen, the title block sits at the bottom, Previous and Next become two round keys.
