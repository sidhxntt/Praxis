# Manifest composition system

Every composable module lives at `cli/templates/<module-id>/manifest.json`. The manifest is data, not executable code.

## Schema

```ts
interface TemplateManifest {
  id: string;
  overlays?: OverlayDefinition[];
  packages?: PackageContribution[];
  env?: EnvironmentContribution[];
  patches?: PatchDefinition[];
  rewrites?: RewriteDefinition[];
  template?: { name: string; description: string; traits: string[]; theme: "light" | "dark" | "mixed" };
  status?: "staged";
}
```

`template` describes a landing-page template (below); a `status: "staged"` module ships but is not selected yet.

See [`cli/src/composer/manifest.ts`](../cli/src/composer/manifest.ts) for the authoritative types and [`cli/src/composer/compose.ts`](../cli/src/composer/compose.ts) for semantics.

## Selectors

A contribution may constrain any of:

| Selector | Values |
| --- | --- |
| `language` | `typescript`, `javascript` (the language of the side the entry writes to; Express is always TypeScript; never matches Django or Gin) |
| `framework` | `next`, `vite`, `vue`, `astro`, `angular` |
| `architecture` | `server`, `serverless` |
| `stack` | `express`, `django`, `gin` |
| `platform` | `convex`, `supabase` |
| `capability` | One canonical capability the backend resolves |
| `cloud` | `aws`, `azure`, `gcp` |
| `packageManager` | `npm`, `pnpm`, `yarn`, `bun` (never matches a Django or Gin backend on its own) |
| `projectType` | `frontend`, `backend`, `fullstack`, `pro-backend`: the 1.x project type, still read by templates that serve 1.x-shaped selections (`pro-backend` is Django or Gin on its own) |
| `cache`, `database` | 1.x Express selectors: `cache` is `redis` when Express resolves redis-cache; `database` is always `postgres` in 2.0 |
| `proStack` | `python-django`, `go-gin`: deprecated alias of `stack` |

Selectors use AND semantics: every specified field must match. An omitted selector is unconstrained. A `capability` selector matches resolved capabilities, not only the user's requested list. `stack`, `platform`, `cache` and `database` compare against the backend selection, so none of them matches a frontend-only project.

## Output scopes

| Scope | Frontend project | Backend project | Server full-stack project | Serverless full-stack project |
| --- | --- | --- | --- | --- |
| `root` | output root | output root | output root | output root |
| `frontend` | output root | unselected | `frontend/` | `frontend/` |
| `backend` | unselected | output root | `backend/` | `backend/` (no serverless module uses it: the platform folder sits at the root) |

Scope keeps the same module portable between standalone and fullstack layouts. An unselected scope behaves like a selector that does not match: overlays, patches, package and environment contributions with that scope are skipped, so a backend-scoped overlay never writes into a frontend-only project. A scope other than `root`, `frontend` or `backend` fails when the manifest is loaded.

## Overlays

An overlay copies a directory or a single file (`source`, relative to the module) into its resolved output scope, or into `target`, a subfolder of that scope. `source` may name a folder elsewhere in the templates tree so that files several modules ship are stored once: each landing-page template copies its font families from `../ui.catalog/fonts/<family>` with `target: "public/fonts/<family>"`. Paths are confined; a `source` outside the templates root, a `target` outside the output scope and absolute paths are rejected. By default, copying over an existing file is an error. `replace: true` makes replacement explicit—used by UI styles to replace a framework starter page.

Tokens such as `{{projectName}}` are replaced in text file contents and in file and directory names during copy.

Text and binary are told apart by content, not by extension: a file is text when it is valid UTF-8 and has no NUL byte in its first 8,000 bytes. Every other file (pictures, fonts, PDFs, `.glb`, `.wasm`) is copied byte for byte with no token replacement.

The executable bit is preserved: a template file committed as executable (for example Django's `manage.py`) arrives with mode `755`; other files arrive as `644`.

### Template modules: frameworks as data

Which frameworks a landing-page template (`ui.<id>`) ships for is data in its own folder, never a list in the CLI. `template.json` declares `"frameworks"` (absent means all five). `cli/scripts/ui/build-design.mjs` turns that list into the template's `manifest.json`: for each target it ships (`cli/scripts/ui/hero-targets.mjs`), one overlay of `files/<framework>-<language>/` with `framework` and `language` selectors and `replace: true` (the template's page replaces the starter's), and one overlay of `files/core-ts/` or `files/core-js/` with `target` set to that framework's components folder (`components`, `src/components` or `src/app/components`), one of the shared kit, plus `files/shared/`, `media.lock.json`, the download script and the font overlays. A framework the template does not list gets no overlay. The manifest's `template` block holds the name, description, traits and theme the catalog shows.

The CLI reads the list back from the manifest's selectors (`uiStyleFrameworks` and `supportsUiTemplate` in `cli/src/ui/catalog.ts`), and every consumer asks that one function: the resolver and validation (a `ui.<id>` on a framework it does not ship for is refused with the frameworks it does), `praxiflow add ui.<id>`, the builder's design step, the gallery and the terminal selector, `praxiflow options` (each template value lists its `frameworks`, exported to `web/lib/cli-options.json` for the website's questionnaire) and the configuration JSON Schema (`cli/schema/praxis.config.schema.json`, one block per template, written by `npm --workspace cli run schema`). Porting a template to another framework is therefore an edit to its folder plus those two regenerated files.

### Dotfiles npm will not pack

`npm publish` never includes a file named `.gitignore`. Templates therefore store it as `gitignore` (and `.gitattributes` as `gitattributes`), and the composer restores the leading dot on copy. Never commit a `.gitignore` or `.npmrc` inside `cli/templates`; `package.test.ts` fails if one appears.

Every frontend, every backend, and the full-stack workspace root ship a `gitignore` covering `.env` (keeping `.env.example`), dependencies, build output and caches. The composer writes a root `.gitattributes` with `* text=auto eol=lf` when no module provides one.

## Package contributions

Contributions merge `dependencies`, `devDependencies`, and `scripts` into the `package.json` in their scope. Conflicting versions or script definitions are rejected rather than silently choosing one. This makes incompatible modules fail visibly.

- The same value from several modules is accepted.
- A different value is a conflict when the earlier one came from another module or from the template's own `package.json`.
- `scriptPrefixes` puts a command before a script another module writes: `{ "build": "node scripts/fetch-media.mjs" }` turns `next build` into `node scripts/fetch-media.mjs && next build`. It is written into the script because pre and post hooks do not run on every package manager. A script the `package.json` lacks is ignored, and `doctor` warns when the prefix is gone. The landing-page templates use it.
- A module may refine its own earlier contribution. This is how one manifest states a language-specific variant after its common defaults, for example the Vue TypeScript `build` script.
- A `package.json` in the scope that does not parse, or is not a JSON object, fails composition instead of being replaced.
- Every version a template writes is exact (`5.3.0`, never `^5.3.0`); `tests/generator/packageManagers.test.ts` fails on a range. The same Praxis version and the same `praxis.config.json` therefore always write the same dependency list, and the lockfile from the project's first install pins the transitive tree. The generated README says to commit it.
- In a fullstack workspace each member `package.json` starts with `name` and `version` (`0.1.0`); Yarn 1 skips a workspace without a version.
- Yarn means Yarn 1 (classic). Yarn 2 and later install with Plug'n'Play, write another lockfile format and replace `--frozen-lockfile` with `--immutable`, so the workspace, Dockerfiles and CI would not work with them. Generation reads `yarn --version` before writing anything and stops on 2 or later with a way forward (install Yarn 1, pick npm, pnpm or Bun, or pass `--no-install`); `--dry-run` reports the same as a warning.
- Generated CI, Docker images, `vercel.json` and `render.yaml` install with a frozen lockfile (`npm ci`, `pnpm install --frozen-lockfile`, `yarn install --frozen-lockfile`, `bun install --frozen-lockfile`); `netlify.toml` makes Netlify's own install frozen through `PNPM_FLAGS`, `YARN_FLAGS` and `BUN_FLAGS`, and for npm turns it into a no-op (`NPM_FLAGS = "--dry-run"`) and starts the build command with `npm ci` (see [Project shapes and deploy targets](project-shapes.md#deployment-modules)); Railway's Railpack does the same for pnpm, Yarn and Bun on its own, and `.railway/railway.ts` sets `RAILPACK_NODE_NPM_INSTALL: "npm ci"` for npm. Generation's own install writes the lockfile; a project made with `--no-install` gets one from its first install. CI checks that the lockfile is committed and fails with an annotation that names it and the command that writes it; the Docker builds stop with the same message. Yarn 1's `--frozen-lockfile` compares only the root `package.json` with `yarn.lock`, not a workspace's (a Yarn 1 defect), so every Node CI file has a step that runs only for Yarn, `yarn check --integrity` after the install, which fails when the lockfile the install resolved differs from the committed one; a full-stack Yarn image, which installs one workspace and so cannot use that check, stops before its install when a dependency of its workspace has no `name@range` entry in `yarn.lock` (`yarnWorkspaceLockCheck`, emitted with the `workspaceManifests` lines). The composer's `lockfile`, `installFrozen` and `install{Backend,Frontend}[Production]` tokens hold the per-package-manager file and commands, `backendRun` the prefix that runs a backend script (from the workspace root in a full-stack project), and `workspaceManifests{Backend,Frontend}` the `COPY` lines of a full-stack image.
- The install root's `package.json` pins the package manager: `packageManager` is an exact release (`pnpm@12.29.0`) and `engines.<manager>` accepts only its major (`12.x`). The release is the one `praxis.config.json` records in `packageManagerVersion`, else the installed tool's (`<manager> --version`, read before composing; with `--no-install` too), else `DEFAULT_PACKAGE_MANAGER_VERSIONS` in `cli/src/composer/packageManagers.ts`, the one place the defaults live. A version that cannot be the pin (a prerelease, Yarn 2 or later) falls back to the default. The release is recorded, so regenerating from the record pins the same one, and an answer flag that changes the package manager drops it. The Dockerfiles (`packageManagerSetup`: `npm install --global npm@<release>`, `npm install --global bun@<release>`, or `corepack enable` for pnpm and Yarn) and CI (`PACKAGE_MANAGER_VERSION`) use the same release.
- What enforces the pin at install time differs per manager. npm ignores `packageManager`; the generated `.npmrc` sets `engine-strict=true`, so npm refuses to install with another major (and refuses a dependency whose `engines` excludes the running Node.js). pnpm 10 and later switch to the pinned release themselves (checked with pnpm 10.34 and 12.29), and pnpm always enforces the root `engines.pnpm`. Yarn 1 always enforces the root `engines.yarn`; Corepack runs exactly the pinned release, while a global Yarn 1 of another 1.x release still installs, and a Yarn 2 or later run without Corepack reads neither field. Bun reads neither field, but it runs the root package's lifecycle scripts, so a Bun project's root `package.json` gets a `preinstall` script (`BUN_VERSION_GUARD`) that fails `bun install` with a message when the running Bun (from `npm_config_user_agent`) is another major than `engines.bun`; it reads both fields at run time, so it follows a raised pin, and lets every other package manager through. Bun runs that script after resolving and linking, so a plain `bun install` with another major may already have rewritten `bun.lock` (a frozen install cannot), and `bun install --filter` (the full-stack images and Render) does not run it; CI, the images and Render install the pinned Bun anyway. Writing it fails if the root `package.json` already has a `preinstall` script.

### Install policy: `overrides` and `allowBuilds`

Two more fields describe the install, not one package:

```json
{
  "scope": "backend",
  "overrides": { "@prisma/config>effect": "3.22.6" },
  "allowBuilds": { "prisma": true, "@clerk/shared": false }
}
```

- `overrides` forces an exact version onto a transitive dependency.
- `allowBuilds` says which dependencies may run install scripts (`true`) or must not (`false`).

The composer merges them from every selected contribution, whatever its scope, and writes them once at the install root (the workspace root of a fullstack project), where the chosen package manager reads them:

| Package manager | Overrides | Build scripts |
| --- | --- | --- |
| npm | `overrides` in `package.json` | `allowScripts` in `package.json` |
| pnpm | `overrides` in `pnpm-workspace.yaml` | `allowBuilds` in `pnpm-workspace.yaml` (pnpm 11+), plus `onlyBuiltDependencies` / `ignoredBuiltDependencies` for pnpm 10 |
| Yarn 1 | `resolutions` in `package.json` | nothing: Yarn 1 runs every script |
| Bun | `overrides` in `package.json` | `trustedDependencies` (the `true` entries) |

An override key is a plain package name (every copy of it) or a one-level `parent>child` selector (the child only as a dependency of that parent), which the composer spells for each package manager: npm's nested object (`{ "prisma": { "mysql2": "3.26.1" } }`), pnpm's `prisma>mysql2`, Yarn 1's `**/prisma/mysql2`, and for Bun, which reads top-level overrides only, the plain child name. `server.express` uses the scoped form (`@prisma/config>effect`, `prisma>mysql2`): a flat npm override of a package that a workspace package pins exactly installs the patched version, but `npm ls` then reports it invalid (`ELSPROBLEMS`) in a full-stack workspace. Two modules that disagree on one entry are a conflict, as are a range, a deeper selector such as `prisma>@prisma/config>effect`, two selectors Bun would read as one name with different versions, or a template that already writes one of these fields. pnpm 11 and later fail an install with `ERR_PNPM_IGNORED_BUILDS` for any dependency script `allowBuilds` does not cover, so a module that adds such a dependency must add its entry. The root README gets a "Dependencies" section that explains the pins, the lockfile and these fields for the chosen package manager.

## Environment contributions

Environment keys are accumulated per scope and written to `.env.example`; no real secret values are generated. Tokens in default values are replaced. Repeats of the same key and value are deduplicated (`PORT` and `PORT=` are the same line); two different defaults for one key fail composition. Generated applications copy this file to `.env` during setup.

## Patches

Patches apply exact string replacement to an existing text file:

```json
{
  "scope": "root",
  "file": "docker-compose.yml",
  "find": "  # @praxis:services",
  "replace": "  redis:\n    image: redis:8.8.6-alpine\n  # @praxis:services",
  "capability": "redis-cache"
}
```

Anchors are deliberately preserved in replacement text when later capabilities must patch the same location. A target must exist exactly once; missing or ambiguous targets fail composition. Patch ordering follows module and array order.

- The replacement is inserted literally: `$&`, `$$` and `$1` are not substitution patterns.
- Matching tolerates CRLF. If the target file has Windows line endings, the anchor and replacement are matched and inserted as LF and the file keeps CRLF.
- An empty `find` fills a placeholder file that is empty or contains only whitespace; against a file with content it is ambiguous and fails.

## Framework rewrites

A framework writes some files by itself on install, `dev` or `build`. A module (the frontend ones, and `server.express`, `serverless.convex` and `serverless.supabase`) declares them under `rewrites`, so `praxiflow doctor`, `diff` and `add` do not report the framework's work as drift and `add` keeps it:

```json
{ "scope": "frontend", "path": "next-env.d.ts", "language": "typescript", "rule": "owned", "writtenBy": "next dev and next build" }
```

`path` is relative to the scope, with the same selectors as overlays. `rule` says how much of the file the framework owns:

| Rule | Meaning |
| --- | --- |
| `owned` | The framework writes the whole file and may delete it. `path` may be a gitignore-style pattern: a folder (`.astro/`) or a glob (`*.tsbuildinfo`, `vite.config.*.timestamp-*.mjs`) |
| `next-tsconfig` | Next.js adds its `next` plugin and `.next` type folders to `tsconfig.json` and reformats it; any other change is the project's |
| `next-agents-blocks` | `next dev` keeps `<!-- BEGIN:nextjs-agent-* -->` blocks in `AGENTS.md`; the rest of the file is the project's |

A pattern in an unanchored form (`.astro/`) matches at any depth below the scope folder; `frontend/.astro/` in a full-stack project. Only `owned` may name a pattern; an unknown rule fails composition. The rules are implemented in [`cli/src/lifecycle/framework.ts`](../cli/src/lifecycle/framework.ts). What each framework declares, and how the lists were found, is under [Files a framework rewrites](extending-generated-projects.md#files-a-framework-rewrites).

## Module interaction example

```mermaid
flowchart LR
    Stack[server.django] --> Redis[pro.capability.redis-cache]
    Redis --> Jobs[pro.capability.background-jobs]
    Jobs --> Compose[infra.compose]
    Stack -. base and framework files .-> Output[(Generated backend)]
    Redis -. cache code/env .-> Output
    Jobs -. worker code .-> Output
    Compose -. services and wiring patches .-> Output
```

`background-jobs` implies `redis-cache`, so the Redis module appears before the jobs module. Stack-specific overlays provide Celery for Django and a Go worker implementation for Gin. `infra.compose` sees the effective capabilities and patches the appropriate services into its one Compose template, filling each stack's worker and scheduler commands from the parameter table (`cli/src/composer/infrastructure.ts`).

## Adding a module safely

1. Choose a stable, lowercase dotted ID and matching directory name.
2. Add minimal overlays with explicit selectors.
3. Prefer anchors owned by a base/stack module; preserve reusable anchors.
4. Declare package/env changes in the manifest rather than editing unrelated modules.
5. Add resolver selection or capability registration.
6. Test positive output, negative absence, conflicts, and package contents.
7. Update this Wiki when behavior or extension rules change.

