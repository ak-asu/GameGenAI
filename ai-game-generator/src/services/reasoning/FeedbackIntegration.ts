// Feedback Integration System for Continuous Learning and Improvement
// Requirement 11.5: Create feedback integration system for continuous learning and improvement

import { v4 as uuidv4 } from 'uuid';
import type { UserFeedback } from '../autonomous/DecisionLogger';

export interface FeedbackEvent {
  id: string;
  type: 'user_rating' | 'outcome_validation' | 'performance_metric' | 'error_report' | 'suggestion';
  source: 'user' | 'system' | 'agent' | 'external';
  decisionId: string;
  agentId: string;
  operation: string;
  feedback: any;
  timestamp: Date;
  context: Record<string, any>;
  processed: boolean;
  impact: FeedbackImpact;
}

export interface FeedbackImpact {
  confidenceAdjustment: number; // -1 to 1
  strategyEffectiveness: Record<string, number>; // Strategy ID -> effectiveness change
  learningSignal: 'positive' | 'negative' | 'neutral';
  actionRequired: boolean;
  priority: 'low' | 'medium' | 'high' | 'critical';
}

export interface LearningPattern {
  id: string;
  pattern: string;
  domain: string;
  operation: string;
  frequency: number;
  successRate: number;
  averageConfidence: number;
  feedbackSentiment: number; // -1 to 1
  lastSeen: Date;
  examples: string[];
  recommendations: string[];
}

export interface AdaptationRule {
  id: string;
  name: string;
  description: string;
  condition: (feedback: FeedbackEvent[], context: any) => boolean;
  action: (context: any) => Promise<AdaptationAction>;
  priority: number;
  enabled: boolean;
  successRate: number;
  lastTriggered?: Date;
}

export interface AdaptationAction {
  type: 'adjust_confidence' | 'update_strategy' | 'modify_prompt' | 'change_model' | 'escalate';
  parameters: Record<string, any>;
  reasoning: string;
  expectedImpact: number;
  rollbackPlan?: string;
}

export interface LearningMetrics {
  totalFeedbackEvents: number;
  positiveFeedbackRate: number;
  averageUserRating: number;
  improvementTrend: number; // -1 to 1, negative means declining
  adaptationSuccessRate: number;
  learningVelocity: number; // How quickly the system improves
  patternRecognitionAccuracy: number;
  feedbackProcessingLatency: number;
}

export interface ContinuousLearningConfig {
  feedbackProcessingInterval: number; // milliseconds
  minFeedbackForPattern: number;
  confidenceAdjustmentRate: number;
  adaptationThreshold: number;
  maxPatternsToTrack: number;
  feedbackRetentionDays: number;
}

export class FeedbackIntegrationSystem {
  private feedbackEvents: Map<string, FeedbackEvent> = new Map();
  private learningPatterns: Map<string, LearningPattern> = new Map();
  private adaptationRules: Map<string, AdaptationRule> = new Map();
  private config: ContinuousLearningConfig;
  private processingInterval?: NodeJS.Timeout;

  constructor(config: Partial<ContinuousLearningConfig> = {}) {
    this.config = {
      feedbackProcessingInterval: 30000, // 30 seconds
      minFeedbackForPattern: 5,
      confidenceAdjustmentRate: 0.1,
      adaptationThreshold: 0.7,
      maxPatternsToTrack: 1000,
      feedbackRetentionDays: 90,
      ...config
    };

    this.initializeDefaultAdaptationRules();
    this.startFeedbackProcessing();
  }

  /**
   * Process user feedback and integrate it into the learning system
   */
  async processFeedback(
    decisionId: string,
    agentId: string,
    operation: string,
    feedback: UserFeedback | any,
    context: Record<string, any> = {}
  ): Promise<FeedbackEvent> {
    const feedbackEvent: FeedbackEvent = {
      id: uuidv4(),
      type: this.determineFeedbackType(feedback),
      source: 'user',
      decisionId,
      agentId,
      operation,
      feedback,
      timestamp: new Date(),
      context,
      processed: false,
      impact: this.calculateFeedbackImpact(feedback, context)
    };

    this.feedbackEvents.set(feedbackEvent.id, feedbackEvent);
    
    // Process immediately if high priority
    if (feedbackEvent.impact.priority === 'critical' || feedbackEvent.impact.priority === 'high') {
      await this.processFeedbackEvent(feedbackEvent);
    }

    return feedbackEvent;
  } 
 /**
   * Process system-generated feedback (performance metrics, errors, etc.)
   */
  async processSystemFeedback(
    decisionId: string,
    agentId: string,
    operation: string,
    metrics: any,
    context: Record<string, any> = {}
  ): Promise<FeedbackEvent> {
    const feedbackEvent: FeedbackEvent = {
      id: uuidv4(),
      type: 'performance_metric',
      source: 'system',
      decisionId,
      agentId,
      operation,
      feedback: metrics,
      timestamp: new Date(),
      context,
      processed: false,
      impact: this.calculateSystemFeedbackImpact(metrics, context)
    };

    this.feedbackEvents.set(feedbackEvent.id, feedbackEvent);
    return feedbackEvent;
  }

  /**
   * Extract learning patterns from feedback data
   */
  async extractLearningPatterns(): Promise<LearningPattern[]> {
    const unprocessedFeedback = Array.from(this.feedbackEvents.values())
      .filter(event => !event.processed);

    // Group feedback by operation and agent
    const groupedFeedback = new Map<string, FeedbackEvent[]>();
    
    unprocessedFeedback.forEach(event => {
      const key = `${event.operation}-${event.agentId}`;
      if (!groupedFeedback.has(key)) {
        groupedFeedback.set(key, []);
      }
      groupedFeedback.get(key)!.push(event);
    });

    const newPatterns: LearningPattern[] = [];

    // Analyze each group for patterns
    for (const [key, events] of groupedFeedback) {
      if (events.length < this.config.minFeedbackForPattern) continue;

      const [operation, agentId] = key.split('-');
      const pattern = await this.analyzeEventPattern(events, operation, agentId);
      
      if (pattern) {
        const existingPattern = this.learningPatterns.get(pattern.id);
        if (existingPattern) {
          // Update existing pattern
          existingPattern.frequency += events.length;
          existingPattern.lastSeen = new Date();
          existingPattern.examples.push(...events.slice(0, 3).map(e => JSON.stringify(e.feedback)));
          
          // Recalculate metrics
          const allEvents = [...this.getEventsForPattern(existingPattern), ...events];
          existingPattern.successRate = this.calculateSuccessRate(allEvents);
          existingPattern.averageConfidence = this.calculateAverageConfidence(allEvents);
          existingPattern.feedbackSentiment = this.calculateFeedbackSentiment(allEvents);
        } else {
          newPatterns.push(pattern);
          this.learningPatterns.set(pattern.id, pattern);
        }
      }
    }

    // Mark events as processed
    unprocessedFeedback.forEach(event => {
      event.processed = true;
    });

    return newPatterns;
  }

  /**
   * Apply learned adaptations based on feedback patterns
   */
  async applyAdaptations(): Promise<AdaptationAction[]> {
    const appliedActions: AdaptationAction[] = [];
    const recentFeedback = this.getRecentFeedback(24 * 60 * 60 * 1000); // Last 24 hours

    for (const rule of this.adaptationRules.values()) {
      if (!rule.enabled) continue;

      try {
        if (rule.condition(recentFeedback, { patterns: this.learningPatterns })) {
          const action = await rule.action({ 
            feedback: recentFeedback, 
            patterns: this.learningPatterns,
            config: this.config
          });
          
          await this.executeAdaptationAction(action);
          appliedActions.push(action);
          
          rule.lastTriggered = new Date();
          console.log(`Applied adaptation rule: ${rule.name}`);
        }
      } catch (error) {
        console.error(`Failed to apply adaptation rule ${rule.name}:`, error);
      }
    }

    return appliedActions;
  }

  /**
   * Get learning metrics and system performance
   */
  getLearningMetrics(): LearningMetrics {
    const allFeedback = Array.from(this.feedbackEvents.values());
    const recentFeedback = this.getRecentFeedback(7 * 24 * 60 * 60 * 1000); // Last 7 days
    
    const totalFeedbackEvents = allFeedback.length;
    
    // Calculate positive feedback rate
    const userFeedback = allFeedback.filter(e => e.type === 'user_rating');
    const positiveFeedback = userFeedback.filter(e => 
      e.feedback.rating >= 4 || e.feedback.helpful === true
    );
    const positiveFeedbackRate = userFeedback.length > 0 
      ? positiveFeedback.length / userFeedback.length 
      : 0;

    // Calculate average user rating
    const ratingsSum = userFeedback.reduce((sum, e) => 
      sum + (e.feedback.rating || 0), 0
    );
    const averageUserRating = userFeedback.length > 0 
      ? ratingsSum / userFeedback.length 
      : 0;

    // Calculate improvement trend
    const oldFeedback = allFeedback.filter(e => 
      e.timestamp.getTime() < Date.now() - (14 * 24 * 60 * 60 * 1000)
    );
    const oldPositiveRate = this.calculatePositiveRate(oldFeedback);
    const recentPositiveRate = this.calculatePositiveRate(recentFeedback);
    const improvementTrend = recentPositiveRate - oldPositiveRate;

    // Calculate adaptation success rate
    const adaptationEvents = allFeedback.filter(e => 
      e.context.adaptationApplied === true
    );
    const successfulAdaptations = adaptationEvents.filter(e => 
      e.impact.learningSignal === 'positive'
    );
    const adaptationSuccessRate = adaptationEvents.length > 0 
      ? successfulAdaptations.length / adaptationEvents.length 
      : 0;

    // Calculate learning velocity (improvement rate over time)
    const learningVelocity = this.calculateLearningVelocity(allFeedback);

    // Calculate pattern recognition accuracy
    const patternRecognitionAccuracy = this.calculatePatternAccuracy();

    // Calculate feedback processing latency
    const processedFeedback = allFeedback.filter(e => e.processed);
    const avgProcessingTime = processedFeedback.length > 0
      ? processedFeedback.reduce((sum, e) => {
          const processingTime = e.context.processedAt 
            ? new Date(e.context.processedAt).getTime() - e.timestamp.getTime()
            : 0;
          return sum + processingTime;
        }, 0) / processedFeedback.length
      : 0;

    return {
      totalFeedbackEvents,
      positiveFeedbackRate,
      averageUserRating,
      improvementTrend,
      adaptationSuccessRate,
      learningVelocity,
      patternRecognitionAccuracy,
      feedbackProcessingLatency: avgProcessingTime
    };
  } 
 /**
   * Private helper methods
   */
  private determineFeedbackType(feedback: any): FeedbackEvent['type'] {
    if (feedback.rating !== undefined) return 'user_rating';
    if (feedback.success !== undefined) return 'outcome_validation';
    if (feedback.error !== undefined) return 'error_report';
    if (feedback.suggestion !== undefined) return 'suggestion';
    return 'performance_metric';
  }

  private calculateFeedbackImpact(feedback: any, _context: Record<string, any>): FeedbackImpact {
    let confidenceAdjustment = 0;
    let learningSignal: FeedbackImpact['learningSignal'] = 'neutral';
    let priority: FeedbackImpact['priority'] = 'medium';

    if (feedback.rating !== undefined) {
      // User rating feedback
      if (feedback.rating >= 4) {
        confidenceAdjustment = 0.1;
        learningSignal = 'positive';
        priority = 'low';
      } else if (feedback.rating <= 2) {
        confidenceAdjustment = -0.2;
        learningSignal = 'negative';
        priority = 'high';
      }
    }

    if (feedback.helpful === false) {
      confidenceAdjustment -= 0.15;
      learningSignal = 'negative';
      priority = 'medium';
    }

    if (feedback.error) {
      confidenceAdjustment = -0.3;
      learningSignal = 'negative';
      priority = 'critical';
    }

    return {
      confidenceAdjustment,
      strategyEffectiveness: {},
      learningSignal,
      actionRequired: Math.abs(confidenceAdjustment) > 0.1,
      priority
    };
  }

  private calculateSystemFeedbackImpact(metrics: any, _context: Record<string, any>): FeedbackImpact {
    let confidenceAdjustment = 0;
    let learningSignal: FeedbackImpact['learningSignal'] = 'neutral';
    let priority: FeedbackImpact['priority'] = 'low';

    if (metrics.successRate !== undefined) {
      if (metrics.successRate > 0.8) {
        confidenceAdjustment = 0.1;
        learningSignal = 'positive';
      } else if (metrics.successRate < 0.5) {
        confidenceAdjustment = -0.2;
        learningSignal = 'negative';
        priority = 'high';
      }
    }

    if (metrics.errorRate !== undefined && metrics.errorRate > 0.1) {
      confidenceAdjustment -= 0.15;
      learningSignal = 'negative';
      priority = 'medium';
    }

    return {
      confidenceAdjustment,
      strategyEffectiveness: {},
      learningSignal,
      actionRequired: Math.abs(confidenceAdjustment) > 0.1,
      priority
    };
  }

  private async analyzeEventPattern(
    events: FeedbackEvent[], 
    operation: string, 
    _agentId: string
  ): Promise<LearningPattern | null> {
    if (events.length === 0) return null;

    // Extract common patterns from feedback
    const feedbackTexts = events
      .map(e => e.feedback.comments || e.feedback.reasoning || JSON.stringify(e.feedback))
      .filter(text => typeof text === 'string');

    const commonWords = this.extractCommonWords(feedbackTexts);
    const pattern = commonWords.slice(0, 5).join(' ');

    if (!pattern) return null;

    const successRate = this.calculateSuccessRate(events);
    const averageConfidence = this.calculateAverageConfidence(events);
    const feedbackSentiment = this.calculateFeedbackSentiment(events);

    return {
      id: uuidv4(),
      pattern,
      domain: operation.split('-')[0] || 'general',
      operation,
      frequency: events.length,
      successRate,
      averageConfidence,
      feedbackSentiment,
      lastSeen: new Date(),
      examples: events.slice(0, 3).map(e => JSON.stringify(e.feedback)),
      recommendations: this.generateRecommendations(events, successRate, feedbackSentiment)
    };
  }

  private extractCommonWords(texts: string[]): string[] {
    const wordCounts = new Map<string, number>();
    
    texts.forEach(text => {
      const words = text.toLowerCase()
        .replace(/[^\w\s]/g, '')
        .split(/\s+/)
        .filter(word => word.length > 3);
      
      words.forEach(word => {
        wordCounts.set(word, (wordCounts.get(word) || 0) + 1);
      });
    });

    return Array.from(wordCounts.entries())
      .filter(([_word, count]) => count >= Math.max(2, texts.length * 0.3))
      .sort((a, b) => b[1] - a[1])
      .map(([word, _count]) => word);
  }

  private calculateSuccessRate(events: FeedbackEvent[]): number {
    const successfulEvents = events.filter(e => 
      e.impact.learningSignal === 'positive' ||
      (e.feedback.rating && e.feedback.rating >= 4) ||
      (e.feedback.success === true)
    );
    
    return events.length > 0 ? successfulEvents.length / events.length : 0;
  }

  private calculateAverageConfidence(events: FeedbackEvent[]): number {
    const confidenceValues = events
      .map(e => e.feedback.confidence || e.context.confidence)
      .filter(c => typeof c === 'number');
    
    return confidenceValues.length > 0 
      ? confidenceValues.reduce((sum, c) => sum + c, 0) / confidenceValues.length 
      : 0.5;
  }

  private calculateFeedbackSentiment(events: FeedbackEvent[]): number {
    let sentiment = 0;
    let count = 0;

    events.forEach(e => {
      if (e.feedback.rating !== undefined) {
        sentiment += (e.feedback.rating - 3) / 2; // Convert 1-5 to -1 to 1
        count++;
      }
      
      if (e.feedback.helpful !== undefined) {
        sentiment += e.feedback.helpful ? 0.5 : -0.5;
        count++;
      }
      
      if (e.impact.learningSignal === 'positive') {
        sentiment += 0.3;
        count++;
      } else if (e.impact.learningSignal === 'negative') {
        sentiment -= 0.3;
        count++;
      }
    });

    return count > 0 ? Math.max(-1, Math.min(1, sentiment / count)) : 0;
  }

  private generateRecommendations(
    events: FeedbackEvent[], 
    successRate: number, 
    sentiment: number
  ): string[] {
    const recommendations: string[] = [];

    if (successRate < 0.5) {
      recommendations.push('Consider revising approach - low success rate detected');
    }

    if (sentiment < -0.3) {
      recommendations.push('Address user concerns - negative feedback trend');
    }

    if (events.some(e => e.feedback.error)) {
      recommendations.push('Implement additional error handling');
    }

    const commonIssues = this.extractCommonWords(
      events.map(e => e.feedback.comments || '').filter(c => c)
    );
    
    if (commonIssues.length > 0) {
      recommendations.push(`Address common issues: ${commonIssues.slice(0, 3).join(', ')}`);
    }

    return recommendations;
  }

  private getEventsForPattern(pattern: LearningPattern): FeedbackEvent[] {
    return Array.from(this.feedbackEvents.values()).filter(e => 
      e.operation === pattern.operation && 
      e.agentId && 
      e.processed
    );
  }

  private getRecentFeedback(timeWindowMs: number): FeedbackEvent[] {
    const cutoff = new Date(Date.now() - timeWindowMs);
    return Array.from(this.feedbackEvents.values()).filter(e => 
      e.timestamp >= cutoff
    );
  }

  private calculatePositiveRate(events: FeedbackEvent[]): number {
    const positiveEvents = events.filter(e => e.impact.learningSignal === 'positive');
    return events.length > 0 ? positiveEvents.length / events.length : 0;
  }

  private calculateLearningVelocity(events: FeedbackEvent[]): number {
    if (events.length < 10) return 0;

    // Sort events by timestamp
    const sortedEvents = events.sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());
    
    // Calculate improvement over time
    const windowSize = Math.floor(events.length / 4);
    const earlyEvents = sortedEvents.slice(0, windowSize);
    const recentEvents = sortedEvents.slice(-windowSize);
    
    const earlyPositiveRate = this.calculatePositiveRate(earlyEvents);
    const recentPositiveRate = this.calculatePositiveRate(recentEvents);
    
    return recentPositiveRate - earlyPositiveRate;
  }

  private calculatePatternAccuracy(): number {
    // Simplified pattern accuracy calculation
    const patterns = Array.from(this.learningPatterns.values());
    if (patterns.length === 0) return 0;

    const accuratePatterns = patterns.filter(p => p.successRate > 0.7);
    return accuratePatterns.length / patterns.length;
  }

  private async processFeedbackEvent(event: FeedbackEvent): Promise<void> {
    try {
      // Apply immediate adjustments based on feedback
      if (event.impact.actionRequired) {
        await this.applyImmediateAdjustments(event);
      }
      
      event.processed = true;
      event.context.processedAt = new Date().toISOString();
      
      console.log(`Processed feedback event ${event.id} with impact: ${event.impact.learningSignal}`);
    } catch (error) {
      console.error(`Failed to process feedback event ${event.id}:`, error);
    }
  }

  private async applyImmediateAdjustments(event: FeedbackEvent): Promise<void> {
    // Implement immediate adjustments based on feedback
    if (event.impact.priority === 'critical') {
      console.log(`Critical feedback detected for ${event.operation} - applying immediate adjustments`);
      // In a real implementation, this would trigger immediate system adjustments
    }
  }

  private async executeAdaptationAction(action: AdaptationAction): Promise<void> {
    console.log(`Executing adaptation action: ${action.type} - ${action.reasoning}`);
    
    switch (action.type) {
      case 'adjust_confidence':
        // Adjust confidence thresholds
        break;
      case 'update_strategy':
        // Update decision strategies
        break;
      case 'modify_prompt':
        // Modify prompt templates
        break;
      case 'change_model':
        // Switch to different model
        break;
      case 'escalate':
        // Escalate to human oversight
        break;
    }
  }

  private initializeDefaultAdaptationRules(): void {
    // Low confidence pattern rule
    this.adaptationRules.set('low-confidence-pattern', {
      id: 'low-confidence-pattern',
      name: 'Low Confidence Pattern Detection',
      description: 'Detects patterns of consistently low confidence decisions',
      priority: 8,
      enabled: true,
      successRate: 0.8,
      condition: (feedback: FeedbackEvent[]) => {
        const lowConfidenceFeedback = feedback.filter(e => 
          e.feedback.confidence && e.feedback.confidence < 0.5
        );
        return lowConfidenceFeedback.length > feedback.length * 0.3;
      },
      action: async (_context: any) => ({
        type: 'adjust_confidence' as const,
        parameters: { adjustmentFactor: 0.1 },
        reasoning: 'Detected pattern of low confidence - adjusting confidence calibration',
        expectedImpact: 0.2
      })
    });

    // Negative feedback rule
    this.adaptationRules.set('negative-feedback-trend', {
      id: 'negative-feedback-trend',
      name: 'Negative Feedback Trend',
      description: 'Responds to trends of negative user feedback',
      priority: 9,
      enabled: true,
      successRate: 0.7,
      condition: (feedback: FeedbackEvent[]) => {
        const negativeFeedback = feedback.filter(e => 
          e.impact.learningSignal === 'negative'
        );
        return negativeFeedback.length > feedback.length * 0.4;
      },
      action: async (_context: any) => ({
        type: 'update_strategy' as const,
        parameters: { strategy: 'conservative' },
        reasoning: 'High negative feedback detected - switching to more conservative approach',
        expectedImpact: 0.3
      })
    });

    // Error pattern rule
    this.adaptationRules.set('error-pattern-detection', {
      id: 'error-pattern-detection',
      name: 'Error Pattern Detection',
      description: 'Detects recurring error patterns',
      priority: 10,
      enabled: true,
      successRate: 0.9,
      condition: (feedback: FeedbackEvent[]) => {
        const errorFeedback = feedback.filter(e => 
          e.type === 'error_report' || e.feedback.error
        );
        return errorFeedback.length > 2;
      },
      action: async (_context: any) => ({
        type: 'escalate' as const,
        parameters: { reason: 'recurring_errors' },
        reasoning: 'Recurring error pattern detected - escalating for review',
        expectedImpact: 0.5
      })
    });
  }

  private startFeedbackProcessing(): void {
    this.processingInterval = setInterval(async () => {
      try {
        await this.extractLearningPatterns();
        await this.applyAdaptations();
        this.cleanupOldFeedback();
      } catch (error) {
        console.error('Error in feedback processing cycle:', error);
      }
    }, this.config.feedbackProcessingInterval);
  }

  private cleanupOldFeedback(): void {
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - this.config.feedbackRetentionDays);
    
    let removedCount = 0;
    for (const [id, event] of this.feedbackEvents) {
      if (event.timestamp < cutoffDate) {
        this.feedbackEvents.delete(id);
        removedCount++;
      }
    }
    
    if (removedCount > 0) {
      console.log(`Cleaned up ${removedCount} old feedback events`);
    }
  }

  /**
   * Public methods for external integration
   */
  
  /**
   * Get all learning patterns
   */
  getLearningPatterns(): LearningPattern[] {
    return Array.from(this.learningPatterns.values());
  }

  /**
   * Get feedback events for a specific decision
   */
  getFeedbackForDecision(decisionId: string): FeedbackEvent[] {
    return Array.from(this.feedbackEvents.values()).filter(e => 
      e.decisionId === decisionId
    );
  }

  /**
   * Register a custom adaptation rule
   */
  registerAdaptationRule(rule: AdaptationRule): void {
    this.adaptationRules.set(rule.id, rule);
  }

  /**
   * Enable or disable an adaptation rule
   */
  setAdaptationRuleEnabled(ruleId: string, enabled: boolean): void {
    const rule = this.adaptationRules.get(ruleId);
    if (rule) {
      rule.enabled = enabled;
    }
  }

  /**
   * Get system configuration
   */
  getConfig(): ContinuousLearningConfig {
    return { ...this.config };
  }

  /**
   * Update system configuration
   */
  updateConfig(newConfig: Partial<ContinuousLearningConfig>): void {
    this.config = { ...this.config, ...newConfig };
    
    // Restart processing with new interval if changed
    if (newConfig.feedbackProcessingInterval && this.processingInterval) {
      clearInterval(this.processingInterval);
      this.startFeedbackProcessing();
    }
  }

  /**
   * Cleanup and shutdown
   */
  destroy(): void {
    if (this.processingInterval) {
      clearInterval(this.processingInterval);
      this.processingInterval = undefined;
    }
    
    console.log('Feedback Integration System destroyed');
  }
}

export default FeedbackIntegrationSystem;