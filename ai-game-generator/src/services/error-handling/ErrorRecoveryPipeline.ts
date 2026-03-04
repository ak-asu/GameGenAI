import type { 
  ErrorRecoveryPipeline as ErrorRecoveryPipelineType,
  ErrorRecoveryConfig,
  GameError,
  RecoveryAttempt,
  RecoveryResult,
  RollbackPlan,
  UserErrorMessage,
  ErrorRecoveryStatus
} from '../../types/error-models';
import type { GameCode } from '../../types/game-models';

import { ErrorClassifier } from './ErrorClassifier';
import { RetryManager } from './RetryManager';
import { FallbackManager } from './FallbackManager';

/**
 * Main error recovery pipeline that orchestrates error handling and recovery
 */
export class ErrorRecoveryPipeline {
  private static readonly DEFAULT_CONFIG: ErrorRecoveryConfig = {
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
    maxRecoveryTime: 300000 // 5 minutes
  };

  private pipeline: ErrorRecoveryPipelineType;
  private retryManager: RetryManager;
  private statusCallbacks: Array<(status: ErrorRecoveryStatus) => void> = [];
  private recoveryTimeout: number | null = null;

  constructor(
    sessionId: string,
    gameId: string,
    config: Partial<ErrorRecoveryConfig> = {}
  ) {
    this.retryManager = new RetryManager();
    
    this.pipeline = {
      id: this.generatePipelineId(),
      sessionId,
      gameId,
      errors: [],
      recoveryAttempts: [],
      currentStep: 'idle',
      status: 'pending',
      startTime: new Date(),
      config: { ...ErrorRecoveryPipeline.DEFAULT_CONFIG, ...config }
    };
  }

  /**
   * Add error to the recovery pipeline
   */
  addError(error: Partial<GameError>): void {
    const enhancedError = ErrorClassifier.enhanceError({
      ...error,
      sessionId: this.pipeline.sessionId,
      gameId: this.pipeline.gameId
    });

    this.pipeline.errors.push(enhancedError);
    console.log(`Added error to recovery pipeline: ${enhancedError.message}`);
    
    // Trigger auto-recovery if enabled
    if (this.pipeline.config.autoRecoveryEnabled && this.pipeline.status === 'pending') {
      this.startRecovery();
    }
  }

  /**
   * Start the error recovery process
   */
  async startRecovery(originalCode?: GameCode): Promise<RecoveryResult> {
    if (this.pipeline.status === 'in_progress') {
      throw new Error('Recovery already in progress');
    }

    console.log(`Starting error recovery pipeline for ${this.pipeline.errors.length} errors`);
    
    this.pipeline.status = 'in_progress';
    this.pipeline.startTime = new Date();
    this.pipeline.currentStep = 'classification';
    
    this.notifyStatusChange();
    
    // Set recovery timeout
    this.setRecoveryTimeout();
    
    try {
      // Step 1: Classify and prioritize errors
      const prioritizedErrors = this.classifyAndPrioritizeErrors();
      this.pipeline.currentStep = 'retry';
      this.notifyStatusChange();
      
      // Step 2: Attempt recovery for each error
      const recoveryResults: RecoveryResult[] = [];
      
      for (const error of prioritizedErrors) {
        const result = await this.recoverFromError(error, originalCode);
        recoveryResults.push(result);
        
        // If critical error recovery failed, stop pipeline
        if (!result.success && error.severity === 'critical') {
          break;
        }
      }
      
      // Step 3: Validate overall recovery
      this.pipeline.currentStep = 'validation';
      this.notifyStatusChange();
      
      const overallResult = this.consolidateResults(recoveryResults);
      
      // Step 4: Complete or rollback
      if (overallResult.success) {
        this.pipeline.status = 'completed';
        this.pipeline.currentStep = 'completed';
      } else {
        this.pipeline.status = 'failed';
        this.pipeline.currentStep = 'failed';
        
        // Attempt rollback if enabled
        if (this.pipeline.config.rollbackEnabled && originalCode) {
          await this.performRollback(originalCode);
        }
      }
      
      this.pipeline.endTime = new Date();
      this.clearRecoveryTimeout();
      this.notifyStatusChange();
      
      return overallResult;
      
    } catch (error) {
      console.error('Error recovery pipeline failed:', error);
      
      this.pipeline.status = 'failed';
      this.pipeline.currentStep = 'failed';
      this.pipeline.endTime = new Date();
      this.clearRecoveryTimeout();
      this.notifyStatusChange();
      
      return {
        success: false,
        message: `Recovery pipeline failed: ${(error as Error).message}`,
        validationResults: [{
          rule: 'pipeline-execution',
          passed: false,
          message: (error as Error).message,
          severity: 'critical'
        }]
      };
    }
  }

  /**
   * Cancel the recovery process
   */
  cancelRecovery(): void {
    if (this.pipeline.status !== 'in_progress') {
      return;
    }
    
    console.log('Cancelling error recovery pipeline');
    
    this.pipeline.status = 'cancelled';
    this.pipeline.currentStep = 'cancelled';
    this.pipeline.endTime = new Date();
    
    // Cancel active retries
    this.retryManager.cancelAllRetries();
    
    this.clearRecoveryTimeout();
    this.notifyStatusChange();
  }

  /**
   * Get current pipeline status
   */
  getStatus(): ErrorRecoveryStatus {
    const totalErrors = this.pipeline.errors.length;
    const completedAttempts = this.pipeline.recoveryAttempts.filter(
      attempt => attempt.status === 'completed'
    ).length;
    
    const progress = totalErrors > 0 ? (completedAttempts / totalErrors) * 100 : 0;
    
    const estimatedTimeRemaining = this.calculateEstimatedTimeRemaining();
    
    return {
      pipelineId: this.pipeline.id,
      status: this.pipeline.status,
      progress,
      currentStep: this.pipeline.currentStep,
      estimatedTimeRemaining,
      errorsFixed: completedAttempts,
      totalErrors,
      userMessage: this.generateUserMessage()
    };
  }

  /**
   * Subscribe to status changes
   */
  onStatusChange(callback: (status: ErrorRecoveryStatus) => void): void {
    this.statusCallbacks.push(callback);
  }

  /**
   * Get recovery history
   */
  getRecoveryHistory(): RecoveryAttempt[] {
    return [...this.pipeline.recoveryAttempts];
  }

  /**
   * Classify and prioritize errors for recovery
   */
  private classifyAndPrioritizeErrors(): GameError[] {
    // Group related errors
    const errorGroups: GameError[][] = [];
    const processedErrors = new Set<string>();
    
    for (const error of this.pipeline.errors) {
      if (processedErrors.has(error.id)) continue;
      
      const relatedErrors = [error];
      processedErrors.add(error.id);
      
      // Find related errors
      for (const otherError of this.pipeline.errors) {
        if (processedErrors.has(otherError.id)) continue;
        
        if (ErrorClassifier.areErrorsRelated(error, otherError)) {
          relatedErrors.push(otherError);
          processedErrors.add(otherError.id);
        }
      }
      
      errorGroups.push(relatedErrors);
    }
    
    // Prioritize error groups and flatten
    const prioritizedErrors: GameError[] = [];
    
    for (const group of errorGroups) {
      const sortedGroup = ErrorClassifier.prioritizeErrors(group);
      prioritizedErrors.push(...sortedGroup);
    }
    
    return prioritizedErrors;
  }

  /**
   * Recover from a specific error
   */
  private async recoverFromError(error: GameError, originalCode?: GameCode): Promise<RecoveryResult> {
    console.log(`Attempting recovery for error: ${error.message}`);
    
    // Create recovery attempt record
    const attempt = this.retryManager.createRecoveryAttempt(
      error.id,
      'auto-recovery',
      RetryManager.getRetryConfigForError(error)
    );
    
    this.pipeline.recoveryAttempts.push(attempt);
    
    try {
      // Strategy 1: Retry if appropriate
      if (RetryManager.shouldRetryError(error) && originalCode) {
        const retryResult = await this.attemptRetryRecovery(error, originalCode, attempt);
        if (retryResult.success) {
          return retryResult;
        }
      }
      
      // Strategy 2: Apply fallback strategies
      if (originalCode) {
        const fallbackResult = await this.attemptFallbackRecovery(error, originalCode, attempt);
        if (fallbackResult.success) {
          return fallbackResult;
        }
      }
      
      // Strategy 3: Template replacement (last resort)
      const templateResult = await this.attemptTemplateRecovery(error, attempt);
      return templateResult;
      
    } catch (recoveryError) {
      console.error(`Recovery failed for error ${error.id}:`, recoveryError);
      
      attempt.status = 'failed';
      attempt.endTime = new Date();
      attempt.logs.push(`Recovery failed: ${(recoveryError as Error).message}`);
      
      return {
        success: false,
        message: `Failed to recover from error: ${(recoveryError as Error).message}`,
        validationResults: [{
          rule: 'error-recovery',
          passed: false,
          message: (recoveryError as Error).message,
          severity: error.severity
        }]
      };
    }
  }

  /**
   * Attempt retry-based recovery
   */
  private async attemptRetryRecovery(
    error: GameError,
    originalCode: GameCode,
    attempt: RecoveryAttempt
  ): Promise<RecoveryResult> {
    attempt.logs.push('Attempting retry-based recovery');
    
    // Simulate retry operation (in real implementation, this would re-run the code generation)
    const retryOperation = async () => {
      // Simulate some processing time
      await new Promise(resolve => setTimeout(resolve, 1000));
      
      // For demo purposes, assume retry succeeds for non-critical errors
      if (error.severity !== 'critical') {
        return { success: true, code: originalCode.javascript };
      } else {
        throw new Error('Retry failed for critical error');
      }
    };
    
    try {
      const result = await this.retryManager.executeRecoveryAttempt(
        attempt,
        retryOperation,
        RetryManager.getRetryConfigForError(error)
      );
      
      return {
        success: true,
        message: 'Error resolved through retry',
        fixedCode: result.code
      };
      
    } catch (retryError) {
      attempt.logs.push(`Retry failed: ${(retryError as Error).message}`);
      return {
        success: false,
        message: `Retry recovery failed: ${(retryError as Error).message}`
      };
    }
  }

  /**
   * Attempt fallback-based recovery
   */
  private async attemptFallbackRecovery(
    error: GameError,
    originalCode: GameCode,
    attempt: RecoveryAttempt
  ): Promise<RecoveryResult> {
    attempt.logs.push('Attempting fallback-based recovery');
    
    const fallbackStrategies = FallbackManager.getFallbackStrategies(error);
    
    for (const strategy of fallbackStrategies) {
      attempt.logs.push(`Trying fallback strategy: ${strategy.name}`);
      
      try {
        const result = await FallbackManager.applyFallbackStrategy(strategy, originalCode, error);
        
        if (result.success) {
          attempt.logs.push(`Fallback strategy '${strategy.name}' succeeded`);
          return result;
        } else {
          attempt.logs.push(`Fallback strategy '${strategy.name}' failed: ${result.message}`);
        }
        
      } catch (fallbackError) {
        attempt.logs.push(`Fallback strategy '${strategy.name}' threw error: ${(fallbackError as Error).message}`);
      }
    }
    
    return {
      success: false,
      message: 'All fallback strategies failed'
    };
  }

  /**
   * Attempt template-based recovery (last resort)
   */
  private async attemptTemplateRecovery(
    error: GameError,
    attempt: RecoveryAttempt
  ): Promise<RecoveryResult> {
    attempt.logs.push('Attempting template-based recovery (last resort)');
    
    // Use the universal minimal game template
    const universalStrategy = FallbackManager.getFallbackStrategies(error)
      .find(s => s.id === 'universal-minimal-game');
    
    if (!universalStrategy) {
      return {
        success: false,
        message: 'No universal template available'
      };
    }
    
    return {
      success: true,
      message: 'Applied minimal working game template',
      fixedCode: universalStrategy.templateCode,
      validationResults: [{
        rule: 'template-applied',
        passed: true,
        message: 'Minimal game template applied successfully',
        severity: 'low'
      }]
    };
  }

  /**
   * Consolidate multiple recovery results
   */
  private consolidateResults(results: RecoveryResult[]): RecoveryResult {
    const successfulResults = results.filter(r => r.success);
    const failedResults = results.filter(r => !r.success);
    
    const overallSuccess = successfulResults.length > 0 && failedResults.length === 0;
    
    // Use the best successful result, or the last result if all failed
    const primaryResult = successfulResults.length > 0 
      ? successfulResults[successfulResults.length - 1]
      : results[results.length - 1];
    
    return {
      success: overallSuccess,
      message: overallSuccess 
        ? `Successfully recovered from ${successfulResults.length} errors`
        : `Failed to recover from ${failedResults.length} errors`,
      fixedCode: primaryResult?.fixedCode,
      validationResults: results.flatMap(r => r.validationResults || []),
      performanceImpact: this.consolidatePerformanceImpact(results)
    };
  }

  /**
   * Consolidate performance impact from multiple results
   */
  private consolidatePerformanceImpact(results: RecoveryResult[]) {
    const impacts = results
      .map(r => r.performanceImpact)
      .filter(impact => impact !== undefined);
    
    if (impacts.length === 0) return undefined;
    
    return {
      memoryDelta: impacts.reduce((sum, impact) => sum + impact!.memoryDelta, 0),
      cpuDelta: impacts.reduce((sum, impact) => sum + impact!.cpuDelta, 0),
      renderTimeDelta: impacts.reduce((sum, impact) => sum + impact!.renderTimeDelta, 0),
      frameDelta: impacts.reduce((sum, impact) => sum + impact!.frameDelta, 0)
    };
  }

  /**
   * Perform rollback to original state
   */
  private async performRollback(originalCode: GameCode): Promise<void> {
    console.log('Performing rollback to original code');
    
    const rollbackPlan: RollbackPlan = {
      id: `rollback_${Date.now()}`,
      description: 'Rollback to original working code',
      steps: [
        {
          id: 'restore-code',
          description: 'Restore original game code',
          action: 'restore',
          data: { code: originalCode },
          reversible: false
        }
      ],
      canRollback: true,
      estimatedTime: 1000
    };
    
    this.pipeline.currentStep = 'rollback';
    this.notifyStatusChange();
    
    // Simulate rollback process
    await new Promise(resolve => setTimeout(resolve, rollbackPlan.estimatedTime));
    
    console.log('Rollback completed');
  }

  /**
   * Set recovery timeout
   */
  private setRecoveryTimeout(): void {
    this.recoveryTimeout = window.setTimeout(() => {
      console.warn('Recovery timeout reached, cancelling pipeline');
      this.cancelRecovery();
    }, this.pipeline.config.maxRecoveryTime);
  }

  /**
   * Clear recovery timeout
   */
  private clearRecoveryTimeout(): void {
    if (this.recoveryTimeout) {
      clearTimeout(this.recoveryTimeout);
      this.recoveryTimeout = null;
    }
  }

  /**
   * Calculate estimated time remaining
   */
  private calculateEstimatedTimeRemaining(): number {
    if (this.pipeline.status !== 'in_progress') return 0;
    
    const elapsed = Date.now() - this.pipeline.startTime.getTime();
    const totalErrors = this.pipeline.errors.length;
    const completedAttempts = this.pipeline.recoveryAttempts.filter(
      attempt => attempt.status === 'completed'
    ).length;
    
    const progress = totalErrors > 0 ? (completedAttempts / totalErrors) * 100 : 0;
    
    if (progress <= 0) return this.pipeline.config.maxRecoveryTime;
    
    const estimatedTotal = elapsed / (progress / 100);
    return Math.max(0, estimatedTotal - elapsed);
  }

  /**
   * Generate user-friendly message
   */
  private generateUserMessage(): UserErrorMessage | undefined {
    if (!this.pipeline.config.userNotificationEnabled) return undefined;
    
    switch (this.pipeline.status) {
      case 'in_progress':
        return {
          id: `msg_${this.pipeline.id}`,
          type: 'info',
          title: 'Fixing Game Errors',
          message: `Working on fixing ${this.pipeline.errors.length} error(s)...`,
          details: `Current step: ${this.pipeline.currentStep}`,
          dismissible: false,
          autoHide: false
        };
        
      case 'completed':
        return {
          id: `msg_${this.pipeline.id}`,
          type: 'success',
          title: 'Errors Fixed',
          message: 'All game errors have been resolved successfully!',
          dismissible: true,
          autoHide: true,
          duration: 5000
        };
        
      case 'failed':
        return {
          id: `msg_${this.pipeline.id}`,
          type: 'error',
          title: 'Error Recovery Failed',
          message: 'Unable to automatically fix all errors. Manual intervention may be required.',
          actions: [
            { id: 'retry', label: 'Retry', action: 'retry', primary: true, destructive: false },
            { id: 'report', label: 'Report Issue', action: 'report', primary: false, destructive: false }
          ],
          dismissible: true,
          autoHide: false
        };
        
      default:
        return undefined;
    }
  }

  /**
   * Notify status change to subscribers
   */
  private notifyStatusChange(): void {
    const status = this.getStatus();
    this.statusCallbacks.forEach(callback => {
      try {
        callback(status);
      } catch (error) {
        console.error('Status callback failed:', error);
      }
    });
  }

  /**
   * Generate unique pipeline ID
   */
  private generatePipelineId(): string {
    return `pipeline_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }
}