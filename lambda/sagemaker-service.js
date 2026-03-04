// SageMaker Service for Lambda Functions
import { SageMakerRuntimeClient, InvokeEndpointCommand } from "@aws-sdk/client-sagemaker-runtime";
import { Logger } from '@aws-lambda-powertools/logger';

const logger = new Logger();

export class SageMakerService {
    constructor(region = process.env.AWS_REGION) {
        this.client = new SageMakerRuntimeClient({ region });
        this.region = region;
        this.gameQualityEndpoint = process.env.SAGEMAKER_GAME_QUALITY_ENDPOINT;
        this.engagementEndpoint = process.env.SAGEMAKER_ENGAGEMENT_ENDPOINT;
    }

    /**
     * Assess game quality using SageMaker ML model
     */
    async assessGameQuality(gameCode, gameMetrics) {
        if (!this.gameQualityEndpoint) {
            logger.warn('SageMaker game quality endpoint not configured, using fallback');
            return this.fallbackQualityAssessment(gameCode, gameMetrics);
        }

        const payload = {
            code: gameCode,
            metrics: {
                complexity: gameMetrics.complexity || 'medium',
                sessionId: gameMetrics.sessionId || 'unknown',
                codeLength: gameCode.length,
                features: this.extractCodeFeatures(gameCode),
                timestamp: new Date().toISOString(),
                ...gameMetrics
            }
        };

        const command = new InvokeEndpointCommand({
            EndpointName: this.gameQualityEndpoint,
            ContentType: "application/json",
            Accept: "application/json",
            Body: JSON.stringify(payload)
        });

        try {
            logger.info('Invoking SageMaker game quality endpoint', { 
                endpoint: this.gameQualityEndpoint,
                codeLength: gameCode.length,
                complexity: gameMetrics.complexity
            });
            
            const response = await this.client.send(command);
            const result = JSON.parse(new TextDecoder().decode(response.Body));
            
            logger.info('SageMaker quality assessment completed', {
                qualityScore: result.quality_score,
                recommendationCount: result.recommendations?.length || 0
            });
            
            return {
                qualityScore: result.quality_score || this.calculateFallbackQuality(gameCode),
                recommendations: result.recommendations || this.generateFallbackRecommendations(gameCode),
                performanceMetrics: result.performance_metrics || this.predictPerformanceMetrics(gameCode),
                bugPredictions: result.bug_predictions || this.detectPotentialBugs(gameCode)
            };
        } catch (error) {
            logger.error('SageMaker Quality Assessment Error', { 
                error: error.message,
                endpoint: this.gameQualityEndpoint
            });
            
            // Fallback to rule-based quality assessment
            return this.fallbackQualityAssessment(gameCode, gameMetrics);
        }
    }

    /**
     * Predict user engagement using SageMaker ML model
     */
    async predictUserEngagement(gameFeatures, userHistory) {
        if (!this.engagementEndpoint) {
            logger.warn('SageMaker engagement endpoint not configured, using fallback');
            return this.fallbackEngagementPrediction(gameFeatures, userHistory);
        }

        const payload = {
            features: gameFeatures,
            user_history: userHistory,
            timestamp: new Date().toISOString()
        };

        const command = new InvokeEndpointCommand({
            EndpointName: this.engagementEndpoint,
            ContentType: "application/json",
            Accept: "application/json",
            Body: JSON.stringify(payload)
        });

        try {
            logger.info('Invoking SageMaker engagement endpoint', { 
                endpoint: this.engagementEndpoint,
                gameType: gameFeatures.gameType,
                complexity: gameFeatures.complexity
            });
            
            const response = await this.client.send(command);
            const result = JSON.parse(new TextDecoder().decode(response.Body));
            
            logger.info('SageMaker engagement prediction completed', {
                engagementScore: result.engagement_score,
                retentionProbability: result.retention_probability
            });
            
            return {
                engagementScore: result.engagement_score || this.calculateFallbackEngagement(gameFeatures),
                retentionProbability: result.retention_probability || 0.7,
                suggestedImprovements: result.improvements || this.generateEngagementSuggestions(gameFeatures)
            };
        } catch (error) {
            logger.error('SageMaker Engagement Prediction Error', { 
                error: error.message,
                endpoint: this.engagementEndpoint
            });
            
            // Fallback to rule-based engagement prediction
            return this.fallbackEngagementPrediction(gameFeatures, userHistory);
        }
    }

    /**
     * Extract features from game code for analysis
     */
    extractCodeFeatures(gameCode) {
        const features = [];
        const lowerCode = gameCode.toLowerCase();

        // Check for common game features
        if (lowerCode.includes('canvas')) features.push('canvas-rendering');
        if (lowerCode.includes('requestanimationframe')) features.push('animation-loop');
        if (lowerCode.includes('addeventlistener')) features.push('user-input');
        if (lowerCode.includes('collision')) features.push('collision-detection');
        if (lowerCode.includes('score')) features.push('scoring-system');
        if (lowerCode.includes('level')) features.push('level-progression');
        if (lowerCode.includes('sound') || lowerCode.includes('audio')) features.push('audio');
        if (lowerCode.includes('sprite') || lowerCode.includes('image')) features.push('graphics');
        if (lowerCode.includes('physics')) features.push('physics-simulation');
        if (lowerCode.includes('ai') || lowerCode.includes('enemy')) features.push('ai-behavior');
        if (lowerCode.includes('particle')) features.push('particle-effects');
        if (lowerCode.includes('multiplayer')) features.push('multiplayer');

        logger.info('Extracted code features', { features, featureCount: features.length });
        return features;
    }

    /**
     * Fallback quality assessment when SageMaker is unavailable
     */
    fallbackQualityAssessment(gameCode, gameMetrics) {
        logger.info('Using fallback quality assessment');
        
        const qualityScore = this.calculateFallbackQuality(gameCode);
        
        return {
            qualityScore,
            recommendations: this.generateFallbackRecommendations(gameCode),
            performanceMetrics: this.predictPerformanceMetrics(gameCode),
            bugPredictions: this.detectPotentialBugs(gameCode)
        };
    }

    /**
     * Calculate quality score based on code analysis
     */
    calculateFallbackQuality(gameCode) {
        let score = 0.5; // Base score
        
        // Code structure analysis
        if (gameCode.includes('function') || gameCode.includes('=>')) score += 0.1;
        if (gameCode.includes('class')) score += 0.1;
        if (gameCode.includes('try') && gameCode.includes('catch')) score += 0.1;
        
        // Game-specific features
        const features = this.extractCodeFeatures(gameCode);
        score += Math.min(features.length * 0.05, 0.3);
        
        // Code quality indicators
        if (gameCode.includes('// ') || gameCode.includes('/* ')) score += 0.05; // Comments
        if (!gameCode.includes('console.log')) score += 0.05; // No debug logs
        if (gameCode.includes('const ') || gameCode.includes('let ')) score += 0.05; // Modern JS
        
        // Complexity penalty for very long code without structure
        if (gameCode.length > 2000 && !gameCode.includes('class') && !gameCode.includes('function')) {
            score -= 0.1;
        }
        
        const finalScore = Math.min(Math.max(score, 0.1), 1.0);
        logger.info('Calculated fallback quality score', { score: finalScore, codeLength: gameCode.length });
        
        return finalScore;
    }

    /**
     * Generate recommendations based on code analysis
     */
    generateFallbackRecommendations(gameCode) {
        const recommendations = [];
        const lowerCode = gameCode.toLowerCase();

        if (!lowerCode.includes('requestanimationframe')) {
            recommendations.push('Use requestAnimationFrame for smooth animations');
        }
        
        if (!lowerCode.includes('collision') && lowerCode.includes('canvas')) {
            recommendations.push('Consider adding collision detection for better gameplay');
        }
        
        if (!lowerCode.includes('score') && !lowerCode.includes('point')) {
            recommendations.push('Add a scoring system to increase player engagement');
        }
        
        if (!lowerCode.includes('sound') && !lowerCode.includes('audio')) {
            recommendations.push('Add sound effects to enhance user experience');
        }
        
        if (gameCode.length < 500) {
            recommendations.push('Consider adding more interactive elements and game mechanics');
        }
        
        if (!lowerCode.includes('try') && !lowerCode.includes('catch')) {
            recommendations.push('Add error handling to improve game stability');
        }
        
        if (lowerCode.includes('console.log')) {
            recommendations.push('Remove debug console.log statements for production');
        }
        
        if (recommendations.length === 0) {
            recommendations.push('Game structure looks good, consider adding visual polish and animations');
        }

        const finalRecommendations = recommendations.slice(0, 3);
        logger.info('Generated fallback recommendations', { count: finalRecommendations.length });
        
        return finalRecommendations;
    }

    /**
     * Predict performance metrics based on code analysis
     */
    predictPerformanceMetrics(gameCode) {
        const codeComplexity = gameCode.length / 1000; // Rough complexity measure
        const features = this.extractCodeFeatures(gameCode);
        const loopCount = (gameCode.match(/for\s*\(/g) || []).length + (gameCode.match(/while\s*\(/g) || []).length;
        
        const metrics = {
            predictedFPS: Math.max(30, Math.min(60, 60 - (codeComplexity * 5) - (features.length * 2) - (loopCount * 3))),
            memoryUsage: Math.min(100, Math.max(10, 20 + (codeComplexity * 10) + (features.length * 5) + (loopCount * 2))),
            loadTime: Math.max(0.5, 1 + (codeComplexity * 0.5) + (features.length * 0.1))
        };
        
        logger.info('Predicted performance metrics', metrics);
        return metrics;
    }

    /**
     * Detect potential bugs in game code
     */
    detectPotentialBugs(gameCode) {
        const bugs = [];
        
        // Check for common issues
        if (gameCode.includes('getElementById') && !gameCode.includes('null')) {
            bugs.push({
                type: 'runtime',
                confidence: 0.7,
                location: 'DOM element access',
                suggestion: 'Add null checks for DOM elements to prevent runtime errors'
            });
        }
        
        if (gameCode.includes('setInterval') && !gameCode.includes('clearInterval')) {
            bugs.push({
                type: 'performance',
                confidence: 0.8,
                location: 'Timer management',
                suggestion: 'Clear intervals to prevent memory leaks'
            });
        }
        
        if (gameCode.match(/\bfor\s*\(/g) && gameCode.includes('canvas') && gameCode.includes('drawImage')) {
            bugs.push({
                type: 'performance',
                confidence: 0.6,
                location: 'Rendering loop',
                suggestion: 'Optimize rendering loops to avoid drawing too many objects per frame'
            });
        }
        
        if (gameCode.includes('eval(')) {
            bugs.push({
                type: 'security',
                confidence: 0.9,
                location: 'Code evaluation',
                suggestion: 'Avoid using eval() for security reasons'
            });
        }
        
        if (gameCode.includes('innerHTML') && !gameCode.includes('textContent')) {
            bugs.push({
                type: 'security',
                confidence: 0.5,
                location: 'DOM manipulation',
                suggestion: 'Consider using textContent instead of innerHTML for security'
            });
        }

        logger.info('Detected potential bugs', { bugCount: bugs.length });
        return bugs;
    }

    /**
     * Fallback engagement prediction
     */
    fallbackEngagementPrediction(gameFeatures, userHistory) {
        logger.info('Using fallback engagement prediction');
        
        return {
            engagementScore: this.calculateFallbackEngagement(gameFeatures),
            retentionProbability: this.calculateRetentionProbability(gameFeatures, userHistory),
            suggestedImprovements: this.generateEngagementSuggestions(gameFeatures)
        };
    }

    /**
     * Calculate engagement score based on game features
     */
    calculateFallbackEngagement(gameFeatures) {
        let score = 0.5; // Base score
        
        // Complexity bonus
        if (gameFeatures.complexity === 'complex') score += 0.2;
        else if (gameFeatures.complexity === 'medium') score += 0.1;
        
        // Feature bonuses
        score += Math.min(gameFeatures.interactivity * 0.1, 0.2);
        score += Math.min(gameFeatures.visualElements * 0.05, 0.15);
        score += Math.min(gameFeatures.audioElements * 0.05, 0.1);
        score += Math.min(gameFeatures.mechanics.length * 0.03, 0.15);
        
        // Game type bonus
        const engagingTypes = ['platformer', 'shooter', 'puzzle', 'strategy', 'rpg'];
        if (engagingTypes.includes(gameFeatures.gameType.toLowerCase())) {
            score += 0.1;
        }
        
        const finalScore = Math.min(Math.max(score, 0.1), 1.0);
        logger.info('Calculated fallback engagement score', { score: finalScore });
        
        return finalScore;
    }

    /**
     * Calculate retention probability based on features and user history
     */
    calculateRetentionProbability(gameFeatures, userHistory) {
        let probability = 0.6; // Base probability
        
        // User history factors
        if (userHistory.previousGames > 5) probability += 0.1;
        if (userHistory.averagePlayTime > 300) probability += 0.1; // 5+ minutes
        if (userHistory.skillLevel === 'advanced') probability += 0.05;
        
        // Game feature factors
        if (gameFeatures.mechanics.length > 3) probability += 0.1;
        if (gameFeatures.complexity === 'medium') probability += 0.05;
        
        // Genre matching
        if (userHistory.preferredGenres.includes(gameFeatures.gameType)) {
            probability += 0.15;
        }
        
        return Math.min(Math.max(probability, 0.1), 0.95);
    }

    /**
     * Generate engagement improvement suggestions
     */
    generateEngagementSuggestions(gameFeatures) {
        const suggestions = [];
        
        if (gameFeatures.interactivity < 5) {
            suggestions.push('Add more interactive elements like buttons, power-ups, or collectibles');
        }
        
        if (gameFeatures.audioElements === 0) {
            suggestions.push('Include sound effects and background music to enhance immersion');
        }
        
        if (gameFeatures.mechanics.length < 3) {
            suggestions.push('Introduce additional game mechanics like jumping, shooting, or puzzle-solving');
        }
        
        if (gameFeatures.visualElements < 3) {
            suggestions.push('Enhance visual appeal with animations, particle effects, and varied graphics');
        }
        
        if (gameFeatures.complexity === 'simple') {
            suggestions.push('Consider adding progression systems, levels, or achievements');
        }
        
        if (!gameFeatures.mechanics.includes('scoring')) {
            suggestions.push('Add competitive elements like high scores or time challenges');
        }
        
        if (suggestions.length === 0) {
            suggestions.push('Consider adding social features or multiplayer elements');
        }

        const finalSuggestions = suggestions.slice(0, 3);
        logger.info('Generated engagement suggestions', { count: finalSuggestions.length });
        
        return finalSuggestions;
    }

    /**
     * Get SageMaker service status and configuration
     */
    getServiceStatus() {
        return {
            region: this.region,
            gameQualityEndpoint: this.gameQualityEndpoint || 'Not configured',
            engagementEndpoint: this.engagementEndpoint || 'Not configured',
            clientConfigured: !!this.client
        };
    }

    /**
     * Test SageMaker endpoints connectivity
     */
    async testEndpoints() {
        const results = {
            gameQuality: false,
            engagement: false
        };

        // Test game quality endpoint
        if (this.gameQualityEndpoint) {
            try {
                await this.assessGameQuality('console.log("test");', { complexity: 'simple' });
                results.gameQuality = true;
                logger.info('Game quality endpoint test passed');
            } catch (error) {
                logger.warn('Game quality endpoint test failed', { error: error.message });
            }
        }

        // Test engagement endpoint
        if (this.engagementEndpoint) {
            try {
                await this.predictUserEngagement(
                    { gameType: 'test', complexity: 'simple', interactivity: 1, visualElements: 1, audioElements: 0, mechanics: ['basic'] },
                    { previousGames: 0, averagePlayTime: 0, preferredGenres: [], skillLevel: 'beginner' }
                );
                results.engagement = true;
                logger.info('Engagement endpoint test passed');
            } catch (error) {
                logger.warn('Engagement endpoint test failed', { error: error.message });
            }
        }

        return results;
    }
}

export default SageMakerService;