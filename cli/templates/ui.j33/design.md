# J33 · landing page for a design studio

One horizontal line runs through the whole page: white above it, red below. A heap of glossy red rings pours in under the line, and the line climbs until the red has taken the screen. The words that meet it turn inside out exactly at its edge, red above and white below. There is one colour, few words, and they are enormous.

## The story, by scroll

1. **Hero.** The first screen holds still while the visitor scrolls. A film (77 frames, 39 on a phone) drops the rings in below the horizon; the name, "j33", stands across the line and is cut out of the white above it, so the rings show through its upper half. Its lower half is white wherever there is a ring behind it and red wherever there is not, so it can be read at every moment. The film ends on the still picture of the heap.
2. **About.** Two giant words, sliced along their middle, with one ring through them. The halves slide in from both sides and lock.
3. **The crossing.** The line rises from the foot of the screen to the menu bar, with two heaps of rings behind it on springs: they lag when the visitor scrolls fast, overshoot and settle. A white copy of About's words lies exactly on the red one and shows only below the line. This is the page's one big transition.
4. **Features.** Three chapters on three grounds: Marks on red, Pages on white with a hoop that drops around the word, Motion on night, where the same film rolls at the speed of the scroll.
5. **Pricing.** Three full-width rows between lines. A red block slides to the chosen one, turning its letters white at the block's edge, and a ring rolls along with it. It is a real radio group: arrow keys move between the plans, and the main button names the chosen one.
6. **Footer.** One line on red.

## Measures

- The hero is drawn on a board of 1600 by 1000 units, and one unit is 1/1600 of the page's width. The horizon is at 500 units. Under 700px it is recomposed for portrait: the horizon at 45% of the screen and the name across its whole width.
- The menu begins as a small stacked list in the top left corner. After the hero it lines up into a white bar whose lower edge is the horizon at rest. On a phone it moves to the bottom and arrives after the hero.
- With a mouse, the heap leans at most 7 units towards the pointer.
- The giant letters, the headline and the section titles are drawn as outlines in `render()`, each with its text beside it for assistive technology. To use another name, replace those paths and the cut in the white sheet above them.

## Without motion, script or film

With reduced motion, or without JavaScript, nothing is pinned or hidden: the page is a complete still document, with the rings already in place. Without the film (offline, or data saving) scrolling still works, and two stills take its place.
