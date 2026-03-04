// Session and user management models

import type { GameSpecification, DetailedGameDesign, GameCode, TestResult } from './game-models';

export interface ConversationMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: Date;
  metadata?: Record<string, any>;
}

export interface ConversationFlow {
  sessionId: string;
  messages: ConversationMessage[];
  context: {
    currentPrompt?: any;
    clarificationStage?: string;
    extractedElements?: any;
  };
  status: 'active' | 'awaiting_response' | 'completed' | 'error';
}

export interface UserPreferences {
  theme: 'light' | 'dark';
  autoSave: boolean;
  showGameInfo: boolean;
  keyboardShortcuts: boolean;
  preferredGenres?: string[];
  difficultyLevel?: 'easy' | 'medium' | 'hard';
  visualStyle?: string;
  keyboardLayout?: 'qwerty' | 'azerty' | 'dvorak';
}

export interface GeneratedGame {
  gameId: string;
  prompt: string;
  specification: GameSpecification;
  design: DetailedGameDesign;
  code: GameCode;
  testResults: TestResult;
  playTime: number;
  errorCount: number;
  status: 'active' | 'archived' | 'error';
  createdAt: Date;
  lastPlayed?: Date;
}

export interface GameSession {
  sessionId: string;
  userId?: string;
  conversation: ConversationMessage[];
  generatedGames: GeneratedGame[];
  currentGame?: string;
  preferences: UserPreferences;
  createdAt: Date;
  lastActivity: Date;
}

export interface SessionPlaytestResult {
  sessionId: string;
  gameId: string;
  duration: number;
  interactions: number;
  completionRate: number;
  errorEncountered: boolean;
  userSatisfaction?: number;
}

export interface ErrorEvent {
  timestamp: Date;
  type: string;
  message: string;
  stack?: string;
  gameId: string;
  sessionId: string;
}

export interface UserInteraction {
  action: string;
  description: string;
  timestamp: Date;
  metadata?: Record<string, any>;
}

export interface GameMetrics {
  fps?: number;
  memoryUsage?: number;
  loadTime?: number;
  renderTime?: number;
  inputLatency?: number;
}