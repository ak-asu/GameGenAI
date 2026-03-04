import * as cdk from 'aws-cdk-lib';
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import * as cloudwatchActions from 'aws-cdk-lib/aws-cloudwatch-actions';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as sns from 'aws-cdk-lib/aws-sns';
import * as snsSubscriptions from 'aws-cdk-lib/aws-sns-subscriptions';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as events from 'aws-cdk-lib/aws-events';
import * as targets from 'aws-cdk-lib/aws-events-targets';
import { Construct } from 'constructs';

export interface MonitoringStackProps extends cdk.StackProps {
  environment: string;
  alertEmail?: string;
}

export class MonitoringStack extends cdk.Stack {
  public readonly dashboard: cloudwatch.Dashboard;
  public readonly alertTopic: sns.Topic;
  public readonly logGroup: logs.LogGroup;

  constructor(scope: Construct, id: string, props: MonitoringStackProps) {
    super(scope, id, props);

    // Create SNS topic for alerts
    this.alertTopic = new sns.Topic(this, 'PerformanceAlerts', {
      displayName: 'AI Game Generator Performance Alerts',
      topicName: `ai-game-generator-alerts-${props.environment}`,
    });

    // Add email subscription if provided
    if (props.alertEmail) {
      this.alertTopic.addSubscription(
        new snsSubscriptions.EmailSubscription(props.alertEmail)
      );
    }

    // Create CloudWatch Log Group
    this.logGroup = new logs.LogGroup(this, 'PerformanceLogGroup', {
      logGroupName: `/aws/ai-game-generator/${props.environment}/performance`,
      retention: logs.RetentionDays.ONE_MONTH,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    // Create performance metrics
    this.createPerformanceMetrics();

    // Create CloudWatch Dashboard
    this.createDashboard(props.environment);

    // Create alarms
    this.createAlarms();

    // Create performance monitoring Lambda
    this.createPerformanceMonitoringLambda();
  }

  private createPerformanceMetrics(): void {
    // Custom metrics will be published by the application
    // This method sets up metric filters and composite alarms
    
    // Metric filter for error logs
    new logs.MetricFilter(this, 'ErrorMetricFilter', {
      logGroup: this.logGroup,
      metricNamespace: 'AIGameGenerator',
      metricName: 'ErrorCount',
      filterPattern: logs.FilterPattern.literal('[timestamp, requestId, "ERROR"]'),
      metricValue: '1',
      defaultValue: 0,
    });

    // Metric filter for generation time
    new logs.MetricFilter(this, 'GenerationTimeMetricFilter', {
      logGroup: this.logGroup,
      metricNamespace: 'AIGameGenerator',
      metricName: 'GenerationTime',
      filterPattern: logs.FilterPattern.literal('[timestamp, requestId, "GENERATION_TIME", duration]'),
      metricValue: '$duration',
    });
  }

  private createDashboard(environment: string): void {
    (this as any).dashboard = new cloudwatch.Dashboard(this, 'PerformanceDashboard', {
      dashboardName: `ai-game-generator-${environment}-performance`,
    });

    // Generation Performance Widget
    const generationWidget = new cloudwatch.GraphWidget({
      title: 'Game Generation Performance',
      left: [
        new cloudwatch.Metric({
          namespace: 'AIGameGenerator',
          metricName: 'GenerationTime',
          statistic: 'Average',
        }),
        new cloudwatch.Metric({
          namespace: 'AIGameGenerator',
          metricName: 'SuccessRate',
          statistic: 'Average',
        }),
      ],
      right: [
        new cloudwatch.Metric({
          namespace: 'AIGameGenerator',
          metricName: 'ErrorRate',
          statistic: 'Average',
        }),
      ],
    });

    // Game Performance Widget
    const gamePerformanceWidget = new cloudwatch.GraphWidget({
      title: 'Game Runtime Performance',
      left: [
        new cloudwatch.Metric({
          namespace: 'AIGameGenerator/Games',
          metricName: 'GameFrameRate',
          statistic: 'Average',
        }),
        new cloudwatch.Metric({
          namespace: 'AIGameGenerator/Games',
          metricName: 'GameMemoryUsage',
          statistic: 'Average',
        }),
      ],
      right: [
        new cloudwatch.Metric({
          namespace: 'AIGameGenerator/Games',
          metricName: 'InputLatency',
          statistic: 'Average',
        }),
      ],
    });

    // System Performance Widget
    const systemWidget = new cloudwatch.GraphWidget({
      title: 'System Performance',
      left: [
        new cloudwatch.Metric({
          namespace: 'AIGameGenerator/System',
          metricName: 'SystemCPUUsage',
          statistic: 'Average',
        }),
        new cloudwatch.Metric({
          namespace: 'AIGameGenerator/System',
          metricName: 'SystemMemoryUsage',
          statistic: 'Average',
        }),
      ],
      right: [
        new cloudwatch.Metric({
          namespace: 'AIGameGenerator/System',
          metricName: 'ActiveConnections',
          statistic: 'Sum',
        }),
      ],
    });

    // Cache Performance Widget
    const cacheWidget = new cloudwatch.GraphWidget({
      title: 'Cache Performance',
      left: [
        new cloudwatch.Metric({
          namespace: 'AIGameGenerator',
          metricName: 'CacheHitRate',
          statistic: 'Average',
        }),
      ],
    });

    // Error Rate Widget
    const errorWidget = new cloudwatch.SingleValueWidget({
      title: 'Current Error Rate',
      metrics: [
        new cloudwatch.Metric({
          namespace: 'AIGameGenerator',
          metricName: 'ErrorRate',
          statistic: 'Average',
        }),
      ],
    });

    // Success Rate Widget
    const successWidget = new cloudwatch.SingleValueWidget({
      title: 'Current Success Rate',
      metrics: [
        new cloudwatch.Metric({
          namespace: 'AIGameGenerator',
          metricName: 'SuccessRate',
          statistic: 'Average',
        }),
      ],
    });

    // Add widgets to dashboard
    this.dashboard.addWidgets(
      generationWidget,
      gamePerformanceWidget,
      systemWidget,
      cacheWidget,
      errorWidget,
      successWidget
    );
  }

  private createAlarms(): void {
    // High Generation Time Alarm
    const highGenerationTimeAlarm = new cloudwatch.Alarm(this, 'HighGenerationTimeAlarm', {
      metric: new cloudwatch.Metric({
        namespace: 'AIGameGenerator',
        metricName: 'GenerationTime',
        statistic: 'Average',
      }),
      threshold: 5000, // 5 seconds
      evaluationPeriods: 2,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
      alarmDescription: 'Game generation time is too high',
    });

    highGenerationTimeAlarm.addAlarmAction(
      new cloudwatchActions.SnsAction(this.alertTopic)
    );

    // Low Success Rate Alarm
    const lowSuccessRateAlarm = new cloudwatch.Alarm(this, 'LowSuccessRateAlarm', {
      metric: new cloudwatch.Metric({
        namespace: 'AIGameGenerator',
        metricName: 'SuccessRate',
        statistic: 'Average',
      }),
      threshold: 80, // 80%
      evaluationPeriods: 3,
      comparisonOperator: cloudwatch.ComparisonOperator.LESS_THAN_THRESHOLD,
      alarmDescription: 'Game generation success rate is too low',
    });

    lowSuccessRateAlarm.addAlarmAction(
      new cloudwatchActions.SnsAction(this.alertTopic)
    );

    // High Error Rate Alarm
    const highErrorRateAlarm = new cloudwatch.Alarm(this, 'HighErrorRateAlarm', {
      metric: new cloudwatch.Metric({
        namespace: 'AIGameGenerator',
        metricName: 'ErrorRate',
        statistic: 'Average',
      }),
      threshold: 20, // 20%
      evaluationPeriods: 2,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
      alarmDescription: 'Error rate is too high',
    });

    highErrorRateAlarm.addAlarmAction(
      new cloudwatchActions.SnsAction(this.alertTopic)
    );

    // Low Frame Rate Alarm
    const lowFrameRateAlarm = new cloudwatch.Alarm(this, 'LowFrameRateAlarm', {
      metric: new cloudwatch.Metric({
        namespace: 'AIGameGenerator/Games',
        metricName: 'GameFrameRate',
        statistic: 'Average',
      }),
      threshold: 30, // 30 FPS
      evaluationPeriods: 3,
      comparisonOperator: cloudwatch.ComparisonOperator.LESS_THAN_THRESHOLD,
      alarmDescription: 'Game frame rate is too low',
    });

    lowFrameRateAlarm.addAlarmAction(
      new cloudwatchActions.SnsAction(this.alertTopic)
    );

    // Low Cache Hit Rate Alarm
    const lowCacheHitRateAlarm = new cloudwatch.Alarm(this, 'LowCacheHitRateAlarm', {
      metric: new cloudwatch.Metric({
        namespace: 'AIGameGenerator',
        metricName: 'CacheHitRate',
        statistic: 'Average',
      }),
      threshold: 60, // 60%
      evaluationPeriods: 5,
      comparisonOperator: cloudwatch.ComparisonOperator.LESS_THAN_THRESHOLD,
      alarmDescription: 'Cache hit rate is too low',
    });

    lowCacheHitRateAlarm.addAlarmAction(
      new cloudwatchActions.SnsAction(this.alertTopic)
    );
  }

  private createPerformanceMonitoringLambda(): void {
    // Lambda function for automated performance monitoring and optimization
    const performanceMonitorLambda = new lambda.Function(this, 'PerformanceMonitorLambda', {
      runtime: lambda.Runtime.NODEJS_18_X,
      handler: 'index.handler',
      code: lambda.Code.fromInline(`
        const AWS = require('aws-sdk');
        const cloudwatch = new AWS.CloudWatch();
        
        exports.handler = async (event) => {
          console.log('Performance monitoring check triggered');
          
          try {
            // Get recent metrics
            const params = {
              Namespace: 'AIGameGenerator',
              MetricName: 'GenerationTime',
              StartTime: new Date(Date.now() - 5 * 60 * 1000), // Last 5 minutes
              EndTime: new Date(),
              Period: 300,
              Statistics: ['Average']
            };
            
            const result = await cloudwatch.getMetricStatistics(params).promise();
            
            if (result.Datapoints && result.Datapoints.length > 0) {
              const avgGenerationTime = result.Datapoints[0].Average;
              
              // Log performance data
              console.log(\`Average generation time: \${avgGenerationTime}ms\`);
              
              // Trigger optimization if needed
              if (avgGenerationTime > 3000) {
                console.log('Performance degradation detected, triggering optimization');
                // Here you would trigger optimization processes
              }
            }
            
            return {
              statusCode: 200,
              body: JSON.stringify({ message: 'Performance check completed' })
            };
          } catch (error) {
            console.error('Error in performance monitoring:', error);
            return {
              statusCode: 500,
              body: JSON.stringify({ error: error.message })
            };
          }
        };
      `),
      timeout: cdk.Duration.minutes(5),
      environment: {
        LOG_GROUP_NAME: this.logGroup.logGroupName,
      },
    });

    // Grant permissions to CloudWatch
    performanceMonitorLambda.addToRolePolicy(
      new cdk.aws_iam.PolicyStatement({
        actions: [
          'cloudwatch:GetMetricStatistics',
          'cloudwatch:PutMetricData',
          'logs:CreateLogStream',
          'logs:PutLogEvents',
        ],
        resources: ['*'],
      })
    );

    // Schedule the Lambda to run every 5 minutes
    const rule = new events.Rule(this, 'PerformanceMonitoringRule', {
      schedule: events.Schedule.rate(cdk.Duration.minutes(5)),
    });

    rule.addTarget(new targets.LambdaFunction(performanceMonitorLambda));
  }
}