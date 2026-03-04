import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { CloudWatchMonitoring } from '../CloudWatchMonitoring';
import type { ErrorMetrics } from '../../../types/error-models';

describe('CloudWatchMonitoring', () => {
  let cloudWatchMonitoring: CloudWatchMonitoring;

  beforeEach(() => {
    cloudWatchMonitoring = new CloudWatchMonitoring('TestNamespace');
    
    // Mock console methods
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  describe('putMetric', () => {
    it('should store metric data locally', async () => {
      await cloudWatchMonitoring.putMetric('TestMetric', 42, 'Count');

      const summary = cloudWatchMonitoring.getMetricsSummary();
      expect(summary.totalMetrics).toBe(1);
      expect(summary.metricsByType['TestMetric']).toBe(1);
    });

    it('should handle metrics with dimensions', async () => {
      await cloudWatchMonitoring.putMetric(
        'ServiceMetric',
        100,
        'Milliseconds',
        [{ Name: 'Service', Value: 'bedrock-agent' }]
      );

      const summary = cloudWatchMonitoring.getMetricsSummary();
      expect(summary.totalMetrics).toBe(1);
      expect(summary.metricsByType['ServiceMetric']).toBe(1);
    });

    it('should accumulate multiple metrics of same type', async () => {
      await cloudWatchMonitoring.putMetric('ErrorCount', 1, 'Count');
      await cloudWatchMonitoring.putMetric('ErrorCount', 2, 'Count');
      await cloudWatchMonitoring.putMetric('ErrorCount', 3, 'Count');

      const summary = cloudWatchMonitoring.getMetricsSummary();
      expect(summary.totalMetrics).toBe(3);
      expect(summary.metricsByType['ErrorCount']).toBe(3);
    });
  });

  describe('sendErrorMetrics', () => {
    it('should send comprehensive error metrics', async () => {
      const errorMetrics: ErrorMetrics = {
        totalErrors: 10,
        errorsByType: {
          syntax: 3,
          runtime: 4,
          logic: 2,
          performance: 1
        },
        errorsBySeverity: {
          low: 2,
          medium: 5,
          high: 2,
          critical: 1
        },
        errorsByService: {
          'bedrock-agent': 4,
          'nova-models': 3,
          'sagemaker': 2,
          'amazon-q': 1
        },
        errorRate: 2.5,
        criticalErrors: 1,
        recoverySuccessRate: 85.5,
        averageRecoveryTime: 1500,
        fallbackUsageRate: 25.0,
        userInterventionRate: 10.0
      };

      await cloudWatchMonitoring.sendErrorMetrics(errorMetrics);

      const summary = cloudWatchMonitoring.getMetricsSummary();
      
      // Should have sent multiple metrics
      expect(summary.totalMetrics).toBeGreaterThan(10);
      
      // Check for core metrics
      expect(summary.metricsByType['TotalErrors']).toBe(1);
      expect(summary.metricsByType['ErrorRate']).toBe(1);
      expect(summary.metricsByType['RecoverySuccessRate']).toBe(1);
      
      // Check for dimensional metrics
      expect(summary.metricsByType['ErrorsByType']).toBe(4); // 4 error types
      expect(summary.metricsByType['ErrorsBySeverity']).toBe(4); // 4 severity levels
      expect(summary.metricsByType['ErrorsByService']).toBe(4); // 4 services
    });

    it('should handle partial error metrics', async () => {
      const partialMetrics: ErrorMetrics = {
        totalErrors: 5,
        errorsByType: {
          runtime: 5
        },
        errorsBySeverity: {
          medium: 5
        },
        recoverySuccessRate: 100,
        averageRecoveryTime: 1000,
        fallbackUsageRate: 0,
        userInterventionRate: 0
      };

      await cloudWatchMonitoring.sendErrorMetrics(partialMetrics);

      const summary = cloudWatchMonitoring.getMetricsSummary();
      expect(summary.totalMetrics).toBeGreaterThan(0);
      expect(summary.metricsByType['TotalErrors']).toBe(1);
    });
  });

  describe('sendServiceHealthMetrics', () => {
    it('should send service health metrics with dimensions', async () => {
      await cloudWatchMonitoring.sendServiceHealthMetrics(
        'bedrock-agent',
        1500, // response time
        2.5,  // error rate
        99.5  // availability
      );

      const summary = cloudWatchMonitoring.getMetricsSummary();
      expect(summary.metricsByType['ServiceResponseTime']).toBe(1);
      expect(summary.metricsByType['ServiceErrorRate']).toBe(1);
      expect(summary.metricsByType['ServiceAvailability']).toBe(1);
    });

    it('should handle multiple services', async () => {
      const services = ['bedrock-agent', 'nova-models', 'sagemaker', 'amazon-q'];
      
      for (const service of services) {
        await cloudWatchMonitoring.sendServiceHealthMetrics(
          service,
          Math.random() * 2000,
          Math.random() * 10,
          95 + Math.random() * 5
        );
      }

      const summary = cloudWatchMonitoring.getMetricsSummary();
      expect(summary.metricsByType['ServiceResponseTime']).toBe(4);
      expect(summary.metricsByType['ServiceErrorRate']).toBe(4);
      expect(summary.metricsByType['ServiceAvailability']).toBe(4);
    });
  });

  describe('createAlarms', () => {
    it('should create default alarms without errors', async () => {
      await expect(cloudWatchMonitoring.createAlarms()).resolves.toBeUndefined();
    });
  });

  describe('createDashboard', () => {
    it('should create dashboard without errors', async () => {
      await expect(cloudWatchMonitoring.createDashboard()).resolves.toBeUndefined();
    });
  });

  describe('getMetricsSummary', () => {
    it('should return empty summary initially', () => {
      const summary = cloudWatchMonitoring.getMetricsSummary();
      expect(summary.totalMetrics).toBe(0);
      expect(summary.metricsByType).toEqual({});
      expect(summary.lastUpdate).toBeInstanceOf(Date);
    });

    it('should return accurate summary after adding metrics', async () => {
      await cloudWatchMonitoring.putMetric('Metric1', 10, 'Count');
      await cloudWatchMonitoring.putMetric('Metric1', 20, 'Count');
      await cloudWatchMonitoring.putMetric('Metric2', 30, 'Percent');

      const summary = cloudWatchMonitoring.getMetricsSummary();
      expect(summary.totalMetrics).toBe(3);
      expect(summary.metricsByType['Metric1']).toBe(2);
      expect(summary.metricsByType['Metric2']).toBe(1);
    });
  });

  describe('Metric Units', () => {
    it('should handle different metric units', async () => {
      const metricUnits = [
        'Count',
        'Percent',
        'Milliseconds',
        'Seconds',
        'Bytes',
        'Count/Second'
      ] as const;

      for (const unit of metricUnits) {
        await cloudWatchMonitoring.putMetric(`TestMetric_${unit}`, 100, unit);
      }

      const summary = cloudWatchMonitoring.getMetricsSummary();
      expect(summary.totalMetrics).toBe(metricUnits.length);
    });
  });

  describe('Metric Dimensions', () => {
    it('should handle complex dimensional metrics', async () => {
      const dimensions = [
        { Name: 'Service', Value: 'bedrock-agent' },
        { Name: 'Region', Value: 'us-east-1' },
        { Name: 'Environment', Value: 'production' }
      ];

      await cloudWatchMonitoring.putMetric(
        'ComplexMetric',
        42,
        'Count',
        dimensions
      );

      const summary = cloudWatchMonitoring.getMetricsSummary();
      expect(summary.metricsByType['ComplexMetric']).toBe(1);
    });

    it('should handle metrics without dimensions', async () => {
      await cloudWatchMonitoring.putMetric('SimplMetric', 100, 'Count');

      const summary = cloudWatchMonitoring.getMetricsSummary();
      expect(summary.metricsByType['SimplMetric']).toBe(1);
    });
  });

  describe('Error Handling', () => {
    it('should handle metric sending errors gracefully', async () => {
      // This test ensures the service doesn't crash on errors
      await expect(
        cloudWatchMonitoring.putMetric('TestMetric', NaN, 'Count')
      ).resolves.toBeUndefined();
    });

    it('should handle invalid metric names gracefully', async () => {
      await expect(
        cloudWatchMonitoring.putMetric('', 100, 'Count')
      ).resolves.toBeUndefined();
    });
  });

  describe('Batch Operations', () => {
    it('should handle multiple metrics efficiently', async () => {
      const startTime = Date.now();
      
      // Send many metrics
      const promises = [];
      for (let i = 0; i < 100; i++) {
        promises.push(
          cloudWatchMonitoring.putMetric(`BatchMetric_${i}`, i, 'Count')
        );
      }
      
      await Promise.all(promises);
      
      const endTime = Date.now();
      const duration = endTime - startTime;
      
      // Should complete reasonably quickly
      expect(duration).toBeLessThan(5000); // 5 seconds
      
      const summary = cloudWatchMonitoring.getMetricsSummary();
      expect(summary.totalMetrics).toBe(100);
    });
  });
});