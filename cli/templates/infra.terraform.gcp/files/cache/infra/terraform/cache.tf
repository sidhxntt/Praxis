resource "google_project_service" "redis" {
  project            = var.project_id
  service            = "redis.googleapis.com"
  disable_on_destroy = false
}

# STANDARD_HA keeps a standby in another zone. Read replicas are a separate option, from 5 GB up.
resource "google_redis_instance" "this" {
  name                    = local.short_name
  region                  = var.region
  tier                    = "STANDARD_HA"
  memory_size_gb          = 2
  redis_version           = "REDIS_7_2"
  authorized_network      = google_compute_network.this.id
  connect_mode            = "PRIVATE_SERVICE_ACCESS"
  auth_enabled            = true
  transit_encryption_mode = "SERVER_AUTHENTICATION"
  maintenance_policy {
    weekly_maintenance_window {
      day = "SUNDAY"
      start_time {
        hours   = 3
        minutes = 0
        seconds = 0
        nanos   = 0
      }
    }
  }
  labels = local.labels
  lifecycle { prevent_destroy = true }
  depends_on = [
    google_project_service.redis,
    google_service_networking_connection.private_services,
  ]
}

# For redis-url: rediss://, with the password and the certificate authority below.
output "cache_address" { value = "${google_redis_instance.this.host}:${google_redis_instance.this.port}" }
output "cache_password" {
  value     = google_redis_instance.this.auth_string
  sensitive = true
}
output "cache_ca_certificate" { value = google_redis_instance.this.server_ca_certs[0].cert }
