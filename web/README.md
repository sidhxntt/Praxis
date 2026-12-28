# Praxis website

The public site for Praxis, the architecture foundation for agentic development (`/`), the documentation (`/docs`) and the live template gallery (`/preview`). It is a Next.js app in the root npm workspace and is not part of the `praxiflow` package. Praxis is free and MIT-licensed.

`/pro`, the 1.x page for the production backends, is a permanent redirect to the home page's questionnaire (`next.config.ts`), so old links keep working.

```bash
npm ci                 # at the repository root
npm run dev:web        # http://localhost:3000
npm run build:web      # production build
```

## Documentation

`/docs` is built with [Fumadocs](https://fumadocs.dev) from the repository's `docs/` folder, which stays the only source (the GitHub Wiki is rendered from it too). `scripts/docs-content.mjs` runs before `dev` and `build`; restart `dev` after editing a page. The navigation is `docs/_Sidebar.md`, and the script fails when a page is missing from it.

For agents it also writes `/llms.txt` (index), `/llms-use.txt` (everything about building with Praxis), `/llms-full.txt` (everything) and each page as Markdown at `/docs/<page>.md`. They are static files: there is no documentation server or MCP server to run. Search runs in the browser from an index built with the site.

## Where the copy comes from

| File | Content |
| --- | --- |
| `lib/products.ts` | The tagline, hero, features, proof cards and calls to action. Capability counts and the Kubernetes/Terraform note are computed from `lib/cli-options.json`. |
| `lib/faqs.ts` | FAQ answers, also emitted as FAQPage structured data by `lib/site.ts`. |
| `lib/site.ts` | Page title, description, keywords and the schema.org graph. |
| `lib/cli-options.json` | Exactly the output of `praxiflow options --json` (schema version 4): every CLI question, value, default, rule, constraint and capability group. Generated, never edited by hand. |
| `lib/questionnaire.ts` | The "Try the questionnaire" steps, built from `lib/cli-options.json` in the builder's order, and the `npx praxiflow ...` command they produce with the 2.0 flags. |
| `lib/ui-templates.json`, `public/templates/` | The landing-page gallery, exported by `npm --workspace cli run ui:gallery`. |

## Keeping the questionnaire in step with the CLI

After changing a CLI question, value or rule:

```bash
npm run build:cli
npm run web:options          # rewrites web/lib/cli-options.json
npm run web:options:check    # fails when the file differs from the CLI
```

`scripts/export-cli-options.mjs` writes the catalog as the CLI prints it. The questionnaire asks what the builder asks (spec 4.1): what you are building; for a backend the architecture, then the server stack (Express, Django or Gin) or the serverless platform (Convex or Supabase), authentication and its options, the capability groups, infrastructure and the Terraform cloud (server) or environments (serverless); for a frontend the framework, language and design; then the deploy targets the project can use and the package manager when it has Node parts. Choices the CLI would refuse (a platform-managed capability, a module not available yet in this build, Clerk beside a frontend it does not support, Railway for Django or Gin on their own) are shown disabled with the reason, read from the catalog's constraints. The command uses the 2.0 flags only (`--architecture`, `--stack express|django|gin`, `--platform`, `--auth-options`, `--infrastructure`, `--environments`), never `--type pro` or the 1.x stack names.

`cli/tests/cli/webQuestionnaire.test.ts` fails when the file is stale, walks every path of the questionnaire (each single choice, the edges of each list, every capability on every backend and a seeded sample) and checks that the CLI configures the same choices without a deprecation notice and rejects every choice the questionnaire disables. A representative set, serverless and full-stack Django and Gin among them, also runs through the built CLI with `--dry-run --json`.
