// Storage and persistence models

import type { GameSession } from './session-models';

export interface GameVersion {
  versionId: string;
  gameId: string;
  version: number;
  code: string;
  metadata: GameVersionMetadata;
  createdAt: Date;
  isActive: boolean;
}

export interface GameVersionMetadata {
  title: string;
  description?: string;
  tags: string[];
  size: number;
  checksum: string;
  agentVersions: Record<string, string>;
  performanceMetrics?: {
    generationTime: number;
    codeSize: number;
    complexity: number;
  };
}

export interface StoredSession {
  sessionId: string;
  userId?: string;
  data: GameSession;
  metadata: SessionMetadata;
  expiresAt: Date;
}

export interface SessionMetadata {
  lastAccessed: Date;
  accessCount: number;
  totalPlayTime: number;
  gamesGenerated: number;
  deviceInfo?: {
    userAgent: string;
    platform: string;
    language: string;
  };
}

export interface GameArchive {
  archiveId: string;
  gameId: string;
  archivedAt: Date;
  reason: 'user_request' | 'auto_cleanup' | 'policy_violation';
  metadata: {
    originalSize: number;
    compressedSize: number;
    lastPlayed: Date;
    playCount: number;
  };
}

export interface StoragePolicy {
  maxSessionAge: number; // days
  maxGameVersions: number;
  maxInactiveGames: number; // days
  compressionEnabled: boolean;
  autoArchiveAfter: number; // days
  permanentDeleteAfter: number; // days
}

export interface StorageMetrics {
  totalGames: number;
  totalSessions: number;
  totalStorageUsed: number; // bytes
  averageGameSize: number;
  oldestGame: Date;
  newestGame: Date;
  activeSessionCount: number;
}

export interface BackupInfo {
  backupId: string;
  timestamp: Date;
  type: 'full' | 'incremental';
  status: 'pending' | 'in_progress' | 'completed' | 'failed';
  size: number;
  gameCount: number;
  sessionCount: number;
}