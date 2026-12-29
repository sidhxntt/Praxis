output "cluster_name" { value = aws_eks_cluster.this.name }
output "cluster_endpoint" {
  value     = aws_eks_cluster.this.endpoint
  sensitive = true
}
output "database_endpoint" {
  value     = aws_db_instance.this.endpoint
  sensitive = true
}
# A machine in the network reaches the Kubernetes API when it has this security group.
output "cluster_security_group_id" { value = aws_eks_cluster.this.vpc_config[0].cluster_security_group_id }
# For database-url: RDS keeps the user (app) and the password in this Secrets Manager secret.
output "database_secret_arn" { value = aws_db_instance.this.master_user_secret[0].secret_arn }
output "registry_url" { value = aws_ecr_repository.this.repository_url }
output "application_secret_arn" { value = aws_secretsmanager_secret.application.arn }
