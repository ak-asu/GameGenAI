// lambda/performance-benchmark.js
// Automated performance benchmarking Lambda function

import { CloudWatchClient, PutMetricDataCommand } from "@aws-sdk/client-cloudwatch";
import { SNSClient, PublishCommand } from "@aws-sdk/client-sns";

const cloudWatch = new CloudWatchClient({ region: process.env.AWS_REGION });
const sns = new SNSClient({ region: process.env.AWS_REGION });

// Performance benchmarks and targets
const PERFORMANCE_TARGETS = {
    gameGeneration: {
        excellent: { maxTime: 10000, maxCost: 0.03 },
        good: { maxTime: 20000, maxCost: 0.06 },
        acceptable: { maxTime: 45000, maxCost: 0.12 },
        poor: { maxTime: 90000, maxCost: 0.25 }
    },
    caching: {
        excellent: { hitRate: 0.8, avgReadTime: 50 },
        good: { hitRate: 0.6, avgReadTime: 100 },
        acceptable: { hitRate: 0.4, avgReadTime: 200 },
        poor: { hitRate: 0.2, avgReadTime: 500 }
    },
    costEfficiency: {
        excellent: { costPerGame: 0.05, monthlyBudgetUsage: 0.6 },
        good: { costPerGame: 0.10, monthlyBudgetUsage: 0.8 },
        acceptable: { costPerGame: 0.20, monthlyBudgetUsage: 0.95 },
        poor: { costPerGame: 0.50, monthlyBudgetUsage: 1.2 }
    }
};

export const handler = async (event) => {
    console.log('Starting automated performance benchmark...');
    
    try {
        // Run performance benchmarks
        const benchmarkResults = await runPerformanceBenchmarks();
        
        // Analyze results
        const analysis = analyzePerformance(benchmarkResults);
        
        // Publish metrics to CloudWatch
        await publishMetrics(benchmarkResults);
        
        // Send alerts if performance is degraded
        if (analysis.overallScore < 60) {
            await sendPerformanceAlert(analysis);
        }
        
        // Generate optimization recommendations
        const recommendations = generateRecommendations(analysis);
        
        console.log('Performance benchmark completed successfully');
        
        return {
            statusCode: 200,
            body: JSON.stringify({
                timestamp: new Date().toISOString(),
                benchmarkResults,
                analysis,
                recommendations
            })
        };
        
    } catch (error) {
        console.error('Performance benchmark failed:', error);
        
        // Send error alert
        await sendErrorAlert(error);
        
        return {
            statusCode: 500,
            body: JSON.stringify({
                error: error.message,
                timestamp: new Date().toISOString()
            })
        };
    }
};

// Run comprehensive performance benchmarks
async function runPerformanceBenchmarks() {
    const results = {
        timestamp: new Date().toISOString(),
        gameGeneration: await benchmarkGameGeneration(),
        caching: await benchmarkCaching(),
        costEfficiency: await benchmarkCostEfficiency(),
        systemHealth: await checkSystemHealth()
    };
    
    return results;
}

// Benchmark game generation performance
async function benchmarkGameGeneration() {
    const testPrompts = [
        { complexity: 'simple', prompt: 'Create a simple pong game' },
        { complexity: 'medium', prompt: 'Create a platformer with enemies and collectibles' },
        { complexity: 'complex', prompt: 'Create an RPG with inventory and character progression' }
    ];
    
    const results = [];
    
    for (const testCase of testPrompts) {
        const startTime = Date.now();
        
        try {
            // Simulate game generation (in real implementation, this would call the actual service)
            const response = await simulateGameGeneration(testCase);
            
            const duration = Date.now() - startTime;
            
            results.push({
                complexity: testCase.complexity,
                duration,
                cost: response.cost || 0,
                status: 'success',
                performance: evaluatePerformance(duration, PERFORMANCE_TARGETS.gameGeneration)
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

// Benchmark caching performance
async function benchmarkCaching() {
    const testOperations = 100;
    const cacheHits = Math.floor(Math.random() * testOperations * 0.8); // Simulate 0-80% hit rate
    const avgReadTime = 50 + Math.random() * 200; // Simulate 50-250ms read time
    
    const hitRate = cacheHits / testOperations;
    
    return {
        testOperations,
        cacheHits,
        hitRate,
        avgReadTime,
        performance: evaluatePerformance(hitRate, PERFORMANCE_TARGETS.caching, false)
    };
}

// Benchmark cost efficiency
async function benchmarkCostEfficiency() {
    // Simulate cost metrics (in real implementation, this would query actual cost data)
    const monthlyCost = 200 + Math.random() * 600; // $200-800
    const avgCostPerRequest = 0.02 + Math.random() * 0.15; // $0.02-0.17
    const budgetUsage = monthlyCost / 1000; // Assuming $1000 budget
    
    return {
        monthlyCost,
        avgCostPerRequest,
        budgetUsage,
        performance: evaluatePerformance(avgCostPerRequest, PERFORMANCE_TARGETS.costEfficiency, true)
    };
}

// Check system health
async function checkSystemHealth() {
    const services = ['lambda', 'sagemaker', 'bedrock', 'cache'];
    const healthStatus = {};
    
    for (const service of services) {
        // Simulate health check (in real implementation, this would check actual services)
        const isHealthy = Math.random() > 0.1; // 90% chance of being healthy
        healthStatus[service] = isHealthy ? 'healthy' : 'unhealthy';
    }
    
    const unhealthyCount = Object.values(healthStatus).filter(status => status === 'unhealthy').length;
    const overallHealth = unhealthyCount === 0 ? 'healthy' : 
                         unhealthyCount === 1 ? 'degraded' : 'unhealthy';
    
    return {
        services: healthStatus,
        overall: overallHealth,
        timestamp: new Date().toISOString()
    };
}

// Simulate game generation for benchmarking
async function simulateGameGeneration(testCase) {
    // Simulate processing time based on complexity
    const processingTime = {
        'simple': 2000 + Math.random() * 3000,    // 2-5 seconds
        'medium': 5000 + Math.random() * 10000,   // 5-15 seconds
        'complex': 10000 + Math.random() * 20000  // 10-30 seconds
    };
    
    const delay = processingTime[testCase.complexity] || 5000;
    await new Promise(resolve => setTimeout(resolve, delay));
    
    // Simulate cost based on complexity
    const costs = {
        'simple': 0.01 + Math.random() * 0.02,   // $0.01-0.03
        'medium': 0.03 + Math.random() * 0.05,   // $0.03-0.08
        'complex': 0.08 + Math.random() * 0.12   // $0.08-0.20
    };
    
    return {
        gameCode: `// Generated ${testCase.complexity} game code`,
        cost: costs[testCase.complexity] || 0.05,
        modelUsed: testCase.complexity === 'simple' ? 'nova-micro' : 
                  testCase.complexity === 'medium' ? 'nova-lite' : 'nova-pro'
    };
}

// Evaluate performance against benchmarks
function evaluatePerformance(value, benchmark, lowerIsBetter = true) {
    if (lowerIsBetter) {
        if (value <= benchmark.excellent.maxTime || value <= benchmark.excellent.maxCost) return 'excellent';
        if (value <= benchmark.good.maxTime || value <= benchmark.good.maxCost) return 'good';
        if (value <= benchmark.acceptable.maxTime || value <= benchmark.acceptable.maxCost) return 'acceptable';
        return 'poor';
    } else {
        if (value >= benchmark.excellent.hitRate) return 'excellent';
        if (value >= benchmark.good.hitRate) return 'good';
        if (value >= benchmark.acceptable.hitRate) return 'acceptable';
        return 'poor';
    }
}

// Analyze overall performance
function analyzePerformance(benchmarkResults) {
    const scores = {
        gameGeneration: getPerformanceScore(benchmarkResults.gameGeneration.performance),
        caching: getPerformanceScore(benchmarkResults.caching.performance),
        costEfficiency: getPerformanceScore(benchmarkResults.costEfficiency.performance),
        systemHealth: benchmarkResults.systemHealth.overall === 'healthy' ? 100 : 
                     benchmarkResults.systemHealth.overall === 'degraded' ? 70 : 40
    };
    
    const overallScore = Math.round(
        Object.values(scores).reduce((sum, score) => sum + score, 0) / Object.keys(scores).length
    );
    
    const issues = [];
    const strengths = [];
    
    Object.entries(scores).forEach(([category, score]) => {
        if (score < 60) {
            issues.push(`${category} performance needs improvement (score: ${score})`);
        } else if (score > 80) {
            strengths.push(`Excellent ${category} performance (score: ${score})`);
        }
    });
    
    return {
        overallScore,
        categoryScores: scores,
        issues,
        strengths,
        timestamp: new Date().toISOString()
    };
}

// Convert performance level to numeric score
function getPerformanceScore(performance) {
    const scores = {
        'excellent': 100,
        'good': 80,
        'acceptable': 60,
        'poor': 40,
        'critical': 20
    };
    return scores[performance] || 50;
}

// Generate optimization recommendations
function generateRecommendations(analysis) {
    const recommendations = [];
    
    if (analysis.categoryScores.gameGeneration < 70) {
        recommendations.push({
            category: 'performance',
            priority: 'high',
            issue: 'Slow game generation times',
            recommendation: 'Implement more aggressive caching and optimize model selection',
            expectedImprovement: '30-50% reduction in response time'
        });
    }
    
    if (analysis.categoryScores.caching < 70) {
        recommendations.push({
            category: 'caching',
            priority: 'medium',
            issue: 'Low cache efficiency',
            recommendation: 'Increase cache TTL and implement cache warming strategies',
            expectedImprovement: '20-40% improvement in response time'
        });
    }
    
    if (analysis.categoryScores.costEfficiency < 70) {
        recommendations.push({
            category: 'cost',
            priority: 'high',
            issue: 'High operational costs',
            recommendation: 'Implement smarter model routing and cost optimization strategies',
            expectedImprovement: '25-45% cost reduction'
        });
    }
    
    if (analysis.categoryScores.systemHealth < 80) {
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

// Publish metrics to CloudWatch
async function publishMetrics(benchmarkResults) {
    const metricData = [
        {
            MetricName: 'GameGenerationDuration',
            Value: benchmarkResults.gameGeneration.averageDuration,
            Unit: 'Milliseconds',
            Timestamp: new Date()
        },
        {
            MetricName: 'GameGenerationSuccessRate',
            Value: benchmarkResults.gameGeneration.successRate * 100,
            Unit: 'Percent',
            Timestamp: new Date()
        },
        {
            MetricName: 'CacheHitRate',
            Value: benchmarkResults.caching.hitRate * 100,
            Unit: 'Percent',
            Timestamp: new Date()
        },
        {
            MetricName: 'AverageCostPerGame',
            Value: benchmarkResults.gameGeneration.averageCost,
            Unit: 'None',
            Timestamp: new Date()
        }
    ];
    
    const command = new PutMetricDataCommand({
        Namespace: 'AIGameGenerator/Performance/Automated',
        MetricData: metricData
    });
    
    await cloudWatch.send(command);
    console.log('Performance metrics published to CloudWatch');
}

// Send performance alert
async function sendPerformanceAlert(analysis) {
    const message = `
AI Game Generator Performance Alert

Overall Performance Score: ${analysis.overallScore}/100

Issues Detected:
${analysis.issues.map(issue => `- ${issue}`).join('\n')}

Recommendations:
${generateRecommendations(analysis).map(rec => 
    `- ${rec.category.toUpperCase()}: ${rec.recommendation}`
).join('\n')}

Timestamp: ${analysis.timestamp}

Please review the performance dashboard and take appropriate action.
    `;
    
    if (process.env.ALERT_TOPIC_ARN) {
        const command = new PublishCommand({
            TopicArn: process.env.ALERT_TOPIC_ARN,
            Subject: `AI Game Generator Performance Alert - Score: ${analysis.overallScore}`,
            Message: message
        });
        
        await sns.send(command);
        console.log('Performance alert sent');
    }
}

// Send error alert
async function sendErrorAlert(error) {
    const message = `
AI Game Generator Benchmark Error

Error: ${error.message}
Stack: ${error.stack}
Timestamp: ${new Date().toISOString()}

The automated performance benchmark has failed. Please investigate immediately.
    `;
    
    if (process.env.ALERT_TOPIC_ARN) {
        const command = new PublishCommand({
            TopicArn: process.env.ALERT_TOPIC_ARN,
            Subject: 'AI Game Generator Benchmark Error',
            Message: message
        });
        
        await sns.send(command);
        console.log('Error alert sent');
    }
}