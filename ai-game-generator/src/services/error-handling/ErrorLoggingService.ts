import type { GameError, ErrorMetrics } from '../../types/error-models';

/**
 * Comprehensive error logging and alerting service
 */
export class ErrorLoggingService {
  private errorBuffer: LogEntry[] = [];
  private alertThresholds: AlertThresholds;
  private alertCallbacks: AlertCallback[] = [];
  private metricsBuffer: MetricsEntry[] = [];
  private readonly MAX_BUFFER_SIZE = 1000;
  private readonly FLUSH_INTERVAL = 30000; // 30 seconds

  constructor(alertThresholds: Partial<AlertThresholds> = {}) {
    this.alertThresholds = {
      errorRatePerMinute: 10,
      criticalErrorThreshold: 1,
      recoveryFailureRate: 0.5,
      serviceUnavailableThreshold: 3,
      ...alertThresholds
    };

    // Start periodic flushing
    this.startPeriodicFlush();
  }

  /**
   * Log an error with comprehensive context
   */
  async logError(
    error: GameError,
    context: ErrorContext = {},
    severity: LogSeverity = 'error'
  ): Promise<void> {
    const logEntry: LogEntry = {
      id: this.generateLogId(),
      timestamp: new Date(),
      severity,
      error,
      context,
      source: 'ai-game-generator',
      environment: process.env.NODE_ENV || 'development',
      userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : 'server',
      sessionId: context.sessionId || 'unknown',
      userId: context.userId || 'anonymous'
    };

    // Add to buffer
    this.errorBuffer.push(logEntry);

    // Check for immediate alerts
    await this.checkAlertConditions(logEntry);

    // Log to console for development
    if (process.env.NODE_ENV === 'development') {
      console.error(`[${severity.toUpperCase()}] ${error.message}`, {
        error,
        context,
        logId: logEntry.id
      });
    }

    // Flush if buffer is full
    if (this.errorBuffer.length >= this.MAX_BUFFER_SIZE) {
      await this.flushLogs();
    }
  }

  /**
   * Log recovery attempt
   */
  async logRecoveryAttempt(
    errorId: string,
    strategy: string,
    success: boolean,
    duration: number,
    context: ErrorContext = {}
  ): Promise<void> {
    const logEntry: LogEntry = {
      id: this.generateLogId(),
      timestamp: new Date(),
      severity: success ? 'info' : 'warning',
      error: {
        id: errorId,
        type: 'recovery',
        message: `Recovery attempt using ${strategy}: ${success ? 'SUCCESS' : 'FAILED'}`,
        severity: success ? 'low' : 'medium',
        timestamp: new Date(),
        sessionId: context.sessionId || 'unknown',
        gameId: context.gameId || 'unknown'
      },
      context: {
        ...context,
        recoveryStrategy: strategy,
        recoveryDuration: duration,
        recoverySuccess: success
      },
      source: 'error-recovery',
      environment: process.env.NODE_ENV || 'development',
      sessionId: context.sessionId || 'unknown',
      userId: context.userId || 'anonymous'
    };

    this.errorBuffer.push(logEntry);

    // Update metrics
    this.updateRecoveryMetrics(success, duration, strategy);
  }

  /**
   * Log AWS service health status
   */
  async logServiceHealth(
    service: string,
    status: 'healthy' | 'degraded' | 'unavailable',
    responseTime?: number,
    errorRate?: number
  ): Promise<void> {
    const logEntry: LogEntry = {
      id: this.generateLogId(),
      timestamp: new Date(),
      severity: status === 'healthy' ? 'info' : status === 'degraded' ? 'warning' : 'error',
      error: {
        id: `service-health-${service}`,
        type: 'service-health',
        message: `AWS ${service} service status: ${status}`,
        severity: status === 'healthy' ? 'low' : status === 'degraded' ? 'medium' : 'high',
        timestamp: new Date(),
        sessionId: 'system',
        gameId: 'system'
      },
      context: {
        service,
        status,
        responseTime,
        errorRate
      },
      source: 'service-monitor',
      environment: process.env.NODE_ENV || 'development',
      sessionId: 'system',
      userId: 'system'
    };

    this.errorBuffer.push(logEntry);

    // Check for service alerts
    if (status === 'unavailable') {
      await this.triggerServiceAlert(service, status);
    }
  }

  /**
   * Get error metrics for monitoring
   */
  getErrorMetrics(timeWindow: number = 3600000): ErrorMetrics {
    const now = new Date();
    const windowStart = new Date(now.getTime() - timeWindow);
    
    const recentErrors = this.errorBuffer.filter(
      entry => entry.timestamp >= windowStart
    );

    const totalErrors = recentErrors.length;
    const criticalErrors = recentErrors.filter(
      entry => entry.error.severity === 'critical'
    ).length;

    // Count errors by type
    const errorsByType = recentErrors.reduce((acc, entry) => {
      const type = entry.error.type;
      acc[type] = (acc[type] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);

    // Count errors by AWS service
    const errorsByService = recentErrors.reduce((acc, entry) => {
      const service = entry.context.awsService || 'unknown';
      acc[service] = (acc[service] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);

    // Calculate error rate (errors per minute)
    const timeWindowMinutes = timeWindow / 60000;
    const errorRate = totalErrors / timeWindowMinutes;

    // Get recovery metrics
    const recoveryMetrics = this.getRecoveryMetrics(timeWindow);

    return {
      totalErrors,
      errorsByType: errorsByType as any,
      errorsBySeverity: this.getErrorsBySeverity(recentErrors),
      errorsByService,
      errorRate,
      criticalErrors,
      recoverySuccessRate: recoveryMetrics.successRate,
      averageRecoveryTime: recoveryMetrics.averageTime,
      fallbackUsageRate: recoveryMetrics.fallbackUsage,
      userInterventionRate: recoveryMetrics.userIntervention
    };
  }

  /**
   * Register alert callback
   */
  onAlert(callback: AlertCallback): void {
    this.alertCallbacks.push(callback);
  }

  /**
   * Flush logs to external systems
   */
  async flushLogs(): Promise<void> {
    if (this.errorBuffer.length === 0) return;

    const logsToFlush = [...this.errorBuffer];
    this.errorBuffer = [];

    try {
      // Send to CloudWatch Logs
      await this.sendToCloudWatch(logsToFlush);
      
      // Send to external logging service if configured
      if (process.env.EXTERNAL_LOG_ENDPOINT) {
        await this.sendToExternalService(logsToFlush);
      }

      console.log(`Flushed ${logsToFlush.length} log entries`);
    } catch (error) {
      console.error('Failed to flush logs:', error);
      // Put logs back in buffer for retry
      this.errorBuffer.unshift(...logsToFlush);
    }
  }

  /**
   * Check alert conditions and trigger alerts
   */
  private async checkAlertConditions(logEntry: LogEntry): Promise<void> {
    const now = new Date();
    const oneMinuteAgo = new Date(now.getTime() - 60000);
    
    // Check error rate
    const recentErrors = this.errorBuffer.filter(
      entry => entry.timestamp >= oneMinuteAgo
    );
    
    if (recentErrors.length >= this.alertThresholds.errorRatePerMinute) {
      await this.triggerAlert({
        type: 'high-error-rate',
        severity: 'warning',
        message: `High error rate detected: ${recentErrors.length} errors in the last minute`,
        context: { errorCount: recentErrors.length, threshold: this.alertThresholds.errorRatePerMinute }
      });
    }

    // Check critical errors
    if (logEntry.error.severity === 'critical') {
      await this.triggerAlert({
        type: 'critical-error',
        severity: 'critical',
        message: `Critical error detected: ${logEntry.error.message}`,
        context: { error: logEntry.error, logId: logEntry.id }
      });
    }

    // Check service availability
    if (logEntry.context.awsService && logEntry.error.message.includes('unavailable')) {
      const serviceErrors = this.errorBuffer.filter(
        entry => entry.context.awsService === logEntry.context.awsService &&
                entry.timestamp >= oneMinuteAgo
      );

      if (serviceErrors.length >= this.alertThresholds.serviceUnavailableThreshold) {
        await this.triggerAlert({
          type: 'service-unavailable',
          severity: 'critical',
          message: `AWS service ${logEntry.context.awsService} appears to be unavailable`,
          context: { service: logEntry.context.awsService, errorCount: serviceErrors.length }
        });
      }
    }
  }

  /**
   * Trigger alert to all registered callbacks
   */
  private async triggerAlert(alert: Alert): Promise<void> {
    console.warn(`ALERT [${alert.severity.toUpperCase()}]: ${alert.message}`, alert.context);
    
    for (const callback of this.alertCallbacks) {
      try {
        await callback(alert);
      } catch (error) {
        console.error('Alert callback failed:', error);
      }
    }
  }

  /**
   * Trigger service-specific alert
   */
  private async triggerServiceAlert(service: string, status: string): Promise<void> {
    await this.triggerAlert({
      type: 'service-health',
      severity: 'critical',
      message: `AWS ${service} service is ${status}`,
      context: { service, status }
    });
  }

  /**
   * Update recovery metrics
   */
  private updateRecoveryMetrics(success: boolean, duration: number, strategy: string): void {
    const metricsEntry: MetricsEntry = {
      timestamp: new Date(),
      type: 'recovery',
      success,
      duration,
      strategy
    };

    this.metricsBuffer.push(metricsEntry);

    // Keep only recent metrics
    const oneHourAgo = new Date(Date.now() - 3600000);
    this.metricsBuffer = this.metricsBuffer.filter(
      entry => entry.timestamp >= oneHourAgo
    );
  }

  /**
   * Get recovery metrics for time window
   */
  private getRecoveryMetrics(timeWindow: number) {
    const now = new Date();
    const windowStart = new Date(now.getTime() - timeWindow);
    
    const recentRecoveries = this.metricsBuffer.filter(
      entry => entry.timestamp >= windowStart && entry.type === 'recovery'
    );

    const totalRecoveries = recentRecoveries.length;
    const successfulRecoveries = recentRecoveries.filter(entry => entry.success).length;
    const successRate = totalRecoveries > 0 ? (successfulRecoveries / totalRecoveries) * 100 : 0;
    
    const averageTime = recentRecoveries.length > 0
      ? recentRecoveries.reduce((sum, entry) => sum + entry.duration, 0) / recentRecoveries.length
      : 0;

    const fallbackUsage = recentRecoveries.filter(
      entry => entry.strategy.includes('fallback')
    ).length;
    const fallbackUsageRate = totalRecoveries > 0 ? (fallbackUsage / totalRecoveries) * 100 : 0;

    const userIntervention = recentRecoveries.filter(
      entry => !entry.success
    ).length;
    const userInterventionRate = totalRecoveries > 0 ? (userIntervention / totalRecoveries) * 100 : 0;

    return {
      successRate,
      averageTime,
      fallbackUsage: fallbackUsageRate,
      userIntervention: userInterventionRate
    };
  }

  /**
   * Get errors by severity
   */
  private getErrorsBySeverity(errors: LogEntry[]) {
    return errors.reduce((acc, entry) => {
      const severity = entry.error.severity;
      acc[severity] = (acc[severity] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);
  }

  /**
   * Send logs to CloudWatch
   */
  private async sendToCloudWatch(logs: LogEntry[]): Promise<void> {
    // Simulate CloudWatch logging
    if (process.env.NODE_ENV === 'development') {
      console.log(`Would send ${logs.length} logs to CloudWatch`);
      return;
    }

    // In production, implement actual CloudWatch logging
    // const cloudWatchLogs = new AWS.CloudWatchLogs();
    // await cloudWatchLogs.putLogEvents({...}).promise();
  }

  /**
   * Send logs to external service
   */
  private async sendToExternalService(logs: LogEntry[]): Promise<void> {
    // Simulate external service logging
    console.log(`Would send ${logs.length} logs to external service`);
  }

  /**
   * Start periodic log flushing
   */
  private startPeriodicFlush(): void {
    setInterval(() => {
      this.flushLogs().catch(error => {
        console.error('Periodic log flush failed:', error);
      });
    }, this.FLUSH_INTERVAL);
  }

  /**
   * Generate unique log ID
   */
  private generateLogId(): string {
    return `log_${Date.now()}_${Math.random().toString(36).substring(2, 11)}`;
  }
}

// Types for error logging
export interface LogEntry {
  id: string;
  timestamp: Date;
  severity: LogSeverity;
  error: GameError;
  context: ErrorContext;
  source: string;
  environment: string;
  userAgent?: string;
  sessionId: string;
  userId: string;
}

export interface ErrorContext {
  sessionId?: string;
  userId?: string;
  gameId?: string;
  awsService?: string;
  recoveryStrategy?: string;
  recoveryDuration?: number;
  recoverySuccess?: boolean;
  [key: string]: any;
}

export interface Alert {
  type: string;
  severity: 'info' | 'warning' | 'error' | 'critical';
  message: string;
  context: any;
}

export interface AlertThresholds {
  errorRatePerMinute: number;
  criticalErrorThreshold: number;
  recoveryFailureRate: number;
  serviceUnavailableThreshold: number;
}

export interface MetricsEntry {
  timestamp: Date;
  type: string;
  success: boolean;
  duration: number;
  strategy: string;
}

export type LogSeverity = 'debug' | 'info' | 'warning' | 'error' | 'critical';
export type AlertCallback = (alert: Alert) => Promise<void> | void;