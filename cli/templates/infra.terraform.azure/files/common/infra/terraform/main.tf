data "azurerm_client_config" "current" {}

locals {
  name = "{{projectName}}-${var.environment}"
  tags = { application = "{{projectName}}", environment = var.environment, "managed-by" = "terraform" }
  # Some names must be unlike every other Azure customer's. The suffix is this project's own: it
  # depends on the subscription and the environment and never changes for them.
  suffix      = substr(sha256("${data.azurerm_client_config.current.subscription_id}/${local.name}"), 0, 6)
  unique_name = "${local.name}-${local.suffix}"
  # At most 24 letters and digits, the strictest limit. A long name is cut before the suffix.
  compact_name = "${substr(replace(local.name, "-", ""), 0, 18)}${local.suffix}"
}

resource "azurerm_resource_group" "this" {
  name     = local.name
  location = var.location
  tags     = local.tags
  lifecycle { prevent_destroy = true }
}

resource "azurerm_virtual_network" "this" {
  name                = "${local.name}-vnet"
  address_space       = ["10.10.0.0/16"]
  location            = azurerm_resource_group.this.location
  resource_group_name = azurerm_resource_group.this.name
  tags                = local.tags
}
resource "azurerm_subnet" "aks" {
  name                 = "aks"
  resource_group_name  = azurerm_resource_group.this.name
  virtual_network_name = azurerm_virtual_network.this.name
  address_prefixes     = ["10.10.0.0/20"]
}
resource "azurerm_subnet" "database" {
  name                 = "database"
  resource_group_name  = azurerm_resource_group.this.name
  virtual_network_name = azurerm_virtual_network.this.name
  address_prefixes     = ["10.10.16.0/24"]
  # PostgreSQL adds this endpoint to its subnet and archives its log through it. Left out here,
  # the next apply would remove it.
  service_endpoints = ["Microsoft.Storage"]
  delegation {
    name = "postgres"
    service_delegation {
      name    = "Microsoft.DBforPostgreSQL/flexibleServers"
      actions = ["Microsoft.Network/virtualNetworks/subnets/join/action"]
    }
  }
}
resource "azurerm_subnet" "private_endpoints" {
  name                 = "private-endpoints"
  resource_group_name  = azurerm_resource_group.this.name
  virtual_network_name = azurerm_virtual_network.this.name
  address_prefixes     = ["10.10.17.0/24"]
}

resource "azurerm_log_analytics_workspace" "this" {
  name                = "${local.name}-logs"
  location            = azurerm_resource_group.this.location
  resource_group_name = azurerm_resource_group.this.name
  sku                 = "PerGB2018"
  retention_in_days   = 30
  tags                = local.tags
}

resource "azurerm_kubernetes_cluster" "this" {
  name                              = local.name
  location                          = azurerm_resource_group.this.location
  resource_group_name               = azurerm_resource_group.this.name
  dns_prefix                        = local.name
  kubernetes_version                = var.kubernetes_version
  sku_tier                          = "Standard"
  local_account_disabled            = true
  role_based_access_control_enabled = true
  oidc_issuer_enabled               = true
  workload_identity_enabled         = true
  # Azure's own name for this group repeats the project's name and may pass the limit of 80.
  node_resource_group = "${local.name}-nodes"
  # People and pipelines sign in with Microsoft Entra ID, and Azure roles decide what they may do.
  azure_active_directory_role_based_access_control {
    tenant_id          = data.azurerm_client_config.current.tenant_id
    azure_rbac_enabled = true
  }
  default_node_pool {
    name                 = "system"
    vm_size              = "Standard_D4s_v5"
    auto_scaling_enabled = true
    min_count            = 3
    max_count            = 10
    max_pods             = 50
    vnet_subnet_id       = azurerm_subnet.aks.id
    zones                = ["1", "2", "3"]
    upgrade_settings { max_surge = "33%" }
  }
  identity { type = "SystemAssigned" }
  network_profile {
    network_plugin    = "azure"
    network_policy    = "azure"
    load_balancer_sku = "standard"
  }
  oms_agent {
    log_analytics_workspace_id = azurerm_log_analytics_workspace.this.id
    # The older sign-in, with the workspace's key, was retired in September 2026.
    msi_auth_for_monitoring_enabled = true
  }
  key_vault_secrets_provider { secret_rotation_enabled = true }
  tags = local.tags
  lifecycle { prevent_destroy = true }
}

# The nodes' subnet is ours, not one AKS made, so the cluster needs a role to add nodes to it.
resource "azurerm_role_assignment" "cluster_nodes" {
  scope                = azurerm_subnet.aks.id
  role_definition_name = "Network Contributor"
  principal_id         = azurerm_kubernetes_cluster.this.identity[0].principal_id
  principal_type       = "ServicePrincipal"
}
# With its managed identity the agent collects only what a rule attached to the cluster asks for.
# The names of the extension, the stream and the attachment are Azure's own.
resource "azurerm_monitor_data_collection_rule" "cluster" {
  name                = "${local.name}-cluster"
  resource_group_name = azurerm_resource_group.this.name
  location            = azurerm_resource_group.this.location
  data_sources {
    extension {
      name           = "ContainerInsightsExtension"
      extension_name = "ContainerInsights"
      streams        = ["Microsoft-ContainerInsights-Group-Default"]
    }
  }
  destinations {
    log_analytics {
      name                  = "workspace"
      workspace_resource_id = azurerm_log_analytics_workspace.this.id
    }
  }
  data_flow {
    streams      = ["Microsoft-ContainerInsights-Group-Default"]
    destinations = ["workspace"]
  }
  tags = local.tags
}
resource "azurerm_monitor_data_collection_rule_association" "cluster" {
  name                    = "ContainerInsightsExtension"
  target_resource_id      = azurerm_kubernetes_cluster.this.id
  data_collection_rule_id = azurerm_monitor_data_collection_rule.cluster.id
}

# Azure's roles on the subscription (Owner included) do not give access to what runs in the cluster.
resource "azurerm_role_assignment" "cluster_admins" {
  for_each             = var.cluster_admin_object_ids
  scope                = azurerm_kubernetes_cluster.this.id
  role_definition_name = "Azure Kubernetes Service RBAC Cluster Admin"
  principal_id         = each.value
}
check "cluster_access" {
  assert {
    condition     = length(var.cluster_admin_object_ids) > 0
    error_message = "Nobody is named to use the cluster. Put the Microsoft Entra object IDs of the people, groups or pipelines that run kubectl in cluster_admin_object_ids."
  }
}

resource "random_password" "database" {
  length  = 32
  special = true
}
# Azure refuses a zone named after the server.
resource "azurerm_private_dns_zone" "database" {
  name                = "${local.name}-private.postgres.database.azure.com"
  resource_group_name = azurerm_resource_group.this.name
}
resource "azurerm_private_dns_zone_virtual_network_link" "database" {
  name                  = "database"
  private_dns_zone_name = azurerm_private_dns_zone.database.name
  virtual_network_id    = azurerm_virtual_network.this.id
  resource_group_name   = azurerm_resource_group.this.name
}
resource "azurerm_postgresql_flexible_server" "this" {
  name                         = local.unique_name
  resource_group_name          = azurerm_resource_group.this.name
  location                     = azurerm_resource_group.this.location
  version                      = "17"
  delegated_subnet_id          = azurerm_subnet.database.id
  private_dns_zone_id          = azurerm_private_dns_zone.database.id
  administrator_login          = "appadmin"
  administrator_password       = random_password.database.result
  sku_name                     = "GP_Standard_D4s_v3"
  storage_mb                   = 131072
  backup_retention_days        = 7
  geo_redundant_backup_enabled = false
  zone                         = "1"
  # A server in the virtual network cannot be public as well, and the provider's default is public.
  public_network_access_enabled = false
  # @praxis:database-high-availability
  authentication {
    active_directory_auth_enabled = true
    password_auth_enabled         = true
    tenant_id                     = data.azurerm_client_config.current.tenant_id
  }
  tags       = local.tags
  depends_on = [azurerm_private_dns_zone_virtual_network_link.database]
  lifecycle { prevent_destroy = true }
  # deletion_protection is enforced through prevent_destroy and an Azure resource lock.
}
resource "azurerm_management_lock" "database" {
  name       = "database-cannot-delete"
  scope      = azurerm_postgresql_flexible_server.this.id
  lock_level = "CanNotDelete"
}

# The cluster pulls through the private endpoint below. From outside the virtual network the
# registry answers only the ranges in registry_allowed_cidrs, and nobody while that is empty.
resource "azurerm_container_registry" "this" {
  #checkov:skip=CKV_AZURE_139:Off unless registry_allowed_cidrs names ranges, and then the registry still denies every other address; Checkov cannot evaluate the expression.
  name                          = local.compact_name
  resource_group_name           = azurerm_resource_group.this.name
  location                      = azurerm_resource_group.this.location
  sku                           = "Premium"
  admin_enabled                 = false
  public_network_access_enabled = length(var.registry_allowed_cidrs) > 0
  zone_redundancy_enabled       = true
  tags                          = local.tags
  network_rule_set {
    default_action = "Deny"
    ip_rule        = [for range in var.registry_allowed_cidrs : { action = "Allow", ip_range = range }]
  }
}
# The nodes pull the images; whoever is named pushes them.
resource "azurerm_role_assignment" "registry_pull" {
  scope                = azurerm_container_registry.this.id
  role_definition_name = "AcrPull"
  principal_id         = azurerm_kubernetes_cluster.this.kubelet_identity[0].object_id
  principal_type       = "ServicePrincipal"
}
resource "azurerm_role_assignment" "registry_push" {
  for_each             = var.registry_pusher_object_ids
  scope                = azurerm_container_registry.this.id
  role_definition_name = "AcrPush"
  principal_id         = each.value
}
resource "azurerm_private_dns_zone" "registry" {
  name                = "privatelink.azurecr.io"
  resource_group_name = azurerm_resource_group.this.name
  tags                = local.tags
}
resource "azurerm_private_dns_zone_virtual_network_link" "registry" {
  name                  = "registry"
  private_dns_zone_name = azurerm_private_dns_zone.registry.name
  virtual_network_id    = azurerm_virtual_network.this.id
  resource_group_name   = azurerm_resource_group.this.name
}
resource "azurerm_private_endpoint" "registry" {
  name                = "${local.name}-registry"
  location            = azurerm_resource_group.this.location
  resource_group_name = azurerm_resource_group.this.name
  subnet_id           = azurerm_subnet.private_endpoints.id
  private_service_connection {
    name                           = "registry"
    private_connection_resource_id = azurerm_container_registry.this.id
    subresource_names              = ["registry"]
    is_manual_connection           = false
  }
  private_dns_zone_group {
    name                 = "registry"
    private_dns_zone_ids = [azurerm_private_dns_zone.registry.id]
  }
  tags = local.tags
}

# The cluster reads the vault through the private endpoint below. From outside the virtual
# network it answers only the ranges in key_vault_allowed_cidrs, and nobody while that is empty.
# Terraform writes no secret here: a write goes to the vault itself, not to Azure Resource
# Manager, so it would fail from any machine the vault does not admit.
resource "azurerm_key_vault" "this" {
  #checkov:skip=CKV_AZURE_189:Off unless key_vault_allowed_cidrs names ranges, and then the vault still denies every other address; Checkov cannot evaluate the expression.
  name                          = local.compact_name
  location                      = azurerm_resource_group.this.location
  resource_group_name           = azurerm_resource_group.this.name
  tenant_id                     = data.azurerm_client_config.current.tenant_id
  sku_name                      = "premium"
  rbac_authorization_enabled    = true
  purge_protection_enabled      = true
  soft_delete_retention_days    = 90
  public_network_access_enabled = length(var.key_vault_allowed_cidrs) > 0
  network_acls {
    default_action = "Deny"
    bypass         = "None"
    ip_rules       = var.key_vault_allowed_cidrs
  }
  tags = local.tags
  lifecycle { prevent_destroy = true }
}
# Azure's roles on the subscription (Owner included) do not give access to secrets.
resource "azurerm_role_assignment" "key_vault_secret_writers" {
  for_each             = var.key_vault_operator_object_ids
  scope                = azurerm_key_vault.this.id
  role_definition_name = "Key Vault Secrets Officer"
  principal_id         = each.value
}
# Inside the virtual network the vault's name resolves to the endpoint's private address.
resource "azurerm_private_dns_zone" "key_vault" {
  name                = "privatelink.vaultcore.azure.net"
  resource_group_name = azurerm_resource_group.this.name
  tags                = local.tags
}
resource "azurerm_private_dns_zone_virtual_network_link" "key_vault" {
  name                  = "key-vault"
  private_dns_zone_name = azurerm_private_dns_zone.key_vault.name
  virtual_network_id    = azurerm_virtual_network.this.id
  resource_group_name   = azurerm_resource_group.this.name
}
resource "azurerm_private_endpoint" "key_vault" {
  name                = "${local.name}-key-vault"
  location            = azurerm_resource_group.this.location
  resource_group_name = azurerm_resource_group.this.name
  subnet_id           = azurerm_subnet.private_endpoints.id
  private_service_connection {
    name                           = "key-vault"
    private_connection_resource_id = azurerm_key_vault.this.id
    subresource_names              = ["vault"]
    is_manual_connection           = false
  }
  private_dns_zone_group {
    name                 = "key-vault"
    private_dns_zone_ids = [azurerm_private_dns_zone.key_vault.id]
  }
  tags = local.tags
}

resource "azurerm_consumption_budget_resource_group" "monthly" {
  name              = "${local.name}-monthly"
  resource_group_id = azurerm_resource_group.this.id
  amount            = var.monthly_budget_usd
  time_grain        = "Monthly"
  # Azure takes a new monthly budget only from the current month on. Later applies keep the first
  # date, and without an end date the budget runs for ten years.
  time_period { start_date = formatdate("YYYY-MM-'01T00:00:00Z'", plantimestamp()) }
  lifecycle { ignore_changes = [time_period] }
  notification {
    enabled        = true
    threshold      = 80
    operator       = "GreaterThan"
    contact_emails = [var.budget_contact_email]
  }
}
