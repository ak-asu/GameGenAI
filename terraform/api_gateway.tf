# API Gateway for AI Game Generator
resource "aws_api_gateway_rest_api" "ai_game_generator_api" {
  name        = "${var.project_name}-api-${var.environment}"
  description = "API Gateway for AI Game Generator"
  
  endpoint_configuration {
    types = ["REGIONAL"]
  }

  tags = var.common_tags
}

# API Gateway Resource for game generation
resource "aws_api_gateway_resource" "generate_game" {
  rest_api_id = aws_api_gateway_rest_api.ai_game_generator_api.id
  parent_id   = aws_api_gateway_rest_api.ai_game_generator_api.root_resource_id
  path_part   = "generate-game"
}

# API Gateway Resource for game management
resource "aws_api_gateway_resource" "games" {
  rest_api_id = aws_api_gateway_rest_api.ai_game_generator_api.id
  parent_id   = aws_api_gateway_rest_api.ai_game_generator_api.root_resource_id
  path_part   = "games"
}

# API Gateway Resource for sessions
resource "aws_api_gateway_resource" "sessions" {
  rest_api_id = aws_api_gateway_rest_api.ai_game_generator_api.id
  parent_id   = aws_api_gateway_rest_api.ai_game_generator_api.root_resource_id
  path_part   = "sessions"
}

# POST method for game generation
resource "aws_api_gateway_method" "generate_game_post" {
  rest_api_id   = aws_api_gateway_rest_api.ai_game_generator_api.id
  resource_id   = aws_api_gateway_resource.generate_game.id
  http_method   = "POST"
  authorization = "NONE"
}

# GET method for games
resource "aws_api_gateway_method" "games_get" {
  rest_api_id   = aws_api_gateway_rest_api.ai_game_generator_api.id
  resource_id   = aws_api_gateway_resource.games.id
  http_method   = "GET"
  authorization = "NONE"
}

# POST method for sessions
resource "aws_api_gateway_method" "sessions_post" {
  rest_api_id   = aws_api_gateway_rest_api.ai_game_generator_api.id
  resource_id   = aws_api_gateway_resource.sessions.id
  http_method   = "POST"
  authorization = "NONE"
}

# CORS configuration for generate-game
resource "aws_api_gateway_method" "generate_game_options" {
  rest_api_id   = aws_api_gateway_rest_api.ai_game_generator_api.id
  resource_id   = aws_api_gateway_resource.generate_game.id
  http_method   = "OPTIONS"
  authorization = "NONE"
}

resource "aws_api_gateway_integration" "generate_game_options" {
  rest_api_id = aws_api_gateway_rest_api.ai_game_generator_api.id
  resource_id = aws_api_gateway_resource.generate_game.id
  http_method = aws_api_gateway_method.generate_game_options.http_method
  type        = "MOCK"
  
  request_templates = {
    "application/json" = jsonencode({
      statusCode = 200
    })
  }
}

resource "aws_api_gateway_method_response" "generate_game_options" {
  rest_api_id = aws_api_gateway_rest_api.ai_game_generator_api.id
  resource_id = aws_api_gateway_resource.generate_game.id
  http_method = aws_api_gateway_method.generate_game_options.http_method
  status_code = "200"
  
  response_parameters = {
    "method.response.header.Access-Control-Allow-Headers" = true
    "method.response.header.Access-Control-Allow-Methods" = true
    "method.response.header.Access-Control-Allow-Origin"  = true
  }
}

resource "aws_api_gateway_integration_response" "generate_game_options" {
  rest_api_id = aws_api_gateway_rest_api.ai_game_generator_api.id
  resource_id = aws_api_gateway_resource.generate_game.id
  http_method = aws_api_gateway_method.generate_game_options.http_method
  status_code = aws_api_gateway_method_response.generate_game_options.status_code
  
  response_parameters = {
    "method.response.header.Access-Control-Allow-Headers" = "'Content-Type,X-Amz-Date,Authorization,X-Api-Key,X-Amz-Security-Token'"
    "method.response.header.Access-Control-Allow-Methods" = "'GET,OPTIONS,POST,PUT'"
    "method.response.header.Access-Control-Allow-Origin"  = "'*'"
  }
}

# Lambda integration for generate-game
resource "aws_api_gateway_integration" "generate_game_lambda" {
  rest_api_id = aws_api_gateway_rest_api.ai_game_generator_api.id
  resource_id = aws_api_gateway_resource.generate_game.id
  http_method = aws_api_gateway_method.generate_game_post.http_method
  
  integration_http_method = "POST"
  type                   = "AWS_PROXY"
  uri                    = "arn:aws:apigateway:${var.aws_region}:lambda:path/2015-03-31/functions/arn:aws:lambda:${var.aws_region}:${data.aws_caller_identity.current.account_id}:function:enhanced-agent-orchestrator/invocations"
}

# Lambda integration for games GET
resource "aws_api_gateway_integration" "games_lambda" {
  rest_api_id = aws_api_gateway_rest_api.ai_game_generator_api.id
  resource_id = aws_api_gateway_resource.games.id
  http_method = aws_api_gateway_method.games_get.http_method
  
  integration_http_method = "POST"
  type                   = "AWS_PROXY"
  uri                    = "arn:aws:apigateway:${var.aws_region}:lambda:path/2015-03-31/functions/arn:aws:lambda:${var.aws_region}:${data.aws_caller_identity.current.account_id}:function:enhanced-agent-orchestrator/invocations"
}

# Lambda integration for sessions POST
resource "aws_api_gateway_integration" "sessions_lambda" {
  rest_api_id = aws_api_gateway_rest_api.ai_game_generator_api.id
  resource_id = aws_api_gateway_resource.sessions.id
  http_method = aws_api_gateway_method.sessions_post.http_method
  
  integration_http_method = "POST"
  type                   = "AWS_PROXY"
  uri                    = "arn:aws:apigateway:${var.aws_region}:lambda:path/2015-03-31/functions/arn:aws:lambda:${var.aws_region}:${data.aws_caller_identity.current.account_id}:function:enhanced-agent-orchestrator/invocations"
}

# Method response for generate-game
resource "aws_api_gateway_method_response" "generate_game_post" {
  rest_api_id = aws_api_gateway_rest_api.ai_game_generator_api.id
  resource_id = aws_api_gateway_resource.generate_game.id
  http_method = aws_api_gateway_method.generate_game_post.http_method
  status_code = "200"
  
  response_parameters = {
    "method.response.header.Access-Control-Allow-Origin" = true
  }
}

# API Gateway Deployment
resource "aws_api_gateway_deployment" "ai_game_generator_deployment" {
  depends_on = [
    aws_api_gateway_method.generate_game_post,
    aws_api_gateway_method.games_get,
    aws_api_gateway_method.sessions_post,
    aws_api_gateway_integration.generate_game_lambda,
    aws_api_gateway_integration.games_lambda,
    aws_api_gateway_integration.sessions_lambda,
    aws_api_gateway_integration.generate_game_options
  ]

  rest_api_id = aws_api_gateway_rest_api.ai_game_generator_api.id
  stage_name  = var.environment

  lifecycle {
    create_before_destroy = true
  }
}

# Data source for current AWS account
data "aws_caller_identity" "current" {}

# Lambda permission for API Gateway - handled by CDK deployment
# resource "aws_lambda_permission" "api_gateway_lambda" {
#   statement_id  = "AllowExecutionFromAPIGateway"
#   action        = "lambda:InvokeFunction"
#   function_name = "enhanced-agent-orchestrator"
#   principal     = "apigateway.amazonaws.com"
#   source_arn    = "${aws_api_gateway_rest_api.ai_game_generator_api.execution_arn}/*/*"
# }

# Outputs for API Gateway
output "api_gateway_url" {
  description = "URL of the API Gateway"
  value       = "https://${aws_api_gateway_rest_api.ai_game_generator_api.id}.execute-api.${var.aws_region}.amazonaws.com/${var.environment}"
}

output "api_gateway_id" {
  description = "ID of the API Gateway"
  value       = aws_api_gateway_rest_api.ai_game_generator_api.id
}