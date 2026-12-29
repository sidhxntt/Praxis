# Plans the generated AWS Terraform with the real provider, which checks what mocks do not: name
# lengths, formats and arguments that need each other. The keys are not credentials, the data
# sources are overridden, and infra.mjs cuts the run off from the network.

provider "aws" {
  region                      = "us-east-1"
  access_key                  = "not-a-credential"
  secret_key                  = "not-a-credential"
  skip_credentials_validation = true
  skip_metadata_api_check     = true
  skip_requesting_account_id  = true
}
provider "aws" {
  alias                       = "dr"
  region                      = "us-west-2"
  access_key                  = "not-a-credential"
  secret_key                  = "not-a-credential"
  skip_credentials_validation = true
  skip_metadata_api_check     = true
  skip_requesting_account_id  = true
}

override_data {
  target = data.aws_availability_zones.available
  values = {
    names = ["us-east-1a", "us-east-1b"]
  }
}
override_data {
  target = data.aws_caller_identity.current
  values = {
    account_id = "123456789012"
  }
}
override_data {
  target = data.aws_caller_identity.dr
  values = {
    account_id = "123456789012"
  }
}

variables {
  budget_contact_email = "ops@example.com"
  edge_certificate_arn = "arn:aws:acm:us-east-1:123456789012:certificate/12345678-1234-1234-1234-123456789012"
}

run "the_provider_accepts_every_argument" {
  command = plan
}
