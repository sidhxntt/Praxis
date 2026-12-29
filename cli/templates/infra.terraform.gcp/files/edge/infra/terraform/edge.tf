# Edge protection: the API's only public address is Google's HTTPS load balancer with a Cloud Armor
# policy on it. GKE builds the load balancer from the api-edge Ingress (k8s/base/service.yaml),
# which names the address, certificate and policies below. It sends requests straight to the private
# pods, so there is no way around the policy, and GKE refuses to build it while one is missing.
# None of it is created, and the API stays private, until edge_domain is set.

variable "edge_domain" {
  type        = string
  description = "The API's domain, such as api.example.com. Turns the public load balancer and its Cloud Armor policy on; empty leaves the API private"
  default     = ""
  validation {
    condition     = var.edge_domain == "" || (length(var.edge_domain) <= 63 && can(regex("^([a-z0-9]([a-z0-9-]*[a-z0-9])?\\.)+[a-z]{2,}$", var.edge_domain)))
    error_message = "edge_domain must be a domain name of at most 63 characters, such as api.example.com."
  }
}

locals {
  edge = var.edge_domain == "" ? 0 : 1
}

check "edge_protection" {
  assert {
    condition     = var.edge_domain != ""
    error_message = "Edge protection is off and the API has no public address. Set edge_domain (the API's domain) to create both. An Ingress or a public LoadBalancer Service you add yourself is not behind this firewall."
  }
}

resource "google_compute_global_address" "edge" {
  count      = local.edge
  name       = local.name
  depends_on = [google_project_service.required]
}
# Google issues and renews it once the domain points at edge_address and the Ingress is up.
resource "google_compute_managed_ssl_certificate" "edge" {
  count = local.edge
  name  = local.name
  managed { domains = [var.edge_domain] }
  depends_on = [google_project_service.required]
}
resource "google_compute_ssl_policy" "edge" {
  count           = local.edge
  name            = local.name
  profile         = "MODERN"
  min_tls_version = "TLS_1_2"
  depends_on      = [google_project_service.required]
}

resource "google_compute_security_policy" "this" {
  count = local.edge
  name  = local.name
  rule {
    action      = "deny(403)"
    priority    = 900
    description = "Metrics are private: Prometheus scrapes the API inside the cluster"
    match {
      expr { expression = "request.path.lower().urlDecode().startsWith('/metrics')" }
    }
  }
  # Sensitivity 1 holds the high-confidence signatures; the default, 4, also blocks ordinary requests.
  rule {
    action      = "deny(403)"
    priority    = 1000
    description = "SQL injection protection"
    match {
      expr { expression = "evaluatePreconfiguredWaf('sqli-v33-stable', {'sensitivity': 1})" }
    }
  }
  rule {
    action      = "deny(403)"
    priority    = 1001
    description = "Log4j (CVE-2021-44228) lookups"
    match {
      expr { expression = "evaluatePreconfiguredWaf('cve-canary')" }
    }
  }
  rule {
    action   = "allow"
    priority = 2147483647
    match {
      versioned_expr = "SRC_IPS_V1"
      config { src_ip_ranges = ["*"] }
    }
  }
  depends_on = [google_project_service.required]
}

# Point edge_domain here with an A record. Null while edge protection is off.
output "edge_address" { value = one(google_compute_global_address.edge[*].address) }
output "security_policy_id" { value = one(google_compute_security_policy.this[*].id) }
