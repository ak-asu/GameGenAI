# AI Game Generator Backend

AWS CDK infrastructure for the AI Game Generator platform, providing serverless backend services for game generation using AWS Bedrock and multi-agent AI architecture.

## Architecture Overview

The backend consists of:

- **API Gateway (REST)**: HTTP endpoints for game management
- **API Gateway (WebSocket)**: Real-time communication for game generation updates
- **Lambda Functions**: 
  - Agent Orchestrator: Coordinates AI agents for game generation
  - WebSocket Handler: Manages real-time connections and messaging
- **S3 Bucket**: Storage for generated games and assets
- **IAM Roles**: Secure access to AWS Bedrock Nova models
- **CloudWatch**: Logging and monitoring

## Prerequisites

1. **AWS CLI** configured with appropriate permissions
2. **Node.js** (v18 or later)
3. **AWS CDK** CLI tool
4. **AWS Account** with Bedrock access enabled

## Required AWS Permissions

Your AWS user/role needs the following permissions:
- CloudFormation full access
- IAM role creation and management
- Lambda function management
- API Gateway management
- S3 bucket management
- Bedrock model access
- CloudWatch logs access

## Setup and Deployment

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment

Copy the example environment file and configure your AWS settings:

```bash
cp .env.example .env
```

Edit `.env` with your AWS account details:
```
AWS_REGION=us-east-1
CDK_DEFAULT_ACCOUNT=your-aws-account-id
CDK_DEFAULT_REGION=us-east-1
BEDROCK_REGION=us-east-1
```

### 3. Deploy Infrastructure

Use the deployment script:

```bash
chmod +x scripts/deploy.sh
./scripts/deploy.sh
```

Or deploy manually:

```bash
# Install dependencies
npm install

# Build Lambda functions
cd src/lambda/agent-orchestrator && npm install && cd -
cd src/lambda/websocket && npm install && cd -

# Build TypeScript
npm run build

# Bootstrap CDK (first time only)
cdk bootstrap

# Deploy
cdk deploy
```

### 4. Note the Outputs

After deployment, note the API Gateway URLs from the output:
- REST API URL: For HTTP requests
- WebSocket API URL: For real-time connections

## API Endpoints

### REST API

- `POST /games` - Start game generation
- `GET /games?sessionId={id}` - Get games for session
- `GET /games/{gameId}` - Get specific game
- `PUT /games/{gameId}` - Update game

### WebSocket API

- `$connect` - Establish connection
- `$disconnect` - Close connection
- `generateGame` - Start game generation with real-time updates
- `getGameStatus` - Get current game status

## Usage Examples

### REST API Example

```bash
# Start game generation
curl -X POST https://your-api-id.execute-api.region.amazonaws.com/prod/games \
  -H "Content-Type: application/json" \
  -d '{
    "prompt": "Create a simple Pong game",
    "sessionId": "session-123"
  }'
```

### WebSocket Example

```javascript
const ws = new WebSocket('wss://your-websocket-id.execute-api.region.amazonaws.com/prod');

ws.onopen = () => {
  // Send game generation request
  ws.send(JSON.stringify({
    action: 'generateGame',
    data: {
      prompt: 'Create a simple Pong game',
      sessionId: 'session-123'
    }
  }));
};

ws.onmessage = (event) => {
  const message = JSON.parse(event.data);
  console.log('Received:', message);
};
```

## AWS Bedrock Configuration

The infrastructure is configured to use Amazon Nova models:
- **Nova Pro**: For complex reasoning tasks (prompt analysis, game design, code generation)
- **Nova Lite**: For lightweight tasks (testing, monitoring)

Ensure your AWS account has access to these models in the Bedrock console.

## Monitoring and Logs

- **CloudWatch Logs**: All Lambda functions log to CloudWatch
- **API Gateway Logs**: Request/response logging enabled
- **Metrics**: Custom metrics for game generation success rates

View logs:
```bash
# Lambda function logs
aws logs describe-log-groups --log-group-name-prefix "/aws/lambda/AiGameGeneratorStack"

# API Gateway logs
aws logs describe-log-groups --log-group-name-prefix "/aws/apigateway"
```

## Development

### Local Testing

```bash
# Run tests
npm test

# Type checking
npm run build

# CDK diff (see changes before deploy)
cdk diff
```

### Adding New Lambda Functions

1. Create function directory in `src/lambda/`
2. Add function code and package.json
3. Update the CDK stack in `src/stacks/ai-game-generator-stack.ts`
4. Deploy changes

## Troubleshooting

### Common Issues

1. **Bedrock Access Denied**
   - Ensure your AWS account has Bedrock enabled
   - Check IAM permissions for Bedrock model access
   - Verify the model IDs are correct for your region

2. **Lambda Timeout**
   - Increase timeout in the CDK stack
   - Optimize Lambda function code
   - Consider using Step Functions for long-running processes

3. **WebSocket Connection Issues**
   - Check CORS configuration
   - Verify WebSocket API permissions
   - Test connection with WebSocket client tools

### Debugging

Enable debug logging:
```bash
export CDK_DEBUG=true
cdk deploy
```

View detailed CloudFormation events:
```bash
aws cloudformation describe-stack-events --stack-name AiGameGeneratorStack
```

## Cleanup

To destroy all infrastructure:

```bash
chmod +x scripts/destroy.sh
./scripts/destroy.sh
```

Or manually:
```bash
cdk destroy
```

## Security Considerations

- All Lambda functions use least-privilege IAM roles
- API Gateway has CORS configured for web access
- S3 bucket has versioning enabled
- CloudWatch logs have retention policies
- Bedrock access is restricted to specific models

## Cost Optimization

- Lambda functions use appropriate memory allocation
- S3 lifecycle policies for old game data
- CloudWatch log retention limits
- API Gateway caching (can be enabled)

## Next Steps

After deployment:
1. Update frontend configuration with API URLs
2. Test WebSocket connections
3. Configure monitoring alerts
4. Set up CI/CD pipeline for automated deployments