# Lambda configuration: cấu hình hệ thống do ADMIN quản lý (hiện là cấu hình SLA, bảng sla_configurations).
# Chỉ đọc/ghi DB; tra email người thao tác bằng Cognito GetUser với access token của chính người gọi, nên không
# cần quyền IAM Cognito. Code: backend/configuration.

locals {
  configuration_lambda_zip = abspath("${path.module}/../../backend/configuration/dist/configuration.zip")
  configuration_routes = {
    list_sla_configurations  = "GET /sla-configurations"
    create_sla_configuration = "POST /sla-configurations"
    list_sla_config_history  = "GET /sla-configurations/history"
  }
}

resource "aws_iam_role" "configuration" {
  name               = "${local.name_prefix}-configuration"
  assume_role_policy = data.aws_iam_policy_document.assume.json
}

resource "aws_iam_role_policy_attachment" "configuration_logs" {
  role       = aws_iam_role.configuration.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}

resource "aws_cloudwatch_log_group" "configuration" {
  name              = "/aws/lambda/${local.name_prefix}-configuration"
  retention_in_days = 14
}

resource "aws_lambda_function" "configuration" {
  function_name    = "${local.name_prefix}-configuration"
  role             = aws_iam_role.configuration.arn
  runtime          = "nodejs20.x"
  handler          = "src/index.handler"
  filename         = local.configuration_lambda_zip
  source_code_hash = filebase64sha256(local.configuration_lambda_zip)
  timeout          = 30
  memory_size      = 256

  environment {
    variables = {
      DATABASE_URL = local.database_url
    }
  }

  depends_on = [
    aws_iam_role_policy_attachment.configuration_logs,
    aws_cloudwatch_log_group.configuration,
  ]
}

resource "aws_apigatewayv2_integration" "configuration" {
  api_id                 = aws_apigatewayv2_api.users.id
  integration_type       = "AWS_PROXY"
  integration_uri        = aws_lambda_function.configuration.invoke_arn
  payload_format_version = "2.0"
}

resource "aws_apigatewayv2_route" "configuration" {
  for_each = local.configuration_routes

  api_id             = aws_apigatewayv2_api.users.id
  route_key          = each.value
  target             = "integrations/${aws_apigatewayv2_integration.configuration.id}"
  authorization_type = "JWT"
  authorizer_id      = aws_apigatewayv2_authorizer.cognito.id
}

resource "aws_lambda_permission" "api_configuration" {
  statement_id  = "AllowHttpApi"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.configuration.function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_apigatewayv2_api.users.execution_arn}/*/*"
}

# 3 route này từng nằm trong local.quotation_routes (Lambda quotation). Nếu đã được apply ở đó, chuyển sang
# Lambda configuration bằng cập nhật target tại chỗ, không xóa rồi tạo lại (tránh trùng route key giữa hai lần gọi API).
moved {
  from = aws_apigatewayv2_route.quotation["list_sla_configurations"]
  to   = aws_apigatewayv2_route.configuration["list_sla_configurations"]
}

moved {
  from = aws_apigatewayv2_route.quotation["create_sla_configuration"]
  to   = aws_apigatewayv2_route.configuration["create_sla_configuration"]
}

moved {
  from = aws_apigatewayv2_route.quotation["list_sla_config_history"]
  to   = aws_apigatewayv2_route.configuration["list_sla_config_history"]
}
