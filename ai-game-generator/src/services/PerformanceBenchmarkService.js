// src/services/PerformanceBenchmarkService.js
import { CloudWatchClient, PutMetricDataCommand, GetMetricStatisticsCommand } from "@aws-sdk/client-cloudwatch";
import OptimizedNovaService from './OptimizedNovaService.js';
import CacheService from './CacheService.js';

class PerformanceBenchmarkService {
    constructor() {
        this.cloudWatch = new CloudWatchClient({ region: process.env.AWS_REGION });
        this.novaService = new OptimizedNovaService();
        this.cache = new CacheService();
        
        // Performance benchmarks and targets
        this.benchmarks = {
            gameGeneration: {
                target: 15000, // 15 seconds
                acceptable: 30000, // 30 seconds
                critical: 60000 // 1 minute
            },
            qualityAssessment: {
                target: 5000, // 5 seconds
                acceptable: 10000, // 10 seconds
                critical: 20000 // 20 seconds
            },
            cacheHitRate: {
                target: 0.7, // 70%
                acceptable: 0.5, // 50%
                critical: 0.3 // 30%
            },
            costPerGeneration: {
                target: 0.05, // $0.05
                acceptable: 0.10, // $0.10
                critical: 0.20 // $0.20
            }
        };
        
        this.testPrompts = [
            { complexity: 'simple', prompt: 'Create a simple pong game with two paddles and a ball' },
            { complexity: 'medium', prompt: 'Create a platformer game with jumping, enemies, and collectibles' },
            { complexity: 'complex', prompt: 'Create an RPG with inventory system, multiple levels, and character progression' }
        ];
    }

    // Run comprehensive performance benchmark
    async runBenchmark() {
        console.log('Starting performance benchmark...');
        
        const results = {
            timestamp: new Date().toISOString(),
            gameGeneration: await this.benchmarkGameGeneration(),
            qualityAssessment: await this.benchmarkQualityAssessment(),
            cachePerformance: await this.benchmarkCachePerformance(),
            costAnalysis: await this.benchmarkCostEfficiency(),
            systemHealth: await this.checkSystemHealth()
        };

        // Publish benchmark results to CloudWatch
        await this.publishBenchmarkMetrics(results);
        
        // Generate optimization recommendations
        results.recommendations = this.generateOptimizationRecommendations(results);
        
        console.log('Performance benchmark completed');
        return results;
    }

    // Benchmark game generation performance
    async benchmarkGameGeneration() {
        const results = [];
        
        for (const testCase of this.testPrompts) {
            const startTime = Date.now();
            
            try {
                const response = await this.novaService.routeToOptimalModel(
                    testCase.prompt, 
                    testCase.complexity,
                    10, // max cost in cents
                    'balanced'
                );
                
                const endTime = Date.now();
                const duration = endTime - startTime;
                
                results.push({
                    complexity: testCase.complexity,
                    duration,
                    cost: response.cost || 0,
                    cached: response.cached || false,
                    modelUsed: response.modelId,
                    status: 'success',
                    performance: this.evaluatePerformance(duration, this.benchmarks.gameGeneration)
                });
                
            } catch (error) {
                results.push({
                    complexity: testCase.complexity,
                    duration: Date.now() - startTime,
                    status: 'error',
                    error: error.message,
                    performance: 'critical'
                });
            }
        }
        
        return {
            results,
            averageDuration: results.reduce((sum, r) => sum + r.duration, 0) / results.length,
            successRate: results.filter(r => r.status === 'success').length / results.length,
            averageCost: results.reduce((sum, r) => sum + (r.cost || 0), 0) / results.length
        };
    }

    // Benchmark quality assessment performance
    async benchmarkQualityAssessment() {
        const sampleGameCode = `
            const canvas = document.getElementById('gameCanvas');
            const ctx = canvas.getContext('2d');
            
            function gameLoop() {
                ctx.clearRect(0, 0, canvas.width, canvas.height);
                // Simple game logic here
                requestAnimationFrame(gameLoop);
            }
            
            gameLoop();
        `;
        
        const startTime = Date.now();
        
        try {
            // Simulate quality assessment (would normally call SageMaker)
            await this.simulateQualityAssessment(sampleGameCode);
            
            const duration = Date.now() - startTime;
            
            return {
                duration,
                performance: this.evaluatePerformance(duration, this.benchmarks.qualityAssessment),
                status: 'success'
            };
        } catch (error) {
            return {
                duration: Date.now() - startTime,
                performance: 'critical',
                status: 'error',
                error: error.message
            };
        }
    }

    // Benchmark cache performance
    async benchmarkCachePerformance() {
        const testKey = 'benchmark-test-key';
        const testData = { test: 'data', timestamp: Date.now() };
        
        // Test cache write
        const writeStart = Date.now();
        await this.cache.cacheResponse(testKey, testData, 300);
        const writeTime = Date.now() - writeStart;
        
        // Test cache read
        const readStart = Date.now();
        const cachedData = await this.cache.getCachedResponse(testKey);
        const readTime = Date.now() - readStart;
        
        // Get cache statistics
        const cacheStats = await this.cache.getCacheStats();
        
        return {
            writeTime,
            readTime,
            cacheHit: cachedData !== null,
            cacheStats,
            performance: this.evaluatePerformance(cacheStats.cacheHitRate, this.benchmarks.cacheHitRate)
        };
    }

    // Benchmark cost efficiency
    async benchmarkCostEfficiency() {
        const metrics = this.novaService.getMetrics();
        
        return {
            totalRequests: metrics.totalRequests,
            totalCost: metrics.totalCost,
            avgCostPerRequest: metrics.avgCostPerRequest,
            cacheHitRate: metrics.cacheHitRate,
            costEfficiency: this.evaluatePerformance(metrics.avgCostPerRequest, this.benchmarks.costPerGeneration, true)
        };
    }

    // Check overall system health
    async checkSystemHealth() {
        const health = {
            timestamp: new Date().toISOString(),
            services: {}
        };
        
        // Check Nova service health
        try {
            await this.novaService.routeToOptimalModel('Health check', 'simple');
            health.services.nova = 'healthy';
        } catch (error) {
            health.services.nova = 'unhealthy';
        }
        
        // Check cache service health
        try {
            await this.cache.getCacheStats();
            health.services.cache = 'healthy';
        } catch (error) {
            health.services.cache = 'unhealthy';
        }
        
        // Overall health status
        const unhealthyServices = Object.values(health.services).filter(status => status === 'unhealthy').length;
        health.overall = unhealthyServices === 0 ? 'healthy' : unhealthyServices === 1 ? 'degraded' : 'unhealthy';
        
        return health;
    }

    // Evaluate performance against benchmarks
    evaluatePerformance(value, benchmark, lowerIsBetter = false) {
        if (lowerIsBetter) {
            if (value <= benchmark.target) return 'excellent';
            if (value <= benchmark.acceptable) return 'good';
            if (value <= benchmark.critical) return 'acceptable';
            return 'poor';
        } else {
            if (value >= benchmark.target) return 'excellent';
            if (value >= benchmark.acceptable) return 'good';
            if (value >= benchmark.critical) return 'acceptable';
            return 'poor';
        }
    }

    // Simulate quality assessment for benchmarking
    async simulateQualityAssessment(gameCode) {
        // Simulate processing time
        await new Promise(resolve => setTimeout(resolve, Math.random() * 3000 + 2000));
        
        return {
            qualityScore: 0.85,
            recommendations: ['Add error handling', 'Optimize rendering'],
            performanceMetrics: { fps: 60, memory: 45, loadTime: 1.2 }
        };
    }

    // Publish benchmark metrics to CloudWatch
    async publishBenchmarkMetrics(results) {
        try {
            const metricData = [];
            
            // Game generation metrics
            if (results.gameGeneration) {
                metricData.push({
                    MetricName: 'GameGenerationDuration',
                    Value: results.gameGeneration.averageDuration,
                    Unit: 'Milliseconds',
                    Timestamp: new Date()
                });
                
                metricData.push({
                    MetricName: 'GameGenerationSuccessRate',
                    Value: results.gameGeneration.successRate,
                    Unit: 'Percent',
                    Timestamp: new Date()
                });
                
                metricData.push({
                    MetricName: 'GameGenerationCost',
                    Value: results.gameGeneration.averageCost,
                    Unit: 'None',
                    Timestamp: new Date()
                });
            }
            
            // Quality assessment metrics
            if (results.qualityAssessment) {
                metricData.push({
                    MetricName: 'QualityAssessmentDuration',
                    Value: results.qualityAssessment.duration,
                    Unit: 'Milliseconds',
                    Timestamp: new Date()
                });
            }
            
            // Cache performance metrics
            if (results.cachePerformance) {
                metricData.push({
                    MetricName: 'CacheHitRate',
                    Value: results.cachePerformance.cacheStats.cacheHitRate,
                    Unit: 'Percent',
                    Timestamp: new Date()
                });
                
                metricData.push({
                    MetricName: 'CacheReadTime',
                    Value: results.cachePerformance.readTime,
                    Unit: 'Milliseconds',
                    Timestamp: new Date()
                });
            }
            
            const command = new PutMetricDataCommand({
                Namespace: 'AIGameGenerator/Performance',
                MetricData: metricData
            });
            
            await this.cloudWatch.send(command);
            console.log('Benchmark metrics published to CloudWatch');
        } catch (error) {
            console.error('Error publishing benchmark metrics:', error);
        }
    }

    // Generate optimization recommendations based on benchmark results
    generateOptimizationRecommendations(results) {
        const recommendations = [];
        
        // Game generation optimization
        if (results.gameGeneration) {
            const avgDuration = results.gameGeneration.averageDuration;
            const avgCost = results.gameGeneration.averageCost;
            
            if (avgDuration > this.benchmarks.gameGeneration.acceptable) {
                recommendations.push({
                    category: 'performance',
                    priority: 'high',
                    issue: 'Game generation taking too long',
                    recommendation: 'Consider using more aggressive caching and optimizing model selection',
                    expectedImprovement: '30-50% reduction in response time'
                });
            }
            
            if (avgCost > this.benchmarks.costPerGeneration.acceptable) {
                recommendations.push({
                    category: 'cost',
                    priority: 'high',
                    issue: 'High cost per game generation',
                    recommendation: 'Implement smarter model routing to use cheaper models for simpler tasks',
                    expectedImprovement: '20-40% cost reduction'
                });
            }
        }
        
        // Cache optimization
        if (results.cachePerformance) {
            const hitRate = results.cachePerformance.cacheStats.cacheHitRate;
            
            if (hitRate < this.benchmarks.cacheHitRate.acceptable) {
                recommendations.push({
                    category: 'caching',
                    priority: 'medium',
                    issue: 'Low cache hit rate',
                    recommendation: 'Increase cache TTL and implement more aggressive caching strategies',
                    expectedImprovement: '15-25% improvement in response time and cost reduction'
                });
            }
        }
        
        // System health recommendations
        if (results.systemHealth && results.systemHealth.overall !== 'healthy') {
            recommendations.push({
                category: 'reliability',
                priority: 'critical',
                issue: 'System health issues detected',
                recommendation: 'Investigate and resolve service health issues immediately',
                expectedImprovement: 'Improved system reliability and user experience'
            });
        }
        
        return recommendations;
    }

    // Get historical performance trends
    async getPerformanceTrends(metricName, days = 7) {
        try {
            const endTime = new Date();
            const startTime = new Date(endTime.getTime() - (days * 24 * 60 * 60 * 1000));
            
            const command = new GetMetricStatisticsCommand({
                Namespace: 'AIGameGenerator/Performance',
                MetricName: metricName,
                StartTime: startTime,
                EndTime: endTime,
                Period: 3600, // 1 hour periods
                Statistics: ['Average', 'Maximum', 'Minimum']
            });
            
            const response = await this.cloudWatch.send(command);
            return response.Datapoints.sort((a, b) => a.Timestamp - b.Timestamp);
        } catch (error) {
            console.error('Error fetching performance trends:', error);
            return [];
        }
    }

    // Generate performance report
    async generatePerformanceReport() {
        const benchmarkResults = await this.runBenchmark();
        const trends = {
            gameGeneration: await this.getPerformanceTrends('GameGenerationDuration'),
            cacheHitRate: await this.getPerformanceTrends('CacheHitRate'),
            cost: await this.getPerformanceTrends('GameGenerationCost')
        };
        
        return {
            reportDate: new Date().toISOString(),
            currentPerformance: benchmarkResults,
            trends,
            summary: this.generatePerformanceSummary(benchmarkResults),
            actionItems: this.prioritizeRecommendations(benchmarkResults.recommendations)
        };
    }

    // Generate performance summary
    generatePerformanceSummary(results) {
        const summary = {
            overallScore: 0,
            strengths: [],
            weaknesses: [],
            keyMetrics: {}
        };
        
        // Calculate overall performance score (0-100)
        let totalScore = 0;
        let scoreCount = 0;
        
        if (results.gameGeneration) {
            const genScore = this.getPerformanceScore(results.gameGeneration.averageDuration, this.benchmarks.gameGeneration);
            totalScore += genScore;
            scoreCount++;
            summary.keyMetrics.gameGenerationTime = results.gameGeneration.averageDuration;
        }
        
        if (results.cachePerformance) {
            const cacheScore = this.getPerformanceScore(results.cachePerformance.cacheStats.cacheHitRate, this.benchmarks.cacheHitRate, false);
            totalScore += cacheScore;
            scoreCount++;
            summary.keyMetrics.cacheHitRate = results.cachePerformance.cacheStats.cacheHitRate;
        }
        
        summary.overallScore = scoreCount > 0 ? Math.round(totalScore / scoreCount) : 0;
        
        // Identify strengths and weaknesses
        if (summary.overallScore >= 80) {
            summary.strengths.push('Excellent overall performance');
        } else if (summary.overallScore >= 60) {
            summary.strengths.push('Good performance with room for improvement');
        } else {
            summary.weaknesses.push('Performance needs significant improvement');
        }
        
        return summary;
    }

    // Convert performance evaluation to numeric score
    getPerformanceScore(value, benchmark, lowerIsBetter = true) {
        const performance = this.evaluatePerformance(value, benchmark, lowerIsBetter);
        const scores = {
            'excellent': 100,
            'good': 80,
            'acceptable': 60,
            'poor': 40
        };
        return scores[performance] || 0;
    }

    // Prioritize recommendations by impact and effort
    prioritizeRecommendations(recommendations) {
        return recommendations
            .map(rec => ({
                ...rec,
                impactScore: this.calculateImpactScore(rec),
                effortScore: this.calculateEffortScore(rec)
            }))
            .sort((a, b) => (b.impactScore / b.effortScore) - (a.impactScore / a.effortScore));
    }

    calculateImpactScore(recommendation) {
        const priorityScores = { 'critical': 100, 'high': 80, 'medium': 60, 'low': 40 };
        return priorityScores[recommendation.priority] || 40;
    }

    calculateEffortScore(recommendation) {
        // Simple effort estimation based on category
        const effortScores = {
            'performance': 60,
            'cost': 40,
            'caching': 30,
            'reliability': 80
        };
        return effortScores[recommendation.category] || 50;
    }
}

export default PerformanceBenchmarkService;