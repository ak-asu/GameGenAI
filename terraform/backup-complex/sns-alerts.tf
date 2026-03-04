# SNS Topics and Alerts for Critical System Events and Failures

# SNS Topic for Critical Alerts
resource "aws_sns_topic" "ai_agent_critical_alerts" {
  name = "ai-game-generator-critical-alerts"
  
  tags = {
    Environment = var.environment
    Service     = "ai-game-generator"
    AlertType   = "critical"
  }
}

# SNS Topic for Warning Alerts
resource "aws_sns_topic" "ai_agent_warning_alerts" {
  name = "ai-game-generator-warning-alerts"
  
  tags = {
    Environment = var.environment
    Service     = "ai-game-generator"
    AlertType   = "warning"
  }
}

# SNS Topic for Cost Alerts
resource "aws_sns_topic" "ai_agent_cost_alerts" {
  name = "ai-game-generator-cost-alerts"
  
  tags = {
    Environment = var.environment
    Service     = "ai-game-generator"
    AlertType   = "cost"
  }
}

# Critical email subscription is defined in cloudwatch-error-monitoring.tf

# Email Subscription for Cost Alerts
resource "aws_sns_topic_subscription" "cost_email" {
  topic_arn = aws_sns_topic.ai_agent_cost_alerts.arn
  protocol  = "email"
  endpoint  = var.alert_email
}

# Lambda alarms are defined in auto-scaling.tf and cloudwatch-error-monitoring.tf

# CloudWatch Alarms for Bedrock
resource "aws_cloudwatch_metric_alarm" "bedrock_error_rate" {
  alarm_name          = "ai-agent-bedrock-error-rate"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = "2"
  metric_name         = "InvocationErrors"
  namespace           = "AWS/Bedrock"
  period              = "300"
  statistic           = "Sum"
  threshold           = "3"
  alarm_description   = "This metric monitors Bedrock invocation errors"
  alarm_actions       = [aws_sns_topic.ai_agent_critical_alerts.arn]

  dimensions = {
    ModelId = "amazon.nova-pro-v1:0"
  }

  tags = {
    Environment = var.environment
    Service     = "ai-game-generator"
  }
}

resource "aws_cloudwatch_metric_alarm" "bedrock_latency" {
  alarm_name          = "ai-agent-bedrock-latency"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = "3"
  metric_name         = "InvocationLatency"
  namespace           = "AWS/Bedrock"
  period              = "300"
  statistic           = "Average"
  threshold           = "10000"  # 10 seconds
  alarm_description   = "This metric monitors Bedrock invocation latency"
  alarm_actions       = [aws_sns_topic.ai_agent_warning_alerts.arn]

  dimensions = {
    ModelId = "amazon.nova-pro-v1:0"
  }

  tags = {
    Environment = var.environment
    Service     = "ai-game-generator"
  }
}

# CloudWatch Alarms for SageMaker
resource "aws_cloudwatch_metric_alarm" "sagemaker_error_rate" {
  alarm_name          = "ai-agent-sagemaker-error-rate"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = "2"
  metric_name         = "Model4XXError"
  namespace           = "AWS/SageMaker"
  period              = "300"
  statistic           = "Sum"
  threshold           = "3"
  alarm_description   = "This metric monitors SageMaker 4XX errors"
  alarm_actions       = [aws_sns_topic.ai_agent_critical_alerts.arn]

  dimensions = {
    EndpointName = "game-quality-endpoint"
  }

  tags = {
    Environment = var.environment
    Service     = "ai-game-generator"
  }
}

resource "aws_cloudwatch_metric_alarm" "sagemaker_5xx_errors" {
  alarm_name          = "ai-agent-sagemaker-5xx-errors"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = "1"
  metric_name         = "Model5XXError"
  namespace           = "AWS/SageMaker"
  period              = "300"
  statistic           = "Sum"
  threshold           = "1"
  alarm_description   = "This metric monitors SageMaker 5XX errors"
  alarm_actions       = [aws_sns_topic.ai_agent_critical_alerts.arn]

  dimensions = {
    EndpointName = "game-quality-endpoint"
  }

  tags = {
    Environment = var.environment
    Service     = "ai-game-generator"
  }
}

# Custom Metric Alarms
resource "aws_cloudwatch_metric_alarm" "game_quality_score_low" {
  alarm_name          = "ai-agent-game-quality-low"
  comparison_operator = "LessThanThreshold"
  evaluation_periods  = "3"
  metric_name         = "GameQualityScore"
  namespace           = "AIGameGenerator/Agent"
  period              = "300"
  statistic           = "Average"
  threshold           = "0.6"
  alarm_description   = "This metric monitors game quality score"
  alarm_actions       = [aws_sns_topic.ai_agent_warning_alerts.arn]

  dimensions = {
    Environment = var.environment
  }

  tags = {
    Environment = var.environment
    Service     = "ai-game-generator"
  }
}

resource "aws_cloudwatch_metric_alarm" "agent_error_rate" {
  alarm_name          = "ai-agent-custom-error-rate"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = "2"
  metric_name         = "AgentErrors"
  namespace           = "AIGameGenerator/Agent"
  period              = "300"
  statistic           = "Sum"
  threshold           = "5"
  alarm_description   = "This metric monitors custom agent errors"
  alarm_actions       = [aws_sns_topic.ai_agent_critical_alerts.arn]

  dimensions = {
    Environment = var.environment
  }

  tags = {
    Environment = var.environment
    Service     = "ai-game-generator"
  }
}

# Cost Monitoring Alarms
resource "aws_cloudwatch_metric_alarm" "bedrock_cost_alarm" {
  alarm_name          = "ai-agent-bedrock-cost-high"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = "1"
  metric_name         = "EstimatedCharges"
  namespace           = "AWS/Billing"
  period              = "86400"  # 24 hours
  statistic           = "Maximum"
  threshold           = "100"    # $100 per day
  alarm_description   = "This metric monitors Bedrock daily costs"
  alarm_actions       = [aws_sns_topic.ai_agent_cost_alerts.arn]

  dimensions = {
    Currency    = "USD"
    ServiceName = "AmazonBedrock"
  }

  tags = {
    Environment = var.environment
    Service     = "ai-game-generator"
  }
}

resource "aws_cloudwatch_metric_alarm" "sagemaker_cost_alarm" {
  alarm_name          = "ai-agent-sagemaker-cost-high"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = "1"
  metric_name         = "EstimatedCharges"
  namespace           = "AWS/Billing"
  period              = "86400"  # 24 hours
  statistic           = "Maximum"
  threshold           = "50"     # $50 per day
  alarm_description   = "This metric monitors SageMaker daily costs"
  alarm_actions       = [aws_sns_topic.ai_agent_cost_alerts.arn]

  dimensions = {
    Currency    = "USD"
    ServiceName = "AmazonSageMaker"
  }

  tags = {
    Environment = var.environment
    Service     = "ai-game-generator"
  }
}

# API Gateway Alarms
resource "aws_cloudwatch_metric_alarm" "api_gateway_error_rate" {
  alarm_name          = "ai-agent-api-gateway-error-rate"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = "2"
  metric_name         = "4XXError"
  namespace           = "AWS/ApiGateway"
  period              = "300"
  statistic           = "Sum"
  threshold           = "10"
  alarm_description   = "This metric monitors API Gateway 4XX errors"
  alarm_actions       = [aws_sns_topic.ai_agent_warning_alerts.arn]

  dimensions = {
    ApiName = "ai-game-generator-api"
  }

  tags = {
    Environment = var.environment
    Service     = "ai-game-generator"
  }
}

resource "aws_cloudwatch_metric_alarm" "api_gateway_5xx_errors" {
  alarm_name          = "ai-agent-api-gateway-5xx-errors"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = "1"
  metric_name         = "5XXError"
  namespace           = "AWS/ApiGateway"
  period              = "300"
  statistic           = "Sum"
  threshold           = "3"
  alarm_description   = "This metric monitors API Gateway 5XX errors"
  alarm_actions       = [aws_sns_topic.ai_agent_critical_alerts.arn]

  dimensions = {
    ApiName = "ai-game-generator-api"
  }

  tags = {
    Environment = var.environment
    Service     = "ai-game-generator"
  }
}