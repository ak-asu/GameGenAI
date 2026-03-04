# AWS AI Agent Integration - Deployment Checklist

Use this checklist to ensure all deployment steps are completed successfully.

## Pre-Deployment Checklist

### Prerequisites
- [ ] Terraform (>= 1.0) installed and accessible via command line
- [ ] AWS CLI (>= 2.0) installed and configured
- [ ] AWS credentials configured with appropriate permissions
- [ ] Lambda functions deployed from previous tasks (1-15)
- [ ] Domain name configured (for production deployments)

### Information Gathering
- [ ] Lambda function ARN collected
- [ ] Lambda function name collected
- [ ] Target AWS region identified
- [ ] Environment type determined (dev/staging/prod)
- [ ] Alert email address configured
- [ ] Domain name ready (for production)

### Permission Verification
- [ ] AWS account has sufficient service quotas
- [ ] IAM user/role has required permissions:
  - [ ] S3 (buckets, objects, policies)
  - [ ] DynamoDB (tables, items)
  - [ ] IAM (roles, policies)
  - [ ] Bedrock (agents, models, knowledge bases)
  - [ ] SageMaker (domains, endpoints, models)
  - [ ] Glue (databases, jobs, crawlers)
  - [ ] API Gateway (APIs, stages, authorizers)
  - [ ] CloudWatch (logs, metrics, alarms)
  - [ ] OpenSearch Serverless
  - [ ] KMS (keys, aliases)

## Deployment Checklist

### Step 1: Initialize Terraform Backend
- [ ] Navigate to terraform directory
- [ ] Run initialization script for target environment
  - [ ] Windows: `.\scripts\init-terraform.ps1 -Environment <env>`
  - [ ] Linux/macOS: `./scripts/init-terraform.sh <env>`
- [ ] Verify S3 state bucket created
- [ ] Verify DynamoDB lock table created
- [ ] Confirm Terraform initialization successful

### Step 2: Configure Variables
- [ ] Copy `terraform.tfvars.example` to `terraform.tfvars`
- [ ] Update all required variables:
  - [ ] `aws_region`
  - [ ] `project_name`
  - [ ] `environment`
  - [ ] `agent_orchestrator_function_arn`
  - [ ] `agent_orchestrator_function_name`
  - [ ] `domain_name`
  - [ ] `alert_email`
- [ ] Review environment-specific variables in `environments/<env>.tfvars`
- [ ] Validate variable file syntax

### Step 3: Plan Infrastructure
- [ ] Run Terraform plan
  - [ ] Windows: `.\scripts\deploy-infrastructure.ps1 -Environment <env> -PlanOnly`
  - [ ] Linux/macOS: `./scripts/deploy-infrastructure.sh <env> --plan-only`
  - [ ] Manual: `terraform plan -var-file=environments/<env>.tfvars`
- [ ] Review planned changes carefully
- [ ] Verify no unexpected resource deletions
- [ ] Confirm resource counts match expectations

### Step 4: Deploy Infrastructure
- [ ] Run Terraform apply
  - [ ] Windows: `.\scripts\deploy-infrastructure.ps1 -Environment <env>`
  - [ ] Linux/macOS: `./scripts/deploy-infrastructure.sh <env>`
  - [ ] Manual: `terraform apply -var-file=environments/<env>.tfvars`
- [ ] Monitor deployment progress
- [ ] Address any errors that occur
- [ ] Verify successful completion

### Step 5: Validate Deployment
- [ ] Run validation script
  - [ ] Windows: `.\scripts\validate-deployment.ps1 -Environment <env>`
  - [ ] Manual validation commands
- [ ] Verify all key resources exist:
  - [ ] Bedrock Agent created and active
  - [ ] Knowledge Base created
  - [ ] SageMaker endpoints deployed
  - [ ] Glue database and job created
  - [ ] API Gateway configured
  - [ ] S3 buckets created with proper policies
  - [ ] CloudWatch dashboards created
- [ ] Check Terraform outputs saved to file

## Post-Deployment Checklist

### Step 6: Upload Initial Data
- [ ] Run post-deployment setup script
  - [ ] Windows: `.\scripts\post-deployment-setup.ps1 -Environment <env>`
- [ ] Upload game templates to Knowledge Base S3 bucket
- [ ] Upload SageMaker model artifacts (if available)
- [ ] Verify file uploads successful

### Step 7: Test Endpoints
- [ ] Test API Gateway health endpoint
- [ ] Test CORS configuration
- [ ] Verify Bedrock Agent status (PREPARED)
- [ ] Test SageMaker endpoints (if models deployed)
- [ ] Check Glue job can be triggered

### Step 8: Configure Monitoring
- [ ] Access CloudWatch dashboards
- [ ] Verify metrics are being collected
- [ ] Test SNS alert notifications
- [ ] Set up additional custom alarms if needed
- [ ] Configure log retention policies

### Step 9: Security Review
- [ ] Verify all S3 buckets have public access blocked
- [ ] Confirm encryption enabled for all data stores
- [ ] Review IAM roles and policies for least privilege
- [ ] Check API Gateway authentication configuration
- [ ] Verify VPC security groups (if applicable)

### Step 10: Documentation
- [ ] Save deployment configuration file
- [ ] Document any custom configurations
- [ ] Update team documentation with new endpoints
- [ ] Create runbook for common operations
- [ ] Document backup and recovery procedures

## Environment-Specific Checklists

### Development Environment
- [ ] Lower resource limits configured
- [ ] Shorter log retention periods set
- [ ] Development-friendly monitoring thresholds
- [ ] Test data uploaded
- [ ] Development team access configured

### Production Environment
- [ ] Production resource limits configured
- [ ] Extended log retention periods set
- [ ] Strict monitoring thresholds configured
- [ ] Production domain name configured
- [ ] SSL certificates configured
- [ ] Backup strategies implemented
- [ ] Disaster recovery plan documented

## Troubleshooting Checklist

### Common Issues
- [ ] State backend issues resolved
- [ ] Lambda function references updated
- [ ] Bedrock model access approved
- [ ] SageMaker capacity available
- [ ] OpenSearch Serverless quotas sufficient
- [ ] IAM permissions verified
- [ ] Network connectivity confirmed

### Validation Commands
- [ ] `terraform validate` passes
- [ ] `terraform plan` shows expected changes
- [ ] AWS CLI commands work with current credentials
- [ ] All required AWS services available in target region

## Rollback Checklist (If Needed)

### Emergency Rollback
- [ ] Identify specific resources causing issues
- [ ] Use `terraform destroy` for complete rollback if necessary
- [ ] Restore from previous known good state
- [ ] Verify rollback successful
- [ ] Document issues for future reference

### Partial Rollback
- [ ] Use `terraform state rm` to remove problematic resources
- [ ] Re-run `terraform apply` to restore to working state
- [ ] Verify system functionality
- [ ] Plan fixes for removed resources

## Sign-off

### Technical Review
- [ ] Infrastructure deployed successfully
- [ ] All tests passing
- [ ] Monitoring configured and working
- [ ] Security review completed
- [ ] Documentation updated

**Deployed by:** _____________________ **Date:** _____________________

**Reviewed by:** _____________________ **Date:** _____________________

### Business Review
- [ ] Functionality meets requirements
- [ ] Performance acceptable
- [ ] Costs within budget
- [ ] Ready for next phase

**Approved by:** _____________________ **Date:** _____________________

## Notes

Use this section to document any issues encountered, workarounds applied, or deviations from the standard process:

```
[Date] [Issue/Note]
_________________________________________________
_________________________________________________
_________________________________________________
```

## Next Steps

After successful deployment:
- [ ] Begin integration testing with frontend application
- [ ] Start monitoring system performance and costs
- [ ] Plan for scaling and optimization
- [ ] Schedule regular maintenance and updates
- [ ] Prepare for production deployment (if this was dev/staging)