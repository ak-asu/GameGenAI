// Lambda function for storage service operations

import { APIGatewayProxyEvent, APIGatewayProxyResult, Context } from 'aws-lambda';
import { S3StorageService } from './S3StorageService';
import { SessionManager } from './SessionManager';
import { CleanupService } from './CleanupService';

// Initialize services
const bucketName = process.env.GAME_STORAGE_BUCKET!;
const storageService = new S3StorageService(bucketName);
const sessionManager = new SessionManager(storageService);
const cleanupService = new CleanupService(storageService);

interface StorageRequest {
  action: string;
  data?: any;
  sessionId?: string;
  userId?: string;
  gameId?: string;
  versionId?: string;
}

export const handler = async (
  event: APIGatewayProxyEvent,
  context: Context
): Promise<APIGatewayProxyResult> => {
  const headers = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type,X-Amz-Date,Authorization,X-Api-Key',
    'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS'
  };

  try {
    // Handle CORS preflight
    if (event.httpMethod === 'OPTIONS') {
      return {
        statusCode: 200,
        headers,
        body: ''
      };
    }

    const request: StorageRequest = JSON.parse(event.body || '{}');
    const { action, data, sessionId, userId, gameId, versionId } = request;

    let result: any;

    switch (action) {
      // Game operations
      case 'saveGame':
        result = await storageService.saveGame(data);
        break;

      case 'getGame':
        if (!gameId) throw new Error('gameId is required');
        result = await storageService.getGame(gameId);
        break;

      case 'updateGame':
        if (!gameId) throw new Error('gameId is required');
        await storageService.updateGame(gameId, data);
        result = { success: true };
        break;

      case 'deleteGame':
        if (!gameId) throw new Error('gameId is required');
        await storageService.deleteGame(gameId);
        result = { success: true };
        break;

      case 'listGames':
        result = await storageService.listGames(userId, data?.limit, data?.offset);
        break;

      // Game versioning
      case 'createGameVersion':
        if (!gameId) throw new Error('gameId is required');
        result = await storageService.createGameVersion(gameId, data.code, data.metadata);
        break;

      case 'getGameVersions':
        if (!gameId) throw new Error('gameId is required');
        result = await storageService.getGameVersions(gameId);
        break;

      case 'getGameVersion':
        if (!gameId || !versionId) throw new Error('gameId and versionId are required');
        result = await storageService.getGameVersion(gameId, versionId);
        break;

      case 'setActiveVersion':
        if (!gameId || !versionId) throw new Error('gameId and versionId are required');
        await storageService.setActiveVersion(gameId, versionId);
        result = { success: true };
        break;

      case 'deleteGameVersion':
        if (!gameId || !versionId) throw new Error('gameId and versionId are required');
        await storageService.deleteGameVersion(gameId, versionId);
        result = { success: true };
        break;

      // Session management
      case 'saveSession':
        await storageService.saveSession(data);
        result = { success: true };
        break;

      case 'getSession':
        if (!sessionId) throw new Error('sessionId is required');
        result = await storageService.getSession(sessionId);
        break;

      case 'updateSession':
        if (!sessionId) throw new Error('sessionId is required');
        await storageService.updateSession(sessionId, data);
        result = { success: true };
        break;

      case 'deleteSession':
        if (!sessionId) throw new Error('sessionId is required');
        await storageService.deleteSession(sessionId);
        result = { success: true };
        break;

      case 'listUserSessions':
        if (!userId) throw new Error('userId is required');
        result = await storageService.listUserSessions(userId);
        break;

      case 'cleanupExpiredSessions':
        result = await storageService.cleanupExpiredSessions();
        break;

      // User preferences
      case 'saveUserPreferences':
        if (!userId) throw new Error('userId is required');
        await storageService.saveUserPreferences(userId, data);
        result = { success: true };
        break;

      case 'getUserPreferences':
        if (!userId) throw new Error('userId is required');
        result = await storageService.getUserPreferences(userId);
        break;

      // Game history and retrieval
      case 'getGameHistory':
        result = await storageService.getGameHistory(userId, data?.limit);
        break;

      case 'searchGames':
        result = await storageService.searchGames(data.query, userId);
        break;

      case 'getRecentGames':
        result = await storageService.getRecentGames(userId, data?.limit);
        break;

      case 'getPopularGames':
        result = await storageService.getPopularGames(data?.limit);
        break;

      // Cross-session continuity
      case 'restoreSession':
        if (!sessionId) throw new Error('sessionId is required');
        result = await storageService.restoreSession(sessionId);
        break;

      case 'migrateSession':
        if (!data.oldSessionId || !data.newSessionId) {
          throw new Error('oldSessionId and newSessionId are required');
        }
        await storageService.migrateSession(data.oldSessionId, data.newSessionId);
        result = { success: true };
        break;

      case 'mergeSessionData':
        if (!data.targetSessionId || !data.sourceSessionId) {
          throw new Error('targetSessionId and sourceSessionId are required');
        }
        await storageService.mergeSessionData(data.targetSessionId, data.sourceSessionId);
        result = { success: true };
        break;

      // Archive and cleanup
      case 'archiveGame':
        if (!gameId) throw new Error('gameId is required');
        result = await storageService.archiveGame(gameId, data.reason);
        break;

      case 'restoreArchivedGame':
        if (!data.archiveId) throw new Error('archiveId is required');
        result = await storageService.restoreArchivedGame(data.archiveId);
        break;

      case 'listArchivedGames':
        result = await storageService.listArchivedGames(userId);
        break;

      case 'permanentlyDeleteGame':
        if (!gameId) throw new Error('gameId is required');
        await storageService.permanentlyDeleteGame(gameId);
        result = { success: true };
        break;

      case 'applyCleanupPolicy':
        result = await storageService.applyCleanupPolicy(data);
        break;

      // Monitoring and metrics
      case 'getStorageMetrics':
        result = await storageService.getStorageMetrics();
        break;

      case 'createBackup':
        result = await storageService.createBackup(data.type);
        break;

      case 'restoreFromBackup':
        if (!data.backupId) throw new Error('backupId is required');
        await storageService.restoreFromBackup(data.backupId);
        result = { success: true };
        break;

      case 'validateDataIntegrity':
        result = await storageService.validateDataIntegrity();
        break;

      // Session Manager operations
      case 'createSession':
        result = await sessionManager.createSession(userId, data?.preferences);
        break;

      case 'loadSession':
        if (!sessionId) throw new Error('sessionId is required');
        result = await sessionManager.loadSession(sessionId);
        break;

      case 'resumeOrCreateSession':
        result = await sessionManager.resumeOrCreateSession(userId, data?.deviceFingerprint);
        break;

      case 'migrateAnonymousSession':
        if (!userId) throw new Error('userId is required');
        await sessionManager.migrateAnonymousSession(userId);
        result = { success: true };
        break;

      case 'syncAcrossDevices':
        if (!userId) throw new Error('userId is required');
        await sessionManager.syncAcrossDevices(userId);
        result = { success: true };
        break;

      case 'getSessionHistory':
        if (!userId) throw new Error('userId is required');
        result = await sessionManager.getSessionHistory(userId, data?.limit);
        break;

      // Cleanup Service operations
      case 'runCleanup':
        result = await cleanupService.runCleanup(data?.force);
        break;

      case 'runDeepClean':
        result = await cleanupService.runDeepClean();
        break;

      case 'runMonthlyArchival':
        result = await cleanupService.runMonthlyArchival();
        break;

      case 'getCleanupMetrics':
        result = await cleanupService.getCleanupMetrics();
        break;

      case 'updateCleanupPolicy':
        cleanupService.updatePolicy(data);
        result = { success: true };
        break;

      case 'updateCleanupSchedule':
        cleanupService.updateSchedule(data);
        result = { success: true };
        break;

      default:
        throw new Error(`Unknown action: ${action}`);
    }

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        success: true,
        data: result
      })
    };

  } catch (error) {
    console.error('Storage service error:', error);

    const err = error as any;
    return {
      statusCode: err.statusCode || 500,
      headers,
      body: JSON.stringify({
        success: false,
        error: {
          message: err.message || 'Internal server error',
          code: err.code || 'INTERNAL_ERROR',
          details: err.details
        }
      })
    };
  }
};