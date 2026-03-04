# Enhanced S3 configuration with advanced features
# Task 8: Upgrade S3 integration with advanced features

# KMS Key for S3 encryption
resource "aws_kms_key" "s3_encryption_key" {
  description             = "KMS key for S3 bucket encryption - ${var.project_name}"
  deletion_window_in_days = 7
  enable_key_rotation     = true

  tags = {
    Name        = "${var.project_name}-s3-encryption-key"
    Environment = var.environment
    Purpose     = "S3 Encryption"
  }
}

resource "aws_kms_alias" "s3_encryption_key_alias" {
  name          = "alias/${var.project_name}-s3-encryption"
  target_key_id = aws_kms_key.s3_encryption_key.key_id
}

# Main game storage bucket with advanced features
resource "aws_s3_bucket" "game_storage" {
  bucket = "${var.project_name}-game-storage-${var.environment}-${random_id.bucket_suffix.hex}"

  tags = {
    Name        = "${var.project_name}-game-storage"
    Environment = var.environment
    Purpose     = "Game Storage"
  }
}

# Random ID is defined in glue.tf

# Enable versioning for game code and model artifacts
resource "aws_s3_bucket_versioning" "game_storage_versioning" {
  bucket = aws_s3_bucket.game_storage.id
  versioning_configuration {
    status = "Enabled"
  }
}

# Server-side encryption with KMS
resource "aws_s3_bucket_server_side_encryption_configuration" "game_storage_encryption" {
  bucket = aws_s3_bucket.game_storage.id

  rule {
    apply_server_side_encryption_by_default {
      kms_master_key_id = aws_kms_key.s3_encryption_key.arn
      sse_algorithm     = "aws:kms"
    }
    bucket_key_enabled = true
  }
}

# Block public access
resource "aws_s3_bucket_public_access_block" "game_storage_pab" {
  bucket = aws_s3_bucket.game_storage.id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

# Intelligent tiering configuration
resource "aws_s3_bucket_intelligent_tiering_configuration" "game_storage_tiering" {
  bucket = aws_s3_bucket.game_storage.id
  name   = "EntireBucket"

  filter {
    prefix = ""
  }

  tiering {
    access_tier = "ARCHIVE_ACCESS"
    days        = 90
  }

  tiering {
    access_tier = "DEEP_ARCHIVE_ACCESS"
    days        = 180
  }

  optional_fields = ["BucketKeyStatus", "AccessPointArn"]
}

# Lifecycle policy for cost optimization
resource "aws_s3_bucket_lifecycle_configuration" "game_storage_lifecycle" {
  bucket = aws_s3_bucket.game_storage.id

  rule {
    id     = "game_data_lifecycle"
    status = "Enabled"

    # Transition current versions
    transition {
      days          = 30
      storage_class = "STANDARD_IA"
    }

    transition {
      days          = 90
      storage_class = "GLACIER"
    }

    transition {
      days          = 365
      storage_class = "DEEP_ARCHIVE"
    }

    # Handle non-current versions
    noncurrent_version_transition {
      noncurrent_days = 30
      storage_class   = "STANDARD_IA"
    }

    noncurrent_version_transition {
      noncurrent_days = 90
      storage_class   = "GLACIER"
    }

    noncurrent_version_expiration {
      noncurrent_days = 730 # Keep versions for 2 years
    }

    # Clean up incomplete multipart uploads
    abort_incomplete_multipart_upload {
      days_after_initiation = 7
    }
  }

  rule {
    id     = "session_data_lifecycle"
    status = "Enabled"

    filter {
      prefix = "sessions/"
    }

    # Sessions expire faster
    expiration {
      days = 90
    }

    noncurrent_version_expiration {
      noncurrent_days = 30
    }
  }

  rule {
    id     = "archive_data_lifecycle"
    status = "Enabled"

    filter {
      prefix = "archives/"
    }

    # Archives go to deep storage quickly
    transition {
      days          = 1
      storage_class = "GLACIER"
    }

    transition {
      days          = 30
      storage_class = "DEEP_ARCHIVE"
    }
  }

  rule {
    id     = "backup_data_lifecycle"
    status = "Enabled"

    filter {
      prefix = "backups/"
    }

    # Backups retention policy
    transition {
      days          = 30
      storage_class = "GLACIER"
    }

    expiration {
      days = 2555 # 7 years retention
    }
  }
}

# CloudWatch metrics for monitoring
resource "aws_s3_bucket_metric" "game_storage_metrics" {
  bucket = aws_s3_bucket.game_storage.id
  name   = "EntireBucket"
}

# Notification configuration for monitoring
resource "aws_s3_bucket_notification" "game_storage_notification" {
  bucket = aws_s3_bucket.game_storage.id

  cloudwatch_configuration {
    events = [
      "s3:ObjectCreated:*",
      "s3:ObjectRemoved:*"
    ]
  }
}

# CORS configuration for web access
resource "aws_s3_bucket_cors_configuration" "game_storage_cors" {
  bucket = aws_s3_bucket.game_storage.id

  cors_rule {
    allowed_headers = ["*"]
    allowed_methods = ["GET", "PUT", "POST", "DELETE", "HEAD"]
    allowed_origins = ["*"] # Restrict this in production
    expose_headers  = ["ETag"]
    max_age_seconds = 3000
  }
}

# Separate bucket for model artifacts with enhanced security
resource "aws_s3_bucket" "model_artifacts" {
  bucket = "${var.project_name}-model-artifacts-${var.environment}-${random_id.model_bucket_suffix.hex}"

  tags = {
    Name        = "${var.project_name}-model-artifacts"
    Environment = var.environment
    Purpose     = "Model Artifacts"
    Sensitive   = "true"
  }
}

resource "random_id" "model_bucket_suffix" {
  byte_length = 4
}

# Enhanced security for model artifacts
resource "aws_s3_bucket_versioning" "model_artifacts_versioning" {
  bucket = aws_s3_bucket.model_artifacts.id
  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "model_artifacts_encryption" {
  bucket = aws_s3_bucket.model_artifacts.id

  rule {
    apply_server_side_encryption_by_default {
      kms_master_key_id = aws_kms_key.s3_encryption_key.arn
      sse_algorithm     = "aws:kms"
    }
    bucket_key_enabled = true
  }
}

resource "aws_s3_bucket_public_access_block" "model_artifacts_pab" {
  bucket = aws_s3_bucket.model_artifacts.id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

# Intelligent tiering for model artifacts
resource "aws_s3_bucket_intelligent_tiering_configuration" "model_artifacts_tiering" {
  bucket = aws_s3_bucket.model_artifacts.id
  name   = "ModelArtifacts"

  tiering {
    access_tier = "ARCHIVE_ACCESS"
    days        = 30
  }

  tiering {
    access_tier = "DEEP_ARCHIVE_ACCESS"
    days        = 90
  }
}

# Lifecycle policy for model artifacts
resource "aws_s3_bucket_lifecycle_configuration" "model_artifacts_lifecycle" {
  bucket = aws_s3_bucket.model_artifacts.id

  rule {
    id     = "model_artifacts_lifecycle"
    status = "Enabled"

    # Keep current versions longer for models
    transition {
      days          = 90
      storage_class = "STANDARD_IA"
    }

    transition {
      days          = 180
      storage_class = "GLACIER"
    }

    # Keep more versions for model artifacts
    noncurrent_version_transition {
      noncurrent_days = 90
      storage_class   = "STANDARD_IA"
    }

    noncurrent_version_expiration {
      noncurrent_days = 1095 # Keep versions for 3 years
    }
  }
}

# IAM policy for enhanced S3 access
resource "aws_iam_policy" "s3_enhanced_access" {
  name        = "${var.project_name}-s3-enhanced-access"
  description = "Enhanced S3 access policy with encryption and versioning"

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "s3:GetObject",
          "s3:GetObjectVersion",
          "s3:PutObject",
          "s3:PutObjectAcl",
          "s3:DeleteObject",
          "s3:DeleteObjectVersion",
          "s3:ListBucket",
          "s3:ListBucketVersions",
          "s3:GetBucketLocation",
          "s3:GetBucketVersioning",
          "s3:PutBucketVersioning",
          "s3:GetObjectAttributes",
          "s3:RestoreObject"
        ]
        Resource = [
          aws_s3_bucket.game_storage.arn,
          "${aws_s3_bucket.game_storage.arn}/*",
          aws_s3_bucket.model_artifacts.arn,
          "${aws_s3_bucket.model_artifacts.arn}/*"
        ]
      },
      {
        Effect = "Allow"
        Action = [
          "kms:Decrypt",
          "kms:GenerateDataKey",
          "kms:DescribeKey"
        ]
        Resource = [
          aws_kms_key.s3_encryption_key.arn
        ]
      },
      {
        Effect = "Allow"
        Action = [
          "s3:GetBucketNotification",
          "s3:PutBucketNotification"
        ]
        Resource = [
          aws_s3_bucket.game_storage.arn,
          aws_s3_bucket.model_artifacts.arn
        ]
      }
    ]
  })
}

# Outputs are defined in outputs.tf