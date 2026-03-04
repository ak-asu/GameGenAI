# terraform/dynamodb-cache.tf
# DynamoDB table for caching AI model responses

resource "aws_dynamodb_table" "cache_table" {
  name           = "${var.application_name}-cache"
  billing_mode   = "PAY_PER_REQUEST"  # Cost-optimized for variable workloads
  hash_key       = "cacheKey"

  attribute {
    name = "cacheKey"
    type = "S"
  }

  attribute {
    name = "createdAt"
    type = "S"
  }

  # TTL for automatic cleanup of expired cache entries
  ttl {
    attribute_name = "expiresAt"
    enabled        = true
  }

  # Global Secondary Index for querying by creation time
  global_secondary_index {
    name            = "CreatedAtIndex"
    hash_key        = "createdAt"
    projection_type = "ALL"
  }

  # Point-in-time recovery for data protection
  point_in_time_recovery {
    enabled = var.environment == "prod" ? true : false
  }

  # Server-side encryption
  server_side_encryption {
    enabled     = true
    kms_key_id  = aws_kms_key.cache_encryption_key.arn
  }

  # Auto-scaling configuration for on-demand billing
  lifecycle {
    prevent_destroy = true
  }

  tags = merge(var.common_tags, {
    Name = "${var.application_name}-cache"
    Type = "Cache"
  })
}

# KMS key for cache table encryption
resource "aws_kms_key" "cache_encryption_key" {
  description             = "KMS key for cache table encryption"
  deletion_window_in_days = 7

  tags = merge(var.common_tags, {
    Name = "${var.application_name}-cache-key"
  })
}

resource "aws_kms_alias" "cache_encryption_key_alias" {
  name          = "alias/${var.application_name}-cache-key"
  target_key_id = aws_kms_key.cache_encryption_key.key_id
}

# CloudWatch alarms for cache table monitoring
resource "aws_cloudwatch_metric_alarm" "cache_read_throttles" {
  alarm_name          = "${var.application_name}-cache-read-throttles"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = var.alarm_evaluation_periods
  metric_name         = "ReadThrottledEvents"
  namespace           = "AWS/DynamoDB"
  period              = "300"
  statistic           = "Sum"
  threshold           = "0"
  alarm_description   = "This metric monitors DynamoDB read throttles"
  alarm_actions       = [aws_sns_topic.alerts.arn]

  dimensions = {
    TableName = aws_dynamodb_table.cache_table.name
  }

  tags = var.common_tags
}

resource "aws_cloudwatch_metric_alarm" "cache_write_throttles" {
  alarm_name          = "${var.application_name}-cache-write-throttles"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = var.alarm_evaluation_periods
  metric_name         = "WriteThrottledEvents"
  namespace           = "AWS/DynamoDB"
  period              = "300"
  statistic           = "Sum"
  threshold           = "0"
  alarm_description   = "This metric monitors DynamoDB write throttles"
  alarm_actions       = [aws_sns_topic.alerts.arn]

  dimensions = {
    TableName = aws_dynamodb_table.cache_table.name
  }

  tags = var.common_tags
}

resource "aws_cloudwatch_metric_alarm" "cache_consumed_read_capacity" {
  alarm_name          = "${var.application_name}-cache-high-read-capacity"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = var.alarm_evaluation_periods
  metric_name         = "ConsumedReadCapacityUnits"
  namespace           = "AWS/DynamoDB"
  period              = "300"
  statistic           = "Sum"
  threshold           = "1000"  # Adjust based on expected usage
  alarm_description   = "This metric monitors DynamoDB consumed read capacity"
  alarm_actions       = [aws_sns_topic.alerts.arn]

  dimensions = {
    TableName = aws_dynamodb_table.cache_table.name
  }

  tags = var.common_tags
}

# Lambda function for cache cleanup (removes expired entries)
resource "aws_lambda_function" "cache_cleanup" {
  filename         = "cache-cleanup.zip"
  function_name    = "${var.application_name}-cache-cleanup"
  role            = aws_iam_role.cache_cleanup_role.arn
  handler         = "index.handler"
  runtime         = "nodejs20.x"
  timeout         = 300
  memory_size     = 256

  environment {
    variables = {
      CACHE_TABLE_NAME = aws_dynamodb_table.cache_table.name
      AWS_REGION       = var.aws_region
    }
  }

  tags = merge(var.common_tags, {
    Name = "${var.application_name}-cache-cleanup"
  })
}

# IAM role for cache cleanup Lambda
resource "aws_iam_role" "cache_cleanup_role" {
  name = "${var.application_name}-cache-cleanup-role"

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

resource "aws_iam_role_policy" "cache_cleanup_policy" {
  name = "${var.application_name}-cache-cleanup-policy"
  role = aws_iam_role.cache_cleanup_role.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "dynamodb:Query",
          "dynamodb:Scan",
          "dynamodb:DeleteItem",
          "dynamodb:BatchWriteItem"
        ]
        Resource = [
          aws_dynamodb_table.cache_table.arn,
          "${aws_dynamodb_table.cache_table.arn}/index/*"
        ]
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

# EventBridge rule to trigger cache cleanup daily
resource "aws_cloudwatch_event_rule" "cache_cleanup_schedule" {
  name                = "${var.application_name}-cache-cleanup-schedule"
  description         = "Trigger cache cleanup daily"
  schedule_expression = "cron(0 2 * * ? *)"  # Run at 2 AM UTC daily

  tags = var.common_tags
}

resource "aws_cloudwatch_event_target" "cache_cleanup_target" {
  rule      = aws_cloudwatch_event_rule.cache_cleanup_schedule.name
  target_id = "CacheCleanupTarget"
  arn       = aws_lambda_function.cache_cleanup.arn
}

resource "aws_lambda_permission" "allow_eventbridge_cache_cleanup" {
  statement_id  = "AllowExecutionFromEventBridge"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.cache_cleanup.function_name
  principal     = "events.amazonaws.com"
  source_arn    = aws_cloudwatch_event_rule.cache_cleanup_schedule.arn
}

# CloudWatch dashboard for cache monitoring
resource "aws_cloudwatch_dashboard" "cache_dashboard" {
  dashboard_name = "${var.application_name}-cache-performance"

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
            ["AWS/DynamoDB", "ConsumedReadCapacityUnits", "TableName", aws_dynamodb_table.cache_table.name],
            [".", "ConsumedWriteCapacityUnits", ".", "."],
          ]
          view    = "timeSeries"
          stacked = false
          region  = var.aws_region
          title   = "Cache Table Capacity Consumption"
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
            ["AWS/DynamoDB", "SuccessfulRequestLatency", "TableName", aws_dynamodb_table.cache_table.name, "Operation", "GetItem"],
            [".", ".", ".", ".", ".", "PutItem"],
          ]
          view    = "timeSeries"
          stacked = false
          region  = var.aws_region
          title   = "Cache Operation Latency"
          period  = 300
        }
      }
    ]
  })

  tags = var.common_tags
}