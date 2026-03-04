// Multi-Agent Conflict Resolution and Decision Arbitration Logic
// Requirement 11.3: Add multi-agent conflict resolution and decision arbitration logic

// import { v4 as uuidv4 } from 'uuid';
import type { Decision } from '../autonomous/DecisionLogger';
import type { ChainOfThoughtResult } from './ChainOfThoughtPrompts';

export interface AgentProposal {
  agentId: string;
  agentType: string;
  proposal: any;
  reasoning: string;
  confidence: number;
  priority: number;
  timestamp: Date;
  supportingEvidence: any[];
  constraints: string[];
  alternatives: any[];
}

export interface ConflictResolutionStrategy {
  name: string;
  description: string;
  weight: number;
  resolver: (proposals: AgentProposal[], context: ArbitrationContext) => Promise<ArbitrationResult>;
}

export interface ArbitrationContext {
  operation: string;
  domain: string;
  urgency: 'low' | 'medium' | 'high' | 'critical';
  stakeholders: string[];
  constraints: Record<string, any>;
  historicalData: Decision[];
  userPreferences?: Record<string, any>;
  businessRules: string[];
}

export interface ArbitrationResult {
  selectedProposal: AgentProposal;
  confidence: number;
  reasoning: string;
  consensusLevel: number; // 0-1, how much agreement there was
  dissent: AgentProposal[]; // Proposals that disagreed
  compromises: string[]; // Any compromises made
  fallbackPlan?: any;
  arbitrationStrategy: string;
  chainOfThought?: ChainOfThoughtResult;
}

export interface ConflictAnalysis {
  conflictType: 'value' | 'priority' | 'approach' | 'resource' | 'timing';
  severity: 'low' | 'medium' | 'high';
  affectedAgents: string[];
  rootCause: string;
  resolutionComplexity: number; // 1-10
  stakeholderImpact: string[];
}

export class MultiAgentArbitrator {
  private strategies: Map<string, ConflictResolutionStrategy> = new Map();
  private arbitrationHistory: Map<string, ArbitrationResult[]> = new Map();
  private agentReputations: Map<string, AgentReputation> = new Map();

  constructor() {
    this.initializeDefaultStrategies();
  }

  /**
   * Main arbitration method - resolves conflicts between agent proposals
   */
  async arbitrateDecision(
    proposals: AgentProposal[],
    context: ArbitrationContext
  ): Promise<ArbitrationResult> {
    if (proposals.length === 0) {
      throw new Error('No proposals provided for arbitration');
    }

    if (proposals.length === 1) {
      // No conflict, return the single proposal
      return {
        selectedProposal: proposals[0],
        confidence: proposals[0].confidence,
        reasoning: 'Single proposal, no arbitration needed',
        consensusLevel: 1.0,
        dissent: [],
        compromises: [],
        arbitrationStrategy: 'single-proposal'
      };
    }

    // Analyze the conflict
    const conflictAnalysis = this.analyzeConflict(proposals, context);
    
    // Select appropriate arbitration strategy
    const strategy = this.selectArbitrationStrategy(conflictAnalysis, context);
    
    // Execute arbitration
    const result = await strategy.resolver(proposals, context);
    
    // Update agent reputations based on outcome
    this.updateAgentReputations(proposals, result);
    
    // Store arbitration history
    this.storeArbitrationHistory(context.operation, result);
    
    return result;
  }

  /**
   * Analyze the type and severity of conflict between proposals
   */
  private analyzeConflict(
    proposals: AgentProposal[],
    context: ArbitrationContext
  ): ConflictAnalysis {
    // Analyze confidence variance
    const confidences = proposals.map(p => p.confidence);
    const avgConfidence = confidences.reduce((sum, c) => sum + c, 0) / confidences.length;
    const confidenceVariance = confidences.reduce((sum, c) => sum + Math.pow(c - avgConfidence, 2), 0) / confidences.length;

    // Analyze proposal similarity
    const proposalSimilarity = this.calculateProposalSimilarity(proposals);
    
    // Determine conflict type
    let conflictType: ConflictAnalysis['conflictType'] = 'approach';
    if (confidenceVariance > 0.3) conflictType = 'value';
    else if (proposals.some(p => p.priority > 8)) conflictType = 'priority';
    else if (proposalSimilarity < 0.3) conflictType = 'approach';
    else if (proposals.some(p => p.constraints.length > 0)) conflictType = 'resource';

    // Determine severity
    let severity: ConflictAnalysis['severity'] = 'low';
    if (confidenceVariance > 0.4 || proposalSimilarity < 0.2) severity = 'high';
    else if (confidenceVariance > 0.2 || proposalSimilarity < 0.5) severity = 'medium';

    return {
      conflictType,
      severity,
      affectedAgents: proposals.map(p => p.agentId),
      rootCause: this.identifyRootCause(proposals, context),
      resolutionComplexity: Math.min(10, Math.max(1, Math.floor(confidenceVariance * 10 + (1 - proposalSimilarity) * 5))),
      stakeholderImpact: context.stakeholders
    };
  }

  /**
   * Select the most appropriate arbitration strategy
   */
  private selectArbitrationStrategy(
    conflict: ConflictAnalysis,
    context: ArbitrationContext
  ): ConflictResolutionStrategy {
    // High urgency situations use faster strategies
    if (context.urgency === 'critical') {
      return this.strategies.get('highest-confidence') || this.strategies.get('voting')!;
    }

    // Select based on conflict type and severity
    switch (conflict.conflictType) {
      case 'value':
        return conflict.severity === 'high' 
          ? this.strategies.get('weighted-consensus')!
          : this.strategies.get('voting')!;
      
      case 'priority':
        return this.strategies.get('priority-based')!;
      
      case 'approach':
        return conflict.severity === 'high'
          ? this.strategies.get('hybrid-solution')!
          : this.strategies.get('expertise-based')!;
      
      case 'resource':
        return this.strategies.get('constraint-optimization')!;
      
      case 'timing':
        return this.strategies.get('sequential-execution')!;
      
      default:
        return this.strategies.get('weighted-consensus')!;
    }
  }

  /**
   * Calculate similarity between proposals
   */
  private calculateProposalSimilarity(proposals: AgentProposal[]): number {
    if (proposals.length < 2) return 1.0;

    let totalSimilarity = 0;
    let comparisons = 0;

    for (let i = 0; i < proposals.length; i++) {
      for (let j = i + 1; j < proposals.length; j++) {
        const similarity = this.compareProposals(proposals[i], proposals[j]);
        totalSimilarity += similarity;
        comparisons++;
      }
    }

    return comparisons > 0 ? totalSimilarity / comparisons : 0;
  }

  /**
   * Compare two proposals for similarity
   */
  private compareProposals(proposal1: AgentProposal, proposal2: AgentProposal): number {
    let similarity = 0;
    let factors = 0;

    // Compare confidence levels
    const confidenceDiff = Math.abs(proposal1.confidence - proposal2.confidence);
    similarity += Math.max(0, 1 - confidenceDiff);
    factors++;

    // Compare reasoning (simple text similarity)
    const reasoningSimilarity = this.calculateTextSimilarity(proposal1.reasoning, proposal2.reasoning);
    similarity += reasoningSimilarity;
    factors++;

    // Compare proposal content (if both are objects)
    if (typeof proposal1.proposal === 'object' && typeof proposal2.proposal === 'object') {
      const contentSimilarity = this.calculateObjectSimilarity(proposal1.proposal, proposal2.proposal);
      similarity += contentSimilarity;
      factors++;
    }

    return factors > 0 ? similarity / factors : 0;
  }

  /**
   * Calculate text similarity (simplified)
   */
  private calculateTextSimilarity(text1: string, text2: string): number {
    const words1 = text1.toLowerCase().split(/\s+/);
    const words2 = text2.toLowerCase().split(/\s+/);
    
    const commonWords = words1.filter(word => words2.includes(word));
    const totalWords = new Set([...words1, ...words2]).size;
    
    return totalWords > 0 ? commonWords.length / totalWords : 0;
  }

  /**
   * Calculate object similarity (simplified)
   */
  private calculateObjectSimilarity(obj1: any, obj2: any): number {
    const keys1 = Object.keys(obj1 || {});
    const keys2 = Object.keys(obj2 || {});
    
    const commonKeys = keys1.filter(key => keys2.includes(key));
    const totalKeys = new Set([...keys1, ...keys2]).size;
    
    if (totalKeys === 0) return 1.0;
    
    let similarity = commonKeys.length / totalKeys;
    
    // Check value similarity for common keys
    let valueSimilarity = 0;
    commonKeys.forEach(key => {
      if (obj1[key] === obj2[key]) {
        valueSimilarity += 1;
      } else if (typeof obj1[key] === 'number' && typeof obj2[key] === 'number') {
        const diff = Math.abs(obj1[key] - obj2[key]);
        const max = Math.max(Math.abs(obj1[key]), Math.abs(obj2[key]), 1);
        valueSimilarity += Math.max(0, 1 - diff / max);
      }
    });
    
    if (commonKeys.length > 0) {
      similarity = (similarity + valueSimilarity / commonKeys.length) / 2;
    }
    
    return similarity;
  }

  /**
   * Identify the root cause of conflict
   */
  private identifyRootCause(proposals: AgentProposal[], _context: ArbitrationContext): string {
    const agentTypes = [...new Set(proposals.map(p => p.agentType))];
    const confidenceRange = Math.max(...proposals.map(p => p.confidence)) - Math.min(...proposals.map(p => p.confidence));
    
    if (agentTypes.length > 1 && confidenceRange > 0.3) {
      return 'Different agent types with varying confidence levels';
    } else if (proposals.some(p => p.constraints.length > 0)) {
      return 'Conflicting constraints and requirements';
    } else if (confidenceRange > 0.4) {
      return 'Significant disagreement on solution quality';
    } else {
      return 'Different approaches to the same problem';
    }
  }

  /**
   * Initialize default arbitration strategies
   */
  private initializeDefaultStrategies(): void {
    // Voting-based strategy
    this.strategies.set('voting', {
      name: 'Democratic Voting',
      description: 'Each agent gets one vote, highest vote count wins',
      weight: 1.0,
      resolver: async (proposals: AgentProposal[]) => {
        // Simple majority vote (in this case, highest confidence wins as a tiebreaker)
        const winner = proposals.reduce((best, current) => 
          current.confidence > best.confidence ? current : best
        );
        
        return {
          selectedProposal: winner,
          confidence: winner.confidence,
          reasoning: `Selected by voting with confidence ${winner.confidence.toFixed(2)}`,
          consensusLevel: 1 / proposals.length, // Low consensus in voting
          dissent: proposals.filter(p => p.agentId !== winner.agentId),
          compromises: [],
          arbitrationStrategy: 'voting'
        };
      }
    });

    // Highest confidence strategy
    this.strategies.set('highest-confidence', {
      name: 'Highest Confidence',
      description: 'Select the proposal with the highest confidence score',
      weight: 1.0,
      resolver: async (proposals: AgentProposal[]) => {
        const winner = proposals.reduce((best, current) => 
          current.confidence > best.confidence ? current : best
        );
        
        return {
          selectedProposal: winner,
          confidence: winner.confidence,
          reasoning: `Selected proposal with highest confidence: ${winner.confidence.toFixed(2)}`,
          consensusLevel: winner.confidence,
          dissent: proposals.filter(p => p.agentId !== winner.agentId),
          compromises: [],
          arbitrationStrategy: 'highest-confidence'
        };
      }
    });

    // Weighted consensus strategy
    this.strategies.set('weighted-consensus', {
      name: 'Weighted Consensus',
      description: 'Weight proposals by agent reputation and confidence',
      weight: 1.0,
      resolver: async (proposals: AgentProposal[], _context: ArbitrationContext) => {
        const weightedProposals = proposals.map(proposal => {
          const reputation = this.agentReputations.get(proposal.agentId);
          const reputationWeight = reputation ? reputation.successRate : 0.5;
          const priorityWeight = proposal.priority / 10;
          const confidenceWeight = proposal.confidence;
          
          const totalWeight = (reputationWeight * 0.3) + (priorityWeight * 0.2) + (confidenceWeight * 0.5);
          
          return {
            ...proposal,
            totalWeight
          };
        });
        
        const winner = weightedProposals.reduce((best, current) => 
          current.totalWeight > best.totalWeight ? current : best
        );
        
        const avgWeight = weightedProposals.reduce((sum, p) => sum + p.totalWeight, 0) / weightedProposals.length;
        const consensusLevel = Math.min(1.0, winner.totalWeight / Math.max(avgWeight, 0.1));
        
        return {
          selectedProposal: winner,
          confidence: winner.confidence,
          reasoning: `Selected by weighted consensus (weight: ${winner.totalWeight.toFixed(2)})`,
          consensusLevel,
          dissent: proposals.filter(p => p.agentId !== winner.agentId),
          compromises: [],
          arbitrationStrategy: 'weighted-consensus'
        };
      }
    });

    // Expertise-based strategy
    this.strategies.set('expertise-based', {
      name: 'Expertise-Based',
      description: 'Defer to the agent with most relevant expertise',
      weight: 1.0,
      resolver: async (proposals: AgentProposal[], context: ArbitrationContext) => {
        // Score proposals based on agent type relevance to the operation
        const expertiseScores = proposals.map(proposal => {
          let expertiseScore = 0.5; // Base score
          
          // Game design operations favor design agents
          if (context.operation.includes('design') && proposal.agentType.includes('design')) {
            expertiseScore += 0.3;
          }
          
          // Code generation operations favor code agents
          if (context.operation.includes('code') && proposal.agentType.includes('code')) {
            expertiseScore += 0.3;
          }
          
          // Testing operations favor test agents
          if (context.operation.includes('test') && proposal.agentType.includes('test')) {
            expertiseScore += 0.3;
          }
          
          // Quality operations favor quality agents
          if (context.operation.includes('quality') && proposal.agentType.includes('quality')) {
            expertiseScore += 0.3;
          }
          
          return {
            ...proposal,
            expertiseScore: expertiseScore * proposal.confidence
          };
        });
        
        const winner = expertiseScores.reduce((best, current) => 
          current.expertiseScore > best.expertiseScore ? current : best
        );
        
        return {
          selectedProposal: winner,
          confidence: winner.confidence,
          reasoning: `Selected based on expertise (${winner.agentType}) for ${context.operation}`,
          consensusLevel: winner.expertiseScore,
          dissent: proposals.filter(p => p.agentId !== winner.agentId),
          compromises: [],
          arbitrationStrategy: 'expertise-based'
        };
      }
    });

    // Hybrid solution strategy
    this.strategies.set('hybrid-solution', {
      name: 'Hybrid Solution',
      description: 'Combine elements from multiple proposals',
      weight: 1.0,
      resolver: async (proposals: AgentProposal[], _context: ArbitrationContext) => {
        // Create a hybrid proposal by combining the best elements
        const topProposals = proposals
          .sort((a, b) => b.confidence - a.confidence)
          .slice(0, Math.min(3, proposals.length));
        
        const hybridProposal: AgentProposal = {
          agentId: 'arbitrator-hybrid',
          agentType: 'hybrid',
          proposal: this.combineProposals(topProposals.map(p => p.proposal)),
          reasoning: `Hybrid solution combining insights from: ${topProposals.map(p => p.agentId).join(', ')}`,
          confidence: topProposals.reduce((sum, p) => sum + p.confidence, 0) / topProposals.length,
          priority: Math.max(...topProposals.map(p => p.priority)),
          timestamp: new Date(),
          supportingEvidence: topProposals.flatMap(p => p.supportingEvidence),
          constraints: [...new Set(topProposals.flatMap(p => p.constraints))],
          alternatives: topProposals.map(p => p.proposal)
        };
        
        const compromises = topProposals.map(p => 
          `Incorporated ${p.agentType} perspective on ${p.reasoning.substring(0, 50)}...`
        );
        
        return {
          selectedProposal: hybridProposal,
          confidence: hybridProposal.confidence,
          reasoning: hybridProposal.reasoning,
          consensusLevel: 0.8, // High consensus for hybrid solutions
          dissent: [],
          compromises,
          arbitrationStrategy: 'hybrid-solution'
        };
      }
    });

    // Priority-based strategy
    this.strategies.set('priority-based', {
      name: 'Priority-Based',
      description: 'Select based on proposal priority and urgency',
      weight: 1.0,
      resolver: async (proposals: AgentProposal[], context: ArbitrationContext) => {
        const urgencyMultiplier = {
          'low': 1.0,
          'medium': 1.2,
          'high': 1.5,
          'critical': 2.0
        };
        
        const scoredProposals = proposals.map(proposal => ({
          ...proposal,
          priorityScore: proposal.priority * urgencyMultiplier[context.urgency] * proposal.confidence
        }));
        
        const winner = scoredProposals.reduce((best, current) => 
          current.priorityScore > best.priorityScore ? current : best
        );
        
        return {
          selectedProposal: winner,
          confidence: winner.confidence,
          reasoning: `Selected based on priority (${winner.priority}) and urgency (${context.urgency})`,
          consensusLevel: winner.priorityScore / 10, // Normalize to 0-1
          dissent: proposals.filter(p => p.agentId !== winner.agentId),
          compromises: [],
          arbitrationStrategy: 'priority-based'
        };
      }
    });

    // Constraint optimization strategy
    this.strategies.set('constraint-optimization', {
      name: 'Constraint Optimization',
      description: 'Select proposal that best satisfies constraints',
      weight: 1.0,
      resolver: async (proposals: AgentProposal[], context: ArbitrationContext) => {
        const constraintScores = proposals.map(proposal => {
          let score = proposal.confidence;
          
          // Penalize proposals with many constraints
          score -= proposal.constraints.length * 0.1;
          
          // Bonus for proposals that address business rules
          const addressedRules = context.businessRules.filter(rule => 
            proposal.reasoning.toLowerCase().includes(rule.toLowerCase())
          );
          score += addressedRules.length * 0.1;
          
          return {
            ...proposal,
            constraintScore: Math.max(0, score)
          };
        });
        
        const winner = constraintScores.reduce((best, current) => 
          current.constraintScore > best.constraintScore ? current : best
        );
        
        return {
          selectedProposal: winner,
          confidence: winner.confidence,
          reasoning: `Selected for optimal constraint satisfaction (score: ${winner.constraintScore.toFixed(2)})`,
          consensusLevel: winner.constraintScore,
          dissent: proposals.filter(p => p.agentId !== winner.agentId),
          compromises: winner.constraints.map(c => `Accommodated constraint: ${c}`),
          arbitrationStrategy: 'constraint-optimization'
        };
      }
    });

    // Sequential execution strategy
    this.strategies.set('sequential-execution', {
      name: 'Sequential Execution',
      description: 'Execute proposals in sequence based on dependencies',
      weight: 1.0,
      resolver: async (proposals: AgentProposal[]) => {
        // Sort by priority and confidence
        const sortedProposals = proposals.sort((a, b) => {
          const scoreA = a.priority * 0.6 + a.confidence * 0.4;
          const scoreB = b.priority * 0.6 + b.confidence * 0.4;
          return scoreB - scoreA;
        });
        
        const primaryProposal = sortedProposals[0];
        const sequentialPlan = sortedProposals.map((p, index) => ({
          step: index + 1,
          agentId: p.agentId,
          proposal: p.proposal,
          reasoning: p.reasoning
        }));
        
        return {
          selectedProposal: {
            ...primaryProposal,
            proposal: {
              primary: primaryProposal.proposal,
              sequentialPlan
            }
          },
          confidence: primaryProposal.confidence,
          reasoning: `Sequential execution plan with ${proposals.length} steps`,
          consensusLevel: 0.9, // High consensus for sequential plans
          dissent: [],
          compromises: [`All ${proposals.length} proposals will be executed in sequence`],
          arbitrationStrategy: 'sequential-execution'
        };
      }
    });
  }

  /**
   * Combine multiple proposals into a hybrid solution
   */
  private combineProposals(proposals: any[]): any {
    if (proposals.length === 0) return {};
    if (proposals.length === 1) return proposals[0];
    
    // Simple combination strategy - merge objects
    const combined: any = {};
    
    proposals.forEach(proposal => {
      if (typeof proposal === 'object' && proposal !== null) {
        Object.keys(proposal).forEach(key => {
          if (!combined[key]) {
            combined[key] = proposal[key];
          } else if (Array.isArray(combined[key]) && Array.isArray(proposal[key])) {
            combined[key] = [...new Set([...combined[key], ...proposal[key]])];
          } else if (typeof combined[key] === 'string' && typeof proposal[key] === 'string') {
            combined[key] = `${combined[key]}; ${proposal[key]}`;
          }
        });
      }
    });
    
    return combined;
  }

  /**
   * Update agent reputations based on arbitration outcomes
   */
  private updateAgentReputations(proposals: AgentProposal[], result: ArbitrationResult): void {
    proposals.forEach(proposal => {
      const reputation = this.agentReputations.get(proposal.agentId) || {
        agentId: proposal.agentId,
        successRate: 0.5,
        totalDecisions: 0,
        successfulDecisions: 0,
        averageConfidence: 0.5,
        lastUpdated: new Date()
      };
      
      reputation.totalDecisions++;
      
      if (proposal.agentId === result.selectedProposal.agentId) {
        reputation.successfulDecisions++;
      }
      
      reputation.successRate = reputation.successfulDecisions / reputation.totalDecisions;
      reputation.averageConfidence = (reputation.averageConfidence * (reputation.totalDecisions - 1) + proposal.confidence) / reputation.totalDecisions;
      reputation.lastUpdated = new Date();
      
      this.agentReputations.set(proposal.agentId, reputation);
    });
  }

  /**
   * Store arbitration history for learning
   */
  private storeArbitrationHistory(operation: string, result: ArbitrationResult): void {
    if (!this.arbitrationHistory.has(operation)) {
      this.arbitrationHistory.set(operation, []);
    }
    
    const history = this.arbitrationHistory.get(operation)!;
    history.push(result);
    
    // Keep only the last 100 arbitrations per operation
    if (history.length > 100) {
      history.splice(0, history.length - 100);
    }
  }

  /**
   * Get arbitration statistics
   */
  getArbitrationStats(): {
    totalArbitrations: number;
    strategiesUsed: Record<string, number>;
    averageConsensus: number;
    agentReputations: AgentReputation[];
  } {
    let totalArbitrations = 0;
    const strategiesUsed: Record<string, number> = {};
    let totalConsensus = 0;
    
    this.arbitrationHistory.forEach(results => {
      results.forEach(result => {
        totalArbitrations++;
        strategiesUsed[result.arbitrationStrategy] = (strategiesUsed[result.arbitrationStrategy] || 0) + 1;
        totalConsensus += result.consensusLevel;
      });
    });
    
    return {
      totalArbitrations,
      strategiesUsed,
      averageConsensus: totalArbitrations > 0 ? totalConsensus / totalArbitrations : 0,
      agentReputations: Array.from(this.agentReputations.values())
    };
  }

  /**
   * Register a custom arbitration strategy
   */
  registerStrategy(strategy: ConflictResolutionStrategy): void {
    this.strategies.set(strategy.name.toLowerCase().replace(/\s+/g, '-'), strategy);
  }

  /**
   * Get available arbitration strategies
   */
  getAvailableStrategies(): string[] {
    return Array.from(this.strategies.keys());
  }
}

export interface AgentReputation {
  agentId: string;
  successRate: number;
  totalDecisions: number;
  successfulDecisions: number;
  averageConfidence: number;
  lastUpdated: Date;
}

export default MultiAgentArbitrator;