import { v4 as uuidv4 } from 'uuid';
import type { ReasoningChain } from './ReasoningChain';

export interface Decision {
  id: string;
  agentId: string;
  operation: string;
  input: any;
  output: any;
  reasoning: string;
  confidence: number;
  timestamp: Date;
  duration: number;
  context: Record<string, any>;
  reasoningChainId?: string;
  alternatives?: Alternative[];
  outcome?: DecisionOutcome;
}

export interface Alternative {
  option: any;
  score: number;
  reasoning: string;
  rejected: boolean;
}

export interface DecisionOutcome {
  success: boolean;
  actualResult: any;
  userFeedback?: UserFeedback;
  performanceMetrics?: PerformanceMetrics;
  timestamp: Date;
}

export interface UserFeedback {
  rating: number; // 1-5 scale
  comments?: string;
  helpful: boolean;
  timestamp: Date;
}

export interface PerformanceMetrics {
  executionTime: number;
  memoryUsage: number;
  errorCount: number;
  successRate: number;
}

export interface DecisionQuery {
  agentId?: string;
  operation?: string;
  dateRange?: { start: Date; end: Date };
  confidenceRange?: { min: number; max: number };
  outcome?: boolean;
  limit?: number;
}

export interface DecisionAnalytics {
  totalDecisions: number;
  averageConfidence: number;
  successRate: number;
  averageDuration: number;
  decisionsByAgent: Record<string, number>;
  decisionsByOperation: Record<string, number>;
  confidenceDistribution: { range: string; count: number }[];
  outcomeAnalysis: {
    successful: number;
    failed: number;
    pending: number;
  };
}

export class DecisionLogger {
  private decisions: Map<string, Decision> = new Map();
  private maxDecisions: number = 10000; // Prevent memory overflow
  private persistenceEnabled: boolean = true;

  constructor(maxDecisions: number = 10000, persistenceEnabled: boolean = true) {
    this.maxDecisions = maxDecisions;
    this.persistenceEnabled = persistenceEnabled;
  }

  /**
   * Logs a decision made by an agent
   */
  logDecision(
    agentId: string,
    operation: string,
    input: any,
    output: any,
    reasoning: string,
    confidence: number,
    duration: number,
    context: Record<string, any> = {},
    reasoningChainId?: string,
    alternatives?: Alternative[]
  ): Decision {
    const decision: Decision = {
      id: uuidv4(),
      agentId,
      operation,
      input,
      output,
      reasoning,
      confidence,
      timestamp: new Date(),
      duration,
      context,
      reasoningChainId,
      alternatives
    };

    this.decisions.set(decision.id, decision);

    // Cleanup old decisions if we exceed the limit
    if (this.decisions.size > this.maxDecisions) {
      this.cleanupOldDecisions();
    }

    // Persist if enabled
    if (this.persistenceEnabled) {
      this.persistDecision(decision);
    }

    return decision;
  }

  /**
   * Logs a decision from a reasoning chain
   */
  logDecisionFromChain(chain: ReasoningChain): Decision {
    const reasoning = chain.steps
      .map(step => `${step.description}: ${step.reasoning}`)
      .join(' → ');

    const alternatives = chain.steps
      .filter(step => step.input?.options)
      .flatMap(step => 
        step.input.options.map((option: any, index: number) => ({
          option,
          score: index === 0 ? step.confidence : step.confidence * 0.8,
          reasoning: `Alternative ${index + 1}`,
          rejected: index !== 0
        }))
      );

    return this.logDecision(
      chain.agentId,
      chain.operation,
      chain.context,
      chain.finalDecision,
      reasoning,
      chain.totalConfidence,
      chain.endTime ? chain.endTime.getTime() - chain.startTime.getTime() : 0,
      chain.context,
      chain.id,
      alternatives
    );
  }

  /**
   * Updates a decision with outcome information
   */
  updateDecisionOutcome(
    decisionId: string,
    success: boolean,
    actualResult: any,
    userFeedback?: UserFeedback,
    performanceMetrics?: PerformanceMetrics
  ): void {
    const decision = this.decisions.get(decisionId);
    if (!decision) {
      throw new Error(`Decision ${decisionId} not found`);
    }

    decision.outcome = {
      success,
      actualResult,
      userFeedback,
      performanceMetrics,
      timestamp: new Date()
    };

    if (this.persistenceEnabled) {
      this.persistDecision(decision);
    }
  }

  /**
   * Queries decisions based on criteria
   */
  queryDecisions(query: DecisionQuery): Decision[] {
    let results = Array.from(this.decisions.values());

    if (query.agentId) {
      results = results.filter(d => d.agentId === query.agentId);
    }

    if (query.operation) {
      results = results.filter(d => d.operation === query.operation);
    }

    if (query.dateRange) {
      results = results.filter(d => 
        d.timestamp >= query.dateRange!.start && 
        d.timestamp <= query.dateRange!.end
      );
    }

    if (query.confidenceRange) {
      results = results.filter(d => 
        d.confidence >= query.confidenceRange!.min && 
        d.confidence <= query.confidenceRange!.max
      );
    }

    if (query.outcome !== undefined) {
      results = results.filter(d => d.outcome?.success === query.outcome);
    }

    // Sort by timestamp (newest first)
    results.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());

    if (query.limit) {
      results = results.slice(0, query.limit);
    }

    return results;
  }

  /**
   * Gets analytics for decisions
   */
  getAnalytics(query: DecisionQuery = {}): DecisionAnalytics {
    const decisions = this.queryDecisions(query);

    const totalDecisions = decisions.length;
    const averageConfidence = decisions.reduce((sum, d) => sum + d.confidence, 0) / totalDecisions || 0;
    const averageDuration = decisions.reduce((sum, d) => sum + d.duration, 0) / totalDecisions || 0;

    const decisionsWithOutcome = decisions.filter(d => d.outcome);
    const successRate = decisionsWithOutcome.length > 0 
      ? decisionsWithOutcome.filter(d => d.outcome!.success).length / decisionsWithOutcome.length 
      : 0;

    const decisionsByAgent: Record<string, number> = {};
    const decisionsByOperation: Record<string, number> = {};

    decisions.forEach(decision => {
      decisionsByAgent[decision.agentId] = (decisionsByAgent[decision.agentId] || 0) + 1;
      decisionsByOperation[decision.operation] = (decisionsByOperation[decision.operation] || 0) + 1;
    });

    // Confidence distribution
    const confidenceRanges = [
      { range: '0-20%', min: 0, max: 0.2 },
      { range: '20-40%', min: 0.2, max: 0.4 },
      { range: '40-60%', min: 0.4, max: 0.6 },
      { range: '60-80%', min: 0.6, max: 0.8 },
      { range: '80-100%', min: 0.8, max: 1.0 }
    ];

    const confidenceDistribution = confidenceRanges.map(range => ({
      range: range.range,
      count: decisions.filter(d => d.confidence >= range.min && d.confidence < range.max).length
    }));

    const outcomeAnalysis = {
      successful: decisionsWithOutcome.filter(d => d.outcome!.success).length,
      failed: decisionsWithOutcome.filter(d => !d.outcome!.success).length,
      pending: decisions.length - decisionsWithOutcome.length
    };

    return {
      totalDecisions,
      averageConfidence,
      successRate,
      averageDuration,
      decisionsByAgent,
      decisionsByOperation,
      confidenceDistribution,
      outcomeAnalysis
    };
  }

  /**
   * Gets decision patterns for learning
   */
  getDecisionPatterns(agentId?: string): DecisionPattern[] {
    const decisions = agentId 
      ? this.queryDecisions({ agentId })
      : Array.from(this.decisions.values());

    const patterns: Map<string, DecisionPattern> = new Map();

    decisions.forEach(decision => {
      if (!decision.outcome) return;

      const key = `${decision.operation}-${decision.outcome.success}`;
      
      if (!patterns.has(key)) {
        patterns.set(key, {
          operation: decision.operation,
          successful: decision.outcome.success,
          count: 0,
          averageConfidence: 0,
          commonReasoningPatterns: [],
          contextPatterns: []
        });
      }

      const pattern = patterns.get(key)!;
      pattern.count++;
      pattern.averageConfidence = (pattern.averageConfidence * (pattern.count - 1) + decision.confidence) / pattern.count;

      // Extract reasoning patterns (simplified)
      const reasoningWords = decision.reasoning.toLowerCase().split(/\s+/);
      reasoningWords.forEach(word => {
        if (word.length > 3) { // Filter out short words
          const existing = pattern.commonReasoningPatterns.find(p => p.pattern === word);
          if (existing) {
            existing.frequency++;
          } else {
            pattern.commonReasoningPatterns.push({ pattern: word, frequency: 1 });
          }
        }
      });

      // Sort reasoning patterns by frequency
      pattern.commonReasoningPatterns.sort((a, b) => b.frequency - a.frequency);
      pattern.commonReasoningPatterns = pattern.commonReasoningPatterns.slice(0, 10); // Top 10
    });

    return Array.from(patterns.values());
  }

  /**
   * Generates a decision transparency report
   */
  generateTransparencyReport(decisionId: string): string {
    const decision = this.decisions.get(decisionId);
    if (!decision) {
      return 'Decision not found';
    }

    let report = `Decision Transparency Report\n`;
    report += `================================\n\n`;
    report += `Decision ID: ${decision.id}\n`;
    report += `Agent: ${decision.agentId}\n`;
    report += `Operation: ${decision.operation}\n`;
    report += `Timestamp: ${decision.timestamp.toISOString()}\n`;
    report += `Duration: ${decision.duration}ms\n`;
    report += `Confidence: ${(decision.confidence * 100).toFixed(1)}%\n\n`;

    report += `Input:\n${JSON.stringify(decision.input, null, 2)}\n\n`;
    report += `Output:\n${JSON.stringify(decision.output, null, 2)}\n\n`;
    report += `Reasoning:\n${decision.reasoning}\n\n`;

    if (decision.alternatives && decision.alternatives.length > 0) {
      report += `Alternatives Considered:\n`;
      decision.alternatives.forEach((alt, index) => {
        report += `${index + 1}. Score: ${alt.score.toFixed(2)} - ${alt.reasoning}\n`;
      });
      report += '\n';
    }

    if (decision.context && Object.keys(decision.context).length > 0) {
      report += `Context:\n${JSON.stringify(decision.context, null, 2)}\n\n`;
    }

    if (decision.outcome) {
      report += `Outcome:\n`;
      report += `Success: ${decision.outcome.success}\n`;
      report += `Actual Result: ${JSON.stringify(decision.outcome.actualResult, null, 2)}\n`;
      
      if (decision.outcome.userFeedback) {
        report += `User Feedback: ${decision.outcome.userFeedback.rating}/5 stars\n`;
        if (decision.outcome.userFeedback.comments) {
          report += `Comments: ${decision.outcome.userFeedback.comments}\n`;
        }
      }
      
      if (decision.outcome.performanceMetrics) {
        report += `Performance: ${JSON.stringify(decision.outcome.performanceMetrics, null, 2)}\n`;
      }
    }

    return report;
  }

  /**
   * Cleans up old decisions to prevent memory overflow
   */
  private cleanupOldDecisions(): void {
    const decisions = Array.from(this.decisions.entries())
      .sort(([, a], [, b]) => b.timestamp.getTime() - a.timestamp.getTime());

    // Keep only the most recent decisions
    const toKeep = decisions.slice(0, Math.floor(this.maxDecisions * 0.8));
    const toRemove = decisions.slice(Math.floor(this.maxDecisions * 0.8));

    this.decisions.clear();
    toKeep.forEach(([id, decision]) => {
      this.decisions.set(id, decision);
    });

    console.log(`Cleaned up ${toRemove.length} old decisions`);
  }

  /**
   * Persists a decision (placeholder for actual persistence implementation)
   */
  private persistDecision(decision: Decision): void {
    // In a real implementation, this would save to a database
    // For now, we'll just log it
    console.log(`Persisting decision ${decision.id} for agent ${decision.agentId}`);
  }

  /**
   * Gets a specific decision by ID
   */
  getDecision(decisionId: string): Decision | undefined {
    return this.decisions.get(decisionId);
  }

  /**
   * Gets recent decisions for an agent
   */
  getRecentDecisions(agentId: string, limit: number = 10): Decision[] {
    return this.queryDecisions({ agentId, limit });
  }

  /**
   * Exports decisions to JSON
   */
  exportDecisions(query: DecisionQuery = {}): string {
    const decisions = this.queryDecisions(query);
    return JSON.stringify(decisions, null, 2);
  }
}

export interface DecisionPattern {
  operation: string;
  successful: boolean;
  count: number;
  averageConfidence: number;
  commonReasoningPatterns: { pattern: string; frequency: number }[];
  contextPatterns: { pattern: string; frequency: number }[];
}

export default DecisionLogger;