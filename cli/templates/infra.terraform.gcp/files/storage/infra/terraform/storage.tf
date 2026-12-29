resource "google_project_service" "storage" {
  project            = var.project_id
  service            = "storage.googleapis.com"
  disable_on_destroy = false
}

# Cloud Storage encrypts with the key as its service agent; reading the agent also creates it.
data "google_storage_project_service_account" "this" {
  project    = var.project_id
  depends_on = [google_project_service.storage]
}
resource "google_kms_crypto_key_iam_member" "storage" {
  crypto_key_id = google_kms_crypto_key.this.id
  role          = "roles/cloudkms.cryptoKeyEncrypterDecrypter"
  member        = data.google_storage_project_service_account.this.member
}

locals {
  # Bucket names are unique in all of Google Cloud and at most 63 characters.
  full_bucket_name = "${var.project_id}-${local.name}"
  bucket_name      = length(local.full_bucket_name) <= 63 ? local.full_bucket_name : "${substr(local.full_bucket_name, 0, 54)}-${substr(sha256(local.full_bucket_name), 0, 8)}"
}
resource "google_storage_bucket" "application" {
  name                        = local.bucket_name
  location                    = var.region
  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"
  force_destroy               = false
  versioning { enabled = true }
  encryption { default_kms_key_name = google_kms_crypto_key.this.id }
  lifecycle_rule {
    condition {
      age        = 90
      with_state = "ARCHIVED"
    }
    action { type = "Delete" }
  }
  labels = local.labels
  lifecycle { prevent_destroy = true }
  depends_on = [google_kms_crypto_key_iam_member.storage]
}
