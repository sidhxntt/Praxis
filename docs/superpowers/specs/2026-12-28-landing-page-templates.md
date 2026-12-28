# Ten landing-page templates replace the eighteen heroes

Status: approved by the owner on 2026-12-28 ("remove the current construct templates and wire these 10 ones, and remember to show live preview of these templates as it was already happening for construct ones").

## What changes

- The 18 `ui.*` heroes that came from the Construct library are removed, with their pictures, briefs, fonts nobody else uses, baselines, previews, website exports and every mention.
- Ten new templates take their place: `sphere`, `omni`, `void`, `jovi`, `futura`, `scan`, `duck`, `oqo`, `j33`, `turbo` (shown as "Verde S").
- They ship for all five frontends (Next.js, Vite, Vue, Astro, Angular; nine targets), for frontend-only and full-stack projects, exactly as today.
- The live previews stay in all three places: the CLI gallery's preview dialog, its full-size link, and the website (`/preview` and the template carousel). A preview is the real template, running, scrollable, with its film.
- `foundation.design` (the design and agent kit) is not part of this change. It keeps its placeholder markers.

## What is different about them

The old heroes were one screen and about 0.5 MB. A new template is a whole landing page (hero, About, Features, Pricing, footer) driven by scroll, with a film made of WebP frames. One template's pictures are 4 to 35 MB; the npm package's budget is 19 MB. So the source, the media and the previews are handled separately.

## Decisions

1. **Core and wrappers stay.** `render(props)`, `mount(host, props)`, `update`, `destroy`, as in `docs/hero-porting.md`. The core holds the page's markup, CSS and engine. `render` still puts the full text in the server HTML.
2. **CSS is contained.** Every rule is scoped under the template's own root element (`[data-template="<id>"]`), including variables, resets and `:focus-visible`. Nothing styles `html` or `body` of the user's project. Page-level state (`fx`, `pin`, `past`) lives as classes on the root element, not on `<html>`. The template must not disturb a second page, and the starter's global CSS (Tailwind preflight included) must not disturb the template.
3. **The engine works inside a component.** It measures from its own root, not from the top of the document; it survives React StrictMode's double mount; `destroy` removes every listener, observer, animation frame, timer, pending load, inline style and class.
4. **Props** are few and useful: `media` (base path, default `/templates-media/<id>`), the main button's label and `href`, `onAction`, and the brand name where it is live text. Each has a default. No `sound` prop.
5. **Media is not in the npm package.** All of a template's media lives once in the repository at `web/public/templates-media/<id>/`, where the website serves it. `cli/templates/ui.<id>/media.lock.json` lists every file with its size and SHA-256, and one immutable base URL: `https://raw.githubusercontent.com/sidhxntt/Praxis/<commit>/web/public/templates-media/<id>/`. The commit is the one that added the media, so the URL can never change meaning.
6. **A small "essentials" set is in the package** (at most 400 KB per template: the first still at 1x, SVGs, tiny textures), at `files/shared/public/templates-media/<id>/`. With only these, the page is complete and usable: stills instead of the film.
7. **Generated projects stay deterministic and offline-safe.** Generation writes `media.lock.json` and `scripts/fetch-media.mjs` (Node built-ins only) and never touches the network, so the same config still gives identical bytes. The script downloads what is missing into `public/templates-media/<id>/`, checks each SHA-256, writes atomically, limits parallel requests and can be run again safely. It runs after the CLI's install step, and from the project's own `dev` and `build` scripts in a way that works with npm, pnpm, yarn and bun (pre/post hooks do not run everywhere). If the network is missing it says so in one line and exits 0: the page still works with stills. The downloaded files are git-ignored; the essentials are not. `doctor` knows both cases.
8. **The CLI gallery fetches media on demand.** `/templates-media/<id>/...` is answered from the package's essentials, then from a per-user cache, then from the lock's URL, verifying the SHA-256 before serving and caching. Only files named in a lock can be requested. The browser still talks only to 127.0.0.1 and the CSP stays `'self'`. Offline, the preview runs with stills and says so.
9. **For development and tests**, `PRAXIS_MEDIA_BASE` overrides the base (a folder or URL). Tests use `web/public/templates-media` and never the network.
10. **Source of truth.** `ui.<id>/template.json` (name, component, description, traits, theme, design tokens, frameworks) and `ui.<id>/design.md` (prose for DESIGN.md, replacing `brief.txt`; excluded from the package). The TypeScript core is the hand-maintained source. Everything that read a brief's component or picture list now reads the core and the lock.
11. **NOTICE** states what is true: the artwork was made for Praxis from design sources the owner licensed; fonts keep their own licences. The old "licence not confirmed" text and the old picture host disappear.
12. **Old style names** in a config fail with a clear message naming the ten new ones. Suggestions (`suggest.ts`, `propose.ts`) map to the new templates by meaning.
13. **Baselines** for the visual diff come from the finished pages in the owner's hero-lab, captured at fixed scroll stops (hero start, hero end, About, Features, Pricing) at 1440x900 and 390x844 with the film loaded and settled. Every target must match within the existing 1% budget.

## Media weight rules

Per template: desktop film at most 7 MB, phone film 2 MB, everything a visitor downloads on a normal visit at most 10 MB. Sharp paused frames (`film-hd/`) load one at a time, only when a visitor pauses. Files not referenced by the core are not copied.

## Order of work

1. Foundation and pilot (`omni`): media lock, fetch script, gallery serving, previews, design pipeline without briefs, catalog holding the ten ids, tests, docs. The 18 old heroes are removed here.
2. The other nine, one folder each: `cli/templates/ui.<id>/` and `web/public/templates-media/<id>/` only.
3. Integration: previews, gallery, website export, JSON schema, CLI options, budgets lowered, docs, changelog, full verification.

## Done when

- `npm ci && npm run build:cli && npm --workspace cli test && npm run docs:check && npm run web:options:check && npm run build:web` pass, `ui:verify` and `determinism.mjs` pass.
- All ten build on all nine targets, match their baselines, log no console error, and have no serious accessibility violation.
- The live preview of all ten scrolls through its whole page, film included, in the CLI gallery and on the website, on desktop and phone frames.
- A full-stack project with a template builds, and its Docker image includes the media.
- The npm tarball is smaller than today and its budget is lowered to match.
- No old hero id, picture, brief or notice text remains outside changelog history.
