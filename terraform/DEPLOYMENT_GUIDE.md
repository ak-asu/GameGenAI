# AWS AI Agent Integration - Deployment Guide

This guide provides step-by-step instructions for deploying the AWS AI Agent Integration infrastructure using Terraform.

## Prerequisites Checklist

- [ ] **Terraform** (>= 1.0) installed
- [ ] **AWS CLI** (>= 2.0) installed and configured
- [ ] **AWS Account** with appropriate permissions
- [ ] **Lambda functions** deployed (from previous tasks)
- [ ] **Domain name** (for production) configured

## Pre-Deployment Steps

### 1. Verify AWS Credentials

```bash
aws sts get-caller-identity
```

Expected output should show your AWS account ID, user ARN, and user ID.

### 2. Check Required Permissions

Your AWS user/role needs permissions for:
- S3 (buckets, objects, policies)
- DynamoDB (tables, items)
- IAM (roles, policies, attachments)
- Bedrock (agents, knowledge bases, models)
- SageMaker (domains, models, endpoints)
- Glue (databases, jobs, crawlers)
- API Gateway (APIs, stages, authorizers)
- CloudWatch (logs, metrics, alarms)
- OpenSearch Serverless
- KMS (keys, aliases)

### 3. Gather Required Information

Before deployment, collect:
- **Lambda Function ARN**: From previous Lambda deployment
- **Lambda Function Name**: From previous Lambda deployment
- **Domain Name**: For production API Gateway
- **Alert Email**: For notifications
- **Environment**: dev, staging, or prod

## Deployment Process

### Step 1: Initialize Terraform Backend

**Windows:**
```powershell
cd terraform
.\scripts\init-terraform.ps1 -Environment dev
```

**Linux/macOS:**
```bash
cd terraform
chmod +x scripts/*.sh
./scripts/init-terraform.sh dev
```

This will:
1. Create S3 bucket for Terraform state
2. Create DynamoDB table for state locking
3. Initialize Terraform with remote backend

### Step 2: Configure Environment Variables

Copy the example variables file:
```bash
cp terraform.tfvars.example terraform.tfvars
```

Edit `terraform.tfvars` with your values:
```hcl
# AWS Configuration
aws_region = "us-east-1"
project_name = "ai-game-generator"
environment = "dev"

# Lambda Configuration (from previous deployment)
agent_orchestrator_function_arn = "arn:aws:lambda:us-east-1:123456789012:function:enhanced-agent-orchestrator"
agent_orchestrator_function_name = "enhanced-agent-orchestrator"

# Domain Configuration
domain_name = "localhost:3000"  # Change for production
alert_email = "your-email@example.com"

# Other configurations...
```

Or use environment-specific files:
```bash
# Edit environments/dev.tfvars for development
# Edit environments/prod.tfvars for production
```

### Step 3: Plan Infrastructure

Review what will be created:

**Windows:**
```powershell
.\scripts\deploy-infrastructure.ps1 -Environment dev -PlanOnly
```

**Linux/macOS:**
```bash
./scripts/deploy-infrastructure.sh dev --plan-only
```

**Manual:**
```bash
terraform plan -var-file=environments/dev.tfvars
```

### Step 4: Deploy Infrastructure

**Windows:**
```powershell
# With confirmation prompt
.\scripts\deploy-infrastructure.ps1 -Environment dev

# Without confirmation (automated)
.\scripts\deploy-infrastructure.ps1 -Environment dev -AutoApprove
```

**Linux/macOS:**
```bash
# With confirmation prompt
./scripts/deploy-infrastructure.sh dev

# Without confirmation (automated)
./scripts/deploy-infrastructure.sh dev --auto-approve
```

**Manual:**
```bash
terraform apply -var-file=environments/dev.tfvars
```

### Step 5: Validate Deployment

**Windows:**
```powershell
.\scripts\validate-deployment.ps1 -Environment dev
```

**Manual validation:**
```bash
# Check Terraform outputs
terraform output

# Verify key resources exist
aws bedrock-agent list-agents
aws sagemaker list-endpoints
aws glue get-databases
aws apigateway get-rest-apis
```

## Post-Deployment Configuration

### 1. Upload Game Templates to Knowledge Base

```bash
# Get the S3 bucket name from outputs
BUCKET_NAME=$(terraform output -raw s3_bucket_name)

# Upload game templates
aws s3 cp docs/game-templates-reference.md s3://$BUCKET_NAME/templates/
aws s3 cp docs/game-development-guidelines.md s3://$BUCKET_NAME/guidelines/
```

### 2. Start Knowledge Base Data Source Sync

```bash
# Get knowledge base ID
KB_ID=$(terraform output -raw knowledge_base_id)

# Start sync job (replace DATA_SOURCE_ID with actual ID)
aws bedrock-agent start-ingestion-job \
    --knowledge-base-id $KB_ID \
    --data-source-id DATA_SOURCE_ID
```

### 3. Upload SageMaker Model Artifacts

```bash
# Get SageMaker bucket name
SAGEMAKER_BUCKET=$(terraform output -raw sagemaker_bucket_name)

# Upload model artifacts (if you have them)
aws s3 cp sagemaker-models/game-quality-model/model.tar.gz s3://$SAGEMAKER_BUCKET/models/
aws s3 cp sagemaker-models/engagement-model/model.tar.gz s3://$SAGEMAKER_BUCKET/models/
```

### 4. Test API Gateway Endpoints

```bash
# Get API Gateway URL
API_URL=$(terraform output -raw api_gateway_dev_url)

# Test health endpoint
curl $API_URL/health

# Test with authentication (if configured)
curl -H "Authorization: Bearer YOUR_TOKEN" $API_URL/generate-game
```

## Environment-Specific Configurations

### Development Environment

- Uses `environments/dev.tfvars`
- Lower resource limits
- Shorter log retention (7-14 days)
- More lenient monitoring thresholds
- Allows broader IP access

### Production Environment

- Uses `environments/prod.tfvars`
- Higher resource limits
- Longer log retention (30-90 days)
- Strict monitoring thresholds
- Restricted IP access
- Enhanced security settings

## Monitoring and Observability

After deployment, monitor your infrastructure:

### CloudWatch Dashboards

Access the created dashboards:
1. Go to CloudWatch Console
2. Navigate to Dashboards
3. Look for `ai-game-generator-*` dashboards

### Key Metrics to Monitor

- **API Gateway**: Request count, latency, error rates
- **Lambda**: Duration, errors, throttles
- **Bedrock**: Model invocations, token usage
- **SageMaker**: Endpoint invocations, model latency
- **S3**: Storage usage, request metrics

### Alerts and Notifications

Alerts are sent to the configured email address for:
- High error rates (4xx, 5xx)
- High latency
- Resource utilization thresholds
- Failed deployments

## Troubleshooting

### Common Issues

#### 1. State Backend Creation Fails

**Error**: "Bucket already exists"
**Solution**: 
```bash
# Use a different bucket name or delete existing bucket
aws s3 rb s3://ai-game-generator-terraform-state-dev --force
```

#### 2. Lambda Function Not Found

**Error**: "Invalid function name"
**Solution**: 
1. Deploy Lambda functions first (tasks 1-15)
2. Update `agent_orchestrator_function_arn` in variables
3. Re-run terraform plan/apply

#### 3. Bedrock Model Access Denied

**Error**: "Access denied to foundation model"
**Solution**:
1. Go to Bedrock Console → Model access
2. Request access to Nova models
3. Wait for approval (can take a few minutes)

#### 4. SageMaker Endpoint Creation Fails

**Error**: "Insufficient capacity"
**Solution**:
1. Try different instance type (ml.t2.medium → ml.t3.medium)
2. Try different region
3. Request service limit increase

#### 5. OpenSearch Serverless Collection Fails

**Error**: "Collection creation failed"
**Solution**:
1. Check service quotas for OpenSearch Serverless
2. Verify IAM permissions
3. Try different collection name

### Debugging Commands

```bash
# Check Terraform state
terraform state list
terraform state show <resource_name>

# Check AWS resources
aws bedrock-agent get-agent --agent-id <agent_id>
aws sagemaker describe-endpoint --endpoint-name <endpoint_name>
aws glue get-database --name <database_name>

# Check logs
aws logs describe-log-groups --log-group-name-prefix "/aws/bedrock"
aws logs describe-log-groups --log-group-name-prefix "/aws/sagemaker"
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

**Note**: This will destroy all resources including data. Make sure to backup any important data first.

## Cost Optimization

### Estimated Monthly Costs (Development)

- **Bedrock Agent**: ~$10-50 (based on usage)
- **Nova Models**: ~$20-100 (based on tokens)
- **SageMaker Endpoints**: ~$50-200 (ml.t2.medium instances)
- **OpenSearch Serverless**: ~$20-80 (based on OCU usage)
- **S3 Storage**: ~$5-20 (based on data volume)
- **API Gateway**: ~$3-10 (based on requests)
- **Other services**: ~$10-30

**Total estimated**: $118-490/month for development

### Cost Optimization Tips

1. **Use smaller instance types** for development
2. **Enable auto-scaling** for SageMaker endpoints
3. **Set up lifecycle policies** for S3 storage
4. **Monitor usage** with AWS Cost Explorer
5. **Use spot instances** where possible
6. **Clean up unused resources** regularly

## Security Best Practices

1. **Enable encryption** for all data at rest and in transit
2. **Use IAM roles** with least privilege principle
3. **Enable CloudTrail** for audit logging
4. **Restrict API access** by IP ranges in production
5. **Rotate credentials** regularly
6. **Monitor for unusual activity** with CloudWatch
7. **Use VPC endpoints** for private communication
8. **Enable MFA** for administrative access

## Support and Maintenance

### Regular Maintenance Tasks

- [ ] Review and update Terraform configurations monthly
- [ ] Monitor costs and optimize resources quarterly
- [ ] Update Lambda functions and dependencies
- [ ] Review and rotate access keys
- [ ] Update security groups and policies
- [ ] Backup important data and configurations

### Getting Help

1. **Check AWS Service Health**: https://status.aws.amazon.com/
2. **Review CloudWatch Logs**: For detailed error messages
3. **AWS Support**: For service-specific issues
4. **Terraform Documentation**: For configuration issues
5. **AWS Documentation**: For service-specific guidance

## Next Steps

After successful deployment:

1. **Test all endpoints** and functionality
2. **Set up monitoring alerts** and dashboards
3. **Configure backup strategies** for critical data
4. **Document custom configurations** and procedures
5. **Train team members** on the new infrastructure
6. **Plan for scaling** and future enhancements