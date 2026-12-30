resource "aws_s3_bucket" "application" {
  # Bucket names are at most 63 characters; the account ID takes 12 and keeps the name unique.
  bucket = "${length(local.name) <= 50 ? local.name : "${substr(local.name, 0, 41)}-${substr(sha256(local.name), 0, 8)}"}-${data.aws_caller_identity.current.account_id}"
  lifecycle { prevent_destroy = true }
}

data "aws_caller_identity" "current" {}

resource "aws_s3_bucket_public_access_block" "application" {
  bucket                  = aws_s3_bucket.application.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_versioning" "application" {
  bucket = aws_s3_bucket.application.id
  versioning_configuration { status = "Enabled" }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "application" {
  bucket = aws_s3_bucket.application.id
  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm     = "aws:kms"
      kms_master_key_id = aws_kms_key.this.arn
    }
  }
}

resource "aws_s3_bucket_lifecycle_configuration" "application" {
  bucket = aws_s3_bucket.application.id
  rule {
    id     = "expire-noncurrent"
    status = "Enabled"
    filter {}
    noncurrent_version_expiration { noncurrent_days = 90 }
  }
  rule {
    id     = "abort-incomplete-uploads"
    status = "Enabled"
    filter {}
    abort_incomplete_multipart_upload { days_after_initiation = 7 }
  }
}

# The API signs in to S3 as its Kubernetes service account, so there is no access key to keep. It may
# list this bucket and read, write and delete its objects; the key is usable only through S3.
data "aws_iam_policy_document" "storage" {
  statement {
    actions   = ["s3:ListBucket"]
    resources = [aws_s3_bucket.application.arn]
  }
  statement {
    actions   = ["s3:GetObject", "s3:PutObject", "s3:DeleteObject", "s3:AbortMultipartUpload"]
    resources = ["${aws_s3_bucket.application.arn}/*"]
  }
  statement {
    actions   = ["kms:Decrypt", "kms:GenerateDataKey"]
    resources = [aws_kms_key.this.arn]
    condition {
      test     = "StringEquals"
      variable = "kms:ViaService"
      values   = ["s3.${var.region}.amazonaws.com"]
    }
  }
}
data "aws_iam_policy_document" "application_assume" {
  statement {
    actions = ["sts:AssumeRole", "sts:TagSession"]
    principals {
      type        = "Service"
      identifiers = ["pods.eks.amazonaws.com"]
    }
  }
}
resource "aws_iam_role" "application" {
  name               = "${local.name}-app"
  assume_role_policy = data.aws_iam_policy_document.application_assume.json
}
resource "aws_iam_role_policy" "storage" {
  name   = "storage"
  role   = aws_iam_role.application.id
  policy = data.aws_iam_policy_document.storage.json
}
resource "aws_eks_pod_identity_association" "application" {
  cluster_name    = aws_eks_cluster.this.name
  namespace       = "{{projectName}}"
  service_account = "{{projectName}}"
  role_arn        = aws_iam_role.application.arn
  # The add-on in main.tf that hands the role to the pods; without it they get no credentials.
  depends_on = [aws_eks_addon.pod_identity]
}

# For S3_BUCKET; README.md, "Object storage", has the overlay.
output "storage_bucket" { value = aws_s3_bucket.application.bucket }
