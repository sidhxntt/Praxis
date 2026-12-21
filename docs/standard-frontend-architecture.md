# Standard frontend architecture

Standard frontend modules generate framework-native applications for Next.js, Vite/React, Vue, Astro, or Angular. Tailwind and shadcn/ui are always the styling system. The styling module ships a starter `DESIGN.md` and `theme.css` (design tokens as CSS variables and a Tailwind theme); a selected landing-page style adds native source and replaces both with the hero's own. See [UI templates](ui-templates.md#design-reference).

## Ownership

```mermaid
flowchart TD
    Framework[frontend framework module] --> Runtime[framework entry, scripts, config]
    Styling[styling.tailwind-shadcn] --> Tokens[theme.css tokens, global styles and UI primitives]
    Styling --> StarterDesign[starter DESIGN.md]
    UI[optional ui style] --> Page[landing page source]
    UI --> Design[hero DESIGN.md and theme.css]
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

Every Flow frontend ships the same safety net as the backend and full-stack outputs:

| Piece | Next.js | Vite/React | Vue | Astro | Angular |
| --- | --- | --- | --- | --- | --- |
| Smoke test (`npm test`) | Vitest renders `app/page` to HTML | Vitest renders `src/App` to HTML | Vitest server-renders `App.vue` | Vitest with the Astro container renders `src/pages/index.astro` | `ng test` (Vitest + jsdom) renders `App` |
| Lint (`npm run lint`) | `eslint-config-next` | `typescript-eslint`, React Hooks, React Refresh | `eslint-plugin-vue` | `eslint-plugin-astro` | `angular-eslint` |

React Compiler readiness rules from `eslint-plugin-react-hooks` report as warnings because the compiler is not enabled; `rules-of-hooks` and the render-loop checks stay errors. The Vite smoke test gives every key in `.env.example` a placeholder value, so it never needs real secrets.

`.github/workflows/ci.yml` installs, lints, tests and builds with the chosen package manager on Node 24, at the release `package.json` pins in `packageManager` (`PACKAGE_MANAGER_VERSION`: npm is installed at it, Corepack runs pnpm and Yarn at it, and `setup-bun` installs that Bun). Every action is pinned to a commit SHA. `.github/dependabot.yml` opens weekly update pull requests for npm dependencies and for the pinned actions. In a full-stack workspace both files sit at the repository root and the root `lint`, `test` and `build` scripts run each package in turn. CI installs with a frozen lockfile (`npm ci`, or `install --frozen-lockfile` for pnpm, Yarn 1 and Bun) and fails with an annotation when the lockfile is not committed, so commit the one your first install writes. For Yarn it then runs `yarn check --integrity`: Yarn 1's frozen install compares only the root `package.json` with `yarn.lock`, and the check also catches a workspace's dependency that `yarn.lock` does not pin. Its last step runs `praxiflow doctor` with the Praxis version recorded in `praxis.config.json`; until that version is on npm, the step prints a notice and passes. Dependabot uses the `bun` ecosystem for Bun projects, which reads the text `bun.lock` but cannot update an older binary `bun.lockb`.

Framework versions are pinned exactly. The [Flow Output workflow](../.github/workflows/flow-output.yml) generates every starter and runs `npm audit` on it, failing on any critical advisory, on every pull request and weekly.

## Integration

In a fullstack workspace the root scripts coordinate independent frontend/backend packages. The frontend talks to the backend through an environment-defined HTTP boundary; it does not import backend source. Docker publishes the frontend and backend as separate services when selected.

## Authoritative sources and tests

- Framework modules: [`cli/templates/frontend.next/`](../cli/templates/frontend.next/), [`frontend.vite/`](../cli/templates/frontend.vite/), [`frontend.vue/`](../cli/templates/frontend.vue/), [`frontend.astro/`](../cli/templates/frontend.astro/), [`frontend.angular/`](../cli/templates/frontend.angular/)
- Styling: [`cli/templates/styling.tailwind-shadcn/`](../cli/templates/styling.tailwind-shadcn/)
- UI architecture: [UI templates](ui-templates.md)
- Matrix contracts: [`cli/tests/generator/matrix.test.ts`](../cli/tests/generator/matrix.test.ts)
- Safety-net, alias and pin contracts: [`cli/tests/generator/flowSafety.test.ts`](../cli/tests/generator/flowSafety.test.ts)
- Generated-output audit and checks: [`cli/scripts/flow/verify.mjs`](../cli/scripts/flow/verify.mjs)
