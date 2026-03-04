#!/bin/bash

# AI Game Generator Infrastructure Test Script

set -e

echo "🧪 Testing AI Game Generator Infrastructure"

# Get stack outputs
echo "📋 Getting stack outputs..."
STACK_OUTPUTS=$(aws cloudformation describe-stacks --stack-name AiGameGeneratorStack --query 'Stacks[0].Outputs' --output json)

if [ -z "$STACK_OUTPUTS" ] || [ "$STACK_OUTPUTS" = "null" ]; then
    echo "❌ Stack not found or no outputs available. Make sure the stack is deployed."
    exit 1
fi

# Extract API URLs
REST_API_URL=$(echo $STACK_OUTPUTS | jq -r '.[] | select(.OutputKey=="RestApiUrl") | .OutputValue')
WEBSOCKET_API_URL=$(echo $STACK_OUTPUTS | jq -r '.[] | select(.OutputKey=="WebSocketApiUrl") | .OutputValue')
BUCKET_NAME=$(echo $STACK_OUTPUTS | jq -r '.[] | select(.OutputKey=="GameStorageBucketName") | .OutputValue')

echo "🔗 REST API URL: $REST_API_URL"
echo "🔗 WebSocket API URL: $WEBSOCKET_API_URL"
echo "🪣 S3 Bucket: $BUCKET_NAME"

# Test REST API health
echo ""
echo "🏥 Testing REST API health..."
HTTP_STATUS=$(curl -s -o /dev/null -w "%{http_code}" "${REST_API_URL}games" -X OPTIONS)

if [ "$HTTP_STATUS" = "200" ]; then
    echo "✅ REST API is responding (CORS preflight successful)"
else
    echo "❌ REST API health check failed (HTTP $HTTP_STATUS)"
fi

# Test S3 bucket access
echo ""
echo "🪣 Testing S3 bucket access..."
if aws s3 ls "s3://$BUCKET_NAME" > /dev/null 2>&1; then
    echo "✅ S3 bucket is accessible"
else
    echo "❌ S3 bucket access failed"
fi

# Test Lambda function existence
echo ""
echo "⚡ Testing Lambda functions..."
ORCHESTRATOR_FUNCTION=$(aws lambda list-functions --query 'Functions[?contains(FunctionName, `AgentOrchestratorFunction`)].FunctionName' --output text)
WEBSOCKET_FUNCTION=$(aws lambda list-functions --query 'Functions[?contains(FunctionName, `WebSocketFunction`)].FunctionName' --output text)

if [ -n "$ORCHESTRATOR_FUNCTION" ]; then
    echo "✅ Agent Orchestrator Lambda function exists: $ORCHESTRATOR_FUNCTION"
else
    echo "❌ Agent Orchestrator Lambda function not found"
fi

if [ -n "$WEBSOCKET_FUNCTION" ]; then
    echo "✅ WebSocket Lambda function exists: $WEBSOCKET_FUNCTION"
else
    echo "❌ WebSocket Lambda function not found"
fi

# Test Bedrock access (if possible)
echo ""
echo "🤖 Testing Bedrock access..."
if aws bedrock list-foundation-models --region us-east-1 > /dev/null 2>&1; then
    echo "✅ Bedrock access is configured"
    
    # Check for Nova models specifically
    NOVA_MODELS=$(aws bedrock list-foundation-models --region us-east-1 --query 'modelSummaries[?contains(modelId, `nova`)].modelId' --output text)
    if [ -n "$NOVA_MODELS" ]; then
        echo "✅ Nova models are available: $NOVA_MODELS"
    else
        echo "⚠️ Nova models not found - check model availability in your region"
    fi
else
    echo "❌ Bedrock access failed - check permissions and service availability"
fi

echo ""
echo "🎯 Infrastructure test completed!"
echo ""
echo "📝 Test Summary:"
echo "   - REST API: $([ "$HTTP_STATUS" = "200" ] && echo "✅ Working" || echo "❌ Failed")"
echo "   - S3 Bucket: $(aws s3 ls "s3://$BUCKET_NAME" > /dev/null 2>&1 && echo "✅ Working" || echo "❌ Failed")"
echo "   - Lambda Functions: $([ -n "$ORCHESTRATOR_FUNCTION" ] && [ -n "$WEBSOCKET_FUNCTION" ] && echo "✅ Working" || echo "❌ Failed")"
echo "   - Bedrock Access: $(aws bedrock list-foundation-models --region us-east-1 > /dev/null 2>&1 && echo "✅ Working" || echo "❌ Failed")"
echo ""
echo "🚀 Ready to integrate with frontend!"