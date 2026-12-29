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

## Application secret

`k8s/base/external-secret.yaml` reads one secret, a JSON object whose properties become the keys
of `praxis-secrets`:

| Cloud | Secret name (`production`) | Created by Terraform | Grant the External Secrets identity |
| --- | --- | --- | --- |
| AWS | `{{projectName}}-production/application` | Yes, without a value (`application_secret_arn`) | `secretsmanager:GetSecretValue` and `DescribeSecret` on it, `kms:Decrypt` on its key |
| Azure | `{{projectName}}-production-application` | No (`application_secret_name`): create it in the Key Vault | `Key Vault Secrets User` |
| Google Cloud | `{{projectName}}-production-application` | Yes, without a value (`application_secret_id`) | `roles/secretmanager.secretAccessor` on it |

Terraform does not create that identity, its permission or the `praxis-cloud-secrets`
`ClusterSecretStore`: set them up with the External Secrets Operator. With
`environment = "staging"`, the names say `staging`: change `key` in your staging overlay.

### The Google Cloud encryption key

The secret is encrypted with a key of this project and stored in `region` only, because a key
encrypts data in its own location. Terraform creates Secret Manager's service agent and lets it
use that key. A new permission can take a minute or more to work: if the first apply says the
service agent has no access to the key, apply again.

### Reaching the Azure Key Vault

The cluster reads the Key Vault through a private endpoint, and the vault is closed to the
internet. To write the secret you need two things, whether you are a person or a pipeline:

- **A network path.** Run the command from inside the virtual network (a self-hosted runner, a VPN
  or a bastion host), or put your fixed public address in `key_vault_allowed_cidrs`, for example
  `["203.0.113.7/32"]`, and apply. Everyone else stays blocked. Empty the list again when you are
  done, if you can. Hosted CI runners have no fixed address, so give them a runner in the network.
- **A role.** Put your Microsoft Entra object ID in `key_vault_operator_object_ids`; it gets
  `Key Vault Secrets Officer` on this vault. Being Owner of the subscription is not enough. The
  identity that runs Terraform must be allowed to create role assignments.

```sh
az keyvault secret set --vault-name "$(basename "$(terraform output -raw key_vault_id)")" \
  --name "$(terraform output -raw application_secret_name)" --file application-secret.json
```

Terraform puts no secret in the vault. Build `database-url` from `database_fqdn`, the user
`appadmin` and `terraform output -raw database_administrator_password`.

## Budget alerts

On AWS and Azure the monthly budget emails `budget_contact_email` (required): AWS at 80 and 100
percent of actual cost, Azure at 80 percent. On Google Cloud the budget exists only when you set
`billing_account_id`, with thresholds at 80 and 100 percent sent to the billing account's
administrators.

Use workload identity from CI rather than static cloud keys. Review every plan, require approval
for production, scan with TFLint and Checkov, and apply immutable image digests separately through
the generated Kubernetes overlay. Database and cluster resources carry deletion safeguards;
removal requires an explicit reviewed lifecycle change.

Rollback application releases through Kubernetes image digests, not by blindly reverting applied
infrastructure. For infrastructure rollback, review a new plan and protect stateful resources from
replacement. Track NAT, managed database, Kubernetes nodes, log retention, backups, and cross-region
transfer as the primary cost controls; check the budget alerts above before the first production apply.

The local `k8s/base` topology contains PostgreSQL and selected stateful services for a standalone
cluster. In cloud environments, point application secrets and configuration at the managed
Terraform outputs and omit those local StatefulSets in your production Kustomize overlay.
