<!-- construct-placeholder: temporary content, replace before release -->

# Techniques the library proved

These come from the Construct Design library: each one was built from a real
reference, checked side by side over several rounds, and kept because it
works. Recipes with numbers, not looks to copy: the words, names and
pictures stay the app's own.

If the Construct Design MCP is connected, `design_guide` with kind "app"
and topic `library` holds the newest of these (it grows with every design
added), and every `get_design` result ends with "Why it works".

## Screens

- **Frosted glass letters need their photograph behind them** (Cairn). The
  same image seen through the letters, blurred about 12 to 22 pt and
  brightened, under a light white veil, with a lit rim on the top left.
  Grey letters over a photo read as chrome, not glass.
- **A ghost title stays below the status bar** (Cairn): the item just
  scrolled past, huge, blurred, at 40% of its tint, starting under y 54
  with a 12 pt fade at its top edge.
- **Open each state out of the thing tapped** (Kino): a card grows into its
  thread over its own photograph; a face opens the profile as a circle from
  that face. Three screens then feel like one place.
- **One signal colour on near-black** (Kino) for badges, the active ring and
  the start of one gradient; every other colour comes from the photographs.
  A follow gradient goes red to amber, never to purple.

## Cards and rails

- **A portrait printed as a dot screen** (Orla): a soft duotone base first,
  then the dots on top at about 80% alpha; dots alone read as newsprint.
  A 45 degree grid, cell about the card width / 65, radius = cell x
  (0.04 + 0.5 x luminance) capped at 0.74 cell. In SwiftUI draw it once
  into a `Canvas` or an image and animate only a light sweep over it.
- **A live card rises, it does not zoom** (Ondo): every card keeps its
  width with bottoms aligned; the live one only grows taller and its photo
  stops short so the caption sits under it. The live state is a pulsing
  5 to 6 pt dot and a count that ticks, no glow.
- **One saturated paper colour per portrait** (orange, cobalt, acid green)
  makes a rail of different people one family.
- **An endless carousel without clones**: one position on a spring
  (SwiftUI: a `ScrollView` with
  `.scrollTargetBehavior(.viewAligned)`, or a drag driving
  `.spring(response: 0.5, dampingFraction: 0.7)`), the cards within three of it
  rendered by absolute index (data = index mod n).

## Pictures

- **Grade generated photographs to the app.** Generated dusk comes back
  orange: desaturate the sky 55 to 65% and the land about 40%, push the
  top toward the app's hue, keep a faint warm glow only where the content
  sits (pictures.md).
- Generate one picture at a time and open each one at full size: two
  generations at once have come back with each other's picture.
