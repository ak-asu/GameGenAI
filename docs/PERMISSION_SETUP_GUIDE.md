# AWS Permission Setup Guide

This guide helps you resolve the permission errors you're encountering during Terraform deployment.

## Problem
Your AWS user `ak` doesn't have the necessary permissions to create AWS resources like S3 buckets, DynamoDB tables, and IAM roles.

## Solution Options

### Option 1: Use Shell Script (Recommended)
Run the automated setup script:

```bash
# From the project root directory
chmod +x scripts/setup-deployment-permissions.sh
./scripts/setup-deployment-permissions.sh
```

### Option 2: AWS Console (Manual)

1. **Login to AWS Console** as an administrator
2. **Navigate to IAM** → Users → `ak`
3. **Click "Add permissions"** → "Attach policies directly"
4. **Create a new policy** with the JSON content from `terraform/iam-policy-for-deployment.json`
5. **Attach the policy** to user `ak`

### Option 3: AWS CLI (Manual)

```bash
# Create the policy
aws iam create-policy \
  --policy-name AIGameGeneratorDeploymentPolicy \
  --policy-document file://terraform/iam-policy-for-deployment.json

# Attach to user
aws iam attach-user-policy \
  --user-name ak \
  --policy-arn arn:aws:iam::YOUR_ACCOUNT_ID:policy/AIGameGeneratorDeploymentPolicy
```

## Required Permissions Summary

The policy grants the following permissions for resources prefixed with `ai-game-generator-`:

- **S3**: Create/manage buckets and objects
- **DynamoDB**: Create/manage tables and data
- **IAM**: Create/manage roles and policies for Lambda functions
- **Lambda**: Create/manage Lambda functions
- **Bedrock**: Invoke AI models
- **CloudWatch**: Create/manage logs
- **API Gateway**: Create/manage APIs

## Verification

After applying permissions, verify with:

```bash
# Test basic permissions
aws sts get-caller-identity

# List current user policies
aws iam list-attached-user-policies --user-name ak
```

## Security Notes

- The policy uses resource-level restrictions where possible
- Only grants permissions for resources with `ai-game-generator-` prefix
- Follows principle of least privilege
- Can be removed after deployment if desired

## Next Steps

Once permissions are set up:

1. **Re-run Terraform**:
   ```bash
   cd terraform
   terraform apply -var-file="environments/prod.tfvars" -auto-approve
   ```

2. **Monitor the deployment** for any remaining issues

3. **Verify resources** are created successfully:
   ```bash
   terraform output
   ```

## Troubleshooting

### If you still get permission errors:
- Ensure you're using the correct AWS profile: `aws configure list`
- Check if there are any SCPs (Service Control Policies) restricting actions
- Verify the account has sufficient service limits

### If policy creation fails:
- You might need `iam:CreatePolicy` permission
- Ask your AWS administrator to create the policy
- Use an existing policy with broader permissions temporarily

### Alternative: Use Administrator Access (Not Recommended for Production)
For development/testing only, you can temporarily attach `AdministratorAccess` policy:

```bash
aws iam attach-user-policy \
  --user-name ak \
  --policy-arn arn:aws:iam::aws:policy/AdministratorAccess
```

**Remember to remove this after deployment!**