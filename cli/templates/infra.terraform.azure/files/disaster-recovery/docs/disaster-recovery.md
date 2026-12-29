# Disaster recovery (Azure)

With disaster recovery selected, the PostgreSQL flexible server stores geo-redundant backups in
its paired region, and the container registry is geo-replicated to `dr_location`. The recovery
region holds data, not running compute: restoring means bringing up compute there and pointing
it at the restored data.

## Restore into the recovery region

1. Provision the network and the AKS cluster in the paired region from a copy of this Terraform
   configuration with its own state, or use the ones you already run there. In the copy, add
   `-recovery` to `name` in `main.tf`, because the resource group, the servers and the registry
   cannot have the names they have in the primary region, and pass `-var location=<paired-region>`
   and `-var dr_location=<primary-region>`. If Azure refuses a zone-redundant database there (East
   US 2 currently does), delete the copy's `high_availability` block.
2. Geo-restore the database from its geo-redundant backup into that network. The server is private,
   so Azure needs the network to put it in:

   ```sh
   az postgres flexible-server geo-restore \
     --resource-group <recovery-resource-group> \
     --name <new-server-name> \
     --source-server <primary-server-resource-id> \
     --location <paired-region> \
     --vnet <recovery-resource-group>-vnet \
     --subnet database \
     --private-dns-zone <recovery-resource-group>-private.postgres.database.azure.com
   ```

3. Point the `praxis-secrets` database values at the restored server. The replicated images are in
   the primary registry, which admits only the primary network: push them to the recovery registry
   too, or give that registry a private endpoint in the recovery network and the recovery nodes
   `AcrPull` on it. Then apply the overlay.
4. Shift traffic only after the startup and readiness probes and the application smoke tests
   pass.

## Exercise it

Run this procedure at least twice a year against a non-production copy, record the measured
recovery time and data loss against your objectives, and keep the evidence with the release
records.
