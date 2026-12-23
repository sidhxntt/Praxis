<!-- construct-placeholder: temporary content, replace before release -->

# Design that doesn't look AI-made

AI design is the average: every choice left at its likeliest value. Make the choices yourself.

## The loop

Before you prompt:

1. Collect 3 references.
2. Name what you like.
3. Write the brief.

Every round:

4. Render.
5. Screenshot.
6. Critique.
7. Iterate: fix the top 3, render again.

## 1. Name your taste

Borrow words from your references: the type of reference 1, the colour of reference 2. Replace vague words with decisions.

| Area | Vague | Decided |
|---|---|---|
| Type | "a modern font" | One condensed sans for headlines, tight letter spacing, 4x the body size. Body 16px. |
| Colour | "make it pop" | Near-black on white. One tomato red, used only on the main button. |
| Density | "clean, minimal" | Dense like a spreadsheet: 12 rows on screen, hairlines between them, no cards. |
| Shape | "rounded, modern" | Square corners on content, pill buttons. A shadow only on the bar that floats. |
| Motion | "smooth animations" | Nothing moves on load. One spring when a task is ticked off. Off for reduced motion. |

## 2. Ban the slop

Paste this into your prompt:

```text
Never use:
- purple gradients, glows, blobs
- emoji icons, greeting headers
- pill + centred hero + 2 buttons
- 3 identical cards, bento grids
- KPI cards as the first thing
- cards in cards, one radius
- Inter or Poppins by default
- lorem, Acme, fake reviews
- fade-up on every block
- seamless, unlock, elevate
```

## 3. Feed it references

- **Paste a screenshot** (Ctrl+V), or drag the file in. One per reference, each with its reason.
- **Keep screenshots in one folder.** Type `@refs/` and say "open every image here first".
- **Screenshot URLs.** Claude reads a page as text, not as a picture. That is fine for copy; screenshot it for the look.
- **Pick 3 references from outside your category:** a magazine, a shop, an object. Each for one named reason.

## 4. Prompts to copy, in the order you'll use them

**Brief**

```text
Before you design, ask me: who it's for, the one job of the first screen, three words for the feel, what I already have.
```

**Three ways**

```text
Render the first screen three ways: light, dark, a colour field. Three fonts, three accents, real content. Pick one, say why.
```

**Critique**

```text
Screenshot it at 390px and 1440px. Critique it like an art director: what lands first, what looks like a template. Fix the top 3.
```

**Swap test**

```text
Put a competitor's logo on this. If nothing looks wrong, it isn't ours yet. Make three changes only we could make.
```
