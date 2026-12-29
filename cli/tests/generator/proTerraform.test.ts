import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { CloudProvider, ProCapability, resolveProCapabilities } from "../../src/config/pro";
import { generateProject } from "../../src/generator/generate";

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true })));
});

async function generate(cloud: CloudProvider, extra: ProCapability[] = []) {
  const root = await mkdtemp(path.join(os.tmpdir(), "praxis-pro-terraform-"));
  roots.push(root);
  const requested: ProCapability[] = [...extra, "terraform"];
  return generateProject({
    schemaVersion: 2,
    name: "platform-api",
    projectType: "pro-backend",
    pro: {
      stack: "go-gin",
      requestedCapabilities: requested,
      resolvedCapabilities: resolveProCapabilities(requested),
      cloud,
    },
    installDependencies: false,
    initializeGit: false,
  }, { cwd: root });
}

/** The text of one block, such as `resource "azurerm_key_vault" "this"`, up to its closing brace. */
function block(terraform: string, header: string): string {
  const start = terraform.indexOf(`${header} {`);
  if (start < 0) throw new Error(`no ${header} in the generated Terraform`);
  let depth = 0;
  for (let index = terraform.indexOf("{", start); index < terraform.length; index += 1) {
    if (terraform[index] === "{") depth += 1;
    if (terraform[index] === "}" && (depth -= 1) === 0) return terraform.slice(start, index + 1);
  }
  throw new Error(`${header} is never closed`);
}

/** Every .tf file of a generated project, joined. */
async function terraformOf(project: string): Promise<string> {
  const directory = path.join(project, "infra/terraform");
  const files = (await readdir(directory)).filter((name) => name.endsWith(".tf")).sort();
  return (await Promise.all(files.map((name) => readFile(path.join(directory, name), "utf8")))).join("\n");
}

describe("Praxis Pro Terraform output", () => {
  it.each([
    ["aws", ["aws_vpc", "aws_eks_cluster", "aws_db_instance", "aws_ecr_repository", "aws_secretsmanager_secret", "aws_wafv2_web_acl", "aws_budgets_budget"]],
    ["azure", ["azurerm_virtual_network", "azurerm_kubernetes_cluster", "azurerm_postgresql_flexible_server", "azurerm_container_registry", "azurerm_key_vault", "azurerm_web_application_firewall_policy", "azurerm_consumption_budget_resource_group"]],
    ["gcp", ["google_compute_network", "google_container_cluster", "google_sql_database_instance", "google_artifact_registry_repository", "google_secret_manager_secret", "google_compute_security_policy", "google_billing_budget"]],
  ] as const)("generates managed %s production infrastructure", async (cloud, resources) => {
    const destination = await generate(cloud);
    const terraform = path.join(destination, "infra/terraform");
    // Edge protection (WAF) lives in edge.tf, written by the edge-protection capability that
    // Terraform implies.
    const main = await readFile(path.join(terraform, "main.tf"), "utf8")
      + await readFile(path.join(terraform, "edge.tf"), "utf8");
    const versions = await readFile(path.join(terraform, "versions.tf"), "utf8");
    const variables = await readFile(path.join(terraform, "variables.tf"), "utf8");
    const operations = await readFile(path.join(terraform, "README.md"), "utf8");

    for (const resource of resources) expect(main).toContain(`resource "${resource}`);
    expect(versions).toContain("required_version = \">= 1.15.0, < 2.0.0\"");
    expect(variables).toContain("validation {");
    expect(main).toContain("prevent_destroy");
    expect(main).toContain("deletion_protection");
    expect(operations).toContain("backend.example.hcl");
    expect(operations).toContain("terraform plan");
    expect(await readFile(path.join(terraform, "backend.example.hcl"), "utf8"))
      .not.toContain("CHANGE_ME_SECRET");
  });

  it.each(["aws", "azure", "gcp"] as const)(
    "emits only selected managed service resources for %s",
    async (cloud) => {
      const destination = await generate(cloud, ["redis-cache", "object-storage", "search"]);
      const names = await readdir(path.join(destination, "infra/terraform"));
      expect(names).toEqual(expect.arrayContaining(["cache.tf", "storage.tf", "search.tf"]));
      const cache = await readFile(path.join(destination, "infra/terraform/cache.tf"), "utf8");
      const storage = await readFile(path.join(destination, "infra/terraform/storage.tf"), "utf8");
      expect(cache.length).toBeGreaterThan(100);
      expect(storage.length).toBeGreaterThan(100);

      const minimal = await generate(cloud);
      const minimalNames = await readdir(path.join(minimal, "infra/terraform"));
      expect(minimalNames).not.toEqual(expect.arrayContaining(["cache.tf", "storage.tf", "search.tf"]));
    },
  );
});

/*
 * Defects that `terraform validate` accepts and a real apply does not. cli/scripts/runtime/infra.mjs
 * plans the same modules with mocked providers (scripts/runtime/terraform-tests).
 */
describe("the Azure Key Vault", () => {
  it("is reachable from the cluster through a private endpoint and its DNS zone", async () => {
    const terraform = await terraformOf(await generate("azure"));
    const endpoint = block(terraform, 'resource "azurerm_private_endpoint" "key_vault"');
    expect(endpoint).toContain("private_connection_resource_id = azurerm_key_vault.this.id");
    expect(endpoint).toContain('subresource_names              = ["vault"]');
    expect(endpoint).toContain("private_dns_zone_ids = [azurerm_private_dns_zone.key_vault.id]");
    expect(block(terraform, 'resource "azurerm_private_dns_zone" "key_vault"')).toContain('"privatelink.vaultcore.azure.net"');
    expect(block(terraform, 'resource "azurerm_private_dns_zone_virtual_network_link" "key_vault"'))
      .toContain("virtual_network_id    = azurerm_virtual_network.this.id");
  });

  it("stays closed to the internet except for named ranges", async () => {
    const terraform = await terraformOf(await generate("azure"));
    const vault = block(terraform, 'resource "azurerm_key_vault" "this"');
    expect(vault).toContain("public_network_access_enabled = length(var.key_vault_allowed_cidrs) > 0");
    expect(vault).toContain('default_action = "Deny"');
    expect(block(terraform, 'variable "key_vault_allowed_cidrs"')).toMatch(/default\s+= \[\]/);
  });

  it("gets no secret, key or certificate from Terraform, whose machine may not reach it", async () => {
    // These resources call <vault>.vault.azure.net, which refuses callers outside the network.
    const terraform = await terraformOf(await generate("azure", ["redis-cache", "object-storage", "disaster-recovery"]));
    expect(terraform).not.toMatch(/(resource|data) "azurerm_key_vault_(secret|key|certificate)/);
    expect(block(terraform, 'output "database_administrator_password"')).toMatch(/sensitive = true/);
  });
});

describe("the Azure names every customer shares", () => {
  it("carry a suffix of the subscription and environment that a long project name cannot cut off", async () => {
    const terraform = await terraformOf(await generate("azure", ["redis-cache", "object-storage"]));
    expect(terraform).toContain('suffix      = substr(sha256("${data.azurerm_client_config.current.subscription_id}/${local.name}"), 0, 6)');
    expect(terraform).toContain('unique_name = "${local.name}-${local.suffix}"');
    // 18 characters and the 6 of the suffix: the 24 a vault and a storage account take.
    expect(terraform).toContain('compact_name = "${substr(replace(local.name, "-", ""), 0, 18)}${local.suffix}"');
    const named = (resource: string) => block(terraform, `resource "${resource}`).match(/^ {2}name\s+= (.+)$/m)![1];
    for (const resource of ['azurerm_container_registry" "this"', 'azurerm_key_vault" "this"', 'azurerm_storage_account" "application"']) {
      expect(named(resource), resource).toBe("local.compact_name");
    }
    for (const resource of ['azurerm_postgresql_flexible_server" "this"', 'azurerm_managed_redis" "this"']) {
      expect(named(resource), resource).toBe("local.unique_name");
    }
  });
});

describe("the Azure budget", () => {
  it("starts in the month of the first apply, and later applies leave it alone", async () => {
    const budget = block(await terraformOf(await generate("azure")), 'resource "azurerm_consumption_budget_resource_group" "monthly"');
    expect(budget).not.toMatch(/start_date = "\d{4}/);
    expect(budget).toContain("plantimestamp()");
    // A new start date replaces the budget, so every month would.
    expect(budget).toContain("lifecycle { ignore_changes = [time_period] }");
  });
});

describe("the Azure database", () => {
  it("is created with settings Azure accepts for a server in the virtual network", async () => {
    const terraform = await terraformOf(await generate("azure", ["disaster-recovery"]));
    const server = block(terraform, 'resource "azurerm_postgresql_flexible_server" "this"');
    expect(server).toContain("public_network_access_enabled = false");
    expect(block(server, "authentication")).toContain("tenant_id                     = data.azurerm_client_config.current.tenant_id");
    // Named after the server, the zone makes Azure refuse the server.
    const zone = block(terraform, 'resource "azurerm_private_dns_zone" "database"');
    expect(zone).toContain('"${local.name}-private.postgres.database.azure.com"');
    expect(block(terraform, 'resource "azurerm_subnet" "database"')).toContain('service_endpoints = ["Microsoft.Storage"]');
  });
});

describe("the Azure recovery runbook", () => {
  it("restores the private database into the network Terraform makes", async () => {
    const project = await generate("azure", ["disaster-recovery"]);
    const runbook = await readFile(path.join(project, "docs/disaster-recovery.md"), "utf8");
    const main = await readFile(path.join(project, "infra/terraform/main.tf"), "utf8");
    // The resource group is named local.name, so the runbook builds these names from it.
    expect(block(main, 'resource "azurerm_resource_group" "this"')).toMatch(/name\s+= local\.name\n/);
    expect(runbook).toContain("--vnet <recovery-resource-group>-vnet");
    expect(main).toContain('name                = "${local.name}-vnet"');
    expect(runbook).toContain("--subnet database");
    expect(runbook).toContain("--private-dns-zone <recovery-resource-group>-private.postgres.database.azure.com");
    expect(main).toContain('name                = "${local.name}-private.postgres.database.azure.com"');
  });
});

describe("the Azure regions", () => {
  it("default to one that takes new zone-redundant PostgreSQL servers, and to its pair", async () => {
    const terraform = await terraformOf(await generate("azure", ["disaster-recovery"]));
    // Marked "$" (new zone-redundant servers blocked) in
    // https://learn.microsoft.com/azure/postgresql/overview#azure-regions on 2026-12-29.
    const blocked = [
      "brazilsouth", "centralindia", "eastasia", "eastus", "eastus2", "germanywestcentral", "mexicocentral", "northeurope",
      "norwayeast", "qatarcentral", "southcentralus", "southeastasia", "westeurope", "westus2",
    ];
    const region = (variable: string) => block(terraform, `variable "${variable}"`).match(/default\s+= "([^"]+)"/)![1];
    expect(block(terraform, 'resource "azurerm_postgresql_flexible_server" "this"')).toContain('"ZoneRedundant"');
    expect(blocked).not.toContain(region("location"));
    // The database's geo-redundant backup always goes to the paired region.
    expect([region("location"), region("dr_location")]).toEqual(["centralus", "eastus2"]);
  });
});

describe("the Azure cluster", () => {
  it("defaults to a Kubernetes version Azure still creates clusters with", async () => {
    const version = block(await terraformOf(await generate("azure")), 'variable "kubernetes_version"').match(/default = "1\.(\d+)"/)![1];
    // 1.34 left standard support in November 2026; 1.36 stays in it until June 2027.
    expect(Number(version)).toBeGreaterThanOrEqual(36);
  });

  it("has Microsoft Entra sign-in, because its local accounts are off", async () => {
    const terraform = await terraformOf(await generate("azure"));
    const cluster = block(terraform, 'resource "azurerm_kubernetes_cluster" "this"');
    expect(cluster).toMatch(/local_account_disabled\s+= true/);
    const entra = block(cluster, "azure_active_directory_role_based_access_control");
    expect(entra).toContain("azure_rbac_enabled = true");
    expect(entra).toContain("tenant_id          = data.azurerm_client_config.current.tenant_id");
    const admins = block(terraform, 'resource "azurerm_role_assignment" "cluster_admins"');
    expect(admins).toContain("for_each             = var.cluster_admin_object_ids");
    expect(admins).toContain('"Azure Kubernetes Service RBAC Cluster Admin"');
    expect(block(terraform, 'variable "cluster_admin_object_ids"')).toMatch(/default\s+= \[\]/);
  });

  it("names the group of its nodes, whose default name is too long for a long project name", async () => {
    const cluster = block(await terraformOf(await generate("azure")), 'resource "azurerm_kubernetes_cluster" "this"');
    expect(cluster).toContain('node_resource_group = "${local.name}-nodes"');
  });

  it("may add nodes to its subnet, with edge protection on or off", async () => {
    const role = block(await terraformOf(await generate("azure")), 'resource "azurerm_role_assignment" "cluster_nodes"');
    expect(role).toContain("scope                = azurerm_subnet.aks.id");
    expect(role).toContain("principal_id         = azurerm_kubernetes_cluster.this.identity[0].principal_id");
    expect(role).not.toContain("count");
  });

  it("sends its logs with its managed identity, by a rule attached to it", async () => {
    const terraform = await terraformOf(await generate("azure"));
    expect(block(terraform, "oms_agent")).toContain("msi_auth_for_monitoring_enabled = true");
    const association = block(terraform, 'resource "azurerm_monitor_data_collection_rule_association" "cluster"');
    expect(association).toContain('name                    = "ContainerInsightsExtension"');
    expect(association).toContain("target_resource_id      = azurerm_kubernetes_cluster.this.id");
    const rule = block(terraform, 'resource "azurerm_monitor_data_collection_rule" "cluster"');
    expect(rule).toContain('extension_name = "ContainerInsights"');
    expect(rule.match(/streams\s+= \["Microsoft-ContainerInsights-Group-Default"\]/g)).toHaveLength(2);
  });

  it("is not used by Terraform, which cannot sign in to it", async () => {
    // Everything Terraform asks of the cluster goes through Azure's API.
    const terraform = await terraformOf(await generate("azure", ["redis-cache", "object-storage", "search", "disaster-recovery"]));
    expect(terraform).not.toMatch(/provider "(kubernetes|helm)"|hashicorp\/(kubernetes|helm)|kube_config/);
  });
});

describe("the Azure container registry", () => {
  it("lets the nodes pull through a private endpoint and its DNS zone", async () => {
    const terraform = await terraformOf(await generate("azure", ["disaster-recovery"]));
    const pull = block(terraform, 'resource "azurerm_role_assignment" "registry_pull"');
    expect(pull).toContain('role_definition_name = "AcrPull"');
    expect(pull).toContain("principal_id         = azurerm_kubernetes_cluster.this.kubelet_identity[0].object_id");
    const endpoint = block(terraform, 'resource "azurerm_private_endpoint" "registry"');
    expect(endpoint).toContain("private_connection_resource_id = azurerm_container_registry.this.id");
    expect(endpoint).toContain('subresource_names              = ["registry"]');
    expect(endpoint).toContain("private_dns_zone_ids = [azurerm_private_dns_zone.registry.id]");
    expect(block(terraform, 'resource "azurerm_private_dns_zone" "registry"')).toContain('"privatelink.azurecr.io"');
    expect(block(terraform, 'resource "azurerm_private_dns_zone_virtual_network_link" "registry"'))
      .toContain("virtual_network_id    = azurerm_virtual_network.this.id");
  });

  it("stays closed to the internet except for named ranges, and to pushes except from named identities", async () => {
    const terraform = await terraformOf(await generate("azure"));
    const registry = block(terraform, 'resource "azurerm_container_registry" "this"');
    expect(registry).toContain("public_network_access_enabled = length(var.registry_allowed_cidrs) > 0");
    expect(registry).toContain('default_action = "Deny"');
    expect(block(terraform, 'variable "registry_allowed_cidrs"')).toMatch(/default\s+= \[\]/);
    expect(block(terraform, 'variable "registry_pusher_object_ids"')).toMatch(/default\s+= \[\]/);
  });
});

describe("Redis on Azure", () => {
  it("is Azure Managed Redis, because Azure Cache for Redis refuses new customers", async () => {
    const terraform = await terraformOf(await generate("azure", ["redis-cache"]));
    expect(terraform).not.toMatch(/resource "azurerm_redis_/);
    // Its persistence is on the service's own disk: no storage account that the firewall must admit.
    expect(terraform).not.toContain('resource "azurerm_storage_account"');
    const redis = block(terraform, 'resource "azurerm_managed_redis" "this"');
    expect(redis).toContain('public_network_access = "Disabled"');
    // The generated clients are not cluster clients and sign in with a password.
    expect(redis).toMatch(/clustering_policy\s+= "NoCluster"/);
    expect(redis).toContain("access_keys_authentication_enabled = true");
    expect(block(terraform, 'output "redis_url"')).toContain("sensitive = true");
  });

  it("is reachable from the cluster through a private endpoint and its DNS zone", async () => {
    const terraform = await terraformOf(await generate("azure", ["redis-cache"]));
    const endpoint = block(terraform, 'resource "azurerm_private_endpoint" "redis"');
    expect(endpoint).toContain("private_connection_resource_id = azurerm_managed_redis.this.id");
    expect(endpoint).toContain('subresource_names              = ["redisEnterprise"]');
    expect(endpoint).toContain("private_dns_zone_ids = [azurerm_private_dns_zone.redis.id]");
    expect(block(terraform, 'resource "azurerm_private_dns_zone" "redis"')).toContain('"privatelink.redis.azure.net"');
    expect(block(terraform, 'resource "azurerm_private_dns_zone_virtual_network_link" "redis"'))
      .toContain("virtual_network_id    = azurerm_virtual_network.this.id");
  });
});

describe("storage on Azure", () => {
  it("is created without calling the account's own address, which refuses Terraform's machine", async () => {
    const terraform = await terraformOf(await generate("azure", ["object-storage"]));
    expect(block(terraform, 'provider "azurerm"')).toContain("data_plane_available = false");
    expect(block(terraform, 'resource "azurerm_storage_account" "application"')).toMatch(/public_network_access_enabled\s+= false/);
    // Given the account's name instead of its ID, the provider creates the container through that address.
    expect(block(terraform, 'resource "azurerm_storage_container" "application"')).toContain("storage_account_id    = azurerm_storage_account.application.id");
    expect(terraform).not.toMatch(/queue_properties|static_website/);
  });

  it("is reachable from the cluster through a private endpoint and its DNS zone", async () => {
    const terraform = await terraformOf(await generate("azure", ["object-storage"]));
    const endpoint = block(terraform, 'resource "azurerm_private_endpoint" "storage"');
    expect(endpoint).toContain("private_connection_resource_id = azurerm_storage_account.application.id");
    expect(endpoint).toContain('subresource_names              = ["blob"]');
    expect(endpoint).toContain("private_dns_zone_ids = [azurerm_private_dns_zone.storage.id]");
    expect(block(terraform, 'resource "azurerm_private_dns_zone" "storage"')).toContain('"privatelink.blob.core.windows.net"');
    expect(block(terraform, 'resource "azurerm_private_dns_zone_virtual_network_link" "storage"'))
      .toContain("virtual_network_id    = azurerm_virtual_network.this.id");
  });
});

describe("the Google Cloud encryption key", () => {
  /** The services that encrypt with the project's key, each as its own service agent. */
  const uses = [
    ["the application secret", 'resource "google_secret_manager_secret" "application"', "secret_manager", "google_project_service_identity.secret_manager.member"],
    ["the storage bucket", 'resource "google_storage_bucket" "application"', "storage", "data.google_storage_project_service_account.this.member"],
  ] as const;

  it.each(uses)("may be used by the service that stores %s, before it is created", async (_name, resource, grant, member) => {
    const terraform = await terraformOf(await generate("gcp", ["object-storage"]));
    const iam = block(terraform, `resource "google_kms_crypto_key_iam_member" "${grant}"`);
    expect(iam).toContain("crypto_key_id = google_kms_crypto_key.this.id");
    expect(iam).toContain('"roles/cloudkms.cryptoKeyEncrypterDecrypter"');
    expect(iam).toContain(`member        = ${member}`);
    expect(block(terraform, resource)).toContain(`depends_on = [google_kms_crypto_key_iam_member.${grant}]`);
  });

  it("gives every resource that names the key its grant", async () => {
    // A new use of the key (another bucket, a database) needs its service agent added to `uses`.
    const terraform = await terraformOf(await generate("gcp", ["redis-cache", "object-storage", "search", "disaster-recovery"]));
    const named = terraform.match(/kms_key_name\s*= google_kms_crypto_key\.this\.id/g);
    expect(named).toHaveLength(uses.length);
  });

  it("is in the location of the secret's only replica", async () => {
    const secret = block(await terraformOf(await generate("gcp")), 'resource "google_secret_manager_secret" "application"');
    expect(secret).not.toMatch(/\bauto \{/);
    expect(secret.match(/replicas \{/g)).toHaveLength(1);
    expect(secret).toContain("location = google_kms_key_ring.this.location");
  });

  it("waits for the Cloud KMS API", async () => {
    expect(block(await terraformOf(await generate("gcp")), 'resource "google_kms_key_ring" "this"'))
      .toContain("depends_on = [google_project_service.required]");
  });
});

describe("search", () => {
  const all: ProCapability[] = ["redis-cache", "object-storage", "search", "disaster-recovery"];

  it.each(["aws", "azure", "gcp"] as const)("needs no running cluster to plan the %s Terraform", async (cloud) => {
    // kubernetes_manifest reads the cluster's API while planning, and this Terraform creates the cluster.
    const terraform = await terraformOf(await generate(cloud, all));
    expect(terraform).not.toMatch(/(resource|data) "(kubernetes|helm)_/);
  });

  it("gives Elasticsearch an encrypted disk on EKS, which has neither the driver nor a default class", async () => {
    const project = await generate("aws", ["search"]);
    const terraform = await terraformOf(project);
    const driver = block(terraform, 'resource "aws_eks_addon" "ebs_csi"');
    expect(driver).toContain('"aws-ebs-csi-driver"');
    expect(driver).toContain("role_arn        = aws_iam_role.ebs_csi.arn");
    expect(driver).toContain("aws_eks_addon.pod_identity");
    // An add-on becomes active only once its pods run, and they need nodes.
    expect(block(terraform, 'resource "aws_eks_addon" "pod_identity"')).toContain("aws_eks_node_group.this");
    const manifest = await readFile(path.join(project, "k8s/base/elasticsearch.yaml"), "utf8");
    expect(manifest).toMatch(/kind: StorageClass\nmetadata:\n {2}name: platform-api-search\nprovisioner: ebs\.csi\.aws\.com\nparameters:\n {2}type: gp3\n {2}encrypted: "true"/);
    expect(manifest).toContain("storageClassName: platform-api-search");
  });

  it.each(["azure", "gcp"] as const)("leaves the disk to %s, which creates it by itself", async (cloud) => {
    const project = await generate(cloud, ["search"]);
    expect(await readFile(path.join(project, "k8s/base/elasticsearch.yaml"), "utf8")).not.toContain("storageClassName");
    expect(await readFile(path.join(project, "infra/terraform/search.tf"), "utf8")).not.toMatch(/^(resource|data|provider)/m);
  });
});
