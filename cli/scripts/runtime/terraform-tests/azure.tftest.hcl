# Plans the generated Azure Terraform against mocked providers: no cloud account, no credentials.
# infra.mjs copies this file beside the project's .tf files and runs `terraform test`.

mock_provider "azurerm" {
  mock_data "azurerm_client_config" {
    defaults = {
      tenant_id = "00000000-0000-0000-0000-000000000000"
      object_id = "00000000-0000-0000-0000-000000000001"
    }
  }
}
mock_provider "random" {}
mock_provider "kubernetes" {}

variables {
  budget_contact_email = "ops@example.com"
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
}

run "vault_refuses_the_whole_internet" {
  command = plan

  variables {
    key_vault_allowed_cidrs = ["0.0.0.0/0"]
  }

  expect_failures = [var.key_vault_allowed_cidrs]
}
