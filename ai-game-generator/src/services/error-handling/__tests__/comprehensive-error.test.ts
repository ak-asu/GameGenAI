import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ErrorRecoveryService } from '../ErrorRecoveryService';
import { ErrorLoggingService } from '../ErrorLoggingService';
import { ErrorScenarioTester } from '../ErrorScenarioTester';
import { CloudWatchMonitoring } from '../../monitoring/CloudWatchMonitoring';

/**
 * Comprehensive Error Handling and Recovery Tests
 * Tests all error scenarios and recovery mechanisms as required by task 13
 */
describe('Comprehensive Error Handling and Recovery', () => {
  let errorRecovery: ErrorRecoveryService;
  let errorLogging: ErrorLoggingService;
  let scenarioTester: ErrorScenarioTester;
  let monitoring: CloudWatchMonitoring;

  beforeEach(() => {
    errorRecovery = new ErrorRecoveryService({
      retryConfig: {
        maxAttempts: 3,
        baseDelay: 100, // Faster for testing
        maxDelay: 1000,
        backoffMultiplier: 2,
        jitter: false // Disable for predictable testing
      },
      autoRecoveryEnabled: true
    });

    errorLogging = new ErrorLoggingService({
      errorRatePerMinute: 5,
      criticalErrorThreshold: 1,
      recoveryFailureRate: 0.5,
      serviceUnavailableThreshold: 2
    });

    monitoring = new CloudWatchMonitoring('AIGameGenerator/Test');
    scenarioTester = new ErrorScenarioTester();

    // Mock console methods to avoid noise in tests
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('ErrorRecoveryService with Exponential Backoff', () => {
    it('should implement exponential backoff retry logic', async () => {
      let attemptCount = 0;
      const attemptTimes: number[] = [];

      const failingOperation = async () => {
        attemptTimes.push(Date.now());
        attemptCount++;
        if (attemptCount < 3) {
          throw new Error('Simulated failure');
        }
        return 'success';
      };

      const result = await errorRecovery.executeWithRetry(
        failingOperation,
        { awsService: 'bedrock-agent', prompt: 'test' }
      );

      expect(result).toBe('success');
      expect(attemptCount).toBe(3);
      expect(attemptTimes).toHaveLength(3);

      // Verify exponential backoff (allowing some tolerance for execution time)
      if (attemptTimes.length >= 2) {
        const delay1 = attemptTimes[1] - attemptTimes[0];
        expect(delay1).toBeGreaterThanOrEqual(90); // ~100ms base delay
      }
      if (attemptTimes.length >= 3) {
        const delay2 = attemptTimes[2] - attemptTimes[1];
        expect(delay2).toBeGreaterThanOrEqual(190); // ~200ms (100 * 2)
      }
    });

    it('should apply fallback strategies for AWS services', async () => {
      const throttlingOperation = async () => {
        throw new Error('ThrottlingException: Rate exceeded');
      };

      const result = await errorRecovery.executeWithRetry(
        throttlingOperation,
        { awsService: 'bedrock-agent', prompt: 'Create a simple game' }
      );

      expect(result).toBeDefined();
      expect(result.fallback).toBe(true);
    });
  });

  describe('Comprehensive Error Logging', () => {
    it('should log errors with comprehensive context', async () => {
      const testError = {
        id: 'test-error-1',
        type: 'runtime' as const,
        message: 'Test runtime error',
        severity: 'high' as const,
        timestamp: new Date(),
        sessionId: 'test-session',
        gameId: 'test-game'
      };

      await errorLogging.logError(testError, {
        sessionId: 'test-session',
        userId: 'test-user',
        awsService: 'bedrock-agent'
      });

      const metrics = errorLogging.getErrorMetrics();
      expect(metrics.totalErrors).toBe(1);
      expect(metrics.errorsByType.runtime).toBe(1);
      expect(metrics.errorsBySeverity?.high).toBe(1);
    });

    it('should trigger critical alerts immediately', async () => {
      const alertCallback = vi.fn();
      errorLogging.onAlert(alertCallback);

      await errorLogging.logError({
        id: 'critical-error',
        type: 'runtime',
        message: 'Critical system failure',
        severity: 'critical',
        timestamp: new Date(),
        sessionId: 'test-session',
        gameId: 'test-game'
      });

      expect(alertCallback).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'critical-error',
          severity: 'critical'
        })
      );
    });
  });

  describe('CloudWatch Monitoring Integration', () => {
    it('should send error metrics to CloudWatch', async () => {
      const putMetricSpy = vi.spyOn(monitoring, 'putMetric').mockResolvedValue();

      const testMetrics = {
        totalErrors: 10,
        errorsByType: { runtime: 5, syntax: 3, logic: 2 },
        errorsBySeverity: { high: 2, medium: 5, low: 3 },
        errorsByService: { 'bedrock-agent': 4, 'nova-models': 6 },
        errorRate: 2.5,
        criticalErrors: 1,
        recoverySuccessRate: 80,
        averageRecoveryTime: 2000,
        fallbackUsageRate: 30,
        userInterventionRate: 10
      };

      await monitoring.sendErrorMetrics(testMetrics);

      expect(putMetricSpy).toHaveBeenCalledWith('TotalErrors', 10, 'Count');
      expect(putMetricSpy).toHaveBeenCalledWith('ErrorRate', 2.5, 'Count/Second');
      expect(putMetricSpy).toHaveBeenCalledWith('CriticalErrors', 1, 'Count');
      expect(putMetricSpy).toHaveBeenCalledWith('RecoverySuccessRate', 80, 'Percent');
    });
  });

  describe('Error Scenario Testing', () => {
    it('should test specific error scenarios', async () => {
      const result = await scenarioTester.runSpecificTest('bedrock-throttling');

      expect(result).toBeDefined();
      expect(result.scenarioId).toBe('bedrock-throttling');
      expect(result.scenarioName).toBe('Bedrock Agent Throttling');
      expect(typeof result.success).toBe('boolean');
      expect(result.duration).toBeGreaterThanOrEqual(0);
    });

    it('should test exponential backoff behavior', async () => {
      const backoffResult = await scenarioTester.testExponentialBackoff();

      expect(backoffResult).toBeDefined();
      expect(backoffResult.totalAttempts).toBeGreaterThan(1);
      expect(backoffResult.backoffWorking).toBe(true);
    });
  });

  describe('Integration Tests', () => {
    it('should handle cascading failures across multiple services', async () => {
      let serviceCallCount = 0;
      
      const cascadingFailureOperation = async () => {
        serviceCallCount++;
        
        if (serviceCallCount === 1) {
          throw new Error('ThrottlingException: Bedrock Agent throttled');
        } else if (serviceCallCount === 2) {
          throw new Error('ModelNotReadyException: Nova model not ready');
        } else {
          return 'fallback-success';
        }
      };

      const result = await errorRecovery.executeWithRetry(
        cascadingFailureOperation,
        { awsService: 'bedrock-agent', prompt: 'Complex game generation' }
      );

      expect(result).toBe('fallback-success');
      expect(serviceCallCount).toBe(3);
    });

    it('should maintain error metrics across recovery attempts', async () => {
      const alertCallback = vi.fn();
      errorLogging.onAlert(alertCallback);

      // Simulate multiple recovery attempts
      for (let i = 0; i < 3; i++) {
        await errorLogging.logRecoveryAttempt(
          `error-${i}`,
          'retry',
          i === 2, // Only last one succeeds
          1000 + i * 500,
          { sessionId: 'integration-test' }
        );
      }

      const metrics = errorLogging.getErrorMetrics();
      expect(metrics.recoverySuccessRate).toBeCloseTo(33.33, 1); // 1 out of 3
      expect(metrics.averageRecoveryTime).toBe(1500); // (1000 + 1500 + 2000) / 3
    });
  });
});