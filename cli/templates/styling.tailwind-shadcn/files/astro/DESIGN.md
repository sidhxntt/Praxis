---
version: "alpha"
name: "Praxis starter"
description: "A neutral, high-contrast foundation: ink on white, one dark action colour, the system UI typeface and a 4px spacing grid."
colors:
  background: "#ffffff"
  foreground: "#111827"
  primary: "#111827"
  primary-foreground: "#ffffff"
  secondary: "#f3f4f6"
  secondary-foreground: "#111827"
  muted: "#f3f4f6"
  muted-foreground: "#4b5563"
  card: "#ffffff"
  card-foreground: "#111827"
  border: "#e5e7eb"
  ring: "#111827"
typography:
  display:
    fontFamily: "ui-sans-serif"
    fontSize: "60px"
    fontWeight: 700
    lineHeight: 1.05
    letterSpacing: "-0.025em"
  headline-lg:
    fontFamily: "ui-sans-serif"
    fontSize: "40px"
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: "-0.02em"
  headline-md:
    fontFamily: "ui-sans-serif"
    fontSize: "24px"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.01em"
  body-lg:
    fontFamily: "ui-sans-serif"
    fontSize: "18px"
    fontWeight: 400
    lineHeight: 1.6
  body-md:
    fontFamily: "ui-sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.6
  label-md:
    fontFamily: "ui-sans-serif"
    fontSize: "14px"
    fontWeight: 500
    lineHeight: 1.2
  label-sm:
    fontFamily: "ui-sans-serif"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: 1.3
    letterSpacing: "0.02em"
  phone:
    display:
      fontFamily: "ui-sans-serif"
      fontSize: "40px"
      fontWeight: 700
      lineHeight: 1.05
      letterSpacing: "-0.025em"
    headline-lg:
      fontFamily: "ui-sans-serif"
      fontSize: "30px"
      fontWeight: 600
      lineHeight: 1.1
      letterSpacing: "-0.02em"
    headline-md:
      fontFamily: "ui-sans-serif"
      fontSize: "20px"
      fontWeight: 600
      lineHeight: 1.25
      letterSpacing: "-0.01em"
    body-lg:
      fontFamily: "ui-sans-serif"
      fontSize: "17px"
      fontWeight: 400
      lineHeight: 1.6
rounded:
  sm: "4px"
  control: "6px"
  surface: "12px"
  full: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "40px"
  2xl: "64px"
  gutter: "40px"
  section: "112px"
  content-max: "1120px"
  phone:
    gutter: "20px"
    section: "64px"
motion:
  state-change:
    duration: "150ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(0.2, 0, 0, 1)"
  surface-enter:
    duration: "250ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(0.2, 0, 0, 1)"
  entrance:
    duration: "600ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(0.16, 1, 0.3, 1)"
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

# Praxis starter design system

> The design system of this starter. The YAML front matter is the normative token set in the open DESIGN.md format (`version: alpha`); `src/styles/theme.css` holds the same tokens as CSS variables and a Tailwind v4 theme, imported by `src/styles/global.css`. Change a token in both places. No landing-page template was selected, so there is no page reference here: this file is the whole specification.

## Overview

A neutral foundation meant to be replaced by the product's own brand: near-black ink on white, one dark action colour, the system UI typeface (no font download) and a 4px spacing grid. It is deliberately plain so the first brand decision is easy to apply: change `primary`, the two font roles and the radii here and in the theme file, and every component follows.

- Framework: `astro`
- Styling: Tailwind CSS with shadcn/ui-compatible primitives
- Tokens: `src/styles/theme.css`, imported by `src/styles/global.css`

## Colors

| Token | Value | CSS variable | Tailwind | Use |
| --- | --- | --- | --- | --- |
| `background` | `#ffffff` | `--background` | `bg-background` | Page background for every page after the landing page. |
| `foreground` | `#111827` | `--foreground` | `text-foreground` | Body text and headings on the background. |
| `primary` | `#111827` | `--primary` | `bg-primary` | The one action colour: primary buttons, the selected state, key highlights. |
| `primary-foreground` | `#ffffff` | `--primary-foreground` | `text-primary-foreground` | Text and icons on primary. |
| `secondary` | `#f3f4f6` | `--secondary` | `bg-secondary` | Secondary buttons and solid chips. |
| `secondary-foreground` | `#111827` | `--secondary-foreground` | `text-secondary-foreground` | Text and icons on secondary. |
| `muted` | `#f3f4f6` | `--muted` | `bg-muted` | Alternate section background, quiet panels and inputs. |
| `muted-foreground` | `#4b5563` | `--muted-foreground` | `text-muted-foreground` | Captions, metadata and secondary text on the background. |
| `card` | `#ffffff` | `--card` | `bg-card` | Raised surfaces: cards, popovers, dialogs. |
| `card-foreground` | `#111827` | `--card-foreground` | `text-card-foreground` | Text on card. |
| `border` | `#e5e7eb` | `--border` | `border-border` | Hairlines, dividers and input borders. |
| `ring` | `#111827` | `--ring` | `ring-ring` | Keyboard focus ring. |

## Typography

- **Display** (`font-display`): the system UI typeface, `ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`. Nothing to download.
- **Body** (`font-sans`): the system UI typeface, `ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`. Nothing to download.
- **Mono** (`font-mono`): the system monospace, `ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`. Nothing to download.

Each level is a utility class (`type-<level>`) that sets family, size, line height, tracking and weight together; `text-<level>` sets the size alone. Sizes are fluid between the phone value (390px wide) and the desktop value (1440px).

| Level | Class | Family | Size (phone → desktop) | Weight | Line height | Tracking | Use |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `display` | `type-display` | ui-sans-serif | 40px → 60px | 700 | 1.05 | -0.025em | The one page title. |
| `headline-lg` | `type-headline-lg` | ui-sans-serif | 30px → 40px | 600 | 1.1 | -0.02em | Section headings. |
| `headline-md` | `type-headline-md` | ui-sans-serif | 20px → 24px | 600 | 1.25 | -0.01em | Card titles and sub-headings. |
| `body-lg` | `type-body-lg` | ui-sans-serif | 17px → 18px | 400 | 1.6 | 0 | Lead paragraph under a heading. |
| `body-md` | `type-body-md` | ui-sans-serif | 16px | 400 | 1.6 | 0 | Running text. |
| `label-md` | `type-label-md` | ui-sans-serif | 14px | 500 | 1.2 | 0 | Buttons, navigation, form labels. |
| `label-sm` | `type-label-sm` | ui-sans-serif | 12px | 500 | 1.3 | 0.02em | Captions and metadata. |

## Layout

- Spacing steps of 4px: `xs` 4px, `sm` 8px, `md` 16px, `lg` 24px, `xl` 40px, `2xl` 64px (Tailwind's own scale, `p-1` = 4px, covers these).
- Side gutter `px-gutter`: 20px on a phone to 40px at 1440px. Section rhythm `py-section`: 64px to 112px.
- Content width `max-w-content` (1120px), centred with `mx-auto`.

## Shapes

| Token | Value | Tailwind | Use |
| --- | --- | --- | --- |
| `sm` | 4px | `rounded-sm` | Small marks, tags, thumbnails. |
| `control` | 6px | `rounded-control` | Buttons, inputs, chips. |
| `surface` | 12px | `rounded-surface` | Cards, panels, dialogs. |
| `full` | 9999px | `rounded-full` | Avatars, dots, round icon buttons. |

## Motion

| Token | Duration | Easing | Tailwind | Use |
| --- | --- | --- | --- | --- |
| `state-change` | 150ms | `cubic-bezier(0.2, 0, 0, 1)` | `duration-(--duration-state-change) ease-state-change` | Hover, press and focus feedback. |
| `surface-enter` | 250ms | `cubic-bezier(0.2, 0, 0, 1)` | `duration-(--duration-surface-enter) ease-surface-enter` | Menus, popovers and dialogs appearing. |
| `entrance` | 600ms | `cubic-bezier(0.16, 1, 0.3, 1)` | `duration-(--duration-entrance) ease-entrance` | A section's content arriving once, on first view. |

`animate-entrance` lifts a block into place once, with the `entrance` timing. Use it as `motion-safe:animate-entrance`, animate only `transform` and `opacity`, and never loop. Under `prefers-reduced-motion: reduce` nothing moves: the theme turns `animate-entrance` off.

## Components

The front matter's `components` entries are the contract. The starter's `src/components/ui/Button.astro` already follows it: `bg-primary text-primary-foreground rounded-control`, with `variant="outline"` and `variant="ghost"` for quieter actions.

- **Primary button:** `bg-primary text-primary-foreground type-label-md rounded-control h-11 px-5`, hover `bg-primary/90`, focus `ring-2 ring-ring ring-offset-2`. One per section.
- **Secondary button:** `bg-secondary text-secondary-foreground`, same size and shape.
- **Outline button and inputs:** `bg-background text-foreground border border-border rounded-control h-11`.
- **Card:** `bg-card text-card-foreground rounded-surface p-6`; separate cards with space or a `border-border` hairline before reaching for a shadow.
- **Section:** `bg-background` by default, `bg-muted` to set one apart; inside, `max-w-content mx-auto px-gutter py-section`.
- **Caption and metadata:** `type-label-sm text-muted-foreground`.

## Building the rest of the site

- Start each page with a clear `type-display` or `type-headline-lg` heading, one line of `type-body-lg`, and one primary button.
- Section headings use `type-headline-lg`, sub-headings `type-headline-md`, running text `type-body-md` at most 68 characters wide (`max-w-prose`).
- Use only the colour tokens. `primary` is for actions and the one highlight per screen, never for large backgrounds.
- Stack sections with `py-section`; alternate `bg-background` and `bg-muted` rather than adding borders between them.
- New components reuse `rounded-control` for anything clickable and `rounded-surface` for anything that contains content.
- Every interactive element has a visible focus state (`focus-visible:ring-2 ring-ring`) and a hit area of at least 44px.
- Pick the brand before adding pages: set `primary` (and `ring`), the display and body families, and the radii. Keep `foreground` on `background` at 4.5:1 or better.

## Do's and Don'ts

- Do keep body text and its background at WCAG AA contrast (4.5:1); the token pairs in the front matter meet it.
- Do build new pages from the tokens and the `type-*` classes so they match the first screen.
- Don't load fonts from a third-party CDN; add new families to `public/fonts/` with their licence.
- Don't introduce new colours, radii or easings without adding them to the tokens here and in the theme.
