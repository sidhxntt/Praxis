# Cloud Storage encrypts with the key as its service agent; reading the agent also creates it.
data "google_storage_project_service_account" "this" {
  project = var.project_id
}
resource "google_kms_crypto_key_iam_member" "storage" {
  crypto_key_id = google_kms_crypto_key.this.id
  role          = "roles/cloudkms.cryptoKeyEncrypterDecrypter"
  member        = data.google_storage_project_service_account.this.member
}

resource "google_storage_bucket" "application" {
  name                        = "${var.project_id}-${local.name}"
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
