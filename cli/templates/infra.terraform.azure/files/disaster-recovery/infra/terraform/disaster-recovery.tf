# Multi-region disaster recovery: the PostgreSQL server keeps geo-redundant backups in the
# paired region and the container registry is geo-replicated to dr_location, so the service
# can be restored outside the primary region. The restore procedure is in
# docs/disaster-recovery.md.

variable "dr_location" {
  type        = string
  description = "Recovery region that receives the container registry replica"
  default     = "eastus2"
  validation {
    condition     = length(var.dr_location) >= 4 && var.dr_location != var.location
    error_message = "dr_location must be an Azure region name different from location."
  }
}

variable "recovery" {
  type        = bool
  description = "This is the recovery deployment. Its names end in -rec, so that it can run in the same subscription as the one it replaces"
  default     = false
}

output "dr_location" { value = var.dr_location }
