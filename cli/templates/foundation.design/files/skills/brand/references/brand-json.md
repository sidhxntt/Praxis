<!-- construct-placeholder: temporary content, replace before release -->

# brand.json: the one file everything is built from

`guide.mjs` builds the guidelines and tokens from it, `check.mjs` measures it. Paths are relative to the brand folder. Write real values; an unknown is asked for, not filled with a guess.

```json
{
  "name": "Halden",
  "descriptor": "Boiler repair and heating",
  "place": "Leeds",
  "lang": "en",
  "seed": 4127,
  "strategy": {
    "audience": "Homeowners in north Leeds whose heating has just failed",
    "category": "boiler repair",
    "competitors": [
      { "name": "Real Competitor Ltd", "colour": "#0a4fa3", "look": "navy, flame icon, stock van photo", "source": "https://…" }
    ],
    "onliness": "The only boiler repair in Leeds that gives a fixed price on the phone before anyone drives out.",
    "idea": "The price before the van.",
    "personality": ["exact, not cold", "plain-spoken, not blunt", "calm, not slow"],
    "proof": ["Fixed-price list published on the site (given by the owner)"],
    "promise": "You know the price before we leave the yard."
  },
  "logo": {
    "type": "symbol+wordmark",
    "idea": "A price tag's slot, and the name beside it: the price comes first.",
    "symbolIdea": "A rounded tag with one slot cut through it, built on a 64 grid from a rectangle and a subtracted bar, strokes equal to the H's stem.",
    "custom": "H crossbar redrawn as the same slot; tracking -12",
    "files": { "primary": "logo/primary.svg", "mono": "logo/mono.svg", "reversed": "logo/reversed.svg", "favicon": "logo/favicon.svg", "symbol": "logo/symbol.svg" },
    "clearspace": "the height of the H on every side",
    "minSize": 72,
    "never": ["stretch it", "put it on a photo without the plate", "recolour single letters"]
  },
  "colour": {
    "palette": [
      { "name": "Signal", "hex": "#e8ff3a", "role": "brand", "share": 20, "use": "plates, the van side, the price" },
      { "name": "Soot", "hex": "#16181a", "role": "ink", "share": 25 },
      { "name": "Paper", "hex": "#f4f5f2", "role": "ground", "share": 50 },
      { "name": "Pipe", "hex": "#8b9296", "role": "support", "share": 5, "use": "rules and small print" }
    ],
    "pairs": [
      { "fg": "#16181a", "bg": "#f4f5f2", "use": "text" },
      { "fg": "#16181a", "bg": "#e8ff3a", "use": "text" },
      { "fg": "#f4f5f2", "bg": "#16181a", "use": "text" }
    ]
  },
  "type": {
    "display": { "family": "Darker Grotesque", "weight": 800, "licence": "OFL-1.1", "files": ["fonts/darker-grotesque-800.ttf"], "tracking": "-0.03em", "chosenFrom": ["Darker Grotesque", "Sen", "Finlandica Text", "Zen Kaku Gothic New", "Vidaloka", "Play"], "why": "Its H and a are narrow with flat cut ends, the same cut as the slot." },
    "text": { "family": "Sen", "weight": 400, "licence": "OFL-1.1", "files": ["fonts/sen-400.ttf"] }
  },
  "gradients": [
    { "name": "Pilot light", "type": "linear", "angle": 180, "stops": [{ "hex": "#f4ffa0", "at": 0 }, { "hex": "#e8ff3a", "at": 45 }, { "hex": "#7a9a00", "at": 100 }], "grain": 0.28, "use": "the cover, the van side" },
    { "name": "Flue", "type": "radial", "centre": [30, 20], "stops": [{ "hex": "#3a4044", "at": 0 }, { "hex": "#16181a", "at": 70 }], "grain": 0.32, "use": "every dark plate" },
    { "name": "Warm room", "type": "mesh", "base": "#16181a", "points": [{ "hex": "#e8ff3a", "x": 22, "y": 30, "size": 55 }, { "hex": "#8b9296", "x": 80, "y": 75, "size": 60 }], "grain": 0.3, "use": "the app header, the poster" }
  ],
  "element": { "name": "The price slot", "what": "Every price sits in the slot shape from the H.", "rule": "One slot per surface, always holding a number, never empty, never decorative.", "file": "element/slot.png" },
  "voice": {
    "tagline": "The price before the van.",
    "principles": [
      { "we": "Exact", "not": "Vague or salesy", "example": "Boiler not firing: £96 fixed, today before 6." }
    ],
    "lines": { "headline": "…", "about": "…", "button": "…", "closed": "…", "phone": "…" },
    "words": { "use": ["fixed price", "today"], "never": ["solutions", "from £"] }
  },
  "imagery": {
    "idea": "Posterised pictures of Leeds terraces in Signal and Soot, with one Signal window over the boiler flue.",
    "rule": "Three flat colours, one window per picture, the window always holds the price or the logo.",
    "model": "openai:gpt-image-2.6-flare",
    "style": "Studio product photograph on seamless paper, one soft key light from the upper left, long soft shadow to the lower right, matte surfaces, fine film grain, quiet and exact.",
    "shots": [
      { "id": "symbol3d", "kind": "symbol3d", "subject": "The attached shape as one thick object of pressed enamelled steel, resting on its lower edge", "ground": "soot black #16181A" },
      { "id": "terrace", "kind": "world", "subject": "A row of brick terraced houses at dusk in winter, one lit window, steam rising from one flue, seen from across the street", "straight": true },
      { "id": "van", "kind": "object", "subject": "The flat side of a small panel van, seen exactly side-on, filling the frame", "ground": "pale grey #F4F5F2" }
    ],
    "generated": [ { "id": "symbol3d", "kind": "symbol3d", "file": "imagery/symbol3d.png", "prompt": "(written by image.mjs)", "model": "openai:gpt-image-2.6-flare", "ref": "logo/png/symbol.png", "made": "2026-01-01" } ],
    "sources": [ { "title": "…", "credit": "… public domain (CC0).", "url": "https://…", "licence": "CC0" } ]
  },
  "visuals": [
    { "name": "Key visual", "file": "tiles/key.html" },
    { "name": "Pattern", "file": "tiles/pattern.png" }
  ],
  "applications": [
    { "name": "Van side", "file": "tiles/van.html" },
    { "name": "Social profile", "file": "tiles/profile.html" }
  ],
  "board": { "layout": "bento", "mat": "#e9e6e4", "tiles": ["lockup", "visual0", "symbol3d", "silhouette", "app0", "app1", "palette"],
             "rows": [["visual0", "lockup"], ["symbol3d", "app0", "silhouette"], ["app1", "app2"]] },
  "review": {
    "blind": { "asked": "…", "answers": "…", "matched": true },
    "accepted": ["WARN text and why it stays"]
  },
  "assumed": ["What you decided because nobody told you"]
}
```

Every visual and application is a 1600 x 900 tile: an `.html` file (rendered by `guide.mjs` to a `.png` beside it) or a `.png` made by `visual.mjs` or `image.mjs`. Board tile keys: `lockup`, `symbol`, `symbol3d`, `silhouette`, `crop`, `deboss`, `construction`, `palette`, `gradients`, `type`, `scale`, `element`, `visual0…`, `app0…`.

`seed`: any whole number; it fixes the grain and the font shortlist for this brand. Leave it out and it is taken from the name.

`gradients`: two to four (six at most), each complete. `linear` needs `angle` (180 runs top to bottom) and `stops`; `radial` needs `centre` [x, y] in percent and `stops`; `mesh` needs `base` and `points` (hex, x, y, size in percent of the surface, drawn first to last). Every `hex` is six digits; every stop has `at` from 0 to 100, rising. `grain` 0.12 to 0.5. `use` says where it appears. Colours stay in the palette's hues. Each becomes `--gradient-<name>` in `tokens.css`.

`imagery.model`: `"openai:<model>"`, `"gemini:<model>"`, `"tool:<name>"`, `"manual:<what the user used>"` or `"none"`. `imagery.style` and `imagery.shots` are yours to write; `imagery.generated` is written by `image.mjs` and never edited by hand. See `image.md`.

`type.display.chosenFrom` lists the five or more families compared on the `font.mjs shortlist` sheet; `why` says what decided it; `supplied: true` marks a face the user gave as a file.

Roles in `colour.palette`: exactly one `brand`, one `ink`, one `ground`; the rest `accent` or `support`, eight colours at most. `share` values add up to 100. `pairs[].use` is `text` (needs 4.5:1), `large` or `ui` (3:1). `logo.type` is `symbol+wordmark` (the standard), `monogram`, `emblem` or `wordmark`; `files.symbol` is required for all but `wordmark`, which needs `logo.whyNoSymbol`. In `mono.svg` use `currentColor` so one file works in any single colour.


## board

`layout` is `"bento"` (the default) or `"grid"`. Bento is a studio's case-study board: rows of two or three tiles of different widths on a light mat with round corners, the palette as one strip across the foot. `rows` names the tiles of each row in order (two or three per row); leave it out and the tiles are dealt 2, 3, 2, 3. A tile you composed (a `visual` or an `app`) is never cropped: it keeps its 16:9. The generated, centred tiles (`lockup`, `symbol`, `symbol3d`, `silhouette`, `crop`, `deboss`, `construction`) are cropped at the sides to about 10:9, so put one or two of them in each row of three and beside the key visual in the first row. `"grid"` is the old equal grid with `columns` 2 or 3 on a dark mat.

`board.silhouetteFill`: the picture seen through the `silhouette` window (a path), or `"gradient"` for the first gradient when every picture already has its tile. `board.crop`: keys of composed tiles that may be cropped at the sides like the generated ones (rarely needed).

## applications

`{ "name": "Workshop apron", "file": "tiles/apron.html", "size": [720, 900] }`. `size` is only for a portrait tile holding one tall photographed thing; leave it out for the 1600x900 tile.

A visual may be one wide tile that takes a whole row: `{ "name": "The handover", "file": "tiles/handover.html", "size": [1600, 680] }`, with the body set to `width:1600px;height:680px`. `type.sample` is the line the typography tile is set in (default: the headline in `voice.lines`), `type.ground` its ground (default: the ground colour).

## review.judge

`[{ "round": 1, "score": 7, "defects": ["cargo box is a flat rectangle"], "fixed": ["new picture with a real box"] }]`: one entry per judging round, the score exactly as the judge gave it.

`board.lockupOn: "brand"` sets the lockup tile in one colour on the brand colour; use it when the key picture beside it is pale, so the row does not end in an empty near-white panel. A visual may also be a square detail, `"size": [900, 900]` (hands at work, a close-up of the product), to break a row of two equal tiles.
