data "aws_iam_policy_document" "s3_storage" {
  statement {
    sid    = "QuotationAttachmentObjects"
    effect = "Allow"
    actions = [
      "s3:PutObject",
      "s3:GetObject",
      "s3:DeleteObject",
    ]
    resources = ["${aws_s3_bucket.quotation_attachments.arn}/quotations/*"]
  }

  # Đọc template và logo in form (templates/*) cho Lambda file-generator (event nội bộ); chỉ đọc.
  statement {
    sid       = "ReadPrintTemplates"
    effect    = "Allow"
    actions   = ["s3:GetObject"]
    resources = ["${aws_s3_bucket.quotation_attachments.arn}/templates/*"]
  }

  # File in do hệ thống sinh được ghi kèm tag kind=app-generated (lifecycle xóa sau 7 ngày): cần PutObjectTagging.
  statement {
    sid       = "TagGeneratedObjects"
    effect    = "Allow"
    actions   = ["s3:PutObjectTagging"]
    resources = ["${aws_s3_bucket.quotation_attachments.arn}/quotations/*"]
  }

  # Xóa nháp: liệt kê object dưới quotations/{code}/ để xóa hàng loạt (event nội bộ từ Lambda quotation).
  # Không đặt điều kiện s3:prefix: HeadObject/GetObject key không tồn tại cần s3:ListBucket (không điều kiện) mới trả 404
  # thay vì 403, nên không phân biệt được "chưa có file". Phạm vi key do code Lambda s3 khóa (ALLOWED_KEY_PREFIXES).
  statement {
    sid       = "ListBucket"
    effect    = "Allow"
    actions   = ["s3:ListBucket"]
    resources = [aws_s3_bucket.quotation_attachments.arn]
  }
}

resource "aws_iam_role" "s3" {
  name               = "${local.name_prefix}-s3"
  assume_role_policy = data.aws_iam_policy_document.assume.json
}

resource "aws_iam_role_policy" "s3_storage" {
  name   = "${local.name_prefix}-s3-storage"
  role   = aws_iam_role.s3.id
  policy = data.aws_iam_policy_document.s3_storage.json
}

# Trước mỗi presign, hỏi Lambda quotation quyền với báo giá cha (Lambda s3 không kết nối DB).
data "aws_iam_policy_document" "s3_invoke_quotation" {
  statement {
    sid     = "InvokeQuotationLambdaForScopeCheck"
    effect  = "Allow"
    actions = ["lambda:InvokeFunction"]
    # ARN ghép từ tên (không tham chiếu aws_lambda_function.quotation) để deploy s3 không kéo theo Lambda quotation.
    resources = ["arn:aws:lambda:${var.aws_region}:${data.aws_caller_identity.current.account_id}:function:${local.name_prefix}-quotation"]
  }
}

resource "aws_iam_role_policy" "s3_invoke_quotation" {
  name   = "${local.name_prefix}-s3-invoke-quotation"
  role   = aws_iam_role.s3.id
  policy = data.aws_iam_policy_document.s3_invoke_quotation.json
}

resource "aws_iam_role_policy_attachment" "s3_logs" {
  role       = aws_iam_role.s3.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}

resource "aws_cloudwatch_log_group" "s3" {
  name              = "/aws/lambda/${local.name_prefix}-s3"
  retention_in_days = 14
}

resource "aws_lambda_function" "s3" {
  function_name    = "${local.name_prefix}-s3"
  role             = aws_iam_role.s3.arn
  runtime          = "nodejs20.x"
  handler          = "src/index.handler"
  filename         = local.s3_lambda_zip
  source_code_hash = filebase64sha256(local.s3_lambda_zip)
  timeout          = 30
  memory_size      = 256

  environment {
    variables = {
      ATTACHMENTS_BUCKET   = aws_s3_bucket.quotation_attachments.id
      ALLOWED_KEY_PREFIXES = var.s3_allowed_key_prefixes
      # Ghép tên thay vì tham chiếu aws_lambda_function.quotation: quotation đã tham chiếu s3 (S3_LAMBDA_NAME),
      # tham chiếu ngược lại sẽ thành vòng phụ thuộc. Phải khớp function_name trong main.tf.
      QUOTATION_LAMBDA_NAME = "${local.name_prefix}-quotation"
    }
  }

  depends_on = [
    aws_iam_role_policy.s3_storage,
    aws_iam_role_policy_attachment.s3_logs,
    aws_cloudwatch_log_group.s3,
  ]
}

resource "aws_apigatewayv2_integration" "s3" {
  api_id                 = aws_apigatewayv2_api.users.id
  integration_type       = "AWS_PROXY"
  integration_uri        = aws_lambda_function.s3.invoke_arn
  payload_format_version = "2.0"
}

resource "aws_apigatewayv2_route" "s3" {
  for_each = local.s3_routes

  api_id             = aws_apigatewayv2_api.users.id
  route_key          = each.value
  target             = "integrations/${aws_apigatewayv2_integration.s3.id}"
  authorization_type = "JWT"
  authorizer_id      = aws_apigatewayv2_authorizer.cognito.id
}

resource "aws_lambda_permission" "api_s3" {
  statement_id  = "AllowHttpApi"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.s3.function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_apigatewayv2_api.users.execution_arn}/*/*"
}