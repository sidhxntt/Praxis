<!-- construct-placeholder: temporary content, replace before release -->

# Working from a reference

The user shows a screenshot, a link or a Pinterest board and says "like
this". This is how the best pages this skill's author shipped were made:
not invented from a concept sentence, but read off one strong reference and
rebuilt for a different product. The result must be **the same look at the
same level**, and nobody may be able to say it is the same page.

Two kinds of reference, and they take different roads:

| The user says | It is | The road |
|---|---|---|
| "Make it look like this", "this vibe exactly", one picture | a **lead reference** | This file. Step 2 builds this look once instead of three directions |
| "Things I like", a board of many, "something in this world" | **mood references** | SKILL.md Step 0: break each into moves, then Step 2's three directions |

Several lead references: **choose one look per product** and say which
(ask if it is not obvious). Blending three gives the average of three, which
is the slop this skill exists to avoid.

## 1. Read it before you build

Open the reference at full size and run:

```bash
node <skill>/scripts/reference.mjs read refs/look.jpg
node <skill>/scripts/reference.mjs read refs/look.jpg --first 1440x900 --save refs/look-1.png   # a long page grab: its first screen only
```

A long grab mixes every screen's palette: read the first screen on its
own (`--first`, or `--crop x,y,w,h` in the picture's pixels), then each
later screen you will rebuild.

It prints the size, the palette sampled from the pixels with each colour's
share, the darkest, lightest and most saturated colour, and where the light
is. Then write the **reference table** in DIRECTION.md, under
`## Reference`, from the numbers and your own eye:

| Row | What to write | Example (a red portrait poster, not one of this skill's test references) |
|---|---|---|
| Ground and colours | the sampled hexes by role: ground, the one hot colour, ink, and each one's share | ground #B3261E red 55%, ink #0D0B0B 25% (the silhouette), white type 3% |
| Type | each face's **class** (condensed heavy, extended heavy, neo-grotesk, display serif, script, mono, pixel), weight, case, tracking, and the **closest free face** | title: neo-grotesk 600, sentence case, -4% → Schibsted Grotesk; labels: mono caps 12px, +4% → Fragment Mono |
| Size ratios | the headline's cap height as a share of the frame height; the label size against it | title cap height 9% of the frame; labels 1:8 of it |
| Grid | margins as a % of the width, the verticals things sit on, what is centred | 1.5% side margins; title at the left edge; a strip of square photos across the middle third |
| Radii, rules, glass | every radius, hairline weights, where the glass is and what it blurs | photos at 4px; pill buttons in glass over the red |
| Light and pictures | where the light comes from, what glows, the grade, what the pictures show, how they are cropped | back-lit profile silhouette, flat red seamless, cool blue key on the strip portraits |
| Picture treatment | the one treatment (imagery.md §7) | a colour wash: every photo graded into the ground's red |
| Motion | if it is a video or a live site: what moves first, how long, what eases | (a still: decide it yourself, §4) |
| Words | how many on the first screen, the voice, the case | 14 words: a title, a byline, a date, a city |

Closest free faces by class, from type.md's lists: condensed heavy (Big
Shoulders Display, Antonio, Barlow Condensed), extended heavy (Archivo at
width 112 to 125, Unbounded, Anybody, Mona Sans), neo-grotesk (Schibsted
Grotesk, Hanken Grotesk, Inter Tight), warm grotesk (Bricolage Grotesque,
General Sans), display serif (Gloock, Young Serif, Zodiak), script (Mrs
Saint Delafield, Monsieur La Doulaise), mono (Martian Mono, Fragment Mono,
IBM Plex Mono). **If the closest match is on the default-reach list** (Anton,
Bebas Neue, Space Mono, Inter), use it: "the reference uses it" is a real
reason. Write it in DIRECTION.md and answer the scan's warn with it.

## 2. Name the look in one line

"A red portrait poster: a back-lit silhouette on a flat red seamless, a
plain grotesk title at the left edge, a strip of square portraits across
the middle, mono labels on one baseline." If you
cannot name it in one line, you have not read it yet. The line goes at the
top of `## Reference` and into the critic's brief.

## 3. Keep the look, replace the content

| Keep | Replace |
|---|---|
| The type classes, weights, case, tracking and **size ratios** | The name, every word, every number |
| The palette's relationships (ground, one hot colour, ink, their shares) | Every picture: a new subject in a new place, with the same light, grade and lens |
| The composition, the density, the planes and what crosses what | Icons and small details |
| The picture treatment (haze, glass letters, a strip of portraits) | Anything that is their brand: logo, wordmark, sentences, faces, product |

A reference is **direction, never an asset**: never ship its photographs,
its logo, its faces or a sentence of its copy, and never trace a Pinterest
or Dribbble picture into the page. New pictures are directed to match its
light and grade (imagery.md §6).

Keeping the composition is allowed here, unlike with the kits (kits.md
"take the techniques, not the composition"): the user asked for this look.
What makes it theirs is §4.

## 4. Make it theirs

- **The signature** (motion.md §3) is born from the user's product, not the
  reference's. The reference is usually a still; decide what moves and why.
- **Their content decides the sections.** The reference shows three
  screens; the user's visitors may need five, or two. Each new section is
  built in the same look, with its own move (finish.md §5).
- **Their one action** sits where the reference put its strongest button
  on the desktop. If that is only the header, put it in the page body too
  (the scan does not count a nav button as the action), and on a phone it
  moves to the thumb zone or the sticky bottom bar (phone.md §3), even if
  the reference had it in a top corner.

## 5. Look for a ready one first (optional)

If the **Construct Design MCP** is connected in this agent (tools
`search_designs`, `get_design`, `design_guide`), search it with the look's
words ("red portrait poster", "glass letters on landscape", "haze product
shot") before building. A design in that look may already exist: take it,
run its install, and change its content. Its `get_design` result ends with
"Why it works": the parts of that look you must not lose. `design_guide`
with topic `library` lists the newest rules the library's own designs
taught (it grows with every design added): read it once per project. It
is optional: everything in this file works without it.

## 6. Build at the same ratios, then recompose the phone

- **Match ratios, not pixels.** The headline takes the same share of the
  frame height; the margins the same share of the width; the labels the
  same fraction of the headline. Measure your render the same way you
  measured the reference.
- **References almost never show the phone.** Recompose it yourself
  ([phone.md](phone.md)): keep the planes and the crossing, the picture's
  subject re-cropped for the tall frame, the action in the thumb zone.

## 7. Lift the pieces after the screen works

Once the whole screen is right, its best parts become components (the nav,
a tab set, a card, a strip, a counter, the button): copy them out with the
**same values pasted in** (sizes, radii, colours, easing), each able to
stand alone. Build the screen first, always: a piece designed alone never
matches the page it lands on. This holds for every build, not only
reference builds (motion-craft.md §2).

## 8. Check side by side

```bash
node <skill>/scripts/reference.mjs compare refs/look.jpg shots/r1/1440.png --first 1440x900 --out shots/r1/compare.png
```

Open `compare.png` at full size. `--first` crops a long grab to its first
screen so it sits against your first screen; drop it to put a long grab
beside your full page (`1440-full.png`).

- **Pass:** a designer would say "same league, same look"; type ratios
  within about 10%; the two palette strips read the same at a squint; the
  phone (which the reference never showed) holds the same look.
- **Fail:** any sentence, name, picture or logo from the reference; a
  layout matched element for element; or a page that is "inspired by" it
  but flatter, emptier or cheaper. Fix and compare again.

Give `compare.png` to the critic with the round 1 renders.

## The other steps, with a lead reference

- **Step 2:** no three concepts. Build the first screen once in the
  reference's look, directly as the site's `index.html` (the scripts serve
  only the file's own folder, so a page in `explore/` cannot reach
  `site/assets/`), compare it, fix it, and write the rest of DIRECTION.md. If you think the look is wrong for the product (a
  fashion poster for a dentist), say so once with one alternative; the user
  decides.
- **History:** run `history.mjs check` anyway. If the look repeats an
  earlier project, the user's reference wins: record it with `--force` and
  "lead reference" as the reason.
- **Slop and taste:** every rule still holds. A reference that is itself a
  slop face (cream paper, a serif with an italic word) is worth one line to
  the user before you copy its look.
- **When the reference and the scan disagree:** FAILs always win
  (contrast, clipping, collisions, tap targets, 16px fields, sideways
  scroll): change the build, not the rule. **Style warns** that the
  reference itself makes (mono caps captions, small labels, a hot colour
  the taste list names, a default-reach face) are answered in CRITIQUE.md
  with "lead reference" and the row of the table that shows it. Keep such
  labels at 12px or more and at full contrast; that is where the look
  usually has to bend.
