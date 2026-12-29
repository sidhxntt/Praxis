# Azure Managed Redis. Its predecessor, Azure Cache for Redis, no longer accepts new customers.
# Only the virtual network reaches it, through the private endpoint below.
resource "azurerm_managed_redis" "this" {
  name                  = local.unique_name
  location              = azurerm_resource_group.this.location
  resource_group_name   = azurerm_resource_group.this.name
  sku_name              = "Balanced_B5"
  public_network_access = "Disabled"
  default_database {
    # The application signs in with the password in its Redis URL, over TLS.
    access_keys_authentication_enabled = true
    # The queues and the cache use commands on several keys, which a clustered Redis refuses.
    clustering_policy                             = "NoCluster"
    persistence_append_only_file_backup_frequency = "1s"
  }
  tags = local.tags
  lifecycle { prevent_destroy = true }
}

resource "azurerm_private_dns_zone" "redis" {
  name                = "privatelink.redis.azure.net"
  resource_group_name = azurerm_resource_group.this.name
  tags                = local.tags
}
resource "azurerm_private_dns_zone_virtual_network_link" "redis" {
  name                  = "redis"
  private_dns_zone_name = azurerm_private_dns_zone.redis.name
  virtual_network_id    = azurerm_virtual_network.this.id
  resource_group_name   = azurerm_resource_group.this.name
}
resource "azurerm_private_endpoint" "redis" {
  name                = "${local.name}-redis"
  location            = azurerm_resource_group.this.location
  resource_group_name = azurerm_resource_group.this.name
  subnet_id           = azurerm_subnet.private_endpoints.id
  private_service_connection {
    name                           = "redis"
    private_connection_resource_id = azurerm_managed_redis.this.id
    subresource_names              = ["redisEnterprise"]
    is_manual_connection           = false
  }
  private_dns_zone_group {
    name                 = "redis"
    private_dns_zone_ids = [azurerm_private_dns_zone.redis.id]
  }
  tags = local.tags
}

# REDIS_URL for the application. It holds the password: keep it in the application secret. With
# Celery (background jobs on Django) add ?ssl_cert_reqs=required, which Celery asks for over TLS.
output "redis_url" {
  value     = "rediss://:${urlencode(azurerm_managed_redis.this.default_database[0].primary_access_key)}@${azurerm_managed_redis.this.hostname}:${azurerm_managed_redis.this.default_database[0].port}/0"
  sensitive = true
}
