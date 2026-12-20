# Disaster recovery (Azure)

With disaster recovery selected, the PostgreSQL flexible server stores geo-redundant backups in
its paired region, and the container registry is geo-replicated to `dr_location`. The recovery
region holds data, not running compute: restoring means bringing up compute there and pointing
it at the restored data.

## Restore into the recovery region

1. Geo-restore the database from its geo-redundant backup into the paired region:

   ```sh
   az postgres flexible-server geo-restore \
     --resource-group <resource-group> \
     --name {{projectName}}-recovery \
     --source-server <primary-server-resource-id> \
     --location <paired-region>
   ```

2. Provision an AKS cluster in the recovery region from this Terraform configuration in a
   separate state (for example a `recovery` workspace with `-var location=<region>`), or use a
   standby cluster you already run there.
3. Point the `praxis-secrets` database values at the restored server and apply the overlay. The
   registry login server stays the same; Azure serves images from the nearest replica.
4. Shift traffic only after the startup and readiness probes and the application smoke tests
   pass.

## Exercise it

Run this procedure at least twice a year against a non-production copy, record the measured
recovery time and data loss against your objectives, and keep the evidence with the release
records.
