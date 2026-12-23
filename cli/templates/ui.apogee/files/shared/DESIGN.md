---
version: "alpha"
name: "Apogee"
description: "A weekly letter about the night sky: one living photograph of a tidal flat at dusk with a ringed planet half-set behind the horizon."
colors:
  background: "#11475a"
  foreground: "#ffffff"
  primary: "#ffb07a"
  primary-foreground: "#10262e"
  secondary: "#0a2c38"
  secondary-foreground: "#ffffff"
  muted: "#0e3c4c"
  muted-foreground: "#cbd6db"
  card: "#0a2c38"
  card-foreground: "#ffffff"
  border: "#4a7381"
  ring: "#ffb07a"
typography:
  display:
    fontFamily: "Outfit"
    fontSize: "90px"
    fontWeight: 300
    lineHeight: 1.04
    letterSpacing: "-0.024em"
  headline-lg:
    fontFamily: "Outfit"
    fontSize: "52px"
    fontWeight: 300
    lineHeight: 1.08
    letterSpacing: "-0.02em"
  headline-md:
    fontFamily: "Outfit"
    fontSize: "24px"
    fontWeight: 400
    lineHeight: 1.25
    letterSpacing: "-0.01em"
  body-lg:
    fontFamily: "Outfit"
    fontSize: "18px"
    fontWeight: 300
    lineHeight: 1.5
  body-md:
    fontFamily: "Outfit"
    fontSize: "16px"
    fontWeight: 300
    lineHeight: 1.55
  label-md:
    fontFamily: "Outfit"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1
    letterSpacing: "0.01em"
  label-sm:
    fontFamily: "Outfit"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1.2
    letterSpacing: "0.09em"
  phone:
    display:
      fontFamily: "Outfit"
      fontSize: "44px"
      fontWeight: 300
      lineHeight: 1.04
      letterSpacing: "-0.024em"
    headline-lg:
      fontFamily: "Outfit"
      fontSize: "32px"
      fontWeight: 300
      lineHeight: 1.08
      letterSpacing: "-0.02em"
    headline-md:
      fontFamily: "Outfit"
      fontSize: "20px"
      fontWeight: 400
      lineHeight: 1.25
      letterSpacing: "-0.01em"
    body-lg:
      fontFamily: "Outfit"
      fontSize: "15px"
      fontWeight: 300
      lineHeight: 1.5
rounded:
  sm: "8px"
  control: "99px"
  surface: "24px"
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
    timingFunction: "cubic-bezier(.2,.8,.2,1)"
  surface-enter:
    duration: "500ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(.3,1.6,.5,1)"
  entrance:
    duration: "500ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(.2,.8,.2,1)"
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

# Apogee · a weekly letter about the night sky

> The design system of the Apogee hero, carried to every page of the site. The YAML front matter is the normative token set in the open DESIGN.md format (`version: alpha`); `app/theme.css` or `src/theme.css` or `src/styles/theme.css` holds the same tokens as CSS variables and a Tailwind v4 theme, imported by `app/globals.css` or `src/index.css` or `src/styles/global.css` or `src/styles.css`. Change a token in both places.

## Overview

Build the first screen of "Apogee", one weekly letter about space for people who are busy. The page is one surreal photograph that is alive, with a headline, an email field and a glass footer panel.

The hero is the first screen: `components/Apogee.tsx` in Next.js, `src/components/Apogee.tsx` in Vite, `src/components/Apogee.vue` in Vue, `src/components/Apogee.astro` in Astro, `src/app/components/apogee.ts` in Angular (`.jsx` in JavaScript; each a thin wrapper around `apogee-core.ts` beside it, `.js` in JavaScript, which holds the markup, the CSS and the scene). Everything after it is built from the tokens below, so a second page reads as the same site: a calm letter about the night sky. Light Outfit type on deep teal, frosted pill controls and one warm peach glow for the single action.

## Colors

| Token | Value | CSS variable | Tailwind | Use |
| --- | --- | --- | --- | --- |
| `background` | `#11475a` | `--background` | `bg-background` | Page background for every section after the hero. |
| `foreground` | `#ffffff` | `--foreground` | `text-foreground` | Body text and headings on the background. |
| `primary` | `#ffb07a` | `--primary` | `bg-primary` | The planet's peach glow: the subscribe action and its done state, the live dot. |
| `primary-foreground` | `#10262e` | `--primary-foreground` | `text-primary-foreground` | Text and icons on primary. |
| `secondary` | `#0a2c38` | `--secondary` | `bg-secondary` | Secondary buttons and solid chips. |
| `secondary-foreground` | `#ffffff` | `--secondary-foreground` | `text-secondary-foreground` | Text and icons on secondary. |
| `muted` | `#0e3c4c` | `--muted` | `bg-muted` | Alternate section background, quiet panels and inputs. |
| `muted-foreground` | `#cbd6db` | `--muted-foreground` | `text-muted-foreground` | Captions, metadata and secondary text on the background. |
| `card` | `#0a2c38` | `--card` | `bg-card` | Raised surfaces: cards, popovers, dialogs. |
| `card-foreground` | `#ffffff` | `--card-foreground` | `text-card-foreground` | Text on card. |
| `border` | `#4a7381` | `--border` | `border-border` | Hairlines, dividers and input borders. |
| `ring` | `#ffb07a` | `--ring` | `ring-ring` | Keyboard focus ring. |

## Typography

- **Display** (`font-display`): Outfit, self-hosted in `public/fonts/outfit/` (OFL-1.1). Fallback: `ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`.
- **Body** (`font-sans`): Outfit, self-hosted in `public/fonts/outfit/` (OFL-1.1). Fallback: `ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`.
- **Mono** (`font-mono`): the system monospace, `ui-monospace, SFMono-Regular, Menlo, monospace`. Nothing to download.

Each level is a utility class (`type-<level>`) that sets family, size, line height, tracking and weight together; `text-<level>` sets the size alone. Sizes are fluid between the phone value (390px wide) and the desktop value (1440px).

| Level | Class | Family | Size (phone → desktop) | Weight | Line height | Tracking | Use |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `display` | `type-display` | Outfit | 44px → 90px | 300 | 1.04 | -0.024em | Page titles. |
| `headline-lg` | `type-headline-lg` | Outfit | 32px → 52px | 300 | 1.08 | -0.02em | Section headings. |
| `headline-md` | `type-headline-md` | Outfit | 20px → 24px | 400 | 1.25 | -0.01em | Issue titles, card titles. |
| `body-lg` | `type-body-lg` | Outfit | 15px → 18px | 300 | 1.5 | 0 | Lead line. |
| `body-md` | `type-body-md` | Outfit | 16px | 300 | 1.55 | 0 | Running text. |
| `label-md` | `type-label-md` | Outfit | 14px | 400 | 1 | 0.01em | Buttons and links. |
| `label-sm` | `type-label-sm` | Outfit | 12px | 400 | 1.2 | 0.09em | Tags and kickers. Uppercase. |

## Layout

- Spacing steps of 4px: `xs` 4px, `sm` 8px, `md` 16px, `lg` 24px, `xl` 40px, `2xl` 64px (Tailwind's own scale, `p-1` = 4px, covers these).
- Side gutter `px-gutter`: 20px on a phone to 44px at 1440px. Section rhythm `py-section`: 64px to 120px.
- Content width `max-w-content` (1200px), centred with `mx-auto`.

## Shapes

| Token | Value | Tailwind | Use |
| --- | --- | --- | --- |
| `sm` | 8px | `rounded-sm` | Small marks, tags, thumbnails. |
| `control` | 99px | `rounded-control` | Buttons, inputs, chips. |
| `surface` | 24px | `rounded-surface` | Cards, panels, dialogs. |
| `full` | 9999px | `rounded-full` | Avatars, dots, round icon buttons. |

## Motion

| Token | Duration | Easing | Tailwind | Use |
| --- | --- | --- | --- | --- |
| `state-change` | 200ms | `cubic-bezier(.2,.8,.2,1)` | `duration-(--duration-state-change) ease-state-change` | Hover, press and focus feedback on controls. |
| `surface-enter` | 500ms | `cubic-bezier(.3,1.6,.5,1)` | `duration-(--duration-surface-enter) ease-surface-enter` | Menus, popovers and panels appearing. |
| `entrance` | 500ms | `cubic-bezier(.2,.8,.2,1)` | `duration-(--duration-entrance) ease-entrance` | A heading or block arriving once, as the hero's copy does. |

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
- Headings are Outfit Light and never bold; hierarchy comes from size and space.
- Controls are frosted pills: white at about 9% with a 1px white hairline at about 24%, over the dark ground.

## Customising the hero

`components/Apogee.tsx` in Next.js, `src/components/Apogee.tsx` in Vite, `src/components/Apogee.vue` in Vue, `src/components/Apogee.astro` in Astro, `src/app/components/apogee.ts` in Angular (`.jsx` in JavaScript; each a thin wrapper around `apogee-core.ts` beside it, `.js` in JavaScript, which holds the markup, the CSS and the scene) takes these props. Pass them where the page renders it (`app/page.tsx` in Next.js, `src/App.tsx` in Vite, `src/App.vue` in Vue, `src/pages/index.astro` in Astro, `src/app/app.ts` in Angular). Pictures live in `public/design/websites/` (see `NOTICE`: their licence is not yet confirmed); fonts in `public/fonts/`.

| Prop | Type | Default | What it changes |
| --- | --- | --- | --- |
| `brand` | `string` | `"APOGEE"` | the wordmark in the glass panel |
| `line1` | `string` | `"One letter a week."` | the headline, first line |
| `line2` | `string` | `"Worth looking up for."` | the headline, second line |
| `cta` | `string` | `"SEND IT TO ME"` | the pill |
| `readers` | `number` | `61204` | the number of readers shown under the field |
| `glow` | `string` | `"#ffb07a"` | the colour of the light (dot, rim, launch) |
| `turn` | `number` | `70` | seconds for one turn of the planet |
| `sky` | `string` | `"/design/websites/apogee/sky.webp"` | the photograph, above and below the horizon |
| `flat` | `string` | `"/design/websites/apogee/flat.webp"` | the photograph, above and below the horizon |
| `planet` | `string` | `"/design/websites/apogee/planet.webp"` | the planet's cloud map, 2:1, wraps left-right |
| `ridge` | `string` | `"/design/websites/apogee/ridge.webp"` | the ridge and the watcher, cut out |
| `stars` | `string` | `"/design/websites/apogee/stars.webp"` | the star field, a transparent square |
| `mistA` | `string` | `"/design/websites/apogee/mist-a.webp"` |  |
| `mistB` | `string` | `"/design/websites/apogee/mist-b.webp"` |  |
| `grain` | `string` | `"/design/websites/apogee/grain.webp"` | a small tile of film grain |
| `sound` | `boolean` | `false` | a soft two-note rise when a letter is sent |
| `onSubscribe` | `(email: string) => void` | — | called with the email when a visitor sends it |

```tsx
<Apogee />
<Apogee glow="#9fd8ff" turn={40} cta="SUBSCRIBE" onSubscribe={(email) => save(email)} />
```

`sound` is off by default. Turn it on only if the site owner wants interface sounds; even then the hero stays silent until the visitor interacts, and always when `<html data-cd-mute="1">`.

## Do's and Don'ts

- Do keep body text and its background at WCAG AA contrast (4.5:1); the token pairs in the front matter meet it.
- Do build new pages from the tokens and the `type-*` classes so they match the first screen.
- Don't load fonts from a third-party CDN; add new families to `public/fonts/` with their licence.
- Don't introduce new colours, radii or easings without adding them to the tokens here and in the theme.

## Hero reference

The full brief of the Apogee hero: how its first screen is built, layer by layer.

**Pictures (generate, photographic, fine film grain, no text).** (1) Sky: deep teal at the top going to a warm band at a dead-level horizon. (2) A tidal flat at dusk whose wet sand mirrors the sky. (3) A dark ridge in the lower third with a small figure beside a telescope on a tripod, as a cut-out. (4) Two wide strips of low mist. (5) A star field. (6) A band texture for the planet (soft cloud belts, cream, rust and slate), wide enough to wrap around a sphere.

**The planet is drawn in code.** A small canvas draws a sphere from the band texture: the bands wrap round the limb and rotate, the night side falls into the colour of the sky, and a soft glow sits on the lit limb. Rings are drawn as ellipses that catch the light and carry the planet's shadow. The planet is half-set behind the horizon and finished by its reflection in the sand.

**Words.** Top left chip "NO. 214 IS OUT"; top right "The archive" and "Read this week's letter". Headline, two lines, light grotesk, about 4.8% of the width: "One letter a week. / Worth looking up for." Glass field "Your email" with a darker glass pill "SEND IT TO ME"; under it "Sundays, 7 minutes, no adverts. 61,000 readers." Glass panel at the bottom: mark + "APOGEE"; "What is in the sky this week, and why it matters, in plain words."; columns Read (This week · The archive · Start here · Sky calendar), Letter (Who writes it · Sources · Corrections), Help (Contact · Privacy · Unsubscribe); "Next issue: Sunday 23 November"; three small glyph keys (feed, envelope, arrow).

**Motion.** From the first frame the planet turns, two moons go round it (behind the disc, then in front), the stars wheel slowly about the horizon, a meteor crosses every few seconds, the two mists flow along the water at different speeds, and the grain keeps moving. The pointer parts the layers; with no pointer the view drifts by itself. Type an email and press the pill: a point of light leaves the button, rises on an arc and joins the rings, and the reader count goes up by one. With reduced motion, one still frame.

**Phone.** Planet in the upper half with the headline over it, the field, and the glass panel as a sheet with one column.
