<!-- construct-placeholder: temporary content, replace before release -->

# The image model: the brand's pictures

Read this at step 0 and again before step 4.6. A brand at this standard has pictures no code can draw: the symbol as a lit object, a brand world with a subject in it, real products and places. They come from an image model. The logo itself never does.

## Step 0: find the model, or ask for it

1. Run `node <skill>/scripts/image.mjs detect`. If it reports an API (an `OPENAI_API_KEY` or `GEMINI_API_KEY` in the environment), you will use `image.mjs make`. Set `imagery.model` from what it prints.
2. If not, look at your own tools. Any connected tool that generates an image from a prompt (and, better, from a prompt plus a reference image) will do. You will write the prompts with `image.mjs brief`, call the tool once per picture, save each result to `imagery/in/<id>.png`, and run `image.mjs ingest`. Set `imagery.model` to `"tool:<its name>"`. If the tool spends the user's credits, tell them the number of pictures first.
3. If neither, **ask the user once, before the brief questions**, in these words or close to them:

   > This skill makes the brand's pictures (the symbol as a 3D object, the brand world, product shots) with an image model. Almost everyone already has one. Which will you use?
   > 1. **ChatGPT** (any plan that makes images): I give you each prompt and the file to attach, you paste them at chatgpt.com and save the pictures into a folder. About 6 pictures, ten minutes.
   > 2. **Grok** (grok.com, or inside X): the same, with Grok's image maker.
   > 3. An API key: put `OPENAI_API_KEY` or `GEMINI_API_KEY` in the environment and I generate everything myself.
   > 4. Another image app (Gemini, Midjourney, anything): the same as 1.
   > 5. None: I build it from code only. It will be flatter, and I will say so in the hand-over.

   On 1, 2 or 4 set `imagery.model` to `"manual:chatgpt"`, `"manual:grok"` or `"manual:<what they named>"`. If you have browser tools and the user says you may use their signed-in ChatGPT or Grok tab, do the pasting yourself (below) and set `"browser:chatgpt"` or `"browser:grok"`. On 5, set it to `"none"` and use `visual.mjs emboss` for the symbol object and `art.mjs` artwork for the world. Running unattended with no model and nobody to ask: take 3, but still write the style paragraph and the shots and run `image.mjs brief`, so `imagery/prompts.md` is ready; say in the hand-over that `/brand pictures` will finish the brand once the pictures exist.

Never skip the question and never quietly fall back: the difference between a brand with pictures and one without is most of the difference in how designed it looks.

## The two pipelines everyone has

**ChatGPT.** One new chat per brand, so the pictures share a look. For each shot in `imagery/prompts.md`: attach the reference file if one is named (the paperclip), paste the prompt exactly, send, wait for the picture, download it (the arrow on the picture), and save it as `imagery/in/<id>.png`. ChatGPT follows an attached shape closely: it is the better of the two for `symbol3d` and for blank products. If it adds text or changes the symbol, answer in the same chat with the one thing to fix ("same picture, but keep the shape's silhouette exactly as in the attachment").

**Grok.** At grok.com or in X, choose the image mode. Same steps. Grok is fast and strong on photographs and scenes (`world`, `scene`); it makes several pictures per prompt, so choose the one that stands straightest and keeps the palette. For `symbol3d`, attach the symbol and check the silhouette twice: it drifts more.

Either way the size the app returns does not matter: `image.mjs ingest` fits every picture to its shot's size. When the user does it, tell them plainly: which file to attach to which prompt, the folder to save into, and the file name. When you do it in their browser: one prompt at a time, look at each result before the next, never more than three tries per shot, and never in a tab or account they did not point you to.

## What the model makes, and what it never makes

| Kind | What | Reference attached |
|---|---|---|
| `symbol3d` | The real symbol as one lit object: inflated and soft, or glass, ceramic, chrome, wax, wood, pressed metal. Chosen from the idea, one material per brand. | `logo/png/symbol.png`, always |
| `world` | The key picture of the brand world: one subject, the brand's palette, the brand's one style. | none, or the symbol3d result for a consistent material |
| `object` | A blank product this business really uses, front-on: a bag, a cup, a can, a box, a cap, a sign board, a van side. Blank, so the real logo is placed on it by code. | none |
| `scene` | A photograph of the place, the product being used, hands, a person from behind or in profile. | none |
| `mascot` | The character, if the idea calls for one. Then it is in every picture that has a subject. | the symbol, if the mascot is the symbol |

Never from the model: the logo, the wordmark, any text, any layout, the palette tile, the guidelines. A model draws letters that are almost letters and curves that wobble; those stay vector, built by you. Words on a product are placed by code over a blank product.

Five to seven pictures is the normal set: one `symbol3d`, one or two `world`, two or three `object` or `scene`.

## The style paragraph (`imagery.style`)

Write one paragraph that every prompt carries word for word. It is what makes seven pictures one brand. It names, concretely:

- the medium (studio product photograph on seamless paper; 35mm documentary photograph; soft 3D render with subsurface scattering; flat gouache illustration with visible paper; risograph print in two inks);
- the light (one soft key light from the upper left, long soft shadow to the lower right; overcast window light; hard noon sun);
- the surface and grain (fine film grain; matte; slight halation; paper tooth);
- the feeling in plain words (quiet, dry, exact; loud and sticky).

It describes the medium, the light and the surface only, never a subject or an action ("unposed", "a quiet street"): it is pasted onto the 3D symbol and the blank bag as well as the street scene, and must be true of all of them. It does not name an artist, a studio, a brand or a film. It does not say "beautiful", "stunning", "high quality", "8k". Describe what is seen.

Colours are added to every prompt from the palette by the script. The rules against text, tilt and frames are added by the script. You write only the subject and the style.

## Writing a shot (`imagery.shots`)

```json
{ "id": "symbol3d", "kind": "symbol3d", "subject": "The attached shape as one thick object of pale blown glass, lit from the upper left, resting on its lower edge", "ground": "deep green #0F2E1E", "ratio": "16:9" }
{ "id": "bag", "kind": "object", "subject": "One flat-bottomed paper bag standing upright, seen exactly from the front, centred, with room around it", "ground": "warm yellow #FFCF4A" }
{ "id": "harbour", "kind": "world", "subject": "A harbour wall at low tide before sunrise, one moored boat, seen from the quay", "ratio": "16:9" }
```

- One subject per picture. Say where it sits in the frame and how much room it has: you will place type or the logo beside it.
- `ground` gives a plain coloured field behind the subject, in a palette colour. Use it for `symbol3d` and `object`, so the picture drops straight onto a tile of the same colour.
- **Everything stands straight.** Objects are seen front-on, upright, level. The script adds this rule to every prompt but the wide `world` pictures; for those, add `"straight": true` when the picture has an object in it.
- `ratio`: `16:9` for tiles, `1:1`, `4:5`, `3:2` for a picture that sits inside a tile.
- People: from behind, in profile, hands only, or far away. No face looking at the camera, no named or recognisable person.

Then:

```
node <skill>/scripts/render.mjs --export <folder>        (logo/png/symbol.png must exist for the reference)
node <skill>/scripts/image.mjs make <folder>             with an API key
node <skill>/scripts/image.mjs brief <folder>            without: writes imagery/prompts.md
node <skill>/scripts/image.mjs ingest <folder>           after the results are saved in imagery/in/<id>.png
```

With the user's own app: show them `imagery/prompts.md`, tell them which file to attach to which prompt, and wait. When they say the pictures are in, run `ingest`.

## Look at every picture, and reject

Open each `imagery/<id>.png`. Make it again (change the subject's wording, not the style) when:

- the symbol's silhouette changed: a part added, a gap closed, proportions moved. The object must be the symbol;
- anything is tilted, rotated or in perspective;
- there is text, a logo, a watermark, a signature, a border;
- a hand has the wrong number of fingers, an object melts into another, a surface repeats like wallpaper;
- the colours left the palette;
- it looks like stock photography: people smiling at the camera, a handshake, a laptop on a desk;
- it does not look like the same brand as the picture before it.

Two tries per picture is normal. If a picture will not come right in three, change the subject.

## Putting the real logo on a picture

A blank `object` or `scene` picture becomes an application in a tile. The picture is the ground, and the real logo file is painted onto the thing's flat face with `.placed`, which gives the paint the surface's own shadow and texture:

```html
<body class="tile grain" style="background:var(--ink)">
<img class="cover" src="../imagery/shopfront.png" alt="The shopfront at first light">
<div class="placed-edge"><div class="placed" style="--c:var(--blush);--lift:6;--tex:.5;-webkit-mask:url(../logo/mono.svg) 520px 76px/560px auto no-repeat;mask:url(../logo/mono.svg) 520px 76px/560px auto no-repeat">
  <img class="cover" src="../imagery/shopfront.png" alt=""></div></div>
</body>
```

- The mask says which logo file, where its top left corner sits (x y) and how wide it is. Measure the face in the fitted picture (`imagery/<id>.png`, 1600x900 or 1200x1500) and centre the logo on it, at about half the face's width.
- `--c` is the paint colour. `--lift` brightens the surface texture before it is multiplied into the paint: about 1.1 on white card, 2.5 on mid tones, 6 on a dark sign or dark cloth. Raise it until the paint reads in its own colour and still shows the grain. `--tex` (0.35 to 0.6) is how much surface comes through.
- The inner `<img>` is the same picture with the same `object-position` as the tile's.
- A tall thing (a tag, an apron, a bottle, a bag) gets a portrait tile: `"size": [720, 900]` on its entry in `applications`, the 4:5 picture as the ground, and the body set to `width:720px;height:900px`.
- Small print on a light product (a line of text, a rule) can use `class="print"` (multiply). No rotation anywhere: the thing was shot front-on so the logo sits flat.
- Render, look at it at full size, and move it until it sits where a signwriter or a printer would put it.

## Fitting the logo to the surface

A logo laid flat on a photograph looks pasted. After you have found where it sits, run `place.mjs`, which skews it to the surface's angle, bends it with the picture's own light and shadow, and chips the paint where a surface would wear:

```
node <skill>/scripts/place.mjs <brand> --picture imagery/cargo.png --logo logo/mono.svg --at 236,478,420 --skew 3 --squeeze 0.96 --fold 6 --wear 0.45
node <skill>/scripts/place.mjs <brand> --picture imagery/apron.png --logo logo/symbol.svg --at 283,354,150 --size 720x900 --fold 18 --wear 0
```

It writes `logo/placed/<picture>.svg`, the size of the tile. Use it as the mask of the `.placed` layer in place of the logo file: `mask:url(../logo/placed/cargo.svg) 0 0/100% 100% no-repeat` (and `-webkit-mask`). Cloth: `--fold` 12 to 22, `--wear` 0. Painted wood and metal: `--fold` 4 to 8, `--wear` 0.2 to 0.5. A surface seen at an angle: `--skew` in degrees and `--squeeze` under 1. A clean new sign: `--fold 0 --wear 0`. Render the tile and look: the logo must still be readable.

## Printed matter on a picture

A poster or a menu goes onto the blank sheet in the `wall` picture with `.pasted`: the box is the sheet's place in the fitted picture, the artwork is built inside it (design it at a comfortable size and shrink it with `zoom`), and the last child is the same picture as `.paper`, shifted back by the box's left and top, so the paper's wrinkles and the wall's shadow are multiplied into the print.

```html
<div class="pasted" style="left:297px;top:120px;width:455px;height:623px">
  <div style="position:absolute;left:0;top:0;width:548px;height:750px;zoom:.83;background:var(--gradient-first-light)"> … the poster … </div>
  <img class="paper" src="../imagery/wall.png" style="left:-297px;top:-120px" alt="">
</div>
```

## The pictures a board needs

With a model, write at least ten shots. Every one carries the brand's idea or the brand's things; none is decoration.

| Shot | Kind | What it is |
|---|---|---|
| `symbol3d` | symbol3d | The symbol as one lit object in the brand's own material |
| the key picture | world | The idea in one frame: **one** subject, small, with a large quiet area (sky, wall, table) for the line and the logo |
| the place | scene | Where the customer meets the business, front-on, with a blank sign, board or window for the logo |
| the product or service | scene | The thing they sell or do, alone, with room on one side for a line |
| the work | scene | Hands doing the work, close, no face |
| the handover | world | Two people and the service, unposed, small in a wide frame, seen from the side or from behind, with one third of the frame quiet. Feet and wheels on the ground, nothing lifted or floating |
| the wall | scene | Two blank white sheets where this brand's print would really be: pasted on a street wall, lying on the counter, pinned on a board. Front-on, flat, slightly wrinkled |
| three blank things | object / scene | Things this business really owns, blank, front-on, with real thickness, wear and a shadow (chipped paint, a rim, bolts, a hook): see below |

Blank things by trade (choose the three a customer would actually touch or see): a shop or workshop has a fascia sign, an apron, a tag or ticket, a delivery bike or van side, a paper bag; food and drink has a cup, a box, a menu card, a bottle, a napkin band, an awning; a clinic or a practice has a door plaque, an appointment card, a folder, a tunic, a window; software has a laptop on a desk with a blank screen, a phone held in a hand with a blank screen, a badge on a lanyard, a tote, a booth wall; a trade has a van side, a workwear back, a site board, a toolbox, an invoice on a clipboard. Two of the three are tall (ratio `4:5`) for the portrait places in row 2.

## On record

`image.mjs` writes every picture's exact prompt, model and reference into `brand.json` → `imagery.generated`. That record is the point: the client can make picture number eight a year from now and it will belong. Never edit a prompt in the record by hand; change the shot and make it again.


## When the download does not land

In ChatGPT and in Grok the picture is sometimes a blob the browser will not save from a script. Open the picture at full size, hide the buttons drawn over it, move the pointer off it and capture that region of the page; save it as `imagery/in/<id>.png` and run `image.mjs ingest`. Look at the capture for the pointer or a button before ingesting. For `symbol3d`, attach `logo/png/symbol.png` to the message (copy it to a folder the browser may read if it refuses the path).

A shot may carry `"position": "50% 0%"`: which part to keep when the picture is fitted to its ratio (a shopfront keeps its top, a bike keeps the ground under it).
