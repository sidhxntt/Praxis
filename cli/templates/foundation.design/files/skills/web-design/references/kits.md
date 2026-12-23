<!-- construct-placeholder: temporary content, replace before release -->

# The kits

Describing great design in words does not produce it. Told "layered,
lit, owned colour", a model still falls back on its habits: a big
grotesque headline, a tilted card on a block, a white receipt. The kits
are the cure: **real, rendered HTML and CSS at the level this skill must
reach**, built and checked against the work designers save to their mood
boards. Every design starts from the nearest kit's level of craft.

They live in `<skill>/assets/kits/`. Open the HTML to read the technique;
open `shots/` to see the result.

| Kit | File | Shots | Needs images? | What it teaches |
|---|---|---|---|---|
| **Aura components** | `aura-components.html` | `aura-components-1..4` | No (two plates use a photo as a backdrop; any photo, it is blurred) | The glass orb with a dusk and an ember core; the pearl orb; dark pill rows with the selected one lifted; metric cards lit from inside, each in its own hue, with one precise detail (dot-matrix numeral in a ring, slider with a pointer, a row of dots); the grey glass recorder card with a fading mono transcript and a black pill; small widgets (coral clock, gradient bars, glowing stress capsule) |
| **Aura landing** | `aura-landing.html` | `aura-landing` | **No images at all** | A product page made of aura parts: dusk-sky ground, the orb as the hero showing the product's live state, three glowing cards for the readings, a white pill CTA |
| **Dashboard** | `dashboard.html` | `dashboard` | **No images at all** | A soft light web app: quiet sidebar with outline icons and ⌘K search, a big greeting, a hero object with hotspot labels and leader lines (a glass orb here; a cut-out photo of a person when there is one), metric cards on pastel gradients that fade to white, each with ↗, a big number and one small drawing (concentric ellipses, a wave with a dot, a grey bar sparkline, a gauge arc); a day timeline with coloured segments and a "now" marker; an insights list with tinted round icons |
| **Poster pages** | `poster-pages.html` | `poster-pages-1..3` | Page 1 yes (a cut-out portrait); page 2 a small cover; page 3 **no** | (1) Huge wide red type over a cut-out portrait on cobalt, with thin horizontal cuts through the letters, magazine edge labels, a vertical collection number. (2) One word edge to edge in condensed black with a cover photo dropped onto it, and a full-width tracklist with the playing row in black. (3) A red field with the lineup centred and a giant black word cropped by the bottom of the screen |
| **Serif sections** | `serif-sections.html` | `serif-sections` | **No images at all** | A soft serif (Fraunces) with italic words, centred; full-colour sections that agree with each other (cream, pink, clay); a dark pill nav with the current page in italic; a lime CTA; a hand-drawn ellipse circling a word; grain on the deepest section |

## How to use them

1. **Pick the nearest kit for each exploration** in Step 2. Three
   explorations usually start from three different kits.
2. **Read its HTML before writing yours.** The craft is in specific
   values: orbs are layered radial gradients blurred inside a clipped
   circle, not one gradient; cards glow from a radial *inside* the card;
   hairlines are 6 to 8% ink; display type is tracked tight at size.
3. **Re-skin, never copy.** New brand, new words, new data, new palette
   and type chosen for this brief (type.md, color.md). The kit's names,
   copy, numbers and images never appear in a client's work. Two clients
   must not get the same page with a different logo.
4. **Take the techniques, not the composition.** Using a kit means its
   craft (how the orb is lit, how the word meets the photo, how tight the
   type is set), not its layout. Change at least two of: where the main
   element sits, the grid, the number and order of the parts, the ratio of
   type to image. If a critic could call your page "a close descendant" of a
   kit plate, move further.
5. **Keep the level.** Before round 1, put your render next to the kit's
   shot. If yours is flatter, emptier, or more generic, it is not ready.
6. **Combine.** A landing page can use a poster hero and aura cards below;
   a dashboard can open with a serif greeting. One direction per page, but
   any kit's parts.

**Serif sections** is the kit nearest to what the owner of this skill
sends back as "the Claude look" (finish.md, "The taste"): use it only when
the brief truly is editorial, keep its full-colour sections and its
system, and never let it drift to terracotta on cream.

## Without images

Four of the five kits work with **no images at all**. When the user has no
photos and no image tool, choose from those: aura parts, the dashboard,
serif sections, the type-only poster page. Do not fill the gap with stock
cut-outs or drawings in code (finish.md §7).

## The bar for the critic

The critic is shown the kit shots (and the user's own references) as the
bar. "Would this sit next to these and hold up?" is the question behind
every score.
