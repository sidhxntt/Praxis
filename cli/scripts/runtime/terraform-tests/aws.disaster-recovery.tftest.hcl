# The recovery deployment of docs/disaster-recovery.md, planned with the real provider and no network
# (see aws.offline.tftest.hcl). It runs for projects with the disaster-recovery capability.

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
}

run "the_deployment_it_replaces" {
  command = plan

  assert {
    condition     = endswith(aws_iam_role.nodes.name, "-production-nodes") && length(aws_db_instance_automated_backups_replication.dr) == 1 && length(aws_db_instance.this.restore_to_point_in_time) == 0
    error_message = "A normal deployment keeps its names, copies its backups and starts with an empty database."
  }

  expect_failures = [check.edge_protection]
}

run "the_recovery_shares_no_name_with_it" {
  command = plan

  variables {
    dr_region           = "eu-west-1"
    recovery            = true
    recovery_backup_arn = "arn:aws:rds:us-west-2:123456789012:auto-backup:ab-l2ijcexjp7xq7hoj4siexample"
    dr_backups          = false
  }

  # Names an account can use only once, whatever the region.
  assert {
    condition = alltrue([
      for name in [
        trimsuffix(aws_iam_role.eks.name, "-eks"),
        trimsuffix(aws_iam_role.nodes.name, "-nodes"),
        trimsuffix(aws_budgets_budget.monthly.name, "-monthly"),
        aws_db_instance.this.identifier,
        aws_ecr_repository.this.name,
        aws_eks_cluster.this.name,
      ] : endswith(name, "-production-rec")
    ])
    error_message = "The recovery deployment must not reuse a name of the deployment it replaces."
  }
  assert {
    condition     = one(aws_db_instance.this.restore_to_point_in_time).use_latest_restorable_time && aws_db_instance.this.db_subnet_group_name == aws_db_subnet_group.this.name
    error_message = "The database must be restored from the backup, into this deployment's network."
  }
  assert {
    condition     = length(aws_db_instance_automated_backups_replication.dr) == 0
    error_message = "A database that is being restored has no backups to copy yet."
  }

  expect_failures = [check.edge_protection]
}

run "a_backup_is_only_for_a_recovery" {
  command = plan

  variables {
    recovery_backup_arn = "arn:aws:rds:us-west-2:123456789012:auto-backup:ab-l2ijcexjp7xq7hoj4siexample"
  }

  expect_failures = [var.recovery_backup_arn, check.edge_protection]
}
