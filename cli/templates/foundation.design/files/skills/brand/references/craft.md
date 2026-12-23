<!-- construct-placeholder: temporary content, replace before release -->

# Craft: how to draw it and how to judge it

## The logo test (Sagi Haviv, Chermayeff & Geismar & Haviv)

- **Appropriate.** It has the right feeling for the business. It does not have to show what they do.
- **Distinctive.** After one look someone could describe it or doodle it. Nobody in the category has it.
- **Simple.** It survives 16 px, one colour, a stamp, embroidery, a van at 50 km/h.

## Which kind of mark

- **Symbol + wordmark** is the standard. The symbol carries the avatar, the app icon, the stamp and the pattern; the wordmark carries the name. Each must work without the other.
- **Monogram + wordmark** when the name is long and its initial has a shape worth owning. A letter in a circle is not a monogram: the letter itself must be drawn.
- **Emblem** (name inside a shape) for trades, food, clubs: things that get stamped, stitched and stuck on. It still needs a simple small version.
- **Wordmark only** is the rare exception: a very short name whose letters are redrawn enough to be the mark. Write the reason in `logo.whyNoSymbol`, and make the favicon from its most characteristic letter.

## Drawing the wordmark

1. Choose the face for its skeleton, not its decoration: look at the letters actually in this name. A name with a, g, R, y shows a face's character; a name of i, l, n, o does not, so the weight and spacing must do the work.
2. `node <skill>/scripts/font.mjs "<Family>" <weight> --out <folder>/fonts` then `node <skill>/scripts/wordmark.mjs --font ... --text "Name" --out <folder>/.work/wm.svg`. You get one `<path>` per letter and the measurements: cap height, x-height, stem, each letter's box.
3. Set the tracking by eye in the render: tight for heavy display weights (try -10 to -30), open for small capitals (60 to 120).
4. Make at least one move by hand, and make it carry the idea. Do it with `shape.mjs`, in the coordinates `wordmark.mjs` printed (baseline y=0, up is negative), so the result is real geometry that prints, cuts and stitches:
   - **cut**: `node <skill>/scripts/shape.mjs wm.svg --out cut.svg --only l0 --subtract "rect:60,-80,60,20,10"` takes a slot out of the first letter. Shapes are `rect:x,y,w,h[,radius]`, `circle:cx,cy,r`, `poly:x,y x,y …`, `line:x1,y1,x2,y2,thickness`, or path data. A diagonal cut is a `line:` across the whole name.
   - **slice and shift**: `--slice y=-60 --shift 14,0 --gap 6` splits the name along a line and moves the lower part (a waterline, a fold, a step, a tear). `x=` slices vertically.
   - **weld**: `--unite "rect:…"` joins a bar, a tail or an underline to the letters it touches, as one shape; a shape that touches nothing becomes its own path.
   - **replace a part**: subtract the dot of an i or the bar of an A, then unite your own shape in its place, built from the stem thickness.
   - **flatten**: `--flatten` welds everything into one path for `mono.svg`.
   One move. Two is noise. Size it from the letters: a cut about as thick as a third to a half of the stem, a replaced part as heavy as what it replaced. Then render at 60, 90 and 400 px wide: the move must survive at the small size and not look like damage at the large one.
5. Optical corrections, because the eye is not a ruler: round and pointed shapes go a little past the baseline and the cap line (2–3% of height) or they look small; horizontal strokes are a little thinner than vertical ones; a symbol next to the name is centred by eye on the x-height or cap height, not on the box; the gap between symbol and name is about one stem-and-counter, not arbitrary.

## Drawing a symbol

Start from the idea, then find the simplest thing that holds it. The marks that work are built from very few parts:
- **bars and lines**: speed lines, a stack, a ladder, a rule that steps (`rect:` repeated, some shifted);
- **cells on a grid**: a letter or a shape made of squares, one cell missing or moved (`rect:` on a 4 or 5 unit grid);
- **rays and strokes about a centre**: an asterisk, a spark, a sun, a compass (`rect:…@60,32,32` turned copies);
- **one solid with one cut**: a circle, a hexagon, an arch, a shield with a slot, a notch or a second shape taken out (`--subtract`);
- **two shapes meeting**: overlap, tangent, one inside the other (`--unite`, `--intersect`).

Build it with `shape.mjs` on a 64 x 64 square:

```
node <skill>/scripts/shape.mjs new:64x64 --out .work/sym.svg --keep-viewbox --unite "rect:8,10,48,8;rect:8,28,34,8;rect:8,46,20,8"
node <skill>/scripts/shape.mjs .work/sym.svg --out .work/sym.svg --keep-viewbox --subtract "line:0,64,64,0,5"
```

Operations in one call run in a fixed order (subtract, intersect, unite, slice, flatten), so cut what you built in a second call. Shapes: `rect:x,y,w,h[,radius]`, `circle:cx,cy,r`, `poly:x,y x,y …`, `line:x1,y1,x2,y2,thickness`, raw path data; add `@deg` or `@deg,cx,cy` to turn one.

Rules:
- Stroke and gap weights come from the wordmark's stem at the size the two sit together, and gaps are never thinner than the strokes' third. End strokes the way the typeface does.
- One idea, one shape. Fill the square: a mark that floats small in its box is weak at 16 px.
- Under about 40 points. Draw three or four candidates, render them in a row at 200, 32 and 16 px, and choose with your eyes.
- A figurative mark (an animal, an object) is welcome when it is reduced to a few solid shapes anyone could cut from paper. If you cannot build it cleanly from simple parts, choose a simpler subject; a clumsy animal is worse than a good set of bars.
- Not allowed, because everyone has them: a lightbulb, a swoosh, a globe, a plain hexagon, an infinity loop, connected dots, a roof over the name, a rising arrow, a tick, a generic leaf, a letter in a circle or rounded square with nothing done to the letter.
- Do not draw the name and the category at once ("Bluebird Plumbing": a blue bird holding a pipe). Pick the less expected half.

**The lockup.** Symbol left of the name, its height between the x-height and the cap height (try 1.0 to 1.3 x cap height), centred on the capitals by eye, with a gap of about the symbol's own stroke plus counter. Build `primary.svg` by placing the symbol's path and the wordmark's paths in one SVG with a `transform` on a `<g>`, then check the viewBox is tight.

## The favicon is its own drawing

Square viewBox. The symbol, or one letter, or a cut of the wordmark's most characteristic part, redrawn heavier with fewer details. A wordmark shrunk into a square is not a favicon. Decide whether it sits on its own plate (a filled square in the brand colour) or floats; a plate is safer in both light and dark tabs.

## Colour

Use the engine: `node <skill>/scripts/colour.mjs "#hex" --competitors "#…,#…" --preview .work/colour.png`. It works in OKLCH, so its steps look even and every value exists on screen. It gives the brand colour's scale, an ink and a ground tinted with the brand hue, companion colours by rule (analogous, complement, split, triad) with a light and a deep partner each, gradient ramps, the distance to each competitor and the hues nobody in the category uses.

- **One colour owns the brand.** Choose it from the free hues first, then check it suits the business. Under 16 from a competitor the checker warns, under 8 it fails.
- **Then the system**: ink and ground from the engine (almost never pure black or white), and two to four companions that each have a job (the second plate colour, the highlight, the alert, the picture window). Eight colours is the ceiling.
- **Shares.** Give every colour its part of the page. Either mostly ground and ink with the brand colour placed with intent, or flooded with the brand colour. Decide which.
- **Pairs.** List every allowed text pair in `colour.pairs`. Text needs 4.5:1, large type and UI 3:1. A bright brand colour often fails with white text: then its text is the ink.
- **Gradients** are part of the palette and are written out in full in `brand.json` → `gradients` (see `brand-json.md`): two to four, each with a name, a type (`linear` with an angle, `radial` with a centre, `mesh` with a base and placed points), every stop as a hex and a position, a grain amount (0.2 to 0.4) and where it is used. Stops come from the engine's ramps: neighbours in hue, with one lighter and one deeper end, so the blend passes through colour and not through grey. Give each gradient a job (the cover, the dark plate, the button, the app header) and make them differ in kind: one calm two-stop, one with the companion colour in it, one mesh. `visual.mjs gradient --brand <folder> --name "<name>"` renders the definition; `guide.mjs` puts each into `tokens.css` as `--gradient-<name>` and draws the gradients tile and page. A gradient belongs to the brand world, never inside the logo.

## The brand world

Choose one, from the idea, and make it with the tools:

| World | How |
|---|---|
| A material and a light | `image.mjs`: the symbol as a lit object (`symbol3d`), and the same material on one or two more shapes or scenes. The strongest world when the symbol is simple. |
| A photographed or illustrated subject | `image.mjs`: `world` and `scene` shots in the one style paragraph. The place, the product, the animal, the hands. |
| Grain gradients | Defined in `brand.json` → `gradients`, rendered with `visual.mjs gradient --brand`. The set as swatches, one large as a ground. |
| Pattern from the mark | Draw the repeating part with `shape.mjs` (one bar, one cell, the whole symbol), then `visual.mjs pattern --symbol … --style grid|brick|rows|scatter`. Dense, full-bleed, two colours. |
| Treated artwork | `art.mjs search "<subject>" --sheet .work/art.png`, choose by eye, `art.mjs get <id>`, then `visual.mjs duotone --image … --dark … --mid … --light …`. Add `--blocks` for flat colour windows over the picture. The subject comes from the idea (riders for a company that scouts ahead, harbours for a harbour bakery). |
| Poster pictures | The same with `--posterize 3` to `5`: two or three flat colours, like a screen print. |
| Handwriting | Marker lines, circles, underlines and asterisks drawn as SVG strokes over plain type, in one colour. |

Whichever it is: it uses only palette colours, it is on the cover and behind the logo once, and it follows one rule you can state in a sentence (`imagery.rule`).

## Type

- **The face is chosen, not remembered.** Do not name a typeface from memory: the ones that come to mind first are the ones every generated brand already wears, and the checker fails them. Run `node <skill>/scripts/font.mjs shortlist --text "<Name>" --category "display,serif,sans-serif" --weight 700 --sheet .work/fonts.png`. It draws about eighteen open-licence faces set in the brand's own name, leaving the worn ones out; the brand's name seeds the choice, so this brand sees its own sheet. Open it. Cross out the novelty faces. Of the rest, choose the one whose letters *in this name* have a feature worth owning (the a, the g, the R, the way the t ends) and that fits the personality. Nothing right? `--seed 2`, `--seed 3`, or narrow `--category`. Record the five or more you weighed in `type.display.chosenFrom` and what decided it in `type.display.why`.
- **Then make it the brand's own.** The typeface is the starting skeleton. The wordmark is outlined and altered by hand (above), and the display settings are fixed in the brand: the weight, the tracking (tight for heavy headlines, about -0.02 to -0.04em), the case. A brand whose logo is its typeface typed out has no logo; the checker compares the outlines.
- A face the user owns and supplies as a file is allowed: copy it into `fonts/`, set `type.display.supplied: true`, and write that the licence is theirs to hold.
- Text face: reads at 16 px, has the weights you need, covers the language (check accents). It may be the same family as the display face in another weight.
- Two families is the normal number. Three with a reason. Record the licence for each. If the user wants a paid face, use it only if they supply the file, and write that the licence is theirs to hold.

## The fifth element

Logo, colour and type are three things everyone has. The fourth is the voice. The fifth is the thing people recognise with the logo covered: Burberry's check, Graza's bottle, Mastercard's overlap, a way of cropping, a border, a pattern cut from the logo's geometry, a recurring shape that holds photos, a hand-drawn underline, a rule about where things sit on the page. Derive it from the logo's own geometry or from the idea, draw it as a file (`element/…svg` or an HTML plate rendered to PNG), and write its rule: where it appears, how big, what it never does.

## Voice

Three principles, each as *we are / not / it sounds like*, with a real line this business would use tomorrow. Then write the lines: the headline, the two-sentence about, the main button, the closed or error message, the thing they say on the phone. Read them aloud. If a competitor could use the line unchanged, rewrite it with a fact only this business has. Short words, concrete nouns, their customers' language.

## The five questions for the test sheet

Open `check/sheet.png` and answer each with yes or no and one reason. A "no" is a task.

1. **16 px.** Is the favicon still clearly this brand in the tab, light and dark? Would the symbol be worth a whole tile on its own?
2. **One colour.** Does the black-on-white version lose nothing that matters?
3. **Squint.** Blurred, is there a shape with a character, not a grey bar?
4. **The street.** In the row of competitors' colours, is it found at once?
5. **Cover the name.** With the wordmark hidden, would the colour, the hand-drawn move and the fifth element still say who it is? And the reverse: is the letter spacing even, are curves smooth, is anything misaligned or clipped by the viewBox?
