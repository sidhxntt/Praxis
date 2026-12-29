# The recovery deployment of docs/disaster-recovery.md, planned with the real providers and no network
# (see gcp.offline.tftest.hcl). It runs for projects with the disaster-recovery capability.

provider "google" {
  project      = "example-project-with-a-long-id"
  region       = "us-central1"
  access_token = "not-a-credential"
}
provider "google" {
  alias        = "billing"
  project      = "example-project-with-a-long-id"
  access_token = "not-a-credential"
}
provider "google-beta" {
  project      = "example-project-with-a-long-id"
  region       = "us-central1"
  access_token = "not-a-credential"
}

override_data {
  target = data.google_project.this
  values = {
    number = "123456789012"
  }
}
override_data {
  target = data.google_storage_project_service_account.this
  values = {
    member = "serviceAccount:service-123456789012@gs-project-accounts.iam.gserviceaccount.com"
  }
}

variables {
  project_id  = "example-project-with-a-long-id"
  edge_domain = "api.example.com"
}

run "the_deployment_it_replaces" {
  command = plan

  assert {
    condition     = endswith(google_compute_network.this.name, "-production") && length(google_sql_database_instance.dr) == 1
    error_message = "A normal deployment keeps its names and its replica."
  }
}

run "the_recovery_shares_no_name_with_it" {
  command = plan

  variables {
    region     = "us-east1"
    dr_region  = "us-west1"
    recovery   = true
    dr_replica = false
  }

  # Names a project can use only once, whatever the region.
  assert {
    condition = alltrue([
      for name in [
        google_compute_network.this.name,
        google_sql_database_instance.this.name,
        trimsuffix(google_compute_global_address.private_services.name, "-google"),
        trimsuffix(google_secret_manager_secret.application.secret_id, "-application"),
        google_compute_global_address.edge[0].name,
        google_compute_managed_ssl_certificate.edge[0].name,
        google_compute_ssl_policy.edge[0].name,
        google_compute_security_policy.this[0].name,
      ] : endswith(name, "-production-rec")
    ])
    error_message = "The recovery deployment must not reuse a name of the deployment it replaces."
  }
  assert {
    condition     = google_service_account.nodes.account_id == "nodes-${substr(sha256(google_compute_network.this.name), 0, 12)}"
    error_message = "The nodes' service account is unique in the project too, so its name must follow from the others."
  }
  assert {
    condition     = length(google_sql_database_instance.dr) == 0
    error_message = "Cloud SQL refuses to restore into an instance that has a replica."
  }
}
