// Confidence Scoring for Uncertain Decisions with Fallback Strategies
// Requirement 11.4: Implement confidence scoring for uncertain decisions with fallback strategies

// import { v4 as uuidv4 } from 'uuid';
import type { Decision } from '../autonomous/DecisionLogger';
import type { ChainOfThoughtResult } from './ChainOfThoughtPrompts';

export interface ConfidenceMetrics {
  baseConfidence: number; // Initial confidence from the model/agent
  evidenceStrength: number; // Strength of supporting evidence
  consensusLevel: number; // Agreement with other agents/sources
  historicalAccuracy: number; // Historical accuracy for similar decisions
  uncertaintyFactors: UncertaintyFactor[];
  adjustedConfidence: number; // Final confidence after adjustments
  confidenceInterval: { lower: number; upper: number };
}

export interface UncertaintyFactor {
  factor: string;
  impact: number; // -1 to 1, negative reduces confidence
  description: string;
  severity: 'low' | 'medium' | 'high';
}

export interface FallbackStrategy {
  id: string;
  name: string;
  description: string;
  triggerThreshold: number; // Confidence threshold below which this strategy activates
  priority: number; // Higher priority strategies are tried first
  estimatedSuccessRate: number;
  estimatedTime: number; // Time to execute in milliseconds
  resourceCost: number; // Relative cost (1-10)
  executor: (context: FallbackContext) => Promise<FallbackResult>;
}

export interface FallbackContext {
  originalDecision: Decision;
  confidenceMetrics: ConfidenceMetrics;
  availableData: Record<string, any>;
  constraints: string[];
  urgency: 'low' | 'medium' | 'high' | 'critical';
  fallbackHistory: FallbackResult[];
}

export interface FallbackResult {
  strategyId: string;
  success: boolean;
  result: any;
  confidence: number;
  executionTime: number;
  reasoning: string;
  chainOfThought?: ChainOfThoughtResult;
  nextRecommendation?: string;
}

export interface ConfidenceCalibration {
  domain: string;
  operation: string;
  historicalDecisions: Decision[];
  calibrationCurve: { predictedConfidence: number; actualAccuracy: number }[];
  overconfidenceBias: number;
  underconfidenceBias: number;
}

export class ConfidenceScorer {
  private fallbackStrategies: Map<string, FallbackStrategy> = new Map();
  private calibrationData: Map<string, ConfidenceCalibration> = new Map();
  private uncertaintyFactorWeights: Map<string, number> = new Map();

  constructor() {
    this.initializeDefaultStrategies();
    this.initializeUncertaintyFactors();
  }

  /**
   * Calculate comprehensive confidence metrics for a decision
   */
  calculateConfidenceMetrics(
    decision: Decision,
    supportingEvidence: any[] = [],
    consensusData: { agreements: number; disagreements: number } = { agreements: 0, disagreements: 0 },
    historicalContext: Decision[] = []
  ): ConfidenceMetrics {
    const baseConfidence = decision.confidence;
    
    // Calculate evidence strength
    const evidenceStrength = this.calculateEvidenceStrength(supportingEvidence);
    
    // Calculate consensus level
    const totalOpinions = consensusData.agreements + consensusData.disagreements;
    const consensusLevel = totalOpinions > 0 
      ? consensusData.agreements / totalOpinions 
      : 0.5; // Neutral if no consensus data
    
    // Calculate historical accuracy
    const historicalAccuracy = this.calculateHistoricalAccuracy(decision, historicalContext);
    
    // Identify uncertainty factors
    const uncertaintyFactors = this.identifyUncertaintyFactors(decision, supportingEvidence, consensusData);
    
    // Calculate adjusted confidence
    const adjustedConfidence = this.adjustConfidence(
      baseConfidence,
      evidenceStrength,
      consensusLevel,
      historicalAccuracy,
      uncertaintyFactors
    );
    
    // Calculate confidence interval
    const confidenceInterval = this.calculateConfidenceInterval(adjustedConfidence, uncertaintyFactors);
    
    return {
      baseConfidence,
      evidenceStrength,
      consensusLevel,
      historicalAccuracy,
      uncertaintyFactors,
      adjustedConfidence,
      confidenceInterval
    };
  }

  /**
   * Execute fallback strategies when confidence is too low
   */
  async executeFallbackStrategies(
    decision: Decision,
    confidenceMetrics: ConfidenceMetrics,
    context: Partial<FallbackContext> = {}
  ): Promise<FallbackResult[]> {
    const fallbackContext: FallbackContext = {
      originalDecision: decision,
      confidenceMetrics,
      availableData: context.availableData || {},
      constraints: context.constraints || [],
      urgency: context.urgency || 'medium',
      fallbackHistory: context.fallbackHistory || []
    };

    // Get applicable fallback strategies
    const applicableStrategies = Array.from(this.fallbackStrategies.values())
      .filter(strategy => confidenceMetrics.adjustedConfidence < strategy.triggerThreshold)
      .sort((a, b) => b.priority - a.priority);

    if (applicableStrategies.length === 0) {
      return [];
    }

    const results: FallbackResult[] = [];
    
    // Execute strategies in priority order until we get a satisfactory result
    for (const strategy of applicableStrategies) {
      try {
        const startTime = Date.now();
        const result = await strategy.executor(fallbackContext);
        result.executionTime = Date.now() - startTime;
        
        results.push(result);
        
        // If this strategy succeeded and improved confidence significantly, stop
        if (result.success && result.confidence > confidenceMetrics.adjustedConfidence + 0.2) {
          break;
        }
        
        // If we're in critical urgency mode, only try the first strategy
        if (fallbackContext.urgency === 'critical') {
          break;
        }
        
      } catch (error) {
        console.error(`Fallback strategy ${strategy.name} failed:`, error);
        results.push({
          strategyId: strategy.id,
          success: false,
          result: null,
          confidence: 0,
          executionTime: 0,
          reasoning: `Strategy failed: ${error instanceof Error ? error.message : String(error)}`,
          nextRecommendation: 'Try alternative strategy'
        });
      }
    }

    return results;
  }

  /**
   * Calculate evidence strength based on supporting data
   */
  private calculateEvidenceStrength(evidence: any[]): number {
    if (evidence.length === 0) return 0.3; // Low confidence without evidence
    
    let strength = 0;
    let totalWeight = 0;
    
    evidence.forEach(item => {
      let itemStrength = 0.5; // Base strength
      let weight = 1;
      
      // Assess evidence quality
      if (typeof item === 'object' && item !== null) {
        // Quantitative evidence is stronger
        if (typeof item.value === 'number') {
          itemStrength += 0.2;
          weight += 1;
        }
        
        // Recent evidence is stronger
        if (item.timestamp) {
          const age = Date.now() - new Date(item.timestamp).getTime();
          const daysSinceEvidence = age / (1000 * 60 * 60 * 24);
          if (daysSinceEvidence < 1) itemStrength += 0.2;
          else if (daysSinceEvidence < 7) itemStrength += 0.1;
          else if (daysSinceEvidence > 30) itemStrength -= 0.1;
        }
        
        // Source credibility
        if (item.source && item.source.credibility) {
          itemStrength += item.source.credibility * 0.3;
          weight += item.source.credibility;
        }
        
        // Confidence in the evidence itself
        if (item.confidence) {
          itemStrength *= item.confidence;
        }
      }
      
      strength += itemStrength * weight;
      totalWeight += weight;
    });
    
    const averageStrength = totalWeight > 0 ? strength / totalWeight : 0.3;
    
    // Diminishing returns for too much evidence
    const evidenceCountFactor = Math.min(1.0, evidence.length / 5);
    
    return Math.min(1.0, averageStrength * evidenceCountFactor);
  }

  /**
   * Calculate historical accuracy for similar decisions
   */
  private calculateHistoricalAccuracy(decision: Decision, historicalContext: Decision[]): number {
    if (historicalContext.length === 0) return 0.5; // Neutral if no history
    
    // Find similar decisions
    const similarDecisions = historicalContext.filter(d => 
      d.operation === decision.operation && 
      d.agentId === decision.agentId &&
      d.outcome !== undefined
    );
    
    if (similarDecisions.length === 0) {
      // Look for decisions from the same agent
      const agentDecisions = historicalContext.filter(d => 
        d.agentId === decision.agentId && d.outcome !== undefined
      );
      
      if (agentDecisions.length === 0) return 0.5;
      
      const successRate = agentDecisions.filter(d => d.outcome!.success).length / agentDecisions.length;
      return successRate;
    }
    
    // Calculate accuracy for similar decisions
    const successRate = similarDecisions.filter(d => d.outcome!.success).length / similarDecisions.length;
    
    // Weight by confidence similarity
    let weightedAccuracy = 0;
    let totalWeight = 0;
    
    similarDecisions.forEach(d => {
      const confidenceSimilarity = 1 - Math.abs(d.confidence - decision.confidence);
      const weight = Math.max(0.1, confidenceSimilarity);
      
      weightedAccuracy += (d.outcome!.success ? 1 : 0) * weight;
      totalWeight += weight;
    });
    
    return totalWeight > 0 ? weightedAccuracy / totalWeight : successRate;
  }

  /**
   * Identify factors that contribute to uncertainty
   */
  private identifyUncertaintyFactors(
    decision: Decision,
    evidence: any[],
    consensusData: { agreements: number; disagreements: number }
  ): UncertaintyFactor[] {
    const factors: UncertaintyFactor[] = [];
    
    // Low evidence factor
    if (evidence.length < 2) {
      factors.push({
        factor: 'insufficient_evidence',
        impact: -0.2,
        description: 'Limited supporting evidence available',
        severity: 'medium'
      });
    }
    
    // Disagreement factor
    const totalOpinions = consensusData.agreements + consensusData.disagreements;
    if (totalOpinions > 0 && consensusData.disagreements / totalOpinions > 0.3) {
      factors.push({
        factor: 'high_disagreement',
        impact: -0.3,
        description: 'Significant disagreement among sources',
        severity: 'high'
      });
    }
    
    // Complexity factor
    if (decision.reasoning.length > 500 || decision.input?.complexity === 'high') {
      factors.push({
        factor: 'high_complexity',
        impact: -0.15,
        description: 'High complexity increases uncertainty',
        severity: 'medium'
      });
    }
    
    // Time pressure factor
    if (decision.duration < 1000) { // Less than 1 second
      factors.push({
        factor: 'time_pressure',
        impact: -0.1,
        description: 'Limited time for thorough analysis',
        severity: 'low'
      });
    }
    
    // Novel situation factor
    if (decision.context?.novelty === 'high' || decision.reasoning.includes('unprecedented')) {
      factors.push({
        factor: 'novel_situation',
        impact: -0.25,
        description: 'Limited precedent for this type of decision',
        severity: 'high'
      });
    }
    
    // Data quality factor
    const lowQualityEvidence = evidence.filter(e => 
      e.quality === 'low' || e.confidence < 0.5
    ).length;
    
    if (lowQualityEvidence > evidence.length * 0.5) {
      factors.push({
        factor: 'poor_data_quality',
        impact: -0.2,
        description: 'Significant portion of evidence is low quality',
        severity: 'medium'
      });
    }
    
    return factors;
  }

  /**
   * Adjust confidence based on various factors
   */
  private adjustConfidence(
    baseConfidence: number,
    evidenceStrength: number,
    consensusLevel: number,
    historicalAccuracy: number,
    uncertaintyFactors: UncertaintyFactor[]
  ): number {
    // Weighted combination of factors
    const evidenceWeight = 0.3;
    const consensusWeight = 0.2;
    const historicalWeight = 0.3;
    const baseWeight = 0.2;
    
    let adjustedConfidence = 
      (baseConfidence * baseWeight) +
      (evidenceStrength * evidenceWeight) +
      (consensusLevel * consensusWeight) +
      (historicalAccuracy * historicalWeight);
    
    // Apply uncertainty factor adjustments
    uncertaintyFactors.forEach(factor => {
      const weight = this.uncertaintyFactorWeights.get(factor.factor) || 1.0;
      adjustedConfidence += factor.impact * weight;
    });
    
    // Ensure confidence stays within bounds
    return Math.max(0.01, Math.min(0.99, adjustedConfidence));
  }

  /**
   * Calculate confidence interval
   */
  private calculateConfidenceInterval(
    confidence: number,
    uncertaintyFactors: UncertaintyFactor[]
  ): { lower: number; upper: number } {
    // Base interval width
    let intervalWidth = 0.1;
    
    // Increase interval width based on uncertainty factors
    uncertaintyFactors.forEach(factor => {
      if (factor.severity === 'high') intervalWidth += 0.1;
      else if (factor.severity === 'medium') intervalWidth += 0.05;
      else intervalWidth += 0.02;
    });
    
    // Asymmetric intervals - more uncertainty on the lower side for high confidence
    const lowerAdjustment = confidence > 0.7 ? intervalWidth * 0.7 : intervalWidth * 0.5;
    const upperAdjustment = confidence > 0.7 ? intervalWidth * 0.3 : intervalWidth * 0.5;
    
    return {
      lower: Math.max(0.01, confidence - lowerAdjustment),
      upper: Math.min(0.99, confidence + upperAdjustment)
    };
  }

  /**
   * Initialize default fallback strategies
   */
  private initializeDefaultStrategies(): void {
    // Retry with more context strategy
    this.fallbackStrategies.set('retry-with-context', {
      id: 'retry-with-context',
      name: 'Retry with Additional Context',
      description: 'Retry the decision with more context and information',
      triggerThreshold: 0.6,
      priority: 8,
      estimatedSuccessRate: 0.7,
      estimatedTime: 2000,
      resourceCost: 3,
      executor: async (context: FallbackContext) => {
        // Simulate gathering additional context
        const additionalContext = {
          ...context.availableData,
          retryAttempt: true,
          previousConfidence: context.confidenceMetrics.adjustedConfidence,
          uncertaintyFactors: context.confidenceMetrics.uncertaintyFactors.map(f => f.factor)
        };
        
        return {
          strategyId: 'retry-with-context',
          success: true,
          result: {
            ...context.originalDecision.output,
            enhancedWithContext: true,
            additionalContext
          },
          confidence: Math.min(0.9, context.confidenceMetrics.adjustedConfidence + 0.15),
          executionTime: 0,
          reasoning: 'Retried decision with additional context and uncertainty factor analysis',
          nextRecommendation: 'Monitor outcome and update confidence calibration'
        };
      }
    });

    // Consensus seeking strategy
    this.fallbackStrategies.set('seek-consensus', {
      id: 'seek-consensus',
      name: 'Seek Additional Consensus',
      description: 'Consult additional agents or sources for consensus',
      triggerThreshold: 0.5,
      priority: 7,
      estimatedSuccessRate: 0.8,
      estimatedTime: 3000,
      resourceCost: 5,
      executor: async (context: FallbackContext) => {
        // Simulate consulting additional sources
        const consensusResults = {
          additionalAgreements: Math.floor(Math.random() * 3) + 1,
          additionalDisagreements: Math.floor(Math.random() * 2),
          expertOpinions: ['Approach seems sound', 'Consider alternative X', 'Good reasoning']
        };
        
        const totalAgreements = consensusResults.additionalAgreements;
        const totalOpinions = consensusResults.additionalAgreements + consensusResults.additionalDisagreements;
        const consensusStrength = totalOpinions > 0 ? totalAgreements / totalOpinions : 0.5;
        
        return {
          strategyId: 'seek-consensus',
          success: consensusStrength > 0.6,
          result: {
            ...context.originalDecision.output,
            consensusData: consensusResults,
            consensusStrength
          },
          confidence: Math.min(0.9, context.confidenceMetrics.adjustedConfidence + (consensusStrength * 0.3)),
          executionTime: 0,
          reasoning: `Sought additional consensus: ${consensusStrength.toFixed(2)} agreement rate`,
          nextRecommendation: consensusStrength > 0.7 ? 'Proceed with decision' : 'Consider alternative approaches'
        };
      }
    });

    // Simplified approach strategy
    this.fallbackStrategies.set('simplify-approach', {
      id: 'simplify-approach',
      name: 'Simplify Approach',
      description: 'Reduce complexity by simplifying the approach',
      triggerThreshold: 0.4,
      priority: 6,
      estimatedSuccessRate: 0.9,
      estimatedTime: 1500,
      resourceCost: 2,
      executor: async (context: FallbackContext) => {
        // Simulate simplifying the approach
        const simplifiedResult = {
          ...context.originalDecision.output,
          simplified: true,
          complexityReduction: 0.3,
          removedFeatures: ['advanced-feature-1', 'complex-logic-2']
        };
        
        return {
          strategyId: 'simplify-approach',
          success: true,
          result: simplifiedResult,
          confidence: Math.min(0.85, context.confidenceMetrics.adjustedConfidence + 0.25),
          executionTime: 0,
          reasoning: 'Simplified approach to reduce uncertainty and increase reliability',
          nextRecommendation: 'Monitor for any functionality gaps due to simplification'
        };
      }
    });

    // Template-based fallback strategy
    this.fallbackStrategies.set('use-template', {
      id: 'use-template',
      name: 'Use Proven Template',
      description: 'Fall back to a proven template or pattern',
      triggerThreshold: 0.3,
      priority: 9,
      estimatedSuccessRate: 0.95,
      estimatedTime: 500,
      resourceCost: 1,
      executor: async (context: FallbackContext) => {
        // Simulate using a proven template
        const templateResult = {
          template: 'proven-pattern-v1',
          customizations: context.originalDecision.input,
          reliability: 'high',
          tradeoffs: ['Less innovative', 'More predictable']
        };
        
        return {
          strategyId: 'use-template',
          success: true,
          result: templateResult,
          confidence: 0.85,
          executionTime: 0,
          reasoning: 'Used proven template to ensure reliable outcome',
          nextRecommendation: 'Consider gradual customization in future iterations'
        };
      }
    });

    // Human escalation strategy
    this.fallbackStrategies.set('human-escalation', {
      id: 'human-escalation',
      name: 'Escalate to Human',
      description: 'Escalate decision to human oversight',
      triggerThreshold: 0.2,
      priority: 10,
      estimatedSuccessRate: 0.98,
      estimatedTime: 30000, // 30 seconds for human response
      resourceCost: 8,
      executor: async (context: FallbackContext) => {
        // Simulate human escalation
        return {
          strategyId: 'human-escalation',
          success: true,
          result: {
            escalated: true,
            humanReview: 'pending',
            originalDecision: context.originalDecision,
            confidenceIssues: context.confidenceMetrics.uncertaintyFactors
          },
          confidence: 0.95, // High confidence in human oversight
          executionTime: 0,
          reasoning: 'Escalated to human due to low confidence and high uncertainty',
          nextRecommendation: 'Await human review and guidance'
        };
      }
    });

    // Conservative approach strategy
    this.fallbackStrategies.set('conservative-approach', {
      id: 'conservative-approach',
      name: 'Conservative Approach',
      description: 'Take the most conservative, low-risk approach',
      triggerThreshold: 0.4,
      priority: 5,
      estimatedSuccessRate: 0.85,
      estimatedTime: 1000,
      resourceCost: 2,
      executor: async (_context: FallbackContext) => {
        // Simulate conservative approach
        const conservativeResult = {
          approach: 'conservative',
          riskLevel: 'low',
          expectedOutcome: 'safe-but-limited',
          safeguards: ['input-validation', 'error-handling', 'rollback-plan']
        };
        
        return {
          strategyId: 'conservative-approach',
          success: true,
          result: conservativeResult,
          confidence: 0.75,
          executionTime: 0,
          reasoning: 'Adopted conservative approach to minimize risk',
          nextRecommendation: 'Monitor for opportunities to optimize once stability is confirmed'
        };
      }
    });
  }

  /**
   * Initialize uncertainty factor weights
   */
  private initializeUncertaintyFactors(): void {
    this.uncertaintyFactorWeights.set('insufficient_evidence', 1.0);
    this.uncertaintyFactorWeights.set('high_disagreement', 1.2);
    this.uncertaintyFactorWeights.set('high_complexity', 0.8);
    this.uncertaintyFactorWeights.set('time_pressure', 0.6);
    this.uncertaintyFactorWeights.set('novel_situation', 1.1);
    this.uncertaintyFactorWeights.set('poor_data_quality', 1.0);
  }

  /**
   * Register a custom fallback strategy
   */
  registerFallbackStrategy(strategy: FallbackStrategy): void {
    this.fallbackStrategies.set(strategy.id, strategy);
  }

  /**
   * Get confidence assessment for a decision
   */
  assessConfidence(
    decision: Decision,
    context: {
      evidence?: any[];
      consensus?: { agreements: number; disagreements: number };
      history?: Decision[];
    } = {}
  ): {
    metrics: ConfidenceMetrics;
    recommendation: 'proceed' | 'caution' | 'fallback' | 'escalate';
    suggestedStrategies: string[];
  } {
    const metrics = this.calculateConfidenceMetrics(
      decision,
      context.evidence,
      context.consensus,
      context.history
    );

    let recommendation: 'proceed' | 'caution' | 'fallback' | 'escalate';
    const suggestedStrategies: string[] = [];

    if (metrics.adjustedConfidence >= 0.8) {
      recommendation = 'proceed';
    } else if (metrics.adjustedConfidence >= 0.6) {
      recommendation = 'caution';
      suggestedStrategies.push('retry-with-context');
    } else if (metrics.adjustedConfidence >= 0.3) {
      recommendation = 'fallback';
      suggestedStrategies.push('seek-consensus', 'simplify-approach');
    } else {
      recommendation = 'escalate';
      suggestedStrategies.push('use-template', 'human-escalation');
    }

    return {
      metrics,
      recommendation,
      suggestedStrategies
    };
  }

  /**
   * Update confidence calibration based on outcomes
   */
  updateCalibration(
    domain: string,
    operation: string,
    predictedConfidence: number,
    actualSuccess: boolean
  ): void {
    const key = `${domain}-${operation}`;
    let calibration = this.calibrationData.get(key);
    
    if (!calibration) {
      calibration = {
        domain,
        operation,
        historicalDecisions: [],
        calibrationCurve: [],
        overconfidenceBias: 0,
        underconfidenceBias: 0
      };
      this.calibrationData.set(key, calibration);
    }
    
    // Add to calibration curve
    calibration.calibrationCurve.push({
      predictedConfidence,
      actualAccuracy: actualSuccess ? 1 : 0
    });
    
    // Keep only recent calibration data
    if (calibration.calibrationCurve.length > 100) {
      calibration.calibrationCurve = calibration.calibrationCurve.slice(-100);
    }
    
    // Calculate bias
    const avgPredicted = calibration.calibrationCurve.reduce((sum, point) => sum + point.predictedConfidence, 0) / calibration.calibrationCurve.length;
    const avgActual = calibration.calibrationCurve.reduce((sum, point) => sum + point.actualAccuracy, 0) / calibration.calibrationCurve.length;
    
    if (avgPredicted > avgActual) {
      calibration.overconfidenceBias = avgPredicted - avgActual;
      calibration.underconfidenceBias = 0;
    } else {
      calibration.underconfidenceBias = avgActual - avgPredicted;
      calibration.overconfidenceBias = 0;
    }
  }

  /**
   * Get available fallback strategies
   */
  getAvailableStrategies(): FallbackStrategy[] {
    return Array.from(this.fallbackStrategies.values())
      .sort((a, b) => b.priority - a.priority);
  }

  /**
   * Get confidence calibration data
   */
  getCalibrationData(domain?: string): ConfidenceCalibration[] {
    const calibrations = Array.from(this.calibrationData.values());
    return domain ? calibrations.filter(c => c.domain === domain) : calibrations;
  }
}

export default ConfidenceScorer;