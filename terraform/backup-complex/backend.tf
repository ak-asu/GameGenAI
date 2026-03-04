# Backend configuration template
# Copy this to backend.hcl and update with your values, then run:
# terraform init -backend-config=backend.hcl

# Example backend.hcl content:
# bucket         = "your-terraform-state-bucket"
# key            = "ai-game-generator/dev/terraform.tfstate"
# region         = "us-east-1"
# dynamodb_table = "your-terraform-lock-table"
# encrypt        = true