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
  search.tf      # when search is selected: the EBS driver on AWS, a note elsewhere
  edge.tf        # edge protection: the public load balancer and its firewall, off until its variable is set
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

## Order of a first apply on Google Cloud

`terraform validate` cannot see these, and each one stops an apply. The tests in `cli/tests/generator/proTerraform.test.ts` keep them.

1. `google_project_service` reads the project through the Cloud Resource Manager API, so that API and Service Usage are enabled by hand first. Terraform enables the rest, and everything waits for that.
2. The network gets private services access (`10.30.0.0/16` and a service networking connection). Cloud SQL, its replica and Redis have an explicit `depends_on` on the connection, because no attribute refers to it.
3. Cloud NAT, the nodes' service account and its two roles exist before the node pool.
4. Cloud SQL names `edition = "ENTERPRISE"`: PostgreSQL 16 and later default to Enterprise Plus, which has no `db-custom` machine types. Enterprise keeps 7 days of transaction logs.
5. The cluster's API admits `10.0.0.0/8` and the ranges in `cluster_api_allowed_cidrs`.

On AWS the order is simpler: the network with its NAT gateways, then the cluster, then the nodes, which wait for the private routes. The nodes are x86, because CI builds x86 images. The VPC CNI add-on then turns network policies on, which EKS leaves off.

The API's network policy is enforced on both clouds, so it names what the API may reach: DNS, the project's own pods, and the managed PostgreSQL and Redis. The Kubernetes API is private on both: `cluster_api_allowed_cidrs`, empty by default, admits named addresses. The nodes use the private endpoint and this Terraform never calls the Kubernetes API, so a first apply works while it is closed. On EKS two more rules hold for network policies: a Service's port equals its container port, and a Service that a `podSelector` rule should open has every label of that rule in its own selector ([AWS](https://docs.aws.amazon.com/eks/latest/userguide/cni-network-policy.html)). Services without a cluster IP (`clusterIP: None`) are not affected.

`cli/scripts/runtime/terraform-tests/gcp.offline.tftest.hcl` and `aws.offline.tftest.hcl` plan the module with the real providers, a credential that is not one and no network. They find what mocks hide, such as a cluster name over 40 characters.

## Secrets

Terraform creates the place for the application secret and never its value: AWS Secrets Manager and Google Secret Manager get an empty secret, and on Azure you create the secret in the Key Vault.

Object storage follows how the generated API signs in. All three stacks use AWS's SDK: static keys when `S3_ACCESS_KEY` and `S3_SECRET_KEY` are set, and the SDK's own chain when they are empty. On AWS that chain finds the role of the API's service account (EKS Pod Identity), so there are no keys. On Google Cloud the SDK cannot use workload identity, only an HMAC key, so Terraform creates the service account and its bucket roles and the user creates the key: `google_storage_hmac_key` would store the secret in the state.

On Google Cloud the secret, and the storage bucket when there is one, are encrypted with the project's Cloud KMS key. Three things must hold, and `terraform validate` checks none of them: the key is in the location of the data it encrypts (a regional key, so the secret has one user-managed replica in `region`; automatic replication needs a key in `global`), the service's own agent exists (`google_project_service_identity` from `google-beta` for Secret Manager, the `google_storage_project_service_account` data source for Cloud Storage), and the agent has `roles/cloudkms.cryptoKeyEncrypterDecrypter` on the key before the resource is created.

On Azure the vault has a private endpoint in its own subnet and the `privatelink.vaultcore.azure.net` zone linked to the network, so pods read it without leaving the network. The firewall denies everything else. `key_vault_allowed_cidrs` (empty by default, ranges of /24 or smaller) admits named public addresses, and `key_vault_operator_object_ids` gives named identities `Key Vault Secrets Officer`. The template must not declare `azurerm_key_vault_secret`, `_key` or `_certificate`: the provider writes them through the vault's own address, which refuses a machine outside the network, so `terraform apply` would fail for most people. `cli/tests/generator/proTerraform.test.ts` checks this.

## Access on Azure

Every Azure service that holds data is closed to the internet and has a private endpoint in the `private-endpoints` subnet, with its `privatelink` DNS zone linked to the network: the Key Vault, the container registry, Managed Redis and Blob Storage. PostgreSQL has a delegated subnet instead. The API's network policy admits those two subnets.

- **Terraform must never need a service's own address.** It runs outside the network. So `versions.tf` sets `data_plane_available = false` for storage accounts, the container is created by `storage_account_id`, and the vault rule above holds.
- **Ways in are named and empty by default.** `key_vault_allowed_cidrs` and `registry_allowed_cidrs` admit public addresses; `key_vault_operator_object_ids`, `registry_pusher_object_ids` and `cluster_admin_object_ids` give roles. The cluster has no local accounts, so a Terraform `check` warns while nobody administers it.
- **Roles between the services** are created with them: the nodes pull images (`AcrPull`), and the cluster's identity manages its node subnet (`Network Contributor`).
- **Names.** The registry, vault, storage, PostgreSQL and Redis names are shared by all Azure customers, so they end in six characters derived from the subscription and environment (`compact_name`, `unique_name` in `main.tf`).
- **What Azure accepts changes.** The defaults for the region (zone-redundant PostgreSQL), the Kubernetes version and the Redis service were wrong within a year without a line changing here. Check them against Microsoft's pages, linked in `variables.tf`, before a release.

`cli/scripts/runtime/terraform-tests/azure.tftest.hcl` plans these with mocked providers, and `azure.offline.tftest.hcl` plans them with the real one (`<cloud>.disaster-recovery.tftest.hcl` plans each cloud's recovery deployment). That provider needs a token before it plans anything, so `infra.mjs` answers for a managed identity on this machine with a token that opens nothing.

## Edge protection

A generated deployment has no public address of its own: the nodes and pods are private and the `api` Service is a `ClusterIP`. So a firewall has nothing to attach to unless the template also adds the way in. `edge.tf` therefore creates both together or neither, on one variable. A Terraform `check` block warns on every plan and apply while it is off, because Terraform always implies edge protection and the user may not have asked for it.

| | AWS | Azure | Google Cloud |
| --- | --- | --- | --- |
| Variable | `edge_certificate_arn` | `edge_certificate_name` | `edge_domain` |
| Public entry point | Application Load Balancer, port 443 | Application Gateway WAF_v2, port 443 | HTTPS load balancer that GKE builds from the `api-edge` Ingress |
| Firewall and how it is attached | AWS WAF, `aws_wafv2_web_acl_association` | WAF policy, `firewall_policy_id` | Cloud Armor, by name from the `BackendConfig` |
| Way to the API | `api-edge` `NodePort` 30080, nodes in the target group | `api-edge` internal load balancer at `10.10.19.10` | `api-edge` network endpoint group, straight to the pods |
| Why it cannot be bypassed | The node port accepts only the load balancer's security group | The address is private to the network | The pods are private; the network policy admits Google's proxies |

The Kubernetes half is added to `k8s/base/service.yaml`, `network-policy.yaml` and (Google Cloud) `configmap.yaml` by patches in the cloud modules' manifests. The two halves meet in a port, an address or names, which `cli/tests/generator/infraTemplates.test.ts` compares.

- **The other order is safe.** Without the Terraform half, the AWS node port is unreachable, the Azure Service stays pending and GKE reports an error and builds no load balancer.
- **Client addresses.** The API reads `X-Forwarded-For` from `TRUSTED_PROXIES`. The Azure gateway writes `address:port` and Google adds its own public address, and either would break rate limits by client, so both are set to send the client's address alone.
- **Azure takes two applies**, because the certificate is imported into the Key Vault that the first one creates.
- **A user can still go around it** with a public `LoadBalancer` Service or an ingress controller of their own. AWS WAF and Application Gateway policies cannot attach to the network load balancers those create, so the generated README says so instead.

## What is left for you

Praxis never runs Terraform and needs no cloud account to generate it. You provide the account and credentials, the remote state storage and lock, the address for budget alerts (`budget_contact_email` on AWS and Azure), and the review of every plan before you apply it. The files are a starting point, checked with `validate`, tflint and Checkov but not applied to a real cloud. Serverless projects have no Terraform output.

## Capability coupling

Conditional cache/storage/search files are selected from the resolved capability set. Search is Elasticsearch in the cluster on every cloud; Terraform adds only what its disk needs, which on EKS is the EBS CSI driver. Terraform must not use the `kubernetes` or `helm` providers: `kubernetes_manifest` needs the cluster's API at plan time, and the same apply creates the cluster. Cloud secrets connect Kubernetes secret references to the provider's secret service. Database resilience patches the managed PostgreSQL to zone-redundant operation with 35 days of point-in-time recovery (on GCP, 35 retained backups and 7 days of transaction logs for point-in-time recovery). Disaster recovery adds `dr_region` (`dr_location` on Azure) and copies the database to it (replicated automated backups on AWS, geo-redundant backups on Azure, a cross-region read replica on GCP), replicates images on AWS (ECR replication) and Azure (registry geo-replication), and writes a restore runbook to `docs/disaster-recovery.md`. On every cloud the recovery is a second deployment in the same account, subscription or project: `recovery = true` ends its names in `-rec`, because names such as an IAM role's, a resource group's or a Google network's can be used only once. On AWS, Terraform restores the replicated backup (`recovery_backup_arn`) into the new network. On Google Cloud the data moves by backup and restore, because private services access connects a database to one network only. On Azure the guide restores the geo-redundant backup into the new network with `az`, and Terraform's own server there has no standby, because the paired region may refuse new zone-redundant servers. Application transaction and retry semantics remain framework code concerns.

## Authoritative sources and tests

- Shared: [`cli/templates/infra.terraform.shared/`](../cli/templates/infra.terraform.shared/)
- Clouds: [`infra.terraform.aws/`](../cli/templates/infra.terraform.aws/), [`infra.terraform.azure/`](../cli/templates/infra.terraform.azure/), [`infra.terraform.gcp/`](../cli/templates/infra.terraform.gcp/)
- Matrix: [`cli/tests/generator/proMatrix.test.ts`](../cli/tests/generator/proMatrix.test.ts)
- Validation: [`cli/scripts/runtime/infra.mjs`](../cli/scripts/runtime/infra.mjs) runs `terraform fmt -check`, `init -backend=false`, `validate`, tflint with each cloud's ruleset (failing on warnings) and Checkov for every cloud, then scans the whole project with its generated `.checkov.yaml` as its CI does (see [Testing](testing.md#generated-infrastructure-and-determinism)). Nothing is applied to a real cloud.
