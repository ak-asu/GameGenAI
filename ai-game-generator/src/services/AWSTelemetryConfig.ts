import { 
  CloudWatchClient, 
  PutMetricDataCommand,
  type MetricDatum,
  type Dimension
} from '@aws-sdk/client-cloudwatch';
import { 
  XRayClient,
  PutTraceSegmentsCommand
} from '@aws-sdk/client-xray';
import { Logger } from '@aws-lambda-powertools/logger';
import { Metrics, MetricUnits } from '@aws-lambda-powertools/metrics';

const logger = new Logger();
const metrics = new Metrics();

export interface TelemetryConfiguration {
  serviceName: string;
  environment: string;
  region: string;
  enableXRayTracing: boolean;
  enableCloudWatchMetrics: boolean;
  enableDetailedLogging: boolean;
  customDimensions?: Record<string, string>;
  metricNamespace?: string;
  samplingRate?: number;
}

export interface CustomMetric {
  name: string;
  value: number;
  unit: MetricUnits;
  dimensions?: Record<string, string>;
  timestamp?: Date;
}

export interface TraceSegment {
  name: string;
  id: string;
  traceId: string;
  startTime: number;
  endTime?: number;
  annotations?: Record<string, any>;
  metadata?: Record<string, any>;
  error?: boolean;
  fault?: boolean;
  throttle?: boolean;
}

/**
 * AWS SDK Telemetry and Observability Configuration
 * Provides comprehensive monitoring, tracing, and metrics collection for AWS services
 */
export class AWSTelemetryConfig {
  private cloudWatchClient: CloudWatchClient;
  private xrayClient: XRayClient;
  private config: TelemetryConfiguration;
  private customMetrics: CustomMetric[] = [];
  private traceSegments: TraceSegment[] = [];

  constructor(config: TelemetryConfiguration) {
    this.config = {
      metricNamespace: 'AIGameGenerator',
      samplingRate: 0.1,
      ...config
    };

    this.cloudWatchClient = new CloudWatchClient({ 
      region: this.config.region,
      logger: logger as any
    });
    
    this.xrayClient = new XRayClient({ 
      region: this.config.region,
      logger: logger as any
    });

    this.initializePowertools();
    this.startMetricsBatch();
  }

  /**
   * Initialize AWS Lambda Powertools with configuration
   */
  private initializePowertools(): void {
    // Configure Logger
    logger.addContext({
      serviceName: this.config.serviceName,
      environment: this.config.environment,
      ...this.config.customDimensions
    });

    // Configure Tracer
    if (this.config.enableXRayTracing) {
      // tracer.addServiceNameAnnotation();
      // tracer.addResponseAsMetadata();
      console.log('X-Ray tracing enabled for service:', this.config.serviceName);
    }

    // Configure Metrics
    metrics.addMetadata('service', this.config.serviceName);
    metrics.addMetadata('environment', this.config.environment);
    
    if (this.config.customDimensions) {
      for (const [key, value] of Object.entries(this.config.customDimensions)) {
        metrics.addMetadata(key, value);
      }
    }

    logger.info('AWS Telemetry initialized', {
      serviceName: this.config.serviceName,
      environment: this.config.environment,
      xrayEnabled: this.config.enableXRayTracing,
      metricsEnabled: this.config.enableCloudWatchMetrics
    });
  }

  /**
   * Add a custom metric
   */
  addMetric(metric: CustomMetric): void {
    if (!this.config.enableCloudWatchMetrics) return;

    logger.debug('Adding custom metric', {
      name: metric.name,
      value: metric.value,
      unit: metric.unit,
      dimensions: metric.dimensions
    });

    // Add to Powertools metrics
    metrics.addMetric(metric.name, metric.unit, metric.value);
    
    if (metric.dimensions) {
      for (const [key, value] of Object.entries(metric.dimensions)) {
        metrics.addMetadata(key, value);
      }
    }

    // Store for batch processing
    this.customMetrics.push({
      ...metric,
      timestamp: metric.timestamp || new Date()
    });
  }

  /**
   * Add multiple metrics at once
   */
  addMetrics(metrics: CustomMetric[]): void {
    for (const metric of metrics) {
      this.addMetric(metric);
    }
  }

  /**
   * Create a trace segment
   */
  createTraceSegment(name: string, annotations?: Record<string, any>): string {
    if (!this.config.enableXRayTracing) return '';

    const segment: TraceSegment = {
      name,
      id: this.generateSegmentId(),
      traceId: this.generateTraceId(),
      startTime: Date.now() / 1000,
      annotations,
      metadata: {
        service: this.config.serviceName,
        environment: this.config.environment
      }
    };

    this.traceSegments.push(segment);

    logger.debug('Created trace segment', {
      name,
      segmentId: segment.id,
      traceId: segment.traceId
    });

    return segment.id;
  }

  /**
   * End a trace segment
   */
  endTraceSegment(
    segmentId: string, 
    error?: boolean, 
    fault?: boolean, 
    throttle?: boolean,
    metadata?: Record<string, any>
  ): void {
    if (!this.config.enableXRayTracing) return;

    const segment = this.traceSegments.find(s => s.id === segmentId);
    if (!segment) {
      logger.warn('Trace segment not found', { segmentId });
      return;
    }

    segment.endTime = Date.now() / 1000;
    segment.error = error;
    segment.fault = fault;
    segment.throttle = throttle;
    
    if (metadata) {
      segment.metadata = { ...segment.metadata, ...metadata };
    }

    logger.debug('Ended trace segment', {
      segmentId,
      duration: segment.endTime - segment.startTime,
      error,
      fault,
      throttle
    });
  }

  /**
   * Log structured data with appropriate level
   */
  logInfo(message: string, data?: Record<string, any>): void {
    if (this.config.enableDetailedLogging && data) {
      logger.info(message, data);
    } else if (this.config.enableDetailedLogging) {
      logger.info(message);
    }
  }

  logWarn(message: string, data?: Record<string, any>): void {
    if (data) {
      logger.warn(message, data);
    } else {
      logger.warn(message);
    }
  }

  logError(message: string, error?: Error, data?: Record<string, any>): void {
    logger.error(message, { error: error?.message, stack: error?.stack, ...data });
  }

  logDebug(message: string, data?: Record<string, any>): void {
    if (this.config.enableDetailedLogging && data) {
      logger.debug(message, data);
    } else if (this.config.enableDetailedLogging) {
      logger.debug(message);
    }
  }

  /**
   * Track API call metrics
   */
  trackAPICall(
    apiName: string,
    operation: string,
    duration: number,
    success: boolean,
    statusCode?: number,
    errorType?: string
  ): void {
    const dimensions: Record<string, string> = {
      API: apiName,
      Operation: operation,
      Status: success ? 'Success' : 'Error',
      ...this.config.customDimensions
    };

    if (statusCode) {
      dimensions['StatusCode'] = statusCode.toString();
    }

    if (errorType) {
      dimensions['ErrorType'] = errorType;
    }

    this.addMetrics([
      {
        name: 'APICallCount',
        value: 1,
        unit: MetricUnits.Count,
        dimensions
      },
      {
        name: 'APICallDuration',
        value: duration,
        unit: MetricUnits.Milliseconds,
        dimensions
      }
    ]);

    if (!success) {
      this.addMetric({
        name: 'APICallErrors',
        value: 1,
        unit: MetricUnits.Count,
        dimensions
      });
    }
  }

  /**
   * Track business metrics
   */
  trackBusinessMetric(
    metricName: string,
    value: number,
    unit: MetricUnits = MetricUnits.Count,
    dimensions?: Record<string, string>
  ): void {
    this.addMetric({
      name: metricName,
      value,
      unit,
      dimensions: {
        ...dimensions,
        ...this.config.customDimensions
      }
    });
  }

  /**
   * Track performance metrics
   */
  trackPerformance(
    operation: string,
    duration: number,
    memoryUsed?: number,
    cpuUsed?: number
  ): void {
    const dimensions = {
      Operation: operation,
      ...this.config.customDimensions
    };

    const performanceMetrics: CustomMetric[] = [
      {
        name: 'OperationDuration',
        value: duration,
        unit: MetricUnits.Milliseconds,
        dimensions
      }
    ];

    if (memoryUsed !== undefined) {
      performanceMetrics.push({
        name: 'MemoryUsage',
        value: memoryUsed,
        unit: MetricUnits.Bytes,
        dimensions
      });
    }

    if (cpuUsed !== undefined) {
      performanceMetrics.push({
        name: 'CPUUsage',
        value: cpuUsed,
        unit: MetricUnits.Percent,
        dimensions
      });
    }

    this.addMetrics(performanceMetrics);
  }

  /**
   * Create a dashboard configuration
   */
  createDashboardConfig(): any {
    return {
      widgets: [
        {
          type: 'metric',
          properties: {
            metrics: [
              [this.config.metricNamespace, 'APICallCount'],
              [this.config.metricNamespace, 'APICallDuration'],
              [this.config.metricNamespace, 'APICallErrors']
            ],
            period: 300,
            stat: 'Sum',
            region: this.config.region,
            title: 'API Metrics'
          }
        },
        {
          type: 'metric',
          properties: {
            metrics: [
              [this.config.metricNamespace, 'OperationDuration'],
              [this.config.metricNamespace, 'MemoryUsage'],
              [this.config.metricNamespace, 'CPUUsage']
            ],
            period: 300,
            stat: 'Average',
            region: this.config.region,
            title: 'Performance Metrics'
          }
        },
        {
          type: 'log',
          properties: {
            query: `SOURCE '/aws/lambda/${this.config.serviceName}' | fields @timestamp, @message\n| filter @message like /ERROR/\n| sort @timestamp desc\n| limit 100`,
            region: this.config.region,
            title: 'Recent Errors'
          }
        }
      ]
    };
  }

  /**
   * Get telemetry summary
   */
  getTelemetrySummary(): {
    metricsCount: number;
    traceSegmentsCount: number;
    configuration: TelemetryConfiguration;
    lastMetricTime?: Date;
    lastTraceTime?: Date;
  } {
    const lastMetric = this.customMetrics[this.customMetrics.length - 1];
    const lastTrace = this.traceSegments[this.traceSegments.length - 1];

    return {
      metricsCount: this.customMetrics.length,
      traceSegmentsCount: this.traceSegments.length,
      configuration: this.config,
      lastMetricTime: lastMetric?.timestamp,
      lastTraceTime: lastTrace ? new Date(lastTrace.startTime * 1000) : undefined
    };
  }

  /**
   * Flush all pending metrics and traces
   */
  async flush(): Promise<void> {
    if (this.config.enableCloudWatchMetrics && this.customMetrics.length > 0) {
      await this.publishMetrics();
    }

    if (this.config.enableXRayTracing && this.traceSegments.length > 0) {
      await this.publishTraces();
    }

    // Flush Powertools metrics
    metrics.publishStoredMetrics();
  }

  /**
   * Start batch processing of metrics
   */
  private startMetricsBatch(): void {
    // Publish metrics every 60 seconds
    setInterval(async () => {
      try {
        await this.flush();
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        logger.error('Failed to flush telemetry data', { error: errorMessage });
      }
    }, 60000);
  }

  /**
   * Publish metrics to CloudWatch
   */
  private async publishMetrics(): Promise<void> {
    if (this.customMetrics.length === 0) return;

    const metricData: MetricDatum[] = this.customMetrics.map(metric => {
      const dimensions: Dimension[] = [];
      
      if (metric.dimensions) {
        for (const [key, value] of Object.entries(metric.dimensions)) {
          dimensions.push({ Name: key, Value: value });
        }
      }

      return {
        MetricName: metric.name,
        Value: metric.value,
        Unit: metric.unit,
        Timestamp: metric.timestamp,
        Dimensions: dimensions.length > 0 ? dimensions : undefined
      };
    });

    // CloudWatch has a limit of 20 metrics per request
    const batches = [];
    for (let i = 0; i < metricData.length; i += 20) {
      batches.push(metricData.slice(i, i + 20));
    }

    for (const batch of batches) {
      const command = new PutMetricDataCommand({
        Namespace: this.config.metricNamespace,
        MetricData: batch
      });

      await this.cloudWatchClient.send(command);
    }

    logger.debug('Published metrics to CloudWatch', { 
      metricCount: this.customMetrics.length,
      batchCount: batches.length
    });

    this.customMetrics = [];
  }

  /**
   * Publish traces to X-Ray
   */
  private async publishTraces(): Promise<void> {
    if (this.traceSegments.length === 0) return;

    const traceSegmentDocuments = this.traceSegments.map(segment => {
      const doc: Record<string, any> = {
        name: segment.name,
        id: segment.id,
        trace_id: segment.traceId,
        start_time: segment.startTime,
        end_time: segment.endTime,
        annotations: segment.annotations,
        metadata: segment.metadata
      };

      if (segment.error) doc['error'] = true;
      if (segment.fault) doc['fault'] = true;
      if (segment.throttle) doc['throttle'] = true;

      return JSON.stringify(doc);
    });

    const command = new PutTraceSegmentsCommand({
      TraceSegmentDocuments: traceSegmentDocuments
    });

    await this.xrayClient.send(command);

    logger.debug('Published traces to X-Ray', { 
      traceCount: this.traceSegments.length
    });

    this.traceSegments = [];
  }

  /**
   * Generate unique segment ID
   */
  private generateSegmentId(): string {
    return Math.random().toString(16).substr(2, 16);
  }

  /**
   * Generate unique trace ID
   */
  private generateTraceId(): string {
    const timestamp = Math.floor(Date.now() / 1000).toString(16);
    const randomPart = Math.random().toString(16).substr(2, 24);
    return `1-${timestamp}-${randomPart}`;
  }
}

// Global telemetry instance
let globalTelemetry: AWSTelemetryConfig | null = null;

/**
 * Initialize global telemetry configuration
 */
export function initializeTelemetry(config: TelemetryConfiguration): AWSTelemetryConfig {
  globalTelemetry = new AWSTelemetryConfig(config);
  return globalTelemetry;
}

/**
 * Get global telemetry instance
 */
export function getTelemetry(): AWSTelemetryConfig {
  if (!globalTelemetry) {
    throw new Error('Telemetry not initialized. Call initializeTelemetry() first.');
  }
  return globalTelemetry;
}

export default AWSTelemetryConfig;