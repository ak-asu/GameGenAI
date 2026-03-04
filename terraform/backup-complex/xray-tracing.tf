# X-Ray Tracing Configuration for Distributed Agent Workflow Monitoring

# X-Ray Service Map
resource "aws_xray_sampling_rule" "ai_agent_sampling" {
  rule_name      = "ai-agent-sampling-rule"
  priority       = 9000
  version        = 1
  reservoir_size = 1
  fixed_rate     = 0.1
  url_path       = "*"
  host           = "*"
  http_method    = "*"
  service_name   = "ai-game-generator"
  service_type   = "*"
  resource_arn   = "*"
}

# Lambda Function X-Ray Configuration
resource "aws_lambda_function" "enhanced_agent_orchestrator_xray" {
  function_name = "enhanced-agent-orchestrator"
  
  tracing_config {
    mode = "Active"
  }
  
  environment {
    variables = {
      _X_AMZN_TRACE_ID = "Root=1-5e1b4151-5ac6c58b1b5c6b5c6b5c6b5c"
      AWS_XRAY_TRACING_NAME = "ai-game-generator-agent"
      AWS_XRAY_CONTEXT_MISSING = "LOG_ERROR"
    }
  }
}

resource "aws_lambda_function" "bedrock_agent_integration_xray" {
  function_name = "bedrock-agent-integration"
  
  tracing_config {
    mode = "Active"
  }
  
  environment {
    variables = {
      AWS_XRAY_TRACING_NAME = "bedrock-agent-service"
      AWS_XRAY_CONTEXT_MISSING = "LOG_ERROR"
    }
  }
}

resource "aws_lambda_function" "amazon_q_integration_xray" {
  function_name = "amazon-q-integration"
  
  tracing_config {
    mode = "Active"
  }
  
  environment {
    variables = {
      AWS_XRAY_TRACING_NAME = "amazon-q-service"
      AWS_XRAY_CONTEXT_MISSING = "LOG_ERROR"
    }
  }
}

# API Gateway X-Ray Tracing
resource "aws_api_gateway_stage" "ai_agent_stage_xray" {
  deployment_id = aws_api_gateway_deployment.ai_agent_deployment.id
  rest_api_id   = aws_api_gateway_rest_api.ai_agent_api.id
  stage_name    = "prod"

  xray_tracing_enabled = true
  
  access_log_settings {
    destination_arn = aws_cloudwatch_log_group.api_gateway_logs.arn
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
      xrayTraceId    = "$context.xrayTraceId"
    })
  }
}

resource "aws_cloudwatch_log_group" "api_gateway_logs" {
  name              = "/aws/apigateway/ai-game-generator"
  retention_in_days = 14
}