# Jovi Bot · landing page for an AI support droid

A glossy black robot head with an orange visor, on flat grey, between two words cut out of coloured glass. It is asleep when the page opens and awake when the visitor has scrolled past it. Everything after that is an object that shows one thing: a card, a dial, a capsule, a pile of balls.

## The story, by scroll

1. **Hero.** The first screen holds still while the visitor scrolls. A film of the droid (70 frames) plays with the scroll: it nods, small balls drift in, and its eyes light on the last frame. At rest the film always stops on a whole frame. The giant words are windows: the glass behind the letters slides, the letters do not. "Scroll down" plays the film by itself, and Escape returns to the top.
2. **About.** One claim, the small card from the hero again, and a live conversation. Its last exchange plays when the section arrives, older lines dissolve upwards, and three buttons ask the droid something.
3. **The crossing.** The small card grows until it is the whole screen. Its photo fills the left piece and its number stands huge beside it. Then the screen is cut in three, and each piece lands exactly on one of the instruments. This is the page's one big transition. The pieces are measured from the tiles themselves on every layout, so a change to a tile's size or place needs no change to the motion.
4. **Features.** Three instruments on the droid's black: a dial with the ball on the visitor's own hour, the figure with a week of bars, and the queue's mood, a ball in a glass capsule that can be dragged or moved with the arrow keys.
5. **Pricing.** One ball is one chat at a time: 1, 5 or 40 of them, piled in the card. The chosen plan's balls light up. It is a real radio group, and the main button names the chosen plan.
6. **Footer.** One line.

## Measures

- The hero is drawn on a board of 1600 by 1000 units, and one unit is 1/1600 of the page's width. Upright screens recompose it: "jovi" above, the head in the middle, "bot" below.
- Navigation is the panel that hangs from the top edge. A small ball leaves its dot icon and rolls to the section in view. On a phone the panel moves to the bottom and arrives after the hero.
- With a mouse, the droid leans at most 11 units towards the pointer.

## Changing it

- `brand` renames the droid in every sentence. The logo, the two giant words and the figure 95 are drawings in `render()`: replace their paths when the name or the number changes.
- The balls in each pile come from `PILES`, the bars from `WEEK`, the droid's replies from the `data-a` of the three buttons.

## Without motion, script or film

With reduced motion, or without JavaScript, nothing is pinned or hidden: the page is a complete still document with the droid awake. The dial then shows half past two until the script sets the visitor's hour, and the three questions appear only with the script that answers them. Without the film (offline, or data saving) scrolling still works, and the two stills of the droid take its place.
