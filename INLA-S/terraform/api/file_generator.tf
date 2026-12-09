# Lambda file-generator: dựng file in (PDF) từ template JSON, rồi ghi `quotations/{code}/print/{hash}.pdf` (chỉ sinh khi key chưa có).
# KHÔNG có quyền S3: mọi thao tác S3 (đọc template, kiểm tra file, ghi PDF) đi qua Lambda s3 bằng Lambda Invoke.
# Không có route API Gateway; chỉ Lambda quotation gọi bằng Lambda Invoke ĐỒNG BỘ. Không có DB.
# Code: backend/file-generator (zip do deploy-file-generator.bat build ra dist/file-generator.zip).

locals {
  file_generator_lambda_zip = abspath("${path.module}/../../backend/file-generator/dist/file-generator.zip")
}

data "aws_iam_policy_document" "file_generator_invoke_s3" {
  statement {
    sid     = "InvokeS3LambdaForStorage"
    effect  = "Allow"
    actions = ["lambda:InvokeFunction"]
    # ARN ghép từ tên (không tham chiếu aws_lambda_function.s3) để deploy file-generator không kéo theo Lambda s3.
    resources = ["arn:aws:lambda:${var.aws_region}:${data.aws_caller_identity.current.account_id}:function:${local.name_prefix}-s3"]
  }
}

resource "aws_iam_role" "file_generator" {
  name               = "${local.name_prefix}-file-generator"
  assume_role_policy = data.aws_iam_policy_document.assume.json
}

resource "aws_iam_role_policy" "file_generator_invoke_s3" {
  name   = "${local.name_prefix}-file-generator-invoke-s3"
  role   = aws_iam_role.file_generator.id
  policy = data.aws_iam_policy_document.file_generator_invoke_s3.json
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
  # Ngắn hơn timeout của Lambda quotation (30 giây) để quotation luôn nhận được kết quả hoặc lỗi từ file-generator.
  timeout     = 20
  memory_size = var.file_generator_memory_size

  environment {
    variables = {
      # Ghép tên, khớp function_name trong s3.tf (không tham chiếu aws_lambda_function.s3).
      S3_LAMBDA_NAME = "${local.name_prefix}-s3"
    }
  }

  depends_on = [
    aws_iam_role_policy.file_generator_invoke_s3,
    aws_iam_role_policy_attachment.file_generator_logs,
    aws_cloudwatch_log_group.file_generator,
  ]
}
