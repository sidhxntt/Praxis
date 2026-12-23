# Edge protection: an OWASP web application firewall policy in prevention mode, for the
# Application Gateway ingress, and an Azure Front Door Premium profile for public entry points.
resource "azurerm_web_application_firewall_policy" "this" {
  name                = local.name
  resource_group_name = azurerm_resource_group.this.name
  location            = azurerm_resource_group.this.location
  policy_settings {
    enabled = true
    mode    = "Prevention"
  }
  managed_rules {
    managed_rule_set {
      type    = "OWASP"
      version = "3.2"
    }
  }
  tags = local.tags
}
resource "azurerm_cdn_frontdoor_profile" "this" {
  name                = local.name
  resource_group_name = azurerm_resource_group.this.name
  sku_name            = "Premium_AzureFrontDoor"
  tags                = local.tags
}

output "waf_policy_id" { value = azurerm_web_application_firewall_policy.this.id }
