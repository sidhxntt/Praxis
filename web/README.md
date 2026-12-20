# Praxis website

The public site for Praxis Flow (`/`), Praxis Pro (`/pro`) and the live hero gallery (`/preview`). It is a Next.js app in the root npm workspace and is not part of the `praxiflow` package. Praxis, including Praxis Pro, is free and MIT-licensed.

```bash
npm ci                 # at the repository root
npm run dev:web        # http://localhost:3000
npm run build:web      # production build
```

## Where the copy comes from

| File | Content |
| --- | --- |
| `lib/products.ts` | Hero, features, proof cards and calls to action for Flow and Pro. Capability counts and the Kubernetes/Terraform note are computed from `lib/cli-options.json`. |
| `lib/faqs.ts` | FAQ answers, also emitted as FAQPage structured data by `lib/site.ts`. |
| `lib/cli-options.json` | `praxiflow options --json`: every CLI question, value, default, rule and Pro capability group. Generated, never edited by hand. |
| `lib/questionnaire.ts` | The "Try the questionnaire" steps, built only from `lib/cli-options.json`, and the `npx praxiflow ...` command they produce. |
| `lib/ui-templates.json`, `public/templates/` | The hero gallery, exported by `npm --workspace cli run ui:gallery`. |

## Keeping the questionnaire in step with the CLI

After changing a CLI question, value or rule:

```bash
npm run build:cli
npm run web:options          # rewrites web/lib/cli-options.json
npm run web:options:check    # what CI runs: fails when the file differs from the CLI
```

`cli/tests/cli/webQuestionnaire.test.ts` also fails when the file is stale, walks every Flow combination of type, language, framework, database, auth, cache and deployment targets (with the starter and one hero) and a sample of Pro paths through `lib/questionnaire.ts`, and checks that the CLI accepts each resulting command with the same choices and rejects every choice the questionnaire disables.
