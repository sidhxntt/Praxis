# Plans the generated Google Cloud Terraform against mocked providers: no cloud account, no credentials.
# infra.mjs copies this file beside the project's .tf files and runs `terraform test`.

mock_provider "google" {
  mock_data "google_storage_project_service_account" {
    defaults = {
      member = "serviceAccount:service-123456789012@gs-project-accounts.iam.gserviceaccount.com"
    }
  }
}
mock_provider "google-beta" {}
mock_provider "random" {}
mock_provider "kubernetes" {}

run "secret_key_matches_its_replica" {
  command = plan

  variables {
    region = "europe-west1"
  }

  assert {
    condition     = length(google_secret_manager_secret.application.replication[0].auto) == 0
    error_message = "Automatic replication accepts only a key in the global location; this key is regional."
  }
  assert {
    condition = alltrue([
      for replica in google_secret_manager_secret.application.replication[0].user_managed[0].replicas :
      replica.location == google_kms_key_ring.this.location && length(replica.customer_managed_encryption) == 1
    ])
    error_message = "Every replica needs a key from its own region."
  }
  assert {
    condition     = google_project_service_identity.secret_manager.service == "secretmanager.googleapis.com"
    error_message = "Secret Manager's service agent must exist before it can be given the key."
  }
  assert {
    condition     = google_kms_crypto_key_iam_member.secret_manager.role == "roles/cloudkms.cryptoKeyEncrypterDecrypter"
    error_message = "Secret Manager must be able to use the key, and only to encrypt and decrypt."
  }
}
