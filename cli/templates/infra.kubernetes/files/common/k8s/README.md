# Kubernetes operations

Render and review the exact deployment before applying it:

```sh
kubectl kustomize k8s/base
kubectl apply --server-side -k k8s/base
kubectl rollout status deployment/api -n {{projectName}}
```

The workloads intentionally reference a `praxis-secrets` Secret but never generate secret
values. Before deployment, create that Secret through your approved secret-delivery process.
{{kubernetesSecretsNote}} Selected integrations can additionally require Sentry, object-storage, or other
capability keys documented in `.env.example`.

The same Secret also needs `database-password`: the in-cluster PostgreSQL in
`base/postgres.yaml` sets it as the password of its `app` user, so a `database-url` that points
at it (host `postgres`, database `app`) carries the same password.

When Cloud Secrets is selected, install the External Secrets Operator and configure the
`praxis-cloud-secrets` `ClusterSecretStore` for the selected cloud. The generated
`ExternalSecret` then materializes `praxis-secrets`; do not also create it manually.

The `ExternalSecret` reads one secret from that store, named by `key` in
`base/external-secret.yaml`. Its value is a JSON object with one property for each key above,
for example `{"database-url": "..."}`. With Terraform the name matches its `production`
environment (see `infra/terraform/README.md`). Without Terraform, create the secret under that
name, or change `key` to the secret you have; the name has no `/`, so AWS, Azure and Google
Cloud accept it. Give the store's identity permission to read that secret only.

Images default to `ghcr.io/your-org/{{projectName}}:latest`. Replace this through a Kustomize
overlay or `kustomize edit set image`; immutable digests are recommended for production.

Use a dedicated namespace, inspect resource requests and limits against measured load, and run
policy, image, and manifest scanning in CI before applying changes. For rollback, run
`kubectl rollout undo deployment/api -n {{projectName}}` and verify readiness before restoring
traffic.

Only the API has a network policy (`NetworkPolicy` in `network-policy.yaml`): ingress from the ingress controller and the
project's pods, egress to DNS and the project's pods. Add the egress rules your managed services need, and
policies for the other workloads you keep. For disaster recovery, keep manifests and immutable image digests in the
release record, restore managed data first, apply the reviewed overlay in the recovery region, then
shift traffic only after startup/readiness probes and application smoke tests pass.
