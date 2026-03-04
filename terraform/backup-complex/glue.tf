# AWS Glue resources for game data processing

# S3 bucket for Glue scripts
resource "aws_s3_bucket" "glue_scripts" {
  bucket = "${var.project_name}-glue-scripts-${random_id.bucket_suffix.hex}"
}

resource "aws_s3_bucket_versioning" "glue_scripts_versioning" {
  bucket = aws_s3_bucket.glue_scripts.id
  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "glue_scripts_encryption" {
  bucket = aws_s3_bucket.glue_scripts.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

# S3 bucket for processed game data
resource "aws_s3_bucket" "processed_game_data" {
  bucket = "${var.project_name}-processed-game-data-${random_id.bucket_suffix.hex}"
}

resource "aws_s3_bucket_versioning" "processed_game_data_versioning" {
  bucket = aws_s3_bucket.processed_game_data.id
  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "processed_game_data_encryption" {
  bucket = aws_s3_bucket.processed_game_data.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

# Upload Glue script to S3
resource "aws_s3_object" "glue_script" {
  bucket = aws_s3_bucket.glue_scripts.id
  key    = "scripts/game-data-processor.py"
  source = "${path.module}/../glue-scripts/game-data-processor.py"
  etag   = filemd5("${path.module}/../glue-scripts/game-data-processor.py")
}

# IAM role for Glue job
resource "aws_iam_role" "glue_job_role" {
  name = "${var.project_name}-glue-job-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Action = "sts:AssumeRole"
        Effect = "Allow"
        Principal = {
          Service = "glue.amazonaws.com"
        }
      }
    ]
  })
}

# IAM policy for Glue job
resource "aws_iam_role_policy" "glue_job_policy" {
  name = "${var.project_name}-glue-job-policy"
  role = aws_iam_role.glue_job_role.id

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
          aws_s3_bucket.glue_scripts.arn,
          "${aws_s3_bucket.glue_scripts.arn}/*",
          aws_s3_bucket.processed_game_data.arn,
          "${aws_s3_bucket.processed_game_data.arn}/*",
          "${aws_s3_bucket.game_storage.arn}/*"
        ]
      },
      {
        Effect = "Allow"
        Action = [
          "glue:*",
          "logs:CreateLogGroup",
          "logs:CreateLogStream",
          "logs:PutLogEvents"
        ]
        Resource = "*"
      }
    ]
  })
}

# Attach AWS managed policy for Glue service role
resource "aws_iam_role_policy_attachment" "glue_service_role" {
  role       = aws_iam_role.glue_job_role.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSGlueServiceRole"
}

# Glue database
resource "aws_glue_catalog_database" "ai_game_generator_db" {
  name        = "ai_game_generator_db"
  description = "Database for AI Game Generator data processing"
}

# Glue job for game data processing
resource "aws_glue_job" "game_data_processor" {
  name         = "game-data-processor"
  role_arn     = aws_iam_role.glue_job_role.arn
  description  = "Process game data for ML training and analytics"
  glue_version = "4.0"

  command {
    script_location = "s3://${aws_s3_bucket.glue_scripts.bucket}/scripts/game-data-processor.py"
    python_version  = "3"
  }

  default_arguments = {
    "--job-language"                     = "python"
    "--job-bookmark-option"              = "job-bookmark-enable"
    "--enable-metrics"                   = "true"
    "--enable-continuous-cloudwatch-log" = "true"
    "--enable-spark-ui"                  = "true"
    "--spark-event-logs-path"            = "s3://${aws_s3_bucket.glue_scripts.bucket}/spark-logs/"
    "--DATABASE_NAME"                    = aws_glue_catalog_database.ai_game_generator_db.name
    "--S3_INPUT_PATH"                    = "s3://${aws_s3_bucket.game_storage.bucket}/raw-game-data/"
    "--S3_OUTPUT_PATH"                   = "s3://${aws_s3_bucket.processed_game_data.bucket}/processed/"
  }

  execution_property {
    max_concurrent_runs = 2
  }

  max_retries = 1
  timeout     = 60

  worker_type       = "G.1X"
  number_of_workers = 2

  tags = {
    Environment = var.environment
    Project     = var.project_name
    Purpose     = "GameDataProcessing"
  }
}

# CloudWatch Event Rule for scheduled Glue job execution
resource "aws_cloudwatch_event_rule" "glue_job_schedule" {
  name                = "${var.project_name}-glue-job-schedule"
  description         = "Schedule for game data processing Glue job"
  schedule_expression = "cron(0 2 * * ? *)"  # Daily at 2 AM UTC
}

# CloudWatch Event Target
resource "aws_cloudwatch_event_target" "glue_job_target" {
  rule      = aws_cloudwatch_event_rule.glue_job_schedule.name
  target_id = "GlueJobTarget"
  arn       = "arn:aws:glue:${data.aws_region.current.name}:${data.aws_caller_identity.current.account_id}:job/${aws_glue_job.game_data_processor.name}"

  role_arn = aws_iam_role.eventbridge_glue_role.arn
}

# IAM role for EventBridge to invoke Glue job
resource "aws_iam_role" "eventbridge_glue_role" {
  name = "${var.project_name}-eventbridge-glue-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Action = "sts:AssumeRole"
        Effect = "Allow"
        Principal = {
          Service = "events.amazonaws.com"
        }
      }
    ]
  })
}

resource "aws_iam_role_policy" "eventbridge_glue_policy" {
  name = "${var.project_name}-eventbridge-glue-policy"
  role = aws_iam_role.eventbridge_glue_role.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "glue:StartJobRun"
        ]
        Resource = aws_glue_job.game_data_processor.arn
      }
    ]
  })
}

# Glue crawler for processed data
resource "aws_glue_crawler" "processed_game_data_crawler" {
  database_name = aws_glue_catalog_database.ai_game_generator_db.name
  name          = "processed-game-data-crawler"
  role          = aws_iam_role.glue_crawler_role.arn
  description   = "Crawler for processed game data"

  s3_target {
    path = "s3://${aws_s3_bucket.processed_game_data.bucket}/processed/"
  }

  schedule = "cron(0 3 * * ? *)"  # Daily at 3 AM UTC, after processing job

  schema_change_policy {
    update_behavior = "UPDATE_IN_DATABASE"
    delete_behavior = "LOG"
  }

  tags = {
    Environment = var.environment
    Project     = var.project_name
  }
}

# IAM role for Glue crawler
resource "aws_iam_role" "glue_crawler_role" {
  name = "${var.project_name}-glue-crawler-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Action = "sts:AssumeRole"
        Effect = "Allow"
        Principal = {
          Service = "glue.amazonaws.com"
        }
      }
    ]
  })
}

resource "aws_iam_role_policy" "glue_crawler_policy" {
  name = "${var.project_name}-glue-crawler-policy"
  role = aws_iam_role.glue_crawler_role.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "s3:GetObject",
          "s3:ListBucket"
        ]
        Resource = [
          aws_s3_bucket.processed_game_data.arn,
          "${aws_s3_bucket.processed_game_data.arn}/*"
        ]
      },
      {
        Effect = "Allow"
        Action = [
          "glue:*",
          "logs:CreateLogGroup",
          "logs:CreateLogStream",
          "logs:PutLogEvents"
        ]
        Resource = "*"
      }
    ]
  })
}

# Attach AWS managed policy for Glue service role to crawler
resource "aws_iam_role_policy_attachment" "glue_crawler_service_role" {
  role       = aws_iam_role.glue_crawler_role.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSGlueServiceRole"
}

# Random ID for unique bucket names
resource "random_id" "bucket_suffix" {
  byte_length = 4
}

# Note: Data sources and outputs are defined in data.tf and outputs.tf respectively