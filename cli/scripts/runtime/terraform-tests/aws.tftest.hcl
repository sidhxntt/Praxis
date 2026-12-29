# Plans the generated AWS Terraform against mocked providers: no cloud account, no credentials.
# infra.mjs copies this file beside the project's .tf files and runs `terraform test`.

mock_provider "aws" {
  mock_data "aws_availability_zones" {
    defaults = {
      names = ["us-east-1a", "us-east-1b"]
    }
  }
  mock_data "aws_caller_identity" {
    defaults = {
      account_id = "123456789012"
    }
  }
  mock_data "aws_iam_policy_document" {
    defaults = {
      json = "{\"Version\":\"2012-10-17\",\"Statement\":[]}"
    }
  }
}
mock_provider "aws" {
  alias = "dr"
}
mock_provider "kubernetes" {}

variables {
  budget_contact_email = "ops@example.com"
}

run "plans" {
  command = plan
}
