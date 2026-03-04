// src/services/CostMonitoringService.js
import { CostExplorerClient, GetCostAndUsageCommand, GetDimensionValuesCommand } from "@aws-sdk/client-cost-explorer";
import { BudgetsClient, CreateBudgetCommand, DescribeBudgetsCommand } from "@aws-sdk/client-budgets";
import { CloudWatchClient, PutMetricDataCommand, PutMetricAlarmCommand, GetMetricStatisticsCommand } from "@aws-sdk/client-cloudwatch";
import { SNSClient, PublishCommand } from "@aws-sdk/client-sns";

class CostMonitoringService {
    constructor() {
        this.costExplorer = new CostExplorerClient({ region: 'us-east-1' }); // Cost Explorer is only in us-east-1
        this.budgets = new BudgetsClient({ region: 'us-east-1' });
        this.cloudWatch = new CloudWatchClient({ region: process.env.AWS_REGION });
        this.sns = new SNSClient({ region: process.env.AWS_REGION });
        
        this.accountId = process.env.AWS_ACCOUNT_ID;
        this.alertTopicArn = process.env.COST_ALERT_TOPIC_ARN;
        
        // Cost thresholds for different services (in USD)
        this.costThresholds = {
            bedrock: { daily: 10, monthly: 200 },
            sagemaker: { daily: 15, monthly: 300 },
            lambda: { daily: 5, monthly: 100 },
            s3: { daily: 2, monthly: 50 },
            total: { daily: 50, monthly: 1000 }
        };
    }

    // Get current month costs by service
    async getCurrentMonthCosts() {
        try {
            const now = new Date();
            const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
            const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0);

            const command = new GetCostAndUsageCommand({
                TimePeriod: {
                    Start: startOfMonth.toISOString().split('T')[0],
                    End: endOfMonth.toISOString().split('T')[0]
                },
                Granularity: 'DAILY',
                Metrics: ['BlendedCost', 'UsageQuantity'],
                GroupBy: [
                    {
                        Type: 'DIMENSION',
                        Key: 'SERVICE'
                    }
                ],
                Filter: {
                    Dimensions: {
                        Key: 'SERVICE',
                        Values: ['Amazon Bedrock', 'Amazon SageMaker', 'AWS Lambda', 'Amazon Simple Storage Service']
                    }
                }
            });

            const response = await this.costExplorer.send(command);
            return this.processCostData(response.ResultsByTime);
        } catch (error) {
            console.error('Error fetching cost data:', error);
            throw error;
        }
    }

    // Process and aggregate cost data
    processCostData(resultsByTime) {
        const serviceCosts = {};
        let totalCost = 0;

        resultsByTime.forEach(timeResult => {
            timeResult.Groups.forEach(group => {
                const serviceName = this.normalizeServiceName(group.Keys[0]);
                const cost = parseFloat(group.Metrics.BlendedCost.Amount);
                
                if (!serviceCosts[serviceName]) {
                    serviceCosts[serviceName] = 0;
                }
                serviceCosts[serviceName] += cost;
                totalCost += cost;
            });
        });

        return {
            serviceCosts,
            totalCost,
            timestamp: new Date().toISOString()
        };
    }

    // Normalize AWS service names for consistency
    normalizeServiceName(serviceName) {
        const nameMap = {
            'Amazon Bedrock': 'bedrock',
            'Amazon SageMaker': 'sagemaker',
            'AWS Lambda': 'lambda',
            'Amazon Simple Storage Service': 's3'
        };
        return nameMap[serviceName] || serviceName.toLowerCase();
    }

    // Check if costs exceed thresholds and send alerts
    async checkCostThresholds() {
        try {
            const costData = await this.getCurrentMonthCosts();
            const alerts = [];

            // Check individual service thresholds
            Object.entries(costData.serviceCosts).forEach(([service, cost]) => {
                const threshold = this.costThresholds[service];
                if (threshold && cost > threshold.monthly) {
                    alerts.push({
                        type: 'monthly_threshold_exceeded',
                        service,
                        currentCost: cost,
                        threshold: threshold.monthly,
                        severity: 'high'
                    });
                }
            });

            // Check total cost threshold
            if (costData.totalCost > this.costThresholds.total.monthly) {
                alerts.push({
                    type: 'total_monthly_threshold_exceeded',
                    service: 'total',
                    currentCost: costData.totalCost,
                    threshold: this.costThresholds.total.monthly,
                    severity: 'critical'
                });
            }

            // Send alerts if any thresholds are exceeded
            if (alerts.length > 0) {
                await this.sendCostAlerts(alerts, costData);
            }

            // Publish metrics to CloudWatch
            await this.publishCostMetrics(costData);

            return {
                costData,
                alerts,
                status: alerts.length > 0 ? 'alerts_triggered' : 'within_thresholds'
            };
        } catch (error) {
            console.error('Error checking cost thresholds:', error);
            throw error;
        }
    }

    // Send cost alerts via SNS
    async sendCostAlerts(alerts, costData) {
        try {
            const message = this.formatAlertMessage(alerts, costData);
            
            const command = new PublishCommand({
                TopicArn: this.alertTopicArn,
                Subject: `AWS Cost Alert - AI Game Generator`,
                Message: message
            });

            await this.sns.send(command);
            console.log('Cost alerts sent successfully');
        } catch (error) {
            console.error('Error sending cost alerts:', error);
        }
    }

    // Format alert message for SNS
    formatAlertMessage(alerts, costData) {
        let message = `AWS Cost Alert - AI Game Generator\n\n`;
        message += `Current Month Total Cost: $${costData.totalCost.toFixed(2)}\n\n`;
        
        message += `Service Breakdown:\n`;
        Object.entries(costData.serviceCosts).forEach(([service, cost]) => {
            message += `- ${service}: $${cost.toFixed(2)}\n`;
        });
        
        message += `\nAlerts:\n`;
        alerts.forEach(alert => {
            message += `- ${alert.service.toUpperCase()}: $${alert.currentCost.toFixed(2)} exceeds threshold of $${alert.threshold} (${alert.severity})\n`;
        });
        
        message += `\nTimestamp: ${costData.timestamp}\n`;
        message += `\nRecommendations:\n`;
        message += `- Review usage patterns and optimize resource allocation\n`;
        message += `- Consider scaling down non-critical resources\n`;
        message += `- Enable cost optimization features like caching and auto-scaling\n`;
        
        return message;
    }

    // Publish cost metrics to CloudWatch
    async publishCostMetrics(costData) {
        try {
            const metricData = [];

            // Individual service metrics
            Object.entries(costData.serviceCosts).forEach(([service, cost]) => {
                metricData.push({
                    MetricName: 'MonthlyCost',
                    Dimensions: [
                        {
                            Name: 'Service',
                            Value: service
                        }
                    ],
                    Value: cost,
                    Unit: 'None',
                    Timestamp: new Date()
                });
            });

            // Total cost metric
            metricData.push({
                MetricName: 'TotalMonthlyCost',
                Value: costData.totalCost,
                Unit: 'None',
                Timestamp: new Date()
            });

            const command = new PutMetricDataCommand({
                Namespace: 'AIGameGenerator/Costs',
                MetricData: metricData
            });

            await this.cloudWatch.send(command);
            console.log('Cost metrics published to CloudWatch');
        } catch (error) {
            console.error('Error publishing cost metrics:', error);
        }
    }

    // Create or update budget for cost control
    async createBudget(budgetName, budgetAmount, timeUnit = 'MONTHLY') {
        try {
            const budget = {
                BudgetName: budgetName,
                BudgetLimit: {
                    Amount: budgetAmount.toString(),
                    Unit: 'USD'
                },
                TimeUnit: timeUnit,
                BudgetType: 'COST',
                CostFilters: {
                    Service: ['Amazon Bedrock', 'Amazon SageMaker', 'AWS Lambda', 'Amazon Simple Storage Service']
                }
            };

            const subscribers = [
                {
                    SubscriptionType: 'SNS',
                    Address: this.alertTopicArn
                }
            ];

            const notificationsWithSubscribers = [
                {
                    Notification: {
                        NotificationType: 'ACTUAL',
                        ComparisonOperator: 'GREATER_THAN',
                        Threshold: 80,
                        ThresholdType: 'PERCENTAGE'
                    },
                    Subscribers: subscribers
                },
                {
                    Notification: {
                        NotificationType: 'FORECASTED',
                        ComparisonOperator: 'GREATER_THAN',
                        Threshold: 100,
                        ThresholdType: 'PERCENTAGE'
                    },
                    Subscribers: subscribers
                }
            ];

            const command = new CreateBudgetCommand({
                AccountId: this.accountId,
                Budget: budget,
                NotificationsWithSubscribers: notificationsWithSubscribers
            });

            await this.budgets.send(command);
            console.log(`Budget ${budgetName} created successfully`);
        } catch (error) {
            console.error('Error creating budget:', error);
            throw error;
        }
    }

    // Get cost optimization recommendations
    async getCostOptimizationRecommendations(costData) {
        const recommendations = [];

        // Analyze service costs and provide recommendations
        Object.entries(costData.serviceCosts).forEach(([service, cost]) => {
            switch (service) {
                case 'bedrock':
                    if (cost > this.costThresholds.bedrock.monthly * 0.8) {
                        recommendations.push({
                            service,
                            recommendation: 'Consider implementing response caching to reduce Bedrock API calls',
                            potentialSavings: cost * 0.3,
                            priority: 'high'
                        });
                    }
                    break;
                    
                case 'sagemaker':
                    if (cost > this.costThresholds.sagemaker.monthly * 0.8) {
                        recommendations.push({
                            service,
                            recommendation: 'Enable auto-scaling and consider serverless inference for variable workloads',
                            potentialSavings: cost * 0.4,
                            priority: 'high'
                        });
                    }
                    break;
                    
                case 'lambda':
                    if (cost > this.costThresholds.lambda.monthly * 0.8) {
                        recommendations.push({
                            service,
                            recommendation: 'Optimize memory allocation and enable provisioned concurrency for consistent workloads',
                            potentialSavings: cost * 0.2,
                            priority: 'medium'
                        });
                    }
                    break;
                    
                case 's3':
                    if (cost > this.costThresholds.s3.monthly * 0.8) {
                        recommendations.push({
                            service,
                            recommendation: 'Implement intelligent tiering and lifecycle policies for storage optimization',
                            potentialSavings: cost * 0.25,
                            priority: 'medium'
                        });
                    }
                    break;
            }
        });

        return recommendations;
    }

    // Set up comprehensive budget alerts
    async setupBudgetAlerts() {
        try {
            const budgets = [
                {
                    name: 'AI-Game-Generator-Monthly-Budget',
                    amount: 1000,
                    timeUnit: 'MONTHLY',
                    services: ['Amazon Bedrock', 'Amazon SageMaker', 'AWS Lambda', 'Amazon Simple Storage Service'],
                    alerts: [
                        { threshold: 50, type: 'ACTUAL' },
                        { threshold: 80, type: 'ACTUAL' },
                        { threshold: 100, type: 'FORECASTED' }
                    ]
                },
                {
                    name: 'AI-Services-Daily-Budget',
                    amount: 50,
                    timeUnit: 'DAILY',
                    services: ['Amazon Bedrock', 'Amazon SageMaker'],
                    alerts: [
                        { threshold: 80, type: 'ACTUAL' },
                        { threshold: 100, type: 'FORECASTED' }
                    ]
                }
            ];

            const results = [];
            for (const budgetConfig of budgets) {
                try {
                    await this.createAdvancedBudget(budgetConfig);
                    results.push({ budget: budgetConfig.name, status: 'created' });
                } catch (error) {
                    results.push({ budget: budgetConfig.name, status: 'failed', error: error.message });
                }
            }

            return results;
        } catch (error) {
            console.error('Error setting up budget alerts:', error);
            throw error;
        }
    }

    // Create advanced budget with multiple alert thresholds
    async createAdvancedBudget(budgetConfig) {
        try {
            const budget = {
                BudgetName: budgetConfig.name,
                BudgetLimit: {
                    Amount: budgetConfig.amount.toString(),
                    Unit: 'USD'
                },
                TimeUnit: budgetConfig.timeUnit,
                BudgetType: 'COST',
                CostFilters: {
                    Service: budgetConfig.services
                }
            };

            const subscribers = [
                {
                    SubscriptionType: 'SNS',
                    Address: this.alertTopicArn
                }
            ];

            const notificationsWithSubscribers = budgetConfig.alerts.map(alert => ({
                Notification: {
                    NotificationType: alert.type,
                    ComparisonOperator: 'GREATER_THAN',
                    Threshold: alert.threshold,
                    ThresholdType: 'PERCENTAGE'
                },
                Subscribers: subscribers
            }));

            const command = new CreateBudgetCommand({
                AccountId: this.accountId,
                Budget: budget,
                NotificationsWithSubscribers: notificationsWithSubscribers
            });

            await this.budgets.send(command);
            console.log(`Advanced budget ${budgetConfig.name} created successfully`);
        } catch (error) {
            console.error(`Error creating advanced budget ${budgetConfig.name}:`, error);
            throw error;
        }
    }

    // Real-time cost monitoring with immediate alerts
    async enableRealTimeCostMonitoring() {
        try {
            // Set up CloudWatch custom metrics for real-time cost tracking
            const costMetrics = [
                {
                    MetricName: 'BedrockCostPerHour',
                    Namespace: 'AIGameGenerator/Costs/RealTime',
                    Unit: 'None'
                },
                {
                    MetricName: 'SageMakerCostPerHour',
                    Namespace: 'AIGameGenerator/Costs/RealTime',
                    Unit: 'None'
                },
                {
                    MetricName: 'TotalCostPerHour',
                    Namespace: 'AIGameGenerator/Costs/RealTime',
                    Unit: 'None'
                }
            ];

            // Create CloudWatch alarms for real-time cost monitoring
            for (const metric of costMetrics) {
                await this.createRealTimeCostAlarm(metric);
            }

            console.log('Real-time cost monitoring enabled');
            return { status: 'enabled', metrics: costMetrics.length };
        } catch (error) {
            console.error('Error enabling real-time cost monitoring:', error);
            throw error;
        }
    }

    // Create real-time cost alarm
    async createRealTimeCostAlarm(metric) {
        const alarmName = `${metric.MetricName}-Alert`;
        const threshold = this.getThresholdForMetric(metric.MetricName);

        const command = new PutMetricAlarmCommand({
            AlarmName: alarmName,
            AlarmDescription: `Real-time cost alert for ${metric.MetricName}`,
            MetricName: metric.MetricName,
            Namespace: metric.Namespace,
            Statistic: 'Sum',
            Period: 3600, // 1 hour
            EvaluationPeriods: 1,
            Threshold: threshold,
            ComparisonOperator: 'GreaterThanThreshold',
            AlarmActions: [
                this.alertTopicArn
            ],
            TreatMissingData: 'notBreaching'
        });

        await this.cloudWatch.send(command);
        console.log(`Created real-time cost alarm: ${alarmName}`);
    }

    // Get threshold for specific metric
    getThresholdForMetric(metricName) {
        const thresholds = {
            'BedrockCostPerHour': 5.0,
            'SageMakerCostPerHour': 8.0,
            'TotalCostPerHour': 15.0
        };
        return thresholds[metricName] || 10.0;
    }

    // Track cost per operation for detailed analysis
    async trackOperationCost(operation, cost, metadata = {}) {
        try {
            const metricData = [
                {
                    MetricName: 'CostPerOperation',
                    Dimensions: [
                        {
                            Name: 'Operation',
                            Value: operation
                        },
                        {
                            Name: 'Service',
                            Value: metadata.service || 'unknown'
                        }
                    ],
                    Value: cost,
                    Unit: 'None',
                    Timestamp: new Date()
                }
            ];

            const command = new PutMetricDataCommand({
                Namespace: 'AIGameGenerator/Costs/Operations',
                MetricData: metricData
            });

            await this.cloudWatch.send(command);
        } catch (error) {
            console.error('Error tracking operation cost:', error);
        }
    }

    // Generate cost report
    async generateCostReport() {
        try {
            const costData = await this.getCurrentMonthCosts();
            const recommendations = await this.getCostOptimizationRecommendations(costData);
            
            const report = {
                reportDate: new Date().toISOString(),
                totalMonthlyCost: costData.totalCost,
                serviceCosts: costData.serviceCosts,
                costTrends: await this.getCostTrends(),
                recommendations,
                projectedMonthlyCost: this.projectMonthlyCost(costData),
                budgetStatus: await this.getBudgetStatus(),
                realTimeMetrics: await this.getRealTimeMetrics(),
                costEfficiencyScore: this.calculateCostEfficiencyScore(costData)
            };

            return report;
        } catch (error) {
            console.error('Error generating cost report:', error);
            throw error;
        }
    }

    // Get real-time cost metrics
    async getRealTimeMetrics() {
        try {
            const endTime = new Date();
            const startTime = new Date(endTime.getTime() - 24 * 60 * 60 * 1000); // Last 24 hours

            const metrics = ['BedrockCostPerHour', 'SageMakerCostPerHour', 'TotalCostPerHour'];
            const realTimeData = {};

            for (const metricName of metrics) {
                const command = new GetMetricStatisticsCommand({
                    Namespace: 'AIGameGenerator/Costs/RealTime',
                    MetricName: metricName,
                    StartTime: startTime,
                    EndTime: endTime,
                    Period: 3600,
                    Statistics: ['Sum', 'Average']
                });

                try {
                    const response = await this.cloudWatch.send(command);
                    realTimeData[metricName] = response.Datapoints || [];
                } catch (error) {
                    console.warn(`Could not fetch real-time data for ${metricName}:`, error.message);
                    realTimeData[metricName] = [];
                }
            }

            return realTimeData;
        } catch (error) {
            console.error('Error getting real-time metrics:', error);
            return {};
        }
    }

    // Calculate cost efficiency score (0-100)
    calculateCostEfficiencyScore(costData) {
        let score = 100;
        
        // Deduct points for high costs relative to thresholds
        Object.entries(costData.serviceCosts).forEach(([service, cost]) => {
            const threshold = this.costThresholds[service];
            if (threshold) {
                const utilizationRatio = cost / threshold.monthly;
                if (utilizationRatio > 1) {
                    score -= Math.min(30, (utilizationRatio - 1) * 20);
                }
            }
        });

        // Bonus points for staying under budget
        if (costData.totalCost < this.costThresholds.total.monthly * 0.8) {
            score += 10;
        }

        return Math.max(0, Math.min(100, Math.round(score)));
    }

    // Project monthly cost based on current usage
    projectMonthlyCost(costData) {
        const currentDate = new Date();
        const daysInMonth = new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 0).getDate();
        const daysPassed = currentDate.getDate();
        
        return (costData.totalCost / daysPassed) * daysInMonth;
    }

    // Get cost trends for the last 3 months
    async getCostTrends() {
        try {
            const now = new Date();
            const threeMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 3, 1);

            const command = new GetCostAndUsageCommand({
                TimePeriod: {
                    Start: threeMonthsAgo.toISOString().split('T')[0],
                    End: now.toISOString().split('T')[0]
                },
                Granularity: 'MONTHLY',
                Metrics: ['BlendedCost']
            });

            const response = await this.costExplorer.send(command);
            return response.ResultsByTime.map(result => ({
                month: result.TimePeriod.Start,
                cost: parseFloat(result.Total.BlendedCost.Amount)
            }));
        } catch (error) {
            console.error('Error fetching cost trends:', error);
            return [];
        }
    }

    // Get current budget status
    async getBudgetStatus() {
        try {
            const command = new DescribeBudgetsCommand({
                AccountId: this.accountId
            });

            const response = await this.budgets.send(command);
            return response.Budgets.map(budget => ({
                name: budget.BudgetName,
                limit: parseFloat(budget.BudgetLimit.Amount),
                spent: parseFloat(budget.CalculatedSpend?.ActualSpend?.Amount || 0),
                forecasted: parseFloat(budget.CalculatedSpend?.ForecastedSpend?.Amount || 0)
            }));
        } catch (error) {
            console.error('Error fetching budget status:', error);
            return [];
        }
    }
}

export default CostMonitoringService;