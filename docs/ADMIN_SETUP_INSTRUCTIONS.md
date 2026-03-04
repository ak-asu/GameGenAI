# Administrator Setup Instructions

## Problem
The deploying user needs permissions to deploy the AI Game Generator infrastructure but cannot create IAM policies themselves.

## Solution for AWS Administrator

### Option 1: Quick Fix - Attach Existing AWS Managed Policy
The fastest solution is to temporarily attach a managed policy with broader permissions:

```bash
# Attach PowerUserAccess (recommended for development)
aws iam attach-user-policy \
  --user-name YOUR_USERNAME \
  --policy-arn arn:aws:iam::aws:policy/PowerUserAccess

# OR attach AdministratorAccess (if PowerUser doesn't work)
aws iam attach-user-policy \
  --user-name YOUR_USERNAME \
  --policy-arn arn:aws:iam::aws:policy/AdministratorAccess
```

### Option 2: Create Custom Policy (More Secure)
Create the custom policy with minimal required permissions:

```bash
# Create the policy
aws iam create-policy \
  --policy-name AIGameGeneratorDeploymentPolicy \
  --policy-document file://terraform/iam-policy-for-deployment.json \
  --description "Policy for deploying AI Game Generator infrastructure"

# Attach to your user
aws iam attach-user-policy \
  --user-name YOUR_USERNAME \
  --policy-arn arn:aws:iam::YOUR_ACCOUNT_ID:policy/AIGameGeneratorDeploymentPolicy
```

### Option 3: AWS Console Method
1. Login to AWS Console as administrator
2. Go to IAM → Users → `YOUR_USERNAME`
3. Click "Add permissions" → "Attach policies directly"
4. Either:
   - Search for and attach `PowerUserAccess` policy, OR
   - Create new policy using the JSON from `terraform/iam-policy-for-deployment.json`

## Verification
After granting permissions, verify with:

```bash
aws iam list-attached-user-policies --user-name YOUR_USERNAME
```

## Security Notes
- **PowerUserAccess**: Allows most AWS services except IAM management
- **AdministratorAccess**: Full access (use only if PowerUser insufficient)
- **Custom Policy**: Minimal permissions for this specific project

## Cleanup After Deployment
Once deployment is complete, you can remove the broader permissions:

```bash
# Remove PowerUserAccess
aws iam detach-user-policy \
  --user-name YOUR_USERNAME \
  --policy-arn arn:aws:iam::aws:policy/PowerUserAccess

# Keep only the custom policy if desired
```