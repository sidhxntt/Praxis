# Plans the generated Google Cloud Terraform against mocked providers: no cloud account, no credentials.
# infra.mjs copies this file beside the project's .tf files and runs `terraform test`.

mock_provider "google" {
  # Known at plan time, so the runs can check the output.
  mock_resource "google_compute_global_address" {
    override_during = plan
    defaults = {
      address = "198.51.100.10"
    }
  }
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
  assert {
    condition     = length(google_compute_security_policy.this) == 0 && length(google_compute_global_address.edge) == 0 && output.edge_address == null
    error_message = "Without a domain there must be no public address and no unattached policy."
  }

  # The warning that says edge protection is off, on every plan.
  expect_failures = [check.edge_protection]
}

run "the_edge_has_the_names_the_ingress_uses" {
  command = plan

  variables {
    edge_domain = "api.example.com"
  }

  # GKE attaches them by name (k8s/base/service.yaml); proTerraform.test.ts compares the two files.
  assert {
    condition = alltrue([
      for name in [google_compute_security_policy.this[0].name, google_compute_global_address.edge[0].name, google_compute_managed_ssl_certificate.edge[0].name, google_compute_ssl_policy.edge[0].name] :
      endswith(name, "-production")
    ])
    error_message = "The policy, address, certificate and TLS policy must have the names the Ingress refers to."
  }
  assert {
    condition     = one(google_compute_managed_ssl_certificate.edge[0].managed).domains[0] == "api.example.com" && output.edge_address == "198.51.100.10"
    error_message = "The certificate must be for the domain, and the user needs the address to point it at."
  }
}
