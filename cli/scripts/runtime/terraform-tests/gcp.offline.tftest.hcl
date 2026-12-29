# Plans the generated Google Cloud Terraform with the real providers, which check what mocks do not:
# name lengths, formats and arguments that need each other. The token is not a credential, the data
# sources are overridden, and infra.mjs cuts the run off from the network.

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
  project_id         = "example-project-with-a-long-id"
  billing_account_id = "012345-567890-ABCDEF"
  edge_domain        = "api.example.com"
}

run "the_providers_accept_every_argument" {
  command = plan
}
