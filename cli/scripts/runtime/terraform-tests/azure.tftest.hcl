# Plans the generated Azure Terraform against mocked providers: no cloud account, no credentials.
# infra.mjs copies this file and azure.override.tf beside the project's .tf files and runs
# `terraform test`.

mock_provider "azurerm" {
  # Known at plan time, so the runs can check what is connected to what.
  mock_resource "azurerm_web_application_firewall_policy" {
    override_during = plan
    defaults = {
      id = "/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups/edge/providers/Microsoft.Network/applicationGatewayWebApplicationFirewallPolicies/edge"
    }
  }
  mock_resource "azurerm_public_ip" {
    override_during = plan
    defaults = {
      id         = "/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups/edge/providers/Microsoft.Network/publicIPAddresses/edge"
      ip_address = "198.51.100.10"
    }
  }
  mock_resource "azurerm_key_vault" {
    override_during = plan
    defaults = {
      id        = "/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups/edge/providers/Microsoft.KeyVault/vaults/edge"
      vault_uri = "https://edge.vault.azure.net/"
    }
  }
  mock_resource "azurerm_log_analytics_workspace" {
    override_during = plan
    defaults = {
      id = "/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups/logs/providers/Microsoft.OperationalInsights/workspaces/logs"
    }
  }
  mock_resource "azurerm_monitor_data_collection_rule" {
    override_during = plan
    defaults = {
      id = "/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups/logs/providers/Microsoft.Insights/dataCollectionRules/cluster"
    }
  }
  mock_resource "azurerm_kubernetes_cluster" {
    override_during = plan
    defaults = {
      id = "/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups/edge/providers/Microsoft.ContainerService/managedClusters/edge"
    }
  }
  mock_data "azurerm_client_config" {
    defaults = {
      tenant_id       = "00000000-0000-0000-0000-000000000000"
      object_id       = "00000000-0000-0000-0000-000000000001"
      subscription_id = "00000000-0000-0000-0000-000000000002"
    }
  }
}
mock_provider "random" {}
mock_provider "kubernetes" {}

variables {
  budget_contact_email     = "ops@example.com"
  cluster_admin_object_ids = ["11111111-2222-3333-4444-555555555555"]
}

run "named_people_sign_in_to_the_cluster" {
  command = plan

  assert {
    condition     = azurerm_kubernetes_cluster.this.local_account_disabled && one(azurerm_kubernetes_cluster.this.azure_active_directory_role_based_access_control).azure_rbac_enabled
    error_message = "A cluster without local accounts needs Microsoft Entra sign-in, or nobody can use it."
  }
  assert {
    condition     = azurerm_role_assignment.cluster_admins["11111111-2222-3333-4444-555555555555"].role_definition_name == "Azure Kubernetes Service RBAC Cluster Admin" && azurerm_role_assignment.cluster_admins["11111111-2222-3333-4444-555555555555"].scope == azurerm_kubernetes_cluster.this.id
    error_message = "A named administrator must be able to use this cluster."
  }

  expect_failures = [check.edge_protection]
}

run "a_cluster_nobody_can_use_warns" {
  command = plan

  variables {
    cluster_admin_object_ids = []
  }

  assert {
    condition     = length(azurerm_role_assignment.cluster_admins) == 0
    error_message = "Nobody gets access to the cluster unless they are named."
  }

  expect_failures = [check.cluster_access, check.edge_protection]
}

run "vault_is_private_by_default" {
  command = plan

  assert {
    condition     = azurerm_key_vault.this.public_network_access_enabled == false
    error_message = "With no allowed range, the Key Vault must stay closed to the internet."
  }
  assert {
    condition     = one(azurerm_key_vault.this.network_acls).default_action == "Deny"
    error_message = "The Key Vault firewall must deny what it does not list."
  }
  assert {
    condition     = contains(azurerm_private_endpoint.key_vault.private_service_connection[0].subresource_names, "vault")
    error_message = "The cluster needs a private endpoint to read the vault."
  }
  assert {
    condition     = azurerm_private_dns_zone.key_vault.name == "privatelink.vaultcore.azure.net"
    error_message = "The vault's name must resolve to the private endpoint inside the network."
  }
  assert {
    condition     = length(azurerm_role_assignment.key_vault_secret_writers) == 0
    error_message = "Nobody gets access to secrets unless they are named."
  }
  assert {
    condition     = length(azurerm_application_gateway.edge) == 0 && length(azurerm_web_application_firewall_policy.this) == 0 && length(azurerm_public_ip.edge) == 0 && output.edge_address == null
    error_message = "Without a certificate there must be no gateway, no public address and no unattached firewall policy."
  }

  # The warning that says edge protection is off, on every plan.
  expect_failures = [check.edge_protection]
}

run "vault_opens_to_named_ranges_only" {
  command = plan

  variables {
    key_vault_allowed_cidrs       = ["203.0.113.7/32"]
    key_vault_operator_object_ids = ["11111111-2222-3333-4444-555555555555"]
  }

  assert {
    condition     = azurerm_key_vault.this.public_network_access_enabled && one(azurerm_key_vault.this.network_acls).default_action == "Deny"
    error_message = "An allowed range must open the vault to that range and still deny the rest."
  }
  assert {
    condition     = one(azurerm_key_vault.this.network_acls).ip_rules == toset(["203.0.113.7/32"])
    error_message = "Only the named ranges may reach the vault."
  }
  assert {
    condition     = azurerm_role_assignment.key_vault_secret_writers["11111111-2222-3333-4444-555555555555"].role_definition_name == "Key Vault Secrets Officer"
    error_message = "A named operator must be able to write secrets."
  }

  expect_failures = [check.edge_protection]
}

run "the_only_way_in_is_behind_the_firewall" {
  command = plan

  variables {
    edge_certificate_name = "api"
  }

  assert {
    condition     = azurerm_application_gateway.edge[0].firewall_policy_id == azurerm_web_application_firewall_policy.this[0].id && azurerm_application_gateway.edge[0].sku[0].tier == "WAF_v2"
    error_message = "The firewall policy must be attached to the public gateway."
  }
  assert {
    condition     = one(azurerm_application_gateway.edge[0].frontend_ip_configuration).public_ip_address_id == azurerm_public_ip.edge[0].id && one(azurerm_application_gateway.edge[0].http_listener).protocol == "Https"
    error_message = "The gateway must serve HTTPS on the public address."
  }
  assert {
    condition     = cidrsubnet("${one(one(azurerm_application_gateway.edge[0].backend_address_pool).ip_addresses)}/28", 0, 0) == one(azurerm_subnet.edge_origin[0].address_prefixes)
    error_message = "The gateway must forward to the address the api-edge Service takes in its subnet."
  }
  assert {
    condition     = one(azurerm_application_gateway.edge[0].ssl_certificate).key_vault_secret_id == "https://edge.vault.azure.net/secrets/api"
    error_message = "The gateway must read the certificate without a version, so that renewals reach it."
  }
  assert {
    condition     = endswith(azurerm_role_assignment.edge_certificate[0].scope, "/secrets/api")
    error_message = "The gateway may read its certificate and nothing else in the vault."
  }
}

run "registry_is_private_and_the_cluster_may_pull" {
  command = plan

  assert {
    condition     = azurerm_container_registry.this.public_network_access_enabled == false && one(azurerm_container_registry.this.network_rule_set).default_action == "Deny" && length(one(azurerm_container_registry.this.network_rule_set).ip_rule) == 0
    error_message = "With no allowed range, the registry must stay closed to the internet."
  }
  assert {
    condition     = contains(azurerm_private_endpoint.registry.private_service_connection[0].subresource_names, "registry") && azurerm_private_dns_zone.registry.name == "privatelink.azurecr.io"
    error_message = "The cluster needs a private endpoint, and its name, to pull images."
  }
  assert {
    condition     = azurerm_role_assignment.registry_pull.role_definition_name == "AcrPull" && azurerm_role_assignment.registry_pull.principal_id == "00000000-0000-0000-0000-000000000003"
    error_message = "The nodes' identity must be allowed to pull images, and only to pull."
  }
  assert {
    condition     = length(azurerm_role_assignment.registry_push) == 0
    error_message = "Nobody may push images unless they are named."
  }

  expect_failures = [check.edge_protection]
}

run "registry_opens_to_named_ranges_only" {
  command = plan

  variables {
    registry_allowed_cidrs     = ["203.0.113.7/32"]
    registry_pusher_object_ids = ["11111111-2222-3333-4444-555555555555"]
  }

  assert {
    condition     = azurerm_container_registry.this.public_network_access_enabled && one(azurerm_container_registry.this.network_rule_set).default_action == "Deny"
    error_message = "An allowed range must open the registry to that range and still deny the rest."
  }
  assert {
    condition     = one(one(azurerm_container_registry.this.network_rule_set).ip_rule).ip_range == "203.0.113.7/32"
    error_message = "Only the named ranges may reach the registry."
  }
  assert {
    condition     = azurerm_role_assignment.registry_push["11111111-2222-3333-4444-555555555555"].role_definition_name == "AcrPush"
    error_message = "A named pusher must be able to push images."
  }

  expect_failures = [check.edge_protection]
}

run "registry_refuses_the_whole_internet" {
  command = plan

  variables {
    registry_allowed_cidrs = ["0.0.0.0/0"]
  }

  expect_failures = [var.registry_allowed_cidrs, check.edge_protection]
}

run "database_is_private_and_can_be_created" {
  command = plan

  assert {
    condition     = azurerm_postgresql_flexible_server.this.public_network_access_enabled == false
    error_message = "A server in a delegated subnet cannot have public access."
  }
  assert {
    condition     = endswith(azurerm_private_dns_zone.database.name, ".postgres.database.azure.com") && !startswith(azurerm_private_dns_zone.database.name, "${azurerm_postgresql_flexible_server.this.name}.")
    error_message = "The server's DNS zone must end with postgres.database.azure.com and must not be named after the server."
  }
  assert {
    condition     = one(azurerm_postgresql_flexible_server.this.authentication).tenant_id == "00000000-0000-0000-0000-000000000000"
    error_message = "Microsoft Entra sign-in to the server needs a tenant."
  }
  assert {
    condition     = contains(azurerm_subnet.database.service_endpoints, "Microsoft.Storage")
    error_message = "PostgreSQL needs its storage endpoint on the subnet to archive its log."
  }

  expect_failures = [check.edge_protection]
}

run "names_are_this_projects_own" {
  command = plan

  variables {
    environment = "staging"
  }

  # "00000000-0000-0000-0000-000000000002" is the subscription this file's mock gives.
  assert {
    condition     = endswith(azurerm_key_vault.this.name, substr(sha256("00000000-0000-0000-0000-000000000002/${azurerm_resource_group.this.name}"), 0, 6))
    error_message = "The vault's name must end with a suffix of this subscription and environment, so that nobody else has it."
  }
  assert {
    condition     = can(regex("^[a-z][a-z0-9]{4,23}$", azurerm_key_vault.this.name)) && azurerm_container_registry.this.name == azurerm_key_vault.this.name
    error_message = "The vault and the registry take letters and digits, the vault at most 24."
  }
  assert {
    condition     = startswith(azurerm_postgresql_flexible_server.this.name, "${azurerm_resource_group.this.name}-") && length(azurerm_postgresql_flexible_server.this.name) <= 63
    error_message = "The database server's name must be the project's own and at most 63 characters."
  }

  expect_failures = [check.edge_protection]
}

run "the_clusters_logs_reach_the_workspace" {
  command = plan

  assert {
    condition     = one(azurerm_kubernetes_cluster.this.oms_agent).msi_auth_for_monitoring_enabled
    error_message = "The monitoring agent must use the cluster's identity: Azure retired the workspace key."
  }
  assert {
    condition     = azurerm_monitor_data_collection_rule_association.cluster.target_resource_id == azurerm_kubernetes_cluster.this.id && azurerm_monitor_data_collection_rule_association.cluster.data_collection_rule_id == azurerm_monitor_data_collection_rule.cluster.id
    error_message = "Without a rule attached to the cluster the agent collects nothing."
  }
  assert {
    condition     = one(one(azurerm_monitor_data_collection_rule.cluster.destinations).log_analytics).workspace_resource_id == azurerm_log_analytics_workspace.this.id
    error_message = "The rule must send what it collects to this project's workspace."
  }

  expect_failures = [check.edge_protection]
}

run "the_budget_starts_this_month" {
  command = plan

  assert {
    condition     = one(azurerm_consumption_budget_resource_group.monthly.time_period).start_date == formatdate("YYYY-MM-'01T00:00:00Z'", plantimestamp())
    error_message = "Azure refuses a monthly budget that starts in an earlier month."
  }

  expect_failures = [check.edge_protection]
}

run "vault_refuses_the_whole_internet" {
  command = plan

  variables {
    key_vault_allowed_cidrs = ["0.0.0.0/0"]
  }

  expect_failures = [var.key_vault_allowed_cidrs, check.edge_protection]
}
