# Praxis website

The public site for Praxis, the architecture foundation for agentic development (`/`), and the live hero gallery (`/preview`). It is a Next.js app in the root npm workspace and is not part of the `praxiflow` package. Praxis is free and MIT-licensed.

`/pro`, the 1.x page for the production backends, is a permanent redirect to the home page's questionnaire (`next.config.ts`), so old links keep working.

```bash
npm ci                 # at the repository root
npm run dev:web        # http://localhost:3000
npm run build:web      # production build
```

## Where the copy comes from

| File | Content |
| --- | --- |
| `lib/products.ts` | The tagline, hero, features, proof cards and calls to action. Capability counts and the Kubernetes/Terraform note are computed from `lib/cli-options.json`. |
| `lib/faqs.ts` | FAQ answers, also emitted as FAQPage structured data by `lib/site.ts`. |
| `lib/site.ts` | Page title, description, keywords and the schema.org graph. |
| `lib/cli-options.json` | The website's projection of `praxiflow options --json`: every CLI question, value, default, rule and capability group. Generated, never edited by hand. |
| `lib/questionnaire.ts` | The "Try the questionnaire" steps, built only from `lib/cli-options.json`, and the `npx praxiflow ...` command they produce. |
| `lib/ui-templates.json`, `public/templates/` | The hero gallery, exported by `npm --workspace cli run ui:gallery`. |

## Keeping the questionnaire in step with the CLI

After changing a CLI question, value or rule:

```bash
npm run build:cli
npm run web:options          # rewrites web/lib/cli-options.json
npm run web:options:check    # fails when the file differs from the CLI
```

`scripts/export-cli-options.mjs` writes a projection of the version 4 catalog in the questionnaire's two paths: frontends and Express, and a Django or Gin backend ("Django or Go backend" in the first question). The site shows them as one questionnaire (`questionnaireSteps`). `cli/tests/cli/webQuestionnaire.test.ts` fails when the file is stale, walks every combination of the frontend and Express path (with the starter and one hero) and a sample of the Django and Gin path, and checks that the CLI accepts each resulting command with the same choices and rejects every choice the questionnaire disables.
