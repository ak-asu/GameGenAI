import type { OptimizationSuggestion } from '../../types/performance-models';
import { PerformanceCollector } from './PerformanceCollector';

export class GamePerformanceMonitor {
  private performanceCollector: PerformanceCollector;
  private frameRateHistory: number[] = [];
  private memoryHistory: number[] = [];
  private renderTimeHistory: number[] = [];
  private inputLatencyHistory: number[] = [];
  private isMonitoring: boolean = false;
  private monitoringInterval: NodeJS.Timeout | null = null;
  private gameStartTime: number = 0;
  // Removed unused fields frameCount and lastFrameTime

  constructor(performanceCollector: PerformanceCollector) {
    this.performanceCollector = performanceCollector;
  }

  startMonitoring(gameId: string, sessionId: string): void {
    if (this.isMonitoring) {
      this.stopMonitoring();
    }

    this.isMonitoring = true;
    this.gameStartTime = performance.now();
    this.frameRateHistory = [];
    this.memoryHistory = [];
    this.renderTimeHistory = [];
    this.inputLatencyHistory = [];

    // Monitor performance every second
    this.monitoringInterval = setInterval(() => {
      this.collectCurrentMetrics(gameId, sessionId);
    }, 1000);

    // Set up frame rate monitoring
    this.setupFrameRateMonitoring();
  }

  stopMonitoring(): void {
    if (this.monitoringInterval) {
      clearInterval(this.monitoringInterval);
      this.monitoringInterval = null;
    }
    this.isMonitoring = false;
  }

  recordInputLatency(startTime: number, endTime: number): void {
    const latency = endTime - startTime;
    this.inputLatencyHistory.push(latency);
    
    // Keep only last 100 measurements
    if (this.inputLatencyHistory.length > 100) {
      this.inputLatencyHistory.shift();
    }
  }

  recordRenderTime(renderTime: number): void {
    this.renderTimeHistory.push(renderTime);
    
    // Keep only last 100 measurements
    if (this.renderTimeHistory.length > 100) {
      this.renderTimeHistory.shift();
    }
  }

  getCurrentFrameRate(): number {
    if (this.frameRateHistory.length === 0) return 0;
    return this.frameRateHistory[this.frameRateHistory.length - 1];
  }

  getAverageFrameRate(): number {
    if (this.frameRateHistory.length === 0) return 0;
    return this.frameRateHistory.reduce((sum, fps) => sum + fps, 0) / this.frameRateHistory.length;
  }

  getCurrentMemoryUsage(): number {
    if (typeof window !== 'undefined' && 'performance' in window && 'memory' in window.performance) {
      return (window.performance as any).memory.usedJSHeapSize;
    }
    return 0;
  }

  getAverageInputLatency(): number {
    if (this.inputLatencyHistory.length === 0) return 0;
    return this.inputLatencyHistory.reduce((sum, latency) => sum + latency, 0) / this.inputLatencyHistory.length;
  }

  getAverageRenderTime(): number {
    if (this.renderTimeHistory.length === 0) return 0;
    return this.renderTimeHistory.reduce((sum, time) => sum + time, 0) / this.renderTimeHistory.length;
  }

  analyzePerformance(): OptimizationSuggestion[] {
    const suggestions: OptimizationSuggestion[] = [];
    const avgFrameRate = this.getAverageFrameRate();
    const avgMemoryUsage = this.getCurrentMemoryUsage();
    const avgInputLatency = this.getAverageInputLatency();
    const avgRenderTime = this.getAverageRenderTime();

    // Frame rate analysis
    if (avgFrameRate < 30) {
      suggestions.push({
        type: 'code',
        priority: 'high',
        description: 'Frame rate is below 30 FPS. Consider optimizing rendering logic, reducing draw calls, or simplifying graphics.',
        estimatedImpact: 40,
        implementationEffort: 'medium',
      });
    } else if (avgFrameRate < 45) {
      suggestions.push({
        type: 'code',
        priority: 'medium',
        description: 'Frame rate could be improved. Consider optimizing game loop or reducing computational complexity.',
        estimatedImpact: 20,
        implementationEffort: 'low',
      });
    }

    // Memory usage analysis
    if (avgMemoryUsage > 50 * 1024 * 1024) { // 50MB
      suggestions.push({
        type: 'resource',
        priority: 'high',
        description: 'High memory usage detected. Consider implementing object pooling or reducing asset sizes.',
        estimatedImpact: 30,
        implementationEffort: 'medium',
      });
    }

    // Input latency analysis
    if (avgInputLatency > 100) { // 100ms
      suggestions.push({
        type: 'code',
        priority: 'medium',
        description: 'Input latency is high. Consider optimizing event handling or reducing processing in input callbacks.',
        estimatedImpact: 25,
        implementationEffort: 'low',
      });
    }

    // Render time analysis
    if (avgRenderTime > 16.67) { // More than 16.67ms (60 FPS threshold)
      suggestions.push({
        type: 'code',
        priority: 'medium',
        description: 'Render time exceeds 60 FPS threshold. Consider optimizing drawing operations or using requestAnimationFrame more efficiently.',
        estimatedImpact: 35,
        implementationEffort: 'medium',
      });
    }

    // Caching suggestions
    if (this.frameRateHistory.length > 10) {
      const frameRateVariance = this.calculateVariance(this.frameRateHistory);
      if (frameRateVariance > 100) {
        suggestions.push({
          type: 'caching',
          priority: 'medium',
          description: 'Frame rate is inconsistent. Consider implementing caching for frequently computed values or pre-calculating static elements.',
          estimatedImpact: 20,
          implementationEffort: 'medium',
        });
      }
    }

    return suggestions;
  }

  private collectCurrentMetrics(gameId: string, sessionId: string): void {
    const currentTime = performance.now();
    const playDuration = currentTime - this.gameStartTime;
    
    const frameRate = this.getCurrentFrameRate();
    const memoryUsage = this.getCurrentMemoryUsage();
    const loadTime = 0; // This would be set during game loading
    const renderTime = this.getAverageRenderTime();
    const inputLatency = this.getAverageInputLatency();
    const errorCount = 0; // This would be tracked separately

    this.performanceCollector.collectGamePerformanceData(
      gameId,
      sessionId,
      frameRate,
      memoryUsage,
      loadTime,
      renderTime,
      inputLatency,
      errorCount,
      playDuration
    );
  }

  private setupFrameRateMonitoring(): void {
    let frameCount = 0;
    let lastTime = performance.now();

    const measureFrameRate = () => {
      if (!this.isMonitoring) return;

      frameCount++;
      const currentTime = performance.now();
      
      // Calculate FPS every second
      if (currentTime - lastTime >= 1000) {
        const fps = (frameCount * 1000) / (currentTime - lastTime);
        this.frameRateHistory.push(fps);
        
        // Keep only last 60 measurements (1 minute of data)
        if (this.frameRateHistory.length > 60) {
          this.frameRateHistory.shift();
        }
        
        frameCount = 0;
        lastTime = currentTime;
      }

      // Record memory usage
      const memoryUsage = this.getCurrentMemoryUsage();
      if (memoryUsage > 0) {
        this.memoryHistory.push(memoryUsage);
        if (this.memoryHistory.length > 60) {
          this.memoryHistory.shift();
        }
      }

      requestAnimationFrame(measureFrameRate);
    };

    requestAnimationFrame(measureFrameRate);
  }

  private calculateVariance(values: number[]): number {
    if (values.length === 0) return 0;
    
    const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
    const squaredDifferences = values.map(value => Math.pow(value - mean, 2));
    return squaredDifferences.reduce((sum, diff) => sum + diff, 0) / values.length;
  }
}