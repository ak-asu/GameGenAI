// AI Agent interfaces and models

import type { 
  GamePrompt, 
  GameSpecification, 
  DetailedGameDesign, 
  GameCode, 
  TestResult,
  PerformanceMetrics,
  ControlTest
} from './game-models';
import type { ConversationFlow, ErrorEvent } from './session-models';

// Agent base interface
export interface BaseAgent {
  agentId: string;
  version: string;
  model: string;
  status: 'idle' | 'processing' | 'error';
}

// Prompt Agent
export interface PromptAgent extends BaseAgent {
  parsePrompt(input: string): Promise<GamePrompt>;
  clarifyRequirements(prompt: GamePrompt): Promise<ConversationFlow>;
  extractGameSpec(conversation: ConversationFlow): Promise<GameSpecification>;
}

// Game Design Agent
export interface GameDesignAgent extends BaseAgent {
  expandConcept(spec: GameSpecification): Promise<DetailedGameDesign>;
  generateRandomIdea(): Promise<GameSpecification>;
  optimizeForSimplicity(design: DetailedGameDesign): Promise<DetailedGameDesign>;
}

// Code Generation Agent
export interface CodeGenerationAgent extends BaseAgent {
  generateGame(design: DetailedGameDesign): Promise<GameCode>;
  fixBugs(code: GameCode, errors: TestResult[]): Promise<GameCode>;
  optimizePerformance(code: GameCode): Promise<GameCode>;
}

// Test/Debug Agent
export interface TestDebugAgent extends BaseAgent {
  runTests(code: GameCode): Promise<TestResult>;
  simulateGameplay(code: GameCode): Promise<PlaytestResult>;
  validateControls(code: GameCode): Promise<ControlValidation>;
}

export interface PlaytestResult {
  duration: number;
  interactions: number;
  completionRate: number;
  errorEncountered: boolean;
  performanceMetrics: PerformanceMetrics;
}

export interface ControlValidation {
  allControlsWork: boolean;
  controlTests: ControlTest[];
  responseTime: number;
}

// Runtime Monitor Agent
export interface RuntimeMonitorAgent extends BaseAgent {
  monitorGameplay(sessionId: string): Promise<void>;
  detectErrors(errorLog: ErrorEvent[]): Promise<ErrorAnalysis>;
  generateFix(error: ErrorAnalysis): Promise<CodePatch>;
}

export interface ErrorAnalysis {
  errorType: 'syntax' | 'runtime' | 'logic' | 'performance';
  severity: 'low' | 'medium' | 'high' | 'critical';
  rootCause: string;
  affectedSystems: string[];
  recommendedFix: string;
}

export interface CodePatch {
  patchId: string;
  targetFile: string;
  changes: CodeChange[];
  testRequired: boolean;
  rollbackPlan: string;
}

export interface CodeChange {
  line: number;
  oldCode: string;
  newCode: string;
  reason: string;
}

// Agent Orchestrator
export interface AgentOrchestrator {
  orchestratorId: string;
  activeAgents: BaseAgent[];
  currentWorkflow: WorkflowStep[];
  sessionMemory: Record<string, any>;
}

export interface WorkflowStep {
  stepId: string;
  agentType: string;
  input: any;
  output?: any;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  startTime?: Date;
  endTime?: Date;
}

// Quality Metrics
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
}