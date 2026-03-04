# terraform/auto-scaling.tf
# Auto-scaling configuration for Lambda functions and SageMaker endpoints

# Lambda Auto-scaling Configuration
resource "aws_lambda_provisioned_concurrency_config" "enhanced_agent_orchestrator" {
  function_name                     = aws_lambda_function.enhanced_agent_orchestrator.function_name
  provisioned_concurrency_executions = var.lambda_min_concurrency
  qualifier                         = aws_lambda_alias.enhanced_agent_orchestrator_live.name

  depends_on = [aws_lambda_alias.enhanced_agent_orchestrator_live]
}

resource "aws_lambda_alias" "enhanced_agent_orchestrator_live" {
  name             = "LIVE"
  description      = "Live alias for enhanced agent orchestrator"
  function_name    = aws_lambda_function.enhanced_agent_orchestrator.function_name
  function_version = aws_lambda_function.enhanced_agent_orchestrator.version
}

# Application Auto Scaling Target for Lambda
resource "aws_appautoscaling_target" "lambda_target" {
  max_capacity       = var.lambda_max_concurrency
  min_capacity       = var.lambda_min_concurrency
  resource_id        = "function:${aws_lambda_function.enhanced_agent_orchestrator.function_name}:${aws_lambda_alias.enhanced_agent_orchestrator_live.name}"
  scalable_dimension = "lambda:function:ProvisionedConcurrency"
  service_namespace  = "lambda"

  depends_on = [aws_lambda_provisioned_concurrency_config.enhanced_agent_orchestrator]
}

# Lambda Auto Scaling Policy
resource "aws_appautoscaling_policy" "lambda_scaling_policy" {
  name               = "lambda-scaling-policy"
  policy_type        = "TargetTrackingScaling"
  resource_id        = aws_appautoscaling_target.lambda_target.resource_id
  scalable_dimension = aws_appautoscaling_target.lambda_target.scalable_dimension
  service_namespace  = aws_appautoscaling_target.lambda_target.service_namespace

  target_tracking_scaling_policy_configuration {
    target_value = var.lambda_target_utilization

    predefined_metric_specification {
      predefined_metric_type = "LambdaProvisionedConcurrencyUtilization"
    }

    scale_out_cooldown = var.lambda_scale_out_cooldown
    scale_in_cooldown  = var.lambda_scale_in_cooldown
  }
}

# CloudWatch Alarms for Lambda
resource "aws_cloudwatch_metric_alarm" "lambda_high_utilization" {
  alarm_name          = "${aws_lambda_function.enhanced_agent_orchestrator.function_name}-high-utilization"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = "2"
  metric_name         = "ProvisionedConcurrencyUtilization"
  namespace           = "AWS/Lambda"
  period              = "300"
  statistic           = "Average"
  threshold           = "80"
  alarm_description   = "This metric monitors lambda utilization"
  alarm_actions       = [aws_sns_topic.scaling_alerts.arn]

  dimensions = {
    FunctionName = aws_lambda_function.enhanced_agent_orchestrator.function_name
  }
}

resource "aws_cloudwatch_metric_alarm" "lambda_error_rate" {
  alarm_name          = "${aws_lambda_function.enhanced_agent_orchestrator.function_name}-error-rate"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = "2"
  metric_name         = "Errors"
  namespace           = "AWS/Lambda"
  period              = "300"
  statistic           = "Sum"
  threshold           = "10"
  alarm_description   = "This metric monitors lambda errors"
  alarm_actions       = [aws_sns_topic.scaling_alerts.arn]

  dimensions = {
    FunctionName = aws_lambda_function.enhanced_agent_orchestrator.function_name
  }
}

# SageMaker Auto-scaling Configuration
resource "aws_appautoscaling_target" "sagemaker_target" {
  max_capacity       = var.sagemaker_max_capacity
  min_capacity       = var.sagemaker_min_capacity
  resource_id        = "endpoint/${aws_sagemaker_endpoint.game_quality_endpoint.name}/variant/AllTraffic"
  scalable_dimension = "sagemaker:variant:DesiredInstanceCount"
  service_namespace  = "sagemaker"

  depends_on = [aws_sagemaker_endpoint.game_quality_endpoint]
}

# SageMaker Auto Scaling Policy
resource "aws_appautoscaling_policy" "sagemaker_scaling_policy" {
  name               = "sagemaker-scaling-policy"
  policy_type        = "TargetTrackingScaling"
  resource_id        = aws_appautoscaling_target.sagemaker_target.resource_id
  scalable_dimension = aws_appautoscaling_target.sagemaker_target.scalable_dimension
  service_namespace  = aws_appautoscaling_target.sagemaker_target.service_namespace

  target_tracking_scaling_policy_configuration {
    target_value = var.sagemaker_target_invocations

    predefined_metric_specification {
      predefined_metric_type = "SageMakerVariantInvocationsPerInstance"
    }

    scale_out_cooldown = var.sagemaker_scale_out_cooldown
    scale_in_cooldown  = var.sagemaker_scale_in_cooldown
  }
}

# CloudWatch Alarms for SageMaker
resource "aws_cloudwatch_metric_alarm" "sagemaker_high_invocations" {
  alarm_name          = "${aws_sagemaker_endpoint.game_quality_endpoint.name}-high-invocations"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = "2"
  metric_name         = "Invocations"
  namespace           = "AWS/SageMaker"
  period              = "300"
  statistic           = "Sum"
  threshold           = "5000"
  alarm_description   = "This metric monitors SageMaker invocations"
  alarm_actions       = [aws_sns_topic.scaling_alerts.arn]

  dimensions = {
    EndpointName = aws_sagemaker_endpoint.game_quality_endpoint.name
  }
}

resource "aws_cloudwatch_metric_alarm" "sagemaker_high_latency" {
  alarm_name          = "${aws_sagemaker_endpoint.game_quality_endpoint.name}-high-latency"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = "3"
  metric_name         = "ModelLatency"
  namespace           = "AWS/SageMaker"
  period              = "300"
  statistic           = "Average"
  threshold           = "10000"
  alarm_description   = "This metric monitors SageMaker latency"
  alarm_actions       = [aws_sns_topic.scaling_alerts.arn]

  dimensions = {
    EndpointName = aws_sagemaker_endpoint.game_quality_endpoint.name
  }
}

# SNS Topic for Scaling Alerts
resource "aws_sns_topic" "scaling_alerts" {
  name = "ai-game-generator-scaling-alerts"
}

resource "aws_sns_topic_subscription" "scaling_email_alerts" {
  count     = var.alert_email != "" ? 1 : 0
  topic_arn = aws_sns_topic.scaling_alerts.arn
  protocol  = "email"
  endpoint  = var.alert_email
}

# Cost Monitoring and Budget Alerts
# Monthly budget is defined in cost-monitoring.tf

resource "aws_budgets_budget" "daily_ai_services_budget" {
  name         = "ai-services-daily-budget"
  budget_type  = "COST"
  limit_amount = var.daily_ai_budget_limit
  limit_unit   = "USD"
  time_unit    = "DAILY"
  time_period_start = "2024-01-01_00:00"

  cost_filters {
    service = [
      "Amazon Bedrock",
      "Amazon SageMaker"
    ]
  }

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                 = 80
    threshold_type            = "PERCENTAGE"
    notification_type          = "ACTUAL"
    subscriber_email_addresses = var.alert_email != "" ? [var.alert_email] : []
    subscriber_sns_topic_arns  = [aws_sns_topic.scaling_alerts.arn]
  }

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                 = 100
    threshold_type            = "PERCENTAGE"
    notification_type          = "FORECASTED"
    subscriber_email_addresses = var.alert_email != "" ? [var.alert_email] : []
    subscriber_sns_topic_arns  = [aws_sns_topic.scaling_alerts.arn]
  }
}

# CloudWatch Dashboard for Performance Monitoring
resource "aws_cloudwatch_dashboard" "performance_dashboard" {
  dashboard_name = "ai-game-generator-performance"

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
            ["AWS/Lambda", "Duration", "FunctionName", aws_lambda_function.enhanced_agent_orchestrator.function_name],
            [".", "Errors", ".", "."],
            [".", "Invocations", ".", "."],
            [".", "ProvisionedConcurrencyUtilization", ".", "."]
          ]
          view    = "timeSeries"
          stacked = false
          region  = var.aws_region
          title   = "Lambda Performance Metrics"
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
            ["AWS/SageMaker", "Invocations", "EndpointName", aws_sagemaker_endpoint.game_quality_endpoint.name],
            [".", "ModelLatency", ".", "."],
            [".", "OverheadLatency", ".", "."]
          ]
          view    = "timeSeries"
          stacked = false
          region  = var.aws_region
          title   = "SageMaker Performance Metrics"
          period  = 300
        }
      },
      {
        type   = "metric"
        x      = 0
        y      = 12
        width  = 12
        height = 6

        properties = {
          metrics = [
            ["AIGameGenerator/Costs", "TotalMonthlyCost"],
            [".", "MonthlyCost", "Service", "bedrock"],
            [".", ".", ".", "sagemaker"],
            [".", ".", ".", "lambda"]
          ]
          view    = "timeSeries"
          stacked = false
          region  = var.aws_region
          title   = "Cost Metrics"
          period  = 3600
        }
      }
    ]
  })
}

# Performance Benchmarking Lambda
resource "aws_lambda_function" "performance_benchmark" {
  filename         = "performance-benchmark.zip"
  function_name    = "ai-game-generator-performance-benchmark"
  role            = aws_iam_role.lambda_role.arn
  handler         = "index.handler"
  source_code_hash = data.archive_file.performance_benchmark_zip.output_base64sha256
  runtime         = "nodejs20.x"
  timeout         = 300

  environment {
    variables = {
      AWS_REGION = var.aws_region
    }
  }
}

data "archive_file" "performance_benchmark_zip" {
  type        = "zip"
  output_path = "performance-benchmark.zip"
  source {
    content = templatefile("${path.module}/../lambda/performance-benchmark.js", {
      region = var.aws_region
    })
    filename = "index.js"
  }
}

# EventBridge rule to run performance benchmarks
resource "aws_cloudwatch_event_rule" "performance_benchmark_schedule" {
  name                = "performance-benchmark-schedule"
  description         = "Trigger performance benchmark every hour"
  schedule_expression = "rate(1 hour)"
}

resource "aws_cloudwatch_event_target" "performance_benchmark_target" {
  rule      = aws_cloudwatch_event_rule.performance_benchmark_schedule.name
  target_id = "PerformanceBenchmarkTarget"
  arn       = aws_lambda_function.performance_benchmark.arn
}

resource "aws_lambda_permission" "allow_eventbridge_performance_benchmark" {
  statement_id  = "AllowExecutionFromEventBridge"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.performance_benchmark.function_name
  principal     = "events.amazonaws.com"
  source_arn    = aws_cloudwatch_event_rule.performance_benchmark_schedule.arn
}