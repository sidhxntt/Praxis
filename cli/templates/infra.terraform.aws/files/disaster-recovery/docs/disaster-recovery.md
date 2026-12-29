# Disaster recovery (AWS)

`infra/terraform/disaster-recovery.tf` replicates the PostgreSQL automated backups (14 days of
point-in-time recovery) and the ECR images to `dr_region`. The recovery region holds data, not
running compute: restoring means bringing up compute there and pointing it at the restored data.
Three things have no copy in the recovery region unless you make one:

- **The application secret** is stored in the primary region only. Keep its value somewhere else too.
- **Files in the S3 bucket**, if you use object storage, are in the primary region only.
- **The certificate** for edge protection belongs to one region. Request one for the same domain in
  `<dr_region>` now, because a new one needs time to validate.

Terraform's own state must survive as well: do not keep its bucket in the primary region alone.

## Restore into the recovery region

The recovery is a second deployment of this Terraform in the same account. Its names end in `-rec`,
because some names, such as those of the IAM roles, can be used only once in an account, whatever the
region.

1. Find the replicated backup of `{{projectName}}-production`:

   ```sh
   aws rds describe-db-instance-automated-backups --region <dr_region> \
     --query "DBInstanceAutomatedBackups[?DBInstanceIdentifier=='{{projectName}}-production'].DBInstanceAutomatedBackupsArn" \
     --output text
   ```

2. Create the recovery deployment in `infra/terraform/`, in a state of its own. Terraform restores
   the backup, to its latest moment, into the new network. Pass your other variables too.
   `<third_region>` is where this deployment's own backups will go later:

   ```sh
   terraform workspace new recovery
   terraform apply -var region=<dr_region> -var dr_region=<third_region> \
     -var recovery=true -var recovery_backup_arn=<arn> -var dr_backups=false
   ```

   Do not restore with `aws rds restore-db-instance-to-point-in-time` on its own: unless you name a
   subnet group and a security group, the database lands in the region's default network, where the
   new cluster cannot reach it.
3. Give the secret `{{projectName}}-production-rec/application` your saved value, with `database-url`
   built from the new `database_endpoint` and `database_secret_arn` as `infra/terraform/README.md` says:
   RDS sets a new password. With Redis, update `redis-url` too.
4. The replicated images are in the repository `{{projectName}}-production` in `<dr_region>`, and the new
   nodes may pull them. In a copy of your manifests, use those images and change
   `{{projectName}}-production/application` to `{{projectName}}-production-rec/application` in
   `external-secret.yaml`. Set up the External Secrets Operator as you did for the first cluster, then
   apply.
5. Shift DNS to the new `edge_address` only after the startup and readiness probes and the
   application smoke tests pass.
6. Protect the new deployment: apply again with the same variables, but with `-var dr_backups=true`.
   This also turns on the settings RDS does not take during a restore, such as how long it keeps
   backups. If RDS answers that the database has no automated backups, apply again after its next
   maintenance window. Always keep `-var recovery=true` for this deployment.

## Exercise it

Run this procedure at least twice a year against a non-production copy, record the measured
recovery time and data loss against your objectives, and keep the evidence with the release
records.
