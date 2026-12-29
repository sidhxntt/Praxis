# Frontend architecture

Frontend modules generate framework-native applications for Next.js, Vite/React, Vue, Astro, or Angular. Tailwind and shadcn/ui are always the styling system. The styling module ships a starter `DESIGN.md` and `theme.css` (design tokens as CSS variables and a Tailwind theme); a selected landing-page style adds native source and replaces both with the hero's own. See [UI templates](ui-templates.md#design-reference).

You need Node.js 24. A frontend-only project has no backend, database or sign-in; a capability cannot be added to it. `praxiflow add` offers it `deployment.vercel`, `deployment.netlify`, `deployment.docker` and the landing-page templates (`ui.<name>`) not already present. The feature generators (`add resource` and the rest), `explain` and `sync` need a backend; `doctor`, `diff`, `add`, `upgrade` and `verify` work. There is no router in the Vite and Vue starters. The pages are a starter: your screens, content, domain and hosting account are yours to provide.

## Ownership

```mermaid
flowchart TD
    Framework[frontend framework module] --> Runtime[framework entry, scripts, config]
    Styling[styling.tailwind-shadcn] --> Tokens[theme.css tokens, global styles and UI primitives]
    Styling --> StarterDesign[starter DESIGN.md]
    UI[optional ui style] --> Page[landing page source]
    UI --> Design[template DESIGN.md and theme.css]
```

Frontend-only outputs write at the repository root. Fullstack outputs write under `frontend/` through manifest scope mapping. Frontend modules do not own backend clients, databases, authentication servers, or caches.

## Runtime boundaries

- Next.js owns App Router layout/page boundaries.
- Vite owns the React client entry and build configuration.
- Vue owns its application mount and single-file components.
- Astro owns page/layout islands and build configuration.
- Angular is TypeScript-only and owns its application bootstrap/component tree.

Generated UI styles are source, not screenshots embedded at runtime. Preview images belong to the Praxis authoring/selection pipeline and are excluded from generated packages.

## Component tree and aliases

Next.js and Vite projects have exactly one shadcn/ui tree, and `components.json` aliases (`@/components`, `@/lib/utils`, `@/components/ui`) resolve through the `@/*` path in `tsconfig.json` or `jsconfig.json`, so `npx shadcn add <component>` writes files that build without edits.

| Framework | `@/*` resolves to | Primitive | Utility |
| --- | --- | --- | --- |
| Next.js | project root (`./*`) | `components/ui/button.*` | `lib/utils.*` |
| Vite/React | `./src/*` (also aliased in `vite.config.js`) | `src/components/ui/button.*` | `src/lib/utils.*` |

## Checks in every project

Every frontend ships the same safety net as the backend and full-stack outputs:

| Piece | Next.js | Vite/React | Vue | Astro | Angular |
| --- | --- | --- | --- | --- | --- |
| Smoke test (`npm test`) | Vitest renders `app/page` to HTML | Vitest renders `src/App` to HTML | Vitest server-renders `App.vue` | Vitest with the Astro container renders `src/pages/index.astro` | `ng test` (Vitest + jsdom) renders `App` |
| Lint (`npm run lint`) | `@next/eslint-plugin-next` (Core Web Vitals), `typescript-eslint`, `@eslint-react`, React Hooks, and eslint-config-next's import and jsx-a11y selection on `eslint-plugin-import-x` and `eslint-plugin-jsx-a11y-x`, on ESLint 10 (not `eslint-config-next`: its React, import and jsx-a11y plugins stop at ESLint 9) | `typescript-eslint`, `@eslint-react`, React Hooks, React Refresh, and the same import and jsx-a11y rules | `eslint-plugin-vue` | `eslint-plugin-astro` | `angular-eslint` |

React Compiler readiness rules from `eslint-plugin-react-hooks` report as warnings because the compiler is not enabled; `rules-of-hooks` and the render-loop checks stay errors. `@eslint-react` runs its recommended set without its naming-convention rules and without its copies of the hook rules React Hooks already runs; the shadcn/ui primitives under `components/ui` keep `forwardRef`. `no-useless-assignment` is a warning on both React frontends. The accessibility rules are eslint-config-next's six warnings (`alt-text`, `aria-props`, `aria-proptypes`, `aria-unsupported-elements`, `role-has-required-aria-props`, `role-supports-aria-props`), named `jsx-a11y-x/…`, and the import rule is `import-x/no-anonymous-default-export`. The Vite smoke test gives every key in `.env.example` a placeholder value, so it never needs real secrets.

`.github/workflows/ci.yml` installs, lints, tests and builds with the chosen package manager on Node 24, at the release `package.json` pins in `packageManager` (`PACKAGE_MANAGER_VERSION`: npm is installed at it, Corepack runs pnpm and Yarn at it, and `setup-bun` installs that Bun). Every action is pinned to a commit SHA. `.github/dependabot.yml` opens weekly update pull requests for npm dependencies and for the pinned actions. In a full-stack workspace both files sit at the repository root and the root `lint`, `test` and `build` scripts run each package in turn. CI installs with a frozen lockfile (`npm ci`, or `install --frozen-lockfile` for pnpm, Yarn 1 and Bun) and fails with an annotation when the lockfile is not committed, so commit the one your first install writes. For Yarn it then runs `yarn check --integrity`: Yarn 1's frozen install compares only the root `package.json` with `yarn.lock`, and the check also catches a workspace's dependency that `yarn.lock` does not pin. Its last step runs `praxiflow doctor` with the Praxis version recorded in `praxis.config.json`; until that version is on npm, the step prints a notice and passes. Dependabot uses the `bun` ecosystem for Bun projects, which reads the text `bun.lock` but cannot update an older binary `bun.lockb`.

Framework versions are pinned exactly. The [output audit workflow](../.github/workflows/flow-output.yml) generates every starter and runs `npm audit` on it, failing on any critical advisory, on every pull request and weekly.

## Production baseline

Every frontend gets the same small baseline, with or without a backend and with a landing-page template.

**Public settings are checked when the frontend builds.** `public-env.mjs`, beside the frontend's `package.json`, reads the keys `.env.example` lists. Each one is required, except the frontend's own `NEXT_PUBLIC_APP_URL`, `VITE_APP_URL` or `PUBLIC_APP_URL`, and a key ending in `_URL` must be an http(s) URL. A missing, blank or malformed value stops the build with one error that names every such key:

```text
The build needs a public setting that is missing or invalid:
  NEXT_PUBLIC_API_URL is not set
```

| Framework | Where the check runs | Which env it reads |
| --- | --- | --- |
| Next.js | `next.config.mjs`, in the `phase-production-build` phase only (a dynamic import, so the Docker runtime stage, which copies only `next.config.*`, still starts) | `process.env` after Next.js has loaded the `.env` files |
| Vite/React, Vue | `publicEnv()`, a Vite plugin with `apply: "build"`, first in `vite.config` | the env Vite loaded for the build's mode |
| Astro | the same plugin, in `astro.config.mjs` under `vite.plugins` | the env Vite loaded for the build |
| Angular | not checked: Angular builds read no environment variables. Its settings are TypeScript constants (`src/app/api.ts`, `src/app/convex.ts`, `src/environments/supabase.environment.ts`) that start with local values, and each client refuses a bad one at startup with its name | — |

Development servers and tests are not checked. Which keys a project needs depends on what sits beside the frontend: `NEXT_PUBLIC_API_URL` (or the `VITE_`/`PUBLIC_` form) for a server backend, `*_CONVEX_URL` for Convex, `*_SUPABASE_URL` and `*_SUPABASE_PUBLISHABLE_KEY` for Supabase, the Clerk publishable key with Clerk. A backend module that adds a key to the frontend's `.env.example` makes it required with no other change.

The generated CI builds with `node public-env.mjs example > .env.production.local` first ("Public settings for the check build"): each key gets its `.env.example` value, or a placeholder where that is blank. That build deploys nothing. Vercel, Netlify and Docker builds use the real values; Compose passes each key as a build argument and defaults it to its `.env.example` value when there is one (`NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL:-http://localhost:4000}`), so the local stack builds as generated.

**Security headers on every response**, the same six everywhere a config can send them: `Content-Security-Policy: base-uri 'self'; frame-ancestors 'none'; object-src 'none'`, `Cross-Origin-Opener-Policy: same-origin-allow-popups`, `Permissions-Policy: camera=(), geolocation=(), microphone=(), payment=(), usb=()`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`. The policy leaves scripts, styles, images and API calls alone, so the heroes and every backend keep working; tighten `script-src` and `connect-src` once the app's needs are known.

| Where | Next.js | Vite/React, Vue, Angular | Astro |
| --- | --- | --- | --- |
| Framework | `headers()` in `next.config.mjs` (also `poweredByHeader: false`); applies to `next start`, the Docker image, Vercel and Netlify | — | — |
| `vercel.json` | none (Vercel applies `next.config.mjs`) | `headers`, plus a rewrite of unknown paths to `index.html` | `headers` |
| `netlify.toml` | none (the OpenNext adapter applies `next.config.mjs`) | `[[headers]]` for `/*` | `[[headers]]` for `/*` |
| Docker image (nginx) | — | `add_header … always`, `server_tokens off`, unknown paths to `index.html` | the same headers; unknown paths get `404.html` with status 404 |

`Strict-Transport-Security` is left to whatever terminates TLS: Vercel and Netlify add it on HTTPS, and the Docker image sits behind a proxy or load balancer.

**An error page and a not-found page in the starter.**

| Framework | Error | Not found |
| --- | --- | --- |
| Next.js | `app/error.*` (the route error boundary, with `reset()`) and `app/global-error.*` (when the root layout fails) | `app/not-found.*` |
| Vite/React | `src/ErrorBoundary.*`, around the page in `src/main.*` | `src/NotFound.*` |
| Vue | `src/ErrorBoundary.vue` (`onErrorCaptured`), around the page in `src/main.*` | `src/NotFound.vue` |
| Astro | `src/pages/500.astro` | `src/pages/404.astro` (built to `dist/404.html`) |
| Angular | `src/app/error-handler.ts`, the app's `ErrorHandler`: it logs and replaces the page with a message | `src/app/not-found.ts` |

The single-page starters have no router: `src/main.*` renders the home page for `/` (and `/index.html`) and the not-found page for any other path, which the hosts and nginx send to `index.html`. Replace that check with the router's catch-all route when you add one. Templates replace only the page (`app/page.*`, `src/App.*`) and its theme, so the error and not-found pages, which use the shared design tokens, stay. Each framework's tests render both pages (`test/pages.test.*`, Angular `src/app/pages.spec.ts`).

## SEO and AI search

Every generated site ships a title, meta description, canonical URL, Open Graph and Twitter tags, `robots.txt`, `sitemap.xml`, `llms.txt` and schema.org JSON-LD. The text comes from `site.json` (`name`, `description`, `pages`), in `frontend/` of a full-stack project and at the root of a frontend-only one. The public address is one environment variable with a localhost default: `NEXT_PUBLIC_APP_URL` (Next.js), `VITE_APP_URL` (Vite React, Vue), `PUBLIC_APP_URL` (Astro, Angular).

| Framework | How it is made |
| --- | --- |
| Next.js | layout metadata and JSON-LD, `app/robots.js`, `app/sitemap.js`, `app/llms.txt/route.js` |
| Astro | `src/components/Seo.astro` and `src/pages/[file].js` |
| Vite React, Vue | `seo.mjs`, a Vite plugin |
| Angular | `seo.mjs`, run after `ng build`; `ng serve` does not show the output |

Vite, Vue and Angular render in the browser, so the tags, JSON-LD and a `<noscript>` summary are written into the served HTML. Status and other utility pages are not in the sitemap. No ranking or citation is promised.

`praxiflow feature seo` ([CLI commands](cli-commands.md#praxiflow-feature), unreleased) adds the same files to a frontend Praxis did not generate. It takes them, and the code it tells you to add to a layout or config, from these templates: when you change one of the lines it quotes, `cli/tests/cli/feature.test.ts` fails until `cli/src/cli/feature.ts` finds them again.

## Landing-page templates

A template (`ui.<id>`) is a whole landing page that ships for every frontend: Next.js, Vite, Vue and Astro in TypeScript and JavaScript, and Angular in TypeScript. Each is one framework-free TypeScript **core** plus one thin **wrapper** per framework; [Porting a template](hero-porting.md) has the contract and [UI templates](ui-templates.md) the module layout, the media and the previews.

- The **core** (`<id>-core.ts`) holds the page: the markup (`render(props)` returns it as HTML and runs on the server), the CSS, the film and the scroll. `mount(element, props)` hydrates the markup already in `element` (or writes it) and returns `{ update(props), destroy() }`. It imports only `template-kit.ts` beside it, which starts and stops it, and the project does not depend on Praxis.
- The **wrapper** only hands props to the core and its callbacks back to the framework. React (Next.js and Vite share one file) writes `render(props)` once and mounts in a layout effect, before the browser paints. Vue writes it with `v-html` and mounts in `onMounted`. Astro renders it in the frontmatter and mounts from a small `<script>`, so the page carries no React. Angular is a standalone component, selector `praxis-<component>`, mounting in `ngAfterViewInit`.
- **Props:** `brand`, `cta`, `href`, `media` and `onAction` on every template, listed with their defaults in `DESIGN.md`. `onAction` is Vue's `action` event, Angular's `(action)` output, and a bubbling `<id>:action` DOM event, which is how an Astro page listens.
- **It keeps to itself.** Its CSS is one block under `[data-template="<id>"]`, nothing styles `html` or `body`, and `destroy` leaves nothing behind.
- **Media:** `media.lock.json` lists the film; `scripts/fetch-media.mjs`, which `dev` and `build` run first, downloads it into `public/templates-media/<id>/`. The stills are committed, so the page is complete without it.

Where the files land, for a template whose component is `<Component>` (the root in a frontend-only project, `frontend/` in a full-stack one):

| Framework | Page | Wrapper | Core | Tokens |
| --- | --- | --- | --- | --- |
| Next.js | `app/page.tsx` | `components/<Component>.tsx` | `components/<id>-core.ts` | `app/theme.css` |
| Vite | `src/App.tsx` | `src/components/<Component>.tsx` | `src/components/<id>-core.ts` | `src/theme.css` |
| Vue | `src/App.vue` | `src/components/<Component>.vue` | `src/components/<id>-core.ts` | `src/theme.css` |
| Astro | `src/pages/index.astro` | `src/components/<Component>.astro` | `src/components/<id>-core.ts` | `src/styles/theme.css` |
| Angular | `src/app/app.ts`, `src/app/app.html` | `src/app/components/<component-kebab>.ts` | `src/app/components/<id>-core.ts` | `src/theme.css` |

JavaScript targets use `.jsx` and `.js` in place of `.tsx` and `.ts` (Vue and Astro keep `.vue` and `.astro`). `template-kit` sits beside each core. Every framework also gets the template's `DESIGN.md`, `media.lock.json`, `scripts/fetch-media.mjs`, its stills in `public/templates-media/<id>/` and its self-hosted fonts in `public/fonts/<family>/`. The page brings its own `<header>`, `<main>` and `<footer>`. The paths are data in [`cli/scripts/ui/hero-targets.mjs`](../cli/scripts/ui/hero-targets.mjs), which `build-design.mjs` reads to write each template's files.

## Design and agent kit

Every frontend, in every shape, also gets `foundation.design`: skills in `.claude/skills/` at the repository root (`web-design` for UI work, `brand`, `web-motion`, `threejs`), agent guides in `docs/agents/`, and a `## Design decisions` section in `DESIGN.md`. The frontend ESLint configs ignore `.claude/**`. See [Design and agent kit](design-kit.md).

## Integration

In a fullstack workspace the root scripts coordinate independent frontend/backend packages. The frontend talks to the backend through an environment-defined HTTP boundary; it does not import backend source. Docker publishes the frontend and backend as separate services when selected.

## Authoritative sources and tests

- Framework modules: [`cli/templates/frontend.next/`](../cli/templates/frontend.next/), [`frontend.vite/`](../cli/templates/frontend.vite/), [`frontend.vue/`](../cli/templates/frontend.vue/), [`frontend.astro/`](../cli/templates/frontend.astro/), [`frontend.angular/`](../cli/templates/frontend.angular/)
- Styling: [`cli/templates/styling.tailwind-shadcn/`](../cli/templates/styling.tailwind-shadcn/)
- UI architecture: [UI templates](ui-templates.md)
- Matrix contracts: [`cli/tests/generator/matrix.test.ts`](../cli/tests/generator/matrix.test.ts)
- Safety-net, alias and pin contracts: [`cli/tests/generator/flowSafety.test.ts`](../cli/tests/generator/flowSafety.test.ts)
- Production baseline (public settings, security headers, error and not-found pages): [`cli/tests/generator/frontendBaseline.test.ts`](../cli/tests/generator/frontendBaseline.test.ts); the check itself: [`cli/templates/frontend.next/files/public-env/public-env.mjs`](../cli/templates/frontend.next/files/public-env/public-env.mjs)
- Generated-output audit and checks: [`cli/scripts/flow/verify.mjs`](../cli/scripts/flow/verify.mjs)
