import type { PerformanceMetrics, PerformanceBenchmark, PerformanceAlert, AlertThreshold, CacheMetrics } from '../../types/performance-models';
import { CloudWatchService } from './CloudWatchService';

interface DashboardData {
  currentMetrics: PerformanceMetrics;
  historicalMetrics: PerformanceMetrics[];
  benchmarks: PerformanceBenchmark[];
  activeAlerts: PerformanceAlert[];
  cacheMetrics: CacheMetrics;
  systemHealth: 'healthy' | 'warning' | 'critical';
}

interface MetricTrend {
  metricName: string;
  trend: 'improving' | 'stable' | 'degrading';
  changePercentage: number;
  timeframe: string;
}

export class PerformanceDashboard {
  private cloudWatchService: CloudWatchService;
  private alertThresholds: AlertThreshold[] = [];
  private activeAlerts: PerformanceAlert[] = [];
  private historicalData: PerformanceMetrics[] = [];

  constructor(cloudWatchService: CloudWatchService) {
    this.cloudWatchService = cloudWatchService;
    this.initializeDefaultThresholds();
  }

  async getDashboardData(): Promise<DashboardData> {
    const currentMetrics = await this.getCurrentMetrics();
    const benchmarks = await this.getRecentBenchmarks();
    const cacheMetrics = await this.getCacheMetrics();
    const systemHealth = this.calculateSystemHealth(currentMetrics);

    return {
      currentMetrics,
      historicalMetrics: this.historicalData.slice(-24), // Last 24 data points
      benchmarks,
      activeAlerts: this.activeAlerts,
      cacheMetrics,
      systemHealth,
    };
  }

  async getMetricTrends(timeframe: '1h' | '24h' | '7d' = '24h'): Promise<MetricTrend[]> {
    const endTime = new Date();
    const startTime = new Date();
    
    switch (timeframe) {
      case '1h':
        startTime.setHours(startTime.getHours() - 1);
        break;
      case '24h':
        startTime.setDate(startTime.getDate() - 1);
        break;
      case '7d':
        startTime.setDate(startTime.getDate() - 7);
        break;
    }

    const trends: MetricTrend[] = [];
    const metricNames = ['GenerationTime', 'SuccessRate', 'ErrorRate', 'AverageFrameRate', 'MemoryUsage', 'CacheHitRate'];

    for (const metricName of metricNames) {
      try {
        const datapoints = await this.cloudWatchService.getMetricStatistics(
          metricName,
          startTime,
          endTime,
          300 // 5-minute periods
        );

        if (datapoints && datapoints.length >= 2) {
          const trend = this.calculateTrend(datapoints);
          trends.push({
            metricName,
            trend: trend.direction,
            changePercentage: trend.changePercentage,
            timeframe,
          });
        }
      } catch (error) {
        console.error(`Error getting trend for ${metricName}:`, error);
      }
    }

    return trends;
  }

  async generatePerformanceReport(): Promise<{
    summary: string;
    recommendations: string[];
    criticalIssues: string[];
    performanceScore: number;
  }> {
    const dashboardData = await this.getDashboardData();
    const trends = await this.getMetricTrends('24h');
    
    const performanceScore = this.calculatePerformanceScore(dashboardData.currentMetrics);
    const recommendations = this.generateRecommendations(dashboardData, trends);
    const criticalIssues = this.identifyCriticalIssues(dashboardData);
    const summary = this.generateSummary(dashboardData, performanceScore);

    return {
      summary,
      recommendations,
      criticalIssues,
      performanceScore,
    };
  }

  updateAlertThresholds(thresholds: AlertThreshold[]): void {
    this.alertThresholds = thresholds;
  }

  async checkAlerts(metrics: PerformanceMetrics): Promise<PerformanceAlert[]> {
    const newAlerts = await this.cloudWatchService.checkAlertThresholds(metrics, this.alertThresholds);
    
    // Add new alerts and update existing ones
    for (const alert of newAlerts) {
      const existingAlert = this.activeAlerts.find(a => 
        a.metricName === alert.metricName && !a.resolved
      );
      
      if (!existingAlert) {
        this.activeAlerts.push(alert);
      }
    }

    // Check if any alerts should be resolved
    this.resolveAlerts(metrics);

    return this.activeAlerts.filter(alert => !alert.resolved);
  }

  resolveAlert(alertId: string): void {
    const alert = this.activeAlerts.find(a => a.id === alertId);
    if (alert) {
      alert.resolved = true;
    }
  }

  getSystemHealthStatus(): 'healthy' | 'warning' | 'critical' {
    const criticalAlerts = this.activeAlerts.filter(
      alert => !alert.resolved && alert.severity === 'critical'
    );
    const highAlerts = this.activeAlerts.filter(
      alert => !alert.resolved && alert.severity === 'high'
    );

    if (criticalAlerts.length > 0) return 'critical';
    if (highAlerts.length > 0) return 'warning';
    return 'healthy';
  }

  exportMetrics(format: 'json' | 'csv' = 'json'): string {
    const data = {
      timestamp: new Date().toISOString(),
      historicalMetrics: this.historicalData,
      activeAlerts: this.activeAlerts,
      alertThresholds: this.alertThresholds,
    };

    if (format === 'csv') {
      return this.convertToCSV(data);
    }

    return JSON.stringify(data, null, 2);
  }

  private async getCurrentMetrics(): Promise<PerformanceMetrics> {
    // This would typically fetch from a real-time metrics store
    // For now, return a mock current metrics object
    return {
      generationTime: 2500,
      successRate: 95.5,
      errorRate: 4.5,
      averageFrameRate: 58.2,
      memoryUsage: 45 * 1024 * 1024, // 45MB
      cacheHitRate: 78.3,
      timestamp: new Date(),
    };
  }

  private async getRecentBenchmarks(): Promise<PerformanceBenchmark[]> {
    // This would fetch from a benchmarks store
    // For now, return mock data
    return [
      {
        testName: 'Basic Rendering',
        gameType: 'platformer',
        iterations: 10,
        averageGenerationTime: 2300,
        minGenerationTime: 1800,
        maxGenerationTime: 3200,
        successRate: 100,
        averageFrameRate: 60,
        memoryEfficiency: 85,
        timestamp: new Date(),
      },
    ];
  }

  private async getCacheMetrics(): Promise<CacheMetrics> {
    // This would fetch from the cache service
    return {
      hitRate: 78.3,
      missRate: 21.7,
      evictionRate: 2.1,
      totalRequests: 1250,
      cacheSize: 45,
      timestamp: new Date(),
    };
  }

  private calculateSystemHealth(metrics: PerformanceMetrics): 'healthy' | 'warning' | 'critical' {
    const criticalThresholds = {
      generationTime: 5000, // 5 seconds
      successRate: 80,
      errorRate: 20,
      averageFrameRate: 20,
    };

    const warningThresholds = {
      generationTime: 3000, // 3 seconds
      successRate: 90,
      errorRate: 10,
      averageFrameRate: 30,
    };

    // Check critical thresholds
    if (
      metrics.generationTime > criticalThresholds.generationTime ||
      metrics.successRate < criticalThresholds.successRate ||
      metrics.errorRate > criticalThresholds.errorRate ||
      metrics.averageFrameRate < criticalThresholds.averageFrameRate
    ) {
      return 'critical';
    }

    // Check warning thresholds
    if (
      metrics.generationTime > warningThresholds.generationTime ||
      metrics.successRate < warningThresholds.successRate ||
      metrics.errorRate > warningThresholds.errorRate ||
      metrics.averageFrameRate < warningThresholds.averageFrameRate
    ) {
      return 'warning';
    }

    return 'healthy';
  }

  private calculateTrend(datapoints: any[]): { direction: 'improving' | 'stable' | 'degrading'; changePercentage: number } {
    if (datapoints.length < 2) {
      return { direction: 'stable', changePercentage: 0 };
    }

    const sortedPoints = datapoints.sort((a, b) => new Date(a.Timestamp).getTime() - new Date(b.Timestamp).getTime());
    const firstValue = sortedPoints[0].Average;
    const lastValue = sortedPoints[sortedPoints.length - 1].Average;
    
    const changePercentage = ((lastValue - firstValue) / firstValue) * 100;
    
    let direction: 'improving' | 'stable' | 'degrading';
    if (Math.abs(changePercentage) < 5) {
      direction = 'stable';
    } else if (changePercentage > 0) {
      direction = 'improving'; // Assuming higher values are better (like success rate)
    } else {
      direction = 'degrading';
    }

    return { direction, changePercentage: Math.abs(changePercentage) };
  }

  private calculatePerformanceScore(metrics: PerformanceMetrics): number {
    // Weighted performance score (0-100)
    const weights = {
      generationTime: 0.25,
      successRate: 0.30,
      errorRate: 0.15,
      frameRate: 0.20,
      cacheHitRate: 0.10,
    };

    // Normalize metrics to 0-100 scale
    const normalizedGenerationTime = Math.max(0, 100 - (metrics.generationTime / 5000) * 100);
    const normalizedSuccessRate = metrics.successRate;
    const normalizedErrorRate = Math.max(0, 100 - metrics.errorRate);
    const normalizedFrameRate = Math.min(100, (metrics.averageFrameRate / 60) * 100);
    const normalizedCacheHitRate = metrics.cacheHitRate;

    const score = 
      normalizedGenerationTime * weights.generationTime +
      normalizedSuccessRate * weights.successRate +
      normalizedErrorRate * weights.errorRate +
      normalizedFrameRate * weights.frameRate +
      normalizedCacheHitRate * weights.cacheHitRate;

    return Math.round(score);
  }

  private generateRecommendations(data: DashboardData, trends: MetricTrend[]): string[] {
    const recommendations: string[] = [];

    // Generation time recommendations
    if (data.currentMetrics.generationTime > 3000) {
      recommendations.push('Consider optimizing agent processing time or implementing parallel processing');
    }

    // Cache recommendations
    if (data.cacheMetrics.hitRate < 70) {
      recommendations.push('Improve caching strategy - current hit rate is below optimal threshold');
    }

    // Frame rate recommendations
    if (data.currentMetrics.averageFrameRate < 45) {
      recommendations.push('Optimize game rendering performance - frame rate is below target');
    }

    // Trend-based recommendations
    const degradingTrends = trends.filter(t => t.trend === 'degrading');
    if (degradingTrends.length > 0) {
      recommendations.push(`Monitor degrading metrics: ${degradingTrends.map(t => t.metricName).join(', ')}`);
    }

    return recommendations;
  }

  private identifyCriticalIssues(data: DashboardData): string[] {
    const issues: string[] = [];

    const criticalAlerts = data.activeAlerts.filter(alert => alert.severity === 'critical');
    issues.push(...criticalAlerts.map(alert => alert.message));

    if (data.currentMetrics.successRate < 80) {
      issues.push('Success rate is critically low - immediate attention required');
    }

    if (data.currentMetrics.errorRate > 20) {
      issues.push('Error rate is critically high - system stability at risk');
    }

    return issues;
  }

  private generateSummary(data: DashboardData, performanceScore: number): string {
    const health = data.systemHealth;
    const activeAlertCount = data.activeAlerts.filter(a => !a.resolved).length;
    
    return `System Health: ${health.toUpperCase()} | Performance Score: ${performanceScore}/100 | Active Alerts: ${activeAlertCount} | Success Rate: ${data.currentMetrics.successRate.toFixed(1)}% | Avg Generation Time: ${data.currentMetrics.generationTime.toFixed(0)}ms`;
  }

  private resolveAlerts(currentMetrics: PerformanceMetrics): void {
    for (const alert of this.activeAlerts) {
      if (alert.resolved) continue;

      const threshold = this.alertThresholds.find(t => t.metricName === alert.metricName);
      if (!threshold) continue;

      let currentValue: number;
      switch (alert.metricName) {
        case 'GenerationTime':
          currentValue = currentMetrics.generationTime;
          break;
        case 'SuccessRate':
          currentValue = currentMetrics.successRate;
          break;
        case 'ErrorRate':
          currentValue = currentMetrics.errorRate;
          break;
        case 'AverageFrameRate':
          currentValue = currentMetrics.averageFrameRate;
          break;
        case 'MemoryUsage':
          currentValue = currentMetrics.memoryUsage;
          break;
        case 'CacheHitRate':
          currentValue = currentMetrics.cacheHitRate;
          break;
        default:
          continue;
      }

      // Check if the condition that triggered the alert is no longer true
      const isStillTriggered = this.evaluateThreshold(currentValue, threshold.threshold, threshold.operator);
      if (!isStillTriggered) {
        alert.resolved = true;
      }
    }
  }

  private evaluateThreshold(currentValue: number, threshold: number, operator: string): boolean {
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

  private convertToCSV(data: any): string {
    // Simple CSV conversion for metrics data
    const headers = ['timestamp', 'generationTime', 'successRate', 'errorRate', 'averageFrameRate', 'memoryUsage', 'cacheHitRate'];
    const csvRows = [headers.join(',')];

    for (const metric of data.historicalMetrics) {
      const row = [
        metric.timestamp,
        metric.generationTime,
        metric.successRate,
        metric.errorRate,
        metric.averageFrameRate,
        metric.memoryUsage,
        metric.cacheHitRate,
      ];
      csvRows.push(row.join(','));
    }

    return csvRows.join('\n');
  }

  private initializeDefaultThresholds(): void {
    this.alertThresholds = [
      {
        metricName: 'GenerationTime',
        threshold: 5000,
        operator: 'greater_than',
        severity: 'critical',
        enabled: true,
      },
      {
        metricName: 'SuccessRate',
        threshold: 80,
        operator: 'less_than',
        severity: 'critical',
        enabled: true,
      },
      {
        metricName: 'ErrorRate',
        threshold: 20,
        operator: 'greater_than',
        severity: 'high',
        enabled: true,
      },
      {
        metricName: 'AverageFrameRate',
        threshold: 30,
        operator: 'less_than',
        severity: 'medium',
        enabled: true,
      },
      {
        metricName: 'CacheHitRate',
        threshold: 60,
        operator: 'less_than',
        severity: 'medium',
        enabled: true,
      },
    ];
  }
}