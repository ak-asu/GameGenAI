# terraform/cost-monitoring.tf
# Cost monitoring and budget alerts configuration

# SNS topic for cost alerts
resource "aws_sns_topic" "cost_alerts" {
  name = "${var.application_name}-cost-alerts"

  tags = merge(var.common_tags, {
    Name = "${var.application_name}-cost-alerts"
  })
}

resource "aws_sns_topic_subscription" "cost_alerts_email" {
  count     = var.cost_alert_email != "" ? 1 : 0
  topic_arn = aws_sns_topic.cost_alerts.arn
  protocol  = "email"
  endpoint  = var.cost_alert_email
}

# Budget for overall AWS costs
resource "aws_budgets_budget" "monthly_budget" {
  name         = "${var.application_name}-monthly-budget"
  budget_type  = "COST"
  limit_amount = var.monthly_budget_amount
  limit_unit   = "USD"
  time_unit    = "MONTHLY"
  time_period_start = "2024-01-01_00:00"

  cost_filters {
    service = [
      "Amazon Bedrock",
      "Amazon SageMaker", 
      "AWS Lambda",
      "Amazon Simple Storage Service",
      "Amazon DynamoDB",
      "Amazon API Gateway"
    ]
  }

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                 = var.cost_alert_threshold_percentage
    threshold_type            = "PERCENTAGE"
    notification_type         = "ACTUAL"
    subscriber_email_addresses = var.cost_alert_email != "" ? [var.cost_alert_email] : []
    subscriber_sns_topic_arns  = [aws_sns_topic.cost_alerts.arn]
  }

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                 = var.cost_forecast_threshold_percentage
    threshold_type            = "PERCENTAGE"
    notification_type          = "FORECASTED"
    subscriber_email_addresses = var.cost_alert_email != "" ? [var.cost_alert_email] : []
    subscriber_sns_topic_arns  = [aws_sns_topic.cost_alerts.arn]
  }

  tags = var.common_tags
}

# Service-specific budgets for better cost control
resource "aws_budgets_budget" "bedrock_budget" {
  name         = "${var.application_name}-bedrock-budget"
  budget_type  = "COST"
  limit_amount = var.bedrock_monthly_budget
  limit_unit   = "USD"
  time_unit    = "MONTHLY"
  time_period_start = "2024-01-01_00:00"

  cost_filters {
    service = ["Amazon Bedrock"]
  }

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                 = 80
    threshold_type            = "PERCENTAGE"
    notification_type         = "ACTUAL"
    subscriber_sns_topic_arns = [aws_sns_topic.cost_alerts.arn]
  }

  tags = var.common_tags
}

resource "aws_budgets_budget" "sagemaker_budget" {
  name         = "${var.application_name}-sagemaker-budget"
  budget_type  = "COST"
  limit_amount = var.sagemaker_monthly_budget
  limit_unit   = "USD"
  time_unit    = "MONTHLY"
  time_period_start = "2024-01-01_00:00"

  cost_filters {
    service = ["Amazon SageMaker"]
  }

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                 = 80
    threshold_type            = "PERCENTAGE"
    notification_type         = "ACTUAL"
    subscriber_sns_topic_arns = [aws_sns_topic.cost_alerts.arn]
  }

  tags = var.common_tags
}

# Lambda function for cost monitoring and optimization
resource "aws_lambda_function" "cost_monitoring" {
  filename         = "cost-monitoring.zip"
  function_name    = "${var.application_name}-cost-monitoring"
  role            = aws_iam_role.cost_monitoring_role.arn
  handler         = "index.handler"
  runtime         = "nodejs20.x"
  timeout         = 300
  memory_size     = 512

  environment {
    variables = {
      AWS_REGION              = var.aws_region
      AWS_ACCOUNT_ID          = var.aws_account_id
      COST_ALERT_TOPIC_ARN    = aws_sns_topic.cost_alerts.arn
      MONTHLY_BUDGET_AMOUNT   = var.monthly_budget_amount
      APPLICATION_NAME        = var.application_name
    }
  }

  tags = merge(var.common_tags, {
    Name = "${var.application_name}-cost-monitoring"
  })
}

# IAM role for cost monitoring Lambda
resource "aws_iam_role" "cost_monitoring_role" {
  name = "${var.application_name}-cost-monitoring-role"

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

  tags = var.common_tags
}

resource "aws_iam_role_policy" "cost_monitoring_policy" {
  name = "${var.application_name}-cost-monitoring-policy"
  role = aws_iam_role.cost_monitoring_role.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "ce:GetCostAndUsage",
          "ce:GetDimensionValues",
          "ce:GetReservationCoverage",
          "ce:GetReservationPurchaseRecommendation",
          "ce:GetReservationUtilization",
          "ce:GetUsageReport"
        ]
        Resource = "*"
      },
      {
        Effect = "Allow"
        Action = [
          "budgets:ViewBudget",
          "budgets:DescribeBudgets"
        ]
        Resource = "*"
      },
      {
        Effect = "Allow"
        Action = [
          "sns:Publish"
        ]
        Resource = aws_sns_topic.cost_alerts.arn
      },
      {
        Effect = "Allow"
        Action = [
          "cloudwatch:PutMetricData"
        ]
        Resource = "*"
      },
      {
        Effect = "Allow"
        Action = [
          "logs:CreateLogGroup",
          "logs:CreateLogStream",
          "logs:PutLogEvents"
        ]
        Resource = "arn:aws:logs:*:*:*"
      }
    ]
  })
}

# EventBridge rule to trigger cost monitoring daily
resource "aws_cloudwatch_event_rule" "cost_monitoring_schedule" {
  name                = "${var.application_name}-cost-monitoring-schedule"
  description         = "Trigger cost monitoring daily"
  schedule_expression = "cron(0 8 * * ? *)"  # Run at 8 AM UTC daily

  tags = var.common_tags
}

resource "aws_cloudwatch_event_target" "cost_monitoring_target" {
  rule      = aws_cloudwatch_event_rule.cost_monitoring_schedule.name
  target_id = "CostMonitoringTarget"
  arn       = aws_lambda_function.cost_monitoring.arn
}

resource "aws_lambda_permission" "allow_eventbridge_cost_monitoring" {
  statement_id  = "AllowExecutionFromEventBridge"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.cost_monitoring.function_name
  principal     = "events.amazonaws.com"
  source_arn    = aws_cloudwatch_event_rule.cost_monitoring_schedule.arn
}

# CloudWatch alarms for cost thresholds
resource "aws_cloudwatch_metric_alarm" "high_daily_cost" {
  alarm_name          = "${var.application_name}-high-daily-cost"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = "1"
  metric_name         = "EstimatedCharges"
  namespace           = "AWS/Billing"
  period              = "86400"  # 24 hours
  statistic           = "Maximum"
  threshold           = var.daily_cost_threshold
  alarm_description   = "This metric monitors daily AWS costs"
  alarm_actions       = [aws_sns_topic.cost_alerts.arn]

  dimensions = {
    Currency = "USD"
  }

  tags = var.common_tags
}

# Cost optimization recommendations Lambda
resource "aws_lambda_function" "cost_optimization" {
  filename         = "cost-optimization.zip"
  function_name    = "${var.application_name}-cost-optimization"
  role            = aws_iam_role.cost_optimization_role.arn
  handler         = "index.handler"
  runtime         = "nodejs20.x"
  timeout         = 600
  memory_size     = 1024

  environment {
    variables = {
      AWS_REGION           = var.aws_region
      APPLICATION_NAME     = var.application_name
      CACHE_TABLE_NAME     = aws_dynamodb_table.cache_table.name
      COST_ALERT_TOPIC_ARN = aws_sns_topic.cost_alerts.arn
    }
  }

  tags = merge(var.common_tags, {
    Name = "${var.application_name}-cost-optimization"
  })
}

# IAM role for cost optimization Lambda
resource "aws_iam_role" "cost_optimization_role" {
  name = "${var.application_name}-cost-optimization-role"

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

  tags = var.common_tags
}

resource "aws_iam_role_policy" "cost_optimization_policy" {
  name = "${var.application_name}-cost-optimization-policy"
  role = aws_iam_role.cost_optimization_role.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "ce:*",
          "budgets:*",
          "pricing:*"
        ]
        Resource = "*"
      },
      {
        Effect = "Allow"
        Action = [
          "lambda:GetFunction",
          "lambda:UpdateFunctionConfiguration",
          "lambda:PutProvisionedConcurrencyConfig",
          "lambda:DeleteProvisionedConcurrencyConfig"
        ]
        Resource = "*"
      },
      {
        Effect = "Allow"
        Action = [
          "sagemaker:DescribeEndpoint",
          "sagemaker:UpdateEndpoint",
          "sagemaker:DescribeEndpointConfig"
        ]
        Resource = "*"
      },
      {
        Effect = "Allow"
        Action = [
          "application-autoscaling:DescribeScalableTargets",
          "application-autoscaling:RegisterScalableTarget",
          "application-autoscaling:DeregisterScalableTarget"
        ]
        Resource = "*"
      },
      {
        Effect = "Allow"
        Action = [
          "dynamodb:DescribeTable",
          "dynamodb:UpdateTable",
          "dynamodb:Query",
          "dynamodb:Scan"
        ]
        Resource = [
          aws_dynamodb_table.cache_table.arn,
          "${aws_dynamodb_table.cache_table.arn}/index/*"
        ]
      },
      {
        Effect = "Allow"
        Action = [
          "sns:Publish"
        ]
        Resource = aws_sns_topic.cost_alerts.arn
      },
      {
        Effect = "Allow"
        Action = [
          "cloudwatch:PutMetricData",
          "cloudwatch:GetMetricStatistics"
        ]
        Resource = "*"
      },
      {
        Effect = "Allow"
        Action = [
          "logs:CreateLogGroup",
          "logs:CreateLogStream",
          "logs:PutLogEvents"
        ]
        Resource = "arn:aws:logs:*:*:*"
      }
    ]
  })
}

# EventBridge rule to trigger cost optimization weekly
resource "aws_cloudwatch_event_rule" "cost_optimization_schedule" {
  name                = "${var.application_name}-cost-optimization-schedule"
  description         = "Trigger cost optimization weekly"
  schedule_expression = "cron(0 9 ? * SUN *)"  # Run at 9 AM UTC every Sunday

  tags = var.common_tags
}

resource "aws_cloudwatch_event_target" "cost_optimization_target" {
  rule      = aws_cloudwatch_event_rule.cost_optimization_schedule.name
  target_id = "CostOptimizationTarget"
  arn       = aws_lambda_function.cost_optimization.arn
}

resource "aws_lambda_permission" "allow_eventbridge_cost_optimization" {
  statement_id  = "AllowExecutionFromEventBridge"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.cost_optimization.function_name
  principal     = "events.amazonaws.com"
  source_arn    = aws_cloudwatch_event_rule.cost_optimization_schedule.arn
}

# Cost dashboard
resource "aws_cloudwatch_dashboard" "cost_dashboard" {
  dashboard_name = "${var.application_name}-cost-monitoring"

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
            ["AWS/Billing", "EstimatedCharges", "Currency", "USD"]
          ]
          view    = "timeSeries"
          stacked = false
          region  = "us-east-1"
          title   = "Estimated Monthly Charges"
          period  = 86400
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
            ["AIGameGenerator/Costs", "MonthlyCost", "Service", "bedrock"],
            [".", ".", ".", "sagemaker"],
            [".", ".", ".", "lambda"],
            [".", ".", ".", "s3"]
          ]
          view    = "timeSeries"
          stacked = true
          region  = var.aws_region
          title   = "Service Costs Breakdown"
          period  = 86400
        }
      }
    ]
  })

  tags = var.common_tags
}

# Additional variables for cost monitoring
variable "cost_alert_email" {
  description = "Email address for cost alerts"
  type        = string
  default     = ""
}

variable "bedrock_monthly_budget" {
  description = "Monthly budget for Bedrock services in USD"
  type        = number
  default     = 200
}

variable "sagemaker_monthly_budget" {
  description = "Monthly budget for SageMaker services in USD"
  type        = number
  default     = 300
}

variable "daily_cost_threshold" {
  description = "Daily cost threshold for alerts in USD"
  type        = number
  default     = 50
}