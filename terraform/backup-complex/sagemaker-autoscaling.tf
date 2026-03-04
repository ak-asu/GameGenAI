# terraform/sagemaker-autoscaling.tf
# Auto-scaling configuration for SageMaker endpoints

# Auto Scaling target for Game Quality endpoint
resource "aws_appautoscaling_target" "game_quality_target" {
  max_capacity       = var.sagemaker_max_capacity
  min_capacity       = var.sagemaker_min_capacity
  resource_id        = "endpoint/${aws_sagemaker_endpoint.game_quality_endpoint.name}/variant/primary"
  scalable_dimension = "sagemaker:variant:DesiredInstanceCount"
  service_namespace  = "sagemaker"
}

# Auto Scaling policy for Game Quality endpoint
resource "aws_appautoscaling_policy" "game_quality_scaling_policy" {
  name               = "game-quality-scaling-policy"
  policy_type        = "TargetTrackingScaling"
  resource_id        = aws_appautoscaling_target.game_quality_target.resource_id
  scalable_dimension = aws_appautoscaling_target.game_quality_target.scalable_dimension
  service_namespace  = aws_appautoscaling_target.game_quality_target.service_namespace

  target_tracking_scaling_policy_configuration {
    target_value = var.sagemaker_target_invocations_per_instance

    predefined_metric_specification {
      predefined_metric_type = "SageMakerVariantInvocationsPerInstance"
    }

    scale_out_cooldown = 300  # 5 minutes
    scale_in_cooldown  = 600  # 10 minutes
  }
}

# Auto Scaling target for Engagement Prediction endpoint
resource "aws_appautoscaling_target" "engagement_target" {
  max_capacity       = var.sagemaker_max_capacity
  min_capacity       = var.sagemaker_min_capacity
  resource_id        = "endpoint/${aws_sagemaker_endpoint.engagement_endpoint.name}/variant/primary"
  scalable_dimension = "sagemaker:variant:DesiredInstanceCount"
  service_namespace  = "sagemaker"
}

# Auto Scaling policy for Engagement Prediction endpoint
resource "aws_appautoscaling_policy" "engagement_scaling_policy" {
  name               = "engagement-scaling-policy"
  policy_type        = "TargetTrackingScaling"
  resource_id        = aws_appautoscaling_target.engagement_target.resource_id
  scalable_dimension = aws_appautoscaling_target.engagement_target.scalable_dimension
  service_namespace  = aws_appautoscaling_target.engagement_target.service_namespace

  target_tracking_scaling_policy_configuration {
    target_value = var.sagemaker_target_invocations_per_instance

    predefined_metric_specification {
      predefined_metric_type = "SageMakerVariantInvocationsPerInstance"
    }

    scale_out_cooldown = 300
    scale_in_cooldown  = 600
  }
}

# Enhanced SageMaker endpoints with cost optimization
resource "aws_sagemaker_endpoint_configuration" "game_quality_config_optimized" {
  name = "game-quality-endpoint-config-optimized"

  production_variants {
    variant_name           = "primary"
    model_name            = aws_sagemaker_model.game_quality_model.name
    initial_instance_count = var.sagemaker_min_capacity
    instance_type         = var.sagemaker_instance_type
    initial_variant_weight = 1

    # Cost optimization with serverless inference (if supported)
    serverless_config {
      max_concurrency   = var.sagemaker_serverless_max_concurrency
      memory_size_in_mb = var.sagemaker_serverless_memory_size
    }
  }

  # Data capture for model monitoring
  data_capture_config {
    enable_capture                = true
    initial_sampling_percentage   = var.data_capture_sampling_percentage
    destination_s3_uri           = "s3://${aws_s3_bucket.model_artifacts.bucket}/data-capture/"
    capture_content_type_header  = "application/json"

    capture_options {
      capture_mode = "Input"
    }
    capture_options {
      capture_mode = "Output"
    }
  }

  tags = {
    Name = "Game Quality Endpoint Config"
    CostOptimized = "true"
  }
}

resource "aws_sagemaker_endpoint_configuration" "engagement_config_optimized" {
  name = "engagement-endpoint-config-optimized"

  production_variants {
    variant_name           = "primary"
    model_name            = aws_sagemaker_model.engagement_model.name
    initial_instance_count = var.sagemaker_min_capacity
    instance_type         = var.sagemaker_instance_type
    initial_variant_weight = 1

    serverless_config {
      max_concurrency   = var.sagemaker_serverless_max_concurrency
      memory_size_in_mb = var.sagemaker_serverless_memory_size
    }
  }

  data_capture_config {
    enable_capture                = true
    initial_sampling_percentage   = var.data_capture_sampling_percentage
    destination_s3_uri           = "s3://${aws_s3_bucket.model_artifacts.bucket}/data-capture/"
    capture_content_type_header  = "application/json"

    capture_options {
      capture_mode = "Input"
    }
    capture_options {
      capture_mode = "Output"
    }
  }

  tags = {
    Name = "Engagement Endpoint Config"
    CostOptimized = "true"
  }
}

# CloudWatch alarms for SageMaker endpoints
resource "aws_cloudwatch_metric_alarm" "sagemaker_invocation_errors" {
  alarm_name          = "sagemaker-invocation-errors-high"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = "2"
  metric_name         = "ModelLatency"
  namespace           = "AWS/SageMaker"
  period              = "300"
  statistic           = "Average"
  threshold           = var.sagemaker_latency_threshold
  alarm_description   = "This metric monitors SageMaker endpoint latency"
  alarm_actions       = [aws_sns_topic.alerts.arn]

  dimensions = {
    EndpointName = aws_sagemaker_endpoint.game_quality_endpoint.name
    VariantName  = "primary"
  }
}

resource "aws_cloudwatch_metric_alarm" "sagemaker_model_latency" {
  alarm_name          = "sagemaker-model-latency-high"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = "2"
  metric_name         = "ModelLatency"
  namespace           = "AWS/SageMaker"
  period              = "300"
  statistic           = "Average"
  threshold           = var.sagemaker_latency_threshold
  alarm_description   = "This metric monitors SageMaker model latency"
  alarm_actions       = [aws_sns_topic.alerts.arn]

  dimensions = {
    EndpointName = aws_sagemaker_endpoint.game_quality_endpoint.name
    VariantName  = "primary"
  }
}

# Cost optimization: Scheduled scaling for predictable workloads
resource "aws_appautoscaling_scheduled_action" "scale_down_nights" {
  name               = "scale-down-nights"
  service_namespace  = "sagemaker"
  resource_id        = aws_appautoscaling_target.game_quality_target.resource_id
  scalable_dimension = aws_appautoscaling_target.game_quality_target.scalable_dimension
  schedule           = "cron(0 22 * * ? *)"  # 10 PM UTC

  scalable_target_action {
    min_capacity = 0  # Scale down to 0 instances at night
    max_capacity = var.sagemaker_max_capacity
  }
}

resource "aws_appautoscaling_scheduled_action" "scale_up_mornings" {
  name               = "scale-up-mornings"
  service_namespace  = "sagemaker"
  resource_id        = aws_appautoscaling_target.game_quality_target.resource_id
  scalable_dimension = aws_appautoscaling_target.game_quality_target.scalable_dimension
  schedule           = "cron(0 8 * * ? *)"   # 8 AM UTC

  scalable_target_action {
    min_capacity = var.sagemaker_min_capacity
    max_capacity = var.sagemaker_max_capacity
  }
}