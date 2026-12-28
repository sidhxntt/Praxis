# Fly Duck · landing page for a creative studio

A rubber duck sits at the top of a long pink slide. The visitor pushes him, and he goes down it, up into the air and into a storm of confetti, while the studio's name tumbles into place around him. The page is loud and dry: black, one pink, very wide capitals, and jokes told with a straight face.

## The story, by scroll

1. **Hero.** The first screen holds still while the visitor scrolls. A film plays in a window that fills the screen, then closes to its place on the artboard under the letters. The frames are not evenly spaced: every one is kept where the duck is fast, one in four where he hovers, and the manifest's `at` list says which moment each file shows. FLY and DUCK are thrown in letter by letter, pink in the air and white when they land.
2. **About.** A short manifesto on the scene's own pink wall, and one word too big for the page. It holds still long enough to be read.
3. **The crossing.** About 150 ovals of confetti fall onto the page like tiles, starting at the top right, until none of it shows. They turn over from pink to black in a wave, then turn edge-on and are gone. This is the page's one big transition.
4. **Features.** A list of six tricks under the word TRICKS. The chosen row fills with pink, and its picture is dropped onto its own letter. Mouse, tap and keyboard all choose.
5. **Pricing.** Three panels in one pile. Choosing a plan brings its panel to the top, draws a ring round the price and sends its ducks up from below the edge. It is a real radio group: arrow keys move between the plans, and the main button names the chosen one.
6. **Footer.** One line.

## Measures

- The hero is drawn on a board of 1600 by 1000 units, and one unit is 1/1600 of the page's width. Under 700px it is recomposed for portrait: FLY, the duck, then DUCK from edge to edge.
- The header is a logo, a pink button and a grey block with the three links. When the duck has landed, the block folds up to the one word Menu and opens again on hover, focus or tap. On a phone the links move to the bottom and arrive after the hero.
- When the film stops on a dense screen, it eases onto its nearest real frame, and that one frame is loaded at full size (`film-hd/`). Without those files the film's own frame stays.
- FLY, DUCK, QUACK, TRICKS and the plans' names are drawings, not text. For another name, replace the outlines in `render()`; the `brand` prop changes the text a screen reader and a search engine see.

## Without motion, script or film

With reduced motion, or without JavaScript, nothing is pinned or hidden: the page is a complete still document with the duck in the air. Without the film (offline, or data saving) scrolling still works, and the two stills of the duck take its place.
