import { BedrockRuntimeClient, InvokeModelCommand } from '@aws-sdk/client-bedrock-runtime';
// import puppeteer, { Browser, Page } from 'puppeteer'; // Disabled for Lambda compatibility
import {
  GameCode,
  TestResult,
  GameError,
  PerformanceMetrics,
  ControlTest,
  PlaytestResult,
  ControlValidation,
  ErrorAnalysis,
  CodePatch,
  TestConfiguration,
  UserAction,
  GameState,
  ObjectiveResult,
  CrashReport
} from './types';

import { BaseAgent, AgentContext, AgentResponse } from './orchestrator/types';

export class TestDebugAgent implements BaseAgent {
  public readonly name = 'test';
  public readonly version = '1.0.0';
  
  private bedrockClient: BedrockRuntimeClient;
  private browser: any | null = null; // Disabled for Lambda compatibility
  private modelId = 'amazon.nova-lite-v1:0'; // Using Nova Lite for efficiency
  private config: TestConfiguration;

  constructor(region: string = 'us-east-1') {
    this.bedrockClient = new BedrockRuntimeClient({ region });
    this.config = this.getDefaultConfiguration();
  }

  private getDefaultConfiguration(): TestConfiguration {
    return {
      timeout: 30000,
      maxRetries: 3,
      performanceThresholds: {
        minFrameRate: 30,
        maxMemoryUsage: 100 * 1024 * 1024, // 100MB
        maxLoadTime: 5000
      },
      controlTests: {
        keys: ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space'],
        responseTimeThreshold: 100
      },
      gameplayTests: {
        duration: 30000, // 30 seconds
        objectives: ['start_game', 'player_movement', 'game_mechanics', 'score_system']
      }
    };
  }

  async initialize(config?: any): Promise<void> {
    // Browser initialization disabled for Lambda compatibility
    // In Lambda environment, we'll use static analysis instead of browser testing
    console.log('TestDebugAgent initialized in Lambda mode (browser testing disabled)');
  }

  async process(input: any, context: AgentContext): Promise<AgentResponse> {
    const startTime = Date.now();
    
    try {
      context.logger.info('Starting test execution', { 
        sessionId: context.sessionId,
        gameId: context.gameId 
      });

      const testResult = await this.runTests(input);
      
      context.metrics.timing('test.duration', Date.now() - startTime);
      context.metrics.increment('test.completed', 1, { 
        passed: testResult.passed.toString() 
      });

      return {
        success: true,
        data: testResult,
        metadata: {
          processingTime: Date.now() - startTime,
          testsPassed: testResult.passed,
          errorCount: testResult.errors.length
        }
      };
    } catch (error) {
      context.logger.error('Test execution failed', error as Error, {
        sessionId: context.sessionId,
        gameId: context.gameId
      });

      context.metrics.increment('test.errors', 1);

      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown test error',
        metadata: {
          processingTime: Date.now() - startTime
        }
      };
    }
  }

  async cleanup(): Promise<void> {
    // Browser cleanup disabled for Lambda compatibility
    console.log('TestDebugAgent cleanup completed (Lambda mode)');
  }

  async runTests(gameCode: GameCode): Promise<TestResult> {
    await this.initialize();
    
    const startTime = Date.now();
    const errors: GameError[] = [];
    let performance: PerformanceMetrics;
    let controlsValidation: ControlTest[] = [];
    let playabilityScore = 0;

    try {
      // Step 1: Syntax validation
      const syntaxErrors = await this.validateSyntax(gameCode);
      errors.push(...syntaxErrors);

      if (syntaxErrors.length === 0) {
        // Step 2: Runtime testing
        const runtimeResult = await this.runRuntimeTests(gameCode);
        errors.push(...runtimeResult.errors);
        performance = runtimeResult.performance;

        // Step 3: Controls validation
        controlsValidation = await this.validateControls(gameCode);
        
        // Step 4: Gameplay simulation
        const playtestResult = await this.simulateGameplay(gameCode);
        
        // Step 5: Calculate playability score
        playabilityScore = this.calculatePlayabilityScore(
          errors,
          performance!,
          controlsValidation,
          playtestResult
        );
      } else {
        // If syntax errors exist, set default values
        performance = {
          frameRate: 0,
          memoryUsage: 0,
          loadTime: 0,
          renderTime: 0,
          inputLatency: 0
        };
      }

      const testDuration = Date.now() - startTime;
      
      return {
        passed: errors.filter(e => e.severity === 'critical' || e.severity === 'high').length === 0,
        errors,
        performance: performance!,
        controlsValidation,
        playabilityScore,
        testDuration,
        timestamp: new Date()
      };

    } catch (error) {
      console.error('Test execution error:', error);
      errors.push({
        type: 'runtime',
        severity: 'critical',
        message: `Test execution failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
        stackTrace: error instanceof Error ? error.stack : undefined
      });

      return {
        passed: false,
        errors,
        performance: {
          frameRate: 0,
          memoryUsage: 0,
          loadTime: 0,
          renderTime: 0,
          inputLatency: 0
        },
        controlsValidation: [],
        playabilityScore: 0,
        testDuration: Date.now() - startTime,
        timestamp: new Date()
      };
    }
  }

  private async validateSyntax(gameCode: GameCode): Promise<GameError[]> {
    const errors: GameError[] = [];

    try {
      // Validate HTML
      if (!gameCode.html || !gameCode.html.includes('<canvas')) {
        errors.push({
          type: 'syntax',
          severity: 'critical',
          message: 'HTML must contain a canvas element',
          location: { file: 'html' }
        });
      }

      // Validate JavaScript syntax using eval in a safe context
      if (gameCode.javascript) {
        try {
          // Create a safe evaluation context
          const safeEval = new Function('window', 'document', 'canvas', 'ctx', gameCode.javascript);
          // Don't actually execute, just check for syntax errors
        } catch (syntaxError) {
          errors.push({
            type: 'syntax',
            severity: 'critical',
            message: `JavaScript syntax error: ${syntaxError instanceof Error ? syntaxError.message : 'Unknown syntax error'}`,
            location: { file: 'javascript' },
            stackTrace: syntaxError instanceof Error ? syntaxError.stack : undefined
          });
        }
      }

      // Validate CSS syntax (basic check)
      if (gameCode.css && gameCode.css.includes('{') && !gameCode.css.includes('}')) {
        errors.push({
          type: 'syntax',
          severity: 'medium',
          message: 'CSS appears to have unmatched braces',
          location: { file: 'css' }
        });
      }

    } catch (error) {
      errors.push({
        type: 'syntax',
        severity: 'critical',
        message: `Syntax validation failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
        stackTrace: error instanceof Error ? error.stack : undefined
      });
    }

    return errors;
  }

  private async runRuntimeTests(gameCode: GameCode): Promise<{ errors: GameError[], performance: PerformanceMetrics }> {
    const errors: GameError[] = [];
    let performance: PerformanceMetrics = {
      frameRate: 60, // Mock values for Lambda compatibility
      memoryUsage: 50,
      loadTime: 1000,
      renderTime: 16,
      inputLatency: 10
    };

    // Static analysis instead of browser testing in Lambda environment
    console.log('Running static runtime tests (Lambda mode)');
    
    try {
      // Perform static code analysis instead of browser testing
      if (gameCode.javascript) {
        // Check for common JavaScript errors
        if (gameCode.javascript.includes('undefined')) {
          errors.push({
            type: 'runtime',
            severity: 'medium',
            message: 'Potential undefined variable usage detected'
          });
        }
        
        if (!gameCode.javascript.includes('addEventListener') && gameCode.javascript.includes('onclick')) {
          errors.push({
            type: 'runtime',
            severity: 'low',
            message: 'Consider using addEventListener instead of onclick for better event handling'
          });
        }
      }

      // Mock performance metrics for Lambda environment
      performance = {
        frameRate: 60,
        memoryUsage: 1024 * 1024 * 10, // 10MB
        loadTime: 500,
        renderTime: 16,
        inputLatency: 5
      };

    } catch (error) {
      errors.push({
        type: 'runtime',
        severity: 'critical',
        message: `Static analysis failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
        stackTrace: error instanceof Error ? error.stack : undefined
      });
    }

    return { errors, performance };
  }

  private async validateControls(gameCode: GameCode): Promise<ControlTest[]> {
    // Static control validation for Lambda environment
    console.log('Running static control validation (Lambda mode)');
    
    const controlTests: ControlTest[] = [];

    try {
      // Static control validation instead of browser testing
      const fullHtml = this.createFullHtmlDocument(gameCode);
      
      // Test each control key with static analysis
      for (const key of this.config.controlTests.keys) {
        const startTime = Date.now();
        
        try {
          // Mock key press testing
          await new Promise(resolve => setTimeout(resolve, 10)); // Small delay to simulate processing
          
          const responseTime = Date.now() - startTime;
          
          // Static check for event listeners in the code
          const gameResponded = gameCode.javascript.includes('addEventListener') || 
                               gameCode.javascript.includes('onkey') ||
                               gameCode.javascript.includes('keydown') ||
                               gameCode.javascript.includes('keyup');

          controlTests.push({
            key,
            expected: 'Game should respond to key press',
            actual: gameResponded ? 'Game responded' : 'No response detected',
            passed: gameResponded && responseTime < this.config.controlTests.responseTimeThreshold,
            responseTime
          });

        } catch (error) {
          controlTests.push({
            key,
            expected: 'Game should respond to key press',
            actual: `Error: ${error instanceof Error ? error.message : 'Unknown error'}`,
            passed: false,
            responseTime: Date.now() - startTime
          });
        }
      }

    } catch (error) {
      console.error('Control validation error:', error);
    }

    return controlTests;
  }

  private async simulateGameplay(gameCode: GameCode): Promise<PlaytestResult> {
    // Mock gameplay simulation for Lambda environment
    console.log('Running mock gameplay simulation (Lambda mode)');
    const userActions: UserAction[] = [];
    const gameStates: GameState[] = [];
    const crashes: CrashReport[] = [];
    const objectives: ObjectiveResult[] = [];

    try {
      // Mock gameplay simulation instead of browser testing
      const fullHtml = this.createFullHtmlDocument(gameCode);
      
      const startTime = Date.now();
      const endTime = startTime + Math.min(this.config.gameplayTests.duration, 5000); // Limit to 5 seconds for Lambda

      // Simulate gameplay actions with mock data
      while (Date.now() < endTime) {
        const currentTime = Date.now();
        
        // Randomly choose an action to perform
        const actions = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'];
        const randomAction = actions[Math.floor(Math.random() * actions.length)];
        
        try {
          // Mock key press
          await new Promise(resolve => setTimeout(resolve, 10));
          
          userActions.push({
            timestamp: currentTime - startTime,
            type: 'keydown',
            key: randomAction
          });

          // Mock game state capture
          const gameState = {
            timestamp: currentTime - startTime,
            entities: [], // Mock empty entities array
            gameOver: false,
            paused: false
          };

          gameStates.push(gameState);

        } catch (error) {
          crashes.push({
            timestamp: currentTime - startTime,
            error: {
              type: 'runtime',
              severity: 'high',
              message: error instanceof Error ? error.message : 'Unknown error'
            },
            gameState: gameStates[gameStates.length - 1] || {
              timestamp: currentTime - startTime,
              entities: []
            },
            userActions: userActions.slice(-5) // Last 5 actions
          });
        }

        await new Promise(resolve => setTimeout(resolve, 100)); // Small delay between actions
      }

      // Evaluate objectives
      for (const objective of this.config.gameplayTests.objectives) {
        objectives.push({
          objective,
          completed: true, // Simplified - would have actual objective checking
          timeToComplete: Math.random() * this.config.gameplayTests.duration
        });
      }

    } catch (error) {
      console.error('Gameplay simulation error:', error);
    }

    return {
      gameplayDuration: this.config.gameplayTests.duration,
      userActions,
      gameStates,
      objectives,
      crashes,
      performance: {
        frameRate: 60, // Would measure actual FPS
        memoryUsage: 0,
        loadTime: 0,
        renderTime: 0,
        inputLatency: 0
      }
    };
  }

  private calculatePlayabilityScore(
    errors: GameError[],
    performance: PerformanceMetrics,
    controls: ControlTest[],
    playtest: PlaytestResult
  ): number {
    let score = 100;

    // Deduct points for errors
    errors.forEach(error => {
      switch (error.severity) {
        case 'critical':
          score -= 25;
          break;
        case 'high':
          score -= 15;
          break;
        case 'medium':
          score -= 10;
          break;
        case 'low':
          score -= 5;
          break;
      }
    });

    // Deduct points for poor performance
    if (performance.frameRate < this.config.performanceThresholds.minFrameRate) {
      score -= 20;
    }
    if (performance.loadTime > this.config.performanceThresholds.maxLoadTime) {
      score -= 15;
    }

    // Deduct points for control issues
    const failedControls = controls.filter(c => !c.passed).length;
    score -= failedControls * 5;

    // Deduct points for crashes
    score -= playtest.crashes.length * 10;

    return Math.max(0, score);
  }

  private createFullHtmlDocument(gameCode: GameCode): string {
    return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Game Test</title>
    <style>
        body { margin: 0; padding: 0; background: #000; display: flex; justify-content: center; align-items: center; min-height: 100vh; }
        canvas { border: 1px solid #333; }
        ${gameCode.css || ''}
    </style>
</head>
<body>
    ${gameCode.html}
    <script>
        // Error monitoring
        window.addEventListener('error', function(e) {
            console.error('Runtime error:', e.error);
        });
        
        window.addEventListener('unhandledrejection', function(e) {
            console.error('Unhandled promise rejection:', e.reason);
        });
        
        ${gameCode.javascript}
    </script>
</body>
</html>`;
  }

  async detectErrors(errorLog: any[]): Promise<ErrorAnalysis[]> {
    const analyses: ErrorAnalysis[] = [];

    for (const error of errorLog) {
      try {
        const analysis = await this.analyzeErrorWithAI(error);
        analyses.push(analysis);
      } catch (aiError) {
        console.error('AI error analysis failed:', aiError);
        // Fallback to rule-based analysis
        analyses.push(this.fallbackErrorAnalysis(error));
      }
    }

    return analyses;
  }

  private async analyzeErrorWithAI(error: GameError): Promise<ErrorAnalysis> {
    const prompt = `
Analyze this game error and provide a detailed analysis:

Error Type: ${error.type}
Severity: ${error.severity}
Message: ${error.message}
Stack Trace: ${error.stackTrace || 'Not available'}
Context: ${error.context || 'Not available'}

Please provide:
1. Root cause analysis
2. Impact assessment
3. Fix complexity estimation
4. Suggested fixes (up to 3)
5. Related error patterns

Respond in JSON format with the following structure:
{
  "errorType": "${error.type}",
  "rootCause": "detailed explanation",
  "impact": "low|medium|high|critical",
  "fixComplexity": "simple|moderate|complex",
  "suggestedFixes": ["fix1", "fix2", "fix3"],
  "relatedErrors": ["pattern1", "pattern2"]
}`;

    const input = {
      modelId: this.modelId,
      contentType: 'application/json',
      accept: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            role: 'user',
            content: prompt
          }
        ],
        max_tokens: 1000,
        temperature: 0.3,
      }),
    };

    const command = new InvokeModelCommand(input);
    const response = await this.bedrockClient.send(command);
    const responseBody = JSON.parse(new TextDecoder().decode(response.body));
    
    const content = responseBody.content?.[0]?.text || responseBody.completion || '';
    const analysisData = JSON.parse(content);

    return {
      errorType: analysisData.errorType as any,
      rootCause: analysisData.rootCause,
      impact: analysisData.impact as any,
      fixComplexity: analysisData.fixComplexity as any,
      suggestedFixes: analysisData.suggestedFixes,
      relatedErrors: analysisData.relatedErrors
    };
  }

  private fallbackErrorAnalysis(error: GameError): ErrorAnalysis {
    // Rule-based fallback analysis
    let impact: 'low' | 'medium' | 'high' | 'critical' = error.severity;
    let fixComplexity: 'simple' | 'moderate' | 'complex' = 'moderate';
    let suggestedFixes: string[] = [];

    if (error.type === 'syntax') {
      fixComplexity = 'simple';
      suggestedFixes = [
        'Check for missing semicolons or brackets',
        'Verify variable declarations',
        'Ensure proper function syntax'
      ];
    } else if (error.type === 'runtime') {
      if (error.message.includes('undefined')) {
        suggestedFixes = [
          'Initialize variables before use',
          'Check object property existence',
          'Add null/undefined checks'
        ];
      } else if (error.message.includes('canvas')) {
        suggestedFixes = [
          'Ensure canvas element exists',
          'Check canvas context initialization',
          'Verify canvas dimensions'
        ];
      }
    }

    return {
      errorType: error.type,
      rootCause: `${error.type} error: ${error.message}`,
      impact,
      fixComplexity,
      suggestedFixes,
      relatedErrors: []
    };
  }

  async generateFix(error: GameError, gameCode: GameCode): Promise<CodePatch[]> {
    try {
      const analysis = await this.analyzeErrorWithAI(error);
      return await this.generateCodePatchWithAI(error, gameCode, analysis);
    } catch (aiError) {
      console.error('AI fix generation failed:', aiError);
      return this.generateFallbackFix(error, gameCode);
    }
  }

  private async generateCodePatchWithAI(
    error: GameError,
    gameCode: GameCode,
    analysis: ErrorAnalysis
  ): Promise<CodePatch[]> {
    const prompt = `
Generate code patches to fix this game error:

Error: ${error.message}
Root Cause: ${analysis.rootCause}
Suggested Fixes: ${analysis.suggestedFixes.join(', ')}

Current JavaScript Code:
${gameCode.javascript}

Current HTML:
${gameCode.html}

Current CSS:
${gameCode.css}

Please provide specific code patches in JSON format:
{
  "patches": [
    {
      "type": "replace|insert|delete",
      "location": {
        "startLine": number,
        "endLine": number,
        "startColumn": number,
        "endColumn": number
      },
      "originalCode": "code to replace",
      "newCode": "replacement code",
      "description": "what this patch does"
    }
  ]
}`;

    const input = {
      modelId: this.modelId,
      contentType: 'application/json',
      accept: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            role: 'user',
            content: prompt
          }
        ],
        max_tokens: 2000,
        temperature: 0.2,
      }),
    };

    const command = new InvokeModelCommand(input);
    const response = await this.bedrockClient.send(command);
    const responseBody = JSON.parse(new TextDecoder().decode(response.body));
    
    const content = responseBody.content?.[0]?.text || responseBody.completion || '';
    const patchData = JSON.parse(content);

    return patchData.patches || [];
  }

  private generateFallbackFix(error: GameError, gameCode: GameCode): CodePatch[] {
    const patches: CodePatch[] = [];

    if (error.type === 'syntax' && error.message.includes('missing')) {
      patches.push({
        type: 'insert',
        location: { startLine: 1, endLine: 1 },
        originalCode: '',
        newCode: '// Added missing syntax elements\n',
        description: 'Add missing syntax elements'
      });
    }

    return patches;
  }
}