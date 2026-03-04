// Session management service for cross-session continuity

import { v4 as uuidv4 } from 'uuid';
import type { 
  GameSession, 
  UserPreferences, 
  GeneratedGame,
  ConversationMessage 
} from '../../types';
import type { IStorageService } from './StorageService';

export interface SessionManagerConfig {
  sessionTimeout: number; // minutes
  maxSessionsPerUser: number;
  autoSaveInterval: number; // minutes
  enableCrossBrowserSync: boolean;
}

export class SessionManager {
  private storageService: IStorageService;
  private config: SessionManagerConfig;
  private currentSession: GameSession | null = null;
  private autoSaveTimer: NodeJS.Timeout | null = null;
  private sessionCache = new Map<string, GameSession>();

  constructor(storageService: IStorageService, config?: Partial<SessionManagerConfig>) {
    this.storageService = storageService;
    this.config = {
      sessionTimeout: 30, // 30 minutes
      maxSessionsPerUser: 5,
      autoSaveInterval: 2, // 2 minutes
      enableCrossBrowserSync: true,
      ...config
    };
  }

  // Session lifecycle management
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
    this.currentSession = session;
    this.sessionCache.set(sessionId, session);
    
    this.startAutoSave();
    return session;
  }

  async loadSession(sessionId: string): Promise<GameSession | null> {
    // Check cache first
    if (this.sessionCache.has(sessionId)) {
      const cachedSession = this.sessionCache.get(sessionId)!;
      if (this.isSessionValid(cachedSession)) {
        this.currentSession = cachedSession;
        this.startAutoSave();
        return cachedSession;
      } else {
        this.sessionCache.delete(sessionId);
      }
    }

    // Load from storage
    const session = await this.storageService.getSession(sessionId);
    if (session && this.isSessionValid(session)) {
      // Update last activity
      session.lastActivity = new Date();
      await this.storageService.updateSession(sessionId, { lastActivity: session.lastActivity });
      
      this.currentSession = session;
      this.sessionCache.set(sessionId, session);
      this.startAutoSave();
      return session;
    }

    return null;
  }

  async resumeOrCreateSession(userId?: string, _deviceFingerprint?: string): Promise<GameSession> {
    if (userId) {
      // Try to find the most recent active session for this user
      const userSessions = await this.storageService.listUserSessions(userId);
      const recentSession = userSessions
        .filter(s => this.isSessionValid(s.data))
        .sort((a, b) => b.data.lastActivity.getTime() - a.data.lastActivity.getTime())[0];

      if (recentSession) {
        return await this.loadSession(recentSession.sessionId) || await this.createSession(userId);
      }
    }

    // Check localStorage for anonymous sessions
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const storedSessionId = localStorage.getItem('ai-game-generator-session');
        if (storedSessionId) {
          const session = await this.loadSession(storedSessionId);
          if (session) {
            return session;
          }
        }
      } catch (error) {
        console.warn('Failed to access localStorage:', error);
        // Continue to create new session
      }
    }

    // Create new session
    const preferences = userId ? await this.storageService.getUserPreferences(userId) : undefined;
    return await this.createSession(userId, preferences || undefined);
  }

  async saveCurrentSession(): Promise<void> {
    if (this.currentSession) {
      this.currentSession.lastActivity = new Date();
      await this.storageService.saveSession(this.currentSession);
      this.sessionCache.set(this.currentSession.sessionId, this.currentSession);
      
      // Save to localStorage for anonymous sessions
      if (typeof window !== 'undefined' && window.localStorage) {
        localStorage.setItem('ai-game-generator-session', this.currentSession.sessionId);
      }
    }
  }

  async endSession(): Promise<void> {
    if (this.currentSession) {
      await this.saveCurrentSession();
      this.stopAutoSave();
      this.sessionCache.delete(this.currentSession.sessionId);
      this.currentSession = null;
      
      if (typeof window !== 'undefined' && window.localStorage) {
        localStorage.removeItem('ai-game-generator-session');
      }
    }
  }

  // Session data management
  async addMessage(message: Omit<ConversationMessage, 'id' | 'timestamp'>): Promise<void> {
    if (!this.currentSession) {
      throw new Error('No active session');
    }

    const fullMessage: ConversationMessage = {
      id: uuidv4(),
      timestamp: new Date(),
      ...message
    };

    this.currentSession.conversation.push(fullMessage);
    this.currentSession.lastActivity = new Date();
  }

  async addGeneratedGame(game: GeneratedGame): Promise<void> {
    if (!this.currentSession) {
      throw new Error('No active session');
    }

    // Remove any existing game with the same ID
    this.currentSession.generatedGames = this.currentSession.generatedGames
      .filter(g => g.gameId !== game.gameId);
    
    this.currentSession.generatedGames.push(game);
    this.currentSession.currentGame = game.gameId;
    this.currentSession.lastActivity = new Date();

    // Also save the game separately for persistence
    await this.storageService.saveGame(game);
  }

  async updateGamePlayTime(gameId: string, additionalTime: number): Promise<void> {
    if (!this.currentSession) {
      return;
    }

    const game = this.currentSession.generatedGames.find(g => g.gameId === gameId);
    if (game) {
      game.playTime += additionalTime;
      game.lastPlayed = new Date();
      this.currentSession.lastActivity = new Date();
      
      // Update the stored game as well
      await this.storageService.updateGame(gameId, {
        playTime: game.playTime,
        lastPlayed: game.lastPlayed
      });
    }
  }

  async updatePreferences(preferences: Partial<UserPreferences>): Promise<void> {
    if (!this.currentSession) {
      throw new Error('No active session');
    }

    this.currentSession.preferences = { ...this.currentSession.preferences, ...preferences };
    this.currentSession.lastActivity = new Date();

    // Save preferences separately if user is logged in
    if (this.currentSession.userId) {
      await this.storageService.saveUserPreferences(
        this.currentSession.userId, 
        this.currentSession.preferences
      );
    }
  }

  // Cross-session continuity
  async migrateAnonymousSession(userId: string): Promise<void> {
    if (!this.currentSession || this.currentSession.userId) {
      return;
    }

    const oldSessionId = this.currentSession.sessionId;
    
    // Update current session with user ID
    this.currentSession.userId = userId;
    this.currentSession.lastActivity = new Date();

    // Check if user has existing sessions to merge
    const userSessions = await this.storageService.listUserSessions(userId);
    if (userSessions.length > 0) {
      // Merge with most recent user session
      const recentSession = userSessions
        .sort((a, b) => b.data.lastActivity.getTime() - a.data.lastActivity.getTime())[0];
      
      await this.storageService.mergeSessionData(recentSession.sessionId, oldSessionId);
      
      // Load the merged session
      const mergedSession = await this.storageService.getSession(recentSession.sessionId);
      if (mergedSession) {
        this.currentSession = mergedSession;
        this.sessionCache.set(mergedSession.sessionId, mergedSession);
      }
    } else {
      // Just update the current session
      await this.storageService.saveSession(this.currentSession);
    }

    // Load and save user preferences
    const preferences = await this.storageService.getUserPreferences(userId);
    if (preferences) {
      this.currentSession.preferences = { ...this.currentSession.preferences, ...preferences };
    } else {
      await this.storageService.saveUserPreferences(userId, this.currentSession.preferences);
    }
  }

  async syncAcrossDevices(userId: string): Promise<void> {
    if (!this.config.enableCrossBrowserSync || !userId) {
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

    // If current session is not the most recent, sync data
    if (this.currentSession && 
        this.currentSession.sessionId !== mostRecentSession.sessionId &&
        mostRecentSession.data.lastActivity > this.currentSession.lastActivity) {
      
      // Merge recent changes into current session
      const recentGames = mostRecentSession.data.generatedGames.filter(game => 
        !this.currentSession!.generatedGames.some(g => g.gameId === game.gameId)
      );

      const recentMessages = mostRecentSession.data.conversation.filter(msg =>
        msg.timestamp > this.currentSession!.lastActivity
      );

      this.currentSession.generatedGames.push(...recentGames);
      this.currentSession.conversation.push(...recentMessages);
      this.currentSession.conversation.sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());
      this.currentSession.preferences = { 
        ...this.currentSession.preferences, 
        ...mostRecentSession.data.preferences 
      };
      this.currentSession.lastActivity = new Date();

      await this.saveCurrentSession();
    }
  }

  // Session cleanup and management
  async cleanupUserSessions(userId: string): Promise<void> {
    const userSessions = await this.storageService.listUserSessions(userId);
    
    if (userSessions.length <= this.config.maxSessionsPerUser) {
      return;
    }

    // Keep the most recent sessions, delete the rest
    const sessionsToDelete = userSessions
      .sort((a, b) => b.data.lastActivity.getTime() - a.data.lastActivity.getTime())
      .slice(this.config.maxSessionsPerUser);

    for (const session of sessionsToDelete) {
      await this.storageService.deleteSession(session.sessionId);
      this.sessionCache.delete(session.sessionId);
    }
  }

  async getSessionHistory(userId: string, limit: number = 10): Promise<GameSession[]> {
    const userSessions = await this.storageService.listUserSessions(userId);
    return userSessions
      .map(s => s.data)
      .sort((a, b) => b.lastActivity.getTime() - a.lastActivity.getTime())
      .slice(0, limit);
  }

  // Getters
  getCurrentSession(): GameSession | null {
    return this.currentSession;
  }

  getCurrentSessionId(): string | null {
    return this.currentSession?.sessionId || null;
  }

  isSessionActive(): boolean {
    return this.currentSession !== null && this.isSessionValid(this.currentSession);
  }

  // Private methods
  private isSessionValid(session: GameSession): boolean {
    const now = new Date();
    const sessionAge = now.getTime() - session.lastActivity.getTime();
    const maxAge = this.config.sessionTimeout * 60 * 1000; // Convert to milliseconds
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

  private startAutoSave(): void {
    this.stopAutoSave();
    
    if (this.config.autoSaveInterval > 0) {
      this.autoSaveTimer = setInterval(async () => {
        try {
          await this.saveCurrentSession();
        } catch (error) {
          console.error('Auto-save failed:', error);
        }
      }, this.config.autoSaveInterval * 60 * 1000);
    }
  }

  private stopAutoSave(): void {
    if (this.autoSaveTimer) {
      clearInterval(this.autoSaveTimer);
      this.autoSaveTimer = null;
    }
  }
}