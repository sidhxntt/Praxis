# Capability specs

One behavioural spec per capability (spec section 7.2), as a JSON file in `specs/<capability>.json`. The same file runs against every server stack: Praxis's runtime harness runs all of it (`../verify.mjs`, through `runner.mjs`), and `praxiflow verify` runs the probes it can reach from outside a project's Compose stack. **A capability is done on a stack only when its spec passes there.**

`src/verify/capabilitySpecs.ts` holds the engine both use: loading and validating specs, choosing the probes for a stack, expanding references, matching patterns and running probes in order. `stacks/<stack>.mjs` holds the stack-specific programs; `protocol.mjs` the program-probe contract.

## A spec

```json
{
  "capability": "redis-cache",
  "title": "Readiness follows Redis: ready with it, 503 without it, ready again once it is back",
  "context": "host",
  "services": ["redis"],
  "env": { "REDIS_URL": "redis://{service.redis.host}:{service.redis.port}/0" },
  "order": 95,
  "probes": [
    { "id": "ready", "title": "the API is ready while Redis runs", "kind": "http", "path": "/api/v1/health/ready", "expect": { "status": 200, "json": { "status": "ready" } } },
    { "id": "stop-redis", "title": "Redis stops", "kind": "service", "service": "redis", "action": "stop" },
    { "id": "unready", "title": "readiness answers 503 while Redis is down", "kind": "http", "path": "/api/v1/health/ready", "retry": { "attempts": 20, "delayMs": 1000 }, "expect": { "status": 503 } }
  ]
}
```

| Key | Meaning |
| --- | --- |
| `capability` | The capability ID; the file is named after it. |
| `title` | What the spec proves, as one sentence. |
| `context` | `host`: the API (and its worker and scheduler) runs on the host against harness services (`verify.mjs` host targets). `compose`: the project's own `docker-compose.yml` (`verify.mjs` Compose targets). `static`: the generated files only (`infra.mjs --specs`, which has the tools). |
| `services` | Backing services the harness starts (`../services.mjs`): `postgres`, `redis`, `elasticsearch`, `kafka`, `smtp` (Mailpit), `s3` (Versity Gateway), `sentry` (a fake DSN receiver that records envelopes). |
| `composeServices` | Compose context: the project's services the spec needs beside the API. A target with `composeUp: "specs"` starts only these. |
| `composeOverrides` | Compose context: harness-only changes to a service (a verbose exporter, a smaller JVM heap). |
| `processes` | Long-running processes besides the API: `worker`, `scheduler`. |
| `env` | The variables the capability requires, with the same names on every stack (spec 5.5). Every key must be listed in the generated `.env.example`. |
| `order` | Run order (default 50). A spec that stops a shared service runs last. |
| `values` | Per-stack values, `{ "default": ..., "django": ..., "gin": ... }`, referenced as `{v.<name>}`: the 1.x paths of Django and Gin beside the shared `/api/v1` conventions. |
| `probes` | Ordered. The first failing probe stops the spec. |

### Probes

Every probe has `id` (kebab-case), `title` and `kind`. Optional on every kind:

- `stacks`: only these stacks run it (a behaviour only one stack's 1.x API exposes, or a stack-specific way to reach it). A probe without `stacks` runs on every server stack (express, django, gin); Supabase runs only the probes that name `supabase`, because it reaches each capability through its own services.
- `pending`: `{ "<stack>": "reason" }`. The behaviour is not built on that stack yet; the probe is reported as pending there, never as a failure. The slice that builds it deletes the entry.
- `clouds`: only for projects whose Terraform targets one of these clouds.
- `retry`: `{ "attempts": n, "delayMs": ms }`, for eventually consistent results.
- `save`: `{ "<name>": "<source>" }`, read later as `{s.<name>}`. Sources: a dot path into the JSON (`access`, `match.1`), `header:<name>`, `status`, `output`, and `jwtSigningInput:<path>`: the first two segments (`<header>.<payload>`) of the JWT at `<path>`, so a later probe can send the real token with only its signature replaced (`{s.<name>}.forged-signature`). That catches a middleware that decodes tokens without verifying them, which a malformed token cannot; a value that is not a three-segment JWT saves nothing, and the probe that reads it fails. Where a probe cannot run (a program or SQL probe in `praxiflow verify`), a later probe that reads a value it would have saved is reported as not run there either, so chain such steps through `save` (a SQL grant saves the email the next probe logs in with).
- `after`: ids of earlier probes whose effect this one checks without reading a value they saved (a role granted, then used): where one of them does not run, this one is not run either.
- `expect`: `status` (one or a list), `json` (a pattern), `headers` (`{ name: pattern }`, lower-case names), `contains` and `notContains` (text), `exitCode`, `equals` (a SQL result).

| Kind | Fields | What runs |
| --- | --- | --- |
| `http` | `target`, `method`, `path`, `headers`, `json`, `followRedirects` | A request. `target` is `api` (default), `service:<name>[.<extra>]` for a harness service (`service:smtp.http` is Mailpit's API), or `<compose service>:<port>` in the compose context. Redirects are not followed unless asked, so a 3xx can be asserted. |
| `program` | `program`, `env` | A stack-specific program that exercises the project's own code where HTTP cannot reach it (below). |
| `websocket` | `path`, `origin`, `mode`, `send` | `refused`: the handshake must fail for that origin. `broadcast`: a second client must receive what the first sends (`expect.contains`). |
| `service` | `service`, `action` | Stops or starts a backing service (a harness container, or a Compose service). |
| `log` | `source`, `match`, `schema` | A structured (JSON) line of the API's log must match `match`, and satisfy the JSON Schema at `schema` in the generated project (required, const, enum, type, minimum, maximum, minLength). |
| `sql` | `query` | Runs against the project's PostgreSQL; `expect.equals` checks the first column of the first row. |
| `command` | `command`, `env` | A project command the stack adapter knows (`seed`). |
| `file` | `file`, `exists`, `contains`, `matches`, `byCloud` | A file of the generated project. `byCloud` adds per-cloud `contains`/`matches` for Terraform; the first `matches` expression's groups can be saved as `match.<n>`. |
| `infra` | `check` | One of `../infra.mjs`'s checks: `kubeconform` (rendered `k8s/base` and `k8s/tools`, `-strict`), `checkov-kubernetes`, `terraform` (`fmt -check`, `init -backend=false`, `validate`), `tflint` (the cloud's ruleset, warnings fail), `checkov-terraform`, `checkov-project` (the whole project with its `.checkov.yaml`). Each runs once per project. |
| `compose-run` | `service`, `environment` | `docker compose run --rm` of a tool service (the load test), with variables. |
| `service-log` | `service` | The Compose service's log, for `expect.contains`. |

### References

Strings may contain `{nonce}` (unique per run, lower-case letters and digits), `{project.name}`, `{stack}`, `{cloud}`, `{v.<name>}`, `{s.<name>}` and `{service.<name>.<field>}` (`host`, `port`, and extras such as `http.port`). A reference with no value fails the probe. Braces that do not start with a letter (`{"message": ...}`, `[0-9]{2}`) are left alone.

### Patterns

`expect.json`, `expect.headers` and a log probe's `match` are patterns: a literal is compared for equality; an object matches when each listed key matches (other keys are ignored); `[a, b]` is an exact array. Strings starting with `$` are matchers: `$any`, `$present`, `$absent`, `$string`, `$number`, `$boolean`, `$object`, `$array`, `$nonEmpty`. Objects with one `$` key are operators: `{ "$regex": "..." }`, `{ "$not": p }`, `{ "$gte": n }`, `{ "$lte": n }`, `{ "$some": p }` (an array element matches), `{ "$oneOf": [p, ...] }`.

## Program probes

Where HTTP cannot reach a behaviour (a job the worker runs, an event consumed back, a view an application would write), a program probe runs the project's own code. The contract is the same on every stack: the program exits 0 and prints one line

```
PRAXIS_PROBE <json>
```

and the spec's `expect.json` is matched against that JSON. It receives the API's environment, `PRAXIS_PROBE_NONCE`, and the probe's `env` (`PRAXIS_PROBE_*`).

- **Gin** (`stacks/gin.mjs`): a Go program written to `praxisprobe/<program>/main.go` inside the generated module, importing its `internal/` packages; all of a project's programs are built once with `go build ./praxisprobe/...`.
- **Django** (`stacks/django.mjs`): a script run with `pdm run python manage.py shell -c`, so it imports the project's modules with its settings.
- **Express** (`stacks/express.mjs`): a TypeScript file from `EXPRESS_PROGRAMS`, written to `praxisprobe/<program>.ts` inside the generated backend, importing its `src/` code, run with `node --import tsx/esm` (tsx's ES module hook only: `@platformatic/kafka` requires its own ES modules, which tsx's CommonJS hook would load twice). It reads the API's environment and loads its `.env` (the harness's variables win). A name with no entry there falls back to the project's `praxis:probe` npm script. Programs exist for object-storage, search, kafka, feature-flags and Sentry (`sentry-error`, the project's own app with a failing handler), and for the jobs capabilities (`background-jobs`, `scheduled-jobs`, `email-tasks`), which enqueue or read through the project's adapters and wait for the running worker or scheduler; the other Express specs are HTTP or WebSocket probes.

Express targets with the jobs capabilities (`express-<capability>`, `express-jobs`) are generated from a version 4 record; on the host the harness starts `node dist/jobs/worker.js` and `scheduler.js` beside the API. Their Compose twins (`compose-express-*`) run the same host specs against the project's own Compose stack: HTTP and program probes reach its published ports (the Compose worker and scheduler do the work), `seed` is `docker compose run --rm seed`, SQL runs in its postgres container, and the worker and scheduler must exit 0 on SIGTERM.

On Express, the Compose target `compose-express-integrations` also runs the host specs whose probes need no service control (programs, WebSockets, HTTP) against the project's own Compose services: the programs get the API's Compose environment with each `<service>:<port>` replaced by its published port, and Redpanda's external listener is advertised on a free loopback port for the run.

A program is named after what it does (`issue-token-pair`, `sentry-error`), so specs can share one (`fine-grained-auth` issues tokens with `jwt-auth`'s).

## Convex specs

Convex is not a server stack: its functions run on the Convex backend and are
called through the Convex client, not over `/api/v1`. Its specs live apart, in
`platforms/convex/<capability>.json`, one for each capability that applies on
Convex (spec 6.4), in the same format and validated by the same engine
(`loadSpecs`). `platforms/convex.mjs` runs them against an anonymous local
Convex backend (no account, no secrets) it starts in the generated project,
with throwaway values for the required variables and each spec's `env` set on
the deployment first. Two probe kinds are Convex's:

| Kind | Fields | What runs |
| --- | --- | --- |
| `convex-run` | `function`, `args`, `identity` | `npx convex run [--identity <json>] <function> <args>`. The result is the probe's JSON; a refusal exits 1 and its JSON is `{ "error": <envelope> }`, so `expect: { "exitCode": 1, "json": { "error": { "code": "forbidden" } } }` checks it. Without `identity` the call is unauthenticated; internal functions run as the operator. |
| `convex-subscribe` | `function`, `args`, `identity`, `trigger` | `npx convex run --watch` of a query, then `trigger` (`{ function, args, identity }`); what the subscription printed after the trigger must `contain` the change. |

The Convex runner also serves `http` (an absolute URL a function returned,
such as an upload URL, or a path on the deployment's `.convex.site` URL; a
string `json` is sent as the raw body), `file`, `service-log` with service
`receiver` (an HTTP server the runner starts, `{service.receiver.url}`, which
records every request and answers `{ "id": ... }`: the email provider and the
Sentry DSN point at it) and `command` (`seed`, `load-test`, `synthetic-check`,
`synthetic-check-down`). Each command runs the project's own script: `load-test`
is `npm run load:test` with only `BASE_URL` (the backend through
`host.docker.internal`), `REQUEST_RATE` and `DURATION` set.

```bash
node scripts/runtime/capabilities/platforms/convex.mjs <installed Convex project> [capability ...]
node scripts/runtime/verify.mjs --target convex-capabilities   # generate, install, verify, then every Convex spec
```

## Running

```bash
node scripts/runtime/verify.mjs --target pro-go-capabilities        # host specs needing no Kafka or Elasticsearch
node scripts/runtime/verify.mjs --target pro-go-all --capabilities kafka,search
node scripts/runtime/verify.mjs --target compose-pro-go-operations  # nginx, OpenTelemetry, ELK, synthetic monitoring, load testing
node scripts/runtime/verify.mjs --target express-jobs,compose-express-jobs  # the Express jobs capabilities, on the host and in Compose
node scripts/runtime/verify.mjs --target express-kafka               # one Express integration capability (express-<capability>)
node scripts/runtime/verify.mjs --target express-integrations,compose-express-integrations  # all five, on the host and in Compose
node scripts/runtime/verify.mjs --target express-observability --capabilities sentry   # one Express capability; compose-express-observability for OpenTelemetry and ELK
node scripts/runtime/verify.mjs --target compose-express-operations --capabilities nginx   # the compose specs Express composes
node scripts/runtime/infra.mjs --specs --stack gin --cloud aws     # static specs (kubeconform, Checkov, tflint, terraform)
node scripts/runtime/capabilities/runner.mjs --status               # per capability and stack: generates, or pending with the reason (its own or an implied capability's)
```

The harness prints a table of every spec it ran (capability, stack, target, result, passed, failed and pending probes) and writes it under `capabilities` in `--json`. Set `PRAXIS_RUNTIME_LABEL=<name>` to prefix the containers and Compose projects it creates.

## Supabase

Supabase probes (`stacks: ["supabase"]`, ids starting `supabase-`) run against `praxiflow verify`'s local stack, so verify runs all of them: `http` against the API gateway (target `api`, or `mailpit` for the stack's Mailpit), with `{service.supabase.anonKey}` and `{service.supabase.serviceRoleKey}`; `sql` in the stack's database (several statements print the last result); `file`; `command` (`seed`, `synthetic`, `load-test`, in `src/verify/supabaseProbes.ts`); and the `realtime-insert` program (a Realtime subscription that must receive an insert). A signed-in user is created with the Auth admin API and signs in with a password. `node scripts/runtime/supabase.mjs --target supabase-capabilities` generates a project with every capability that applies and runs its verify.

## Adding or changing a spec

1. Write the behaviour once, in the shared conventions (`/api/v1`, the error envelope, the same variable names). Use `values` for a stack whose 1.x paths differ, and `stacks` only when a stack reaches the behaviour another way.
2. A behaviour a stack does not have yet is `pending` there, with the reason; never leave it out.
3. Run the spec on every stack that generates the capability (`runner.mjs --status`). The tests in `tests/runtime/capabilities.test.ts` and `tests/verify/capabilitySpecs.test.ts` check that each probe has a value, program and command on every stack it runs on, that every variable is in `.env.example`, and that the file assertions hold for every cloud.
