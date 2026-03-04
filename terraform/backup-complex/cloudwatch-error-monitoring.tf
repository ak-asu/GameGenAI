# CloudWatch Error Monitoring and Alerting Infrastructure

# SNS Topics for Alerts
resource "aws_sns_topic" "ai_game_generator_alerts" {
  name = "ai-game-generator-alerts"
  
  tags = {
    Environment = var.environment
    Project     = "ai-game-generator"
  }
}

resource "aws_sns_topic" "ai_game_generator_critical" {
  name = "ai-game-generator-critical"
  
  tags = {
    Environment = var.environment
    Project     = "ai-game-generator"
  }
}

resource "aws_sns_topic" "ai_game_generator_service_health" {
  name = "ai-game-generator-service-health"
  
  tags = {
    Environment = var.environment
    Project     = "ai-game-generator"
  }
}

# SNS Topic Subscriptions
resource "aws_sns_topic_subscription" "alerts_email" {
  topic_arn = aws_sns_topic.ai_game_generator_alerts.arn
  protocol  = "email"
  endpoint  = var.alert_email
}

resource "aws_sns_topic_subscription" "critical_email" {
  topic_arn = aws_sns_topic.ai_game_generator_critical.arn
  protocol  = "email"
  endpoint  = var.critical_alert_email
}

# CloudWatch Log Groups
resource "aws_cloudwatch_log_group" "error_recovery_logs" {
  name              = "/aws/lambda/ai-game-generator-error-recovery"
  retention_in_days = 14

  tags = {
    Environment = var.environment
    Project     = "ai-game-generator"
  }
}

resource "aws_cloudwatch_log_group" "agent_orchestrator_logs" {
  name              = "/aws/lambda/ai-game-generator-agent-orchestrator"
  retention_in_days = 14

  tags = {
    Environment = var.environment
    Project     = "ai-game-generator"
  }
}

# CloudWatch Alarms for Error Monitoring
resource "aws_cloudwatch_metric_alarm" "high_error_rate" {
  alarm_name          = "AIGameGenerator-HighErrorRate"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = "2"
  metric_name         = "ErrorRate"
  namespace           = "AIGameGenerator"
  period              = "300"
  statistic           = "Average"
  threshold           = "10"
  alarm_description   = "This metric monitors error rate"
  alarm_actions       = [aws_sns_topic.ai_game_generator_alerts.arn]

  tags = {
    Environment = var.environment
    Project     = "ai-game-generator"
  }
}

resource "aws_cloudwatch_metric_alarm" "critical_errors" {
  alarm_name          = "AIGameGenerator-CriticalErrors"
  comparison_operator = "GreaterThanOrEqualToThreshold"
  evaluation_periods  = "1"
  metric_name         = "CriticalErrors"
  namespace           = "AIGameGenerator"
  period              = "60"
  statistic           = "Sum"
  threshold           = "1"
  alarm_description   = "This metric monitors critical errors"
  alarm_actions       = [aws_sns_topic.ai_game_generator_critical.arn]

  tags = {
    Environment = var.environment
    Project     = "ai-game-generator"
  }
}

resource "aws_cloudwatch_metric_alarm" "low_recovery_rate" {
  alarm_name          = "AIGameGenerator-LowRecoveryRate"
  comparison_operator = "LessThanThreshold"
  evaluation_periods  = "2"
  metric_name         = "RecoverySuccessRate"
  namespace           = "AIGameGenerator"
  period              = "900"
  statistic           = "Average"
  threshold           = "70"
  alarm_description   = "This metric monitors recovery success rate"
  alarm_actions       = [aws_sns_topic.ai_game_generator_alerts.arn]

  tags = {
    Environment = var.environment
    Project     = "ai-game-generator"
  }
}

resource "aws_cloudwatch_metric_alarm" "high_fallback_usage" {
  alarm_name          = "AIGameGenerator-HighFallbackUsage"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = "3"
  metric_name         = "FallbackUsageRate"
  namespace           = "AIGameGenerator"
  period              = "600"
  statistic           = "Average"
  threshold           = "50"
  alarm_description   = "This metric monitors fallback usage rate"
  alarm_actions       = [aws_sns_topic.ai_game_generator_alerts.arn]

  tags = {
    Environment = var.environment
    Project     = "ai-game-generator"
  }
}

# AWS Service Health Alarms
resource "aws_cloudwatch_metric_alarm" "bedrock_service_health" {
  alarm_name          = "AIGameGenerator-BedrockServiceHealth"
  comparison_operator = "LessThanThreshold"
  evaluation_periods  = "2"
  metric_name         = "ServiceAvailability"
  namespace           = "AIGameGenerator"
  period              = "300"
  statistic           = "Average"
  threshold           = "95"
  alarm_description   = "This metric monitors Bedrock service availability"
  alarm_actions       = [aws_sns_topic.ai_game_generator_service_health.arn]

  dimensions = {
    AWSService = "bedrock-agent"
  }

  tags = {
    Environment = var.environment
    Project     = "ai-game-generator"
  }
}

resource "aws_cloudwatch_metric_alarm" "sagemaker_service_health" {
  alarm_name          = "AIGameGenerator-SageMakerServiceHealth"
  comparison_operator = "LessThanThreshold"
  evaluation_periods  = "2"
  metric_name         = "ServiceAvailability"
  namespace           = "AIGameGenerator"
  period              = "300"
  statistic           = "Average"
  threshold           = "95"
  alarm_description   = "This metric monitors SageMaker service availability"
  alarm_actions       = [aws_sns_topic.ai_game_generator_service_health.arn]

  dimensions = {
    AWSService = "sagemaker"
  }

  tags = {
    Environment = var.environment
    Project     = "ai-game-generator"
  }
}

resource "aws_cloudwatch_metric_alarm" "nova_models_response_time" {
  alarm_name          = "AIGameGenerator-NovaModelsResponseTime"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = "3"
  metric_name         = "ServiceResponseTime"
  namespace           = "AIGameGenerator"
  period              = "300"
  statistic           = "Average"
  threshold           = "30000"
  alarm_description   = "This metric monitors Nova models response time"
  alarm_actions       = [aws_sns_topic.ai_game_generator_service_health.arn]

  dimensions = {
    AWSService = "nova-models"
  }

  tags = {
    Environment = var.environment
    Project     = "ai-game-generator"
  }
}

resource "aws_cloudwatch_metric_alarm" "amazon_q_service_health" {
  alarm_name          = "AIGameGenerator-AmazonQServiceHealth"
  comparison_operator = "LessThanThreshold"
  evaluation_periods  = "2"
  metric_name         = "ServiceAvailability"
  namespace           = "AIGameGenerator"
  period              = "300"
  statistic           = "Average"
  threshold           = "95"
  alarm_description   = "This metric monitors Amazon Q service availability"
  alarm_actions       = [aws_sns_topic.ai_game_generator_service_health.arn]

  dimensions = {
    AWSService = "amazon-q"
  }

  tags = {
    Environment = var.environment
    Project     = "ai-game-generator"
  }
}

# Lambda Function Error Alarms
resource "aws_cloudwatch_metric_alarm" "lambda_errors" {
  alarm_name          = "AIGameGenerator-LambdaErrors"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = "2"
  metric_name         = "Errors"
  namespace           = "AWS/Lambda"
  period              = "300"
  statistic           = "Sum"
  threshold           = "5"
  alarm_description   = "This metric monitors Lambda function errors"
  alarm_actions       = [aws_sns_topic.ai_game_generator_alerts.arn]

  dimensions = {
    FunctionName = "ai-game-generator-error-recovery"
  }

  tags = {
    Environment = var.environment
    Project     = "ai-game-generator"
  }
}

resource "aws_cloudwatch_metric_alarm" "lambda_duration" {
  alarm_name          = "AIGameGenerator-LambdaDuration"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = "3"
  metric_name         = "Duration"
  namespace           = "AWS/Lambda"
  period              = "300"
  statistic           = "Average"
  threshold           = "30000"
  alarm_description   = "This metric monitors Lambda function duration"
  alarm_actions       = [aws_sns_topic.ai_game_generator_alerts.arn]

  dimensions = {
    FunctionName = "ai-game-generator-error-recovery"
  }

  tags = {
    Environment = var.environment
    Project     = "ai-game-generator"
  }
}

# CloudWatch Dashboard
resource "aws_cloudwatch_dashboard" "error_monitoring" {
  dashboard_name = "AIGameGenerator-ErrorMonitoring"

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
            ["AIGameGenerator", "TotalErrors"],
            [".", "ErrorRate"],
            [".", "CriticalErrors"]
          ]
          view    = "timeSeries"
          stacked = false
          region  = var.aws_region
          title   = "Error Overview"
          period  = 300
        }
      },
      {
        type   = "metric"
        x      = 12
        y      = 0
        width  = 12
        height = 6

        properties = {
          metrics = [
            ["AIGameGenerator", "RecoverySuccessRate"],
            [".", "FallbackUsageRate"],
            [".", "UserInterventionRate"]
          ]
          view    = "timeSeries"
          stacked = false
          region  = var.aws_region
          title   = "Recovery Metrics"
          period  = 300
        }
      },
      {
        type   = "metric"
        x      = 0
        y      = 6
        width  = 24
        height = 6

        properties = {
          metrics = [
            ["AIGameGenerator", "ServiceAvailability", "AWSService", "bedrock-agent"],
            [".", ".", ".", "nova-models"],
            [".", ".", ".", "sagemaker"],
            [".", ".", ".", "amazon-q"]
          ]
          view    = "timeSeries"
          stacked = false
          region  = var.aws_region
          title   = "AWS Service Health"
          period  = 300
        }
      },
      {
        type   = "metric"
        x      = 0
        y      = 12
        width  = 24
        height = 6

        properties = {
          metrics = [
            ["AIGameGenerator", "ServiceResponseTime", "AWSService", "bedrock-agent"],
            [".", ".", ".", "nova-models"],
            [".", ".", ".", "sagemaker"],
            [".", ".", ".", "amazon-q"]
          ]
          view    = "timeSeries"
          stacked = false
          region  = var.aws_region
          title   = "Service Response Times"
          period  = 300
        }
      }
    ]
  })
}

# Variables are now defined in variables.tf