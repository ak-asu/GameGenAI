# Backend configuration for Terraform state
# Update these values with your actual S3 bucket and DynamoDB table
bucket         = "ai-game-generator-terraform-state"
key            = "ai-game-generator/dev/terraform.tfstate"
region         = "us-east-1"
dynamodb_table = "ai-game-generator-terraform-lock"
encrypt        = true