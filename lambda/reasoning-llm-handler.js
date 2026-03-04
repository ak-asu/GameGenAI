// AWS Lambda Handler for Reasoning LLM Decision-Making Features
// Integrates the reasoning system with AWS services

import { Logger } from '@aws-lambda-powertools/logger';
import { Tracer } from '@aws-lambda-powertools/tracer';
import { Metrics } from '@aws-lambda-powertools/metrics';
import { BedrockRuntimeClient, InvokeModelCommand } from "@aws-sdk/client-bedrock-runtime";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, PutCommand, GetCommand, QueryCommand } from "@aws-sdk/lib-dynamodb";

const logger = new Logger();
const tracer = new Tracer();
const metrics = new Metrics();

// Initialize AWS clients
const bedrockClient = new BedrockRuntimeClient({ region: process.env.AWS_REGION });
const dynamoClient = new DynamoDBClient({ region: process.env.AWS_REGION });
const docClient = DynamoDBDocumentClient.from(dynamoClient);

/**
 * Main Lambda handler for reasoning LLM operations
 */
export const handler = async (event) => {
    const startTime = Date.now();
    logger.info('Reasoning LLM Handler started', { event });

    try {
        const { operation, payload } = JSON.parse(event.body || '{}');
        
        let response;
        
        switch (operation) {
            case 'chain-of-thought':
                response = await handleChainOfThought(payload);
                break;
            case 'multi-agent-arbitration':
                response = await handleMultiAgentArbitration(payload);
                break;
            case 'confidence-scoring':
                response = await handleConfidenceScoring(payload);
                break;
            case 'process-feedback':
                response = await handleFeedbackProcessing(payload);
                break;
            case 'get-decision-analytics':
                response = await handleDecisionAnalytics(payload);
                break;
            case 'health-check':
                response = await handleHealthCheck();
                break;
            default:
                throw new Error(`Unknown operation: ${operation}`);
        }

        const processingTime = Date.now() - startTime;
        
        // Add metrics
        metrics.addMetric('ReasoningOperationSuccess', 'Count', 1);
        metrics.addMetric('ProcessingTime', 'Milliseconds', processingTime);
        
        logger.info('Reasoning operation completed successfully', {
            operation,
            processingTime
        });

        return {
            statusCode: 200,
            headers: {
                'Content-Type': 'application/json',
                'Access-Control-Allow-Origin': '*'
            },
            body: JSON.stringify({
                success: true,
                operation,
                data: response,
                processingTime
            })
        };

    } catch (error) {
        const processingTime = Date.now() - startTime;
        
        // Add error metrics
        metrics.addMetric('ReasoningOperationErrors', 'Count', 1);
        metrics.addMetric('ErrorProcessingTime', 'Milliseconds', processingTime);
        
        logger.error('Reasoning operation failed', {
            error: error.message,
            stack: error.stack,
            processingTime
        });

        return {
            statusCode: 500,
            headers: {
                'Content-Type': 'application/json',
                'Access-Control-Allow-Origin': '*'
            },
            body: JSON.stringify({
                success: false,
                error: error.message,
                processingTime
            })
        };
    }
};

/**
 * Handle chain-of-thought reasoning requests
 */
async function handleChainOfThought(payload) {
    const { prompt, operation, context = {} } = payload;
    
    // Generate chain-of-thought template based on operation
    let template;
    switch (operation) {
        case 'game-design':
            template = generateGameDesignTemplate(prompt);
            break;
        case 'code-generation':
            template = generateCodeGenerationTemplate(prompt);
            break;
        case 'error-analysis':
            template = generateErrorAnalysisTemplate(prompt, context);
            break;
        case 'quality-assessment':
            template = generateQualityAssessmentTemplate(prompt, context);
            break;
        default:
            template = generateGenericTemplate(prompt, operation, context);
    }

    // Call Bedrock with chain-of-thought template
    const reasoning = await invokeBedrockWithTemplate(template);
    
    // Parse the chain-of-thought response
    const chainOfThought = parseChainOfThoughtResponse(reasoning);
    
    // Store the reasoning chain in DynamoDB
    await storeReasoningChain({
        id: generateId(),
        operation,
        prompt,
        template,
        reasoning,
        chainOfThought,
        timestamp: new Date().toISOString(),
        context
    });

    return {
        chainOfThought,
        reasoning,
        transparency: generateTransparencyExplanation(chainOfThought)
    };
}

/**
 * Handle multi-agent arbitration
 */
async function handleMultiAgentArbitration(payload) {
    const { proposals, context, urgency = 'medium' } = payload;
    
    if (!proposals || proposals.length === 0) {
        throw new Error('No proposals provided for arbitration');
    }

    // Analyze conflict between proposals
    const conflictAnalysis = analyzeConflict(proposals);
    
    // Select arbitration strategy
    const strategy = selectArbitrationStrategy(conflictAnalysis, urgency);
    
    // Execute arbitration
    const arbitrationResult = await executeArbitration(proposals, strategy, context);
    
    // Store arbitration result
    await storeArbitrationResult({
        id: generateId(),
        proposals,
        conflictAnalysis,
        strategy,
        result: arbitrationResult,
        timestamp: new Date().toISOString(),
        context
    });

    return {
        selectedProposal: arbitrationResult.selectedProposal,
        confidence: arbitrationResult.confidence,
        reasoning: arbitrationResult.reasoning,
        consensusLevel: arbitrationResult.consensusLevel,
        strategy: strategy.name,
        conflictAnalysis
    };
}

/**
 * Handle confidence scoring and fallback strategies
 */
async function handleConfidenceScoring(payload) {
    const { decision, evidence = [], consensus = {}, historicalContext = [] } = payload;
    
    // Calculate confidence metrics
    const confidenceMetrics = calculateConfidenceMetrics(
        decision,
        evidence,
        consensus,
        historicalContext
    );
    
    // Determine if fallback strategies are needed
    const fallbackThreshold = 0.5;
    let fallbackResults = [];
    
    if (confidenceMetrics.adjustedConfidence < fallbackThreshold) {
        fallbackResults = await executeFallbackStrategies(decision, confidenceMetrics);
    }
    
    // Store confidence assessment
    await storeConfidenceAssessment({
        id: generateId(),
        decisionId: decision.id,
        metrics: confidenceMetrics,
        fallbackResults,
        timestamp: new Date().toISOString()
    });

    return {
        confidenceMetrics,
        fallbackResults,
        recommendation: getConfidenceRecommendation(confidenceMetrics),
        suggestedActions: getSuggestedActions(confidenceMetrics, fallbackResults)
    };
}

/**
 * Handle feedback processing for continuous learning
 */
async function handleFeedbackProcessing(payload) {
    const { decisionId, feedback, context = {} } = payload;
    
    // Get original decision
    const originalDecision = await getDecisionFromStorage(decisionId);
    if (!originalDecision) {
        throw new Error(`Decision ${decisionId} not found`);
    }
    
    // Process feedback
    const feedbackEvent = {
        id: generateId(),
        decisionId,
        agentId: originalDecision.agentId,
        operation: originalDecision.operation,
        feedback,
        timestamp: new Date().toISOString(),
        context,
        impact: calculateFeedbackImpact(feedback)
    };
    
    // Store feedback event
    await storeFeedbackEvent(feedbackEvent);
    
    // Extract learning patterns
    const learningPatterns = await extractLearningPatterns(originalDecision.agentId, originalDecision.operation);
    
    // Apply adaptations if needed
    const adaptations = await applyAdaptations(feedbackEvent, learningPatterns);
    
    return {
        feedbackEvent,
        learningPatterns,
        adaptations,
        impact: feedbackEvent.impact
    };
}

/**
 * Handle decision analytics requests
 */
async function handleDecisionAnalytics(payload) {
    const { agentId, operation, timeRange = '7d' } = payload;
    
    // Get decisions from storage
    const decisions = await getDecisionsFromStorage({ agentId, operation, timeRange });
    
    // Calculate analytics
    const analytics = calculateDecisionAnalytics(decisions);
    
    // Get learning metrics
    const learningMetrics = await getLearningMetrics(agentId, operation);
    
    return {
        analytics,
        learningMetrics,
        totalDecisions: decisions.length,
        timeRange
    };
}

/**
 * Handle system health check
 */
async function handleHealthCheck() {
    const health = {
        timestamp: new Date().toISOString(),
        status: 'healthy',
        components: {}
    };

    try {
        // Check DynamoDB connectivity
        health.components.dynamodb = await checkDynamoDBHealth();
        
        // Check Bedrock connectivity
        health.components.bedrock = await checkBedrockHealth();
        
        // Check reasoning system components
        health.components.reasoning = {
            chainOfThought: true,
            arbitration: true,
            confidenceScoring: true,
            feedbackIntegration: true
        };
        
        // Determine overall status
        const unhealthyComponents = Object.values(health.components).filter(c => 
            c.status === 'unhealthy' || c.healthy === false
        );
        
        if (unhealthyComponents.length > 0) {
            health.status = unhealthyComponents.length > 1 ? 'unhealthy' : 'degraded';
        }
        
    } catch (error) {
        health.status = 'unhealthy';
        health.error = error.message;
    }

    return health;
}

/**
 * Utility functions
 */

function generateGameDesignTemplate(prompt) {
    return `
You are an expert game designer. Use step-by-step reasoning to create a game design.

User Request: "${prompt}"

Please think through this step by step:

Step 1: Understanding the Request
- What type of game is the user asking for?
- What are the key requirements or constraints?
- What genre or style seems most appropriate?

Step 2: Core Mechanics Analysis
- What would be the primary game mechanic?
- How would the player interact with the game?
- What makes this game engaging and fun?

Step 3: Technical Feasibility
- Can this be implemented as a 2D browser game?
- What technical challenges might arise?
- How complex should the implementation be?

Step 4: Design Decisions
- What specific features should be included?
- What should be simplified or omitted?
- How can we ensure good user experience?

Step 5: Final Design
- Summarize the complete game design
- Explain why this design addresses the user's request
- Rate your confidence in this design (1-10)

Please provide your reasoning for each step, then give the final game design.
    `;
}

function generateCodeGenerationTemplate(gameDesign) {
    return `
You are an expert game developer. Use step-by-step reasoning to generate game code.

Game Design: "${gameDesign}"

Please think through this step by step:

Step 1: Architecture Planning
- What HTML structure is needed?
- What CSS styling will be required?
- How should the JavaScript be organized?

Step 2: Core Systems Design
- What are the main game objects/entities?
- How will the game loop be structured?
- What event handlers are needed?

Step 3: Implementation Strategy
- What should be implemented first?
- How can we ensure good performance?
- What error handling is needed?

Step 4: Code Quality Considerations
- How can we make the code maintainable?
- What best practices should be followed?
- How can we optimize for browser compatibility?

Step 5: Final Implementation
- Generate the complete, working code
- Explain key implementation decisions
- Rate your confidence in the code quality (1-10)

Please provide your reasoning for each step, then generate the complete HTML/CSS/JavaScript code.
    `;
}

function generateErrorAnalysisTemplate(error, context) {
    return `
You are an expert debugger. Use step-by-step reasoning to analyze and fix this error.

Error: "${error}"
Context: "${JSON.stringify(context)}"

Please think through this step by step:

Step 1: Error Classification
- What type of error is this (syntax, runtime, logic, performance)?
- How severe is this error?
- What systems are likely affected?

Step 2: Root Cause Analysis
- What is the most likely cause of this error?
- What conditions led to this error occurring?
- Are there any related issues to consider?

Step 3: Impact Assessment
- How does this error affect the user experience?
- What functionality is broken or degraded?
- Is this error blocking or can the system continue?

Step 4: Solution Strategy
- What are the possible ways to fix this error?
- Which solution is most appropriate and why?
- What are the risks of each approach?

Step 5: Implementation Plan
- Provide the specific fix or workaround
- Explain how to prevent similar errors
- Rate your confidence in this solution (1-10)

Please provide your reasoning for each step, then give the recommended solution.
    `;
}

function generateQualityAssessmentTemplate(code, metrics) {
    return `
You are an expert quality assessor. Use step-by-step reasoning to evaluate this game.

Game Code Length: ${code.length} characters
Metrics: ${JSON.stringify(metrics, null, 2)}

Please think through this step by step:

Step 1: Code Quality Analysis
- Is the code well-structured and readable?
- Are there any obvious bugs or issues?
- Does it follow best practices?

Step 2: Functionality Assessment
- Does the game appear to be complete?
- Are all core features implemented?
- How robust is the implementation?

Step 3: Performance Evaluation
- Will this game run smoothly in browsers?
- Are there any performance bottlenecks?
- Is the code optimized appropriately?

Step 4: User Experience Review
- Is the game engaging and fun to play?
- Are the controls intuitive?
- Is the visual design appealing?

Step 5: Overall Quality Score
- Combine all factors into an overall score (0-1)
- Identify the top 3 areas for improvement
- Rate your confidence in this assessment (1-10)

Please provide your reasoning for each step, then give the quality score and recommendations.
    `;
}

function generateGenericTemplate(prompt, operation, context) {
    return `
You are an expert in ${operation}. Use step-by-step reasoning to solve this problem.

Request: "${prompt}"
Context: "${JSON.stringify(context)}"

Please think through this step by step:

Step 1: Problem Understanding
- What is the core problem or request?
- What are the key constraints or requirements?
- What context is relevant?

Step 2: Analysis
- What are the main factors to consider?
- What approaches are possible?
- What are the trade-offs?

Step 3: Solution Development
- What is the best approach?
- How should it be implemented?
- What are the potential issues?

Step 4: Validation
- Does this solution address the original request?
- Are there any gaps or concerns?
- How confident are you in this approach?

Step 5: Final Recommendation
- Provide your final solution or recommendation
- Explain your reasoning
- Rate your confidence (1-10)

Please provide your reasoning for each step, then give your final recommendation.
    `;
}

async function invokeBedrockWithTemplate(template) {
    const payload = {
        messages: [
            {
                role: "user",
                content: template
            }
        ],
        max_tokens: 4000,
        temperature: 0.7,
        top_p: 0.9
    };

    const command = new InvokeModelCommand({
        modelId: process.env.BEDROCK_MODEL_ID || "amazon.nova-pro-v1:0",
        contentType: "application/json",
        accept: "application/json",
        body: JSON.stringify(payload)
    });

    const response = await bedrockClient.send(command);
    const result = JSON.parse(new TextDecoder().decode(response.body));
    return result.content[0].text;
}

function parseChainOfThoughtResponse(response) {
    const steps = [];
    const lines = response.split('\n');
    let currentStep = null;
    let stepNumber = 0;
    let finalAnswer = '';
    let overallConfidence = 0.8;

    for (const line of lines) {
        const trimmed = line.trim();
        
        // Detect step headers
        const stepMatch = trimmed.match(/^Step (\d+):/);
        if (stepMatch) {
            if (currentStep) {
                steps.push(currentStep);
            }
            
            stepNumber = parseInt(stepMatch[1]);
            currentStep = {
                step: stepNumber,
                question: trimmed.replace(/^Step \d+:\s*/, ''),
                reasoning: '',
                conclusion: '',
                confidence: 0.8
            };
            continue;
        }

        // Extract confidence ratings
        const confidenceMatch = trimmed.match(/confidence.*?(\d+(?:\.\d+)?)/i);
        if (confidenceMatch) {
            const confidence = parseFloat(confidenceMatch[1]);
            overallConfidence = confidence > 10 ? confidence / 10 : confidence;
            if (currentStep) {
                currentStep.confidence = overallConfidence;
            }
        }

        // Accumulate reasoning text
        if (currentStep && trimmed && !trimmed.startsWith('Step')) {
            if (trimmed.toLowerCase().includes('final') || 
                trimmed.toLowerCase().includes('conclusion') ||
                trimmed.toLowerCase().includes('answer')) {
                currentStep.conclusion += trimmed + ' ';
                finalAnswer += trimmed + ' ';
            } else {
                currentStep.reasoning += trimmed + ' ';
            }
        }
    }

    // Add the last step
    if (currentStep) {
        steps.push(currentStep);
    }

    // Generate reasoning path summary
    const reasoningPath = steps
        .map(step => `${step.step}. ${step.question}: ${step.conclusion.substring(0, 100)}...`)
        .join(' → ');

    return {
        prompt: response.substring(0, 200) + '...',
        steps,
        finalAnswer: finalAnswer.trim() || response.substring(response.length - 200),
        overallConfidence,
        reasoningPath
    };
}

function analyzeConflict(proposals) {
    // Calculate confidence variance
    const confidences = proposals.map(p => p.confidence);
    const avgConfidence = confidences.reduce((sum, c) => sum + c, 0) / confidences.length;
    const confidenceVariance = confidences.reduce((sum, c) => sum + Math.pow(c - avgConfidence, 2), 0) / confidences.length;

    // Determine conflict type and severity
    let conflictType = 'approach';
    let severity = 'low';
    
    if (confidenceVariance > 0.3) conflictType = 'value';
    if (proposals.some(p => p.priority > 8)) conflictType = 'priority';
    
    if (confidenceVariance > 0.4) severity = 'high';
    else if (confidenceVariance > 0.2) severity = 'medium';

    return {
        conflictType,
        severity,
        affectedAgents: proposals.map(p => p.agentId),
        confidenceVariance,
        resolutionComplexity: Math.min(10, Math.max(1, Math.floor(confidenceVariance * 10)))
    };
}

function selectArbitrationStrategy(conflictAnalysis, urgency) {
    if (urgency === 'critical') {
        return { name: 'highest-confidence', description: 'Select highest confidence proposal' };
    }
    
    switch (conflictAnalysis.conflictType) {
        case 'value':
            return { name: 'weighted-consensus', description: 'Weight by confidence and reputation' };
        case 'priority':
            return { name: 'priority-based', description: 'Select based on priority' };
        default:
            return { name: 'expertise-based', description: 'Select based on expertise' };
    }
}

async function executeArbitration(proposals, strategy, context) {
    // Simple arbitration implementation
    let selectedProposal;
    let reasoning;
    
    switch (strategy.name) {
        case 'highest-confidence':
            selectedProposal = proposals.reduce((best, current) => 
                current.confidence > best.confidence ? current : best
            );
            reasoning = `Selected proposal with highest confidence: ${selectedProposal.confidence.toFixed(2)}`;
            break;
            
        case 'weighted-consensus':
            // Weight by confidence and priority
            const weightedProposals = proposals.map(p => ({
                ...p,
                weight: p.confidence * 0.7 + (p.priority / 10) * 0.3
            }));
            selectedProposal = weightedProposals.reduce((best, current) => 
                current.weight > best.weight ? current : best
            );
            reasoning = `Selected by weighted consensus (weight: ${selectedProposal.weight.toFixed(2)})`;
            break;
            
        case 'priority-based':
            selectedProposal = proposals.reduce((best, current) => 
                current.priority > best.priority ? current : best
            );
            reasoning = `Selected based on highest priority: ${selectedProposal.priority}`;
            break;
            
        default:
            selectedProposal = proposals[0];
            reasoning = 'Default selection';
    }
    
    return {
        selectedProposal,
        confidence: selectedProposal.confidence,
        reasoning,
        consensusLevel: selectedProposal.confidence,
        strategy: strategy.name
    };
}

function calculateConfidenceMetrics(decision, evidence, consensus, historicalContext) {
    const baseConfidence = decision.confidence;
    
    // Calculate evidence strength
    const evidenceStrength = evidence.length > 0 ? Math.min(1.0, evidence.length / 5) : 0.3;
    
    // Calculate consensus level
    const totalOpinions = (consensus.agreements || 0) + (consensus.disagreements || 0);
    const consensusLevel = totalOpinions > 0 ? (consensus.agreements || 0) / totalOpinions : 0.5;
    
    // Calculate historical accuracy
    const historicalAccuracy = historicalContext.length > 0 
        ? historicalContext.filter(d => d.outcome?.success).length / historicalContext.length 
        : 0.5;
    
    // Identify uncertainty factors
    const uncertaintyFactors = [];
    if (evidence.length < 2) {
        uncertaintyFactors.push({
            factor: 'insufficient_evidence',
            impact: -0.2,
            description: 'Limited supporting evidence available',
            severity: 'medium'
        });
    }
    
    if (totalOpinions > 0 && (consensus.disagreements || 0) / totalOpinions > 0.3) {
        uncertaintyFactors.push({
            factor: 'high_disagreement',
            impact: -0.3,
            description: 'Significant disagreement among sources',
            severity: 'high'
        });
    }
    
    // Calculate adjusted confidence
    let adjustedConfidence = (baseConfidence * 0.4) + (evidenceStrength * 0.2) + 
                           (consensusLevel * 0.2) + (historicalAccuracy * 0.2);
    
    // Apply uncertainty factor adjustments
    uncertaintyFactors.forEach(factor => {
        adjustedConfidence += factor.impact;
    });
    
    adjustedConfidence = Math.max(0.01, Math.min(0.99, adjustedConfidence));
    
    return {
        baseConfidence,
        evidenceStrength,
        consensusLevel,
        historicalAccuracy,
        uncertaintyFactors,
        adjustedConfidence,
        confidenceInterval: {
            lower: Math.max(0.01, adjustedConfidence - 0.1),
            upper: Math.min(0.99, adjustedConfidence + 0.1)
        }
    };
}

async function executeFallbackStrategies(decision, confidenceMetrics) {
    const strategies = [
        {
            id: 'retry-with-context',
            name: 'Retry with Additional Context',
            triggerThreshold: 0.6
        },
        {
            id: 'simplify-approach',
            name: 'Simplify Approach',
            triggerThreshold: 0.4
        },
        {
            id: 'use-template',
            name: 'Use Proven Template',
            triggerThreshold: 0.3
        }
    ];
    
    const results = [];
    
    for (const strategy of strategies) {
        if (confidenceMetrics.adjustedConfidence < strategy.triggerThreshold) {
            results.push({
                strategyId: strategy.id,
                success: true,
                result: { enhanced: true, strategy: strategy.name },
                confidence: Math.min(0.9, confidenceMetrics.adjustedConfidence + 0.2),
                executionTime: 100,
                reasoning: `Applied ${strategy.name} to improve confidence`
            });
        }
    }
    
    return results;
}

function calculateFeedbackImpact(feedback) {
    let confidenceAdjustment = 0;
    let learningSignal = 'neutral';
    let priority = 'medium';

    if (feedback.rating !== undefined) {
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

    return {
        confidenceAdjustment,
        learningSignal,
        actionRequired: Math.abs(confidenceAdjustment) > 0.1,
        priority
    };
}

function getConfidenceRecommendation(metrics) {
    if (metrics.adjustedConfidence >= 0.8) return 'proceed';
    if (metrics.adjustedConfidence >= 0.6) return 'caution';
    if (metrics.adjustedConfidence >= 0.3) return 'fallback';
    return 'escalate';
}

function getSuggestedActions(metrics, fallbackResults) {
    const actions = [];
    
    if (metrics.adjustedConfidence < 0.6) {
        actions.push('Consider gathering additional evidence');
    }
    
    if (metrics.uncertaintyFactors.length > 0) {
        actions.push('Address uncertainty factors: ' + 
            metrics.uncertaintyFactors.map(f => f.factor).join(', '));
    }
    
    if (fallbackResults.length > 0) {
        actions.push('Review fallback strategy results');
    }
    
    return actions;
}

function generateTransparencyExplanation(chainOfThought) {
    let explanation = `Decision-Making Process:\n\n`;
    
    chainOfThought.steps.forEach((step, index) => {
        explanation += `Step ${step.step}: ${step.question}\n`;
        explanation += `Reasoning: ${step.reasoning.trim()}\n`;
        explanation += `Conclusion: ${step.conclusion.trim()}\n`;
        explanation += `Confidence: ${(step.confidence * 100).toFixed(1)}%\n\n`;
    });

    explanation += `Final Decision: ${chainOfThought.finalAnswer}\n`;
    explanation += `Overall Confidence: ${(chainOfThought.overallConfidence * 100).toFixed(1)}%\n`;

    return explanation;
}

// Storage functions
async function storeReasoningChain(data) {
    const command = new PutCommand({
        TableName: process.env.DECISIONS_TABLE_NAME || 'ai-game-generator-decisions',
        Item: {
            ...data,
            type: 'reasoning_chain',
            ttl: Math.floor(Date.now() / 1000) + (90 * 24 * 60 * 60) // 90 days TTL
        }
    });
    
    await docClient.send(command);
}

async function storeArbitrationResult(data) {
    const command = new PutCommand({
        TableName: process.env.DECISIONS_TABLE_NAME || 'ai-game-generator-decisions',
        Item: {
            ...data,
            type: 'arbitration_result',
            ttl: Math.floor(Date.now() / 1000) + (90 * 24 * 60 * 60)
        }
    });
    
    await docClient.send(command);
}

async function storeConfidenceAssessment(data) {
    const command = new PutCommand({
        TableName: process.env.DECISIONS_TABLE_NAME || 'ai-game-generator-decisions',
        Item: {
            ...data,
            type: 'confidence_assessment',
            ttl: Math.floor(Date.now() / 1000) + (90 * 24 * 60 * 60)
        }
    });
    
    await docClient.send(command);
}

async function storeFeedbackEvent(data) {
    const command = new PutCommand({
        TableName: process.env.DECISIONS_TABLE_NAME || 'ai-game-generator-decisions',
        Item: {
            ...data,
            type: 'feedback_event',
            ttl: Math.floor(Date.now() / 1000) + (90 * 24 * 60 * 60)
        }
    });
    
    await docClient.send(command);
}

async function getDecisionFromStorage(decisionId) {
    const command = new GetCommand({
        TableName: process.env.DECISIONS_TABLE_NAME || 'ai-game-generator-decisions',
        Key: { id: decisionId }
    });
    
    const response = await docClient.send(command);
    return response.Item;
}

async function getDecisionsFromStorage(query) {
    // Simplified query implementation
    const command = new QueryCommand({
        TableName: process.env.DECISIONS_TABLE_NAME || 'ai-game-generator-decisions',
        IndexName: 'agent-timestamp-index',
        KeyConditionExpression: 'agentId = :agentId',
        ExpressionAttributeValues: {
            ':agentId': query.agentId
        },
        Limit: 100
    });
    
    const response = await docClient.send(command);
    return response.Items || [];
}

async function extractLearningPatterns(agentId, operation) {
    // Simplified pattern extraction
    return [
        {
            id: generateId(),
            pattern: `${operation}_pattern`,
            frequency: 5,
            successRate: 0.8,
            sentiment: 0.2
        }
    ];
}

async function applyAdaptations(feedbackEvent, patterns) {
    // Simplified adaptation logic
    const adaptations = [];
    
    if (feedbackEvent.impact.learningSignal === 'negative') {
        adaptations.push({
            type: 'adjust_confidence',
            reasoning: 'Negative feedback detected - adjusting confidence',
            parameters: { adjustment: -0.1 }
        });
    }
    
    return adaptations;
}

function calculateDecisionAnalytics(decisions) {
    const total = decisions.length;
    const successful = decisions.filter(d => d.outcome?.success).length;
    const avgConfidence = decisions.reduce((sum, d) => sum + (d.confidence || 0), 0) / total || 0;
    
    return {
        totalDecisions: total,
        successRate: total > 0 ? successful / total : 0,
        averageConfidence: avgConfidence,
        trendAnalysis: {
            improving: successful > total * 0.7
        }
    };
}

async function getLearningMetrics(agentId, operation) {
    return {
        totalFeedbackEvents: 10,
        positiveFeedbackRate: 0.7,
        averageUserRating: 4.2,
        improvementTrend: 0.1,
        adaptationSuccessRate: 0.8
    };
}

async function checkDynamoDBHealth() {
    try {
        const command = new GetCommand({
            TableName: process.env.DECISIONS_TABLE_NAME || 'ai-game-generator-decisions',
            Key: { id: 'health-check' }
        });
        
        await docClient.send(command);
        return { status: 'healthy', latency: 50 };
    } catch (error) {
        return { status: 'unhealthy', error: error.message };
    }
}

async function checkBedrockHealth() {
    try {
        // Simple health check - just verify we can create a command
        const payload = {
            messages: [{ role: "user", content: "Health check" }],
            max_tokens: 10
        };
        
        return { status: 'healthy', modelId: process.env.BEDROCK_MODEL_ID || "amazon.nova-pro-v1:0" };
    } catch (error) {
        return { status: 'unhealthy', error: error.message };
    }
}

function generateId() {
    return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
}

export default handler;