# Development environment variables
aws_region   = "us-east-1"
project_name = "ai-game-generator"
environment  = "dev"

# Terraform State Management
terraform_state_bucket = "ai-game-generator-terraform-state-dev"
terraform_lock_table   = "ai-game-generator-terraform-locks-dev"

# API Gateway Configuration
domain_name = "localhost:3000"
allowed_ip_ranges = ["0.0.0.0/0"]

# Cognito Configuration
cognito_password_minimum_length    = 8
cognito_token_validity_hours       = 1
cognito_refresh_token_validity_days = 30

# Rate Limiting Configuration (Lower limits for dev)
basic_plan_daily_quota    = 100
basic_plan_rate_limit     = 5
basic_plan_burst_limit    = 10
premium_plan_daily_quota  = 1000
premium_plan_rate_limit   = 50
premium_plan_burst_limit  = 100

# CloudWatch Configuration
dev_log_retention_days  = 7
prod_log_retention_days = 14

# Alarm Thresholds (More lenient for dev)
error_4xx_threshold   = 20
error_5xx_threshold   = 10
latency_threshold_ms  = 60000

# SageMaker Configuration
create_vpc = true

# Development-specific settings
alert_email = "dev-team@example.com"