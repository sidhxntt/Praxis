output "cluster_name" { value = azurerm_kubernetes_cluster.this.name }
output "database_fqdn" {
  value     = azurerm_postgresql_flexible_server.this.fqdn
  sensitive = true
}
output "registry_url" { value = azurerm_container_registry.this.login_server }
output "key_vault_id" { value = azurerm_key_vault.this.id }
output "key_vault_uri" { value = azurerm_key_vault.this.vault_uri }
# The database-url of the application secret. The password is encoded for a URL, where characters it
# can hold, such as # and ?, would otherwise cut it short.
output "database_url" {
  value     = "postgresql://appadmin:${urlencode(random_password.database.result)}@${azurerm_postgresql_flexible_server.this.fqdn}:5432/postgres?sslmode=require"
  sensitive = true
}
# The same password as it is, for tools that ask for it (user appadmin). The state holds it either way.
output "database_administrator_password" {
  value     = random_password.database.result
  sensitive = true
}
# The Key Vault secret k8s/base/external-secret.yaml reads. Create it yourself: a secret
# Terraform managed would copy its values into the state.
output "application_secret_name" { value = "${local.name}-application" }
