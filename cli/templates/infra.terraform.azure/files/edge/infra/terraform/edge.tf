# Edge protection: the API's only public address is an Application Gateway with a web application
# firewall policy on it. The gateway sends requests to the api-edge Service (k8s/base/service.yaml),
# an internal load balancer with a private address, so there is no way around the firewall.
# None of it is created, and the API stays private, until edge_certificate_name is set.

variable "edge_certificate_name" {
  type        = string
  description = "Certificate for the API's domain in this project's Key Vault. Turns the public gateway and its firewall on; empty leaves the API private"
  default     = ""
  validation {
    condition     = can(regex("^[0-9a-zA-Z-]{0,127}$", var.edge_certificate_name))
    error_message = "edge_certificate_name is the certificate's name in the Key Vault: letters, digits and hyphens."
  }
}

locals {
  edge = var.edge_certificate_name == "" ? 0 : 1
  # The address of the api-edge Service in k8s/base/service.yaml, inside the edge-origin subnet.
  edge_origin_address = "10.10.19.10"
}

check "edge_protection" {
  assert {
    condition     = var.edge_certificate_name != ""
    error_message = "Edge protection is off and the API has no public address. Set edge_certificate_name (a certificate in the Key Vault) to create both. An Ingress or a public LoadBalancer Service you add yourself is not behind this firewall."
  }
}

# The people who write secrets also import the certificate.
resource "azurerm_role_assignment" "key_vault_certificate_importers" {
  for_each             = var.key_vault_operator_object_ids
  scope                = azurerm_key_vault.this.id
  role_definition_name = "Key Vault Certificates Officer"
  principal_id         = each.value
}

resource "azurerm_subnet" "edge" {
  count                = local.edge
  name                 = "edge"
  resource_group_name  = azurerm_resource_group.this.name
  virtual_network_name = azurerm_virtual_network.this.name
  address_prefixes     = ["10.10.18.0/24"]
}
resource "azurerm_subnet" "edge_origin" {
  count                = local.edge
  name                 = "edge-origin"
  resource_group_name  = azurerm_resource_group.this.name
  virtual_network_name = azurerm_virtual_network.this.name
  address_prefixes     = ["10.10.19.0/28"]
}
# AKS creates the internal load balancer: its identity joins the address and the nodes to it.
resource "azurerm_role_assignment" "edge_origin" {
  count                = local.edge
  scope                = azurerm_subnet.edge_origin[0].id
  role_definition_name = "Network Contributor"
  principal_id         = azurerm_kubernetes_cluster.this.identity[0].principal_id
  principal_type       = "ServicePrincipal"
}
resource "azurerm_role_assignment" "edge_nodes" {
  count                = local.edge
  scope                = azurerm_subnet.aks.id
  role_definition_name = "Network Contributor"
  principal_id         = azurerm_kubernetes_cluster.this.identity[0].principal_id
  principal_type       = "ServicePrincipal"
}

# The gateway's identity reads its one certificate and nothing else in the vault.
resource "azurerm_user_assigned_identity" "edge" {
  count               = local.edge
  name                = "${local.name}-edge"
  resource_group_name = azurerm_resource_group.this.name
  location            = azurerm_resource_group.this.location
  tags                = local.tags
}
resource "azurerm_role_assignment" "edge_certificate" {
  count                = local.edge
  scope                = "${azurerm_key_vault.this.id}/secrets/${var.edge_certificate_name}"
  role_definition_name = "Key Vault Secrets User"
  principal_id         = azurerm_user_assigned_identity.edge[0].principal_id
  principal_type       = "ServicePrincipal"
}

resource "azurerm_web_application_firewall_policy" "this" {
  count               = local.edge
  name                = local.name
  resource_group_name = azurerm_resource_group.this.name
  location            = azurerm_resource_group.this.location
  policy_settings {
    enabled = true
    mode    = "Prevention"
    # The API's own default limit (HTTP_BODY_LIMIT_BYTES); the firewall's default is 128 KB.
    max_request_body_size_in_kb = 1024
  }
  # Prometheus scrapes the API inside the cluster; metrics are not public.
  custom_rules {
    name      = "MetricsArePrivate"
    priority  = 1
    rule_type = "MatchRule"
    action    = "Block"
    match_conditions {
      match_variables { variable_name = "RequestUri" }
      operator     = "BeginsWith"
      match_values = ["/metrics"]
      transforms   = ["UrlDecode", "Lowercase"]
    }
  }
  managed_rules {
    managed_rule_set {
      type    = "OWASP"
      version = "3.2"
    }
  }
  tags = local.tags
}

resource "azurerm_public_ip" "edge" {
  count               = local.edge
  name                = "${local.name}-edge"
  resource_group_name = azurerm_resource_group.this.name
  location            = azurerm_resource_group.this.location
  allocation_method   = "Static"
  sku                 = "Standard"
  zones               = ["1", "2", "3"]
  tags                = local.tags
}
resource "azurerm_application_gateway" "edge" {
  count               = local.edge
  name                = "${local.name}-edge"
  resource_group_name = azurerm_resource_group.this.name
  location            = azurerm_resource_group.this.location
  firewall_policy_id  = azurerm_web_application_firewall_policy.this[0].id
  zones               = ["1", "2", "3"]
  sku {
    name = "WAF_v2"
    tier = "WAF_v2"
  }
  autoscale_configuration {
    min_capacity = 1
    max_capacity = 10
  }
  identity {
    type         = "UserAssigned"
    identity_ids = [azurerm_user_assigned_identity.edge[0].id]
  }
  gateway_ip_configuration {
    name      = "edge"
    subnet_id = azurerm_subnet.edge[0].id
  }
  frontend_ip_configuration {
    name                 = "public"
    public_ip_address_id = azurerm_public_ip.edge[0].id
  }
  frontend_port {
    name = "https"
    port = 443
  }
  ssl_policy {
    policy_type = "Predefined"
    policy_name = "AppGwSslPolicy20220101S"
  }
  # Without a version, the gateway picks up a renewed certificate by itself.
  ssl_certificate {
    name                = "api"
    key_vault_secret_id = "${azurerm_key_vault.this.vault_uri}secrets/${var.edge_certificate_name}"
  }
  http_listener {
    name                           = "https"
    frontend_ip_configuration_name = "public"
    frontend_port_name             = "https"
    protocol                       = "Https"
    ssl_certificate_name           = "api"
  }
  backend_address_pool {
    name         = "api"
    ip_addresses = [local.edge_origin_address]
  }
  backend_http_settings {
    name                  = "api"
    port                  = 80
    protocol              = "Http"
    cookie_based_affinity = "Disabled"
    request_timeout       = 60
    probe_name            = "ready"
  }
  probe {
    name                = "ready"
    protocol            = "Http"
    host                = "api"
    path                = "{{healthReadyPath}}"
    interval            = 10
    timeout             = 5
    unhealthy_threshold = 2
  }
  # The gateway adds the client as "address:port", which the API cannot read as an address.
  rewrite_rule_set {
    name = "client-address"
    rewrite_rule {
      name          = "client-address"
      rule_sequence = 100
      request_header_configuration {
        header_name  = "X-Forwarded-For"
        header_value = "{var_client_ip}"
      }
    }
  }
  request_routing_rule {
    name                       = "api"
    priority                   = 100
    rule_type                  = "Basic"
    http_listener_name         = "https"
    backend_address_pool_name  = "api"
    backend_http_settings_name = "api"
    rewrite_rule_set_name      = "client-address"
  }
  tags = local.tags
  depends_on = [
    azurerm_role_assignment.edge_certificate,
    azurerm_private_endpoint.key_vault,
    azurerm_private_dns_zone_virtual_network_link.key_vault,
  ]
}

# Point the API's domain here with an A record. Null while edge protection is off.
output "edge_address" { value = one(azurerm_public_ip.edge[*].ip_address) }
output "waf_policy_id" { value = one(azurerm_web_application_firewall_policy.this[*].id) }
