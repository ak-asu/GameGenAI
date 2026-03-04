import { v4 as uuidv4 } from 'uuid';

export interface UserSession {
  sessionId: string;
  userId?: string;
  isAuthenticated: boolean;
  permissions: string[];
  createdAt: Date;
  expiresAt: Date;
  lastActivity: Date;
  ipAddress?: string;
  userAgent?: string;
}

export interface AuthConfig {
  sessionTimeout: number; // in milliseconds
  maxConcurrentSessions: number;
  requireAuth: boolean;
}

export class AuthService {
  private sessions = new Map<string, UserSession>();
  private userSessions = new Map<string, Set<string>>(); // userId -> sessionIds
  private config: AuthConfig;

  constructor(config: Partial<AuthConfig> = {}) {
    this.config = {
      sessionTimeout: config.sessionTimeout || 24 * 60 * 60 * 1000, // 24 hours
      maxConcurrentSessions: config.maxConcurrentSessions || 5,
      requireAuth: config.requireAuth || false,
    };

    // Clean up expired sessions every 5 minutes
    setInterval(() => this.cleanupExpiredSessions(), 5 * 60 * 1000);
  }

  /**
   * Create a new user session
   */
  createSession(userId?: string, metadata?: { ipAddress?: string; userAgent?: string }): UserSession {
    const sessionId = uuidv4();
    const now = new Date();
    
    const session: UserSession = {
      sessionId,
      userId,
      isAuthenticated: !this.config.requireAuth || !!userId,
      permissions: this.getDefaultPermissions(userId),
      createdAt: now,
      expiresAt: new Date(now.getTime() + this.config.sessionTimeout),
      lastActivity: now,
      ipAddress: metadata?.ipAddress,
      userAgent: metadata?.userAgent,
    };

    // Enforce concurrent session limits
    if (userId) {
      this.enforceConcurrentSessionLimit(userId);
      
      if (!this.userSessions.has(userId)) {
        this.userSessions.set(userId, new Set());
      }
      this.userSessions.get(userId)!.add(sessionId);
    }

    this.sessions.set(sessionId, session);
    return session;
  }

  /**
   * Validate and refresh a session
   */
  validateSession(sessionId: string, metadata?: { ipAddress?: string }): UserSession | null {
    const session = this.sessions.get(sessionId);
    
    if (!session) {
      return null;
    }

    // Check if session is expired
    if (new Date() > session.expiresAt) {
      this.destroySession(sessionId);
      return null;
    }

    // Validate IP address if provided (basic security check)
    if (metadata?.ipAddress && session.ipAddress && session.ipAddress !== metadata.ipAddress) {
      console.warn(`Session ${sessionId} accessed from different IP: ${metadata.ipAddress} vs ${session.ipAddress}`);
      // In production, you might want to invalidate the session here
    }

    // Refresh session
    session.lastActivity = new Date();
    session.expiresAt = new Date(Date.now() + this.config.sessionTimeout);

    return session;
  }

  /**
   * Destroy a session
   */
  destroySession(sessionId: string): boolean {
    const session = this.sessions.get(sessionId);
    
    if (!session) {
      return false;
    }

    // Remove from user sessions tracking
    if (session.userId) {
      const userSessionSet = this.userSessions.get(session.userId);
      if (userSessionSet) {
        userSessionSet.delete(sessionId);
        if (userSessionSet.size === 0) {
          this.userSessions.delete(session.userId);
        }
      }
    }

    this.sessions.delete(sessionId);
    return true;
  }

  /**
   * Check if user has permission
   */
  hasPermission(sessionId: string, permission: string): boolean {
    const session = this.sessions.get(sessionId);
    
    if (!session || !session.isAuthenticated) {
      return false;
    }

    return session.permissions.includes(permission) || session.permissions.includes('*');
  }

  /**
   * Get session info
   */
  getSession(sessionId: string): UserSession | null {
    return this.sessions.get(sessionId) || null;
  }

  /**
   * Get all sessions for a user
   */
  getUserSessions(userId: string): UserSession[] {
    const sessionIds = this.userSessions.get(userId);
    if (!sessionIds) {
      return [];
    }

    return Array.from(sessionIds)
      .map(id => this.sessions.get(id))
      .filter((session): session is UserSession => session !== undefined);
  }

  /**
   * Destroy all sessions for a user
   */
  destroyUserSessions(userId: string): number {
    const sessionIds = this.userSessions.get(userId);
    if (!sessionIds) {
      return 0;
    }

    let destroyedCount = 0;
    for (const sessionId of sessionIds) {
      if (this.destroySession(sessionId)) {
        destroyedCount++;
      }
    }

    return destroyedCount;
  }

  private getDefaultPermissions(userId?: string): string[] {
    if (!userId) {
      // Anonymous users get basic permissions
      return ['game:generate', 'game:play'];
    }

    // Authenticated users get full permissions
    return ['game:generate', 'game:play', 'game:save', 'game:share', 'session:manage'];
  }

  private enforceConcurrentSessionLimit(userId: string): void {
    const userSessionSet = this.userSessions.get(userId);
    
    if (!userSessionSet || userSessionSet.size < this.config.maxConcurrentSessions) {
      return;
    }

    // Find oldest session and remove it
    let oldestSession: UserSession | null = null;
    let oldestSessionId: string | null = null;

    for (const sessionId of userSessionSet) {
      const session = this.sessions.get(sessionId);
      if (session && (!oldestSession || session.createdAt < oldestSession.createdAt)) {
        oldestSession = session;
        oldestSessionId = sessionId;
      }
    }

    if (oldestSessionId) {
      this.destroySession(oldestSessionId);
    }
  }

  private cleanupExpiredSessions(): void {
    const now = new Date();
    const expiredSessions: string[] = [];

    for (const [sessionId, session] of this.sessions) {
      if (now > session.expiresAt) {
        expiredSessions.push(sessionId);
      }
    }

    for (const sessionId of expiredSessions) {
      this.destroySession(sessionId);
    }

    if (expiredSessions.length > 0) {
      console.log(`Cleaned up ${expiredSessions.length} expired sessions`);
    }
  }

  /**
   * Get session statistics
   */
  getStats(): {
    totalSessions: number;
    authenticatedSessions: number;
    anonymousSessions: number;
    uniqueUsers: number;
  } {
    let authenticatedSessions = 0;
    let anonymousSessions = 0;

    for (const session of this.sessions.values()) {
      if (session.isAuthenticated && session.userId) {
        authenticatedSessions++;
      } else {
        anonymousSessions++;
      }
    }

    return {
      totalSessions: this.sessions.size,
      authenticatedSessions,
      anonymousSessions,
      uniqueUsers: this.userSessions.size,
    };
  }
}

// Singleton instance
export const authService = new AuthService({
  requireAuth: false, // Allow anonymous sessions for development and testing
  sessionTimeout: parseInt(import.meta.env?.VITE_SESSION_TIMEOUT || '86400000'), // 24 hours
  maxConcurrentSessions: parseInt(import.meta.env?.VITE_MAX_CONCURRENT_SESSIONS || '5'),
});