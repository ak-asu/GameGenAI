import { BedrockRuntimeClient, InvokeModelCommand } from '@aws-sdk/client-bedrock-runtime';
import { ApiGatewayManagementApiClient, PostToConnectionCommand } from '@aws-sdk/client-apigatewaymanagementapi';
import {
  GameCode,
  GameError,
  PerformanceMetrics,
  ErrorAnalysis,
  CodePatch
} from './types';
import { BaseAgent, AgentContext, AgentResponse } from './orchestrator/types';

export interface RuntimeError {
  timestamp: number;
  type: 'javascript' | 'unhandledrejection' | 'performance' | 'memory';
  message: string;
  filename?: string;
  lineno?: number;
  colno?: number;
  error?: any;
  stack?: string;
  sessionId: string;
  gameId: string;
}

export interface PerformanceAlert {
  timestamp: number;
  type: 'fps_drop' | 'memory_leak' | 'high_latency';
  value: number;
  threshold: number;
  sessionId: string;
  gameId: string;
}

export interface MonitoringSession {
  sessionId: string;
  gameId: string;
  connectionId: string;
  startTime: number;
  isActive: boolean;
  errorCount: number;
  lastActivity: number;
  performanceBaseline: PerformanceMetrics;
}

export class RuntimeMonitorAgent implements BaseAgent {
  public readonly name = 'monitor';
  public readonly version = '1.0.0';
  
  private bedrockClient: BedrockRuntimeClient;
  private apiGatewayClient: ApiGatewayManagementApiClient | null = null;
  private modelId = 'amazon.nova-lite-v1:0'; // Using Nova Lite for lightweight monitoring
  private activeSessions = new Map<string, MonitoringSession>();
  private errorBuffer = new Map<string, RuntimeError[]>();
  private performanceThresholds = {
    minFrameRate: 30,
    maxMemoryUsage: 100 * 1024 * 1024, // 100MB
    maxInputLatency: 100, // 100ms
    maxRenderTime: 16.67 // ~60fps
  };

  constructor(region: string = 'us-east-1', websocketEndpoint?: string) {
    this.bedrockClient = new BedrockRuntimeClient({ region });
    
    if (websocketEndpoint) {
      this.apiGatewayClient = new ApiGatewayManagementApiClient({
        endpoint: websocketEndpoint
      });
    }
  }

  async initialize(config?: any): Promise<void> {
    // Initialize monitoring configuration
    if (config?.websocketEndpoint && !this.apiGatewayClient) {
      this.apiGatewayClient = new ApiGatewayManagementApiClient({
        endpoint: config.websocketEndpoint
      });
    }
  }

  async process(input: any, context: AgentContext): Promise<AgentResponse> {
    const startTime = Date.now();
    
    try {
      context.logger.info('Starting runtime monitoring setup', {
        sessionId: context.sessionId,
        gameId: context.gameId
      });

      // Initialize monitoring for the game session
      await this.monitorGameplay(
        context.sessionId,
        context.gameId,
        input.connectionId || 'default'
      );

      context.metrics.timing('monitor.setup_duration', Date.now() - startTime);
      context.metrics.increment('monitor.sessions_started', 1);

      return {
        success: true,
        data: {
          monitoringEnabled: true,
          sessionId: context.sessionId,
          gameId: context.gameId,
          thresholds: this.performanceThresholds
        },
        metadata: {
          processingTime: Date.now() - startTime,
          monitoringActive: true
        }
      };
    } catch (error) {
      context.logger.error('Monitor setup failed', error as Error, {
        sessionId: context.sessionId,
        gameId: context.gameId
      });

      context.metrics.increment('monitor.setup_errors', 1);

      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown monitoring error',
        metadata: {
          processingTime: Date.now() - startTime
        }
      };
    }
  }

  async cleanup(): Promise<void> {
    // Stop all active monitoring sessions
    const sessionIds = Array.from(this.activeSessions.keys());
    for (const sessionId of sessionIds) {
      await this.stopMonitoring(sessionId);
    }
    
    this.activeSessions.clear();
    this.errorBuffer.clear();
  }

  /**
   * Start monitoring a game session
   */
  async monitorGameplay(sessionId: string, gameId: string, connectionId: string): Promise<void> {
    console.log(`Starting runtime monitoring for session ${sessionId}, game ${gameId}`);

    const session: MonitoringSession = {
      sessionId,
      gameId,
      connectionId,
      startTime: Date.now(),
      isActive: true,
      errorCount: 0,
      lastActivity: Date.now(),
      performanceBaseline: {
        frameRate: 60,
        memoryUsage: 0,
        loadTime: 0,
        renderTime: 16.67,
        inputLatency: 0
      }
    };

    this.activeSessions.set(sessionId, session);
    this.errorBuffer.set(sessionId, []);

    // Send monitoring initialization message
    await this.sendToConnection(connectionId, {
      type: 'runtimeMonitor',
      status: 'initialized',
      sessionId,
      gameId,
      message: 'Runtime monitoring started'
    });

    // Set up periodic performance checks
    this.schedulePerformanceCheck(sessionId);
  }

  /**
   * Stop monitoring a game session
   */
  async stopMonitoring(sessionId: string): Promise<void> {
    const session = this.activeSessions.get(sessionId);
    if (session) {
      session.isActive = false;
      this.activeSessions.delete(sessionId);
      this.errorBuffer.delete(sessionId);

      await this.sendToConnection(session.connectionId, {
        type: 'runtimeMonitor',
        status: 'stopped',
        sessionId,
        message: 'Runtime monitoring stopped'
      });
    }
  }

  /**
   * Process runtime errors from the frontend
   */
  async processRuntimeError(error: RuntimeError): Promise<void> {
    const session = this.activeSessions.get(error.sessionId);
    if (!session || !session.isActive) {
      console.warn(`Received error for inactive session: ${error.sessionId}`);
      return;
    }

    // Add error to buffer
    const errors = this.errorBuffer.get(error.sessionId) || [];
    errors.push(error);
    this.errorBuffer.set(error.sessionId, errors);

    session.errorCount++;
    session.lastActivity = Date.now();

    console.log(`Runtime error detected in session ${error.sessionId}:`, error);

    // Classify and analyze the error
    const gameError: GameError = this.convertToGameError(error);
    const analysis = await this.detectErrors([gameError]);

    if (analysis.length > 0) {
      const errorAnalysis = analysis[0];
      
      // Send real-time error notification
      await this.sendToConnection(session.connectionId, {
        type: 'runtimeError',
        sessionId: error.sessionId,
        gameId: error.gameId,
        error: gameError,
        analysis: errorAnalysis,
        timestamp: error.timestamp
      });

      // Generate and apply fix if error is critical
      if (errorAnalysis.impact === 'critical' || errorAnalysis.impact === 'high') {
        await this.generateAndApplyFix(error, errorAnalysis, session);
      }
    }
  }

  /**
   * Process performance alerts from the frontend
   */
  async processPerformanceAlert(alert: PerformanceAlert): Promise<void> {
    const session = this.activeSessions.get(alert.sessionId);
    if (!session || !session.isActive) {
      return;
    }

    session.lastActivity = Date.now();

    console.log(`Performance alert in session ${alert.sessionId}:`, alert);

    // Send performance alert to client
    await this.sendToConnection(session.connectionId, {
      type: 'performanceAlert',
      sessionId: alert.sessionId,
      gameId: alert.gameId,
      alert,
      timestamp: alert.timestamp
    });

    // Take corrective action based on alert type
    await this.handlePerformanceAlert(alert, session);
  }

  /**
   * Detect and analyze errors using AI
   */
  async detectErrors(errors: GameError[]): Promise<ErrorAnalysis[]> {
    const analyses: ErrorAnalysis[] = [];

    for (const error of errors) {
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

  /**
   * Generate fix for detected error
   */
  async generateFix(error: ErrorAnalysis): Promise<CodePatch> {
    try {
      return await this.generateFixWithAI(error);
    } catch (aiError) {
      console.error('AI fix generation failed:', aiError);
      return this.generateFallbackFix(error);
    }
  }

  /**
   * Get monitoring statistics for a session
   */
  getSessionStats(sessionId: string): any {
    const session = this.activeSessions.get(sessionId);
    const errors = this.errorBuffer.get(sessionId) || [];

    if (!session) {
      return null;
    }

    return {
      sessionId,
      gameId: session.gameId,
      uptime: Date.now() - session.startTime,
      errorCount: session.errorCount,
      lastActivity: session.lastActivity,
      isActive: session.isActive,
      recentErrors: errors.slice(-10), // Last 10 errors
      performanceBaseline: session.performanceBaseline
    };
  }

  private convertToGameError(runtimeError: RuntimeError): GameError {
    let errorType: 'syntax' | 'runtime' | 'logic' | 'performance';
    let severity: 'low' | 'medium' | 'high' | 'critical';

    switch (runtimeError.type) {
      case 'javascript':
        errorType = 'runtime';
        severity = runtimeError.message.includes('TypeError') || runtimeError.message.includes('ReferenceError') ? 'high' : 'medium';
        break;
      case 'unhandledrejection':
        errorType = 'runtime';
        severity = 'high';
        break;
      case 'performance':
        errorType = 'performance';
        severity = 'medium';
        break;
      case 'memory':
        errorType = 'performance';
        severity = 'high';
        break;
      default:
        errorType = 'runtime';
        severity = 'medium';
    }

    return {
      type: errorType,
      severity,
      message: runtimeError.message,
      location: {
        line: runtimeError.lineno,
        column: runtimeError.colno,
        file: runtimeError.filename
      },
      stackTrace: runtimeError.stack,
      context: `Session: ${runtimeError.sessionId}, Game: ${runtimeError.gameId}`
    };
  }

  private async analyzeErrorWithAI(error: GameError): Promise<ErrorAnalysis> {
    const prompt = `
Analyze this runtime game error and provide a detailed analysis:

Error Type: ${error.type}
Severity: ${error.severity}
Message: ${error.message}
Location: Line ${error.location?.line}, Column ${error.location?.column}
Stack Trace: ${error.stackTrace || 'Not available'}
Context: ${error.context || 'Not available'}

This is a runtime error that occurred during gameplay. Please provide:
1. Root cause analysis focusing on common JavaScript/Canvas game issues
2. Impact assessment on gameplay experience
3. Fix complexity estimation
4. Suggested fixes (up to 3 specific solutions)
5. Related error patterns to watch for

Respond in JSON format:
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
    let impact: 'low' | 'medium' | 'high' | 'critical' = error.severity;
    let fixComplexity: 'simple' | 'moderate' | 'complex' = 'moderate';
    let suggestedFixes: string[] = [];

    if (error.message.includes('undefined') || error.message.includes('null')) {
      suggestedFixes = [
        'Add null/undefined checks before accessing properties',
        'Initialize variables with default values',
        'Use optional chaining (?.) for safe property access'
      ];
    } else if (error.message.includes('canvas') || error.message.includes('context')) {
      suggestedFixes = [
        'Ensure canvas element exists before getting context',
        'Check if context is valid before drawing operations',
        'Add error handling for canvas operations'
      ];
    } else if (error.message.includes('function') || error.message.includes('method')) {
      suggestedFixes = [
        'Check if function exists before calling',
        'Verify object has the required method',
        'Add try-catch around function calls'
      ];
    }

    return {
      errorType: error.type,
      rootCause: `Runtime error: ${error.message}`,
      impact,
      fixComplexity,
      suggestedFixes,
      relatedErrors: []
    };
  }

  private async generateFixWithAI(error: ErrorAnalysis): Promise<CodePatch> {
    const prompt = `
Generate a specific code patch to fix this runtime error:

Error Type: ${error.errorType}
Root Cause: ${error.rootCause}
Impact: ${error.impact}
Suggested Fixes: ${error.suggestedFixes.join(', ')}

Please provide a specific code patch that can be applied as a hot-fix during runtime.
Focus on JavaScript/Canvas game code patterns.

Respond in JSON format:
{
  "type": "replace|insert|delete",
  "location": {
    "startLine": number,
    "endLine": number,
    "startColumn": number,
    "endColumn": number
  },
  "originalCode": "code to replace (if applicable)",
  "newCode": "replacement or new code",
  "description": "what this patch does"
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
        max_tokens: 1500,
        temperature: 0.2,
      }),
    };

    const command = new InvokeModelCommand(input);
    const response = await this.bedrockClient.send(command);
    const responseBody = JSON.parse(new TextDecoder().decode(response.body));
    
    const content = responseBody.content?.[0]?.text || responseBody.completion || '';
    const patchData = JSON.parse(content);

    return {
      type: patchData.type,
      location: patchData.location,
      originalCode: patchData.originalCode || '',
      newCode: patchData.newCode,
      description: patchData.description
    };
  }

  private generateFallbackFix(error: ErrorAnalysis): CodePatch {
    let newCode = '';
    let description = '';

    if (error.rootCause.includes('undefined') || error.rootCause.includes('null')) {
      newCode = `
// Added null/undefined safety check
if (typeof variable !== 'undefined' && variable !== null) {
  // Original code here
}`;
      description = 'Add null/undefined safety check';
    } else if (error.rootCause.includes('canvas')) {
      newCode = `
// Added canvas safety check
if (canvas && canvas.getContext) {
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Original canvas operations here
  }
}`;
      description = 'Add canvas context safety check';
    } else {
      newCode = `
// Added try-catch for error handling
try {
  // Original code here
} catch (error) {
  console.warn('Runtime error handled:', error);
}`;
      description = 'Add try-catch error handling';
    }

    return {
      type: 'replace',
      location: { startLine: 1, endLine: 1 },
      originalCode: '',
      newCode,
      description
    };
  }

  private async generateAndApplyFix(
    runtimeError: RuntimeError,
    analysis: ErrorAnalysis,
    session: MonitoringSession
  ): Promise<void> {
    try {
      const fix = await this.generateFix(analysis);
      
      // Send hot-patch to client
      await this.sendToConnection(session.connectionId, {
        type: 'hotPatch',
        sessionId: runtimeError.sessionId,
        gameId: runtimeError.gameId,
        patch: fix,
        analysis,
        timestamp: Date.now()
      });

      console.log(`Hot-patch generated for session ${runtimeError.sessionId}:`, fix);
    } catch (error) {
      console.error('Failed to generate fix:', error);
      
      await this.sendToConnection(session.connectionId, {
        type: 'fixGenerationFailed',
        sessionId: runtimeError.sessionId,
        gameId: runtimeError.gameId,
        error: error instanceof Error ? error.message : 'Unknown error',
        timestamp: Date.now()
      });
    }
  }

  private async handlePerformanceAlert(alert: PerformanceAlert, session: MonitoringSession): Promise<void> {
    let recommendation = '';

    switch (alert.type) {
      case 'fps_drop':
        recommendation = 'Consider reducing visual complexity or optimizing render loop';
        break;
      case 'memory_leak':
        recommendation = 'Check for unreleased resources or circular references';
        break;
      case 'high_latency':
        recommendation = 'Optimize input handling or reduce computation in event handlers';
        break;
    }

    await this.sendToConnection(session.connectionId, {
      type: 'performanceRecommendation',
      sessionId: alert.sessionId,
      gameId: alert.gameId,
      recommendation,
      alert,
      timestamp: Date.now()
    });
  }

  private schedulePerformanceCheck(sessionId: string): void {
    const checkInterval = 5000; // Check every 5 seconds
    
    const performCheck = () => {
      const session = this.activeSessions.get(sessionId);
      if (!session || !session.isActive) {
        return; // Stop checking if session is inactive
      }

      // Schedule next check
      setTimeout(performCheck, checkInterval);
    };

    setTimeout(performCheck, checkInterval);
  }

  private async sendToConnection(connectionId: string, data: any): Promise<void> {
    if (!this.apiGatewayClient) {
      console.warn('WebSocket client not configured, cannot send message');
      return;
    }

    try {
      const command = new PostToConnectionCommand({
        ConnectionId: connectionId,
        Data: JSON.stringify(data),
      });

      await this.apiGatewayClient.send(command);
      console.log(`Runtime monitor message sent to connection ${connectionId}:`, data.type);
    } catch (error) {
      console.error(`Failed to send message to connection ${connectionId}:`, error);
      
      // If connection is stale, mark session as inactive
      if ((error as any).statusCode === 410) {
        const session = this.activeSessions.get(data.sessionId);
        if (session) {
          session.isActive = false;
        }
      }
    }
  }
}