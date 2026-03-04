// Core game data models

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

export interface GameMechanic {
  name: string;
  description: string;
  implementation: string;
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
  visualStyle: 'pixel' | 'geometric' | 'minimal' | 'retro';
  animations: boolean;
}

export interface GameObjective {
  type: 'score' | 'survival' | 'collection' | 'puzzle' | 'race';
  description: string;
  winCondition: string;
  loseCondition?: string;
}

export interface TechnicalConstraint {
  maxCanvasSize: { width: number; height: number };
  maxFrameRate: number;
  browserCompatibility: string[];
  performanceTarget: string;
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

export interface GameLoopStructure {
  initFunction: string;
  updateFunction: string;
  renderFunction: string;
  frameRate: number;
}

export interface EntityDefinition {
  name: string;
  properties: Record<string, any>;
  behaviors: string[];
  sprite?: string;
}

export interface GameSystem {
  name: string;
  purpose: string;
  dependencies: string[];
  implementation: string;
}

export interface AssetRequirement {
  type: 'sprite' | 'sound' | 'font';
  name: string;
  description: string;
  specifications: Record<string, any>;
}

export interface GameState {
  name: string;
  description: string;
  transitions: Record<string, string>;
}

export interface DetailedGameDesign {
  specification: GameSpecification;
  architecture: {
    gameLoop: GameLoopStructure;
    entities: EntityDefinition[];
    systems: GameSystem[];
    assets: AssetRequirement[];
  };
  implementation: {
    canvasSize: { width: number; height: number };
    frameRate: number;
    keyBindings: KeyBinding[];
    gameStates: GameState[];
  };
}

export interface AssetFile {
  name: string;
  type: string;
  content: string;
  url?: string;
}

export interface GameCode {
  html: string;
  css: string;
  javascript: string;
  assets: AssetFile[];
  metadata: {
    version: string;
    generatedAt: Date;
    agentVersions: Record<string, string>;
    enhancedAt?: Date;
    enhancements?: string[];
    tokensUsed?: number;
  };
}

export interface GameError {
  type: 'syntax' | 'runtime' | 'logic' | 'performance';
  message: string;
  line?: number;
  column?: number;
  severity: 'low' | 'medium' | 'high' | 'critical';
  suggestion?: string;
}

export interface PerformanceMetrics {
  averageFrameRate: number;
  memoryUsage: number;
  loadTime: number;
  renderTime: number;
}

export interface ControlTest {
  key: string;
  action: string;
  passed: boolean;
  responseTime: number;
}

export interface TestResult {
  passed: boolean;
  errors: GameError[];
  performance: PerformanceMetrics;
  controlsValidation: ControlTest[];
  playabilityScore: number;
}