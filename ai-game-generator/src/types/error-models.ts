// Error handling and recovery system models

export type ErrorType = 'syntax' | 'runtime' | 'logic' | 'performance' | 'recovery' | 'service-health';
export type ErrorSeverity = 'low' | 'medium' | 'high' | 'critical';
export type RecoveryStrategy = 'retry' | 'fallback' | 'template' | 'rollback' | 'manual';
export type RecoveryStatus = 'pending' | 'in_progress' | 'completed' | 'failed' | 'cancelled';

export interface ErrorMetrics {
  totalErrors: number;
  errorsByType: Record<ErrorType, number>;
  errorsBySeverity: Record<ErrorSeverity, number>;
  errorsByService: Record<string, number>;
  errorRate: number;
  criticalErrors: number;
  recoverySuccessRate: number;
  averageRecoveryTime: number;
  fallbackUsageRate: number;
  userInterventionRate: number;
}

export interface ErrorClassification {
  type: ErrorType;
  severity: ErrorSeverity;
  category: string;
  description: string;
  patterns: string[];
  recoveryStrategies: RecoveryStrategy[];
}

export interface GameError {
  id: string;
  type: ErrorType;
  severity: ErrorSeverity;
  message: string;
  stack?: string;
  line?: number;
  column?: number;
  file?: string;
  timestamp: Date;
  sessionId: string;
  gameId: string;
  context?: Record<string, any>;
  classification?: ErrorClassification;
}

export interface RetryConfig {
  maxAttempts: number;
  baseDelay: number;
  maxDelay: number;
  backoffMultiplier: number;
  jitter: boolean;
}

export interface FallbackStrategy {
  id: string;
  name: string;
  description: string;
  errorTypes: ErrorType[];
  priority: number;
  implementation: string;
  templateCode?: string;
  validationRules: string[];
}

export interface RecoveryAttempt {
  id: string;
  errorId: string;
  strategy: RecoveryStrategy;
  status: RecoveryStatus;
  startTime: Date;
  endTime?: Date;
  attempt: number;
  maxAttempts: number;
  result?: RecoveryResult;
  logs: string[];
}

export interface RecoveryResult {
  success: boolean;
  message: string;
  fixedCode?: string;
  validationResults?: ValidationResult[];
  rollbackPlan?: RollbackPlan;
  performanceImpact?: PerformanceImpact;
}

export interface ValidationResult {
  rule: string;
  passed: boolean;
  message: string;
  severity: ErrorSeverity;
}

export interface RollbackPlan {
  id: string;
  description: string;
  steps: RollbackStep[];
  canRollback: boolean;
  estimatedTime: number;
}

export interface RollbackStep {
  id: string;
  description: string;
  action: string;
  data: Record<string, any>;
  reversible: boolean;
}

export interface PerformanceImpact {
  memoryDelta: number;
  cpuDelta: number;
  renderTimeDelta: number;
  frameDelta: number;
}

export interface ErrorRecoveryPipeline {
  id: string;
  sessionId: string;
  gameId: string;
  errors: GameError[];
  recoveryAttempts: RecoveryAttempt[];
  currentStep: string;
  status: RecoveryStatus;
  startTime: Date;
  endTime?: Date;
  config: ErrorRecoveryConfig;
}

export interface ErrorRecoveryConfig {
  retryConfig: RetryConfig;
  fallbackStrategies: FallbackStrategy[];
  validationEnabled: boolean;
  rollbackEnabled: boolean;
  userNotificationEnabled: boolean;
  autoRecoveryEnabled: boolean;
  maxRecoveryTime: number;
}

export interface UserErrorMessage {
  id: string;
  type: 'info' | 'warning' | 'error' | 'success';
  title: string;
  message: string;
  details?: string;
  actions?: UserErrorAction[];
  dismissible: boolean;
  autoHide: boolean;
  duration?: number;
}

export interface UserErrorAction {
  id: string;
  label: string;
  action: string;
  primary: boolean;
  destructive: boolean;
}

export interface ErrorRecoveryStatus {
  pipelineId: string;
  status: RecoveryStatus;
  progress: number;
  currentStep: string;
  estimatedTimeRemaining: number;
  errorsFixed: number;
  totalErrors: number;
  userMessage?: UserErrorMessage;
}

