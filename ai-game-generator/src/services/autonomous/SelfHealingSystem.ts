import { v4 as uuidv4 } from 'uuid';
import type { 
  GameError, 
  RecoveryAttempt, 
  RecoveryStrategy, 
  ErrorRecoveryPipeline,
  FallbackStrategy,
  RecoveryResult
} from '../../types/error-models';
import { DecisionLogger } from './DecisionLogger';
import { ReasoningChainManager } from './ReasoningChain';

export interface HealthCheck {
  id: string;
  name: string;
  description: string;
  checker: () => Promise<HealthStatus>;
  interval: number; // milliseconds
  enabled: boolean;
  lastCheck?: Date;
  lastStatus?: HealthStatus;
}

export interface HealthStatus {
  healthy: boolean;
  message: string;
  metrics?: Record<string, number>;
  timestamp: Date;
}

export interface AutoRecoveryConfig {
  enabled: boolean;
  maxAttempts: number;
  backoffMultiplier: number;
  maxBackoffTime: number;
  enabledStrategies: RecoveryStrategy[];
  healthCheckInterval: number;
  errorThreshold: number;
  recoveryTimeout: number;
}

export interface SystemHealth {
  overall: HealthStatus;
  components: Record<string, HealthStatus>;
  activeRecoveries: number;
  recentErrors: number;
  uptime: number;
  lastUpdate: Date;
}

export class SelfHealingSystem {
  private healthChecks: Map<string, HealthCheck> = new Map();
  private activeRecoveries: Map<string, ErrorRecoveryPipeline> = new Map();
  private fallbackStrategies: Map<string, FallbackStrategy[]> = new Map();
  private config: AutoRecoveryConfig;
  private decisionLogger: DecisionLogger;
  private reasoningChain: ReasoningChainManager;
  private healthCheckIntervals: Map<string, NodeJS.Timeout> = new Map();
  private systemStartTime: Date = new Date();

  constructor(
    config: Partial<AutoRecoveryConfig> = {},
    decisionLogger?: DecisionLogger,
    reasoningChain?: ReasoningChainManager
  ) {
    this.config = {
      enabled: true,
      maxAttempts: 3,
      backoffMultiplier: 2,
      maxBackoffTime: 30000,
      enabledStrategies: ['retry', 'fallback', 'template'],
      healthCheckInterval: 30000,
      errorThreshold: 5,
      recoveryTimeout: 300000,
      ...config
    };

    this.decisionLogger = decisionLogger || new DecisionLogger();
    this.reasoningChain = reasoningChain || new ReasoningChainManager();

    this.initializeDefaultHealthChecks();
    this.initializeDefaultFallbackStrategies();
    this.startHealthMonitoring();
  }

  /**
   * Detects and analyzes errors automatically
   */
  async detectError(error: Error, context: Record<string, any> = {}): Promise<GameError> {
    const gameError: GameError = {
      id: uuidv4(),
      type: this.classifyErrorType(error),
      severity: this.assessErrorSeverity(error, context),
      message: error.message,
      stack: error.stack,
      timestamp: new Date(),
      sessionId: context.sessionId || 'unknown',
      gameId: context.gameId || 'unknown',
      context
    };

    // Log the error detection decision
    const chain = this.reasoningChain.createChain(
      'self-healing-system',
      'error-detection',
      { error: gameError, context }
    );

    await this.reasoningChain.addStep(
      chain.id,
      'Classify error type and severity',
      { error, context },
      async () => ({
        output: { type: gameError.type, severity: gameError.severity },
        reasoning: `Classified as ${gameError.type} error with ${gameError.severity} severity based on error message patterns and context`,
        confidence: 0.8
      })
    );

    this.reasoningChain.completeChain(chain.id, gameError);
    this.decisionLogger.logDecisionFromChain(chain);

    // Trigger auto-recovery if enabled
    if (this.config.enabled) {
      await this.initiateRecovery(gameError);
    }

    return gameError;
  }

  /**
   * Initiates automatic recovery for an error
   */
  async initiateRecovery(error: GameError): Promise<ErrorRecoveryPipeline> {
    const pipeline: ErrorRecoveryPipeline = {
      id: uuidv4(),
      sessionId: error.sessionId,
      gameId: error.gameId,
      errors: [error],
      recoveryAttempts: [],
      currentStep: 'analyzing',
      status: 'in_progress',
      startTime: new Date(),
      config: {
        retryConfig: {
          maxAttempts: this.config.maxAttempts,
          baseDelay: 1000,
          maxDelay: this.config.maxBackoffTime,
          backoffMultiplier: this.config.backoffMultiplier,
          jitter: true
        },
        fallbackStrategies: this.getFallbackStrategies(error.type),
        validationEnabled: true,
        rollbackEnabled: true,
        userNotificationEnabled: true,
        autoRecoveryEnabled: this.config.enabled,
        maxRecoveryTime: this.config.recoveryTimeout
      }
    };

    this.activeRecoveries.set(pipeline.id, pipeline);

    // Create reasoning chain for recovery strategy selection
    const chain = this.reasoningChain.createChain(
      'self-healing-system',
      'recovery-strategy-selection',
      { error, pipeline }
    );

    // Evaluate recovery strategies
    const strategies = this.getAvailableStrategies(error);
    const selectedStrategy = await this.reasoningChain.evaluateOptions(
      chain.id,
      strategies,
      'error-recovery',
      { error, pipeline }
    );

    this.reasoningChain.completeChain(chain.id, selectedStrategy.option);
    this.decisionLogger.logDecisionFromChain(chain);

    // Execute the selected strategy
    await this.executeRecoveryStrategy(pipeline, selectedStrategy.option);

    return pipeline;
  }

  /**
   * Executes a recovery strategy
   */
  private async executeRecoveryStrategy(
    pipeline: ErrorRecoveryPipeline,
    strategy: RecoveryStrategy
  ): Promise<void> {
    const attempt: RecoveryAttempt = {
      id: uuidv4(),
      errorId: pipeline.errors[0].id,
      strategy,
      status: 'in_progress',
      startTime: new Date(),
      attempt: pipeline.recoveryAttempts.length + 1,
      maxAttempts: this.config.maxAttempts,
      logs: []
    };

    pipeline.recoveryAttempts.push(attempt);
    pipeline.currentStep = `executing-${strategy}`;

    try {
      let result: RecoveryResult;

      switch (strategy) {
        case 'retry':
          result = await this.executeRetryStrategy(pipeline, attempt);
          break;
        case 'fallback':
          result = await this.executeFallbackStrategy(pipeline, attempt);
          break;
        case 'template':
          result = await this.executeTemplateStrategy(pipeline, attempt);
          break;
        case 'rollback':
          result = await this.executeRollbackStrategy(pipeline, attempt);
          break;
        default:
          throw new Error(`Unknown recovery strategy: ${strategy}`);
      }

      attempt.result = result;
      attempt.status = result.success ? 'completed' : 'failed';
      attempt.endTime = new Date();

      if (result.success) {
        pipeline.status = 'completed';
        pipeline.endTime = new Date();
      } else if (attempt.attempt >= this.config.maxAttempts) {
        pipeline.status = 'failed';
        pipeline.endTime = new Date();
      } else {
        // Try next strategy or retry
        const nextStrategy = this.selectNextStrategy(pipeline, strategy);
        if (nextStrategy) {
          await this.executeRecoveryStrategy(pipeline, nextStrategy);
        } else {
          pipeline.status = 'failed';
          pipeline.endTime = new Date();
        }
      }

    } catch (error) {
      attempt.status = 'failed';
      attempt.endTime = new Date();
      attempt.logs.push(`Recovery failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
      
      pipeline.status = 'failed';
      pipeline.endTime = new Date();
    }
  }

  /**
   * Executes retry recovery strategy
   */
  private async executeRetryStrategy(
    _pipeline: ErrorRecoveryPipeline,
    attempt: RecoveryAttempt
  ): Promise<RecoveryResult> {
    attempt.logs.push('Attempting retry strategy');

    // Simulate retry with exponential backoff
    const delay = Math.min(
      1000 * Math.pow(this.config.backoffMultiplier, attempt.attempt - 1),
      this.config.maxBackoffTime
    );

    await new Promise(resolve => setTimeout(resolve, delay));

    // In a real implementation, this would retry the original operation
    const success = Math.random() > 0.3; // 70% success rate for simulation

    return {
      success,
      message: success ? 'Retry successful' : 'Retry failed',
      performanceImpact: {
        memoryDelta: 0,
        cpuDelta: 5,
        renderTimeDelta: delay,
        frameDelta: 0
      }
    };
  }

  /**
   * Executes fallback recovery strategy
   */
  private async executeFallbackStrategy(
    pipeline: ErrorRecoveryPipeline,
    attempt: RecoveryAttempt
  ): Promise<RecoveryResult> {
    attempt.logs.push('Attempting fallback strategy');

    const error = pipeline.errors[0];
    const fallbacks = this.fallbackStrategies.get(error.type) || [];
    
    if (fallbacks.length === 0) {
      return {
        success: false,
        message: 'No fallback strategies available'
      };
    }

    const fallback = fallbacks[0]; // Use the highest priority fallback
    
    // In a real implementation, this would execute the fallback code
    const success = Math.random() > 0.2; // 80% success rate for simulation

    return {
      success,
      message: success ? `Fallback strategy '${fallback.name}' successful` : 'Fallback strategy failed',
      fixedCode: success ? fallback.templateCode : undefined,
      performanceImpact: {
        memoryDelta: 10,
        cpuDelta: 15,
        renderTimeDelta: 100,
        frameDelta: -2
      }
    };
  }

  /**
   * Executes template recovery strategy
   */
  private async executeTemplateStrategy(
    pipeline: ErrorRecoveryPipeline,
    attempt: RecoveryAttempt
  ): Promise<RecoveryResult> {
    attempt.logs.push('Attempting template recovery strategy');

    // In a real implementation, this would use a known-good template
    const templateCode = this.generateTemplateCode(pipeline.errors[0]);
    
    return {
      success: true,
      message: 'Template recovery successful',
      fixedCode: templateCode,
      performanceImpact: {
        memoryDelta: 20,
        cpuDelta: 10,
        renderTimeDelta: 50,
        frameDelta: 0
      }
    };
  }

  /**
   * Executes rollback recovery strategy
   */
  private async executeRollbackStrategy(
    _pipeline: ErrorRecoveryPipeline,
    attempt: RecoveryAttempt
  ): Promise<RecoveryResult> {
    attempt.logs.push('Attempting rollback strategy');

    // In a real implementation, this would rollback to a previous working state
    const success = Math.random() > 0.1; // 90% success rate for simulation

    return {
      success,
      message: success ? 'Rollback successful' : 'Rollback failed',
      rollbackPlan: success ? {
        id: uuidv4(),
        description: 'Rollback to previous working state',
        steps: [
          {
            id: uuidv4(),
            description: 'Restore previous code version',
            action: 'restore',
            data: { version: 'previous' },
            reversible: true
          }
        ],
        canRollback: true,
        estimatedTime: 5000
      } : undefined,
      performanceImpact: {
        memoryDelta: -5,
        cpuDelta: 5,
        renderTimeDelta: 200,
        frameDelta: 0
      }
    };
  }

  /**
   * Registers a health check
   */
  registerHealthCheck(healthCheck: HealthCheck): void {
    this.healthChecks.set(healthCheck.id, healthCheck);
    
    if (healthCheck.enabled) {
      this.startHealthCheck(healthCheck);
    }
  }

  /**
   * Gets current system health
   */
  async getSystemHealth(): Promise<SystemHealth> {
    const components: Record<string, HealthStatus> = {};
    
    for (const [id, check] of this.healthChecks) {
      if (check.enabled) {
        try {
          const status = await check.checker();
          components[id] = status;
          check.lastCheck = new Date();
          check.lastStatus = status;
        } catch (error) {
          components[id] = {
            healthy: false,
            message: `Health check failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
            timestamp: new Date()
          };
        }
      }
    }

    const healthyComponents = Object.values(components).filter(c => c.healthy).length;
    const totalComponents = Object.keys(components).length;
    const overallHealthy = totalComponents > 0 ? healthyComponents / totalComponents > 0.8 : true;

    const overall: HealthStatus = {
      healthy: overallHealthy,
      message: overallHealthy 
        ? `System healthy (${healthyComponents}/${totalComponents} components)` 
        : `System degraded (${healthyComponents}/${totalComponents} components)`,
      metrics: {
        healthyComponents,
        totalComponents,
        healthPercentage: totalComponents > 0 ? (healthyComponents / totalComponents) * 100 : 100
      },
      timestamp: new Date()
    };

    return {
      overall,
      components,
      activeRecoveries: this.activeRecoveries.size,
      recentErrors: this.getRecentErrorCount(),
      uptime: Date.now() - this.systemStartTime.getTime(),
      lastUpdate: new Date()
    };
  }

  /**
   * Starts health monitoring
   */
  private startHealthMonitoring(): void {
    for (const [_id, check] of this.healthChecks) {
      if (check.enabled) {
        this.startHealthCheck(check);
      }
    }
  }

  /**
   * Starts a specific health check
   */
  private startHealthCheck(check: HealthCheck): void {
    if (this.healthCheckIntervals.has(check.id)) {
      clearInterval(this.healthCheckIntervals.get(check.id)!);
    }

    const interval = setInterval(async () => {
      try {
        const status = await check.checker();
        check.lastCheck = new Date();
        check.lastStatus = status;

        if (!status.healthy) {
          console.warn(`Health check '${check.name}' failed: ${status.message}`);
          // Could trigger recovery here if needed
        }
      } catch (error) {
        console.error(`Health check '${check.name}' error:`, error);
      }
    }, check.interval);

    this.healthCheckIntervals.set(check.id, interval);
  }

  /**
   * Initializes default health checks
   */
  private initializeDefaultHealthChecks(): void {
    this.registerHealthCheck({
      id: 'memory-usage',
      name: 'Memory Usage',
      description: 'Monitors system memory usage',
      interval: 30000,
      enabled: true,
      checker: async () => {
        // In a real implementation, this would check actual memory usage
        const memoryUsage = Math.random() * 100;
        return {
          healthy: memoryUsage < 80,
          message: `Memory usage: ${memoryUsage.toFixed(1)}%`,
          metrics: { memoryUsage },
          timestamp: new Date()
        };
      }
    });

    this.registerHealthCheck({
      id: 'error-rate',
      name: 'Error Rate',
      description: 'Monitors system error rate',
      interval: 60000,
      enabled: true,
      checker: async () => {
        const recentErrors = this.getRecentErrorCount();
        const errorRate = recentErrors / 60; // errors per minute
        return {
          healthy: errorRate < this.config.errorThreshold,
          message: `Error rate: ${errorRate.toFixed(2)} errors/min`,
          metrics: { errorRate, recentErrors },
          timestamp: new Date()
        };
      }
    });

    this.registerHealthCheck({
      id: 'active-recoveries',
      name: 'Active Recoveries',
      description: 'Monitors active recovery processes',
      interval: 15000,
      enabled: true,
      checker: async () => {
        const activeCount = this.activeRecoveries.size;
        return {
          healthy: activeCount < 5,
          message: `Active recoveries: ${activeCount}`,
          metrics: { activeRecoveries: activeCount },
          timestamp: new Date()
        };
      }
    });
  }

  /**
   * Initializes default fallback strategies
   */
  private initializeDefaultFallbackStrategies(): void {
    this.fallbackStrategies.set('syntax', [
      {
        id: 'basic-game-template',
        name: 'Basic Game Template',
        description: 'Use a basic working game template',
        errorTypes: ['syntax'],
        priority: 1,
        implementation: 'template-replacement',
        templateCode: `
// Basic game template
class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.running = false;
  }
  
  start() {
    this.running = true;
    this.gameLoop();
  }
  
  gameLoop() {
    if (!this.running) return;
    this.update();
    this.render();
    requestAnimationFrame(() => this.gameLoop());
  }
  
  update() {
    // Basic update logic
  }
  
  render() {
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.ctx.fillStyle = '#000';
    this.ctx.fillRect(10, 10, 50, 50);
  }
}`,
        validationRules: ['syntax-check', 'basic-functionality']
      }
    ]);

    this.fallbackStrategies.set('runtime', [
      {
        id: 'safe-mode-game',
        name: 'Safe Mode Game',
        description: 'Simplified game with error handling',
        errorTypes: ['runtime'],
        priority: 1,
        implementation: 'safe-wrapper',
        templateCode: `
// Safe mode wrapper
try {
  // Original game code wrapped in try-catch
} catch (error) {
  console.error('Game error:', error);
  // Fallback to basic functionality
}`,
        validationRules: ['error-handling', 'basic-functionality']
      }
    ]);
  }

  /**
   * Helper methods
   */
  private classifyErrorType(error: Error): 'syntax' | 'runtime' | 'logic' | 'performance' {
    const message = error.message.toLowerCase();
    
    if (message.includes('syntax') || message.includes('unexpected token')) {
      return 'syntax';
    } else if (message.includes('undefined') || message.includes('null')) {
      return 'runtime';
    } else if (message.includes('performance') || message.includes('timeout')) {
      return 'performance';
    } else {
      return 'logic';
    }
  }

  private assessErrorSeverity(error: Error, context: Record<string, any>): 'low' | 'medium' | 'high' | 'critical' {
    const message = error.message.toLowerCase();
    
    if (message.includes('critical') || message.includes('fatal')) {
      return 'critical';
    } else if (message.includes('error') && context.gameBreaking) {
      return 'high';
    } else if (message.includes('warning')) {
      return 'low';
    } else {
      return 'medium';
    }
  }

  private getAvailableStrategies(_error: any): RecoveryStrategy[] {
    return this.config.enabledStrategies.filter(_strategy => {
      // Filter strategies based on error type and context
      return true; // Simplified for now
    });
  }

  private getFallbackStrategies(errorType: string): FallbackStrategy[] {
    return this.fallbackStrategies.get(errorType) || [];
  }

  private selectNextStrategy(pipeline: ErrorRecoveryPipeline, _failedStrategy: RecoveryStrategy): RecoveryStrategy | null {
    const strategies = this.getAvailableStrategies(pipeline.errors[0]);
    const usedStrategies = pipeline.recoveryAttempts.map(a => a.strategy);
    const remainingStrategies = strategies.filter(s => !usedStrategies.includes(s));
    
    return remainingStrategies.length > 0 ? remainingStrategies[0] : null;
  }

  private generateTemplateCode(error: GameError): string {
    // In a real implementation, this would generate appropriate template code
    return `// Template code for ${error.type} error recovery\nconsole.log('Template recovery applied');`;
  }

  private getRecentErrorCount(): number {
    // In a real implementation, this would count recent errors from logs
    return Math.floor(Math.random() * 10);
  }

  /**
   * Cleanup method
   */
  destroy(): void {
    // Clear all health check intervals
    for (const interval of this.healthCheckIntervals.values()) {
      clearInterval(interval);
    }
    this.healthCheckIntervals.clear();
  }
}

export default SelfHealingSystem;