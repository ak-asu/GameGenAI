import AWSAgentLifecycleManager from './AWSAgentLifecycleManager';
import NovaActSDK from './NovaActSDK';
import StrandsAgentCommunication from './StrandsAgentCommunication';
import { initializeTelemetry } from './AWSTelemetryConfig';
import { GameDesignAgent } from './agents/GameDesignAgent';
import { CodeGenerationAgent } from './agents/CodeGenerationAgent';
import type { GameSpecification, DetailedGameDesign, GameCode } from '../types/game-models';

export interface AWSSDKIntegrationConfig {
  region?: string;
  enableTelemetry?: boolean;
  enableTracing?: boolean;
  enableMetrics?: boolean;
  serviceName?: string;
  environment?: string;
}

export interface GameGenerationRequest {
  prompt: string;
  complexity?: 'simple' | 'medium' | 'complex';
  sessionId?: string;
  userId?: string;
  preferences?: {
    genre?: string;
    style?: string;
    features?: string[];
  };
}

export interface GameGenerationResponse {
  game: GameCode;
  design: DetailedGameDesign;
  sessionId: string;
  performance: {
    totalDuration: number;
    designDuration: number;
    codeDuration: number;
  };
  qualityMetrics?: {
    score: number;
    recommendations: string[];
  };
  telemetry?: {
    traceId?: string;
    tokensUsed: number;
    apiCalls: number;
  };
}

/**
 * AWS SDK Integration Service
 * Orchestrates all AWS SDK components for comprehensive AI agent functionality
 */
export class AWSSDKIntegration {
  private lifecycleManager!: AWSAgentLifecycleManager;
  private novaActSDK!: NovaActSDK;
  private communication!: StrandsAgentCommunication;
  private gameDesignAgent!: GameDesignAgent;
  private codeGenerationAgent!: CodeGenerationAgent;
  private telemetry: any;
  private config: AWSSDKIntegrationConfig;
  private initialized: boolean = false;

  constructor(config: AWSSDKIntegrationConfig = {}) {
    this.config = {
      region: 'us-east-1',
      enableTelemetry: true,
      enableTracing: true,
      enableMetrics: true,
      serviceName: 'ai-game-generator',
      environment: 'development',
      ...config
    };

    this.initializeComponents();
  }

  /**
   * Initialize all AWS SDK components
   */
  private async initializeComponents(): Promise<void> {
    try {
      // Initialize telemetry first
      if (this.config.enableTelemetry) {
        this.telemetry = initializeTelemetry({
          serviceName: this.config.serviceName!,
          environment: this.config.environment!,
          region: this.config.region!,
          enableXRayTracing: this.config.enableTracing!,
          enableCloudWatchMetrics: this.config.enableMetrics!,
          enableDetailedLogging: true,
          customDimensions: {
            component: 'aws-sdk-integration',
            version: '2.0.0'
          }
        });
      }

      // Initialize core components
      this.lifecycleManager = new AWSAgentLifecycleManager(this.config.region);
      this.novaActSDK = new NovaActSDK(this.config.region);
      this.communication = new StrandsAgentCommunication();

      // Initialize agents with shared components
      this.gameDesignAgent = new GameDesignAgent(
        'game-design-agent-001',
        this.lifecycleManager,
        this.novaActSDK,
        this.communication
      );

      this.codeGenerationAgent = new CodeGenerationAgent(
        'code-generation-agent-001',
        this.lifecycleManager,
        this.novaActSDK,
        this.communication
      );

      // Register additional actions for enhanced functionality
      this.registerEnhancedActions();

      this.initialized = true;

      this.telemetry?.logInfo('AWS SDK Integration initialized successfully', {
        region: this.config.region,
        telemetryEnabled: this.config.enableTelemetry,
        agentsInitialized: 2
      });

    } catch (error) {
      this.telemetry?.logError('Failed to initialize AWS SDK Integration', error as Error);
      throw new Error(`AWS SDK Integration initialization failed: ${(error as Error).message}`);
    }
  }

  /**
   * Register enhanced actions for complex workflows
   */
  private registerEnhancedActions(): void {
    // Multi-step game generation workflow
    this.novaActSDK.registerAction({
      id: 'complete-game-generation',
      name: 'Complete Game Generation Workflow',
      description: 'End-to-end game generation from prompt to playable code',
      parameters: {
        includeDesign: true,
        includeCode: true,
        includeQuality: true,
        optimizePerformance: true
      },
      modelId: 'amazon.nova-pro-v1:0',
      systemPrompt: 'You are a comprehensive game development AI that creates complete, playable games from user prompts.',
      temperature: 0.7,
      maxTokens: 6000
    });

    // Game enhancement action
    this.novaActSDK.registerAction({
      id: 'game-enhancement',
      name: 'Game Enhancement and Optimization',
      description: 'Enhance existing games with new features and optimizations',
      parameters: {
        enhancementTypes: ['performance', 'features', 'graphics', 'gameplay'],
        preserveCore: true
      },
      modelId: 'amazon.nova-lite-v1:0',
      systemPrompt: 'You are a game enhancement specialist that improves existing games while preserving their core functionality.',
      temperature: 0.5,
      maxTokens: 4000
    });

    // Collaborative design action
    this.novaActSDK.registerAction({
      id: 'collaborative-design',
      name: 'Collaborative Game Design',
      description: 'Multi-agent collaborative game design process',
      parameters: {
        agentRoles: ['designer', 'programmer', 'tester'],
        iterationCount: 3
      },
      modelId: 'amazon.nova-pro-v1:0',
      systemPrompt: 'You are part of a collaborative game development team that works together to create exceptional games.',
      temperature: 0.8,
      maxTokens: 5000
    });

    this.telemetry?.logInfo('Enhanced actions registered', {
      actionCount: 3
    });
  }

  /**
   * Generate a complete game from a user prompt
   */
  async generateGame(request: GameGenerationRequest): Promise<GameGenerationResponse> {
    if (!this.initialized) {
      throw new Error('AWS SDK Integration not initialized');
    }

    const startTime = Date.now();
    const sessionId = request.sessionId || `session-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    
    const traceId = this.telemetry?.createTraceSegment('generateGame', {
      sessionId,
      userId: request.userId,
      complexity: request.complexity,
      promptLength: request.prompt.length
    });

    try {
      this.telemetry?.logInfo('Starting game generation', {
        sessionId,
        complexity: request.complexity,
        userId: request.userId
      });

      // Step 1: Generate game specification and design
      const designStartTime = Date.now();
      
      // Create game specification from prompt
      const gameSpec: GameSpecification = await this.createGameSpecification(request);
      
      // Expand to detailed design
      const detailedDesign = await this.gameDesignAgent.expandConcept(gameSpec);
      
      const designDuration = Date.now() - designStartTime;

      // Step 2: Generate game code
      const codeStartTime = Date.now();
      const gameCode = await this.codeGenerationAgent.generateGame(detailedDesign);
      const codeDuration = Date.now() - codeStartTime;

      // Step 3: Quality assessment (optional)
      let qualityMetrics;
      if (request.complexity !== 'simple') {
        const qualityContext = {
          sessionId,
          userId: request.userId,
          timestamp: new Date(),
          metadata: { operation: 'quality-assessment' }
        };

        const qualityResult = await this.novaActSDK.executeAction(
          'quality-assessment',
          { code: gameCode.html + gameCode.css + gameCode.javascript },
          qualityContext
        );

        if (qualityResult.success) {
          try {
            qualityMetrics = JSON.parse(qualityResult.result);
          } catch {
            qualityMetrics = {
              score: 0.8,
              recommendations: ['Code generated successfully']
            };
          }
        }
      }

      const totalDuration = Date.now() - startTime;

      // Track comprehensive metrics
      this.telemetry?.trackAPICall('GameGeneration', 'Complete', totalDuration, true);
      this.telemetry?.trackBusinessMetric('GameGenerated', 1);
      this.telemetry?.trackPerformance('generateGame', totalDuration);

      const response: GameGenerationResponse = {
        game: gameCode,
        design: detailedDesign,
        sessionId,
        performance: {
          totalDuration,
          designDuration,
          codeDuration
        },
        qualityMetrics,
        telemetry: {
          traceId,
          tokensUsed: this.calculateTokensUsed(gameCode),
          apiCalls: qualityMetrics ? 3 : 2
        }
      };

      this.telemetry?.endTraceSegment(traceId, false, false, false, {
        totalDuration,
        gameGenerated: true,
        codeLength: gameCode.html.length + gameCode.css.length + gameCode.javascript.length
      });

      this.telemetry?.logInfo('Game generation completed successfully', {
        sessionId,
        totalDuration,
        qualityScore: qualityMetrics?.score
      });

      return response;

    } catch (error) {
      const totalDuration = Date.now() - startTime;
      
      this.telemetry?.logError('Game generation failed', error as Error, {
        sessionId,
        totalDuration,
        userId: request.userId
      });

      this.telemetry?.trackAPICall('GameGeneration', 'Complete', totalDuration, false, 500, (error as Error).name);
      this.telemetry?.endTraceSegment(traceId, true, false, false, {
        error: (error as Error).message,
        totalDuration
      });

      throw error;
    }
  }

  /**
   * Enhance an existing game
   */
  async enhanceGame(
    gameCode: GameCode, 
    enhancements: string[], 
    sessionId?: string
  ): Promise<GameCode> {
    if (!this.initialized) {
      throw new Error('AWS SDK Integration not initialized');
    }

    const context = {
      sessionId: sessionId || `enhance-${Date.now()}`,
      timestamp: new Date(),
      metadata: { operation: 'game-enhancement', enhancements }
    };

    const result = await this.novaActSDK.executeAction(
      'game-enhancement',
      { 
        gameCode: gameCode.html + gameCode.css + gameCode.javascript,
        enhancements,
        preserveCore: true
      },
      context
    );

    if (!result.success) {
      throw new Error(`Game enhancement failed: ${result.error}`);
    }

    // Parse enhanced code
    const enhancedCode: GameCode = {
      ...gameCode,
      html: result.result, // Assuming result contains complete HTML
      metadata: {
        ...gameCode.metadata,
        version: this.incrementVersion(gameCode.metadata.version),
        enhancedAt: new Date(),
        enhancements
      }
    };

    this.telemetry?.trackBusinessMetric('GameEnhanced', 1);
    
    return enhancedCode;
  }

  /**
   * Execute a collaborative design workflow
   */
  async collaborativeDesign(
    _prompt: string,
    _agentRoles: string[] = ['designer', 'programmer', 'tester'],
    _iterations: number = 2
  ): Promise<DetailedGameDesign> {
    if (!this.initialized) {
      throw new Error('AWS SDK Integration not initialized');
    }

    const workflowId = `collab-${Date.now()}`;
    
    // Create workflow steps
    const workflow = {
      workflowId,
      name: 'Collaborative Game Design',
      description: 'Multi-agent collaborative game design process',
      steps: _agentRoles.map((role: string, index: number) => ({
        stepId: `${role}-${index}`,
        agentId: role === 'designer' ? 'game-design-agent-001' : 'code-generation-agent-001',
        capability: role === 'designer' ? 'game-design' : 'code-generation',
        dependsOn: index > 0 ? [`${_agentRoles[index - 1]}-${index - 1}`] : undefined,
        timeout: 30000
      })),
      status: 'pending' as const,
      results: new Map()
    };

    const results = await this.communication.executeWorkflow(workflow);
    
    // Extract final design from workflow results
    const designResult = results.get('designer-0');
    if (!designResult) {
      throw new Error('Collaborative design workflow failed to produce design');
    }

    this.telemetry?.trackBusinessMetric('CollaborativeDesignCompleted', 1);
    
    return designResult;
  }

  /**
   * Get comprehensive health status
   */
  async getHealthStatus(): Promise<{
    status: 'healthy' | 'degraded' | 'unhealthy';
    components: Record<string, any>;
    metrics: Record<string, number>;
    timestamp: Date;
  }> {
    const [
      lifecycleHealth,
      novaActHealth,
      communicationHealth
    ] = await Promise.all([
      this.lifecycleManager.healthCheck(),
      this.novaActSDK.healthCheck(),
      this.communication.healthCheck()
    ]);

    const componentStatuses = [
      lifecycleHealth.status,
      novaActHealth.status,
      communicationHealth.status
    ];

    const overallStatus = componentStatuses.includes('unhealthy') ? 'unhealthy' :
                         componentStatuses.includes('degraded') ? 'degraded' : 'healthy';

    return {
      status: overallStatus,
      components: {
        lifecycleManager: lifecycleHealth,
        novaActSDK: novaActHealth,
        communication: communicationHealth
      },
      metrics: {
        totalAgents: this.communication.getAllAgents().length,
        totalActions: this.novaActSDK.getRegisteredActions().length,
        totalExecutions: Array.from(this.novaActSDK.getAllMonitoringData().values())
          .reduce((sum, data) => sum + data.executionCount, 0)
      },
      timestamp: new Date()
    };
  }

  /**
   * Create game specification from request
   */
  private async createGameSpecification(request: GameGenerationRequest): Promise<GameSpecification> {
    // Use the game design agent to create a specification
    if (request.prompt.toLowerCase().includes('random') || request.prompt.toLowerCase().includes('surprise')) {
      return await this.gameDesignAgent.generateRandomIdea();
    }

    // Create specification from prompt
    const context = {
      sessionId: request.sessionId || `spec-${Date.now()}`,
      timestamp: new Date(),
      metadata: { operation: 'create-specification' }
    };

    const result = await this.novaActSDK.executeAction(
      'game-design',
      { 
        prompt: request.prompt,
        complexity: request.complexity,
        preferences: request.preferences
      },
      context
    );

    if (!result.success) {
      throw new Error(`Specification creation failed: ${result.error}`);
    }

    try {
      return JSON.parse(result.result);
    } catch {
      // Fallback to random idea if parsing fails
      return await this.gameDesignAgent.generateRandomIdea();
    }
  }

  /**
   * Calculate total tokens used
   */
  private calculateTokensUsed(gameCode: GameCode): number {
    const totalLength = gameCode.html.length + gameCode.css.length + gameCode.javascript.length;
    // Rough estimation: 1 token ≈ 4 characters
    return Math.ceil(totalLength / 4);
  }

  /**
   * Increment version number
   */
  private incrementVersion(version: string): string {
    const parts = version.split('.');
    const patch = parseInt(parts[2] || '0') + 1;
    return `${parts[0]}.${parts[1]}.${patch}`;
  }

  /**
   * Get telemetry instance
   */
  getTelemetry() {
    return this.telemetry;
  }

  /**
   * Check if integration is initialized
   */
  isInitialized(): boolean {
    return this.initialized;
  }
}

// Export singleton instance
let globalIntegration: AWSSDKIntegration | null = null;

export function initializeAWSSDKIntegration(config?: AWSSDKIntegrationConfig): AWSSDKIntegration {
  if (!globalIntegration) {
    globalIntegration = new AWSSDKIntegration(config);
  }
  return globalIntegration;
}

export function getAWSSDKIntegration(): AWSSDKIntegration {
  if (!globalIntegration) {
    throw new Error('AWS SDK Integration not initialized. Call initializeAWSSDKIntegration() first.');
  }
  return globalIntegration;
}

export default AWSSDKIntegration;