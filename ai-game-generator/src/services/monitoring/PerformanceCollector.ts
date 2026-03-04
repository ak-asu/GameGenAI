import type { PerformanceMetrics, GamePerformanceData, SystemPerformanceData } from '../../types/performance-models';
import { CloudWatchService } from './CloudWatchService';

export class PerformanceCollector {
  private cloudWatchService: CloudWatchService;
  private metricsBuffer: PerformanceMetrics[] = [];
  private gameMetricsBuffer: GamePerformanceData[] = [];
  private systemMetricsBuffer: SystemPerformanceData[] = [];
  private flushInterval: number = 30000; // 30 seconds
  private intervalId: NodeJS.Timeout | null = null;

  constructor(cloudWatchService: CloudWatchService) {
    this.cloudWatchService = cloudWatchService;
    this.startPeriodicFlush();
  }

  collectGenerationMetrics(
    startTime: number,
    endTime: number,
    success: boolean,
    errorCount: number = 0
  ): void {
    const generationTime = endTime - startTime;
    const successRate = success ? 100 : 0;
    const errorRate = errorCount > 0 ? (errorCount / 1) * 100 : 0;

    const metrics: PerformanceMetrics = {
      generationTime,
      successRate,
      errorRate,
      averageFrameRate: 0, // Will be updated by game performance
      memoryUsage: this.getCurrentMemoryUsage(),
      cacheHitRate: 0, // Will be updated by cache service
      timestamp: new Date(),
    };

    this.metricsBuffer.push(metrics);
  }

  collectGamePerformanceData(
    gameId: string,
    sessionId: string,
    frameRate: number,
    memoryUsage: number,
    loadTime: number,
    renderTime: number,
    inputLatency: number,
    errorCount: number,
    playDuration: number
  ): void {
    const gameMetrics: GamePerformanceData = {
      gameId,
      sessionId,
      frameRate,
      memoryUsage,
      loadTime,
      renderTime,
      inputLatency,
      errorCount,
      playDuration,
      timestamp: new Date(),
    };

    this.gameMetricsBuffer.push(gameMetrics);
  }

  collectSystemPerformanceData(): void {
    const systemMetrics: SystemPerformanceData = {
      cpuUsage: this.getCPUUsage(),
      memoryUsage: this.getMemoryUsagePercentage(),
      networkLatency: 0, // Will be measured separately
      activeConnections: 0, // Will be provided by connection manager
      queueLength: 0, // Will be provided by queue manager
      timestamp: new Date(),
    };

    this.systemMetricsBuffer.push(systemMetrics);
  }

  async flushMetrics(): Promise<void> {
    try {
      // Flush performance metrics
      if (this.metricsBuffer.length > 0) {
        const aggregatedMetrics = this.aggregateMetrics(this.metricsBuffer);
        await this.cloudWatchService.publishPerformanceMetrics(aggregatedMetrics);
        this.metricsBuffer = [];
      }

      // Flush game performance data
      for (const gameMetrics of this.gameMetricsBuffer) {
        await this.cloudWatchService.publishGamePerformanceData(gameMetrics);
      }
      this.gameMetricsBuffer = [];

      // Flush system performance data
      if (this.systemMetricsBuffer.length > 0) {
        const aggregatedSystemMetrics = this.aggregateSystemMetrics(this.systemMetricsBuffer);
        await this.cloudWatchService.publishSystemPerformanceData(aggregatedSystemMetrics);
        this.systemMetricsBuffer = [];
      }
    } catch (error) {
      console.error('Error flushing metrics to CloudWatch:', error);
    }
  }

  private startPeriodicFlush(): void {
    this.intervalId = setInterval(() => {
      this.flushMetrics();
    }, this.flushInterval);
  }

  stopCollection(): void {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
    // Flush remaining metrics
    this.flushMetrics();
  }

  private aggregateMetrics(metrics: PerformanceMetrics[]): PerformanceMetrics {
    if (metrics.length === 0) {
      throw new Error('No metrics to aggregate');
    }

    const totalGenerationTime = metrics.reduce((sum, m) => sum + m.generationTime, 0);
    const totalSuccessRate = metrics.reduce((sum, m) => sum + m.successRate, 0);
    const totalErrorRate = metrics.reduce((sum, m) => sum + m.errorRate, 0);
    const totalFrameRate = metrics.reduce((sum, m) => sum + m.averageFrameRate, 0);
    const totalMemoryUsage = metrics.reduce((sum, m) => sum + m.memoryUsage, 0);
    const totalCacheHitRate = metrics.reduce((sum, m) => sum + m.cacheHitRate, 0);

    return {
      generationTime: totalGenerationTime / metrics.length,
      successRate: totalSuccessRate / metrics.length,
      errorRate: totalErrorRate / metrics.length,
      averageFrameRate: totalFrameRate / metrics.length,
      memoryUsage: totalMemoryUsage / metrics.length,
      cacheHitRate: totalCacheHitRate / metrics.length,
      timestamp: new Date(),
    };
  }

  private aggregateSystemMetrics(metrics: SystemPerformanceData[]): SystemPerformanceData {
    if (metrics.length === 0) {
      throw new Error('No system metrics to aggregate');
    }

    const totalCPU = metrics.reduce((sum, m) => sum + m.cpuUsage, 0);
    const totalMemory = metrics.reduce((sum, m) => sum + m.memoryUsage, 0);
    const totalLatency = metrics.reduce((sum, m) => sum + m.networkLatency, 0);
    const totalConnections = metrics.reduce((sum, m) => sum + m.activeConnections, 0);
    const totalQueueLength = metrics.reduce((sum, m) => sum + m.queueLength, 0);

    return {
      cpuUsage: totalCPU / metrics.length,
      memoryUsage: totalMemory / metrics.length,
      networkLatency: totalLatency / metrics.length,
      activeConnections: totalConnections / metrics.length,
      queueLength: totalQueueLength / metrics.length,
      timestamp: new Date(),
    };
  }

  private getCurrentMemoryUsage(): number {
    if (typeof window !== 'undefined' && 'performance' in window && 'memory' in window.performance) {
      return (window.performance as any).memory.usedJSHeapSize;
    }
    return 0;
  }

  private getCPUUsage(): number {
    // Browser environment doesn't have direct CPU usage access
    // This would be implemented differently in a Node.js environment
    return 0;
  }

  private getMemoryUsagePercentage(): number {
    if (typeof window !== 'undefined' && 'performance' in window && 'memory' in window.performance) {
      const memory = (window.performance as any).memory;
      return (memory.usedJSHeapSize / memory.jsHeapSizeLimit) * 100;
    }
    return 0;
  }
}