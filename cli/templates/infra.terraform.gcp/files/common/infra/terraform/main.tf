locals {
  name   = "{{projectName}}-${var.environment}"
  labels = { application = "{{projectName}}", environment = var.environment, "managed-by" = "terraform" }
  # GKE clusters and Redis instances take names of at most 40 characters.
  short_name = length(local.name) <= 40 ? local.name : "${substr(local.name, 0, 31)}-${substr(sha256(local.name), 0, 8)}"
}

resource "google_project_service" "required" {
  for_each           = toset(["artifactregistry.googleapis.com", "billingbudgets.googleapis.com", "cloudkms.googleapis.com", "compute.googleapis.com", "container.googleapis.com", "iam.googleapis.com", "secretmanager.googleapis.com", "servicenetworking.googleapis.com", "sqladmin.googleapis.com"])
  project            = var.project_id
  service            = each.value
  disable_on_destroy = false
}

resource "google_compute_network" "this" {
  name                    = local.name
  auto_create_subnetworks = false
  routing_mode            = "REGIONAL"
  project                 = var.project_id
  depends_on              = [google_project_service.required]
}
resource "google_compute_subnetwork" "this" {
  name                     = local.name
  ip_cidr_range            = "10.20.0.0/20"
  region                   = var.region
  network                  = google_compute_network.this.id
  private_ip_google_access = true
  secondary_ip_range {
    range_name    = "pods"
    ip_cidr_range = "10.24.0.0/14"
  }
  secondary_ip_range {
    range_name    = "services"
    ip_cidr_range = "10.28.0.0/20"
  }
}

# The nodes have no public address. Cloud NAT lets them and the pods call out, to pull images from
# outside Google and to reach other services; nothing can call in through it.
resource "google_compute_router" "this" {
  name    = local.name
  region  = var.region
  network = google_compute_network.this.id
}
resource "google_compute_router_nat" "this" {
  name                               = local.name
  router                             = google_compute_router.this.name
  region                             = var.region
  nat_ip_allocate_option             = "AUTO_ONLY"
  source_subnetwork_ip_ranges_to_nat = "ALL_SUBNETWORKS_ALL_IP_RANGES"
  log_config {
    enable = true
    filter = "ERRORS_ONLY"
  }
}

# Private services access: Cloud SQL and Redis run in Google's network and get their private
# addresses from this range. Each needs the connection to exist before it is created.
resource "google_compute_global_address" "private_services" {
  name          = "${local.name}-services"
  purpose       = "VPC_PEERING"
  address_type  = "INTERNAL"
  address       = "10.30.0.0"
  prefix_length = 16
  network       = google_compute_network.this.id
}
resource "google_service_networking_connection" "private_services" {
  network                 = google_compute_network.this.id
  service                 = "servicenetworking.googleapis.com"
  reserved_peering_ranges = [google_compute_global_address.private_services.name]
}

resource "google_container_cluster" "this" {
  name                        = local.short_name
  location                    = var.region
  network                     = google_compute_network.this.id
  subnetwork                  = google_compute_subnetwork.this.id
  remove_default_node_pool    = true
  initial_node_count          = 1
  deletion_protection         = true
  enable_shielded_nodes       = true
  enable_intranode_visibility = true
  release_channel { channel = "STABLE" }
  workload_identity_config { workload_pool = "${var.project_id}.svc.id.goog" }
  # Authenticate with Google identities only; no long-lived client certificate.
  master_auth {
    client_certificate_config { issue_client_certificate = false }
  }
  ip_allocation_policy {
    cluster_secondary_range_name  = "pods"
    services_secondary_range_name = "services"
  }
  private_cluster_config {
    enable_private_nodes    = true
    enable_private_endpoint = false
    master_ipv4_cidr_block  = "172.16.0.0/28"
    master_global_access_config { enabled = false }
  }
  # The Kubernetes API answers the network and the ranges in cluster_api_allowed_cidrs.
  master_authorized_networks_config {
    cidr_blocks {
      cidr_block   = "10.0.0.0/8"
      display_name = "private-networks"
    }
    dynamic "cidr_blocks" {
      for_each = var.cluster_api_allowed_cidrs
      content {
        cidr_block   = cidr_blocks.value
        display_name = "cluster-api-allowed-cidrs"
      }
    }
  }
  # Both are needed: the add-on installs Calico, and the policy turns it on for the nodes.
  addons_config {
    network_policy_config { disabled = false }
  }
  network_policy {
    enabled  = true
    provider = "CALICO"
  }
  logging_service    = "logging.googleapis.com/kubernetes"
  monitoring_service = "monitoring.googleapis.com/kubernetes"
  resource_labels    = local.labels
  depends_on         = [google_project_service.required]
  lifecycle { prevent_destroy = true }
}

# The nodes' own identity: what GKE needs to run them, and reading this project's images. The
# default one may have no role at all, or far too many.
resource "google_service_account" "nodes" {
  account_id   = "nodes-${substr(sha256(local.name), 0, 12)}"
  display_name = "${local.name} nodes"
  depends_on   = [google_project_service.required]
}
resource "google_project_iam_member" "nodes" {
  project = var.project_id
  role    = "roles/container.defaultNodeServiceAccount"
  member  = google_service_account.nodes.member
}
resource "google_artifact_registry_repository_iam_member" "nodes" {
  location   = google_artifact_registry_repository.this.location
  repository = google_artifact_registry_repository.this.name
  role       = "roles/artifactregistry.reader"
  member     = google_service_account.nodes.member
}
resource "google_container_node_pool" "application" {
  name     = "application"
  location = var.region
  cluster  = google_container_cluster.this.name
  # Per zone, and GKE uses three zones. The autoscaler decides from there.
  initial_node_count = 1
  autoscaling {
    min_node_count  = 1
    max_node_count  = 10
    location_policy = "BALANCED"
  }
  management {
    auto_repair  = true
    auto_upgrade = true
  }
  node_config {
    machine_type = "e2-standard-4"
    disk_type    = "pd-balanced"
    disk_size_gb = 100
    image_type   = "COS_CONTAINERD"
    # What the nodes may do is decided by this account's roles, not by the scope.
    service_account = google_service_account.nodes.email
    oauth_scopes    = ["https://www.googleapis.com/auth/cloud-platform"]
    shielded_instance_config {
      enable_secure_boot          = true
      enable_integrity_monitoring = true
    }
    workload_metadata_config { mode = "GKE_METADATA" }
    labels = local.labels
  }
  depends_on = [
    google_artifact_registry_repository_iam_member.nodes,
    google_compute_router_nat.this,
    google_project_iam_member.nodes,
  ]
}

resource "random_password" "database" {
  length  = 32
  special = true
}
resource "google_sql_database_instance" "this" {
  name                = local.name
  region              = var.region
  database_version    = "POSTGRES_17"
  deletion_protection = true
  settings {
    # PostgreSQL 16 and later default to Enterprise Plus, which refuses this machine type and costs more.
    edition           = "ENTERPRISE"
    tier              = "db-custom-2-7680"
    availability_type = "ZONAL"
    disk_type         = "PD_SSD"
    disk_size         = 50
    disk_autoresize   = true
    backup_configuration {
      enabled                        = true
      point_in_time_recovery_enabled = true
      # Seven days is the most the Enterprise edition keeps; Enterprise Plus keeps up to 35.
      transaction_log_retention_days = 7
      backup_retention_settings {
        retained_backups = 7
        retention_unit   = "COUNT"
      }
    }
    ip_configuration {
      ipv4_enabled                                  = false
      private_network                               = google_compute_network.this.id
      enable_private_path_for_google_cloud_services = true
      # Clients connect with sslmode=prefer (the default) or stricter; plaintext is refused.
      ssl_mode = "ENCRYPTED_ONLY"
    }
    # Connection, lock and checkpoint logging for incident review (Checkov CKV_GCP_51..54).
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
    insights_config {
      query_insights_enabled  = true
      record_application_tags = true
      record_client_address   = false
    }
    user_labels = local.labels
  }
  lifecycle { prevent_destroy = true }
  depends_on = [google_service_networking_connection.private_services]
}
resource "google_sql_user" "application" {
  name     = "app"
  instance = google_sql_database_instance.this.name
  password = random_password.database.result
}
resource "google_sql_database" "application" {
  name     = "app"
  instance = google_sql_database_instance.this.name
}

resource "google_artifact_registry_repository" "this" {
  location               = var.region
  repository_id          = local.name
  format                 = "DOCKER"
  cleanup_policy_dry_run = false
  docker_config { immutable_tags = true }
  cleanup_policies {
    id     = "keep-recent"
    action = "KEEP"
    most_recent_versions { keep_count = 20 }
  }
  labels     = local.labels
  depends_on = [google_project_service.required]
}

resource "google_kms_key_ring" "this" {
  name       = local.name
  location   = var.region
  depends_on = [google_project_service.required]
}
resource "google_kms_crypto_key" "this" {
  name            = local.name
  key_ring        = google_kms_key_ring.this.id
  rotation_period = "7776000s"
  lifecycle { prevent_destroy = true }
}
# Secret Manager encrypts with the key as its own service agent, which Google creates only on
# request. The agent may use this one key and nothing else.
resource "google_project_service_identity" "secret_manager" {
  provider   = google-beta
  project    = var.project_id
  service    = "secretmanager.googleapis.com"
  depends_on = [google_project_service.required]
}
resource "google_kms_crypto_key_iam_member" "secret_manager" {
  crypto_key_id = google_kms_crypto_key.this.id
  role          = "roles/cloudkms.cryptoKeyEncrypterDecrypter"
  member        = google_project_service_identity.secret_manager.member
}
resource "google_secret_manager_secret" "application" {
  secret_id = "${local.name}-application"
  # A key encrypts only the replicas in its own location, and this one is regional. Automatic
  # replication would need a key in the "global" location.
  replication {
    user_managed {
      replicas {
        location = google_kms_key_ring.this.location
        customer_managed_encryption { kms_key_name = google_kms_crypto_key.this.id }
      }
    }
  }
  labels = local.labels
  lifecycle { prevent_destroy = true }
  depends_on = [google_kms_crypto_key_iam_member.secret_manager]
}

# The budget API takes the project's number and, from a person's own login, a project to bill the
# call to (the google.billing provider in versions.tf).
data "google_project" "this" {
  count      = var.billing_account_id == "" ? 0 : 1
  project_id = var.project_id
}
resource "google_billing_budget" "monthly" {
  provider        = google.billing
  count           = var.billing_account_id == "" ? 0 : 1
  billing_account = var.billing_account_id
  display_name    = "${local.name} monthly"
  budget_filter { projects = ["projects/${data.google_project.this[0].number}"] }
  amount {
    specified_amount {
      currency_code = "USD"
      units         = tostring(var.monthly_budget_usd)
    }
  }
  threshold_rules { threshold_percent = 0.8 }
  threshold_rules { threshold_percent = 1.0 }
  depends_on = [google_project_service.required]
}
