# supabase/functions

Edge Functions (Deno). They are integration adapters around the database: validate an HTTP request, authenticate an
external caller, use a provider secret, or call one narrow RPC. They never invent a second authorization model and are
never the only record of a state change.

## Layout of one function

```text
<name>/
├── index.ts         transport only: read config (_shared/config.ts), wire dependencies,
│                    call the handler; Deno.serve() only under `if (import.meta.main)`
├── handler.ts       the logic, with every dependency passed in; no Deno.serve, no env reads
├── handler_test.ts  Deno tests: method guard, auth failure, missing config, validation,
│                    success, provider failure (network stubbed by injection)
└── deno.json        the import map the runtime uses for this function
```

Every function also has a `[functions.<name>]` block in `supabase/config.toml` with an explicit `verify_jwt` and a
comment saying why.

## Auth modes

| Caller                              | `verify_jwt` | In `index.ts` / `handler.ts`                                                                         |
| ----------------------------------- | ------------ | ---------------------------------------------------------------------------------------------------- |
| signed-in user                      | `true`       | `callerFromJwt(request, userClient(request, config))` first                                          |
| database webhook                    | `false`      | `verifyWebhookSecret` (shared header secret)                                                         |
| Supabase Auth hook                  | `false`      | `verifyStandardWebhook`                                                                              |
| third-party webhook without headers | `false`      | `verifySecretValue` on a URL secret                                                                  |
| operator-only                       | `false`      | `verifyServiceRoleBearer`; dry run by default                                                        |
| anonymous public                    | `false`      | a `// @praxis:public <reason>` marker, a rate limit per hashed IP, writes through one restricted RPC |

`verify_jwt = false` never means unauthenticated by accident.

## Rules

- Resolve the caller with the user client first; use `serviceClient` only for the single privileged step. Never trust a
  user id from the body.
- Validate method, content type, size and shape before any database or provider call.
- CORS comes from `ALLOWED_ORIGINS` (exact origins; empty means none). The handler tests check the headers the function
  sets. The local stack's API gateway rewrites `Access-Control-Allow-Origin` to `*` on its own, so check CORS against a
  deployed project, not `supabase functions serve`.
- Errors leave as the shared envelope (`_shared/http.ts`) with `requestId`; never a stack trace.
- Logs go through `_shared/observability.ts` only: no tokens, keys, phone numbers, message bodies or provider payloads.
- Imports are `npm:` / `jsr:` with exact versions, mapped in each `deno.json`; the shared `deno.json` and `deno.lock` in
  this folder pin them for lint, format and tests. No `esm.sh` or `deno.land` URLs.
- A new secret name goes in `supabase/.env.example` and is read with `requireEnv` / `optionalEnv` / `featureEnabled` in
  `index.ts`, where `scripts/verify-secrets.sh` finds it.

## Commands

```bash
deno fmt --check --config supabase/functions/deno.json
deno lint --config supabase/functions/deno.json
deno test -A --config supabase/functions/deno.json
supabase functions serve --env-file supabase/.env.development.local
```

To add a function, use `praxiflow add function <name> --auth user|webhook|hook|public|operator` once it is available, or
copy `health/` and add its `config.toml` block.
