#!/bin/bash

# AI Game Generator Backend Destruction Script

set -e

echo "🗑️ Starting AI Game Generator Backend Destruction"

# Confirm destruction
read -p "Are you sure you want to destroy the AI Game Generator infrastructure? This cannot be undone. (y/N): " -n 1 -r
echo
if [[ ! $REPLY =~ ^[Yy]$ ]]; then
    echo "❌ Destruction cancelled."
    exit 1
fi

# Destroy the stack
echo "🗑️ Destroying CDK stack..."
cdk destroy --force

echo "✅ Infrastructure destroyed successfully!"
echo ""
echo "⚠️ Note: Some resources like S3 buckets may have been retained for safety."
echo "   Check the AWS Console to manually delete any remaining resources if needed."