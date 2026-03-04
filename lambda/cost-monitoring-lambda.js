// lambda/cost-monitoring-lambda.js
// Lambda function for cost monitoring and optimization

import { CostExplorerClient, GetCostAndUsageCommand } from "@aws-sdk/client-cost-explorer";
import { BudgetsClient, DescribeBudgetsCommand } from "@aws-sdk/client-budgets";
import { CloudWatchClient, PutMetricDataCommand } from "@aws-sdk/client-cloudwatch";
import { SNSClient, PublishCommand } from "@aws-sdk/client-sns";

const costExplorer = new CostExplorerClient({ region: 'us-east-1' });
const budgets = new BudgetsClient({ region: 'us-east-1' });
const cloudWatch = new CloudWatchClient({ region: process.env.AWS_REGION });
const sns = new SNSClient({ region: process.env.AWS_REGION });

export const handler = async (event) => {
    console.log('Starting cost monitoring process...');
    
    const accountId = process.env.AWS_ACCOUNT_ID;
    const alertTopicArn = process.env.COST_ALERT_TOPIC_ARN;
    const monthlyBudget = parseFloat(process.env.MONTHLY_BUDGET_AMOUNT);
    const applicationName = process.env.APPLICATION_NAME;
    
    try {
        // Get current month costs
        const costData = await getCurrentMonthCosts();
        
        // Check budget status
        const budgetStatus = await getBudgetStatus(accountId);
        
        // Analyze cost trends
        const costTrends = await getCostTrends();
        
        // Generate cost report
        const costReport = {
            timestamp: new Date().toISOString(),
            totalMonthlyCost: costData.totalCost,
            serviceCosts: costData.serviceCosts,
            budgetStatus,
            costTrends,
            projectedMonthlyCost: projectMonthlyCost(costData),
            alerts: []
        };
        
        // Check for cost alerts
        const alerts = checkCostThresholds(costData, monthlyBudget);
        costReport.alerts = alerts;
        
        // Publish metrics to CloudWatch
        await publishCostMetrics(costData);
        
        // Send alerts if necessary
        if (alerts.length > 0) {
            await sendCostAlerts(alerts, costReport, alertTopicArn);
        }
        
        // Generate optimization recommendations
        const recommendations = generateOptimizationRecommendations(costData, monthlyBudget);
        costReport.recommendations = recommendations;
        
        console.log('Cost monitoring completed successfully');
        console.log(`Total monthly cost: $${costData.totalCost.toFixed(2)}`);
        console.log(`Projected monthly cost: $${costReport.projectedMonthlyCost.toFixed(2)}`);
        
        return {
            statusCode: 200,
            body: JSON.stringify({
                message: 'Cost monitoring completed successfully',
                costReport,
                alertsTriggered: alerts.length
            })
        };
        
    } catch (error) {
        console.error('Cost monitoring failed:', error);
        
        // Send error notification
        await sendErrorNotification(error.message, alertTopicArn);
        
        return {
            statusCode: 500,
            body: JSON.stringify({
                error: 'Cost monitoring failed',
                message: error.message,
                timestamp: new Date().toISOString()
            })
        };
    }
};

// Get current month costs by service
async function getCurrentMonthCosts() {
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0);

    const command = new GetCostAndUsageCommand({
        TimePeriod: {
            Start: startOfMonth.toISOString().split('T')[0],
            End: endOfMonth.toISOString().split('T')[0]
        },
        Granularity: 'DAILY',
        Metrics: ['BlendedCost'],
        GroupBy: [
            {
                Type: 'DIMENSION',
                Key: 'SERVICE'
            }
        ],
        Filter: {
            Dimensions: {
                Key: 'SERVICE',
                Values: [
                    'Amazon Bedrock',
                    'Amazon SageMaker',
                    'AWS Lambda',
                    'Amazon Simple Storage Service',
                    'Amazon DynamoDB',
                    'Amazon API Gateway'
                ]
            }
        }
    });

    const response = await costExplorer.send(command);
    return processCostData(response.ResultsByTime);
}

// Process and aggregate cost data
function processCostData(resultsByTime) {
    const serviceCosts = {};
    let totalCost = 0;

    resultsByTime.forEach(timeResult => {
        timeResult.Groups.forEach(group => {
            const serviceName = normalizeServiceName(group.Keys[0]);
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

// Normalize AWS service names
function normalizeServiceName(serviceName) {
    const nameMap = {
        'Amazon Bedrock': 'bedrock',
        'Amazon SageMaker': 'sagemaker',
        'AWS Lambda': 'lambda',
        'Amazon Simple Storage Service': 's3',
        'Amazon DynamoDB': 'dynamodb',
        'Amazon API Gateway': 'apigateway'
    };
    return nameMap[serviceName] || serviceName.toLowerCase();
}

// Check cost thresholds and generate alerts
function checkCostThresholds(costData, monthlyBudget) {
    const alerts = [];
    
    // Service-specific thresholds (percentage of total budget)
    const serviceThresholds = {
        bedrock: monthlyBudget * 0.4,      // 40% of budget
        sagemaker: monthlyBudget * 0.3,    // 30% of budget
        lambda: monthlyBudget * 0.15,      // 15% of budget
        s3: monthlyBudget * 0.1,           // 10% of budget
        dynamodb: monthlyBudget * 0.05     // 5% of budget
    };
    
    // Check individual service thresholds
    Object.entries(costData.serviceCosts).forEach(([service, cost]) => {
        const threshold = serviceThresholds[service];
        if (threshold && cost > threshold) {
            alerts.push({
                type: 'service_threshold_exceeded',
                service,
                currentCost: cost,
                threshold,
                severity: cost > threshold * 1.5 ? 'critical' : 'warning'
            });
        }
    });
    
    // Check total cost threshold
    const totalThreshold = monthlyBudget * 0.8; // 80% of budget
    if (costData.totalCost > totalThreshold) {
        alerts.push({
            type: 'total_threshold_exceeded',
            service: 'total',
            currentCost: costData.totalCost,
            threshold: totalThreshold,
            severity: costData.totalCost > monthlyBudget ? 'critical' : 'warning'
        });
    }
    
    return alerts;
}

// Project monthly cost based on current usage
function projectMonthlyCost(costData) {
    const currentDate = new Date();
    const daysInMonth = new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 0).getDate();
    const daysPassed = currentDate.getDate();
    
    if (daysPassed === 0) return 0;
    
    return (costData.totalCost / daysPassed) * daysInMonth;
}

// Get budget status
async function getBudgetStatus(accountId) {
    try {
        const command = new DescribeBudgetsCommand({
            AccountId: accountId
        });

        const response = await budgets.send(command);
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

// Get cost trends for the last 7 days
async function getCostTrends() {
    try {
        const now = new Date();
        const sevenDaysAgo = new Date(now.getTime() - (7 * 24 * 60 * 60 * 1000));

        const command = new GetCostAndUsageCommand({
            TimePeriod: {
                Start: sevenDaysAgo.toISOString().split('T')[0],
                End: now.toISOString().split('T')[0]
            },
            Granularity: 'DAILY',
            Metrics: ['BlendedCost']
        });

        const response = await costExplorer.send(command);
        return response.ResultsByTime.map(result => ({
            date: result.TimePeriod.Start,
            cost: parseFloat(result.Total.BlendedCost.Amount)
        }));
    } catch (error) {
        console.error('Error fetching cost trends:', error);
        return [];
    }
}

// Publish cost metrics to CloudWatch
async function publishCostMetrics(costData) {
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

        await cloudWatch.send(command);
        console.log('Cost metrics published to CloudWatch');
    } catch (error) {
        console.error('Error publishing cost metrics:', error);
    }
}

// Send cost alerts via SNS
async function sendCostAlerts(alerts, costReport, topicArn) {
    try {
        const message = formatAlertMessage(alerts, costReport);
        
        const command = new PublishCommand({
            TopicArn: topicArn,
            Subject: `AWS Cost Alert - AI Game Generator`,
            Message: message
        });

        await sns.send(command);
        console.log('Cost alerts sent successfully');
    } catch (error) {
        console.error('Error sending cost alerts:', error);
    }
}

// Format alert message
function formatAlertMessage(alerts, costReport) {
    let message = `AWS Cost Alert - AI Game Generator\n\n`;
    message += `Current Month Total Cost: $${costReport.totalMonthlyCost.toFixed(2)}\n`;
    message += `Projected Monthly Cost: $${costReport.projectedMonthlyCost.toFixed(2)}\n\n`;
    
    message += `Service Breakdown:\n`;
    Object.entries(costReport.serviceCosts).forEach(([service, cost]) => {
        message += `- ${service.toUpperCase()}: $${cost.toFixed(2)}\n`;
    });
    
    message += `\nAlerts:\n`;
    alerts.forEach(alert => {
        message += `- ${alert.service.toUpperCase()}: $${alert.currentCost.toFixed(2)} exceeds threshold of $${alert.threshold.toFixed(2)} (${alert.severity})\n`;
    });
    
    message += `\nRecommendations:\n`;
    if (costReport.recommendations) {
        costReport.recommendations.forEach(rec => {
            message += `- ${rec.recommendation}\n`;
        });
    }
    
    message += `\nTimestamp: ${costReport.timestamp}\n`;
    
    return message;
}

// Generate optimization recommendations
function generateOptimizationRecommendations(costData, monthlyBudget) {
    const recommendations = [];
    
    // Check if Bedrock costs are high
    if (costData.serviceCosts.bedrock > monthlyBudget * 0.3) {
        recommendations.push({
            service: 'bedrock',
            recommendation: 'Consider implementing more aggressive caching to reduce Bedrock API calls',
            potentialSavings: costData.serviceCosts.bedrock * 0.3
        });
    }
    
    // Check if SageMaker costs are high
    if (costData.serviceCosts.sagemaker > monthlyBudget * 0.25) {
        recommendations.push({
            service: 'sagemaker',
            recommendation: 'Enable auto-scaling and consider serverless inference for variable workloads',
            potentialSavings: costData.serviceCosts.sagemaker * 0.4
        });
    }
    
    // Check if Lambda costs are high
    if (costData.serviceCosts.lambda > monthlyBudget * 0.1) {
        recommendations.push({
            service: 'lambda',
            recommendation: 'Optimize memory allocation and reduce cold starts with provisioned concurrency',
            potentialSavings: costData.serviceCosts.lambda * 0.2
        });
    }
    
    return recommendations;
}

// Send error notification
async function sendErrorNotification(errorMessage, topicArn) {
    try {
        const message = `Cost monitoring failed for AI Game Generator\n\nError: ${errorMessage}\nTimestamp: ${new Date().toISOString()}`;
        
        const command = new PublishCommand({
            TopicArn: topicArn,
            Subject: `Cost Monitoring Error - AI Game Generator`,
            Message: message
        });

        await sns.send(command);
    } catch (error) {
        console.error('Error sending error notification:', error);
    }
}