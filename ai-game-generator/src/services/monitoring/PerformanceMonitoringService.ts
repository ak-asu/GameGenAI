import { CloudWatchService } from './CloudWatchService';
import { PerformanceCollector } from './PerformanceCollector';
import { GamePerformanceMonitor } from './GamePerformanceMonitor';
import { CacheService } from './CacheService';
import { PerformanceTester } from './PerformanceTester';
import { PerformanceDashboard } from './PerformanceDashboard';
import type { 
  PerformanceMetrics, 
  PerformanceBenchmark, 
  PerformanceAlert,
  OptimizationSuggestion 
} from '../../types/performance-models';
import type { GameCode } from '../../types/game-models';

export class PerformanceMonitoringService {
  private cloudWatchService: CloudWatchService;
  private performanceCollector: PerformanceCollector;
  private gamePerformanceMonitor: GamePerformanceMonitor;
  private cacheService: CacheService;
  private performanceTester: PerformanceTester;
  private performanceDashboard: PerformanceDashboard;
  private isInitialized: boolean = false;

  constructor(region: string = 'us-east-1') {
    this.cloudWatchService = new CloudWatchService(region);
    this.performanceCollector = new PerformanceCollector(this.cloudWatchService);
    this.gamePerformanceMonitor = new GamePerformanceMonitor(this.performanceCollector);
    this.cacheService = new CacheService();
    this.performanceTester = new PerformanceTester();
    this.performanceDashboard = new PerformanceDashboard(this.cloudWatchService);
  }

  async initialize(): Promise<void> {
    if (this.isInitialized) return;

    try {
      // Preload common templates for caching
      this.cacheService.preloadCommonTemplates();
      
      // Set up anomaly detection for key metrics
      await this.setupAnomalyDetection();
      
      // Start system performance monitoring
      this.startSystemMonitoring();
      
      this.isInitialized = true;
      console.log('Performance monitoring service initialized successfully');
    } catch (error) {
      console.error('Failed to initialize performance monitoring service:', error);
      throw error;
    }
  }

  // Game Generation Performance Tracking
  startGameGeneration(): { startTime: number; trackingId: string } {
    const startTime = performance.now();
    const trackingId = `gen-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    
    return { startTime, trackingId };
  }

  endGameGeneration(
    startTime: number, 
    _trackingId: string, 
    success: boolean, 
    errorCount: number = 0
  ): void {
    const endTime = performance.now();
    this.performanceCollector.collectGenerationMetrics(startTime, endTime, success, errorCount);
  }

  // Game Runtime Performance Monitoring
  startGameMonitoring(gameId: string, sessionId: string): void {
    this.gamePerformanceMonitor.startMonitoring(gameId, sessionId);
  }

  stopGameMonitoring(): OptimizationSuggestion[] {
    this.gamePerformanceMonitor.stopMonitoring();
    return this.gamePerformanceMonitor.analyzePerformance();
  }

  recordInputLatency(startTime: number, endTime: number): void {
    this.gamePerformanceMonitor.recordInputLatency(startTime, endTime);
  }

  recordRenderTime(renderTime: number): void {
    this.gamePerformanceMonitor.recordRenderTime(renderTime);
  }

  // Caching Performance
  getCacheMetrics() {
    return this.cacheService.getCacheMetrics();
  }

  optimizeCache(): void {
    this.cacheService.optimizeCache();
  }

  clearExpiredCache(): void {
    this.cacheService.clearExpiredEntries();
  }

  // Performance Testing
  async runPerformanceTests(gameCode: GameCode): Promise<PerformanceBenchmark[]> {
    return await this.performanceTester.runBenchmarkSuite(gameCode);
  }

  async measureGameLoadTime(gameCode: GameCode): Promise<number> {
    return await this.performanceTester.measureGameLoadTime(gameCode);
  }

  async measureFrameRateStability(gameCode: GameCode, duration?: number) {
    return await this.performanceTester.measureFrameRateStability(gameCode, duration);
  }

  async measureMemoryUsage(gameCode: GameCode, duration?: number) {
    return await this.performanceTester.measureMemoryUsage(gameCode, duration);
  }

  // Dashboard and Reporting
  async getDashboardData() {
    return await this.performanceDashboard.getDashboardData();
  }

  async getPerformanceReport() {
    return await this.performanceDashboard.generatePerformanceReport();
  }

  async getMetricTrends(timeframe?: '1h' | '24h' | '7d') {
    return await this.performanceDashboard.getMetricTrends(timeframe);
  }

  // Alert Management
  async checkAlerts(): Promise<PerformanceAlert[]> {
    const currentMetrics = await this.getCurrentMetrics();
    return await this.performanceDashboard.checkAlerts(currentMetrics);
  }

  resolveAlert(alertId: string): void {
    this.performanceDashboard.resolveAlert(alertId);
  }

  getSystemHealthStatus() {
    return this.performanceDashboard.getSystemHealthStatus();
  }

  // Code Optimization
  async analyzeGamePerformance(gameCode: GameCode): Promise<{
    loadTime: number;
    frameRateStability: any;
    memoryUsage: any;
    optimizationSuggestions: OptimizationSuggestion[];
  }> {
    const [loadTime, frameRateStability, memoryUsage] = await Promise.all([
      this.measureGameLoadTime(gameCode),
      this.measureFrameRateStability(gameCode, 5000),
      this.measureMemoryUsage(gameCode, 5000),
    ]);

    // Generate optimization suggestions based on analysis
    const optimizationSuggestions = this.generateOptimizationSuggestions(
      loadTime,
      frameRateStability,
      memoryUsage
    );

    return {
      loadTime,
      frameRateStability,
      memoryUsage,
      optimizationSuggestions,
    };
  }

  optimizeGameCode(gameCode: GameCode): GameCode {
    // Apply basic code optimizations
    let optimizedJavaScript = gameCode.javascript;

    // Remove console.log statements for production
    optimizedJavaScript = optimizedJavaScript.replace(/console\.log\([^)]*\);?\s*/g, '');

    // Optimize animation frame requests
    optimizedJavaScript = optimizedJavaScript.replace(
      /setInterval\(/g,
      'requestAnimationFrame(function animate() { '
    );

    // Add object pooling for frequently created objects
    optimizedJavaScript = this.addObjectPooling(optimizedJavaScript);

    // Optimize canvas operations
    optimizedJavaScript = this.optimizeCanvasOperations(optimizedJavaScript);

    return {
      ...gameCode,
      javascript: optimizedJavaScript,
      metadata: {
        ...gameCode.metadata,
        optimized: true,
        optimizationTimestamp: new Date(),
      } as any, // Extended metadata for optimization tracking
    };
  }

  // Export and Import
  exportPerformanceData(format: 'json' | 'csv' = 'json'): string {
    return this.performanceDashboard.exportMetrics(format);
  }

  // Cleanup
  async shutdown(): Promise<void> {
    this.performanceCollector.stopCollection();
    this.gamePerformanceMonitor.stopMonitoring();
    this.performanceTester.cleanup();
    
    // Flush any remaining metrics
    await this.performanceCollector.flushMetrics();
    
    console.log('Performance monitoring service shut down');
  }

  // Private helper methods
  private async setupAnomalyDetection(): Promise<void> {
    const keyMetrics = [
      'GenerationTime',
      'SuccessRate',
      'ErrorRate',
      'AverageFrameRate',
      'MemoryUsage',
      'CacheHitRate',
    ];

    for (const metric of keyMetrics) {
      try {
        await this.cloudWatchService.createAnomalyDetector(metric);
      } catch (error) {
        console.warn(`Failed to create anomaly detector for ${metric}:`, error);
      }
    }
  }

  private startSystemMonitoring(): void {
    // Collect system performance data every 30 seconds
    setInterval(() => {
      this.performanceCollector.collectSystemPerformanceData();
    }, 30000);

    // Optimize cache every 5 minutes
    setInterval(() => {
      this.cacheService.optimizeCache();
    }, 5 * 60 * 1000);

    // Clear expired cache entries every 10 minutes
    setInterval(() => {
      this.cacheService.clearExpiredEntries();
    }, 10 * 60 * 1000);
  }

  private async getCurrentMetrics(): Promise<PerformanceMetrics> {
    // This would typically aggregate current metrics from various sources
    return {
      generationTime: this.gamePerformanceMonitor.getAverageRenderTime() || 0,
      successRate: 95, // Would be calculated from recent generation attempts
      errorRate: 5, // Would be calculated from recent generation attempts
      averageFrameRate: this.gamePerformanceMonitor.getAverageFrameRate() || 0,
      memoryUsage: this.gamePerformanceMonitor.getCurrentMemoryUsage() || 0,
      cacheHitRate: this.cacheService.getCacheMetrics().hitRate || 0,
      timestamp: new Date(),
    };
  }

  private generateOptimizationSuggestions(
    loadTime: number,
    frameRateStability: any,
    memoryUsage: any
  ): OptimizationSuggestion[] {
    const suggestions: OptimizationSuggestion[] = [];

    if (loadTime > 1000) {
      suggestions.push({
        type: 'code',
        priority: 'high',
        description: 'Game load time is slow. Consider lazy loading assets or reducing initial bundle size.',
        estimatedImpact: 30,
        implementationEffort: 'medium',
      });
    }

    if (frameRateStability.averageFPS < 45) {
      suggestions.push({
        type: 'code',
        priority: 'high',
        description: 'Frame rate is below optimal. Consider optimizing rendering loop or reducing draw calls.',
        estimatedImpact: 40,
        implementationEffort: 'medium',
      });
    }

    if (memoryUsage.memoryGrowth > 10 * 1024 * 1024) { // 10MB growth
      suggestions.push({
        type: 'resource',
        priority: 'medium',
        description: 'Memory usage is growing. Consider implementing object pooling or garbage collection optimization.',
        estimatedImpact: 25,
        implementationEffort: 'medium',
      });
    }

    return suggestions;
  }

  private addObjectPooling(code: string): string {
    // Add basic object pooling for common game objects
    const poolingCode = `
      // Object pooling for performance optimization
      const ObjectPool = {
        pools: {},
        get: function(type, createFn) {
          if (!this.pools[type]) this.pools[type] = [];
          return this.pools[type].pop() || createFn();
        },
        release: function(type, obj) {
          if (!this.pools[type]) this.pools[type] = [];
          this.pools[type].push(obj);
        }
      };
    `;

    return poolingCode + code;
  }

  private optimizeCanvasOperations(code: string): string {
    // Optimize common canvas operations
    let optimizedCode = code;

    // Batch canvas state changes
    optimizedCode = optimizedCode.replace(
      /(ctx\.fillStyle\s*=\s*[^;]+;\s*ctx\.fillRect\([^)]+\);)/g,
      'ctx.save(); $1 ctx.restore();'
    );

    // Use requestAnimationFrame for animations
    optimizedCode = optimizedCode.replace(
      /setInterval\(([^,]+),\s*(\d+)\)/g,
      'requestAnimationFrame($1)'
    );

    return optimizedCode;
  }
}