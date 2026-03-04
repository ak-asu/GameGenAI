import {
  BedrockRuntimeClient,
  InvokeModelCommand
} from '@aws-sdk/client-bedrock-runtime';
import { Logger } from '@aws-lambda-powertools/logger';
// import { Tracer } from '@aws-lambda-powertools/tracer';
import { Metrics, MetricUnits } from '@aws-lambda-powertools/metrics';

const logger = new Logger();
// const tracer = new Tracer();
const metrics = new Metrics();

export interface NovaAction {
  id: string;
  name: string;
  description: string;
  parameters: Record<string, any>;
  modelId: string;
  systemPrompt?: string;
  temperature?: number;
  maxTokens?: number;
  topP?: number;
}

export interface ActionExecutionContext {
  sessionId: string;
  userId?: string;
  timestamp: Date;
  metadata?: Record<string, any>;
}

export interface ActionResult {
  actionId: string;
  success: boolean;
  result?: any;
  error?: string;
  executionTime: number;
  tokensUsed?: {
    input: number;
    output: number;
  };
  modelId: string;
  timestamp: Date;
}

export interface ActionMonitoringData {
  actionId: string;
  executionCount: number;
  successRate: number;
  averageExecutionTime: number;
  totalTokensUsed: number;
  lastExecution: Date;
  errorPatterns: string[];
}

/**
 * Nova Act SDK for Action Execution and Monitoring
 * Provides structured action execution with monitoring and observability
 */
export class NovaActSDK {
  private client: BedrockRuntimeClient;
  private actions: Map<string, NovaAction> = new Map();
  private monitoringData: Map<string, ActionMonitoringData> = new Map();

  constructor(region: string = process.env.AWS_REGION || 'us-east-1') {
    this.client = new BedrockRuntimeClient({
      region,
      logger: logger as any,
      retryMode: 'adaptive',
      maxAttempts: 3
    });

    this.initializeDefaultActions();
  }

  /**
   * Register a new action
   */
  registerAction(action: NovaAction): void {
    logger.info('Registering Nova action', {
      actionId: action.id,
      actionName: action.name,
      modelId: action.modelId
    });

    this.actions.set(action.id, action);

    // Initialize monitoring data
    if (!this.monitoringData.has(action.id)) {
      this.monitoringData.set(action.id, {
        actionId: action.id,
        executionCount: 0,
        successRate: 0,
        averageExecutionTime: 0,
        totalTokensUsed: 0,
        lastExecution: new Date(),
        errorPatterns: []
      });
    }

    metrics.addMetric('ActionRegistered', MetricUnits.Count, 1);
  }

  /**
   * Execute an action
   */
  async executeAction(
    actionId: string,
    input: any,
    context: ActionExecutionContext
  ): Promise<ActionResult> {
    const startTime = Date.now();

    logger.info('Executing Nova action', {
      actionId,
      sessionId: context.sessionId,
      userId: context.userId
    });

    const action = this.actions.get(actionId);
    if (!action) {
      const error = `Action not found: ${actionId}`;
      logger.error(error);
      metrics.addMetric('ActionNotFound', MetricUnits.Count, 1);

      return {
        actionId,
        success: false,
        error,
        executionTime: Date.now() - startTime,
        modelId: 'unknown',
        timestamp: new Date()
      };
    }

    try {
      // Prepare the prompt with action parameters and input
      const prompt = this.buildActionPrompt(action, input);

      // Execute the model invocation
      const result = await this.invokeModel(action, prompt);

      const executionTime = Date.now() - startTime;

      // Update monitoring data
      this.updateMonitoringData(actionId, true, executionTime, result.tokensUsed);

      logger.info('Action executed successfully', {
        actionId,
        executionTime,
        tokensUsed: result.tokensUsed
      });

      metrics.addMetric('ActionExecuted', MetricUnits.Count, 1);
      metrics.addMetric('ActionExecutionTime', MetricUnits.Milliseconds, executionTime);

      return {
        actionId,
        success: true,
        result: result.content,
        executionTime,
        tokensUsed: result.tokensUsed,
        modelId: action.modelId,
        timestamp: new Date()
      };

    } catch (error) {
      const executionTime = Date.now() - startTime;
      const errorMessage = error instanceof Error ? error.message : String(error);

      logger.error('Action execution failed', {
        actionId,
        error: errorMessage,
        executionTime
      });

      // Update monitoring data for failure
      this.updateMonitoringData(actionId, false, executionTime);
      this.recordErrorPattern(actionId, errorMessage);

      metrics.addMetric('ActionExecutionError', MetricUnits.Count, 1);

      return {
        actionId,
        success: false,
        error: errorMessage,
        executionTime,
        modelId: action.modelId,
        timestamp: new Date()
      };
    }
  }

  /**
   * Execute multiple actions in parallel
   */
  async executeActionsParallel(
    actionRequests: Array<{
      actionId: string;
      input: any;
      context: ActionExecutionContext;
    }>
  ): Promise<ActionResult[]> {
    logger.info('Executing actions in parallel', {
      actionCount: actionRequests.length
    });

    const promises = actionRequests.map(request =>
      this.executeAction(request.actionId, request.input, request.context)
    );

    const results = await Promise.allSettled(promises);

    return results.map((result, index) => {
      if (result.status === 'fulfilled') {
        return result.value;
      } else {
        return {
          actionId: actionRequests[index].actionId,
          success: false,
          error: result.reason.message,
          executionTime: 0,
          modelId: 'unknown',
          timestamp: new Date()
        };
      }
    });
  }

  /**
   * Execute actions in sequence with dependency management
   */
  async executeActionsSequence(
    actionChain: Array<{
      actionId: string;
      input: any;
      context: ActionExecutionContext;
      dependsOn?: string[]; // Action IDs this action depends on
    }>
  ): Promise<ActionResult[]> {
    logger.info('Executing actions in sequence', {
      chainLength: actionChain.length
    });

    const results: ActionResult[] = [];
    const resultMap = new Map<string, ActionResult>();

    for (const actionRequest of actionChain) {
      // Check dependencies
      if (actionRequest.dependsOn) {
        const dependencyResults = actionRequest.dependsOn.map(depId => resultMap.get(depId));
        const failedDependencies = dependencyResults.filter(result => !result?.success);

        if (failedDependencies.length > 0) {
          const result: ActionResult = {
            actionId: actionRequest.actionId,
            success: false,
            error: 'Dependency execution failed',
            executionTime: 0,
            modelId: 'unknown',
            timestamp: new Date()
          };
          results.push(result);
          resultMap.set(actionRequest.actionId, result);
          continue;
        }

        // Merge dependency results into input
        const dependencyData = dependencyResults
          .filter(result => result?.success)
          .reduce((acc, result) => ({ ...acc, [result!.actionId]: result!.result }), {});

        actionRequest.input = { ...actionRequest.input, dependencies: dependencyData };
      }

      const result = await this.executeAction(
        actionRequest.actionId,
        actionRequest.input,
        actionRequest.context
      );

      results.push(result);
      resultMap.set(actionRequest.actionId, result);
    }

    return results;
  }

  /**
   * Get action monitoring data
   */
  getActionMonitoring(actionId: string): ActionMonitoringData | undefined {
    return this.monitoringData.get(actionId);
  }

  /**
   * Get all monitoring data
   */
  getAllMonitoringData(): Map<string, ActionMonitoringData> {
    return new Map(this.monitoringData);
  }

  /**
   * Get registered actions
   */
  getRegisteredActions(): NovaAction[] {
    return Array.from(this.actions.values());
  }

  /**
   * Health check for Nova Act SDK
   */
  async healthCheck(): Promise<{
    status: 'healthy' | 'degraded' | 'unhealthy';
    registeredActions: number;
    totalExecutions: number;
    overallSuccessRate: number;
    lastCheck: Date;
  }> {
    const monitoringData = Array.from(this.monitoringData.values());
    const totalExecutions = monitoringData.reduce((sum, data) => sum + data.executionCount, 0);
    const totalSuccesses = monitoringData.reduce((sum, data) =>
      sum + (data.executionCount * data.successRate), 0);

    const overallSuccessRate = totalExecutions > 0 ? totalSuccesses / totalExecutions : 0;

    let status: 'healthy' | 'degraded' | 'unhealthy' = 'healthy';
    if (overallSuccessRate < 0.5) status = 'unhealthy';
    else if (overallSuccessRate < 0.8) status = 'degraded';

    return {
      status,
      registeredActions: this.actions.size,
      totalExecutions,
      overallSuccessRate,
      lastCheck: new Date()
    };
  }

  /**
   * Build action prompt from action definition and input
   */
  private buildActionPrompt(action: NovaAction, input: any): string {
    let prompt = action.systemPrompt || '';

    // Add action description
    prompt += `\n\nAction: ${action.name}\nDescription: ${action.description}\n`;

    // Add parameters
    if (Object.keys(action.parameters).length > 0) {
      prompt += '\nParameters:\n';
      for (const [key, value] of Object.entries(action.parameters)) {
        prompt += `- ${key}: ${JSON.stringify(value)}\n`;
      }
    }

    // Add input data
    prompt += `\nInput Data:\n${JSON.stringify(input, null, 2)}\n`;

    return prompt;
  }

  /**
   * Invoke Nova model
   */
  private async invokeModel(action: NovaAction, prompt: string): Promise<{
    content: string;
    tokensUsed?: { input: number; output: number };
  }> {
    const payload = {
      messages: [
        {
          role: 'user' as const,
          content: prompt
        }
      ],
      max_tokens: action.maxTokens || 2000,
      temperature: action.temperature || 0.7,
      top_p: action.topP || 0.9
    };

    const command = new InvokeModelCommand({
      modelId: action.modelId,
      contentType: 'application/json',
      accept: 'application/json',
      body: JSON.stringify(payload)
    });

    const response = await this.client.send(command);
    const result = JSON.parse(new TextDecoder().decode(response.body));

    return {
      content: result.content[0].text,
      tokensUsed: result.usage ? {
        input: result.usage.inputTokens,
        output: result.usage.outputTokens
      } : undefined
    };
  }

  /**
   * Update monitoring data for an action
   */
  private updateMonitoringData(
    actionId: string,
    success: boolean,
    executionTime: number,
    tokensUsed?: { input: number; output: number }
  ): void {
    const data = this.monitoringData.get(actionId);
    if (!data) return;

    data.executionCount += 1;
    data.lastExecution = new Date();

    // Update success rate
    const successCount = Math.round(data.successRate * (data.executionCount - 1)) + (success ? 1 : 0);
    data.successRate = successCount / data.executionCount;

    // Update average execution time
    data.averageExecutionTime = ((data.averageExecutionTime * (data.executionCount - 1)) + executionTime) / data.executionCount;

    // Update token usage
    if (tokensUsed) {
      data.totalTokensUsed += tokensUsed.input + tokensUsed.output;
    }

    this.monitoringData.set(actionId, data);
  }

  /**
   * Record error pattern for analysis
   */
  private recordErrorPattern(actionId: string, errorMessage: string): void {
    const data = this.monitoringData.get(actionId);
    if (!data) return;

    // Extract error pattern (first 100 characters)
    const pattern = errorMessage.substring(0, 100);

    if (!data.errorPatterns.includes(pattern)) {
      data.errorPatterns.push(pattern);

      // Keep only last 10 error patterns
      if (data.errorPatterns.length > 10) {
        data.errorPatterns = data.errorPatterns.slice(-10);
      }
    }

    this.monitoringData.set(actionId, data);
  }

  /**
   * Initialize default actions for game generation
   */
  private initializeDefaultActions(): void {
    // Game Design Action
    this.registerAction({
      id: 'game-design',
      name: 'Game Design Generation',
      description: 'Generate detailed game design from user prompt',
      parameters: {
        complexity: 'medium',
        genre: 'any',
        target_audience: 'general'
      },
      modelId: 'amazon.nova-pro-v1:0',
      systemPrompt: 'You are an expert game designer creating detailed 2D game designs.',
      temperature: 0.8,
      maxTokens: 3000
    });

    // Code Generation Action
    this.registerAction({
      id: 'code-generation',
      name: 'Game Code Generation',
      description: 'Generate HTML5/JavaScript game code from design specification',
      parameters: {
        platform: 'web',
        framework: 'vanilla-js',
        canvas_size: { width: 800, height: 600 }
      },
      modelId: 'amazon.nova-pro-v1:0',
      systemPrompt: 'You are an expert JavaScript game developer creating HTML5 Canvas games.',
      temperature: 0.3,
      maxTokens: 4000
    });

    // Code Optimization Action
    this.registerAction({
      id: 'code-optimization',
      name: 'Game Code Optimization',
      description: 'Optimize game code for performance and quality',
      parameters: {
        target_fps: 60,
        optimization_level: 'balanced'
      },
      modelId: 'amazon.nova-lite-v1:0',
      systemPrompt: 'You are a performance optimization expert for JavaScript games.',
      temperature: 0.2,
      maxTokens: 3000
    });

    // Bug Fixing Action
    this.registerAction({
      id: 'bug-fixing',
      name: 'Game Bug Fixing',
      description: 'Fix bugs and errors in game code',
      parameters: {
        error_types: ['syntax', 'runtime', 'logic'],
        preserve_functionality: true
      },
      modelId: 'amazon.nova-lite-v1:0',
      systemPrompt: 'You are a debugging expert specializing in JavaScript game development.',
      temperature: 0.1,
      maxTokens: 2500
    });

    // Quality Assessment Action
    this.registerAction({
      id: 'quality-assessment',
      name: 'Game Quality Assessment',
      description: 'Assess game code quality and provide recommendations',
      parameters: {
        assessment_criteria: ['performance', 'maintainability', 'user_experience'],
        detail_level: 'comprehensive'
      },
      modelId: 'amazon.nova-lite-v1:0',
      systemPrompt: 'You are a code quality expert evaluating game implementations.',
      temperature: 0.4,
      maxTokens: 2000
    });

    logger.info('Default Nova actions initialized', {
      actionCount: this.actions.size
    });
  }
}

export default NovaActSDK;