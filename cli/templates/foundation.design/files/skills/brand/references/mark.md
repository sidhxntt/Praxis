# Mark: wordmark, symbol, icon files

You are writing SVG by hand, so use what that does well: simple geometry, few points, exact numbers. Do not attempt a detailed illustration. If the owner needs one, or a drawn script, say that it is a job for a designer.

## Choose the form

- **Wordmark:** the name set in a chosen typeface with one deliberate change. This is right for most new products, because an unknown symbol says nothing without its name.
- **Letter in a shape:** the first letter, for square places.
- **Symbol:** only if one simple shape carries the product's idea. Describe it in five words. If you cannot, it is too complex.

One deliberate change is enough: a cut in one letter, one joined pair, a dot with a different shape. Changes in every letter make a word hard to read.

## Draw it

- Use a small whole-number grid: `viewBox="0 0 32 32"` for a symbol. Put edges on whole units so they stay sharp at 32 and 64 pixels.
- Use one or two stroke widths and one corner radius rule. Take the angles from a short list, such as 0, 45 and 90 degrees.
- Prefer filled shapes to strokes in the final file. A stroke keeps its look only while it scales with the drawing.
- Set colour with `currentColor`, so the mark follows the text colour in both themes. This works when the SVG is inline in the page, not when it is loaded with `<img>`.
- Leave out filters, masks and gradients unless the mark needs them. If ids are needed, make them unique, because two copies on one page share the same id space.

A symbol: a square with a quarter circle cut from one corner, and a dot in the gap.

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" fill="currentColor">
  <path d="M4 4h10a14 14 0 0 0 14 14v10H4z"/>
  <circle cx="24" cy="8" r="4"/>
</svg>
```

It has two shapes, whole-number coordinates and one colour. It shows the form. Do not use it as anyone's logo.

## Make it look right

Measured alignment and visible alignment differ. Correct by eye after the numbers are right:

- **Round and pointed shapes look small.** Let an O or an A pass the baseline and cap height by about 1 to 3 percent of the letter height.
- **Horizontal bars look thicker than vertical ones** of the same width. Make them slightly thinner.
- **A triangle in a circle looks off-centre** when its bounding box is centred. Move it towards its point: its centre of area is one third of the way from the base.
- **Letter spacing:** aim for equal area between letters, not equal distance. Two straight sides (H I) need the most distance, two round sides (O C) less, and open pairs (A V, L T) the least.
- **Symbol beside a wordmark:** align the symbol's visual centre with the middle of the x-height or cap height, whichever the name mostly shows, not with the text box.

Look at it large, at real size, blurred and upside down. Uneven weight shows up quickly that way.

## Small sizes

- The thinnest line and the narrowest gap must each be at least 1 pixel at the smallest size used. On a 32-unit grid shown at 16 pixels, that is 2 units. Use 3 or more where you can.
- Draw a simpler version for 16 to 32 pixels instead of shrinking the full mark: fewer parts, thicker lines, wider gaps.
- State the smallest size of the wordmark in `DESIGN.md`, as a height in pixels. Test it at that size on a normal and a high-density screen.

## One colour, and clear space

- The mark must work in one flat colour: black on white, white on black. Design it that way first and add colour last. If it needs two colours to be readable, change the shape.
- Keep a clear space around it on all sides. Tie it to the mark itself, such as the height of its x or half the width of the symbol, so it scales.
- Write down what must not happen: stretching, outlines, shadows, new colours, placing it on a busy part of a picture.

## Type to outlines, and the font licence

An SVG loaded as an image cannot fetch external files ([MDN](https://developer.mozilla.org/en-US/docs/Web/SVG/Guides/SVG_as_an_image)), so live `<text>` falls back to another font. In a logo file, turn letters into paths:

- in a vector editor, with its "convert text to outlines" or "object to path" command, or
- in code, for example with fontTools and its [SVGPathPen](https://fonttools.readthedocs.io/en/latest/pens/svgPathPen.html). Apply kerning yourself: outlines taken letter by letter have none.

Check the licence before you do this:

- **SIL Open Font License:** use in a logo is allowed without further permission, according to its [FAQ](https://openfontlicense.org/ofl-faq/).
- **Any other licence:** read it. Some font licences limit logo use or ask for a different licence. A font in someone's design tool is not proof of a licence for this use.
- Other people could use the same font. Your change to the letters is what makes the wordmark yours.

Keep the editable source, the font's name and version, and its licence together in the repository.

## Icon files

| File | Size | Notes |
|---|---|---|
| `favicon.ico` | 32 by 32, or 16, 32 and 48 in one file | Fallback for browsers that do not take the SVG. Google Search asks for a square icon and recommends larger than 48 by 48 ([docs](https://developers.google.com/search/docs/appearance/favicon-in-search)), so include 48 or offer a larger PNG |
| `icon.svg` | square `viewBox` | Sharp at every size. It can hold a `prefers-color-scheme` rule in a `<style>` element for dark browser tabs. Browsers differ, so choose colours that show on both |
| `apple-touch-icon.png` | 180 by 180 | For the iPhone home screen. Fill the whole square with an opaque colour and do not round the corners: the system does that. Other sizes are in [Apple's guide](https://developer.apple.com/library/archive/documentation/AppleApplications/Reference/SafariWebContent/ConfiguringWebApplications/ConfiguringWebApplications.html) |
| `icon-192.png`, `icon-512.png` | 192 and 512 | In the web app manifest. Chromium asks for both before the site can be installed ([web.dev](https://web.dev/articles/add-manifest)) |
| `icon-maskable-512.png` | 512 | A separate manifest entry with `"purpose": "maskable"`. Opaque to the edges, with the mark inside a centred circle 80 percent as wide as the icon, about 409 pixels here ([web.dev](https://web.dev/articles/maskable-icon)) |

Only a site that should be installable needs the last two rows. Do not combine `any` and `maskable` in one entry: the padding a mask needs makes the icon look small everywhere else.

```html
<link rel="icon" href="/favicon.ico" sizes="32x32">
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
```

Make `sizes` match what the file contains. With the Next.js App Router, put `favicon.ico`, `icon.svg` and `apple-icon.png` in the `app` folder instead, and it writes these tags ([docs](https://nextjs.org/docs/app/api-reference/file-conventions/metadata/app-icons)). In the other frameworks, put the files in the public folder and the tags in the page head.

Make the PNG files from the SVG with a tool the project or machine already has: a vector editor, an image library in the project, or a screenshot from a headless browser at the exact size. Ask before adding a dependency for it. Open each result and check its size.

## Share image

This is the picture shown when a link is posted.

- 1200 by 630 pixels, PNG or JPEG. Facebook recommends that size and sets a limit of 8 MB ([docs](https://developers.facebook.com/docs/sharing/webmasters/images/)). Keep it far smaller.
- Show the wordmark, one short line and, if it helps, one picture. It is often shown a few hundred pixels wide, so make text at least 48 pixels high, and keep it 60 pixels or more from the edges because some apps crop.
- Set `og:title`, `og:type`, `og:image` and `og:url`, which the [Open Graph protocol](https://ogp.me/) requires, and `og:image:alt`. Use an absolute `https` address for the image.

## The logo link

- The logo in the header is a normal link to the home page.
- **Logo alone:** the link's name says where it goes, "[Name] home". With `<img>`, put that in `alt`. With inline SVG, put `aria-label` on the link and `aria-hidden="true"` on the SVG.
- **Symbol beside the name as real text:** the text names the link, so the symbol gets `alt=""` or `aria-hidden="true"` ([W3C](https://www.w3.org/WAI/tutorials/images/functional/)).
- Make the link area at least 24 by 24 CSS pixels, the WCAG 2.2 AA minimum. 44 by 44 is easier on a phone. Give it a visible focus style.
- WCAG has no contrast requirement for logos. Aim for 3:1 anyway: a logo nobody can see does not work.
- Set `width` and `height` on the image so the header does not jump while it loads.
