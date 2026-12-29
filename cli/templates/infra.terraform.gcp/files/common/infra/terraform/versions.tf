terraform {
  required_version = ">= 1.15.0, < 2.0.0"
  required_providers {
    google      = { source = "hashicorp/google", version = "~> 7.40" }
    google-beta = { source = "hashicorp/google-beta", version = "~> 7.40" }
    random      = { source = "hashicorp/random", version = "~> 3.7" }
  }
  backend "gcs" {}
}

provider "google" {
  project = var.project_id
  region  = var.region
}
provider "google" {
  alias                 = "billing"
  project               = var.project_id
  billing_project       = var.project_id
  user_project_override = true
}
# Only for google_project_service_identity, which the google provider does not have.
provider "google-beta" {
  project = var.project_id
  region  = var.region
}
