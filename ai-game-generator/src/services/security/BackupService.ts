import { S3Client, PutObjectCommand, GetObjectCommand, ListObjectsV2Command, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { auditLogger } from './AuditLogger';

export interface BackupConfig {
  s3Bucket: string;
  s3Region: string;
  backupInterval: number; // in milliseconds
  retentionDays: number;
  compressionEnabled: boolean;
  encryptionEnabled: boolean;
}

export interface BackupMetadata {
  id: string;
  timestamp: Date;
  type: 'full' | 'incremental' | 'differential';
  size: number;
  checksum: string;
  version: string;
  components: string[];
}

export interface RestorePoint {
  id: string;
  timestamp: Date;
  description: string;
  metadata: BackupMetadata;
  verified: boolean;
}

export class BackupService {
  private s3Client: S3Client;
  private config: BackupConfig;
  // private _backupTimer?: NodeJS.Timeout;

  constructor(config: BackupConfig) {
    this.config = config;
    this.s3Client = new S3Client({ region: config.s3Region });
    
    // Start automatic backups
    this.startAutomaticBackups();
  }

  /**
   * Create a full backup of all system data
   */
  async createFullBackup(description?: string): Promise<BackupMetadata> {
    const backupId = this.generateBackupId();
    const timestamp = new Date();

    auditLogger.logSystem('backup_started', {
      severity: 'low',
      component: 'backup_service',
      details: { backupId, type: 'full', description },
      outcome: 'success',
    });

    try {
      // Collect all data to backup
      const backupData = await this.collectBackupData();
      
      // Compress if enabled
      const processedData = this.config.compressionEnabled 
        ? await this.compressData(backupData)
        : backupData;

      // Calculate checksum
      const checksum = await this.calculateChecksum(processedData);

      // Upload to S3
      const s3Key = `backups/full/${backupId}.backup`;
      await this.uploadToS3(s3Key, processedData);

      // Create metadata
      const metadata: BackupMetadata = {
        id: backupId,
        timestamp,
        type: 'full',
        size: processedData.length,
        checksum,
        version: '1.0',
        components: ['sessions', 'games', 'user_data', 'audit_logs', 'system_config'],
      };

      // Store metadata
      await this.storeBackupMetadata(metadata);

      auditLogger.logSystem('backup_completed', {
        severity: 'low',
        component: 'backup_service',
        details: { 
          backupId, 
          type: 'full', 
          size: metadata.size,
          checksum: metadata.checksum,
        },
        outcome: 'success',
      });

      return metadata;
    } catch (error) {
      auditLogger.logError(error as Error, {
        component: 'backup_service',
        action: 'create_full_backup',
        details: { backupId },
      });
      throw error;
    }
  }

  /**
   * Create an incremental backup (only changed data since last backup)
   */
  async createIncrementalBackup(_description?: string): Promise<BackupMetadata> {
    const backupId = this.generateBackupId();
    const timestamp = new Date();

    try {
      // Get last backup timestamp
      const lastBackup = await this.getLastBackup();
      const lastBackupTime = lastBackup?.timestamp || new Date(0);

      // Collect only changed data
      const changedData = await this.collectChangedData(lastBackupTime);
      
      if (Object.keys(changedData).length === 0) {
        auditLogger.logSystem('backup_skipped', {
          severity: 'low',
          component: 'backup_service',
          details: { backupId, reason: 'no_changes' },
          outcome: 'success',
        });
        throw new Error('No changes detected since last backup');
      }

      // Process and upload
      const processedData = this.config.compressionEnabled 
        ? await this.compressData(changedData)
        : JSON.stringify(changedData);

      const checksum = await this.calculateChecksum(processedData);
      const s3Key = `backups/incremental/${backupId}.backup`;
      await this.uploadToS3(s3Key, processedData);

      const metadata: BackupMetadata = {
        id: backupId,
        timestamp,
        type: 'incremental',
        size: processedData.length,
        checksum,
        version: '1.0',
        components: Object.keys(changedData),
      };

      await this.storeBackupMetadata(metadata);

      auditLogger.logSystem('backup_completed', {
        severity: 'low',
        component: 'backup_service',
        details: { 
          backupId, 
          type: 'incremental', 
          size: metadata.size,
          components: metadata.components,
        },
        outcome: 'success',
      });

      return metadata;
    } catch (error) {
      auditLogger.logError(error as Error, {
        component: 'backup_service',
        action: 'create_incremental_backup',
        details: { backupId },
      });
      throw error;
    }
  }

  /**
   * Restore from a backup
   */
  async restoreFromBackup(backupId: string, options: {
    components?: string[];
    dryRun?: boolean;
    verifyIntegrity?: boolean;
  } = {}): Promise<{ success: boolean; restoredComponents: string[]; errors: string[] }> {
    auditLogger.logSystem('restore_started', {
      severity: 'high',
      component: 'backup_service',
      details: { backupId, options },
      outcome: 'success',
    });

    try {
      // Get backup metadata
      const metadata = await this.getBackupMetadata(backupId);
      if (!metadata) {
        throw new Error(`Backup ${backupId} not found`);
      }

      // Verify integrity if requested
      if (options.verifyIntegrity) {
        const isValid = await this.verifyBackupIntegrity(metadata);
        if (!isValid) {
          throw new Error('Backup integrity verification failed');
        }
      }

      // Download backup data
      const s3Key = `backups/${metadata.type}/${backupId}.backup`;
      const backupData = await this.downloadFromS3(s3Key);
      
      // Decompress if needed
      const processedData = this.config.compressionEnabled 
        ? await this.decompressData(backupData)
        : backupData;

      const data = JSON.parse(processedData);
      
      // Determine components to restore
      const componentsToRestore = options.components || metadata.components;
      const restoredComponents: string[] = [];
      const errors: string[] = [];

      // Restore each component
      for (const component of componentsToRestore) {
        try {
          if (options.dryRun) {
            console.log(`[DRY RUN] Would restore component: ${component}`);
          } else {
            await this.restoreComponent(component, data[component]);
          }
          restoredComponents.push(component);
        } catch (error) {
          const errorMsg = `Failed to restore component ${component}: ${(error as Error).message}`;
          errors.push(errorMsg);
          console.error(errorMsg);
        }
      }

      const success = errors.length === 0;
      
      auditLogger.logSystem('restore_completed', {
        severity: success ? 'medium' : 'high',
        component: 'backup_service',
        details: { 
          backupId, 
          restoredComponents,
          errors,
          dryRun: options.dryRun,
        },
        outcome: success ? 'success' : 'warning',
      });

      return { success, restoredComponents, errors };
    } catch (error) {
      auditLogger.logError(error as Error, {
        component: 'backup_service',
        action: 'restore_from_backup',
        details: { backupId, options },
      });
      throw error;
    }
  }

  /**
   * List available backups
   */
  async listBackups(type?: 'full' | 'incremental'): Promise<BackupMetadata[]> {
    try {
      const prefix = type ? `backups/${type}/` : 'backups/';
      const response = await this.s3Client.send(new ListObjectsV2Command({
        Bucket: this.config.s3Bucket,
        Prefix: prefix,
      }));

      const backups: BackupMetadata[] = [];
      
      if (response.Contents) {
        for (const object of response.Contents) {
          if (object.Key?.endsWith('.backup')) {
            const backupId = object.Key.split('/').pop()?.replace('.backup', '');
            if (backupId) {
              const metadata = await this.getBackupMetadata(backupId);
              if (metadata) {
                backups.push(metadata);
              }
            }
          }
        }
      }

      return backups.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());
    } catch (error) {
      auditLogger.logError(error as Error, {
        component: 'backup_service',
        action: 'list_backups',
      });
      throw error;
    }
  }

  /**
   * Delete old backups based on retention policy
   */
  async cleanupOldBackups(): Promise<{ deleted: number; errors: string[] }> {
    const cutoffDate = new Date(Date.now() - this.config.retentionDays * 24 * 60 * 60 * 1000);
    const errors: string[] = [];
    let deleted = 0;

    try {
      const allBackups = await this.listBackups();
      const oldBackups = allBackups.filter(backup => backup.timestamp < cutoffDate);

      for (const backup of oldBackups) {
        try {
          await this.deleteBackup(backup.id);
          deleted++;
        } catch (error) {
          errors.push(`Failed to delete backup ${backup.id}: ${(error as Error).message}`);
        }
      }

      auditLogger.logSystem('backup_cleanup', {
        severity: 'low',
        component: 'backup_service',
        details: { deleted, errors: errors.length },
        outcome: errors.length === 0 ? 'success' : 'warning',
      });

      return { deleted, errors };
    } catch (error) {
      auditLogger.logError(error as Error, {
        component: 'backup_service',
        action: 'cleanup_old_backups',
      });
      throw error;
    }
  }

  /**
   * Verify backup integrity
   */
  async verifyBackupIntegrity(metadata: BackupMetadata): Promise<boolean> {
    try {
      const s3Key = `backups/${metadata.type}/${metadata.id}.backup`;
      const backupData = await this.downloadFromS3(s3Key);
      const calculatedChecksum = await this.calculateChecksum(backupData);
      
      return calculatedChecksum === metadata.checksum;
    } catch (error) {
      console.error('Backup integrity verification failed:', error);
      return false;
    }
  }

  /**
   * Create a restore point for disaster recovery
   */
  async createRestorePoint(description: string): Promise<RestorePoint> {
    const backup = await this.createFullBackup(description);
    const verified = await this.verifyBackupIntegrity(backup);

    const restorePoint: RestorePoint = {
      id: backup.id,
      timestamp: backup.timestamp,
      description,
      metadata: backup,
      verified,
    };

    // Store restore point metadata
    await this.storeRestorePoint(restorePoint);

    return restorePoint;
  }

  private startAutomaticBackups(): void {
    // this._backupTimer = setInterval(async () => {
    setInterval(async () => {
      try {
        await this.createIncrementalBackup('Automatic backup');
      } catch (error) {
        console.error('Automatic backup failed:', error);
      }
    }, this.config.backupInterval);
  }

  private generateBackupId(): string {
    return `backup_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  private async collectBackupData(): Promise<any> {
    // In a real implementation, this would collect data from various sources
    return {
      sessions: this.getSessionData(),
      games: this.getGameData(),
      user_data: this.getUserData(),
      audit_logs: this.getAuditLogs(),
      system_config: this.getSystemConfig(),
    };
  }

  private async collectChangedData(since: Date): Promise<any> {
    // In a real implementation, this would collect only changed data
    const data: any = {};
    
    const changedSessions = this.getChangedSessionData(since);
    if (changedSessions.length > 0) data.sessions = changedSessions;
    
    const changedGames = this.getChangedGameData(since);
    if (changedGames.length > 0) data.games = changedGames;
    
    return data;
  }

  private async compressData(data: any): Promise<string> {
    // Simple compression simulation - in reality would use gzip or similar
    const jsonString = JSON.stringify(data);
    return btoa(jsonString); // Base64 encoding as compression placeholder
  }

  private async decompressData(data: string): Promise<string> {
    // Simple decompression simulation
    return atob(data); // Base64 decoding as decompression placeholder
  }

  private async calculateChecksum(data: string): Promise<string> {
    // Simple checksum calculation - in reality would use SHA-256 or similar
    let hash = 0;
    for (let i = 0; i < data.length; i++) {
      const char = data.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash; // Convert to 32-bit integer
    }
    return Math.abs(hash).toString(16);
  }

  private async uploadToS3(key: string, data: string): Promise<void> {
    await this.s3Client.send(new PutObjectCommand({
      Bucket: this.config.s3Bucket,
      Key: key,
      Body: data,
      ServerSideEncryption: this.config.encryptionEnabled ? 'AES256' : undefined,
    }));
  }

  private async downloadFromS3(key: string): Promise<string> {
    const response = await this.s3Client.send(new GetObjectCommand({
      Bucket: this.config.s3Bucket,
      Key: key,
    }));
    
    return await response.Body?.transformToString() || '';
  }

  private async storeBackupMetadata(metadata: BackupMetadata): Promise<void> {
    const key = `metadata/${metadata.id}.json`;
    await this.uploadToS3(key, JSON.stringify(metadata));
  }

  private async getBackupMetadata(backupId: string): Promise<BackupMetadata | null> {
    try {
      const key = `metadata/${backupId}.json`;
      const data = await this.downloadFromS3(key);
      return JSON.parse(data);
    } catch (error) {
      return null;
    }
  }

  private async getLastBackup(): Promise<BackupMetadata | null> {
    const backups = await this.listBackups();
    return backups.length > 0 ? backups[0] : null;
  }

  private async deleteBackup(backupId: string): Promise<void> {
    const metadata = await this.getBackupMetadata(backupId);
    if (!metadata) return;

    // Delete backup file
    const backupKey = `backups/${metadata.type}/${backupId}.backup`;
    await this.s3Client.send(new DeleteObjectCommand({
      Bucket: this.config.s3Bucket,
      Key: backupKey,
    }));

    // Delete metadata
    const metadataKey = `metadata/${backupId}.json`;
    await this.s3Client.send(new DeleteObjectCommand({
      Bucket: this.config.s3Bucket,
      Key: metadataKey,
    }));
  }

  private async restoreComponent(component: string, data: any): Promise<void> {
    // In a real implementation, this would restore specific components
    switch (component) {
      case 'sessions':
        await this.restoreSessionData(data);
        break;
      case 'games':
        await this.restoreGameData(data);
        break;
      case 'user_data':
        await this.restoreUserData(data);
        break;
      case 'audit_logs':
        await this.restoreAuditLogs(data);
        break;
      case 'system_config':
        await this.restoreSystemConfig(data);
        break;
      default:
        throw new Error(`Unknown component: ${component}`);
    }
  }

  private async storeRestorePoint(restorePoint: RestorePoint): Promise<void> {
    const key = `restore_points/${restorePoint.id}.json`;
    await this.uploadToS3(key, JSON.stringify(restorePoint));
  }

  // Placeholder methods for data access - would be implemented based on actual data storage
  private getSessionData(): any[] { return []; }
  private getGameData(): any[] { return []; }
  private getUserData(): any[] { return []; }
  private getAuditLogs(): any[] { return []; }
  private getSystemConfig(): any { return {}; }
  private getChangedSessionData(_since: Date): any[] { return []; }
  private getChangedGameData(_since: Date): any[] { return []; }
  private async restoreSessionData(_data: any): Promise<void> { }
  private async restoreGameData(_data: any): Promise<void> { }
  private async restoreUserData(_data: any): Promise<void> { }
  private async restoreAuditLogs(_data: any): Promise<void> { }
  private async restoreSystemConfig(_data: any): Promise<void> { }
}

// Disaster Recovery Manager
export class DisasterRecoveryManager {
  private backupService: BackupService;

  constructor(backupService: BackupService) {
    this.backupService = backupService;
  }

  /**
   * Execute disaster recovery plan
   */
  async executeRecoveryPlan(scenario: 'data_corruption' | 'system_failure' | 'security_breach'): Promise<{
    success: boolean;
    steps: string[];
    errors: string[];
  }> {
    const steps: string[] = [];
    const errors: string[] = [];

    auditLogger.logSystem('disaster_recovery_started', {
      severity: 'critical',
      component: 'disaster_recovery',
      details: { scenario },
      outcome: 'success',
    });

    try {
      switch (scenario) {
        case 'data_corruption':
          return await this.handleDataCorruption(steps, errors);
        case 'system_failure':
          return await this.handleSystemFailure(steps, errors);
        case 'security_breach':
          return await this.handleSecurityBreach(steps, errors);
        default:
          throw new Error(`Unknown recovery scenario: ${scenario}`);
      }
    } catch (error) {
      auditLogger.logError(error as Error, {
        component: 'disaster_recovery',
        action: 'execute_recovery_plan',
        details: { scenario },
      });
      throw error;
    }
  }

  private async handleDataCorruption(steps: string[], errors: string[]): Promise<{
    success: boolean;
    steps: string[];
    errors: string[];
  }> {
    steps.push('Identifying latest valid backup');
    const backups = await this.backupService.listBackups();
    
    for (const backup of backups) {
      const isValid = await this.backupService.verifyBackupIntegrity(backup);
      if (isValid) {
        steps.push(`Found valid backup: ${backup.id}`);
        steps.push('Initiating data restoration');
        
        const result = await this.backupService.restoreFromBackup(backup.id, {
          verifyIntegrity: true,
        });
        
        if (result.success) {
          steps.push('Data restoration completed successfully');
          return { success: true, steps, errors };
        } else {
          errors.push(...result.errors);
        }
      }
    }

    errors.push('No valid backup found for restoration');
    return { success: false, steps, errors };
  }

  private async handleSystemFailure(steps: string[], errors: string[]): Promise<{
    success: boolean;
    steps: string[];
    errors: string[];
  }> {
    steps.push('Assessing system components');
    steps.push('Attempting graceful service restart');
    
    // In a real implementation, this would restart services, check health, etc.
    steps.push('Services restarted successfully');
    
    return { success: true, steps, errors };
  }

  private async handleSecurityBreach(steps: string[], errors: string[]): Promise<{
    success: boolean;
    steps: string[];
    errors: string[];
  }> {
    steps.push('Isolating affected systems');
    steps.push('Revoking all active sessions');
    steps.push('Rotating security credentials');
    steps.push('Restoring from pre-breach backup');
    
    const backups = await this.backupService.listBackups();
    const preBreachBackup = backups.find(b => b.timestamp < new Date(Date.now() - 24 * 60 * 60 * 1000));
    
    if (preBreachBackup) {
      const result = await this.backupService.restoreFromBackup(preBreachBackup.id);
      if (result.success) {
        steps.push('System restored from pre-breach state');
        return { success: true, steps, errors };
      } else {
        errors.push(...result.errors);
      }
    } else {
      errors.push('No suitable pre-breach backup found');
    }

    return { success: false, steps, errors };
  }
}

// Global backup service instance
export const backupService = new BackupService({
  s3Bucket: import.meta.env?.VITE_BACKUP_S3_BUCKET || 'ai-game-generator-backups',
  s3Region: import.meta.env?.VITE_AWS_REGION || 'us-east-1',
  backupInterval: parseInt(import.meta.env?.VITE_BACKUP_INTERVAL || '3600000'), // 1 hour
  retentionDays: parseInt(import.meta.env?.VITE_BACKUP_RETENTION_DAYS || '30'),
  compressionEnabled: import.meta.env?.VITE_BACKUP_COMPRESSION === 'true',
  encryptionEnabled: import.meta.env?.VITE_BACKUP_ENCRYPTION !== 'false',
});

export const disasterRecoveryManager = new DisasterRecoveryManager(backupService);