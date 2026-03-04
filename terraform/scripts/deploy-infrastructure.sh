#!/bin/bash
# Shell script to deploy infrastructure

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

# Function to show usage
show_usage() {
    echo "Usage: $0 <environment> [options]"
    echo "Environment must be one of: dev, staging, prod"
    echo ""
    echo "Options:"
    echo "  --auto-approve    Skip interactive approval"
    echo "  --destroy         Destroy infrastructure instead of creating"
    echo "  --plan-only       Only show the plan, don't apply"
    echo "  --help           Show this help message"
}

# Parse command line arguments
ENVIRONMENT=""
AUTO_APPROVE=false
DESTROY=false
PLAN_ONLY=false

while [[ $# -gt 0 ]]; do
    case $1 in
        --auto-approve)
            AUTO_APPROVE=true
            shift
            ;;
        --destroy)
            DESTROY=true
            shift
            ;;
        --plan-only)
            PLAN_ONLY=true
            shift
            ;;
        --help)
            show_usage
            exit 0
            ;;
        dev|staging|prod)
            ENVIRONMENT=$1
            shift
            ;;
        *)
            print_error "Unknown option: $1"
            show_usage
            exit 1
            ;;
    esac
done

# Check if environment parameter is provided
if [ -z "$ENVIRONMENT" ]; then
    print_error "Environment parameter is required"
    show_usage
    exit 1
fi

print_info "Deploying infrastructure for environment: $ENVIRONMENT"

# Set working directory to terraform folder
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TERRAFORM_DIR="$(dirname "$SCRIPT_DIR")"
cd "$TERRAFORM_DIR"

# Verify Terraform is initialized
if [ ! -d ".terraform" ]; then
    print_error "Terraform not initialized. Run init-terraform.sh first."
    exit 1
fi

# Check if environment variables file exists
VAR_FILE="environments/$ENVIRONMENT.tfvars"
if [ ! -f "$VAR_FILE" ]; then
    print_error "Environment variables file not found: $VAR_FILE"
    print_warning "Please create the file based on terraform.tfvars.example"
    exit 1
fi

# Validate Terraform configuration
print_warning "Validating Terraform configuration..."
terraform validate

if [ "$DESTROY" = true ]; then
    # Destroy infrastructure
    print_error "Destroying infrastructure for $ENVIRONMENT..."
    print_error "WARNING: This will destroy all resources!"
    
    if [ "$AUTO_APPROVE" = false ]; then
        read -p "Are you sure you want to destroy all resources? (yes/no): " confirmation
        if [ "$confirmation" != "yes" ]; then
            print_warning "Destruction cancelled"
            exit 0
        fi
    fi
    
    if [ "$AUTO_APPROVE" = true ]; then
        terraform destroy -var-file="$VAR_FILE" -auto-approve
    else
        terraform destroy -var-file="$VAR_FILE"
    fi
else
    # Plan infrastructure changes
    print_warning "Planning infrastructure changes..."
    terraform plan -var-file="$VAR_FILE" -out="$ENVIRONMENT.tfplan"
    
    if [ "$PLAN_ONLY" = true ]; then
        print_success "Plan completed. Review the changes above."
        exit 0
    fi
    
    # Apply infrastructure changes
    if [ "$AUTO_APPROVE" = false ]; then
        print_warning "Review the plan above and confirm to proceed..."
        read -p "Apply these changes? (yes/no): " confirmation
        if [ "$confirmation" != "yes" ]; then
            print_warning "Deployment cancelled"
            exit 0
        fi
    fi
    
    print_warning "Applying infrastructure changes..."
    terraform apply "$ENVIRONMENT.tfplan"
    
    print_success "Infrastructure deployed successfully!"
    
    # Show important outputs
    print_info "Important outputs:"
    terraform output
    
    # Save outputs to file
    terraform output -json > "outputs-$ENVIRONMENT.json"
    print_success "Outputs saved to outputs-$ENVIRONMENT.json"
fi

print_success "Deployment completed for $ENVIRONMENT environment"