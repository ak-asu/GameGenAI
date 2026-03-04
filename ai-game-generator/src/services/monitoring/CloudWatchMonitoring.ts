import type { ErrorMetrics } from '../../types/error-models';

/**
 * CloudWatch monitoring and alerting service
 */
export class CloudWatchMonitoring {
  private metricsNamespace: string;
  private alarmConfigs: AlarmConfig[];
  private customMetrics: Map<string, MetricData[]> = new Map();

  constructor(namespace: string = 'AIGameGenerator') {
    this.metricsNamespace = namespace;
    this.alarmConfigs = this.getDefaultAlarmConfigs();
  }

  /**
   * Send custom metrics to CloudWatch
   */
  async putMetric(
    metricName: string,
    value: number,
    unit: MetricUnit = 'Count',
    dimensions: MetricDimension[] = []
  ): Promise<void> {
    const metricData: MetricData = {
      MetricName: metricName,
      Value: value,
      Unit: unit,
      Timestamp: new Date(),
      Dimensions: dimensions
    };

    // Store locally for batching
    if (!this.customMetrics.has(metricName)) {
      this.customMetrics.set(metricName, []);
    }
    this.customMetrics.get(metricName)!.push(metricData);

    // In production, send to CloudWatch
    if (process.env.NODE_ENV === 'production') {
      await this.sendToCloudWatch([metricData]);
    } else {
      console.log(`CloudWatch Metric: ${metricName} = ${value} ${unit}`, dimensions);
    }
  }

  /**
   * Send error metrics to CloudWatch
   */
  async sendErrorMetrics(metrics: ErrorMetrics): Promise<void> {
    const metricPromises = [
      this.putMetric('TotalErrors', metrics.totalErrors, 'Count'),
      this.putMetric('ErrorRate', metrics.errorRate || 0, 'Count/Second'),
      this.putMetric('CriticalErrors', metrics.criticalErrors || 0, 'Count'),
      this.putMetric('RecoverySuccessRate', metrics.recoverySuccessRate, 'Percent'),
      this.putMetric('AverageRecoveryTime', metrics.averageRecoveryTime, 'Milliseconds'),
      this.putMetric('FallbackUsageRate', metrics.fallbackUsageRate, 'Percent'),
      this.putMetric('UserInterventionRate', metrics.userInterventionRate, 'Percent')
    ];

    // Send errors by type
    if (metrics.errorsByType) {
      Object.entries(metrics.errorsByType).forEach(([type, count]) => {
        metricPromises.push(
          this.putMetric('ErrorsByType', count, 'Count', [
            { Name: 'ErrorType', Value: type }
          ])
        );
      });
    }

    // Send errors by severity
    if (metrics.errorsBySeverity) {
      Object.entries(metrics.errorsBySeverity).forEach(([severity, count]) => {
        metricPromises.push(
          this.putMetric('ErrorsBySeverity', count, 'Count', [
            { Name: 'Severity', Value: severity }
          ])
        );
      });
    }

    // Send errors by AWS service
    if (metrics.errorsByService) {
      Object.entries(metrics.errorsByService).forEach(([service, count]) => {
        metricPromises.push(
          this.putMetric('ErrorsByService', count, 'Count', [
            { Name: 'AWSService', Value: service }
          ])
        );
      });
    }

    await Promise.all(metricPromises);
  }

  /**
   * Send AWS service health metrics
   */
  async sendServiceHealthMetrics(
    service: string,
    responseTime: number,
    errorRate: number,
    availability: number
  ): Promise<void> {
    const dimensions = [{ Name: 'AWSService', Value: service }];

    await Promise.all([
      this.putMetric('ServiceResponseTime', responseTime, 'Milliseconds', dimensions),
      this.putMetric('ServiceErrorRate', errorRate, 'Percent', dimensions),
      this.putMetric('ServiceAvailability', availability, 'Percent', dimensions)
    ]);
  }

  /**
   * Create CloudWatch alarms
   */
  async createAlarms(): Promise<void> {
    for (const config of this.alarmConfigs) {
      await this.createAlarm(config);
    }
  }

  /**
   * Create individual CloudWatch alarm
   */
  private async createAlarm(config: AlarmConfig): Promise<void> {
    if (process.env.NODE_ENV === 'production') {
      // In production, create actual CloudWatch alarm
      console.log(`Would create CloudWatch alarm: ${config.AlarmName}`);
      // const cloudWatch = new AWS.CloudWatch();
      // await cloudWatch.putMetricAlarm(config).promise();
    } else {
      console.log(`CloudWatch Alarm Config: ${config.AlarmName}`, config);
    }
  }

  /**
   * Get default alarm configurations
   */
  private getDefaultAlarmConfigs(): AlarmConfig[] {
    return [
      {
        AlarmName: 'AIGameGenerator-HighErrorRate',
        AlarmDescription: 'Triggers when error rate exceeds threshold',
        MetricName: 'ErrorRate',
        Namespace: this.metricsNamespace,
        Statistic: 'Average',
        Period: 300, // 5 minutes
        EvaluationPeriods: 2,
        Threshold: 10, // 10 errors per second
        ComparisonOperator: 'GreaterThanThreshold',
        AlarmActions: [
          process.env.SNS_ALERT_TOPIC_ARN || 'arn:aws:sns:us-east-1:123456789012:ai-game-generator-alerts'
        ]
      },
      {
        AlarmName: 'AIGameGenerator-CriticalErrors',
        AlarmDescription: 'Triggers on any critical error',
        MetricName: 'CriticalErrors',
        Namespace: this.metricsNamespace,
        Statistic: 'Sum',
        Period: 60, // 1 minute
        EvaluationPeriods: 1,
        Threshold: 1,
        ComparisonOperator: 'GreaterThanOrEqualToThreshold',
        AlarmActions: [
          process.env.SNS_CRITICAL_TOPIC_ARN || 'arn:aws:sns:us-east-1:123456789012:ai-game-generator-critical'
        ]
      },
      {
        AlarmName: 'AIGameGenerator-LowRecoveryRate',
        AlarmDescription: 'Triggers when recovery success rate is too low',
        MetricName: 'RecoverySuccessRate',
        Namespace: this.metricsNamespace,
        Statistic: 'Average',
        Period: 900, // 15 minutes
        EvaluationPeriods: 2,
        Threshold: 70, // 70% success rate
        ComparisonOperator: 'LessThanThreshold',
        AlarmActions: [
          process.env.SNS_ALERT_TOPIC_ARN || 'arn:aws:sns:us-east-1:123456789012:ai-game-generator-alerts'
        ]
      },
      {
        AlarmName: 'AIGameGenerator-HighFallbackUsage',
        AlarmDescription: 'Triggers when fallback usage is too high',
        MetricName: 'FallbackUsageRate',
        Namespace: this.metricsNamespace,
        Statistic: 'Average',
        Period: 600, // 10 minutes
        EvaluationPeriods: 3,
        Threshold: 50, // 50% fallback usage
        ComparisonOperator: 'GreaterThanThreshold',
        AlarmActions: [
          process.env.SNS_ALERT_TOPIC_ARN || 'arn:aws:sns:us-east-1:123456789012:ai-game-generator-alerts'
        ]
      },
      // AWS Service-specific alarms
      {
        AlarmName: 'AIGameGenerator-BedrockServiceHealth',
        AlarmDescription: 'Monitors Bedrock service availability',
        MetricName: 'ServiceAvailability',
        Namespace: this.metricsNamespace,
        Statistic: 'Average',
        Period: 300,
        EvaluationPeriods: 2,
        Threshold: 95, // 95% availability
        ComparisonOperator: 'LessThanThreshold',
        Dimensions: [{ Name: 'AWSService', Value: 'bedrock-agent' }],
        AlarmActions: [
          process.env.SNS_SERVICE_TOPIC_ARN || 'arn:aws:sns:us-east-1:123456789012:ai-game-generator-service'
        ]
      },
      {
        AlarmName: 'AIGameGenerator-SageMakerServiceHealth',
        AlarmDescription: 'Monitors SageMaker service availability',
        MetricName: 'ServiceAvailability',
        Namespace: this.metricsNamespace,
        Statistic: 'Average',
        Period: 300,
        EvaluationPeriods: 2,
        Threshold: 95,
        ComparisonOperator: 'LessThanThreshold',
        Dimensions: [{ Name: 'AWSService', Value: 'sagemaker' }],
        AlarmActions: [
          process.env.SNS_SERVICE_TOPIC_ARN || 'arn:aws:sns:us-east-1:123456789012:ai-game-generator-service'
        ]
      },
      {
        AlarmName: 'AIGameGenerator-NovaModelsResponseTime',
        AlarmDescription: 'Monitors Nova models response time',
        MetricName: 'ServiceResponseTime',
        Namespace: this.metricsNamespace,
        Statistic: 'Average',
        Period: 300,
        EvaluationPeriods: 3,
        Threshold: 30000, // 30 seconds
        ComparisonOperator: 'GreaterThanThreshold',
        Dimensions: [{ Name: 'AWSService', Value: 'nova-models' }],
        AlarmActions: [
          process.env.SNS_PERFORMANCE_TOPIC_ARN || 'arn:aws:sns:us-east-1:123456789012:ai-game-generator-performance'
        ]
      }
    ];
  }

  /**
   * Send metrics to CloudWatch (production implementation)
   */
  private async sendToCloudWatch(metricData: MetricData[]): Promise<void> {
    // In production, implement actual CloudWatch API call
    console.log(`Would send ${metricData.length} metrics to CloudWatch`);
    
    // Example implementation:
    // const cloudWatch = new AWS.CloudWatch();
    // await cloudWatch.putMetricData({
    //   Namespace: this.metricsNamespace,
    //   MetricData: metricData
    // }).promise();
  }

  /**
   * Create CloudWatch dashboard
   */
  async createDashboard(): Promise<void> {
    const dashboardBody = this.getDashboardConfiguration();
    
    if (process.env.NODE_ENV === 'production') {
      console.log('Would create CloudWatch dashboard');
      // const cloudWatch = new AWS.CloudWatch();
      // await cloudWatch.putDashboard({
      //   DashboardName: 'AIGameGenerator-ErrorHandling',
      //   DashboardBody: JSON.stringify(dashboardBody)
      // }).promise();
    } else {
      console.log('CloudWatch Dashboard Configuration:', dashboardBody);
    }
  }

  /**
   * Get dashboard configuration
   */
  private getDashboardConfiguration() {
    return {
      widgets: [
        {
          type: 'metric',
          properties: {
            metrics: [
              [this.metricsNamespace, 'TotalErrors'],
              [this.metricsNamespace, 'ErrorRate'],
              [this.metricsNamespace, 'CriticalErrors']
            ],
            period: 300,
            stat: 'Sum',
            region: process.env.AWS_REGION || 'us-east-1',
            title: 'Error Overview'
          }
        },
        {
          type: 'metric',
          properties: {
            metrics: [
              [this.metricsNamespace, 'RecoverySuccessRate'],
              [this.metricsNamespace, 'FallbackUsageRate'],
              [this.metricsNamespace, 'UserInterventionRate']
            ],
            period: 300,
            stat: 'Average',
            region: process.env.AWS_REGION || 'us-east-1',
            title: 'Recovery Metrics'
          }
        },
        {
          type: 'metric',
          properties: {
            metrics: [
              [this.metricsNamespace, 'ServiceAvailability', 'AWSService', 'bedrock-agent'],
              [this.metricsNamespace, 'ServiceAvailability', 'AWSService', 'nova-models'],
              [this.metricsNamespace, 'ServiceAvailability', 'AWSService', 'sagemaker'],
              [this.metricsNamespace, 'ServiceAvailability', 'AWSService', 'amazon-q']
            ],
            period: 300,
            stat: 'Average',
            region: process.env.AWS_REGION || 'us-east-1',
            title: 'AWS Service Health'
          }
        },
        {
          type: 'metric',
          properties: {
            metrics: [
              [this.metricsNamespace, 'ServiceResponseTime', 'AWSService', 'bedrock-agent'],
              [this.metricsNamespace, 'ServiceResponseTime', 'AWSService', 'nova-models'],
              [this.metricsNamespace, 'ServiceResponseTime', 'AWSService', 'sagemaker']
            ],
            period: 300,
            stat: 'Average',
            region: process.env.AWS_REGION || 'us-east-1',
            title: 'Service Response Times'
          }
        }
      ]
    };
  }

  /**
   * Get current metrics summary
   */
  getMetricsSummary(): MetricsSummary {
    const summary: MetricsSummary = {
      totalMetrics: 0,
      metricsByType: {},
      lastUpdate: new Date()
    };

    for (const [metricName, dataPoints] of this.customMetrics) {
      summary.totalMetrics += dataPoints.length;
      summary.metricsByType[metricName] = dataPoints.length;
    }

    return summary;
  }
}

// Types for CloudWatch monitoring
export interface MetricData {
  MetricName: string;
  Value: number;
  Unit: MetricUnit;
  Timestamp: Date;
  Dimensions?: MetricDimension[];
}

export interface MetricDimension {
  Name: string;
  Value: string;
}

export interface AlarmConfig {
  AlarmName: string;
  AlarmDescription: string;
  MetricName: string;
  Namespace: string;
  Statistic: 'Average' | 'Sum' | 'Maximum' | 'Minimum';
  Period: number;
  EvaluationPeriods: number;
  Threshold: number;
  ComparisonOperator: 'GreaterThanThreshold' | 'LessThanThreshold' | 'GreaterThanOrEqualToThreshold' | 'LessThanOrEqualToThreshold';
  Dimensions?: MetricDimension[];
  AlarmActions: string[];
}

export interface MetricsSummary {
  totalMetrics: number;
  metricsByType: Record<string, number>;
  lastUpdate: Date;
}

export type MetricUnit = 
  | 'Count' 
  | 'Percent' 
  | 'Milliseconds' 
  | 'Seconds' 
  | 'Bytes' 
  | 'Count/Second';