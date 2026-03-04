// Core data models for the AI Game Generator
export * from './game-models';
export * from './session-models';
export * from './agent-models';
export { 
  type ErrorType, 
  type ErrorSeverity, 
  type RecoveryStrategy, 
  type RecoveryStatus,
  type ErrorClassification,
  type RetryConfig,
  type FallbackStrategy,
  type RecoveryAttempt,
  type RecoveryResult,
  type ValidationResult,
  type RollbackPlan,
  type RollbackStep,
  type PerformanceImpact,
  type ErrorRecoveryPipeline,
  type ErrorRecoveryConfig,
  type UserErrorMessage,
  type UserErrorAction,
  type ErrorRecoveryStatus,
  type ErrorMetrics,
  type GameError as ErrorModelGameError
} from './error-models';
export { 
  type GamePerformanceData,
  type SystemPerformanceData,
  type PerformanceBenchmark,
  type CacheMetrics,
  type AlertThreshold,
  type PerformanceAlert,
  type OptimizationSuggestion
} from './performance-models';
export { type PerformanceMetrics as DetailedPerformanceMetrics } from './performance-models';
export * from './storage-models';

// Quality Assurance and Testing Types
export interface QualityMetrics {
  codeQuality: {
    syntaxErrorRate: number;
    codeComplexity: number;
    performanceScore: number;
  };
  gameplayQuality: {
    playabilityScore: number;
    controlResponsiveness: number;
    objectiveClarity: number;
  };
  userExperience: {
    generationTime: number;
    errorFrequency: number;
    sessionSatisfaction: number;
  };
  systemReliability: {
    uptime: number;
    errorRate: number;
    recoveryTime: number;
  };
  performanceMetrics: {
    averageFrameRate: number;
    averageMemoryUsage: number;
    averageLoadTime: number;
  };
  timestamp: Date;
}

export interface GameplayQualityScore {
  overall: number;
  breakdown: {
    playability: number;
    performance: {
      overall: number;
      frameRateStability: number;
      memoryEfficiency: number;
      loadTimeOptimization: number;
      renderingQuality: number;
      inputLatency: number;
    };
    controls: {
      overall: number;
      responsiveness: number;
      intuitiveness: number;
      consistency: number;
      accessibility: number;
      feedback: number;
    };
    mechanics: {
      overall: number;
      implementation: number;
      balance: number;
      innovation: number;
      coherence: number;
      engagement: number;
    };
    visual: {
      overall: number;
      clarity: number;
      consistency: number;
      aesthetics: number;
      performance: number;
      accessibility: number;
    };
    audio: number;
    accessibility: number;
  };
  metrics: {
    calculationTime: number;
    timestamp: Date;
    version: string;
  };
  recommendations: string[];
}

export interface StressTestResult {
  testId: string;
  startTime: Date;
  endTime: Date;
  duration: number;
  configuration: any;
  performance: {
    totalRequests: number;
    successfulRequests: number;
    failedRequests: number;
    errorRate: number;
    throughput: number;
    responseTime: {
      average: number;
      min: number;
      max: number;
      p95: number;
      p99: number;
    };
  };
  resourceUsage: any;
  errors: Record<string, number>;
  recommendations: string[];
  passed: boolean;
}

export interface UserAcceptanceTestResult {
  gameId: string;
  gameTitle: string;
  testStartTime: Date;
  testEndTime: Date;
  testDuration: number;
  overallScore: number;
  metrics: {
    satisfaction: number;
    completionRate: number;
    usabilityScore: number;
    accessibilityScore: number;
    averageSessionDuration: number;
    errorRate: number;
    learnabilityScore: number;
  };
  userResults: any[];
  recommendations: string[];
  passed: boolean;
}

export interface RegressionTestResult {
  testId: string;
  testName: string;
  category: 'functionality' | 'performance' | 'compatibility' | 'data_integrity';
  priority: 'critical' | 'high' | 'medium' | 'low';
  passed: boolean;
  regressionDetected: boolean;
  baselineValue: any;
  currentValue: any;
  percentageChange: number | null;
  threshold: number | undefined;
  details: {
    error?: string;
    executionTime?: number;
    timestamp?: Date;
    [key: string]: any;
  };
  recommendations: string[];
}

export interface CIPipelineResult {
  pipelineId: string;
  projectName: string;
  version: string;
  environment: string;
  startTime: Date;
  endTime: Date;
  duration: number;
  success: boolean;
  stageResults: any[];
  qualityGateResults: any[];
  deploymentGateResults: any[];
  overallMetrics: any;
  artifacts: any[];
  recommendations: string[];
  deploymentApproved: boolean;
}

export interface UserBehaviorPattern {
  id: string;
  name: string;
  description: string;
  actions: string[];
  frequency: number;
  conditions: string[];
}

export interface SystemVersion {
  version: string;
  releaseDate: Date;
  features: string[];
  bugFixes: string[];
  breakingChanges: string[];
}

export interface CompatibilityTestResult {
  component: string;
  version: string;
  compatible: boolean;
  issues: string[];
  recommendations: string[];
}

export interface DataMigrationResult {
  migrationId: string;
  fromVersion: string;
  toVersion: string;
  success: boolean;
  recordsMigrated: number;
  errors: string[];
  duration: number;
}

export interface SystemResourceUsage {
  timestamp: Date;
  cpu: {
    usage: number;
    cores: number;
  };
  memory: {
    used: number;
    total: number;
    usage: number;
  };
  network: {
    bytesIn: number;
    bytesOut: number;
  };
  storage: {
    used: number;
    total: number;
    usage: number;
  };
}