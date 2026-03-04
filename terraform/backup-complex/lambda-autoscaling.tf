# terraform/lambda-autoscaling.tf
# Auto-scaling configuration for Lambda functions

# Provisioned concurrency for enhanced agent orchestrator
resource "aws_lambda_provisioned_concurrency_config" "agent_orchestrator_concurrency" {
  function_name                     = aws_lambda_function.enhanced_agent_orchestrator.function_name
  provisioned_concurrent_executions = var.lambda_provisioned_concurrency
  qualifier                         = aws_lambda_function.enhanced_agent_orchestrator.version

  lifecycle {
    ignore_changes = [provisioned_concurrent_executions]
  }
}

# Note: Auto scaling target and policy are defined in auto-scaling.tf

# CloudWatch alarms for Lambda performance monitoring
resource "aws_cloudwatch_metric_alarm" "lambda_duration_alarm" {
  alarm_name          = "lambda-duration-high"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = "2"
  metric_name         = "Duration"
  namespace           = "AWS/Lambda"
  period              = "60"
  statistic           = "Average"
  threshold           = var.lambda_duration_threshold
  alarm_description   = "This metric monitors lambda duration"
  alarm_actions       = [aws_sns_topic.alerts.arn]

  dimensions = {
    FunctionName = aws_lambda_function.enhanced_agent_orchestrator.function_name
  }
}

resource "aws_cloudwatch_metric_alarm" "lambda_error_rate_alarm" {
  alarm_name          = "lambda-error-rate-high"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = "2"
  metric_name         = "Errors"
  namespace           = "AWS/Lambda"
  period              = "60"
  statistic           = "Sum"
  threshold           = var.lambda_error_threshold
  alarm_description   = "This metric monitors lambda error rate"
  alarm_actions       = [aws_sns_topic.alerts.arn]

  dimensions = {
    FunctionName = aws_lambda_function.enhanced_agent_orchestrator.function_name
  }
}

resource "aws_cloudwatch_metric_alarm" "lambda_throttle_alarm" {
  alarm_name          = "lambda-throttles-high"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = "1"
  metric_name         = "Throttles"
  namespace           = "AWS/Lambda"
  period              = "60"
  statistic           = "Sum"
  threshold           = "0"
  alarm_description   = "This metric monitors lambda throttles"
  alarm_actions       = [aws_sns_topic.alerts.arn]

  dimensions = {
    FunctionName = aws_lambda_function.enhanced_agent_orchestrator.function_name
  }
}

# Enhanced Lambda function with optimized configuration
resource "aws_lambda_function" "enhanced_agent_orchestrator" {
  filename         = "enhanced-agent-orchestrator.zip"
  function_name    = "enhanced-agent-orchestrator"
  role            = aws_iam_role.lambda_role.arn
  handler         = "index.handler"
  runtime         = "nodejs20.x"
  timeout         = var.lambda_timeout
  memory_size     = var.lambda_memory_size

  # Performance optimizations
  reserved_concurrent_executions = var.lambda_reserved_concurrency
  
  environment {
    variables = {
      AWS_REGION                    = var.aws_region
      BEDROCK_AGENT_ID             = aws_bedrock_agent.game_generator_agent.agent_id
      BEDROCK_AGENT_ALIAS_ID       = aws_bedrock_agent_alias.game_generator_agent_alias.agent_alias_id
      SAGEMAKER_GAME_QUALITY_ENDPOINT = aws_sagemaker_endpoint.game_quality_endpoint.name
      SAGEMAKER_ENGAGEMENT_ENDPOINT   = aws_sagemaker_endpoint.engagement_endpoint.name
      AMAZON_Q_APPLICATION_ID         = var.amazon_q_application_id
      CACHE_TABLE_NAME                = aws_dynamodb_table.cache_table.name
      COST_MONITORING_ENABLED         = "true"
      PERFORMANCE_MONITORING_ENABLED  = "true"
    }
  }

  # Dead letter queue for failed invocations
  dead_letter_config {
    target_arn = aws_sqs_queue.lambda_dlq.arn
  }

  # VPC configuration for secure access to resources
  vpc_config {
    subnet_ids         = var.private_subnet_ids
    security_group_ids = [aws_security_group.lambda_sg.id]
  }

  depends_on = [
    aws_iam_role_policy_attachment.lambda_policy,
    aws_cloudwatch_log_group.lambda_logs,
  ]
}

# Dead Letter Queue for failed Lambda invocations
resource "aws_sqs_queue" "lambda_dlq" {
  name                      = "lambda-dlq"
  message_retention_seconds = 1209600 # 14 days
  
  tags = {
    Name = "Lambda Dead Letter Queue"
  }
}

# CloudWatch Log Group for Lambda
resource "aws_cloudwatch_log_group" "lambda_logs" {
  name              = "/aws/lambda/enhanced-agent-orchestrator"
  retention_in_days = var.log_retention_days
}

# Security group for Lambda
resource "aws_security_group" "lambda_sg" {
  name_prefix = "lambda-sg"
  vpc_id      = var.vpc_id

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }

  tags = {
    Name = "Lambda Security Group"
  }
}