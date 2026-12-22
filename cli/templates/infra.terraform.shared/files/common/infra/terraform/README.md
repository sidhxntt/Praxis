# Terraform operations

This directory provisions managed Kubernetes, PostgreSQL, registry, secret management, edge
protection (`edge.tf`), observability foundations, and only the optional services selected in
Praxis. Database resilience (zone-redundant PostgreSQL with 35 days of point-in-time recovery)
is set on the database in `main.tf`. When multi-region disaster recovery is selected,
`disaster-recovery.tf` copies the database to a second region (replicated backups on AWS,
geo-redundant backups on Azure, a cross-region replica on GCP) and, on AWS and Azure, replicates
the container images too; `docs/disaster-recovery.md` describes the restore.

Create the encrypted remote state storage and locking mechanism separately, copy the relevant values from
`backend.example.hcl`, then initialize without committing state credentials:

```sh
terraform init -backend-config=backend.example.hcl
terraform fmt -check -recursive
terraform validate
terraform plan -out=tfplan
terraform show -json tfplan > tfplan.json
```

Use workload identity from CI rather than static cloud keys. Review every plan, require approval
for production, scan with TFLint and Checkov, and apply immutable image digests separately through
the generated Kubernetes overlay. Database and cluster resources carry deletion safeguards;
removal requires an explicit reviewed lifecycle change.

Rollback application releases through Kubernetes image digests, not by blindly reverting applied
infrastructure. For infrastructure rollback, review a new plan and protect stateful resources from
replacement. Track NAT, managed database, Kubernetes nodes, log retention, backups, and cross-region
transfer as the primary cost controls; configure budget alerts before the first production apply.

The local `k8s/base` topology contains PostgreSQL and selected stateful services for a standalone
cluster. In cloud environments, point application secrets and configuration at the managed
Terraform outputs and omit those local StatefulSets in your production Kustomize overlay.
