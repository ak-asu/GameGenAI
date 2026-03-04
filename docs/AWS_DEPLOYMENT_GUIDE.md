# AWS AI Game Generator - Complete Deployment Guide

This guide provides step-by-step instructions to deploy and configure all AWS services for the AI Game Generator application.

## 🚀 Quick Start (Recommended)

For most users, the simplified deployment process is recommended:

```bash
# 1. Configure AWS CLI
aws configure

# 2. Navigate to project
cd ai-game-generator

# 3. Install dependencies
npm install

# 4. Deploy everything
npm run deploy

# 5. Validate deployment
npm run validate
```

**That's it!** The unified deployment script handles infrastructure, Lambda functions, monitoring, and all AWS services automatically.

---

## 📋 Detailed Manual Deployment (Advanced)

If you need granular control or troubleshooting, follow the detailed steps below.

## Prerequisites

- AWS CLI configured with appropriate permissions
- Node.js 18+ and npm installed
- Terraform installed (version 1.0+)
- Docker installed (for Lambda deployments)

## Step 1: Initial AWS Setup

### 1.1 Configure AWS CLI
- For Windows install using -> winget install Amazon.AWSCLI
- For WSL -> curl "https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip" -o "awscliv2.zip"
    unzip awscliv2.zip
    sudo ./aws/install
- You can also do pip install awscli if using Python
```bash
aws configure
# Enter your AWS Access Key ID, Secret Access Key, Region (us-east-1), and output format (json)

# Verify configuration
aws sts get-caller-identity
```

### 1.2 Set Environment Variables
```bash
export AWS_REGION=us-east-1
export ENVIRONMENT=production
export PROJECT_NAME=ai-game-generator
```

## Step 2: Infrastructure Deployment

### 2.1 Deploy Core Infrastructure
```bash
# Navigate to terraform directory
cd terraform

terraform validate

# Initialize Terraform
terraform init

# Plan deployment
terraform plan -var-file="environments/prod.tfvars"

# Deploy infrastructure
terraform apply -var-file="prod.tfvars" -var-file="prod-secrets.tfvars" -auto-approve
```

### 2.2 Verify Infrastructure Deployment
```bash
# Check deployed resources
terraform output

# Verify key services are running
aws lambda list-functions --query 'Functions[?starts_with(FunctionName, `ai-game-generator`)].FunctionName'
aws dynamodb list-tables --query 'TableNames[?starts_with(@, `ai-game-generator`)]'
```

## Step 3: Lambda Functions Deployment

### 3.1 Deploy Lambda Functions (Automated)
Lambda functions are now deployed automatically as part of the unified deployment process.

```bash
# Navigate to frontend directory
cd ai-game-generator

# Deploy everything including Lambda functions
npm run deploy:backend
```

**Note**: Environment variables are automatically configured from `deployment-config.json`. No manual configuration needed.

## Step 4: Amazon Bedrock Configuration

### 4.1 Enable Bedrock Models
```bash
aws bedrock list-foundation-models --region us-east-1
aws bedrock get-model-invocation-logging-configuration --region us-east-1
aws bedrock list-foundation-models --region us-east-1 --query 'modelSummaries[?contains(modelId, `nova`)].{ModelId:modelId,ModelName:modelName}' --output table

# For test
aws bedrock-runtime converse \
    --model-id amazon.nova-lite-v1:0 \
    --messages '[{"role":"user","content":[{"text":"Hello, can you help me create a simple game?"}]}]' \
    --inference-config '{"maxTokens":100}' \
    --region us-east-1

# Enable Nova Pro model
aws bedrock put-foundation-model-entitlement \
  --model-id amazon.nova-pro-v1:0

# Enable Claude models (if needed)
aws bedrock put-foundation-model-entitlement \
  --model-id anthropic.claude-3-sonnet-20240229-v1:0
```

### 4.2 Create Bedrock Agent
```bash
# Create agent using the provided configuration
aws bedrock-agent create-agent \
  --agent-name "ai-game-generator-agent" \
  --foundation-model "amazon.nova-pro-v1:0" \
  --instruction "You are an AI agent that generates 2D browser games from natural language prompts."
```

## Step 5: SageMaker Setup

### 5.1 Deploy SageMaker Models
```bash
# Navigate to sagemaker directory
cd ../sagemaker-models

# Deploy quality assessment model
python game-quality-model/inference.py

# Deploy engagement prediction model  
python engagement-model/inference.py
```

### 5.2 Create SageMaker Endpoints
```bash
# Create endpoints for real-time inference
aws sagemaker create-endpoint \
  --endpoint-name ai-game-quality-endpoint \
  --endpoint-config-name ai-game-quality-config

aws sagemaker describe-endpoint --endpoint-name ai-game-engagement-endpoint-v2
```

## Step 6: AWS Glue Configuration (Automated)

### 6.1 Set Up Glue Infrastructure
```bash
# Glue infrastructure is now set up automatically
cd ai-game-generator
npm run setup:aws --glue-only

# Or as part of full deployment
npm run deploy  # Includes Glue setup
```

### 6.2 Verify Glue Setup (Optional)
```bash
# Verify the setup
aws glue get-databases
aws glue get-tables --database-name ai_game_generator_db
aws glue get-job --job-name ai-game-data-processor

# Test run the Glue job (optional)
aws glue start-job-run --job-name ai-game-data-processor
```

**Glue Scripts Overview:**
- `setup_s3_analytics.py`: Creates S3 bucket for analytics data storage
- `create_glue_tables.py`: Creates Glue catalog tables for game sessions, metadata, and user interactions
- `create_glue_role.py`: Creates IAM role with proper permissions for Glue service
- `setup_glue_job.py`: Creates S3 scripts bucket, uploads job script, and creates the Glue job
- `glue-job.py`: The actual ETL script that processes game analytics data

## Step 7: API Gateway Setup

### 7.1 Deploy API Gateway
```bash
cd ../terraform
terraform output api_gateway_id
terraform output api_gateway_url

# API Gateway is deployed via Terraform, verify endpoints
aws apigateway get-rest-apis --query 'items[?name==`ai-game-generator-api-prod`].{Name:name,Id:id,CreatedDate:createdDate}' --output table

# Test API endpoint
# Replace XXXXXXXXXX with your actual API Gateway ID
curl -X POST https://XXXXXXXXXX.execute-api.us-east-1.amazonaws.com/prod/generate-game \
  -H "Content-Type: application/json" \
  -d '{"prompt": "Create a simple platformer game"}'
```

### 7.2 Configure WebSocket API
The WebSocket API is deployed via CDK and provides real-time communication for game generation updates.

```bash
# Verify WebSocket API deployment
aws apigatewayv2 get-apis --query 'Items[?ProtocolType==`WEBSOCKET`].{Name:Name,ApiId:ApiId,ApiEndpoint:ApiEndpoint}' --output table

# Check WebSocket routes
aws apigatewayv2 get-routes --api-id YOUR_WEBSOCKET_API_ID --query 'Items[].{RouteKey:RouteKey,Target:Target}' --output table

# Verify WebSocket stages
aws apigatewayv2 get-stages --api-id YOUR_WEBSOCKET_API_ID --query 'Items[].{StageName:StageName,DeploymentId:DeploymentId}' --output table
```

### 7.3 Configure WebSocket Permissions
```bash
# Add permission for WebSocket API to invoke Lambda function
aws lambda add-permission \
  --function-name AiGameGeneratorStack-WebSocketFunction \
  --statement-id websocket-all-routes-permission \
  --action lambda:InvokeFunction \
  --principal apigateway.amazonaws.com \
  --source-arn "arn:aws:execute-api:us-east-1:YOUR_ACCOUNT_ID:YOUR_WEBSOCKET_API_ID/*/*"

# Add permission for WebSocket function to invoke Agent Orchestrator
aws lambda add-permission \
  --function-name AiGameGeneratorStack-AgentOrchestratorFunction \
  --statement-id allow-websocket-invoke \
  --action lambda:InvokeFunction \
  --principal lambda.amazonaws.com \
  --source-arn "arn:aws:lambda:us-east-1:YOUR_ACCOUNT_ID:function:AiGameGeneratorStack-WebSocketFunction"
```

### 7.4 Test WebSocket Connection
```bash
# Install wscat if not already installed
npm install -g wscat

# Test WebSocket connection
wscat -c wss://YOUR_WEBSOCKET_API_ID.execute-api.us-east-1.amazonaws.com/prod

# Should connect successfully and show "connected" message
# Type messages to test bidirectional communication
```

## Step 8: Monitoring and Observability

### 8.1 Set Up CloudWatch Dashboards (Automated)

```bash
# Monitoring is now set up automatically during deployment
cd ai-game-generator
npm run setup:monitoring

# Or as part of full deployment
npm run deploy  # Includes monitoring setup
```

### 8.2 Configure Alerts
```bash
# Set up critical alerts
aws cloudwatch put-metric-alarm \
  --alarm-name "AI-Game-Generator-High-Error-Rate" \
  --alarm-description "High error rate detected" \
  --metric-name "Errors" \
  --namespace "AWS/Lambda" \
  --statistic "Sum" \
  --period 300 \
  --threshold 10 \
  --comparison-operator "GreaterThanThreshold" \
  --evaluation-periods 2
```

## Step 9: Application Deployment

### 9.1 Unified Deployment (Recommended)
```bash
# Navigate to frontend directory
cd ai-game-generator

# Deploy everything with one command
npm run deploy
```

This single command now handles:
- ✅ Infrastructure deployment (Terraform)
- ✅ Lambda function deployment and configuration
- ✅ AWS services setup (Glue, SageMaker, monitoring)
- ✅ Frontend build and deployment
- ✅ Environment variable configuration
- ✅ Service health checks

### 9.2 Selective Deployment (Advanced)
```bash
# Deploy only infrastructure
npm run deploy:infrastructure

# Deploy only backend services (includes Lambda functions and AWS services)
npm run deploy:backend

# Deploy only frontend
npm run deploy:frontend

# Set up AWS services only
npm run setup:aws
```

### 9.3 Validation
```bash
# Comprehensive validation of all services
npm run validate
```

## Step 10: Environment Variables Configuration (Automated)

### 10.1 Automatic Configuration
Environment variables are now managed automatically through `deployment-config.json`. The deployment script automatically:

1. ✅ Loads configuration from `deployment-config.json`
2. ✅ Applies environment variables to all Lambda functions
3. ✅ Updates frontend build with correct API endpoints
4. ✅ Configures AWS service connections
5. ✅ Sets up monitoring and logging

### 10.2 Customization (Optional)
To customize configuration:
```bash
# Edit the deployment configuration
nano deployment-config.json

# Then redeploy to apply changes
npm run deploy
```

**No need to manually manage multiple .env files or update Lambda functions individually.**

## Step 11: Validation and Testing

### 11.1 Run Comprehensive Tests
```bash
# Run validation script
npm run validate

# Test individual components
npm test

# Run integration tests
npm run test:integration
```

### 11.2 Verify All Services
```bash
# Check Lambda functions
aws lambda list-functions --query 'Functions[?starts_with(FunctionName, `ai-game-generator`)].FunctionName'

# Check DynamoDB tables
aws dynamodb list-tables --query 'TableNames[?starts_with(@, `ai-game-generator`)]'

# Check S3 buckets
aws s3 ls | grep ai-game-generator

# Check SageMaker endpoints
aws sagemaker list-endpoints --name-contains ai-game

# Check API Gateway
aws apigateway get-rest-apis --query 'items[?name==`ai-game-generator-api`]'
```

## Step 12: Post-Deployment Configuration

### 12.1 Set Up Monitoring
```bash
# Configure CloudWatch dashboards
aws cloudwatch put-dashboard \
  --dashboard-name "AI-Game-Generator-Production" \
  --dashboard-body file://monitoring/dashboard-config.json

# Set up log retention
aws logs put-retention-policy \
  --log-group-name "/aws/lambda/ai-game-generator-agent-orchestrator" \
  --retention-in-days 30
```

### 12.2 Configure Auto-Scaling
```bash
# Enable DynamoDB auto-scaling
aws application-autoscaling register-scalable-target \
  --service-namespace dynamodb \
  --resource-id "table/ai-game-generator-sessions" \
  --scalable-dimension "dynamodb:table:ReadCapacityUnits" \
  --min-capacity 5 \
  --max-capacity 100
```

## Troubleshooting Common Issues

### Issue 1: Lambda Function Timeouts
```bash
# Increase timeout for code generation function
aws lambda update-function-configuration \
  --function-name ai-game-generator-code-generator \
  --timeout 300
```

### Issue 2: DynamoDB Throttling
```bash
# Switch to on-demand billing
aws dynamodb modify-table \
  --table-name ai-game-generator-sessions \
  --billing-mode PAY_PER_REQUEST
```

### Issue 3: Bedrock Access Denied
```bash
# Check IAM permissions
aws iam get-role-policy \
  --role-name ai-game-generator-lambda-role \
  --policy-name BedrockAccess
```

### Issue 4: WebSocket Connection Failures (502 Bad Gateway)

**Symptoms**: WebSocket connections fail with 502 errors, frontend shows connection failures.

**Diagnosis Steps**:
```bash
# 1. Check WebSocket API configuration
aws apigatewayv2 get-apis --query 'Items[?ApiId==`YOUR_WEBSOCKET_API_ID`]'
aws apigatewayv2 get-routes --api-id YOUR_WEBSOCKET_API_ID
aws apigatewayv2 get-stages --api-id YOUR_WEBSOCKET_API_ID

# 2. Check WebSocket integration
aws apigatewayv2 get-integration --api-id YOUR_WEBSOCKET_API_ID --integration-id YOUR_INTEGRATION_ID

# 3. Check WebSocket Lambda function logs
aws logs describe-log-streams \
  --log-group-name "AiGameGeneratorStack-WebSocketLogGroup" \
  --order-by LastEventTime \
  --descending \
  --max-items 1

# 4. Get specific log events (replace stream name with actual)
aws logs get-log-events \
  --log-group-name "AiGameGeneratorStack-WebSocketLogGroup" \
  --log-stream-name "ACTUAL_STREAM_NAME"
```

**Common Fixes**:

**Fix 1: Missing Lambda Permissions**
```bash
# Add permission for all WebSocket routes
aws lambda add-permission \
  --function-name AiGameGeneratorStack-WebSocketFunction \
  --statement-id websocket-all-routes-permission \
  --action lambda:InvokeFunction \
  --principal apigateway.amazonaws.com \
  --source-arn "arn:aws:execute-api:us-east-1:YOUR_ACCOUNT_ID:YOUR_WEBSOCKET_API_ID/*/*"

# Add permission for WebSocket function to invoke Agent Orchestrator
aws lambda add-permission \
  --function-name AiGameGeneratorStack-AgentOrchestratorFunction \
  --statement-id allow-websocket-invoke \
  --action lambda:InvokeFunction \
  --principal lambda.amazonaws.com \
  --source-arn "arn:aws:lambda:us-east-1:YOUR_ACCOUNT_ID:function:AiGameGeneratorStack-WebSocketFunction"
```

**Fix 2: Lambda Function Module Import Error**
If logs show "Cannot find module 'index'" error:
```bash
# Redeploy WebSocket function via CDK
cd ai-game-generator/backend
npm run build
cdk deploy AiGameGeneratorStack --hotswap

# Or manually update function code
mkdir temp-websocket-fix
cd temp-websocket-fix

cat > index.js << 'EOF'
const { LambdaClient, InvokeCommand } = require('@aws-sdk/client-lambda');
const lambdaClient = new LambdaClient({ region: process.env.AWS_REGION });

exports.handler = async (event, context) => {
    console.log('WebSocket event:', JSON.stringify(event, null, 2));
    const { requestContext } = event;
    const { connectionId, routeKey } = requestContext;
    
    if (!connectionId) {
        return { statusCode: 400, body: 'Connection ID missing' };
    }
    
    try {
        switch (routeKey) {
            case '$connect':
                return { statusCode: 200, body: 'Connected' };
            case '$disconnect':
                return { statusCode: 200, body: 'Disconnected' };
            case 'generateGame':
                const orchestratorFunction = process.env.AGENT_ORCHESTRATOR_FUNCTION;
                if (orchestratorFunction && event.body) {
                    const message = JSON.parse(event.body);
                    const { prompt, sessionId } = message.data || message;
                    
                    await lambdaClient.send(new InvokeCommand({
                        FunctionName: orchestratorFunction,
                        InvocationType: 'Event',
                        Payload: JSON.stringify({
                            httpMethod: 'POST',
                            resource: '/games',
                            body: JSON.stringify({ prompt, sessionId, connectionId })
                        })
                    }));
                }
                return { statusCode: 200, body: 'Game generation started' };
            default:
                return { statusCode: 200, body: 'Message processed' };
        }
    } catch (error) {
        console.error('WebSocket handler error:', error);
        return { statusCode: 500, body: 'Internal server error' };
    }
};
EOF

zip function.zip index.js
aws lambda update-function-code \
  --function-name AiGameGeneratorStack-WebSocketFunction \
  --zip-file fileb://function.zip

cd ..
rm -rf temp-websocket-fix
```

**Fix 3: Test WebSocket Connection**
```bash
# Test connection after fixes
wscat -c wss://YOUR_WEBSOCKET_API_ID.execute-api.us-east-1.amazonaws.com/prod

# Should connect successfully without 502 errors
```

## Security Checklist

- [ ] All S3 buckets have public access blocked
- [ ] Lambda functions use least privilege IAM roles
- [ ] API Gateway has authentication enabled
- [ ] DynamoDB tables are encrypted at rest
- [ ] CloudTrail logging is enabled
- [ ] VPC security groups are properly configured

## Cost Optimization

### Monitor Costs
```bash
# Set up billing alerts
aws budgets create-budget \
  --account-id YOUR_ACCOUNT_ID \
  --budget file://budget-config.json
```

### Optimize Resources
- Use DynamoDB on-demand billing for variable workloads
- Enable S3 intelligent tiering
- Set appropriate Lambda memory allocations
- Use CloudWatch log retention policies

## Support and Maintenance

### Regular Maintenance Tasks
1. **Daily**: Check CloudWatch dashboards for errors
2. **Weekly**: Review cost reports and optimize resources
3. **Monthly**: Update Lambda function dependencies
4. **Quarterly**: Security audit and access review

### Getting Help
- AWS Support: Use your support plan for technical issues
- Documentation: Refer to AWS service documentation
- Community: AWS forums and Stack Overflow

## Next Steps

After successful deployment:
1. Test the application thoroughly
2. Set up monitoring and alerting
3. Configure backup and disaster recovery
4. Plan for scaling and optimization
5. Train your team on operations and maintenance

Your AI Game Generator should now be fully deployed and operational on AWS!

---

## 🔄 Migration from Manual Process

If you previously deployed using the manual steps, the new unified process is fully compatible. You can:

1. **Switch to unified deployment**: Simply run `npm run deploy` - it will update existing resources
2. **Keep existing resources**: The new process detects and updates existing AWS resources
3. **Gradual migration**: Use selective deployment commands to migrate piece by piece

### Compatibility Notes
- ✅ **Existing Lambda functions**: Will be updated with new consolidated code
- ✅ **Existing infrastructure**: Terraform will update in-place
- ✅ **Existing data**: DynamoDB tables and S3 buckets are preserved
- ✅ **Environment variables**: Automatically migrated from old JSON files

### Benefits of Migration
- **90% fewer commands**: One command instead of dozens
- **Automatic error handling**: Built-in retry and fallback logic
- **Integrated monitoring**: Comprehensive observability out of the box
- **Better performance**: Consolidated Lambda functions reduce cold starts