import { InputValidator } from './InputValidator';
import { rateLimiters, abuseDetector } from './RateLimiter';
import { gameSandbox } from './GameSandbox';
import { auditLogger } from './AuditLogger';
import { authService, AuthMiddleware, PERMISSIONS } from './index';
import type { AuthContext } from './index';

export interface SecurityCheckResult {
  allowed: boolean;
  reason?: string;
  violations: string[];
  context: {
    rateLimited: boolean;
    ipBlocked: boolean;
    inputSafe: boolean;
    codeSafe: boolean;
    authenticated: boolean;
    authorized: boolean;
  };
}

export class SecurityService {
  /**
   * Comprehensive security check for game generation requests
   */
  static async checkGameGenerationSecurity(
    prompt: string,
    gameCode: string | null,
    authContext: AuthContext,
    clientInfo: {
      ipAddress?: string;
      userAgent?: string;
      sessionId?: string;
    }
  ): Promise<SecurityCheckResult> {
    const violations: string[] = [];
    const context = {
      rateLimited: false,
      ipBlocked: false,
      inputSafe: false,
      codeSafe: false,
      authenticated: false,
      authorized: false,
    };

    try {
      // 1. Check authentication and authorization
      context.authenticated = authContext.isAuthenticated;
      if (!context.authenticated) {
        violations.push('Authentication required');
      }

      context.authorized = authContext.hasPermission(PERMISSIONS.GAME_GENERATE);
      if (!context.authorized) {
        violations.push('Insufficient permissions for game generation');
      }

      // 2. Check IP blocking
      if (clientInfo.ipAddress) {
        context.ipBlocked = abuseDetector.isBlocked(clientInfo.ipAddress);
        if (context.ipBlocked) {
          violations.push('IP address is blocked due to suspicious activity');
        }
      }

      // 3. Check rate limits
      const userId = authContext.session?.userId || clientInfo.ipAddress || 'anonymous';
      const rateLimitResult = rateLimiters.gameGeneration.checkLimit(userId);
      context.rateLimited = !rateLimitResult.allowed;
      if (context.rateLimited) {
        violations.push(`Rate limit exceeded. Try again in ${Math.ceil((rateLimitResult.resetTime.getTime() - Date.now()) / 1000)} seconds`);
      }

      // 4. Validate input
      const inputValidation = InputValidator.validateGamePrompt(prompt);
      context.inputSafe = inputValidation.valid;
      if (!context.inputSafe) {
        violations.push(...Object.values(inputValidation.errors).flat());
      }

      // 5. Validate game code if provided
      if (gameCode) {
        const codeValidation = gameSandbox.validateCode(gameCode);
        context.codeSafe = codeValidation.valid;
        if (!context.codeSafe) {
          violations.push(...codeValidation.violations);
        }
      } else {
        context.codeSafe = true; // No code to validate
      }

      // 6. Log the security check
      auditLogger.logSecurity('game_generation_security_check', {
        userId: authContext.session?.userId,
        sessionId: clientInfo.sessionId,
        ipAddress: clientInfo.ipAddress,
        userAgent: clientInfo.userAgent,
        severity: violations.length > 0 ? 'medium' : 'low',
        blocked: violations.length > 0,
        details: {
          violations,
          context,
          promptLength: prompt.length,
          hasGameCode: !!gameCode,
        },
      });

      // 7. Report suspicious activity if violations found
      if (violations.length > 0 && clientInfo.ipAddress) {
        const severity = violations.some(v => v.includes('Security threat')) ? 'high' : 'medium';
        abuseDetector.reportActivity(clientInfo.ipAddress, {
          type: 'suspicious_pattern',
          severity,
          details: violations.join(', '),
        });
      }

      return {
        allowed: violations.length === 0,
        reason: violations.length > 0 ? violations[0] : undefined,
        violations,
        context,
      };
    } catch (error) {
      auditLogger.logError(error as Error, {
        userId: authContext.session?.userId,
        sessionId: clientInfo.sessionId,
        component: 'security_service',
        action: 'check_game_generation_security',
      });

      return {
        allowed: false,
        reason: 'Security check failed',
        violations: ['Internal security error'],
        context,
      };
    }
  }

  /**
   * Security check for API requests
   */
  static async checkApiSecurity(
    endpoint: string,
    authContext: AuthContext,
    clientInfo: {
      ipAddress?: string;
      userAgent?: string;
      sessionId?: string;
    }
  ): Promise<SecurityCheckResult> {
    const violations: string[] = [];
    const context = {
      rateLimited: false,
      ipBlocked: false,
      inputSafe: true,
      codeSafe: true,
      authenticated: false,
      authorized: false,
    };

    try {
      // Check IP blocking
      if (clientInfo.ipAddress) {
        context.ipBlocked = abuseDetector.isBlocked(clientInfo.ipAddress);
        if (context.ipBlocked) {
          violations.push('IP address is blocked');
        }
      }

      // Check rate limits
      const userId = authContext.session?.userId || clientInfo.ipAddress || 'anonymous';
      const rateLimitResult = rateLimiters.api.checkLimit(userId);
      context.rateLimited = !rateLimitResult.allowed;
      if (context.rateLimited) {
        violations.push('API rate limit exceeded');
      }

      // Check authentication if required
      context.authenticated = authContext.isAuthenticated;
      const requiresAuth = this.endpointRequiresAuth(endpoint);
      if (requiresAuth && !context.authenticated) {
        violations.push('Authentication required');
      }

      // Check authorization
      const requiredPermission = this.getRequiredPermission(endpoint);
      if (requiredPermission) {
        context.authorized = authContext.hasPermission(requiredPermission);
        if (!context.authorized) {
          violations.push('Insufficient permissions');
        }
      } else {
        context.authorized = true;
      }

      // Log API access
      auditLogger.logUserAction('api_access', {
        userId: authContext.session?.userId,
        sessionId: clientInfo.sessionId,
        ipAddress: clientInfo.ipAddress,
        resource: endpoint,
        outcome: violations.length === 0 ? 'success' : 'blocked',
        details: { violations },
      });

      return {
        allowed: violations.length === 0,
        reason: violations.length > 0 ? violations[0] : undefined,
        violations,
        context,
      };
    } catch (error) {
      auditLogger.logError(error as Error, {
        userId: authContext.session?.userId,
        sessionId: clientInfo.sessionId,
        component: 'security_service',
        action: 'check_api_security',
      });

      return {
        allowed: false,
        reason: 'Security check failed',
        violations: ['Internal security error'],
        context,
      };
    }
  }

  /**
   * Create auth context from request headers
   */
  static createAuthContextFromHeaders(
    headers: Record<string, string>,
    cookies?: Record<string, string>
  ): AuthContext {
    const sessionId = AuthMiddleware.extractSessionId(headers, cookies);
    const clientMetadata = AuthMiddleware.extractClientMetadata(headers);
    
    return AuthMiddleware.createAuthContext(sessionId, clientMetadata);
  }

  /**
   * Handle security violation
   */
  static handleSecurityViolation(
    violation: string,
    clientInfo: {
      ipAddress?: string;
      userAgent?: string;
      sessionId?: string;
      userId?: string;
    },
    severity: 'low' | 'medium' | 'high' | 'critical' = 'medium'
  ): void {
    // Log security event
    auditLogger.logSecurity('security_violation', {
      userId: clientInfo.userId,
      sessionId: clientInfo.sessionId,
      ipAddress: clientInfo.ipAddress,
      userAgent: clientInfo.userAgent,
      severity,
      threat: violation,
      blocked: true,
    });

    // Report to abuse detector
    if (clientInfo.ipAddress) {
      const mappedSeverity = severity === 'critical' ? 'high' : severity as 'low' | 'medium' | 'high';
      abuseDetector.reportActivity(clientInfo.ipAddress, {
        type: 'suspicious_pattern',
        severity: mappedSeverity,
        details: violation,
      });
    }

    // Revoke session if critical
    if (severity === 'critical' && clientInfo.sessionId) {
      authService.destroySession(clientInfo.sessionId);
    }
  }

  /**
   * Get security metrics
   */
  static getSecurityMetrics(): {
    rateLimiting: any;
    abuseDetection: any;
    authentication: any;
    sandbox: any;
  } {
    return {
      rateLimiting: {
        gameGeneration: rateLimiters.gameGeneration.getStats(),
        api: rateLimiters.api.getStats(),
        websocket: rateLimiters.websocket.getStats(),
        auth: rateLimiters.auth.getStats(),
      },
      abuseDetection: abuseDetector.getStats(),
      authentication: authService.getStats(),
      sandbox: gameSandbox.getStats(),
    };
  }

  private static endpointRequiresAuth(endpoint: string): boolean {
    const publicEndpoints = [
      '/health',
      '/status',
      '/games', // Allow anonymous game generation
    ];
    
    return !publicEndpoints.includes(endpoint);
  }

  private static getRequiredPermission(endpoint: string): string | null {
    const permissionMap: Record<string, string> = {
      '/games': PERMISSIONS.GAME_GENERATE,
      '/games/save': PERMISSIONS.GAME_SAVE,
      '/games/share': PERMISSIONS.GAME_SHARE,
      '/games/delete': PERMISSIONS.GAME_DELETE,
      '/sessions': PERMISSIONS.SESSION_MANAGE,
      '/admin': PERMISSIONS.ADMIN_ACCESS,
    };

    return permissionMap[endpoint] || null;
  }
}

// Export singleton instance
export const securityService = SecurityService;