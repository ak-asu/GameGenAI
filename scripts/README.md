# Scripts Directory

This directory contains essential deployment and management scripts for the AI Game Generator.

## Main Scripts

### `deploy.js` ⭐
**Primary deployment script** - Use this for all deployments
```bash
node deploy.js                    # Full deployment
node deploy.js --infrastructure-only
node deploy.js --backend-only
node deploy.js --frontend-only
```

### `validate.js` ⭐
**Primary validation script** - Use this to validate deployments
```bash
node validate.js
```

## Specialized Scripts

### `setup-aws-services.js` ⭐
**Comprehensive AWS services setup** - Consolidates all AWS service configurations
```bash
node setup-aws-services.js                    # Full AWS services setup
node setup-aws-services.js --permissions-only # IAM permissions only
node setup-aws-services.js --glue-only       # AWS Glue only
node setup-aws-services.js --sagemaker-only  # SageMaker endpoints only
node setup-aws-services.js --monitoring-only # CloudWatch monitoring only
```

### Legacy Scripts (Still Available)
- `deploy-sagemaker-models.sh` - Deploy SageMaker models (manual process)
- `test-glue-pipeline.sh` - Test Glue data pipeline
- `fix-sagemaker-endpoints.sh` - Fix SageMaker endpoint issues (manual process)

## Configuration Files
- `log-insights-queries.json` - CloudWatch Log Insights queries
- `package.json` - Node.js dependencies for scripts

## Usage Recommendations

1. **For deployment**: Always use `deploy.js` (includes AWS services setup)
2. **For validation**: Always use `validate.js`
3. **For AWS services setup**: Use `setup-aws-services.js` with specific flags
4. **For troubleshooting**: Check the remaining specialized scripts for specific service issues

## New Package.json Scripts

Available in `ai-game-generator/package.json`:
```bash
npm run deploy              # Full deployment
npm run setup:aws          # Setup all AWS services
npm run setup:permissions  # Setup IAM permissions only
npm run setup:monitoring   # Setup monitoring only
npm run validate           # Validate deployment
```

## Removed Scripts

The following script types have been removed to simplify the deployment process:
- PowerShell (.ps1) scripts - Use shell scripts instead
- Duplicate deployment scripts - Consolidated into `deploy.js`
- Multiple validation scripts - Consolidated into `validate.js`
- Environment-specific scripts - Use deployment config instead