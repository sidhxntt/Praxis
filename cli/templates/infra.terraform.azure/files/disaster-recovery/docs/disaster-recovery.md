# Disaster recovery (Azure)

With disaster recovery selected, the PostgreSQL flexible server stores geo-redundant backups in
its paired region, and the container registry is geo-replicated to `dr_location`. The recovery
region holds data, not running compute: restoring means bringing up compute there and pointing
it at the restored data.

Keep the value of the application secret outside the primary region too, and do not keep the storage
account of Terraform's own state in that region alone.

## Restore into the recovery region

The recovery is a second deployment of this Terraform in the same subscription. Its names end in
`-rec`, because the resource group, the servers and the registry cannot have the names they have in the
primary region.

1. Create the recovery deployment in `infra/terraform/`, in a state of its own. Pass your other
   variables too. `<paired_region>` is the region Azure pairs with the primary one, where the backups
   are. `<third_region>` gets the replica of the new registry: a region with availability zones, not the
   one that is down:

   ```sh
   terraform workspace new recovery
   terraform apply -var location=<paired_region> -var dr_location=<third_region> -var recovery=true
   ```

2. Geo-restore the database from its geo-redundant backup into the new network. The server is private,
   so Azure needs the network to put it in:

   ```sh
   az postgres flexible-server geo-restore \
     --resource-group {{projectName}}-production-rec \
     --name <new_server_name> \
     --source-server <primary_server_resource_id> \
     --location <paired_region> \
     --vnet {{projectName}}-production-rec-vnet \
     --subnet database \
     --private-dns-zone {{projectName}}-production-rec-private.postgres.database.azure.com
   ```

   Terraform also created an empty server, which nothing uses.
3. Put your saved value of the application secret in the new Key Vault under the name your manifests
   already read, `{{projectName}}-production-application`, with `database-url` changed to the restored
   server's address. The restored server keeps the primary's user and password. With Redis, update
   `redis-url` too. `infra/terraform/README.md` says how to reach the vault.
4. The replicated images are in the primary registry, which admits only the primary network: push them
   to the new `registry_url` and use those images in a copy of your manifests. Set up the External
   Secrets Operator as you did for the first cluster, then apply.
5. Shift traffic only after the startup and readiness probes and the application smoke tests
   pass.

Always keep `-var recovery=true` for this deployment. The restored server has no standby: turn on high
availability for it where the region offers it.

## Exercise it

Run this procedure at least twice a year against a non-production copy, record the measured
recovery time and data loss against your objectives, and keep the evidence with the release
records.
