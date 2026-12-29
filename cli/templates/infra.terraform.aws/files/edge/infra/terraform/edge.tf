# Edge protection: the API's only public address is a load balancer with a web application
# firewall on it. The balancer sends requests to the api-edge Service (k8s/base/service.yaml) on a
# port of the private nodes that only it may reach, so there is no way around the firewall.
# Nothing here is created, and the API stays private, until edge_certificate_arn is set.

variable "edge_certificate_arn" {
  type        = string
  description = "ACM certificate for the API's domain, in the same region. Turns the public load balancer and its firewall on; empty leaves the API private"
  default     = ""
  validation {
    condition     = var.edge_certificate_arn == "" || can(regex("^arn:aws[a-z-]*:acm:[a-z0-9-]+:[0-9]{12}:certificate/.+$", var.edge_certificate_arn))
    error_message = "edge_certificate_arn must be the ARN of an ACM certificate."
  }
}

locals {
  edge = var.edge_certificate_arn == "" ? 0 : 1
  # The nodePort of the api-edge Service in k8s/base/service.yaml.
  edge_node_port = 30080
}

check "edge_protection" {
  assert {
    condition     = var.edge_certificate_arn != ""
    error_message = "Edge protection is off and the API has no public address. Set edge_certificate_arn (an ACM certificate for the API's domain) to create both. An Ingress or a public LoadBalancer Service you add yourself is not behind this firewall."
  }
}

resource "aws_security_group" "edge" {
  count       = local.edge
  name        = "${local.name}-edge"
  description = "Public HTTPS for ${local.name}, forwarded to the cluster nodes only"
  vpc_id      = aws_vpc.this.id
  ingress {
    description = "HTTPS from the internet"
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }
  egress {
    description     = "The api-edge Service on the nodes"
    from_port       = local.edge_node_port
    to_port         = local.edge_node_port
    protocol        = "tcp"
    security_groups = [aws_eks_cluster.this.vpc_config[0].cluster_security_group_id]
  }
}
resource "aws_vpc_security_group_ingress_rule" "edge_to_nodes" {
  count                        = local.edge
  security_group_id            = aws_eks_cluster.this.vpc_config[0].cluster_security_group_id
  description                  = "The api-edge Service, from the public load balancer only"
  from_port                    = local.edge_node_port
  to_port                      = local.edge_node_port
  ip_protocol                  = "tcp"
  referenced_security_group_id = aws_security_group.edge[0].id
}

resource "aws_lb" "edge" {
  #checkov:skip=CKV_AWS_91:Load balancer access logs need a log bucket that the landing zone owns.
  #checkov:skip=CKV2_AWS_76:The web ACL has AWS's Log4j rules; Checkov also asks for the anonymous IP list, which blocks callers on VPNs and cloud hosts.
  count                      = local.edge
  load_balancer_type         = "application"
  internal                   = false
  subnets                    = aws_subnet.public[*].id
  security_groups            = [aws_security_group.edge[0].id]
  drop_invalid_header_fields = true
  enable_deletion_protection = true
  tags                       = { Name = "${local.name}-edge" }
  depends_on                 = [aws_route.public]
}
resource "aws_lb_target_group" "edge" {
  count                = local.edge
  vpc_id               = aws_vpc.this.id
  target_type          = "instance"
  port                 = local.edge_node_port
  protocol             = "HTTP"
  deregistration_delay = 30
  health_check {
    path                = "{{healthReadyPath}}"
    interval            = 10
    healthy_threshold   = 2
    unhealthy_threshold = 2
  }
  tags = { Name = "${local.name}-edge" }
}
# Nodes the group adds later join the target group by themselves.
resource "aws_autoscaling_attachment" "edge" {
  #checkov:skip=CKV2_AWS_15:EKS owns the node group's Auto Scaling group and its health checks; a load balancer check would replace healthy nodes when the API is down.
  count                  = local.edge
  autoscaling_group_name = aws_eks_node_group.this.resources[0].autoscaling_groups[0].name
  lb_target_group_arn    = aws_lb_target_group.edge[0].arn
}
resource "aws_lb_listener" "edge" {
  count             = local.edge
  load_balancer_arn = aws_lb.edge[0].arn
  port              = 443
  protocol          = "HTTPS"
  ssl_policy        = "ELBSecurityPolicy-TLS13-1-2-2021-06"
  certificate_arn   = var.edge_certificate_arn
  default_action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.edge[0].arn
  }
  # The firewall is on before the first request can arrive.
  depends_on = [aws_wafv2_web_acl_association.edge]
}

resource "aws_wafv2_web_acl_association" "edge" {
  count        = local.edge
  resource_arn = aws_lb.edge[0].arn
  web_acl_arn  = aws_wafv2_web_acl.this[0].arn
}
resource "aws_wafv2_web_acl" "this" {
  count = local.edge
  name  = local.name
  scope = "REGIONAL"
  default_action {
    allow {}
  }
  # Prometheus scrapes the API inside the cluster; metrics are not public.
  rule {
    name     = "metrics-are-private"
    priority = 0
    action {
      block {}
    }
    statement {
      byte_match_statement {
        search_string         = "/metrics"
        positional_constraint = "STARTS_WITH"
        field_to_match {
          uri_path {}
        }
        text_transformation {
          priority = 0
          type     = "URL_DECODE"
        }
        text_transformation {
          priority = 1
          type     = "NORMALIZE_PATH"
        }
        # Express matches a route in any letter case, so /METRICS is the same page.
        text_transformation {
          priority = 2
          type     = "LOWERCASE"
        }
      }
    }
    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "metrics-are-private"
      sampled_requests_enabled   = true
    }
  }
  rule {
    name     = "aws-managed-common"
    priority = 1
    override_action {
      none {}
    }
    statement {
      managed_rule_group_statement {
        name        = "AWSManagedRulesCommonRuleSet"
        vendor_name = "AWS"
        # This rule blocks every body over 8 KB. The API has its own limit (HTTP_BODY_LIMIT_BYTES);
        # the other rules still read the first 8 KB.
        rule_action_override {
          name = "SizeRestrictions_BODY"
          action_to_use {
            count {}
          }
        }
      }
    }
    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "common"
      sampled_requests_enabled   = true
    }
  }
  # Request patterns known to be malicious, including Log4j (CVE-2021-44228) lookups.
  rule {
    name     = "aws-managed-known-bad-inputs"
    priority = 2
    override_action {
      none {}
    }
    statement {
      managed_rule_group_statement {
        name        = "AWSManagedRulesKnownBadInputsRuleSet"
        vendor_name = "AWS"
      }
    }
    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "known-bad-inputs"
      sampled_requests_enabled   = true
    }
  }
  visibility_config {
    cloudwatch_metrics_enabled = true
    metric_name                = local.name
    sampled_requests_enabled   = true
  }
}

# Point the API's domain here with a CNAME or alias record. Null while edge protection is off.
output "edge_address" { value = one(aws_lb.edge[*].dns_name) }
output "waf_acl_arn" { value = one(aws_wafv2_web_acl.this[*].arn) }
