---
version: "alpha"
name: "Furrow"
description: "Field intelligence for growers: a huge aerial photograph of fields with a survey grid, live sensors and a sweep of light across the farm."
colors:
  background: "#f1efe2"
  foreground: "#171b10"
  primary: "#2f3a1c"
  primary-foreground: "#f4f6e6"
  secondary: "#e4f36a"
  secondary-foreground: "#2c3312"
  muted: "#ffffff"
  muted-foreground: "#5c6348"
  card: "#ffffff"
  card-foreground: "#171b10"
  border: "#e3e4d8"
  ring: "#171b10"
typography:
  display:
    fontFamily: "Geist"
    fontSize: "50px"
    fontWeight: 400
    lineHeight: 1.02
    letterSpacing: "-0.035em"
  headline-lg:
    fontFamily: "Geist"
    fontSize: "40px"
    fontWeight: 400
    lineHeight: 1.08
    letterSpacing: "-0.03em"
  headline-md:
    fontFamily: "Geist"
    fontSize: "22px"
    fontWeight: 500
    lineHeight: 1.25
    letterSpacing: "-0.02em"
  body-lg:
    fontFamily: "Geist"
    fontSize: "15.5px"
    fontWeight: 400
    lineHeight: 1.42
    letterSpacing: "-0.005em"
  body-md:
    fontFamily: "Geist"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.5
  label-md:
    fontFamily: "Geist Mono"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: 1
    letterSpacing: "0.08em"
  label-sm:
    fontFamily: "Geist Mono"
    fontSize: "10.5px"
    fontWeight: 500
    lineHeight: 1.2
    letterSpacing: "0.1em"
  phone:
    display:
      fontFamily: "Geist"
      fontSize: "36px"
      fontWeight: 400
      lineHeight: 1.02
      letterSpacing: "-0.035em"
    headline-lg:
      fontFamily: "Geist"
      fontSize: "28px"
      fontWeight: 400
      lineHeight: 1.08
      letterSpacing: "-0.03em"
    headline-md:
      fontFamily: "Geist"
      fontSize: "18px"
      fontWeight: 500
      lineHeight: 1.25
      letterSpacing: "-0.02em"
rounded:
  sm: "5px"
  control: "10px"
  surface: "16px"
  full: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "40px"
  2xl: "64px"
  gutter: "28px"
  section: "120px"
  content-max: "1200px"
  phone:
    gutter: "16px"
    section: "64px"
motion:
  state-change:
    duration: "200ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(.2,.8,.2,1)"
  surface-enter:
    duration: "320ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(.3,1.36,.46,1)"
  entrance:
    duration: "700ms"
    delay: "0ms"
    timingFunction: "cubic-bezier(.2,.7,.3,1)"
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

# Furrow · field intelligence hero

> The design system of the Furrow hero, carried to every page of the site. The YAML front matter is the normative token set in the open DESIGN.md format (`version: alpha`); `app/theme.css` or `src/theme.css` or `src/styles/theme.css` holds the same tokens as CSS variables and a Tailwind v4 theme, imported by `app/globals.css` or `src/index.css` or `src/styles/global.css` or `src/styles.css`. Change a token in both places.

## Overview

The first screen of a product that reads a farm every morning (drones, soil probes, satellites) and tells the grower which zone needs them today. One screen, no scroll. Cream page, a slim nav, one sentence, and under it a very large rounded aerial photograph of fields seen from straight above with a white survey grid over it, six coloured sensors standing in the fields, a white panel at its left edge and one white alert card. The page surveys the farm by itself: a line of light sweeps the fields and everything on the screen answers the sensor it has just passed.

The hero is the first screen: `components/Furrow.tsx` in Next.js, `src/components/Furrow.tsx` in Vite, `src/components/Furrow.vue` in Vue, `src/components/Furrow.astro` in Astro, `src/app/components/furrow.ts` in Angular (`.jsx` in JavaScript; each a thin wrapper around `furrow-core.ts` beside it, `.js` in JavaScript, which holds the markup, the CSS and the scene). Everything after it is built from the tokens below, so a second page reads as the same site: precise field intelligence. Geist text on cream, mono uppercase labels, dark olive buttons, white floating panels with hairlines and one lime highlight.

## Colors

| Token | Value | CSS variable | Tailwind | Use |
| --- | --- | --- | --- | --- |
| `background` | `#f1efe2` | `--background` | `bg-background` | Page background for every section after the hero. |
| `foreground` | `#171b10` | `--foreground` | `text-foreground` | Body text and headings on the background. |
| `primary` | `#2f3a1c` | `--primary` | `bg-primary` | Dark olive: buttons and the brand mark. |
| `primary-foreground` | `#f4f6e6` | `--primary-foreground` | `text-primary-foreground` | Text and icons on primary. |
| `secondary` | `#e4f36a` | `--secondary` | `bg-secondary` | Lime: tags, the lit row, the done state, the line of light. |
| `secondary-foreground` | `#2c3312` | `--secondary-foreground` | `text-secondary-foreground` | Text and icons on secondary. |
| `muted` | `#ffffff` | `--muted` | `bg-muted` | White: panels that float over the cream page. |
| `muted-foreground` | `#5c6348` | `--muted-foreground` | `text-muted-foreground` | Captions, metadata and secondary text on the background. |
| `card` | `#ffffff` | `--card` | `bg-card` | Raised surfaces: cards, popovers, dialogs. |
| `card-foreground` | `#171b10` | `--card-foreground` | `text-card-foreground` | Text on card. |
| `border` | `#e3e4d8` | `--border` | `border-border` | Hairlines, dividers and input borders. |
| `ring` | `#171b10` | `--ring` | `ring-ring` | Keyboard focus ring. |

## Typography

- **Display** (`font-display`): Geist, self-hosted in `public/fonts/geist/` (OFL-1.1). Fallback: `ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`.
- **Body** (`font-sans`): Geist, self-hosted in `public/fonts/geist/` (OFL-1.1). Fallback: `ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`.
- **Mono** (`font-mono`): Geist Mono, self-hosted in `public/fonts/geist-mono/` (OFL-1.1). Fallback: `ui-monospace, SFMono-Regular, Menlo, monospace`.

Each level is a utility class (`type-<level>`) that sets family, size, line height, tracking and weight together; `text-<level>` sets the size alone. Sizes are fluid between the phone value (390px wide) and the desktop value (1440px).

| Level | Class | Family | Size (phone → desktop) | Weight | Line height | Tracking | Use |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `display` | `type-display` | Geist | 36px → 50px | 400 | 1.02 | -0.035em | Page titles. |
| `headline-lg` | `type-headline-lg` | Geist | 28px → 40px | 400 | 1.08 | -0.03em | Section headings. |
| `headline-md` | `type-headline-md` | Geist | 18px → 22px | 500 | 1.25 | -0.02em | Panel titles. |
| `body-lg` | `type-body-lg` | Geist | 15.5px | 400 | 1.42 | -0.005em | Lead line. |
| `body-md` | `type-body-md` | Geist | 15px | 400 | 1.5 | 0 | Running text. |
| `label-md` | `type-label-md` | Geist Mono | 12px | 500 | 1 | 0.08em | Buttons and keys. Uppercase. |
| `label-sm` | `type-label-sm` | Geist Mono | 10.5px | 500 | 1.2 | 0.1em | Tags, units, readings. Uppercase. |

## Layout

- Spacing steps of 4px: `xs` 4px, `sm` 8px, `md` 16px, `lg` 24px, `xl` 40px, `2xl` 64px (Tailwind's own scale, `p-1` = 4px, covers these).
- Side gutter `px-gutter`: 16px on a phone to 28px at 1440px. Section rhythm `py-section`: 64px to 120px.
- Content width `max-w-content` (1200px), centred with `mx-auto`.

## Shapes

| Token | Value | Tailwind | Use |
| --- | --- | --- | --- |
| `sm` | 5px | `rounded-sm` | Small marks, tags, thumbnails. |
| `control` | 10px | `rounded-control` | Buttons, inputs, chips. |
| `surface` | 16px | `rounded-surface` | Cards, panels, dialogs. |
| `full` | 9999px | `rounded-full` | Avatars, dots, round icon buttons. |

## Motion

| Token | Duration | Easing | Tailwind | Use |
| --- | --- | --- | --- | --- |
| `state-change` | 200ms | `cubic-bezier(.2,.8,.2,1)` | `duration-(--duration-state-change) ease-state-change` | Hover, press and focus feedback on controls. |
| `surface-enter` | 320ms | `cubic-bezier(.3,1.36,.46,1)` | `duration-(--duration-surface-enter) ease-surface-enter` | Menus, popovers and panels appearing. |
| `entrance` | 700ms | `cubic-bezier(.2,.7,.3,1)` | `duration-(--duration-entrance) ease-entrance` | A heading or block arriving once, as the hero's copy does. |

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
- Data is Geist Mono, uppercase and widely tracked: tags, keys, units, buttons. Everything that is read is Geist.
- Lime marks the live or selected thing; never use it for text or large areas.

## Customising the hero

`components/Furrow.tsx` in Next.js, `src/components/Furrow.tsx` in Vite, `src/components/Furrow.vue` in Vue, `src/components/Furrow.astro` in Astro, `src/app/components/furrow.ts` in Angular (`.jsx` in JavaScript; each a thin wrapper around `furrow-core.ts` beside it, `.js` in JavaScript, which holds the markup, the CSS and the scene) takes these props. Pass them where the page renders it (`app/page.tsx` in Next.js, `src/App.tsx` in Vite, `src/App.vue` in Vue, `src/pages/index.astro` in Astro, `src/app/app.ts` in Angular). Pictures live in `public/design/websites/` (see `NOTICE`: their licence is not yet confirmed); fonts in `public/fonts/`.

| Prop | Type | Default | What it changes |
| --- | --- | --- | --- |
| `brand` | `string` | `"Furrow"` | the wordmark |
| `headline` | `string` | `"Know every field\nbefore you walk it."` | the sentence ("\n" breaks it) |
| `line` | `string` | `"Furrow reads your drones, probes and satellites before breakfast and names the zone that needs you today."` | the line beside it |
| `cta` | `string` | `"See your farm"` | the primary button |
| `photo` | `string` | `"/design/websites/furrow/fields.webp"` | the farm from above, landscape |
| `accent` | `string` | `"#e4f36a"` | the highlight (tag, lit row, the sweep) |
| `pace` | `number` | `10` | seconds for one sweep across the farm |
| `zones` | `FurrowZone[]` | `ZONES` | the six zones (name, readings, sensor place) built in |
| `autoplay` | `boolean` | `true` | the sweep runs by itself |
| `sound` | `boolean` | `false` | a tick when you read a sensor, two notes when a fix is planned |
| `onCta` | `() => void` | — | called when the primary button is pressed |
| `onPlan` | `(zone: string) => void` | — | called with the zone's name when a fix is planned |

```tsx
<Furrow />
<Furrow accent="#9be7ff" pace={8} onCta={() => openDemo()} />
```

`sound` is off by default. Turn it on only if the site owner wants interface sounds; even then the hero stays silent until the visitor interacts, and always when `<html data-cd-mute="1">`.

## Do's and Don'ts

- Do keep body text and its background at WCAG AA contrast (4.5:1); the token pairs in the front matter meet it.
- Do build new pages from the tokens and the `type-*` classes so they match the first screen.
- Don't load fonts from a third-party CDN; add new families to `public/fonts/` with their licence.
- Don't introduce new colours, radii or easings without adding them to the tokens here and in the theme.

## Hero reference

The full brief of the Furrow hero: how its first screen is built, layer by layer.

Not a dashboard in a card: the photograph is the page. Everything white floats on it.

### Image (one)

`fields.webp`, 1440×960, landscape. Prompt (gpt-image class model):

"Straight-down aerial drone photograph (true nadir, camera pointing vertically at the ground, no horizon) of a patchwork of irregular green crop fields in late-morning sun: about nine fields of young wheat, rice and lush grass in slightly different greens, some with fine parallel planting rows running in different directions, divided by narrow pale earth paths and low grassy banks, and one pale gravel farm track curving through the lower right corner. Rich saturated natural greens, crisp fine detail of rows and plants, soft short shadows, real photograph taken from 120 metres with a 24mm lens, slight natural colour variation, no buildings, no vehicles, no people, no text, no labels, no border, no overlay graphics."

It must look like a real photograph. Reject anything with a horizon, buildings, painted-looking grass or garbled marks. Export as WebP around quality 60 (the fine rows are heavy; keep it under 300 KB).

### Layout at 1440×900

A column: nav (64px), the sentence band, then the photograph filling the rest.

1. **Nav**, padding 0 28px. Left: a 28px dark olive rounded square (radius 9) holding three short lime strokes that lean like furrows, then the wordmark "Furrow" (17px, 600). Centre: Surveys, Sensors, Pricing, Field notes (14px, #3c4130, 30px apart). Right: "Sign in" and a small dark olive button "SEE YOUR FARM".
2. **The sentence band**, padding 10px 28px 22px, two blocks pushed apart and aligned to the bottom.
   - Left: a lime tag "FIELD INTELLIGENCE" (mono 10.5px, tracking .1em, radius 5, padding 4px 8px), then the headline in two lines, 50px, weight 400, tracking -.035em, line-height 1.02: "Know every field" in ink, "before you walk it." in a muted olive (#5c6348).
   - Right, 400px wide: "Furrow reads your drones, probes and satellites before breakfast and names the zone that needs you today." (15.5px, line-height 1.42, #3c4130). Under it the primary button "SEE YOUR FARM" (44px tall) and a text link "Watch a survey" with a small arrow.
3. **The photograph**: margin 0 24px 16px, radius 26, clipped. Layers, back to front:
   - the picture, 12px larger than the frame on every side so it can move;
   - a soft dark wash at the very top and bottom (10–12% black);
   - the survey grid: 1px white lines at 26% opacity, 116px squares. The grid does not move;
   - the line of light (see Motion);
   - six sensors and the alert card. They move with the picture;
   - map keys: a white pill of three 32px keys at the top, just right of the panel (grid on/off, sensors on/off, pause/run), and a white pill with minus and plus at the top right;
   - the panel: white, radius 16, 300px wide, 16px from the frame's left, top and bottom.

#### The panel
A 46px rail (the mark, four small icons, the first one on a pale chip, initials "MO" in a pale green circle at the bottom), then:
- "Morning survey" (14.5px, 500) and "North block · 212 ha" (11.5px grey). Three mono chips: ZONE (lime), SOIL, WATER (pale grey). A line with a small calendar: "Flown **Thu 20 Nov, 06:40**".
- A hairline. "Soil health" with the zone's name under it; at the right the score, 22px, with a small "/100".
- The radar chart: a pentagon of four rings and five spokes in hairlines (ink at 11%), axis names in small grey type: Nitrogen (top), Moisture, Organic, pH, Structure (clockwise). Two shapes: last month in pink (#e56cd0, fill 20%), this month in blue (#2aa5e6, fill 22%, on top).
- A legend: "Last month", "This month" with small square swatches.
- A hairline. The table: mono header ZONE / HA / SCORE, then six rows 28px tall with a small coloured square, the name, hectares and score in mono. The row being read has a lime ground.
- A footer line: "Next flight" and "Fri 21 Nov, 06:30".

#### The six zones
Name, hectares, colour, position on the picture (percent of the frame, x then y), finding, two chips, this month's five readings (nitrogen, moisture, organic, pH, structure), last month's:

| Zone | ha | Colour | x, y | Finding | Chips | Now | Then |
|---|---|---|---|---|---|---|---|
| Long Acre | 41 | #3ecbf0 | 35, 42 | Nitrogen is running low in the north half. | N 38 kg/ha · Feed by Sat | 34 72 66 81 70 | 58 64 61 78 66 |
| Mill Bank | 28 | #7a74f7 | 43, 85 | A dry band along the east hedge. | Moisture 19% · Water tonight | 71 29 58 74 62 | 69 55 57 73 64 |
| Heron Strip | 17 | #ea6cf2 | 54, 11 | Rust on about 3% of leaves, still early. | Leaf scan 3% · Scout Friday | 77 68 49 62 80 | 74 70 60 70 79 |
| Top Sixteen | 52 | #f5c13d | 69, 79 | Even growth. Ready to cut in four days. | Height 61 cm · Cut Monday | 86 78 82 88 84 | 72 70 77 85 80 |
| Quarry Piece | 33 | #f2885c | 81, 12 | Ground is tight by the gate after the trailers. | Structure 31 · Subsoil here | 64 59 55 70 31 | 66 60 57 71 52 |
| Brook Side | 41 | #e0482f | 90, 48 | Still waterlogged from Tuesday's rain. | Moisture 94% · Keep off | 52 96 63 57 44 | 60 71 64 66 58 |

A zone's score is the mean of its five readings, rounded. Put each sensor inside a field, never on a path.

#### A sensor
A 16px disc of the zone's colour with a 5px halo of the same colour at 30% and a soft glow. The one being read grows to 1.3 and gets a 2.5px white ring. Hit area 36px.

#### The alert card
White, radius 16, 248px wide, padding 14px, a deep soft shadow. Mono header "FIELD ALERT" with a small four-square glyph and, at the right, a pale chip "Read 06:41". The zone's name (17px, 500) after a small square of its colour. The finding (13px grey). Two outlined mono chips. A full-width dark olive button "PLAN THE FIX" (36px). It stands 22px to the right of its sensor, roughly centred on it, on the left side when the sensor is in the right third, and never leaves the frame.

### Type and colour

- Geist 400/500/600 for everything read; Geist Mono 400/500, uppercase with tracking .08–.1em, for tags, chips, keys and buttons. No serif.
- Cream #f1efe2, ink #171b10, dark olive #2f3a1c (buttons, mark), lime #e4f36a (tag, lit row, the line of light, the done state), muted text #6b6f5e and #6c6f62, hairlines #eeefe6, white for everything that floats. The six sensor colours and the chart's pink and blue are the only other colours.

### Motion (one idea: the survey)

- **The sweep.** A 3px near-white vertical line with a lime glow travels from the panel's edge to the right edge in 10 seconds, linear, fading in and out over the first and last 5%, then starts again after a short gap. Behind it trails a 240px strip of lime that fades to nothing, the land it has just read.
- **A reading.** When the line crosses a sensor's x: a ring grows out of the sensor (1 → 4.6, 1.1s, fading); the alert card travels to that sensor (left and top, 720ms, `cubic-bezier(.3,1.36,.46,1)`, so it overshoots a little as it lands) and its lines come in again one after another (6px up, 420ms, 40ms apart); the chart's two shapes travel to the zone's readings (720ms with a small overshoot) and the score counts; the zone's row takes the lime ground (350ms).
- **Depth.** The picture, the sensors and the card drift together a few pixels (a slow figure, about ±4px) while the grid stays still; under the pointer they move against it by up to 7px.
- **By hand.** Pointing at a sensor reads it and the sweep waits (dimmed) until the pointer leaves; clicking a sensor or a table row reads it and the sweep waits six seconds. Plus and minus zoom the picture (1, 1.08, 1.16; sensors and card keep their size). The grid key and the sensor key hide and show their layer; the third key pauses the sweep.
- **The button.** "PLAN THE FIX" slides up and out, "ADDED TO TODAY" with a tick slides in on a lime button; in a demo it returns after 1.9s. Once per sweep the page presses it by itself at the fourth zone.
- **Entrance.** Tag and headline rise 14px (600–700ms), the photograph rises 22px (900ms), the panel slides in from the left (800ms, after 250ms).
- **Sound.** A 30ms tick when a visitor reads a sensor, two short notes when they plan a fix. The sweep itself is silent.
- **Reduced motion.** No sweep, no drift, no entrance: one finished frame with Heron Strip read. Pointing and pressing still work, without travel.
- Everything pauses when the hero is off screen or the tab is hidden.

### Shorter and narrower screens

- When the photograph gets shorter the panel sheds lines in this order: the footer, the date line (and rows go to 25px), the chart shrinks to 78% wide, the chips, the legend and the table header, then the chart to 58%.
- Under 1180px wide: the centre links go, the headline is 40px, the rail goes and the panel is 254px.
- **Phone (390×844).** Nav: mark, wordmark and the small button. The tag, the headline at 31px and the line stack; the primary button is only in the nav. The photograph takes the rest of the screen (10px margins, radius 22) with a 78px grid, the three map keys at its top left and no zoom keys. The panel becomes a white sheet across the bottom of the photograph (radius 20 at the top): the chart at the left, "Soil health", the zone's name, a 30px score and the legend at its right, then two rows only, the one being read (lime) and the next. The sensors move to the part of the picture above the sheet (x, y in percent: 11, 43 · 30, 57 · 39, 15 · 63, 41 · 80, 12 · 88, 53). The alert card is 198px wide, without the two chips, and stands under a sensor in the top quarter, over one lower down.
