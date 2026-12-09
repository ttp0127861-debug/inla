locals {
  quotation_attachments_bucket_name = coalesce(
    var.quotation_attachments_bucket_name,
    "inla-s-${var.environment}-quotation-attachments"
  )
}

resource "aws_s3_bucket" "quotation_attachments" {
  bucket = local.quotation_attachments_bucket_name
}

resource "aws_s3_bucket_public_access_block" "quotation_attachments" {
  bucket = aws_s3_bucket.quotation_attachments.id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_server_side_encryption_configuration" "quotation_attachments" {
  bucket = aws_s3_bucket.quotation_attachments.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

# File in PDF (quotations/{code}/print/{hash}.pdf) là bản dẫn xuất, sinh lại được. Lifecycle prefix không hỗ trợ
# ký tự * ở giữa nên lọc theo tag kind=app-generated (Lambda s3 gắn khi ghi file do hệ thống sinh). Xóa sau 7 ngày.
resource "aws_s3_bucket_lifecycle_configuration" "quotation_attachments" {
  bucket = aws_s3_bucket.quotation_attachments.id

  rule {
    id     = "expire-print-files"
    status = "Enabled"

    filter {
      tag {
        key   = "kind"
        value = "app-generated"
      }
    }

    expiration {
      days = 7
    }
  }
}

resource "aws_s3_bucket_cors_configuration" "quotation_attachments" {
  bucket = aws_s3_bucket.quotation_attachments.id

  cors_rule {
    allowed_headers = ["content-type", "x-amz-*"]
    allowed_methods = ["PUT", "HEAD", "GET", "DELETE"]
    allowed_origins = var.cors_allowed_origins
    expose_headers  = ["ETag"]
    max_age_seconds = 3600
  }

  depends_on = [aws_s3_bucket_public_access_block.quotation_attachments]
}
