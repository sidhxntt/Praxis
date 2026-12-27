# Porting a landing-page template

How one finished page from the owner's hero-lab (`hero-lab/<id>/`: plain HTML, CSS and JavaScript) becomes `ui.<id>`, a template that ships for Next.js, Vite, Vue, Astro and Angular. **Omni is the worked example**: [`cli/templates/ui.omni/`](../cli/templates/ui.omni/).

You write one file of code, the core. Everything else is generated.

## The rule

A port changes **only these two folders** (a new id also joins `TEMPLATE_IDS` in `cli/src/ui/catalog.ts`; integration does that):

| Folder | What you write there | What the scripts write there |
| --- | --- | --- |
| `cli/templates/ui.<id>/` | `files/core-ts/<id>-core.ts`, `template.json`, `design.md` | everything else in it, `baselines/` included |
| `web/public/templates-media/<id>/` | the page's film and pictures | |

Several ports can be made in one checkout at once: porters then commit nothing, and integration does. Every command below that takes an `<id>` reads and writes only that template. **Do not run** `ui:sync -- --all`, `ui:previews`, `ui:gallery`, `ui:web`, `ui:media -- pin`, `web:options`, `schema`, `npm test` without a filter, or `build:web`: they write or judge files all templates share, and belong to the integration step. If something shared (the kit, a script, `fonts.json`) is wrong for your page, report it; do not edit it.

A template of `TEMPLATE_IDS` enters the CLI's catalog as soon as its folder has a `manifest.json` (the first `ui:sync`).

## Steps

```bash
cd cli
LAB=../../hero-lab                      # from the worktree; read-only

# 1. Media: only what the page loads (not encode.sh, fonts, .png sources)
mkdir -p ../web/public/templates-media/<id>
cp -R $LAB/<id>/assets/film $LAB/<id>/assets/film-m $LAB/<id>/assets/*.webp ../web/public/templates-media/<id>/

# 2. The core's first draft: CSS scoped, markup in render(), script in run()
npm run ui:scaffold -- <id> --from $LAB/<id>
#    … then finish it by hand (below), and write template.json and design.md

# 3. Generate and check everything in your folder
npm run ui:sync -- <id>

# 4. The finished page's screenshots, once, when hero-lab/<id> is final
npm run ui:hero -- baseline <id> --from $LAB/<id>

# 5. Fast loops
npm run ui:page -- <id>                              # a good guest on a page? about 20 s
npm run ui:hero -- verify <id> --targets vite-ts     # one target, about 90 s
npm run ui:preview -- <id>                           # look at it: the CLI gallery with your template

# 6. Done when this passes: all nine targets, about 10 minutes
npm run ui:hero -- verify <id>
npx vitest run tests/ui/heroCore.test.ts tests/ui/design.test.ts tests/ui/composition.test.ts tests/ui/templatePage.test.ts -t <id>
```

`verify` takes `--workspace DIR` to build once and repeat the checks: a target is built again only when something it is generated from changed (the core, a wrapper, the kit, the media lock). It prints where the screenshots and red-on-grey diff pictures are. Run one heavy build at a time.

## Finish the core

`ui:scaffold` already did the mechanical part. Go through this list; Omni shows each item.

1. **Imports and types.** Give `run()`'s functions types. The strictest compiler is Angular's: `dataset["n"]`, not `dataset.n`. Event listeners that read event fields need the event type: `stage.on<PointerEvent>(…)`.
2. **`root`, never the document.** `document.getElementById`, `document.body`, `document.documentElement` and page-wide `querySelector` become `$`, `$$` and `root` (`ui:sync` refuses the rest). `document.createElement` and `document.fonts` are fine.
3. **The stage for everything that outlives a call:** `stage.on`, `stage.frame` / `cancelFrame`, `stage.later`, `stage.idle`, `stage.loaded`, `stage.fontsReady`, `stage.picture` (instead of `new Image()` and `decode()`), `stage.json`, `stage.signal` (for your own `fetch`), `stage.cleanup` (observers, workers, `ImageBitmap`s, object URLs). After an `await`, stop if `stage.signal.aborted`. You never undo a class, a style or a text: `destroy` puts back a copy of the root taken before the page ran.
4. **State classes** (`fx`, `pin`, `past`, and any other the page put on `<html>` or `<body>`: jovi's `js`, void's `arrive`) live on the root (`&.fx .title`). The stage sets `fx`; delete the page's own line that does. Nothing sets `js` for you: use plain rules, or `&.fx`.
5. **Measure from the root.** `pageY(el)` is `stage.pageTop(el)`. The top of the page is `stage.pageTop(root)`, not `0`; "scrolled at all" is `root.getBoundingClientRect().top < 0`, not `scrollY > 0`; the end is the footer, not `scrollHeight`.
6. **Fixed parts leave with the page.** Toggle `away` on the root when it is entirely off screen, and hide the navbar and overlays under `&.away`.
7. **Links.** Look sections up in a table of stops and ignore any other `href`, read when pressed (the main button's link is a prop). Use `stage.visit(id)` instead of `history.pushState`.
8. **Static markup.** What the script used to build once (Omni's dots) moves into `render()`, so the server sends it. `render()` must be pure: no `window`, no random, same output every time.
9. **Stills, then sharp.** `srcset` cannot be used: without the downloaded media it picks a file that is not there. Write the small still, and let the stage swap it: `<img src="…/eye-800.webp" data-width="800" data-sharp="…/eye.webp">`, then call `stage.sharpen()` once. CSS backgrounds follow the same idea: the rule uses an essential file, and the core sets the sharp one after `stage.picture()` resolves.
10. **Film.** A film that cannot be loaded, or `stage.saveData`, leaves the page complete: the first and last stills, all sections, all text. Never wait for it.
11. **Props:** `brand`, `cta`, `href`, `media`, `onAction`, each with a comment (it becomes the table in DESIGN.md) and, except the callback, a default in `DEFAULTS`. Add one only if a site owner would ask for it; eight at most; strings, numbers and booleans only. Live text a prop controls is `<span data-slot="brand">`, written by `stage.setText`. Escape every prop in `render()` with `escapeHtml`. `onAction` gets the chosen plan where there is one, and `stage.emit("action", plan)` fires `<id>:action` for Astro pages.
12. **`mount`** calls `openStage`, `apply()`, then, only if `stage.alive`, `run()`. In a test DOM nothing runs and the markup is the page.
13. **Class names of your own.** A project's Tailwind reads the core as source, so a class that is also a utility (`grid`, `ring`, `container`, `fixed`, `table`, `blur`, `hidden`) gets that utility's styles in every project. `ui:sync` refuses it; rename it with its CSS (Omni's `.grid` became `.bento`).
14. **A canvas is not a picture until something is drawn on it.** An opaque one is black. Show it only once its first frame is painted (duck's `filmed` class), or without the film it hides the still.
15. Delete every `TODO` and any code of the page the port does not use.

### The CSS

- One block, `[data-template="<id>"] { … }`, nested. Before it only `@font-face` (from the shared store), `@keyframes <id>-…` and `@property --<id>-…`; those names are global. `ui:sync` refuses anything else at the top level, and any `html`, `body` or `:root`.
- In each `@font-face` pair, `latin-ext` comes first and `latin` last, as `ui:scaffold` writes them. Both ranges hold the space and the last rule wins; the other order takes every space from the wrong file, with an extra download and broken kerning. `ui:sync` checks it.
- `resetCss(id)` comes first. It takes the site's inherited text styles and Tailwind's preflight off the template, so the page's CSS works as it did alone.
- What it cannot undo: preflight's `height: auto` on images. An `<img>` sized only by its `width` and `height` attributes needs a CSS height.
- Values stay as they are. Do not tidy sizes, colours or timings while porting.

### template.json and design.md

Copy Omni's and change every value. `component` is the PascalCase name of the wrappers. `essentials` lists the pictures that make the page complete without its film: the first and last still at 1x, SVGs, small textures; **400 KB in all**. Make a smaller copy of a picture that does not fit (Omni's `ball-480.webp`) and name the big one in `data-sharp`. `design` holds the tokens for the rest of the site, taken from the page; every colour pair must reach 4.5:1 (`design.test.ts`). `fonts.families` names what the page uses, all of it in the shared store (`cli/templates/ui.catalog/fonts/`): Omni's are Afacad and Figtree. A family that is missing: add it to `cli/scripts/ui/fonts.json` with its Fontsource package, exact version and `templates`, and run `node scripts/ui/fetch-fonts.mjs` (integration does this).

A page set in the visitor's own typeface self-hosts nothing: `"families": []`, no `@font-face`, and roles with only a `fallback`. Sphere is the one that does (Neue Haas Grotesk, else Helvetica); `design.test.ts` lists it by name in `SYSTEM_FONTS`, so a forgotten font still fails.

`design.md` starts with `# <Name> · <what it is for>`, then one paragraph (the Overview), then how the page is built. Write about the page, never about where the design came from.

## Budgets

`ui:sync` checks them: essentials 400 KB, desktop film (`film/`) 7 MB, phone film (`film-m/`) 2 MB, a desktop visit 10 MB without `film-hd/`. A file the core never mentions fails too. If a film is over (sphere's 19 MB is), thin its frames or lower its quality in the media folder; do not raise a budget. `ui:hero` allows 1% of pixels to differ at each of the ten captures, LCP 4 s, CLS 0.1, and no serious accessibility violation.

## How the comparison works

`baseline` opens the finished page and finds five stops: `hero-start` (the top), `hero-end` (the last pixel of `.hero`'s track), and where the links to `#about`, `#features` and `#pricing` land. It scrolls down through them, waits at each until two screenshots in a row are identical, and stores them with the scroll positions in `baselines/` (1440×900 and 390×844). A port is scrolled to the same positions, so a section that is a different height fails. Animations that never end are held at their first frame, `Math.random` is seeded and the date stands still (timers and animation frames run), so a page that shows the time gives the same picture on every run. Stops are whole pixels, although a section may start at a fraction of one.

A capture is stored as the smallest WebP that is still the capture: lossy only when its own compression moves at most 0.02% of the pixels past the tolerance, else near-lossless, else lossless. The 1% is for the port, not for the file. A template's ten pictures are 0.7 to 3 MB; they are in the repository, not in the npm package.

Take the baseline from the finished page, never from the port. If hero-lab changes the page afterwards, take it again.

## What is shared, and why

`template-kit.ts` ([source](../cli/templates/ui.catalog/kit/ts/template-kit.ts)) is stored once and copied beside each core. It holds the lifecycle, the CSS reset, still-to-sharp pictures and escaping: the parts that are the same for every page, easy to get subtly wrong, and expensive to find when they are (a leaked listener, a StrictMode remount, a site's `body` style). It has no film, scroll or navigation code. Those look alike in the ten pages but are not: the films' manifests differ (names; frame, crop and width; two parts), duck keeps a moving window of decoded frames, void has an arrival and sharp paused frames. A shared engine would need a switch for each, and a change for one page could break nine. Each core keeps its page's own engine, close to the code that was approved.

The wrappers and pages are generated by [`wrappers.mjs`](../cli/scripts/ui/wrappers.mjs) from the core's `Props`: a prop reaches all five frameworks by being declared there.

## Pitfalls met so far

- **Fonts:** Fontsource 6 cuts its Latin files differently from 5; the versions in `fonts.json` are byte for byte the ones the finished pages use.
- **Lazy pictures never finish loading off screen.** Do not wait for `document.images`.
- **A picture's `decode()` keeps running after a remount.** `stage.picture` cancels it.
- **The first paint** must not show the still page and then start over (a layout jump, CLS). On a server-rendered page `EARLY_MOTION`, first inside the root, sets `fx` before the paint: leave it there. On a page drawn in the browser every wrapper mounts the core before the paint: React in a layout effect, Vue in `onMounted`, Angular in `ngAfterViewInit`. A template needs no trick of its own.
- **Flat text beside text:** a `data-slot` holds only text. Put the space between two slots outside both.
- **`a !== b < c`** and expression statements such as `t ? x() : y()` pass in the page and fail a project's lint. `ui:hero` runs lint and tests in every target.
- **A section that starts at a fraction of a pixel** (heights in svh or vw) can round a line of text to the next pixel on the port and not on the page: a thin red outline around whole lines in the diff, the same on every target. It is why j33's phone About reads 0.77% and futura's 0.43%, although nothing moved. Anything else that high is a fault.
- **Under a heavy load** (a film rendering beside it) a capture may be taken before the page settles. Repeat on the same `--workspace` before looking for a fault.

## Integration (after one port or several)

1. A new id: add it to `TEMPLATE_IDS` in `cli/src/ui/catalog.ts` and to the words that suggest it in `cli/src/cli/propose.ts`; put its fonts in the store.
2. `npm --workspace cli run ui:sync -- --all`, then `ui:previews` and `ui:gallery` (the gallery, the website's previews, fonts and `ui-templates.json`), then `npm run build:cli`, `npm run web:options` and `npm --workspace cli run schema`. Snapshots that list the templates change: read the difference before `vitest -u`.
3. Commit the media, then `npm --workspace cli run ui:media -- pin` writes that commit into every `media.lock.json` that names none, after checking that it holds exactly the locked files; a template whose media did not change keeps its address. Commit the locks. The commit must be reachable on GitHub: merge the pull request with a merge commit (squashing or rebasing loses it), or run `ui:media -- pin <commit>` with the new commit after the merge, which pins every template again. Until it is pushed, films are not downloaded and pages show their stills; `release:check-placeholders` fails while a lock has no address.
4. Set the budgets in `package.test.ts` to the measured size with a little headroom, update the counts in the docs and the changelog, and run everything in `CLAUDE.md`, `ui:hero -- verify` for each template, and the previews by eye (gallery and website, both frames, with and without media).
