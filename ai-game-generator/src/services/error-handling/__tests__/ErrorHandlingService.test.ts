import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ErrorHandlingService } from '../ErrorHandlingService';
import type { GameCode } from '../../../types/game-models';

// Mock the UserErrorNotification
vi.mock('../UserErrorNotification', () => ({
  UserErrorNotification: vi.fn().mockImplementation(() => ({
    showNotification: vi.fn(),
    onNotification: vi.fn(),
    onDismiss: vi.fn(),
    dismissNotification: vi.fn()
  }))
}));

// Mock the static methods
const mockCreateErrorMessage = vi.fn().mockReturnValue({
  id: 'test-error-msg',
  type: 'error',
  title: 'Test Error',
  message: 'Test error message',
  dismissible: true
});

const mockCreateRecoveryMessage = vi.fn().mockReturnValue({
  id: 'test-recovery-msg',
  type: 'info',
  title: 'Recovery Status',
  message: 'Recovery in progress',
  dismissible: false
});

// Apply static method mocks
vi.doMock('../UserErrorNotification', () => ({
  UserErrorNotification: Object.assign(
    vi.fn().mockImplementation(() => ({
      showNotification: vi.fn(),
      onNotification: vi.fn(),
      onDismiss: vi.fn(),
      dismissNotification: vi.fn()
    })),
    {
      createErrorMessage: mockCreateErrorMessage,
      createRecoveryMessage: mockCreateRecoveryMessage
    }
  )
}));

describe('ErrorHandlingService', () => {
  let errorService: ErrorHandlingService;
  
  const mockGameCode: GameCode = {
    html: '<canvas id="gameCanvas"></canvas>',
    css: 'canvas { border: 1px solid black; }',
    javascript: 'const canvas = document.getElementById("gameCanvas");',
    assets: [],
    metadata: {
      version: '1.0.0',
      generatedAt: new Date(),
      agentVersions: {}
    }
  };

  beforeEach(() => {
    errorService = new ErrorHandlingService({
      autoRecoveryEnabled: true,
      userNotificationEnabled: false, // Disable for testing
      maxRecoveryTime: 5000
    });
    vi.clearAllTimers();
    vi.useFakeTimers();
  });

  describe('handleError', () => {
    it('should handle single error and attempt recovery', async () => {
      const error = {
        message: 'TypeError: Cannot read property of null',
        sessionId: 'test-session-1',
        gameId: 'test-game-1'
      };

      const promise = errorService.handleError(error, mockGameCode);
      await vi.runAllTimersAsync();
      const result = await promise;

      expect(result).toBeDefined();
      expect(result.success).toBeDefined();
      expect(result.message).toBeDefined();
    });

    it('should classify and enhance errors', async () => {
      const error = {
        message: 'SyntaxError: Unexpected token',
        sessionId: 'test-session-2',
        gameId: 'test-game-2'
      };

      const promise = errorService.handleError(error, mockGameCode);
      await vi.runAllTimersAsync();
      await promise;

      const metrics = errorService.getErrorMetrics();
      expect(metrics.totalErrors).toBe(1);
      expect(metrics.errorsByType.syntax).toBe(1);
    });

    it('should return pending result when auto-recovery is disabled', async () => {
      const disabledService = new ErrorHandlingService({
        autoRecoveryEnabled: false
      });

      const error = {
        message: 'Test error',
        sessionId: 'test-session-3',
        gameId: 'test-game-3'
      };

      const result = await disabledService.handleError(error, mockGameCode);

      expect(result.success).toBe(false);
      expect(result.message).toContain('manual recovery required');
    });

    it('should handle recovery failures gracefully', async () => {
      // Create an error that will likely fail recovery
      const criticalError = {
        message: 'Critical system failure',
        type: 'runtime' as const,
        severity: 'critical' as const,
        sessionId: 'test-session-4',
        gameId: 'test-game-4'
      };

      const promise = errorService.handleError(criticalError, mockGameCode);
      await vi.runAllTimersAsync();
      const result = await promise;

      expect(result).toBeDefined();
      // Even if recovery fails, we should get a result
      expect(result.message).toBeDefined();
    });
  });

  describe('handleErrors', () => {
    it('should handle multiple errors in batch', async () => {
      const errors = [
        { message: 'SyntaxError: Unexpected token', sessionId: 'test-5', gameId: 'test-5' },
        { message: 'TypeError: Cannot read property', sessionId: 'test-5', gameId: 'test-5' },
        { message: 'Frame rate below threshold', sessionId: 'test-5', gameId: 'test-5' }
      ];

      const promise = errorService.handleErrors(errors, mockGameCode, 'test-5', 'test-5');
      await vi.runAllTimersAsync();
      const result = await promise;

      expect(result).toBeDefined();
      
      const metrics = errorService.getErrorMetrics();
      expect(metrics.totalErrors).toBe(3);
    });

    it('should process errors through same pipeline', async () => {
      const errors = [
        { message: 'Error 1', sessionId: 'session1', gameId: 'game1' },
        { message: 'Error 2', sessionId: 'session1', gameId: 'game1' }
      ];

      const promise = errorService.handleErrors(errors, mockGameCode, 'session1', 'game1');
      await vi.runAllTimersAsync();
      const result = await promise;

      // Should get a result even if recovery fails
      expect(result).toBeDefined();
      expect(result.message).toBeDefined();
    });
  });

  describe('recovery management', () => {
    it('should start manual recovery', async () => {
      // First add some errors with auto-recovery disabled
      const manualService = new ErrorHandlingService({
        autoRecoveryEnabled: false
      });
      
      const handleResult = await manualService.handleError({
        message: 'Test error',
        sessionId: 'test-session',
        gameId: 'test-game'
      }, mockGameCode);

      // Verify handleError returned a result
      expect(handleResult).toBeDefined();
      expect(handleResult.success).toBe(false);
      expect(handleResult.message).toContain('manual recovery required');

      // Verify pipeline was created
      const status = manualService.getRecoveryStatus('test-session', 'test-game');
      expect(status).toBeDefined();
      if (status) {
        expect(status.pipelineId).toBeDefined();
      }

      // Then start manual recovery
      const result = await manualService.startRecovery('test-session', 'test-game', mockGameCode);

      expect(result).toBeDefined();
      expect(result.success).toBeDefined();
    });

    it('should cancel recovery', async () => {
      // Add error to create pipeline
      const promise = errorService.handleError({
        message: 'Test error',
        sessionId: 'test-session-cancel',
        gameId: 'test-game-cancel'
      }, mockGameCode);

      // Cancel before completion
      errorService.cancelRecovery('test-session-cancel', 'test-game-cancel');
      
      await vi.runAllTimersAsync();
      await promise;

      const status = errorService.getRecoveryStatus('test-session-cancel', 'test-game-cancel');
      expect(status).toBeNull(); // Pipeline should be cleaned up
    });

    it('should get recovery status', async () => {
      const statusService = new ErrorHandlingService({
        autoRecoveryEnabled: false
      });
      
      await statusService.handleError({
        message: 'Test error',
        sessionId: 'test-session-status',
        gameId: 'test-game-status'
      }, mockGameCode);

      const status = statusService.getRecoveryStatus('test-session-status', 'test-game-status');
      expect(status).toBeDefined();
      if (status) {
        expect(status.pipelineId).toBeDefined();
        expect(status.status).toBeDefined();
      }
    });

    it('should throw error for non-existent pipeline', async () => {
      await expect(
        errorService.startRecovery('non-existent', 'pipeline', mockGameCode)
      ).rejects.toThrow('No active error pipeline found');
    });
  });

  describe('metrics and history', () => {
    it('should track error metrics', async () => {
      const errors = [
        { message: 'SyntaxError', type: 'syntax' as const, severity: 'high' as const },
        { message: 'RuntimeError', type: 'runtime' as const, severity: 'medium' as const },
        { message: 'PerformanceError', type: 'performance' as const, severity: 'low' as const }
      ];

      for (let i = 0; i < errors.length; i++) {
        const error = errors[i];
        const promise = errorService.handleError({
          ...error,
          sessionId: `test-${i}`,
          gameId: `test-${i}`
        }, mockGameCode);
        await vi.runAllTimersAsync();
        await promise;
      }

      const metrics = errorService.getErrorMetrics();
      
      expect(metrics.totalErrors).toBe(3);
      expect(metrics.errorsByType.syntax).toBe(1);
      expect(metrics.errorsByType.runtime).toBe(1); // Only RuntimeError
      expect(metrics.errorsByType.performance || 0).toBe(1); // PerformanceError gets classified as performance
      expect(metrics.errorsBySeverity.high).toBe(1);
      expect(metrics.errorsBySeverity.medium).toBe(1);
      expect(metrics.errorsBySeverity.low).toBe(1);
    });

    it('should calculate recovery success rate', async () => {
      // Add some errors that should succeed
      const simpleError = {
        message: 'Simple error',
        type: 'logic' as const,
        severity: 'low' as const,
        sessionId: 'test-success',
        gameId: 'test-success'
      };

      const promise = errorService.handleError(simpleError, mockGameCode);
      await vi.runAllTimersAsync();
      await promise;

      const metrics = errorService.getErrorMetrics();
      expect(metrics.recoverySuccessRate).toBeGreaterThanOrEqual(0);
      expect(metrics.recoverySuccessRate).toBeLessThanOrEqual(100);
    });

    it('should clear history', async () => {
      await errorService.handleError({
        message: 'Test error',
        sessionId: 'test-clear',
        gameId: 'test-clear'
      }, mockGameCode);

      let metrics = errorService.getErrorMetrics();
      expect(metrics.totalErrors).toBeGreaterThan(0);

      errorService.clearHistory();

      metrics = errorService.getErrorMetrics();
      expect(metrics.totalErrors).toBe(0);
    });
  });

  describe('configuration', () => {
    it('should update configuration', () => {
      const newConfig = {
        autoRecoveryEnabled: false,
        maxRecoveryTime: 10000
      };

      errorService.updateConfig(newConfig);

      // Configuration is private, but we can test behavior
      // Auto-recovery should be disabled now
      const result = errorService.handleError({
        message: 'Test error',
        sessionId: 'test-config',
        gameId: 'test-config'
      }, mockGameCode);

      expect(result).resolves.toHaveProperty('success', false);
    });

    it('should provide notification service', () => {
      const notificationService = errorService.getNotificationService();
      expect(notificationService).toBeDefined();
      expect(typeof notificationService.showNotification).toBe('function');
      expect(typeof notificationService.dismissNotification).toBe('function');
    });
  });

  describe('active pipelines', () => {
    it('should track active pipelines', async () => {
      const promise1 = errorService.handleError({
        message: 'Error 1',
        sessionId: 'session1',
        gameId: 'game1'
      }, mockGameCode);

      const promise2 = errorService.handleError({
        message: 'Error 2',
        sessionId: 'session2',
        gameId: 'game2'
      }, mockGameCode);

      const activePipelines = errorService.getActivePipelines();
      expect(activePipelines.length).toBeGreaterThan(0);

      await vi.runAllTimersAsync();
      await Promise.all([promise1, promise2]);
    });

    it('should clean up completed pipelines', async () => {
      const promise = errorService.handleError({
        message: 'Simple error',
        sessionId: 'test-cleanup',
        gameId: 'test-cleanup'
      }, mockGameCode);

      let activePipelines = errorService.getActivePipelines();
      expect(activePipelines.length).toBeGreaterThan(0);

      await vi.runAllTimersAsync();
      await promise;

      // Pipeline should be cleaned up after completion
      activePipelines = errorService.getActivePipelines();
      const testPipeline = activePipelines.find(p => 
        p.pipelineId.includes('test-cleanup') && (p.status === 'completed' || p.status === 'failed')
      );
      expect(testPipeline).toBeUndefined();
    });
  });
});