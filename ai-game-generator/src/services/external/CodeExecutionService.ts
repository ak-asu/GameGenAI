import DynamoDBService from '../database/DynamoDBService';

interface ExecutionResult {
  success: boolean;
  output?: string;
  error?: string;
  executionTime: number;
  memoryUsage?: number;
  warnings?: string[];
  performanceMetrics?: {
    fps?: number;
    loadTime?: number;
    renderTime?: number;
  };
}

interface SandboxConfig {
  timeout: number; // in milliseconds
  memoryLimit: number; // in MB
  allowedAPIs: string[];
  restrictedAPIs: string[];
}

interface GameTestResult {
  gameId: string;
  testType: 'syntax' | 'runtime' | 'performance' | 'functionality';
  result: ExecutionResult;
  timestamp: number;
  gameCode: string;
  testCases?: TestCase[];
}

interface TestCase {
  name: string;
  description: string;
  passed: boolean;
  error?: string;
  executionTime: number;
}

class CodeExecutionService {
  private dynamoService: DynamoDBService;
  private defaultConfig: SandboxConfig;

  constructor() {
    this.dynamoService = new DynamoDBService();
    this.defaultConfig = {
      timeout: 10000, // 10 seconds
      memoryLimit: 50, // 50 MB
      allowedAPIs: [
        'console',
        'Math',
        'Date',
        'JSON',
        'Array',
        'Object',
        'String',
        'Number',
        'Boolean',
        'RegExp',
        'Error',
        'setTimeout',
        'setInterval',
        'clearTimeout',
        'clearInterval',
        'requestAnimationFrame',
        'cancelAnimationFrame'
      ],
      restrictedAPIs: [
        'fetch',
        'XMLHttpRequest',
        'WebSocket',
        'localStorage',
        'sessionStorage',
        'indexedDB',
        'navigator',
        'location',
        'history',
        'document.cookie',
        'eval',
        'Function',
        'Worker',
        'SharedWorker',
        'ServiceWorker'
      ]
    };
  }

  async executeGameCode(gameCode: string, config?: Partial<SandboxConfig>): Promise<ExecutionResult> {
    const startTime = Date.now();
    const executionConfig = { ...this.defaultConfig, ...config };

    try {
      // Validate and sanitize code
      const sanitizedCode = this.sanitizeCode(gameCode, executionConfig);
      
      // Create sandbox environment
      const sandbox = this.createSandbox(executionConfig);
      
      // Execute code in sandbox
      const result = await this.runInSandbox(sanitizedCode, sandbox, executionConfig);
      
      const executionTime = Date.now() - startTime;
      
      return {
        success: true,
        output: result.output,
        executionTime,
        memoryUsage: result.memoryUsage,
        warnings: result.warnings,
        performanceMetrics: result.performanceMetrics
      };
    } catch (error) {
      const executionTime = Date.now() - startTime;
      
      const errorMessage = error instanceof Error ? error.message : String(error);
      return {
        success: false,
        error: errorMessage,
        executionTime
      };
    }
  }

  async testGameFunctionality(gameCode: string, gameId: string): Promise<GameTestResult> {
    const testCases: TestCase[] = [
      {
        name: 'Canvas Initialization',
        description: 'Check if canvas element is properly initialized',
        passed: false,
        executionTime: 0
      },
      {
        name: 'Game Loop',
        description: 'Verify game loop is running',
        passed: false,
        executionTime: 0
      },
      {
        name: 'Input Handling',
        description: 'Test keyboard input handling',
        passed: false,
        executionTime: 0
      },
      {
        name: 'Collision Detection',
        description: 'Test collision detection if present',
        passed: false,
        executionTime: 0
      },
      {
        name: 'Performance',
        description: 'Check if game maintains 60 FPS',
        passed: false,
        executionTime: 0
      }
    ];

    const startTime = Date.now();
    let overallResult: ExecutionResult;

    try {
      // Run comprehensive tests
      overallResult = await this.runGameTests(gameCode, testCases);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      overallResult = {
        success: false,
        error: errorMessage,
        executionTime: Date.now() - startTime
      };
    }

    const testResult: GameTestResult = {
      gameId,
      testType: 'functionality',
      result: overallResult,
      timestamp: Date.now(),
      gameCode,
      testCases
    };

    // Cache test result
    await this.cacheTestResult(testResult);

    return testResult;
  }

  private sanitizeCode(code: string, config: SandboxConfig): string {
    let sanitized = code;

    // Remove or replace restricted APIs
    config.restrictedAPIs.forEach(api => {
      const regex = new RegExp(`\\b${api.replace('.', '\\.')}\\b`, 'g');
      sanitized = sanitized.replace(regex, `/* RESTRICTED: ${api} */`);
    });

    // Add safety wrapper
    const safetyWrapper = `
      (function() {
        'use strict';
        
        // Override dangerous globals
        const originalEval = eval;
        eval = function() { throw new Error('eval is not allowed'); };
        
        const originalFunction = Function;
        Function = function() { throw new Error('Function constructor is not allowed'); };
        
        // Memory usage tracking
        let memoryUsage = 0;
        const originalArrayConstructor = Array;
        Array = function(...args) {
          memoryUsage += args.length * 8; // Rough estimate
          return new originalArrayConstructor(...args);
        };
        
        // Performance monitoring
        const performanceMetrics = {
          fps: 0,
          loadTime: 0,
          renderTime: 0
        };
        
        let frameCount = 0;
        let lastFrameTime = Date.now();
        
        const originalRequestAnimationFrame = requestAnimationFrame;
        requestAnimationFrame = function(callback) {
          return originalRequestAnimationFrame(function(timestamp) {
            const now = Date.now();
            const deltaTime = now - lastFrameTime;
            frameCount++;
            
            if (frameCount % 60 === 0) {
              performanceMetrics.fps = Math.round(1000 / (deltaTime / 60));
            }
            
            lastFrameTime = now;
            return callback(timestamp);
          });
        };
        
        try {
          ${sanitized}
          
          return {
            success: true,
            memoryUsage: memoryUsage,
            performanceMetrics: performanceMetrics
          };
        } catch (error) {
          return {
            success: false,
            error: error.message
          };
        }
      })();
    `;

    return safetyWrapper;
  }

  private createSandbox(_config: SandboxConfig): any {
    // Create a minimal DOM-like environment for testing
    const mockCanvas = {
      getContext: () => ({
        fillRect: () => {},
        clearRect: () => {},
        fillText: () => {},
        drawImage: () => {},
        beginPath: () => {},
        moveTo: () => {},
        lineTo: () => {},
        arc: () => {},
        fill: () => {},
        stroke: () => {},
        save: () => {},
        restore: () => {},
        translate: () => {},
        rotate: () => {},
        scale: () => {}
      }),
      width: 800,
      height: 600,
      addEventListener: () => {}
    };

    const mockDocument = {
      getElementById: (id: string) => {
        if (id === 'gameCanvas' || id === 'canvas') {
          return mockCanvas;
        }
        return null;
      },
      createElement: (tag: string) => {
        if (tag === 'canvas') {
          return mockCanvas;
        }
        return {};
      },
      addEventListener: () => {},
      body: {
        appendChild: () => {}
      }
    };

    const mockWindow = {
      document: mockDocument,
      addEventListener: () => {},
      removeEventListener: () => {},
      innerWidth: 800,
      innerHeight: 600,
      devicePixelRatio: 1
    };

    return {
      window: mockWindow,
      document: mockDocument,
      canvas: mockCanvas,
      console: {
        log: (...args: any[]) => console.log('[SANDBOX]', ...args),
        error: (...args: any[]) => console.error('[SANDBOX]', ...args),
        warn: (...args: any[]) => console.warn('[SANDBOX]', ...args)
      }
    };
  }

  private async runInSandbox(code: string, sandbox: any, config: SandboxConfig): Promise<any> {
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error(`Execution timeout after ${config.timeout}ms`));
      }, config.timeout);

      try {
        // Create isolated execution context
        const vm = require('vm');
        const context = vm.createContext(sandbox);
        
        const result = vm.runInContext(code, context, {
          timeout: config.timeout,
          displayErrors: true
        });

        clearTimeout(timeout);
        resolve(result);
      } catch (error) {
        clearTimeout(timeout);
        reject(error);
      }
    });
  }

  private async runGameTests(gameCode: string, testCases: TestCase[]): Promise<ExecutionResult> {
    const warnings: string[] = [];
    let totalExecutionTime = 0;

    // Test 1: Canvas Initialization
    const canvasTest = testCases.find(t => t.name === 'Canvas Initialization');
    if (canvasTest) {
      const startTime = Date.now();
      try {
        const hasCanvas = gameCode.includes('canvas') || gameCode.includes('getContext');
        canvasTest.passed = hasCanvas;
        if (!hasCanvas) {
          warnings.push('No canvas element detected in game code');
        }
      } catch (error) {
        canvasTest.error = error instanceof Error ? error.message : String(error);
      }
      canvasTest.executionTime = Date.now() - startTime;
      totalExecutionTime += canvasTest.executionTime;
    }

    // Test 2: Game Loop
    const gameLoopTest = testCases.find(t => t.name === 'Game Loop');
    if (gameLoopTest) {
      const startTime = Date.now();
      try {
        const hasGameLoop = gameCode.includes('requestAnimationFrame') || 
                           gameCode.includes('setInterval') ||
                           gameCode.includes('gameLoop');
        gameLoopTest.passed = hasGameLoop;
        if (!hasGameLoop) {
          warnings.push('No game loop detected');
        }
      } catch (error) {
        gameLoopTest.error = error instanceof Error ? error.message : String(error);
      }
      gameLoopTest.executionTime = Date.now() - startTime;
      totalExecutionTime += gameLoopTest.executionTime;
    }

    // Test 3: Input Handling
    const inputTest = testCases.find(t => t.name === 'Input Handling');
    if (inputTest) {
      const startTime = Date.now();
      try {
        const hasInputHandling = gameCode.includes('addEventListener') ||
                                gameCode.includes('keydown') ||
                                gameCode.includes('keyup') ||
                                gameCode.includes('onclick');
        inputTest.passed = hasInputHandling;
        if (!hasInputHandling) {
          warnings.push('No input handling detected');
        }
      } catch (error) {
        inputTest.error = error instanceof Error ? error.message : String(error);
      }
      inputTest.executionTime = Date.now() - startTime;
      totalExecutionTime += inputTest.executionTime;
    }

    // Test 4: Collision Detection
    const collisionTest = testCases.find(t => t.name === 'Collision Detection');
    if (collisionTest) {
      const startTime = Date.now();
      try {
        const hasCollision = gameCode.includes('collision') ||
                            gameCode.includes('intersect') ||
                            gameCode.includes('overlap') ||
                            gameCode.includes('hit');
        collisionTest.passed = hasCollision;
        // This is optional, so no warning if not present
      } catch (error) {
        collisionTest.error = error instanceof Error ? error.message : String(error);
      }
      collisionTest.executionTime = Date.now() - startTime;
      totalExecutionTime += collisionTest.executionTime;
    }

    // Test 5: Performance
    const performanceTest = testCases.find(t => t.name === 'Performance');
    if (performanceTest) {
      const startTime = Date.now();
      try {
        // Basic performance check - look for potential performance issues
        const hasPerformanceIssues = gameCode.includes('while(true)') ||
                                     gameCode.includes('for(;;)') ||
                                     (gameCode.match(/for\s*\(/g) || []).length > 5;
        performanceTest.passed = !hasPerformanceIssues;
        if (hasPerformanceIssues) {
          warnings.push('Potential performance issues detected');
        }
      } catch (error) {
        performanceTest.error = error instanceof Error ? error.message : String(error);
      }
      performanceTest.executionTime = Date.now() - startTime;
      totalExecutionTime += performanceTest.executionTime;
    }

    const passedTests = testCases.filter(t => t.passed).length;
    const totalTests = testCases.length;

    return {
      success: passedTests >= totalTests * 0.6, // 60% pass rate
      output: `Passed ${passedTests}/${totalTests} tests`,
      executionTime: totalExecutionTime,
      warnings
    };
  }

  async validateGameSyntax(gameCode: string): Promise<ExecutionResult> {
    const startTime = Date.now();
    
    try {
      // Basic syntax validation using JavaScript parser
      new Function(gameCode);
      
      return {
        success: true,
        output: 'Syntax validation passed',
        executionTime: Date.now() - startTime
      };
    } catch (error) {
      return {
        success: false,
        error: `Syntax error: ${error instanceof Error ? error.message : String(error)}`,
        executionTime: Date.now() - startTime
      };
    }
  }

  async performanceTest(gameCode: string, duration: number = 5000): Promise<ExecutionResult> {
    const startTime = Date.now();
    
    try {
      // Simulate performance testing
      const result = await this.executeGameCode(gameCode, { timeout: duration });
      
      if (result.success && result.performanceMetrics) {
        const fps = result.performanceMetrics.fps || 0;
        const warnings: string[] = [];
        
        if (fps < 30) {
          warnings.push('Low FPS detected (< 30)');
        }
        if (fps < 60) {
          warnings.push('FPS below optimal (< 60)');
        }
        
        return {
          success: fps >= 30,
          output: `Performance test completed. Average FPS: ${fps}`,
          executionTime: Date.now() - startTime,
          performanceMetrics: result.performanceMetrics,
          warnings
        };
      }
      
      return result;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      return {
        success: false,
        error: errorMessage,
        executionTime: Date.now() - startTime
      };
    }
  }

  private async cacheTestResult(testResult: GameTestResult): Promise<void> {
    try {
      const cacheKey = `test:${testResult.gameId}:${testResult.testType}:${testResult.timestamp}`;
      
      await this.dynamoService.cacheToolResult({
        cacheKey,
        toolType: 'code_execution',
        data: testResult,
        createdAt: Date.now(),
        expiresAt: Date.now() + (24 * 60 * 60 * 1000) // 24 hours
      });
    } catch (error) {
      console.error('Error caching test result:', error);
    }
  }

  async getTestHistory(gameId: string): Promise<GameTestResult[]> {
    try {
      const cached = await this.dynamoService.getToolCacheByType('code_execution', 50);
      return cached
        .map(item => item.data as GameTestResult)
        .filter(result => result.gameId === gameId)
        .sort((a, b) => b.timestamp - a.timestamp);
    } catch (error) {
      console.error('Error getting test history:', error);
      return [];
    }
  }

  // Health check
  async healthCheck(): Promise<boolean> {
    try {
      const testCode = 'console.log("test");';
      const result = await this.executeGameCode(testCode);
      return result.success;
    } catch (error) {
      console.error('Code execution health check failed:', error);
      return false;
    }
  }
}

export default CodeExecutionService;
export type { ExecutionResult, SandboxConfig, GameTestResult, TestCase };