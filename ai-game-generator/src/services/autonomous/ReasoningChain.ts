import { v4 as uuidv4 } from 'uuid';

export interface ReasoningStep {
  id: string;
  stepNumber: number;
  description: string;
  input: any;
  reasoning: string;
  output: any;
  confidence: number;
  timestamp: Date;
  duration: number;
}

export interface ReasoningChain {
  id: string;
  agentId: string;
  operation: string;
  context: Record<string, any>;
  steps: ReasoningStep[];
  finalDecision: any;
  totalConfidence: number;
  startTime: Date;
  endTime?: Date;
  status: 'in_progress' | 'completed' | 'failed';
}

export interface DecisionCriteria {
  name: string;
  weight: number;
  evaluator: (input: any, context: any) => Promise<number>;
  description: string;
}

export class ReasoningChainManager {
  private chains: Map<string, ReasoningChain> = new Map();
  private decisionCriteria: Map<string, DecisionCriteria[]> = new Map();

  constructor() {
    this.initializeDefaultCriteria();
  }

  /**
   * Creates a new reasoning chain for an agent operation
   */
  createChain(agentId: string, operation: string, context: Record<string, any>): ReasoningChain {
    const chain: ReasoningChain = {
      id: uuidv4(),
      agentId,
      operation,
      context,
      steps: [],
      finalDecision: null,
      totalConfidence: 0,
      startTime: new Date(),
      status: 'in_progress'
    };

    this.chains.set(chain.id, chain);
    return chain;
  }

  /**
   * Adds a reasoning step to the chain
   */
  async addStep(
    chainId: string,
    description: string,
    input: any,
    reasoningProcess: (input: any, context: any) => Promise<{ output: any; reasoning: string; confidence: number }>
  ): Promise<ReasoningStep> {
    const chain = this.chains.get(chainId);
    if (!chain) {
      throw new Error(`Reasoning chain ${chainId} not found`);
    }

    const stepStart = Date.now();
    const { output, reasoning, confidence } = await reasoningProcess(input, chain.context);
    const duration = Date.now() - stepStart;

    const step: ReasoningStep = {
      id: uuidv4(),
      stepNumber: chain.steps.length + 1,
      description,
      input,
      reasoning,
      output,
      confidence,
      timestamp: new Date(),
      duration
    };

    chain.steps.push(step);
    return step;
  }

  /**
   * Completes the reasoning chain with a final decision
   */
  completeChain(chainId: string, finalDecision: any): ReasoningChain {
    const chain = this.chains.get(chainId);
    if (!chain) {
      throw new Error(`Reasoning chain ${chainId} not found`);
    }

    // Calculate total confidence as weighted average
    const totalWeight = chain.steps.reduce((sum, step) => sum + step.confidence, 0);
    chain.totalConfidence = totalWeight / chain.steps.length;
    
    chain.finalDecision = finalDecision;
    chain.endTime = new Date();
    chain.status = 'completed';

    return chain;
  }

  /**
   * Evaluates multiple options using decision criteria
   */
  async evaluateOptions<T>(
    chainId: string,
    options: T[],
    operationType: string,
    context: Record<string, any>
  ): Promise<{ option: T; score: number; reasoning: string }> {
    const criteria = this.decisionCriteria.get(operationType) || [];
    
    const evaluations = await Promise.all(
      options.map(async (option) => {
        const scores = await Promise.all(
          criteria.map(async (criterion) => {
            const score = await criterion.evaluator(option, context);
            return {
              criterion: criterion.name,
              score: score * criterion.weight,
              weight: criterion.weight,
              description: criterion.description
            };
          })
        );

        const totalScore = scores.reduce((sum, s) => sum + s.score, 0);
        const reasoning = scores
          .map(s => `${s.criterion}: ${(s.score / s.weight).toFixed(2)} (weight: ${s.weight})`)
          .join(', ');

        return { option, score: totalScore, reasoning, scores };
      })
    );

    // Select the option with the highest score
    const best = evaluations.reduce((best, current) => 
      current.score > best.score ? current : best
    );

    // Add this evaluation as a reasoning step
    await this.addStep(
      chainId,
      `Evaluated ${options.length} options for ${operationType}`,
      { options, criteria: criteria.map(c => c.name) },
      async () => ({
        output: best.option,
        reasoning: `Selected option with score ${best.score.toFixed(2)}: ${best.reasoning}`,
        confidence: Math.min(best.score / 100, 1.0) // Normalize to 0-1
      })
    );

    return {
      option: best.option,
      score: best.score,
      reasoning: best.reasoning
    };
  }

  /**
   * Gets a reasoning chain by ID
   */
  getChain(chainId: string): ReasoningChain | undefined {
    return this.chains.get(chainId);
  }

  /**
   * Gets all chains for an agent
   */
  getAgentChains(agentId: string): ReasoningChain[] {
    return Array.from(this.chains.values()).filter(chain => chain.agentId === agentId);
  }

  /**
   * Registers decision criteria for an operation type
   */
  registerCriteria(operationType: string, criteria: DecisionCriteria[]): void {
    this.decisionCriteria.set(operationType, criteria);
  }

  /**
   * Initializes default decision criteria for common operations
   */
  private initializeDefaultCriteria(): void {
    // Game Design Decision Criteria
    this.registerCriteria('game-design', [
      {
        name: 'Simplicity',
        weight: 0.3,
        description: 'How simple is the design to implement',
        evaluator: async (design: any) => {
          const entityCount = design.architecture?.entities?.length || 0;
          const systemCount = design.architecture?.systems?.length || 0;
          return Math.max(0, 100 - (entityCount * 5 + systemCount * 10));
        }
      },
      {
        name: 'Engagement',
        weight: 0.4,
        description: 'How engaging the gameplay mechanics are',
        evaluator: async (design: any) => {
          const mechanics = design.specification?.mechanics?.length || 0;
          const objectives = design.specification?.objectives?.length || 0;
          return Math.min(100, mechanics * 15 + objectives * 20);
        }
      },
      {
        name: 'Technical Feasibility',
        weight: 0.3,
        description: 'How feasible the design is for 2D browser games',
        evaluator: async (design: any) => {
          const canvasSize = design.implementation?.canvasSize;
          const frameRate = design.implementation?.frameRate || 60;
          
          let score = 100;
          if (canvasSize && (canvasSize.width > 1200 || canvasSize.height > 800)) {
            score -= 20;
          }
          if (frameRate > 60) {
            score -= 10;
          }
          
          return Math.max(0, score);
        }
      }
    ]);

    // Code Generation Decision Criteria
    this.registerCriteria('code-generation', [
      {
        name: 'Code Quality',
        weight: 0.4,
        description: 'Quality and maintainability of generated code',
        evaluator: async (code: any) => {
          const jsLength = code.javascript?.length || 0;
          const complexity = (jsLength / 1000) * 10; // Rough complexity metric
          return Math.max(0, 100 - complexity);
        }
      },
      {
        name: 'Performance',
        weight: 0.3,
        description: 'Expected performance of the generated code',
        evaluator: async (code: any) => {
          const hasOptimizations = code.javascript?.includes('requestAnimationFrame') ? 20 : 0;
          const hasCollisionOptimization = code.javascript?.includes('quadtree') || 
                                         code.javascript?.includes('spatial') ? 20 : 0;
          return 60 + hasOptimizations + hasCollisionOptimization;
        }
      },
      {
        name: 'Completeness',
        weight: 0.3,
        description: 'How complete the implementation is',
        evaluator: async (code: any) => {
          let score = 0;
          if (code.html) score += 25;
          if (code.css) score += 25;
          if (code.javascript) score += 40;
          if (code.assets?.length > 0) score += 10;
          return score;
        }
      }
    ]);

    // Error Recovery Decision Criteria
    this.registerCriteria('error-recovery', [
      {
        name: 'Recovery Speed',
        weight: 0.4,
        description: 'How quickly the recovery strategy can be applied',
        evaluator: async (strategy: any) => {
          const strategyTimes = {
            'retry': 90,
            'fallback': 70,
            'template': 50,
            'rollback': 80,
            'manual': 20
          };
          return (strategyTimes as any)[strategy.type] || 50;
        }
      },
      {
        name: 'Success Probability',
        weight: 0.4,
        description: 'Likelihood of successful recovery',
        evaluator: async (strategy: any, context: any) => {
          const errorType = context.error?.type;
          const strategySuccess = {
            'syntax': { 'retry': 60, 'fallback': 80, 'template': 90 },
            'runtime': { 'retry': 40, 'fallback': 70, 'template': 85 },
            'logic': { 'retry': 30, 'fallback': 60, 'template': 75 },
            'performance': { 'retry': 50, 'fallback': 65, 'template': 70 }
          };
          return (strategySuccess as any)[errorType]?.[strategy.type] || 50;
        }
      },
      {
        name: 'User Impact',
        weight: 0.2,
        description: 'Impact on user experience',
        evaluator: async (strategy: any) => {
          const impactScores = {
            'retry': 90,      // Minimal impact
            'fallback': 70,   // Some degradation
            'template': 60,   // Significant change
            'rollback': 80,   // Temporary disruption
            'manual': 30      // Major disruption
          };
          return (impactScores as any)[strategy.type] || 50;
        }
      }
    ]);
  }

  /**
   * Generates a human-readable explanation of the reasoning chain
   */
  explainChain(chainId: string): string {
    const chain = this.chains.get(chainId);
    if (!chain) {
      return 'Reasoning chain not found';
    }

    let explanation = `Reasoning Chain for ${chain.operation} (Agent: ${chain.agentId})\n`;
    explanation += `Started: ${chain.startTime.toISOString()}\n`;
    explanation += `Status: ${chain.status}\n`;
    explanation += `Overall Confidence: ${(chain.totalConfidence * 100).toFixed(1)}%\n\n`;

    explanation += 'Decision Process:\n';
    chain.steps.forEach((step, index) => {
      explanation += `${index + 1}. ${step.description}\n`;
      explanation += `   Reasoning: ${step.reasoning}\n`;
      explanation += `   Confidence: ${(step.confidence * 100).toFixed(1)}%\n`;
      explanation += `   Duration: ${step.duration}ms\n\n`;
    });

    if (chain.finalDecision) {
      explanation += `Final Decision: ${JSON.stringify(chain.finalDecision, null, 2)}\n`;
    }

    return explanation;
  }
}

export default ReasoningChainManager;