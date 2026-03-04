import { GameCode, TestResult, GameError } from '../types';

// Core orchestrator types
export interface AgentSession {
  sessionId: string;
  gameId: string;
  userId?: string;
  connectionId?: string;
  status: 'initializing' | 'processing' | 'completed' | 'error' | 'cancelled';
  currentStep: AgentStep;
  memory: SessionMemory;
  createdAt: Date;
  updatedAt: Date;
  completedAt?: Date;
}

export interface SessionMemory {
  prompt: string;
  gameSpecification?: GameSpecification;
  gameDesign?: DetailedGameDesign;
  gameCode?: GameCode;
  testResults?: TestResult[];
  errors: GameError[];
  agentOutputs: Record<string, any>;
  retryCount: number;
  maxRetries: number;
}

export interface AgentStep {
  name: string;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'skipped';
  startTime?: Date;
  endTime?: Date;
  input?: any;
  output?: any;
  error?: string;
  retryCount: number;
}

export interface GamePrompt {
  userInput: string;
  extractedElements: {
    gameType?: string;
    mechanics?: string[];
    aesthetics?: string;
    controls?: string[];
    rules?: string[];
  };
  clarificationNeeded: boolean;
}

export interface GameSpecification {
  title: string;
  genre: string;
  mechanics: GameMechanic[];
  controls: ControlScheme;
  aesthetics: AestheticStyle;
  objectives: GameObjective[];
  constraints: TechnicalConstraint[];
}

export interface GameMechanic {
  name: string;
  description: string;
  implementation: string;
  dependencies: string[];
}

export interface ControlScheme {
  primary: KeyBinding[];
  secondary?: KeyBinding[];
  instructions: string;
}

export interface KeyBinding {
  key: string;
  action: string;
  description: string;
}

export interface AestheticStyle {
  theme: string;
  colorPalette: string[];
  visualStyle: 'pixel' | 'vector' | 'minimal' | 'retro';
  animations: boolean;
}

export interface GameObjective {
  type: 'score' | 'survival' | 'collection' | 'puzzle' | 'racing';
  description: string;
  winCondition: string;
  loseCondition?: string;
}

export interface TechnicalConstraint {
  type: 'performance' | 'compatibility' | 'size' | 'complexity';
  description: string;
  value: string | number;
}

export interface DetailedGameDesign {
  specification: GameSpecification;
  architecture: GameArchitecture;
  implementation: ImplementationPlan;
}

export interface GameArchitecture {
  gameLoop: GameLoopStructure;
  entities: EntityDefinition[];
  systems: GameSystem[];
  assets: AssetRequirement[];
}

export interface GameLoopStructure {
  updateFrequency: number;
  renderFrequency: number;
  phases: string[];
}

export interface EntityDefinition {
  name: string;
  properties: Record<string, any>;
  behaviors: string[];
}

export interface GameSystem {
  name: string;
  purpose: string;
  dependencies: string[];
}

export interface AssetRequirement {
  type: 'sprite' | 'sound' | 'font' | 'data';
  name: string;
  description: string;
  specifications: Record<string, any>;
}

export interface ImplementationPlan {
  canvasSize: { width: number; height: number };
  frameRate: number;
  keyBindings: KeyBinding[];
  gameStates: GameStateDefinition[];
}

export interface GameStateDefinition {
  name: string;
  description: string;
  transitions: StateTransition[];
}

export interface StateTransition {
  from: string;
  to: string;
  condition: string;
}

// Agent communication types
export interface AgentMessage {
  id: string;
  sessionId: string;
  agentName: string;
  type: 'request' | 'response' | 'error' | 'status';
  payload: any;
  timestamp: Date;
  correlationId?: string;
}

export interface AgentResponse {
  success: boolean;
  data?: any;
  error?: string;
  metadata?: {
    processingTime: number;
    tokensUsed?: number;
    modelVersion?: string;
    testsPassed?: boolean;
    errorCount?: number;
    monitoringActive?: boolean;
    [key: string]: any; // Allow additional metadata properties
  };
}

// Workflow configuration
export interface WorkflowConfiguration {
  steps: WorkflowStep[];
  errorHandling: ErrorHandlingConfig;
  monitoring: MonitoringConfig;
  timeouts: TimeoutConfig;
}

export interface WorkflowStep {
  name: string;
  agentType: 'prompt' | 'design' | 'code' | 'test' | 'monitor';
  required: boolean;
  retryable: boolean;
  maxRetries: number;
  timeout: number;
  dependencies: string[];
  parallelizable: boolean;
}

export interface ErrorHandlingConfig {
  maxGlobalRetries: number;
  retryDelayMs: number;
  fallbackStrategies: Record<string, string>;
  criticalErrorThreshold: number;
}

export interface MonitoringConfig {
  enableCloudWatch: boolean;
  logLevel: 'debug' | 'info' | 'warn' | 'error';
  metricsNamespace: string;
  alertThresholds: Record<string, number>;
}

export interface TimeoutConfig {
  globalTimeout: number;
  stepTimeouts: Record<string, number>;
  heartbeatInterval: number;
}

// Agent interfaces
export interface BaseAgent {
  name: string;
  version: string;
  initialize(config: any): Promise<void>;
  process(input: any, context: AgentContext): Promise<AgentResponse>;
  cleanup(): Promise<void>;
}

export interface AgentContext {
  sessionId: string;
  gameId: string;
  memory: SessionMemory;
  logger: Logger;
  metrics: MetricsCollector;
}

export interface Logger {
  debug(message: string, meta?: any): void;
  info(message: string, meta?: any): void;
  warn(message: string, meta?: any): void;
  error(message: string, error?: Error, meta?: any): void;
}

export interface MetricsCollector {
  increment(metric: string, value?: number, tags?: Record<string, string>): void;
  gauge(metric: string, value: number, tags?: Record<string, string>): void;
  timing(metric: string, duration: number, tags?: Record<string, string>): void;
  histogram(metric: string, value: number, tags?: Record<string, string>): void;
}