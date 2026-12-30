# Edge protection: Cloud Armor with the preconfigured SQL injection rule set, attached to a
# CDN-enabled backend service for the external load balancer.
resource "google_compute_security_policy" "this" {
  name = local.name
  rule {
    action      = "deny(403)"
    priority    = 1000
    description = "SQL injection protection"
    match {
      expr { expression = "evaluatePreconfiguredWaf('sqli-v33-stable')" }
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
}
resource "google_compute_backend_service" "cdn" {
  name                  = local.name
  protocol              = "HTTP"
  load_balancing_scheme = "EXTERNAL_MANAGED"
  enable_cdn            = true
  security_policy       = google_compute_security_policy.this.id
  cdn_policy {
    cache_mode       = "CACHE_ALL_STATIC"
    default_ttl      = 3600
    client_ttl       = 3600
    max_ttl          = 86400
    negative_caching = true
    cache_key_policy {
      include_host         = true
      include_protocol     = true
      include_query_string = false
    }
  }
}

output "security_policy_id" { value = google_compute_security_policy.this.id }
