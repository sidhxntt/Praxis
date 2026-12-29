# Multi-region disaster recovery: a cross-region Cloud SQL read replica keeps a continuously
# replicated copy of the database in a second region and can be promoted if the primary region
# is lost. The restore procedure is in docs/disaster-recovery.md.

variable "dr_region" {
  type        = string
  description = "Recovery region that hosts the cross-region database replica"
  default     = "us-east1"
  validation {
    condition     = can(regex("^[a-z]+-[a-z]+[0-9]$", var.dr_region)) && var.dr_region != var.region
    error_message = "dr_region must be a valid GCP region different from region."
  }
}

variable "dr_replica" {
  type        = bool
  description = "Keep the replica in dr_region. Set to false while you restore a backup into this deployment: Cloud SQL refuses that for a database with a replica"
  default     = true
}
variable "recovery" {
  type        = bool
  description = "This is the recovery deployment. Its names end in -rec, so that it can run in the same project as the one it replaces"
  default     = false
}

resource "google_sql_database_instance" "dr" {
  count                = var.dr_replica ? 1 : 0
  name                 = "${local.name}-dr"
  region               = var.dr_region
  database_version     = google_sql_database_instance.this.database_version
  master_instance_name = google_sql_database_instance.this.name
  deletion_protection  = true
  settings {
    edition           = "ENTERPRISE"
    tier              = "db-custom-2-7680"
    availability_type = "ZONAL"
    disk_type         = "PD_SSD"
    disk_autoresize   = true
    ip_configuration {
      ipv4_enabled                                  = false
      private_network                               = google_compute_network.this.id
      enable_private_path_for_google_cloud_services = true
      ssl_mode                                      = "ENCRYPTED_ONLY"
    }
    database_flags {
      name  = "log_checkpoints"
      value = "on"
    }
    database_flags {
      name  = "log_connections"
      value = "on"
    }
    database_flags {
      name  = "log_disconnections"
      value = "on"
    }
    database_flags {
      name  = "log_lock_waits"
      value = "on"
    }
    user_labels = local.labels
  }
  lifecycle { prevent_destroy = true }
  depends_on = [google_service_networking_connection.private_services]
}

output "dr_region" { value = var.dr_region }
output "dr_database_connection_name" {
  value     = one(google_sql_database_instance.dr[*].connection_name)
  sensitive = true
}
