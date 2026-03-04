import type {
  GameError,
  ErrorClassification,
  ErrorType,
  ErrorSeverity
} from '../../types/error-models';

/**
 * Error classification system that categorizes errors by type, severity, and recovery strategy
 */
export class ErrorClassifier {
  private static readonly ERROR_PATTERNS: ErrorClassification[] = [
    // Syntax Errors
    {
      type: 'syntax',
      severity: 'high',
      category: 'JavaScript Syntax',
      description: 'JavaScript syntax errors that prevent code execution',
      patterns: [
        'SyntaxError',
        'Unexpected token',
        'Unexpected end of input',
        'Missing } after',
        'Missing ) after',
        'Unexpected identifier',
        'Invalid left-hand side'
      ],
      recoveryStrategies: ['retry', 'template', 'fallback']
    },
    {
      type: 'syntax',
      severity: 'medium',
      category: 'Canvas API Syntax',
      description: 'Canvas API method call syntax errors',
      patterns: [
        'canvas.getContext is not a function',
        'ctx.drawImage is not a function',
        'ctx.fillRect is not a function',
        'ctx.clearRect is not a function',
        'Invalid canvas context'
      ],
      recoveryStrategies: ['retry', 'template']
    },

    // Runtime Errors
    {
      type: 'runtime',
      severity: 'critical',
      category: 'Null Reference',
      description: 'Null or undefined reference errors during execution',
      patterns: [
        'Cannot read property',
        'Cannot read properties of null',
        'Cannot read properties of undefined',
        'null is not an object',
        'undefined is not an object'
      ],
      recoveryStrategies: ['retry', 'fallback', 'template']
    },
    {
      type: 'runtime',
      severity: 'high',
      category: 'Type Error',
      description: 'Type-related runtime errors',
      patterns: [
        'TypeError',
        'is not a function',
        'is not defined',
        'Cannot convert undefined or null',
        'Cannot assign to read only property'
      ],
      recoveryStrategies: ['retry', 'template']
    },
    {
      type: 'runtime',
      severity: 'medium',
      category: 'Canvas Error',
      description: 'Canvas-specific runtime errors',
      patterns: [
        'Failed to execute \'drawImage\'',
        'Failed to execute \'getImageData\'',
        'Canvas area exceeds',
        'Invalid canvas dimensions',
        'Canvas context lost'
      ],
      recoveryStrategies: ['retry', 'fallback']
    },

    // Logic Errors
    {
      type: 'logic',
      severity: 'medium',
      category: 'Game Loop',
      description: 'Game loop and state management logic errors',
      patterns: [
        'Game loop not running',
        'Animation frame not requested',
        'Game state inconsistent',
        'Update function not called',
        'Render function failed'
      ],
      recoveryStrategies: ['retry', 'template', 'fallback']
    },
    {
      type: 'logic',
      severity: 'low',
      category: 'Collision Detection',
      description: 'Collision detection and physics logic errors',
      patterns: [
        'Collision detection failed',
        'Physics calculation error',
        'Boundary check failed',
        'Entity position invalid',
        'Velocity calculation error'
      ],
      recoveryStrategies: ['retry', 'template']
    },
    {
      type: 'logic',
      severity: 'medium',
      category: 'Input Handling',
      description: 'Keyboard and input handling logic errors',
      patterns: [
        'Key event not handled',
        'Input not responding',
        'Event listener not attached',
        'Key binding failed',
        'Input state inconsistent'
      ],
      recoveryStrategies: ['retry', 'template']
    },

    // Performance Errors
    {
      type: 'performance',
      severity: 'high',
      category: 'Frame Rate',
      description: 'Frame rate and rendering performance issues',
      patterns: [
        'Frame rate below threshold',
        'Rendering too slow',
        'Animation stuttering',
        'requestAnimationFrame delayed',
        'Draw calls excessive'
      ],
      recoveryStrategies: ['fallback', 'template']
    },
    {
      type: 'performance',
      severity: 'critical',
      category: 'Memory',
      description: 'Memory usage and leak issues',
      patterns: [
        'Memory usage exceeded',
        'Heap size limit',
        'Memory leak detected',
        'Garbage collection frequent',
        'Out of memory'
      ],
      recoveryStrategies: ['fallback', 'rollback', 'template']
    },
    {
      type: 'performance',
      severity: 'medium',
      category: 'Input Latency',
      description: 'Input response time performance issues',
      patterns: [
        'Input latency high',
        'Key response delayed',
        'Event processing slow',
        'Input queue overflow',
        'Response time exceeded'
      ],
      recoveryStrategies: ['fallback', 'template']
    }
  ];

  /**
   * Classify an error based on its message and context
   */
  static classifyError(error: Partial<GameError>): ErrorClassification | null {
    const message = error.message?.toLowerCase() || '';
    const stack = error.stack?.toLowerCase() || '';
    const searchText = `${message} ${stack}`;

    // Find the best matching classification
    for (const classification of this.ERROR_PATTERNS) {
      for (const pattern of classification.patterns) {
        if (searchText.includes(pattern.toLowerCase())) {
          return classification;
        }
      }
    }

    // Default classification for unrecognized errors
    return {
      type: 'runtime',
      severity: 'medium',
      category: 'Unknown',
      description: 'Unclassified error',
      patterns: [],
      recoveryStrategies: ['retry', 'fallback']
    };
  }

  /**
   * Enhance error with classification information
   */
  static enhanceError(error: Partial<GameError>): GameError {
    const classification = this.classifyError(error);

    return {
      id: error.id || this.generateErrorId(),
      type: error.type || classification?.type || 'runtime',
      severity: error.severity || classification?.severity || 'medium',
      message: error.message || 'Unknown error',
      stack: error.stack,
      line: error.line,
      column: error.column,
      file: error.file,
      timestamp: error.timestamp || new Date(),
      sessionId: error.sessionId || '',
      gameId: error.gameId || '',
      context: error.context || {},
      classification: classification || undefined
    };
  }

  /**
   * Get severity level as numeric value for comparison
   */
  static getSeverityLevel(severity: ErrorSeverity): number {
    const levels = {
      'low': 1,
      'medium': 2,
      'high': 3,
      'critical': 4
    };
    return levels[severity] || 2;
  }

  /**
   * Determine if error requires immediate attention
   */
  static requiresImmediateAttention(error: GameError): boolean {
    return this.getSeverityLevel(error.severity) >= 3;
  }

  /**
   * Get recommended recovery strategies for error type
   */
  static getRecoveryStrategies(errorType: ErrorType): string[] {
    const classification = this.ERROR_PATTERNS.find(p => p.type === errorType);
    return classification?.recoveryStrategies || ['retry', 'fallback'];
  }

  /**
   * Group errors by type and severity
   */
  static groupErrors(errors: GameError[]): Record<string, GameError[]> {
    const groups: Record<string, GameError[]> = {};

    for (const error of errors) {
      const key = `${error.type}-${error.severity}`;
      if (!groups[key]) {
        groups[key] = [];
      }
      groups[key].push(error);
    }

    return groups;
  }

  /**
   * Prioritize errors for recovery processing
   */
  static prioritizeErrors(errors: GameError[]): GameError[] {
    return [...errors].sort((a, b) => {
      // Sort by severity first (critical first)
      const severityDiff = this.getSeverityLevel(b.severity) - this.getSeverityLevel(a.severity);
      if (severityDiff !== 0) return severityDiff;

      // Then by timestamp (newest first)
      return b.timestamp.getTime() - a.timestamp.getTime();
    });
  }

  /**
   * Check if errors are related (same root cause)
   */
  static areErrorsRelated(error1: GameError, error2: GameError): boolean {
    // Same error type and similar messages
    if (error1.type === error2.type) {
      const similarity = this.calculateMessageSimilarity(error1.message, error2.message);
      if (similarity > 0.7) return true;
    }

    // Same file and line
    if (error1.file && error2.file && error1.file === error2.file) {
      if (error1.line && error2.line && Math.abs(error1.line - error2.line) <= 5) {
        return true;
      }
    }

    // Same stack trace patterns
    if (error1.stack && error2.stack) {
      const similarity = this.calculateMessageSimilarity(error1.stack, error2.stack);
      if (similarity > 0.8) return true;
    }

    return false;
  }

  /**
   * Generate unique error ID
   */
  private static generateErrorId(): string {
    return `error_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * Calculate similarity between two strings (0-1)
   */
  private static calculateMessageSimilarity(str1: string, str2: string): number {
    const words1 = str1.toLowerCase().split(/\s+/);
    const words2 = str2.toLowerCase().split(/\s+/);

    const commonWords = words1.filter(word => words2.includes(word));
    const totalWords = new Set([...words1, ...words2]).size;

    return totalWords > 0 ? commonWords.length / totalWords : 0;
  }
}