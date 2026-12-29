# Disaster recovery (GCP)

`infra/terraform/disaster-recovery.tf` runs a cross-region Cloud SQL read replica in
`dr_region`, continuously replicated from the primary instance. Three things have no copy in the
recovery region unless you make one:

- **Container images** stay in the primary region's Artifact Registry. Keep them somewhere else too.
- **The application secret** is stored in the primary region only, with a key from that region. Keep
  its value outside this project.
- **Files in the storage bucket**, if you use object storage, are in the primary region only.

Terraform's own state must survive as well: do not keep its bucket in the primary region alone.

## Restore into the recovery region

The recovery is a second deployment of this Terraform in the same project. Its names end in `-rec`,
because many names, such as the network's and the secret's, can be used only once in a project.

1. Promote the replica to a standalone primary. This is irreversible and stops replication:

   ```sh
   gcloud sql instances promote-replica {{projectName}}-production-dr
   ```

2. Create the recovery deployment in `infra/terraform/`, in a state of its own. Pass your other
   variables too. `<third_region>` is where its own replica will go later:

   ```sh
   terraform workspace new recovery
   terraform apply -var region=<dr_region> -var dr_region=<third_region> \
     -var recovery=true -var dr_replica=false
   ```

3. Copy the data into its database. The promoted instance cannot serve the new cluster: its private
   address answers only the network it was created in.

   ```sh
   gcloud sql backups create --instance={{projectName}}-production-dr
   gcloud sql backups list --instance={{projectName}}-production-dr
   gcloud sql backups restore <backup_id> --backup-instance={{projectName}}-production-dr \
     --restore-instance={{projectName}}-production-rec
   ```

   The backup brings the old password with it, so set the new one:

   ```sh
   gcloud sql users set-password app --instance={{projectName}}-production-rec \
     --password="$(terraform output -raw database_password)"
   ```

4. Give the secret `{{projectName}}-production-rec-application` your saved value, with `database-url`
   pointing at the new `database_private_address` and `database_password`. With Redis, update
   `redis-url` too.
5. Push your images to the new `registry_url`. In a copy of your manifests, use those images and
   change `{{projectName}}-production` to `{{projectName}}-production-rec` in `external-secret.yaml` and
   `service.yaml`. Set up the External Secrets Operator as you did for the first cluster, then apply.
6. Shift traffic only after the startup and readiness probes and the application smoke tests
   pass: point your domain at the new `edge_address`. Google issues the new certificate only then,
   which can take an hour, so plan for that gap.
7. Protect the new deployment: apply again with the same variables and `-var dr_replica=true`. Delete
   the promoted `-dr` instance once you no longer need it.

## Exercise it

Run this procedure at least twice a year against a non-production copy, record the measured
recovery time and data loss against your objectives, and keep the evidence with the release
records.
