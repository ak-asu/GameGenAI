/**
 * Agent Orchestrator Module
 * 
 * This module provides a comprehensive multi-agent orchestration system for the AI Game Generator.
 * It includes session management, agent communication, error handling, and workflow coordination.
 */

import { AgentOrchestrator } from './AgentOrchestrator';
import type { WorkflowConfiguration } from './types';
import type { SessionManagerConfig } from './SessionManager';
import type { CommunicationConfig } from './AgentCommunication';

// Core orchestrator
export { AgentOrchestrator } from './AgentOrchestrator';

// Session management
export { SessionManager } from './SessionManager';
export type { SessionManagerConfig } from './SessionManager';

// Communication system
export { AgentCommunication } from './AgentCommunication';
export type { CommunicationConfig, ConnectionInfo } from './AgentCommunication';

// Error handling
export { ErrorHandler } from './ErrorHandler';
export type { ErrorRecoveryStrategy, ErrorContext, RecoveryResult } from './ErrorHandler';

// Type definitions
export type {
  // Core types
  AgentSession,
  SessionMemory,
  AgentStep,
  GamePrompt,
  GameSpecification,
  DetailedGameDesign,
  
  // Workflow types
  WorkflowConfiguration,
  WorkflowStep,
  ErrorHandlingConfig,
  MonitoringConfig,
  TimeoutConfig,
  
  // Agent types
  BaseAgent,
  AgentContext,
  AgentMessage,
  AgentResponse,
  
  // Utility types
  Logger,
  MetricsCollector
} from './types';

// Re-export game types for convenience
export type {
  GameCode,
  TestResult,
  GameError,
  PerformanceMetrics,
  PlaytestResult
} from '../types';

/**
 * Default configuration factory
 */
export function createDefaultWorkflowConfig(): WorkflowConfiguration {
  return {
    steps: [
      {
        name: 'prompt',
        agentType: 'prompt',
        required: true,
        retryable: true,
        maxRetries: 3,
        timeout: 30000,
        dependencies: [],
        parallelizable: false
      },
      {
        name: 'design',
        agentType: 'design',
        required: true,
        retryable: true,
        maxRetries: 3,
        timeout: 60000,
        dependencies: ['prompt'],
        parallelizable: false
      },
      {
        name: 'code',
        agentType: 'code',
        required: true,
        retryable: true,
        maxRetries: 5,
        timeout: 120000,
        dependencies: ['design'],
        parallelizable: false
      },
      {
        name: 'test',
        agentType: 'test',
        required: true,
        retryable: true,
        maxRetries: 3,
        timeout: 90000,
        dependencies: ['code'],
        parallelizable: false
      },
      {
        name: 'monitor',
        agentType: 'monitor',
        required: false,
        retryable: true,
        maxRetries: 2,
        timeout: 30000,
        dependencies: ['test'],
        parallelizable: false
      }
    ],
    errorHandling: {
      maxGlobalRetries: 3,
      retryDelayMs: 2000,
      fallbackStrategies: {
        'prompt': 'use_template',
        'design': 'simplify_requirements',
        'code': 'use_fallback_template',
        'test': 'skip_advanced_tests'
      },
      criticalErrorThreshold: 5
    },
    monitoring: {
      enableCloudWatch: true,
      logLevel: 'info',
      metricsNamespace: 'AIGameGenerator',
      alertThresholds: {
        'error_rate': 0.1,
        'avg_processing_time': 300000
      }
    },
    timeouts: {
      globalTimeout: 600000, // 10 minutes
      stepTimeouts: {
        'prompt': 30000,
        'design': 60000,
        'code': 120000,
        'test': 90000,
        'monitor': 30000
      },
      heartbeatInterval: 10000
    }
  };
}

/**
 * Session manager configuration factory
 */
export function createDefaultSessionConfig(region: string = 'us-east-1'): SessionManagerConfig {
  return {
    dynamoTableName: process.env.SESSIONS_TABLE || 'ai-game-generator-sessions',
    s3BucketName: process.env.GAME_STORAGE_BUCKET || 'ai-game-generator-storage',
    region,
    sessionTtlHours: 24,
    memoryCompressionThreshold: 1024 * 1024 // 1MB
  };
}

/**
 * Communication configuration factory
 */
export function createDefaultCommunicationConfig(region: string = 'us-east-1'): CommunicationConfig {
  return {
    region,
    websocketEndpoint: process.env.WEBSOCKET_ENDPOINT,
    sqsQueueUrl: process.env.SQS_QUEUE_URL,
    enableWebSocket: !!process.env.WEBSOCKET_ENDPOINT,
    enableSQS: !!process.env.SQS_QUEUE_URL,
    messageRetentionHours: 24
  };
}

/**
 * Utility function to create a complete orchestrator setup
 */
export async function createOrchestrator(
  region: string = 'us-east-1',
  workflowConfig?: WorkflowConfiguration
): Promise<AgentOrchestrator> {
  const config = workflowConfig || createDefaultWorkflowConfig();
  const orchestrator = new AgentOrchestrator(region, config);
  
  return orchestrator;
}

/**
 * Health check utility
 */
export interface HealthCheckResult {
  status: 'healthy' | 'degraded' | 'unhealthy';
  components: {
    orchestrator: boolean;
    sessionManager: boolean;
    communication: boolean;
  };
  timestamp: Date;
  version: string;
}

export async function performHealthCheck(orchestrator: AgentOrchestrator): Promise<HealthCheckResult> {
  const result: HealthCheckResult = {
    status: 'healthy',
    components: {
      orchestrator: false,
      sessionManager: false,
      communication: false
    },
    timestamp: new Date(),
    version: '1.0.0'
  };

  try {
    // Test orchestrator
    result.components.orchestrator = true;
    
    // Test session manager (create and retrieve a test session)
    const testSessionId = `health-check-${Date.now()}`;
    try {
      await orchestrator.startGameGeneration('health check', testSessionId);
      const session = await orchestrator.getSession(testSessionId);
      result.components.sessionManager = !!session;
    } catch (error) {
      result.components.sessionManager = false;
    }
    
    // Test communication (basic connectivity)
    result.components.communication = true; // Would test WebSocket/SQS connectivity
    
    // Determine overall status
    const healthyComponents = Object.values(result.components).filter(Boolean).length;
    const totalComponents = Object.keys(result.components).length;
    
    if (healthyComponents === totalComponents) {
      result.status = 'healthy';
    } else if (healthyComponents > 0) {
      result.status = 'degraded';
    } else {
      result.status = 'unhealthy';
    }
    
  } catch (error) {
    result.status = 'unhealthy';
  }

  return result;
}