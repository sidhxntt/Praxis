# Operations

## Deployment and rollback

Use readiness for traffic admission, liveness only for process recovery, and startup while the API starts. Run migrations as a reviewed one-shot operation before rolling out application replicas: the image's `/migrate` command (Compose's `migrate` service, the Kubernetes migrate init container) applies `db/migrations` and exits; the API never migrates at start. Deploy immutable image digests with a rolling or canary strategy. Record the previous digest and migration compatibility before release; roll back the workload only when the database change is backward compatible.

## Shutdown

On SIGTERM or SIGINT the API marks itself not ready, stops accepting connections, drains in-flight requests for up to `SHUTDOWN_DRAIN_TIMEOUT_MS`, stops workers, then closes its adapters in reverse order, each within `SHUTDOWN_TASK_TIMEOUT_MS`, and exits 0. A second signal is logged and does not start a second shutdown. Give the orchestrator a termination grace period longer than the two timeouts together. On Kubernetes the API container's preStop hook waits 5 seconds before the signal (the kubelet's sleep action: the distroless image has no shell), so the Service stops routing to the pod before it drains; the Deployment's 45-second termination grace period covers the wait, the drain and the adapters' stops.

## Backup, restore, and disaster recovery

Enable encrypted PostgreSQL backups and point-in-time recovery. Perform a restore into an isolated environment at least quarterly, verify row counts and application smoke tests, and retain the evidence. Define recovery-time and recovery-point objectives, owners, communication paths, DNS/traffic failover, and a disaster recovery exercise schedule. Never treat an untested backup as recoverable.

## Secrets and access

Deliver secrets from an approved secret manager. Practice secret rotation for database, JWT, OAuth, SMTP, object-storage, Kafka, and observability credentials; support overlap windows where providers permit. Review production access quarterly and after role changes. `.env.example` lists variable names; secret values (passwords, keys, tokens, connection strings with credentials) are blank or placeholders that production refuses, and it must never contain real credentials. Production also refuses signing keys and secrets under 32 characters, `*` CORS and debug logging.

## Scaling and cost

Measure latency, saturation, queue depth, database connections (`DATABASE_POOL_MAX` per instance), and error rate before changing replicas or limits. The rate limits keep their counters per instance unless a shared store is configured. Validate autoscaling under load and budget for stateful managed services, log retention, cross-region transfer, NAT, and backup storage.

## Production-readiness checklist

- CI formatting, static analysis, the architecture check, tests (unit and integration against PostgreSQL), Gitleaks, govulncheck, gosec, Trivy, Checkov, and Syft gates pass.
- Alerts, dashboards, synthetic checks, audit retention, and on-call ownership are verified.
- Backup restore, rollback, secret rotation, capacity, and disaster recovery procedures were exercised.
- Kubernetes policies and Terraform plans received independent review.
- The SBOM, image digest, configuration, migration version, and release approval are retained.
