// Reasoning LLM Decision-Making System Exports
// Main exports for the reasoning system components

// Main system orchestrator
export { default as ReasoningLLMSystem, type ReasoningRequest, type ReasoningResponse, type ReasoningSystemConfig } from './ReasoningLLMSystem';

// Chain-of-thought prompting
export { default as ChainOfThoughtPrompts, type ChainOfThoughtStep, type ChainOfThoughtResult } from './ChainOfThoughtPrompts';

// Decision storage with DynamoDB
export { default as DynamoDBDecisionStorage, type StoredDecision, type DecisionQuery, type DecisionAnalytics } from './DynamoDBDecisionStorage';

// Multi-agent arbitration
export { default as MultiAgentArbitrator, type AgentProposal, type ArbitrationResult, type ArbitrationContext, type ConflictAnalysis, type AgentReputation } from './MultiAgentArbitration';

// Confidence scoring and fallback strategies
export { default as ConfidenceScorer, type ConfidenceMetrics, type UncertaintyFactor, type FallbackStrategy, type FallbackContext, type FallbackResult } from './ConfidenceScoring';

// Feedback integration and continuous learning
export { default as FeedbackIntegrationSystem, type FeedbackEvent, type FeedbackImpact, type LearningPattern, type AdaptationRule, type AdaptationAction, type LearningMetrics } from './FeedbackIntegration';

// Create a singleton instance for global use
import ReasoningLLMSystem from './ReasoningLLMSystem';

export const reasoningSystem = new ReasoningLLMSystem({
  enableChainOfThought: true,
  enableDecisionStorage: true,
  enableArbitration: true,
  enableConfidenceScoring: true,
  enableFeedbackIntegration: true,
  confidenceThreshold: 0.7,
  arbitrationThreshold: 0.6,
  fallbackThreshold: 0.5,
  storageRetentionDays: 90
});

// Utility functions for easy integration
export const createReasoningRequest = (
  agentId: string,
  operation: string,
  input: any,
  context: Record<string, any> = {},
  urgency: 'low' | 'medium' | 'high' | 'critical' = 'medium'
) => ({
  id: `req-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
  agentId,
  operation,
  input,
  context,
  urgency,
  requiresArbitration: false
});

export const createAgentProposal = (
  agentId: string,
  agentType: string,
  proposal: any,
  reasoning: string,
  confidence: number = 0.7,
  priority: number = 5
) => ({
  agentId,
  agentType,
  proposal,
  reasoning,
  confidence,
  priority,
  timestamp: new Date(),
  supportingEvidence: [],
  constraints: [],
  alternatives: []
});

// Helper for processing game-related reasoning requests
export const processGameReasoningRequest = async (
  operation: 'game-design' | 'code-generation' | 'quality-assessment' | 'error-analysis',
  agentId: string,
  input: any,
  context: Record<string, any> = {}
) => {
  const request = createReasoningRequest(agentId, operation, input, context);
  return await reasoningSystem.processReasoningRequest(request);
};

// Helper for multi-agent game decisions
export const processMultiAgentGameDecision = async (
  operation: string,
  proposals: Array<{
    agentId: string;
    agentType: string;
    proposal: any;
    reasoning: string;
    confidence?: number;
  }>,
  context: Record<string, any> = {},
  urgency: 'low' | 'medium' | 'high' | 'critical' = 'medium'
) => {
  const agentProposals = proposals.map(p => createAgentProposal(
    p.agentId,
    p.agentType,
    p.proposal,
    p.reasoning,
    p.confidence
  ));

  const request = {
    id: `multi-req-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
    agentId: 'multi-agent-orchestrator',
    operation,
    input: { proposals: agentProposals },
    context,
    urgency,
    requiresArbitration: true,
    proposals: agentProposals
  };

  return await reasoningSystem.processReasoningRequest(request);
};

export default reasoningSystem;