export interface PerformanceMetrics {
  generationTime: number;
  successRate: number;
  errorRate: number;
  averageFrameRate: number;
  memoryUsage: number;
  cacheHitRate: number;
  timestamp: Date;
}

export interface GamePerformanceData {
  gameId: string;
  sessionId: string;
  frameRate: number;
  memoryUsage: number;
  loadTime: number;
  renderTime: number;
  inputLatency: number;
  errorCount: number;
  playDuration: number;
  timestamp: Date;
}

export interface SystemPerformanceData {
  cpuUsage: number;
  memoryUsage: number;
  networkLatency: number;
  activeConnections: number;
  queueLength: number;
  timestamp: Date;
}

export interface PerformanceBenchmark {
  testName: string;
  gameType: string;
  iterations: number;
  averageGenerationTime: number;
  minGenerationTime: number;
  maxGenerationTime: number;
  successRate: number;
  averageFrameRate: number;
  memoryEfficiency: number;
  timestamp: Date;
}

export interface CacheMetrics {
  hitRate: number;
  missRate: number;
  evictionRate: number;
  totalRequests: number;
  cacheSize: number;
  timestamp: Date;
}

export interface AlertThreshold {
  metricName: string;
  threshold: number;
  operator: 'greater_than' | 'less_than' | 'equals';
  severity: 'low' | 'medium' | 'high' | 'critical';
  enabled: boolean;
}

export interface PerformanceAlert {
  id: string;
  metricName: string;
  currentValue: number;
  threshold: number;
  severity: 'low' | 'medium' | 'high' | 'critical';
  message: string;
  timestamp: Date;
  resolved: boolean;
}

export interface OptimizationSuggestion {
  type: 'code' | 'architecture' | 'caching' | 'resource';
  priority: 'low' | 'medium' | 'high';
  description: string;
  estimatedImpact: number;
  implementationEffort: 'low' | 'medium' | 'high';
}