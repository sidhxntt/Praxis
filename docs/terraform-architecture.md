# Terraform architecture for AWS, Azure, and GCP

Terraform is an optional infrastructure choice for every server backend (Express, Django, Gin). Its files are the same for every stack (`infra.terraform.shared` and one `infra.terraform.<cloud>`); in a full-stack workspace they sit in `backend/infra/terraform`. Selecting it requires an explicit cloud and implies Kubernetes, autoscaling, high availability, edge protection, database resilience, and cloud secrets. Edge protection, database resilience, and disaster recovery in turn imply Terraform, because their output is cloud infrastructure.

## Output model

```text
infra/terraform/
  README.md
  versions.tf
  variables.tf
  main.tf
  outputs.tf
  backend.example.hcl
  cache.tf       # when Redis capability requires managed cache
  storage.tf     # when object storage is selected
  search.tf      # when search is selected
  edge.tf        # edge protection: WAF / Cloud Armor / WAF policy and Front Door
  disaster-recovery.tf  # when multi-region disaster recovery is selected
```

`infra.terraform.shared` contributes lifecycle guidance common to all clouds. Exactly one of `infra.terraform.aws`, `.azure`, or `.gcp` owns provider-specific resources.

## Cloud ownership

| Concern | AWS | Azure | GCP |
| --- | --- | --- | --- |
| Provider foundation | AWS provider/network/cluster/registry | AzureRM resource group/network/cluster/registry | Google project/network/cluster/registry |
| Managed database | provider-native PostgreSQL service | provider-native PostgreSQL service | Cloud SQL PostgreSQL |
| Cache/storage/search | conditional provider services/files | conditional provider services/files | conditional provider services/files |
| Secrets | provider secret service contract | provider secret service contract | provider secret service contract |

Exact resources and variables are authoritative in the generated `.tf` files; the Wiki describes ownership, not a promise of every cloud SKU.

## Lifecycle boundary

1. Configure remote state from `backend.example.hcl` using organization-owned credentials.
2. Run `terraform init`, validation, plan, review, and apply through the organization's workflow.
3. Build/push the generated application image separately.
4. Supply Terraform outputs to the Kubernetes deployment/secrets workflow.
5. Apply Kubernetes resources separately.
6. Run application migrations through an explicit job/process.

Terraform must not silently create credentials, execute migrations, or deploy application manifests. State, IAM policy, cost controls, backup/restore drills, and production review remain operator responsibilities.

## Secrets

Terraform creates the place for the application secret and never its value: AWS Secrets Manager and Google Secret Manager get an empty secret, and on Azure you create the secret in the Key Vault.

On Google Cloud the secret, and the storage bucket when there is one, are encrypted with the project's Cloud KMS key. Three things must hold, and `terraform validate` checks none of them: the key is in the location of the data it encrypts (a regional key, so the secret has one user-managed replica in `region`; automatic replication needs a key in `global`), the service's own agent exists (`google_project_service_identity` from `google-beta` for Secret Manager, the `google_storage_project_service_account` data source for Cloud Storage), and the agent has `roles/cloudkms.cryptoKeyEncrypterDecrypter` on the key before the resource is created.

On Azure the vault has a private endpoint in its own subnet and the `privatelink.vaultcore.azure.net` zone linked to the network, so pods read it without leaving the network. The firewall denies everything else. `key_vault_allowed_cidrs` (empty by default, ranges of /24 or smaller) admits named public addresses, and `key_vault_operator_object_ids` gives named identities `Key Vault Secrets Officer`. The template must not declare `azurerm_key_vault_secret`, `_key` or `_certificate`: the provider writes them through the vault's own address, which refuses a machine outside the network, so `terraform apply` would fail for most people. `cli/tests/generator/proTerraform.test.ts` checks this.

## What is left for you

Praxis never runs Terraform and needs no cloud account to generate it. You provide the account and credentials, the remote state storage and lock, the address for budget alerts (`budget_contact_email` on AWS and Azure), and the review of every plan before you apply it. The files are a starting point, checked with `validate`, tflint and Checkov but not applied to a real cloud. Serverless projects have no Terraform output.

## Capability coupling

Conditional cache/storage/search files are selected from the resolved capability set. Cloud secrets connect Kubernetes secret references to the provider's secret service. Database resilience patches the managed PostgreSQL to zone-redundant operation with 35 days of point-in-time recovery (on GCP, 35 retained backups and 7 days of transaction logs for point-in-time recovery). Disaster recovery adds `dr_region` (`dr_location` on Azure) and copies the database to it (replicated automated backups on AWS, geo-redundant backups on Azure, a cross-region read replica on GCP), replicates images on AWS (ECR replication) and Azure (registry geo-replication), and writes a restore runbook to `docs/disaster-recovery.md`. Application transaction and retry semantics remain framework code concerns.

## Authoritative sources and tests

- Shared: [`cli/templates/infra.terraform.shared/`](../cli/templates/infra.terraform.shared/)
- Clouds: [`infra.terraform.aws/`](../cli/templates/infra.terraform.aws/), [`infra.terraform.azure/`](../cli/templates/infra.terraform.azure/), [`infra.terraform.gcp/`](../cli/templates/infra.terraform.gcp/)
- Matrix: [`cli/tests/generator/proMatrix.test.ts`](../cli/tests/generator/proMatrix.test.ts)
- Validation: [`cli/scripts/runtime/infra.mjs`](../cli/scripts/runtime/infra.mjs) runs `terraform fmt -check`, `init -backend=false`, `validate`, tflint with each cloud's ruleset (failing on warnings) and Checkov for every cloud, then scans the whole project with its generated `.checkov.yaml` as its CI does (see [Testing](testing.md#generated-infrastructure-and-determinism)). Nothing is applied to a real cloud.
