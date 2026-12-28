# Capabilities per stack and platform

Capabilities express operational outcomes, independent of stack: "background jobs", not "BullMQ or Celery". There are 29. Every one is available on all three server stacks (Express, Django, Gin); on a serverless platform the CLI offers only those that apply, and refuses the rest with a one-line reason. The closure (`resolveCapabilities`) expands prerequisites and returns canonical order; then each capability module's overlays are selected by `stack` or `platform`.

A capability is wiring, not a finished feature: the adapter, its service, its configuration and a test. It creates no account and holds no key. For Sentry, email, object storage, search or Kafka in production you provide the service and its credentials (the names are in `.env.example`), and you write the code that uses it.

On a server stack, `praxiflow add <capability>` adds one later. On Convex and Supabase, choose capabilities when you create the project: `praxiflow add` does not add them there.

## Requested versus resolved

```mermaid
flowchart LR
    Requested[capabilities.requested] --> Closure[recursive prerequisite closure]
    Closure --> Ordered[capabilities.resolved in canonical order]
    Ordered --> App[application overlays per stack or platform]
    Ordered --> Compose[Compose services]
    Ordered --> K8s[Kubernetes resources]
    Ordered --> TF[Terraform resources]
```

The schema recomputes the closure and rejects stale or forged `resolved` lists. Implications: fine-grained auth → JWT, background jobs → Redis, scheduled jobs and email → background jobs, realtime → Redis, synthetic monitoring → Prometheus, autoscaling, high availability and cloud secrets → Kubernetes, edge protection, database resilience and disaster recovery → Terraform, and Terraform → Kubernetes plus the cloud reliability set. On a serverless platform an implication whose target the platform manages is dropped: the platform provides the mechanism.

## The matrix

✓ composes and passes its capability spec; — refused with a reason (`praxiflow options` prints it under `constraints.serverlessRefusals`).

| Group | Capability | Express | Django | Gin | Convex | Supabase |
| --- | --- | --- | --- | --- | --- | --- |
| Authentication | `jwt-auth` (`--auth jwt`) | ✓ | ✓ | ✓ | — platform auth or Clerk | — Supabase Auth or Clerk |
| | `social-auth` (`--auth-options social`) | ✓ | ✓ | ✓ | ✓ the auth provider's setting | ✓ GitHub and Google in Supabase Auth |
| | `fine-grained-auth` (`--auth-options fine-grained`) | ✓ CASL | ✓ | ✓ Casbin | ✓ `requirePermission` and a role table | ✓ roles in the access token, `has_role` |
| Application | `redis-cache` | ✓ | ✓ | ✓ | — platform-managed | — platform-managed |
| | `background-jobs` | ✓ BullMQ | ✓ Celery | ✓ Go worker | ✓ the scheduler | ✓ Supabase Queues |
| | `scheduled-jobs` | ✓ | ✓ Celery beat | ✓ | ✓ `crons.ts` | ✓ `pg_cron` |
| | `email-tasks` | ✓ Nodemailer via the worker | ✓ | ✓ | ✓ an internal action | ✓ an email job (Mailpit locally) |
| | `object-storage` | ✓ S3 SDK, Versity Gateway in Compose | ✓ | ✓ | ✓ Convex file storage | ✓ Supabase Storage with policies |
| | `search` | ✓ Elasticsearch | ✓ | ✓ | ✓ a search index | ✓ Postgres full-text search |
| | `realtime` | ✓ `ws` + Redis pub/sub | ✓ | ✓ | ✓ reactive queries | ✓ Supabase Realtime |
| | `kafka` | ✓ Redpanda in Compose | ✓ | ✓ | — platform-managed | — platform-managed |
| | `feature-flags` | ✓ OpenFeature | ✓ | ✓ | ✓ | ✓ |
| | `seed-data` | ✓ | ✓ | ✓ | ✓ | ✓ |
| Observability and operations | `sentry` | ✓ | ✓ | ✓ | ✓ from actions | ✓ from every function |
| | `prometheus` | ✓ | ✓ | ✓ | — platform-managed | — platform-managed |
| | `opentelemetry` | ✓ | ✓ | ✓ | — platform-managed | — platform-managed |
| | `elk` | ✓ | ✓ | ✓ | — platform-managed | — platform-managed |
| | `synthetic-monitoring` | ✓ blackbox exporter | ✓ | ✓ | ✓ a scheduled check | ✓ a scheduled check |
| | `load-testing` | ✓ k6 | ✓ | ✓ | ✓ k6 | ✓ k6 |
| | `compliance-audit` | ✓ `audit_events` | ✓ | ✓ | — platform-managed | ✓ an append-only audit table |
| Deployment and reliability | `nginx` | ✓ | ✓ | ✓ | — platform-managed | — platform-managed |
| | `kubernetes` (`--infrastructure kubernetes`) | ✓ | ✓ | ✓ | — | — |
| | `terraform` (`--infrastructure terraform --cloud`) | ✓ AWS, Azure, GCP | ✓ | ✓ | — | — |
| | `autoscaling`, `high-availability`, `cloud-secrets` | ✓ Kubernetes | ✓ | ✓ | — | — |
| | `edge-protection`, `database-resilience`, `disaster-recovery` | ✓ Terraform | ✓ | ✓ | — | — |

Beside Clerk on Supabase, `search`, `realtime`, `object-storage` and `fine-grained-auth` are refused with the reason (their policies read Supabase Auth's user id); social sign-in beside Clerk is refused on both platforms, because Clerk includes it.

The builder pre-ticks the recommended set: redis-cache, background jobs, Sentry, Prometheus, OpenTelemetry and nginx, plus autoscaling, high availability and cloud secrets once Kubernetes is chosen. Accept them with Enter, or pass `--capabilities recommended`.

## Capability families

| Family | Capabilities | Typical output layers |
| --- | --- | --- |
| Identity and policy | JWT, social auth, fine-grained auth | middleware, a feature module, migrations, config |
| Data and integration | Redis, storage, search, Kafka, realtime, flags | platform adapters with readiness checks, Compose, Kubernetes and cloud resources |
| Work execution | background, scheduled, email tasks | worker and scheduler entry points and services |
| Observability | Sentry, Prometheus, OpenTelemetry, ELK, synthetic monitoring | middleware, exporters, collectors, config |
| Quality and governance | seed data, load testing, compliance audit | tools, jobs, audit code |
| Traffic and resilience | nginx; autoscaling, HA, cloud secrets (Kubernetes); edge protection, DB resilience, disaster recovery (Terraform) | Compose, Kubernetes and Terraform resources |

## Composition rule

A capability module (`capability.<id>`; its template folder is `cli/templates/pro.capability.<id>`, except `cache.redis` for redis-cache on Express) holds one set of overlays per stack and platform, plus shared files, packages, environment keys and patches. Selectors apply to every contribution. Patch anchors kept in replacement text let later capabilities extend the same entry point deterministically. Compose, Kubernetes and Terraform are shared templates parameterised by stack ([`cli/src/composer/infrastructure.ts`](../cli/src/composer/infrastructure.ts)).

## Runtime rule

An enabled capability must be executable, not merely documented: its adapter is constructed and registered with the lifecycle, its readiness check is part of `/ready` where it has a backing service, the process or resource it needs is present, and tests prove the contract. **Every capability has a language-neutral behavioural spec** in [`cli/scripts/runtime/capabilities/`](../cli/scripts/runtime/capabilities/README.md): probes over HTTP, or a small stack-specific program that prints `PRAXIS_PROBE <json>`. The same spec runs against every stack in the runtime harness, and `praxiflow verify` runs the probes for the capabilities a project has. A capability is done on a stack only when its spec passes there.

## Authoritative sources and tests

- Capability list, implications, closure and serverless refusals: [`cli/src/config/capabilities.ts`](../cli/src/config/capabilities.ts)
- Validation and `praxiflow options`: [`cli/src/config/v4.ts`](../cli/src/config/v4.ts), [`cli/src/cli/catalog.ts`](../cli/src/cli/catalog.ts)
- Modules: [`cli/templates/pro.capability.jwt-auth/`](../cli/templates/pro.capability.jwt-auth/) and the other `pro.capability.*` folders
- Specs: [`cli/scripts/runtime/capabilities/`](../cli/scripts/runtime/capabilities/README.md)
- Contracts: [`cli/tests/generator/proCapabilities.test.ts`](../cli/tests/generator/proCapabilities.test.ts), [`proMatrix.test.ts`](../cli/tests/generator/proMatrix.test.ts)
