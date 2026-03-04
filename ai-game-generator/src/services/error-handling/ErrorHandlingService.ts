import type { 
  GameError,
  ErrorRecoveryConfig,
  ErrorRecoveryStatus,
  UserErrorMessage,
  ErrorMetrics,
  RecoveryResult
} from '../../types/error-models';
import type { GameCode } from '../../types/game-models';

import { ErrorClassifier } from './ErrorClassifier';
import { ErrorRecoveryPipeline } from './ErrorRecoveryPipeline';
import { UserErrorNotification } from './UserErrorNotification';

/**
 * Main error handling service that coordinates all error handling components
 */
export class ErrorHandlingService {
  private activePipelines = new Map<string, ErrorRecoveryPipeline>();
  private notificationService = new UserErrorNotification();
  private errorHistory: GameError[] = [];
  private recoveryHistory: RecoveryResult[] = [];
  private config: ErrorRecoveryConfig;

  constructor(config: Partial<ErrorRecoveryConfig> = {}) {
    this.config = {
      retryConfig: {
        maxAttempts: 3,
        baseDelay: 1000,
        maxDelay: 30000,
        backoffMultiplier: 2,
        jitter: true
      },
      fallbackStrategies: [],
      validationEnabled: true,
      rollbackEnabled: true,
      userNotificationEnabled: true,
      autoRecoveryEnabled: true,
      maxRecoveryTime: 300000,
      ...config
    };

    this.setupNotificationHandlers();
  }

  /**
   * Handle a new error
   */
  async handleError(
    error: Partial<GameError>,
    originalCode?: GameCode,
    sessionId?: string,
    gameId?: string
  ): Promise<RecoveryResult> {
    // Enhance error with classification
    const enhancedError = ErrorClassifier.enhanceError({
      ...error,
      sessionId: sessionId || 'unknown',
      gameId: gameId || 'unknown'
    });

    console.log(`Handling error: ${enhancedError.message}`);
    
    // Add to history
    this.errorHistory.push(enhancedError);
    
    // Show user notification
    if (this.config.userNotificationEnabled) {
      const userMessage = UserErrorNotification.createErrorMessage(enhancedError);
      this.notificationService.showNotification(userMessage);
    }

    // Get or create recovery pipeline
    const pipelineKey = `${enhancedError.sessionId}_${enhancedError.gameId}`;
    let pipeline = this.activePipelines.get(pipelineKey);
    
    if (!pipeline) {
      pipeline = new ErrorRecoveryPipeline(
        enhancedError.sessionId,
        enhancedError.gameId,
        this.config
      );
      
      this.activePipelines.set(pipelineKey, pipeline);
      this.setupPipelineHandlers(pipeline);
    }

    // Add error to pipeline
    pipeline.addError(enhancedError);

    // Start recovery if auto-recovery is enabled
    if (this.config.autoRecoveryEnabled) {
      try {
        const result = await pipeline.startRecovery(originalCode);
        this.recoveryHistory.push(result);
        
        // Clean up completed pipeline
        if (pipeline.getStatus().status === 'completed' || pipeline.getStatus().status === 'failed') {
          this.activePipelines.delete(pipelineKey);
        }
        
        return result;
        
      } catch (recoveryError) {
        console.error('Auto-recovery failed:', recoveryError);
        
        const failureResult: RecoveryResult = {
          success: false,
          message: `Auto-recovery failed: ${(recoveryError as Error).message}`,
          validationResults: [{
            rule: 'auto-recovery',
            passed: false,
            message: (recoveryError as Error).message,
            severity: 'high'
          }]
        };
        
        this.recoveryHistory.push(failureResult);
        return failureResult;
      }
    }

    // Return pending result if auto-recovery is disabled
    return {
      success: false,
      message: 'Error logged, manual recovery required',
      validationResults: [{
        rule: 'manual-recovery-required',
        passed: false,
        message: 'Auto-recovery is disabled',
        severity: 'medium'
      }]
    };
  }

  /**
   * Handle multiple errors at once
   */
  async handleErrors(
    errors: Partial<GameError>[],
    originalCode?: GameCode,
    sessionId?: string,
    gameId?: string
  ): Promise<RecoveryResult> {
    console.log(`Handling ${errors.length} errors`);
    
    // Process all errors through the same pipeline
    const pipelineKey = `${sessionId || 'unknown'}_${gameId || 'unknown'}`;
    let pipeline = this.activePipelines.get(pipelineKey);
    
    if (!pipeline) {
      pipeline = new ErrorRecoveryPipeline(
        sessionId || 'unknown',
        gameId || 'unknown',
        this.config
      );
      
      this.activePipelines.set(pipelineKey, pipeline);
      this.setupPipelineHandlers(pipeline);
    }

    // Add all errors to pipeline
    for (const error of errors) {
      const enhancedError = ErrorClassifier.enhanceError({
        ...error,
        sessionId: sessionId || 'unknown',
        gameId: gameId || 'unknown'
      });
      
      this.errorHistory.push(enhancedError);
      pipeline.addError(enhancedError);
    }

    // Show batch notification
    if (this.config.userNotificationEnabled && errors.length > 1) {
      const batchMessage: UserErrorMessage = {
        id: `batch_${Date.now()}`,
        type: 'warning',
        title: 'Multiple Game Issues',
        message: `Found ${errors.length} issues in your game. Working on fixes...`,
        dismissible: false,
        autoHide: false
      };
      
      this.notificationService.showNotification(batchMessage);
    }

    // Start recovery
    if (this.config.autoRecoveryEnabled) {
      try {
        const result = await pipeline.startRecovery(originalCode);
        this.recoveryHistory.push(result);
        
        // Clean up completed pipeline
        if (pipeline.getStatus().status === 'completed' || pipeline.getStatus().status === 'failed') {
          this.activePipelines.delete(pipelineKey);
        }
        
        return result;
        
      } catch (recoveryError) {
        console.error('Batch recovery failed:', recoveryError);
        
        const failureResult: RecoveryResult = {
          success: false,
          message: `Batch recovery failed: ${(recoveryError as Error).message}`,
          validationResults: [{
            rule: 'batch-recovery',
            passed: false,
            message: (recoveryError as Error).message,
            severity: 'high'
          }]
        };
        
        this.recoveryHistory.push(failureResult);
        return failureResult;
      }
    }

    return {
      success: false,
      message: 'Errors logged, manual recovery required'
    };
  }

  /**
   * Manually start recovery for a session/game
   */
  async startRecovery(
    sessionId: string,
    gameId: string,
    originalCode?: GameCode
  ): Promise<RecoveryResult> {
    const pipelineKey = `${sessionId}_${gameId}`;
    const pipeline = this.activePipelines.get(pipelineKey);
    
    if (!pipeline) {
      throw new Error('No active error pipeline found for this session/game');
    }

    return await pipeline.startRecovery(originalCode);
  }

  /**
   * Cancel recovery for a session/game
   */
  cancelRecovery(sessionId: string, gameId: string): void {
    const pipelineKey = `${sessionId}_${gameId}`;
    const pipeline = this.activePipelines.get(pipelineKey);
    
    if (pipeline) {
      pipeline.cancelRecovery();
      this.activePipelines.delete(pipelineKey);
    }
  }

  /**
   * Get recovery status for a session/game
   */
  getRecoveryStatus(sessionId: string, gameId: string): ErrorRecoveryStatus | null {
    const pipelineKey = `${sessionId}_${gameId}`;
    const pipeline = this.activePipelines.get(pipelineKey);
    
    return pipeline ? pipeline.getStatus() : null;
  }

  /**
   * Get all active recovery pipelines
   */
  getActivePipelines(): ErrorRecoveryStatus[] {
    return Array.from(this.activePipelines.values()).map(pipeline => pipeline.getStatus());
  }

  /**
   * Get error metrics and statistics
   */
  getErrorMetrics(): ErrorMetrics {
    const totalErrors = this.errorHistory.length;
    const successfulRecoveries = this.recoveryHistory.filter(r => r.success).length;
    
    // Count errors by type
    const errorsByType = this.errorHistory.reduce((acc, error) => {
      acc[error.type] = (acc[error.type] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);

    // Count errors by severity
    const errorsBySeverity = this.errorHistory.reduce((acc, error) => {
      acc[error.severity] = (acc[error.severity] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);

    // Calculate recovery success rate
    const recoverySuccessRate = this.recoveryHistory.length > 0 
      ? (successfulRecoveries / this.recoveryHistory.length) * 100 
      : 0;

    // Calculate average recovery time
    const completedRecoveries = this.recoveryHistory.filter(r => r.success);
    const averageRecoveryTime = completedRecoveries.length > 0
      ? completedRecoveries.reduce((sum, r) => sum + (r.validationResults?.length || 0), 0) / completedRecoveries.length * 1000
      : 0;

    // Calculate fallback usage rate
    const fallbackUsages = this.recoveryHistory.filter(r => 
      r.message?.includes('fallback') || r.message?.includes('template')
    ).length;
    const fallbackUsageRate = this.recoveryHistory.length > 0
      ? (fallbackUsages / this.recoveryHistory.length) * 100
      : 0;

    // Calculate user intervention rate (manual recoveries)
    const manualRecoveries = this.recoveryHistory.filter(r => 
      r.message?.includes('manual') || !r.success
    ).length;
    const userInterventionRate = this.recoveryHistory.length > 0
      ? (manualRecoveries / this.recoveryHistory.length) * 100
      : 0;

    return {
      totalErrors,
      errorsByType: errorsByType as any,
      errorsBySeverity: errorsBySeverity as any,
      errorsByService: {} as Record<string, number>, // TODO: Implement service tracking
      errorRate: totalErrors / Math.max(1, this.errorHistory.length), // Simple rate calculation
      criticalErrors: this.errorHistory.filter(e => e.severity === 'critical').length,
      recoverySuccessRate,
      averageRecoveryTime,
      fallbackUsageRate,
      userInterventionRate
    };
  }

  /**
   * Clear error history
   */
  clearHistory(): void {
    this.errorHistory = [];
    this.recoveryHistory = [];
  }

  /**
   * Get notification service for UI integration
   */
  getNotificationService(): UserErrorNotification {
    return this.notificationService;
  }

  /**
   * Update configuration
   */
  updateConfig(newConfig: Partial<ErrorRecoveryConfig>): void {
    this.config = { ...this.config, ...newConfig };
  }

  /**
   * Setup notification event handlers
   */
  private setupNotificationHandlers(): void {
    // Handle notification actions
    this.notificationService.onNotification((notification) => {
      console.log(`Notification shown: ${notification.title}`);
    });

    this.notificationService.onDismiss((notificationId) => {
      console.log(`Notification dismissed: ${notificationId}`);
    });
  }

  /**
   * Setup pipeline event handlers
   */
  private setupPipelineHandlers(pipeline: ErrorRecoveryPipeline): void {
    pipeline.onStatusChange((status) => {
      console.log(`Pipeline ${status.pipelineId} status: ${status.status}`);
      
      // Show recovery status notifications
      if (this.config.userNotificationEnabled) {
        const recoveryMessage = UserErrorNotification.createRecoveryMessage(status);
        this.notificationService.showNotification(recoveryMessage);
      }
    });
  }
}