#!/bin/bash

# AI Game Generator Backend Deployment Script

set -e

echo "🚀 Starting AI Game Generator Backend Deployment"

# Check if AWS CLI is configured
if ! aws sts get-caller-identity > /dev/null 2>&1; then
    echo "❌ AWS CLI is not configured. Please run 'aws configure' first."
    exit 1
fi

# Check if CDK is installed
if ! command -v cdk &> /dev/null; then
    echo "❌ AWS CDK is not installed. Installing..."
    npm install -g aws-cdk
fi

# Install dependencies
echo "📦 Installing dependencies..."
npm install

# Build Lambda functions
echo "🔨 Building Lambda functions..."
cd src/lambda/agent-orchestrator
npm install
cd ../websocket
npm install
cd ../../..

# Build TypeScript
echo "🔨 Building TypeScript..."
npm run build

# Bootstrap CDK (if not already done)
echo "🏗️ Bootstrapping CDK..."
cdk bootstrap

# Deploy the stack
echo "🚀 Deploying CDK stack..."
cdk deploy --require-approval never

echo "✅ Deployment completed successfully!"
echo ""
echo "📋 Next steps:"
echo "1. Note the API Gateway URLs from the output"
echo "2. Update your frontend configuration with the new endpoints"
echo "3. Test the WebSocket connection"
echo ""
echo "🔍 To view the deployed resources:"
echo "   aws cloudformation describe-stacks --stack-name AiGameGeneratorStack"