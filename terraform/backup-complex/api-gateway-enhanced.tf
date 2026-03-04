# Enhanced API Gateway Configuration with Advanced Features
# Requirements: 9.1, 9.2, 9.3, 9.4, 9.5

# Cognito User Pool for API Authentication
resource "aws_cognito_user_pool" "api_user_pool" {
  name = "ai-game-generator-api-users"

  password_policy {
    minimum_length    = 8
    require_lowercase = true
    require_numbers   = true
    require_symbols   = true
    require_uppercase = true
  }

  auto_verified_attributes = ["email"]

  verification_message_template {
    default_email_option = "CONFIRM_WITH_CODE"
    email_subject        = "AI Game Generator - Verify your account"
    email_message        = "Your verification code is {####}"
  }

  tags = {
    Name        = "AI Game Generator API User Pool"
    Environment = var.environment
  }
}

# Cognito User Pool Client
resource "aws_cognito_user_pool_client" "api_client" {
  name         = "ai-game-generator-api-client"
  user_pool_id = aws_cognito_user_pool.api_user_pool.id

  generate_secret                      = true
  allowed_oauth_flows_user_pool_client = true
  allowed_oauth_flows                  = ["code", "implicit"]
  allowed_oauth_scopes                 = ["email", "openid", "profile"]
  callback_urls                        = ["https://localhost:3000/callback", "https://${var.domain_name}/callback"]
  logout_urls                          = ["https://localhost:3000/logout", "https://${var.domain_name}/logout"]

  supported_identity_providers = ["COGNITO"]

  explicit_auth_flows = [
    "ALLOW_USER_PASSWORD_AUTH",
    "ALLOW_USER_SRP_AUTH",
    "ALLOW_REFRESH_TOKEN_AUTH"
  ]

  token_validity_units {
    access_token  = "hours"
    id_token      = "hours"
    refresh_token = "days"
  }

  access_token_validity  = 1
  id_token_validity      = 1
  refresh_token_validity = 30
}

# Cognito User Pool Domain
resource "aws_cognito_user_pool_domain" "api_domain" {
  domain       = "ai-game-generator-${random_string.cognito_domain_suffix.result}"
  user_pool_id = aws_cognito_user_pool.api_user_pool.id
}

resource "random_string" "cognito_domain_suffix" {
  length  = 8
  special = false
  upper   = false
}

# Enhanced REST API Gateway
resource "aws_api_gateway_rest_api" "enhanced_api" {
  name        = "ai-game-generator-enhanced-api"
  description = "Enhanced AI Game Generator API with authentication and rate limiting"

  endpoint_configuration {
    types = ["REGIONAL"]
  }

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Principal = "*"
        Action = "execute-api:Invoke"
        Resource = "*"
        Condition = {
          IpAddress = {
            "aws:SourceIp" = var.allowed_ip_ranges
          }
        }
      }
    ]
  })

  tags = {
    Name        = "AI Game Generator Enhanced API"
    Environment = var.environment
  }
}

# Cognito Authorizer
resource "aws_api_gateway_authorizer" "cognito_authorizer" {
  name                   = "cognito-authorizer"
  rest_api_id            = aws_api_gateway_rest_api.enhanced_api.id
  type                   = "COGNITO_USER_POOLS"
  provider_arns          = [aws_cognito_user_pool.api_user_pool.arn]
  identity_source        = "method.request.header.Authorization"
  authorizer_credentials = aws_iam_role.api_gateway_cognito_role.arn
}

# IAM Role for API Gateway Cognito Integration
resource "aws_iam_role" "api_gateway_cognito_role" {
  name = "api-gateway-cognito-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Action = "sts:AssumeRole"
        Effect = "Allow"
        Principal = {
          Service = "apigateway.amazonaws.com"
        }
      }
    ]
  })
}

resource "aws_iam_role_policy" "api_gateway_cognito_policy" {
  name = "api-gateway-cognito-policy"
  role = aws_iam_role.api_gateway_cognito_role.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "cognito-idp:GetUser",
          "cognito-idp:ListUsers"
        ]
        Resource = aws_cognito_user_pool.api_user_pool.arn
      }
    ]
  })
}

# API Gateway Resources and Methods with Authentication
resource "aws_api_gateway_resource" "games_v1" {
  rest_api_id = aws_api_gateway_rest_api.enhanced_api.id
  parent_id   = aws_api_gateway_rest_api.enhanced_api.root_resource_id
  path_part   = "v1"
}

resource "aws_api_gateway_resource" "games" {
  rest_api_id = aws_api_gateway_rest_api.enhanced_api.id
  parent_id   = aws_api_gateway_resource.games_v1.id
  path_part   = "games"
}

resource "aws_api_gateway_resource" "game_id" {
  rest_api_id = aws_api_gateway_rest_api.enhanced_api.id
  parent_id   = aws_api_gateway_resource.games.id
  path_part   = "{gameId}"
}

# POST /v1/games - Create Game (Authenticated)
resource "aws_api_gateway_method" "create_game" {
  rest_api_id   = aws_api_gateway_rest_api.enhanced_api.id
  resource_id   = aws_api_gateway_resource.games.id
  http_method   = "POST"
  authorization = "COGNITO_USER_POOLS"
  authorizer_id = aws_api_gateway_authorizer.cognito_authorizer.id

  request_parameters = {
    "method.request.header.Authorization" = true
  }
}

resource "aws_api_gateway_integration" "create_game_integration" {
  rest_api_id = aws_api_gateway_rest_api.enhanced_api.id
  resource_id = aws_api_gateway_resource.games.id
  http_method = aws_api_gateway_method.create_game.http_method

  integration_http_method = "POST"
  type                    = "AWS_PROXY"
  uri                     = "arn:aws:apigateway:${var.aws_region}:lambda:path/2015-03-31/functions/${var.agent_orchestrator_function_arn}/invocations"
}

# GET /v1/games - List Games (Authenticated)
resource "aws_api_gateway_method" "list_games" {
  rest_api_id   = aws_api_gateway_rest_api.enhanced_api.id
  resource_id   = aws_api_gateway_resource.games.id
  http_method   = "GET"
  authorization = "COGNITO_USER_POOLS"
  authorizer_id = aws_api_gateway_authorizer.cognito_authorizer.id

  request_parameters = {
    "method.request.header.Authorization" = true
  }
}

resource "aws_api_gateway_integration" "list_games_integration" {
  rest_api_id = aws_api_gateway_rest_api.enhanced_api.id
  resource_id = aws_api_gateway_resource.games.id
  http_method = aws_api_gateway_method.list_games.http_method

  integration_http_method = "POST"
  type                    = "AWS_PROXY"
  uri                     = "arn:aws:apigateway:${var.aws_region}:lambda:path/2015-03-31/functions/${var.agent_orchestrator_function_arn}/invocations"
}

# GET /v1/games/{gameId} - Get Game (Authenticated)
resource "aws_api_gateway_method" "get_game" {
  rest_api_id   = aws_api_gateway_rest_api.enhanced_api.id
  resource_id   = aws_api_gateway_resource.game_id.id
  http_method   = "GET"
  authorization = "COGNITO_USER_POOLS"
  authorizer_id = aws_api_gateway_authorizer.cognito_authorizer.id

  request_parameters = {
    "method.request.header.Authorization" = true
    "method.request.path.gameId"          = true
  }
}

resource "aws_api_gateway_integration" "get_game_integration" {
  rest_api_id = aws_api_gateway_rest_api.enhanced_api.id
  resource_id = aws_api_gateway_resource.game_id.id
  http_method = aws_api_gateway_method.get_game.http_method

  integration_http_method = "POST"
  type                    = "AWS_PROXY"
  uri                     = "arn:aws:apigateway:${var.aws_region}:lambda:path/2015-03-31/functions/${var.agent_orchestrator_function_arn}/invocations"
}

# Usage Plan for Rate Limiting
resource "aws_api_gateway_usage_plan" "basic_plan" {
  name         = "basic-usage-plan"
  description  = "Basic usage plan for AI Game Generator API"

  api_stages {
    api_id = aws_api_gateway_rest_api.enhanced_api.id
    stage  = aws_api_gateway_stage.dev.stage_name
  }

  api_stages {
    api_id = aws_api_gateway_rest_api.enhanced_api.id
    stage  = aws_api_gateway_stage.prod.stage_name
  }

  quota_settings {
    limit  = 1000
    period = "DAY"
  }

  throttle_settings {
    rate_limit  = 10
    burst_limit = 20
  }
}

resource "aws_api_gateway_usage_plan" "premium_plan" {
  name         = "premium-usage-plan"
  description  = "Premium usage plan for AI Game Generator API"

  api_stages {
    api_id = aws_api_gateway_rest_api.enhanced_api.id
    stage  = aws_api_gateway_stage.dev.stage_name
  }

  api_stages {
    api_id = aws_api_gateway_rest_api.enhanced_api.id
    stage  = aws_api_gateway_stage.prod.stage_name
  }

  quota_settings {
    limit  = 10000
    period = "DAY"
  }

  throttle_settings {
    rate_limit  = 100
    burst_limit = 200
  }
}

# API Keys
resource "aws_api_gateway_api_key" "basic_api_key" {
  name        = "basic-api-key"
  description = "Basic API key for AI Game Generator"
  enabled     = true

  tags = {
    Name        = "Basic API Key"
    Environment = var.environment
  }
}

resource "aws_api_gateway_api_key" "premium_api_key" {
  name        = "premium-api-key"
  description = "Premium API key for AI Game Generator"
  enabled     = true

  tags = {
    Name        = "Premium API Key"
    Environment = var.environment
  }
}

# Usage Plan Key Associations
resource "aws_api_gateway_usage_plan_key" "basic_plan_key" {
  key_id        = aws_api_gateway_api_key.basic_api_key.id
  key_type      = "API_KEY"
  usage_plan_id = aws_api_gateway_usage_plan.basic_plan.id
}

resource "aws_api_gateway_usage_plan_key" "premium_plan_key" {
  key_id        = aws_api_gateway_api_key.premium_api_key.id
  key_type      = "API_KEY"
  usage_plan_id = aws_api_gateway_usage_plan.premium_plan.id
}

# Development Stage
resource "aws_api_gateway_stage" "dev" {
  deployment_id = aws_api_gateway_deployment.dev_deployment.id
  rest_api_id   = aws_api_gateway_rest_api.enhanced_api.id
  stage_name    = "dev"

  access_log_settings {
    destination_arn = aws_cloudwatch_log_group.api_gateway_dev.arn
    format = jsonencode({
      requestId      = "$context.requestId"
      ip             = "$context.identity.sourceIp"
      caller         = "$context.identity.caller"
      user           = "$context.identity.user"
      requestTime    = "$context.requestTime"
      httpMethod     = "$context.httpMethod"
      resourcePath   = "$context.resourcePath"
      status         = "$context.status"
      protocol       = "$context.protocol"
      responseLength = "$context.responseLength"
      responseTime   = "$context.responseTime"
      error          = "$context.error.message"
      errorType      = "$context.error.messageString"
    })
  }

  xray_tracing_enabled = true

  variables = {
    environment = "development"
    log_level   = "DEBUG"
  }

  tags = {
    Name        = "Development Stage"
    Environment = "development"
  }
}

# Production Stage
resource "aws_api_gateway_stage" "prod" {
  deployment_id = aws_api_gateway_deployment.prod_deployment.id
  rest_api_id   = aws_api_gateway_rest_api.enhanced_api.id
  stage_name    = "prod"

  access_log_settings {
    destination_arn = aws_cloudwatch_log_group.api_gateway_prod.arn
    format = jsonencode({
      requestId      = "$context.requestId"
      ip             = "$context.identity.sourceIp"
      caller         = "$context.identity.caller"
      user           = "$context.identity.user"
      requestTime    = "$context.requestTime"
      httpMethod     = "$context.httpMethod"
      resourcePath   = "$context.resourcePath"
      status         = "$context.status"
      protocol       = "$context.protocol"
      responseLength = "$context.responseLength"
      responseTime   = "$context.responseTime"
      error          = "$context.error.message"
      errorType      = "$context.error.messageString"
    })
  }

  xray_tracing_enabled = true

  variables = {
    environment = "production"
    log_level   = "INFO"
  }

  tags = {
    Name        = "Production Stage"
    Environment = "production"
  }
}

# API Gateway Deployments
resource "aws_api_gateway_deployment" "dev_deployment" {
  depends_on = [
    aws_api_gateway_method.create_game,
    aws_api_gateway_method.list_games,
    aws_api_gateway_method.get_game,
    aws_api_gateway_integration.create_game_integration,
    aws_api_gateway_integration.list_games_integration,
    aws_api_gateway_integration.get_game_integration
  ]

  rest_api_id = aws_api_gateway_rest_api.enhanced_api.id

  triggers = {
    redeployment = sha1(jsonencode([
      aws_api_gateway_resource.games_v1.id,
      aws_api_gateway_resource.games.id,
      aws_api_gateway_resource.game_id.id,
      aws_api_gateway_method.create_game.id,
      aws_api_gateway_method.list_games.id,
      aws_api_gateway_method.get_game.id,
      aws_api_gateway_integration.create_game_integration.id,
      aws_api_gateway_integration.list_games_integration.id,
      aws_api_gateway_integration.get_game_integration.id,
    ]))
  }

  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_api_gateway_deployment" "prod_deployment" {
  depends_on = [
    aws_api_gateway_method.create_game,
    aws_api_gateway_method.list_games,
    aws_api_gateway_method.get_game,
    aws_api_gateway_integration.create_game_integration,
    aws_api_gateway_integration.list_games_integration,
    aws_api_gateway_integration.get_game_integration
  ]

  rest_api_id = aws_api_gateway_rest_api.enhanced_api.id

  triggers = {
    redeployment = sha1(jsonencode([
      aws_api_gateway_resource.games_v1.id,
      aws_api_gateway_resource.games.id,
      aws_api_gateway_resource.game_id.id,
      aws_api_gateway_method.create_game.id,
      aws_api_gateway_method.list_games.id,
      aws_api_gateway_method.get_game.id,
      aws_api_gateway_integration.create_game_integration.id,
      aws_api_gateway_integration.list_games_integration.id,
      aws_api_gateway_integration.get_game_integration.id,
    ]))
  }

  lifecycle {
    create_before_destroy = true
  }
}

# CloudWatch Log Groups for API Gateway
resource "aws_cloudwatch_log_group" "api_gateway_dev" {
  name              = "/aws/apigateway/ai-game-generator-dev"
  retention_in_days = 14

  tags = {
    Name        = "API Gateway Development Logs"
    Environment = "development"
  }
}

resource "aws_cloudwatch_log_group" "api_gateway_prod" {
  name              = "/aws/apigateway/ai-game-generator-prod"
  retention_in_days = 30

  tags = {
    Name        = "API Gateway Production Logs"
    Environment = "production"
  }
}

# CloudWatch Alarms for API Monitoring
resource "aws_cloudwatch_metric_alarm" "api_4xx_errors" {
  alarm_name          = "api-gateway-4xx-errors"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = "2"
  metric_name         = "4XXError"
  namespace           = "AWS/ApiGateway"
  period              = "300"
  statistic           = "Sum"
  threshold           = "10"
  alarm_description   = "This metric monitors API Gateway 4XX errors"
  alarm_actions       = [aws_sns_topic.api_alerts.arn]

  dimensions = {
    ApiName = aws_api_gateway_rest_api.enhanced_api.name
  }

  tags = {
    Name        = "API Gateway 4XX Errors"
    Environment = var.environment
  }
}

resource "aws_cloudwatch_metric_alarm" "api_5xx_errors" {
  alarm_name          = "api-gateway-5xx-errors"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = "2"
  metric_name         = "5XXError"
  namespace           = "AWS/ApiGateway"
  period              = "300"
  statistic           = "Sum"
  threshold           = "5"
  alarm_description   = "This metric monitors API Gateway 5XX errors"
  alarm_actions       = [aws_sns_topic.api_alerts.arn]

  dimensions = {
    ApiName = aws_api_gateway_rest_api.enhanced_api.name
  }

  tags = {
    Name        = "API Gateway 5XX Errors"
    Environment = var.environment
  }
}

resource "aws_cloudwatch_metric_alarm" "api_latency" {
  alarm_name          = "api-gateway-high-latency"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = "2"
  metric_name         = "Latency"
  namespace           = "AWS/ApiGateway"
  period              = "300"
  statistic           = "Average"
  threshold           = "30000"
  alarm_description   = "This metric monitors API Gateway latency"
  alarm_actions       = [aws_sns_topic.api_alerts.arn]

  dimensions = {
    ApiName = aws_api_gateway_rest_api.enhanced_api.name
  }

  tags = {
    Name        = "API Gateway High Latency"
    Environment = var.environment
  }
}

# SNS Topic for API Alerts
resource "aws_sns_topic" "api_alerts" {
  name = "api-gateway-alerts"

  tags = {
    Name        = "API Gateway Alerts"
    Environment = var.environment
  }
}

# Lambda Permissions for API Gateway
resource "aws_lambda_permission" "api_gateway_lambda" {
  statement_id  = "AllowExecutionFromAPIGateway"
  action        = "lambda:InvokeFunction"
  function_name = var.agent_orchestrator_function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_api_gateway_rest_api.enhanced_api.execution_arn}/*/*"
}

# CORS Configuration
resource "aws_api_gateway_method" "games_options" {
  rest_api_id   = aws_api_gateway_rest_api.enhanced_api.id
  resource_id   = aws_api_gateway_resource.games.id
  http_method   = "OPTIONS"
  authorization = "NONE"
}

resource "aws_api_gateway_integration" "games_options_integration" {
  rest_api_id = aws_api_gateway_rest_api.enhanced_api.id
  resource_id = aws_api_gateway_resource.games.id
  http_method = aws_api_gateway_method.games_options.http_method
  type        = "MOCK"

  request_templates = {
    "application/json" = jsonencode({
      statusCode = 200
    })
  }
}

resource "aws_api_gateway_method_response" "games_options_response" {
  rest_api_id = aws_api_gateway_rest_api.enhanced_api.id
  resource_id = aws_api_gateway_resource.games.id
  http_method = aws_api_gateway_method.games_options.http_method
  status_code = "200"

  response_parameters = {
    "method.response.header.Access-Control-Allow-Headers" = true
    "method.response.header.Access-Control-Allow-Methods" = true
    "method.response.header.Access-Control-Allow-Origin"  = true
  }
}

resource "aws_api_gateway_integration_response" "games_options_integration_response" {
  rest_api_id = aws_api_gateway_rest_api.enhanced_api.id
  resource_id = aws_api_gateway_resource.games.id
  http_method = aws_api_gateway_method.games_options.http_method
  status_code = aws_api_gateway_method_response.games_options_response.status_code

  response_parameters = {
    "method.response.header.Access-Control-Allow-Headers" = "'Content-Type,X-Amz-Date,Authorization,X-Api-Key,X-Amz-Security-Token'"
    "method.response.header.Access-Control-Allow-Methods" = "'GET,OPTIONS,POST,PUT'"
    "method.response.header.Access-Control-Allow-Origin"  = "'*'"
  }
}