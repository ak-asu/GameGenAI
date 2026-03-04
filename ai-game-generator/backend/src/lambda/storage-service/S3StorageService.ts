// Backend S3 Storage Service (simplified version for Lambda)

import {
  S3Client,
  GetObjectCommand,
  PutObjectCommand,
  DeleteObjectCommand,
  ListObjectsV2Command,
  CopyObjectCommand
} from '@aws-sdk/client-s3';
import { v4 as uuidv4 } from 'uuid';

// Simplified interfaces for backend use
interface GeneratedGame {
  gameId: string;
  prompt: string;
  specification: any;
  design: any;
  code: any;
  testResults: any;
  playTime: number;
  errorCount: number;
  status: 'active' | 'archived' | 'error';
  createdAt: Date;
  lastPlayed?: Date;
}

interface GameSession {
  sessionId: string;
  userId?: string;
  conversation: any[];
  generatedGames: GeneratedGame[];
  currentGame?: string;
  preferences: any;
  createdAt: Date;
  lastActivity: Date;
}

interface UserPreferences {
  theme: 'light' | 'dark';
  autoSave: boolean;
  showGameInfo: boolean;
  keyboardShortcuts: boolean;
  preferredGenres?: string[];
  difficultyLevel?: 'easy' | 'medium' | 'hard';
  visualStyle?: string;
  keyboardLayout?: 'qwerty' | 'azerty' | 'dvorak';
}

interface GameVersion {
  versionId: string;
  gameId: string;
  version: number;
  code: string;
  metadata: any;
  createdAt: Date;
  isActive: boolean;
}

export class S3StorageService {
  private s3Client: S3Client;
  private bucketName: string;

  constructor(bucketName: string, region: string = 'us-east-1') {
    this.bucketName = bucketName;
    this.s3Client = new S3Client({ region });
  }

  // Game operations
  async saveGame(game: GeneratedGame): Promise<string> {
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
        createdAt: game.createdAt.toISOString(),
        status: game.status
      }
    }));

    return game.gameId;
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

      return gameData as GeneratedGame;
    } catch (error) {
      if ((error as any).name === 'NoSuchKey') {
        return null;
      }
      throw error;
    }
  }

  async updateGame(gameId: string, updates: Partial<GeneratedGame>): Promise<void> {
    const existingGame = await this.getGame(gameId);
    if (!existingGame) {
      throw new Error(`Game not found: ${gameId}`);
    }

    const updatedGame = { ...existingGame, ...updates };
    await this.saveGame(updatedGame);
  }

  async deleteGame(gameId: string): Promise<void> {
    await this.s3Client.send(new DeleteObjectCommand({
      Bucket: this.bucketName,
      Key: `games/${gameId}/game.json`
    }));

    // Delete all versions
    const versions = await this.getGameVersions(gameId);
    for (const version of versions) {
      await this.deleteGameVersion(gameId, version.versionId);
    }
  }

  async listGames(userId?: string, limit: number = 50, offset: number = 0): Promise<GeneratedGame[]> {
    const response = await this.s3Client.send(new ListObjectsV2Command({
      Bucket: this.bucketName,
      Prefix: 'games/',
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
        if (game) {
          games.push(game);
        }
      }
    }

    return games;
  }

  // Game versioning
  async createGameVersion(gameId: string, code: string, metadata: any): Promise<GameVersion> {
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
  }

  async getGameVersions(gameId: string): Promise<GameVersion[]> {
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
      if ((error as any).name === 'NoSuchKey') {
        return null;
      }
      throw error;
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
    await this.s3Client.send(new DeleteObjectCommand({
      Bucket: this.bucketName,
      Key: `games/${gameId}/versions/${versionId}.json`
    }));
  }

  // Session management
  async saveSession(session: GameSession): Promise<void> {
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
      
      return sessionData as GameSession;
    } catch (error) {
      if ((error as any).name === 'NoSuchKey') {
        return null;
      }
      throw error;
    }
  }

  async updateSession(sessionId: string, updates: Partial<GameSession>): Promise<void> {
    const existingSession = await this.getSession(sessionId);
    if (!existingSession) {
      throw new Error(`Session not found: ${sessionId}`);
    }

    const updatedSession = { ...existingSession, ...updates };
    await this.saveSession(updatedSession);
  }

  async deleteSession(sessionId: string): Promise<void> {
    await this.s3Client.send(new DeleteObjectCommand({
      Bucket: this.bucketName,
      Key: `sessions/${sessionId}.json`
    }));
  }

  async listUserSessions(userId: string): Promise<any[]> {
    const response = await this.s3Client.send(new ListObjectsV2Command({
      Bucket: this.bucketName,
      Prefix: 'sessions/'
    }));

    if (!response.Contents) {
      return [];
    }

    const sessions: any[] = [];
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
              accessCount: 1,
              totalPlayTime: session.generatedGames.reduce((total, game) => total + game.playTime, 0),
              gamesGenerated: session.generatedGames.length
            },
            expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) // 30 days
          });
        }
      }
    }

    return sessions;
  }

  async cleanupExpiredSessions(): Promise<number> {
    const cutoffDate = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000); // 30 days
    let deletedCount = 0;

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
  }

  // User preferences
  async saveUserPreferences(userId: string, preferences: UserPreferences): Promise<void> {
    const preferencesKey = `users/${userId}/preferences.json`;
    await this.s3Client.send(new PutObjectCommand({
      Bucket: this.bucketName,
      Key: preferencesKey,
      Body: JSON.stringify(preferences),
      ContentType: 'application/json'
    }));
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
      if ((error as any).name === 'NoSuchKey') {
        return null;
      }
      throw error;
    }
  }

  // Additional methods would be implemented similarly...
  // For brevity, including key methods only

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

  // Placeholder implementations for other required methods
  async getGameHistory(userId?: string, limit: number = 50): Promise<GeneratedGame[]> {
    const games = await this.listGames(userId, limit);
    return games.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  async searchGames(query: string, userId?: string): Promise<GeneratedGame[]> {
    const games = await this.listGames(userId);
    const lowerQuery = query.toLowerCase();
    
    return games.filter(game => 
      game.prompt.toLowerCase().includes(lowerQuery)
    );
  }

  async getRecentGames(userId?: string, limit: number = 10): Promise<GeneratedGame[]> {
    const games = await this.listGames(userId, limit * 2);
    return games
      .filter(game => game.lastPlayed)
      .sort((a, b) => (b.lastPlayed?.getTime() || 0) - (a.lastPlayed?.getTime() || 0))
      .slice(0, limit);
  }

  async getPopularGames(limit: number = 10): Promise<GeneratedGame[]> {
    const games = await this.listGames(undefined, limit * 3);
    return games
      .sort((a, b) => b.playTime - a.playTime)
      .slice(0, limit);
  }

  async restoreSession(sessionId: string): Promise<GameSession | null> {
    return this.getSession(sessionId);
  }

  async migrateSession(oldSessionId: string, newSessionId: string): Promise<void> {
    const oldSession = await this.getSession(oldSessionId);
    if (!oldSession) {
      throw new Error(`Session not found: ${oldSessionId}`);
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
      throw new Error('One or both sessions not found');
    }

    // Merge conversation history
    const mergedConversation = [...targetSession.conversation, ...sourceSession.conversation]
      .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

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

  async archiveGame(gameId: string, reason: string): Promise<any> {
    const game = await this.getGame(gameId);
    if (!game) {
      throw new Error(`Game not found: ${gameId}`);
    }

    const archiveId = uuidv4();
    const archive = {
      archiveId,
      gameId,
      archivedAt: new Date(),
      reason,
      metadata: {
        originalSize: JSON.stringify(game).length,
        compressedSize: 0,
        lastPlayed: game.lastPlayed || game.createdAt,
        playCount: Math.floor(game.playTime / 60)
      }
    };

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
  }

  async restoreArchivedGame(archiveId: string): Promise<GeneratedGame> {
    const archiveKey = `archives/${archiveId}.json`;
    const response = await this.s3Client.send(new GetObjectCommand({
      Bucket: this.bucketName,
      Key: archiveKey
    }));

    if (!response.Body) {
      throw new Error(`Archive not found: ${archiveId}`);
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
  }

  async listArchivedGames(userId?: string): Promise<any[]> {
    const response = await this.s3Client.send(new ListObjectsV2Command({
      Bucket: this.bucketName,
      Prefix: 'archives/'
    }));

    if (!response.Contents) {
      return [];
    }

    const archives: any[] = [];
    for (const obj of response.Contents) {
      if (obj.Key && obj.Key.endsWith('.json') && !obj.Key.includes('/games/')) {
        const archiveResponse = await this.s3Client.send(new GetObjectCommand({
          Bucket: this.bucketName,
          Key: obj.Key
        }));
        
        if (archiveResponse.Body) {
          const archiveData = JSON.parse(await archiveResponse.Body.transformToString());
          const archive = archiveData.archive;
          archive.archivedAt = new Date(archive.archivedAt);
          
          if (!userId || archiveData.game?.userId === userId) {
            archives.push(archive);
          }
        }
      }
    }

    return archives.sort((a, b) => b.archivedAt.getTime() - a.archivedAt.getTime());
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

  async applyCleanupPolicy(policy: any): Promise<number> {
    let cleanedCount = 0;

    // Clean up expired sessions
    cleanedCount += await this.cleanupExpiredSessions();

    // Archive old inactive games
    const cutoffDate = new Date(Date.now() - (policy.maxInactiveGames || 90) * 24 * 60 * 60 * 1000);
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

  async getStorageMetrics(): Promise<any> {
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
  }

  async createBackup(type: 'full' | 'incremental'): Promise<any> {
    const backupId = uuidv4();
    const timestamp = new Date();

    const metrics = await this.getStorageMetrics();
    
    const backupInfo = {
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
  }

  async restoreFromBackup(backupId: string): Promise<void> {
    throw new Error('Backup restore not implemented');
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
}