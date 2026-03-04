import { authService } from './AuthService';
import type { UserSession } from './AuthService';

export interface AuthContext {
  session: UserSession | null;
  isAuthenticated: boolean;
  hasPermission: (permission: string) => boolean;
}

export class AuthMiddleware {
  /**
   * Create auth context from session ID
   */
  static createAuthContext(sessionId?: string, metadata?: { ipAddress?: string }): AuthContext {
    if (!sessionId) {
      return {
        session: null,
        isAuthenticated: false,
        hasPermission: () => false,
      };
    }

    const session = authService.validateSession(sessionId, metadata);
    
    return {
      session,
      isAuthenticated: !!session?.isAuthenticated,
      hasPermission: (permission: string) => authService.hasPermission(sessionId, permission),
    };
  }

  /**
   * Require authentication for a request
   */
  static requireAuth(authContext: AuthContext): void {
    if (!authContext.isAuthenticated) {
      throw new AuthError('Authentication required', 'AUTHENTICATION_REQUIRED');
    }
  }

  /**
   * Require specific permission for a request
   */
  static requirePermission(authContext: AuthContext, permission: string): void {
    this.requireAuth(authContext);
    
    if (!authContext.hasPermission(permission)) {
      throw new AuthError(`Permission '${permission}' required`, 'INSUFFICIENT_PERMISSIONS');
    }
  }

  /**
   * Extract session ID from various sources
   */
  static extractSessionId(headers: Record<string, string>, cookies?: Record<string, string>): string | undefined {
    // Try Authorization header first
    const authHeader = headers['authorization'] || headers['Authorization'];
    if (authHeader && authHeader.startsWith('Bearer ')) {
      return authHeader.substring(7);
    }

    // Try X-Session-ID header
    const sessionHeader = headers['x-session-id'] || headers['X-Session-ID'];
    if (sessionHeader) {
      return sessionHeader;
    }

    // Try session cookie
    if (cookies?.sessionId) {
      return cookies.sessionId;
    }

    return undefined;
  }

  /**
   * Extract client metadata for security tracking
   */
  static extractClientMetadata(headers: Record<string, string>): { ipAddress?: string; userAgent?: string } {
    return {
      ipAddress: headers['x-forwarded-for'] || headers['X-Forwarded-For'] || headers['x-real-ip'] || headers['X-Real-IP'],
      userAgent: headers['user-agent'] || headers['User-Agent'],
    };
  }
}

export class AuthError extends Error {
  public code: string;
  public statusCode: number;

  constructor(
    message: string,
    code: string,
    statusCode: number = 401
  ) {
    super(message);
    this.name = 'AuthError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

// Permission constants
export const PERMISSIONS = {
  GAME_GENERATE: 'game:generate',
  GAME_PLAY: 'game:play',
  GAME_SAVE: 'game:save',
  GAME_SHARE: 'game:share',
  GAME_DELETE: 'game:delete',
  SESSION_MANAGE: 'session:manage',
  ADMIN_ACCESS: 'admin:access',
} as const;