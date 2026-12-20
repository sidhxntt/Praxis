# Praxis Pro architecture

Praxis Pro is the `pro-backend` project type in the normal `praxiflow` CLI (`--type pro`). It is not a separate branch, executable or paid tier: "Pro" means production, and it is free and MIT-licensed like the rest of Praxis. Its `praxis.config.json` (`schemaVersion` 3; version 2 files are still read) records a backend stack, requested capabilities, resolved capabilities, and an optional Terraform cloud.

Detailed runtime guides: [Django/DRF](django-architecture.md), [Go/Gin](gin-architecture.md), [capabilities](capability-architecture.md), [Compose](compose-architecture.md), [Kubernetes](kubernetes-architecture.md), and [Terraform](terraform-architecture.md).

## Resolution model

```mermaid
flowchart TD
    Requested[Requested capabilities] --> Closure[resolveProCapabilities]
    Closure --> Effective[Resolved capabilities in canonical order]
    Effective --> Modules[Capability modules]
    Stack[python-django or go-gin] --> Modules
    Effective --> Compose[pro.compose always]
    Effective --> K8s{contains kubernetes?}
    K8s -->|yes| KM[pro.kubernetes]
    Effective --> TF{contains terraform?}
    TF -->|yes| Shared[pro.terraform.shared]
    Shared --> Cloud[pro.terraform.aws / azure / gcp]
```

Capabilities express outcomes, not vendor questionnaires. Stack-specific selectors choose the implementation—for example Celery in Django versus a Go worker—without changing the capability name.

## Capability implications

| Requested | Implied prerequisites |
| --- | --- |
| `fine-grained-auth` | `jwt-auth` |
| `background-jobs` | `redis-cache` |
| `scheduled-jobs` | `background-jobs` → `redis-cache` |
| `email-tasks` | `background-jobs` → `redis-cache` |
| `realtime` | `redis-cache` |
| `synthetic-monitoring` | `prometheus` |
| `terraform` | Kubernetes, autoscaling, high availability, edge protection, database resilience, cloud secrets |
| `autoscaling`, `high-availability`, `cloud-secrets` | `kubernetes` (their output is Kubernetes manifests) |
| `edge-protection`, `database-resilience`, `disaster-recovery` | `terraform` → Kubernetes and the rest of the Terraform set (their output is cloud infrastructure) |

Every capability must change the generated project; `cli/tests/generator/proStacks.test.ts` composes each capability with and without itself and fails if the output is identical. The interactive builder offers the Kubernetes reliability options (pre-ticked) only after Kubernetes is chosen, and multi-region disaster recovery only after Terraform is chosen.

The exact implication graph and canonical order are in [`cli/src/config/pro.ts`](../cli/src/config/pro.ts). `resolvedCapabilities` is verified rather than trusted.

## Composition order

1. `pro.core` — shared repository/operations baseline.
2. `pro.django` or `pro.gin` — application framework and database lifecycle.
3. `pro.capability.<name>` for each resolved capability.
4. `pro.compose` — local production-shaped service topology for the effective set.
5. `pro.kubernetes` when selected/implied.
6. shared and cloud-specific Terraform when selected.

Compose is always generated for local operation. Kubernetes and Terraform are opt-in; Terraform implies Kubernetes and requires AWS, Azure, or GCP.

## Output layers

| Layer | Django/DRF | Go/Gin |
| --- | --- | --- |
| HTTP API | Django + Django REST Framework | Gin router/handlers |
| Persistence | PostgreSQL via Django ORM/migrations | PostgreSQL via migrations and typed query/service code |
| Settings | environment-split Django settings | environment/config package |
| Health | liveness/readiness/startup-aware endpoints | liveness/readiness handlers |
| Worker | Celery when selected | generated Go worker when selected |
| Scheduler | Celery beat when selected | generated Go scheduler when selected |
| Local topology | Docker Compose | Docker Compose |
| Orchestration | optional Kubernetes | optional Kubernetes |
| Cloud baseline | optional Terraform | optional Terraform |

## Operational capabilities

Capabilities can contribute application code, service configuration, infrastructure, or a combination:

- authentication/authorization patch request middleware and domain code;
- Redis, jobs, email, realtime, Kafka, search, and storage add clients plus local services;
- Sentry, Prometheus, OpenTelemetry, ELK, and synthetic monitoring add instrumentation and operational services;
- Nginx adds a Compose/Kubernetes proxy; autoscaling, high availability, and cloud secrets add a Kubernetes HorizontalPodAutoscaler, extra replicas with zone spread and a PodDisruptionBudget, and an ExternalSecret; edge protection (cloud WAF, `edge.tf`), database resilience (zone-redundant PostgreSQL with 35-day point-in-time recovery), and disaster recovery (`disaster-recovery.tf` plus `docs/disaster-recovery.md`) add Terraform resources;
- compliance audit, seed data, load testing, and feature flags add explicit operational tools or APIs.

### Runtime behaviour worth knowing

- **Object storage** runs [Versity Gateway](https://github.com/versity/versitygw) (`versity/versitygw`, Apache-2.0), an S3-compatible server over a directory, in Compose (`object-storage`, `localhost:7070`) and as a Kubernetes StatefulSet. The bucket is a directory created before the gateway starts. Django signs presigned URLs with SigV4 and uses path-style addressing for a custom `S3_ENDPOINT`; Go uses path style too. Point `S3_ENDPOINT` at a managed bucket service for production data.
- **Health**: readiness and startup return `503 {"status": "unavailable"}` when the database or cache check fails, on both stacks. Liveness stays `200`.
- **Local Compose** publishes every port on `127.0.0.1` only, creates the Kafka topic before the API starts (`kafka-init`), and lets Prometheus reach Django as `api`. Nginx hides `/metrics` from public traffic.
- **JWT**: Django issues tokens at `/api/v1/auth/token/`. Go has no user store, so it verifies, rotates (`/api/v1/auth/token/refresh`, single use even under concurrent requests) and revokes (`/api/v1/auth/token/revoke`) tokens that your login handler issues with `auth.IssuePair`. Outside development, the API refuses to start without a 32-character `JWT_SIGNING_KEY`.
- **Social login** ends in a Django session (allauth, login started by `POST`) or, on Go, returns the provider identity. Go needs a 32-character `SESSION_SECRET` outside development and always generates its own OAuth `state`. Neither stack issues an API token after social login, because `social-auth` does not imply `jwt-auth`.
- **Realtime** rooms are public broadcast channels. Django refuses a foreign `Origin` (`ALLOWED_HOSTS`), Go one outside `WEBSOCKET_ORIGINS`. Add an authorization check before accepting the socket for private rooms.
- **Feature flags**: Django uses Waffle (database-managed). Go reads `FEATURE_FLAGS` (`name=true,other=false`) into an OpenFeature in-memory provider, which you can swap for a vendor provider.
- **Observability**: Django serves `/metrics` and traces ASGI requests; Go records `http_requests_total` and `http_request_duration_seconds` by route template and reports handler panics to Sentry with sensitive headers removed.

## Honest boundary

Praxis Pro produces a strong starting repository and executable operational wiring. It cannot prove that a generated application is production-ready for a particular organization. Users still own secret provisioning, cloud account policy, data classification, capacity planning, restore drills, penetration testing, and framework dependency maintenance.

## Authoritative sources

- Pro model: [`cli/src/config/pro.ts`](../cli/src/config/pro.ts)
- Pro validation: [`cli/src/config/schema.ts`](../cli/src/config/schema.ts)
- Resolver: [`cli/src/config/resolver.ts`](../cli/src/config/resolver.ts)
- Core/stack manifests: [`cli/templates/pro.core/`](../cli/templates/pro.core/), [`cli/templates/pro.django/`](../cli/templates/pro.django/), [`cli/templates/pro.gin/`](../cli/templates/pro.gin/)
- Release matrix: [`cli/tests/generator/proMatrix.test.ts`](../cli/tests/generator/proMatrix.test.ts)
