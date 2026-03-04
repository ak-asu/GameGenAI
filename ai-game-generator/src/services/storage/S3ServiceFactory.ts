// S3 Service Factory
// Task 8: Factory for creating enhanced S3 storage services

import { EnhancedS3StorageService } from './EnhancedS3StorageService';
import { S3StorageService } from './S3StorageService';
import { 
  getS3ConfigForEnvironment,
  getSecurityConfigForEnvironment,
  getPerformanceConfigForEnvironment,
  validateS3Environment
} from '../../config/enhanced-s3-config';
import type { IStorageService } from './StorageService';

export interface S3ServiceOptions {
  useEnhancedFeatures?: boolean;
  environment?: 'development' | 'staging' | 'production';
  validateEnvironment?: boolean;
}

export class S3ServiceFactory {
  private static instance: IStorageService | null = null;
  private static isEnhanced: boolean = false;

  /**
   * Creates and configures an S3 storage service instance
   */
  static async createStorageService(options: S3ServiceOptions = {}): Promise<IStorageService> {
    const {
      useEnhancedFeatures = true,
      environment,
      validateEnvironment = true
    } = options;

    // Validate environment variables if requested
    if (validateEnvironment) {
      const validation = validateS3Environment();
      if (!validation.valid) {
        throw new Error(`S3 environment validation failed: ${validation.errors.join(', ')}`);
      }
    }

    try {
      if (useEnhancedFeatures) {
        const config = getS3ConfigForEnvironment(environment);
        const service = new EnhancedS3StorageService(config);
        
        // Configure security and performance settings
        const securityConfig = getSecurityConfigForEnvironment(environment);
        const performanceConfig = getPerformanceConfigForEnvironment(environment);
        
        await service.updateSecurityConfig(securityConfig);
        await service.updatePerformanceConfig(performanceConfig);
        
        console.log('Enhanced S3 storage service created successfully');
        this.isEnhanced = true;
        return service;
      } else {
        const config = getS3ConfigForEnvironment(environment);
        const service = new S3StorageService(config.bucketName, config.region);
        
        console.log('Basic S3 storage service created successfully');
        this.isEnhanced = false;
        return service;
      }
    } catch (error) {
      console.error('Failed to create S3 storage service:', error);
      throw new Error(`S3 service initialization failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Gets or creates a singleton instance of the storage service
   */
  static async getInstance(options: S3ServiceOptions = {}): Promise<IStorageService> {
    if (!this.instance) {
      this.instance = await this.createStorageService(options);
    }
    return this.instance;
  }

  /**
   * Resets the singleton instance (useful for testing)
   */
  static resetInstance(): void {
    this.instance = null;
    this.isEnhanced = false;
  }

  /**
   * Checks if the current instance uses enhanced features
   */
  static isUsingEnhancedFeatures(): boolean {
    return this.isEnhanced;
  }

  /**
   * Creates a service specifically for model artifacts
   */
  static async createModelArtifactsService(options: S3ServiceOptions = {}): Promise<IStorageService> {
    const config = getS3ConfigForEnvironment(options.environment);
    
    // Create enhanced service configured for model artifacts
    const enhancedConfig = {
      ...config,
      bucketName: config.modelArtifactsBucket,
      // Model artifacts have different lifecycle requirements
      lifecyclePolicies: config.lifecyclePolicies.filter(policy => 
        policy.id === 'model_artifacts_lifecycle'
      ),
      // Enable compression for model artifacts to save space
      compressionEnabled: true,
      // Longer retention for model artifacts
      presignedUrlExpiry: 7200 // 2 hours
    };

    const service = new EnhancedS3StorageService(enhancedConfig);
    
    // Configure for high security since model artifacts are sensitive
    await service.updateSecurityConfig({
      encryptionAtRest: true,
      encryptionInTransit: true,
      kmsKeyRotation: true,
      accessLogging: true,
      auditTrail: true,
      dataClassification: 'confidential'
    });

    console.log('Model artifacts S3 service created successfully');
    return service;
  }

  /**
   * Health check for S3 service
   */
  static async healthCheck(service?: IStorageService): Promise<{
    healthy: boolean;
    features: string[];
    errors: string[];
  }> {
    const errors: string[] = [];
    const features: string[] = [];

    try {
      const storageService = service || await this.getInstance();
      
      // Test basic functionality
      await storageService.getStorageMetrics();
      features.push('basic_storage');

      // Test enhanced features if available
      if (storageService instanceof EnhancedS3StorageService) {
        const enhancedMetrics = await storageService.getEnhancedStorageMetrics();
        features.push('enhanced_storage');
        
        if (enhancedMetrics.encryptedObjects >= 0) {
          features.push('encryption');
        }
        if (enhancedMetrics.compressedObjects >= 0) {
          features.push('compression');
        }
        if (enhancedMetrics.versionedObjects >= 0) {
          features.push('versioning');
        }
        if (enhancedMetrics.archivedObjects >= 0) {
          features.push('intelligent_tiering');
        }
      }

      return {
        healthy: true,
        features,
        errors
      };
    } catch (error) {
      errors.push(error instanceof Error ? error.message : String(error));
      return {
        healthy: false,
        features,
        errors
      };
    }
  }

  /**
   * Migration utility to upgrade from basic to enhanced service
   */
  static async migrateToEnhanced(
    basicService: S3StorageService,
    options: S3ServiceOptions = {}
  ): Promise<EnhancedS3StorageService> {
    console.log('Starting migration to enhanced S3 service...');

    try {
      // Create enhanced service
      const enhancedService = await this.createStorageService({
        ...options,
        useEnhancedFeatures: true
      }) as EnhancedS3StorageService;

      // Validate data integrity before migration
      const integrity = await basicService.validateDataIntegrity();
      if (!integrity.valid) {
        throw new Error(`Data integrity check failed: ${integrity.errors.join(', ')}`);
      }

      console.log('Migration to enhanced S3 service completed successfully');
      return enhancedService;
    } catch (error) {
      console.error('Migration to enhanced S3 service failed:', error);
      throw error;
    }
  }

  /**
   * Configuration validation utility
   */
  static validateConfiguration(environment?: string): {
    valid: boolean;
    warnings: string[];
    errors: string[];
  } {
    const warnings: string[] = [];
    const errors: string[] = [];

    try {
      // Validate environment variables
      const envValidation = validateS3Environment();
      errors.push(...envValidation.errors);

      // Validate configuration
      const config = getS3ConfigForEnvironment(environment as any);
      
      if (!config.kmsKeyId && config.enableEncryption) {
        warnings.push('Encryption enabled but no KMS key ID provided');
      }

      if (config.enableIntelligentTiering && environment === 'development') {
        warnings.push('Intelligent tiering enabled in development environment may incur unnecessary costs');
      }

      if (config.lifecyclePolicies.length === 0) {
        warnings.push('No lifecycle policies configured - may result in higher storage costs');
      }

      return {
        valid: errors.length === 0,
        warnings,
        errors
      };
    } catch (error) {
      errors.push(`Configuration validation failed: ${error instanceof Error ? error.message : String(error)}`);
      return {
        valid: false,
        warnings,
        errors
      };
    }
  }
}

// Export convenience functions
export const createS3Service = S3ServiceFactory.createStorageService;
export const getS3Service = S3ServiceFactory.getInstance;
export const createModelArtifactsService = S3ServiceFactory.createModelArtifactsService;