// src/services/OptimizedNovaService.js
import { BedrockRuntimeClient, InvokeModelCommand } from "@aws-sdk/client-bedrock-runtime";
import CacheService from './CacheService.js';

class OptimizedNovaService {
    constructor() {
        this.client = new BedrockRuntimeClient({ region: process.env.AWS_REGION });
        this.cache = new CacheService();
        
        // Cost-optimized model routing based on complexity and cost
        this.modelCosts = {
            'amazon.nova-micro-v1:0': { inputCost: 0.000035, outputCost: 0.00014 }, // per 1K tokens
            'amazon.nova-lite-v1:0': { inputCost: 0.00006, outputCost: 0.00024 },
            'amazon.nova-pro-v1:0': { inputCost: 0.0008, outputCost: 0.0032 }
        };
        
        this.performanceMetrics = {
            totalRequests: 0,
            cacheHits: 0,
            totalCost: 0,
            avgResponseTime: 0
        };
    }

    // Advanced intelligent model selection with cost optimization
    selectOptimalModel(prompt, complexity = 'medium', maxCost = null, performanceTarget = 'balanced') {
        const promptLength = prompt.length;
        const estimatedTokens = Math.ceil(promptLength / 4); // Rough token estimation
        const estimatedOutputTokens = this.estimateOutputTokens(prompt, complexity);
        
        // Define complexity thresholds with enhanced logic
        const complexityFactors = {
            'simple': { 
                minModel: 'micro', 
                maxTokens: 1000,
                keywords: ['basic', 'simple', 'pong', 'snake', 'tic-tac-toe'],
                maxComplexityScore: 3
            },
            'medium': { 
                minModel: 'lite', 
                maxTokens: 2000,
                keywords: ['platformer', 'puzzle', 'shooter', 'arcade'],
                maxComplexityScore: 7
            },
            'complex': { 
                minModel: 'pro', 
                maxTokens: 4000,
                keywords: ['rpg', 'strategy', 'multiplayer', 'ai', 'procedural', 'advanced'],
                maxComplexityScore: 10
            }
        };
        
        // Calculate complexity score based on prompt content
        const complexityScore = this.calculatePromptComplexity(prompt);
        const adjustedComplexity = this.adjustComplexityByScore(complexity, complexityScore);
        
        // Cost-based model selection with budget constraints
        if (maxCost !== null) {
            const modelCostEstimates = this.estimateModelCosts(estimatedTokens, estimatedOutputTokens);
            const affordableModels = Object.entries(modelCostEstimates)
                .filter(([model, cost]) => cost <= maxCost)
                .sort((a, b) => b[1] - a[1]); // Sort by cost descending (best model within budget)
            
            if (affordableModels.length > 0) {
                return affordableModels[0][0]; // Return most expensive affordable model
            }
        }
        
        // Performance-based selection with enhanced logic
        if (performanceTarget === 'speed') {
            if (estimatedTokens < 300 && complexityScore < 4) return 'amazon.nova-micro-v1:0';
            if (estimatedTokens < 800 && complexityScore < 7) return 'amazon.nova-lite-v1:0';
            return 'amazon.nova-lite-v1:0'; // Prioritize speed over quality for high-speed needs
        }
        
        if (performanceTarget === 'cost') {
            if (estimatedTokens < 200 && complexityScore < 3) return 'amazon.nova-micro-v1:0';
            if (estimatedTokens < 600 && complexityScore < 6) return 'amazon.nova-lite-v1:0';
            // Only use Pro if absolutely necessary for complex tasks
            return complexityScore > 8 ? 'amazon.nova-pro-v1:0' : 'amazon.nova-lite-v1:0';
        }
        
        if (performanceTarget === 'quality') {
            if (complexityScore > 7) return 'amazon.nova-pro-v1:0';
            if (complexityScore > 4) return 'amazon.nova-lite-v1:0';
            return 'amazon.nova-micro-v1:0';
        }
        
        // Balanced approach with enhanced decision logic
        return this.selectBalancedModel(adjustedComplexity, estimatedTokens, complexityScore);
    }

    // Calculate prompt complexity score (1-10)
    calculatePromptComplexity(prompt) {
        const lowerPrompt = prompt.toLowerCase();
        let score = 1;
        
        // Complexity indicators
        const complexityIndicators = {
            'ai': 2, 'artificial intelligence': 2, 'machine learning': 2,
            'multiplayer': 2, 'network': 1, 'server': 1,
            'procedural': 2, 'random generation': 2, 'algorithm': 1,
            'physics': 1, 'collision': 1, 'gravity': 1,
            'inventory': 1, 'rpg': 2, 'character progression': 2,
            'level editor': 2, 'save system': 1, 'database': 1,
            'animation': 1, 'particle': 1, 'shader': 2,
            'optimization': 1, 'performance': 1, 'memory': 1,
            'advanced': 1, 'complex': 1, 'sophisticated': 1,
            'multiple': 1, 'various': 1, 'different': 1
        };
        
        // Game type complexity
        const gameTypes = {
            'pong': 1, 'snake': 1, 'tic-tac-toe': 1,
            'tetris': 2, 'breakout': 2, 'asteroids': 2,
            'platformer': 3, 'shooter': 3, 'puzzle': 3,
            'rpg': 4, 'strategy': 4, 'simulation': 4,
            'mmorpg': 5, 'rts': 5, 'fps': 4
        };
        
        // Check for complexity indicators
        Object.entries(complexityIndicators).forEach(([keyword, points]) => {
            if (lowerPrompt.includes(keyword)) {
                score += points;
            }
        });
        
        // Check for game types
        Object.entries(gameTypes).forEach(([gameType, points]) => {
            if (lowerPrompt.includes(gameType)) {
                score = Math.max(score, points);
            }
        });
        
        // Length-based complexity
        if (prompt.length > 500) score += 1;
        if (prompt.length > 1000) score += 1;
        
        // Feature count estimation
        const featureWords = ['feature', 'system', 'mechanic', 'component', 'element'];
        featureWords.forEach(word => {
            const matches = (lowerPrompt.match(new RegExp(word, 'g')) || []).length;
            score += Math.min(matches, 2);
        });
        
        return Math.min(10, Math.max(1, score));
    }

    // Adjust complexity based on calculated score
    adjustComplexityByScore(originalComplexity, score) {
        if (score <= 3) return 'simple';
        if (score <= 7) return 'medium';
        return 'complex';
    }

    // Estimate output tokens based on prompt and complexity
    estimateOutputTokens(prompt, complexity) {
        const baseEstimate = Math.ceil(prompt.length / 2); // Assume output is roughly half input length
        
        const multipliers = {
            'simple': 1.5,
            'medium': 2.5,
            'complex': 4.0
        };
        
        return Math.ceil(baseEstimate * (multipliers[complexity] || 2.5));
    }

    // Estimate costs for all models
    estimateModelCosts(inputTokens, outputTokens) {
        const costs = {};
        
        Object.entries(this.modelCosts).forEach(([modelId, costStructure]) => {
            costs[modelId] = this.calculateCost(modelId, inputTokens, outputTokens);
        });
        
        return costs;
    }

    // Select balanced model with comprehensive logic
    selectBalancedModel(complexity, estimatedTokens, complexityScore) {
        // Use micro for very simple tasks
        if (complexity === 'simple' && estimatedTokens < 400 && complexityScore < 3) {
            return 'amazon.nova-micro-v1:0';
        }
        
        // Use lite for most medium tasks
        if (complexity === 'medium' && estimatedTokens < 1200 && complexityScore < 8) {
            return 'amazon.nova-lite-v1:0';
        }
        
        // Use pro for complex tasks or when quality is critical
        if (complexity === 'complex' || complexityScore > 7 || estimatedTokens > 1500) {
            return 'amazon.nova-pro-v1:0';
        }
        
        // Default to lite for balanced performance
        return 'amazon.nova-lite-v1:0';
    }

    // Dynamic model routing based on current performance metrics
    async selectModelWithPerformanceHistory(prompt, complexity = 'medium', performanceTarget = 'balanced') {
        const metrics = this.getMetrics();
        const complexityScore = this.calculatePromptComplexity(prompt);
        
        // If we have performance history, use it to make better decisions
        if (metrics.totalRequests > 10) {
            // If average cost is too high, prefer cheaper models
            if (metrics.avgCostPerRequest > 0.01) {
                performanceTarget = 'cost';
            }
            
            // If average response time is too slow, prefer faster models
            if (metrics.avgResponseTime > 20000) { // 20 seconds
                performanceTarget = 'speed';
            }
            
            // If cache hit rate is low, prefer models that generate more cacheable content
            if (metrics.cacheHitRate < 0.3) {
                // Slightly prefer consistent models (lite over micro for consistency)
                if (complexity === 'simple') {
                    return 'amazon.nova-lite-v1:0';
                }
            }
        }
        
        return this.selectOptimalModel(prompt, complexity, null, performanceTarget);
    }

    // Cached model invocation with cost tracking
    async invokeModelWithCache(prompt, modelId, systemPrompt = "", maxTokens = 2000, temperature = 0.7) {
        const startTime = Date.now();
        
        // Generate cache key
        const cacheKey = this.cache.generateCacheKey(prompt, modelId, {
            systemPrompt,
            maxTokens,
            temperature
        });
        
        // Try to get cached response first
        const cachedResponse = await this.cache.getCachedResponse(cacheKey);
        if (cachedResponse) {
            this.performanceMetrics.cacheHits++;
            this.performanceMetrics.totalRequests++;
            
            console.log(`Cache hit for model ${modelId}, saved cost and time`);
            return {
                ...cachedResponse,
                cached: true,
                responseTime: Date.now() - startTime
            };
        }

        // If not cached, make API call
        try {
            const payload = {
                messages: [
                    ...(systemPrompt ? [{
                        role: "system",
                        content: systemPrompt
                    }] : []),
                    {
                        role: "user",
                        content: prompt
                    }
                ],
                max_tokens: maxTokens,
                temperature: temperature,
                top_p: 0.9
            };

            const command = new InvokeModelCommand({
                modelId: modelId,
                contentType: "application/json",
                accept: "application/json",
                body: JSON.stringify(payload)
            });

            const response = await this.client.send(command);
            const result = JSON.parse(new TextDecoder().decode(response.body));
            const responseTime = Date.now() - startTime;
            
            // Calculate and track cost
            const inputTokens = this.estimateTokens(prompt + (systemPrompt || ''));
            const outputTokens = this.estimateTokens(result.content[0].text);
            const cost = this.calculateCost(modelId, inputTokens, outputTokens);
            
            this.performanceMetrics.totalRequests++;
            this.performanceMetrics.totalCost += cost;
            this.updateAverageResponseTime(responseTime);
            
            const enhancedResult = {
                text: result.content[0].text,
                modelId,
                inputTokens,
                outputTokens,
                cost,
                responseTime,
                cached: false
            };

            // Cache the response for future use (cache for 1 hour for game generation)
            await this.cache.cacheResponse(cacheKey, enhancedResult, 3600);
            
            console.log(`Model ${modelId} response: ${responseTime}ms, Cost: $${cost.toFixed(6)}`);
            return enhancedResult;
            
        } catch (error) {
            console.error(`Model invocation error for ${modelId}:`, error);
            throw error;
        }
    }

    // Cost-optimized routing with automatic fallback
    async routeToOptimalModel(prompt, complexity = 'medium', maxCostCents = 5, performanceTarget = 'balanced') {
        const optimalModel = this.selectOptimalModel(prompt, complexity, maxCostCents, performanceTarget);
        
        try {
            const systemPrompt = this.getSystemPromptForComplexity(complexity);
            const maxTokens = this.getMaxTokensForComplexity(complexity);
            
            return await this.invokeModelWithCache(prompt, optimalModel, systemPrompt, maxTokens);
            
        } catch (error) {
            console.warn(`Primary model ${optimalModel} failed, trying fallback`);
            
            // Fallback strategy: try a less expensive model
            const fallbackModel = this.getFallbackModel(optimalModel);
            if (fallbackModel && fallbackModel !== optimalModel) {
                try {
                    return await this.invokeModelWithCache(prompt, fallbackModel, "", 1500, 0.5);
                } catch (fallbackError) {
                    console.error('Fallback model also failed:', fallbackError);
                    throw fallbackError;
                }
            }
            
            throw error;
        }
    }

    // Batch processing for multiple prompts with cost optimization
    async batchProcess(prompts, complexity = 'medium', maxCostPerPrompt = 2) {
        const results = [];
        let totalCost = 0;
        
        for (const prompt of prompts) {
            try {
                const result = await this.routeToOptimalModel(prompt, complexity, maxCostPerPrompt);
                results.push(result);
                totalCost += result.cost || 0;
                
                // Add small delay to avoid rate limiting
                await this.sleep(100);
                
            } catch (error) {
                console.error(`Batch processing error for prompt: ${prompt.substring(0, 50)}...`, error);
                results.push({
                    error: error.message,
                    prompt: prompt.substring(0, 50) + '...'
                });
            }
        }
        
        return {
            results,
            totalCost,
            avgCostPerPrompt: totalCost / prompts.length,
            successRate: results.filter(r => !r.error).length / prompts.length
        };
    }

    // Helper methods
    getSystemPromptForComplexity(complexity) {
        const prompts = {
            'simple': "You are a helpful assistant that creates simple, efficient solutions.",
            'medium': "You are an expert game developer creating 2D browser games with good performance.",
            'complex': "You are a senior game architect with deep expertise in complex game systems, optimization, and advanced features."
        };
        return prompts[complexity] || prompts['medium'];
    }

    getMaxTokensForComplexity(complexity) {
        const tokens = {
            'simple': 1000,
            'medium': 2000,
            'complex': 4000
        };
        return tokens[complexity] || tokens['medium'];
    }

    getFallbackModel(primaryModel) {
        const fallbacks = {
            'amazon.nova-pro-v1:0': 'amazon.nova-lite-v1:0',
            'amazon.nova-lite-v1:0': 'amazon.nova-micro-v1:0',
            'amazon.nova-micro-v1:0': null
        };
        return fallbacks[primaryModel];
    }

    estimateTokens(text) {
        // Rough estimation: 1 token ≈ 4 characters for English text
        return Math.ceil(text.length / 4);
    }

    calculateCost(modelId, inputTokens, outputTokens) {
        const costs = this.modelCosts[modelId];
        if (!costs) return 0;
        
        const inputCost = (inputTokens / 1000) * costs.inputCost;
        const outputCost = (outputTokens / 1000) * costs.outputCost;
        
        return inputCost + outputCost;
    }

    updateAverageResponseTime(responseTime) {
        const totalTime = this.performanceMetrics.avgResponseTime * (this.performanceMetrics.totalRequests - 1);
        this.performanceMetrics.avgResponseTime = (totalTime + responseTime) / this.performanceMetrics.totalRequests;
    }

    // Get performance and cost metrics
    getMetrics() {
        const cacheHitRate = this.performanceMetrics.totalRequests > 0 
            ? this.performanceMetrics.cacheHits / this.performanceMetrics.totalRequests 
            : 0;
            
        return {
            ...this.performanceMetrics,
            cacheHitRate,
            avgCostPerRequest: this.performanceMetrics.totalRequests > 0 
                ? this.performanceMetrics.totalCost / this.performanceMetrics.totalRequests 
                : 0
        };
    }

    // Reset metrics (useful for testing or periodic resets)
    resetMetrics() {
        this.performanceMetrics = {
            totalRequests: 0,
            cacheHits: 0,
            totalCost: 0,
            avgResponseTime: 0
        };
    }

    sleep(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }
}

export default OptimizedNovaService;