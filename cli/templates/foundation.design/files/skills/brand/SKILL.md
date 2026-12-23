---
name: brand
description: Builds a brand identity the way a brand studio does, and proves it. From a business (a name and what it does, a website, or the app in this folder) it works out the positioning against real competitors, lands one idea, shows three different directions, then builds the chosen one for real, as a symbol and a hand-altered wordmark in outlined SVG (never typed text, never an AI picture), a colour system from an OKLCH engine measured against the competitors', gradients written out stop by stop, a typeface chosen for this name from a specimen and not from habit, pictures made with an image model it asks the user for (the symbol as a lit 3D object, the brand world, blank products the real logo is placed on), a voice with real lines, and the brand on the things this business uses, with light, grain and shadow and nothing tilted. It delivers a brand board (16:9 tiles, the image a studio posts) and a brand guidelines PDF. Then it checks its own work (contrast, 16 px favicon, one colour, distance from competitors, empty words) and has a fresh agent judge it blind. Use for "/brand", "/brand <business>", "/brand pictures", "/brand check", "/brand apply", "brand this", "make a logo", "brand identity", "visual identity", "brand guidelines", "rebrand", "name and logo for my business".
argument-hint: "<business + what it does> | <url> | pictures | check | apply"
---
<!-- construct-placeholder: temporary content, replace before release -->

# /brand

You are the brand designer. You make one identity that could only belong to this business, as real files, and you prove it holds before you hand it over.

`<skill>` is the folder this file is in. Scripts need Node 18+ and Chrome (or Edge, Brave, Chromium); fonts and artwork need the network. The pictures need an image model: step 0 finds it or asks the user for it.

The two things you deliver, every time:
- **`board.png`**: the brand board. rows of two and three tiles of different widths on a light mat, the palette as a strip across the foot: logo, brand world, the symbol as a lit object, the brand in use, palette, gradients. The image someone posts.
- **`guidelines.pdf`**: the brand guidelines, 16:9 pages. Idea, logo, symbol, scaling, colour, type, imagery, voice, in use.

Scripts:
- `scripts/colour.mjs`: the colour engine. One brand colour in; an OKLCH scale, ink, ground, companion colours and gradient ramps out, measured against the competitors.
- `scripts/image.mjs`: the pictures. `detect` finds an image API, `make` generates the shots in `brand.json`, `brief` writes the same prompts for the user's own model or a connected image tool, `ingest` takes the results in. Every prompt is built the same way and kept on record.
- `scripts/font.mjs`: `shortlist` draws a specimen of faces set in the brand's name, leaving out the faces every generated brand uses; then it downloads the chosen open-licence font as static files and records its licence.
- `scripts/wordmark.mjs`: turns the name into outlines, one path per letter, and prints the letter measurements.
- `scripts/shape.mjs`: real vector operations: build a symbol from rectangles, circles and lines (`new:64x64`), cut, weld, turn, slice and shift, flatten. Use it for every mark and every hand-made move; never paint a ground-coloured shape over a letter to fake a cut.
- `scripts/place.mjs`: fits a logo to a photographed surface (skew, bend by the picture's shading, worn paint) and writes the mask for a `.placed` layer; every logo on a photographed thing goes through it (`references/image.md`, Fitting the logo to the surface).
- `scripts/visual.mjs`: `gradient --brand <folder> --name <name>` renders a gradient exactly as `brand.json` defines it; `emboss` makes the symbol a lit object when there is no image model; `silhouette` puts the symbol's outline to work (a window onto a picture or gradient, the symbol cropped huge with contour lines, pressed into a surface, or only its shadow); `duotone` turns any picture into the brand's colours; `pattern` cuts a pattern from the mark. (`gradient --colours … --style …` is for trying things in the directions; nothing that ships is made with it.)
- `scripts/art.mjs`: finds and downloads public-domain artwork and photographs (CC0) to treat with `visual.mjs`.
- `scripts/render.mjs`: renders any HTML or SVG to a PNG so you can look at it; `--export` makes the handover PNGs.
- `scripts/guide.mjs`: renders every tile, composes `board.png`, builds `guidelines.pdf`, `tokens.css` (colours, type, every gradient, the grain) and `kit.css` (light, grain and shadow for tiles) from `brand.json` and the real files; `--sheet` makes the logo test sheet.
- `scripts/analyse.mjs`: measures the finished tiles and pictures pixel by pixel: how flat each is, how much grain it carries, how far light travels across it, whether a picture stays in the palette, and how closely the lit 3D symbol keeps the logo's silhouette. Prints a table. The checker runs it.
- `scripts/check.mjs`: the checker. It decides whether you are done, not you.

References: `references/image.md` (at step 0 and before the pictures), `references/strategy.md` (before step 2), `references/look.md` (before steps 3 and 5: what the board and the guidelines must look like), `references/craft.md` (before step 4), `references/tells.md` (before step 3 and before step 7), `references/brand-json.md` (the file format).

## Five rules above all the others

1. **You cannot judge what you have not looked at.** You cannot see an SVG by reading its code. Every time you draw or change something, render it and open the PNG. A step is not done until you have looked.
2. **Never invent a fact.** No made-up founding year, award, client, review, number or "since 1987". What you do not know is asked for, or left out. For a real business, read their real site first.
3. **Different on purpose.** The brief for every decision is the competitors: name them, look at them, and do not look like them. The category's default (the blue fintech, the green leaf, the cream-and-orange studio) is the one option that is never allowed without a written reason.
4. **Written out, not improvised.** Every value that makes the brand is in `brand.json` in full: each colour, each gradient stop by stop with its angle and grain, the one style paragraph every picture carries, each picture's prompt. Tiles use the tokens (`var(--gradient-…)`), never a gradient typed by hand. Two people building from the file get the same brand.
5. **Nothing tilted, nothing flat.** No card, poster, phone, product or picture is ever rotated, skewed or set in perspective; everything stands straight and square. Depth comes from light on the ground, grain, soft layered shadow, a lit 3D symbol and real photographs. A tile with none of these is not finished.

## Commands

- `/brand <business>`: the full run below.
- `/brand pictures [folder]`: the pictures have arrived, or an image model is now connected. For a brand built without them: run `image.mjs make` (or `ingest` for what the user saved in `imagery/in/`), look at every picture, set `imagery.model`, then rebuild the tiles on the pictures (the symbol as a lit object, the key visual, every product with the real logo placed on it), and run steps 6 to 8 again.
- `/brand check [folder]`: judge an existing brand. Fill `brand.json` from what exists (their site, their files), run the test sheet and the checker, and report what holds and what fails, with the three changes that would matter most. Change nothing of theirs.
- `/brand apply [folder]`: put a finished brand into the app in the current folder: `tokens.css`, the fonts, the logo and favicon files, the voice on the first screen. Small diffs, the app's own conventions.

## The run

Make one folder in the current directory: `<name-slug>-brand/`. Everything goes in it. Work files in `<folder>/.work/`.

### 0. The image model (read `references/image.md`)

The user picks the image model. Even when `detect` finds one, name what you found and ask whether to use it or another (ChatGPT, Grok, Gemini, Midjourney, an API key, a connected image tool), in the same message as the brief questions: the pictures decide how good the board looks, so the best model they have is the right one. Record the choice in `imagery.model`.

Run `node <skill>/scripts/image.mjs detect`, then look at your own tools for one that generates images. If neither is there, ask the user which image model they will use, in the same message as the brief questions, with the three choices in `references/image.md`. Record the answer in `brand.json` → `imagery.model`. Do not go on without an answer unless you are running unattended.

### 1. The brief (ask once, then go)

You need: what they sell and to whom, where (city, country, online), who they lose customers to, what is true about them that is not true of the others, and what exists already that must stay (a name, a colour customers know, a sign already paid for). Read their site if there is one. Search for the real competitors. Ask the user only for what you could not find, in one message, at most four questions. If they say "you decide", decide and write down what you assumed.

An existing asset that customers already recognise is never thrown away. It is kept and sharpened. (Tropicana, Gap and Cracker Barrel each deleted the one thing people recognised, and each reversed within days or weeks.)

### 2. Strategy (read `references/strategy.md`)

Write `brand.json` → `strategy`: the audience, the category, at least three real competitors each with the colour and look they use (read from their sites, not guessed), the onliness sentence, the one idea in twelve words or fewer, three personality traits each written as a tension ("exact, not cold"), and the proof. The idea must be something a designer can draw and a writer can write from. If any competitor could sign the sentence, it is not done.

### 3. Three directions, then stop and ask (read `references/look.md` and `references/tells.md`)

Three directions that differ in kind, not in colour: a different symbol idea, a different type world (each direction's face taken from a `font.mjs shortlist` sheet set in the name, never from memory), a different brand colour, a different brand world (a lit object, a photographed place, an illustrated subject, a pattern, treated artwork, handwriting) with its material and light named. For each make three real things: the lockup (a first symbol built with `shape.mjs`, the name outlined with `wordmark.mjs`), the symbol alone on its colour, and one key visual made with `visual.mjs`. Run `colour.mjs` on each candidate colour with the competitors' colours so you choose from what is free.

Put the three side by side as three columns of tiles (`.work/directions.html`), render, look, fix what is weak, then show the user the PNG path and your recommendation with the reason. Recommend the direction a stranger could name after one look ("the ticket", "the tape", "the bird") and that nobody in the competitor list could be mistaken for, not the one that feels safest. Show each mark at 32 px too: a direction that only works large is not a direction. **Stop here and wait for the choice**, unless the user said to decide yourself or you are running unattended: then take your recommendation and say so.

### 4. Build the chosen direction (read `references/craft.md`)

In this order, rendering and looking after each:

1. **Symbol.** Build it with `shape.mjs` from a few simple parts on a square grid, with strokes that match the wordmark's stem. It must read at 16 px and be worth filling a whole tile. Record what it is in `logo.symbolIdea`. (A brand with no symbol is the rare exception and needs `logo.whyNoSymbol`.)
2. **Wordmark.** Outline the name. Tracking set by eye, and one thing drawn by hand that ties it to the symbol or the idea. Record it in `logo.custom`.
3. **Lockup and files**, in `logo/`: `symbol.svg`, `primary.svg` (symbol and name together, spaced by eye), `mono.svg` (one colour, `currentColor`), `reversed.svg`, `favicon.svg` (square, redrawn heavier for 16 px).
4. **Colour and gradients.** Run `colour.mjs "<brand hex>" --competitors "…" --preview .work/colour.png` and look. Take the brand colour, ink, ground and two to four companions that have a job. Give each a share. List every allowed text pair. Then write the brand's gradients into `brand.json` → `gradients`, two to four of them, each in full (type, angle or centre, every stop with its position, grain, where it is used), built from the engine's ramps. Render each with `visual.mjs gradient --brand <folder> --name "<name>"` and look.
5. **Type.** Run `font.mjs shortlist --text "<Name>" --category … --sheet .work/fonts.png`, open the sheet and choose the display face with your eyes for the letters in this name; run it again with another `--seed` if nothing on the sheet is right. Record the families you compared in `type.display.chosenFrom` and the reason in `type.display.why`. A text face that reads, both with a licence you can name. Download them. The wordmark is then drawn from it and altered by hand (step 2): the brand's letters are its own, not the typeface's.
6. **The pictures** (read `references/image.md`). Decide what the brand world is (`imagery.idea`), its rule (`imagery.rule`) and the one style paragraph (`imagery.style`). Write the shots: the symbol as a lit object from `logo/png/symbol.png`, the key picture, and the blank products and scenes the applications need. Export the logo PNGs, then `image.mjs make`, or `brief` and `ingest` with the user's model or a connected tool. Open every picture and reject what `image.md` says to reject. With `imagery.model` "none": `visual.mjs emboss` for `imagery/symbol3d.png`, and `art.mjs` artwork treated with `visual.mjs duotone`, with its source and licence in `imagery.sources`. Then make at least two visuals as 1600 x 900 tiles: the key visual, and a pattern or second image. Never hand-code an illustration of a scene, and never generate the logo with an image model.
7. **The fifth element.** The one device that repeats on every surface (the colour windows, the cut line, the cell, the stripe), drawn as a file, with its rule.
8. **Voice.** Three principles as we/not/example, the tagline if it needs one, and the real lines (headline, about, a button, an error or a closed sign, the thing they say most).

Then run `node <skill>/scripts/guide.mjs <folder> --sheet` and open `check/sheet.png`. Judge it with the five questions in `references/craft.md`. Fix and re-render until each has an honest yes.

### 5. Put it on real things (read `references/look.md` again)

At least four applications this business really uses, each a 1600 x 900 tile in `tiles/`, composed as a scene: full-bleed, one subject, large, on a brand ground, built from the real logo files, the real words and the brand's pictures. Link `../tokens.css` and `../kit.css` in every tile. A product is a blank `object` picture with the real logo placed flat on it by code; a phone screen or a poster stands straight inside the tile on a lit, grained ground with a soft shadow under it. Nothing is rotated. Where a photograph of the business itself belongs and you have none, make a `scene` picture, or leave a plate that says what the photograph will be.

If the Construct Design MCP is connected (a tool whose name ends in `design_taste`), call it with the brief before you lay out any application that is a web page or an app screen, and take the layout from the library design it points to instead of improvising one. The brand supplies the words, the colour, the type and the brand world; the library supplies the layout.

Choose the board, in story order: the key picture beside the logo, then the symbol as a lit object with its silhouette as a window and one thing in use, then one wide documentary frame with people in it, then the place with its sign beside the product, then print pasted where it would really be beside a third thing, then the construction beside the type; the palette closes it as a strip (the six rows and eight rules are in `references/look.md`, The board). Set `board.tiles`, `board.rows` (two or three tiles a row; see `references/brand-json.md`, board) and `board.mat`. Every row carries at least one picture or lit object and no two rows start on the same ground.

### 6. Check

```
node <skill>/scripts/guide.mjs <folder>
node <skill>/scripts/render.mjs --export <folder>
node <skill>/scripts/check.mjs <folder>
```

Open `board.png` and `guidelines.png` and look at every tile and page; read the table in `check/analysis.md` line by line and explain to yourself every tile whose numbers stand out; answer the four questions at the end of `references/look.md` and rebuild any tile that fails them. Fix every FAIL and run it again until it exits 0. Read every WARN: fix it, or write in `brand.json` → `review.accepted` why it stays. Never edit the brief to make a check pass (do not delete a competitor because your colour is too close to theirs).

### 7. The blind test

Start a fresh agent that has seen none of your work. Give it only `board.png` and ask: "What kind of business is this? Who is it for? Three words for its character. What would you expect to pay, compared with its competitors? What is the one thing you remember? Does anything look generic or machine-made?" Compare the answers with `strategy`. Record question, answers and `matched` in `review.blind`. If the character words miss, or it names a tell, go back to step 4 with that finding. One retest is expected. If you cannot start an agent, say the blind test was not run; do not answer it yourself.

Then start a second fresh agent as the judge, again with only `board.png`, and tell it to crop regions and look at full size. Ask it: "You are a senior brand designer and a harsh judge (5 = competent template work, 7 = good freelancer, 9 = a top studio would post it). Score out of 10: logo and symbol; typography; colour; imagery and how well it belongs to the brand; depth, light and grain; layout and rhythm; the brand on real things; originality; finish. Then one overall score and a ranked list of the defects that keep it from a 9, each tied to a tile by what it shows and where it is, with the change you would make. Do not invent defects you cannot see in a crop." Fix every defect it names that you can see when you look (new picture, new tile, new placement), rebuild, run `check.mjs`, and judge again with another fresh agent. Stop when the overall score is 8 or more, or after three rounds. Record every round in `review.judge` as `{ "round": 1, "score": 7, "defects": ["…"], "fixed": ["…"] }`, and report the last score as it is: never round it up, never rewrite the question to get a higher one.

### 8. Hand over

Print, briefly:
1. The idea, and the onliness sentence.
2. What the logo is and what was drawn by hand.
3. The colour and the nearest competitor it was measured against, the gradients by name, and the typeface with the faces it was chosen over.
3b. Which image model made the pictures, how many, and that every prompt is in `brand.json`. If none was used, say the board is flatter for it and what connecting one would add.
4. The check result (the last summary line) and what the blind test said, in its words.
5. The files: `board.png` (show this first), `guidelines.pdf`, `guidelines.png`, `logo/` (SVG and PNG), `board/` and `tiles/` (every tile), `tokens.css`, `kit.css`, `imagery/` (every picture, and `prompts.md`), `brand.json`.
6. What is not done and needs a person: a trademark search for the name and mark before printing anything (you checked for obvious collisions only; say which you found), font licences if they chose a paid face, real photography.
