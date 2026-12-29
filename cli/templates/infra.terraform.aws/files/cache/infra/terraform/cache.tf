resource "aws_elasticache_subnet_group" "this" {
  name       = local.name
  subnet_ids = aws_subnet.private[*].id
}

# Redis only answers connections (security groups are stateful), so it gets no egress rule.
resource "aws_security_group" "cache" {
  name        = "${local.name}-cache"
  description = "Redis for ${local.name}: port 6379 from inside the VPC only"
  vpc_id      = aws_vpc.this.id
  ingress {
    description = "Redis from the VPC"
    from_port   = 6379
    to_port     = 6379
    protocol    = "tcp"
    cidr_blocks = [aws_vpc.this.cidr_block]
  }
}

resource "aws_elasticache_replication_group" "this" {
  # ElastiCache takes names of at most 40 characters.
  replication_group_id       = length(local.name) <= 40 ? local.name : "${trimsuffix(substr(local.name, 0, 31), "-")}-${substr(sha256(local.name), 0, 8)}"
  description                = "${local.name} Redis"
  engine                     = "redis"
  node_type                  = "cache.t4g.small"
  num_cache_clusters         = 2
  automatic_failover_enabled = true
  multi_az_enabled           = true
  at_rest_encryption_enabled = true
  transit_encryption_enabled = true
  subnet_group_name          = aws_elasticache_subnet_group.this.name
  security_group_ids         = [aws_security_group.cache.id]
  snapshot_retention_limit   = 7
  apply_immediately          = false
  lifecycle { prevent_destroy = true }
}

# For redis-url: it accepts only TLS (rediss://), on port 6379.
output "cache_address" { value = aws_elasticache_replication_group.this.primary_endpoint_address }
