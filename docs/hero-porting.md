# Porting a hero to every framework

Each landing-page hero started as one React component. A ported hero is one framework-free TypeScript **core** plus thin **wrappers**, and ships for Next.js, Vite, Vue, Astro and Angular, in TypeScript and JavaScript (Angular is TypeScript only): nine targets. All 18 heroes are ported (results below). **Hana** (`cli/templates/ui.hana/`) was the pilot and is the worked example; copy it when a new hero is added.

**The look must not change.** Same CSS (byte for byte: `ui:verify` fails when the core's `const css` (or `CSS`) literal differs from the brief's), same pictures, same props and defaults, same timing. The headline and copy are in the server HTML on Next.js and Astro.

## The rule

A porter edits **only `cli/templates/ui.<hero>/`**. Everything shared (scripts, tests, the CLI, the package budget, the baselines) is already in place and reads the hero's folder as data. Two generated files outside the folder change when your hero gains frameworks, and you regenerate them, never edit them: `web/lib/cli-options.json` (`npm run web:options`) and `cli/schema/praxis.config.schema.json` (`npm --workspace cli run schema`). Your hero's lines in each are its own block, so ports merge cleanly; on a conflict, regenerate.

## The layout

```text
cli/templates/ui.<hero>/
  template.json         + "frameworks": ["next", "vite", "vue", "astro", "angular"]
  manifest.json         written by build-design.mjs from template.json (do not edit)
  brief.txt             unchanged: the original React design, the design reference
  files/shared/         unchanged (DESIGN.md is regenerated)
  files/core-ts/<hero>-core.ts     the hero: markup, CSS, scene, events, cleanup
  files/core-js/<hero>-core.js     transpiled (ui:transpile)
  files/next-ts/   app/page.tsx, components/<Component>.tsx          React wrapper
  files/vite-ts/   src/App.tsx, src/components/<Component>.tsx       same wrapper
  files/vue-ts/    src/App.vue, src/components/<Component>.vue
  files/astro-ts/  src/pages/index.astro, src/components/<Component>.astro
  files/angular-ts/ src/app/app.ts, src/app/app.html, src/app/components/<kebab>.ts
  files/{next,vite,vue,astro}-js/  transpiled from their -ts twin (ui:transpile)
  files/*/…/theme.css   written by build-design.mjs (do not edit)
```

The manifest copies the core next to the wrapper (`components/` on Next.js, `src/components/` on Vite, Vue and Astro, `src/app/components/` on Angular). `cli/scripts/ui/hero-targets.mjs` holds these paths.

## The core contract (`<hero>-core.ts`)

```ts
export type Props = { /* exactly the React component's props */ };
export type Hero = { update(props: Props): void; destroy(): void };
export const DEFAULTS = { /* the React defaults, sound: false */ };
export function render(props?: Props): string;            // the markup, as HTML; pure, runs on the server
export function mount(host: HTMLElement, props?: Props): Hero;
```

- `render` returns the component's JSX as an HTML string, the `<style>{css}</style>` included, with text and attributes escaped. Match React's output: `aria-hidden="true"`, `stroke-width` for `strokeWidth`, the same element order.
- `mount` hydrates the markup already in `host` (written by the server or a wrapper) or, when `host` is empty, writes it first. It then runs what the component's effects ran: the canvas or WebGL scene, the animation loop, observers, listeners, reduced motion and sound.
- React state that only toggled classes or attributes (`live`, `booked`) becomes direct `classList` and `setAttribute` calls. Refs read by the loop become plain variables or a live `settings` object.
- `update` applies new props: texts at once, numbers on the next frame, pictures by restarting the scene. `destroy` undoes everything, including the classes it added, so a React StrictMode remount works; it empties `host` only if `mount` filled it.
- Callback props (`onBook`) are called and also fire a bubbling DOM event `<hero>:<name>` (`hana:book`) for Astro pages.
- Element React re-created through `key` (a rolling number, a ping ring) is replaced with a new element, so its CSS animation replays exactly as before.
- Keep the module free of side effects at load: no `window` or `document` outside functions.

## The wrappers

Copy Hana's and change the names and the props list. They are mechanical:

- **React** (`next-ts`, `vite-ts`, the same file): `"use client"`, render `<div ref dangerouslySetInnerHTML={{ __html: html }} />` with `html` from `useState(() => render(props))` (written once), `mount` in a mount-only effect, `update(props)` in an effect without dependencies.
- **Vue**: `v-html` with the markup computed once in `setup`, `mount` in `onMounted`, `watch` the props, `destroy` in `onBeforeUnmount`; callbacks become emits.
- **Astro**: frontmatter renders `<div data-praxis-hero="<hero>" data-props={JSON.stringify(props)} set:html={render(props)} />`; a `<script>` imports `mount` and mounts every such element. No React on the page.
- **Angular**: a standalone component with `template: ""` and `:host { display: block; }`, `@Input()` per prop, `@Output()` per callback (an output may not share an input's name: `onCta` beside a `cta` label input becomes `ctaPress`, as on most heroes; Furrow, Quanta and Vesper use `ctaClick`, Slate `action`, and Commons' search `searchSend`), `mount` in `ngAfterViewInit`, `update` in `ngOnChanges`, `destroy` in `ngOnDestroy`.
- Pages: Vue `App.vue` and Next/Vite pages render only the hero; Astro's `index.astro` and Angular's `app.html` wrap it in `<main>` (the starters' tests look for it).

## The commands (all take the hero's name)

```bash
cd cli
# 1. after editing template.json and the -ts files:
node scripts/ui/transpile-hero.mjs <hero>          # writes core-js and every -js target
node scripts/ui/build-design.mjs                   # manifest.json, theme.css, DESIGN.md
node scripts/ui/verify-generated.mjs               # JS current, CSS identical to the brief
npx vitest run tests/ui/heroCore.test.ts tests/generator/uiMatrix.test.ts tests/ui/design.test.ts tests/ui/composition.test.ts tests/config
# 2. build all nine targets:
npm run ui:matrix -- --hero <hero> --target all --install --build
# 3. build, visual diff against the React baseline, and browser checks, in one run:
npm run ui:hero -- verify <hero> --keep              # or: diff <hero> / check <hero>
#    re-run without rebuilding:  npm run ui:hero -- verify <hero> --workspace <printed dir>
#    one target:                 npm run ui:hero -- diff <hero> --targets vue-ts
# 4. regenerate the generated files that list each hero's frameworks:
cd .. && npm run build:cli && npm run web:options && npm run web:options:check
npm --workspace cli run schema                     # the JSON Schema has one block per hero
```

`ui:hero` prints a table and writes `report.json`, each target's screenshots and red-on-grey diff pictures to `<tmp>/praxis-hero-<hero>/` (`--report DIR` to choose). It exits non-zero on any problem.

## The visual diff

Baselines are the original React hero built for `next-ts`, captured at a **frozen frame**: the clock is paused while the page loads and the hero mounts, `Math.random` is seeded, the clock then runs 2.4 s (requestAnimationFrame every 16 ms) and every CSS animation and transition is paused at 2.4 s. Sizes 1440×900 and 390×844. They are in `cli/tests/ui/hero-baselines/<hero>/` (WebP, outside the npm package); `npm run ui:hero -- baseline <hero>` (or `--all`) regenerates them from the current React component, so **never regenerate a baseline after porting**.

A pixel differs when a channel is off by more than 40/255; a target passes when at most **1%** of pixels differ. Re-capturing one build is identical for 33 of the 36 baselines (slate desktop 0.12%, solene phone 0.01%, commons phone 1.3%); Hana's nine targets are 0.00%.

## Port results

All 18 heroes ship for all nine targets. Each cell is the share of pixels that differ from the React baseline, desktop / phone, in percent (budget 1%), from `ui:hero verify` on the integration branch. Every target also builds (`astro check`, `vue-tsc` and the Angular compiler included), logs no console error or failed request, has no serious or critical axe violation, stays inside LCP 4 s and CLS 0.1 (worst: Furrow's desktop LCP about 3.0 s, Sayso's phone CLS 0.07), and on Next.js and Astro carries the headline in the server HTML.

| Hero | next-ts | next-js | vite-ts | vite-js | vue-ts | vue-js | astro-ts | astro-js | angular-ts |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| alpina | 0.01 / 0.01 | 0.01 / 0.01 | 0.01 / 0.01 | 0.01 / 0.01 | 0.01 / 0.01 | 0.01 / 0.01 | 0.01 / 0.01 | 0.01 / 0.01 | 0.01 / 0.01 |
| apogee | 0.00 / 0.01 | 0.00 / 0.01 | 0.00 / 0.01 | 0.00 / 0.01 | 0.00 / 0.01 | 0.00 / 0.01 | 0.00 / 0.01 | 0.00 / 0.01 | 0.00 / 0.01 |
| commons | 0.84 / 0.59 | 0.84 / 0.59 | 0.84 / 0.59 | 0.84 / 0.59 | 0.84 / 0.59 | 0.84 / 0.59 | 0.84 / 0.59 | 0.84 / 0.59 | 0.84 / 0.59 |
| farsight | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 |
| furrow | 0.07 / 0.31 | 0.07 / 0.31 | 0.07 / 0.31 | 0.07 / 0.31 | 0.07 / 0.31 | 0.07 / 0.31 | 0.07 / 0.31 | 0.07 / 0.31 | 0.07 / 0.31 |
| hana | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 |
| juno | 0.14 / 0.33 | 0.14 / 0.33 | 0.14 / 0.33 | 0.14 / 0.33 | 0.14 / 0.33 | 0.14 / 0.33 | 0.14 / 0.33 | 0.14 / 0.33 | 0.14 / 0.33 |
| leo | 0.00 / 0.01 | 0.01 / 0.01 | 0.01 / 0.00 | 0.00 / 0.00 | 0.00 / 0.01 | 0.00 / 0.01 | 0.00 / 0.01 | 0.01 / 0.00 | 0.00 / 0.01 |
| limelight | 0.19 / 0.17 | 0.19 / 0.17 | 0.21 / 0.18 | 0.21 / 0.18 | 0.21 / 0.18 | 0.21 / 0.18 | 0.21 / 0.18 | 0.21 / 0.18 | 0.21 / 0.18 |
| nocturne | 0.02 / 0.01 | 0.02 / 0.01 | 0.02 / 0.01 | 0.02 / 0.01 | 0.02 / 0.01 | 0.02 / 0.01 | 0.02 / 0.01 | 0.02 / 0.01 | 0.02 / 0.01 |
| ora | 0.17 / 0.45 | 0.17 / 0.45 | 0.17 / 0.45 | 0.17 / 0.45 | 0.17 / 0.45 | 0.17 / 0.45 | 0.17 / 0.45 | 0.17 / 0.45 | 0.17 / 0.45 |
| quanta | 0.14 / 0.29 | 0.16 / 0.29 | 0.16 / 0.27 | 0.16 / 0.27 | 0.14 / 0.27 | 0.16 / 0.29 | 0.14 / 0.29 | 0.16 / 0.29 | 0.16 / 0.27 |
| ritaglio | 0.10 / 0.31 | 0.10 / 0.31 | 0.10 / 0.31 | 0.10 / 0.31 | 0.10 / 0.31 | 0.10 / 0.31 | 0.10 / 0.31 | 0.10 / 0.31 | 0.10 / 0.31 |
| sayso | 0.01 / 0.02 | 0.01 / 0.02 | 0.01 / 0.02 | 0.01 / 0.02 | 0.01 / 0.02 | 0.01 / 0.02 | 0.01 / 0.02 | 0.01 / 0.02 | 0.01 / 0.02 |
| slate | 0.00 / 0.00 | 0.00 / 0.00 | 0.17 / 0.24 | 0.17 / 0.24 | 0.17 / 0.24 | 0.17 / 0.24 | 0.17 / 0.24 | 0.17 / 0.24 | 0.17 / 0.24 |
| solene | 0.00 / 0.00 | 0.00 / 0.01 | 0.00 / 0.01 | 0.00 / 0.07 | 0.00 / 0.01 | 0.00 / 0.01 | 0.00 / 0.01 | 0.00 / 0.01 | 0.00 / 0.00 |
| sora | 0.02 / 0.07 | 0.02 / 0.07 | 0.02 / 0.07 | 0.02 / 0.07 | 0.02 / 0.07 | 0.02 / 0.07 | 0.02 / 0.07 | 0.02 / 0.07 | 0.02 / 0.07 |
| vesper | 0.10 / 0.12 | 0.06 / 0.12 | 0.06 / 0.12 | 0.06 / 0.12 | 0.06 / 0.12 | 0.06 / 0.12 | 0.06 / 0.12 | 0.06 / 0.12 | 0.06 / 0.12 |

The remaining differences are WebP compression and anti-aliasing at glyph and rotated edges (re-encoding Furrow's own capture as the baselines were encoded gives exactly its 0.07% / 0.31%), and Commons' timing boundary (see Pitfalls). The core's `render()` output was compared with React's `renderToStaticMarkup` of the original component for several heroes; the only differences are React 19's automatic `<link rel="preload" as="image">` and attribute-name case.

## Pitfalls

- **Vue props must be runtime declarations** (`defineProps({ name: { type: String, default: undefined } })`), not `defineProps<T>()`: the JavaScript twin is the transpile, and a type-only declaration would leave no props.
- **The transpiler keeps every non-type import** in `.vue` and `.astro` files (their templates use imports the script does not). Write `import { mount, type Hero } from …`, so type-only names go.
- **Angular's strict TypeScript** (`noPropertyAccessFromIndexSignature`) applies to the core: `dataset["cdMute"]`, `U["uRes"]!`, not `dataset.cdMute` or `U.uRes`.
- **Test DOMs have no `matchMedia` or `requestAnimationFrame`**: the Angular starter test mounts the component in one. Treat their absence as reduced motion.
- **`<app-root>` and custom elements are inline**: Angular's wrapper needs `:host { display: block; }`.
- **Do not let a framework re-render the markup**: React writes `__html` once and Vue's `v-html` value never changes; text props reach the DOM through `update`.
- **The JavaScript output style is the TypeScript printer's** (four-space indent, blank lines dropped), like every JavaScript hero before; it depends on the locked TypeScript version. Never edit a `-js` file by hand: `ui:transpile --check` and `heroCore.test.ts` fail.
- **A frozen frame can sit on a timing boundary.** Commons' React original mounts at 0 or 1 ms of the frozen clock at random, and its scene at 2.4 s is exactly where a shuttlecock turns, so two captures of one build differed by 1.3% at 390×844. Its core advances the first frame by exactly 1/60 s, which makes the frame independent of the mount instant (desktop 0.84%, phone 0.59% against the baselines, which were taken on either side of that boundary).
- **Under heavy machine load** an IntersectionObserver can fire late, so fewer frames run before the capture (Quanta's particles moved, 1.56% once); re-run the target on the same build before suspecting the port.
- `add-template.mjs --sync` leaves a ported hero's files alone; the brief stays the design reference (DESIGN.md's props table is read from it), so the core's props must keep the brief's names and defaults.

## When you are done

`template.json` lists the frameworks, `ui:transpile --check`, `ui:verify`, the tests above, `ui:matrix` and `ui:hero verify` pass, `web:options:check` passes, and the commit touches only `cli/templates/ui.<hero>/`, `web/lib/cli-options.json` and `cli/schema/praxis.config.schema.json`.
