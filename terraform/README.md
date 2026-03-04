# AWS AI Agent Integration - Terraform Infrastructure

This directory contains Terraform configurations for deploying the AWS AI Agent Integration infrastructure.

## Prerequisites

1. **Terraform** (>= 1.0) - [Install Terraform](https://developer.hashicorp.com/terraform/downloads)
2. **AWS CLI** (>= 2.0) - [Install AWS CLI](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html)
3. **AWS Credentials** configured via `aws configure` or environment variables

## Directory Structure

```
terraform/
├── bootstrap/              # State backend bootstrap configuration
├── environments/           # Environment-specific variable files
├── scripts/               # Deployment automation scripts
├── *.tf                   # Main Terraform configuration files
├── terraform.tfvars.example  # Example variables file
└── README.md              # This file
```

## Quick Start

### 1. Initialize Terraform

**Windows (PowerShell):**
```powershell
.\scripts\init-terraform.ps1 -Environment dev
```

**Linux/macOS:**
```bash
./scripts/init-terraform.sh dev
```

### 2. Configure Environment Variables

Copy and customize the environment variables file:
```bash
cp terraform.tfvars.example terraform.tfvars
# Edit terraform.tfvars with your specific values
```

Or use environment-specific files:
```bash
# Edit environments/dev.tfvars for development
# Edit environments/prod.tfvars for production
```

### 3. Deploy Infrastructure

**Windows (PowerShell):**
```powershell
# Plan only (review changes)
.\scripts\deploy-infrastructure.ps1 -Environment dev -PlanOnly

# Deploy with confirmation
.\scripts\deploy-infrastructure.ps1 -Environment dev

# Deploy without confirmation
.\scripts\deploy-infrastructure.ps1 -Environment dev -AutoApprove
```

**Linux/macOS:**
```bash
# Plan only (review changes)
./scripts/deploy-infrastructure.sh dev --plan-only

# Deploy with confirmation
./scripts/deploy-infrastructure.sh dev

# Deploy without confirmation
./scripts/deploy-infrastructure.sh dev --auto-approve
```

## Manual Deployment Steps

If you prefer manual deployment or the scripts don't work in your environment:

### 1. Bootstrap State Backend

```bash
cd bootstrap
terraform init
terraform plan -var="environment=dev"
terraform apply
cd ..
```

### 2. Initialize Main Configuration

```bash
# Create backend configuration
cat > backend-dev.hcl << EOF
bucket         = "ai-game-generator-terraform-state-dev"
key            = "ai-game-generator/dev/terraform.tfstate"
region         = "us-east-1"
dynamodb_table = "ai-game-generator-terraform-locks-dev"
encrypt        = true
EOF

# Initialize with backend
terraform init -backend-config=backend-dev.hcl
```

### 3. Deploy Infrastructure

```bash
# Validate configuration
terraform validate

# Plan changes
terraform plan -var-file=environments/dev.tfvars

# Apply changes
terraform apply -var-file=environments/dev.tfvars
```

## Environment Management

### Development Environment
- Lower resource limits
- Shorter log retention
- More lenient monitoring thresholds
- Uses `environments/dev.tfvars`

### Production Environment
- Higher resource limits
- Longer log retention
- Strict monitoring thresholds
- Uses `environments/prod.tfvars`

## Important Configuration

### Required Variables

Before deployment, ensure these variables are configured:

1. **AWS Configuration:**
   - `aws_region`: AWS region for deployment
   - `project_name`: Project name for resource naming
   - `environment`: Environment name (dev/staging/prod)

2. **Lambda Functions:**
   - `agent_orchestrator_function_arn`: ARN of the Lambda function
   - `agent_orchestrator_function_name`: Name of the Lambda function

3. **Notification:**
   - `alert_email`: Email for alerts and notifications

### State Management

- **State Bucket**: `ai-game-generator-terraform-state-{environment}`
- **Lock Table**: `ai-game-generator-terraform-locks-{environment}`
- **State Key**: `ai-game-generator/{environment}/terraform.tfstate`

## Deployed Resources

This Terraform configuration deploys:

1. **Amazon Bedrock Agent**
   - AI game generation agent
   - Knowledge base with OpenSearch Serverless
   - IAM roles and policies

2. **Amazon SageMaker**
   - Domain and execution roles
   - Game quality assessment model and endpoint
   - User engagement prediction model and endpoint

3. **AWS Glue**
   - Database for game data
   - ETL job for data processing
   - Crawler for processed data

4. **Enhanced API Gateway**
   - REST API with Cognito authentication
   - Usage plans and API keys
   - CloudWatch integration

5. **Enhanced S3**
   - Intelligent tiering
   - Versioning and encryption
   - Lifecycle policies

6. **Monitoring & Observability**
   - CloudWatch dashboards
   - X-Ray tracing
   - SNS alerts

## Troubleshooting

### Common Issues

1. **State Backend Not Found**
   - Run the bootstrap configuration first
   - Verify AWS credentials have S3 and DynamoDB permissions

2. **Lambda Function Not Found**
   - Deploy Lambda functions before running Terraform
   - Update `agent_orchestrator_function_arn` in variables

3. **Permission Denied**
   - Verify AWS credentials have necessary permissions
   - Check IAM policies for Terraform deployment

4. **Resource Already Exists**
   - Import existing resources: `terraform import <resource> <id>`
   - Or use different resource names

### Validation Commands

```bash
# Check Terraform configuration
terraform validate

# Check formatting
terraform fmt -check

# Security scan (if tfsec is installed)
tfsec .

# Plan without applying
terraform plan -var-file=environments/dev.tfvars
```

## Cleanup

To destroy all resources:

**Windows:**
```powershell
.\scripts\deploy-infrastructure.ps1 -Environment dev -Destroy
```

**Linux/macOS:**
```bash
./scripts/deploy-infrastructure.sh dev --destroy
```

**Manual:**
```bash
terraform destroy -var-file=environments/dev.tfvars
```

## Outputs

After successful deployment, important outputs are saved to:
- `outputs-{environment}.json`: JSON format for automation
- Console output: Human-readable format

Key outputs include:
- Bedrock Agent ID and ARN
- SageMaker endpoint names
- API Gateway URLs
- S3 bucket names
- IAM role ARNs

## Support

For issues or questions:
1. Check the troubleshooting section above
2. Review Terraform logs for detailed error messages
3. Verify AWS service quotas and limits
4. Consult AWS documentation for specific services