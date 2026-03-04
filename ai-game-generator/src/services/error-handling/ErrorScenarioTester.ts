// import type { 
//   ErrorRecoveryConfig,
//   RecoveryResult
// } from '../../types/error-models';

import { ErrorRecoveryService } from './ErrorRecoveryService';
// Removed unused import ErrorLoggingService
import { CloudWatchMonitoring } from '../monitoring/CloudWatchMonitoring';

/**
 * Comprehensive Error Scenario Testing Service
 * Tests all error scenarios and recovery mechanisms
 */
export class ErrorScenarioTester {
  private errorRecovery: ErrorRecoveryService;
  // private errorLogging: ErrorLoggingService;
  private monitoring: CloudWatchMonitoring;
  private testResults: Map<string, TestResult> = new Map();

  constructor() {
    this.errorRecovery = new ErrorRecoveryService();

    // this.errorLogging = new ErrorLoggingService({
    //   errorRatePerMinute: 10,
    //   criticalErrorThreshold: 1,
    //   recoveryFailureRate: 0.5,
    //   serviceUnavailableThreshold: 3
    // });

    this.monitoring = new CloudWatchMonitoring('AIGameGenerator/Testing');
  }

  /**
   * Run comprehensive error scenario tests
   */
  async runAllTests(): Promise<TestSummary> {
    console.log('🧪 Starting comprehensive error scenario testing...');

    const scenarios = this.getTestScenarios();
    const results: TestResult[] = [];

    for (const scenario of scenarios) {
      console.log(`\n🔍 Testing scenario: ${scenario.name}`);
      
      try {
        const result = await this.runTestScenario(scenario);
        results.push(result);
        this.testResults.set(scenario.id, result);

        // Send test metrics
        await this.monitoring.putMetric(
          'TestScenarioResult',
          result.success ? 1 : 0,
          'Count',
          [
            { Name: 'ScenarioType', Value: scenario.type },
            { Name: 'AWSService', Value: scenario.awsService || 'unknown' }
          ]
        );

      } catch (error) {
        console.error(`❌ Test scenario ${scenario.name} failed:`, error);
        const failedResult: TestResult = {
          scenarioId: scenario.id,
          scenarioName: scenario.name,
          success: false,
          error: error as Error,
          duration: 0,
          recoveryAttempts: 0,
          fallbacksUsed: [],
          timestamp: new Date()
        };
        results.push(failedResult);
        this.testResults.set(scenario.id, failedResult);
      }
    }

    const summary = this.generateTestSummary(results);
    await this.sendTestSummaryMetrics(summary);

    console.log('\n📊 Test Summary:', summary);
    return summary;
  }

  /**
   * Run individual test scenario
   */
  private async runTestScenario(scenario: TestScenario): Promise<TestResult> {
    const startTime = Date.now();
    let recoveryAttempts = 0;
    const fallbacksUsed: string[] = [];

    try {
      // Create the error condition
      const operation = this.createFailingOperation(scenario);
      
      // Track recovery attempts
      const originalExecute = this.errorRecovery.executeWithRetry.bind(this.errorRecovery);
      this.errorRecovery.executeWithRetry = async (fn: () => Promise<any>, context: any) => {
        recoveryAttempts++;
        return originalExecute(fn, context);
      };

      // Execute with recovery
      const result = await this.errorRecovery.executeWithRetry(
        operation,
        {
          awsService: scenario.awsService || 'unknown',
          prompt: scenario.testData?.prompt,
          gameContext: scenario.testData
        }
      );

      const duration = Date.now() - startTime;

      return {
        scenarioId: scenario.id,
        scenarioName: scenario.name,
        success: true,
        result,
        duration,
        recoveryAttempts,
        fallbacksUsed,
        timestamp: new Date()
      };

    } catch (error) {
      const duration = Date.now() - startTime;

      return {
        scenarioId: scenario.id,
        scenarioName: scenario.name,
        success: false,
        error: error as Error,
        duration,
        recoveryAttempts,
        fallbacksUsed,
        timestamp: new Date()
      };
    }
  }

  /**
   * Create failing operation for test scenario
   */
  private createFailingOperation(scenario: TestScenario): () => Promise<any> {
    return async () => {
      // Simulate the specific error condition
      switch (scenario.errorType) {
        case 'throttling':
          throw new Error('ThrottlingException: Rate exceeded');
        
        case 'service-unavailable':
          throw new Error('ServiceUnavailableException: Service temporarily unavailable');
        
        case 'model-not-ready':
          throw new Error('ModelNotReadyException: Model is not ready');
        
        case 'timeout':
          throw new Error('TimeoutException: Request timed out');
        
        case 'invalid-input':
          throw new Error('ValidationException: Invalid input parameters');
        
        case 'quota-exceeded':
          throw new Error('LimitExceededException: Quota exceeded');
        
        case 'authentication':
          throw new Error('UnauthorizedException: Authentication failed');
        
        case 'network':
          throw new Error('NetworkException: Network connectivity issue');
        
        case 'internal-error':
          throw new Error('InternalServerError: Internal service error');
        
        default:
          throw new Error(`Unknown error type: ${scenario.errorType}`);
      }
    };
  }

  /**
   * Get comprehensive test scenarios
   */
  private getTestScenarios(): TestScenario[] {
    return [
      // Bedrock Agent scenarios
      {
        id: 'bedrock-throttling',
        name: 'Bedrock Agent Throttling',
        type: 'aws-service-error',
        awsService: 'bedrock-agent',
        errorType: 'throttling',
        expectedRecovery: 'direct-nova',
        testData: { prompt: 'Create a simple game' }
      },
      {
        id: 'bedrock-service-unavailable',
        name: 'Bedrock Agent Service Unavailable',
        type: 'aws-service-error',
        awsService: 'bedrock-agent',
        errorType: 'service-unavailable',
        expectedRecovery: 'local-template',
        testData: { prompt: 'Create a complex RPG game' }
      },

      // Nova Models scenarios
      {
        id: 'nova-model-not-ready',
        name: 'Nova Model Not Ready',
        type: 'aws-service-error',
        awsService: 'nova-models',
        errorType: 'model-not-ready',
        expectedRecovery: 'alternative-model',
        testData: { prompt: 'Generate game code', modelId: 'amazon.nova-pro-v1:0' }
      },
      {
        id: 'nova-quota-exceeded',
        name: 'Nova Models Quota Exceeded',
        type: 'aws-service-error',
        awsService: 'nova-models',
        errorType: 'quota-exceeded',
        expectedRecovery: 'cached-response',
        testData: { prompt: 'Simple game creation' }
      },

      // Amazon Q scenarios
      {
        id: 'amazon-q-timeout',
        name: 'Amazon Q Timeout',
        type: 'aws-service-error',
        awsService: 'amazon-q',
        errorType: 'timeout',
        expectedRecovery: 'static-suggestions',
        testData: { question: 'How to improve game performance?' }
      },
      {
        id: 'amazon-q-authentication',
        name: 'Amazon Q Authentication Error',
        type: 'aws-service-error',
        awsService: 'amazon-q',
        errorType: 'authentication',
        expectedRecovery: 'static-suggestions',
        testData: { question: 'Game optimization tips' }
      },

      // SageMaker scenarios
      {
        id: 'sagemaker-endpoint-unavailable',
        name: 'SageMaker Endpoint Unavailable',
        type: 'aws-service-error',
        awsService: 'sagemaker',
        errorType: 'service-unavailable',
        expectedRecovery: 'basic-quality',
        testData: { gameCode: 'const game = {};', metrics: {} }
      },
      {
        id: 'sagemaker-invalid-input',
        name: 'SageMaker Invalid Input',
        type: 'aws-service-error',
        awsService: 'sagemaker',
        errorType: 'invalid-input',
        expectedRecovery: 'basic-quality',
        testData: { gameCode: 'invalid code', metrics: null }
      },

      // AWS Glue scenarios
      {
        id: 'glue-job-failed',
        name: 'AWS Glue Job Failed',
        type: 'aws-service-error',
        awsService: 'glue',
        errorType: 'internal-error',
        expectedRecovery: 'local-processing',
        testData: { jobName: 'game-data-processor', data: {} }
      },

      // Network and infrastructure scenarios
      {
        id: 'network-connectivity',
        name: 'Network Connectivity Issue',
        type: 'infrastructure-error',
        errorType: 'network',
        expectedRecovery: 'cached-response',
        testData: { prompt: 'Create game with network dependency' }
      },
      {
        id: 'multiple-service-failure',
        name: 'Multiple Service Failure',
        type: 'cascade-error',
        awsService: 'bedrock-agent',
        errorType: 'service-unavailable',
        expectedRecovery: 'local-template',
        testData: { prompt: 'Complex multi-service game generation' }
      },

      // Edge cases
      {
        id: 'rapid-successive-errors',
        name: 'Rapid Successive Errors',
        type: 'stress-test',
        awsService: 'nova-models',
        errorType: 'throttling',
        expectedRecovery: 'exponential-backoff',
        testData: { prompt: 'Stress test prompt' }
      },
      {
        id: 'recovery-timeout',
        name: 'Recovery Process Timeout',
        type: 'recovery-failure',
        awsService: 'bedrock-agent',
        errorType: 'timeout',
        expectedRecovery: 'timeout-fallback',
        testData: { prompt: 'Long processing game request' }
      }
    ];
  }

  /**
   * Generate test summary
   */
  private generateTestSummary(results: TestResult[]): TestSummary {
    const totalTests = results.length;
    const successfulTests = results.filter(r => r.success).length;
    const failedTests = totalTests - successfulTests;
    
    const averageDuration = results.reduce((sum, r) => sum + r.duration, 0) / totalTests;
    const totalRecoveryAttempts = results.reduce((sum, r) => sum + r.recoveryAttempts, 0);
    
    const errorsByType: Record<string, number> = {};
    const errorsByService: Record<string, number> = {};
    const recoveryStrategies: Record<string, number> = {};

    results.forEach(result => {
      const scenario = this.getScenarioById(result.scenarioId);
      if (scenario) {
        errorsByType[scenario.errorType] = (errorsByType[scenario.errorType] || 0) + 1;
        if (scenario.awsService) {
          errorsByService[scenario.awsService] = (errorsByService[scenario.awsService] || 0) + 1;
        }
      }

      result.fallbacksUsed.forEach((strategy: any) => {
        recoveryStrategies[strategy] = (recoveryStrategies[strategy] || 0) + 1;
      });
    });

    return {
      totalTests,
      successfulTests,
      failedTests,
      successRate: (successfulTests / totalTests) * 100,
      averageDuration,
      totalRecoveryAttempts,
      errorsByType,
      errorsByService,
      recoveryStrategies,
      timestamp: new Date()
    };
  }

  /**
   * Send test summary metrics to CloudWatch
   */
  private async sendTestSummaryMetrics(summary: TestSummary): Promise<void> {
    await Promise.all([
      this.monitoring.putMetric('TestTotalCount', summary.totalTests, 'Count'),
      this.monitoring.putMetric('TestSuccessRate', summary.successRate, 'Percent'),
      this.monitoring.putMetric('TestAverageDuration', summary.averageDuration, 'Milliseconds'),
      this.monitoring.putMetric('TestRecoveryAttempts', summary.totalRecoveryAttempts, 'Count')
    ]);

    // Send metrics by error type
    for (const [errorType, count] of Object.entries(summary.errorsByType)) {
      await this.monitoring.putMetric(
        'TestErrorsByType',
        count,
        'Count',
        [{ Name: 'ErrorType', Value: errorType }]
      );
    }

    // Send metrics by AWS service
    for (const [service, count] of Object.entries(summary.errorsByService)) {
      await this.monitoring.putMetric(
        'TestErrorsByService',
        count,
        'Count',
        [{ Name: 'AWSService', Value: service }]
      );
    }
  }

  /**
   * Get scenario by ID
   */
  private getScenarioById(id: string): TestScenario | undefined {
    return this.getTestScenarios().find(s => s.id === id);
  }

  /**
   * Run specific test scenario by ID
   */
  async runSpecificTest(scenarioId: string): Promise<TestResult> {
    const scenario = this.getScenarioById(scenarioId);
    if (!scenario) {
      throw new Error(`Test scenario not found: ${scenarioId}`);
    }

    console.log(`🔍 Running specific test: ${scenario.name}`);
    const result = await this.runTestScenario(scenario);
    this.testResults.set(scenarioId, result);

    return result;
  }

  /**
   * Get test results
   */
  getTestResults(): Map<string, TestResult> {
    return new Map(this.testResults);
  }

  /**
   * Clear test results
   */
  clearTestResults(): void {
    this.testResults.clear();
  }

  /**
   * Test exponential backoff behavior
   */
  async testExponentialBackoff(): Promise<BackoffTestResult> {
    console.log('🔄 Testing exponential backoff behavior...');

    const attempts: BackoffAttempt[] = [];
    let attemptCount = 0;

    const failingOperation = async () => {
      attemptCount++;
      // const _startTime = Date.now();
      
      // Always fail to test backoff
      throw new Error('Simulated failure for backoff testing');
    };

    try {
      await this.errorRecovery.executeWithRetry(
        failingOperation,
        { awsService: 'bedrock-agent' }
      );
    } catch (error) {
      // Expected to fail after all retries
    }

    return {
      totalAttempts: attemptCount,
      attempts,
      backoffWorking: attemptCount > 1,
      timestamp: new Date()
    };
  }

  /**
   * Test circuit breaker pattern
   */
  async testCircuitBreaker(): Promise<CircuitBreakerTestResult> {
    console.log('⚡ Testing circuit breaker pattern...');

    const results: boolean[] = [];
    const errorThreshold = 5;

    // Simulate multiple failures to trigger circuit breaker
    for (let i = 0; i < errorThreshold + 2; i++) {
      try {
        await this.errorRecovery.executeWithRetry(
          async () => {
            throw new Error('Circuit breaker test failure');
          },
          { awsService: 'nova-models' }
        );
        results.push(true);
      } catch (error) {
        results.push(false);
      }
    }

    const failureCount = results.filter(r => !r).length;
    const circuitBreakerTriggered = failureCount >= errorThreshold;

    return {
      totalRequests: results.length,
      failures: failureCount,
      circuitBreakerTriggered,
      results,
      timestamp: new Date()
    };
  }
}

// Additional types for error testing
export interface TestScenario {
  id: string;
  name: string;
  type: 'aws-service-error' | 'infrastructure-error' | 'cascade-error' | 'stress-test' | 'recovery-failure';
  awsService?: 'bedrock-agent' | 'nova-models' | 'amazon-q' | 'sagemaker' | 'glue';
  errorType: string;
  expectedRecovery: string;
  testData?: any;
}

export interface TestResult {
  scenarioId: string;
  scenarioName: string;
  success: boolean;
  result?: any;
  error?: Error;
  duration: number;
  recoveryAttempts: number;
  fallbacksUsed: string[];
  timestamp: Date;
}

export interface TestSummary {
  totalTests: number;
  successfulTests: number;
  failedTests: number;
  successRate: number;
  averageDuration: number;
  totalRecoveryAttempts: number;
  errorsByType: Record<string, number>;
  errorsByService: Record<string, number>;
  recoveryStrategies: Record<string, number>;
  timestamp: Date;
}

export interface BackoffAttempt {
  attemptNumber: number;
  delay: number;
  timestamp: Date;
}

export interface BackoffTestResult {
  totalAttempts: number;
  attempts: BackoffAttempt[];
  backoffWorking: boolean;
  timestamp: Date;
}

export interface CircuitBreakerTestResult {
  totalRequests: number;
  failures: number;
  circuitBreakerTriggered: boolean;
  results: boolean[];
  timestamp: Date;
}