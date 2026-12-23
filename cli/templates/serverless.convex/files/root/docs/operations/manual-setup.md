# Manual setup checklist

Code cannot create these. Do each once per environment, then tick it off in
your own tracker. Everything else (schema, functions, crons, HTTP routes, the
declared environment) is deployed from this repository.

## 1. Convex project and deployments

- [ ] Create the project: run `npx convex dev` and log in (or start without an
      account on a local backend and link it later with `npx convex login`).
- [ ] Production: the project's default production deployment is created with
      the project. Preview deployments, if you want them, need a preview
      deploy key (step 4).

## 2. Auth provider

Convex verifies the JWT each client sends against `convex/auth.config.ts`,
which reads `AUTH_ISSUER_URL` and `AUTH_APPLICATION_ID`.

- [ ] In the provider, create the token Convex will receive. Clerk: create a
      JWT template named `convex` (Clerk dashboard → JWT templates → Convex);
      its issuer is your Clerk Frontend API URL and its audience is `convex`.
      Other OIDC providers: an application whose tokens carry an audience you
      choose.
- [ ] Set both values on every deployment (development and production use
      different provider instances, so different issuers):
      `npx convex env set AUTH_ISSUER_URL https://…` and
      `npx convex env set AUTH_APPLICATION_ID convex` (add `--prod` for
      production), or put them in `.env.<env>.local` and run the `env:push`
      script.
- [ ] In the frontend, pass the provider's token to the Convex client
      (`ConvexProviderWithClerk` for Clerk with React, or
      `client.setAuth(fetchToken)` with `convex/browser`).

## 3. Environment variables (secrets)

- [ ] For each deployment, copy `.env.example` to `.env.development.local` or
      `.env.production.local`, fill in real values (never commit them), and run
      `npm run env:push:dev` / `npm run env:push:prod`.
- [ ] Check: `npm run verify:secrets` (dev) and
      `sh scripts/verify-secrets.sh --prod` compare names only.

## 4. CI deploy key

- [ ] Convex dashboard → production deployment → Settings → Deploy keys →
      generate a production deploy key.
- [ ] GitHub → repository → Settings → Environments → `production` → add the
      secret `CONVEX_DEPLOY_KEY`. Until it exists, CI skips the deploy job with
      a notice instead of failing.
- [ ] Optional: protect the `production` environment with required reviewers.

## 5. Webhook URLs at providers

HTTP routes are served from the deployment's `.convex.site` URL (Convex
dashboard → Settings → URL & deploy key; locally `http://127.0.0.1:3211`).

- [ ] Review provider (the example webhook): register
      `https://<deployment>.convex.site/webhooks/review` and give the provider
      the same `WEBHOOK_SECRET` the deployment holds; it must send it in the
      `X-Webhook-Secret` header.
- [ ] For each webhook you add, record the provider, the URL and which secret
      it uses here.

## 6. Observability

- [ ] Decide where logs go beyond the dashboard's Logs page: Convex log
      streams (Settings → Integrations) forward the JSON lines that
      `convex/_shared/observability.ts` writes.
- [ ] If the `sentry` capability is selected, connect the Sentry integration
      (Settings → Integrations → Exception reporting).
