<!-- construct-placeholder: temporary content, replace before release -->

# Working from a reference

The person shows a picture and says "like this": a Dribbble shot, a
screenshot of an app they love, a concept on Pinterest. This is how the
best screens get made: a look somebody already proved, carried by a new
idea. The result must be **the same look at the same level**, and nobody
may be able to say it is the same screen.

Two kinds of picture, two jobs. Ask which, if it is not clear:

- **A look** ("make it like this"): it decides the direction. This file.
- **A bar** ("apps whose finish I love"): it sets the level of the
  finish, not the look. finish.md §1, and `## The bar` in DIRECTION.md.

## 1. Read it into a table

Open the reference at full size (Read the image; to look closer at a
part, crop it into a file first, e.g. `sips -c <h> <w> --cropOffset <y> <x>`
on a Mac) and run:

```bash
node <skill>/scripts/ref.mjs ref.jpg                       # palette by share, light or dark, where the light is
node <skill>/scripts/ref.mjs ref.jpg --crop 330,300,540,1230 # only a region: x,y,width,height in the image's pixels
```

Then write `## The reference` in DIRECTION.md as a table, one row each:

| Read | Write down |
|---|---|
| Ground and colours | The sampled hexes: the ground, the ink, the one hot colour. What carries colour (the pictures? a pill? nothing?) |
| Type | The class of each face (neo-grotesk heavy, extended heavy, condensed, serif, rounded, mono), weight, case, tracking, and the **size as a ratio**: cap height of the biggest word against the screen height, the label size against it |
| Grid | Side margin as a share of the screen width, the gap between objects, what is centred and what is not |
| Radii, rules, glass | Every radius you can see (as a share of the width if you cannot measure), hairline weights, where glass is and what is behind it |
| Light | Where the light comes from, the one point of light (a lit peak, a bright pill), what glows. "Dark with a point of light" and "dark" are different looks |
| Pictures | What they are of, the lens, the grade, how they are cropped, the treatment (pictures.md §6) |
| Motion | If it is a video: what moves first, how long, how it eases |
| Words | How many on the screen, the voice, the case |

Example, from a red fashion-poster concept: *ground #C8241B, ink
#F7F1EA, no other colour; a condensed heavy name in capitals, cap height
about 22% of the screen, tracking -2%; one script word crossing it at an
angle; a close portrait cut out and standing in front of the name; margins
6% of the width; tiny uppercase lines top and bottom; no glass; light
from the upper left on the face; 9 words on the screen.*

## 2. Name the look in one line

*"A red studio poster: a condensed heavy name behind a close portrait,
one script word crossing it, tiny uppercase lines above and below."* If
you cannot name it in a line, you have not read it yet.

## 3. Keep the look, replace everything that is theirs

| Keep | Replace |
|---|---|
| The type classes, weights, case and **size ratios** | The name, every word, every number |
| The palette's relationships (ground, one hot colour, ink) | Every picture: new subject, new place, same light and grade (pictures.md) |
| The composition, the density, the planes (what sits on what) | Icons, small details, and which element sits where: change the hero, the header and the controls so no element maps one to one |
| The picture treatment (frosted letters, a cut-out, a duotone) | Anything that is their brand: logo, sentences, faces, product, their photographs |

A picture from Pinterest or Dribbble is **direction, never an asset**:
never ship their photograph, logo, face or a sentence of theirs, not even
in a mockup.

**The closest free face for each class**, bundled on both platforms (one
display face on both, SKILL.md Step 4):

| Class | Free faces (Google Fonts, OFL) |
|---|---|
| Neo-grotesk heavy (SF Pro Display, Helvetica Now) | Inter Tight, Schibsted Grotesk, Hanken Grotesk, Geist |
| Extended heavy | Archivo at `wdth` 125, Unbounded, Anybody, Familjen Grotesk |
| Condensed heavy | Anton, Bebas Neue, Big Shoulders Display, Oswald, Archivo at `wdth` 62 |
| Rounded | Google Sans Flex with `ROND` 100, Nunito Sans |
| Serif display | Newsreader, Instrument Serif, Young Serif, Gloock |
| Mono | Geist Mono, JetBrains Mono, IBM Plex Mono |

Matching the reference is a stated reason for a face: write it in
DIRECTION.md, and answer the scan's "default face" warn with it. If the
reference is set in SF Pro and the app ships on iPhone only, SF Pro is the
honest match; when Android ships too, take the closest free face for the
display and keep SF Pro and Google Sans Flex for UI text.

## 4. How it changes the process

- **Step 2, exploration.** The look is decided, so Step 2.3's axes
  (ground, type, accent hue, richness) do not apply: hold the
  reference's ground, type class, palette and treatment in all three.
  Still write three concept sentences: they become three **ideas inside
  the look**, with different heroes, signatures and picture subjects, all
  at the reference's ratios. When pictures are scarce, the three may share
  one photo set and differ in hero, signature and treatment of it. Pick
  one. Several references: render one exploration per reference and
  choose **one look per product**. A blend of three looks is their
  average.
- **The history check.** A look the person brought is their decision, not
  this skill repeating itself: write the row with `(reference)` after the
  app name, and skip the 3-of-5 rule for it.
- **Make it theirs.** The reference is a still; give the screen one
  signature motion born from this app's idea (motion.md §6), and content
  from this app's world.
- **Construct Design MCP.** If its tools are connected in this session
  (`search_designs`, `get_design`, `design_guide`), search it with the
  look's words ("frosted month cards over landscape", "dark chat over
  photo") and kind "app": a screen in that look may already exist, tuned,
  to start from. Its "Why it works" lines say what to keep, and
  `design_guide` with kind "app" and topic `library` lists the newest
  rules the library's designs taught (it grows with every design). It is
  optional; everything here works without it.

## 5. Build at the same ratios, then recompose

Match ratios, never pixels: the headline takes the same share of the
screen, the margins the same share of the width, the radius the same
share of the card. Then recompose what the reference never shows:

- **The small phone** (375 x 667, 360 x 760): the hero word sized by the
  container (`cqw`), so it fills the card at every width instead of
  clipping. Drop a block, never the hero.
- **Android.** The look carries over; the grammar does not
  (platforms.md). Glass in the reference becomes the navigation bar and
  tonal surfaces on Android; a glass pill over a photo becomes a solid
  pill in a dark tone of the photo; a frosted-letter treatment carries
  over unchanged, because it is a picture (a pre-blurred copy of the plate,
  pictures.md §6), not a material.
- **The other theme,** if the reference only shows one. For a dark-first
  look, mark the core screens `data-theme="dark"` (the kit then darkens
  glass and lightens the chrome) and make Step 4's screen 5 the light
  version, without the attribute, paired on both platforms.
- **The rest of the set** (detail, second core screen, empty state): the
  same ratios and the same treatment, one level quieter.

## 6. Lift the pieces

Once the screen is right, its best pieces become the app's components:
the card, the pill, the tab bar, the counter, the button. Lift them **from
the finished screen**, with the same values pasted in (SKILL.md Step 4,
"Lift the parts"). A piece designed alone never matches the screen.

## 7. Check side by side

```bash
node <skill>/scripts/ref.mjs ref.jpg --crop 330,300,540,1230 --beside shots/r2/today.png --beside shots/r2/today-android.png
```

`--crop` (x,y,width,height) cuts the reference down to its phone screen,
so it shows at the same scale as your renders.

Look at the reference and your renders at the same height.

- **Pass:** a designer would say "same league, same look". The type
  ratios are within about 10%, the palette reads the same at a squint,
  the light sits in the same place, the finish is as fine.
- **Fail:** any word, name, picture, logo or face of theirs; a layout that
  matches element for element; or yours looks flatter, darker or emptier
  than theirs at a squint.

Give the side-by-side to the critic with the round's screens.
