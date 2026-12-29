# Terraform operations

This directory provisions managed Kubernetes, PostgreSQL, registry, secret management, edge
protection (`edge.tf`, off until you set its variable), observability foundations, and only the
optional services selected in Praxis. Database resilience (zone-redundant PostgreSQL with 35 days
of backups) is set on the database in `main.tf`. When multi-region disaster recovery is selected,
`disaster-recovery.tf` copies the database to a second region (replicated backups on AWS,
geo-redundant backups on Azure, a cross-region replica on GCP) and, on AWS and Azure, replicates
the container images too; `docs/disaster-recovery.md` describes the restore.

With database resilience, AWS and Azure can restore to any moment of the last 35 days. Google Cloud
keeps 35 daily backups and can restore to any moment of the last 7 days, the most its Enterprise
edition allows; Enterprise Plus allows 35 and costs more.

Create the encrypted remote state storage and locking mechanism separately, copy the relevant values from
`backend.example.hcl`, then initialize without committing state credentials:

```sh
terraform init -backend-config=backend.example.hcl
terraform fmt -check -recursive
terraform validate
terraform plan -out=tfplan
terraform show -json tfplan > tfplan.json
```

## Google Cloud: before and after the first apply

The project needs billing, and two APIs that Terraform itself uses to enable the others:

```sh
gcloud services enable serviceusage.googleapis.com cloudresourcemanager.googleapis.com --project <project_id>
```

A newly enabled API or a new permission can take a few minutes to work. If the first apply says that
an API is disabled or a permission is missing, wait and apply again.

Take `database-url` from `terraform output -raw database_url`, which has the password encoded for a
URL. The database accepts only TLS, which an Express API has to ask for: add
`?uselibpqcompat=true&sslmode=require` to the end. With Redis, use `cache_address`, `cache_password`
and `cache_ca_certificate`; it accepts only TLS (`rediss://`).

## Reaching the Kubernetes API

On AWS and Google Cloud the cluster's API answers only the network Terraform creates. To use
`kubectl` from outside, put your fixed public address in `cluster_api_allowed_cidrs`, for example
`["203.0.113.7/32"]`, and apply. Everyone else stays blocked. Hosted CI runners have no fixed address,
so give them a runner in the network. On AWS that runner needs the security group in the output
`cluster_security_group_id`, and whoever ran the first apply is the cluster's only administrator
until you add others with an EKS access entry.

On Azure the API has a public address, and what protects it is sign-in: it admits nobody until you name
them in `cluster_admin_object_ids`.

### Signing in to the Azure cluster

The cluster has no local accounts: everyone signs in with Microsoft Entra ID. Put the object IDs of
the people, groups or pipelines that run `kubectl` in `cluster_admin_object_ids`. Being Owner of the
subscription is not enough, and while the list is empty every `plan` and `apply` warns. Then, with
[kubelogin](https://azure.github.io/kubelogin/) installed:

```sh
az aks get-credentials --resource-group "$(terraform output -raw cluster_name)" \
  --name "$(terraform output -raw cluster_name)"
kubelogin convert-kubeconfig -l azurecli
```

The first command works because the resource group has the cluster's name.

## Images and nodes

The nodes are x86 on every cloud. CI's images match. On an Apple Silicon or other ARM machine, build
yours with `docker build --platform linux/amd64`.

On AWS, build `database-url` as `postgresql://app:<password>@<database_endpoint>/app`. RDS keeps the
password in the Secrets Manager secret `database_secret_arn`, and it can hold characters that break a
URL. This prints it encoded:

```sh
aws secretsmanager get-secret-value --secret-id "$(terraform output -raw database_secret_arn)" \
  --query SecretString --output text | jq -r '.password | @uri'
```

RDS accepts only TLS from PostgreSQL 15 on, so an Express API adds
`?uselibpqcompat=true&sslmode=require` to the end. With Redis, use `cache_address`; it accepts only TLS
(`rediss://`).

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
use that key.

### Reaching the Azure Key Vault

The cluster reads the Key Vault through a private endpoint, and the vault is closed to the
internet. To write the secret you need two things, whether you are a person or a pipeline:

- **A network path.** Run the command from inside the virtual network (a self-hosted runner, a VPN
  or a bastion host), or put your fixed public address in `key_vault_allowed_cidrs`, for example
  `["203.0.113.7/32"]`, and apply. Everyone else stays blocked. Empty the list again when you are
  done, if you can. Hosted CI runners have no fixed address, so give them a runner in the network.
- **A role.** Put your Microsoft Entra object ID in `key_vault_operator_object_ids`; it gets
  `Key Vault Secrets Officer` on this vault. Being Owner of the subscription is not enough. The
  identity that runs Terraform creates role assignments and a lock, so it needs Owner, or
  Contributor and User Access Administrator.

```sh
az keyvault secret set --vault-name "$(basename "$(terraform output -raw key_vault_id)")" \
  --name "$(terraform output -raw application_secret_name)" --file application-secret.json
```

Delete `application-secret.json` afterwards and never commit it. Terraform puts no secret in the
vault. Take `database-url` from `terraform output -raw database_url`, which has the password encoded
for a URL.

### Pushing images to the Azure registry

The nodes pull from `registry_url` through a private endpoint. Pushing needs the same two things as
the vault: a network path (a runner inside the virtual network, or your fixed public address in
`registry_allowed_cidrs`) and a role (your object ID in `registry_pusher_object_ids`, which gives
`AcrPush` on this registry). Then sign in and push:

```sh
az acr login --name "$(terraform output -raw registry_url)"
```

## Edge protection

The API has no public address until you turn edge protection on. Then its only public address is a
load balancer with a web application firewall on it, over HTTPS. Until then every `plan` and
`apply` warns that edge protection is off.

| Cloud | Set | What is created | Main cost |
| --- | --- | --- | --- |
| AWS | `edge_certificate_arn`: an ACM certificate for your domain, in the same region | An Application Load Balancer with AWS WAF, forwarding to port 30080 of the private nodes | Load balancer, web ACL and requests |
| Azure | `edge_certificate_name`: a certificate you imported into the Key Vault | An Application Gateway (WAF_v2) with a firewall policy, forwarding to an internal load balancer | The gateway, about 270 US dollars a month before traffic |
| Google Cloud | `edge_domain`: your domain | A Cloud Armor policy, an address and a certificate; GKE builds the load balancer from the `api-edge` Ingress | Load balancer, policy and requests |

1. On Azure, apply once without the variable, then import the certificate (a PFX file) with
   `az keyvault certificate import`. "Reaching the Azure Key Vault" says how to get access.
2. Set the variable, apply, and deploy `k8s/base`. The `api-edge` Service in
   `k8s/base/service.yaml` is the other half of the connection.
3. Point your domain at the `edge_address` output. Google issues its certificate only after that,
   which can take an hour.
4. Tell the API its domain where it checks one (`ALLOWED_HOSTS` on Django).

To turn it off again on AWS, first set `enable_deletion_protection = false` on the load balancer in
`edge.tf` and apply.

If an Azure apply says the gateway cannot read the certificate, wait a few minutes and apply
again: a new role takes time to work.

Requests cannot go around the firewall: the nodes and pods have no public address, and only the
load balancer may reach the port behind it. That stays true only while you add no other way in: a
public `LoadBalancer` Service or an ingress controller of your own is not behind this firewall.
With the nginx capability, nginx stays inside the cluster.

The firewall blocks `/metrics`, common attacks and known malicious requests. It inspects the first
8 KB of a body on AWS and the first 128 KB on Azure. Test your API's real requests against it before
you send users there, and add exclusions for the ones it blocks by mistake.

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
