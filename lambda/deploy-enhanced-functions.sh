#!/bin/bash

# Deploy Enhanced Lambda Functions with Node.js 20.x Runtime
# This script deploys all enhanced Lambda functions with proper configuration

set -e

REGION=${1:-us-east-1}
FUNCTION_NAME=${2:-enhanced-agent-orchestrator}
LAYER_ARN=${3:-""}

echo "Deploying Enhanced Lambda Functions..."
echo "Region: $REGION"
echo "Function Name: $FUNCTION_NAME"

# Check if AWS CLI is configured
if ! aws sts get-caller-identity > /dev/null 2>&1; then
    echo "Error: AWS CLI not configured. Please run 'aws configure' first."
    exit 1
fi

# Create deployment package
echo "Creating deployment package..."

# Check if zip file exists and is recent
if [ -f "enhanced-agent-orchestrator.zip" ]; then
    echo "Found existing deployment package, checking if update needed..."
    # Check if any source files are newer than the zip
    if find . -name "*.js" -newer enhanced-agent-orchestrator.zip | grep -q .; then
        echo "Source files updated, recreating package..."
        rm -f enhanced-agent-orchestrator.zip
        NEED_REBUILD=true
    else
        echo "Using existing deployment package (no source changes detected)"
        NEED_REBUILD=false
    fi
else
    echo "No existing package found, creating new one..."
    NEED_REBUILD=true
fi

if [ "$NEED_REBUILD" = true ]; then
    # Include only necessary files
    zip -r enhanced-agent-orchestrator.zip \
        enhanced-agent-orchestrator-consolidated.js \
        nova-model-service.js \
        sagemaker-service.js \
        package.json \
        -x "*.zip" "node_modules/*" "__tests__/*" "*.sh" "*.md"

    # If no layer ARN provided, include node_modules
    if [ -z "$LAYER_ARN" ]; then
        echo "No layer ARN provided, including node_modules in deployment package..."
        # Only run npm install if node_modules doesn't exist or package.json is newer
        if [ ! -d "node_modules" ] || [ "package.json" -nt "node_modules" ]; then
            echo "Installing/updating dependencies..."
            npm install --production
        else
            echo "Using existing node_modules (no package.json changes)"
        fi
        zip -r enhanced-agent-orchestrator.zip node_modules/
    fi
fi

echo "Deployment package created: enhanced-agent-orchestrator.zip"
echo "Package size: $(du -h enhanced-agent-orchestrator.zip | cut -f1)"

# Create or update Lambda function
echo "Deploying Lambda function..."

# Check if function exists
if aws lambda get-function --function-name $FUNCTION_NAME --region $REGION > /dev/null 2>&1; then
    echo "Updating existing function..."
    
    # Update function code
    aws lambda update-function-code \
        --function-name $FUNCTION_NAME \
        --zip-file fileb://enhanced-agent-orchestrator.zip \
        --region $REGION
    
    # Update function configuration
    LAYER_CONFIG=""
    if [ ! -z "$LAYER_ARN" ]; then
        LAYER_CONFIG="--layers $LAYER_ARN"
    fi
    
    aws lambda update-function-configuration \
        --function-name $FUNCTION_NAME \
        --runtime nodejs20.x \
        --handler enhanced-agent-orchestrator-consolidated.handler \
        --timeout 300 \
        --memory-size 1024 \
        --environment file://environment-variables.json \
        $LAYER_CONFIG \
        --region $REGION
        
else
    echo "Creating new function..."
    
    # Create IAM role for Lambda if it doesn't exist
    ROLE_NAME="enhanced-agent-orchestrator-role"
    ROLE_ARN=""
    
    if ! aws iam get-role --role-name $ROLE_NAME > /dev/null 2>&1; then
        echo "Creating IAM role..."
        
        # Create trust policy
        cat > trust-policy.json << EOF
{
    "Version": "2012-10-17",
    "Statement": [
        {
            "Effect": "Allow",
            "Principal": {
                "Service": "lambda.amazonaws.com"
            },
            "Action": "sts:AssumeRole"
        }
    ]
}
EOF
        
        # Create role
        aws iam create-role \
            --role-name $ROLE_NAME \
            --assume-role-policy-document file://trust-policy.json
        
        # Attach policies
        aws iam attach-role-policy \
            --role-name $ROLE_NAME \
            --policy-arn arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole
        
        aws iam attach-role-policy \
            --role-name $ROLE_NAME \
            --policy-arn arn:aws:iam::aws:policy/AmazonBedrockFullAccess
        
        aws iam attach-role-policy \
            --role-name $ROLE_NAME \
            --policy-arn arn:aws:iam::aws:policy/AmazonSageMakerFullAccess
        
        aws iam attach-role-policy \
            --role-name $ROLE_NAME \
            --policy-arn arn:aws:iam::aws:policy/service-role/AWSGlueServiceRole
        
        aws iam attach-role-policy \
            --role-name $ROLE_NAME \
            --policy-arn arn:aws:iam::aws:policy/CloudWatchFullAccess
        
        # Create custom policy for Amazon Q
        cat > amazonq-policy.json << EOF
{
    "Version": "2012-10-17",
    "Statement": [
        {
            "Effect": "Allow",
            "Action": [
                "qbusiness:ChatSync",
                "qbusiness:GetApplication",
                "qbusiness:ListApplications"
            ],
            "Resource": "*"
        }
    ]
}
EOF
        
        aws iam put-role-policy \
            --role-name $ROLE_NAME \
            --policy-name AmazonQBusinessAccess \
            --policy-document file://amazonq-policy.json
        
        rm -f trust-policy.json amazonq-policy.json
        
        # Wait for role to be available
        echo "Waiting for IAM role to be available..."
        sleep 10
    fi
    
    ROLE_ARN=$(aws iam get-role --role-name $ROLE_NAME --query 'Role.Arn' --output text)
    
    # Create function
    LAYER_CONFIG=""
    if [ ! -z "$LAYER_ARN" ]; then
        LAYER_CONFIG="--layers $LAYER_ARN"
    fi
    
    aws lambda create-function \
        --function-name $FUNCTION_NAME \
        --runtime nodejs20.x \
        --role $ROLE_ARN \
        --handler enhanced-agent-orchestrator-consolidated.handler \
        --zip-file fileb://enhanced-agent-orchestrator.zip \
        --timeout 300 \
        --memory-size 1024 \
        --environment file://environment-variables.json \
        $LAYER_CONFIG \
        --region $REGION
fi

# Enable X-Ray tracing
echo "Enabling X-Ray tracing..."
aws lambda update-function-configuration \
    --function-name $FUNCTION_NAME \
    --tracing-config Mode=Active \
    --region $REGION

# Create or update function URL (for HTTP access)
echo "Setting up function URL..."
if aws lambda get-function-url-config --function-name $FUNCTION_NAME --region $REGION > /dev/null 2>&1; then
    echo "Function URL already exists, recreating with proper permissions..."
    aws lambda delete-function-url-config --function-name $FUNCTION_NAME --region $REGION
fi

# Create function URL with public access
aws lambda create-function-url-config \
    --function-name $FUNCTION_NAME \
    --auth-type NONE \
    --region $REGION

# Add resource-based policy to allow public invocation
aws lambda add-permission \
    --function-name $FUNCTION_NAME \
    --statement-id FunctionURLAllowPublicAccess \
    --action lambda:InvokeFunctionUrl \
    --principal "*" \
    --function-url-auth-type NONE \
    --region $REGION 2>/dev/null || echo "Permission already exists"

FUNCTION_URL=$(aws lambda get-function-url-config --function-name $FUNCTION_NAME --region $REGION --query 'FunctionUrl' --output text)

echo ""
echo "Deployment completed successfully!"
echo "Function Name: $FUNCTION_NAME"
echo "Function URL: $FUNCTION_URL"
echo "Runtime: nodejs20.x"
echo "Memory: 1024 MB"
echo "Timeout: 300 seconds"
echo "X-Ray Tracing: Enabled"

if [ ! -z "$LAYER_ARN" ]; then
    echo "Layer: $LAYER_ARN"
fi

echo ""
echo "Test the function with:"
echo "curl -X POST $FUNCTION_URL -H 'Content-Type: application/json' -d '{\"prompt\":\"Create a simple pong game\",\"sessionId\":\"test-123\"}'"
echo ""
echo "Health check:"
echo "curl $FUNCTION_URL/health"
echo ""
echo "To check logs if there are errors:"
echo "aws logs filter-log-events --log-group-name \"/aws/lambda/$FUNCTION_NAME\" --start-time \$(date -d '10 minutes ago' +%s)000 --query 'events[*].[timestamp,message]' --output table"

# Clean up
rm -f enhanced-agent-orchestrator.zip