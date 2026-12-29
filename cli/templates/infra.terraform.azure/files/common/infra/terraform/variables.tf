# Zone-redundant PostgreSQL is not open to new servers in every region; East US 2 is one of those
# that refuse it. Check yours: https://learn.microsoft.com/azure/postgresql/overview#azure-regions
variable "location" {
  type    = string
  default = "centralus"
  validation {
    condition     = length(var.location) >= 4
    error_message = "location must be an Azure region name."
  }
}
variable "environment" {
  type    = string
  default = "production"
  validation {
    condition     = contains(["staging", "production"], var.environment)
    error_message = "environment must be staging or production."
  }
}
variable "monthly_budget_usd" {
  type    = number
  default = 500
  validation {
    condition     = var.monthly_budget_usd >= 10
    error_message = "monthly_budget_usd must be at least 10."
  }
}
# Azure creates clusters only on versions it still supports, and drops one about a year after it
# arrives: https://learn.microsoft.com/azure/aks/supported-kubernetes-versions
variable "kubernetes_version" {
  type    = string
  default = "1.36"
}

variable "cluster_admin_object_ids" {
  type        = set(string)
  description = "Microsoft Entra object IDs of the people, groups or pipelines that administer the cluster with kubectl. The cluster has no other sign-in"
  default     = []
  validation {
    condition     = alltrue([for id in var.cluster_admin_object_ids : can(regex("^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$", id))])
    error_message = "cluster_admin_object_ids takes object IDs (GUIDs), not names or email addresses."
  }
}

variable "registry_allowed_cidrs" {
  type        = set(string)
  description = "Public IPv4 ranges that may reach the container registry from outside the virtual network, such as an office or a CI runner's fixed address (203.0.113.7/32). Empty: only the virtual network can"
  default     = []
  validation {
    condition = alltrue([
      for range in var.registry_allowed_cidrs :
      can(cidrnetmask(range)) && try(tonumber(split("/", range)[1]) >= 24, false)
    ])
    error_message = "registry_allowed_cidrs takes IPv4 ranges of /24 or smaller, such as 203.0.113.7/32."
  }
}
variable "registry_pusher_object_ids" {
  type        = set(string)
  description = "Microsoft Entra object IDs of the people, groups or pipelines that push images to the container registry"
  default     = []
  validation {
    condition     = alltrue([for id in var.registry_pusher_object_ids : can(regex("^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$", id))])
    error_message = "registry_pusher_object_ids takes object IDs (GUIDs), not names or email addresses."
  }
}

variable "key_vault_allowed_cidrs" {
  type        = set(string)
  description = "Public IPv4 ranges that may reach the Key Vault from outside the virtual network, such as an office or a CI runner's fixed address (203.0.113.7/32). Empty: only the virtual network can"
  default     = []
  validation {
    condition = alltrue([
      for range in var.key_vault_allowed_cidrs :
      can(cidrnetmask(range)) && try(tonumber(split("/", range)[1]) >= 24, false)
    ])
    error_message = "key_vault_allowed_cidrs takes IPv4 ranges of /24 or smaller, such as 203.0.113.7/32."
  }
}
variable "key_vault_operator_object_ids" {
  type        = set(string)
  description = "Microsoft Entra object IDs of the people, groups or pipelines that write the application secret"
  default     = []
  validation {
    condition     = alltrue([for id in var.key_vault_operator_object_ids : can(regex("^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$", id))])
    error_message = "key_vault_operator_object_ids takes object IDs (GUIDs), not names or email addresses."
  }
}

variable "budget_contact_email" {
  type        = string
  description = "Email address for Azure budget alerts"
  validation {
    condition     = can(regex("^[^@]+@[^@]+\\.[^@]+$", var.budget_contact_email))
    error_message = "budget_contact_email must be a valid email address."
  }
}
