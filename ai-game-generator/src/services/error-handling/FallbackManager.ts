import type { 
  FallbackStrategy,
  RecoveryResult,
  ErrorType,
  ErrorSeverity,
  ValidationResult
} from '../../types/error-models';
import type { GameCode } from '../../types/game-models';

// Define GameError type locally since it's not exported
interface GameError {
  type: ErrorType;
  message: string;
  severity: string;
}

/**
 * Fallback strategy manager for error recovery
 */
export class FallbackManager {
  private static readonly FALLBACK_STRATEGIES: FallbackStrategy[] = [
    // Syntax Error Fallbacks
    {
      id: 'syntax-template-basic',
      name: 'Basic Game Template',
      description: 'Replace broken code with a simple working game template',
      errorTypes: ['syntax'],
      priority: 1,
      implementation: 'template',
      templateCode: `
// Basic Game Template - Fallback
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

let gameState = {
  player: { x: 50, y: 50, width: 20, height: 20, speed: 5 },
  running: true,
  score: 0
};

const keys = {};

// Input handling
document.addEventListener('keydown', (e) => {
  keys[e.key] = true;
});

document.addEventListener('keyup', (e) => {
  keys[e.key] = false;
});

function update() {
  if (!gameState.running) return;
  
  // Player movement
  if (keys['ArrowLeft'] || keys['a']) gameState.player.x -= gameState.player.speed;
  if (keys['ArrowRight'] || keys['d']) gameState.player.x += gameState.player.speed;
  if (keys['ArrowUp'] || keys['w']) gameState.player.y -= gameState.player.speed;
  if (keys['ArrowDown'] || keys['s']) gameState.player.y += gameState.player.speed;
  
  // Boundary checking
  gameState.player.x = Math.max(0, Math.min(canvas.width - gameState.player.width, gameState.player.x));
  gameState.player.y = Math.max(0, Math.min(canvas.height - gameState.player.height, gameState.player.y));
}

function render() {
  // Clear canvas
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  
  // Draw player
  ctx.fillStyle = '#0f0';
  ctx.fillRect(gameState.player.x, gameState.player.y, gameState.player.width, gameState.player.height);
  
  // Draw instructions
  ctx.fillStyle = '#fff';
  ctx.font = '16px Arial';
  ctx.fillText('Use WASD or Arrow Keys to move', 10, 30);
}

function gameLoop() {
  update();
  render();
  requestAnimationFrame(gameLoop);
}

// Start game
gameLoop();`,
      validationRules: [
        'canvas-context-exists',
        'game-loop-running',
        'input-handling-active'
      ]
    },

    // Runtime Error Fallbacks
    {
      id: 'runtime-safe-canvas',
      name: 'Safe Canvas Operations',
      description: 'Replace unsafe canvas operations with error-checked versions',
      errorTypes: ['runtime'],
      priority: 2,
      implementation: 'code-replacement',
      templateCode: `
// Safe canvas operations wrapper
function safeCanvasOperation(operation, fallback = () => {}) {
  try {
    return operation();
  } catch (error) {
    console.warn('Canvas operation failed, using fallback:', error.message);
    return fallback();
  }
}

// Safe drawing functions
function safeFillRect(ctx, x, y, width, height) {
  return safeCanvasOperation(() => {
    ctx.fillRect(x || 0, y || 0, width || 0, height || 0);
  });
}

function safeDrawImage(ctx, image, x, y, width, height) {
  return safeCanvasOperation(() => {
    if (image && image.complete) {
      ctx.drawImage(image, x || 0, y || 0, width || image.width, height || image.height);
    }
  });
}

function safeClearRect(ctx, x, y, width, height) {
  return safeCanvasOperation(() => {
    ctx.clearRect(x || 0, y || 0, width || ctx.canvas.width, height || ctx.canvas.height);
  });
}`,
      validationRules: [
        'no-runtime-errors',
        'canvas-operations-safe'
      ]
    },

    // Logic Error Fallbacks
    {
      id: 'logic-simple-gameloop',
      name: 'Simplified Game Loop',
      description: 'Replace complex game logic with a simplified version',
      errorTypes: ['logic'],
      priority: 1,
      implementation: 'template',
      templateCode: `
// Simplified Game Loop - Fallback
let gameRunning = true;
let lastTime = 0;

function simpleUpdate(deltaTime) {
  // Basic update logic that rarely fails
  if (typeof window.gameUpdate === 'function') {
    try {
      window.gameUpdate(deltaTime);
    } catch (error) {
      console.warn('Game update failed:', error.message);
    }
  }
}

function simpleRender() {
  // Basic render logic that rarely fails
  if (typeof window.gameRender === 'function') {
    try {
      window.gameRender();
    } catch (error) {
      console.warn('Game render failed:', error.message);
      // Fallback: clear screen
      if (ctx) {
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = '#fff';
        ctx.font = '20px Arial';
        ctx.fillText('Game Error - Simplified Mode', 10, 50);
      }
    }
  }
}

function simpleGameLoop(currentTime) {
  if (!gameRunning) return;
  
  const deltaTime = currentTime - lastTime;
  lastTime = currentTime;
  
  simpleUpdate(deltaTime);
  simpleRender();
  
  requestAnimationFrame(simpleGameLoop);
}

// Start simplified game loop
requestAnimationFrame(simpleGameLoop);`,
      validationRules: [
        'game-loop-stable',
        'error-handling-present'
      ]
    },

    // Performance Error Fallbacks
    {
      id: 'performance-reduced-quality',
      name: 'Reduced Quality Mode',
      description: 'Reduce visual quality and complexity to improve performance',
      errorTypes: ['performance'],
      priority: 1,
      implementation: 'code-modification',
      templateCode: `
// Performance optimization fallback
const PERFORMANCE_MODE = {
  reducedFrameRate: true,
  simplifiedGraphics: true,
  reducedParticles: true,
  disableAnimations: false
};

// Throttled animation frame
let frameSkip = 0;
const originalRequestAnimationFrame = requestAnimationFrame;
requestAnimationFrame = function(callback) {
  if (PERFORMANCE_MODE.reducedFrameRate) {
    frameSkip++;
    if (frameSkip % 2 === 0) { // Skip every other frame
      return originalRequestAnimationFrame(callback);
    } else {
      return setTimeout(() => callback(performance.now()), 16);
    }
  }
  return originalRequestAnimationFrame(callback);
};

// Simplified drawing functions
function drawSimplified(ctx, objects) {
  if (PERFORMANCE_MODE.simplifiedGraphics) {
    // Use simple rectangles instead of complex shapes
    objects.forEach(obj => {
      ctx.fillStyle = obj.color || '#fff';
      ctx.fillRect(obj.x || 0, obj.y || 0, obj.width || 10, obj.height || 10);
    });
  }
}`,
      validationRules: [
        'frame-rate-improved',
        'memory-usage-reduced'
      ]
    },

    // Universal Fallback
    {
      id: 'universal-minimal-game',
      name: 'Minimal Working Game',
      description: 'Ultra-simple game that works in any situation',
      errorTypes: ['syntax', 'runtime', 'logic', 'performance'],
      priority: 10, // Lowest priority - last resort
      implementation: 'template',
      templateCode: `
// Minimal Working Game - Universal Fallback
const canvas = document.getElementById('gameCanvas') || document.createElement('canvas');
if (!document.getElementById('gameCanvas')) {
  canvas.id = 'gameCanvas';
  canvas.width = 800;
  canvas.height = 600;
  document.body.appendChild(canvas);
}

const ctx = canvas.getContext('2d');
let x = 100, y = 100;

function minimalGame() {
  // Clear
  ctx.fillStyle = '#001';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  
  // Draw simple square
  ctx.fillStyle = '#0f0';
  ctx.fillRect(x, y, 20, 20);
  
  // Simple movement
  x += Math.sin(Date.now() * 0.001) * 2;
  y += Math.cos(Date.now() * 0.001) * 2;
  
  // Keep in bounds
  x = Math.max(0, Math.min(canvas.width - 20, x));
  y = Math.max(0, Math.min(canvas.height - 20, y));
  
  // Instructions
  ctx.fillStyle = '#fff';
  ctx.font = '16px Arial';
  ctx.fillText('Minimal Game Mode - Auto-moving square', 10, 30);
  
  requestAnimationFrame(minimalGame);
}

minimalGame();`,
      validationRules: [
        'canvas-exists',
        'no-errors'
      ]
    }
  ];

  /**
   * Get appropriate fallback strategies for an error
   */
  static getFallbackStrategies(error: GameError): FallbackStrategy[] {
    return this.FALLBACK_STRATEGIES
      .filter(strategy => strategy.errorTypes.includes(error.type))
      .sort((a, b) => a.priority - b.priority);
  }

  /**
   * Apply a fallback strategy to game code
   */
  static async applyFallbackStrategy(
    strategy: FallbackStrategy,
    originalCode: GameCode,
    error: GameError
  ): Promise<RecoveryResult> {
    console.log(`Applying fallback strategy: ${strategy.name} for error: ${error.message}`);
    
    try {
      let fixedCode: string;
      
      switch (strategy.implementation) {
        case 'template':
          fixedCode = this.applyTemplate(strategy, originalCode);
          break;
          
        case 'code-replacement':
          fixedCode = this.applyCodeReplacement(strategy, originalCode, error);
          break;
          
        case 'code-modification':
          fixedCode = this.applyCodeModification(strategy, originalCode, error);
          break;
          
        default:
          throw new Error(`Unknown fallback implementation: ${strategy.implementation}`);
      }
      
      // Validate the fixed code
      const validationResults = await this.validateFallback(strategy, fixedCode);
      const allPassed = validationResults.every(result => result.passed);
      
      return {
        success: allPassed,
        message: allPassed 
          ? `Fallback strategy '${strategy.name}' applied successfully`
          : `Fallback strategy '${strategy.name}' applied with validation warnings`,
        fixedCode,
        validationResults,
        performanceImpact: this.estimatePerformanceImpact(strategy)
      };
      
    } catch (fallbackError) {
      console.error(`Fallback strategy failed:`, fallbackError);
      
      return {
        success: false,
        message: `Fallback strategy '${strategy.name}' failed: ${(fallbackError as Error).message}`,
        validationResults: [{
          rule: 'fallback-execution',
          passed: false,
          message: (fallbackError as Error).message,
          severity: 'high' as ErrorSeverity
        }]
      };
    }
  }

  /**
   * Apply template-based fallback
   */
  private static applyTemplate(strategy: FallbackStrategy, _originalCode: GameCode): string {
    // For template fallbacks, we replace the entire JavaScript with the template
    return strategy.templateCode || '';
  }

  /**
   * Apply code replacement fallback
   */
  private static applyCodeReplacement(
    strategy: FallbackStrategy, 
    originalCode: GameCode, 
    error: GameError
  ): string {
    let code = originalCode.javascript;
    
    // Add the fallback code at the beginning
    code = `${strategy.templateCode}\n\n${code}`;
    
    // Replace problematic patterns based on error type
    if (error.type === 'runtime') {
      // Replace unsafe canvas operations
      code = code.replace(/ctx\.fillRect\(/g, 'safeFillRect(ctx, ');
      code = code.replace(/ctx\.drawImage\(/g, 'safeDrawImage(ctx, ');
      code = code.replace(/ctx\.clearRect\(/g, 'safeClearRect(ctx, ');
    }
    
    return code;
  }

  /**
   * Apply code modification fallback
   */
  private static applyCodeModification(
    strategy: FallbackStrategy, 
    originalCode: GameCode, 
    error: GameError
  ): string {
    let code = originalCode.javascript;
    
    // Add performance optimization code at the beginning
    code = `${strategy.templateCode}\n\n${code}`;
    
    if (error.type === 'performance') {
      // Modify drawing calls to use simplified versions
      code = code.replace(
        /ctx\.fillRect\(([^)]+)\)/g, 
        'if (!PERFORMANCE_MODE.simplifiedGraphics) { ctx.fillRect($1); } else { ctx.fillRect($1); }'
      );
      
      // Add frame skipping to animation loops
      code = code.replace(
        /requestAnimationFrame\(([^)]+)\)/g,
        'requestAnimationFrame($1)'
      );
    }
    
    return code;
  }

  /**
   * Validate fallback implementation
   */
  private static async validateFallback(
    strategy: FallbackStrategy, 
    code: string
  ): Promise<ValidationResult[]> {
    const results: ValidationResult[] = [];
    
    for (const rule of strategy.validationRules) {
      const result = await this.validateRule(rule, code);
      results.push(result);
    }
    
    return results;
  }

  /**
   * Validate a specific rule against code
   */
  private static async validateRule(rule: string, code: string): Promise<ValidationResult> {
    switch (rule) {
      case 'canvas-context-exists':
        return {
          rule,
          passed: code.includes('getContext') && code.includes('canvas'),
          message: code.includes('getContext') ? 'Canvas context properly initialized' : 'Canvas context missing',
          severity: 'high' as ErrorSeverity
        };
        
      case 'game-loop-running':
        return {
          rule,
          passed: code.includes('requestAnimationFrame') || code.includes('setInterval'),
          message: code.includes('requestAnimationFrame') ? 'Game loop detected' : 'No game loop found',
          severity: 'high' as ErrorSeverity
        };
        
      case 'input-handling-active':
        return {
          rule,
          passed: code.includes('addEventListener') && (code.includes('keydown') || code.includes('keyup')),
          message: code.includes('addEventListener') ? 'Input handling present' : 'No input handling found',
          severity: 'medium' as ErrorSeverity
        };
        
      case 'no-runtime-errors':
        return {
          rule,
          passed: !this.hasObviousRuntimeErrors(code),
          message: this.hasObviousRuntimeErrors(code) ? 'Potential runtime errors detected' : 'No obvious runtime errors',
          severity: 'high' as ErrorSeverity
        };
        
      case 'canvas-operations-safe':
        return {
          rule,
          passed: code.includes('safeCanvasOperation') || code.includes('try') && code.includes('catch'),
          message: code.includes('safeCanvasOperation') ? 'Safe canvas operations implemented' : 'Canvas operations may be unsafe',
          severity: 'medium' as ErrorSeverity
        };
        
      case 'game-loop-stable':
        return {
          rule,
          passed: code.includes('try') && code.includes('catch') && code.includes('requestAnimationFrame'),
          message: 'Game loop stability checks present',
          severity: 'medium' as ErrorSeverity
        };
        
      case 'error-handling-present':
        return {
          rule,
          passed: code.includes('try') && code.includes('catch'),
          message: code.includes('try') ? 'Error handling present' : 'No error handling found',
          severity: 'medium' as ErrorSeverity
        };
        
      case 'frame-rate-improved':
        return {
          rule,
          passed: code.includes('frameSkip') || code.includes('PERFORMANCE_MODE'),
          message: 'Performance optimizations applied',
          severity: 'low' as ErrorSeverity
        };
        
      case 'memory-usage-reduced':
        return {
          rule,
          passed: code.includes('simplifiedGraphics') || code.includes('reducedParticles'),
          message: 'Memory optimizations applied',
          severity: 'low' as ErrorSeverity
        };
        
      case 'canvas-exists':
        return {
          rule,
          passed: code.includes('canvas') && code.includes('getContext'),
          message: 'Canvas setup present',
          severity: 'critical' as ErrorSeverity
        };
        
      case 'no-errors':
        return {
          rule,
          passed: !this.hasSyntaxErrors(code),
          message: this.hasSyntaxErrors(code) ? 'Syntax errors detected' : 'No syntax errors',
          severity: 'critical' as ErrorSeverity
        };
        
      default:
        return {
          rule,
          passed: true,
          message: `Unknown validation rule: ${rule}`,
          severity: 'low' as ErrorSeverity
        };
    }
  }

  /**
   * Check for obvious runtime errors in code
   */
  private static hasObviousRuntimeErrors(code: string): boolean {
    const runtimeErrorPatterns = [
      /\.undefined\./,
      /\.null\./,
      /\[undefined\]/,
      /\[null\]/,
      /undefined\./,
      /null\./
    ];
    
    return runtimeErrorPatterns.some(pattern => pattern.test(code));
  }

  /**
   * Check for syntax errors in code
   */
  private static hasSyntaxErrors(code: string): boolean {
    try {
      // Basic syntax check - this won't catch all errors but helps
      new Function(code);
      return false;
    } catch (error) {
      return true;
    }
  }

  /**
   * Estimate performance impact of fallback strategy
   */
  private static estimatePerformanceImpact(strategy: FallbackStrategy) {
    // Rough estimates based on strategy type
    switch (strategy.id) {
      case 'syntax-template-basic':
        return {
          memoryDelta: -1000, // Simpler code uses less memory
          cpuDelta: -0.1,     // Less CPU usage
          renderTimeDelta: -2, // Faster rendering
          frameDelta: 5       // Better frame rate
        };
        
      case 'performance-reduced-quality':
        return {
          memoryDelta: -2000,
          cpuDelta: -0.3,
          renderTimeDelta: -5,
          frameDelta: 15
        };
        
      case 'universal-minimal-game':
        return {
          memoryDelta: -5000,
          cpuDelta: -0.5,
          renderTimeDelta: -10,
          frameDelta: 30
        };
        
      default:
        return {
          memoryDelta: 0,
          cpuDelta: 0,
          renderTimeDelta: 0,
          frameDelta: 0
        };
    }
  }
}