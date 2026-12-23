# Manual setup checklist

Code cannot create everything a hosted Supabase project needs. Work through this list once per environment (development, production, and any preview project), and again whenever a step below changes. Tick items in your own tracker, not in this file.

Commands use the Supabase CLI pinned in `package.json`; run it through your package manager (`npx supabase …`, `pnpm exec supabase …`, `yarn supabase …` or `bunx supabase …`).

Nothing here should ever be pasted into the repository: secrets live in the gitignored `supabase/.env.<env>.local` files, in `supabase secrets`, and in GitHub repository secrets.

## 1. Create and link the project

- [ ] Create the Supabase project (dashboard). Choose the region close to your users; it cannot be changed later.
- [ ] Note the project ref and the database password in your password manager.
- [ ] Locally: `supabase login`, then `supabase link --project-ref <project-ref>`.
- [ ] Confirm the Postgres major version matches `[db] major_version` in `supabase/config.toml` (`show server_version;` in the SQL editor).

## 2. Function secrets

- [ ] Copy `supabase/.env.example` to `supabase/.env.production.local` and fill in every value (the file says how to mint each one).
- [ ] `sh scripts/verify-secrets.sh --env-file supabase/.env.production.local` reports nothing missing.
- [ ] Set them: `supabase secrets set --env-file supabase/.env.production.local`, then `sh scripts/verify-secrets.sh` against the linked project.

## 3. GitHub repository secrets (for the deploy job in CI)

The CI deploy job runs on `main` only and reads these repository secrets:

| Secret | What it is |
|---|---|
| `SUPABASE_ACCESS_TOKEN` | A personal access token from the Supabase dashboard (Account → Access Tokens). Use a dedicated token for CI. |
| `SUPABASE_PROJECT_REF` | The production project ref. |
| `SUPABASE_DB_PASSWORD` | The production database password. |
| `SUPABASE_FUNCTION_SECRETS` | The full contents of `supabase/.env.production.local` (one `NAME=value` per line). CI writes it to a temporary file for `supabase secrets set` and deletes it. |

- [ ] All four are set (Settings → Secrets and variables → Actions). Until they are, the deploy job stops at its first step with a message.
- [ ] Protect `main` so only reviewed changes deploy.

## 4. Dashboard-only configuration

These live in the hosted project's settings, not in code:

- [ ] **Auth → URL configuration:** the site URL and redirect URLs of the real frontend (the local values are in `[auth]` in `config.toml`).
- [ ] **Auth → Providers:** enable the sign-in methods you use; social providers need their client id and secret from the provider console.
- [ ] **Auth → SMTP:** a real email sender for production (the local stack captures email instead).
- [ ] **Auth → Hooks:** for each Auth hook function, register its URL and copy the generated secret into the function's secret (verified with `verifyStandardWebhook`).
- [ ] **Database → Webhooks:** for each database webhook, point it at the function URL (`https://<project-ref>.supabase.co/functions/v1/<name>`) and add the `x-webhook-secret` header with the function's secret (for the example: `WEBHOOK_EXAMPLE_SECRET`).
- [ ] **API → Data API settings:** exposed schemas are `public` and `graphql_public` only; never expose `private`.
- [ ] **Logs:** add a log drain to your log platform if you need retention beyond the plan's.
- [ ] **Backups / point-in-time recovery:** check the plan's backup schedule matches your recovery objectives.

## 5. Scheduled retention

`public.purge_expired_operational_rows()` deletes expired rate-limit windows and idempotency keys. Schedule it once the `pg_cron` extension is enabled (Database → Extensions), for example in a new migration:

```sql
select cron.schedule('purge-operational-rows', '17 * * * *', $$ select public.purge_expired_operational_rows(); $$);
```

## 6. Before the first deploy

- [ ] `{{packageManager}} run deploy:check` passes (it changes nothing).
- [ ] Then deploy from CI by merging to `main`, or locally with `{{packageManager}} run deploy` (secrets, then `supabase db push`, then `supabase functions deploy`).
