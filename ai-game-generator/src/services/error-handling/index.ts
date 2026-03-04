// Error handling and recovery system exports
export { ErrorClassifier } from './ErrorClassifier';
export { RetryManager, RetryExhaustedException } from './RetryManager';
export { FallbackManager } from './FallbackManager';
export { ErrorRecoveryPipeline } from './ErrorRecoveryPipeline';
export { UserErrorNotification } from './UserErrorNotification';
export { ErrorHandlingService } from './ErrorHandlingService';

// Re-export types for convenience
export type {
  ErrorType,
  ErrorSeverity,
  RecoveryStrategy,
  RecoveryStatus,
  ErrorClassification,
  GameError,
  RetryConfig,
  FallbackStrategy,
  RecoveryAttempt,
  RecoveryResult,
  ValidationResult,
  RollbackPlan,
  RollbackStep,
  PerformanceImpact,
  ErrorRecoveryPipeline as ErrorRecoveryPipelineType,
  ErrorRecoveryConfig,
  UserErrorMessage,
  UserErrorAction,
  ErrorRecoveryStatus,
  ErrorMetrics
} from '../../types/error-models';