# Enhanced Lambda Functions Deployment Guide

This guide provides step-by-step instructions for deploying the enhanced Lambda functions with Node.js 20.x runtime and all AWS AI service integrations.

## Prerequisites

1. **AWS CLI configured** with appropriate permissions
2. **Node.js 20.x** installed locally
3. **Bash shell** (Linux/macOS/WSL)
4. **AWS services enabled**:
   - Amazon Bedrock (with Nova models)
   - Amazon Q Business
   - Amazon SageMaker
   - AWS Glue
   - CloudWatch

## Deployment Steps

### Step 1: Create Lambda Layer (Recommended)

Creating a Lambda layer reduces deployment package size and improves cold start performance.

```bash
# Make scripts executable
chmod +x create-layer.sh deploy-layer.sh

# Create the layer
./create-layer.sh

# Deploy the layer to AWS
./deploy-layer.sh aws-ai-agent-layer us-east-1
```

Note the Layer ARN from the output - you'll need it for the next step.

### Step 2: Configure Environment Variables

Edit `environment-variables.json` and replace placeholder values:

```json
{
  "Variables": {
    "BEDROCK_AGENT_ID": "YOUR_ACTUAL_AGENT_ID",
    "BEDROCK_AGENT_ALIAS_ID": "YOUR_ACTUAL_ALIAS_ID",
    "AMAZON_Q_APPLICATION_ID": "YOUR_Q_APPLICATION_ID"
  }
}
```

### Step 3: Deploy Enhanced Lambda Functions

```bash
# Make deployment script executable
chmod +x deploy-enhanced-functions.sh

# Deploy with layer (recommended)
./deploy-enhanced-functions.sh us-east-1 enhanced-agent-orchestrator arn:aws:lambda:us-east-1:ACCOUNT:layer:aws-ai-agent-layer:1

# Or deploy without layer (includes node_modules in package)
./deploy-enhanced-functions.sh us-east-1 enhanced-agent-orchestrator
```

### Step 4: Set Up CloudWatch Monitoring

```bash
# Make monitoring script executable
chmod +x setup-monitoring.sh

# Set up CloudWatch logs, metrics, and alarms
./setup-monitoring.sh us-east-1 YOUR_ACCOUNT_ID
```

### Step 5: Subscribe to Alerts (Optional)

```bash
# Subscribe to SNS alerts
aws sns subscribe \
    --topic-arn arn:aws:sns:us-east-1:YOUR_ACCOUNT_ID:ai-game-generator-alerts \
    --protocol email \
    --notification-endpoint your-email@example.com
```

## Configuration Details

### Runtime Configuration

- **Runtime**: Node.js 20.x
- **Memory**: 1024 MB
- **Timeout**: 300 seconds (5 minutes)
- **Architecture**: x86_64 (compatible with arm64)

### Environment Variables

| Variable | Description | Required |
|----------|-------------|----------|
| `AWS_REGION` | AWS region | Yes |
| `BEDROCK_AGENT_ID` | Bedrock Agent ID | Yes |
| `BEDROCK_AGENT_ALIAS_ID` | Bedrock Agent Alias ID | Yes |
| `AMAZON_Q_APPLICATION_ID` | Amazon Q Application ID | Yes |
| `SAGEMAKER_GAME_QUALITY_ENDPOINT` | SageMaker quality endpoint | Yes |
| `SAGEMAKER_ENGAGEMENT_ENDPOINT` | SageMaker engagement endpoint | Yes |
| `GLUE_JOB_NAME` | AWS Glue job name | Yes |
| `POWERTOOLS_SERVICE_NAME` | Service name for logging | No |

### IAM Permissions

The Lambda execution role includes these policies:

- `AWSLambdaBasicExecutionRole`
- `AmazonBedrockFullAccess`
- `AmazonSageMakerFullAccess`
- `AWSGlueServiceRole`
- `CloudWatchFullAccess`
- Custom Amazon Q Business access policy

### Layer Contents

The Lambda layer includes:

- All AWS SDK v3 clients
- AWS Lambda Powertools
- Shared utilities and dependencies

## Testing

### Health Check

```bash
curl https://YOUR_FUNCTION_URL/health
```

Expected response:
```json
{
  "timestamp": "2024-01-01T00:00:00.000Z",
  "services": {
    "nova": {"status": "healthy"},
    "sagemaker": {"status": "healthy"},
    "bedrockAgent": {"status": "healthy"},
    "amazonQ": {"status": "healthy"},
    "glue": {"status": "healthy"},
    "cloudWatch": {"status": "healthy"}
  }
}
```

### Game Generation Test

```bash
curl -X POST https://YOUR_FUNCTION_URL \
  -H 'Content-Type: application/json' \
  -d '{
    "prompt": "Create a simple pong game",
    "sessionId": "test-123",
    "complexity": "medium"
  }'
```

## Monitoring and Observability

### CloudWatch Logs

Log groups created:
- `/aws/lambda/enhanced-agent-orchestrator` (consolidated orchestrator)
- `/aws/lambda/cost-monitoring-lambda`
- `/aws/lambda/error-recovery-handler`

### Custom Metrics

Metrics published to CloudWatch:
- `AIGameGenerator/Performance/GameQualityScore`
- `AIGameGenerator/Performance/GameEngagementScore`
- `AIGameGenerator/Performance/ProcessingTime`
- `AIGameGenerator/Lambda/LambdaErrors`

### Alarms

Alarms configured:
- High error rate (>5 errors in 5 minutes)
- High processing time (>3 instances >30s in 5 minutes)
- Low quality games (>10 games <0.5 quality in 10 minutes)

### X-Ray Tracing

Distributed tracing enabled for:
- Lambda function execution
- AWS service calls
- Custom subsegments for game generation steps

## Troubleshooting

### Common Issues

1. **Permission Denied**
   - Ensure IAM role has all required policies
   - Check service-specific permissions

2. **Timeout Errors**
   - Increase Lambda timeout (max 15 minutes)
   - Optimize code for better performance
   - Use async processing for long operations

3. **Cold Start Performance**
   - Use Lambda layers to reduce package size
   - Enable provisioned concurrency for production
   - Optimize imports and initialization

4. **Service Integration Failures**
   - Check service endpoints are correct
   - Verify service quotas and limits
   - Review CloudWatch logs for detailed errors

### Debug Commands

```bash
# Check function configuration
aws lambda get-function --function-name enhanced-agent-orchestrator

# View recent logs
aws logs tail /aws/lambda/enhanced-agent-orchestrator --follow

# Check metrics
aws cloudwatch get-metric-statistics \
  --namespace AIGameGenerator/Performance \
  --metric-name ProcessingTime \
  --start-time 2024-01-01T00:00:00Z \
  --end-time 2024-01-01T23:59:59Z \
  --period 3600 \
  --statistics Average
```

## Performance Optimization

### Best Practices

1. **Use Lambda Layers** for shared dependencies
2. **Enable X-Ray tracing** for performance insights
3. **Monitor CloudWatch metrics** for optimization opportunities
4. **Use provisioned concurrency** for production workloads
5. **Optimize memory allocation** based on actual usage

### Cost Optimization

1. **Right-size memory allocation** (1024 MB is starting point)
2. **Use ARM64 architecture** for better price/performance
3. **Implement caching** for frequently used data
4. **Monitor and optimize timeout settings**

## Security Considerations

1. **Least privilege IAM policies**
2. **Environment variable encryption**
3. **VPC configuration** if required
4. **API Gateway authentication** for production
5. **Regular security updates** for dependencies

## Maintenance

### Regular Tasks

1. **Update dependencies** monthly
2. **Review CloudWatch alarms** weekly
3. **Monitor costs** and usage patterns
4. **Update environment variables** as needed
5. **Test disaster recovery** procedures

### Monitoring Checklist

- [ ] All services showing healthy status
- [ ] Error rates within acceptable limits
- [ ] Processing times meeting SLA requirements
- [ ] Quality scores meeting targets
- [ ] Costs within budget
- [ ] Security patches up to date