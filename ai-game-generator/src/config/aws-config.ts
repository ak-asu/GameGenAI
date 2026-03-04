// AWS SDK Configuration

import { BedrockClient } from '@aws-sdk/client-bedrock';
import { BedrockRuntimeClient } from '@aws-sdk/client-bedrock-runtime';
import { S3Client } from '@aws-sdk/client-s3';

// AWS Configuration interface
export interface AWSConfig {
  region: string;
  credentials?: {
    accessKeyId: string;
    secretAccessKey: string;
  };
}

// Environment variables with defaults
const AWS_REGION = import.meta.env.AWS_REGION || 'us-east-1';
const AWS_ACCESS_KEY_ID = import.meta.env.AWS_ACCESS_KEY_ID;
const AWS_SECRET_ACCESS_KEY = import.meta.env.AWS_SECRET_ACCESS_KEY;

// AWS Configuration
export const awsConfig: AWSConfig = {
  region: AWS_REGION,
  ...(AWS_ACCESS_KEY_ID && AWS_SECRET_ACCESS_KEY && {
    credentials: {
      accessKeyId: AWS_ACCESS_KEY_ID,
      secretAccessKey: AWS_SECRET_ACCESS_KEY,
    },
  }),
};

// Bedrock Client Configuration
export const bedrockClient = new BedrockClient(awsConfig);
export const bedrockRuntimeClient = new BedrockRuntimeClient(awsConfig);

// S3 Client Configuration
export const s3Client = new S3Client(awsConfig);

// Bedrock Model IDs
export const BEDROCK_MODELS = {
  NOVA_PRO: import.meta.env.NOVA_PRO_MODEL_ID || 'amazon.nova-pro-v1:0',
  NOVA_LITE: import.meta.env.NOVA_LITE_MODEL_ID || 'amazon.nova-lite-v1:0',
} as const;

// API Configuration
export const API_CONFIG = {
  BASE_URL: import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api',
  WS_URL: import.meta.env.VITE_WS_URL || 'ws://localhost:3000/ws',
  GATEWAY_URL: import.meta.env.API_GATEWAY_URL,
  WEBSOCKET_URL: import.meta.env.WEBSOCKET_URL,
} as const;

// S3 Configuration
export const S3_CONFIG = {
  BUCKET_NAME: import.meta.env.S3_BUCKET_NAME || 'ai-game-generator-assets',
  REGION: import.meta.env.S3_REGION || 'us-east-1',
} as const;

// Application Configuration
export const APP_CONFIG = {
  NAME: import.meta.env.VITE_APP_NAME || 'AI Game Generator',
  DEBUG: import.meta.env.VITE_DEBUG === 'true',
  NODE_ENV: import.meta.env.NODE_ENV || 'development',
} as const;