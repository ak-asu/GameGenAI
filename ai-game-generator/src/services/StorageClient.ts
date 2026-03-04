// Frontend client for storage service

import type {
  GeneratedGame,
  GameSession,
  UserPreferences,
  GameVersion,
  StoredSession,
  GameArchive,
  StoragePolicy,
  StorageMetrics,
  BackupInfo
} from '../types';

export interface StorageClientConfig {
  apiUrl: string;
  timeout?: number;
}

export class StorageClient {
  private apiUrl: string;
  private timeout: number;

  constructor(config: StorageClientConfig) {
    this.apiUrl = config.apiUrl.replace(/\/$/, ''); // Remove trailing slash
    this.timeout = config.timeout || 30000; // 30 seconds default
  }

  // Game operations
  async saveGame(game: GeneratedGame): Promise<string> {
    return this.makeRequest('saveGame', { data: game });
  }

  async getGame(gameId: string): Promise<GeneratedGame | null> {
    return this.makeRequest('getGame', { gameId });
  }

  async updateGame(gameId: string, updates: Partial<GeneratedGame>): Promise<void> {
    await this.makeRequest('updateGame', { gameId, data: updates });
  }

  async deleteGame(gameId: string): Promise<void> {
    await this.makeRequest('deleteGame', { gameId });
  }

  async listGames(userId?: string, limit?: number, offset?: number): Promise<GeneratedGame[]> {
    return this.makeRequest('listGames', { 
      userId, 
      data: { limit, offset } 
    });
  }

  // Game versioning
  async createGameVersion(gameId: string, code: string, metadata: any): Promise<GameVersion> {
    return this.makeRequest('createGameVersion', {
      gameId,
      data: { code, metadata }
    });
  }

  async getGameVersions(gameId: string): Promise<GameVersion[]> {
    return this.makeRequest('getGameVersions', { gameId });
  }

  async getGameVersion(gameId: string, versionId: string): Promise<GameVersion | null> {
    return this.makeRequest('getGameVersion', { gameId, versionId });
  }

  async setActiveVersion(gameId: string, versionId: string): Promise<void> {
    await this.makeRequest('setActiveVersion', { gameId, versionId });
  }

  async deleteGameVersion(gameId: string, versionId: string): Promise<void> {
    await this.makeRequest('deleteGameVersion', { gameId, versionId });
  }

  // Session management
  async saveSession(session: GameSession): Promise<void> {
    await this.makeRequest('saveSession', { data: session });
  }

  async getSession(sessionId: string): Promise<GameSession | null> {
    return this.makeRequest('getSession', { sessionId });
  }

  async updateSession(sessionId: string, updates: Partial<GameSession>): Promise<void> {
    await this.makeRequest('updateSession', { sessionId, data: updates });
  }

  async deleteSession(sessionId: string): Promise<void> {
    await this.makeRequest('deleteSession', { sessionId });
  }

  async listUserSessions(userId: string): Promise<StoredSession[]> {
    return this.makeRequest('listUserSessions', { userId });
  }

  async cleanupExpiredSessions(): Promise<number> {
    return this.makeRequest('cleanupExpiredSessions', {});
  }

  // User preferences
  async saveUserPreferences(userId: string, preferences: UserPreferences): Promise<void> {
    await this.makeRequest('saveUserPreferences', { userId, data: preferences });
  }

  async getUserPreferences(userId: string): Promise<UserPreferences | null> {
    return this.makeRequest('getUserPreferences', { userId });
  }

  // Game history and retrieval
  async getGameHistory(userId?: string, limit?: number): Promise<GeneratedGame[]> {
    return this.makeRequest('getGameHistory', { 
      userId, 
      data: { limit } 
    });
  }

  async searchGames(query: string, userId?: string): Promise<GeneratedGame[]> {
    return this.makeRequest('searchGames', { 
      userId, 
      data: { query } 
    });
  }

  async getRecentGames(userId?: string, limit?: number): Promise<GeneratedGame[]> {
    return this.makeRequest('getRecentGames', { 
      userId, 
      data: { limit } 
    });
  }

  async getPopularGames(limit?: number): Promise<GeneratedGame[]> {
    return this.makeRequest('getPopularGames', { 
      data: { limit } 
    });
  }

  // Cross-session continuity
  async restoreSession(sessionId: string): Promise<GameSession | null> {
    return this.makeRequest('restoreSession', { sessionId });
  }

  async migrateSession(oldSessionId: string, newSessionId: string): Promise<void> {
    await this.makeRequest('migrateSession', {
      data: { oldSessionId, newSessionId }
    });
  }

  async mergeSessionData(targetSessionId: string, sourceSessionId: string): Promise<void> {
    await this.makeRequest('mergeSessionData', {
      data: { targetSessionId, sourceSessionId }
    });
  }

  // Archive and cleanup
  async archiveGame(gameId: string, reason: string): Promise<GameArchive> {
    return this.makeRequest('archiveGame', { 
      gameId, 
      data: { reason } 
    });
  }

  async restoreArchivedGame(archiveId: string): Promise<GeneratedGame> {
    return this.makeRequest('restoreArchivedGame', {
      data: { archiveId }
    });
  }

  async listArchivedGames(userId?: string): Promise<GameArchive[]> {
    return this.makeRequest('listArchivedGames', { userId });
  }

  async permanentlyDeleteGame(gameId: string): Promise<void> {
    await this.makeRequest('permanentlyDeleteGame', { gameId });
  }

  async applyCleanupPolicy(policy: StoragePolicy): Promise<number> {
    return this.makeRequest('applyCleanupPolicy', { data: policy });
  }

  // Monitoring and metrics
  async getStorageMetrics(): Promise<StorageMetrics> {
    return this.makeRequest('getStorageMetrics', {});
  }

  async createBackup(type: 'full' | 'incremental'): Promise<BackupInfo> {
    return this.makeRequest('createBackup', { data: { type } });
  }

  async restoreFromBackup(backupId: string): Promise<void> {
    await this.makeRequest('restoreFromBackup', { data: { backupId } });
  }

  async validateDataIntegrity(): Promise<{ valid: boolean; errors: string[] }> {
    return this.makeRequest('validateDataIntegrity', {});
  }

  // Session Manager operations
  async createSession(userId?: string, preferences?: UserPreferences): Promise<GameSession> {
    return this.makeRequest('createSession', { 
      userId, 
      data: { preferences } 
    });
  }

  async loadSession(sessionId: string): Promise<GameSession | null> {
    return this.makeRequest('loadSession', { sessionId });
  }

  async resumeOrCreateSession(userId?: string, deviceFingerprint?: string): Promise<GameSession> {
    return this.makeRequest('resumeOrCreateSession', { 
      userId, 
      data: { deviceFingerprint } 
    });
  }

  async migrateAnonymousSession(userId: string): Promise<void> {
    await this.makeRequest('migrateAnonymousSession', { userId });
  }

  async syncAcrossDevices(userId: string): Promise<void> {
    await this.makeRequest('syncAcrossDevices', { userId });
  }

  async getSessionHistory(userId: string, limit?: number): Promise<GameSession[]> {
    return this.makeRequest('getSessionHistory', { 
      userId, 
      data: { limit } 
    });
  }

  // Cleanup Service operations
  async runCleanup(force?: boolean): Promise<any> {
    return this.makeRequest('runCleanup', { data: { force } });
  }

  async runDeepClean(): Promise<any> {
    return this.makeRequest('runDeepClean', {});
  }

  async runMonthlyArchival(): Promise<any> {
    return this.makeRequest('runMonthlyArchival', {});
  }

  async getCleanupMetrics(): Promise<any> {
    return this.makeRequest('getCleanupMetrics', {});
  }

  async updateCleanupPolicy(policy: Partial<StoragePolicy>): Promise<void> {
    await this.makeRequest('updateCleanupPolicy', { data: policy });
  }

  async updateCleanupSchedule(schedule: any): Promise<void> {
    await this.makeRequest('updateCleanupSchedule', { data: schedule });
  }

  // Private helper method
  private async makeRequest(action: string, params: any): Promise<any> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeout);

    try {
      const response = await fetch(`${this.apiUrl}/storage`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          action,
          ...params
        }),
        signal: controller.signal
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error?.message || `HTTP ${response.status}: ${response.statusText}`);
      }

      const result = await response.json();
      
      if (!result.success) {
        throw new Error(result.error?.message || 'Request failed');
      }

      return result.data;
    } catch (error) {
      clearTimeout(timeoutId);
      
      if (error instanceof Error && error.name === 'AbortError') {
        throw new Error(`Request timeout after ${this.timeout}ms`);
      }
      
      throw error;
    }
  }
}