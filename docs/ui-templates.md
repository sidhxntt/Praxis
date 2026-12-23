# UI template architecture

Praxis contains 18 website heroes, and every one ships for every frontend: Next.js, Vite, Vue and Astro (JavaScript and TypeScript) and Angular (TypeScript), nine targets. Each started as a single React component and is now one framework-free TypeScript core with a thin wrapper per framework, so it looks the same everywhere; [Porting a hero](hero-porting.md) is the contract and the record of each port, and [Frontend architecture](standard-frontend-architecture.md#landing-page-heroes) shows where the files land in a generated project.

Which frameworks a hero ships for is data in its own folder: `"frameworks"` in `template.json`, which `build-design.mjs` turns into one overlay per target in `manifest.json`. The CLI reads the manifest (`uiStyleFrameworks` in `cli/src/ui/catalog.ts`): validation, `praxiflow add`, the builder, the gallery, the terminal selector and `praxiflow options` (each hero value lists its `frameworks`, which the website's questionnaire reads) offer a hero only where it ships. A framework no hero ships for gets the plain starter.

## Template modules

Every hero lives in `cli/templates/ui.<id>/`:

- `brief.txt` — the hero's brief: component, picture list and design notes;
- `template.json` — name, description, traits, theme, component name, the pictures to download, and `design`: the hero's tokens (colours, font roles, type scale, radii, spacing, motion) and its rules for the rest of the site;
- `manifest.json` — the overlays the composer applies, written by `build-design.mjs`;
- `files/shared/` — `DESIGN.md`, `NOTICE` (heroes with pictures) and `public/design/websites/<id>/` pictures;
- `files/<framework>-<language>/` — the page entry, the component and `theme.css` (`app/theme.css` for Next.js, `src/styles/theme.css` for Astro, `src/theme.css` otherwise);
- `files/core-ts/` and `files/core-js/` — a ported hero's core, copied beside its wrapper (see [Porting a hero](hero-porting.md)).

TypeScript projects get the component byte for byte. JavaScript projects get the same file with only its type annotations removed (for a ported hero, `ui:transpile` writes every JavaScript file from its TypeScript twin).

Self-hosted fonts are stored once per family in `cli/templates/ui.catalog/fonts/<family>/` (WOFF2 files and `LICENSE.txt`), because heroes share families: Inter Tight alone shipped nine identical copies before. Each hero's manifest has one overlay per family it uses, `{ "source": "../ui.catalog/fonts/<family>", "target": "public/fonts/<family>" }`, so a generated project still gets exactly its hero's fonts in `public/fonts/`.

## Authoring pipeline

```mermaid
flowchart LR
    Brief[brief.txt] --> Add[scripts/ui/add-template.mjs]
    Add --> Module[templates/ui.<id>]
    Module --> Images[scripts/ui/fetch-images.mjs]
    Images --> Preview[scripts/ui/render-previews.mjs]
    Preview --> Catalog[templates/ui.catalog]
    Catalog --> Gallery[scripts/ui/build-gallery.mjs]
    Gallery --> Web[scripts/ui/export-web.mjs]
    Module --> Compose[normal manifest composer]
```

Pictures are not stored in the briefs; `ui:images` downloads them from the URLs in `template.json`. Previews bundle each hero with Vite exactly as a generated project ships it and screenshot it in Chromium with reduced motion. The gallery server serves the font store at `/fonts/` (and `ui:web` copies it to `web/public/fonts/`), so neither the gallery nor the website's previews request a font from a third-party server; the preview CSP allows fonts from the gallery itself only.

## Design reference

Every frontend Praxis generates carries a design system an agent can build page two from:

- **`DESIGN.md`** in the open [DESIGN.md format](https://github.com/google-labs-code/design.md) (`version: alpha`): YAML front matter with `colors`, `typography`, `rounded`, `spacing`, `motion` and `components` tokens, then Overview, Colors, Typography, Layout, Shapes, Motion, Components, *Building the rest of the site*, *Customising the hero* (every prop, its type and default, read from the component), Do's and Don'ts and, for a hero, the hero's full brief under *Hero reference*.
- **`theme.css`**, imported by the global stylesheet: the same tokens as CSS variables (`--primary`, …) and a Tailwind v4 theme (`bg-primary`, `font-display`, `text-headline-lg`, `rounded-control`, `px-gutter`, `py-section`, `max-w-content`, `ease-entrance`, `animate-entrance`), plus one `type-<level>` utility per typography level. The starter Button and pages use these classes, so they take on a hero's look when one is selected.
- **Self-hosted fonts.** Heroes declare their families with `@font-face` from `/fonts/` (latin and latin-ext WOFF2 from the pinned Fontsource packages in `cli/scripts/ui/fonts.json`, SIL Open Font License, each with its `LICENSE.txt`). Nothing loads from `fonts.googleapis.com`.
- **Sound is off by default** in every hero; the `sound` prop turns it on.

Starter projects (no hero, and always for Vue, Astro and Angular) get the same two files from `styling.tailwind-shadcn`: a neutral palette, the system UI typeface, a 4px spacing grid, radii and motion, from `cli/scripts/ui/starter-design.json`. The theme file lives at `app/theme.css` (Next.js), `src/theme.css` (Vite, Vue, Angular) or `src/styles/theme.css` (Astro).

`node cli/scripts/ui/build-design.mjs` writes every `DESIGN.md`, `theme.css`, hero `NOTICE` and hero `manifest.json`; `node cli/scripts/ui/fetch-fonts.mjs` downloads the pinned font packages from npm and copies the font files and licences into the font store. `ui:verify` fails when any of them is stale or missing, when the store holds a family or file no hero uses, when a hero carries its own copy of a font, when a hero loads a font from a CDN, or when its `sound` default is not `false`.

## Picture licensing

The heroes' pictures come from www.tobiadonadon.com. Their licence for redistribution in the MIT-licensed package, and for use by generated projects, is **not confirmed**; the owner's check is pending. The repository and the npm package carry a `NOTICE` saying so, and every generated project that includes hero pictures receives a `NOTICE` that credits the source and flags the unconfirmed licence.

## Runtime selection

After framework selection, a project whose framework at least one hero ships for is asked whether to use a landing-page template (the gallery and the terminal list show only the heroes that ship for it):

- **Starter:** only framework and `styling.tailwind-shadcn` modules are composed.
- **Template:** the local gallery or terminal selector returns a style ID; `ui.<id>` is added after styling.

The style manifest first copies `files/shared` (with `replace: true`, so the hero's `DESIGN.md` replaces the starter's), then uses a framework/language-selected overlay with `replace: true` to replace the starter page.

## Gallery boundary

The gallery is offline and bundled:

1. a local HTTP server binds to a random `127.0.0.1` port;
2. only known gallery/catalog/preview resources are served;
3. the browser can filter, open live previews, and submit one style;
4. the waiting CLI receives and validates the selection;
5. headless/declined/failed browser flows use the terminal selector.

The gallery does not download templates or upload user data.

## Generated design provenance

Template mode copies the hero's `DESIGN.md` (replacing the starter's) to:

- `DESIGN.md` in frontend-only projects;
- `frontend/DESIGN.md` in fullstack projects.

Starter mode ships the starter's `DESIGN.md` in the same place.

## Safe modification workflow

Do not edit the generated catalog or gallery by hand. Add or replace a hero from its brief, then refresh pictures, previews and the gallery:

```bash
npm --workspace cli run ui:add -- path/to/brief.txt --id <id>
# add the hero's tokens to template.json ("design"), then:
npm --workspace cli run ui:images
node cli/scripts/ui/fetch-fonts.mjs
node cli/scripts/ui/build-design.mjs
npm --workspace cli run ui:previews
npm --workspace cli run ui:gallery
npm --workspace cli run ui:verify
npm --workspace cli run ui:matrix -- --target vite-ts --install --build
```

`ui:gallery` also exports the live previews, screenshots, pictures and `web/lib/ui-templates.json` to the website. See [Testing](testing.md).

## Authoritative sources

- Catalog types and IDs: [`cli/src/ui/catalog.ts`](../cli/src/ui/catalog.ts)
- Selection: [`cli/src/ui/resolveUi.ts`](../cli/src/ui/resolveUi.ts)
- Gallery server: [`cli/src/ui/gallery.ts`](../cli/src/ui/gallery.ts)
- Authoring pipeline: [`cli/scripts/ui/`](../cli/scripts/ui/)
- Design tokens and DESIGN.md generator: [`cli/scripts/ui/design.mjs`](../cli/scripts/ui/design.mjs)
- Generated catalog: [`cli/templates/ui.catalog/`](../cli/templates/ui.catalog/)
