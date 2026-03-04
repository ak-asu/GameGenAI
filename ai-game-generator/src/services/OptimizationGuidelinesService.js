// src/services/OptimizationGuidelinesService.js
import PerformanceBenchmarkService from './PerformanceBenchmarkService.js';
import CostMonitoringService from './CostMonitoringService.js';
import OptimizedNovaService from './OptimizedNovaService.js';

class OptimizationGuidelinesService {
    constructor() {
        this.benchmarkService = new PerformanceBenchmarkService();
        this.costService = new CostMonitoringService();
        this.novaService = new OptimizedNovaService();
        
        // Performance benchmarks and targets
        this.performanceTargets = {
            gameGeneration: {
                excellent: { maxTime: 10000, maxCost: 0.03 }, // 10s, $0.03
                good: { maxTime: 20000, maxCost: 0.06 },       // 20s, $0.06
                acceptable: { maxTime: 45000, maxCost: 0.12 }, // 45s, $0.12
                poor: { maxTime: 90000, maxCost: 0.25 }        // 90s, $0.25
            },
            caching: {
                excellent: { hitRate: 0.8, avgReadTime: 50 },   // 80% hit rate, 50ms read
                good: { hitRate: 0.6, avgReadTime: 100 },       // 60% hit rate, 100ms read
                acceptable: { hitRate: 0.4, avgReadTime: 200 }, // 40% hit rate, 200ms read
                poor: { hitRate: 0.2, avgReadTime: 500 }        // 20% hit rate, 500ms read
            },
            costEfficiency: {
                excellent: { costPerGame: 0.05, monthlyBudgetUsage: 0.6 },
                good: { costPerGame: 0.10, monthlyBudgetUsage: 0.8 },
                acceptable: { costPerGame: 0.20, monthlyBudgetUsage: 0.95 },
                poor: { costPerGame: 0.50, monthlyBudgetUsage: 1.2 }
            }
        };
        
        // Optimization guidelines
        this.guidelines = {
            caching: [
                {
                    condition: 'cacheHitRate < 0.4',
                    recommendation: 'Increase cache TTL and implement more aggressive caching',
                    impact: 'high',
                    effort: 'medium',
                    expectedImprovement: '30-50% cost reduction, 40-60% speed improvement'
                },
                {
                    condition: 'cacheReadTime > 200ms',
                    recommendation: 'Optimize cache storage and consider in-memory caching',
                    impact: 'medium',
                    effort: 'high',
                    expectedImprovement: '20-40% speed improvement'
                }
            ],
            modelSelection: [
                {
                    condition: 'avgCostPerRequest > 0.10',
                    recommendation: 'Implement smarter model routing to use cheaper models for simple tasks',
                    impact: 'high',
                    effort: 'medium',
                    expectedImprovement: '25-45% cost reduction'
                },
                {
                    condition: 'avgResponseTime > 30000',
                    recommendation: 'Use faster models for time-sensitive operations',
                    impact: 'high',
                    effort: 'low',
                    expectedImprovement: '30-50% speed improvement'
                }
            ],
            infrastructure: [
                {
                    condition: 'lambdaColdStarts > 20%',
                    recommendation: 'Enable provisioned concurrency for frequently used functions',
                    impact: 'medium',
                    effort: 'low',
                    expectedImprovement: '50-80% reduction in cold starts'
                },
                {
                    condition: 'sagemakerUtilization < 60%',
                    recommendation: 'Configure auto-scaling to reduce idle capacity costs',
                    impact: 'medium',
                    effort: 'medium',
                    expectedImprovement: '20-40% infrastructure cost reduction'
                }
            ]
        };
    }

    // Generate comprehensive optimization report
    async generateOptimizationReport() {
        try {
            console.log('Generating comprehensive optimization report...');
            
            // Gather performance data
            const benchmarkResults = await this.benchmarkService.runBenchmark();
            const costReport = await this.costService.generateCostReport();
            const novaMetrics = this.novaService.getMetrics();
            
            // Analyze current performance
            const performanceAnalysis = this.analyzePerformance(benchmarkResults, costReport, novaMetrics);
            
            // Generate specific recommendations
            const recommendations = this.generateRecommendations(performanceAnalysis);
            
            // Create optimization roadmap
            const roadmap = this.createOptimizationRoadmap(recommendations);
            
            // Calculate potential savings
            const potentialSavings = this.calculatePotentialSavings(recommendations, costReport);
            
            const report = {
                timestamp: new Date().toISOString(),
                summary: {
                    overallScore: performanceAnalysis.overallScore,
                    primaryIssues: performanceAnalysis.primaryIssues,
                    potentialMonthlySavings: potentialSavings.monthly,
                    potentialSpeedImprovement: potentialSavings.speedImprovement
                },
                currentPerformance: performanceAnalysis,
                recommendations: recommendations,
                optimizationRoadmap: roadmap,
                benchmarkResults,
                costAnalysis: costReport,
                guidelines: this.getApplicableGuidelines(performanceAnalysis)
            };
            
            console.log('Optimization report generated successfully');
            return report;
            
        } catch (error) {
            console.error('Error generating optimization report:', error);
            throw error;
        }
    }

    // Analyze current performance against benchmarks
    analyzePerformance(benchmarkResults, costReport, novaMetrics) {
        const analysis = {
            gameGeneration: this.analyzeGameGenerationPerformance(benchmarkResults.gameGeneration),
            caching: this.analyzeCachingPerformance(benchmarkResults.cachePerformance),
            costEfficiency: this.analyzeCostEfficiency(costReport, novaMetrics),
            overallScore: 0,
            primaryIssues: [],
            strengths: []
        };
        
        // Calculate overall score
        const scores = [
            analysis.gameGeneration.score,
            analysis.caching.score,
            analysis.costEfficiency.score
        ];
        analysis.overallScore = Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length);
        
        // Identify primary issues and strengths
        if (analysis.gameGeneration.score < 60) {
            analysis.primaryIssues.push('Game generation performance needs improvement');
        } else if (analysis.gameGeneration.score > 80) {
            analysis.strengths.push('Excellent game generation performance');
        }
        
        if (analysis.caching.score < 60) {
            analysis.primaryIssues.push('Caching strategy needs optimization');
        } else if (analysis.caching.score > 80) {
            analysis.strengths.push('Highly effective caching implementation');
        }
        
        if (analysis.costEfficiency.score < 60) {
            analysis.primaryIssues.push('Cost efficiency requires attention');
        } else if (analysis.costEfficiency.score > 80) {
            analysis.strengths.push('Excellent cost optimization');
        }
        
        return analysis;
    }

    // Analyze game generation performance
    analyzeGameGenerationPerformance(gameGenResults) {
        if (!gameGenResults) {
            return { score: 0, issues: ['No game generation data available'], recommendations: [] };
        }
        
        const avgTime = gameGenResults.averageDuration;
        const avgCost = gameGenResults.averageCost;
        const successRate = gameGenResults.successRate;
        
        let score = 100;
        const issues = [];
        const recommendations = [];
        
        // Time performance
        if (avgTime > this.performanceTargets.gameGeneration.poor.maxTime) {
            score -= 40;
            issues.push('Very slow game generation times');
            recommendations.push('Implement aggressive caching and optimize model selection');
        } else if (avgTime > this.performanceTargets.gameGeneration.acceptable.maxTime) {
            score -= 20;
            issues.push('Slow game generation times');
            recommendations.push('Consider using faster models for simple tasks');
        }
        
        // Cost performance
        if (avgCost > this.performanceTargets.gameGeneration.poor.maxCost) {
            score -= 30;
            issues.push('Very high cost per game generation');
            recommendations.push('Implement smarter model routing to reduce costs');
        } else if (avgCost > this.performanceTargets.gameGeneration.acceptable.maxCost) {
            score -= 15;
            issues.push('High cost per game generation');
            recommendations.push('Use cheaper models for simple game types');
        }
        
        // Success rate
        if (successRate < 0.9) {
            score -= 20;
            issues.push('Low success rate in game generation');
            recommendations.push('Improve error handling and fallback mechanisms');
        }
        
        return {
            score: Math.max(0, score),
            avgTime,
            avgCost,
            successRate,
            issues,
            recommendations,
            performance: this.getPerformanceLevel(Math.max(0, score))
        };
    }

    // Analyze caching performance
    analyzeCachingPerformance(cacheResults) {
        if (!cacheResults) {
            return { score: 0, issues: ['No caching data available'], recommendations: [] };
        }
        
        const hitRate = cacheResults.cacheStats?.cacheHitRate || 0;
        const readTime = cacheResults.readTime || 1000;
        
        let score = 100;
        const issues = [];
        const recommendations = [];
        
        // Hit rate analysis
        if (hitRate < this.performanceTargets.caching.poor.hitRate) {
            score -= 50;
            issues.push('Very low cache hit rate');
            recommendations.push('Increase cache TTL and implement cache warming');
        } else if (hitRate < this.performanceTargets.caching.acceptable.hitRate) {
            score -= 25;
            issues.push('Low cache hit rate');
            recommendations.push('Optimize caching strategy and increase cache duration');
        }
        
        // Read time analysis
        if (readTime > this.performanceTargets.caching.poor.avgReadTime) {
            score -= 30;
            issues.push('Slow cache read times');
            recommendations.push('Optimize cache storage and consider in-memory caching');
        } else if (readTime > this.performanceTargets.caching.acceptable.avgReadTime) {
            score -= 15;
            issues.push('Moderate cache read times');
            recommendations.push('Consider cache optimization techniques');
        }
        
        return {
            score: Math.max(0, score),
            hitRate,
            readTime,
            issues,
            recommendations,
            performance: this.getPerformanceLevel(Math.max(0, score))
        };
    }

    // Analyze cost efficiency
    analyzeCostEfficiency(costReport, novaMetrics) {
        const monthlyCost = costReport.totalMonthlyCost || 0;
        const avgCostPerRequest = novaMetrics.avgCostPerRequest || 0;
        const budgetUsage = monthlyCost / 1000; // Assuming $1000 monthly budget
        
        let score = 100;
        const issues = [];
        const recommendations = [];
        
        // Monthly cost analysis
        if (budgetUsage > this.performanceTargets.costEfficiency.poor.monthlyBudgetUsage) {
            score -= 40;
            issues.push('Exceeding monthly budget');
            recommendations.push('Implement immediate cost reduction measures');
        } else if (budgetUsage > this.performanceTargets.costEfficiency.acceptable.monthlyBudgetUsage) {
            score -= 20;
            issues.push('High monthly cost usage');
            recommendations.push('Review and optimize high-cost operations');
        }
        
        // Cost per request analysis
        if (avgCostPerRequest > this.performanceTargets.costEfficiency.poor.costPerGame) {
            score -= 35;
            issues.push('Very high cost per game generation');
            recommendations.push('Implement aggressive model optimization');
        } else if (avgCostPerRequest > this.performanceTargets.costEfficiency.acceptable.costPerGame) {
            score -= 15;
            issues.push('High cost per game generation');
            recommendations.push('Optimize model selection for cost efficiency');
        }
        
        return {
            score: Math.max(0, score),
            monthlyCost,
            avgCostPerRequest,
            budgetUsage,
            issues,
            recommendations,
            performance: this.getPerformanceLevel(Math.max(0, score))
        };
    }

    // Generate specific recommendations based on analysis
    generateRecommendations(analysis) {
        const recommendations = [];
        
        // Collect all recommendations from analysis
        const allRecommendations = [
            ...analysis.gameGeneration.recommendations.map(rec => ({ category: 'performance', recommendation: rec, priority: 'high' })),
            ...analysis.caching.recommendations.map(rec => ({ category: 'caching', recommendation: rec, priority: 'medium' })),
            ...analysis.costEfficiency.recommendations.map(rec => ({ category: 'cost', recommendation: rec, priority: 'high' }))
        ];
        
        // Add guideline-based recommendations
        Object.entries(this.guidelines).forEach(([category, guidelines]) => {
            guidelines.forEach(guideline => {
                if (this.evaluateCondition(guideline.condition, analysis)) {
                    recommendations.push({
                        category,
                        recommendation: guideline.recommendation,
                        priority: guideline.impact === 'high' ? 'high' : 'medium',
                        impact: guideline.impact,
                        effort: guideline.effort,
                        expectedImprovement: guideline.expectedImprovement
                    });
                }
            });
        });
        
        // Combine and deduplicate
        const uniqueRecommendations = this.deduplicateRecommendations([...allRecommendations, ...recommendations]);
        
        // Sort by priority and impact
        return uniqueRecommendations.sort((a, b) => {
            const priorityOrder = { 'high': 3, 'medium': 2, 'low': 1 };
            const impactOrder = { 'high': 3, 'medium': 2, 'low': 1 };
            
            const aPriority = priorityOrder[a.priority] || 1;
            const bPriority = priorityOrder[b.priority] || 1;
            const aImpact = impactOrder[a.impact] || 1;
            const bImpact = impactOrder[b.impact] || 1;
            
            return (bPriority + bImpact) - (aPriority + aImpact);
        });
    }

    // Create optimization roadmap
    createOptimizationRoadmap(recommendations) {
        const roadmap = {
            immediate: [], // 0-1 weeks
            shortTerm: [], // 1-4 weeks
            mediumTerm: [], // 1-3 months
            longTerm: []   // 3+ months
        };
        
        recommendations.forEach(rec => {
            const timeframe = this.getImplementationTimeframe(rec);
            roadmap[timeframe].push({
                ...rec,
                estimatedTime: this.getEstimatedImplementationTime(rec),
                dependencies: this.getImplementationDependencies(rec)
            });
        });
        
        return roadmap;
    }

    // Calculate potential savings from recommendations
    calculatePotentialSavings(recommendations, costReport) {
        let monthlyCostSavings = 0;
        let speedImprovementPercent = 0;
        
        recommendations.forEach(rec => {
            if (rec.category === 'cost' && rec.expectedImprovement) {
                const match = rec.expectedImprovement.match(/(\d+)-(\d+)% cost reduction/);
                if (match) {
                    const avgReduction = (parseInt(match[1]) + parseInt(match[2])) / 2 / 100;
                    monthlyCostSavings += costReport.totalMonthlyCost * avgReduction;
                }
            }
            
            if (rec.category === 'performance' && rec.expectedImprovement) {
                const match = rec.expectedImprovement.match(/(\d+)-(\d+)% speed improvement/);
                if (match) {
                    const avgImprovement = (parseInt(match[1]) + parseInt(match[2])) / 2;
                    speedImprovementPercent = Math.max(speedImprovementPercent, avgImprovement);
                }
            }
        });
        
        return {
            monthly: monthlyCostSavings,
            speedImprovement: speedImprovementPercent,
            roi: monthlyCostSavings * 12 // Annual savings
        };
    }

    // Get applicable guidelines based on current performance
    getApplicableGuidelines(analysis) {
        const applicable = [];
        
        Object.entries(this.guidelines).forEach(([category, guidelines]) => {
            guidelines.forEach(guideline => {
                if (this.evaluateCondition(guideline.condition, analysis)) {
                    applicable.push({
                        category,
                        ...guideline
                    });
                }
            });
        });
        
        return applicable;
    }

    // Helper methods
    getPerformanceLevel(score) {
        if (score >= 80) return 'excellent';
        if (score >= 60) return 'good';
        if (score >= 40) return 'acceptable';
        return 'poor';
    }

    evaluateCondition(condition, analysis) {
        // Simple condition evaluation - in production, this would be more sophisticated
        if (condition.includes('cacheHitRate < 0.4')) {
            return analysis.caching.hitRate < 0.4;
        }
        if (condition.includes('avgCostPerRequest > 0.10')) {
            return analysis.costEfficiency.avgCostPerRequest > 0.10;
        }
        if (condition.includes('avgResponseTime > 30000')) {
            return analysis.gameGeneration.avgTime > 30000;
        }
        // Add more condition evaluations as needed
        return false;
    }

    deduplicateRecommendations(recommendations) {
        const seen = new Set();
        return recommendations.filter(rec => {
            const key = `${rec.category}-${rec.recommendation}`;
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
        });
    }

    getImplementationTimeframe(recommendation) {
        const effortTimeframes = {
            'low': 'immediate',
            'medium': 'shortTerm',
            'high': 'mediumTerm'
        };
        
        if (recommendation.priority === 'high' && recommendation.effort === 'low') {
            return 'immediate';
        }
        
        return effortTimeframes[recommendation.effort] || 'shortTerm';
    }

    getEstimatedImplementationTime(recommendation) {
        const timeEstimates = {
            'immediate': '1-3 days',
            'shortTerm': '1-2 weeks',
            'mediumTerm': '2-6 weeks',
            'longTerm': '2-3 months'
        };
        
        const timeframe = this.getImplementationTimeframe(recommendation);
        return timeEstimates[timeframe];
    }

    getImplementationDependencies(recommendation) {
        // Simple dependency mapping - in production, this would be more comprehensive
        const dependencies = {
            'caching': ['DynamoDB table setup', 'Cache service deployment'],
            'performance': ['Performance monitoring setup'],
            'cost': ['Cost monitoring dashboard', 'Budget alerts configuration']
        };
        
        return dependencies[recommendation.category] || [];
    }

    // Generate optimization guidelines document
    generateOptimizationGuidelines() {
        return {
            title: 'AI Game Generator Optimization Guidelines',
            version: '1.0',
            lastUpdated: new Date().toISOString(),
            sections: {
                caching: {
                    title: 'Caching Optimization',
                    guidelines: this.guidelines.caching,
                    bestPractices: [
                        'Cache frequently requested game types with longer TTL',
                        'Implement cache warming for popular prompts',
                        'Use tiered caching strategy based on request complexity',
                        'Monitor cache hit rates and adjust strategies accordingly'
                    ]
                },
                modelSelection: {
                    title: 'Model Selection Optimization',
                    guidelines: this.guidelines.modelSelection,
                    bestPractices: [
                        'Use complexity scoring to select appropriate models',
                        'Implement cost-aware routing for budget constraints',
                        'Monitor model performance and adjust selection criteria',
                        'Use fallback strategies for model failures'
                    ]
                },
                infrastructure: {
                    title: 'Infrastructure Optimization',
                    guidelines: this.guidelines.infrastructure,
                    bestPractices: [
                        'Enable auto-scaling for variable workloads',
                        'Use provisioned concurrency for consistent performance',
                        'Monitor resource utilization and right-size instances',
                        'Implement circuit breakers for resilience'
                    ]
                }
            },
            performanceTargets: this.performanceTargets
        };
    }
}

export default OptimizationGuidelinesService;