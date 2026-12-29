# Kubernetes architecture

Kubernetes output (`infra.kubernetes`) is chosen for any server backend (Express, Django, Gin) or implied by Terraform, autoscaling, high availability and cloud secrets. It expresses workload-level deployment concerns for the chosen stack and resolved capabilities, from one set of manifests whose stack differences are parameters (`cli/src/composer/infrastructure.ts`): the container port, the user the image runs as, the migrate init container, the API's `praxis-secrets` values, the probe headers, resources, and the worker, scheduler and seed commands. The probe paths, `/api/v1/health/{live,ready,startup}`, are the same on every stack. In a full-stack workspace the manifests are in `backend/k8s`, beside the code the backend CI scans.

## Base resources

The base includes namespace, service account, API Service/Deployment, ConfigMap, network policy, PostgreSQL, and Kustomize assembly. Migrations run in a `migrate` init container of the API Deployment: Django runs `manage.py migrate` from the API image, Go runs the API image's `/migrate` binary, which has the SQL files embedded, and Express runs `prisma migrate deploy` from its `praxis-migrate` image (the Dockerfile's `migrate` target, `ghcr.io/your-org/<name>-migrate`). Pods run as numeric non-root users (Django uid 10001, Go and Express 65532; the ELK log forwarder alone runs as root, to read node log files), mount no service account token unless they call the API, and set resources and security contexts, init containers and tool Jobs included. The Express API reads `database-url` and its auth provider's keys (`jwt-signing-key`, the Clerk or the Supabase keys) from `praxis-secrets`. The API image is the placeholder `ghcr.io/your-org/<name>:latest`; replace it with a digest at release (`k8s/README.md`).

## Capability resources

- background jobs add a worker Deployment;
- scheduled jobs add a scheduler workload;
- seed and load testing add tool Jobs under `k8s/tools/`;
- Redis, search, object storage (Versity Gateway as a StatefulSet), Prometheus, OpenTelemetry, ELK, and synthetic monitoring (a blackbox exporter) add their services/configuration;
- autoscaling adds an HPA;
- high availability adds extra replicas with zone spread and a PodDisruptionBudget;
- cloud secrets adds an ExternalSecret contract that reads one secret, `<name>-production-application` (`<name>-production/application` with Terraform on AWS), matching the Terraform names;
- Nginx adds traffic-facing resources.

```mermaid
flowchart LR
    Kustomize --> API[API Deployment]
    Kustomize --> Worker[optional Worker]
    Kustomize --> Scheduler[optional Scheduler]
    Kustomize --> Jobs[optional seed/load Jobs in k8s/tools]
    API --> Migrate[migrate init container]
    API --> Service
    API --> Config[ConfigMap and Secrets]
    API --> Managed[database/cache/integrations]
    HPA --> API
    PDB --> API
```

## Probes and shutdown

Liveness detects a stuck process; readiness prevents traffic before dependencies are usable. Termination grace and application signal handling must agree so requests drain before clients/pools close. Workers and schedulers serve no HTTP probes; the worker has its own termination grace period (60 seconds against the API's 45), and the scheduler keeps the Kubernetes default.

## What is left for you

Praxis writes manifests and applies none of them.

- Push your images and replace the placeholders (`ghcr.io/your-org/<name>`), preferably with digests.
- Create the `praxis-secrets` Secret (with cloud secrets: install the External Secrets Operator and configure the `praxis-cloud-secrets` store). Praxis never writes secret values.
- Without Terraform, add your own Ingress or load balancer, domain and TLS certificate: none is generated. With Terraform, `service.yaml` has the `api-edge` Service for the public load balancer that [edge protection](terraform-architecture.md#edge-protection) creates, and the network policy admits that load balancer instead of the `ingress-nginx` namespace.
- Only the API has a network policy. Add egress rules for your managed services, and policies for other workloads.
- The in-cluster PostgreSQL suits a standalone cluster. In a cloud, point the app at the managed database and leave the local stateful services out in your own overlay.
- Check resource requests, limits and replica counts against measured load.

The generated `k8s/README.md` has the commands. Serverless projects have no Kubernetes output.

## Cloud relationship

Terraform may provision a cluster, registry, networking, managed database/cache/storage/search, and secret backends. Kubernetes manifests deploy workloads into that foundation and reference endpoints/credentials supplied through deployment configuration. Terraform does not automatically apply Kustomize, and Kubernetes does not own cloud resource creation.

## Authoritative sources and tests

- Module: [`cli/templates/infra.kubernetes/`](../cli/templates/infra.kubernetes/), parameters in [`cli/src/composer/infrastructure.ts`](../cli/src/composer/infrastructure.ts)
- Tests: [`cli/tests/generator/infraTemplates.test.ts`](../cli/tests/generator/infraTemplates.test.ts)
- Capability closure: [`cli/src/config/capabilities.ts`](../cli/src/config/capabilities.ts)
- Matrix: [`cli/tests/generator/proMatrix.test.ts`](../cli/tests/generator/proMatrix.test.ts)
- Validation: [`cli/scripts/runtime/infra.mjs`](../cli/scripts/runtime/infra.mjs) renders `k8s/base` with Kustomize, checks it and `k8s/tools` with `kubeconform -strict`, and scans them with Checkov, then scans the whole project with its generated `.checkov.yaml` as its CI does (see [Testing](testing.md#generated-infrastructure-and-determinism)). Workloads that Praxis accepts a finding for carry a `checkov.io/skipN` annotation with the reason
