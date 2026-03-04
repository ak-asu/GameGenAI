// Data cleanup and archival service

import type { 
  StoragePolicy, 
  StorageMetrics 
} from '../../types';
import type { IStorageService } from './StorageService';

export interface CleanupReport {
  timestamp: Date;
  gamesArchived: number;
  gamesDeleted: number;
  sessionsDeleted: number;
  storageFreed: number; // bytes
  errors: string[];
}

export interface CleanupSchedule {
  enabled: boolean;
  dailyCleanupTime: string; // HH:MM format
  weeklyDeepClean: boolean;
  monthlyArchival: boolean;
}

export class CleanupService {
  private storageService: IStorageService;
  private policy: StoragePolicy;
  private schedule: CleanupSchedule;
  private cleanupTimer: NodeJS.Timeout | null = null;

  constructor(
    storageService: IStorageService, 
    policy?: Partial<StoragePolicy>,
    schedule?: Partial<CleanupSchedule>
  ) {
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
    this.schedule = {
      enabled: true,
      dailyCleanupTime: '02:00', // 2 AM
      weeklyDeepClean: true,
      monthlyArchival: true,
      ...schedule
    };
  }

  // Main cleanup operations
  async runCleanup(_force: boolean = false): Promise<CleanupReport> {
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

      // Clean up old game versions
      await this.cleanupOldVersions();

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

      // Optimize storage (compress old data, etc.)
      await this.optimizeStorage();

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

      // Clean up very old sessions
      // Implementation would depend on session storage structure

    } catch (error) {
      report.errors.push(`Monthly archival failed: ${error instanceof Error ? error.message : String(error)}`);
    }

    return report;
  }

  // Specific cleanup operations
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

  private async cleanupOldVersions(): Promise<void> {
    const games = await this.storageService.listGames();

    for (const game of games) {
      try {
        const versions = await this.storageService.getGameVersions(game.gameId);
        
        if (versions.length > this.policy.maxGameVersions) {
          // Keep the most recent versions and the active version
          const versionsToKeep = versions
            .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
            .slice(0, this.policy.maxGameVersions);
          
          // Ensure active version is kept
          const activeVersion = versions.find(v => v.isActive);
          if (activeVersion && !versionsToKeep.some(v => v.versionId === activeVersion.versionId)) {
            versionsToKeep.pop(); // Remove oldest to make room
            versionsToKeep.push(activeVersion);
          }

          const versionsToDelete = versions.filter(v => 
            !versionsToKeep.some(keep => keep.versionId === v.versionId)
          );

          for (const version of versionsToDelete) {
            await this.storageService.deleteGameVersion(game.gameId, version.versionId);
          }
        }
      } catch (error) {
        console.error(`Failed to cleanup versions for game ${game.gameId}:`, error);
      }
    }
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

  private async optimizeStorage(): Promise<void> {
    // Implementation would include:
    // - Compressing old data
    // - Deduplicating similar games
    // - Optimizing file structures
    // - Cleaning up orphaned files
    
    if (this.policy.compressionEnabled) {
      // Compress archived games
      await this.storageService.listArchivedGames();
      // Implementation would compress game data
    }
  }

  private async estimateStorageFreed(report: CleanupReport): Promise<number> {
    // Rough estimation based on average game/session sizes
    const metrics = await this.storageService.getStorageMetrics();
    const avgGameSize = metrics.averageGameSize || 50000; // 50KB default
    const avgSessionSize = 10000; // 10KB default

    return (report.gamesDeleted * avgGameSize) + 
           (report.sessionsDeleted * avgSessionSize);
  }

  // Scheduling and automation
  startScheduledCleanup(): void {
    if (!this.schedule.enabled) {
      return;
    }

    this.stopScheduledCleanup();

    // Schedule daily cleanup
    const [hours, minutes] = this.schedule.dailyCleanupTime.split(':').map(Number);
    const now = new Date();
    const scheduledTime = new Date();
    scheduledTime.setHours(hours, minutes, 0, 0);

    // If scheduled time has passed today, schedule for tomorrow
    if (scheduledTime <= now) {
      scheduledTime.setDate(scheduledTime.getDate() + 1);
    }

    const timeUntilCleanup = scheduledTime.getTime() - now.getTime();

    this.cleanupTimer = setTimeout(async () => {
      try {
        const today = new Date();
        const dayOfWeek = today.getDay();
        const dayOfMonth = today.getDate();

        if (this.schedule.monthlyArchival && dayOfMonth === 1) {
          // First day of month - run monthly archival
          await this.runMonthlyArchival();
        } else if (this.schedule.weeklyDeepClean && dayOfWeek === 0) {
          // Sunday - run deep clean
          await this.runDeepClean();
        } else {
          // Regular daily cleanup
          await this.runCleanup();
        }

        // Schedule next cleanup
        this.startScheduledCleanup();
      } catch (error) {
        console.error('Scheduled cleanup failed:', error);
        // Retry in 1 hour
        this.cleanupTimer = setTimeout(() => this.startScheduledCleanup(), 60 * 60 * 1000);
      }
    }, timeUntilCleanup);
  }

  stopScheduledCleanup(): void {
    if (this.cleanupTimer) {
      clearTimeout(this.cleanupTimer);
      this.cleanupTimer = null;
    }
  }

  // Policy management
  updatePolicy(newPolicy: Partial<StoragePolicy>): void {
    this.policy = { ...this.policy, ...newPolicy };
  }

  updateSchedule(newSchedule: Partial<CleanupSchedule>): void {
    this.schedule = { ...this.schedule, ...newSchedule };
    
    if (this.schedule.enabled) {
      this.startScheduledCleanup();
    } else {
      this.stopScheduledCleanup();
    }
  }

  getPolicy(): StoragePolicy {
    return { ...this.policy };
  }

  getSchedule(): CleanupSchedule {
    return { ...this.schedule };
  }

  // Monitoring and reporting
  async getCleanupMetrics(): Promise<{
    nextScheduledCleanup: Date | null;
    lastCleanupReport: CleanupReport | null;
    storageMetrics: StorageMetrics;
    recommendedActions: string[];
  }> {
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

    // Calculate next scheduled cleanup
    let nextCleanup: Date | null = null;
    if (this.schedule.enabled) {
      const [hours, minutes] = this.schedule.dailyCleanupTime.split(':').map(Number);
      nextCleanup = new Date();
      nextCleanup.setHours(hours, minutes, 0, 0);
      
      if (nextCleanup <= new Date()) {
        nextCleanup.setDate(nextCleanup.getDate() + 1);
      }
    }

    return {
      nextScheduledCleanup: nextCleanup,
      lastCleanupReport: null, // Would store this in practice
      storageMetrics: metrics,
      recommendedActions: recommendations
    };
  }
}