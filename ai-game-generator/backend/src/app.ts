#!/usr/bin/env node
import 'source-map-support/register';
import * as cdk from 'aws-cdk-lib';
import { AiGameGeneratorStack } from './stacks/ai-game-generator-stack';
import { AmazonQIntegrationStack } from './stacks/amazon-q-integration-stack';

const app = new cdk.App();

// Environment configuration
// CDK_DEFAULT_ACCOUNT must be set (e.g., via `aws sts get-caller-identity`)
if (!process.env.CDK_DEFAULT_ACCOUNT) {
  throw new Error('CDK_DEFAULT_ACCOUNT environment variable must be set. Run: export CDK_DEFAULT_ACCOUNT=$(aws sts get-caller-identity --query Account --output text)');
}

const env = {
  account: process.env.CDK_DEFAULT_ACCOUNT,
  region: process.env.CDK_DEFAULT_REGION || process.env.AWS_DEFAULT_REGION || 'us-east-1',
};

// Main application stack
new AiGameGeneratorStack(app, 'AiGameGeneratorStack', {
  env,
});

// Amazon Q integration stack
new AmazonQIntegrationStack(app, 'AmazonQIntegrationStack', {
  env,
  amazonQApplicationId: process.env.AMAZON_Q_APPLICATION_ID,
  amazonQUserId: process.env.AMAZON_Q_USER_ID,
});