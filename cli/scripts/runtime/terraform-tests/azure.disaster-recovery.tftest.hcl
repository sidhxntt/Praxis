# The recovery deployment of docs/disaster-recovery.md, planned with the real provider and no network
# (see azure.offline.tftest.hcl). It runs for projects with the disaster-recovery capability.

provider "azurerm" {
  subscription_id                 = "00000000-0000-0000-0000-000000000004"
  tenant_id                       = "00000000-0000-0000-0000-000000000003"
  use_msi                         = true
  use_cli                         = false
  resource_provider_registrations = "none"
  features {
    storage {
      data_plane_available = false
    }
  }
}

variables {
  budget_contact_email     = "ops@example.com"
  cluster_admin_object_ids = ["11111111-2222-3333-4444-555555555555"]
}

run "the_deployment_it_replaces" {
  command = plan

  assert {
    condition     = endswith(azurerm_resource_group.this.name, "-production") && one(azurerm_postgresql_flexible_server.this.high_availability).mode == "ZoneRedundant" && azurerm_postgresql_flexible_server.this.geo_redundant_backup_enabled
    error_message = "A normal deployment keeps its names, its standby and the backups a recovery starts from."
  }

  expect_failures = [check.edge_protection]
}

run "the_recovery_shares_no_name_with_it" {
  command = plan

  variables {
    location    = "eastus2"
    dr_location = "westus3"
    recovery    = true
  }

  assert {
    condition = alltrue([
      for name in [
        azurerm_resource_group.this.name,
        azurerm_kubernetes_cluster.this.name,
        trimsuffix(azurerm_kubernetes_cluster.this.node_resource_group, "-nodes"),
        trimsuffix(azurerm_virtual_network.this.name, "-vnet"),
        trimsuffix(azurerm_private_dns_zone.database.name, "-private.postgres.database.azure.com"),
      ] : endswith(name, "-production-rec")
    ])
    error_message = "The recovery deployment must not reuse a name of the deployment it replaces, and the guide's commands name these."
  }
  # Unlike every other Azure customer's, and so unlike the primary deployment's too.
  assert {
    condition = alltrue([
      for name in [azurerm_postgresql_flexible_server.this.name, azurerm_container_registry.this.name, azurerm_key_vault.this.name] :
      endswith(name, substr(sha256("00000000-0000-0000-0000-000000000004/${azurerm_resource_group.this.name}"), 0, 6))
    ])
    error_message = "The server, the registry and the vault must take their suffix from the recovery deployment's own name."
  }
  assert {
    condition     = length(azurerm_postgresql_flexible_server.this.high_availability) == 0 && azurerm_resource_group.this.location == "eastus2"
    error_message = "The recovery region may refuse a zone-redundant database, which would stop the recovery."
  }

  expect_failures = [check.edge_protection]
}
