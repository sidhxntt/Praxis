# Multi-region disaster recovery: automated database backups and container images are
# replicated to a second region, so the service can be restored there if the primary region
# is lost. The restore procedure is in docs/disaster-recovery.md.

variable "dr_region" {
  type        = string
  description = "Recovery region that receives replicated database backups and images"
  default     = "us-west-2"
  validation {
    condition     = can(regex("^[a-z]{2}-[a-z]+-[0-9]$", var.dr_region)) && var.dr_region != var.region
    error_message = "dr_region must be a valid AWS region different from region."
  }
}

variable "dr_backups" {
  type        = bool
  description = "Copy the database backups to dr_region. Set to false while a recovery deployment restores its database, which has no backups of its own yet"
  default     = true
}
variable "recovery" {
  type        = bool
  description = "This is the recovery deployment. Its names end in -rec, so that it can run in the same account as the one it replaces"
  default     = false
}
variable "recovery_backup_arn" {
  type        = string
  description = "The replicated backup a recovery deployment starts its database from (the ARN docs/disaster-recovery.md finds)"
  default     = ""
  validation {
    condition     = var.recovery_backup_arn == "" || (var.recovery && can(regex("^arn:aws[a-z-]*:rds:[a-z0-9-]+:[0-9]{12}:auto-backup:.+$", var.recovery_backup_arn)))
    error_message = "recovery_backup_arn takes the ARN of an automated backup, together with recovery = true."
  }
}

provider "aws" {
  alias  = "dr"
  region = var.dr_region
  default_tags { tags = local.tags }
}

data "aws_caller_identity" "dr" {}

resource "aws_kms_key" "dr" {
  provider                = aws.dr
  description             = "${local.name} disaster recovery encryption"
  deletion_window_in_days = 30
  enable_key_rotation     = true
  lifecycle { prevent_destroy = true }
}

resource "aws_db_instance_automated_backups_replication" "dr" {
  count                  = var.dr_backups ? 1 : 0
  provider               = aws.dr
  source_db_instance_arn = aws_db_instance.this.arn
  kms_key_id             = aws_kms_key.dr.arn
  retention_period       = 14
}

resource "aws_ecr_replication_configuration" "dr" {
  replication_configuration {
    rule {
      destination {
        region      = var.dr_region
        registry_id = data.aws_caller_identity.dr.account_id
      }
      repository_filter {
        filter      = aws_ecr_repository.this.name
        filter_type = "PREFIX_MATCH"
      }
    }
  }
}

output "dr_region" { value = var.dr_region }
output "dr_database_backups_arn" { value = one(aws_db_instance_automated_backups_replication.dr[*].id) }
