// Main Reasoning LLM System - Orchestrates all reasoning components
// Integrates chain-of-thought, decision storage, arbitration, confidence scoring, and feedback

import { v4 as uuidv4 } from 'uuid';
import ChainOfThoughtPrompts, { type ChainOfThoughtResult } from './ChainOfThoughtPrompts';
import DynamoDBDecisionStorage, { type StoredDecision } from './DynamoDBDecisionStorage';
import MultiAgentArbitrator, { type AgentProposal, type ArbitrationResult, type ArbitrationContext } from './MultiAgentArbitration';
import ConfidenceScorer, { type ConfidenceMetrics, type FallbackResult } from './ConfidenceScoring';
import FeedbackIntegrationSystem, { type FeedbackEvent, type LearningMetrics } from './FeedbackIntegration';
import type { Decision } from '../autonomous/DecisionLogger';
// import type { ReasoningChain } from '../autonomous/ReasoningChain';

export interface ReasoningRequest {
    id: string;
    agentId: string;
    operation: string;
    input: any;
    context: Record<string, any>;
    urgency: 'low' | 'medium' | 'high' | 'critical';
    requiresArbitration: boolean;
    proposals?: AgentProposal[];
}

export interface ReasoningResponse {
    requestId: string;
    decision: Decision;
    chainOfThought: ChainOfThoughtResult;
    confidenceMetrics: ConfidenceMetrics;
    arbitrationResult?: ArbitrationResult;
    fallbackResults?: FallbackResult[];
    reasoning: string;
    transparency: string;
    storedDecisionId: string;
    processingTime: number;
}

export interface ReasoningSystemConfig {
    enableChainOfThought: boolean;
    enableDecisionStorage: boolean;
    enableArbitration: boolean;
    enableConfidenceScoring: boolean;
    enableFeedbackIntegration: boolean;
    confidenceThreshold: number;
    arbitrationThreshold: number;
    fallbackThreshold: number;
    storageRetentionDays: number;
}

export class ReasoningLLMSystem {
    private chainOfThought: typeof ChainOfThoughtPrompts;
    private decisionStorage: DynamoDBDecisionStorage;
    private arbitrator: MultiAgentArbitrator;
    private confidenceScorer: ConfidenceScorer;
    private feedbackSystem: FeedbackIntegrationSystem;
    private config: ReasoningSystemConfig;

    constructor(config: Partial<ReasoningSystemConfig> = {}) {
        this.config = {
            enableChainOfThought: true,
            enableDecisionStorage: true,
            enableArbitration: true,
            enableConfidenceScoring: true,
            enableFeedbackIntegration: true,
            confidenceThreshold: 0.7,
            arbitrationThreshold: 0.6,
            fallbackThreshold: 0.5,
            storageRetentionDays: 90,
            ...config
        };

        // Initialize components
        this.chainOfThought = ChainOfThoughtPrompts;
        this.decisionStorage = new DynamoDBDecisionStorage(
            process.env.AWS_REGION,
            process.env.DECISIONS_TABLE_NAME,
            this.config.storageRetentionDays
        );
        this.arbitrator = new MultiAgentArbitrator();
        this.confidenceScorer = new ConfidenceScorer();
        this.feedbackSystem = new FeedbackIntegrationSystem();

        console.log('Reasoning LLM System initialized with configuration:', this.config);
    }

    /**
     * Main reasoning method - processes a reasoning request through the full pipeline
     */
    async processReasoningRequest(request: ReasoningRequest): Promise<ReasoningResponse> {
        const startTime = Date.now();

        try {
            console.log(`Processing reasoning request ${request.id} for operation: ${request.operation}`);

            // Step 1: Generate chain-of-thought reasoning
            let chainOfThought: ChainOfThoughtResult | undefined;
            if (this.config.enableChainOfThought) {
                chainOfThought = await this.generateChainOfThought(request);
            }

            // Step 2: Handle multi-agent arbitration if needed
            let arbitrationResult: ArbitrationResult | undefined;
            let finalProposal: AgentProposal;

            if (this.config.enableArbitration && request.requiresArbitration && request.proposals) {
                arbitrationResult = await this.arbitrateDecision(request, chainOfThought);
                finalProposal = arbitrationResult.selectedProposal;
            } else {
                // Create a single proposal from the request
                finalProposal = this.createProposalFromRequest(request);
            }

            // Step 3: Create initial decision
            const decision = this.createDecisionFromProposal(finalProposal, request, chainOfThought);

            // Step 4: Calculate confidence metrics
            let confidenceMetrics: ConfidenceMetrics | undefined;
            let fallbackResults: FallbackResult[] = [];

            if (this.config.enableConfidenceScoring) {
                confidenceMetrics = await this.calculateConfidence(decision, request);

                // Step 5: Apply fallback strategies if confidence is too low
                if (confidenceMetrics.adjustedConfidence < this.config.fallbackThreshold) {
                    fallbackResults = await this.applyFallbackStrategies(decision, confidenceMetrics, request);

                    // Update decision with best fallback result if available
                    const bestFallback = fallbackResults.find(r => r.success && r.confidence > decision.confidence);
                    if (bestFallback) {
                        decision.output = bestFallback.result;
                        decision.confidence = bestFallback.confidence;
                        decision.reasoning += ` [Fallback applied: ${bestFallback.reasoning}]`;
                    }
                }
            }

            // Step 6: Store decision in DynamoDB
            let storedDecisionId = '';
            if (this.config.enableDecisionStorage) {
                const storedDecision = await this.storeDecision(decision, chainOfThought, request);
                storedDecisionId = storedDecision.id;
            }

            // Step 7: Generate transparency explanation
            const transparency = this.generateTransparencyExplanation(
                decision,
                chainOfThought,
                confidenceMetrics,
                arbitrationResult,
                fallbackResults
            );

            const processingTime = Date.now() - startTime;

            const response: ReasoningResponse = {
                requestId: request.id,
                decision,
                chainOfThought: chainOfThought || this.createDefaultChainOfThought(decision),
                confidenceMetrics: confidenceMetrics || this.createDefaultConfidenceMetrics(decision),
                arbitrationResult,
                fallbackResults: fallbackResults.length > 0 ? fallbackResults : undefined,
                reasoning: decision.reasoning,
                transparency,
                storedDecisionId,
                processingTime
            };

            console.log(`Reasoning request ${request.id} completed in ${processingTime}ms`);
            return response;

        } catch (error) {
            console.error(`Error processing reasoning request ${request.id}:`, error);
            throw new Error(`Reasoning system error: ${error instanceof Error ? error.message : String(error)}`);
        }
    }

    /**
     * Process user feedback for continuous learning
     */
    async processFeedback(
        decisionId: string,
        feedback: any,
        context: Record<string, any> = {}
    ): Promise<FeedbackEvent> {
        if (!this.config.enableFeedbackIntegration) {
            throw new Error('Feedback integration is disabled');
        }

        // Get the original decision
        const storedDecision = await this.decisionStorage.getDecision(decisionId);
        if (!storedDecision) {
            throw new Error(`Decision ${decisionId} not found`);
        }

        // Process feedback through the feedback system
        const feedbackEvent = await this.feedbackSystem.processFeedback(
            decisionId,
            storedDecision.agentId,
            storedDecision.operation,
            feedback,
            context
        );

        // Update decision outcome in storage
        if (feedback.success !== undefined) {
            await this.decisionStorage.updateDecisionOutcome(decisionId, {
                success: feedback.success,
                actualResult: feedback.result,
                userFeedback: feedback,
                timestamp: new Date()
            });
        }

        return feedbackEvent;
    }

    /**
     * Get system learning metrics
     */
    getLearningMetrics(): LearningMetrics {
        if (!this.config.enableFeedbackIntegration) {
            throw new Error('Feedback integration is disabled');
        }

        return this.feedbackSystem.getLearningMetrics();
    }

    /**
     * Get system health status
     */
    async getSystemHealth(): Promise<{
        overall: 'healthy' | 'degraded' | 'unhealthy';
        components: Record<string, any>;
        metrics: any;
    }> {
        const health = {
            overall: 'healthy' as 'healthy' | 'degraded' | 'unhealthy',
            components: {} as Record<string, any>,
            metrics: {}
        };

        try {
            // Check decision storage health
            if (this.config.enableDecisionStorage) {
                health.components.decisionStorage = await this.decisionStorage.getHealthStatus();
            }

            // Check arbitration system health
            if (this.config.enableArbitration) {
                health.components.arbitration = this.arbitrator.getArbitrationStats();
            }

            // Check feedback system health
            if (this.config.enableFeedbackIntegration) {
                health.components.feedback = this.feedbackSystem.getLearningMetrics();
            }

            // Check confidence scoring health
            if (this.config.enableConfidenceScoring) {
                health.components.confidence = {
                    calibrationData: this.confidenceScorer.getCalibrationData().length,
                    availableStrategies: this.confidenceScorer.getAvailableStrategies().length
                };
            }

            // Determine overall health
            const unhealthyComponents = Object.values(health.components).filter(c =>
                c.healthy === false || c.errorRate > 0.1
            );

            if (unhealthyComponents.length > 0) {
                health.overall = unhealthyComponents.length > 1 ? 'unhealthy' : 'degraded';
            }

        } catch (error) {
            console.error('Error checking system health:', error);
            health.overall = 'unhealthy';
            health.components.error = error instanceof Error ? error.message : String(error);
        }

        return health;
    }

    /**
     * Private helper methods
     */
    private async generateChainOfThought(request: ReasoningRequest): Promise<ChainOfThoughtResult> {
        let template: string;

        // Select appropriate template based on operation
        switch (request.operation) {
            case 'game-design':
                template = this.chainOfThought.gameDesignTemplate(JSON.stringify(request.input));
                break;
            case 'code-generation':
                template = this.chainOfThought.codeGenerationTemplate(JSON.stringify(request.input));
                break;
            case 'error-analysis':
                template = this.chainOfThought.errorAnalysisTemplate(
                    request.input.error || 'Unknown error',
                    JSON.stringify(request.context)
                );
                break;
            case 'quality-assessment':
                template = this.chainOfThought.qualityAssessmentTemplate(
                    request.input.code || '',
                    request.input.metrics || {}
                );
                break;
            default:
                template = this.chainOfThought.createCustomTemplate(
                    request.operation,
                    ['Analyze the problem', 'Consider alternatives', 'Make decision'],
                    JSON.stringify(request.context)
                );
        }

        // In a real implementation, this would call an LLM with the template
        // For now, we'll create a mock response based on the template
        const mockResponse = `
Step 1: Understanding the Request
I need to analyze the ${request.operation} request with input: ${JSON.stringify(request.input)}
Template used: ${template.substring(0, 100)}...

Step 2: Evaluating Options
Based on the context and requirements, I can see several possible approaches.

Step 3: Making Decision
After careful consideration, I recommend proceeding with the primary approach.
Confidence: 8/10
    `;

        return this.chainOfThought.parseChainOfThoughtResponse(mockResponse);
    }

    private async arbitrateDecision(
        request: ReasoningRequest,
        _chainOfThought?: ChainOfThoughtResult
    ): Promise<ArbitrationResult> {
        const context: ArbitrationContext = {
            operation: request.operation,
            domain: request.operation.split('-')[0] || 'general',
            urgency: request.urgency,
            stakeholders: request.context.stakeholders || [],
            constraints: request.context.constraints || {},
            historicalData: [], // Would be populated from storage
            businessRules: request.context.businessRules || []
        };

        return await this.arbitrator.arbitrateDecision(request.proposals!, context);
    }

    private createProposalFromRequest(request: ReasoningRequest): AgentProposal {
        return {
            agentId: request.agentId,
            agentType: request.context.agentType || 'general',
            proposal: request.input,
            reasoning: `Processing ${request.operation} request`,
            confidence: 0.7,
            priority: request.urgency === 'critical' ? 10 : 5,
            timestamp: new Date(),
            supportingEvidence: [],
            constraints: [],
            alternatives: []
        };
    }

    private createDecisionFromProposal(
        proposal: AgentProposal,
        request: ReasoningRequest,
        chainOfThought?: ChainOfThoughtResult
    ): Decision {
        return {
            id: uuidv4(),
            agentId: proposal.agentId,
            operation: request.operation,
            input: request.input,
            output: proposal.proposal,
            reasoning: chainOfThought?.reasoningPath || proposal.reasoning,
            confidence: proposal.confidence,
            timestamp: new Date(),
            duration: 0, // Will be updated later
            context: request.context
        };
    }

    private async calculateConfidence(
        decision: Decision,
        request: ReasoningRequest
    ): Promise<ConfidenceMetrics> {
        // Get historical decisions for context
        const historicalDecisions = await this.getHistoricalDecisions(decision.agentId, decision.operation);

        return this.confidenceScorer.calculateConfidenceMetrics(
            decision,
            request.context.evidence || [],
            request.context.consensus || { agreements: 0, disagreements: 0 },
            historicalDecisions
        );
    }

    private async applyFallbackStrategies(
        decision: Decision,
        confidenceMetrics: ConfidenceMetrics,
        request: ReasoningRequest
    ): Promise<FallbackResult[]> {
        return await this.confidenceScorer.executeFallbackStrategies(
            decision,
            confidenceMetrics,
            {
                availableData: request.context,
                constraints: request.context.constraints || [],
                urgency: request.urgency
            }
        );
    }

    private async storeDecision(
        decision: Decision,
        chainOfThought?: ChainOfThoughtResult,
        request?: ReasoningRequest
    ): Promise<StoredDecision> {
        const tags = [
            decision.operation,
            decision.agentId,
            request?.urgency || 'medium'
        ];

        const metadata = {
            requestId: request?.id,
            urgency: request?.urgency,
            processingTime: Date.now() - (decision.timestamp?.getTime() || Date.now())
        };

        return await this.decisionStorage.storeDecision(decision, chainOfThought, tags, metadata);
    }

    private generateTransparencyExplanation(
        decision: Decision,
        chainOfThought?: ChainOfThoughtResult,
        confidenceMetrics?: ConfidenceMetrics,
        arbitrationResult?: ArbitrationResult,
        fallbackResults?: FallbackResult[]
    ): string {
        let explanation = `Decision Transparency Report\n`;
        explanation += `================================\n\n`;
        explanation += `Decision ID: ${decision.id}\n`;
        explanation += `Operation: ${decision.operation}\n`;
        explanation += `Agent: ${decision.agentId}\n`;
        explanation += `Confidence: ${(decision.confidence * 100).toFixed(1)}%\n\n`;

        if (chainOfThought) {
            explanation += `Reasoning Process:\n`;
            explanation += this.chainOfThought.generateTransparencyExplanation(chainOfThought);
            explanation += '\n';
        }

        if (confidenceMetrics) {
            explanation += `Confidence Analysis:\n`;
            explanation += `- Base Confidence: ${(confidenceMetrics.baseConfidence * 100).toFixed(1)}%\n`;
            explanation += `- Evidence Strength: ${(confidenceMetrics.evidenceStrength * 100).toFixed(1)}%\n`;
            explanation += `- Consensus Level: ${(confidenceMetrics.consensusLevel * 100).toFixed(1)}%\n`;
            explanation += `- Adjusted Confidence: ${(confidenceMetrics.adjustedConfidence * 100).toFixed(1)}%\n`;

            if (confidenceMetrics.uncertaintyFactors.length > 0) {
                explanation += `- Uncertainty Factors: ${confidenceMetrics.uncertaintyFactors.map(f => f.factor).join(', ')}\n`;
            }
            explanation += '\n';
        }

        if (arbitrationResult) {
            explanation += `Multi-Agent Arbitration:\n`;
            explanation += `- Strategy Used: ${arbitrationResult.arbitrationStrategy}\n`;
            explanation += `- Consensus Level: ${(arbitrationResult.consensusLevel * 100).toFixed(1)}%\n`;
            explanation += `- Reasoning: ${arbitrationResult.reasoning}\n\n`;
        }

        if (fallbackResults && fallbackResults.length > 0) {
            explanation += `Fallback Strategies Applied:\n`;
            fallbackResults.forEach((result, index) => {
                explanation += `${index + 1}. ${result.strategyId}: ${result.success ? 'Success' : 'Failed'}\n`;
                explanation += `   Reasoning: ${result.reasoning}\n`;
            });
        }

        return explanation;
    }

    private async getHistoricalDecisions(agentId: string, operation: string): Promise<Decision[]> {
        try {
            const result = await this.decisionStorage.queryDecisions({
                agentId,
                operation,
                limit: 50
            });

            return result.decisions.map(stored => ({
                id: stored.id,
                agentId: stored.agentId,
                operation: stored.operation,
                input: stored.input,
                output: stored.output,
                reasoning: stored.reasoning,
                confidence: stored.confidence,
                timestamp: new Date(stored.timestamp),
                duration: stored.duration,
                context: stored.context,
                outcome: stored.outcome
            }));
        } catch (error) {
            console.warn('Failed to get historical decisions:', error);
            return [];
        }
    }

    private createDefaultChainOfThought(decision: Decision): ChainOfThoughtResult {
        return {
            prompt: `Default reasoning for ${decision.operation}`,
            steps: [{
                step: 1,
                question: 'What is the task?',
                reasoning: decision.reasoning,
                conclusion: 'Proceeding with decision',
                confidence: decision.confidence
            }],
            finalAnswer: decision.output,
            overallConfidence: decision.confidence,
            reasoningPath: decision.reasoning
        };
    }

    private createDefaultConfidenceMetrics(decision: Decision): ConfidenceMetrics {
        return {
            baseConfidence: decision.confidence,
            evidenceStrength: 0.5,
            consensusLevel: 0.5,
            historicalAccuracy: 0.5,
            uncertaintyFactors: [],
            adjustedConfidence: decision.confidence,
            confidenceInterval: {
                lower: Math.max(0.01, decision.confidence - 0.1),
                upper: Math.min(0.99, decision.confidence + 0.1)
            }
        };
    }

    /**
     * Configuration and management methods
     */
    updateConfig(newConfig: Partial<ReasoningSystemConfig>): void {
        this.config = { ...this.config, ...newConfig };
        console.log('Reasoning system configuration updated:', newConfig);
    }

    getConfig(): ReasoningSystemConfig {
        return { ...this.config };
    }

    async destroy(): Promise<void> {
        this.feedbackSystem.destroy();
        console.log('Reasoning LLM System destroyed');
    }
}

export default ReasoningLLMSystem;