resource "azurerm_redis_cache" "this" {
  name                          = local.name
  location                      = azurerm_resource_group.this.location
  resource_group_name           = azurerm_resource_group.this.name
  capacity                      = 1
  family                        = "P"
  sku_name                      = "Premium"
  non_ssl_port_enabled          = false
  minimum_tls_version           = "1.2"
  public_network_access_enabled = false
  zones                         = ["1", "2", "3"]
  redis_configuration {
    aof_backup_enabled              = true
    aof_storage_connection_string_0 = azurerm_storage_account.cache.primary_blob_connection_string
  }
  tags = local.tags
  lifecycle { prevent_destroy = true }
}

resource "azurerm_storage_account" "cache" {
  # Checkov findings accepted for this storage account only.
  #checkov:skip=CKV_AZURE_206:The Redis persistence account keeps zone-redundant (ZRS) copies; geo-replication is a cost decision.
  #checkov:skip=CKV2_AZURE_38:The Redis persistence account is rewritten by Redis; soft delete would keep every snapshot.
  #checkov:skip=CKV2_AZURE_40:Azure Cache for Redis persistence authenticates to its storage account with a shared key.
  #checkov:skip=CKV2_AZURE_41:Azure Cache for Redis persistence authenticates to its storage account with a shared key.
  name                            = substr("${replace(local.name, "-", "")}cache", 0, 24)
  resource_group_name             = azurerm_resource_group.this.name
  location                        = azurerm_resource_group.this.location
  account_tier                    = "Standard"
  account_replication_type        = "ZRS"
  min_tls_version                 = "TLS1_2"
  public_network_access_enabled   = false
  allow_nested_items_to_be_public = false
  tags                            = local.tags
}
