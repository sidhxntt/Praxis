# Colour and images

Contents: [token roles](#token-roles) · [one strong colour](#one-strong-colour) · [contrast](#contrast) · [dark grounds](#dark-grounds) · [images](#images) · [alt text](#alt-text) · [honest placeholders](#honest-placeholders)

## Token roles

Name a colour by its job. Components use the job, so a new look is an edit in one file.

| Token | Job | Not for |
|---|---|---|
| `background` / `foreground` | The page and its text | |
| `card` / `card-foreground` | Raised surfaces: cards, popovers, dialogs | Boxes around everything |
| `muted` | A second ground, quiet panels, skeletons | Text |
| `muted-foreground` | Captions, metadata, help text | The only place a needed fact is written |
| `primary` / `primary-foreground` | The main action, the selected state | Large grounds, decoration |
| `secondary` | Quieter actions, chips | A second brand colour |
| `border` | Hairlines, card edges | The only edge of a field (see below) |
| `ring` | Keyboard focus | |
| `destructive` | Delete, errors | Emphasis |

- Values live as CSS variables on `:root`. `@theme inline` maps them to utilities, so `bg-primary` follows the variable when the theme changes: <https://tailwindcss.com/docs/colors>.
- No hex values and no palette classes (`bg-blue-600`) in components. Search for them before you finish.
- State colours (success, warning, error) are not brand colours. Pair each with a word or an icon; colour alone tells nothing to a person who cannot see it.
- A colour used by one section only stays in that section and is written down as such. Our pages keep one to three of these and say in `DESIGN.md` that they are not tokens, so they do not spread.

## One strong colour

Give one strong colour one meaning and leave it out everywhere else. Its strength is its absence.

- Orange means "what happens next" on the forecasting page: the forecast, the newest notice, the filled part of the scale.
- Lime means "switched on" on the security page.
- Yellow is for needles and readings on the dark instrument panel, and never appears on a light ground.

Rules:

- Write the meaning in one sentence. If the colour also marks "nice heading", it means nothing.
- Around it, use greys with a slight lean towards the colour, or away from it. Pure grey beside a warm colour looks dirty.
- Limit it to about a tenth of the screen, or give it the whole screen. The middle is weak.
- Two strong colours need two meanings a visitor can name.

## Contrast

Minimum ratios from WCAG 2.2 AA. Results are not rounded: 4.49 fails.

| What | Ratio |
|---|---|
| Text | 4.5:1 |
| Large text: 24px and up, or about 18.5px and up in bold | 3:1 |
| Edges and icons needed to recognise a control, focus rings, chart lines | 3:1 |
| Disabled controls, decoration, logos | none |

<https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html> · <https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html>

Aim higher where people read for long: 7:1 for body text costs nothing. Body text in our ten pages is between 10.5 and 21:1, captions between 6.5 and 13.5:1.

Compute it; do not judge by eye. Paste into `node` and call `ratio("#4a4a4a", "#dddedf")`:

```js
const light = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
```

Mistakes we measured in our own colours:

| Pair | Ratio | So |
|---|---|---|
| Orange `#fe9c00` on light grey `#dddedf` | 1.6 | A mark on that ground, never text. On black it is 10. |
| Lime `#b7dc4a` on pale green `#f0f8e8` | 1.4 | Only used on near-black, where it is 11.8 |
| White on orange `#e35111` | 3.9 | Fails for small text. Black on it passes at 5.5, or darken it to `#d44413` for white at 4.5 |
| A usual hairline `border` on `background` | 1.3 to 1.9 | Fine between sections. Too weak as the only edge of an input |

An input or a checkbox therefore needs more than `border-border` alone: an edge at 3:1, or a fill at 3:1. A visible label that marks where the field is can also satisfy the rule, but a clear edge is easier for everybody.

Text over a picture: measure against the lightest and the darkest part behind the letters, at each width, because the picture moves under the text. If it fails, move the text to a calm part, or put a solid panel or a gradient behind it. A blur alone does not fix contrast. Keep running text off glass.

## Dark grounds

- Start from near-black with the hue of the brand, not `#000`: ours are `#071a19`, `#0f1511`, `#0b0b0b`. Pure black is a choice for a loud page.
- Text at about 90% white, captions around `#b5b5b5` on `#0b0b0b` (9.6:1).
- Raise a surface by making it lighter. Shadows hardly show on dark.
- Strong colours look stronger on dark. Lower the saturation of large areas and keep the full strength for the small mark.
- Light text on dark looks bolder: use one weight less, or slightly more tracking, for long text.
- A dark section on a light page needs its own set of values for text, muted text, border and ring. Set the variables on the section, and every component inside follows:

```css
.night {
  --background: #071a19; --foreground: #eef0ea; --muted-foreground: #bad4ca;
  --card: #0c2524; --border: #24403e; --ring: #bad4ca;
  background: var(--background); color: var(--foreground);
}
```

This works only when the theme maps utilities with `@theme inline`.

- For a full dark mode, set `color-scheme` too, so scrollbars and native controls match. Check every contrast pair again; a pair that passes in light says nothing about dark. If the project has no dark mode, do not add one unasked.

## Images

Choose a picture because it shows something. A screenshot of the real product, a photo of the real thing, a diagram of the real process. Next best is honest type and colour. An unrelated stock photo is worse than none.

**Format**

| Content | Format |
|---|---|
| Photos, renders | AVIF or WebP, with a fallback only if your browser targets need one |
| Transparent renders | WebP or AVIF |
| Logos, icons, line drawings | SVG, inline when it takes the text colour |
| Short loops | Muted video (`muted playsinline`), not GIF |

**Size**

- Ship the largest width the page shows, times 2 for sharp screens, and let the browser choose. A 3200px file in a 400px slot is a fault.
- Always set `width` and `height` (or `aspect-ratio`), so nothing jumps while it loads.
- `sizes` says how wide the slot is. Without it the browser assumes the full width of the screen and loads too much.

```html
<img src="/img/desk-800.webp"
     srcset="/img/desk-480.webp 480w, /img/desk-800.webp 800w, /img/desk-1600.webp 1600w"
     sizes="(width < 768px) 100vw, 50vw"
     width="1600" height="1000" loading="lazy" decoding="async"
     alt="A repair desk with three bicycles in the queue">
```

- `<picture>` with `media` when the phone needs a different crop, `<picture>` with `type` when formats differ: <https://developer.mozilla.org/en-US/docs/Web/HTML/Guides/Responsive_images>.
- Use the framework's image component where the project already does. It writes the same attributes.

**Loading**

- The largest picture of the first screen: `fetchpriority="high"`, never `loading="lazy"`, and present in the HTML, not added by a script or a CSS background. <https://web.dev/articles/optimize-lcp>
- Everything below the first screen: `loading="lazy"`.
- Weight, our working limits: first-screen picture 200 KB, others 100 KB, icons 5 KB. The stills our landing pages need for the whole page are 184 to 389 KB together.
- Our pages put a small still in the HTML and swap in the sharp version when it is near the screen and shown larger than the still. If the sharp file is missing, the still stays.

**Fit**

- One light, one angle, one treatment across a page. Mixed icon sets and mixed photo styles look like leftovers.
- `object-fit: cover` crops: set `object-position`, and check the subject's face or product at all three widths.
- Record the source and licence of each file (our templates keep a `NOTICE`). No picture without a known licence.

## Alt text

- A picture that informs: say what it tells, in one short sentence, without "image of".
- A picture inside a link or button: say where it goes or what it does.
- Decoration, or a picture the text beside it already describes: `alt=""`. Leaving `alt` out is a fault, because a screen reader may then read the file name.
- Charts and diagrams: a short alt, and the data or the conclusion in text nearby.
- A canvas that is decoration gets `aria-hidden="true"`; text drawn as shapes gets the same words as real text beside it.

Decision tree: <https://www.w3.org/WAI/tutorials/images/decision-tree/>.

## Honest placeholders

Never invent proof. That covers customers, logos, reviews, star ratings, awards, user counts, percentages, certifications, partners, and "as seen in". It misleads visitors, it can break the law, and it stays online because everybody assumes somebody checked it.

When a fact is missing:

1. Leave the section out if it has no job without the fact. A testimonials section without testimonials is not a section.
2. Or use a neutral stand-in that cannot be mistaken for the real thing: "Placeholder price", "Sample data", "Customer quote goes here", a grey box labelled with the picture it needs and its size.
3. Say on the page that example figures are examples, near the figures. Our security page heads its log "Scan log, Sample data". Our car page says "A fictional car. Versions, figures and prices are placeholders."
4. List every placeholder in your reply, with the file it is in, so the person can replace them.

Also:

- Example people are roles ("Shop owner"), and addresses end in `example.com`.
- No real company's name, logo or interface as filler.
- A generated picture is never shown as a photo of a real customer, team, place or product.
- A demo that runs on made-up data says so.
- Claims such as "fastest", "secure" or "compliant" need a source the person gave you.
