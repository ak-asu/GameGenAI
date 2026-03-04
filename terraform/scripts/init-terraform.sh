#!/bin/bash
# Shell script to initialize Terraform for Linux/macOS

set -e

# Function to print colored output
print_info() {
    echo -e "\033[1;34m$1\033[0m"
}

print_success() {
    echo -e "\033[1;32m$1\033[0m"
}

print_warning() {
    echo -e "\033[1;33m$1\033[0m"
}

print_error() {
    echo -e "\033[1;31m$1\033[0m"
}

# Check if environment parameter is provided
if [ $# -eq 0 ]; then
    print_error "Usage: $0 <environment>"
    print_error "Environment must be one of: dev, staging, prod"
    exit 1
fi

ENVIRONMENT=$1

# Validate environment
if [[ ! "$ENVIRONMENT" =~ ^(dev|staging|prod)$ ]]; then
    print_error "Invalid environment: $ENVIRONMENT"
    print_error "Environment must be one of: dev, staging, prod"
    exit 1
fi

print_info "Initializing Terraform for environment: $ENVIRONMENT"

# Set working directory to terraform folder
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TERRAFORM_DIR="$(dirname "$SCRIPT_DIR")"
cd "$TERRAFORM_DIR"

# Check if Terraform is installed
if ! command -v terraform &> /dev/null; then
    print_error "Terraform is not installed or not in PATH"
    exit 1
fi

# Check if AWS CLI is installed and configured
if ! command -v aws &> /dev/null; then
    print_error "AWS CLI is not installed or not in PATH"
    exit 1
fi

# Verify AWS credentials
print_warning "Verifying AWS credentials..."
if aws sts get-caller-identity &> /dev/null; then
    print_success "AWS credentials verified"
else
    print_error "AWS credentials not configured or invalid"
    exit 1
fi

# Bootstrap state backend if it doesn't exist
print_warning "Checking if state backend exists..."
STATE_BUCKET="ai-game-generator-terraform-state-$ENVIRONMENT"
if ! aws s3api head-bucket --bucket "$STATE_BUCKET" &> /dev/null; then
    print_warning "State backend doesn't exist. Creating..."
    
    # Apply bootstrap configuration
    cd bootstrap
    terraform init
    terraform plan -var="environment=$ENVIRONMENT" -out="bootstrap.tfplan"
    terraform apply "bootstrap.tfplan"
    
    cd ..
    print_success "State backend created successfully"
fi

# Initialize main Terraform configuration
print_warning "Initializing main Terraform configuration..."

# Create backend configuration file
cat > "backend-$ENVIRONMENT.hcl" << EOF
bucket         = "ai-game-generator-terraform-state-$ENVIRONMENT"
key            = "ai-game-generator/$ENVIRONMENT/terraform.tfstate"
region         = "us-east-1"
dynamodb_table = "ai-game-generator-terraform-locks-$ENVIRONMENT"
encrypt        = true
EOF

# Initialize with backend configuration
terraform init -backend-config="backend-$ENVIRONMENT.hcl" -reconfigure

print_success "Terraform initialized successfully for $ENVIRONMENT environment"

print_info "Next steps:"
echo "1. Review and customize environments/$ENVIRONMENT.tfvars"
echo "2. Run: terraform plan -var-file=\"environments/$ENVIRONMENT.tfvars\""
echo "3. Run: terraform apply -var-file=\"environments/$ENVIRONMENT.tfvars\""