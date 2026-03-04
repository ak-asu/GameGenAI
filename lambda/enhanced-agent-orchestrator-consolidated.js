// Enhanced Agent Orchestrator - Consolidated Version
// Integrates Amazon Q, Custom Metrics, Monitoring, and Glue functionality

import { Logger } from '@aws-lambda-powertools/logger';
import { Tracer } from '@aws-lambda-powertools/tracer';
import { Metrics } from '@aws-lambda-powertools/metrics';
import NovaModelService from './nova-model-service.js';
import SageMakerService from './sagemaker-service.js';
import { BedrockAgentClient, InvokeAgentCommand } from "@aws-sdk/client-bedrock-agent";
import { QBusinessClient, ChatSyncCommand } from "@aws-sdk/client-qbusiness";
import { GlueClient, StartJobRunCommand, GetJobRunCommand } from "@aws-sdk/client-glue";
import { CloudWatchClient, PutMetricDataCommand } from "@aws-sdk/client-cloudwatch";
import { DynamoDBClient, PutItemCommand, GetItemCommand } from '@aws-sdk/client-dynamodb';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';

const logger = new Logger();
const tracer = new Tracer();
const metrics = new Metrics();

export class ConsolidatedAgentOrchestrator {
    constructor() {
        this.novaService = new NovaModelService();
        this.sagemakerService = new SageMakerService();
        this.bedrockAgent = new BedrockAgentClient({ region: process.env.AWS_REGION });
        this.qBusinessClient = new QBusinessClient({ region: process.env.AWS_REGION });
        this.glueClient = new GlueClient({ region: process.env.AWS_REGION });
        this.cloudWatchClient = new CloudWatchClient({ region: process.env.AWS_REGION });
        this.dynamodb = new DynamoDBClient({ region: process.env.AWS_REGION });
        this.s3 = new S3Client({ region: process.env.AWS_REGION });
        
        // Configuration
        this.amazonQConfig = {
            applicationId: process.env.AMAZON_Q_APPLICATION_ID,
            userId: process.env.AMAZON_Q_USER_ID || 'default-user'
        };
    }

    /**
     * Main handler for enhanced game generation with full AWS AI integration
     */
    @tracer.captureLambdaHandler()
    @logger.injectLambdaContext()
    @metrics.logMetrics()
    async generateGame(event) {
        const startTime = Date.now();
        logger.info('Consolidated Agent Orchestrator started', { event });
        
        try {
            // Add custom metrics
            this.publishCustomMetric('GameGenerationRequests', 1, 'Count');
            
            const { prompt, sessionId, complexity = 'medium', userId } = JSON.parse(event.body);
            
            // Step 1: Use Bedrock Agent for initial processing
            let agentResponse;
            try {
                agentResponse = await this.invokeBedrockAgent(prompt, sessionId);
            } catch (error) {
                logger.warn('Bedrock Agent unavailable, using Nova directly', { error: error.message });
                agentResponse = await this.novaService.routeToOptimalModel(prompt, complexity);
            }

            // Step 2: Generate game code using Nova models
            const gameCode = await this.generateGameCode(agentResponse, complexity);
            
            // Step 3: Quality assessment with SageMaker
            const qualityAssessment = await this.assessGameQuality(gameCode);
            
            // Step 4: Get Amazon Q suggestions for improvement
            const qSuggestions = await this.getAmazonQSuggestions(gameCode, { prompt, complexity });
            
            // Step 5: Apply improvements based on assessments
            const improvedGameCode = await this.applyQualityImprovements(gameCode, qualityAssessment, qSuggestions);
            
            // Step 6: Predict user engagement
            const engagementPrediction = await this.predictUserEngagement(improvedGameCode, userId);
            
            // Step 7: Save game session and trigger data processing
            await this.saveGameSession(sessionId, prompt, improvedGameCode, qualityAssessment, engagementPrediction);
            await this.triggerDataProcessing(sessionId, {
                prompt,
                gameCode: improvedGameCode,
                quality: qualityAssessment,
                engagement: engagementPrediction
            });
            
            const processingTime = Date.now() - startTime;
            
            // Step 8: Send comprehensive metrics
            await this.sendComprehensiveMetrics({
                processingTime,
                qualityScore: qualityAssessment.overallScore,
                engagementScore: engagementPrediction.score,
                complexity,
                modelUsed: agentResponse.modelUsed || 'nova-pro',
                success: true
            });
            
            return {
                statusCode: 200,
                headers: {
                    'Content-Type': 'application/json',
                    'Access-Control-Allow-Origin': '*'
                },
                body: JSON.stringify({
                    success: true,
                    sessionId,
                    gameCode: improvedGameCode,
                    quality: qualityAssessment,
                    engagement: engagementPrediction,
                    suggestions: qSuggestions,
                    processingTime,
                    message: 'Game generated successfully with AI enhancements!'
                })
            };
            
        } catch (error) {
            logger.error('Game generation failed', { error: error.message, stack: error.stack });
            
            const processingTime = Date.now() - startTime;
            await this.sendErrorMetrics(error, processingTime);
            
            // Return fallback game
            const fallbackGame = this.getFallbackGame();
            
            return {
                statusCode: 200,
                headers: {
                    'Content-Type': 'application/json',
                    'Access-Control-Allow-Origin': '*'
                },
                body: JSON.stringify({
                    success: false,
                    gameCode: fallbackGame,
                    error: error.message,
                    processingTime,
                    message: 'Generated fallback game due to processing error'
                })
            };
        }
    }

    /**
     * Invoke Bedrock Agent for initial processing
     */
    async invokeBedrockAgent(prompt, sessionId) {
        const command = new InvokeAgentCommand({
            agentId: process.env.BEDROCK_AGENT_ID,
            agentAliasId: process.env.BEDROCK_AGENT_ALIAS_ID,
            sessionId: sessionId,
            inputText: prompt,
            enableTrace: true
        });

        const response = await this.bedrockAgent.send(command);
        
        let completion = '';
        for await (const chunk of response.completion) {
            if (chunk.chunk?.bytes) {
                completion += new TextDecoder().decode(chunk.chunk.bytes);
            }
        }

        return {
            completion,
            modelUsed: 'bedrock-agent',
            sessionId: response.sessionId
        };
    }

    /**
     * Generate game code using Nova models
     */
    async generateGameCode(agentResponse, complexity) {
        const gameSpec = agentResponse.completion || agentResponse;
        
        const gamePrompt = `Based on this game specification: ${gameSpec}
        
Generate a complete HTML5 game with the following requirements:
- Self-contained HTML file with embedded CSS and JavaScript
- Canvas-based 2D graphics
- Proper game loop with requestAnimationFrame
- User input handling (keyboard/mouse)
- Game state management (start, playing, game over)
- Score system
- Responsive design
- Clean, commented code

Complexity level: ${complexity}
Return only the complete HTML code.`;

        return await this.novaService.routeToOptimalModel(gamePrompt, complexity);
    }

    /**
     * Get Amazon Q suggestions for game improvement
     */
    async getAmazonQSuggestions(gameCode, context) {
        if (!this.amazonQConfig.applicationId) {
            logger.warn('Amazon Q not configured, skipping suggestions');
            return { suggestions: [], confidence: 0 };
        }

        try {
            const prompt = this.buildAmazonQPrompt(gameCode, context);
            
            const command = new ChatSyncCommand({
                applicationId: this.amazonQConfig.applicationId,
                userId: this.amazonQConfig.userId,
                userMessage: prompt,
                clientToken: this.generateClientToken()
            });

            const response = await this.qBusinessClient.send(command);
            
            return {
                suggestions: this.extractActionableSuggestions(response.systemMessage || ''),
                confidence: this.calculateConfidenceScore(response.systemMessage || ''),
                conversationId: response.conversationId,
                messageId: response.systemMessageId
            };
            
        } catch (error) {
            logger.warn('Amazon Q suggestions failed', { error: error.message });
            return { suggestions: [], confidence: 0 };
        }
    }

    /**
     * Build enhanced prompt for Amazon Q
     */
    buildAmazonQPrompt(gameCode, context) {
        return `I have generated a browser-based 2D game and need expert advice for improvement.

Game Context:
- Original prompt: ${context.prompt}
- Complexity level: ${context.complexity}
- Code length: ${gameCode.length} characters

Game Code Preview:
${gameCode.substring(0, 1000)}...

Please provide specific, actionable advice for improving this game. Focus on:
1. Concrete implementation suggestions
2. Performance optimization tips
3. User experience improvements
4. Common pitfalls to avoid
5. Best practices for 2D browser games

Format your response with clear sections and actionable recommendations.`;
    }

    /**
     * Extract actionable suggestions from Amazon Q response
     */
    extractActionableSuggestions(message) {
        const suggestions = [];
        const lines = message.split('\n');
        
        const suggestionPatterns = [
            /^\d+\.\s*(.+)/,  // Numbered lists
            /^[-*]\s*(.+)/,   // Bullet points
            /(?:suggest|recommend|consider|try|implement|add|improve|optimize|use)\s+(.+)/gi
        ];
        
        lines.forEach(line => {
            const trimmedLine = line.trim();
            suggestionPatterns.forEach(pattern => {
                const match = trimmedLine.match(pattern);
                if (match && match[1]) {
                    const suggestion = match[1].trim();
                    if (suggestion.length > 10 && suggestion.length < 200) {
                        suggestions.push(suggestion);
                    }
                }
            });
        });
        
        return [...new Set(suggestions)].slice(0, 5);
    }

    /**
     * Calculate confidence score for Amazon Q response
     */
    calculateConfidenceScore(message) {
        if (!message || message.length < 50) return 0.1;
        
        const indicators = [
            /specific|concrete|actionable/gi,
            /implement|optimize|improve/gi,
            /performance|user experience|best practice/gi,
            /\d+\.|[-*]\s/g // Lists
        ];
        
        let score = 0.3; // Base score
        indicators.forEach(pattern => {
            const matches = message.match(pattern);
            if (matches) score += matches.length * 0.1;
        });
        
        return Math.min(score, 1.0);
    }

    /**
     * Assess game quality using SageMaker
     */
    async assessGameQuality(gameCode) {
        try {
            return await this.sagemakerService.assessGameQuality(gameCode, {
                codeLength: gameCode.length,
                complexity: this.analyzeCodeComplexity(gameCode)
            });
        } catch (error) {
            logger.warn('SageMaker quality assessment failed, using fallback', { error: error.message });
            return this.calculateFallbackQuality(gameCode);
        }
    }

    /**
     * Predict user engagement
     */
    async predictUserEngagement(gameCode, userId) {
        try {
            const gameFeatures = this.extractGameFeatures(gameCode);
            const userHistory = await this.getUserHistory(userId);
            return await this.sagemakerService.predictUserEngagement(gameFeatures, userHistory);
        } catch (error) {
            logger.warn('Engagement prediction failed, using fallback', { error: error.message });
            return { score: 0.7, confidence: 0.5, factors: ['fallback'] };
        }
    }

    /**
     * Apply quality improvements
     */
    async applyQualityImprovements(gameCode, qualityAssessment, qSuggestions) {
        if (qualityAssessment.overallScore > 0.8 && qSuggestions.suggestions.length === 0) {
            return gameCode; // Already high quality
        }

        const improvements = [];
        
        // Apply SageMaker recommendations
        if (qualityAssessment.recommendations) {
            improvements.push(...qualityAssessment.recommendations);
        }
        
        // Apply Amazon Q suggestions
        if (qSuggestions.suggestions && qSuggestions.confidence > 0.5) {
            improvements.push(...qSuggestions.suggestions.slice(0, 3));
        }

        if (improvements.length === 0) {
            return gameCode;
        }

        // Use Nova to apply improvements
        const improvementPrompt = `Improve this HTML5 game code by applying these specific suggestions:
${improvements.map((imp, i) => `${i + 1}. ${imp}`).join('\n')}

Original game code:
${gameCode}

Return the improved complete HTML code with the suggestions applied.`;

        try {
            const improvedCode = await this.novaService.invokeNovaPro(improvementPrompt);
            return improvedCode || gameCode;
        } catch (error) {
            logger.warn('Code improvement failed', { error: error.message });
            return gameCode;
        }
    }

    /**
     * Save game session to DynamoDB
     */
    async saveGameSession(sessionId, prompt, gameCode, quality, engagement) {
        const item = {
            sessionId: { S: sessionId },
            prompt: { S: prompt },
            gameCode: { S: gameCode },
            qualityScore: { N: quality.overallScore.toString() },
            engagementScore: { N: engagement.score.toString() },
            timestamp: { S: new Date().toISOString() },
            ttl: { N: Math.floor(Date.now() / 1000 + 30 * 24 * 60 * 60).toString() } // 30 days TTL
        };

        const command = new PutItemCommand({
            TableName: process.env.DYNAMODB_TABLE || 'ai-game-generator-sessions',
            Item: item
        });

        await this.dynamodb.send(command);
    }

    /**
     * Trigger AWS Glue data processing
     */
    async triggerDataProcessing(sessionId, gameData) {
        try {
            // Upload data to S3 for processing
            const s3Key = `game-data/${new Date().toISOString().split('T')[0]}/${sessionId}.json`;
            
            await this.s3.send(new PutObjectCommand({
                Bucket: process.env.S3_BUCKET || 'ai-game-generator-assets',
                Key: s3Key,
                Body: JSON.stringify(gameData),
                ContentType: 'application/json'
            }));

            // Start Glue job
            const command = new StartJobRunCommand({
                JobName: 'game-data-processor',
                Arguments: {
                    '--S3_INPUT_PATH': `s3://${process.env.S3_BUCKET}/${s3Key}`,
                    '--SESSION_ID': sessionId
                }
            });

            const response = await this.glueClient.send(command);
            logger.info('Glue job started', { jobRunId: response.JobRunId });
            
        } catch (error) {
            logger.warn('Data processing trigger failed', { error: error.message });
        }
    }

    /**
     * Publish custom metrics to CloudWatch
     */
    async publishCustomMetric(metricName, value, unit, dimensions = []) {
        try {
            const command = new PutMetricDataCommand({
                Namespace: 'AIGameGenerator/Agent',
                MetricData: [{
                    MetricName: metricName,
                    Value: value,
                    Unit: unit,
                    Dimensions: dimensions,
                    Timestamp: new Date()
                }]
            });

            await this.cloudWatchClient.send(command);
        } catch (error) {
            logger.warn('Failed to publish metric', { metricName, error: error.message });
        }
    }

    /**
     * Send comprehensive metrics
     */
    async sendComprehensiveMetrics(metricsData) {
        const metricPromises = [
            this.publishCustomMetric('ProcessingTime', metricsData.processingTime, 'Milliseconds'),
            this.publishCustomMetric('QualityScore', metricsData.qualityScore, 'None'),
            this.publishCustomMetric('EngagementScore', metricsData.engagementScore, 'None'),
            this.publishCustomMetric('SuccessfulGenerations', 1, 'Count')
        ];

        await Promise.allSettled(metricPromises);
    }

    /**
     * Send error metrics
     */
    async sendErrorMetrics(error, processingTime) {
        const metricPromises = [
            this.publishCustomMetric('ProcessingErrors', 1, 'Count'),
            this.publishCustomMetric('ErrorProcessingTime', processingTime, 'Milliseconds')
        ];

        await Promise.allSettled(metricPromises);
    }

    /**
     * Utility methods
     */
    generateClientToken() {
        return Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
    }

    analyzeCodeComplexity(gameCode) {
        const lines = gameCode.split('\n').length;
        const functions = (gameCode.match(/function\s+\w+/g) || []).length;
        const classes = (gameCode.match(/class\s+\w+/g) || []).length;
        
        if (lines > 500 || functions > 10 || classes > 3) return 'high';
        if (lines > 200 || functions > 5 || classes > 1) return 'medium';
        return 'low';
    }

    extractGameFeatures(gameCode) {
        return {
            hasAnimation: /requestAnimationFrame|setInterval/.test(gameCode),
            hasUserInput: /addEventListener|onclick|onkey/.test(gameCode),
            hasScoring: /score|points|level/.test(gameCode),
            hasSound: /Audio|sound|music/.test(gameCode),
            codeComplexity: this.analyzeCodeComplexity(gameCode),
            estimatedPlayTime: Math.min(Math.max(gameCode.length / 1000, 2), 30)
        };
    }

    async getUserHistory(userId) {
        if (!userId) return { gamesPlayed: 0, averageScore: 0, preferences: [] };
        
        try {
            const command = new GetItemCommand({
                TableName: process.env.DYNAMODB_TABLE || 'ai-game-generator-sessions',
                Key: { userId: { S: userId } }
            });
            
            const response = await this.dynamodb.send(command);
            return response.Item ? {
                gamesPlayed: parseInt(response.Item.gamesPlayed?.N || '0'),
                averageScore: parseFloat(response.Item.averageScore?.N || '0'),
                preferences: JSON.parse(response.Item.preferences?.S || '[]')
            } : { gamesPlayed: 0, averageScore: 0, preferences: [] };
        } catch (error) {
            return { gamesPlayed: 0, averageScore: 0, preferences: [] };
        }
    }

    calculateFallbackQuality(gameCode) {
        const features = this.extractGameFeatures(gameCode);
        let score = 0.5; // Base score
        
        if (features.hasAnimation) score += 0.1;
        if (features.hasUserInput) score += 0.1;
        if (features.hasScoring) score += 0.1;
        if (features.hasSound) score += 0.1;
        if (gameCode.length > 1000) score += 0.1;
        
        return {
            overallScore: Math.min(score, 1.0),
            recommendations: ['Add more interactive elements', 'Improve visual feedback'],
            confidence: 0.6
        };
    }

    getFallbackGame() {
        return `<!DOCTYPE html>
<html>
<head><title>Simple Game</title></head>
<body>
<canvas id="gameCanvas" width="800" height="600"></canvas>
<script>
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
let score = 0;

function gameLoop() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#0095DD';
    ctx.fillRect(50, 50, 100, 100);
    ctx.fillStyle = '#000';
    ctx.font = '20px Arial';
    ctx.fillText('Score: ' + score, 10, 30);
    requestAnimationFrame(gameLoop);
}

canvas.addEventListener('click', () => score++);
gameLoop();
</script>
</body>
</html>`;
    }

    /**
     * Health check for all integrated services
     */
    async healthCheck() {
        const checks = {
            nova: false,
            sagemaker: false,
            amazonQ: false,
            bedrock: false,
            glue: false,
            dynamodb: false,
            s3: false
        };

        try {
            // Test Nova service
            await this.novaService.getModelCapabilities();
            checks.nova = true;
        } catch (error) {
            logger.warn('Nova health check failed', { error: error.message });
        }

        try {
            // Test SageMaker service
            await this.sagemakerService.getServiceStatus();
            checks.sagemaker = true;
        } catch (error) {
            logger.warn('SageMaker health check failed', { error: error.message });
        }

        // Add other health checks...

        const healthyServices = Object.values(checks).filter(Boolean).length;
        const totalServices = Object.keys(checks).length;
        
        return {
            healthy: healthyServices >= totalServices * 0.7, // 70% threshold
            services: checks,
            healthyCount: healthyServices,
            totalCount: totalServices
        };
    }
}

// Lambda handler
export const handler = async (event) => {
    const orchestrator = new ConsolidatedAgentOrchestrator();
    
    // Handle different event types
    if (event.httpMethod === 'GET' && event.path === '/health') {
        const health = await orchestrator.healthCheck();
        return {
            statusCode: health.healthy ? 200 : 503,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(health)
        };
    }
    
    // Default to game generation
    return await orchestrator.generateGame(event);
};

export default ConsolidatedAgentOrchestrator;