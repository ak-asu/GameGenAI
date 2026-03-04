# CloudWatch Dashboard for AWS AI Agent Integration
resource "aws_cloudwatch_dashboard" "ai_agent_dashboard" {
  dashboard_name = "AI-Game-Generator-Agent-Dashboard"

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
            ["AWS/Lambda", "Duration", "FunctionName", "enhanced-agent-orchestrator"],
            [".", "Errors", ".", "."],
            [".", "Invocations", ".", "."],
            ["AWS/Lambda", "Duration", "FunctionName", "bedrock-agent-integration"],
            [".", "Errors", ".", "."],
            [".", "Invocations", ".", "."],
            ["AWS/Lambda", "Duration", "FunctionName", "amazon-q-integration"],
            [".", "Errors", ".", "."],
            [".", "Invocations", ".", "."]
          ]
          view    = "timeSeries"
          stacked = false
          region  = var.aws_region
          title   = "Lambda Function Performance"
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
            ["AWS/Bedrock", "InvocationLatency", "ModelId", "amazon.nova-pro-v1:0"],
            [".", "InvocationErrors", ".", "."],
            [".", "InvocationCount", ".", "."],
            ["AWS/Bedrock", "InvocationLatency", "ModelId", "amazon.nova-lite-v1:0"],
            [".", "InvocationErrors", ".", "."],
            [".", "InvocationCount", ".", "."]
          ]
          view    = "timeSeries"
          stacked = false
          region  = var.aws_region
          title   = "Bedrock Model Performance"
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
            ["AWS/SageMaker", "ModelLatency", "EndpointName", "game-quality-endpoint"],
            [".", "ModelInvocations", ".", "."],
            [".", "Model4XXError", ".", "."],
            [".", "Model5XXError", ".", "."],
            ["AWS/SageMaker", "ModelLatency", "EndpointName", "engagement-prediction-endpoint"],
            [".", "ModelInvocations", ".", "."],
            [".", "Model4XXError", ".", "."],
            [".", "Model5XXError", ".", "."]
          ]
          view    = "timeSeries"
          stacked = false
          region  = var.aws_region
          title   = "SageMaker Endpoint Performance"
          period  = 300
        }
      },
      {
        type   = "metric"
        x      = 0
        y      = 18
        width  = 12
        height = 6

        properties = {
          metrics = [
            ["AWS/Glue", "glue.driver.aggregate.numCompletedTasks", "JobName", "game-data-processor"],
            [".", "glue.driver.aggregate.numFailedTasks", ".", "."],
            [".", "glue.ALL.system.filesystem.file_system.hdfs.capacity", ".", "."]
          ]
          view    = "timeSeries"
          stacked = false
          region  = var.aws_region
          title   = "AWS Glue Job Performance"
          period  = 300
        }
      },
      {
        type   = "log"
        x      = 12
        y      = 0
        width  = 12
        height = 12

        properties = {
          query   = "SOURCE '/aws/lambda/enhanced-agent-orchestrator' | fields @timestamp, @message | filter @message like /ERROR/ | sort @timestamp desc | limit 20"
          region  = var.aws_region
          title   = "Recent Lambda Errors"
          view    = "table"
        }
      },
      {
        type   = "metric"
        x      = 12
        y      = 12
        width  = 6
        height = 6

        properties = {
          metrics = [
            ["CWAgent", "GameQualityScore", "Environment", "production"],
            [".", "GameGenerationTime", ".", "."],
            [".", "UserEngagementScore", ".", "."]
          ]
          view    = "timeSeries"
          stacked = false
          region  = var.aws_region
          title   = "Custom Agent Metrics"
          period  = 300
        }
      },
      {
        type   = "metric"
        x      = 18
        y      = 12
        width  = 6
        height = 6

        properties = {
          metrics = [
            ["AWS/Billing", "EstimatedCharges", "Currency", "USD", "ServiceName", "AmazonBedrock"],
            [".", ".", ".", ".", ".", "AmazonSageMaker"],
            [".", ".", ".", ".", ".", "AWSLambda"],
            [".", ".", ".", ".", ".", "AmazonS3"]
          ]
          view    = "timeSeries"
          stacked = false
          region  = var.aws_region
          title   = "Service Costs"
          period  = 86400
        }
      }
    ]
  })
}

# Custom CloudWatch Log Groups for dashboard-specific functions
resource "aws_cloudwatch_log_group" "bedrock_agent_logs" {
  name              = "/aws/lambda/bedrock-agent-integration"
  retention_in_days = 14
}

resource "aws_cloudwatch_log_group" "amazon_q_logs" {
  name              = "/aws/lambda/amazon-q-integration"
  retention_in_days = 14
}

# Note: agent_orchestrator_logs and error_recovery_logs are defined in cloudwatch-error-monitoring.tf