<!-- construct-placeholder: temporary content, replace before release -->

# Pictures: directing, checking and layering them

Real photographs carry more of a screen than anything else, and they are
what generated designs miss most. This file is how to get them, check
them and build them into a screen so it looks shot, not assembled.
imagery.md covers icons, illustration, characters and the app icons.

## 1. Where they come from, in this order

1. **The user's own:** their product, their people, their places, their
   users' content. Ask first. One real photograph beats ten generated ones.
2. **Generated, directed like a shoot** (§2, §3), when they have none and
   generation is allowed (Step 0, question 9). It must read as a real
   photograph of this app's world.
3. **Verified photo URLs** (imagery.md §2) as honest stand-ins, said so in
   the report.
4. **Drawn,** only when the idea is drawing (a sticker book, a paper
   world). A drawing never stands in for a photograph: a CSS sunset, a
   pastel landscape, a gradient "sky" read as generated on sight.

A reference picture (Dribbble, Pinterest, a competitor) is direction,
never an asset: never their photograph, logo or face (reference.md §3).

## 2. Direct the shot

Write the prompt like a brief to a photographer, in this order:

1. **Subject and moment:** one subject, doing what. "A lone hiker on a
   scree ridge, mid-stride, small in the frame."
2. **Place:** where, what surrounds it, the season.
3. **Lens and framing:** "35mm, eye level", "85mm, head and shoulders",
   "straight down from above".
4. **Light, with one point of it:** the source, direction and time. "Low
   sun from the right, the ridge lit, the valley in shadow." One lit
   place per picture: the sun on the peak, the lit face, the glowing
   window. Even light from everywhere reads as generated.
5. **Grade:** a film stock or a cast. "Muted, cool shadows, warm
   highlights, fine grain."
6. **Room for the words:** where the calm part is, matched to the
   layout. "Subject in the upper half; the lower third even in tone,
   because large type sits over it."
7. **What is not in it:** "no people" or "one person, back to camera, no
   face", "no text, no logo, no watermark, no border".

**A set, not a pile.** Lines 3, 5 and 7 (lens, grade, exclusions) are the
shoot: write them once and paste them verbatim into every prompt. Make
the best picture first, look at it, then make the others against it. A
set that mixes light, lens or grade reads as stock.

## 3. Generate

```bash
node <skill>/scripts/image.mjs --check                 # which route this machine has, or none
node <skill>/scripts/image.mjs --prompt-file prompts/march.txt --out img/march.png --aspect landscape
node <skill>/scripts/image.mjs --prompt "..." --out img/hiker.png --aspect portrait --transparent
```

- Routes, in order: a Codex CLI signed in with ChatGPT (uses the plan),
  `OPENAI_API_KEY`, `AI_GATEWAY_API_KEY`. Or an image tool connected to
  your session (an image MCP): use the same brief. Every call costs the
  person something: only with their yes, and say how many you will make.
- `--aspect` follows the frame: `portrait` for a full-screen plate,
  `landscape` for a card, `square` for a tile. `--transparent` for a
  subject that will stand alone (§5).
- Generated files are large PNGs: export each one for the screen (§7)
  before it goes into the mockup.
- Budget: one picture per exploration at most (explorations may share
  one set); the full set only for the direction that won. Say the count
  before you start.
- The Codex route keeps its own copy in `~/.codex/generated_images/`; the
  script copies the file to `--out`. Delete those copies if disk is tight.
- No route and no photos: say so, choose a richness source you can make
  (imagery.md §2, item 4), and never fake a photograph with a drawing.

## 4. Check every picture at full size

Open each one at full size (Read the file), then again inside its frame
in the render:

- Hands, eyes, teeth, ears, faces that melt, skin like wax.
- Any letters, signs or labels (generated text is gibberish).
- Edges of thin things: hair, railings, branches, glass, a ridge line.
- Repeated textures, objects merging into each other, two suns.
- The point of light is where the layout needs it, and the calm part is
  where the type goes.
- Inside the frame: the subject survives the crop on every phone (§7).

One fault: **regenerate**, do not retouch. A retouched face always shows.

## 5. Layers: the plate and the cut-out

The move that makes a screen look shot: the subject stands **in front
of** the headline. Three layers, back to front: the **plate** (the whole
photograph), the **headline** (real text), the **cut-out** (the same
photograph with only the subject, transparent around it, the same size as
the plate so it sits on it exactly).

```bash
swift <skill>/scripts/cutout.swift img/bag.jpg img/bag-cut.png          # macOS 14+, Apple's Vision ("Lift subject")
```

```html
<div class="hero">                                    <!-- position: relative; overflow: hidden -->
  <img class="plate" src="img/bag.jpg" alt="">
  <h1 class="word">Bag</h1>
  <img class="plate" src="img/bag-cut.png" alt="" data-cutout>
</div>
<!-- .plate { position: absolute; inset: 0; width: 100%; height: 100%;
             object-fit: cover; object-position: 50% 40% }
     both images take the same .plate rule, so they stay aligned at every size -->
```

- **The subject crosses part of the word, never most of it.** A handle
  over the "B", a peak through the top of the "M". The scan measures how
  much of the word the cut-out hides and warns over 45%. The word must
  still read at a glance.
- **Check the edge** at full size, on the plate and on a light and a dark
  ground: a halo or a bitten edge means another picture or another
  subject, not retouching.
- **No subject to lift.** Vision lifts people, animals and objects, not a
  landscape. For a ridge or a skyline, either trace the ridge as a
  `clip-path: polygon(...)` on a copy of the plate (at full size, check it
  at 3x), or generate the subject alone with `--transparent` (the hiker,
  the tent) and place it in front of the word.
- **Depth on the phone:** at most three layers, moving 2 to 6% of their
  width with the scroll or a slight tilt; nothing under Reduce Motion.
- **In code** it is the same three layers and the same two files on both
  platforms: SwiftUI `ZStack { plate; Text; cutout }`, Compose
  `Box { plate; Text; cutout }`, both images `scaledToFill` /
  `ContentScale.Crop` with the same alignment.

## 6. Treatments: one per screen

A picture treatment is what makes a photograph read as designed. Choose
one for the app and use it the same way on every screen that has it:

- **The cut-out** in front of the headline (§5).
- **Frosted letters over the photo:** a huge word filled with a blurred,
  brightened copy of the photo behind it, a highlight from the top and a
  hairline edge. Make the frosted copy once, as a file:

  ```bash
  ffmpeg -i img/march.jpg -vf "gblur=sigma=16,eq=brightness=0.18:saturation=0.7:contrast=0.85" -q:v 4 img/march-frost.jpg
  ```
  ```css
  .card { container-type: inline-size; position: relative; overflow: hidden; }
  .frost {                                  /* inset: 0 over the card, the word at the bottom */
    position: absolute; inset: 0; margin: 0; display: flex; align-items: flex-end; padding: 0 4cqw;
    background: linear-gradient(170deg, rgba(255,255,255,.5), rgba(255,255,255,.12) 60%),
                url(img/march-frost.jpg) center / cover;   /* same position as the plate */
    -webkit-background-clip: text; background-clip: text;
    -webkit-text-fill-color: transparent; color: rgba(255,255,255,.9);  /* color = what the scan measures */
    -webkit-text-stroke: .75px rgba(255,255,255,.55);
    font: 800 28cqw/.78 var(--display); letter-spacing: -.05em;        /* sized by the card: no clipping on small phones */
  }
  ```
  The photo must still show through the letters (colour and shapes, out
  of focus): if they read as flat grey, lower the white wash. Mark it
  `data-art` (letters drawn as art). In code: SwiftUI
  `Image("march-frost").resizable().scaledToFill().mask { Text("March")... }`;
  Compose `Text(style = TextStyle(brush = ShaderBrush(ImageShader(frost))))`
  (check the current docs for both). The blur lives in the file, so
  Android needs no runtime blur and it looks the same on both.
- **The photo inside the letters** (the same, without the blur).
- **A duotone** in the app's two colours, for a set of mixed photos.
- **Grain** at 2 to 4%, over the whole set or none of it.
- **A colour wash that changes with the state** (the photo tints as the
  day or the status changes).

## 7. Crops and files

- **Each frame gets its crop.** Set the focal point with `object-position`
  (in code: the alignment of the crop) and check the subject is in view
  on 402 x 874, 375 x 667, 412 x 915 and 360 x 760. A face is never under
  a headline or a control.
- **Size: 3x of the largest frame** the picture fills. A full-width card
  (370pt) needs about 1110px; a full-screen plate (402 x 874) about 1206 x
  2622. The scan warns about pictures under 2x of their frame (soft in
  the 3x render and on the phone).
- **Weight:** JPEG or WebP at about 80%: a card about 150 to 250 KB, a
  full-screen plate about 300 to 500 KB. Generated PNGs of 2 MB or more
  are exported first: `sips -s format jpeg -s formatOptions 80 -Z 1206 in.png --out out.jpg`
  on a Mac. The mockup uses the same files the app will ship.
- **In the app:** iOS asset catalog at @3x (or downloaded and sized to
  the view); Android in `drawable-nodpi` sized for the largest phone, or
  loaded with Coil sized to the view. Same pictures, same crops, both
  platforms.

## 8. Words and controls over pictures

- **Text on a photo** is measured on the real pixels behind it (the scan
  does). Fix it with a scrim in the photo's own darkest colour only where
  the text sits, a darker crop, or by moving the words.
- **Controls over a photo on iPhone** (a "..." button, a count pill, a
  close button) are glass: they float, so they are the navigation layer.
  In the mockup `.glass-dark` (or `--glass` tinted) over a darker photo,
  white text, measured. On Android the same control is a solid pill in a
  deep tone of the photo or the scheme's `surfaceContainerHighest`, never
  a blur.
- **A panel of content over a photo** (a card of details rising over the
  plate) may be frosted on iPhone, once per screen: a material, not
  Liquid Glass (SwiftUI `.regularMaterial`). On Android it is a solid
  tonal surface or a bottom sheet.

## 9. Never

Smiling-team stock. A drawing or gradient standing in for a photograph. A
soft white card holding a slice of dashboard as the only image. A real
brand's product or a real person's face. Text baked into a generated
picture. Two treatments on one screen. A picture that was not opened at
full size.
