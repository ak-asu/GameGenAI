import { v4 as uuidv4 } from 'uuid';
import type { PerformanceMetrics } from '../../types/performance-models';
import { DecisionLogger, type UserFeedback } from './DecisionLogger';
import { ReasoningChainManager } from './ReasoningChain';

export interface BehaviorPattern {
  id: string;
  name: string;
  description: string;
  triggers: BehaviorTrigger[];
  actions: BehaviorAction[];
  conditions: BehaviorCondition[];
  priority: number;
  enabled: boolean;
  learningRate: number;
  successRate: number;
  usageCount: number;
  lastUsed?: Date;
}

export interface BehaviorTrigger {
  type: 'user_feedback' | 'performance_metric' | 'error_rate' | 'usage_pattern' | 'time_based';
  condition: string;
  threshold?: number;
  timeWindow?: number; // milliseconds
}

export interface BehaviorAction {
  type: 'adjust_parameter' | 'change_strategy' | 'modify_prompt' | 'update_model' | 'notify_user';
  target: string;
  value: any;
  description: string;
}

export interface BehaviorCondition {
  parameter: string;
  operator: 'gt' | 'lt' | 'eq' | 'gte' | 'lte' | 'contains';
  value: any;
}

export interface AdaptationEvent {
  id: string;
  timestamp: Date;
  agentId: string;
  trigger: BehaviorTrigger;
  pattern: BehaviorPattern;
  actions: BehaviorAction[];
  context: Record<string, any>;
  result?: AdaptationResult;
}

export interface AdaptationResult {
  success: boolean;
  performanceChange: number;
  userSatisfactionChange: number;
  errorRateChange: number;
  description: string;
}

export interface LearningMetrics {
  totalAdaptations: number;
  successfulAdaptations: number;
  averagePerformanceImprovement: number;
  averageUserSatisfactionImprovement: number;
  mostEffectivePatterns: BehaviorPattern[];
  recentTrends: {
    period: string;
    adaptations: number;
    successRate: number;
    performanceChange: number;
  }[];
}

export interface AgentPersonality {
  agentId: string;
  preferences: Record<string, number>;
  adaptationHistory: AdaptationEvent[];
  learningStyle: 'conservative' | 'moderate' | 'aggressive';
  specializations: string[];
  weaknesses: string[];
  lastUpdate: Date;
}

export class AdaptiveBehaviorSystem {
  private behaviorPatterns: Map<string, BehaviorPattern> = new Map();
  private adaptationHistory: AdaptationEvent[] = [];
  private agentPersonalities: Map<string, AgentPersonality> = new Map();
  private decisionLogger: DecisionLogger;
  private reasoningChain: ReasoningChainManager;
  private performanceBaseline: Map<string, PerformanceMetrics> = new Map();
  private userFeedbackHistory: UserFeedback[] = [];
  // Removed unused field adaptationEnabled

  constructor(
    decisionLogger?: DecisionLogger,
    reasoningChain?: ReasoningChainManager
  ) {
    this.decisionLogger = decisionLogger || new DecisionLogger();
    this.reasoningChain = reasoningChain || new ReasoningChainManager();
    
    this.initializeDefaultPatterns();
    this.startAdaptationMonitoring();
  }

  /**
   * Processes user feedback and triggers adaptations
   */
  async processUserFeedback(
    agentId: string,
    feedback: UserFeedback,
    context: Record<string, any> = {}
  ): Promise<AdaptationEvent[]> {
    this.userFeedbackHistory.push(feedback);
    
    const adaptations: AdaptationEvent[] = [];
    
    // Find patterns triggered by user feedback
    const triggeredPatterns = this.findTriggeredPatterns('user_feedback', {
      rating: feedback.rating,
      helpful: feedback.helpful,
      context
    });

    for (const pattern of triggeredPatterns) {
      const adaptation = await this.executeAdaptation(agentId, pattern, {
        trigger: {
          type: 'user_feedback',
          condition: `rating_${feedback.rating < 3 ? 'low' : 'high'}`,
          threshold: feedback.rating
        },
        feedback,
        context
      });
      
      adaptations.push(adaptation);
    }

    // Update agent personality based on feedback
    await this.updateAgentPersonality(agentId, feedback, context);

    return adaptations;
  }

  /**
   * Processes performance metrics and triggers adaptations
   */
  async processPerformanceMetrics(
    agentId: string,
    metrics: PerformanceMetrics,
    context: Record<string, any> = {}
  ): Promise<AdaptationEvent[]> {
    const baseline = this.performanceBaseline.get(agentId);
    const adaptations: AdaptationEvent[] = [];

    if (baseline) {
      // Compare with baseline and trigger adaptations if needed
      const performanceChange = this.calculatePerformanceChange(baseline, metrics);
      
      if (Math.abs(performanceChange) > 0.1) { // 10% change threshold
        const triggeredPatterns = this.findTriggeredPatterns('performance_metric', {
          change: performanceChange,
          metrics,
          baseline,
          context
        });

        for (const pattern of triggeredPatterns) {
          const adaptation = await this.executeAdaptation(agentId, pattern, {
            trigger: {
              type: 'performance_metric',
              condition: performanceChange > 0 ? 'performance_improved' : 'performance_degraded',
              threshold: performanceChange
            },
            metrics,
            baseline,
            context
          });
          
          adaptations.push(adaptation);
        }
      }
    }

    // Update baseline
    this.performanceBaseline.set(agentId, metrics);

    return adaptations;
  }

  /**
   * Executes an adaptation based on a behavior pattern
   */
  private async executeAdaptation(
    agentId: string,
    pattern: BehaviorPattern,
    triggerContext: Record<string, any>
  ): Promise<AdaptationEvent> {
    const adaptationEvent: AdaptationEvent = {
      id: uuidv4(),
      timestamp: new Date(),
      agentId,
      trigger: triggerContext.trigger,
      pattern,
      actions: pattern.actions,
      context: triggerContext
    };

    // Create reasoning chain for adaptation decision
    const chain = this.reasoningChain.createChain(
      'adaptive-behavior-system',
      'behavior-adaptation',
      { agentId, pattern, triggerContext }
    );

    await this.reasoningChain.addStep(
      chain.id,
      `Evaluate adaptation pattern: ${pattern.name}`,
      { pattern, triggerContext },
      async () => ({
        output: { shouldAdapt: true, confidence: pattern.successRate },
        reasoning: `Pattern '${pattern.name}' triggered by ${triggerContext.trigger.type} with success rate ${pattern.successRate}`,
        confidence: pattern.successRate
      })
    );

    try {
      // Execute adaptation actions
      const results = await Promise.all(
        pattern.actions.map(action => this.executeAction(agentId, action, triggerContext))
      );

      const overallSuccess = results.every(r => r.success);
      const averagePerformanceChange = results.reduce((sum, r) => sum + (r.performanceChange || 0), 0) / results.length;

      adaptationEvent.result = {
        success: overallSuccess,
        performanceChange: averagePerformanceChange,
        userSatisfactionChange: this.estimateUserSatisfactionChange(pattern, triggerContext),
        errorRateChange: results.reduce((sum, r) => sum + (r.errorRateChange || 0), 0) / results.length,
        description: `Executed ${results.length} actions, ${results.filter(r => r.success).length} successful`
      };

      // Update pattern success rate
      pattern.usageCount++;
      pattern.lastUsed = new Date();
      pattern.successRate = (pattern.successRate * (pattern.usageCount - 1) + (overallSuccess ? 1 : 0)) / pattern.usageCount;

      await this.reasoningChain.addStep(
        chain.id,
        'Execute adaptation actions',
        { actions: pattern.actions },
        async () => ({
          output: adaptationEvent.result,
          reasoning: `Executed ${pattern.actions.length} actions with ${overallSuccess ? 'success' : 'mixed results'}`,
          confidence: overallSuccess ? 0.9 : 0.6
        })
      );

    } catch (error) {
      adaptationEvent.result = {
        success: false,
        performanceChange: 0,
        userSatisfactionChange: 0,
        errorRateChange: 0,
        description: `Adaptation failed: ${error instanceof Error ? error.message : 'Unknown error'}`
      };

      await this.reasoningChain.addStep(
        chain.id,
        'Handle adaptation failure',
        { error: error instanceof Error ? error.message : 'Unknown error' },
        async () => ({
          output: { error: error instanceof Error ? error.message : 'Unknown error' },
          reasoning: `Adaptation failed due to: ${error instanceof Error ? error.message : 'Unknown error'}`,
          confidence: 0.1
        })
      );
    }

    this.reasoningChain.completeChain(chain.id, adaptationEvent.result);
    this.decisionLogger.logDecisionFromChain(chain);

    this.adaptationHistory.push(adaptationEvent);
    return adaptationEvent;
  }

  /**
   * Executes a specific behavior action
   */
  private async executeAction(
    agentId: string,
    action: BehaviorAction,
    context: Record<string, any>
  ): Promise<{ success: boolean; performanceChange?: number; errorRateChange?: number }> {
    switch (action.type) {
      case 'adjust_parameter':
        return this.adjustParameter(agentId, action.target, action.value, context);
      
      case 'change_strategy':
        return this.changeStrategy(agentId, action.target, action.value, context);
      
      case 'modify_prompt':
        return this.modifyPrompt(agentId, action.target, action.value, context);
      
      case 'update_model':
        return this.updateModel(agentId, action.target, action.value, context);
      
      case 'notify_user':
        return this.notifyUser(agentId, action.target, action.value, context);
      
      default:
        throw new Error(`Unknown action type: ${action.type}`);
    }
  }

  /**
   * Adjusts a parameter for an agent
   */
  private async adjustParameter(
    agentId: string,
    parameter: string,
    value: any,
    _context: Record<string, any>
  ): Promise<{ success: boolean; performanceChange: number }> {
    // In a real implementation, this would adjust actual agent parameters
    console.log(`Adjusting parameter ${parameter} to ${value} for agent ${agentId}`);
    
    // Simulate parameter adjustment
    const performanceChange = Math.random() * 0.2 - 0.1; // -10% to +10%
    
    return {
      success: true,
      performanceChange
    };
  }

  /**
   * Changes strategy for an agent
   */
  private async changeStrategy(
    agentId: string,
    strategy: string,
    newValue: any,
    _context: Record<string, any>
  ): Promise<{ success: boolean; performanceChange: number }> {
    console.log(`Changing strategy ${strategy} to ${newValue} for agent ${agentId}`);
    
    // Simulate strategy change
    const performanceChange = Math.random() * 0.3 - 0.1; // -10% to +20%
    
    return {
      success: true,
      performanceChange
    };
  }

  /**
   * Modifies prompts for an agent
   */
  private async modifyPrompt(
    agentId: string,
    promptType: string,
    modification: any,
    _context: Record<string, any>
  ): Promise<{ success: boolean; performanceChange: number }> {
    console.log(`Modifying prompt ${promptType} for agent ${agentId}: ${modification}`);
    
    // Simulate prompt modification
    const performanceChange = Math.random() * 0.15 - 0.05; // -5% to +10%
    
    return {
      success: true,
      performanceChange
    };
  }

  /**
   * Updates model configuration for an agent
   */
  private async updateModel(
    agentId: string,
    modelAspect: string,
    newValue: any,
    _context: Record<string, any>
  ): Promise<{ success: boolean; performanceChange: number }> {
    console.log(`Updating model ${modelAspect} to ${newValue} for agent ${agentId}`);
    
    // Simulate model update
    const performanceChange = Math.random() * 0.25 - 0.1; // -10% to +15%
    
    return {
      success: true,
      performanceChange
    };
  }

  /**
   * Sends notification to user
   */
  private async notifyUser(
    agentId: string,
    notificationType: string,
    message: any,
    _context: Record<string, any>
  ): Promise<{ success: boolean }> {
    console.log(`Notifying user about ${notificationType} for agent ${agentId}: ${message}`);
    
    // In a real implementation, this would send actual notifications
    return { success: true };
  }

  /**
   * Updates agent personality based on interactions
   */
  private async updateAgentPersonality(
    agentId: string,
    feedback: UserFeedback,
    context: Record<string, any>
  ): Promise<void> {
    let personality = this.agentPersonalities.get(agentId);
    
    if (!personality) {
      personality = {
        agentId,
        preferences: {},
        adaptationHistory: [],
        learningStyle: 'moderate',
        specializations: [],
        weaknesses: [],
        lastUpdate: new Date()
      };
      this.agentPersonalities.set(agentId, personality);
    }

    // Update preferences based on feedback
    if (feedback.rating >= 4) {
      // Positive feedback - reinforce current approach
      const currentStrategy = context.strategy || 'default';
      personality.preferences[currentStrategy] = (personality.preferences[currentStrategy] || 0) + 0.1;
    } else if (feedback.rating <= 2) {
      // Negative feedback - reduce preference for current approach
      const currentStrategy = context.strategy || 'default';
      personality.preferences[currentStrategy] = Math.max(0, (personality.preferences[currentStrategy] || 0) - 0.1);
    }

    // Adjust learning style based on feedback patterns
    const recentFeedback = this.userFeedbackHistory.slice(-10);
    const averageRating = recentFeedback.reduce((sum, f) => sum + f.rating, 0) / recentFeedback.length;
    
    if (averageRating < 3 && personality.learningStyle === 'conservative') {
      personality.learningStyle = 'moderate';
    } else if (averageRating < 2.5 && personality.learningStyle === 'moderate') {
      personality.learningStyle = 'aggressive';
    } else if (averageRating > 4 && personality.learningStyle === 'aggressive') {
      personality.learningStyle = 'moderate';
    }

    personality.lastUpdate = new Date();
  }

  /**
   * Finds behavior patterns triggered by specific conditions
   */
  private findTriggeredPatterns(
    triggerType: string,
    triggerData: Record<string, any>
  ): BehaviorPattern[] {
    const triggeredPatterns: BehaviorPattern[] = [];

    for (const pattern of this.behaviorPatterns.values()) {
      if (!pattern.enabled) continue;

      const matchingTriggers = pattern.triggers.filter(trigger => {
        if (trigger.type !== triggerType) return false;

        switch (trigger.type) {
          case 'user_feedback':
            return this.evaluateUserFeedbackTrigger(trigger, triggerData);
          case 'performance_metric':
            return this.evaluatePerformanceMetricTrigger(trigger, triggerData);
          case 'error_rate':
            return this.evaluateErrorRateTrigger(trigger, triggerData);
          default:
            return false;
        }
      });

      if (matchingTriggers.length > 0) {
        triggeredPatterns.push(pattern);
      }
    }

    // Sort by priority (higher priority first)
    return triggeredPatterns.sort((a, b) => b.priority - a.priority);
  }

  /**
   * Evaluates user feedback triggers
   */
  private evaluateUserFeedbackTrigger(
    trigger: BehaviorTrigger,
    data: Record<string, any>
  ): boolean {
    switch (trigger.condition) {
      case 'rating_low':
        return data.rating <= (trigger.threshold || 2);
      case 'rating_high':
        return data.rating >= (trigger.threshold || 4);
      case 'not_helpful':
        return !data.helpful;
      case 'helpful':
        return data.helpful;
      default:
        return false;
    }
  }

  /**
   * Evaluates performance metric triggers
   */
  private evaluatePerformanceMetricTrigger(
    trigger: BehaviorTrigger,
    data: Record<string, any>
  ): boolean {
    switch (trigger.condition) {
      case 'performance_degraded':
        return data.change < -(trigger.threshold || 0.1);
      case 'performance_improved':
        return data.change > (trigger.threshold || 0.1);
      case 'generation_time_high':
        return data.metrics.generationTime > (trigger.threshold || 10000);
      case 'error_rate_high':
        return data.metrics.errorRate > (trigger.threshold || 0.1);
      default:
        return false;
    }
  }

  /**
   * Evaluates error rate triggers
   */
  private evaluateErrorRateTrigger(
    trigger: BehaviorTrigger,
    data: Record<string, any>
  ): boolean {
    return data.errorRate > (trigger.threshold || 0.05);
  }

  /**
   * Calculates performance change between baseline and current metrics
   */
  private calculatePerformanceChange(
    baseline: PerformanceMetrics,
    current: PerformanceMetrics
  ): number {
    const factors = [
      { weight: 0.3, change: (baseline.generationTime - current.generationTime) / baseline.generationTime },
      { weight: 0.2, change: (current.successRate - baseline.successRate) / baseline.successRate },
      { weight: 0.2, change: (baseline.errorRate - current.errorRate) / baseline.errorRate },
      { weight: 0.3, change: (current.averageFrameRate - baseline.averageFrameRate) / baseline.averageFrameRate }
    ];

    return factors.reduce((sum, factor) => sum + factor.weight * factor.change, 0);
  }

  /**
   * Estimates user satisfaction change from adaptation
   */
  private estimateUserSatisfactionChange(
    pattern: BehaviorPattern,
    context: Record<string, any>
  ): number {
    // Simplified estimation based on pattern success rate and context
    const baseChange = (pattern.successRate - 0.5) * 0.2; // -10% to +10%
    const contextMultiplier = context.feedback?.rating < 3 ? 1.5 : 1.0;
    
    return baseChange * contextMultiplier;
  }

  /**
   * Gets learning metrics for the system
   */
  getLearningMetrics(): LearningMetrics {
    const totalAdaptations = this.adaptationHistory.length;
    const successfulAdaptations = this.adaptationHistory.filter(a => a.result?.success).length;
    
    const performanceChanges = this.adaptationHistory
      .filter(a => a.result?.performanceChange !== undefined)
      .map(a => a.result!.performanceChange);
    
    const averagePerformanceImprovement = performanceChanges.length > 0
      ? performanceChanges.reduce((sum, change) => sum + change, 0) / performanceChanges.length
      : 0;

    const userSatisfactionChanges = this.adaptationHistory
      .filter(a => a.result?.userSatisfactionChange !== undefined)
      .map(a => a.result!.userSatisfactionChange);
    
    const averageUserSatisfactionImprovement = userSatisfactionChanges.length > 0
      ? userSatisfactionChanges.reduce((sum, change) => sum + change, 0) / userSatisfactionChanges.length
      : 0;

    // Get most effective patterns
    const patternEffectiveness = Array.from(this.behaviorPatterns.values())
      .filter(p => p.usageCount > 0)
      .sort((a, b) => b.successRate - a.successRate)
      .slice(0, 5);

    // Calculate recent trends (last 7 days, 30 days)
    const now = new Date();
    const periods = [
      { name: '7 days', days: 7 },
      { name: '30 days', days: 30 }
    ];

    const recentTrends = periods.map(period => {
      const cutoff = new Date(now.getTime() - period.days * 24 * 60 * 60 * 1000);
      const periodAdaptations = this.adaptationHistory.filter(a => a.timestamp >= cutoff);
      
      const successfulInPeriod = periodAdaptations.filter(a => a.result?.success).length;
      const performanceChangesInPeriod = periodAdaptations
        .filter(a => a.result?.performanceChange !== undefined)
        .map(a => a.result!.performanceChange);
      
      return {
        period: period.name,
        adaptations: periodAdaptations.length,
        successRate: periodAdaptations.length > 0 ? successfulInPeriod / periodAdaptations.length : 0,
        performanceChange: performanceChangesInPeriod.length > 0
          ? performanceChangesInPeriod.reduce((sum, change) => sum + change, 0) / performanceChangesInPeriod.length
          : 0
      };
    });

    return {
      totalAdaptations,
      successfulAdaptations,
      averagePerformanceImprovement,
      averageUserSatisfactionImprovement,
      mostEffectivePatterns: patternEffectiveness,
      recentTrends
    };
  }

  /**
   * Registers a new behavior pattern
   */
  registerBehaviorPattern(pattern: BehaviorPattern): void {
    this.behaviorPatterns.set(pattern.id, pattern);
  }

  /**
   * Initializes default behavior patterns
   */
  private initializeDefaultPatterns(): void {
    // Pattern for low user ratings
    this.registerBehaviorPattern({
      id: 'improve-on-low-rating',
      name: 'Improve on Low Rating',
      description: 'Adjust approach when receiving low user ratings',
      triggers: [
        {
          type: 'user_feedback',
          condition: 'rating_low',
          threshold: 2
        }
      ],
      actions: [
        {
          type: 'adjust_parameter',
          target: 'creativity_level',
          value: 0.1,
          description: 'Increase creativity to improve engagement'
        },
        {
          type: 'modify_prompt',
          target: 'system_prompt',
          value: 'focus_on_user_preferences',
          description: 'Modify prompts to better match user preferences'
        }
      ],
      conditions: [],
      priority: 8,
      enabled: true,
      learningRate: 0.1,
      successRate: 0.7,
      usageCount: 0
    });

    // Pattern for performance degradation
    this.registerBehaviorPattern({
      id: 'optimize-on-slow-performance',
      name: 'Optimize on Slow Performance',
      description: 'Optimize when generation time increases significantly',
      triggers: [
        {
          type: 'performance_metric',
          condition: 'generation_time_high',
          threshold: 15000
        }
      ],
      actions: [
        {
          type: 'change_strategy',
          target: 'generation_strategy',
          value: 'simplified',
          description: 'Switch to simplified generation strategy'
        },
        {
          type: 'adjust_parameter',
          target: 'max_tokens',
          value: -1000,
          description: 'Reduce max tokens to speed up generation'
        }
      ],
      conditions: [],
      priority: 9,
      enabled: true,
      learningRate: 0.15,
      successRate: 0.8,
      usageCount: 0
    });

    // Pattern for high error rates
    this.registerBehaviorPattern({
      id: 'stabilize-on-errors',
      name: 'Stabilize on High Error Rate',
      description: 'Switch to more stable approach when error rate is high',
      triggers: [
        {
          type: 'error_rate',
          condition: 'error_rate_high',
          threshold: 0.1
        }
      ],
      actions: [
        {
          type: 'change_strategy',
          target: 'generation_strategy',
          value: 'conservative',
          description: 'Switch to conservative generation strategy'
        },
        {
          type: 'adjust_parameter',
          target: 'temperature',
          value: -0.2,
          description: 'Reduce temperature for more predictable output'
        }
      ],
      conditions: [],
      priority: 10,
      enabled: true,
      learningRate: 0.2,
      successRate: 0.85,
      usageCount: 0
    });

    // Pattern for positive feedback reinforcement
    this.registerBehaviorPattern({
      id: 'reinforce-on-positive-feedback',
      name: 'Reinforce on Positive Feedback',
      description: 'Reinforce successful approaches when receiving positive feedback',
      triggers: [
        {
          type: 'user_feedback',
          condition: 'rating_high',
          threshold: 4
        }
      ],
      actions: [
        {
          type: 'adjust_parameter',
          target: 'confidence_boost',
          value: 0.05,
          description: 'Slightly increase confidence in current approach'
        }
      ],
      conditions: [],
      priority: 5,
      enabled: true,
      learningRate: 0.05,
      successRate: 0.9,
      usageCount: 0
    });
  }

  /**
   * Starts monitoring for adaptation opportunities
   */
  private startAdaptationMonitoring(): void {
    // In a real implementation, this would set up periodic monitoring
    console.log('Adaptive behavior monitoring started');
  }

  /**
   * Gets agent personality
   */
  getAgentPersonality(agentId: string): AgentPersonality | undefined {
    return this.agentPersonalities.get(agentId);
  }

  /**
   * Gets adaptation history
   */
  getAdaptationHistory(agentId?: string): AdaptationEvent[] {
    if (agentId) {
      return this.adaptationHistory.filter(event => event.agentId === agentId);
    }
    return [...this.adaptationHistory];
  }

  /**
   * Enables or disables adaptation
   */
  setAdaptationEnabled(_enabled: boolean): void {
    // Adaptation control functionality can be implemented as needed
  }
}

export default AdaptiveBehaviorSystem;