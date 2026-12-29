# Plans the generated Google Cloud Terraform against mocked providers: no cloud account, no credentials.
# infra.mjs copies this file beside the project's .tf files and runs `terraform test`.

mock_provider "google" {}
mock_provider "random" {}
mock_provider "kubernetes" {}

run "plans" {
  command = plan
}
