# AWS Command Reference - AI Game Generator Deployment

This document contains all the AWS CLI commands used during the deployment and verification process, along with their purposes and outputs.

## Table of Contents
1. [CloudFront Distribution Discovery](#cloudfront-distribution-discovery)
2. [API Gateway Discovery](#api-gateway-discovery)
3. [Application Access URLs](#application-access-urls)
4. [Additional Verification Commands](#additional-verification-commands)

## CloudFront Distribution Discovery

### Purpose: Find CloudFront distributions for frontend access

#### Command 1: List all CloudFront distributions with details
```bash
aws cloudfront list-distributions --query "DistributionList.Items[].{Id:Id,DomainName:DomainName,Comment:Comment,Status:Status}" --output table
```

**Purpose**: Lists all CloudFront distributions with their IDs, domain names, comments, and deployment status.

#### Command 2: Filter for AI Game Generator specific distribution (No results)
```bash
aws cloudfront list-distributions --query "DistributionList.Items[?Comment=='AI Game Generator Frontend'].{Id:Id,DomainName:DomainName,Status:Status}" --output table
```

**Purpose**: Attempted to filter distributions by comment, but the distribution doesn't have a specific comment set.

## API Gateway Discovery

### Purpose: Find API Gateway endpoints for backend services

#### Command 1: List all REST APIs
```bash
aws apigateway get-rest-apis --query 'items[].{Name:name,Id:id,CreatedDate:createdDate}' --output table
```

**Purpose**: Lists all API Gateway REST APIs with their names, IDs, and creation dates.

#### Command 2: Get specific API details
```bash
aws apigateway get-rest-api --rest-api-id YOUR_API_GATEWAY_ID --query '{Name:name,Id:id,Description:description}'
```

**Purpose**: Retrieves detailed information about the main AI Game Generator API.

#### Command 3: List API stages
```bash
aws apigateway get-stages --rest-api-id YOUR_API_GATEWAY_ID --query 'item[].{StageName:stageName,DeploymentId:deploymentId}' --output table
```

**Purpose**: Lists the deployment stages for the API Gateway.

## Application Access URLs

Based on the commands above, here are your application access points:

### Frontend Application
- **URL**: https://YOUR_CLOUDFRONT_DOMAIN.cloudfront.net
- **Purpose**: Main user interface for the AI Game Generator
- **Features**: Game generation, playing games, viewing history

### API Endpoints
- **Base URL**: https://YOUR_API_GATEWAY_ID.execute-api.us-east-1.amazonaws.com/prod
- **Purpose**: Backend API for game generation and management

#### Key API Endpoints:
```bash
# Generate a new game
POST https://YOUR_API_GATEWAY_ID.execute-api.us-east-1.amazonaws.com/prod/generate-game

# Get a specific game
GET https://YOUR_API_GATEWAY_ID.execute-api.us-east-1.amazonaws.com/prod/games/{gameId}

# List all games
GET https://YOUR_API_GATEWAY_ID.execute-api.us-east-1.amazonaws.com/prod/games

# Record game play session
POST https://YOUR_API_GATEWAY_ID.execute-api.us-east-1.amazonaws.com/prod/games/{gameId}/play
```

## Additional Verification Commands

### Test API Endpoint
```bash
curl -X POST https://YOUR_API_GATEWAY_ID.execute-api.us-east-1.amazonaws.com/prod/generate-game \
  -H "Content-Type: application/json" \
  -d '{"prompt": "Create a simple platformer game"}'
```

**Purpose**: Tests the game generation endpoint with a sample prompt.

### Check Lambda Functions
```bash
aws lambda list-functions --query 'Functions[?starts_with(FunctionName, `ai-game-generator`) || starts_with(FunctionName, `enhanced-`)].{FunctionName:FunctionName,Runtime:Runtime,LastModified:LastModified}' --output table
```

**Purpose**: Lists all Lambda functions related to the AI Game Generator with enhanced filtering.

### Check DynamoDB Tables
```bash
aws dynamodb list-tables --query 'TableNames[?starts_with(@, `ai-game-generator`)]'
```

**Purpose**: Lists all DynamoDB tables for the application.

### Check S3 Buckets
```bash
aws s3 ls | grep ai-game-generator
```

**Purpose**: Lists all S3 buckets related to the project.

## Lambda Environment Configuration

### Purpose: Configure Lambda function environment variables for production

#### Command 1: Create environment variables JSON file
```bash
# Create lambda-env-vars.json with production settings
cat > lambda-env-vars.json << EOF
{
  "Variables": {
    "BEDROCK_REGION": "us-east-1",
    "DYNAMODB_TABLE": "ai-game-generator-sessions",
    "S3_BUCKET": "ai-game-generator-assets",
    "API_GATEWAY_URL": "https://YOUR_API_GATEWAY_ID.execute-api.us-east-1.amazonaws.com/prod",
    "WEBSOCKET_URL": "wss://YOUR_WEBSOCKET_API_ID.execute-api.us-east-1.amazonaws.com/prod"
  }
}
EOF
```

**Purpose**: Creates a JSON file with production environment variables for Lambda functions.

#### Command 2: Update Lambda function environment variables
```bash
aws lambda update-function-configuration \
  --function-name enhanced-agent-orchestrator \
  --environment file://lambda-env-vars.json
```

**Purpose**: Updates the Lambda function with production environment variables from the JSON file.

#### Command 3: Verify Lambda environment variables
```bash
aws lambda get-function-configuration --function-name enhanced-agent-orchestrator --query 'Environment.Variables'
```

**Purpose**: Verifies that the environment variables were correctly set on the Lambda function.

## WebSocket API Discovery

### Purpose: Find WebSocket API Gateway for real-time features

#### Command 1: List WebSocket APIs
```bash
aws apigatewayv2 get-apis --query 'Items[].{Name:Name,ApiId:ApiId,ProtocolType:ProtocolType}' --output table
```

**Purpose**: Lists all API Gateway v2 APIs including WebSocket APIs with their protocol types.

## Frontend Deployment Commands

### Purpose: Deploy updated frontend with correct environment variables

#### Command 1: Clean and rebuild frontend
```bash
# Navigate to frontend directory
cd ai-game-generator

# Clean build artifacts
rm -rf dist/
rm -rf node_modules/.vite/

# Rebuild with environment variables
npm run build
```

**Purpose**: Cleans previous builds and rebuilds the frontend with updated environment variables.

#### Command 2: Deploy to S3
```bash
aws s3 sync dist/ s3://ai-game-generator-frontend-prod/ --delete
```

**Purpose**: Syncs the built frontend files to the S3 bucket, removing old files.

#### Command 3: Invalidate CloudFront cache
```bash
aws cloudfront create-invalidation \
  --distribution-id YOUR_CLOUDFRONT_DISTRIBUTION_ID \
  --paths "/*"
```

**Purpose**: Invalidates CloudFront cache to ensure users get the updated frontend immediately.

## Quick Access Summary

| Service | URL/Endpoint | Purpose |
|---------|--------------|---------|
| **Frontend** | https://YOUR_CLOUDFRONT_DOMAIN.cloudfront.net | Main application interface |
| **API Gateway** | https://YOUR_API_GATEWAY_ID.execute-api.us-east-1.amazonaws.com/prod | Backend API endpoints |
| **WebSocket API** | wss://YOUR_WEBSOCKET_API_ID.execute-api.us-east-1.amazonaws.com/prod | Real-time WebSocket connection |
| **CloudFront ID** | YOUR_CLOUDFRONT_DISTRIBUTION_ID | For cache invalidation |
| **API Gateway ID** | YOUR_API_GATEWAY_ID | For API management |
| **WebSocket API ID** | YOUR_WEBSOCKET_API_ID | For WebSocket management |
| **Lambda Function** | enhanced-agent-orchestrator | Main backend processing function |

## Next Steps

1. **Access the frontend**: Visit https://YOUR_CLOUDFRONT_DOMAIN.cloudfront.net
2. **Test game generation**: Use the web interface to create a game
3. **Monitor logs**: Check CloudWatch logs for any issues
4. **Set up monitoring**: Configure alerts and dashboards as needed

## Troubleshooting Commands

If you encounter issues, use these commands for debugging:

```bash
# Check CloudFront distribution status
aws cloudfront get-distribution --id YOUR_CLOUDFRONT_DISTRIBUTION_ID

# Check API Gateway deployment
aws apigateway get-deployment --rest-api-id YOUR_API_GATEWAY_ID --deployment-id YOUR_DEPLOYMENT_ID

# Check Lambda function logs
aws logs describe-log-groups --log-group-name-prefix "/aws/lambda/ai-game-generator"

# Test API connectivity
curl -I https://YOUR_API_GATEWAY_ID.execute-api.us-east-1.amazonaws.com/prod/health
```

## WebSocket Troubleshooting Commands

### Purpose: Diagnose and fix WebSocket connection issues

#### Command 1: Check WebSocket API configuration
```bash
# Verify WebSocket API exists and is properly configured
aws apigatewayv2 get-apis --query 'Items[?ApiId==`YOUR_WEBSOCKET_API_ID`]'

# Check WebSocket routes
aws apigatewayv2 get-routes --api-id YOUR_WEBSOCKET_API_ID

# Check WebSocket stages
aws apigatewayv2 get-stages --api-id YOUR_WEBSOCKET_API_ID
```

**Purpose**: Verifies that the WebSocket API Gateway is properly deployed with correct routes and stages.

#### Command 2: Check WebSocket integration
```bash
# Get integration details for WebSocket API
aws apigatewayv2 get-integration --api-id YOUR_WEBSOCKET_API_ID --integration-id YOUR_INTEGRATION_ID
```

**Purpose**: Checks if the WebSocket API is properly integrated with the Lambda function.

#### Command 3: Check WebSocket Lambda function logs
```bash
# Get the latest log stream for WebSocket function
aws logs describe-log-streams \
  --log-group-name "AiGameGeneratorStack-WebSocketLogGroup" \
  --order-by LastEventTime \
  --descending \
  --max-items 1

# Get logs from the WebSocket function (replace with actual stream name)
aws logs get-log-events \
  --log-group-name "AiGameGeneratorStack-WebSocketLogGroup" \
  --log-stream-name "2025/10/17/AiGameGeneratorStack-WebSocketFunction[\$LATEST]YOUR_LOG_STREAM_HASH"
```

**Purpose**: Retrieves logs from the WebSocket Lambda function to diagnose connection errors.

#### Command 4: Fix WebSocket permissions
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

**Purpose**: Adds necessary permissions for WebSocket API to invoke Lambda functions and for Lambda-to-Lambda invocations.

#### Command 5: Test WebSocket connection
```bash
# Test WebSocket connection using wscat
wscat -c wss://YOUR_WEBSOCKET_API_ID.execute-api.us-east-1.amazonaws.com/prod

# Alternative test using curl
curl -I -N -H "Connection: Upgrade" -H "Upgrade: websocket" -H "Sec-WebSocket-Version: 13" -H "Sec-WebSocket-Key: test" https://YOUR_WEBSOCKET_API_ID.execute-api.us-east-1.amazonaws.com/prod
```

**Purpose**: Tests WebSocket connectivity to verify the connection is working properly.

#### Command 6: Fix WebSocket Lambda function code (if needed)
```bash
# Create a temporary directory for the WebSocket function fix
mkdir temp-websocket-fix
cd temp-websocket-fix

# Create a basic WebSocket handler
cat > index.js << 'EOF'
const { LambdaClient, InvokeCommand } = require('@aws-sdk/client-lambda');

const lambdaClient = new LambdaClient({ region: process.env.AWS_REGION });

exports.handler = async (event, context) => {
    console.log('WebSocket event:', JSON.stringify(event, null, 2));
    
    const { requestContext } = event;
    const { connectionId, routeKey, domainName, stage } = requestContext;
    
    if (!connectionId) {
        return { statusCode: 400, body: 'Connection ID missing' };
    }
    
    try {
        switch (routeKey) {
            case '$connect':
                console.log(`Client connected: ${connectionId}`);
                return { statusCode: 200, body: 'Connected' };
                
            case '$disconnect':
                console.log(`Client disconnected: ${connectionId}`);
                return { statusCode: 200, body: 'Disconnected' };
                
            case 'generateGame':
                return await handleGenerateGame(connectionId, event.body);
                
            default:
                return { statusCode: 200, body: 'Message processed' };
        }
    } catch (error) {
        console.error('WebSocket handler error:', error);
        return { statusCode: 500, body: 'Internal server error' };
    }
};

async function handleGenerateGame(connectionId, body) {
    if (!body) {
        return { statusCode: 400, body: 'Bad request' };
    }
    
    try {
        const message = JSON.parse(body);
        const { prompt, sessionId } = message.data || message;
        
        const orchestratorFunction = process.env.AGENT_ORCHESTRATOR_FUNCTION;
        if (orchestratorFunction) {
            const invokeCommand = new InvokeCommand({
                FunctionName: orchestratorFunction,
                InvocationType: 'Event',
                Payload: JSON.stringify({
                    httpMethod: 'POST',
                    resource: '/games',
                    body: JSON.stringify({ prompt, sessionId, connectionId })
                })
            });
            
            await lambdaClient.send(invokeCommand);
        }
        
        return { statusCode: 200, body: 'Game generation started' };
    } catch (error) {
        console.error('Generate game error:', error);
        return { statusCode: 500, body: 'Internal server error' };
    }
}
EOF

# Create deployment package and update function
zip function.zip index.js
aws lambda update-function-code \
  --function-name AiGameGeneratorStack-WebSocketFunction \
  --zip-file fileb://function.zip

# Clean up
cd ..
rm -rf temp-websocket-fix
```

**Purpose**: Provides a working WebSocket Lambda function to replace a broken one with module import errors.