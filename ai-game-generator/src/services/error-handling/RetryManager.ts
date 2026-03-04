import type { 
  RetryConfig, 
  RecoveryAttempt,
  GameError 
} from '../../types/error-models';

/**
 * Retry manager with exponential backoff and jitter
 */
export class RetryManager {
  private static readonly DEFAULT_CONFIG: RetryConfig = {
    maxAttempts: 3,
    baseDelay: 1000, // 1 second
    maxDelay: 30000, // 30 seconds
    backoffMultiplier: 2,
    jitter: true
  };

  private activeRetries = new Map<string, InternalRetryAttempt>();

  /**
   * Execute a function with retry logic
   */
  async executeWithRetry<T>(
    operation: () => Promise<T>,
    config: Partial<RetryConfig> = {},
    context?: { errorId?: string; sessionId?: string }
  ): Promise<T> {
    const retryConfig = { ...RetryManager.DEFAULT_CONFIG, ...config };
    const attemptId = this.generateAttemptId();
    
    let lastError: Error | null = null;
    
    for (let attempt = 1; attempt <= retryConfig.maxAttempts; attempt++) {
      const retryAttempt: InternalRetryAttempt = {
        id: attemptId,
        attempt,
        maxAttempts: retryConfig.maxAttempts,
        startTime: new Date(),
        status: 'running',
        context: context || {}
      };
      
      this.activeRetries.set(attemptId, retryAttempt);
      
      try {
        console.log(`Retry attempt ${attempt}/${retryConfig.maxAttempts} for ${attemptId}`);
        
        // Check if cancelled before executing
        if (retryAttempt.status === 'cancelled') {
          this.activeRetries.delete(attemptId);
          throw new Error('Retry cancelled');
        }
        
        const result = await operation();
        
        // Success - clean up and return
        retryAttempt.status = 'success';
        retryAttempt.endTime = new Date();
        this.activeRetries.delete(attemptId);
        
        console.log(`Retry successful on attempt ${attempt} for ${attemptId}`);
        return result;
        
      } catch (error) {
        lastError = error as Error;
        
        // Check if cancelled
        if (retryAttempt.status === 'cancelled') {
          this.activeRetries.delete(attemptId);
          throw new Error('Retry cancelled');
        }
        
        retryAttempt.status = 'failed';
        retryAttempt.endTime = new Date();
        retryAttempt.error = lastError;
        
        console.warn(`Retry attempt ${attempt} failed for ${attemptId}:`, lastError.message);
        
        // If this was the last attempt, don't wait
        if (attempt === retryConfig.maxAttempts) {
          this.activeRetries.delete(attemptId);
          break;
        }
        
        // Calculate delay for next attempt
        const delay = this.calculateDelay(attempt, retryConfig);
        console.log(`Waiting ${delay}ms before retry attempt ${attempt + 1}`);
        
        await this.sleep(delay);
        
        // Check if cancelled after sleep (status could be changed externally)
        if ((retryAttempt.status as string) === 'cancelled') {
          this.activeRetries.delete(attemptId);
          throw new Error('Retry cancelled');
        }
        
        // Reset status for next attempt
        retryAttempt.status = 'running';
      }
    }
    
    // All retries failed
    console.error(`All retry attempts failed for ${attemptId}. Last error:`, lastError);
    throw new RetryExhaustedException(
      `Operation failed after ${retryConfig.maxAttempts} attempts`,
      lastError,
      retryConfig.maxAttempts
    );
  }

  /**
   * Create a recovery attempt record
   */
  createRecoveryAttempt(
    errorId: string,
    strategy: string,
    config: Partial<RetryConfig> = {}
  ): RecoveryAttempt {
    const retryConfig = { ...RetryManager.DEFAULT_CONFIG, ...config };
    
    return {
      id: this.generateAttemptId(),
      errorId,
      strategy: strategy as any,
      status: 'pending',
      startTime: new Date(),
      attempt: 1,
      maxAttempts: retryConfig.maxAttempts,
      result: undefined,
      logs: []
    };
  }

  /**
   * Execute recovery attempt with retry logic
   */
  async executeRecoveryAttempt<T>(
    recoveryAttempt: RecoveryAttempt,
    operation: () => Promise<T>,
    config: Partial<RetryConfig> = {}
  ): Promise<T> {
    const retryConfig = { ...RetryManager.DEFAULT_CONFIG, ...config };
    recoveryAttempt.status = 'in_progress';
    
    try {
      const result = await this.executeWithRetry(
        operation,
        retryConfig,
        { errorId: recoveryAttempt.errorId }
      );
      
      recoveryAttempt.status = 'completed';
      recoveryAttempt.endTime = new Date();
      recoveryAttempt.logs.push(`Recovery completed successfully after ${recoveryAttempt.attempt} attempts`);
      
      return result;
      
    } catch (error) {
      recoveryAttempt.status = 'failed';
      recoveryAttempt.endTime = new Date();
      recoveryAttempt.logs.push(`Recovery failed: ${(error as Error).message}`);
      
      throw error;
    }
  }

  /**
   * Get status of active retries
   */
  getActiveRetries(): InternalRetryAttempt[] {
    return Array.from(this.activeRetries.values());
  }

  /**
   * Cancel a specific retry attempt
   */
  cancelRetry(attemptId: string): boolean {
    const attempt = this.activeRetries.get(attemptId);
    if (attempt) {
      attempt.status = 'cancelled';
      attempt.endTime = new Date();
      return true;
    }
    return false;
  }

  /**
   * Cancel all active retries
   */
  cancelAllRetries(): void {
    for (const [_id, attempt] of this.activeRetries) {
      if (attempt.status === 'running') {
        attempt.status = 'cancelled';
        attempt.endTime = new Date();
      }
    }
    this.activeRetries.clear();
  }

  /**
   * Check if an error should be retried based on its characteristics
   */
  static shouldRetryError(error: GameError): boolean {
    // Don't retry syntax errors - they need code fixes
    if (error.type === 'syntax') {
      return false;
    }
    
    // Don't retry critical performance errors - they need fallbacks
    if (error.type === 'performance' && error.severity === 'critical') {
      return false;
    }
    
    // Retry runtime and logic errors
    if (error.type === 'runtime' || error.type === 'logic') {
      return true;
    }
    
    // Retry medium/low performance errors
    if (error.type === 'performance' && error.severity !== 'critical') {
      return true;
    }
    
    return false;
  }

  /**
   * Get recommended retry config for error type
   */
  static getRetryConfigForError(error: GameError): RetryConfig {
    const baseConfig = { ...RetryManager.DEFAULT_CONFIG };
    
    switch (error.type) {
      case 'runtime':
        return {
          ...baseConfig,
          maxAttempts: error.severity === 'critical' ? 2 : 3,
          baseDelay: 500,
          maxDelay: 10000
        };
        
      case 'logic':
        return {
          ...baseConfig,
          maxAttempts: 2,
          baseDelay: 1000,
          maxDelay: 5000
        };
        
      case 'performance':
        return {
          ...baseConfig,
          maxAttempts: 1, // Performance issues usually need different approaches
          baseDelay: 2000,
          maxDelay: 5000
        };
        
      default:
        return baseConfig;
    }
  }

  /**
   * Calculate delay with exponential backoff and optional jitter
   */
  private calculateDelay(attempt: number, config: RetryConfig): number {
    // Exponential backoff: baseDelay * (backoffMultiplier ^ (attempt - 1))
    let delay = config.baseDelay * Math.pow(config.backoffMultiplier, attempt - 1);
    
    // Cap at max delay
    delay = Math.min(delay, config.maxDelay);
    
    // Add jitter to prevent thundering herd
    if (config.jitter) {
      const jitterAmount = delay * 0.1; // 10% jitter
      delay += (Math.random() - 0.5) * 2 * jitterAmount;
    }
    
    return Math.max(0, Math.floor(delay));
  }

  /**
   * Sleep for specified milliseconds
   */
  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Generate unique attempt ID
   */
  private generateAttemptId(): string {
    return `retry_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }
}

/**
 * Internal retry attempt tracking
 */
interface InternalRetryAttempt {
  id: string;
  attempt: number;
  maxAttempts: number;
  startTime: Date;
  endTime?: Date;
  status: 'running' | 'success' | 'failed' | 'cancelled';
  error?: Error;
  context: Record<string, any>;
}

/**
 * Exception thrown when all retry attempts are exhausted
 */
export class RetryExhaustedException extends Error {
  public readonly lastError: Error | null;
  public readonly attemptCount: number;

  constructor(
    message: string,
    lastError: Error | null,
    attemptCount: number
  ) {
    super(message);
    this.name = 'RetryExhaustedException';
    this.lastError = lastError;
    this.attemptCount = attemptCount;
  }
}