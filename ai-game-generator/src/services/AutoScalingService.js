// src/services/AutoScalingService.js
import { ApplicationAutoScalingClient, RegisterScalableTargetCommand, PutScalingPolicyCommand, DescribeScalableTargetsCommand } from "@aws-sdk/client-application-auto-scaling";
import { LambdaClient, PutProvisionedConcurrencyConfigCommand, GetProvisionedConcurrencyConfigCommand } from "@aws-sdk/client-lambda";
import { CloudWatchClient, PutMetricAlarmCommand } from "@aws-sdk/client-cloudwatch";

class AutoScalingService {
    constructor() {
        this.autoScaling = new ApplicationAutoScalingClient({ region: process.env.AWS_REGION });
        this.lambda = new LambdaClient({ region: process.env.AWS_REGION });
        this.cloudWatch = new CloudWatchClient({ region: process.env.AWS_REGION });
        
        // Auto-scaling configuration
        this.scalingConfig = {
            lambda: {
                minConcurrency: 5,
                maxConcurrency: 100,
                targetUtilization: 70,
                scaleOutCooldown: 300, // 5 minutes
                scaleInCooldown: 900   // 15 minutes
            },
            sagemaker: {
                minCapacity: 1,
                maxCapacity: 10,
                targetUtilization: 70,
                scaleOutCooldown: 300,
                scaleInCooldown: 600
            }
        };
    }

    // Configure auto-scaling for Lambda functions
    async configureLambdaAutoScaling(functionName, alias = '$LATEST') {
        try {
            console.log(`Configuring auto-scaling for Lambda function: ${functionName}`);
            
            // Step 1: Set up provisioned concurrency
            await this.setupProvisionedConcurrency(functionName, alias);
            
            // Step 2: Register scalable target
            const resourceId = `function:${functionName}:${alias}`;
            await this.registerLambdaScalableTarget(resourceId);
            
            // Step 3: Create scaling policies
            await this.createLambdaScalingPolicies(resourceId);
            
            // Step 4: Create CloudWatch alarms
            await this.createLambdaCloudWatchAlarms(functionName, resourceId);
            
            console.log(`Auto-scaling configured successfully for ${functionName}`);
            return { status: 'success', functionName, resourceId };
            
        } catch (error) {
            console.error(`Error configuring Lambda auto-scaling for ${functionName}:`, error);
            throw error;
        }
    }

    // Set up provisioned concurrency for Lambda
    async setupProvisionedConcurrency(functionName, alias) {
        try {
            // Check if provisioned concurrency already exists
            try {
                await this.lambda.send(new GetProvisionedConcurrencyConfigCommand({
                    FunctionName: functionName,
                    Qualifier: alias
                }));
                console.log(`Provisioned concurrency already exists for ${functionName}:${alias}`);
                return;
            } catch (error) {
                // If it doesn't exist, create it
                if (error.name === 'ProvisionedConcurrencyConfigNotFoundException') {
                    const command = new PutProvisionedConcurrencyConfigCommand({
                        FunctionName: functionName,
                        Qualifier: alias,
                        ProvisionedConcurrencyConfig: {
                            ProvisionedConcurrencyExecutions: this.scalingConfig.lambda.minConcurrency
                        }
                    });
                    
                    await this.lambda.send(command);
                    console.log(`Provisioned concurrency set for ${functionName}:${alias}`);
                } else {
                    throw error;
                }
            }
        } catch (error) {
            console.error('Error setting up provisioned concurrency:', error);
            throw error;
        }
    }

    // Register Lambda function as scalable target
    async registerLambdaScalableTarget(resourceId) {
        const command = new RegisterScalableTargetCommand({
            ServiceNamespace: 'lambda',
            ResourceId: resourceId,
            ScalableDimension: 'lambda:function:ProvisionedConcurrency',
            MinCapacity: this.scalingConfig.lambda.minConcurrency,
            MaxCapacity: this.scalingConfig.lambda.maxConcurrency
        });

        await this.autoScaling.send(command);
        console.log(`Registered scalable target: ${resourceId}`);
    }

    // Create scaling policies for Lambda
    async createLambdaScalingPolicies(resourceId) {
        // Scale-out policy
        const scaleOutCommand = new PutScalingPolicyCommand({
            PolicyName: `${resourceId}-scale-out`,
            ServiceNamespace: 'lambda',
            ResourceId: resourceId,
            ScalableDimension: 'lambda:function:ProvisionedConcurrency',
            PolicyType: 'TargetTrackingScaling',
            TargetTrackingScalingPolicyConfiguration: {
                TargetValue: this.scalingConfig.lambda.targetUtilization,
                PredefinedMetricSpecification: {
                    PredefinedMetricType: 'LambdaProvisionedConcurrencyUtilization'
                },
                ScaleOutCooldown: this.scalingConfig.lambda.scaleOutCooldown,
                ScaleInCooldown: this.scalingConfig.lambda.scaleInCooldown
            }
        });

        await this.autoScaling.send(scaleOutCommand);
        console.log(`Created scale-out policy for ${resourceId}`);
    }

    // Create CloudWatch alarms for Lambda monitoring
    async createLambdaCloudWatchAlarms(functionName, resourceId) {
        // High utilization alarm
        const highUtilizationAlarm = new PutMetricAlarmCommand({
            AlarmName: `${functionName}-high-utilization`,
            AlarmDescription: `High utilization alarm for ${functionName}`,
            MetricName: 'ProvisionedConcurrencyUtilization',
            Namespace: 'AWS/Lambda',
            Statistic: 'Average',
            Dimensions: [
                {
                    Name: 'FunctionName',
                    Value: functionName
                }
            ],
            Period: 300,
            EvaluationPeriods: 2,
            Threshold: 80,
            ComparisonOperator: 'GreaterThanThreshold',
            AlarmActions: [
                process.env.SCALING_ALERT_TOPIC_ARN
            ]
        });

        await this.cloudWatch.send(highUtilizationAlarm);

        // Error rate alarm
        const errorRateAlarm = new PutMetricAlarmCommand({
            AlarmName: `${functionName}-error-rate`,
            AlarmDescription: `Error rate alarm for ${functionName}`,
            MetricName: 'Errors',
            Namespace: 'AWS/Lambda',
            Statistic: 'Sum',
            Dimensions: [
                {
                    Name: 'FunctionName',
                    Value: functionName
                }
            ],
            Period: 300,
            EvaluationPeriods: 2,
            Threshold: 10,
            ComparisonOperator: 'GreaterThanThreshold',
            AlarmActions: [
                process.env.SCALING_ALERT_TOPIC_ARN
            ]
        });

        await this.cloudWatch.send(errorRateAlarm);
        console.log(`Created CloudWatch alarms for ${functionName}`);
    }

    // Configure auto-scaling for SageMaker endpoints
    async configureSageMakerAutoScaling(endpointName, variantName = 'AllTraffic') {
        try {
            console.log(`Configuring auto-scaling for SageMaker endpoint: ${endpointName}`);
            
            // Step 1: Register scalable target
            const resourceId = `endpoint/${endpointName}/variant/${variantName}`;
            await this.registerSageMakerScalableTarget(resourceId);
            
            // Step 2: Create scaling policies
            await this.createSageMakerScalingPolicies(resourceId);
            
            // Step 3: Create CloudWatch alarms
            await this.createSageMakerCloudWatchAlarms(endpointName, resourceId);
            
            console.log(`Auto-scaling configured successfully for SageMaker endpoint: ${endpointName}`);
            return { status: 'success', endpointName, resourceId };
            
        } catch (error) {
            console.error(`Error configuring SageMaker auto-scaling for ${endpointName}:`, error);
            throw error;
        }
    }

    // Register SageMaker endpoint as scalable target
    async registerSageMakerScalableTarget(resourceId) {
        const command = new RegisterScalableTargetCommand({
            ServiceNamespace: 'sagemaker',
            ResourceId: resourceId,
            ScalableDimension: 'sagemaker:variant:DesiredInstanceCount',
            MinCapacity: this.scalingConfig.sagemaker.minCapacity,
            MaxCapacity: this.scalingConfig.sagemaker.maxCapacity
        });

        await this.autoScaling.send(command);
        console.log(`Registered SageMaker scalable target: ${resourceId}`);
    }

    // Create scaling policies for SageMaker
    async createSageMakerScalingPolicies(resourceId) {
        // Target tracking scaling policy based on invocations per instance
        const scalingPolicyCommand = new PutScalingPolicyCommand({
            PolicyName: `${resourceId}-target-tracking`,
            ServiceNamespace: 'sagemaker',
            ResourceId: resourceId,
            ScalableDimension: 'sagemaker:variant:DesiredInstanceCount',
            PolicyType: 'TargetTrackingScaling',
            TargetTrackingScalingPolicyConfiguration: {
                TargetValue: 1000, // Target 1000 invocations per instance per minute
                PredefinedMetricSpecification: {
                    PredefinedMetricType: 'SageMakerVariantInvocationsPerInstance'
                },
                ScaleOutCooldown: this.scalingConfig.sagemaker.scaleOutCooldown,
                ScaleInCooldown: this.scalingConfig.sagemaker.scaleInCooldown
            }
        });

        await this.autoScaling.send(scalingPolicyCommand);
        console.log(`Created scaling policy for SageMaker endpoint: ${resourceId}`);
    }

    // Create CloudWatch alarms for SageMaker monitoring
    async createSageMakerCloudWatchAlarms(endpointName, resourceId) {
        // High invocation rate alarm
        const highInvocationAlarm = new PutMetricAlarmCommand({
            AlarmName: `${endpointName}-high-invocations`,
            AlarmDescription: `High invocation rate alarm for ${endpointName}`,
            MetricName: 'Invocations',
            Namespace: 'AWS/SageMaker',
            Statistic: 'Sum',
            Dimensions: [
                {
                    Name: 'EndpointName',
                    Value: endpointName
                }
            ],
            Period: 300,
            EvaluationPeriods: 2,
            Threshold: 5000,
            ComparisonOperator: 'GreaterThanThreshold',
            AlarmActions: [
                process.env.SCALING_ALERT_TOPIC_ARN
            ]
        });

        await this.cloudWatch.send(highInvocationAlarm);

        // Model latency alarm
        const latencyAlarm = new PutMetricAlarmCommand({
            AlarmName: `${endpointName}-high-latency`,
            AlarmDescription: `High latency alarm for ${endpointName}`,
            MetricName: 'ModelLatency',
            Namespace: 'AWS/SageMaker',
            Statistic: 'Average',
            Dimensions: [
                {
                    Name: 'EndpointName',
                    Value: endpointName
                }
            ],
            Period: 300,
            EvaluationPeriods: 3,
            Threshold: 10000, // 10 seconds
            ComparisonOperator: 'GreaterThanThreshold',
            AlarmActions: [
                process.env.SCALING_ALERT_TOPIC_ARN
            ]
        });

        await this.cloudWatch.send(latencyAlarm);
        console.log(`Created CloudWatch alarms for SageMaker endpoint: ${endpointName}`);
    }

    // Get auto-scaling status for a resource
    async getAutoScalingStatus(serviceNamespace, resourceId) {
        try {
            const command = new DescribeScalableTargetsCommand({
                ServiceNamespace: serviceNamespace,
                ResourceIds: [resourceId]
            });

            const response = await this.autoScaling.send(command);
            return response.ScalableTargets[0] || null;
        } catch (error) {
            console.error('Error getting auto-scaling status:', error);
            return null;
        }
    }

    // Configure auto-scaling for all AI Game Generator services
    async configureAllAutoScaling() {
        const results = {
            lambda: [],
            sagemaker: [],
            errors: []
        };

        // Lambda functions to configure
        const lambdaFunctions = [
            'enhanced-agent-orchestrator',
            'bedrock-agent-integration',
            'amazon-q-integration',
            'nova-model-service'
        ];

        // Configure Lambda auto-scaling
        for (const functionName of lambdaFunctions) {
            try {
                const result = await this.configureLambdaAutoScaling(functionName, 'LIVE');
                results.lambda.push(result);
            } catch (error) {
                results.errors.push({
                    service: 'lambda',
                    resource: functionName,
                    error: error.message
                });
            }
        }

        // SageMaker endpoints to configure
        const sagemakerEndpoints = [
            'game-quality-endpoint',
            'user-engagement-endpoint'
        ];

        // Configure SageMaker auto-scaling
        for (const endpointName of sagemakerEndpoints) {
            try {
                const result = await this.configureSageMakerAutoScaling(endpointName);
                results.sagemaker.push(result);
            } catch (error) {
                results.errors.push({
                    service: 'sagemaker',
                    resource: endpointName,
                    error: error.message
                });
            }
        }

        return results;
    }

    // Monitor auto-scaling activities
    async monitorAutoScalingActivities() {
        try {
            const activities = {
                lambda: await this.getLambdaScalingActivities(),
                sagemaker: await this.getSageMakerScalingActivities()
            };

            return activities;
        } catch (error) {
            console.error('Error monitoring auto-scaling activities:', error);
            throw error;
        }
    }

    // Get Lambda scaling activities
    async getLambdaScalingActivities() {
        // This would query CloudWatch or Auto Scaling service for recent activities
        // For now, returning a placeholder structure
        return {
            recentActivities: [],
            currentCapacity: {},
            recommendations: []
        };
    }

    // Get SageMaker scaling activities
    async getSageMakerScalingActivities() {
        // This would query CloudWatch or Auto Scaling service for recent activities
        // For now, returning a placeholder structure
        return {
            recentActivities: [],
            currentCapacity: {},
            recommendations: []
        };
    }

    // Update scaling configuration
    async updateScalingConfig(service, newConfig) {
        this.scalingConfig[service] = { ...this.scalingConfig[service], ...newConfig };
        console.log(`Updated scaling configuration for ${service}:`, this.scalingConfig[service]);
    }

    // Get current scaling configuration
    getScalingConfig() {
        return this.scalingConfig;
    }
}

export default AutoScalingService;