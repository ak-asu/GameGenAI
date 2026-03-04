import { CloudWatchClient, PutMetricDataCommand, GetMetricStatisticsCommand, PutAnomalyDetectorCommand } from '@aws-sdk/client-cloudwatch';
import type { PerformanceMetrics, GamePerformanceData, SystemPerformanceData, AlertThreshold, PerformanceAlert } from '../../types/performance-models';

export class CloudWatchService {
  private cloudWatchClient: CloudWatchClient;
  private namespace: string = 'AIGameGenerator';

  constructor(region: string = 'us-east-1') {
    this.cloudWatchClient = new CloudWatchClient({ region });
  }

  async publishPerformanceMetrics(metrics: PerformanceMetrics): Promise<void> {
    const metricData = [
      {
        MetricName: 'GenerationTime',
        Value: metrics.generationTime,
        Unit: 'Milliseconds' as const,
        Timestamp: metrics.timestamp,
      },
      {
        MetricName: 'SuccessRate',
        Value: metrics.successRate,
        Unit: 'Percent' as const,
        Timestamp: metrics.timestamp,
      },
      {
        MetricName: 'ErrorRate',
        Value: metrics.errorRate,
        Unit: 'Percent' as const,
        Timestamp: metrics.timestamp,
      },
      {
        MetricName: 'AverageFrameRate',
        Value: metrics.averageFrameRate,
        Unit: 'Count/Second' as const,
        Timestamp: metrics.timestamp,
      },
      {
        MetricName: 'MemoryUsage',
        Value: metrics.memoryUsage,
        Unit: 'Bytes' as const,
        Timestamp: metrics.timestamp,
      },
      {
        MetricName: 'CacheHitRate',
        Value: metrics.cacheHitRate,
        Unit: 'Percent' as const,
        Timestamp: metrics.timestamp,
      },
    ];

    const command = new PutMetricDataCommand({
      Namespace: this.namespace,
      MetricData: metricData,
    });

    await this.cloudWatchClient.send(command);
  }

  async publishGamePerformanceData(data: GamePerformanceData): Promise<void> {
    const metricData = [
      {
        MetricName: 'GameFrameRate',
        Value: data.frameRate,
        Unit: 'Count/Second' as const,
        Timestamp: data.timestamp,
        Dimensions: [
          { Name: 'GameId', Value: data.gameId },
          { Name: 'SessionId', Value: data.sessionId },
        ],
      },
      {
        MetricName: 'GameMemoryUsage',
        Value: data.memoryUsage,
        Unit: 'Bytes' as const,
        Timestamp: data.timestamp,
        Dimensions: [
          { Name: 'GameId', Value: data.gameId },
          { Name: 'SessionId', Value: data.sessionId },
        ],
      },
      {
        MetricName: 'GameLoadTime',
        Value: data.loadTime,
        Unit: 'Milliseconds' as const,
        Timestamp: data.timestamp,
        Dimensions: [
          { Name: 'GameId', Value: data.gameId },
        ],
      },
      {
        MetricName: 'InputLatency',
        Value: data.inputLatency,
        Unit: 'Milliseconds' as const,
        Timestamp: data.timestamp,
        Dimensions: [
          { Name: 'GameId', Value: data.gameId },
        ],
      },
    ];

    const command = new PutMetricDataCommand({
      Namespace: `${this.namespace}/Games`,
      MetricData: metricData,
    });

    await this.cloudWatchClient.send(command);
  }

  async publishSystemPerformanceData(data: SystemPerformanceData): Promise<void> {
    const metricData = [
      {
        MetricName: 'SystemCPUUsage',
        Value: data.cpuUsage,
        Unit: 'Percent' as const,
        Timestamp: data.timestamp,
      },
      {
        MetricName: 'SystemMemoryUsage',
        Value: data.memoryUsage,
        Unit: 'Percent' as const,
        Timestamp: data.timestamp,
      },
      {
        MetricName: 'NetworkLatency',
        Value: data.networkLatency,
        Unit: 'Milliseconds' as const,
        Timestamp: data.timestamp,
      },
      {
        MetricName: 'ActiveConnections',
        Value: data.activeConnections,
        Unit: 'Count' as const,
        Timestamp: data.timestamp,
      },
      {
        MetricName: 'QueueLength',
        Value: data.queueLength,
        Unit: 'Count' as const,
        Timestamp: data.timestamp,
      },
    ];

    const command = new PutMetricDataCommand({
      Namespace: `${this.namespace}/System`,
      MetricData: metricData,
    });

    await this.cloudWatchClient.send(command);
  }

  async getMetricStatistics(
    metricName: string,
    startTime: Date,
    endTime: Date,
    period: number = 300
  ): Promise<any> {
    const command = new GetMetricStatisticsCommand({
      Namespace: this.namespace,
      MetricName: metricName,
      StartTime: startTime,
      EndTime: endTime,
      Period: period,
      Statistics: ['Average', 'Maximum', 'Minimum', 'Sum'],
    });

    const response = await this.cloudWatchClient.send(command);
    return response.Datapoints;
  }

  async createAnomalyDetector(metricName: string): Promise<void> {
    const command = new PutAnomalyDetectorCommand({
      Namespace: this.namespace,
      MetricName: metricName,
      Stat: 'Average',
    });

    await this.cloudWatchClient.send(command);
  }

  async checkAlertThresholds(
    metrics: PerformanceMetrics,
    thresholds: AlertThreshold[]
  ): Promise<PerformanceAlert[]> {
    const alerts: PerformanceAlert[] = [];

    for (const threshold of thresholds) {
      if (!threshold.enabled) continue;

      let currentValue: number;
      switch (threshold.metricName) {
        case 'GenerationTime':
          currentValue = metrics.generationTime;
          break;
        case 'SuccessRate':
          currentValue = metrics.successRate;
          break;
        case 'ErrorRate':
          currentValue = metrics.errorRate;
          break;
        case 'AverageFrameRate':
          currentValue = metrics.averageFrameRate;
          break;
        case 'MemoryUsage':
          currentValue = metrics.memoryUsage;
          break;
        case 'CacheHitRate':
          currentValue = metrics.cacheHitRate;
          break;
        default:
          continue;
      }

      const isThresholdBreached = this.evaluateThreshold(
        currentValue,
        threshold.threshold,
        threshold.operator
      );

      if (isThresholdBreached) {
        alerts.push({
          id: `alert-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
          metricName: threshold.metricName,
          currentValue,
          threshold: threshold.threshold,
          severity: threshold.severity,
          message: `${threshold.metricName} is ${currentValue}, which ${threshold.operator.replace('_', ' ')} threshold of ${threshold.threshold}`,
          timestamp: new Date(),
          resolved: false,
        });
      }
    }

    return alerts;
  }

  private evaluateThreshold(
    currentValue: number,
    threshold: number,
    operator: string
  ): boolean {
    switch (operator) {
      case 'greater_than':
        return currentValue > threshold;
      case 'less_than':
        return currentValue < threshold;
      case 'equals':
        return currentValue === threshold;
      default:
        return false;
    }
  }
}