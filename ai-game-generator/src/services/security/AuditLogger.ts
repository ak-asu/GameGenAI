export interface AuditEvent {
  id: string;
  timestamp: Date;
  eventType: string;
  category: 'security' | 'user_action' | 'agent_action' | 'system' | 'error';
  severity: 'low' | 'medium' | 'high' | 'critical';
  userId?: string;
  sessionId?: string;
  ipAddress?: string;
  userAgent?: string;
  resource?: string;
  action: string;
  details: Record<string, any>;
  outcome: 'success' | 'failure' | 'blocked' | 'warning';
  metadata?: Record<string, any>;
}

export interface AuditQuery {
  startDate?: Date;
  endDate?: Date;
  eventTypes?: string[];
  categories?: string[];
  severities?: string[];
  userId?: string;
  sessionId?: string;
  outcome?: string;
  limit?: number;
  offset?: number;
}

export class AuditLogger {
  private events: AuditEvent[] = [];
  private maxEvents: number;
  private persistenceEnabled: boolean;

  constructor(
    config: {
      maxEvents?: number;
      persistenceEnabled?: boolean;
    } = {}
  ) {
    this.maxEvents = config.maxEvents || 10000;
    this.persistenceEnabled = config.persistenceEnabled || false;

    // Clean up old events periodically
    setInterval(() => this.cleanup(), 60 * 60 * 1000); // Every hour
  }

  /**
   * Log an audit event
   */
  log(event: Omit<AuditEvent, 'id' | 'timestamp'>): void {
    const auditEvent: AuditEvent = {
      id: this.generateEventId(),
      timestamp: new Date(),
      ...event,
    };

    this.events.push(auditEvent);

    // Log to console based on severity
    this.logToConsole(auditEvent);

    // Persist if enabled
    if (this.persistenceEnabled) {
      this.persistEvent(auditEvent);
    }

    // Maintain size limit
    if (this.events.length > this.maxEvents) {
      this.events.shift();
    }

    // Handle critical events
    if (auditEvent.severity === 'critical') {
      this.handleCriticalEvent(auditEvent);
    }
  }

  /**
   * Log user authentication events
   */
  logAuth(
    action: 'login' | 'logout' | 'session_created' | 'session_expired' | 'auth_failed',
    context: {
      userId?: string;
      sessionId?: string;
      ipAddress?: string;
      userAgent?: string;
      reason?: string;
    }
  ): void {
    this.log({
      eventType: 'authentication',
      category: 'security',
      severity: action === 'auth_failed' ? 'medium' : 'low',
      userId: context.userId,
      sessionId: context.sessionId,
      ipAddress: context.ipAddress,
      userAgent: context.userAgent,
      resource: 'auth_system',
      action,
      details: {
        reason: context.reason,
      },
      outcome: action === 'auth_failed' ? 'failure' : 'success',
    });
  }

  /**
   * Log user actions
   */
  logUserAction(
    action: string,
    context: {
      userId?: string;
      sessionId?: string;
      ipAddress?: string;
      resource?: string;
      details?: Record<string, any>;
      outcome?: 'success' | 'failure' | 'blocked' | 'warning';
    }
  ): void {
    this.log({
      eventType: 'user_interaction',
      category: 'user_action',
      severity: 'low',
      userId: context.userId,
      sessionId: context.sessionId,
      ipAddress: context.ipAddress,
      resource: context.resource || 'unknown',
      action,
      details: context.details || {},
      outcome: context.outcome || 'success',
    });
  }

  /**
   * Log agent actions
   */
  logAgentAction(
    agentType: string,
    action: string,
    context: {
      sessionId?: string;
      gameId?: string;
      executionTime?: number;
      inputTokens?: number;
      outputTokens?: number;
      modelUsed?: string;
      details?: Record<string, any>;
      outcome?: 'success' | 'failure' | 'blocked' | 'warning';
      error?: string;
    }
  ): void {
    this.log({
      eventType: 'agent_execution',
      category: 'agent_action',
      severity: context.outcome === 'failure' ? 'medium' : 'low',
      sessionId: context.sessionId,
      resource: agentType,
      action,
      details: {
        gameId: context.gameId,
        executionTime: context.executionTime,
        inputTokens: context.inputTokens,
        outputTokens: context.outputTokens,
        modelUsed: context.modelUsed,
        error: context.error,
        ...context.details,
      },
      outcome: context.outcome || 'success',
    });
  }

  /**
   * Log security events
   */
  logSecurity(
    action: string,
    context: {
      userId?: string;
      sessionId?: string;
      ipAddress?: string;
      userAgent?: string;
      severity?: 'low' | 'medium' | 'high' | 'critical';
      threat?: string;
      blocked?: boolean;
      details?: Record<string, any>;
    }
  ): void {
    this.log({
      eventType: 'security_event',
      category: 'security',
      severity: context.severity || 'medium',
      userId: context.userId,
      sessionId: context.sessionId,
      ipAddress: context.ipAddress,
      userAgent: context.userAgent,
      resource: 'security_system',
      action,
      details: {
        threat: context.threat,
        blocked: context.blocked,
        ...context.details,
      },
      outcome: context.blocked ? 'blocked' : 'warning',
    });
  }

  /**
   * Log system events
   */
  logSystem(
    action: string,
    context: {
      severity?: 'low' | 'medium' | 'high' | 'critical';
      component?: string;
      details?: Record<string, any>;
      outcome?: 'success' | 'failure' | 'blocked' | 'warning';
      error?: string;
    }
  ): void {
    this.log({
      eventType: 'system_event',
      category: 'system',
      severity: context.severity || 'low',
      resource: context.component || 'system',
      action,
      details: {
        error: context.error,
        ...context.details,
      },
      outcome: context.outcome || 'success',
    });
  }

  /**
   * Log errors
   */
  logError(
    error: Error,
    context: {
      userId?: string;
      sessionId?: string;
      component?: string;
      action?: string;
      details?: Record<string, any>;
    }
  ): void {
    this.log({
      eventType: 'error',
      category: 'error',
      severity: 'high',
      userId: context.userId,
      sessionId: context.sessionId,
      resource: context.component || 'unknown',
      action: context.action || 'error_occurred',
      details: {
        errorName: error.name,
        errorMessage: error.message,
        errorStack: error.stack,
        ...context.details,
      },
      outcome: 'failure',
    });
  }

  /**
   * Query audit events
   */
  query(query: AuditQuery = {}): AuditEvent[] {
    let filtered = this.events;

    // Filter by date range
    if (query.startDate) {
      filtered = filtered.filter(event => event.timestamp >= query.startDate!);
    }
    if (query.endDate) {
      filtered = filtered.filter(event => event.timestamp <= query.endDate!);
    }

    // Filter by event types
    if (query.eventTypes && query.eventTypes.length > 0) {
      filtered = filtered.filter(event => query.eventTypes!.includes(event.eventType));
    }

    // Filter by categories
    if (query.categories && query.categories.length > 0) {
      filtered = filtered.filter(event => query.categories!.includes(event.category));
    }

    // Filter by severities
    if (query.severities && query.severities.length > 0) {
      filtered = filtered.filter(event => query.severities!.includes(event.severity));
    }

    // Filter by user ID
    if (query.userId) {
      filtered = filtered.filter(event => event.userId === query.userId);
    }

    // Filter by session ID
    if (query.sessionId) {
      filtered = filtered.filter(event => event.sessionId === query.sessionId);
    }

    // Filter by outcome
    if (query.outcome) {
      filtered = filtered.filter(event => event.outcome === query.outcome);
    }

    // Sort by timestamp (newest first)
    filtered.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());

    // Apply pagination
    const offset = query.offset || 0;
    const limit = query.limit || 100;
    
    return filtered.slice(offset, offset + limit);
  }

  /**
   * Get audit statistics
   */
  getStats(timeRange?: { start: Date; end: Date }): {
    totalEvents: number;
    eventsByCategory: Record<string, number>;
    eventsBySeverity: Record<string, number>;
    eventsByOutcome: Record<string, number>;
    topUsers: Array<{ userId: string; count: number }>;
    topResources: Array<{ resource: string; count: number }>;
    recentCriticalEvents: AuditEvent[];
  } {
    let events = this.events;

    if (timeRange) {
      events = events.filter(
        event => event.timestamp >= timeRange.start && event.timestamp <= timeRange.end
      );
    }

    const eventsByCategory: Record<string, number> = {};
    const eventsBySeverity: Record<string, number> = {};
    const eventsByOutcome: Record<string, number> = {};
    const userCounts: Record<string, number> = {};
    const resourceCounts: Record<string, number> = {};

    for (const event of events) {
      // Count by category
      eventsByCategory[event.category] = (eventsByCategory[event.category] || 0) + 1;

      // Count by severity
      eventsBySeverity[event.severity] = (eventsBySeverity[event.severity] || 0) + 1;

      // Count by outcome
      eventsByOutcome[event.outcome] = (eventsByOutcome[event.outcome] || 0) + 1;

      // Count by user
      if (event.userId) {
        userCounts[event.userId] = (userCounts[event.userId] || 0) + 1;
      }

      // Count by resource
      if (event.resource) {
        resourceCounts[event.resource] = (resourceCounts[event.resource] || 0) + 1;
      }
    }

    const topUsers = Object.entries(userCounts)
      .sort(([, a], [, b]) => b - a)
      .slice(0, 10)
      .map(([userId, count]) => ({ userId, count }));

    const topResources = Object.entries(resourceCounts)
      .sort(([, a], [, b]) => b - a)
      .slice(0, 10)
      .map(([resource, count]) => ({ resource, count }));

    const recentCriticalEvents = events
      .filter(event => event.severity === 'critical')
      .sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime())
      .slice(0, 5);

    return {
      totalEvents: events.length,
      eventsByCategory,
      eventsBySeverity,
      eventsByOutcome,
      topUsers,
      topResources,
      recentCriticalEvents,
    };
  }

  /**
   * Export audit logs
   */
  export(format: 'json' | 'csv' = 'json', query?: AuditQuery): string {
    const events = this.query(query);

    if (format === 'csv') {
      return this.exportToCsv(events);
    }

    return JSON.stringify(events, null, 2);
  }

  private generateEventId(): string {
    return `audit_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  private logToConsole(event: AuditEvent): void {
    const message = `[AUDIT] ${event.eventType}: ${event.action} - ${event.outcome}`;
    
    switch (event.severity) {
      case 'critical':
        console.error(message, event);
        break;
      case 'high':
        console.warn(message, event);
        break;
      case 'medium':
        console.info(message, event);
        break;
      default:
        console.log(message, event);
    }
  }

  private persistEvent(event: AuditEvent): void {
    // In a real implementation, this would send to a logging service
    // For now, we'll just store in localStorage for demo purposes
    try {
      const stored = localStorage.getItem('audit_logs') || '[]';
      const logs = JSON.parse(stored);
      logs.push(event);
      
      // Keep only last 1000 events in localStorage
      if (logs.length > 1000) {
        logs.splice(0, logs.length - 1000);
      }
      
      localStorage.setItem('audit_logs', JSON.stringify(logs));
    } catch (error) {
      console.error('Failed to persist audit event:', error);
    }
  }

  private handleCriticalEvent(event: AuditEvent): void {
    // In a real implementation, this would trigger alerts
    console.error('CRITICAL AUDIT EVENT:', event);
    
    // Could send to monitoring service, email alerts, etc.
    // For now, just ensure it's prominently logged
  }

  private cleanup(): void {
    const cutoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000); // 7 days ago
    const initialLength = this.events.length;
    
    this.events = this.events.filter(event => event.timestamp > cutoff);
    
    const cleaned = initialLength - this.events.length;
    if (cleaned > 0) {
      console.log(`Audit logger cleaned up ${cleaned} old events`);
    }
  }

  private exportToCsv(events: AuditEvent[]): string {
    const headers = [
      'ID', 'Timestamp', 'Event Type', 'Category', 'Severity',
      'User ID', 'Session ID', 'IP Address', 'Resource', 'Action',
      'Outcome', 'Details'
    ];

    const rows = events.map(event => [
      event.id,
      event.timestamp.toISOString(),
      event.eventType,
      event.category,
      event.severity,
      event.userId || '',
      event.sessionId || '',
      event.ipAddress || '',
      event.resource || '',
      event.action,
      event.outcome,
      JSON.stringify(event.details)
    ]);

    return [headers, ...rows]
      .map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');
  }
}

// Global audit logger instance
export const auditLogger = new AuditLogger({
  maxEvents: parseInt(import.meta.env?.VITE_AUDIT_MAX_EVENTS || '10000'),
  persistenceEnabled: import.meta.env?.MODE === 'production',
});