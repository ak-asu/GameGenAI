# DynamoDB Table for Reasoning LLM Decision Storage
# Requirement 11.2: Create decision capture and storage system using DynamoDB

resource "aws_dynamodb_table" "ai_game_generator_decisions" {
  name           = "ai-game-generator-decisions"
  billing_mode   = "PAY_PER_REQUEST"
  hash_key       = "id"

  attribute {
    name = "id"
    type = "S"
  }

  attribute {
    name = "agentId"
    type = "S"
  }

  attribute {
    name = "timestamp"
    type = "S"
  }

  attribute {
    name = "operation"
    type = "S"
  }

  # Global Secondary Index for querying by agent and timestamp
  global_secondary_index {
    name            = "agent-timestamp-index"
    hash_key        = "agentId"
    range_key       = "timestamp"
    projection_type = "ALL"
  }

  # Global Secondary Index for querying by operation
  global_secondary_index {
    name            = "operation-timestamp-index"
    hash_key        = "operation"
    range_key       = "timestamp"
    projection_type = "ALL"
  }

  # Enable TTL for automatic cleanup
  ttl {
    attribute_name = "ttl"
    enabled        = true
  }

  # Enable point-in-time recovery
  point_in_time_recovery {
    enabled = true
  }

  # Server-side encryption
  server_side_encryption {
    enabled = true
  }

  tags = {
    Name        = "AI Game Generator Decisions"
    Environment = var.environment
    Project     = "ai-game-generator"
    Component   = "reasoning-llm"
  }
}

# IAM role for Lambda functions to access DynamoDB
resource "aws_iam_role" "reasoning_lambda_role" {
  name = "reasoning-lambda-execution-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Action = "sts:AssumeRole"
        Effect = "Allow"
        Principal = {
          Service = "lambda.amazonaws.com"
        }
      }
    ]
  })
}

# IAM policy for DynamoDB access
resource "aws_iam_policy" "reasoning_dynamodb_policy" {
  name        = "reasoning-dynamodb-policy"
  description = "IAM policy for reasoning system DynamoDB access"

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "dynamodb:GetItem",
          "dynamodb:PutItem",
          "dynamodb:UpdateItem",
          "dynamodb:DeleteItem",
          "dynamodb:Query",
          "dynamodb:Scan",
          "dynamodb:BatchGetItem",
          "dynamodb:BatchWriteItem"
        ]
        Resource = [
          aws_dynamodb_table.ai_game_generator_decisions.arn,
          "${aws_dynamodb_table.ai_game_generator_decisions.arn}/index/*"
        ]
      }
    ]
  })
}

# Attach DynamoDB policy to Lambda role
resource "aws_iam_role_policy_attachment" "reasoning_lambda_dynamodb" {
  role       = aws_iam_role.reasoning_lambda_role.name
  policy_arn = aws_iam_policy.reasoning_dynamodb_policy.arn
}

# Attach basic Lambda execution policy
resource "aws_iam_role_policy_attachment" "reasoning_lambda_basic" {
  role       = aws_iam_role.reasoning_lambda_role.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}

# IAM policy for Bedrock access
resource "aws_iam_policy" "reasoning_bedrock_policy" {
  name        = "reasoning-bedrock-policy"
  description = "IAM policy for reasoning system Bedrock access"

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "bedrock:InvokeModel",
          "bedrock:InvokeModelWithResponseStream"
        ]
        Resource = [
          "arn:aws:bedrock:*::foundation-model/amazon.nova-pro-v1:0",
          "arn:aws:bedrock:*::foundation-model/amazon.nova-lite-v1:0",
          "arn:aws:bedrock:*::foundation-model/amazon.nova-micro-v1:0"
        ]
      }
    ]
  })
}

# Attach Bedrock policy to Lambda role
resource "aws_iam_role_policy_attachment" "reasoning_lambda_bedrock" {
  role       = aws_iam_role.reasoning_lambda_role.name
  policy_arn = aws_iam_policy.reasoning_bedrock_policy.arn
}

# Lambda function for reasoning system
resource "aws_lambda_function" "reasoning_llm_handler" {
  filename         = "reasoning-llm-handler.zip"
  function_name    = "reasoning-llm-handler"
  role            = aws_iam_role.reasoning_lambda_role.arn
  handler         = "reasoning-llm-handler.handler"
  runtime         = "nodejs18.x"
  timeout         = 300
  memory_size     = 1024

  environment {
    variables = {
      DECISIONS_TABLE_NAME = aws_dynamodb_table.ai_game_generator_decisions.name
      BEDROCK_MODEL_ID     = "amazon.nova-pro-v1:0"
      AWS_REGION          = var.aws_region
    }
  }

  # Enable X-Ray tracing
  tracing_config {
    mode = "Active"
  }

  tags = {
    Name        = "Reasoning LLM Handler"
    Environment = var.environment
    Project     = "ai-game-generator"
    Component   = "reasoning-llm"
  }
}

# API Gateway integration for reasoning endpoints
resource "aws_api_gateway_resource" "reasoning" {
  rest_api_id = var.api_gateway_id
  parent_id   = var.api_gateway_root_resource_id
  path_part   = "reasoning"
}

# Chain-of-thought endpoint
resource "aws_api_gateway_resource" "chain_of_thought" {
  rest_api_id = var.api_gateway_id
  parent_id   = aws_api_gateway_resource.reasoning.id
  path_part   = "chain-of-thought"
}

resource "aws_api_gateway_method" "chain_of_thought_post" {
  rest_api_id   = var.api_gateway_id
  resource_id   = aws_api_gateway_resource.chain_of_thought.id
  http_method   = "POST"
  authorization = "NONE"
}

resource "aws_api_gateway_integration" "chain_of_thought_integration" {
  rest_api_id = var.api_gateway_id
  resource_id = aws_api_gateway_resource.chain_of_thought.id
  http_method = aws_api_gateway_method.chain_of_thought_post.http_method

  integration_http_method = "POST"
  type                   = "AWS_PROXY"
  uri                    = aws_lambda_function.reasoning_llm_handler.invoke_arn
}

# Arbitration endpoint
resource "aws_api_gateway_resource" "arbitration" {
  rest_api_id = var.api_gateway_id
  parent_id   = aws_api_gateway_resource.reasoning.id
  path_part   = "arbitration"
}

resource "aws_api_gateway_method" "arbitration_post" {
  rest_api_id   = var.api_gateway_id
  resource_id   = aws_api_gateway_resource.arbitration.id
  http_method   = "POST"
  authorization = "NONE"
}

resource "aws_api_gateway_integration" "arbitration_integration" {
  rest_api_id = var.api_gateway_id
  resource_id = aws_api_gateway_resource.arbitration.id
  http_method = aws_api_gateway_method.arbitration_post.http_method

  integration_http_method = "POST"
  type                   = "AWS_PROXY"
  uri                    = aws_lambda_function.reasoning_llm_handler.invoke_arn
}

# Feedback endpoint
resource "aws_api_gateway_resource" "feedback" {
  rest_api_id = var.api_gateway_id
  parent_id   = aws_api_gateway_resource.reasoning.id
  path_part   = "feedback"
}

resource "aws_api_gateway_method" "feedback_post" {
  rest_api_id   = var.api_gateway_id
  resource_id   = aws_api_gateway_resource.feedback.id
  http_method   = "POST"
  authorization = "NONE"
}

resource "aws_api_gateway_integration" "feedback_integration" {
  rest_api_id = var.api_gateway_id
  resource_id = aws_api_gateway_resource.feedback.id
  http_method = aws_api_gateway_method.feedback_post.http_method

  integration_http_method = "POST"
  type                   = "AWS_PROXY"
  uri                    = aws_lambda_function.reasoning_llm_handler.invoke_arn
}

# Analytics endpoint
resource "aws_api_gateway_resource" "analytics" {
  rest_api_id = var.api_gateway_id
  parent_id   = aws_api_gateway_resource.reasoning.id
  path_part   = "analytics"
}

resource "aws_api_gateway_method" "analytics_post" {
  rest_api_id   = var.api_gateway_id
  resource_id   = aws_api_gateway_resource.analytics.id
  http_method   = "POST"
  authorization = "NONE"
}

resource "aws_api_gateway_integration" "analytics_integration" {
  rest_api_id = var.api_gateway_id
  resource_id = aws_api_gateway_resource.analytics.id
  http_method = aws_api_gateway_method.analytics_post.http_method

  integration_http_method = "POST"
  type                   = "AWS_PROXY"
  uri                    = aws_lambda_function.reasoning_llm_handler.invoke_arn
}

# Health endpoint
resource "aws_api_gateway_resource" "health" {
  rest_api_id = var.api_gateway_id
  parent_id   = aws_api_gateway_resource.reasoning.id
  path_part   = "health"
}

resource "aws_api_gateway_method" "health_post" {
  rest_api_id   = var.api_gateway_id
  resource_id   = aws_api_gateway_resource.health.id
  http_method   = "POST"
  authorization = "NONE"
}

resource "aws_api_gateway_integration" "health_integration" {
  rest_api_id = var.api_gateway_id
  resource_id = aws_api_gateway_resource.health.id
  http_method = aws_api_gateway_method.health_post.http_method

  integration_http_method = "POST"
  type                   = "AWS_PROXY"
  uri                    = aws_lambda_function.reasoning_llm_handler.invoke_arn
}

# Lambda permissions for API Gateway
resource "aws_lambda_permission" "reasoning_api_gateway" {
  statement_id  = "AllowExecutionFromAPIGateway"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.reasoning_llm_handler.function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${var.api_gateway_execution_arn}/*/*"
}

# CloudWatch Log Group for Lambda
resource "aws_cloudwatch_log_group" "reasoning_lambda_logs" {
  name              = "/aws/lambda/${aws_lambda_function.reasoning_llm_handler.function_name}"
  retention_in_days = 14

  tags = {
    Environment = var.environment
    Project     = "ai-game-generator"
    Component   = "reasoning-llm"
  }
}

# CloudWatch Dashboard for Reasoning System
resource "aws_cloudwatch_dashboard" "reasoning_dashboard" {
  dashboard_name = "ai-game-generator-reasoning-system"

  dashboard_body = jsonencode({
    widgets = [
      {
        type   = "metric"
        x      = 0
        y      = 0
        width  = 12
        height = 6

        properties = {
          metrics = [
            ["AWS/Lambda", "Duration", "FunctionName", aws_lambda_function.reasoning_llm_handler.function_name],
            [".", "Errors", ".", "."],
            [".", "Invocations", ".", "."]
          ]
          view    = "timeSeries"
          stacked = false
          region  = var.aws_region
          title   = "Reasoning Lambda Metrics"
          period  = 300
        }
      },
      {
        type   = "metric"
        x      = 0
        y      = 6
        width  = 12
        height = 6

        properties = {
          metrics = [
            ["AWS/DynamoDB", "ConsumedReadCapacityUnits", "TableName", aws_dynamodb_table.ai_game_generator_decisions.name],
            [".", "ConsumedWriteCapacityUnits", ".", "."],
            [".", "ItemCount", ".", "."]
          ]
          view    = "timeSeries"
          stacked = false
          region  = var.aws_region
          title   = "DynamoDB Decisions Table Metrics"
          period  = 300
        }
      }
    ]
  })
}

# Outputs
output "decisions_table_name" {
  description = "Name of the DynamoDB decisions table"
  value       = aws_dynamodb_table.ai_game_generator_decisions.name
}

output "decisions_table_arn" {
  description = "ARN of the DynamoDB decisions table"
  value       = aws_dynamodb_table.ai_game_generator_decisions.arn
}

output "reasoning_lambda_function_name" {
  description = "Name of the reasoning Lambda function"
  value       = aws_lambda_function.reasoning_llm_handler.function_name
}

output "reasoning_lambda_function_arn" {
  description = "ARN of the reasoning Lambda function"
  value       = aws_lambda_function.reasoning_llm_handler.arn
}

output "reasoning_api_endpoints" {
  description = "API Gateway endpoints for reasoning system"
  value = {
    chain_of_thought = "${var.api_gateway_url}/reasoning/chain-of-thought"
    arbitration      = "${var.api_gateway_url}/reasoning/arbitration"
    feedback         = "${var.api_gateway_url}/reasoning/feedback"
    analytics        = "${var.api_gateway_url}/reasoning/analytics"
    health          = "${var.api_gateway_url}/reasoning/health"
  }
}