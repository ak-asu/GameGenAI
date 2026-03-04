// Backend Cleanup Service (simplified for Lambda)

import { S3StorageService } from './S3StorageService';

interface CleanupReport {
  timestamp: Date;
  gamesArchived: number;
  gamesDeleted: number;
  sessionsDeleted: number;
  storageFreed: number;
  errors: string[];
}

interface StoragePolicy {
  maxSessionAge: number; // days
  maxGameVersions: number;
  maxInactiveGames: number; // days
  compressionEnabled: boolean;
  autoArchiveAfter: number; // days
  permanentDeleteAfter: number; // days
}

export class CleanupService {
  private storageService: S3StorageService;
  private policy: StoragePolicy;

  constructor(storageService: S3StorageService, policy?: Partial<StoragePolicy>) {
    this.storageService = storageService;
    this.policy = {
      maxSessionAge: 30, // 30 days
      maxGameVersions: 10,
      maxInactiveGames: 90, // 90 days
      compressionEnabled: true,
      autoArchiveAfter: 180, // 6 months
      permanentDeleteAfter: 365, // 1 year
      ...policy
    };
  }

  async runCleanup(force: boolean = false): Promise<CleanupReport> {
    const report: CleanupReport = {
      timestamp: new Date(),
      gamesArchived: 0,
      gamesDeleted: 0,
      sessionsDeleted: 0,
      storageFreed: 0,
      errors: []
    };

    try {
      // Clean up expired sessions
      const deletedSessions = await this.cleanupExpiredSessions();
      report.sessionsDeleted = deletedSessions;

      // Archive old inactive games
      const archivedGames = await this.archiveInactiveGames();
      report.gamesArchived = archivedGames;

      // Permanently delete very old archived games
      const deletedGames = await this.permanentlyDeleteOldGames();
      report.gamesDeleted = deletedGames;

      // Calculate storage freed (approximate)
      report.storageFreed = await this.estimateStorageFreed(report);

    } catch (error) {
      report.errors.push(`Cleanup failed: ${error instanceof Error ? error.message : String(error)}`);
    }

    return report;
  }

  async runDeepClean(): Promise<CleanupReport> {
    const report = await this.runCleanup(true);

    try {
      // Validate data integrity
      const integrity = await this.storageService.validateDataIntegrity();
      if (!integrity.valid) {
        report.errors.push(...integrity.errors);
      }

      // Create backup before major cleanup
      await this.storageService.createBackup('incremental');

    } catch (error) {
      report.errors.push(`Deep clean failed: ${error instanceof Error ? error.message : String(error)}`);
    }

    return report;
  }

  async runMonthlyArchival(): Promise<CleanupReport> {
    const report: CleanupReport = {
      timestamp: new Date(),
      gamesArchived: 0,
      gamesDeleted: 0,
      sessionsDeleted: 0,
      storageFreed: 0,
      errors: []
    };

    try {
      // Create full backup
      await this.storageService.createBackup('full');

      // Archive games older than policy threshold
      const cutoffDate = new Date(Date.now() - this.policy.autoArchiveAfter * 24 * 60 * 60 * 1000);
      const games = await this.storageService.listGames();
      
      for (const game of games) {
        const lastActivity = game.lastPlayed || game.createdAt;
        if (lastActivity < cutoffDate) {
          await this.storageService.archiveGame(game.gameId, 'auto_cleanup');
          report.gamesArchived++;
        }
      }

    } catch (error) {
      report.errors.push(`Monthly archival failed: ${error instanceof Error ? error.message : String(error)}`);
    }

    return report;
  }

  private async cleanupExpiredSessions(): Promise<number> {
    return await this.storageService.cleanupExpiredSessions();
  }

  private async archiveInactiveGames(): Promise<number> {
    const cutoffDate = new Date(Date.now() - this.policy.maxInactiveGames * 24 * 60 * 60 * 1000);
    const games = await this.storageService.listGames();
    let archivedCount = 0;

    for (const game of games) {
      const lastActivity = game.lastPlayed || game.createdAt;
      if (lastActivity < cutoffDate && game.status !== 'archived') {
        try {
          await this.storageService.archiveGame(game.gameId, 'auto_cleanup');
          archivedCount++;
        } catch (error) {
          console.error(`Failed to archive game ${game.gameId}:`, error);
        }
      }
    }

    return archivedCount;
  }

  private async permanentlyDeleteOldGames(): Promise<number> {
    const cutoffDate = new Date(Date.now() - this.policy.permanentDeleteAfter * 24 * 60 * 60 * 1000);
    const archivedGames = await this.storageService.listArchivedGames();
    let deletedCount = 0;

    for (const archive of archivedGames) {
      if (archive.archivedAt < cutoffDate) {
        try {
          await this.storageService.permanentlyDeleteGame(archive.gameId);
          deletedCount++;
        } catch (error) {
          console.error(`Failed to permanently delete game ${archive.gameId}:`, error);
        }
      }
    }

    return deletedCount;
  }

  private async estimateStorageFreed(report: CleanupReport): Promise<number> {
    // Rough estimation based on average game/session sizes
    const metrics = await this.storageService.getStorageMetrics();
    const avgGameSize = metrics.averageGameSize || 50000; // 50KB default
    const avgSessionSize = 10000; // 10KB default

    return (report.gamesDeleted * avgGameSize) + 
           (report.sessionsDeleted * avgSessionSize);
  }

  updatePolicy(newPolicy: Partial<StoragePolicy>): void {
    this.policy = { ...this.policy, ...newPolicy };
  }

  updateSchedule(newSchedule: any): void {
    // Implementation would update scheduling configuration
  }

  async getCleanupMetrics(): Promise<any> {
    const metrics = await this.storageService.getStorageMetrics();
    const recommendations: string[] = [];

    // Analyze metrics and provide recommendations
    if (metrics.totalGames > 1000) {
      recommendations.push('Consider archiving old games to reduce storage usage');
    }

    if (metrics.activeSessionCount > 100) {
      recommendations.push('High number of active sessions - consider reducing session timeout');
    }

    const storageUsageGB = metrics.totalStorageUsed / (1024 * 1024 * 1024);
    if (storageUsageGB > 10) {
      recommendations.push('Storage usage is high - consider enabling compression');
    }

    return {
      nextScheduledCleanup: null,
      lastCleanupReport: null,
      storageMetrics: metrics,
      recommendedActions: recommendations
    };
  }
}