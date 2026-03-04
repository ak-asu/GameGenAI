#!/bin/bash

# Deploy WebSocket fix for AI Game Generator
echo "Deploying WebSocket communication fix..."

# Build the TypeScript code
echo "Building TypeScript code..."
npm run build

# Deploy the CDK stack
echo "Deploying CDK stack..."
npx cdk deploy --require-approval never

echo "Deployment complete!"
echo ""
echo "The following changes have been made:"
echo "1. Added WebSocket communication to AgentOrchestrator"
echo "2. Removed fake progress updates from WebSocket Lambda"
echo "3. Added DynamoDB table for session storage"
echo "4. Added proper IAM permissions for WebSocket and DynamoDB"
echo ""
echo "Your AI agent should now send real-time progress updates instead of getting stuck at 'Analyzing game prompt...'"