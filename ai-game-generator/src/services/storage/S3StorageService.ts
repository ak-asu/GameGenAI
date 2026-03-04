// S3-based storage service implementation

import {
  S3Client,
  GetObjectCommand,
  PutObjectCommand,
  DeleteObjectCommand,
  ListObjectsV2Command,
  CopyObjectCommand
} from '@aws-sdk/client-s3';
import { v4 as uuidv4 } from 'uuid';
import { 
  type IStorageService, 
  StorageServiceError, 
  StorageErrorCodes 
} from './StorageService';
import type {
  GeneratedGame,
  GameSession,
  UserPreferences,
  GameVersion,
  StoredSession,
  GameArchive,
  StoragePolicy,
  StorageMetrics,
  BackupInfo,
  GameVersionMetadata
} from '../../types';

export class S3StorageService implements IStorageService {
  protected s3Client: S3Client;
  protected bucketName: string;
  private defaultPolicy: StoragePolicy = {
    maxSessionAge: 30, // 30 days
    maxGameVersions: 10,
    maxInactiveGames: 90, // 90 days
    compressionEnabled: true,
    autoArchiveAfter: 180, // 6 months
    permanentDeleteAfter: 365 // 1 year
  };

  constructor(bucketName: string, region: string = 'us-east-1') {
    this.bucketName = bucketName;
    this.s3Client = new S3Client({ region });
  }

  // Game storage operations
  async saveGame(game: GeneratedGame): Promise<string> {
    try {
      const gameKey = `games/${game.gameId}/game.json`;
      const gameData = {
        ...game,
        lastModified: new Date().toISOString()
      };

      await this.s3Client.send(new PutObjectCommand({
        Bucket: this.bucketName,
        Key: gameKey,
        Body: JSON.stringify(gameData),
        ContentType: 'application/json',
        Metadata: {
          gameId: game.gameId,
          userId: game.specification?.title || 'unknown',
          createdAt: game.createdAt.toISOString(),
          status: game.status
        }
      }));

      // Save game code as separate object for versioning
      if (game.code) {
        await this.createGameVersion(game.gameId, JSON.stringify(game.code), {
          title: game.specification?.title || 'Untitled Game',
          tags: [game.specification?.genre || 'unknown'],
          size: JSON.stringify(game.code).length,
          checksum: this.calculateChecksum(JSON.stringify(game.code)),
          agentVersions: game.code.metadata?.agentVersions || {}
        });
      }

      return game.gameId;
    } catch (error) {
      throw new StorageServiceError(
        `Failed to save game: ${error instanceof Error ? error.message : String(error)}`,
        StorageErrorCodes.INVALID_DATA,
        error
      );
    }
  }

  async getGame(gameId: string): Promise<GeneratedGame | null> {
    try {
      const gameKey = `games/${gameId}/game.json`;
      const response = await this.s3Client.send(new GetObjectCommand({
        Bucket: this.bucketName,
        Key: gameKey
      }));

      if (!response.Body) {
        return null;
      }

      const gameData = JSON.parse(await response.Body.transformToString());
      
      // Convert date strings back to Date objects
      gameData.createdAt = new Date(gameData.createdAt);
      if (gameData.lastPlayed) {
        gameData.lastPlayed = new Date(gameData.lastPlayed);
      }
      if (gameData.code?.metadata?.generatedAt) {
        gameData.code.metadata.generatedAt = new Date(gameData.code.metadata.generatedAt);
      }

      return gameData as GeneratedGame;
    } catch (error) {
      if (error instanceof Error && error.name === 'NoSuchKey') {
        return null;
      }
      throw new StorageServiceError(
        `Failed to get game: ${error instanceof Error ? error.message : String(error)}`,
        StorageErrorCodes.GAME_NOT_FOUND,
        error
      );
    }
  }

  async updateGame(gameId: string, updates: Partial<GeneratedGame>): Promise<void> {
    const existingGame = await this.getGame(gameId);
    if (!existingGame) {
      throw new StorageServiceError(
        `Game not found: ${gameId}`,
        StorageErrorCodes.GAME_NOT_FOUND
      );
    }

    const updatedGame = { ...existingGame, ...updates };
    await this.saveGame(updatedGame);
  }

  async deleteGame(gameId: string): Promise<void> {
    try {
      // Delete main game file
      await this.s3Client.send(new DeleteObjectCommand({
        Bucket: this.bucketName,
        Key: `games/${gameId}/game.json`
      }));

      // Delete all versions
      const versions = await this.getGameVersions(gameId);
      for (const version of versions) {
        await this.deleteGameVersion(gameId, version.versionId);
      }
    } catch (error) {
      throw new StorageServiceError(
        `Failed to delete game: ${error instanceof Error ? error.message : String(error)}`,
        StorageErrorCodes.GAME_NOT_FOUND,
        error
      );
    }
  }

  async listGames(userId?: string, limit: number = 50, offset: number = 0): Promise<GeneratedGame[]> {
    try {
      const prefix = userId ? `games/` : 'games/';
      const response = await this.s3Client.send(new ListObjectsV2Command({
        Bucket: this.bucketName,
        Prefix: prefix,
        MaxKeys: limit + offset
      }));

      if (!response.Contents) {
        return [];
      }

      const gameKeys = response.Contents
        .filter(obj => obj.Key?.endsWith('/game.json'))
        .slice(offset, offset + limit);

      const games: GeneratedGame[] = [];
      for (const obj of gameKeys) {
        if (obj.Key) {
          const game = await this.getGame(obj.Key.split('/')[1]);
          if (game && (!userId || game.specification?.title?.includes(userId))) {
            games.push(game);
          }
        }
      }

      return games;
    } catch (error) {
      throw new StorageServiceError(
        `Failed to list games: ${error instanceof Error ? error.message : String(error)}`,
        StorageErrorCodes.INVALID_DATA,
        error
      );
    }
  }

  // Game versioning
  async createGameVersion(gameId: string, code: string, metadata: GameVersionMetadata): Promise<GameVersion> {
    const versionId = uuidv4();
    const version = await this.getNextVersionNumber(gameId);
    
    const gameVersion: GameVersion = {
      versionId,
      gameId,
      version,
      code,
      metadata,
      createdAt: new Date(),
      isActive: true
    };

    try {
      // Deactivate previous active version
      const existingVersions = await this.getGameVersions(gameId);
      for (const existingVersion of existingVersions) {
        if (existingVersion.isActive) {
          existingVersion.isActive = false;
          await this.saveGameVersionToS3(existingVersion);
        }
      }

      await this.saveGameVersionToS3(gameVersion);
      return gameVersion;
    } catch (error) {
      throw new StorageServiceError(
        `Failed to create game version: ${error instanceof Error ? error.message : String(error)}`,
        StorageErrorCodes.INVALID_DATA,
        error
      );
    }
  }

  async getGameVersions(gameId: string): Promise<GameVersion[]> {
    try {
      const prefix = `games/${gameId}/versions/`;
      const response = await this.s3Client.send(new ListObjectsV2Command({
        Bucket: this.bucketName,
        Prefix: prefix
      }));

      if (!response.Contents) {
        return [];
      }

      const versions: GameVersion[] = [];
      for (const obj of response.Contents) {
        if (obj.Key && obj.Key.endsWith('.json')) {
          const versionResponse = await this.s3Client.send(new GetObjectCommand({
            Bucket: this.bucketName,
            Key: obj.Key
          }));
          
          if (versionResponse.Body) {
            const versionData = JSON.parse(await versionResponse.Body.transformToString());
            versionData.createdAt = new Date(versionData.createdAt);
            versions.push(versionData as GameVersion);
          }
        }
      }

      return versions.sort((a, b) => b.version - a.version);
    } catch (error) {
      throw new StorageServiceError(
        `Failed to get game versions: ${error instanceof Error ? error.message : String(error)}`,
        StorageErrorCodes.GAME_NOT_FOUND,
        error
      );
    }
  }

  async getGameVersion(gameId: string, versionId: string): Promise<GameVersion | null> {
    try {
      const versionKey = `games/${gameId}/versions/${versionId}.json`;
      const response = await this.s3Client.send(new GetObjectCommand({
        Bucket: this.bucketName,
        Key: versionKey
      }));

      if (!response.Body) {
        return null;
      }

      const versionData = JSON.parse(await response.Body.transformToString());
      versionData.createdAt = new Date(versionData.createdAt);
      return versionData as GameVersion;
    } catch (error) {
      if (error instanceof Error && error.name === 'NoSuchKey') {
        return null;
      }
      throw new StorageServiceError(
        `Failed to get game version: ${error instanceof Error ? error.message : String(error)}`,
        StorageErrorCodes.VERSION_NOT_FOUND,
        error
      );
    }
  }

  async setActiveVersion(gameId: string, versionId: string): Promise<void> {
    const versions = await this.getGameVersions(gameId);
    
    for (const version of versions) {
      version.isActive = version.versionId === versionId;
      await this.saveGameVersionToS3(version);
    }
  }

  async deleteGameVersion(gameId: string, versionId: string): Promise<void> {
    try {
      await this.s3Client.send(new DeleteObjectCommand({
        Bucket: this.bucketName,
        Key: `games/${gameId}/versions/${versionId}.json`
      }));
    } catch (error) {
      throw new StorageServiceError(
        `Failed to delete game version: ${error instanceof Error ? error.message : String(error)}`,
        StorageErrorCodes.VERSION_NOT_FOUND,
        error
      );
    }
  }

  // Session management
  async saveSession(session: GameSession): Promise<void> {
    try {
      const sessionKey = `sessions/${session.sessionId}.json`;
      const sessionData = {
        ...session,
        createdAt: session.createdAt.toISOString(),
        lastActivity: session.lastActivity.toISOString()
      };

      await this.s3Client.send(new PutObjectCommand({
        Bucket: this.bucketName,
        Key: sessionKey,
        Body: JSON.stringify(sessionData),
        ContentType: 'application/json',
        Metadata: {
          sessionId: session.sessionId,
          userId: session.userId || 'anonymous',
          gameCount: session.generatedGames.length.toString()
        }
      }));
    } catch (error) {
      throw new StorageServiceError(
        `Failed to save session: ${error instanceof Error ? error.message : String(error)}`,
        StorageErrorCodes.INVALID_DATA,
        error
      );
    }
  }

  async getSession(sessionId: string): Promise<GameSession | null> {
    try {
      const sessionKey = `sessions/${sessionId}.json`;
      const response = await this.s3Client.send(new GetObjectCommand({
        Bucket: this.bucketName,
        Key: sessionKey
      }));

      if (!response.Body) {
        return null;
      }

      const sessionData = JSON.parse(await response.Body.transformToString());
      
      // Convert date strings back to Date objects
      sessionData.createdAt = new Date(sessionData.createdAt);
      sessionData.lastActivity = new Date(sessionData.lastActivity);
      
      // Convert dates in conversation messages
      sessionData.conversation.forEach((msg: any) => {
        msg.timestamp = new Date(msg.timestamp);
      });

      // Convert dates in generated games
      sessionData.generatedGames.forEach((game: any) => {
        game.createdAt = new Date(game.createdAt);
        if (game.lastPlayed) {
          game.lastPlayed = new Date(game.lastPlayed);
        }
      });

      return sessionData as GameSession;
    } catch (error) {
      if (error instanceof Error && error.name === 'NoSuchKey') {
        return null;
      }
      throw new StorageServiceError(
        `Failed to get session: ${error instanceof Error ? error.message : String(error)}`,
        StorageErrorCodes.SESSION_NOT_FOUND,
        error
      );
    }
  }

  async updateSession(sessionId: string, updates: Partial<GameSession>): Promise<void> {
    const existingSession = await this.getSession(sessionId);
    if (!existingSession) {
      throw new StorageServiceError(
        `Session not found: ${sessionId}`,
        StorageErrorCodes.SESSION_NOT_FOUND
      );
    }

    const updatedSession = { ...existingSession, ...updates };
    await this.saveSession(updatedSession);
  }

  async deleteSession(sessionId: string): Promise<void> {
    try {
      await this.s3Client.send(new DeleteObjectCommand({
        Bucket: this.bucketName,
        Key: `sessions/${sessionId}.json`
      }));
    } catch (error) {
      throw new StorageServiceError(
        `Failed to delete session: ${error instanceof Error ? error.message : String(error)}`,
        StorageErrorCodes.SESSION_NOT_FOUND,
        error
      );
    }
  }

  async listUserSessions(userId: string): Promise<StoredSession[]> {
    try {
      const response = await this.s3Client.send(new ListObjectsV2Command({
        Bucket: this.bucketName,
        Prefix: 'sessions/'
      }));

      if (!response.Contents) {
        return [];
      }

      const sessions: StoredSession[] = [];
      for (const obj of response.Contents) {
        if (obj.Key && obj.Key.endsWith('.json')) {
          const session = await this.getSession(obj.Key.replace('sessions/', '').replace('.json', ''));
          if (session && session.userId === userId) {
            sessions.push({
              sessionId: session.sessionId,
              userId: session.userId,
              data: session,
              metadata: {
                lastAccessed: session.lastActivity,
                accessCount: 1, // This would need to be tracked separately
                totalPlayTime: session.generatedGames.reduce((total, game) => total + game.playTime, 0),
                gamesGenerated: session.generatedGames.length
              },
              expiresAt: new Date(Date.now() + this.defaultPolicy.maxSessionAge * 24 * 60 * 60 * 1000)
            });
          }
        }
      }

      return sessions;
    } catch (error) {
      throw new StorageServiceError(
        `Failed to list user sessions: ${error instanceof Error ? error.message : String(error)}`,
        StorageErrorCodes.INVALID_DATA,
        error
      );
    }
  }

  async cleanupExpiredSessions(): Promise<number> {
    const cutoffDate = new Date(Date.now() - this.defaultPolicy.maxSessionAge * 24 * 60 * 60 * 1000);
    let deletedCount = 0;

    try {
      const response = await this.s3Client.send(new ListObjectsV2Command({
        Bucket: this.bucketName,
        Prefix: 'sessions/'
      }));

      if (!response.Contents) {
        return 0;
      }

      for (const obj of response.Contents) {
        if (obj.Key && obj.LastModified && obj.LastModified < cutoffDate) {
          await this.s3Client.send(new DeleteObjectCommand({
            Bucket: this.bucketName,
            Key: obj.Key
          }));
          deletedCount++;
        }
      }

      return deletedCount;
    } catch (error) {
      throw new StorageServiceError(
        `Failed to cleanup expired sessions: ${error instanceof Error ? error.message : String(error)}`,
        StorageErrorCodes.INVALID_DATA,
        error
      );
    }
  }

  // User preferences
  async saveUserPreferences(userId: string, preferences: UserPreferences): Promise<void> {
    try {
      const preferencesKey = `users/${userId}/preferences.json`;
      await this.s3Client.send(new PutObjectCommand({
        Bucket: this.bucketName,
        Key: preferencesKey,
        Body: JSON.stringify(preferences),
        ContentType: 'application/json'
      }));
    } catch (error) {
      throw new StorageServiceError(
        `Failed to save user preferences: ${error instanceof Error ? error.message : String(error)}`,
        StorageErrorCodes.INVALID_DATA,
        error
      );
    }
  }

  async getUserPreferences(userId: string): Promise<UserPreferences | null> {
    try {
      const preferencesKey = `users/${userId}/preferences.json`;
      const response = await this.s3Client.send(new GetObjectCommand({
        Bucket: this.bucketName,
        Key: preferencesKey
      }));

      if (!response.Body) {
        return null;
      }

      return JSON.parse(await response.Body.transformToString()) as UserPreferences;
    } catch (error) {
      if (error instanceof Error && error.name === 'NoSuchKey') {
        return null;
      }
      throw new StorageServiceError(
        `Failed to get user preferences: ${error instanceof Error ? error.message : String(error)}`,
        StorageErrorCodes.INVALID_DATA,
        error
      );
    }
  }

  // Game history and retrieval
  async getGameHistory(userId?: string, limit: number = 50): Promise<GeneratedGame[]> {
    const games = await this.listGames(userId, limit);
    return games.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  async searchGames(query: string, userId?: string): Promise<GeneratedGame[]> {
    const games = await this.listGames(userId);
    const lowerQuery = query.toLowerCase();
    
    return games.filter(game => 
      game.specification?.title?.toLowerCase().includes(lowerQuery) ||
      game.specification?.genre?.toLowerCase().includes(lowerQuery) ||
      game.prompt.toLowerCase().includes(lowerQuery)
    );
  }

  async getRecentGames(userId?: string, limit: number = 10): Promise<GeneratedGame[]> {
    const games = await this.listGames(userId, limit * 2); // Get more to filter by recent play
    return games
      .filter(game => game.lastPlayed)
      .sort((a, b) => (b.lastPlayed?.getTime() || 0) - (a.lastPlayed?.getTime() || 0))
      .slice(0, limit);
  }

  async getPopularGames(limit: number = 10): Promise<GeneratedGame[]> {
    const games = await this.listGames(undefined, limit * 3); // Get more to sort by popularity
    return games
      .sort((a, b) => b.playTime - a.playTime)
      .slice(0, limit);
  }

  // Cross-session continuity
  async restoreSession(sessionId: string): Promise<GameSession | null> {
    return this.getSession(sessionId);
  }

  async migrateSession(oldSessionId: string, newSessionId: string): Promise<void> {
    const oldSession = await this.getSession(oldSessionId);
    if (!oldSession) {
      throw new StorageServiceError(
        `Session not found: ${oldSessionId}`,
        StorageErrorCodes.SESSION_NOT_FOUND
      );
    }

    const newSession = { ...oldSession, sessionId: newSessionId };
    await this.saveSession(newSession);
    await this.deleteSession(oldSessionId);
  }

  async mergeSessionData(targetSessionId: string, sourceSessionId: string): Promise<void> {
    const [targetSession, sourceSession] = await Promise.all([
      this.getSession(targetSessionId),
      this.getSession(sourceSessionId)
    ]);

    if (!targetSession || !sourceSession) {
      throw new StorageServiceError(
        'One or both sessions not found',
        StorageErrorCodes.SESSION_NOT_FOUND
      );
    }

    // Merge conversation history
    const mergedConversation = [...targetSession.conversation, ...sourceSession.conversation]
      .sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());

    // Merge generated games (avoid duplicates)
    const existingGameIds = new Set(targetSession.generatedGames.map(g => g.gameId));
    const newGames = sourceSession.generatedGames.filter(g => !existingGameIds.has(g.gameId));

    const mergedSession: GameSession = {
      ...targetSession,
      conversation: mergedConversation,
      generatedGames: [...targetSession.generatedGames, ...newGames],
      lastActivity: new Date()
    };

    await this.saveSession(mergedSession);
    await this.deleteSession(sourceSessionId);
  }

  // Archive and cleanup
  async archiveGame(gameId: string, reason: string): Promise<GameArchive> {
    const game = await this.getGame(gameId);
    if (!game) {
      throw new StorageServiceError(
        `Game not found: ${gameId}`,
        StorageErrorCodes.GAME_NOT_FOUND
      );
    }

    const archiveId = uuidv4();
    const archive: GameArchive = {
      archiveId,
      gameId,
      archivedAt: new Date(),
      reason: reason as any,
      metadata: {
        originalSize: JSON.stringify(game).length,
        compressedSize: 0, // Would implement compression
        lastPlayed: game.lastPlayed || game.createdAt,
        playCount: Math.floor(game.playTime / 60) // Estimate play count from play time
      }
    };

    try {
      // Save archive metadata
      await this.s3Client.send(new PutObjectCommand({
        Bucket: this.bucketName,
        Key: `archives/${archiveId}.json`,
        Body: JSON.stringify({ archive, game }),
        ContentType: 'application/json'
      }));

      // Move game to archive location
      await this.s3Client.send(new CopyObjectCommand({
        Bucket: this.bucketName,
        CopySource: `${this.bucketName}/games/${gameId}/game.json`,
        Key: `archives/games/${gameId}.json`
      }));

      // Delete original game
      await this.deleteGame(gameId);

      return archive;
    } catch (error) {
      throw new StorageServiceError(
        `Failed to archive game: ${error instanceof Error ? error.message : String(error)}`,
        StorageErrorCodes.INVALID_DATA,
        error
      );
    }
  }

  async restoreArchivedGame(archiveId: string): Promise<GeneratedGame> {
    try {
      const archiveKey = `archives/${archiveId}.json`;
      const response = await this.s3Client.send(new GetObjectCommand({
        Bucket: this.bucketName,
        Key: archiveKey
      }));

      if (!response.Body) {
        throw new StorageServiceError(
          `Archive not found: ${archiveId}`,
          StorageErrorCodes.GAME_NOT_FOUND
        );
      }

      const archiveData = JSON.parse(await response.Body.transformToString());
      const game = archiveData.game as GeneratedGame;

      // Restore game
      await this.saveGame(game);

      // Delete archive
      await this.s3Client.send(new DeleteObjectCommand({
        Bucket: this.bucketName,
        Key: archiveKey
      }));

      return game;
    } catch (error) {
      throw new StorageServiceError(
        `Failed to restore archived game: ${error instanceof Error ? error.message : String(error)}`,
        StorageErrorCodes.RESTORE_FAILED,
        error
      );
    }
  }

  async listArchivedGames(userId?: string): Promise<GameArchive[]> {
    try {
      const response = await this.s3Client.send(new ListObjectsV2Command({
        Bucket: this.bucketName,
        Prefix: 'archives/'
      }));

      if (!response.Contents) {
        return [];
      }

      const archives: GameArchive[] = [];
      for (const obj of response.Contents) {
        if (obj.Key && obj.Key.endsWith('.json') && !obj.Key.includes('/games/')) {
          const archiveResponse = await this.s3Client.send(new GetObjectCommand({
            Bucket: this.bucketName,
            Key: obj.Key
          }));
          
          if (archiveResponse.Body) {
            const archiveData = JSON.parse(await archiveResponse.Body.transformToString());
            const archive = archiveData.archive as GameArchive;
            archive.archivedAt = new Date(archive.archivedAt);
            
            if (!userId || archiveData.game?.userId === userId) {
              archives.push(archive);
            }
          }
        }
      }

      return archives.sort((a, b) => b.archivedAt.getTime() - a.archivedAt.getTime());
    } catch (error) {
      throw new StorageServiceError(
        `Failed to list archived games: ${error instanceof Error ? error.message : String(error)}`,
        StorageErrorCodes.INVALID_DATA,
        error
      );
    }
  }

  async permanentlyDeleteGame(gameId: string): Promise<void> {
    // Delete from both active and archive locations
    try {
      await this.deleteGame(gameId);
    } catch (error) {
      // Game might already be deleted from active location
    }

    try {
      await this.s3Client.send(new DeleteObjectCommand({
        Bucket: this.bucketName,
        Key: `archives/games/${gameId}.json`
      }));
    } catch (error) {
      // Game might not be in archive
    }
  }

  async applyCleanupPolicy(policy: StoragePolicy): Promise<number> {
    let cleanedCount = 0;

    // Clean up expired sessions
    cleanedCount += await this.cleanupExpiredSessions();

    // Archive old inactive games
    const cutoffDate = new Date(Date.now() - policy.maxInactiveGames * 24 * 60 * 60 * 1000);
    const games = await this.listGames();
    
    for (const game of games) {
      const lastActivity = game.lastPlayed || game.createdAt;
      if (lastActivity < cutoffDate) {
        await this.archiveGame(game.gameId, 'auto_cleanup');
        cleanedCount++;
      }
    }

    return cleanedCount;
  }

  // Monitoring and metrics
  async getStorageMetrics(): Promise<StorageMetrics> {
    try {
      const [gamesResponse, sessionsResponse] = await Promise.all([
        this.s3Client.send(new ListObjectsV2Command({
          Bucket: this.bucketName,
          Prefix: 'games/'
        })),
        this.s3Client.send(new ListObjectsV2Command({
          Bucket: this.bucketName,
          Prefix: 'sessions/'
        }))
      ]);

      const gameObjects = gamesResponse.Contents?.filter(obj => obj.Key?.endsWith('/game.json')) || [];
      const sessionObjects = sessionsResponse.Contents || [];

      const totalStorageUsed = [...gameObjects, ...sessionObjects]
        .reduce((total, obj) => total + (obj.Size || 0), 0);

      const games = await this.listGames(undefined, gameObjects.length);
      const gameDates = games.map(g => g.createdAt).sort((a, b) => a.getTime() - b.getTime());

      return {
        totalGames: gameObjects.length,
        totalSessions: sessionObjects.length,
        totalStorageUsed,
        averageGameSize: gameObjects.length > 0 ? totalStorageUsed / gameObjects.length : 0,
        oldestGame: gameDates[0] || new Date(),
        newestGame: gameDates[gameDates.length - 1] || new Date(),
        activeSessionCount: sessionObjects.length
      };
    } catch (error) {
      throw new StorageServiceError(
        `Failed to get storage metrics: ${error instanceof Error ? error.message : String(error)}`,
        StorageErrorCodes.INVALID_DATA,
        error
      );
    }
  }

  async createBackup(type: 'full' | 'incremental'): Promise<BackupInfo> {
    const backupId = uuidv4();
    const timestamp = new Date();

    try {
      const metrics = await this.getStorageMetrics();
      
      const backupInfo: BackupInfo = {
        backupId,
        timestamp,
        type,
        status: 'completed',
        size: metrics.totalStorageUsed,
        gameCount: metrics.totalGames,
        sessionCount: metrics.totalSessions
      };

      // Save backup metadata
      await this.s3Client.send(new PutObjectCommand({
        Bucket: this.bucketName,
        Key: `backups/${backupId}/metadata.json`,
        Body: JSON.stringify(backupInfo),
        ContentType: 'application/json'
      }));

      return backupInfo;
    } catch (error) {
      throw new StorageServiceError(
        `Failed to create backup: ${error instanceof Error ? error.message : String(error)}`,
        StorageErrorCodes.BACKUP_FAILED,
        error
      );
    }
  }

  async restoreFromBackup(_backupId: string): Promise<void> {
    // Implementation would depend on backup strategy
    throw new StorageServiceError(
      'Backup restore not implemented',
      StorageErrorCodes.RESTORE_FAILED
    );
  }

  async validateDataIntegrity(): Promise<{ valid: boolean; errors: string[] }> {
    const errors: string[] = [];

    try {
      // Validate games
      const games = await this.listGames();
      for (const game of games) {
        if (!game.gameId || !game.createdAt) {
          errors.push(`Invalid game data: ${game.gameId}`);
        }
      }

      // Validate sessions
      const response = await this.s3Client.send(new ListObjectsV2Command({
        Bucket: this.bucketName,
        Prefix: 'sessions/'
      }));

      if (response.Contents) {
        for (const obj of response.Contents) {
          if (obj.Key) {
            const sessionId = obj.Key.replace('sessions/', '').replace('.json', '');
            const session = await this.getSession(sessionId);
            if (!session || !session.sessionId) {
              errors.push(`Invalid session data: ${sessionId}`);
            }
          }
        }
      }

      return {
        valid: errors.length === 0,
        errors
      };
    } catch (error) {
      return {
        valid: false,
        errors: [`Integrity check failed: ${error instanceof Error ? error.message : String(error)}`]
      };
    }
  }

  // Helper methods
  private async saveGameVersionToS3(version: GameVersion): Promise<void> {
    const versionKey = `games/${version.gameId}/versions/${version.versionId}.json`;
    await this.s3Client.send(new PutObjectCommand({
      Bucket: this.bucketName,
      Key: versionKey,
      Body: JSON.stringify(version),
      ContentType: 'application/json'
    }));
  }

  private async getNextVersionNumber(gameId: string): Promise<number> {
    const versions = await this.getGameVersions(gameId);
    return versions.length > 0 ? Math.max(...versions.map(v => v.version)) + 1 : 1;
  }

  private calculateChecksum(data: string): string {
    // Simple checksum implementation - in production, use crypto
    let hash = 0;
    for (let i = 0; i < data.length; i++) {
      const char = data.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash; // Convert to 32-bit integer
    }
    return hash.toString(16);
  }
}