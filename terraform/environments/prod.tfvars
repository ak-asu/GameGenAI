# Production environment variables
aws_region   = "us-east-1"
project_name = "ai-game-generator"
environment  = "prod"

# Terraform State Management
terraform_state_bucket = "ai-game-generator-terraform-state-prod"
terraform_lock_table   = "ai-game-generator-terraform-locks-prod"

# API Gateway Configuration
domain_name = "your-production-domain.com"
allowed_ip_ranges = ["0.0.0.0/0"]  # Restrict this in production

# Cognito Configuration
cognito_password_minimum_length    = 12
cognito_token_validity_hours       = 1
cognito_refresh_token_validity_days = 7

# Rate Limiting Configuration (Higher limits for prod)
basic_plan_daily_quota    = 5000
basic_plan_rate_limit     = 20
basic_plan_burst_limit    = 40
premium_plan_daily_quota  = 50000
premium_plan_rate_limit   = 200
premium_plan_burst_limit  = 400

# CloudWatch Configuration
dev_log_retention_days  = 30
prod_log_retention_days = 90

# Alarm Thresholds (Strict for prod)
error_4xx_threshold   = 5
error_5xx_threshold   = 2
latency_threshold_ms  = 15000

# SageMaker Configuration
create_vpc = true

# Production-specific settings
alert_email = "ops-team@example.com"

# Database Configuration
# db_password = "akdbPa5w3d"