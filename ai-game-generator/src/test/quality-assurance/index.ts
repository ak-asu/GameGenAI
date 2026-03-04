/**
 * Quality Assurance Framework - Main Export Module
 * Provides a unified interface for all testing and quality assurance functionality
 */

// Core Framework Components
export { QualityAssuranceFramework } from './QualityAssuranceFramework';
export { GameplayQualityScorer } from './GameplayQualityScorer';
export { StressTestFramework } from './StressTestFramework';
export { UserAcceptanceTestSimulator } from './UserAcceptanceTestSimulator';
export { RegressionTestSuite } from './RegressionTestSuite';
export { ContinuousIntegrationPipeline } from './ContinuousIntegrationPipeline';

// Type Definitions
export type {
  QualityAssuranceConfig,
  QualityThresholds,
  TestSuite,
  TestCase,
  AgentInteractionTest,
  ValidationRule
} from './QualityAssuranceFramework';

export type {
  QualityScoreWeights,
  PlayabilityMetrics,
  PerformanceScore,
  ControlsScore,
  MechanicsScore,
  VisualScore
} from './GameplayQualityScorer';

export type {
  StressTestConfig,
  LoadPattern,
  VirtualUser,
  StressTestRequest,
  StressTestError,
  SystemResourceSnapshot
} from './StressTestFramework';

export type {
  UserAcceptanceTestConfig,
  UserProfile,
  SimulatedUser,
  GameplaySession,
  UserInteraction
} from './UserAcceptanceTestSimulator';

export type {
  RegressionTestConfig,
  PerformanceThresholds,
  BaselineData,
  ApiContract,
  DataSchema,
  RegressionTest
} from './RegressionTestSuite';

export type {
  CIPipelineConfig,
  TestStage,
  DeploymentGate,
  QualityGate,
  TestStageResult,
  Artifact
} from './ContinuousIntegrationPipeline';

/**
 * Unified Quality Assurance Manager
 * Provides a single entry point for all QA operations
 */
export class QualityAssuranceManager {
  private qaFramework: QualityAssuranceFramework;
  private qualityScorer: GameplayQualityScorer;
  private stressTestFramework: StressTestFramework;
  private userAcceptanceSimulator: UserAcceptanceTestSimulator;
  private regressionTestSuite: RegressionTestSuite;
  private ciPipeline: ContinuousIntegrationPipeline;

  constructor(config: QualityAssuranceManagerConfig) {
    this.qaFramework = new QualityAssuranceFramework(config.qaConfig);
    this.qualityScorer = new GameplayQualityScorer(config.scoringWeights);
    this.stressTestFramework = new StressTestFramework(config.stressTestConfig);
    this.userAcceptanceSimulator = new UserAcceptanceTestSimulator(config.uatConfig);
    this.regressionTestSuite = new RegressionTestSuite(config.regressionConfig);
    this.ciPipeline = new ContinuousIntegrationPipeline(config.ciConfig);
  }

  /**
   * Run complete quality assurance suite
   */
  public async runCompleteQualityAssurance(): Promise<CompleteQAResult> {
    console.log('🚀 Starting Complete Quality Assurance Suite');
    
    const startTime = Date.now();
    
    try {
      // Run all QA tests
      const qaResults = await this.qaFramework.runAllTests();
      
      // Run stress tests
      const stressResults = await this.stressTestFramework.executeStressTest(
        { type: 'constant', parameters: { users: 25, duration: 180000 } },
        []
      );
      
      // Run regression tests
      const regressionResults = await this.regressionTestSuite.runRegressionTests();
      
      // Generate comprehensive report
      const report = this.generateComprehensiveReport({
        qaResults,
        stressResults,
        regressionResults,
        startTime
      });
      
      console.log('✅ Complete Quality Assurance Suite finished successfully');
      return report;
      
    } catch (error) {
      console.error('❌ Quality Assurance Suite failed:', error);
      throw error;
    }
  }

  /**
   * Run CI/CD pipeline
   */
  public async runCIPipeline(): Promise<any> {
    return await this.ciPipeline.executePipeline();
  }

  /**
   * Evaluate game quality
   */
  public async evaluateGameQuality(games: any[]): Promise<any[]> {
    const results = [];
    
    for (const game of games) {
      const qualityScore = await this.qualityScorer.calculateQualityScore(game);
      results.push({
        gameId: game.gameId,
        qualityScore,
        recommendations: qualityScore.recommendations
      });
    }
    
    return results;
  }

  /**
   * Run user acceptance tests
   */
  public async runUserAcceptanceTests(games: any[]): Promise<any> {
    return await this.userAcceptanceSimulator.runUserAcceptanceTests(games);
  }

  /**
   * Generate comprehensive QA report
   */
  private generateComprehensiveReport(data: {
    qaResults: any;
    stressResults: any;
    regressionResults: any;
    startTime: number;
  }): CompleteQAResult {
    const endTime = Date.now();
    const duration = endTime - data.startTime;
    
    // Calculate overall scores
    const qaTestResults = Array.from(data.qaResults.values()).flat();
    const qaPassRate = qaTestResults.filter(r => r.passed).length / qaTestResults.length * 100;
    
    const regressionTestResults = Array.from(data.regressionResults.values());
    const regressionPassRate = regressionTestResults.filter(r => r.passed).length / regressionTestResults.length * 100;
    
    const overallScore = (qaPassRate * 0.4 + regressionPassRate * 0.3 + (data.stressResults.passed ? 100 : 0) * 0.3);
    
    return {
      timestamp: new Date(),
      duration,
      overallScore,
      qaResults: {
        passRate: qaPassRate,
        totalTests: qaTestResults.length,
        passedTests: qaTestResults.filter(r => r.passed).length
      },
      stressResults: {
        passed: data.stressResults.passed,
        throughput: data.stressResults.performance?.throughput || 0,
        errorRate: data.stressResults.performance?.errorRate || 0
      },
      regressionResults: {
        passRate: regressionPassRate,
        totalTests: regressionTestResults.length,
        criticalFailures: regressionTestResults.filter(r => !r.passed && r.priority === 'critical').length
      },
      recommendations: this.generateOverallRecommendations({
        qaPassRate,
        regressionPassRate,
        stressPassed: data.stressResults.passed
      }),
      qualityGrade: this.calculateQualityGrade(overallScore)
    };
  }

  private generateOverallRecommendations(metrics: {
    qaPassRate: number;
    regressionPassRate: number;
    stressPassed: boolean;
  }): string[] {
    const recommendations: string[] = [];
    
    if (metrics.qaPassRate < 85) {
      recommendations.push('Improve overall test coverage and fix failing tests');
    }
    
    if (metrics.regressionPassRate < 90) {
      recommendations.push('Address regression issues before deployment');
    }
    
    if (!metrics.stressPassed) {
      recommendations.push('Optimize system performance for production load');
    }
    
    if (recommendations.length === 0) {
      recommendations.push('System meets all quality standards - ready for deployment');
    }
    
    return recommendations;
  }

  private calculateQualityGrade(score: number): string {
    if (score >= 95) return 'A+';
    if (score >= 90) return 'A';
    if (score >= 85) return 'B+';
    if (score >= 80) return 'B';
    if (score >= 75) return 'C+';
    if (score >= 70) return 'C';
    if (score >= 65) return 'D+';
    if (score >= 60) return 'D';
    return 'F';
  }
}

// Configuration interfaces
export interface QualityAssuranceManagerConfig {
  qaConfig: any;
  scoringWeights?: any;
  stressTestConfig: any;
  uatConfig: any;
  regressionConfig: any;
  ciConfig: any;
}

export interface CompleteQAResult {
  timestamp: Date;
  duration: number;
  overallScore: number;
  qaResults: {
    passRate: number;
    totalTests: number;
    passedTests: number;
  };
  stressResults: {
    passed: boolean;
    throughput: number;
    errorRate: number;
  };
  regressionResults: {
    passRate: number;
    totalTests: number;
    criticalFailures: number;
  };
  recommendations: string[];
  qualityGrade: string;
}

/**
 * Default configuration factory
 */
export function createDefaultQAConfig(): QualityAssuranceManagerConfig {
  return {
    qaConfig: {
      enableStressTesting: true,
      enableRegressionTesting: true,
      enableUserAcceptanceTesting: true,
      maxConcurrentTests: 10,
      testTimeout: 300000,
      qualityThresholds: {
        minPlayabilityScore: 70,
        maxGenerationTime: 60000,
        minFrameRate: 30,
        maxMemoryUsage: 100000000,
        maxErrorRate: 5
      }
    },
    scoringWeights: {
      playability: 0.25,
      performance: 0.20,
      controls: 0.20,
      mechanics: 0.15,
      visual: 0.15,
      audio: 0.03,
      accessibility: 0.02
    },
    stressTestConfig: {
      maxConcurrentUsers: 100,
      testDuration: 300000,
      rampUpTime: 60000,
      rampDownTime: 60000,
      requestInterval: 1000,
      timeoutThreshold: 30000,
      errorThreshold: 10,
      resourceMonitoringInterval: 5000
    },
    uatConfig: {
      simulationDuration: 180000,
      userProfiles: [],
      behaviorPatterns: [],
      interactionDelay: { min: 500, max: 2000 },
      errorTolerance: 10,
      completionThreshold: 0.7
    },
    regressionConfig: {
      baselineVersion: '1.0.0',
      currentVersion: '1.1.0',
      testDataPath: './test-data',
      backupPath: './backups',
      maxRegressionTolerance: 5,
      criticalFeatures: ['game_generation', 'agent_orchestration', 'error_handling'],
      performanceThresholds: {
        maxGenerationTimeIncrease: 20,
        maxMemoryUsageIncrease: 15,
        maxErrorRateIncrease: 5,
        minFrameRateDecrease: 10
      }
    },
    ciConfig: {
      projectName: 'AI Game Generator',
      version: '1.0.0',
      environment: 'development' as const,
      enableUnitTests: true,
      enableIntegrationTests: true,
      enableStressTests: true,
      enableUserAcceptanceTests: true,
      enableRegressionTests: true,
      enableSecurityTests: true,
      qualityGates: [],
      deploymentGates: [],
      parallelExecution: true,
      maxExecutionTime: 1800000, // 30 minutes
      retryFailedTests: true,
      maxRetries: 2,
      notifyOnFailure: true,
      notifyOnSuccess: false,
      notificationChannels: ['email', 'slack'],
      generateReports: true,
      archiveArtifacts: true,
      artifactRetentionDays: 30
    }
  };
}

/**
 * Quick test runner for development
 */
export async function runQuickQualityCheck(): Promise<void> {
  console.log('🔍 Running Quick Quality Check...');
  
  const config = createDefaultQAConfig();
  const qaManager = new QualityAssuranceManager(config);
  
  try {
    // Run basic QA tests only
    const qaResults = await qaManager.qaFramework.runAllTests();
    
    const allResults = Array.from(qaResults.values()).flat();
    const passedTests = allResults.filter(r => r.passed).length;
    const totalTests = allResults.length;
    const passRate = (passedTests / totalTests) * 100;
    
    console.log(`✅ Quick Quality Check Complete:`);
    console.log(`   Tests: ${passedTests}/${totalTests} passed (${passRate.toFixed(1)}%)`);
    
    if (passRate >= 85) {
      console.log('   Status: ✅ PASS - Quality standards met');
    } else {
      console.log('   Status: ❌ FAIL - Quality improvements needed');
    }
    
  } catch (error) {
    console.error('❌ Quick Quality Check failed:', error);
    throw error;
  }
}

// Export utility functions
export { runQuickQualityCheck };