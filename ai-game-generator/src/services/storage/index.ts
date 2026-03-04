// Storage services exports

export type { IStorageService, StorageServiceError, StorageErrorCodes } from './StorageService';
export { S3StorageService } from './S3StorageService';
export { 
  EnhancedS3StorageService,
  type EnhancedStorageConfig,
  type S3ObjectMetadata,
  type StorageSecurityConfig,
  type PerformanceConfig
} from './EnhancedS3StorageService';
export { 
  S3ServiceFactory,
  createS3Service,
  getS3Service,
  createModelArtifactsService,
  type S3ServiceOptions
} from './S3ServiceFactory';
export { SessionManager, type SessionManagerConfig } from './SessionManager';
export { CleanupService, type CleanupReport, type CleanupSchedule } from './CleanupService';

// Re-export storage types
export type {
  GameVersion,
  GameVersionMetadata,
  StoredSession,
  SessionMetadata,
  GameArchive,
  StoragePolicy,
  StorageMetrics,
  BackupInfo
} from '../../types/storage-models';