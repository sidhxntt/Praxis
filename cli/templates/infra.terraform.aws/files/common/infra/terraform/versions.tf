terraform {
  required_version = ">= 1.15.0, < 2.0.0"
  required_providers {
    aws = { source = "hashicorp/aws", version = "~> 6.55" }
  }
  backend "s3" {}
}

provider "aws" {
  region = var.region
  default_tags { tags = local.tags }
}
