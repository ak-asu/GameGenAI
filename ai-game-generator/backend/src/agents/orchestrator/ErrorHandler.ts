import { 
  ErrorHandlingConfig, 
  AgentSession, 
  SessionMemory, 
  Logger, 
  MetricsCollector,
  AgentStep 
} from './types';
import { GameError } from '../types';

export interface ErrorRecoveryStrategy {
  name: string;
  description: string;
  canHandle: (error: Error, context: ErrorContext) => boolean;
  recover: (error: Error, context: ErrorContext) => Promise<RecoveryResult>;
  priority: number;
}

export interface ErrorContext {
  sessionId: string;
  gameId: string;
  currentStep: string;
  agentName: string;
  memory: SessionMemory;
  retryCount: number;
  maxRetries: number;
}

export interface RecoveryResult {
  success: boolean;
  action: 'retry' | 'skip' | 'fallback' | 'abort';
  message?: string;
  modifiedInput?: any;
  fallbackData?: any;
  delayMs?: number;
}

export class ErrorHandler {
  private config: ErrorHandlingConfig;
  private logger: Logger;
  private metrics: MetricsCollector;
  private recoveryStrategies: ErrorRecoveryStrategy[] = [];
  private errorHistory: Map<string, GameError[]> = new Map();

  constructor(
    config: ErrorHandlingConfig,
    logger: Logger,
    metrics: MetricsCollector
  ) {
    this.config = config;
    this.logger = logger;
    this.metrics = metrics;
    
    this.initializeDefaultStrategies();
  }

  public async handleError(
    error: Error,
    session: AgentSession,
    agentName: string
  ): Promise<RecoveryResult> {
    const context: ErrorContext = {
      sessionId: session.sessionId,
      gameId: session.gameId,
      currentStep: session.currentStep.name,
      agentName,
      memory: session.memory,
      retryCount: session.currentStep.retryCount,
      maxRetries: this.config.maxGlobalRetries
    };

    // Log the error
    this.logError(error, context);
    
    // Track error in session memory
    const gameError = this.createGameError(error, context);
    session.memory.errors.push(gameError);
    this.addToErrorHistory(session.sessionId, gameError);

    // Check if we've exceeded critical error threshold
    if (this.shouldAbort(session)) {
      return {
        success: false,
        action: 'abort',
        message: 'Critical error threshold exceeded'
      };
    }

    // Find and execute recovery strategy
    const strategy = this.findRecoveryStrategy(error, context);
    if (strategy) {
      this.logger.info(`Attempting recovery with strategy: ${strategy.name}`, {
        sessionId: session.sessionId,
        error: error.message
      });

      try {
        const result = await strategy.recover(error, context);
        
        this.metrics.increment('error.recovery_attempts', 1, {
          strategy: strategy.name,
          success: result.success.toString()
        });

        if (result.success) {
          this.logger.info(`Recovery successful with strategy: ${strategy.name}`, {
            sessionId: session.sessionId
          });
        }

        return result;
      } catch (recoveryError) {
        this.logger.error('Recovery strategy failed', recoveryError as Error, {
          sessionId: session.sessionId,
          strategy: strategy.name
        });
      }
    }

    // Default fallback
    return this.getDefaultRecovery(context);
  }

  private initializeDefaultStrategies(): void {
    // Retry strategy for transient errors
    this.addRecoveryStrategy({
      name: 'retry',
      description: 'Retry the operation with exponential backoff',
      priority: 1,
      canHandle: (error, context) => {
        return context.retryCount < context.maxRetries && 
               this.isTransientError(error);
      },
      recover: async (error, context) => {
        const delayMs = Math.min(
          this.config.retryDelayMs * Math.pow(2, context.retryCount),
          30000 // Max 30 seconds
        );

        return {
          success: true,
          action: 'retry',
          message: `Retrying after ${delayMs}ms (attempt ${context.retryCount + 1})`,
          delayMs
        };
      }
    });

    // Prompt simplification strategy
    this.addRecoveryStrategy({
      name: 'simplify_prompt',
      description: 'Simplify the game prompt for easier processing',
      priority: 2,
      canHandle: (error, context) => {
        return context.currentStep === 'prompt' && 
               context.retryCount >= 2;
      },
      recover: async (error, context) => {
        const simplifiedPrompt = this.simplifyPrompt(context.memory.prompt);
        
        return {
          success: true,
          action: 'retry',
          message: 'Simplified prompt for better processing',
          modifiedInput: { prompt: simplifiedPrompt }
        };
      }
    });

    // Design fallback strategy
    this.addRecoveryStrategy({
      name: 'design_fallback',
      description: 'Use a simpler game design template',
      priority: 3,
      canHandle: (error, context) => {
        return context.currentStep === 'design' && 
               context.retryCount >= 2;
      },
      recover: async (error, context) => {
        const fallbackDesign = this.getFallbackDesign(context.memory.prompt);
        
        return {
          success: true,
          action: 'fallback',
          message: 'Using simplified game design template',
          fallbackData: fallbackDesign
        };
      }
    });

    // Code template strategy
    this.addRecoveryStrategy({
      name: 'code_template',
      description: 'Use a basic game code template',
      priority: 4,
      canHandle: (error, context) => {
        return context.currentStep === 'code' && 
               context.retryCount >= 3;
      },
      recover: async (error, context) => {
        const templateCode = this.getCodeTemplate();
        
        return {
          success: true,
          action: 'fallback',
          message: 'Using basic game code template',
          fallbackData: templateCode
        };
      }
    });

    // Skip optional steps strategy
    this.addRecoveryStrategy({
      name: 'skip_optional',
      description: 'Skip non-critical steps',
      priority: 5,
      canHandle: (error, context) => {
        return ['monitor'].includes(context.currentStep);
      },
      recover: async (error, context) => {
        return {
          success: true,
          action: 'skip',
          message: `Skipping optional step: ${context.currentStep}`
        };
      }
    });

    // Test simplification strategy
    this.addRecoveryStrategy({
      name: 'simplify_tests',
      description: 'Run basic tests only',
      priority: 6,
      canHandle: (error, context) => {
        return context.currentStep === 'test' && 
               context.retryCount >= 2;
      },
      recover: async (error, context) => {
        return {
          success: true,
          action: 'retry',
          message: 'Running simplified test suite',
          modifiedInput: { testMode: 'basic' }
        };
      }
    });
  }

  public addRecoveryStrategy(strategy: ErrorRecoveryStrategy): void {
    this.recoveryStrategies.push(strategy);
    this.recoveryStrategies.sort((a, b) => a.priority - b.priority);
    
    this.logger.debug('Recovery strategy added', { 
      name: strategy.name,
      priority: strategy.priority 
    });
  }

  private findRecoveryStrategy(error: Error, context: ErrorContext): ErrorRecoveryStrategy | null {
    for (const strategy of this.recoveryStrategies) {
      if (strategy.canHandle(error, context)) {
        return strategy;
      }
    }
    return null;
  }

  private isTransientError(error: Error): boolean {
    const transientPatterns = [
      /timeout/i,
      /network/i,
      /connection/i,
      /throttl/i,
      /rate limit/i,
      /service unavailable/i,
      /internal server error/i
    ];

    return transientPatterns.some(pattern => 
      pattern.test(error.message) || pattern.test(error.name)
    );
  }

  private shouldAbort(session: AgentSession): boolean {
    const criticalErrors = session.memory.errors.filter(
      error => error.severity === 'critical'
    );
    
    return criticalErrors.length >= this.config.criticalErrorThreshold;
  }

  private getDefaultRecovery(context: ErrorContext): RecoveryResult {
    if (context.retryCount < context.maxRetries) {
      return {
        success: true,
        action: 'retry',
        message: 'Default retry strategy',
        delayMs: this.config.retryDelayMs
      };
    }

    return {
      success: false,
      action: 'abort',
      message: 'Maximum retries exceeded'
    };
  }

  private createGameError(error: Error, context: ErrorContext): GameError {
    return {
      type: this.classifyError(error),
      severity: this.determineSeverity(error, context),
      message: error.message,
      location: {
        file: context.currentStep
      },
      stackTrace: error.stack,
      context: JSON.stringify({
        sessionId: context.sessionId,
        step: context.currentStep,
        agent: context.agentName,
        retryCount: context.retryCount
      }),
      suggestedFix: this.generateSuggestedFix(error, context)
    };
  }

  private classifyError(error: Error): 'syntax' | 'runtime' | 'logic' | 'performance' {
    if (error.name === 'SyntaxError') return 'syntax';
    if (error.message.includes('timeout')) return 'performance';
    if (error.message.includes('validation')) return 'logic';
    return 'runtime';
  }

  private determineSeverity(error: Error, context: ErrorContext): 'low' | 'medium' | 'high' | 'critical' {
    if (context.retryCount >= context.maxRetries) return 'critical';
    if (this.isTransientError(error)) return 'low';
    if (context.currentStep === 'code') return 'high';
    return 'medium';
  }

  private generateSuggestedFix(error: Error, context: ErrorContext): string {
    const fixes: Record<string, string> = {
      'prompt': 'Try simplifying the game description or being more specific about game mechanics',
      'design': 'Consider a simpler game concept with fewer complex mechanics',
      'code': 'The game design might be too complex for automatic code generation',
      'test': 'The generated code may have syntax or logic errors',
      'monitor': 'Runtime monitoring setup failed, but the game should still work'
    };

    return fixes[context.currentStep] || 'Try the operation again or contact support';
  }

  private simplifyPrompt(prompt: string): string {
    // Basic prompt simplification logic
    const simplified = prompt
      .replace(/complex|complicated|advanced|sophisticated/gi, 'simple')
      .replace(/multiple|many|various|different/gi, 'few')
      .replace(/detailed|intricate|elaborate/gi, 'basic');
    
    return simplified.length > 200 ? simplified.substring(0, 200) + '...' : simplified;
  }

  private getFallbackDesign(prompt: string): any {
    // Return a very basic game design template
    return {
      specification: {
        title: 'Simple Game',
        genre: 'arcade',
        mechanics: [
          {
            name: 'movement',
            description: 'Basic player movement',
            implementation: 'keyboard controls'
          }
        ],
        controls: {
          primary: [
            { key: 'ArrowUp', action: 'move_up', description: 'Move up' },
            { key: 'ArrowDown', action: 'move_down', description: 'Move down' },
            { key: 'ArrowLeft', action: 'move_left', description: 'Move left' },
            { key: 'ArrowRight', action: 'move_right', description: 'Move right' }
          ]
        },
        aesthetics: {
          theme: 'minimal',
          colorPalette: ['#000000', '#FFFFFF'],
          visualStyle: 'minimal',
          animations: false
        },
        objectives: [
          {
            type: 'score',
            description: 'Collect points',
            winCondition: 'Reach target score'
          }
        ]
      }
    };
  }

  private getCodeTemplate(): any {
    return {
      html: `<!DOCTYPE html>
<html>
<head>
    <title>Simple Game</title>
    <style>
        canvas { border: 1px solid black; }
    </style>
</head>
<body>
    <canvas id="gameCanvas" width="800" height="600"></canvas>
    <script>
        const canvas = document.getElementById('gameCanvas');
        const ctx = canvas.getContext('2d');
        
        const player = { x: 400, y: 300, size: 20 };
        
        function gameLoop() {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            ctx.fillStyle = 'blue';
            ctx.fillRect(player.x, player.y, player.size, player.size);
            requestAnimationFrame(gameLoop);
        }
        
        document.addEventListener('keydown', (e) => {
            switch(e.key) {
                case 'ArrowUp': player.y -= 5; break;
                case 'ArrowDown': player.y += 5; break;
                case 'ArrowLeft': player.x -= 5; break;
                case 'ArrowRight': player.x += 5; break;
            }
        });
        
        gameLoop();
    </script>
</body>
</html>`,
      css: '',
      javascript: ''
    };
  }

  private logError(error: Error, context: ErrorContext): void {
    this.logger.error('Agent error occurred', error, {
      sessionId: context.sessionId,
      gameId: context.gameId,
      step: context.currentStep,
      agent: context.agentName,
      retryCount: context.retryCount
    });

    this.metrics.increment('error.total', 1, {
      step: context.currentStep,
      agent: context.agentName,
      error_type: this.classifyError(error)
    });
  }

  private addToErrorHistory(sessionId: string, error: GameError): void {
    if (!this.errorHistory.has(sessionId)) {
      this.errorHistory.set(sessionId, []);
    }
    
    const history = this.errorHistory.get(sessionId)!;
    history.push(error);
    
    // Keep only last 50 errors per session
    if (history.length > 50) {
      history.splice(0, history.length - 50);
    }
  }

  public getErrorHistory(sessionId: string): GameError[] {
    return this.errorHistory.get(sessionId) || [];
  }

  public getErrorStats(): { totalErrors: number; errorsByType: Record<string, number> } {
    let totalErrors = 0;
    const errorsByType: Record<string, number> = {};

    for (const errors of this.errorHistory.values()) {
      totalErrors += errors.length;
      
      for (const error of errors) {
        errorsByType[error.type] = (errorsByType[error.type] || 0) + 1;
      }
    }

    return { totalErrors, errorsByType };
  }

  public clearErrorHistory(sessionId?: string): void {
    if (sessionId) {
      this.errorHistory.delete(sessionId);
    } else {
      this.errorHistory.clear();
    }
  }
}