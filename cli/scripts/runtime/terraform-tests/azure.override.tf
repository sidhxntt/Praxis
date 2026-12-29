# For azure.tftest.hcl only: infra.mjs adds it to the module as praxis_override.tf for that run.
# Azure gives the nodes an identity of their own. The provider reports it in a block, and
# mock_resource cannot fill a block that the configuration leaves out. Setting that block needs a
# user-assigned cluster identity too.
resource "azurerm_kubernetes_cluster" "this" {
  identity {
    type         = "UserAssigned"
    identity_ids = ["/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups/nodes/providers/Microsoft.ManagedIdentity/userAssignedIdentities/cluster"]
  }
  kubelet_identity {
    client_id                 = "00000000-0000-0000-0000-000000000004"
    object_id                 = "00000000-0000-0000-0000-000000000003"
    user_assigned_identity_id = "/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups/nodes/providers/Microsoft.ManagedIdentity/userAssignedIdentities/nodes"
  }
}
