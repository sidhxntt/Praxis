# UI template architecture

Praxis offers landing-page templates: whole pages (hero, About, Features, Pricing, footer) driven by scroll, each with a film made of WebP frames. Every template ships for every frontend: Next.js, Vite, Vue and Astro (JavaScript and TypeScript) and Angular (TypeScript), nine targets. A template is one framework-free TypeScript core with a thin generated wrapper per framework, so it looks and moves the same everywhere; [Porting a template](hero-porting.md) is the contract, and [Frontend architecture](standard-frontend-architecture.md#landing-page-templates) shows where the files land in a generated project.

Ten templates ship: duck, futura, j33, jovi, omni, oqo, scan, sphere, turbo (shown as "Verde S") and void (`TEMPLATE_IDS` in `cli/src/ui/catalog.ts`). The catalog lists the ones whose folder has a `manifest.json`, and reads their name, description, traits, theme and frameworks from it, so nothing else repeats them. Validation, `praxiflow add`, the builder, the gallery, the terminal selector, `praxiflow options` and the website's questionnaire all read that catalog. A configuration that names an earlier style fails with the list of current ones.

A template is a landing page only: one page with sample text and artwork, not a whole site, and no backend behind its buttons or pricing. Replace the text, links and `onAction` handling with your own. A site with a template carries the same [SEO and AI-search basics](standard-frontend-architecture.md#seo-and-ai-search) as the starter. A project has at most one. Choose it at creation with `--ui <name>`, or add it later with `praxiflow add ui.<name>` to a frontend-only, Express full-stack or serverless full-stack project (not to a Django or Gin one).

## Template modules

Every template lives in `cli/templates/ui.<id>/`:

| Path | Written by | In the npm package |
| --- | --- | --- |
| `template.json` | hand: name, component, description, traits, theme, frameworks, essentials, `design` tokens | no |
| `design.md` | hand: how the page is built, for DESIGN.md | no |
| `files/core-ts/<id>-core.ts` | hand: markup, CSS, film, events | yes |
| `media.lock.json` | `ui:media` | yes |
| `manifest.json`, `files/shared/`, `files/<framework>-ts/`, every `theme.css` | `build-design.mjs` | yes |
| `files/core-js/`, `files/<framework>-js/` | `transpile-hero.mjs` | yes |
| `baselines/` | `ui:hero -- baseline` | no |

Three things are stored once in `cli/templates/ui.catalog/` and copied by each manifest: the fonts (`fonts/<family>/`), the kit every core imports (`kit/`, `template-kit.ts` and its JavaScript) and the project's download script (`media/scripts/fetch-media.mjs`).

## Media

A template's film and pictures are 5 to 30 MB, more than the whole package, so they are kept apart from the code:

- **One copy in the repository**, `web/public/templates-media/<id>/`, where the website serves it.
- **`media.lock.json`** lists every file with its size and SHA-256, and one `base` address on `raw.githubusercontent.com` that names a commit, so its meaning can never change. `ui:media -- pin` records the commit; until then `base` is `null` and `release:check-placeholders` blocks a release.
- The address works for anyone while the repository is public and the commit is on it: until a new pin is pushed, or if GitHub refuses a request, the page keeps its stills and the script can be run again. `PRAXIS_MEDIA_BASE` names a mirror for a site that should not depend on GitHub.
- **The essentials** (at most 400 KB: the stills the page needs to be complete) are in the package and in every generated project.

```mermaid
flowchart LR
    Repo[web/public/templates-media] -->|served as is| Site[website previews]
    Repo -->|ui:media lock| Lock[media.lock.json]
    Lock --> Gallery[CLI gallery]
    Lock --> Project[scripts/fetch-media.mjs in a project]
    Essentials[packaged stills] --> Gallery
    Essentials --> Project
    Gallery -->|on demand, verified| Cache[per-user cache]
```

**In a generated project** nothing is downloaded while generating, so the same configuration still gives identical bytes. `scripts/fetch-media.mjs` (Node built-ins only) downloads what is missing into `public/templates-media/<id>/`, eight files at a time, checks each SHA-256 before putting it in place, and can be repeated or interrupted safely. It runs after the CLI's install step, on `npm run media`, and first in the `dev` and `build` scripts themselves (`node scripts/fetch-media.mjs && next build`; also `start` on Angular), because pre and post hooks do not run on every package manager. A Docker image and a host's build therefore include the film. Without a network it prints one line and exits 0, and the page shows its stills. The downloaded files are git-ignored, the essentials are not. `praxiflow doctor` notes a film that is not there (`media-missing`, information), warns about a downloaded file that was changed (`media-changed`) or a script that no longer fetches, and reports a missing still like any generated file.

**The CLI's gallery** answers `/templates-media/<id>/<file>` from the packaged stills, then a per-user cache (`~/Library/Caches/praxis`, `$XDG_CACHE_HOME/praxis`, `%LOCALAPPDATA%\\praxis\\Cache`, or `PRAXIS_CACHE_DIR`), then the lock's address. It serves only files a lock names and never bytes that differ from it. The browser talks to `127.0.0.1` alone. Offline the preview runs on its stills and says so.

`PRAXIS_MEDIA_BASE` (a folder or URL that holds `<id>/<file>`) replaces the address in both, for mirrors, development and the tests, which never use the network.

**Reduced motion.** With `prefers-reduced-motion: reduce` a template asks for no film: nothing is pinned or driven by scroll, and the whole page is there at once on its stills. The same page is what a visitor sees without JavaScript, and `saveData` (a visitor who asked for less data) skips the film too.

## Previews

`ui:gallery` builds the gallery page (with the page of `praxiflow view` and their licence texts) and one live page per template: the real `vite-ts` component, scrolling with its film. The same page is shown in the gallery's preview dialog, at full size from there, and on the website (`/preview`, exported by the same command with the screenshots and fonts). `ui:previews` takes the screenshots with reduced motion. `ui:preview -- <id>` opens one template in the CLI's gallery without touching the shared files.

## Design reference

Every frontend Praxis generates carries a design system an agent can build page two from:

- **`DESIGN.md`** in the open [DESIGN.md format](https://github.com/google-labs-code/design.md) (`version: alpha`): YAML front matter with `colors`, `typography`, `rounded`, `spacing`, `motion` and `components` tokens, then Overview, Colors, Typography, Layout, Shapes, Motion, Components, *Building the rest of the site*, *Customising the landing page* (every prop, its type, default and comment, read from the core), Do's and Don'ts and, for a template, how its page is built under *Page reference* (its `design.md`).
- **`theme.css`**, imported by the global stylesheet: the same tokens as CSS variables (`--primary`, …) and a Tailwind v4 theme (`bg-primary`, `font-display`, `text-headline-lg`, `rounded-control`, `px-gutter`, `py-section`, `max-w-content`, `ease-entrance`, `animate-entrance`), plus one `type-<level>` utility per typography level. The starter Button and pages use these classes, so they take on a template's look when one is selected.
- **Self-hosted fonts.** Templates declare their families with `@font-face` from `/fonts/` (latin and latin-ext WOFF2 from the pinned Fontsource packages in `cli/scripts/ui/fonts.json`, SIL Open Font License, each with its `LICENSE.txt`). Nothing loads from `fonts.googleapis.com`.

Starter projects (no template) get the same two files from `styling.tailwind-shadcn`: a neutral palette, the system UI typeface, a 4px spacing grid, radii and motion, from `cli/scripts/ui/starter-design.json`. The theme file lives at `app/theme.css` (Next.js), `src/theme.css` (Vite, Vue, Angular) or `src/styles/theme.css` (Astro).

`node cli/scripts/ui/build-design.mjs` writes every `DESIGN.md`, `theme.css`, template `NOTICE`, `manifest.json`, page and wrapper; `node cli/scripts/ui/fetch-fonts.mjs` downloads the pinned font packages from npm and copies the font files and licences into the font store. `ui:verify` fails when any of them is stale or missing, when the store holds a family or file no template uses (`"templates"` in `fonts.json` names the ones still to be ported), or when a template carries its own copy of a font.

## Licence and terms

- **The landing-page templates** (their code and artwork) may be used and changed in your own website or a client's website. They may not be sold or shared as templates or kits, or added to another template library or generator. This holds wherever you got them.
- **The rest of a generated project** is yours: use it for anything, including commercial and client work. Nobody owes Praxis anything for it.
- **Fonts** keep their own licence (SIL Open Font License 1.1), stored beside each family.
- **Praxis itself** is source-available under the [PolyForm Shield License 1.0.0](https://polyformproject.org/licenses/shield/1.0.0): any use is allowed except providing a product that competes with Praxis. Versions up to and including 2.0.0 stay under the MIT License for anyone who has them.

The films and pictures were made for Praxis from design sources its owner licensed. A project generated with a template has a `NOTICE` that states these terms.

## Runtime selection

After framework selection, a project is asked whether to use a landing-page template (the gallery and the terminal list show only the ones that ship for its framework):

- **Starter:** only framework and `styling.tailwind-shadcn` modules are composed.
- **Template:** the local gallery or terminal selector returns a style ID; `ui.<id>` is added after styling.

The style manifest first copies `files/shared` (with `replace: true`, so the template's `DESIGN.md` replaces the starter's), then uses a framework/language-selected overlay with `replace: true` to replace the starter page.

`praxiflow templates` opens the same gallery outside the builder, and `choose_template` and `template_choice` do it over MCP ([CLI commands](cli-commands.md#praxiflow-templates)). An agent with a terminal uses it; a chat without one uses the website's preview links.

A project keeps the template it was given: `praxiflow add` adds one to a frontend that has none, and no command swaps it. To change it, an agent copies the new page from a project written by `praxiflow templates --out`: [Change the template of a project](https://praxissflow.netlify.app/docs/stacks/templates#change-the-template-of-a-project) lists the files for each framework. The first template stays in `praxis.config.json`, so its files must stay too, or `doctor` and `verify` report them missing.

## Gallery boundary

The gallery page is a Next.js export with shadcn/ui components (`cli/gallery-app`, which also holds the page of `praxiflow view`; both share `components/ui/` and the theme in `app/globals.css`). It is bundled; only the templates' films come from the network, on demand:

1. a local HTTP server binds to a random `127.0.0.1` port;
2. only known gallery, catalog and preview resources, and media files a lock names, are served;
3. the browser can filter, open live previews, and submit one style;
4. the waiting CLI receives and validates the selection;
5. headless/declined/failed browser flows use the terminal selector.

The gallery does not upload anything.

## Generated design provenance

Template mode copies the template's `DESIGN.md` (replacing the starter's) to:

- `DESIGN.md` in frontend-only projects;
- `frontend/DESIGN.md` in fullstack projects.

Starter mode ships the starter's `DESIGN.md` in the same place.

## Safe modification workflow

Do not edit generated files by hand. Change `template.json`, `design.md`, the core or the media, then:

```bash
npm --workspace cli run ui:sync -- <id>              # regenerate and check one template
npm --workspace cli run ui:page -- <id>              # mount, scroll and destroy it on a foreign page
npm --workspace cli run ui:hero -- verify <id>       # all nine targets against the finished page
npm --workspace cli run ui:previews                  # then the shared gallery and website files
npm --workspace cli run ui:gallery
```

A new template starts with `ui:scaffold` ([Porting a template](hero-porting.md)). See [Testing](testing.md).

## Authoritative sources

- Catalog types and IDs: [`cli/src/ui/catalog.ts`](../cli/src/ui/catalog.ts)
- Selection: [`cli/src/ui/resolveUi.ts`](../cli/src/ui/resolveUi.ts)
- Gallery server: [`cli/src/ui/gallery.ts`](../cli/src/ui/gallery.ts)
- Media for the gallery: [`cli/src/ui/media.ts`](../cli/src/ui/media.ts); for projects: [`fetch-media.mjs`](../cli/templates/ui.catalog/media/scripts/fetch-media.mjs)
- Authoring pipeline: [`cli/scripts/ui/`](../cli/scripts/ui/)
- Design tokens and DESIGN.md generator: [`cli/scripts/ui/design.mjs`](../cli/scripts/ui/design.mjs)
- Generated catalog: [`cli/templates/ui.catalog/`](../cli/templates/ui.catalog/)
