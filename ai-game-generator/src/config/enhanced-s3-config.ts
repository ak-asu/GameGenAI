// Enhanced S3 Storage Configuration
// Task 8: S3 integration configuration with advanced features

import type { 
  EnhancedStorageConfig,
  StorageSecurityConfig,
  PerformanceConfig 
} from '../services/storage/EnhancedS3StorageService';

interface LifecyclePolicyConfig {
  id: string;
  prefix: string;
  enabled: boolean;
  transitions: Array<{
    days: number;
    storageClass: string;
  }>;
  expiration?: {
    days: number;
  };
  noncurrentVersionExpiration?: {
    days: number;
  };
}

// Default lifecycle policies for cost optimization
export const defaultLifecyclePolicies: LifecyclePolicyConfig[] = [
  {
    id: 'game_data_lifecycle',
    prefix: 'games/',
    enabled: true,
    transitions: [
      {
        days: 30,
        storageClass: 'STANDARD_IA'
      },
      {
        days: 90,
        storageClass: 'GLACIER'
      },
      {
        days: 365,
        storageClass: 'DEEP_ARCHIVE'
      }
    ],
    noncurrentVersionExpiration: {
      days: 730 // Keep versions for 2 years
    }
  },
  {
    id: 'session_data_lifecycle',
    prefix: 'sessions/',
    enabled: true,
    transitions: [
      {
        days: 7,
        storageClass: 'STANDARD_IA'
      },
      {
        days: 30,
        storageClass: 'GLACIER'
      }
    ],
    expiration: {
      days: 90 // Sessions expire after 90 days
    },
    noncurrentVersionExpiration: {
      days: 30
    }
  },
  {
    id: 'archive_data_lifecycle',
    prefix: 'archives/',
    enabled: true,
    transitions: [
      {
        days: 1,
        storageClass: 'GLACIER'
      },
      {
        days: 30,
        storageClass: 'DEEP_ARCHIVE'
      }
    ]
  },
  {
    id: 'backup_data_lifecycle',
    prefix: 'backups/',
    enabled: true,
    transitions: [
      {
        days: 30,
        storageClass: 'GLACIER'
      }
    ],
    expiration: {
      days: 2555 // 7 years retention for backups
    }
  },
  {
    id: 'model_artifacts_lifecycle',
    prefix: 'models/',
    enabled: true,
    transitions: [
      {
        days: 90,
        storageClass: 'STANDARD_IA'
      },
      {
        days: 180,
        storageClass: 'GLACIER'
      }
    ],
    noncurrentVersionExpiration: {
      days: 1095 // Keep model versions for 3 years
    }
  }
];

// Enhanced S3 configuration factory
export function createEnhancedS3Config(
  environment: 'development' | 'staging' | 'production' = 'development'
): EnhancedStorageConfig {
  const baseConfig = {
    region: process.env.AWS_REGION || 'us-east-1',
    kmsKeyId: process.env.S3_KMS_KEY_ID,
    enableIntelligentTiering: true,
    enableVersioning: true,
    enableEncryption: true,
    lifecyclePolicies: defaultLifecyclePolicies,
    monitoringEnabled: true,
    compressionEnabled: true,
    multipartThreshold: 100 * 1024 * 1024, // 100MB
    presignedUrlExpiry: 3600 // 1 hour
  };

  switch (environment) {
    case 'development':
      return {
        ...baseConfig,
        bucketName: process.env.S3_GAME_STORAGE_BUCKET_DEV || 'ai-game-generator-dev',
        modelArtifactsBucket: process.env.S3_MODEL_ARTIFACTS_BUCKET_DEV || 'ai-game-generator-models-dev',
        enableIntelligentTiering: false, // Disable for dev to save costs
        lifecyclePolicies: defaultLifecyclePolicies.map(policy => ({
          ...policy,
          transitions: policy.transitions.map((t: any) => ({ ...t, days: Math.max(1, Math.floor(t.days / 10)) }))
        }))
      };

    case 'staging':
      return {
        ...baseConfig,
        bucketName: process.env.S3_GAME_STORAGE_BUCKET_STAGING || 'ai-game-generator-staging',
        modelArtifactsBucket: process.env.S3_MODEL_ARTIFACTS_BUCKET_STAGING || 'ai-game-generator-models-staging',
        lifecyclePolicies: defaultLifecyclePolicies.map(policy => ({
          ...policy,
          transitions: policy.transitions.map((t: any) => ({ ...t, days: Math.max(1, Math.floor(t.days / 2)) }))
        }))
      };

    case 'production':
      return {
        ...baseConfig,
        bucketName: process.env.S3_GAME_STORAGE_BUCKET || 'ai-game-generator-prod',
        modelArtifactsBucket: process.env.S3_MODEL_ARTIFACTS_BUCKET || 'ai-game-generator-models-prod',
        multipartThreshold: 50 * 1024 * 1024, // 50MB for production
        presignedUrlExpiry: 1800 // 30 minutes for production
      };

    default:
      return {
        ...baseConfig,
        bucketName: 'ai-game-generator-default',
        modelArtifactsBucket: 'ai-game-generator-models-default'
      };
  }
}

// Security configuration presets
export const securityConfigs: Record<string, StorageSecurityConfig> = {
  development: {
    encryptionAtRest: false,
    encryptionInTransit: true,
    kmsKeyRotation: false,
    accessLogging: false,
    auditTrail: false,
    dataClassification: 'internal'
  },
  staging: {
    encryptionAtRest: true,
    encryptionInTransit: true,
    kmsKeyRotation: true,
    accessLogging: true,
    auditTrail: true,
    dataClassification: 'internal'
  },
  production: {
    encryptionAtRest: true,
    encryptionInTransit: true,
    kmsKeyRotation: true,
    accessLogging: true,
    auditTrail: true,
    dataClassification: 'confidential'
  }
};

// Performance configuration presets
export const performanceConfigs: Record<string, PerformanceConfig> = {
  development: {
    multipartUploadThreshold: 100 * 1024 * 1024, // 100MB
    multipartChunkSize: 10 * 1024 * 1024, // 10MB
    maxConcurrentUploads: 2,
    transferAcceleration: false,
    requestPayer: 'BucketOwner',
    cacheControl: 'max-age=3600' // 1 hour
  },
  staging: {
    multipartUploadThreshold: 75 * 1024 * 1024, // 75MB
    multipartChunkSize: 8 * 1024 * 1024, // 8MB
    maxConcurrentUploads: 3,
    transferAcceleration: false,
    requestPayer: 'BucketOwner',
    cacheControl: 'max-age=86400' // 1 day
  },
  production: {
    multipartUploadThreshold: 50 * 1024 * 1024, // 50MB
    multipartChunkSize: 5 * 1024 * 1024, // 5MB
    maxConcurrentUploads: 5,
    transferAcceleration: true,
    requestPayer: 'BucketOwner',
    cacheControl: 'max-age=31536000' // 1 year
  }
};

// Environment variable validation
export function validateS3Environment(): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  
  const requiredVars = [
    'AWS_REGION',
    'S3_GAME_STORAGE_BUCKET',
    'S3_MODEL_ARTIFACTS_BUCKET'
  ];

  // Optional environment variables for reference
  // const optionalVars = [
  //   'S3_KMS_KEY_ID',
  //   'S3_GAME_STORAGE_BUCKET_DEV',
  //   'S3_GAME_STORAGE_BUCKET_STAGING',
  //   'S3_MODEL_ARTIFACTS_BUCKET_DEV',
  //   'S3_MODEL_ARTIFACTS_BUCKET_STAGING'
  // ];

  for (const varName of requiredVars) {
    if (!process.env[varName]) {
      errors.push(`Missing required environment variable: ${varName}`);
    }
  }

  // Validate bucket naming conventions
  const bucketNameRegex = /^[a-z0-9][a-z0-9-]*[a-z0-9]$/;
  const buckets = [
    process.env.S3_GAME_STORAGE_BUCKET,
    process.env.S3_MODEL_ARTIFACTS_BUCKET
  ].filter(Boolean);

  for (const bucket of buckets) {
    if (bucket && !bucketNameRegex.test(bucket)) {
      errors.push(`Invalid bucket name format: ${bucket}`);
    }
  }

  return {
    valid: errors.length === 0,
    errors
  };
}

// Configuration helper functions
export function getS3ConfigForEnvironment(env?: string): EnhancedStorageConfig {
  const environment = (env || process.env.NODE_ENV || 'development') as 'development' | 'staging' | 'production';
  return createEnhancedS3Config(environment);
}

export function getSecurityConfigForEnvironment(env?: string): StorageSecurityConfig {
  const environment = env || process.env.NODE_ENV || 'development';
  return securityConfigs[environment] || securityConfigs.development;
}

export function getPerformanceConfigForEnvironment(env?: string): PerformanceConfig {
  const environment = env || process.env.NODE_ENV || 'development';
  return performanceConfigs[environment] || performanceConfigs.development;
}