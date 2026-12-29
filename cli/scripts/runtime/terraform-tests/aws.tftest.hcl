# Plans the generated AWS Terraform against mocked providers: no cloud account, no credentials.
# infra.mjs copies this file beside the project's .tf files and runs `terraform test`.

mock_provider "aws" {
  mock_data "aws_availability_zones" {
    defaults = {
      names = ["us-east-1a", "us-east-1b"]
    }
  }
  mock_data "aws_caller_identity" {
    defaults = {
      account_id = "123456789012"
    }
  }
  # Known at plan time, so the runs can check what is connected to what.
  mock_resource "aws_lb" {
    override_during = plan
    defaults = {
      arn      = "arn:aws:elasticloadbalancing:us-east-1:123456789012:loadbalancer/app/edge/50dc6c495c0c9188"
      dns_name = "edge.us-east-1.elb.amazonaws.com"
    }
  }
  mock_resource "aws_lb_target_group" {
    override_during = plan
    defaults = {
      arn = "arn:aws:elasticloadbalancing:us-east-1:123456789012:targetgroup/edge/73e2d6bc24d8a067"
    }
  }
  mock_resource "aws_wafv2_web_acl" {
    override_during = plan
    defaults = {
      arn = "arn:aws:wafv2:us-east-1:123456789012:regional/webacl/edge/a1b2c3d4"
    }
  }
  mock_resource "aws_security_group" {
    override_during = plan
    defaults = {
      id = "sg-0123456789abcdef0"
    }
  }
  mock_data "aws_iam_policy_document" {
    defaults = {
      json = "{\"Version\":\"2012-10-17\",\"Statement\":[]}"
    }
  }
}
mock_provider "aws" {
  alias = "dr"
}

variables {
  budget_contact_email = "ops@example.com"
}

run "nothing_is_public_by_default" {
  command = plan

  assert {
    condition     = length(aws_lb.edge) == 0 && length(aws_wafv2_web_acl.this) == 0 && output.edge_address == null
    error_message = "Without a certificate there must be no load balancer and no unattached firewall."
  }

  # The warning that says edge protection is off, on every plan.
  expect_failures = [check.edge_protection]
}

run "the_kubernetes_api_is_private_by_default" {
  command = plan

  assert {
    condition     = aws_eks_cluster.this.vpc_config[0].endpoint_public_access == false
    error_message = "With no allowed range, the Kubernetes API must stay closed to the internet."
  }
  assert {
    condition     = aws_eks_cluster.this.vpc_config[0].endpoint_private_access
    error_message = "The nodes join through the private endpoint."
  }

  expect_failures = [check.edge_protection]
}

run "the_kubernetes_api_opens_to_named_ranges_only" {
  command = plan

  variables {
    cluster_api_allowed_cidrs = ["203.0.113.7/32"]
  }

  assert {
    condition     = aws_eks_cluster.this.vpc_config[0].endpoint_public_access && aws_eks_cluster.this.vpc_config[0].public_access_cidrs == toset(["203.0.113.7/32"])
    error_message = "A named range must be admitted, and nothing else."
  }

  expect_failures = [check.edge_protection]
}

run "the_kubernetes_api_refuses_the_whole_internet" {
  command = plan

  variables {
    cluster_api_allowed_cidrs = ["0.0.0.0/0"]
  }

  expect_failures = [var.cluster_api_allowed_cidrs, check.edge_protection]
}

run "the_only_way_in_is_behind_the_firewall" {
  command = plan

  variables {
    edge_certificate_arn = "arn:aws:acm:us-east-1:123456789012:certificate/12345678-1234-1234-1234-123456789012"
  }

  assert {
    condition     = aws_wafv2_web_acl_association.edge[0].resource_arn == aws_lb.edge[0].arn && aws_wafv2_web_acl_association.edge[0].web_acl_arn == aws_wafv2_web_acl.this[0].arn
    error_message = "The firewall must be attached to the public load balancer."
  }
  assert {
    condition     = aws_lb_listener.edge[0].load_balancer_arn == aws_lb.edge[0].arn && aws_lb_listener.edge[0].protocol == "HTTPS" && aws_lb_listener.edge[0].default_action[0].target_group_arn == aws_lb_target_group.edge[0].arn
    error_message = "The load balancer must forward HTTPS to the cluster."
  }
  assert {
    condition     = aws_autoscaling_attachment.edge[0].lb_target_group_arn == aws_lb_target_group.edge[0].arn
    error_message = "The cluster's nodes must be in the target group."
  }
  assert {
    condition     = aws_vpc_security_group_ingress_rule.edge_to_nodes[0].referenced_security_group_id == aws_security_group.edge[0].id && aws_vpc_security_group_ingress_rule.edge_to_nodes[0].cidr_ipv4 == null
    error_message = "Only the load balancer may reach the port behind the firewall."
  }
  assert {
    condition     = alltrue([for subnet in aws_subnet.public : !subnet.map_public_ip_on_launch])
    error_message = "Nothing else may get a public address."
  }
  assert {
    condition     = output.edge_address == "edge.us-east-1.elb.amazonaws.com"
    error_message = "The user needs the address to point the domain at."
  }
}
