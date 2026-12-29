terraform {
  required_version = ">= 1.15.0, < 2.0.0"
  required_providers {
    azurerm    = { source = "hashicorp/azurerm", version = "~> 4.77" }
    random     = { source = "hashicorp/random", version = "~> 3.7" }
    kubernetes = { source = "hashicorp/kubernetes", version = "~> 3.2" }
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

provider "kubernetes" {
  host                   = azurerm_kubernetes_cluster.this.kube_config[0].host
  cluster_ca_certificate = base64decode(azurerm_kubernetes_cluster.this.kube_config[0].cluster_ca_certificate)
  # The cluster issues no client certificates. kubelogin turns the Azure CLI's session into a
  # token for it; the server ID is AKS's own application, the same in every tenant.
  exec {
    api_version = "client.authentication.k8s.io/v1beta1"
    command     = "kubelogin"
    args        = ["get-token", "--login", "azurecli", "--server-id", "6dae42f8-4368-4678-94ff-3960e28e3630"]
  }
}
