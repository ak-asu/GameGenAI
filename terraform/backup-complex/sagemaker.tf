# SageMaker Infrastructure for AI Game Generator
# This file creates SageMaker domain, models, and endpoints for game quality assessment and user engagement prediction

# SageMaker Execution Role
resource "aws_iam_role" "sagemaker_execution_role" {
  name = "${var.project_name}-sagemaker-execution-role-${var.environment}"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Action = "sts:AssumeRole"
        Effect = "Allow"
        Principal = {
          Service = "sagemaker.amazonaws.com"
        }
      }
    ]
  })

  tags = {
    Project     = var.project_name
    Environment = var.environment
    Service     = "sagemaker"
  }
}

# SageMaker Execution Role Policy
resource "aws_iam_role_policy" "sagemaker_execution_policy" {
  name = "${var.project_name}-sagemaker-execution-policy-${var.environment}"
  role = aws_iam_role.sagemaker_execution_role.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "s3:GetObject",
          "s3:PutObject",
          "s3:DeleteObject",
          "s3:ListBucket"
        ]
        Resource = [
          aws_s3_bucket.sagemaker_bucket.arn,
          "${aws_s3_bucket.sagemaker_bucket.arn}/*"
        ]
      },
      {
        Effect = "Allow"
        Action = [
          "ecr:GetAuthorizationToken",
          "ecr:BatchCheckLayerAvailability",
          "ecr:GetDownloadUrlForLayer",
          "ecr:BatchGetImage"
        ]
        Resource = "*"
      },
      {
        Effect = "Allow"
        Action = [
          "logs:CreateLogGroup",
          "logs:CreateLogStream",
          "logs:PutLogEvents",
          "logs:DescribeLogStreams"
        ]
        Resource = "arn:aws:logs:*:*:*"
      },
      {
        Effect = "Allow"
        Action = [
          "cloudwatch:PutMetricData"
        ]
        Resource = "*"
      }
    ]
  })
}

# Attach AWS managed SageMaker execution policy
resource "aws_iam_role_policy_attachment" "sagemaker_execution_role_policy" {
  role       = aws_iam_role.sagemaker_execution_role.name
  policy_arn = "arn:aws:iam::aws:policy/AmazonSageMakerFullAccess"
}

# S3 Bucket for SageMaker artifacts
resource "aws_s3_bucket" "sagemaker_bucket" {
  bucket = "${var.project_name}-sagemaker-${var.environment}-${random_string.bucket_suffix.result}"

  tags = {
    Project     = var.project_name
    Environment = var.environment
    Service     = "sagemaker"
  }
}

resource "aws_s3_bucket_versioning" "sagemaker_bucket_versioning" {
  bucket = aws_s3_bucket.sagemaker_bucket.id
  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "sagemaker_bucket_encryption" {
  bucket = aws_s3_bucket.sagemaker_bucket.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "random_string" "bucket_suffix" {
  length  = 8
  special = false
  upper   = false
}

# SageMaker Domain
resource "aws_sagemaker_domain" "ai_game_generator_domain" {
  domain_name = "${var.project_name}-domain-${var.environment}"
  auth_mode   = "IAM"
  vpc_id      = aws_vpc.main.id
  subnet_ids  = [aws_subnet.private_a.id, aws_subnet.private_b.id]

  default_user_settings {
    execution_role = aws_iam_role.sagemaker_execution_role.arn
    
    jupyter_server_app_settings {
      default_resource_spec {
        instance_type       = "ml.t3.medium"
        sagemaker_image_arn = "arn:aws:sagemaker:${data.aws_region.current.name}:081325390199:image/datascience-1.0"
      }
    }

    kernel_gateway_app_settings {
      default_resource_spec {
        instance_type       = "ml.t3.medium"
        sagemaker_image_arn = "arn:aws:sagemaker:${data.aws_region.current.name}:081325390199:image/datascience-1.0"
      }
    }
  }

  tags = {
    Project     = var.project_name
    Environment = var.environment
    Service     = "sagemaker"
  }
}

# Game Quality Assessment Model
resource "aws_sagemaker_model" "game_quality_model" {
  name               = "${var.project_name}-game-quality-model-${var.environment}"
  execution_role_arn = aws_iam_role.sagemaker_execution_role.arn

  primary_container {
    # Using HuggingFace PyTorch inference container for custom model
    image = "763104351884.dkr.ecr.${data.aws_region.current.name}.amazonaws.com/huggingface-pytorch-inference:1.13.1-transformers4.26.0-cpu-py39-ubuntu20.04"
    
    # Model artifacts will be uploaded to S3
    model_data_url = "s3://${aws_s3_bucket.sagemaker_bucket.bucket}/models/game-quality-model.tar.gz"
    
    environment = {
      SAGEMAKER_PROGRAM           = "inference.py"
      SAGEMAKER_SUBMIT_DIRECTORY  = "/opt/ml/code"
      SAGEMAKER_CONTAINER_LOG_LEVEL = "20"
      SAGEMAKER_REGION            = data.aws_region.current.name
    }
  }

  tags = {
    Project     = var.project_name
    Environment = var.environment
    Service     = "sagemaker"
    ModelType   = "game-quality"
  }
}

# Game Quality Assessment Endpoint Configuration
resource "aws_sagemaker_endpoint_configuration" "game_quality_config" {
  name = "${var.project_name}-game-quality-config-${var.environment}"

  production_variants {
    variant_name           = "primary"
    model_name            = aws_sagemaker_model.game_quality_model.name
    initial_instance_count = 1
    instance_type         = "ml.t2.medium"
    initial_variant_weight = 1
  }

  tags = {
    Project     = var.project_name
    Environment = var.environment
    Service     = "sagemaker"
    ModelType   = "game-quality"
  }
}

# Game Quality Assessment Endpoint
resource "aws_sagemaker_endpoint" "game_quality_endpoint" {
  name                 = "${var.project_name}-game-quality-endpoint-${var.environment}"
  endpoint_config_name = aws_sagemaker_endpoint_configuration.game_quality_config.name

  tags = {
    Project     = var.project_name
    Environment = var.environment
    Service     = "sagemaker"
    ModelType   = "game-quality"
  }
}

# User Engagement Prediction Model
resource "aws_sagemaker_model" "engagement_model" {
  name               = "${var.project_name}-engagement-model-${var.environment}"
  execution_role_arn = aws_iam_role.sagemaker_execution_role.arn

  primary_container {
    # Using scikit-learn container for engagement prediction
    image = "246618743249.dkr.ecr.${data.aws_region.current.name}.amazonaws.com/sagemaker-scikit-learn:0.23-1-cpu-py3"
    
    # Model artifacts will be uploaded to S3
    model_data_url = "s3://${aws_s3_bucket.sagemaker_bucket.bucket}/models/engagement-model.tar.gz"
    
    environment = {
      SAGEMAKER_PROGRAM           = "inference.py"
      SAGEMAKER_SUBMIT_DIRECTORY  = "/opt/ml/code"
      SAGEMAKER_CONTAINER_LOG_LEVEL = "20"
      SAGEMAKER_REGION            = data.aws_region.current.name
    }
  }

  tags = {
    Project     = var.project_name
    Environment = var.environment
    Service     = "sagemaker"
    ModelType   = "engagement"
  }
}

# User Engagement Endpoint Configuration
resource "aws_sagemaker_endpoint_configuration" "engagement_config" {
  name = "${var.project_name}-engagement-config-${var.environment}"

  production_variants {
    variant_name           = "primary"
    model_name            = aws_sagemaker_model.engagement_model.name
    initial_instance_count = 1
    instance_type         = "ml.t2.medium"
    initial_variant_weight = 1
  }

  tags = {
    Project     = var.project_name
    Environment = var.environment
    Service     = "sagemaker"
    ModelType   = "engagement"
  }
}

# User Engagement Endpoint
resource "aws_sagemaker_endpoint" "engagement_endpoint" {
  name                 = "${var.project_name}-engagement-endpoint-${var.environment}"
  endpoint_config_name = aws_sagemaker_endpoint_configuration.engagement_config.name

  tags = {
    Project     = var.project_name
    Environment = var.environment
    Service     = "sagemaker"
    ModelType   = "engagement"
  }
}

# Note: VPC and subnet resources are defined in rds-postgresql.tf

# CloudWatch Log Group for SageMaker
resource "aws_cloudwatch_log_group" "sagemaker_logs" {
  name              = "/aws/sagemaker/${var.project_name}-${var.environment}"
  retention_in_days = 14

  tags = {
    Project     = var.project_name
    Environment = var.environment
    Service     = "sagemaker"
  }
}

# Note: Variables and outputs are defined in variables.tf and outputs.tf respectively