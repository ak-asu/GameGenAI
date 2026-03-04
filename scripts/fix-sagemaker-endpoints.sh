#!/bin/bash

# Fix SageMaker Endpoints - Quick deployment script
# This script fixes the failed SageMaker endpoints by properly packaging and deploying models

set -e

# Configuration
AWS_REGION="${AWS_REGION:-us-east-1}"
PROJECT_NAME="ai-game-generator"
S3_BUCKET="${PROJECT_NAME}-sagemaker-models-$(date +%s)"

echo "🔧 Fixing SageMaker endpoints for ${PROJECT_NAME}"
echo "Region: ${AWS_REGION}"
echo "S3 Bucket: ${S3_BUCKET}"

# Check AWS CLI
if ! aws sts get-caller-identity > /dev/null 2>&1; then
    echo "❌ AWS CLI not configured. Please run 'aws configure' first."
    exit 1
fi

# Create S3 bucket for model artifacts
echo "🪣 Creating S3 bucket for model artifacts..."
if [ "${AWS_REGION}" = "us-east-1" ]; then
    aws s3 mb "s3://${S3_BUCKET}"
else
    aws s3 mb "s3://${S3_BUCKET}" --region "${AWS_REGION}"
fi

# Enable versioning and encryption
aws s3api put-bucket-versioning \
    --bucket "${S3_BUCKET}" \
    --versioning-configuration Status=Enabled \
    --region "${AWS_REGION}"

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

# Function to package and upload model
package_model() {
    local model_name=$1
    local model_dir=$2
    
    echo "📦 Packaging ${model_name} model..."
    
    # Create temporary directory
    temp_dir=$(mktemp -d)
    
    # Copy model files
    cp -r "${model_dir}"/* "${temp_dir}/"
    
    # Create model.tar.gz
    cd "${temp_dir}"
    tar -czf "${model_name}-model.tar.gz" .
    
    # Upload to S3
    echo "⬆️  Uploading ${model_name} model to S3..."
    aws s3 cp "${model_name}-model.tar.gz" "s3://${S3_BUCKET}/${model_name}-model.tar.gz" \
        --region "${AWS_REGION}"
    
    # Cleanup
    cd - > /dev/null
    rm -rf "${temp_dir}"
    
    echo "✅ ${model_name} model packaged and uploaded"
    echo "s3://${S3_BUCKET}/${model_name}-model.tar.gz"
}

# Package both models
package_model "game-quality" "sagemaker-models/game-quality-model"
package_model "engagement" "sagemaker-models/engagement-model"

# Delete existing failed endpoints
echo "🗑️  Deleting failed endpoints..."
aws sagemaker delete-endpoint \
    --endpoint-name "ai-game-quality-endpoint-v2" \
    --region "${AWS_REGION}" || echo "Quality endpoint already deleted or doesn't exist"

aws sagemaker delete-endpoint \
    --endpoint-name "ai-game-engagement-endpoint-v2" \
    --region "${AWS_REGION}" || echo "Engagement endpoint already deleted or doesn't exist"

# Wait a bit for deletion
echo "⏳ Waiting for endpoint deletion..."
sleep 30

# Delete endpoint configurations
aws sagemaker delete-endpoint-config \
    --endpoint-config-name "ai-game-quality-config-v2" \
    --region "${AWS_REGION}" || echo "Quality config already deleted or doesn't exist"

aws sagemaker delete-endpoint-config \
    --endpoint-config-name "ai-game-engagement-config-v2" \
    --region "${AWS_REGION}" || echo "Engagement config already deleted or doesn't exist"

# Delete models
aws sagemaker delete-model \
    --model-name "ai-game-quality-model-v2" \
    --region "${AWS_REGION}" || echo "Quality model already deleted or doesn't exist"

aws sagemaker delete-model \
    --model-name "ai-game-engagement-model-v2" \
    --region "${AWS_REGION}" || echo "Engagement model already deleted or doesn't exist"

echo "⏳ Waiting for cleanup to complete..."
sleep 30

# Create execution role if it doesn't exist
ROLE_NAME="SageMakerExecutionRole-${PROJECT_NAME}"
ROLE_ARN=""

if aws iam get-role --role-name "${ROLE_NAME}" > /dev/null 2>&1; then
    echo "✅ Using existing IAM role: ${ROLE_NAME}"
    ROLE_ARN=$(aws iam get-role --role-name "${ROLE_NAME}" --query 'Role.Arn' --output text)
else
    echo "🔐 Creating IAM role for SageMaker..."
    
    # Create trust policy
    cat > /tmp/trust-policy.json << EOF
{
    "Version": "2012-10-17",
    "Statement": [
        {
            "Effect": "Allow",
            "Principal": {
                "Service": "sagemaker.amazonaws.com"
            },
            "Action": "sts:AssumeRole"
        }
    ]
}
EOF

    # Create role
    aws iam create-role \
        --role-name "${ROLE_NAME}" \
        --assume-role-policy-document file:///tmp/trust-policy.json \
        --region "${AWS_REGION}"
    
    # Attach policies
    aws iam attach-role-policy \
        --role-name "${ROLE_NAME}" \
        --policy-arn "arn:aws:iam::aws:policy/AmazonSageMakerFullAccess"
    
    aws iam attach-role-policy \
        --role-name "${ROLE_NAME}" \
        --policy-arn "arn:aws:iam::aws:policy/AmazonS3FullAccess"
    
    # Wait for role propagation
    echo "⏳ Waiting for IAM role propagation..."
    sleep 60
    
    ROLE_ARN=$(aws iam get-role --role-name "${ROLE_NAME}" --query 'Role.Arn' --output text)
    
    # Cleanup temp file
    rm -f /tmp/trust-policy.json
fi

echo "📋 Using IAM Role: ${ROLE_ARN}"

# Function to create and deploy model
deploy_model() {
    local model_name=$1
    local model_s3_path=$2
    local timestamp=$(date +%Y%m%d%H%M%S)
    
    echo "🚀 Deploying ${model_name} model..."
    
    # Create model
    aws sagemaker create-model \
        --model-name "${model_name}-model-${timestamp}" \
        --primary-container '{
            "Image": "763104351884.dkr.ecr.'${AWS_REGION}'.amazonaws.com/sklearn-inference:1.2-1-cpu-py3",
            "ModelDataUrl": "'${model_s3_path}'",
            "Environment": {
                "SAGEMAKER_PROGRAM": "inference.py",
                "SAGEMAKER_SUBMIT_DIRECTORY": "'${model_s3_path}'"
            }
        }' \
        --execution-role-arn "${ROLE_ARN}" \
        --region "${AWS_REGION}"
    
    # Create endpoint configuration
    aws sagemaker create-endpoint-config \
        --endpoint-config-name "${model_name}-config-${timestamp}" \
        --production-variants '[
            {
                "VariantName": "primary",
                "ModelName": "'${model_name}'-model-'${timestamp}'",
                "InitialInstanceCount": 1,
                "InstanceType": "ml.t2.medium",
                "InitialVariantWeight": 1.0
            }
        ]' \
        --region "${AWS_REGION}"
    
    # Create endpoint
    aws sagemaker create-endpoint \
        --endpoint-name "${model_name}-endpoint-${timestamp}" \
        --endpoint-config-name "${model_name}-config-${timestamp}" \
        --region "${AWS_REGION}"
    
    echo "✅ ${model_name} deployment initiated"
    echo "Endpoint name: ${model_name}-endpoint-${timestamp}"
}

# Deploy both models
deploy_model "ai-game-quality" "s3://${S3_BUCKET}/game-quality-model.tar.gz"
deploy_model "ai-game-engagement" "s3://${S3_BUCKET}/engagement-model.tar.gz"

# Wait for endpoints to be in service
echo "⏳ Waiting for endpoints to be in service (this may take 10-15 minutes)..."

wait_for_endpoint() {
    local endpoint_name=$1
    local max_wait=1800  # 30 minutes
    local wait_time=0
    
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
            # Show failure reason
            aws sagemaker describe-endpoint \
                --endpoint-name "${endpoint_name}" \
                --region "${AWS_REGION}" \
                --query 'FailureReason' \
                --output text
            return 1
        else
            echo "⏳ Endpoint ${endpoint_name} status: ${status} (waiting...)"
            sleep 60
            wait_time=$((wait_time + 60))
        fi
    done
    
    echo "⏰ Timeout waiting for endpoint ${endpoint_name}"
    return 1
}

# Get the new endpoint names
TIMESTAMP=$(date +%Y%m%d%H%M%S)
QUALITY_ENDPOINT="ai-game-quality-endpoint-${TIMESTAMP}"
ENGAGEMENT_ENDPOINT="ai-game-engagement-endpoint-${TIMESTAMP}"

# Wait for both endpoints
wait_for_endpoint "${QUALITY_ENDPOINT}" &
wait_for_endpoint "${ENGAGEMENT_ENDPOINT}" &
wait

# Test endpoints
echo "🧪 Testing endpoints..."

test_endpoint() {
    local endpoint_name=$1
    local test_payload=$2
    
    echo "Testing endpoint: ${endpoint_name}"
    
    # Create temporary test file
    echo "${test_payload}" > /tmp/test_payload.json
    
    # Invoke endpoint
    if aws sagemaker-runtime invoke-endpoint \
        --endpoint-name "${endpoint_name}" \
        --content-type "application/json" \
        --accept "application/json" \
        --body fileb:///tmp/test_payload.json \
        --region "${AWS_REGION}" \
        /tmp/test_response.json > /dev/null 2>&1; then
        
        echo "✅ Endpoint ${endpoint_name} test successful"
        echo "Response: $(cat /tmp/test_response.json | head -c 200)..."
    else
        echo "❌ Endpoint ${endpoint_name} test failed"
        return 1
    fi
    
    # Cleanup
    rm -f /tmp/test_payload.json /tmp/test_response.json
}

# Test quality endpoint
test_endpoint "${QUALITY_ENDPOINT}" '{
    "code": "const canvas = document.getElementById(\"gameCanvas\"); const ctx = canvas.getContext(\"2d\"); function gameLoop() { ctx.clearRect(0, 0, canvas.width, canvas.height); requestAnimationFrame(gameLoop); } gameLoop();",
    "metrics": {
        "complexity": "simple",
        "timestamp": "'$(date -u +%Y-%m-%dT%H:%M:%SZ)'"
    }
}'

# Test engagement endpoint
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

# Update environment variables
echo "📝 Creating updated environment variables..."
cat > ".env.sagemaker.new" << EOF
# Updated SageMaker Configuration
# Generated on $(date)

SAGEMAKER_GAME_QUALITY_ENDPOINT=${QUALITY_ENDPOINT}
SAGEMAKER_ENGAGEMENT_ENDPOINT=${ENGAGEMENT_ENDPOINT}
SAGEMAKER_REGION=${AWS_REGION}
SAGEMAKER_S3_BUCKET=${S3_BUCKET}
SAGEMAKER_EXECUTION_ROLE=${ROLE_ARN}
EOF

echo ""
echo "🎉 SageMaker endpoints fixed successfully!"
echo ""
echo "📋 New Endpoint Names:"
echo "  - Game Quality: ${QUALITY_ENDPOINT}"
echo "  - Engagement: ${ENGAGEMENT_ENDPOINT}"
echo ""
echo "🔧 Next steps:"
echo "  1. Update your .env file with the new endpoint names:"
echo "     SAGEMAKER_GAME_QUALITY_ENDPOINT=${QUALITY_ENDPOINT}"
echo "     SAGEMAKER_ENGAGEMENT_ENDPOINT=${ENGAGEMENT_ENDPOINT}"
echo "  2. Restart your application to use the new endpoints"
echo "  3. Run your integration tests again"
echo ""
echo "💡 Environment variables have been saved to .env.sagemaker.new"
echo "   You can source this file or copy the values to your main .env file."