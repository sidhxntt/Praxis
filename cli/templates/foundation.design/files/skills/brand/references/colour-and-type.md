# Colour and type

## Contrast numbers

From [WCAG 2.2](https://www.w3.org/TR/WCAG22/), level AA unless noted:

| What | At least |
|---|---|
| Text, including placeholder and hover text | 4.5:1 |
| Large text: 24px and up, or bold from about 18.5px | 3:1 |
| Icons, input borders and other parts needed to recognise a control or its state | 3:1 |
| Focus indicator against the colours next to it | 3:1 |
| Text at level AAA (optional) | 7:1, large text 4.5:1 |

- Do not round. 4.499:1 fails ([explanation](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html)).
- Disabled controls, pure decoration and logos are exempt.
- Colour is never the only sign of a state or a link. Add a word, an icon or an underline ([explanation](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html)).

## Build a palette from one colour

Work in [`oklch(L C H)`](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Values/color_value/oklch): lightness from 0 to 1, chroma from 0 (grey) to about 0.4, hue as an angle. Equal steps in L look close to equal, which is not true of HSL. L is still not a contrast ratio, so measure each pair.

1. **Choose the hue for a reason:** the material, the place, the trade, or a gap between competitors. Look at three competitors first. If they are all blue, blue needs a good reason.
2. **Make the neutrals from it.** Same hue, chroma 0.004 to 0.02. Pure grey is also fine if you choose it on purpose.
3. **Set `primary`.** Keep the hue and move L until text on it passes. White text usually needs L of about 0.55 or less. Yellow, lime and light orange look muddy that dark, so keep them light and use near-black text.
4. **Stay inside sRGB** unless you add a fallback. How much chroma fits depends on L and H. The script below warns you.
5. **Stop there.** Add a second hue only for a job the first cannot do. Error red is separate from the brand. If the brand is red, errors also need an icon and words.

An example from hue 165, measured with the script below:

| Token | Light | Dark | Contrast, rounded down (light, dark) |
|---|---|---|---|
| `background` | `oklch(0.985 0.004 165)` | `oklch(0.17 0.012 165)` | |
| `foreground` | `oklch(0.2 0.015 165)` | `oklch(0.95 0.006 165)` | 17.2, 16.5 on `background` |
| `muted` | `oklch(0.955 0.008 165)` | `oklch(0.26 0.014 165)` | |
| `muted-foreground` | `oklch(0.48 0.02 165)` | `oklch(0.72 0.015 165)` | 5.6, 6.2 on `muted` |
| `primary` | `oklch(0.45 0.09 165)` | `oklch(0.8 0.12 165)` | 6.8, 10.7 on `background` |
| `primary-foreground` | `oklch(0.985 0.004 165)` | `oklch(0.2 0.015 165)` | 6.8, 10.1 on `primary` |
| `border` | `oklch(0.9 0.01 165)` | `oklch(0.3 0.015 165)` | 1.2, 1.4: for dividers only |

Do not copy these values: they show the shape of a palette. The border row shows a common mistake. A hairline this faint is fine between sections, but if it is the only sign of an input, use a stronger border, such as L 0.62 here (3.4:1), or give the field another visible sign.

### Measure it

Save this outside the source folders and run it with two colours, as six-digit hex or `oklch()`:

```js
// node contrast.mjs "oklch(0.2 0.015 165)" "#ffffff"
const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const clip = (v) => Math.min(1, Math.max(0, v));
const toLinear = (s) => {
  const o = s.match(/oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+([\d.]+)/);
  if (!o) {
    const n = s.replace("#", "");
    return [0, 2, 4].map((i) => lin(parseInt(n.slice(i, i + 2), 16) / 255));
  }
  const L = o[2] ? o[1] / 100 : +o[1];
  const [a, b] = [Math.cos, Math.sin].map((f) => o[3] * f((o[4] * Math.PI) / 180));
  const [l, m, k] = [[0.3963377774, 0.2158037573], [-0.1055613458, -0.0638541728], [-0.0894841775, -1.291485548]]
    .map(([p, q]) => (L + p * a + q * b) ** 3);
  const rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * k,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * k,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * k];
  if (rgb.some((v) => v < -0.001 || v > 1.001)) console.warn(`${s} is outside sRGB: lower the chroma`);
  return rgb.map(clip);
};
const lum = (s) => toLinear(s).reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0);
const [hi, lo] = process.argv.slice(2, 4).map(lum).sort((x, y) => y - x);
console.log(((hi + 0.05) / (lo + 0.05)).toFixed(3));
```

It handles opaque colours only. For a transparent colour, or text over a picture, measure the colour that is really on the screen at its worst point.

## Light and dark

- Decide whether the site needs both. One theme done well is a valid choice. Record it.
- Dark is not light turned over. Raise the lightness of `primary` and lower its chroma if it seems to glow. Show raised surfaces by making them lighter, because shadows hardly show.
- Avoid pure white text on pure black for long reading. L of about 0.95 on 0.17 is easier on many eyes and still far above 7:1.
- Measure every pair again in the second theme.
- Set [`color-scheme`](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/color-scheme) so scrollbars and form controls follow.

## Map it to the tokens

The site uses shadcn-style tokens ([reference](https://ui.shadcn.com/docs/theming)). A surface token such as `card` has a partner, `card-foreground`, for the text on it. Components use tokens only, never a raw colour.

| Token | Its job |
|---|---|
| `background`, `foreground` | The page and its text |
| `card`, `card-foreground` | Surfaces that hold content |
| `muted`, `muted-foreground` | Quiet areas, and secondary text. Measure `muted-foreground` on `background`, `card` and `muted` |
| `primary`, `primary-foreground` | The main action. Little else, or it stops pointing at anything |
| `secondary`, `accent` | Quieter buttons, and hover or selected states. They can be neutral |
| `border`, `input` | Dividers, and field edges |
| `ring` | Keyboard focus. 3:1 against the colours around it |

Use the token names this project's `DESIGN.md` already has. Change the value in its front matter and in the theme CSS together. If the front matter holds hex values, write hex there and keep the format consistent.

## Choose typefaces

One family is enough for most products. Take a second only if it has its own job, such as headings, or numbers and code. Two similar sans-serifs look like a mistake.

Set the real headline, a paragraph, a button and a row of numbers from this product, then check:

- **Characters:** every language the site will use, the currency signs, and accents such as é, ř and ł.
- **Look-alikes:** `Il1` and `O0`, if people read codes or amounts.
- **Numbers:** tabular figures for tables and prices (`font-variant-numeric: tabular-nums`).
- **Weights:** a regular and a bolder one that is clearly different. If the font has no bold or italic, the browser fakes it.
- **Small sizes:** 14px on a normal screen. Fonts drawn for headlines often fail here.
- **Reason:** something that links it to this product. "It is popular" is a reason to look further.

Then set the scale in `DESIGN.md`: body text of 16px or more with a line height of about 1.5, lines of 45 to 75 characters, and headings with a tighter line height (about 1 to 1.2). Large headings usually need slightly negative letter spacing, and small text in capitals needs positive.

## Font licences

- **[SIL Open Font License](https://openfontlicense.org/):** allows commercial use, self-hosting and logos. You may not sell the font by itself. Include the copyright notice and licence text with the font files.
- **Changed files:** cutting out characters counts as a modification under the OFL. If the font has a Reserved Font Name (see the top of its licence file), the changed version may not use that name. The [FAQ](https://openfontlicense.org/ofl-faq/) explains this and conversion to WOFF2.
- **Where to check:** the licence file in the font's own repository or download. The licence is also shown on its page at [Google Fonts](https://fonts.google.com/). A site that calls a font "free" is not a source.
- **Commercial fonts:** web, app and desktop use are often sold as separate licences, sometimes with a limit on page views. The owner buys them. Do not commit such files to a public repository unless the licence allows it.

Record the name, version, source and licence of each family in `DESIGN.md`.

## Self-host them

1. Put `.woff2` files in the public fonts folder with the licence beside them. No request to a third party is needed, and the visitor's address is not sent to one.
2. Ship only the weights you use. A variable font can replace several files, but may be larger than one static file.
3. Declare each with `@font-face` and a `font-display`. `swap` shows text at once and may shift it when the font arrives. `optional` avoids the shift but may skip the font on a slow connection.
4. Give the fallback font [`size-adjust`](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@font-face/size-adjust) so the text moves less at the swap.
5. Preload at most the one file used in the first screen, then measure whether it helped. More advice is on [web.dev](https://web.dev/articles/font-best-practices).
