// Autonomous Decision-Making System Exports

export { ReasoningChainManager, type ReasoningChain, type ReasoningStep, type DecisionCriteria } from './ReasoningChain';
export { DecisionLogger, type Decision, type DecisionOutcome, type UserFeedback, type DecisionAnalytics } from './DecisionLogger';
export { SelfHealingSystem, type HealthCheck, type HealthStatus, type AutoRecoveryConfig, type SystemHealth } from './SelfHealingSystem';
export { AdaptiveBehaviorSystem, type BehaviorPattern, type AdaptationEvent, type LearningMetrics, type AgentPersonality } from './AdaptiveBehavior';
export { AutonomousMonitoringSystem, type MonitoringDashboard, type MetricAlert, type AutonomousInsight, type TrendAnalysis } from './AutonomousMonitoring';

// Main autonomous system orchestrator
import { ReasoningChainManager } from './ReasoningChain';
import { DecisionLogger } from './DecisionLogger';
import { SelfHealingSystem } from './SelfHealingSystem';
import { AdaptiveBehaviorSystem } from './AdaptiveBehavior';
import { AutonomousMonitoringSystem } from './AutonomousMonitoring';
import type { PerformanceMetrics } from '../../types/performance-models';
// import type { GameError } from '../../types/error-models';

export interface AutonomousSystemConfig {
  reasoningEnabled: boolean;
  decisionLoggingEnabled: boolean;
  selfHealingEnabled: boolean;
  adaptiveBehaviorEnabled: boolean;
  monitoringEnabled: boolean;
  maxDecisions: number;
  maxMonitoringData: number;
}

export class AutonomousSystem {
  private reasoningChain: ReasoningChainManager;
  private decisionLogger: DecisionLogger;
  private selfHealing: SelfHealingSystem;
  private adaptiveBehavior: AdaptiveBehaviorSystem;
  private monitoring: AutonomousMonitoringSystem;
  private config: AutonomousSystemConfig;

  constructor(config: Partial<AutonomousSystemConfig> = {}) {
    this.config = {
      reasoningEnabled: true,
      decisionLoggingEnabled: true,
      selfHealingEnabled: true,
      adaptiveBehaviorEnabled: true,
      monitoringEnabled: true,
      maxDecisions: 10000,
      maxMonitoringData: 1000,
      ...config
    };

    // Initialize components
    this.reasoningChain = new ReasoningChainManager();
    this.decisionLogger = new DecisionLogger(this.config.maxDecisions);
    this.selfHealing = new SelfHealingSystem({}, this.decisionLogger, this.reasoningChain);
    this.adaptiveBehavior = new AdaptiveBehaviorSystem(this.decisionLogger, this.reasoningChain);
    this.monitoring = new AutonomousMonitoringSystem(this.config.maxMonitoringData);

    console.log('Autonomous System initialized with components:', {
      reasoning: this.config.reasoningEnabled,
      decisionLogging: this.config.decisionLoggingEnabled,
      selfHealing: this.config.selfHealingEnabled,
      adaptiveBehavior: this.config.adaptiveBehaviorEnabled,
      monitoring: this.config.monitoringEnabled
    });
  }

  /**
   * Gets the reasoning chain manager
   */
  getReasoningChain(): ReasoningChainManager {
    return this.reasoningChain;
  }

  /**
   * Gets the decision logger
   */
  getDecisionLogger(): DecisionLogger {
    return this.decisionLogger;
  }

  /**
   * Gets the self-healing system
   */
  getSelfHealing(): SelfHealingSystem {
    return this.selfHealing;
  }

  /**
   * Gets the adaptive behavior system
   */
  getAdaptiveBehavior(): AdaptiveBehaviorSystem {
    return this.adaptiveBehavior;
  }

  /**
   * Gets the monitoring system
   */
  getMonitoring(): AutonomousMonitoringSystem {
    return this.monitoring;
  }

  /**
   * Processes an error through the autonomous system
   */
  async processError(error: Error, context: Record<string, any> = {}): Promise<void> {
    if (!this.config.selfHealingEnabled) return;

    try {
      const gameError = await this.selfHealing.detectError(error, context);
      
      // Record monitoring data about the error
      if (this.config.monitoringEnabled) {
        this.monitoring.recordMonitoringData({
          customMetrics: {
            errorDetected: true,
            errorType: gameError.type,
            errorSeverity: gameError.severity
          }
        });
      }
    } catch (healingError) {
      console.error('Error in autonomous error processing:', healingError);
    }
  }

  /**
   * Processes user feedback through the adaptive behavior system
   */
  async processUserFeedback(
    agentId: string,
    feedback: { rating: number; comments?: string; helpful: boolean },
    context: Record<string, any> = {}
  ): Promise<void> {
    if (!this.config.adaptiveBehaviorEnabled) return;

    try {
      const userFeedback = {
        ...feedback,
        timestamp: new Date()
      };

      await this.adaptiveBehavior.processUserFeedback(agentId, userFeedback, context);
      
      // Record monitoring data about the feedback
      if (this.config.monitoringEnabled) {
        this.monitoring.recordMonitoringData({
          customMetrics: {
            userFeedbackReceived: true,
            feedbackRating: feedback.rating,
            feedbackHelpful: feedback.helpful
          }
        });
      }
    } catch (adaptationError) {
      console.error('Error in autonomous feedback processing:', adaptationError);
    }
  }

  /**
   * Processes performance metrics through the system
   */
  async processPerformanceMetrics(
    agentId: string,
    metrics: PerformanceMetrics,
    context: Record<string, any> = {}
  ): Promise<void> {
    try {
      // Process through adaptive behavior
      if (this.config.adaptiveBehaviorEnabled) {
        await this.adaptiveBehavior.processPerformanceMetrics(agentId, metrics, context);
      }

      // Record in monitoring system
      if (this.config.monitoringEnabled) {
        this.monitoring.recordMonitoringData({
          performanceMetrics: metrics,
          agentMetrics: {
            [agentId]: {
              agentId,
              status: 'processing',
              operationsPerMinute: 60000 / metrics.generationTime,
              averageResponseTime: metrics.generationTime,
              successRate: metrics.successRate,
              errorRate: metrics.errorRate,
              confidenceScore: 0.8, // Default confidence
              adaptationCount: 0,
              lastActivity: new Date(),
              resourceUsage: {
                cpu: 50, // Default values
                memory: metrics.memoryUsage,
                tokens: 1000
              }
            }
          }
        });
      }
    } catch (processingError) {
      console.error('Error in autonomous performance processing:', processingError);
    }
  }

  /**
   * Gets system health status
   */
  async getSystemHealth(): Promise<any> {
    if (!this.config.selfHealingEnabled) {
      return { healthy: true, message: 'Self-healing disabled' };
    }

    return await this.selfHealing.getSystemHealth();
  }

  /**
   * Gets system insights
   */
  getSystemInsights(limit: number = 20): any[] {
    if (!this.config.monitoringEnabled) {
      return [];
    }

    return this.monitoring.getInsights(limit);
  }

  /**
   * Gets decision analytics
   */
  getDecisionAnalytics(): any {
    if (!this.config.decisionLoggingEnabled) {
      return null;
    }

    return this.decisionLogger.getAnalytics();
  }

  /**
   * Gets learning metrics
   */
  getLearningMetrics(): any {
    if (!this.config.adaptiveBehaviorEnabled) {
      return null;
    }

    return this.adaptiveBehavior.getLearningMetrics();
  }

  /**
   * Gets monitoring dashboards
   */
  getMonitoringDashboards(): any[] {
    if (!this.config.monitoringEnabled) {
      return [];
    }

    return this.monitoring.getAllDashboards();
  }

  /**
   * Creates a reasoning chain for an operation
   */
  createReasoningChain(agentId: string, operation: string, context: Record<string, any>): any {
    if (!this.config.reasoningEnabled) {
      return null;
    }

    return this.reasoningChain.createChain(agentId, operation, context);
  }

  /**
   * Logs a decision
   */
  logDecision(
    agentId: string,
    operation: string,
    input: any,
    output: any,
    reasoning: string,
    confidence: number,
    duration: number,
    context: Record<string, any> = {}
  ): any {
    if (!this.config.decisionLoggingEnabled) {
      return null;
    }

    return this.decisionLogger.logDecision(
      agentId,
      operation,
      input,
      output,
      reasoning,
      confidence,
      duration,
      context
    );
  }

  /**
   * Enables or disables a component
   */
  setComponentEnabled(component: keyof AutonomousSystemConfig, enabled: boolean): void {
    if (typeof this.config[component] === 'boolean') {
      (this.config as any)[component] = enabled;
    }
    
    if (component === 'adaptiveBehaviorEnabled') {
      this.adaptiveBehavior.setAdaptationEnabled(enabled);
    }

    console.log(`Autonomous component ${component} ${enabled ? 'enabled' : 'disabled'}`);
  }

  /**
   * Gets current configuration
   */
  getConfig(): AutonomousSystemConfig {
    return { ...this.config };
  }

  /**
   * Cleanup method
   */
  destroy(): void {
    this.selfHealing.destroy();
    this.monitoring.destroy();
    console.log('Autonomous System destroyed');
  }
}

// Create a singleton instance for global use
export const autonomousSystem = new AutonomousSystem();

export default AutonomousSystem;