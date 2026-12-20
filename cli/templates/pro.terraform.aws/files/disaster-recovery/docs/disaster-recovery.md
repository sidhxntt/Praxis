# Disaster recovery (AWS)

`infra/terraform/disaster-recovery.tf` replicates the PostgreSQL automated backups (14 days of
point-in-time recovery) and the ECR images to `dr_region`. The recovery region holds data, not
running compute: restoring means bringing up compute there and pointing it at the restored data.

## Restore into the recovery region

1. Find the replicated backups: `terraform output dr_database_backups_arn`, or
   `aws rds describe-db-instance-automated-backups --region <dr_region>`.
2. Restore the database to a point in time:

   ```sh
   aws rds restore-db-instance-to-point-in-time \
     --region <dr_region> \
     --source-db-instance-automated-backups-arn <arn> \
     --target-db-instance-identifier {{projectName}}-recovery \
     --use-latest-restorable-time
   ```

3. Provision a cluster in the recovery region from this Terraform configuration in a separate
   state (for example a `recovery` workspace with `-var region=<dr_region>`), or use a standby
   cluster you already run there.
4. Point the `praxis-secrets` database values at the restored instance, set the Kubernetes image
   to the replicated ECR repository in `<dr_region>`, and apply the overlay.
5. Shift DNS only after the startup and readiness probes and the application smoke tests pass.

## Exercise it

Run this procedure at least twice a year against a non-production copy, record the measured
recovery time and data loss against your objectives, and keep the evidence with the release
records.
