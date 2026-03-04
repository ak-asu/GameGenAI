// Backend Session Manager (simplified for Lambda)

import { v4 as uuidv4 } from 'uuid';
import { S3StorageService } from './S3StorageService';

interface GameSession {
  sessionId: string;
  userId?: string;
  conversation: any[];
  generatedGames: any[];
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

export class SessionManager {
  private storageService: S3StorageService;

  constructor(storageService: S3StorageService) {
    this.storageService = storageService;
  }

  async createSession(userId?: string, preferences?: UserPreferences): Promise<GameSession> {
    const sessionId = uuidv4();
    const now = new Date();

    const session: GameSession = {
      sessionId,
      userId,
      conversation: [],
      generatedGames: [],
      preferences: preferences || await this.getDefaultPreferences(userId),
      createdAt: now,
      lastActivity: now
    };

    await this.storageService.saveSession(session);
    return session;
  }

  async loadSession(sessionId: string): Promise<GameSession | null> {
    const session = await this.storageService.getSession(sessionId);
    if (session && this.isSessionValid(session)) {
      // Update last activity
      session.lastActivity = new Date();
      await this.storageService.updateSession(sessionId, { lastActivity: session.lastActivity });
      return session;
    }
    return null;
  }

  async resumeOrCreateSession(userId?: string, deviceFingerprint?: string): Promise<GameSession> {
    if (userId) {
      // Try to find the most recent active session for this user
      const userSessions = await this.storageService.listUserSessions(userId);
      const recentSession = userSessions
        .filter(s => this.isSessionValid(s.data))
        .sort((a, b) => b.data.lastActivity.getTime() - a.data.lastActivity.getTime())[0];

      if (recentSession) {
        const session = await this.loadSession(recentSession.sessionId);
        if (session) {
          return session;
        }
      }
    }

    // Create new session
    const preferences = userId ? await this.storageService.getUserPreferences(userId) : undefined;
    return await this.createSession(userId, preferences || undefined);
  }

  async migrateAnonymousSession(userId: string): Promise<void> {
    // This would be implemented based on current session context
    // For now, just a placeholder
  }

  async syncAcrossDevices(userId: string): Promise<void> {
    if (!userId) {
      return;
    }

    // Get all user sessions
    const userSessions = await this.storageService.listUserSessions(userId);
    
    if (userSessions.length <= 1) {
      return; // Nothing to sync
    }

    // Find the most recently active session
    const mostRecentSession = userSessions
      .sort((a, b) => b.data.lastActivity.getTime() - a.data.lastActivity.getTime())[0];

    // Implementation would sync data between sessions
  }

  async getSessionHistory(userId: string, limit: number = 10): Promise<GameSession[]> {
    const userSessions = await this.storageService.listUserSessions(userId);
    return userSessions
      .map(s => s.data)
      .sort((a, b) => b.lastActivity.getTime() - a.lastActivity.getTime())
      .slice(0, limit);
  }

  private isSessionValid(session: GameSession): boolean {
    const now = new Date();
    const sessionAge = now.getTime() - session.lastActivity.getTime();
    const maxAge = 30 * 60 * 1000; // 30 minutes in milliseconds
    return sessionAge < maxAge;
  }

  private async getDefaultPreferences(userId?: string): Promise<UserPreferences> {
    if (userId) {
      const stored = await this.storageService.getUserPreferences(userId);
      if (stored) {
        return stored;
      }
    }

    return {
      theme: 'dark',
      autoSave: true,
      showGameInfo: true,
      keyboardShortcuts: true,
      preferredGenres: [],
      difficultyLevel: 'medium',
      visualStyle: 'pixel',
      keyboardLayout: 'qwerty'
    };
  }
}