export interface GameCode {
  html: string;
  css: string;
  javascript: string;
  assets?: AssetFile[];
  metadata?: {
    version: string;
    generatedAt: Date;
    agentVersions?: Record<string, string>;
  };
}

export interface AssetFile {
  name: string;
  content: string;
  type: 'image' | 'audio' | 'data';
}

export interface TestResult {
  passed: boolean;
  errors: GameError[];
  performance: PerformanceMetrics;
  controlsValidation: ControlTest[];
  playabilityScore: number;
  testDuration: number;
  timestamp: Date;
}

export interface GameError {
  type: 'syntax' | 'runtime' | 'logic' | 'performance';
  severity: 'low' | 'medium' | 'high' | 'critical';
  message: string;
  location?: {
    line?: number;
    column?: number;
    file?: string;
  };
  stackTrace?: string;
  context?: string;
  suggestedFix?: string;
}

export interface PerformanceMetrics {
  frameRate: number;
  memoryUsage: number;
  loadTime: number;
  renderTime: number;
  inputLatency: number;
}

export interface ControlTest {
  key: string;
  expected: string;
  actual: string;
  passed: boolean;
  responseTime: number;
}

export interface PlaytestResult {
  gameplayDuration: number;
  userActions: UserAction[];
  gameStates: GameState[];
  objectives: ObjectiveResult[];
  crashes: CrashReport[];
  performance: PerformanceMetrics;
}

export interface UserAction {
  timestamp: number;
  type: 'keydown' | 'keyup' | 'click' | 'mousemove';
  key?: string;
  coordinates?: { x: number; y: number };
}

export interface GameState {
  timestamp: number;
  entities: any[];
  score?: number;
  level?: number;
  gameOver?: boolean;
  paused?: boolean;
}

export interface ObjectiveResult {
  objective: string;
  completed: boolean;
  timeToComplete?: number;
  attempts?: number;
}

export interface CrashReport {
  timestamp: number;
  error: GameError;
  gameState: GameState;
  userActions: UserAction[];
}

export interface ControlValidation {
  controls: ControlTest[];
  responsiveness: number;
  accuracy: number;
  coverage: number;
}

export interface ErrorAnalysis {
  errorType: 'syntax' | 'runtime' | 'logic' | 'performance';
  rootCause: string;
  impact: 'low' | 'medium' | 'high' | 'critical';
  fixComplexity: 'simple' | 'moderate' | 'complex';
  suggestedFixes: string[];
  relatedErrors: string[];
}

export interface CodePatch {
  type: 'replace' | 'insert' | 'delete';
  location: {
    startLine: number;
    endLine: number;
    startColumn?: number;
    endColumn?: number;
  };
  originalCode: string;
  newCode: string;
  description: string;
}

export interface TestConfiguration {
  timeout: number;
  maxRetries: number;
  performanceThresholds: {
    minFrameRate: number;
    maxMemoryUsage: number;
    maxLoadTime: number;
  };
  controlTests: {
    keys: string[];
    responseTimeThreshold: number;
  };
  gameplayTests: {
    duration: number;
    objectives: string[];
  };
}