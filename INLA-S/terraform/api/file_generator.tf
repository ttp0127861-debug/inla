# Lambda file-generator: dựng file in (PDF) từ template JSON trong bucket attachments, prefix templates/, rồi tự ghi
# `quotations/{code}/print/{hash}.pdf` vào cùng bucket (chỉ sinh khi key chưa có).
# Không có route API Gateway; chỉ Lambda quotation gọi bằng Lambda Invoke ĐỒNG BỘ. Không có DB.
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

  # Kiểm tra tồn tại (HeadObject cần s3:GetObject) và ghi file in. Chỉ thư mục print/ của từng báo giá.
  # PutObjectTagging: PutObject kèm tag kind=print (luật lifecycle xóa sau 7 ngày lọc theo tag này).
  statement {
    sid       = "ReadWritePrintFiles"
    effect    = "Allow"
    actions   = ["s3:GetObject", "s3:PutObject", "s3:PutObjectTagging"]
    resources = ["${aws_s3_bucket.quotation_attachments.arn}/quotations/*/print/*"]
  }

  # Không có s3:ListBucket thì key không tồn tại trả 403 thay vì 404, nên không phân biệt được "chưa có file".
  statement {
    sid       = "ListBucketForNotFound"
    effect    = "Allow"
    actions   = ["s3:ListBucket"]
    resources = [aws_s3_bucket.quotation_attachments.arn]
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
  # Ngắn hơn timeout của Lambda quotation (30 giây) để quotation luôn nhận được kết quả hoặc lỗi từ file-generator.
  timeout     = 20
  memory_size = var.file_generator_memory_size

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
