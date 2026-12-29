# Praxis website

The public site for Praxis, the architecture foundation for agentic development (`/`), the documentation (`/docs`), the live template gallery (`/preview`) and the starter prompts (`/prompts`). It is a Next.js app in the root npm workspace and is not part of the `praxiflow` package. Praxis is free and source-available under the PolyForm Shield License 1.0.0 (`../LICENSE.txt`).

`/pro`, the 1.x page for the production backends, is a permanent redirect to the home page's questionnaire (`next.config.ts`), so old links keep working.

```bash
npm ci                 # at the repository root
npm run dev:web        # http://localhost:3000
npm run build:web      # production build
```

## Documentation

`/docs` is the documentation for people who use Praxis, built with [Fumadocs](https://fumadocs.dev) from the MDX pages in `web/docs/`. That folder is the site's source; the repository's `docs/` folder is for people who change Praxis (and feeds the GitHub Wiki), not the site.

- **Order.** `docs/meta.json` holds the sidebar's headings and each folder's `meta.json` its pages. A page missing from them fails the build.
- **Components.** A page may use `<Callout type>`, `<Steps>`/`<Step>`, `<Tabs items>`/`<Tab value>`, `<Cards>`/`<Card title href>` and `mermaid` code blocks, without imports. A new component is registered in `components/docs/mdx.tsx` and given a Markdown form in `scripts/docs-content.mjs`, which refuses one it does not know.
- **For agents.** `scripts/docs-content.mjs` runs before `dev` and `build` and writes, all gitignored: each page as plain Markdown at `/docs/<path>.md` ("View as Markdown"), the index at `/llms.txt`, and `lib/generated/docs.json`. Restart `dev` after editing a page to refresh them.
- **MCP server.** `/mcp` (`app/mcp/route.ts`, `lib/docs-mcp.ts`, `lib/docs-search.ts`) is a stateless, read-only streamable HTTP server without a login, with the tools `search_docs`, `read_page` and `list_pages`. `lib/generated/docs.json` is bundled into the function, so it reads no files when deployed. Connect with `claude mcp add --transport http praxis-docs https://praxissflow.netlify.app/mcp`.

`npm run docs:test` (`tests/docs/site.test.mjs`) fails when a page is missing from the navigation, an internal `/docs` link points nowhere, a CLI command or answer flag is missing from `docs/reference/cli.mdx`, or a generated `.md` still contains JSX.

## Light and dark

The whole site follows the system's preference until the visitor uses the toggle, which is then remembered (`components/theme.tsx`, `next-themes`). Every dark rule in `app/globals.css` is under `.dark`; components use `bg-surface`, `text-ink` and `rgba(var(--line), …)` rather than fixed white and navy, so one set of classes serves both.

## Where the copy comes from

| File | Content |
| --- | --- |
| `lib/products.ts` | The tagline, hero, features, proof cards and calls to action. Capability counts and the Kubernetes/Terraform note are computed from `lib/cli-options.json`. |
| `lib/prompts.ts` | The cards on `/prompts`. List only what the published CLI and the hosted MCP servers do; `npm run docs:test` checks every command, flag, tool and page they name. |
| `lib/first-prompt.ts` | The first prompt. `docs/get-started/first-prompt.mdx` repeats it. |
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
