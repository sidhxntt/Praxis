# Kubernetes architecture

Kubernetes output is selected through the Praxis Pro `kubernetes` capability or implied by Terraform. It expresses workload-level deployment concerns for the chosen stack and resolved capabilities.

## Base resources

The base includes namespace, service account, API Service/Deployment, ConfigMap, network policy, PostgreSQL, and Kustomize assembly. Django and Go overlays provide stack-specific commands, probes, configuration, and migrations, which run in a `migrate` init container of the API Deployment. Pods run as numeric non-root users (Django uid 10001, Go 65532), mount no service account token unless they call the API, and set resources and security contexts, init containers and tool Jobs included. The API image is the placeholder `ghcr.io/your-org/<name>:latest`; replace it with a digest at release (`k8s/README.md`).

## Capability resources

- background jobs add a worker Deployment;
- scheduled jobs add a scheduler workload;
- seed and load testing add tool Jobs under `k8s/tools/`;
- Redis, search, object storage (Versity Gateway as a StatefulSet), Prometheus, OpenTelemetry, ELK, and synthetic monitoring (a blackbox exporter) add their services/configuration;
- autoscaling adds an HPA;
- high availability adds extra replicas with zone spread and a PodDisruptionBudget;
- cloud secrets adds an ExternalSecret contract;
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

Liveness detects a stuck process; readiness prevents traffic before dependencies are usable. Termination grace and application signal handling must agree so requests drain before clients/pools close. Workers and schedulers serve no HTTP probes; they have their own termination grace period (60 seconds against the API's 45).

## Cloud relationship

Terraform may provision a cluster, registry, networking, managed database/cache/storage/search, and secret backends. Kubernetes manifests deploy workloads into that foundation and reference endpoints/credentials supplied through deployment configuration. Terraform does not automatically apply Kustomize, and Kubernetes does not own cloud resource creation.

## Authoritative sources and tests

- Module: [`cli/templates/pro.kubernetes/`](../cli/templates/pro.kubernetes/)
- Capability closure: [`cli/src/config/pro.ts`](../cli/src/config/pro.ts)
- Matrix: [`cli/tests/generator/proMatrix.test.ts`](../cli/tests/generator/proMatrix.test.ts)
- Validation: [`cli/scripts/runtime/infra.mjs`](../cli/scripts/runtime/infra.mjs) renders `k8s/base` with Kustomize, checks it and `k8s/tools` with `kubeconform -strict`, and scans them with Checkov, then scans the whole project with its generated `.checkov.yaml` as its CI does (see [Testing](testing.md#generated-infrastructure-and-determinism)). Workloads that Praxis accepts a finding for carry a `checkov.io/skipN` annotation with the reason
