import { 
  BedrockRuntimeClient, 
  InvokeModelCommand,
  InvokeModelCommandInput 
} from '@aws-sdk/client-bedrock-runtime';
import { 
  CloudWatchLogsClient, 
  CreateLogGroupCommand, 
  CreateLogStreamCommand, 
  PutLogEventsCommand 
} from '@aws-sdk/client-cloudwatch-logs';
import { DynamoDBClient, PutItemCommand, GetItemCommand, UpdateItemCommand } from '@aws-sdk/client-dynamodb';
import { v4 as uuidv4 } from 'uuid';
import { WebSocketService } from './WebSocketService';

import {
  AgentSession,
  SessionMemory,
  AgentStep,
  WorkflowConfiguration,
  BaseAgent,
  AgentContext,
  AgentMessage,
  AgentResponse,
  Logger,
  MetricsCollector,
  GamePrompt,
  GameSpecification,
  DetailedGameDesign
} from './types';
import { GameCode, TestResult } from '../types';

export class AgentOrchestrator {
  private bedrockClient: BedrockRuntimeClient;
  private cloudWatchClient: CloudWatchLogsClient;
  private dynamoClient: DynamoDBClient;
  private agents: Map<string, BaseAgent> = new Map();
  private activeSessions: Map<string, AgentSession> = new Map();
  private workflowConfig: WorkflowConfiguration;
  private logger: Logger;
  private metrics: MetricsCollector;
  private webSocketService: WebSocketService;

  constructor(
    region: string = 'us-east-1',
    workflowConfig?: WorkflowConfiguration
  ) {
    this.bedrockClient = new BedrockRuntimeClient({ region });
    this.cloudWatchClient = new CloudWatchLogsClient({ region });
    this.dynamoClient = new DynamoDBClient({ region });
    
    this.workflowConfig = workflowConfig || this.getDefaultWorkflowConfig();
    this.logger = new CloudWatchLogger(this.cloudWatchClient, 'ai-game-generator');
    this.metrics = new CloudWatchMetrics(this.cloudWatchClient, 'AIGameGenerator');
    this.webSocketService = new WebSocketService(process.env.WEBSOCKET_ENDPOINT);
    
    this.initializeLogGroup();
  }

  private async initializeLogGroup(): Promise<void> {
    try {
      await this.cloudWatchClient.send(new CreateLogGroupCommand({
        logGroupName: '/aws/lambda/ai-game-generator-orchestrator'
      }));
    } catch (error: any) {
      if (error.name !== 'ResourceAlreadyExistsException') {
        this.logger.warn('Failed to create log group', { error: error.message });
      }
    }
  }

  public async registerAgent(agent: BaseAgent): Promise<void> {
    await agent.initialize({});
    this.agents.set(agent.name, agent);
    this.logger.info(`Registered agent: ${agent.name} v${agent.version}`);
  }

  public async startGameGeneration(
    prompt: string,
    sessionId: string,
    userId?: string,
    connectionId?: string
  ): Promise<string> {
    const gameId = uuidv4();
    const session = this.createSession(sessionId, gameId, prompt, userId);
    
    // Set up WebSocket connection if provided
    if (connectionId) {
      this.webSocketService.setConnection(connectionId, sessionId);
      session.connectionId = connectionId;
    }
    
    this.activeSessions.set(sessionId, session);
    await this.persistSession(session);
    
    this.logger.info('Starting game generation', { 
      sessionId, 
      gameId, 
      prompt: prompt.substring(0, 100),
      connectionId 
    });
    
    // Start the workflow asynchronously
    this.executeWorkflow(session).catch(error => {
      this.logger.error('Workflow execution failed', error, { sessionId, gameId });
      this.handleWorkflowError(session, error);
    });
    
    return gameId;
  }

  private createSession(
    sessionId: string,
    gameId: string,
    prompt: string,
    userId?: string
  ): AgentSession {
    const memory: SessionMemory = {
      prompt,
      errors: [],
      agentOutputs: {},
      retryCount: 0,
      maxRetries: this.workflowConfig.errorHandling.maxGlobalRetries
    };

    const currentStep: AgentStep = {
      name: 'initialization',
      status: 'pending',
      retryCount: 0
    };

    return {
      sessionId,
      gameId,
      userId,
      status: 'initializing',
      currentStep,
      memory,
      createdAt: new Date(),
      updatedAt: new Date()
    };
  }

  private async executeWorkflow(session: AgentSession): Promise<void> {
    try {
      session.status = 'processing';
      await this.updateSession(session);
      await this.webSocketService.sendProgress('initialization', 'Starting game generation workflow...');

      // Execute workflow steps in sequence
      for (const stepConfig of this.workflowConfig.steps) {
        if (!stepConfig.required && this.shouldSkipStep(stepConfig, session)) {
          continue;
        }

        await this.executeStep(session, stepConfig);
        
        if (session.currentStep.status === 'failed') {
          throw new Error(`Step ${stepConfig.name} failed`);
        }
      }

      session.status = 'completed';
      session.completedAt = new Date();
      await this.updateSession(session);
      
      // Send success message with the generated game
      await this.webSocketService.sendSuccess({
        gameId: session.gameId,
        gameCode: session.memory.gameCode,
        testResults: session.memory.testResults
      });
      
      this.logger.info('Workflow completed successfully', { 
        sessionId: session.sessionId,
        gameId: session.gameId 
      });

    } catch (error: any) {
      await this.handleWorkflowError(session, error);
    }
  }

  private async executeStep(session: AgentSession, stepConfig: any): Promise<void> {
    const step: AgentStep = {
      name: stepConfig.name,
      status: 'running',
      startTime: new Date(),
      retryCount: 0
    };

    session.currentStep = step;
    await this.updateSession(session);

    // Send progress update via WebSocket
    const stepMessages = {
      'prompt': 'Analyzing game prompt...',
      'design': 'Generating game design...',
      'code': 'Generating game code...',
      'test': 'Testing generated game...',
      'monitor': 'Setting up monitoring...'
    };
    
    await this.webSocketService.sendProgress(
      stepConfig.name, 
      stepMessages[stepConfig.name as keyof typeof stepMessages] || `Executing ${stepConfig.name}...`
    );

    this.logger.info(`Executing step: ${stepConfig.name}`, { 
      sessionId: session.sessionId 
    });

    try {
      let result: AgentResponse;
      
      switch (stepConfig.agentType) {
        case 'prompt':
          result = await this.executePromptAgent(session);
          break;
        case 'design':
          result = await this.executeDesignAgent(session);
          break;
        case 'code':
          result = await this.executeCodeAgent(session);
          break;
        case 'test':
          result = await this.executeTestAgent(session);
          break;
        case 'monitor':
          result = await this.executeMonitorAgent(session);
          break;
        default:
          throw new Error(`Unknown agent type: ${stepConfig.agentType}`);
      }

      if (!result.success) {
        throw new Error(result.error || 'Agent execution failed');
      }

      step.status = 'completed';
      step.endTime = new Date();
      step.output = result.data;
      
      // Store agent output in session memory
      session.memory.agentOutputs[stepConfig.name] = result.data;
      
      this.metrics.timing(
        'step.duration',
        step.endTime.getTime() - (step.startTime?.getTime() || 0),
        { step: stepConfig.name }
      );

    } catch (error: any) {
      step.status = 'failed';
      step.error = error.message;
      step.endTime = new Date();
      
      this.logger.error(`Step failed: ${stepConfig.name}`, error, { 
        sessionId: session.sessionId 
      });

      if (stepConfig.retryable && step.retryCount < stepConfig.maxRetries) {
        step.retryCount++;
        await this.delay(this.workflowConfig.errorHandling.retryDelayMs);
        await this.executeStep(session, stepConfig);
      } else {
        session.status = 'error';
        throw error;
      }
    }

    await this.updateSession(session);
  }

  private async executePromptAgent(session: AgentSession): Promise<AgentResponse> {
    const startTime = Date.now();
    
    try {
      const input: InvokeModelCommandInput = {
        modelId: 'amazon.nova-pro-v1:0',
        contentType: 'application/json',
        accept: 'application/json',
        body: JSON.stringify({
          messages: [
            {
              role: 'system',
              content: `You are a game prompt analysis agent. Parse the user's game prompt and extract:
                - Game type/genre
                - Core mechanics
                - Visual aesthetics
                - Control scheme
                - Game rules and objectives
                
                If the prompt is unclear or missing key information, identify what clarification is needed.
                Respond with a JSON object matching the GamePrompt interface.`
            },
            {
              role: 'user',
              content: session.memory.prompt
            }
          ],
          max_tokens: 2000,
          temperature: 0.3
        })
      };

      const command = new InvokeModelCommand(input);
      const response = await this.bedrockClient.send(command);
      const responseBody = JSON.parse(new TextDecoder().decode(response.body));
      
      // Fix: Nova Pro response structure is different
      const responseText = responseBody.output?.message?.content?.[0]?.text || responseBody.content?.[0]?.text || '';
      const gamePrompt: GamePrompt = JSON.parse(responseText);
      
      return {
        success: true,
        data: gamePrompt,
        metadata: {
          processingTime: Date.now() - startTime,
          tokensUsed: responseBody.usage?.total_tokens,
          modelVersion: 'amazon.nova-pro-v1:0'
        }
      };
    } catch (error: any) {
      return {
        success: false,
        error: error.message,
        metadata: {
          processingTime: Date.now() - startTime
        }
      };
    }
  }

  private async executeDesignAgent(session: AgentSession): Promise<AgentResponse> {
    const startTime = Date.now();
    const gamePrompt = session.memory.agentOutputs['prompt'] as GamePrompt;
    
    if (!gamePrompt) {
      return {
        success: false,
        error: 'Game prompt not available from previous step'
      };
    }

    try {
      const input: InvokeModelCommandInput = {
        modelId: 'amazon.nova-pro-v1:0',
        contentType: 'application/json',
        accept: 'application/json',
        body: JSON.stringify({
          messages: [
            {
              role: 'system',
              content: `You are a game design agent. Based on the parsed game prompt, create a detailed game design including:
                - Complete game specification with mechanics, controls, aesthetics
                - Technical architecture with entities, systems, and game loop
                - Implementation plan with canvas size, frame rate, key bindings
                
                Focus on simple 2D browser games that can be implemented with HTML5 Canvas and JavaScript.
                Respond with a JSON object matching the DetailedGameDesign interface.`
            },
            {
              role: 'user',
              content: JSON.stringify(gamePrompt)
            }
          ],
          max_tokens: 4000,
          temperature: 0.4
        })
      };

      const command = new InvokeModelCommand(input);
      const response = await this.bedrockClient.send(command);
      const responseBody = JSON.parse(new TextDecoder().decode(response.body));
      
      // Fix: Nova Pro response structure is different
      const responseText = responseBody.output?.message?.content?.[0]?.text || responseBody.content?.[0]?.text || '';
      const gameDesign: DetailedGameDesign = JSON.parse(responseText);
      session.memory.gameDesign = gameDesign;
      
      return {
        success: true,
        data: gameDesign,
        metadata: {
          processingTime: Date.now() - startTime,
          tokensUsed: responseBody.usage?.total_tokens,
          modelVersion: 'amazon.nova-pro-v1:0'
        }
      };
    } catch (error: any) {
      return {
        success: false,
        error: error.message,
        metadata: {
          processingTime: Date.now() - startTime
        }
      };
    }
  }

  private async executeCodeAgent(session: AgentSession): Promise<AgentResponse> {
    const startTime = Date.now();
    const gameDesign = session.memory.agentOutputs['design'] as DetailedGameDesign;
    
    if (!gameDesign) {
      return {
        success: false,
        error: 'Game design not available from previous step'
      };
    }

    try {
      const input: InvokeModelCommandInput = {
        modelId: 'amazon.nova-pro-v1:0',
        contentType: 'application/json',
        accept: 'application/json',
        body: JSON.stringify({
          messages: [
            {
              role: 'system',
              content: `You are a game code generation agent. Based on the detailed game design, generate complete HTML5/JavaScript game code including:
                - HTML structure with canvas element
                - CSS styling for the game interface
                - JavaScript game logic with proper game loop, entity management, and controls
                
                The game must be fully playable and error-free. Use modern JavaScript features and ensure cross-browser compatibility.
                Respond with a JSON object matching the GameCode interface.`
            },
            {
              role: 'user',
              content: JSON.stringify(gameDesign)
            }
          ],
          max_tokens: 6000,
          temperature: 0.2
        })
      };

      const command = new InvokeModelCommand(input);
      const response = await this.bedrockClient.send(command);
      const responseBody = JSON.parse(new TextDecoder().decode(response.body));
      
      // Fix: Nova Pro response structure is different
      const responseText = responseBody.output?.message?.content?.[0]?.text || responseBody.content?.[0]?.text || '';
      const gameCode: GameCode = JSON.parse(responseText);
      gameCode.metadata = {
        version: '1.0.0',
        generatedAt: new Date(),
        agentVersions: {
          codeAgent: '1.0.0',
          model: 'amazon.nova-pro-v1:0'
        }
      };
      
      session.memory.gameCode = gameCode;
      
      return {
        success: true,
        data: gameCode,
        metadata: {
          processingTime: Date.now() - startTime,
          tokensUsed: responseBody.usage?.total_tokens,
          modelVersion: 'amazon.nova-pro-v1:0'
        }
      };
    } catch (error: any) {
      return {
        success: false,
        error: error.message,
        metadata: {
          processingTime: Date.now() - startTime
        }
      };
    }
  }

  private async executeTestAgent(session: AgentSession): Promise<AgentResponse> {
    const startTime = Date.now();
    const gameCode = session.memory.agentOutputs['code'] as GameCode;
    
    if (!gameCode) {
      return {
        success: false,
        error: 'Game code not available from previous step'
      };
    }

    try {
      // Use the existing TestDebugAgent
      const testAgent = this.agents.get('test');
      if (!testAgent) {
        throw new Error('Test agent not registered');
      }

      const context: AgentContext = {
        sessionId: session.sessionId,
        gameId: session.gameId,
        memory: session.memory,
        logger: this.logger,
        metrics: this.metrics
      };

      const result = await testAgent.process(gameCode, context);
      
      if (result.success) {
        session.memory.testResults = session.memory.testResults || [];
        session.memory.testResults.push(result.data as TestResult);
      }
      
      return result;
    } catch (error: any) {
      return {
        success: false,
        error: error.message,
        metadata: {
          processingTime: Date.now() - startTime
        }
      };
    }
  }

  private async executeMonitorAgent(session: AgentSession): Promise<AgentResponse> {
    const startTime = Date.now();
    
    try {
      // Initialize runtime monitoring for the generated game
      const monitorAgent = this.agents.get('monitor');
      if (!monitorAgent) {
        throw new Error('Monitor agent not registered');
      }

      const context: AgentContext = {
        sessionId: session.sessionId,
        gameId: session.gameId,
        memory: session.memory,
        logger: this.logger,
        metrics: this.metrics
      };

      const result = await monitorAgent.process({
        gameId: session.gameId,
        gameCode: session.memory.gameCode
      }, context);
      
      return result;
    } catch (error: any) {
      return {
        success: false,
        error: error.message,
        metadata: {
          processingTime: Date.now() - startTime
        }
      };
    }
  }

  private shouldSkipStep(stepConfig: any, session: AgentSession): boolean {
    // Skip optional steps based on session state or configuration
    return false;
  }

  private async handleWorkflowError(session: AgentSession, error: Error): Promise<void> {
    session.status = 'error';
    session.memory.errors.push({
      type: 'runtime',
      severity: 'critical',
      message: error.message,
      stackTrace: error.stack
    });
    
    await this.updateSession(session);
    
    // Send error message via WebSocket
    await this.webSocketService.sendError(
      'Game generation failed. Please try again.',
      error.message
    );
    
    this.logger.error('Workflow failed', error, { 
      sessionId: session.sessionId,
      gameId: session.gameId 
    });
    
    this.metrics.increment('workflow.error', 1, { 
      error_type: 'workflow_failure' 
    });
  }

  private async persistSession(session: AgentSession): Promise<void> {
    const item: Record<string, any> = {
      sessionId: { S: session.sessionId },
      gameId: { S: session.gameId },
      status: { S: session.status },
      memory: { S: JSON.stringify(session.memory) },
      currentStep: { S: JSON.stringify(session.currentStep) },
      createdAt: { S: session.createdAt.toISOString() },
      updatedAt: { S: session.updatedAt.toISOString() }
    };

    if (session.userId) {
      item['userId'] = { S: session.userId };
    }

    if (session.connectionId) {
      item['connectionId'] = { S: session.connectionId };
    }

    await this.dynamoClient.send(new PutItemCommand({
      TableName: process.env.SESSIONS_TABLE || 'ai-game-generator-sessions',
      Item: item
    }));
  }

  private async updateSession(session: AgentSession): Promise<void> {
    session.updatedAt = new Date();
    await this.persistSession(session);
    this.activeSessions.set(session.sessionId, session);
  }

  public async getSession(sessionId: string): Promise<AgentSession | null> {
    // Check active sessions first
    const activeSession = this.activeSessions.get(sessionId);
    if (activeSession) {
      return activeSession;
    }

    // Retrieve from DynamoDB
    try {
      const response = await this.dynamoClient.send(new GetItemCommand({
        TableName: process.env.SESSIONS_TABLE || 'ai-game-generator-sessions',
        Key: { sessionId: { S: sessionId } }
      }));

      if (!response.Item) {
        return null;
      }

      const session: AgentSession = {
        sessionId: response.Item.sessionId.S!,
        gameId: response.Item.gameId.S!,
        userId: response.Item.userId?.S,
        connectionId: response.Item.connectionId?.S,
        status: response.Item.status.S as any,
        memory: JSON.parse(response.Item.memory.S!),
        currentStep: JSON.parse(response.Item.currentStep.S!),
        createdAt: new Date(response.Item.createdAt.S!),
        updatedAt: new Date(response.Item.updatedAt.S!)
      };

      this.activeSessions.set(sessionId, session);
      return session;
    } catch (error) {
      this.logger.error('Failed to retrieve session', error as Error, { sessionId });
      return null;
    }
  }

  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  private getDefaultWorkflowConfig(): WorkflowConfiguration {
    return {
      steps: [
        {
          name: 'prompt',
          agentType: 'prompt',
          required: true,
          retryable: true,
          maxRetries: 3,
          timeout: 30000,
          dependencies: [],
          parallelizable: false
        },
        {
          name: 'design',
          agentType: 'design',
          required: true,
          retryable: true,
          maxRetries: 3,
          timeout: 60000,
          dependencies: ['prompt'],
          parallelizable: false
        },
        {
          name: 'code',
          agentType: 'code',
          required: true,
          retryable: true,
          maxRetries: 5,
          timeout: 120000,
          dependencies: ['design'],
          parallelizable: false
        },
        {
          name: 'test',
          agentType: 'test',
          required: true,
          retryable: true,
          maxRetries: 3,
          timeout: 90000,
          dependencies: ['code'],
          parallelizable: false
        },
        {
          name: 'monitor',
          agentType: 'monitor',
          required: false,
          retryable: true,
          maxRetries: 2,
          timeout: 30000,
          dependencies: ['test'],
          parallelizable: false
        }
      ],
      errorHandling: {
        maxGlobalRetries: 3,
        retryDelayMs: 2000,
        fallbackStrategies: {
          'prompt': 'use_template',
          'design': 'simplify_requirements',
          'code': 'use_fallback_template',
          'test': 'skip_advanced_tests'
        },
        criticalErrorThreshold: 5
      },
      monitoring: {
        enableCloudWatch: true,
        logLevel: 'info',
        metricsNamespace: 'AIGameGenerator',
        alertThresholds: {
          'error_rate': 0.1,
          'avg_processing_time': 300000
        }
      },
      timeouts: {
        globalTimeout: 600000, // 10 minutes
        stepTimeouts: {
          'prompt': 30000,
          'design': 60000,
          'code': 120000,
          'test': 90000,
          'monitor': 30000
        },
        heartbeatInterval: 10000
      }
    };
  }
}

// CloudWatch Logger implementation
class CloudWatchLogger implements Logger {
  private client: CloudWatchLogsClient;
  private logGroupName: string;
  private logStreamName: string;

  constructor(client: CloudWatchLogsClient, logGroupName: string) {
    this.client = client;
    this.logGroupName = `/aws/lambda/${logGroupName}`;
    this.logStreamName = `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    this.initializeLogStream();
  }

  private async initializeLogStream(): Promise<void> {
    try {
      await this.client.send(new CreateLogStreamCommand({
        logGroupName: this.logGroupName,
        logStreamName: this.logStreamName
      }));
    } catch (error: any) {
      if (error.name !== 'ResourceAlreadyExistsException') {
        console.warn('Failed to create log stream:', error.message);
      }
    }
  }

  debug(message: string, meta?: any): void {
    this.log('DEBUG', message, meta);
  }

  info(message: string, meta?: any): void {
    this.log('INFO', message, meta);
  }

  warn(message: string, meta?: any): void {
    this.log('WARN', message, meta);
  }

  error(message: string, error?: Error, meta?: any): void {
    const errorMeta = error ? { 
      error: error.message, 
      stack: error.stack,
      ...meta 
    } : meta;
    this.log('ERROR', message, errorMeta);
  }

  private async log(level: string, message: string, meta?: any): Promise<void> {
    const logEvent = {
      timestamp: Date.now(),
      message: JSON.stringify({
        level,
        message,
        meta,
        timestamp: new Date().toISOString()
      })
    };

    try {
      await this.client.send(new PutLogEventsCommand({
        logGroupName: this.logGroupName,
        logStreamName: this.logStreamName,
        logEvents: [logEvent]
      }));
    } catch (error) {
      console.error('Failed to write to CloudWatch:', error);
      // Fallback to console logging
      console.log(`[${level}] ${message}`, meta);
    }
  }
}

// CloudWatch Metrics implementation
class CloudWatchMetrics implements MetricsCollector {
  private client: CloudWatchLogsClient;
  private namespace: string;

  constructor(client: CloudWatchLogsClient, namespace: string) {
    this.client = client;
    this.namespace = namespace;
  }

  increment(metric: string, value: number = 1, tags?: Record<string, string>): void {
    this.publishMetric(metric, value, 'Count', tags);
  }

  gauge(metric: string, value: number, tags?: Record<string, string>): void {
    this.publishMetric(metric, value, 'None', tags);
  }

  timing(metric: string, duration: number, tags?: Record<string, string>): void {
    this.publishMetric(metric, duration, 'Milliseconds', tags);
  }

  histogram(metric: string, value: number, tags?: Record<string, string>): void {
    this.publishMetric(metric, value, 'None', tags);
  }

  private publishMetric(
    name: string, 
    value: number, 
    unit: string, 
    tags?: Record<string, string>
  ): void {
    // In a real implementation, this would use CloudWatch Metrics API
    // For now, we'll log the metrics
    const metricData = {
      namespace: this.namespace,
      name,
      value,
      unit,
      tags,
      timestamp: new Date().toISOString()
    };
    
    console.log('METRIC:', JSON.stringify(metricData));
  }
}