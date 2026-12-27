# Futura · landing page for a forecasting product

One coil of thousands of small grey links, with a single stretch that glows orange. It is tangled, then straight, then a chart, then a ring: the same object explains the product four times. The page is a cool grey ground held at its edges by black blocks, with few words and very large ones.

## The story, by scroll

1. **Hero.** The first screen holds still while the visitor scrolls. A film of the coil (42 frames) starts close up on black, pulls back, and turns until the coil rests as a knot on the grey ground, with the black gone down to a bar at the foot. The three words of the title leave white and come back black, and the brand arrives beside the knot, all letter by letter. Three thumbnails, the knot, the straight coil and the ring, link to the parts of the page where each one is used.
2. **About.** One word from edge to edge, with the coil threaded in front of some letters and behind others. Three short paragraphs sit under it.
3. **The crossing.** The ground rises under the coil, lifts it out of the word and carries it up while it bends. Black bars fill in above it, the way a chart fills, and the coil comes to rest as the forecast line of Features. This is the page's one big transition.
4. **Features.** A quarter at a bike shop. Dragging the marker moves the glowing ten days along the coil, updates the number of orders, and lights the notices given by then. Pressing a notice jumps to its day.
5. **Pricing.** One wide card. A slider sets the predictions a month; the ring fills, the price counts, and the plan's name rolls over when a limit is passed.
6. **Footer.** One line, with the black block from the hero.

## Measures

- The hero is drawn on a board of 1600 by 1000 units, scaled so that the whole board fits the window. Things hold to the edge they rest on, so any landscape window works. A window taller than 4:5, or under 700px, gets a composition of its own, with the brand in the black bar.
- Navigation is the charcoal block at the top left. While the finished hero is on screen its three links fold into MENU, and a pointer, a tap or a key brings them out. In portrait it is a bar at the bottom that arrives after the hero.
- The coil in About, the crossing and Features is a photograph of the straight tube, laid along a line in slices one pixel wide. Frames of the film are blended while the page moves, and settle on one clean frame when it rests.
- A brand longer than the artboard's is set smaller beside the knot, so it keeps its length. Running text leaves out an ending such as ".ai".

## Controls

- The forecast and the predictions a month are native range inputs: arrow keys, Page Up, Page Down, Home and End work, and each step is announced in words with its day, orders and latest notice, or its amount, plan and price.
- Escape during the hero returns to the start of the page. Any scroll, tap or key takes over from the film when it plays by itself.

## Without motion, script or film

With reduced motion nothing is pinned or hidden: the finished knot, the threaded word, the forecast and the ring are all there, and the controls work. Without JavaScript the page is the same document with a plain picture of the coil. Without the film (offline, or data saving) scrolling still works, and the still of the knot takes its place.
