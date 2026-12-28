# Quality limits and checks

Contents: [run](#run) · [accessibility](#accessibility) · [performance](#performance) · [responsive](#responsive) · [metadata and search](#metadata-and-search) · [reporting](#reporting)

The level for access is WCAG 2.2 AA: <https://www.w3.org/TR/WCAG22/>. Automated checks find only part of the faults, so the hand checks below are not optional for medium and large work.

## Run

1. `look.mjs` on each changed page: errors, failed requests, sideways scroll, alt, headings, tap targets, small text, reduced motion.
2. The project's own checks, named in `AGENTS.md`.
3. Lighthouse on a production build, not on the dev server. It is in the Lighthouse panel of Chrome.
4. By hand: keyboard, zoom, one real phone when there is one.

What `look.mjs` does not check: contrast, keyboard order, focus rings, labels, wording, speed, and anything behind a click.

## Accessibility

| Check | Limit | WCAG |
|---|---|---|
| Text contrast | 4.5:1; large text 3:1 | 1.4.3 |
| Control edges, icons, focus ring | 3:1 against what is beside them | 1.4.11 |
| Zoom to 200% | Nothing lost, text really grows | 1.4.4 |
| 320px wide, which is 1280 at 400% zoom | No sideways scroll of the page, except for tables, maps and the like inside their own box | 1.4.10 |
| Text spacing set by the visitor | Nothing clipped | 1.4.12 |
| Tap target | 24x24px at least, or enough space around it. We build 44x44 for touch. | 2.5.8 |
| Dragging | Also works with a tap or keys | 2.5.7 |
| Movement that starts by itself and lasts over 5 s | Can be paused | 2.2.2 |
| Flashing | Not more than 3 times a second | 2.3.1 |
| Focus | Visible, and not hidden behind a sticky bar | 2.4.7, 2.4.11 |
| Errors | Named in text at the field, with a suggestion | 3.3.1, 3.3.3 |
| Sign-in | No puzzle or memory test as the only way; paste and password managers work | 3.3.8 |

Structure:

- `<html lang>` is set and right. One `<main>`, plus `<header>`, `<nav>`, `<footer>`.
- One `h1` that says what the page is; levels do not skip downwards.
- A link goes somewhere, a button does something. Never a `<div>` with a click handler.
- Every control has a name. An icon button has an `aria-label` or hidden text. The visible words are part of the name.
- Native elements before ARIA. A wrong role is worse than none.
- Decorative canvas, giant repeated words and copies made for an effect are `aria-hidden="true"`, hold no focusable element, and carry no `id` that exists elsewhere.

Focus ring, on everything that can take focus:

```html
<a class="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring" href="/docs">Docs</a>
```

Never remove an outline without putting another in its place. Look at the ring on every ground the page has.

Keyboard pass, about two minutes:

1. Load the page and press Tab. The first stop is the skip link; it works.
2. Tab to the end. The order follows the reading order; you always see where you are; nothing invisible takes focus.
3. Use each control with its own keys: Enter for links, Enter or Space for buttons, arrows inside radio groups, tabs and sliders.
4. Open and close every menu and dialog. Focus goes in, Escape closes, focus comes back.
5. Shift+Tab back up. You are never stuck.

Then listen once with a screen reader to the main task, if you have one. Say so if you have not.

## Performance

Core Web Vitals, measured at the 75th percentile of real visits, on phones and desktops separately. <https://web.dev/articles/vitals>

| Measure | Good | Poor | Usual cause |
|---|---|---|---|
| LCP, largest thing painted | 2.5 s or less | over 4 s | Slow server, a late or huge first picture, fonts that block text |
| INP, answer to an input | 200 ms or less | over 500 ms | Long scripts, large re-renders |
| CLS, things that jump | 0.1 or less | over 0.25 | Pictures without size, late banners, font swap |

Our working limits. They are ours, not a standard; change them in `DESIGN.md` when the product needs it.

| What | Limit |
|---|---|
| First screen, all files together | 500 KB, before any film |
| JavaScript for a landing page | 170 KB compressed |
| First-screen picture | 200 KB |
| Font files on the first screen | 2 files, 100 KB together |
| Requests to other companies' servers | 0 without a reason; each one is named |

For LCP:

- Find out what the largest thing is before you improve anything (Performance panel, LCP marker). Often it is text.
- If it is a picture, it is in the HTML, not lazy, and has `fetchpriority="high"` on that one only: <https://web.dev/articles/optimize-lcp>.
- Render the first screen on the server or at build time where the framework can.

For INP:

- Change the screen first, then do the work. Split work longer than 50 ms.
- Load heavy parts (charts, editors, 3D, maps) when they come near the screen or are asked for.
- Do not re-render on scroll or pointer moves. Write a CSS variable in one animation frame.

For CLS:

- `width` and `height` on every `img`, `video` and `iframe`. Reserve the height of anything that comes late.
- New content appears below, or over the page, not above what is being read.
- Match the fallback font with `size-adjust`. Move things with `transform`. <https://web.dev/articles/optimize-cls>

A lab run cannot measure INP and shows LCP for one machine. Report it as "Lighthouse, production build, mobile preset", with the numbers. Do not call it real visits.

## Responsive

Widths to look at: 390, 768 and 1440 with `look.mjs`. For medium and large work also 320 or 360, 1024, 1920, and a phone on its side (844x390).

- [ ] No sideways scroll at any width from 320 up. Do not hide it with `overflow-x: hidden` on the page: find the element. On a wrapper that rule also breaks `position: sticky` inside it; `overflow-x: clip` does not.
- [ ] 390 is composed, not squeezed: the order makes sense, the main action is on the first screen, lines are not three words long.
- [ ] 768 is looked at in its own right. It is where most layouts are worst: cards too narrow, menus that nearly fit, text in a scaled drawing too small.
- [ ] At 1920 text lines are no longer than at 1440, and pictures are still sharp.
- [ ] Full-height parts use `svh` or `dvh`. Bars at the edges respect `env(safe-area-inset-*)`.
- [ ] Nothing needs hover. Touch targets are 44px, about 8px apart.
- [ ] The longest real name, a word of 30 letters, a large price and an empty value all fit. If the product has other languages, leave room: German is often about a third longer than English.
- [ ] Turning the phone, and opening the keyboard, hide nothing that is needed.

Common causes of sideways scroll: a fixed width, `100vw` where there is a scrollbar, a long word or link (`overflow-wrap: anywhere`), a grid column `1fr` with wide content (`minmax(0, 1fr)`), a flex child (`min-width: 0`), a wide table or code block without its own scroll box, an element shifted off the right edge.

## Metadata and search

Each public page has, in the HTML the server sends:

- [ ] `<title>` of its own: what the page is, then the name. About 60 characters show in results; the important words come first.
- [ ] `<meta name="description">` of its own, one or two sentences, true. There is no fixed limit, but results cut it to fit: <https://developers.google.com/search/docs/appearance/snippet>.
- [ ] `<meta name="viewport" content="width=device-width, initial-scale=1">`, without `maximum-scale` or `user-scalable=no`.
- [ ] `<link rel="canonical">` with the full address.
- [ ] `og:title`, `og:type`, `og:url`, `og:image` with a full address, and `og:image:alt`: <https://ogp.me/>. A picture of 1200x630 suits most places that show it. Keep words in it large.
- [ ] An icon as SVG, and a 180x180 `apple-touch-icon`.
- [ ] `theme-color` matching the ground.
- [ ] Real links with `href`. Headings and main text are in the HTML and not only added by a script.
- [ ] A sitemap and a `robots.txt` for the public pages. Private and test pages have `noindex` or need a login.
- [ ] Structured data only for facts that are on the page. Never a rating nobody gave.
- [ ] A missing page answers with status 404 and offers a way on.

Use the framework's own way to set these (metadata in Next.js, the head in Astro, the title and meta services in Angular). A Vite or Vue app rendered only in the browser sends the same tags for every address: put the most important ones in `index.html`, and tell the person that shared links will all look the same unless the pages are prerendered.

Check: open the page's source, not the inspector, and search for the title, the description and the first heading.

## Reporting

Give the person what they can act on:

```text
Checked: /pricing at 390, 768, 1440 with look.mjs (0 faults), keyboard by hand, contrast of the 6 text pairs.
Not checked: Safari, a real phone, a screen reader.
Open: prices are placeholders (pricing section, 3 places). Text over the hero picture is 3.8:1 at 768; needs a decision.
```
