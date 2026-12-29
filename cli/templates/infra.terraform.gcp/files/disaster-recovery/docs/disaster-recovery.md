# Disaster recovery (GCP)

`infra/terraform/disaster-recovery.tf` runs a cross-region Cloud SQL read replica in
`dr_region`, continuously replicated from the primary instance. Container images stay in the
primary region's Artifact Registry; push release images to a repository in the recovery region
as well (or use a multi-region Artifact Registry location) so a recovery does not depend on the
lost region.

## Restore into the recovery region

1. Promote the replica to a standalone primary. This is irreversible and stops replication:

   ```sh
   gcloud sql instances promote-replica {{projectName}}-production-dr
   ```

2. Provision a GKE cluster in the recovery region from this Terraform configuration in a
   separate state (for example a `recovery` workspace with `-var region=<dr_region>`), or use a
   standby cluster you already run there.
3. The application secret is stored in the primary region only, with a key from that region.
   Recreate it in the recovery region from the copy you keep outside this project.
4. Point the `praxis-secrets` database values at the promoted instance, set the Kubernetes image
   to a repository reachable from the recovery region, and apply the overlay.
5. Shift traffic only after the startup and readiness probes and the application smoke tests
   pass, then recreate a replica in another region to restore protection.

## Exercise it

Run this procedure at least twice a year against a non-production copy, record the measured
recovery time and data loss against your objectives, and keep the evidence with the release
records.
