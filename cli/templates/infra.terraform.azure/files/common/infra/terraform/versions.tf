terraform {
  required_version = ">= 1.15.0, < 2.0.0"
  required_providers {
    azurerm = { source = "hashicorp/azurerm", version = "~> 4.77" }
    random  = { source = "hashicorp/random", version = "~> 3.7" }
  }
  backend "azurerm" {}
}

provider "azurerm" {
  features {
    storage {
      # By default the provider calls a new storage account's own address, which refuses it: the
      # accounts here are closed to the internet and take no shared key.
      data_plane_available = false
    }
  }
}
