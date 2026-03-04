// Storage service interface and implementation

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
} from '../../types';

export interface IStorageService {
  // Game storage operations
  saveGame(game: GeneratedGame): Promise<string>;
  getGame(gameId: string): Promise<GeneratedGame | null>;
  updateGame(gameId: string, updates: Partial<GeneratedGame>): Promise<void>;
  deleteGame(gameId: string): Promise<void>;
  listGames(userId?: string, limit?: number, offset?: number): Promise<GeneratedGame[]>;

  // Game versioning
  createGameVersion(gameId: string, code: string, metadata: any): Promise<GameVersion>;
  getGameVersions(gameId: string): Promise<GameVersion[]>;
  getGameVersion(gameId: string, versionId: string): Promise<GameVersion | null>;
  setActiveVersion(gameId: string, versionId: string): Promise<void>;
  deleteGameVersion(gameId: string, versionId: string): Promise<void>;

  // Session management
  saveSession(session: GameSession): Promise<void>;
  getSession(sessionId: string): Promise<GameSession | null>;
  updateSession(sessionId: string, updates: Partial<GameSession>): Promise<void>;
  deleteSession(sessionId: string): Promise<void>;
  listUserSessions(userId: string): Promise<StoredSession[]>;
  cleanupExpiredSessions(): Promise<number>;

  // User preferences
  saveUserPreferences(userId: string, preferences: UserPreferences): Promise<void>;
  getUserPreferences(userId: string): Promise<UserPreferences | null>;

  // Game history and retrieval
  getGameHistory(userId?: string, limit?: number): Promise<GeneratedGame[]>;
  searchGames(query: string, userId?: string): Promise<GeneratedGame[]>;
  getRecentGames(userId?: string, limit?: number): Promise<GeneratedGame[]>;
  getPopularGames(limit?: number): Promise<GeneratedGame[]>;

  // Cross-session continuity
  restoreSession(sessionId: string): Promise<GameSession | null>;
  migrateSession(oldSessionId: string, newSessionId: string): Promise<void>;
  mergeSessionData(targetSessionId: string, sourceSessionId: string): Promise<void>;

  // Archive and cleanup
  archiveGame(gameId: string, reason: string): Promise<GameArchive>;
  restoreArchivedGame(archiveId: string): Promise<GeneratedGame>;
  listArchivedGames(userId?: string): Promise<GameArchive[]>;
  permanentlyDeleteGame(gameId: string): Promise<void>;
  applyCleanupPolicy(policy: StoragePolicy): Promise<number>;

  // Monitoring and metrics
  getStorageMetrics(): Promise<StorageMetrics>;
  createBackup(type: 'full' | 'incremental'): Promise<BackupInfo>;
  restoreFromBackup(backupId: string): Promise<void>;
  validateDataIntegrity(): Promise<{ valid: boolean; errors: string[] }>;
}

export class StorageServiceError extends Error {
  public code: string;
  public details?: any;

  constructor(
    message: string,
    code: string,
    details?: any
  ) {
    super(message);
    this.name = 'StorageServiceError';
    this.code = code;
    this.details = details;
  }
}

export const StorageErrorCodes = {
  GAME_NOT_FOUND: 'GAME_NOT_FOUND',
  SESSION_NOT_FOUND: 'SESSION_NOT_FOUND',
  VERSION_NOT_FOUND: 'VERSION_NOT_FOUND',
  STORAGE_QUOTA_EXCEEDED: 'STORAGE_QUOTA_EXCEEDED',
  INVALID_DATA: 'INVALID_DATA',
  PERMISSION_DENIED: 'PERMISSION_DENIED',
  BACKUP_FAILED: 'BACKUP_FAILED',
  RESTORE_FAILED: 'RESTORE_FAILED',
  INTEGRITY_CHECK_FAILED: 'INTEGRITY_CHECK_FAILED'
} as const;