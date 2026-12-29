# Only the virtual network reaches the account, through the private endpoint below, and only
# identities with a role on its data: grant yours "Storage Blob Data Contributor". It speaks
# Azure's Blob API, not the S3 API the generated storage code uses.
resource "azurerm_storage_account" "application" {
  name                              = substr("${replace(local.name, "-", "")}app", 0, 24)
  resource_group_name               = azurerm_resource_group.this.name
  location                          = azurerm_resource_group.this.location
  account_tier                      = "Standard"
  account_replication_type          = "GZRS"
  min_tls_version                   = "TLS1_2"
  public_network_access_enabled     = false
  allow_nested_items_to_be_public   = false
  shared_access_key_enabled         = false
  infrastructure_encryption_enabled = true
  blob_properties {
    versioning_enabled = true
    delete_retention_policy { days = 30 }
    container_delete_retention_policy { days = 30 }
  }
  tags = local.tags
  lifecycle { prevent_destroy = true }
}

resource "azurerm_storage_container" "application" {
  name                  = "praxis"
  storage_account_id    = azurerm_storage_account.application.id
  container_access_type = "private"
}

resource "azurerm_private_dns_zone" "storage" {
  name                = "privatelink.blob.core.windows.net"
  resource_group_name = azurerm_resource_group.this.name
  tags                = local.tags
}
resource "azurerm_private_dns_zone_virtual_network_link" "storage" {
  name                  = "storage"
  private_dns_zone_name = azurerm_private_dns_zone.storage.name
  virtual_network_id    = azurerm_virtual_network.this.id
  resource_group_name   = azurerm_resource_group.this.name
}
resource "azurerm_private_endpoint" "storage" {
  name                = "${local.name}-storage"
  location            = azurerm_resource_group.this.location
  resource_group_name = azurerm_resource_group.this.name
  subnet_id           = azurerm_subnet.private_endpoints.id
  private_service_connection {
    name                           = "storage"
    private_connection_resource_id = azurerm_storage_account.application.id
    subresource_names              = ["blob"]
    is_manual_connection           = false
  }
  private_dns_zone_group {
    name                 = "storage"
    private_dns_zone_ids = [azurerm_private_dns_zone.storage.id]
  }
  tags = local.tags
}

output "storage_blob_endpoint" { value = azurerm_storage_account.application.primary_blob_endpoint }
