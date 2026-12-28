# Layout and type

Contents: [the grid](#the-grid) · [spacing](#spacing) · [hierarchy](#hierarchy) · [type scale](#type-scale) · [reading text](#reading-text) · [fluid sizes](#fluid-sizes) · [fonts](#fonts) · [why a page looks generic](#why-a-page-looks-generic)

`DESIGN.md` wins over every number here. Use these when it is silent.

## The grid

- One content width for the whole site (`max-w-content` in Praxis themes, 1200px is common), centred, with one side gutter: about 20px on a phone, 44px at 1440.
- A block may break out of that width only for a reason: a picture, a poster word, a table.
- Choose columns from the content. Two unequal parts (5 and 7 of 12) give a page a direction. Three equal columns are right only when three things really are equal.
- Set the order in HTML, then place it. Never use CSS `order` to change the meaning on a phone: keyboard and screen reader follow the HTML.
- A component used at several widths (a card in a sidebar and in the main column) reacts to its container, with a container query. The page itself reacts to the screen, with a media query. Both are built into Tailwind CSS 4: <https://tailwindcss.com/docs/responsive-design>.
- Phone first. Under about 700px compose again for portrait. Do not scale the desktop board down.

What our pages do in portrait:

- The robot stands between two giant words on a desktop. On a phone the first word is above it, the second below.
- The capsule lies down on a desktop. On a phone it stands up, and the arrow points down instead of left.
- The road with three stops, which is the price picker, turns upright.

A layout drawn as one picture and scaled as a whole has a trap: text shrinks with it. One of our boards is right at 1440 and at 390, and its captions are under 7px at 768. Give text a floor (`max(14px, …)`) or recompose earlier.

## Spacing

- Steps of 4px: 4, 8, 12, 16, 24, 40, 64, 96, 120. Tailwind's scale already is this (`p-1` = 4px).
- Space shows what belongs together. The gap inside a group is at most half the gap around it. A heading is closer to its own text than to the block above.
- Section padding about 64px on a phone, 120px at 1440. Keep it the same down the page, except where one section is meant to feel different.
- Use `gap` on the parent. Margins on children add up in ways the next edit breaks.
- Align by what the eye sees. Large type needs a small negative offset to line up with small type; an icon in a round button is centred by its shape, not by its box.
- To separate two things, try space first, then a change of ground, then a hairline, then a card. Most cards are not needed.

## Hierarchy

One thing is first on each screen. If two things compete, make one of them smaller; do not make the other louder.

- Differences must be large to read as intended: neighbouring levels at least 1.25 times apart in size, or clearly different in weight or colour. 18px beside 16px looks like a mistake.
- Use at most two signals for one step. Size and weight are enough; size, weight, colour, capitals and an underline are shouting.
- Quiet the rest: labels in `muted-foreground`, secondary actions as outline or plain text.
- Numbers people compare use tabular figures (`tabular-nums`), right-aligned in tables.

Check: blur the screenshot, or view it at 25%. The first thing you see must be the thing that matters.

## Type scale

Six or seven levels are enough for a site. These are the ranges in our ten pages, phone to desktop:

| Level | Phone | Desktop | Line height | Tracking | For |
|---|---|---|---|---|---|
| Display | 36 to 76px | 84 to 184px | 0.82 to 1 | -0.03 to -0.075em | One to six words |
| Headline | about 34px | about 52px | 1 to 1.1 | -0.035em | Section titles |
| Title | about 20px | about 22px | 1.1 to 1.2 | -0.015em | Card and plan names |
| Lead | about 19px | about 24px | 1.35 | -0.01em | One paragraph under a title |
| Body | 15 to 17px | 16 to 20px | 1.3 to 1.45 | about 0 to -0.02em | Running text |
| Label | 14px or more | 14 to 17px | 1.3 | 0 | Captions, units, metadata |

- The larger the type, the tighter its lines and letters. The smaller, the looser. Small capitals need positive tracking, about 0.04em.
- App screens need less range: body 14 to 16px, page title 24 to 32px.
- Nothing a person has to read is under 12px. Fields on phones are at least 16px, because Safari on iPhone zooms into smaller ones.
- `text-wrap: balance` on headings of a few lines, `text-wrap: pretty` on paragraphs. Put a non-breaking space where a break would leave one word alone.
- Headings keep their order (`h1`, `h2`, `h3`) whatever size they are drawn in.

## Reading text

- 45 to 75 characters to a line: `max-w-prose` gives about 65. Centred text only for up to three lines.
- Line height 1.4 to 1.6 for paragraphs. Longer lines need more.
- Left-aligned, never justified. Paragraphs are separated by space, not by an indent as well.
- Long-form pages (docs, articles, legal text): body at 17 to 18px and line height 1.6, even when the landing page is tighter.
- The text must survive a visitor's own spacing settings (line height 1.5, letters 0.12em): no fixed heights on text boxes. <https://www.w3.org/TR/WCAG22/#text-spacing>

## Fluid sizes

`clamp(min, base + slope, max)` grows a size between two widths without breakpoints. To go from `a` px at 390 to `b` px at 1440:

```text
slope = (b - a) / (1440 - 390) * 100   in vw
base  = a - slope * 390 / 100          in px
```

Example, 40px to 84px: `clamp(40px, 23.657px + 4.19vw, 84px)`.

- Use it for display type, section padding and gutters. Body text hardly needs it: 17px to 18px at most.
- Always include a fixed part. A size in `vw` alone does not grow when the visitor zooms.
- Bounds in `rem` follow the visitor's own font size; bounds in `px` do not. New themes should use `rem` (divide by 16). In a theme that uses `px`, change all levels together or none.
- Zoom the page to 200% and check that text grew and nothing was lost. This is a requirement (WCAG 1.4.4), and MDN has the detail: <https://developer.mozilla.org/en-US/docs/Web/CSS/clamp>.

A Tailwind CSS 4 theme holds the size and its companions together, so `text-display` sets all of them (<https://tailwindcss.com/docs/font-size>):

```css
@theme {
  --text-display: clamp(2.5rem, 1.4786rem + 4.19vw, 5.25rem);
  --text-display--line-height: 0.9;
  --text-display--letter-spacing: -0.045em;
  --text-display--font-weight: 500;
}
```

## Fonts

- One family can carry a whole site. Seven of our ten pages use a single family, or two cuts of it, and differ through size, width and weight. Two families need two jobs: one for statements, one for reading. Three is one too many.
- Choose for the product: extra-wide black capitals for the studio that jokes, one tight grotesque for the car, a heavy lower-case one for the measuring device.
- Host fonts yourself. Put WOFF2 files and their licence under `public/fonts/<family>/`. Fontsource packages have open fonts ready to copy. Nothing should load from another company's server.
- Check the licence before you subset or host a font. An installed font on your machine is not a licence.
- A variable font replaces several files once you use three or more weights. For one or two weights, static files can be smaller.
- `font-display: swap` for text that must be readable at once. Then match the fallback with `size-adjust` in a second `@font-face`, so the swap does not move the page.
- Preload at most the one or two files used on the first screen. Preload ignores `unicode-range`, so never preload every subset.
- Framework helpers (such as the font module of Next.js) do the hosting and the fallback metrics; use them where the project already does.

Background: <https://web.dev/articles/font-best-practices>.

A wordmark is a drawing, not a font: ship it as SVG outlines with a text name for assistive technology.

## Why a page looks generic

A generic page is one where no choice came from the product. These are the signs we look for, and what our pages did instead.

| Sign | Do this instead | How our pages solved it |
|---|---|---|
| Headline that fits any company, small label above it, two buttons, a screenshot below | One claim, one action, one object that shows the product | The forecasting page opens on one coil that turns and rests as a knot; its three thumbnails lead to the parts of the page where the coil is used |
| Three equal cards with an icon, a title and two lines | Give each point its own size and its own small instrument | Accuracy is rings, speed is a wave, scale is a field of dots, privacy is an eye that closes, in an uneven grid |
| The same section repeated: centred title, paragraph, grid | Each section is a different kind of thing | One poster of type, one instrument to use, one choice to make, one line of footer |
| A colour from a default palette, then a gradient to a second one | One strong colour with one job | Red has the whole studio page; there is no second colour, shadow or gradient |
| Everything in rounded boxes with a soft shadow | Space and a change of ground; a box only for something that is an object | Three chapters on three grounds: red, white, near-black |
| Type between 16 and 48px, all medium | A real jump, and few words | The car's name at 184px beside readings at 14px |
| "Trusted by" logos, five-star quotes, round numbers | Facts you can show, or nothing | One of ours says: "a fictional product. Plans, prices, people and numbers on this page are placeholders" |
| Pricing as three identical cards with a highlighted middle | Show what grows from plan to plan | One ball is one chat at a time: 1, 5 or 40 balls in the card |
| Everything fades up while scrolling | Most things simply are there | Two large movements per page; the rest is small or still |
| Text written to fill the layout | Text first, then the layout | "How full should it be?", "How much duck?", "Pay by the prediction" are price headings nobody else could use |

Two ways to test your page:

1. Cover the logo. Can a stranger tell what is sold?
2. Name the one thing a visitor would describe to a friend tomorrow. If there is nothing, step 2 of the skill was skipped.

Being different is not the aim either. Navigation, forms, tables and settings should work the way people already know. Spend the strangeness in one place.
