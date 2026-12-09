# Lambda file-generator: dựng file in (PDF) từ template JSON trong bucket attachments, prefix templates/.
# Không có route API Gateway; chỉ Lambda quotation gọi bằng Lambda Invoke bất đồng bộ. Không có DB, không quyền S3 khác.
# Code: backend/file-generator (zip do deploy-file-generator.bat build ra dist/file-generator.zip).

locals {
  file_generator_lambda_zip = abspath("${path.module}/../../backend/file-generator/dist/file-generator.zip")
}

data "aws_iam_policy_document" "file_generator_templates" {
  statement {
    sid       = "ReadPrintTemplates"
    effect    = "Allow"
    actions   = ["s3:GetObject"]
    resources = ["${aws_s3_bucket.quotation_attachments.arn}/templates/*"]
  }
}

resource "aws_iam_role" "file_generator" {
  name               = "${local.name_prefix}-file-generator"
  assume_role_policy = data.aws_iam_policy_document.assume.json
}

resource "aws_iam_role_policy" "file_generator_templates" {
  name   = "${local.name_prefix}-file-generator-templates"
  role   = aws_iam_role.file_generator.id
  policy = data.aws_iam_policy_document.file_generator_templates.json
}

resource "aws_iam_role_policy_attachment" "file_generator_logs" {
  role       = aws_iam_role.file_generator.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}

resource "aws_cloudwatch_log_group" "file_generator" {
  name              = "/aws/lambda/${local.name_prefix}-file-generator"
  retention_in_days = 14
}

resource "aws_lambda_function" "file_generator" {
  function_name    = "${local.name_prefix}-file-generator"
  role             = aws_iam_role.file_generator.arn
  runtime          = "nodejs20.x"
  handler          = "src/index.handler"
  filename         = local.file_generator_lambda_zip
  source_code_hash = filebase64sha256(local.file_generator_lambda_zip)
  timeout          = 30
  memory_size      = var.file_generator_memory_size

  # null = không đặt giới hạn đồng thời riêng (dùng khi quota tài khoản không cho phép reserve).
  reserved_concurrent_executions = var.file_generator_reserved_concurrency

  environment {
    variables = {
      TEMPLATES_BUCKET = aws_s3_bucket.quotation_attachments.id
      TEMPLATES_PREFIX = "templates/"
    }
  }

  depends_on = [
    aws_iam_role_policy.file_generator_templates,
    aws_iam_role_policy_attachment.file_generator_logs,
    aws_cloudwatch_log_group.file_generator,
  ]
}

# Gọi bất đồng bộ: không retry (tránh sinh file trùng), bỏ event cũ hơn 120 giây.
resource "aws_lambda_function_event_invoke_config" "file_generator" {
  function_name                = aws_lambda_function.file_generator.function_name
  maximum_retry_attempts       = 0
  maximum_event_age_in_seconds = 120
}
