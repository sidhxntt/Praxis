<!-- construct-placeholder: temporary content, replace before release -->

# The look: what the two deliverables are

Read this before step 3 and again before step 5. The standard is the brand board a good studio posts when it launches an identity, and the guidelines deck it hands the client. Both are built from 16:9 tiles, 1600 x 900.

## What every identity at this standard has

0. **Depth.** Light falls across the grounds, there is grain in every colour field, objects cast soft shadows, the symbol exists once as a lit 3D object, and at least two tiles are built on a real picture. Nothing looks like flat vector shapes on flat colour, and nothing is tilted to fake energy: every card, poster, phone and product stands straight.
1a. **The silhouette at work.** The symbol's outline is used, not only shown: as a window cut into a ground with the brand's picture or gradient seen through it, cropped so large the edges cut it with fine contour lines following its shape, pressed into a surface, or as the mask a photograph sits in. `guide.mjs` makes three of these from the real symbol file (`silhouette`, `crop`, `deboss`); put at least one on the board, and use the same idea in an application (the avatar, the poster, the bag).
1. **A symbol that stands alone.** An asterisk cut from two strokes, speed lines for a writing app, a pixel letter for a security company, a running bird, a ghost drawn in one line, a fruit built from circles. It works as the avatar and the app icon, it is cut into patterns, and it sits beside a wordmark in a face with character.
2. **A brand world.** Something beyond logo and flat colour that fills surfaces and is recognised with the logo covered. Each identity has one, taken from its idea:
   - a material and a light: the symbol and its relatives as glass, wax, ceramic, chrome or soft inflated objects (image model);
   - a photographed place or thing in one consistent light and grade (image model);
   - grain gradients in the palette, each defined in `brand.json`, as swatches, plates and backgrounds;
   - a pattern cut from the mark's own shapes (its lines, its cells, its curves), dense and full-bleed;
   - old paintings or photographs in the brand's colours, with square windows of brand colour laid over them;
   - posterised two- or three-colour pictures of the brand's subject;
   - one illustrated subject in a flat, confident style (only with an image tool, never hand-coded);
   - handwriting or marker marks over plain type.
   One world per brand. It appears on the cover, behind the logo on one plate, and in at least two applications.
3. **Colour with range, written down.** One brand colour that owns the identity, ink, ground, and two to four companions that have jobs. Shown as tall bars sized by how much each is used, each with its name, hex, OKLCH value and share, with a row of tints beneath. The gradients are shown as a set of swatches, each with its name and its stops.
4. **Type shown large.** The family name, the alphabet, and letters big enough to see the face's character.
5. **Applications that are scenes.** Not a screenshot floating on white: each tile is composed, full-bleed, on a brand ground.

## The board (`board.png`)

A studio's case-study board: rows of two and three tiles of different widths on a light mat, the palette as one strip across the foot. No captions, no explanations: the work speaks. With an image model the board has six rows and reads like this (without one, drop rows 3 to 5 and use your composed tiles instead):

| Row | What it holds |
|---|---|
| 1 | The key picture with the brand's best line set on it, beside the logo lockup with air around it |
| 2 | The symbol as a lit object (`symbol3d`) between two tall photographed things that carry the logo (portrait tiles, `"size": [720, 900]`) |
| 3 | One wide documentary frame, alone in its row (`"size": [1600, 680]`): people and the service, unposed, with the promise set on the quiet part of the picture |
| 4 | The place (shopfront, room, counter) with the real sign painted on it, beside a square close detail of the work |
| 5 | Printed matter pasted or lying where it would really be (posters on a wall, a menu on a table), beside a third photographed thing (the vehicle, the box, the bag) |
| 6 | The symbol's construction beside typography (set in the brand's own headline, not in the font's name) |
| foot | The palette strip (always last, made by `guide.mjs`) |

Eleven rules decide whether the board looks like a studio's or a template's. The checker enforces the countable ones.

1. **The brand is on real things.** With an image model, at least four tiles show the real logo on a photographed thing this business owns (see the list by trade in `references/image.md`). A logo floating on a flat colour is not an application.
2. **The symbol alone appears at most twice** besides the lockup: once as the lit object, once as its construction or one silhouette tile (`silhouette`, `crop` or `deboss`, never two of them). The silhouette does its real work inside an application: a photograph sitting inside the symbol's shape on a poster (a `mask` of `logo/symbol.svg` around an `<img>`). Every other appearance is on a thing.
3. **No picture twice.** Each picture is on one tile. A poster inside a tile that reuses the key picture counts as twice.
4. **One subject, never clones.** One rider, one loaf, one pair of hands. Three near-identical figures evenly spaced is the first thing that reads as generated.
5. **Every colour has a job you can see.** If a palette colour appears on one small thing only, either give it one meaning used three times (the orange marks the word "ours" on the tag, the poster and the headline) or take it out of the palette. A 5% accent never becomes a full ground.
6. **A placed logo takes the surface.** Use `.placed` from `kit.css` (see `references/image.md`), never a flat overlay: the sign picks up the wood's shadow, the print picks up the cloth.
7. **Nothing floats.** A poster, a menu or a card is never a flat rectangle on a colour: it is pasted on a photographed wall or lies on a photographed table (`.pasted`, see `references/image.md`). At least one picture has people in it, unposed, seen from the side or from behind.
8. **The pictures are not all the same picture.** One far (the key picture), one with people, one place, one close detail of the work (a square tile), and the things. Never three frames of the same wall and ground. A reflection, a shadow or a hand that does not match its subject is a reason to crop it out or make the picture again.
9. **One picture in natural colour.** When the brand's pictures share one treatment (a duotone, a tint), the place (shopfront, room, counter) is shown in honest natural colour, with one physical thing in the brand colour as the only saturated colour in the frame (the pink loan bike outside the shop). It proves the colour exists in the world, and it stops the board flattening into one tone. Say so in `imagery.rule`.
10. **Painted in a palette colour.** A placed logo is in the brand colour, the ground colour or ink, never a grey that the blend produced: raise `--lift` until the colour is the palette's.
11. **Finish.** Text and logo in one tile share one left edge. No last line of one or two words. A repeated strip (a chain, a pattern band) shows whole units from the left edge (`background-repeat: round`). Nothing touches the tile's edge unless it is cut by it on purpose. The same logo colour on the same kind of ground everywhere.

`guide.mjs` makes the lockup, symbol, symbol3d (from `imagery/symbol3d.png`), silhouette (the symbol as a window onto the first world picture, or `board.silhouetteFill`), crop, deboss, construction, palette, gradients, typography and scaling tiles from the files. You make the visuals and the applications. Set the order in `brand.json` → `board.tiles` (keys: `lockup`, `symbol`, `symbol3d`, `silhouette`, `crop`, `deboss`, `construction`, `palette`, `gradients`, `type`, `scale`, `element`, `visual0…`, `app0…`), the rows in `board.rows` and the mat in `board.mat` (see `references/brand-json.md`, board).

## Tiles you make

Each is one HTML file in `tiles/`, exactly 1600 x 900, `body{margin:0;width:1600px;height:900px;overflow:hidden}`. Link `../tokens.css` (fonts, colours, `--gradient-<name>`, `--grain`) and `../kit.css` (the depth kit). Use the real logo files (`<img src="../logo/mono.svg">`, or inline the SVG to colour it).

Composition rules, taken from the references:
- **Full-bleed and few elements.** One subject per tile. A ground (brand colour, a companion, the key visual), one main thing, at most one supporting line.
- **Big.** The main thing takes 40 to 70 percent of the tile. Headlines in applications are 80 to 140 px.
- **A phone or a card sits inside the tile**, on a colour ground, centred or cropped by the edge, never a bare screenshot stretched to fill.
- **Grounds alternate** across the board: light, strong, dark, colour. Two neighbouring tiles never share a ground.
- **Real interface and real context**: a social profile has the header, the avatar, the name, the bio and the buttons; a site hero has the nav, the headline, the button; a dashboard has the brand's own data words.
- **Colour windows**: when a picture is used, the brand's colours sit on it as flat rectangles (multiply or screen), the same device every time.
- **Nothing tilted.** No `rotate`, `skew` or `perspective` on anything, ever: a poster, a phone, a card, a tag, a product stands upright and square to the tile. The checker fails a tilted tile. Energy comes from scale, crop and colour, not from an angle.
- **Depth on every tile**, from `kit.css`: put `class="tile lit grain"` on the root (light across the ground and film grain over everything; `lit-dark` on a dark ground); `rest` on a thing lying on the ground (a card, a sheet) and `float` on a thing standing in front of it (a phone, a poster); `sheen` for a soft highlight across a surface; `.contact` for the shadow under a standing object. Shadows are soft, layered and fall straight down. One light, from the upper left, on every tile.
- **Gradients only from the tokens**: `background: var(--gradient-<name>)`, with the `grain` class over it. Never type a gradient into a tile.
- **Pictures are the ground or the subject, never decoration**: `<img class="cover" src="../imagery/<id>.png">`, with the real logo over a blank product as `class="print"` (see `image.md`).
- No stock mockups, no laptop on a desk, no emoji, no rounded-card-in-a-card, no glossy plastic.

Typical applications by business: software (site hero, dashboard or main screen, app icon on a home screen, social profile, launch poster); food and retail (bag, cup or label flat, menu or price board, shop sign, poster, social profile); trades (van side, invoice or quote, yard sign, social profile, uniform flat); services (site hero, proposal cover, business card flat, social profile, event poster).

## The guidelines (`guidelines.pdf`)

`guide.mjs` builds it: 16:9 pages, a small mark top-left, a short title, a note in small type, a large framed panel, and a page foot. Cover (the key visual with "Brand Guidelines" set large), the idea, primary logo, symbol with its construction, logo scaling, colour palette, colour in use, typography, the fifth element, brand imagery, voice, the words, in use, files. The notes come from `brand.json`, so write those fields as you would want a client to read them: short, specific, no filler.

## Read the numbers

`check.mjs` runs `analyse.mjs` and writes `check/analysis.md`: one row per tile and picture.

| Column | Reads | Right | Wrong, and what to do |
|---|---|---|---|
| flat | share of the tile in its four commonest colours | under 0.8 | 0.86 and up with no grain: plain shapes on plain colour. Add `lit grain`, a shadow, a picture. |
| grain | median pixel-to-neighbour difference | 0.6 to 3 | under 0.3 is digital smooth; above 6 is noise |
| light | how far brightness travels across the blurred tile | 25 and up | under 10: nothing falls across it |
| palette | share of a picture's colour in the palette's hues | 0.85 and up | under 0.7: make it again or duotone it |
| shape | agreement of the lit symbol's silhouette with the logo | 0.8 and up | under 0.6: it is another shape; make it again |

It also names neighbours on the board that share a ground. The numbers do not say a tile is good; they say when it is flat, noisy, off-colour or off-shape, which the eye forgives too easily in its own work.

## Before you call it done

Open `board.png`. Cover the names. Ask:
- Would this sit beside the references without looking like the cheap one?
- Is there a tile someone would screenshot?
- Do the tiles look like one brand, and not like six templates?
- Is any tile mostly empty, or mostly small text? Rebuild it bigger.
- Is any tile flat: plain shapes on a plain colour with no light, grain, shadow or picture? Give it depth.
- Is anything tilted? Stand it straight.
- Does the symbol3d picture still have the symbol's exact silhouette?
