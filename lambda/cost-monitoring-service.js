// Cost Monitoring and Optimization Service
import { CloudWatchClient, PutMetricDataCommand } from "@aws-sdk/client-cloudwatch";
import { CostExplorerClient, GetCostAndUsageCommand } from "@aws-sdk/client-cost-explorer";
import { SNSClient, PublishCommand } from "@aws-sdk/client-sns";
import { Logger } from '@aws-lambda-powertools/logger';

const cloudWatch = new CloudWatchClient({ region: process.env.AWS_REGION });
const costExplorer = new CostExplorerClient({ region: 'us-east-1' }); // Cost Explorer is only in us-east-1
const sns = new SNSClient({ region: process.env.AWS_REGION });
const logger = new Logger();

class CostMonitoringService {
    constructor() {
        this.costThresholds = {
            bedrock: {
                daily: 100,    // $100 per day
                monthly: 2000  // $2000 per month
            },
            sagemaker: {
                daily: 50,     // $50 per day
                monthly: 1000  // $1000 per month
            },
            lambda: {
                daily: 20,     // $20 per day
                monthly: 400   // $400 per month
            },
            total: {
                daily: 200,    // $200 per day
                monthly: 4000  // $4000 per month
            }
        };
    }

    async checkDailyCosts() {
        try {
            const today = new Date();
            const yesterday = new Date(today);
            yesterday.setDate(yesterday.getDate() - 1);

            const params = {
                TimePeriod: {
                    Start: yesterday.toISOString().split('T')[0],
                    End: today.toISOString().split('T')[0]
                },
                Granularity: 'DAILY',
                Metrics: ['BlendedCost'],
                GroupBy: [
                    {
                        Type: 'DIMENSION',
                        Key: 'SERVICE'
                    }
                ]
            };

            const command = new GetCostAndUsageCommand(params);
            const response = await costExplorer.send(command);

            const costs = this.parseCostResponse(response);
            await this.evaluateCostThresholds(costs, 'daily');
            await this.publishCostMetrics(costs);

            return costs;
        } catch (error) {
            logger.error('Failed to check daily costs', { error: error.message });
            throw error;
        }
    }

    async checkMonthlyCosts() {
        try {
            const today = new Date();
            const firstDayOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);

            const params = {
                TimePeriod: {
                    Start: firstDayOfMonth.toISOString().split('T')[0],
                    End: today.toISOString().split('T')[0]
                },
                Granularity: 'MONTHLY',
                Metrics: ['BlendedCost'],
                GroupBy: [
                    {
                        Type: 'DIMENSION',
                        Key: 'SERVICE'
                    }
                ]
            };

            const command = new GetCostAndUsageCommand(params);
            const response = await costExplorer.send(command);

            const costs = this.parseCostResponse(response);
            await this.evaluateCostThresholds(costs, 'monthly');

            return costs;
        } catch (error) {
            logger.error('Failed to check monthly costs', { error: error.message });
            throw error;
        }
    }

    parseCostResponse(response) {
        const costs = {
            bedrock: 0,
            sagemaker: 0,
            lambda: 0,
            apigateway: 0,
            s3: 0,
            total: 0
        };

        if (response.ResultsByTime && response.ResultsByTime.length > 0) {
            const resultsByTime = response.ResultsByTime[0];
            
            if (resultsByTime.Groups) {
                resultsByTime.Groups.forEach(group => {
                    const serviceName = group.Keys[0].toLowerCase();
                    const cost = parseFloat(group.Metrics.BlendedCost.Amount);

                    if (serviceName.includes('bedrock')) {
                        costs.bedrock += cost;
                    } else if (serviceName.includes('sagemaker')) {
                        costs.sagemaker += cost;
                    } else if (serviceName.includes('lambda')) {
                        costs.lambda += cost;
                    } else if (serviceName.includes('apigateway')) {
                        costs.apigateway += cost;
                    } else if (serviceName.includes('s3')) {
                        costs.s3 += cost;
                    }

                    costs.total += cost;
                });
            }
        }

        return costs;
    }

    async evaluateCostThresholds(costs, period) {
        const alerts = [];

        // Check Bedrock costs
        if (costs.bedrock > this.costThresholds.bedrock[period]) {
            alerts.push({
                service: 'Bedrock',
                cost: costs.bedrock,
                threshold: this.costThresholds.bedrock[period],
                period: period,
                severity: 'HIGH'
            });
        }

        // Check SageMaker costs
        if (costs.sagemaker > this.costThresholds.sagemaker[period]) {
            alerts.push({
                service: 'SageMaker',
                cost: costs.sagemaker,
                threshold: this.costThresholds.sagemaker[period],
                period: period,
                severity: 'HIGH'
            });
        }

        // Check Lambda costs
        if (costs.lambda > this.costThresholds.lambda[period]) {
            alerts.push({
                service: 'Lambda',
                cost: costs.lambda,
                threshold: this.costThresholds.lambda[period],
                period: period,
                severity: 'MEDIUM'
            });
        }

        // Check total costs
        if (costs.total > this.costThresholds.total[period]) {
            alerts.push({
                service: 'Total',
                cost: costs.total,
                threshold: this.costThresholds.total[period],
                period: period,
                severity: 'CRITICAL'
            });
        }

        // Send alerts if any thresholds exceeded
        if (alerts.length > 0) {
            await this.sendCostAlerts(alerts);
        }

        return alerts;
    }

    async sendCostAlerts(alerts) {
        for (const alert of alerts) {
            const message = {
                alert: 'Cost Threshold Exceeded',
                service: alert.service,
                currentCost: alert.cost,
                threshold: alert.threshold,
                period: alert.period,
                severity: alert.severity,
                timestamp: new Date().toISOString(),
                recommendations: this.getCostOptimizationRecommendations(alert.service)
            };

            const params = {
                TopicArn: process.env.COST_ALERT_SNS_TOPIC,
                Message: JSON.stringify(message, null, 2),
                Subject: `AI Game Generator - ${alert.severity} Cost Alert: ${alert.service}`
            };

            try {
                const command = new PublishCommand(params);
                await sns.send(command);
                logger.info('Cost alert sent', { service: alert.service, cost: alert.cost });
            } catch (error) {
                logger.error('Failed to send cost alert', { 
                    service: alert.service, 
                    error: error.message 
                });
            }
        }
    }

    getCostOptimizationRecommendations(service) {
        const recommendations = {
            'Bedrock': [
                'Consider using Nova Lite for simpler tasks instead of Nova Pro',
                'Implement request caching to reduce duplicate model invocations',
                'Use batch processing for multiple game generations',
                'Review and optimize prompt lengths to reduce token usage'
            ],
            'SageMaker': [
                'Consider using on-demand endpoints instead of provisioned capacity',
                'Implement auto-scaling for endpoints based on traffic',
                'Use smaller instance types for development/testing',
                'Consider serverless inference for infrequent usage'
            ],
            'Lambda': [
                'Optimize memory allocation based on actual usage',
                'Reduce cold start times by keeping functions warm',
                'Use provisioned concurrency only when necessary',
                'Optimize code to reduce execution time'
            ],
            'Total': [
                'Review all service usage patterns',
                'Implement comprehensive cost monitoring',
                'Consider reserved capacity for predictable workloads',
                'Set up budget alerts for proactive cost management'
            ]
        };

        return recommendations[service] || ['Review service usage and optimize based on patterns'];
    }

    async publishCostMetrics(costs) {
        const metricData = Object.entries(costs).map(([service, cost]) => ({
            MetricName: 'DailyCost',
            Value: cost,
            Unit: 'None',
            Dimensions: [
                {
                    Name: 'Service',
                    Value: service
                },
                {
                    Name: 'Environment',
                    Value: process.env.ENVIRONMENT || 'production'
                }
            ],
            Timestamp: new Date()
        }));

        try {
            const command = new PutMetricDataCommand({
                Namespace: 'AIGameGenerator/Cost',
                MetricData: metricData
            });

            await cloudWatch.send(command);
            logger.info('Cost metrics published', { services: Object.keys(costs) });
        } catch (error) {
            logger.error('Failed to publish cost metrics', { error: error.message });
        }
    }

    async generateCostOptimizationReport() {
        try {
            const dailyCosts = await this.checkDailyCosts();
            const monthlyCosts = await this.checkMonthlyCosts();

            const report = {
                timestamp: new Date().toISOString(),
                dailyCosts: dailyCosts,
                monthlyCosts: monthlyCosts,
                optimizationRecommendations: {
                    immediate: [
                        'Implement request caching for Bedrock models',
                        'Use intelligent model routing to optimize costs',
                        'Set up auto-scaling for SageMaker endpoints'
                    ],
                    shortTerm: [
                        'Analyze usage patterns for reserved capacity opportunities',
                        'Implement batch processing for bulk operations',
                        'Optimize Lambda memory allocation'
                    ],
                    longTerm: [
                        'Consider multi-region deployment for cost optimization',
                        'Implement comprehensive cost allocation tagging',
                        'Set up automated cost optimization workflows'
                    ]
                },
                projectedMonthlyCost: dailyCosts.total * 30,
                costTrends: await this.analyzeCostTrends()
            };

            return report;
        } catch (error) {
            logger.error('Failed to generate cost optimization report', { error: error.message });
            throw error;
        }
    }

    async analyzeCostTrends() {
        // Analyze cost trends over the past 7 days
        const endDate = new Date();
        const startDate = new Date();
        startDate.setDate(startDate.getDate() - 7);

        try {
            const params = {
                TimePeriod: {
                    Start: startDate.toISOString().split('T')[0],
                    End: endDate.toISOString().split('T')[0]
                },
                Granularity: 'DAILY',
                Metrics: ['BlendedCost']
            };

            const command = new GetCostAndUsageCommand(params);
            const response = await costExplorer.send(command);

            const trends = response.ResultsByTime.map(result => ({
                date: result.TimePeriod.Start,
                cost: parseFloat(result.Total.BlendedCost.Amount)
            }));

            return {
                weeklyTrend: trends,
                averageDailyCost: trends.reduce((sum, day) => sum + day.cost, 0) / trends.length,
                trendDirection: this.calculateTrendDirection(trends)
            };
        } catch (error) {
            logger.error('Failed to analyze cost trends', { error: error.message });
            return null;
        }
    }

    calculateTrendDirection(trends) {
        if (trends.length < 2) return 'insufficient_data';
        
        const firstHalf = trends.slice(0, Math.floor(trends.length / 2));
        const secondHalf = trends.slice(Math.floor(trends.length / 2));
        
        const firstHalfAvg = firstHalf.reduce((sum, day) => sum + day.cost, 0) / firstHalf.length;
        const secondHalfAvg = secondHalf.reduce((sum, day) => sum + day.cost, 0) / secondHalf.length;
        
        if (secondHalfAvg > firstHalfAvg * 1.1) return 'increasing';
        if (secondHalfAvg < firstHalfAvg * 0.9) return 'decreasing';
        return 'stable';
    }
}

export default CostMonitoringService;

// Lambda handler for cost monitoring
export const handler = async (event) => {
    const costService = new CostMonitoringService();
    
    try {
        const { action } = event;
        
        let result;
        switch (action) {
            case 'check_daily':
                result = await costService.checkDailyCosts();
                break;
            case 'check_monthly':
                result = await costService.checkMonthlyCosts();
                break;
            case 'generate_report':
                result = await costService.generateCostOptimizationReport();
                break;
            default:
                // Default to daily cost check
                result = await costService.checkDailyCosts();
        }
        
        return {
            statusCode: 200,
            body: JSON.stringify({
                success: true,
                data: result,
                timestamp: new Date().toISOString()
            })
        };
    } catch (error) {
        logger.error('Cost monitoring failed', { error: error.message });
        return {
            statusCode: 500,
            body: JSON.stringify({
                success: false,
                error: error.message,
                timestamp: new Date().toISOString()
            })
        };
    }
};