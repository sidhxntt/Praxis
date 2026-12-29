output "cluster_name" { value = google_container_cluster.this.name }
output "database_connection_name" {
  value     = google_sql_database_instance.this.connection_name
  sensitive = true
}
# The database-url of the application secret. The password is encoded for a URL, where characters it
# can hold, such as # and ?, would otherwise cut it short. README.md says what Express adds to it.
output "database_url" {
  value     = "postgresql://app:${urlencode(random_password.database.result)}@${google_sql_database_instance.this.private_ip_address}:5432/app"
  sensitive = true
}
output "database_private_address" { value = google_sql_database_instance.this.private_ip_address }
# The same password as it is, for tools that ask for it (user app).
output "database_password" {
  value     = random_password.database.result
  sensitive = true
}
output "registry_url" { value = "${var.region}-docker.pkg.dev/${var.project_id}/${google_artifact_registry_repository.this.repository_id}" }
output "application_secret_id" { value = google_secret_manager_secret.application.secret_id }
