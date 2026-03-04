import { BedrockRuntimeClient, InvokeModelCommand } from '@aws-sdk/client-bedrock-runtime';
import { bedrockRuntimeClient, BEDROCK_MODELS } from '../../config/aws-config';
import AWSAgentLifecycleManager from '../AWSAgentLifecycleManager';
import NovaActSDK from '../NovaActSDK';
import StrandsAgentCommunication from '../StrandsAgentCommunication';
import { getTelemetry } from '../AWSTelemetryConfig';
import { autonomousSystem } from '../autonomous';
import type { 
  GameDesignAgent as IGameDesignAgent, 
  BaseAgent 
} from '../../types/agent-models';
import type { 
  GameSpecification,
  DetailedGameDesign,
  GameMechanic,
  ControlScheme,
  AestheticStyle,
  GameObjective,
  TechnicalConstraint
} from '../../types/game-models';

// Game template interface for RAG system
interface GameTemplate {
  id: string;
  name: string;
  genre: string;
  mechanics: string[];
  complexity: 'simple' | 'medium' | 'complex';
  description: string;
  codeStructure: {
    entities: string[];
    systems: string[];
    gameLoop: string;
  };
}

export class GameDesignAgent implements IGameDesignAgent {
  public readonly agentId: string;
  public readonly version: string;
  public readonly model: string;
  public status: BaseAgent['status'] = 'idle';

  private client: BedrockRuntimeClient;
  private gameTemplates: GameTemplate[];
  // private lifecycleManager: AWSAgentLifecycleManager;
  private novaActSDK: NovaActSDK;
  private communication: StrandsAgentCommunication;
  private telemetry: any;

  constructor(
    agentId: string = 'game-design-agent-001',
    lifecycleManager?: AWSAgentLifecycleManager,
    novaActSDK?: NovaActSDK,
    communication?: StrandsAgentCommunication
  ) {
    this.agentId = agentId;
    this.version = '2.0.0'; // Updated version for AWS SDK integration
    this.model = BEDROCK_MODELS.NOVA_PRO;
    this.client = bedrockRuntimeClient;
    this.gameTemplates = this.initializeGameTemplates();
    
    // Initialize AWS SDK components
    // this.lifecycleManager = lifecycleManager || new AWSAgentLifecycleManager();
    // Suppress unused parameter warning
    if (lifecycleManager) { /* unused */ }
    this.novaActSDK = novaActSDK || new NovaActSDK();
    this.communication = communication || new StrandsAgentCommunication();
    
    try {
      this.telemetry = getTelemetry();
    } catch {
      // Telemetry not initialized, will work without it
      this.telemetry = null;
    }
    
    this.initializeAgent();
  }

  async expandConcept(spec: GameSpecification): Promise<DetailedGameDesign> {
    const startTime = Date.now();
    this.status = 'processing';
    
    // Create reasoning chain for autonomous decision-making
    const reasoningChain = autonomousSystem.createReasoningChain(
      this.agentId,
      'expandConcept',
      { spec, startTime }
    );
    
    // Track performance and create trace
    const segmentId = this.telemetry?.createTraceSegment('expandConcept', {
      agentId: this.agentId,
      specTitle: spec.title,
      specGenre: spec.genre,
      reasoningChainId: reasoningChain?.id
    });
    
    try {
      // Add reasoning step for template selection
      if (reasoningChain) {
        await autonomousSystem.getReasoningChain().addStep(
          reasoningChain.id,
          'Select relevant game templates',
          { spec },
          async (_input, _context) => {
            const relevantTemplates = await this.retrieveRelevantTemplates(spec);
            return {
              output: relevantTemplates,
              reasoning: `Selected ${relevantTemplates.length} relevant templates based on genre '${spec.genre}' and mechanics`,
              confidence: 0.8
            };
          }
        );
      }

      // Use Nova Act SDK for structured execution
      const context = {
        sessionId: `session-${Date.now()}`,
        timestamp: new Date(),
        metadata: { agentId: this.agentId, operation: 'expandConcept', reasoningChainId: reasoningChain?.id }
      };

      // Execute game design action
      const designResult = await this.novaActSDK.executeAction(
        'game-design',
        { specification: spec },
        context
      );

      if (!designResult.success) {
        throw new Error(designResult.error || 'Game design action failed');
      }

      // Parse and validate the design
      let design: DetailedGameDesign;
      try {
        design = JSON.parse(designResult.result);
      } catch {
        // Fallback to traditional method if parsing fails
        const relevantTemplates = await this.retrieveRelevantTemplates(spec);
        design = await this.generateDetailedDesign(spec, relevantTemplates);
      }
      
      // Optimize for 2D simplicity
      const optimizedDesign = await this.optimizeForSimplicity(design);
      
      const duration = Date.now() - startTime;
      
      // Complete reasoning chain
      if (reasoningChain) {
        autonomousSystem.getReasoningChain().completeChain(reasoningChain.id, optimizedDesign);
        autonomousSystem.getDecisionLogger().logDecisionFromChain(reasoningChain);
      }

      // Log autonomous decision
      autonomousSystem.logDecision(
        this.agentId,
        'expandConcept',
        spec,
        optimizedDesign,
        `Expanded game concept '${spec.title}' with ${optimizedDesign.architecture?.entities?.length || 0} entities`,
        0.85,
        duration,
        { genre: spec.genre, mechanicsCount: spec.mechanics?.length || 0 }
      );

      // Process performance metrics
      await autonomousSystem.processPerformanceMetrics(this.agentId, {
        generationTime: duration,
        successRate: 1.0,
        errorRate: 0.0,
        averageFrameRate: 60,
        memoryUsage: JSON.stringify(optimizedDesign).length,
        cacheHitRate: 0.8,
        timestamp: new Date()
      });
      
      // Track metrics
      this.telemetry?.trackPerformance('expandConcept', duration);
      this.telemetry?.trackBusinessMetric('GameDesignGenerated', 1);
      this.telemetry?.endTraceSegment(segmentId, false, false, false, {
        designComplexity: optimizedDesign.architecture?.entities?.length || 0,
        duration,
        reasoningChainId: reasoningChain?.id
      });
      
      this.status = 'idle';
      return optimizedDesign;
    } catch (error) {
      const duration = Date.now() - startTime;
      
      this.status = 'error';

      // Process error through autonomous system
      await autonomousSystem.processError(error as Error, {
        agentId: this.agentId,
        operation: 'expandConcept',
        spec,
        duration,
        gameBreaking: true
      });

      // Log failed decision
      autonomousSystem.logDecision(
        this.agentId,
        'expandConcept',
        spec,
        null,
        `Failed to expand game concept: ${(error as Error).message}`,
        0.1,
        duration,
        { error: (error as Error).message }
      );

      // Process performance metrics for failure
      await autonomousSystem.processPerformanceMetrics(this.agentId, {
        generationTime: duration,
        successRate: 0.0,
        errorRate: 1.0,
        averageFrameRate: 0,
        memoryUsage: 0,
        cacheHitRate: 0.0,
        timestamp: new Date()
      });
      
      this.telemetry?.logError('Error expanding game concept', error as Error, {
        agentId: this.agentId,
        specTitle: spec.title,
        duration
      });
      this.telemetry?.trackBusinessMetric('GameDesignError', 1);
      this.telemetry?.endTraceSegment(segmentId, true, false, false, {
        error: (error as Error).message,
        duration
      });
      
      throw new Error('Failed to expand game concept');
    }
  }

  async generateRandomIdea(): Promise<GameSpecification> {
    const startTime = Date.now();
    this.status = 'processing';
    
    const segmentId = this.telemetry?.createTraceSegment('generateRandomIdea', {
      agentId: this.agentId
    });
    
    try {
      // Register a custom action for random idea generation if not exists
      const randomIdeaAction = {
        id: 'random-idea-generation',
        name: 'Random Game Idea Generation',
        description: 'Generate completely random and creative 2D game ideas',
        parameters: {
          creativity_level: 'high',
          complexity: 'medium',
          originality: 'high'
        },
        modelId: 'amazon.nova-pro-v1:0',
        systemPrompt: `You are a creative game designer generating random, unique 2D game ideas. Create diverse and interesting game concepts that are simple enough for browser implementation.

Generate a completely random game idea with:
1. Unique genre combinations or twists on classic genres
2. Creative mechanics that work well in 2D
3. Clear objectives and win/lose conditions
4. Simple but engaging visual themes
5. Intuitive keyboard controls

Focus on originality and fun factor while keeping technical complexity appropriate for HTML5 Canvas games.

Respond with JSON matching the GameSpecification structure.`,
        temperature: 0.9,
        maxTokens: 3000
      };

      // Register the action if not already registered
      try {
        this.novaActSDK.registerAction(randomIdeaAction);
      } catch {
        // Action might already be registered
      }

      const context = {
        sessionId: `random-idea-${Date.now()}`,
        timestamp: new Date(),
        metadata: { agentId: this.agentId, operation: 'generateRandomIdea' }
      };

      const result = await this.novaActSDK.executeAction(
        'random-idea-generation',
        { prompt: 'Generate a completely random and creative 2D game idea. Make it unique and fun!' },
        context
      );

      if (!result.success) {
        throw new Error(result.error || 'Random idea generation failed');
      }

      let gameSpec: GameSpecification;
      try {
        const parsed = JSON.parse(result.result);
        gameSpec = {
          title: parsed.title,
          genre: parsed.genre,
          mechanics: parsed.mechanics as GameMechanic[],
          controls: parsed.controls as ControlScheme,
          aesthetics: parsed.aesthetics as AestheticStyle,
          objectives: parsed.objectives as GameObjective[],
          constraints: parsed.constraints as TechnicalConstraint[]
        };
      } catch {
        // Fallback to traditional method
        const systemPrompt = `You are a creative game designer generating random, unique 2D game ideas...`;
        const userPrompt = `Generate a completely random and creative 2D game idea. Make it unique and fun!`;
        const response = await this.invokeModel(systemPrompt, userPrompt);
        const parsed = JSON.parse(response);
        
        gameSpec = {
          title: parsed.title,
          genre: parsed.genre,
          mechanics: parsed.mechanics as GameMechanic[],
          controls: parsed.controls as ControlScheme,
          aesthetics: parsed.aesthetics as AestheticStyle,
          objectives: parsed.objectives as GameObjective[],
          constraints: parsed.constraints as TechnicalConstraint[]
        };
      }

      const duration = Date.now() - startTime;
      
      // Track metrics
      this.telemetry?.trackPerformance('generateRandomIdea', duration);
      this.telemetry?.trackBusinessMetric('RandomIdeaGenerated', 1);
      this.telemetry?.endTraceSegment(segmentId, false, false, false, {
        gameTitle: gameSpec.title,
        gameGenre: gameSpec.genre,
        duration
      });

      this.status = 'idle';
      return gameSpec;
    } catch (error) {
      const duration = Date.now() - startTime;
      
      this.status = 'error';
      this.telemetry?.logError('Error generating random game idea', error as Error, {
        agentId: this.agentId,
        duration
      });
      this.telemetry?.trackBusinessMetric('RandomIdeaError', 1);
      this.telemetry?.endTraceSegment(segmentId, true, false, false, {
        error: (error as Error).message,
        duration
      });
      
      throw new Error('Failed to generate random game idea');
    }
  }

  async optimizeForSimplicity(design: DetailedGameDesign): Promise<DetailedGameDesign> {
    this.status = 'processing';
    
    try {
      const systemPrompt = `You are a game design optimizer specializing in 2D browser games. Optimize the given game design for simplicity while maintaining fun and engagement.

Optimization guidelines:
1. Reduce entity complexity - prefer simple shapes over complex sprites
2. Simplify physics - use basic collision detection, avoid complex physics
3. Minimize systems - combine related functionality where possible
4. Optimize performance - ensure 60fps on standard hardware
5. Reduce asset requirements - use procedural generation where possible
6. Simplify game states - minimize state transitions
7. Streamline controls - use intuitive, minimal key bindings

Maintain the core fun factor while making implementation straightforward.

Current design to optimize:
${JSON.stringify(design, null, 2)}

Respond with the optimized design in the same JSON structure.`;

      const userPrompt = `Optimize this game design for 2D browser implementation simplicity.`;

      const response = await this.invokeModel(systemPrompt, userPrompt);
      const optimized = JSON.parse(response);

      this.status = 'idle';
      return optimized as DetailedGameDesign;
    } catch (error) {
      this.status = 'error';
      console.error('Error optimizing design for simplicity:', error);
      // Return original design if optimization fails
      return design;
    }
  }

  /**
   * Retrieves relevant game templates using RAG (Retrieval-Augmented Generation)
   */
  private async retrieveRelevantTemplates(spec: GameSpecification): Promise<GameTemplate[]> {
    const specText = `${spec.genre} ${spec.mechanics.map(m => m.name).join(' ')} ${spec.objectives.map(o => o.type).join(' ')}`;
    
    // Simple similarity matching for template retrieval
    const relevantTemplates = this.gameTemplates
      .map(template => ({
        template,
        score: this.calculateSimilarity(specText, template)
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 3) // Top 3 most relevant templates
      .map(item => item.template);

    return relevantTemplates;
  }

  /**
   * Generates detailed game design based on specification and templates
   */
  private async generateDetailedDesign(
    spec: GameSpecification, 
    templates: GameTemplate[]
  ): Promise<DetailedGameDesign> {
    const systemPrompt = `You are a game architect creating detailed technical designs for 2D browser games. Based on the game specification and relevant templates, create a comprehensive technical design.

Game Specification:
${JSON.stringify(spec, null, 2)}

Relevant Templates:
${JSON.stringify(templates, null, 2)}

Create a detailed design with:
1. Game Loop Structure - init, update, render functions with proper frame rate
2. Entity Definitions - all game objects with properties and behaviors
3. Game Systems - collision, input, rendering, scoring, etc.
4. Asset Requirements - sprites, sounds, fonts needed
5. Implementation Details - canvas size, key bindings, game states

Focus on clean architecture that's easy to implement in HTML5 Canvas with JavaScript.

Respond with JSON matching this structure:
{
  "specification": /* original spec */,
  "architecture": {
    "gameLoop": {
      "initFunction": "string",
      "updateFunction": "string", 
      "renderFunction": "string",
      "frameRate": number
    },
    "entities": [
      {
        "name": "string",
        "properties": {},
        "behaviors": ["array of strings"],
        "sprite": "string"
      }
    ],
    "systems": [
      {
        "name": "string",
        "purpose": "string",
        "dependencies": ["array of strings"],
        "implementation": "string"
      }
    ],
    "assets": [
      {
        "type": "sprite|sound|font",
        "name": "string",
        "description": "string",
        "specifications": {}
      }
    ]
  },
  "implementation": {
    "canvasSize": {"width": number, "height": number},
    "frameRate": number,
    "keyBindings": [
      {
        "key": "string",
        "action": "string",
        "description": "string"
      }
    ],
    "gameStates": [
      {
        "name": "string",
        "description": "string",
        "transitions": {}
      }
    ]
  }
}`;

    const userPrompt = `Create a detailed technical design for this game.`;

    const response = await this.invokeModel(systemPrompt, userPrompt);
    const design = JSON.parse(response);

    return design as DetailedGameDesign;
  }

  /**
   * Calculates similarity between specification and template for RAG retrieval
   */
  private calculateSimilarity(specText: string, template: GameTemplate): number {
    const specWords = specText.toLowerCase().split(/\s+/);
    const templateText = `${template.genre} ${template.mechanics.join(' ')} ${template.description}`.toLowerCase();
    const templateWords = templateText.split(/\s+/);
    
    let matches = 0;
    for (const word of specWords) {
      if (templateWords.some(tw => tw.includes(word) || word.includes(tw))) {
        matches++;
      }
    }
    
    return matches / Math.max(specWords.length, templateWords.length);
  }

  /**
   * Invokes the Bedrock model with system and user prompts
   */
  private async invokeModel(systemPrompt: string, userPrompt: string): Promise<string> {
    const command = new InvokeModelCommand({
      modelId: this.model,
      contentType: 'application/json',
      accept: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            role: 'system',
            content: systemPrompt
          },
          {
            role: 'user', 
            content: userPrompt
          }
        ],
        max_tokens: 6000,
        temperature: 0.8,
        top_p: 0.9
      })
    });

    const response = await this.client.send(command);
    const responseBody = JSON.parse(new TextDecoder().decode(response.body));
    
    return responseBody.content[0].text;
  }

  /**
   * Initialize the agent with AWS SDK components
   */
  private async initializeAgent(): Promise<void> {
    try {
      // Register agent with communication system
      this.communication.registerAgent({
        agentId: this.agentId,
        agentName: 'Game Design Agent',
        agentType: 'game-design',
        capabilities: [
          {
            name: 'game-design',
            description: 'Generate detailed game designs from specifications',
            inputSchema: { type: 'GameSpecification' },
            outputSchema: { type: 'DetailedGameDesign' },
            estimatedLatency: 5000,
            reliability: 0.95
          },
          {
            name: 'random-idea-generation',
            description: 'Generate random creative game ideas',
            inputSchema: { type: 'string' },
            outputSchema: { type: 'GameSpecification' },
            estimatedLatency: 3000,
            reliability: 0.90
          },
          {
            name: 'design-optimization',
            description: 'Optimize game designs for simplicity and implementation',
            inputSchema: { type: 'DetailedGameDesign' },
            outputSchema: { type: 'DetailedGameDesign' },
            estimatedLatency: 2000,
            reliability: 0.92
          }
        ],
        status: 'active',
        lastHeartbeat: new Date(),
        metadata: {
          version: this.version,
          model: this.model
        }
      });

      this.telemetry?.logInfo('Game Design Agent initialized', {
        agentId: this.agentId,
        version: this.version,
        capabilities: 3
      });

    } catch (error) {
      this.telemetry?.logError('Failed to initialize Game Design Agent', error as Error, {
        agentId: this.agentId
      });
    }
  }

  /**
   * Initializes the game template database for RAG retrieval
   */
  private initializeGameTemplates(): GameTemplate[] {
    return [
      {
        id: 'platformer-basic',
        name: 'Basic Platformer',
        genre: 'platformer',
        mechanics: ['jumping', 'moving', 'collecting'],
        complexity: 'simple',
        description: 'Classic side-scrolling platformer with jumping and item collection',
        codeStructure: {
          entities: ['player', 'platform', 'collectible', 'enemy'],
          systems: ['physics', 'collision', 'input', 'rendering'],
          gameLoop: 'update physics, check collisions, handle input, render sprites'
        }
      },
      {
        id: 'shooter-basic',
        name: 'Basic Shooter',
        genre: 'shooter',
        mechanics: ['shooting', 'moving', 'avoiding'],
        complexity: 'simple',
        description: 'Top-down or side-scrolling shooter with projectiles and enemies',
        codeStructure: {
          entities: ['player', 'bullet', 'enemy', 'powerup'],
          systems: ['movement', 'shooting', 'collision', 'spawning'],
          gameLoop: 'update positions, spawn enemies, check hits, render all'
        }
      },
      {
        id: 'puzzle-match',
        name: 'Match Puzzle',
        genre: 'puzzle',
        mechanics: ['matching', 'swapping', 'clearing'],
        complexity: 'medium',
        description: 'Grid-based matching puzzle with cascading effects',
        codeStructure: {
          entities: ['tile', 'grid', 'cursor', 'particle'],
          systems: ['grid-logic', 'matching', 'animation', 'scoring'],
          gameLoop: 'handle input, update grid, check matches, animate'
        }
      },
      {
        id: 'maze-runner',
        name: 'Maze Runner',
        genre: 'maze',
        mechanics: ['navigating', 'collecting', 'avoiding'],
        complexity: 'simple',
        description: 'Navigate through maze collecting items while avoiding obstacles',
        codeStructure: {
          entities: ['player', 'wall', 'collectible', 'enemy', 'exit'],
          systems: ['movement', 'collision', 'pathfinding', 'generation'],
          gameLoop: 'move player, check walls, collect items, check win'
        }
      },
      {
        id: 'racing-basic',
        name: 'Basic Racing',
        genre: 'racing',
        mechanics: ['driving', 'steering', 'avoiding'],
        complexity: 'medium',
        description: 'Top-down racing game with track and obstacles',
        codeStructure: {
          entities: ['car', 'track', 'obstacle', 'checkpoint'],
          systems: ['physics', 'steering', 'collision', 'timing'],
          gameLoop: 'update car physics, check track bounds, time laps'
        }
      },
      {
        id: 'arcade-breakout',
        name: 'Breakout Style',
        genre: 'arcade',
        mechanics: ['bouncing', 'breaking', 'catching'],
        complexity: 'simple',
        description: 'Ball and paddle game breaking blocks',
        codeStructure: {
          entities: ['paddle', 'ball', 'brick', 'powerup'],
          systems: ['physics', 'collision', 'input', 'spawning'],
          gameLoop: 'move paddle, update ball, check brick hits, render'
        }
      },
      {
        id: 'survival-waves',
        name: 'Wave Survival',
        genre: 'survival',
        mechanics: ['surviving', 'fighting', 'upgrading'],
        complexity: 'medium',
        description: 'Survive waves of enemies with upgrades',
        codeStructure: {
          entities: ['player', 'enemy', 'weapon', 'upgrade'],
          systems: ['combat', 'spawning', 'progression', 'ui'],
          gameLoop: 'spawn waves, handle combat, check survival, upgrade'
        }
      },
      {
        id: 'tower-defense',
        name: 'Tower Defense',
        genre: 'strategy',
        mechanics: ['placing', 'defending', 'upgrading'],
        complexity: 'complex',
        description: 'Place towers to defend against enemy waves',
        codeStructure: {
          entities: ['tower', 'enemy', 'projectile', 'path'],
          systems: ['pathfinding', 'targeting', 'economy', 'waves'],
          gameLoop: 'move enemies, towers shoot, check path, handle economy'
        }
      }
    ];
  }
}