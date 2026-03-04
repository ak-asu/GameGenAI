#!/bin/bash

# Deploy SageMaker Models for AI Game Generator
# This script packages and deploys the pre-built models to SageMaker endpoints

set -e

# Configuration
PROJECT_NAME="ai-game-generator"
ENVIRONMENT="${ENVIRONMENT:-dev}"
AWS_REGION="${AWS_REGION:-us-east-1}"
S3_BUCKET="${S3_BUCKET:-${PROJECT_NAME}-sagemaker-${ENVIRONMENT}}"

echo "🚀 Deploying SageMaker models for ${PROJECT_NAME} (${ENVIRONMENT})"
echo "Region: ${AWS_REGION}"
echo "S3 Bucket: ${S3_BUCKET}"

# Check if AWS CLI is configured
if ! aws sts get-caller-identity > /dev/null 2>&1; then
    echo "❌ AWS CLI not configured. Please run 'aws configure' first."
    exit 1
fi

# Check if required tools are installed
command -v tar >/dev/null 2>&1 || { echo "❌ tar is required but not installed."; exit 1; }

# Create temporary directory for model packaging
TEMP_DIR=$(mktemp -d)
echo "📦 Using temporary directory: ${TEMP_DIR}"

# Function to package and upload model
package_and_upload_model() {
    local model_name=$1
    local model_dir=$2
    
    echo "📦 Packaging ${model_name} model..."
    
    # Create model package directory
    mkdir -p "${TEMP_DIR}/${model_name}"
    
    # Copy model files
    cp -r "${model_dir}"/* "${TEMP_DIR}/${model_name}/"
    
    # Create model.tar.gz
    cd "${TEMP_DIR}/${model_name}"
    tar -czf "../${model_name}-model.tar.gz" .
    cd - > /dev/null
    
    # Upload to S3
    echo "⬆️  Uploading ${model_name} model to S3..."
    aws s3 cp "${TEMP_DIR}/${model_name}-model.tar.gz" "s3://${S3_BUCKET}/models/${model_name}-model.tar.gz" \
        --region "${AWS_REGION}"
    
    echo "✅ ${model_name} model uploaded successfully"
}

# Create S3 bucket if it doesn't exist
echo "🪣 Checking S3 bucket..."
if ! aws s3 ls "s3://${S3_BUCKET}" > /dev/null 2>&1; then
    echo "Creating S3 bucket: ${S3_BUCKET}"
    if [ "${AWS_REGION}" = "us-east-1" ]; then
        aws s3 mb "s3://${S3_BUCKET}"
    else
        aws s3 mb "s3://${S3_BUCKET}" --region "${AWS_REGION}"
    fi
    
    # Enable versioning
    aws s3api put-bucket-versioning \
        --bucket "${S3_BUCKET}" \
        --versioning-configuration Status=Enabled \
        --region "${AWS_REGION}"
    
    # Enable encryption
    aws s3api put-bucket-encryption \
        --bucket "${S3_BUCKET}" \
        --server-side-encryption-configuration '{
            "Rules": [
                {
                    "ApplyServerSideEncryptionByDefault": {
                        "SSEAlgorithm": "AES256"
                    }
                }
            ]
        }' \
        --region "${AWS_REGION}"
else
    echo "✅ S3 bucket already exists"
fi

# Package and upload game quality model
if [ -d "sagemaker-models/game-quality-model" ]; then
    package_and_upload_model "game-quality" "sagemaker-models/game-quality-model"
else
    echo "❌ Game quality model directory not found: sagemaker-models/game-quality-model"
    exit 1
fi

# Package and upload engagement model
if [ -d "sagemaker-models/engagement-model" ]; then
    package_and_upload_model "engagement" "sagemaker-models/engagement-model"
else
    echo "❌ Engagement model directory not found: sagemaker-models/engagement-model"
    exit 1
fi

# Deploy Terraform infrastructure
echo "🏗️  Deploying SageMaker infrastructure with Terraform..."
cd terraform

# Initialize Terraform if needed
if [ ! -d ".terraform" ]; then
    echo "Initializing Terraform..."
    terraform init
fi

# Plan deployment
echo "Planning Terraform deployment..."
terraform plan \
    -var="project_name=${PROJECT_NAME}" \
    -var="environment=${ENVIRONMENT}" \
    -var="aws_region=${AWS_REGION}" \
    -out=tfplan

# Apply deployment
echo "Applying Terraform deployment..."
terraform apply tfplan

# Get outputs
echo "📋 Getting deployment outputs..."
GAME_QUALITY_ENDPOINT=$(terraform output -raw game_quality_endpoint_name 2>/dev/null || echo "")
ENGAGEMENT_ENDPOINT=$(terraform output -raw engagement_endpoint_name 2>/dev/null || echo "")
SAGEMAKER_DOMAIN_ID=$(terraform output -raw sagemaker_domain_id 2>/dev/null || echo "")

cd ..

# Wait for endpoints to be in service
echo "⏳ Waiting for SageMaker endpoints to be in service..."
wait_for_endpoint() {
    local endpoint_name=$1
    local max_wait=1800  # 30 minutes
    local wait_time=0
    
    if [ -z "${endpoint_name}" ]; then
        echo "⚠️  Endpoint name not provided, skipping wait"
        return 0
    fi
    
    echo "Waiting for endpoint: ${endpoint_name}"
    
    while [ ${wait_time} -lt ${max_wait} ]; do
        status=$(aws sagemaker describe-endpoint \
            --endpoint-name "${endpoint_name}" \
            --region "${AWS_REGION}" \
            --query 'EndpointStatus' \
            --output text 2>/dev/null || echo "NotFound")
        
        if [ "${status}" = "InService" ]; then
            echo "✅ Endpoint ${endpoint_name} is in service"
            return 0
        elif [ "${status}" = "Failed" ]; then
            echo "❌ Endpoint ${endpoint_name} failed to deploy"
            return 1
        else
            echo "⏳ Endpoint ${endpoint_name} status: ${status} (waiting...)"
            sleep 30
            wait_time=$((wait_time + 30))
        fi
    done
    
    echo "⏰ Timeout waiting for endpoint ${endpoint_name}"
    return 1
}

# Wait for both endpoints
if [ -n "${GAME_QUALITY_ENDPOINT}" ]; then
    wait_for_endpoint "${GAME_QUALITY_ENDPOINT}"
fi

if [ -n "${ENGAGEMENT_ENDPOINT}" ]; then
    wait_for_endpoint "${ENGAGEMENT_ENDPOINT}"
fi

# Test endpoints
echo "🧪 Testing SageMaker endpoints..."
test_endpoint() {
    local endpoint_name=$1
    local test_payload=$2
    
    if [ -z "${endpoint_name}" ]; then
        echo "⚠️  Endpoint name not provided, skipping test"
        return 0
    fi
    
    echo "Testing endpoint: ${endpoint_name}"
    
    # Create temporary test file
    echo "${test_payload}" > "${TEMP_DIR}/test_payload.json"
    
    # Invoke endpoint
    aws sagemaker-runtime invoke-endpoint \
        --endpoint-name "${endpoint_name}" \
        --content-type "application/json" \
        --accept "application/json" \
        --body fileb://"${TEMP_DIR}/test_payload.json" \
        --region "${AWS_REGION}" \
        "${TEMP_DIR}/test_response.json" > /dev/null
    
    if [ $? -eq 0 ]; then
        echo "✅ Endpoint ${endpoint_name} test successful"
        echo "Response: $(cat "${TEMP_DIR}/test_response.json" | head -c 200)..."
    else
        echo "❌ Endpoint ${endpoint_name} test failed"
        return 1
    fi
}

# Test game quality endpoint
if [ -n "${GAME_QUALITY_ENDPOINT}" ]; then
    test_endpoint "${GAME_QUALITY_ENDPOINT}" '{
        "code": "const canvas = document.getElementById(\"gameCanvas\"); const ctx = canvas.getContext(\"2d\"); function gameLoop() { ctx.clearRect(0, 0, canvas.width, canvas.height); requestAnimationFrame(gameLoop); } gameLoop();",
        "metrics": {
            "complexity": "simple",
            "timestamp": "'$(date -u +%Y-%m-%dT%H:%M:%SZ)'"
        }
    }'
fi

# Test engagement endpoint
if [ -n "${ENGAGEMENT_ENDPOINT}" ]; then
    test_endpoint "${ENGAGEMENT_ENDPOINT}" '{
        "features": {
            "gameType": "platformer",
            "complexity": "medium",
            "interactivity": 5,
            "visualElements": 3,
            "audioElements": 1,
            "mechanics": ["jumping", "collision", "scoring"]
        },
        "user_history": {
            "previousGames": 3,
            "averagePlayTime": 240,
            "preferredGenres": ["platformer"],
            "skillLevel": "intermediate"
        }
    }'
fi

# Create environment variables file
echo "📝 Creating environment variables file..."
cat > ".env.sagemaker" << EOF
# SageMaker Configuration for ${PROJECT_NAME} (${ENVIRONMENT})
# Generated on $(date)

SAGEMAKER_GAME_QUALITY_ENDPOINT=${GAME_QUALITY_ENDPOINT}
SAGEMAKER_ENGAGEMENT_ENDPOINT=${ENGAGEMENT_ENDPOINT}
SAGEMAKER_DOMAIN_ID=${SAGEMAKER_DOMAIN_ID}
SAGEMAKER_REGION=${AWS_REGION}
SAGEMAKER_S3_BUCKET=${S3_BUCKET}
EOF

echo "✅ Environment variables saved to .env.sagemaker"

# Cleanup
echo "🧹 Cleaning up temporary files..."
rm -rf "${TEMP_DIR}"

echo ""
echo "🎉 SageMaker deployment completed successfully!"
echo ""
echo "📋 Summary:"
echo "  - Game Quality Endpoint: ${GAME_QUALITY_ENDPOINT:-Not deployed}"
echo "  - Engagement Endpoint: ${ENGAGEMENT_ENDPOINT:-Not deployed}"
echo "  - SageMaker Domain: ${SAGEMAKER_DOMAIN_ID:-Not created}"
echo "  - S3 Bucket: ${S3_BUCKET}"
echo ""
echo "🔧 Next steps:"
echo "  1. Update your Lambda environment variables with the endpoint names"
echo "  2. Test the integration using the enhanced agent orchestrator"
echo "  3. Monitor endpoint performance in CloudWatch"
echo ""
echo "💡 Environment variables have been saved to .env.sagemaker"
echo "   Source this file or copy the values to your deployment configuration."