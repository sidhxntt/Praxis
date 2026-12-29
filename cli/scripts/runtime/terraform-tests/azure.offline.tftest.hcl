# Plans the generated Azure Terraform with the real provider, which checks what mocks do not: name
# lengths, formats and arguments that need each other. infra.mjs gives it a token that opens nothing
# (ARM_MSI_ENDPOINT) and cuts the run off from the network.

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
  budget_contact_email          = "ops@example.com"
  edge_certificate_name         = "api"
  cluster_admin_object_ids      = ["11111111-2222-3333-4444-555555555555"]
  registry_allowed_cidrs        = ["203.0.113.7/32"]
  registry_pusher_object_ids    = ["11111111-2222-3333-4444-555555555555"]
  key_vault_allowed_cidrs       = ["203.0.113.7/32"]
  key_vault_operator_object_ids = ["11111111-2222-3333-4444-555555555555"]
}

run "the_provider_accepts_every_argument" {
  command = plan
}
