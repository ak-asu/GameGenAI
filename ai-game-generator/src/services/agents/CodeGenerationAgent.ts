import { BedrockRuntimeClient, InvokeModelCommand } from '@aws-sdk/client-bedrock-runtime';
import { bedrockRuntimeClient, BEDROCK_MODELS } from '../../config/aws-config';
import AWSAgentLifecycleManager from '../AWSAgentLifecycleManager';
import NovaActSDK from '../NovaActSDK';
import StrandsAgentCommunication from '../StrandsAgentCommunication';
import { getTelemetry } from '../AWSTelemetryConfig';
import { autonomousSystem } from '../autonomous';
import type { 
  CodeGenerationAgent as ICodeGenerationAgent, 
  BaseAgent 
} from '../../types/agent-models';
import type { 
  DetailedGameDesign,
  GameCode,
  TestResult,
  AssetFile,
  GameError
} from '../../types/game-models';

// Code template interfaces for modular generation
interface CodeTemplate {
  id: string;
  name: string;
  category: 'gameLoop' | 'entity' | 'system' | 'controls' | 'rendering';
  description: string;
  dependencies: string[];
  template: string;
  variables: Record<string, string>;
}

// Removed unused interface EntityComponentTemplate

export class CodeGenerationAgent implements ICodeGenerationAgent {
  public readonly agentId: string;
  public readonly version: string;
  public readonly model: string;
  public status: BaseAgent['status'] = 'idle';

  private client: BedrockRuntimeClient;
  private codeTemplates: CodeTemplate[];
  // private entityTemplates: EntityComponentTemplate[];
  // private lifecycleManager: AWSAgentLifecycleManager;
  private novaActSDK: NovaActSDK;
  private communication: StrandsAgentCommunication;
  private telemetry: any;

  constructor(
    agentId: string = 'code-generation-agent-001',
    _lifecycleManager?: AWSAgentLifecycleManager,
    novaActSDK?: NovaActSDK,
    communication?: StrandsAgentCommunication
  ) {
    this.agentId = agentId;
    this.version = '2.0.0'; // Updated version for AWS SDK integration
    this.model = BEDROCK_MODELS.NOVA_PRO;
    this.client = bedrockRuntimeClient;
    this.codeTemplates = this.initializeCodeTemplates();
    // this.entityTemplates = this.initializeEntityTemplates();
    
    // Initialize AWS SDK components
    // this.lifecycleManager = lifecycleManager || new AWSAgentLifecycleManager();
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

  async generateGame(design: DetailedGameDesign): Promise<GameCode> {
    const startTime = Date.now();
    this.status = 'processing';
    
    // Create reasoning chain for autonomous decision-making
    const reasoningChain = autonomousSystem.createReasoningChain(
      this.agentId,
      'generateGame',
      { design, startTime }
    );
    
    const segmentId = this.telemetry?.createTraceSegment('generateGame', {
      agentId: this.agentId,
      designTitle: design.specification?.title,
      reasoningChainId: reasoningChain?.id
    });
    
    try {
      // Add reasoning step for strategy selection
      if (reasoningChain) {
        await autonomousSystem.getReasoningChain().addStep(
          reasoningChain.id,
          'Select code generation strategy',
          { design },
          async (_input, _context) => {
            const complexity = this.assessDesignComplexity(design);
            const strategy = complexity > 0.7 ? 'modular' : 'monolithic';
            return {
              output: { strategy, complexity },
              reasoning: `Selected ${strategy} strategy based on design complexity score of ${complexity.toFixed(2)}`,
              confidence: 0.85
            };
          }
        );
      }

      // Use Nova Act SDK for structured code generation
      const context = {
        sessionId: `codegen-${Date.now()}`,
        timestamp: new Date(),
        metadata: { agentId: this.agentId, operation: 'generateGame', reasoningChainId: reasoningChain?.id }
      };

      // Execute code generation action
      const codeResult = await this.novaActSDK.executeAction(
        'code-generation',
        { design },
        context
      );

      let gameCode: GameCode;

      if (codeResult.success) {
        try {
          // Try to parse structured response
          const parsedCode = JSON.parse(codeResult.result);
          gameCode = {
            html: parsedCode.html,
            css: parsedCode.css,
            javascript: parsedCode.javascript,
            assets: parsedCode.assets || [],
            metadata: {
              version: '2.0.0',
              generatedAt: new Date(),
              agentVersions: {
                codeGeneration: this.version
              },
              tokensUsed: codeResult.tokensUsed ? (codeResult.tokensUsed.input + codeResult.tokensUsed.output) : undefined
            }
          };
        } catch {
          // Fallback: assume result is complete HTML
          gameCode = {
            html: codeResult.result,
            css: '',
            javascript: '',
            assets: [],
            metadata: {
              version: '2.0.0',
              generatedAt: new Date(),
              agentVersions: {
                codeGeneration: this.version
              },
              tokensUsed: codeResult.tokensUsed ? (codeResult.tokensUsed.input + codeResult.tokensUsed.output) : undefined
            }
          };
        }
      } else {
        // Fallback to traditional method
        const html = await this.generateHTML(design);
        const css = await this.generateCSS(design);
        const javascript = await this.generateJavaScript(design);
        const assets = await this.generateAssets(design);
        
        gameCode = {
          html,
          css,
          javascript,
          assets,
          metadata: {
            version: '2.0.0',
            generatedAt: new Date(),
            agentVersions: {
              codeGeneration: this.version
            }
          }
        };
      }

      const duration = Date.now() - startTime;
      
      // Complete reasoning chain
      if (reasoningChain) {
        autonomousSystem.getReasoningChain().completeChain(reasoningChain.id, gameCode);
        autonomousSystem.getDecisionLogger().logDecisionFromChain(reasoningChain);
      }

      // Log autonomous decision
      autonomousSystem.logDecision(
        this.agentId,
        'generateGame',
        design,
        gameCode,
        `Generated game code with ${gameCode.assets.length} assets in ${duration}ms`,
        0.9,
        duration,
        { designComplexity: this.assessDesignComplexity(design) }
      );

      // Process performance metrics through autonomous system
      await autonomousSystem.processPerformanceMetrics(this.agentId, {
        generationTime: duration,
        successRate: 1.0,
        errorRate: 0.0,
        averageFrameRate: 60,
        memoryUsage: gameCode.html.length + gameCode.css.length + gameCode.javascript.length,
        cacheHitRate: 0.8,
        timestamp: new Date()
      });
      
      // Track metrics
      this.telemetry?.trackPerformance('generateGame', duration);
      this.telemetry?.trackBusinessMetric('GameCodeGenerated', 1);
      this.telemetry?.endTraceSegment(segmentId, false, false, false, {
        codeLength: gameCode.html.length + gameCode.css.length + gameCode.javascript.length,
        assetCount: gameCode.assets.length,
        duration,
        reasoningChainId: reasoningChain?.id
      });

      this.status = 'idle';
      return gameCode;
    } catch (error) {
      const duration = Date.now() - startTime;
      
      this.status = 'error';

      // Process error through autonomous system
      await autonomousSystem.processError(error as Error, {
        agentId: this.agentId,
        operation: 'generateGame',
        design,
        duration,
        gameBreaking: true
      });

      // Log failed decision
      autonomousSystem.logDecision(
        this.agentId,
        'generateGame',
        design,
        null,
        `Failed to generate game code: ${(error as Error).message}`,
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
      
      this.telemetry?.logError('Error generating game code', error as Error, {
        agentId: this.agentId,
        duration
      });
      this.telemetry?.trackBusinessMetric('GameCodeError', 1);
      this.telemetry?.endTraceSegment(segmentId, true, false, false, {
        error: (error as Error).message,
        duration
      });
      
      throw new Error('Failed to generate game code');
    }
  }

  async fixBugs(code: GameCode, errors: TestResult[]): Promise<GameCode> {
    this.status = 'processing';
    
    try {
      let fixedCode = { ...code };
      
      for (const testResult of errors) {
        if (!testResult.passed && testResult.errors.length > 0) {
          fixedCode = await this.applyBugFixes(fixedCode, testResult.errors);
        }
      }
      
      // Update metadata
      fixedCode.metadata = {
        ...fixedCode.metadata,
        version: this.incrementVersion(fixedCode.metadata.version),
        generatedAt: new Date()
      };

      this.status = 'idle';
      return fixedCode;
    } catch (error) {
      this.status = 'error';
      console.error('Error fixing bugs:', error);
      throw new Error('Failed to fix bugs in game code');
    }
  }

  async optimizePerformance(code: GameCode): Promise<GameCode> {
    this.status = 'processing';
    
    try {
      const systemPrompt = `You are a JavaScript performance optimization expert specializing in HTML5 Canvas games. Optimize the given game code for better performance while maintaining functionality.

Optimization techniques to apply:
1. Reduce unnecessary canvas redraws
2. Optimize collision detection algorithms
3. Use object pooling for frequently created/destroyed objects
4. Minimize DOM manipulations
5. Optimize rendering loops
6. Use requestAnimationFrame efficiently
7. Reduce memory allocations in game loops
8. Optimize mathematical calculations

Current JavaScript code:
${code.javascript}

Respond with the optimized JavaScript code only.`;

      const userPrompt = `Optimize this game code for better performance while maintaining all functionality.`;

      const optimizedJS = await this.invokeModel(systemPrompt, userPrompt);
      
      const optimizedCode: GameCode = {
        ...code,
        javascript: optimizedJS,
        metadata: {
          ...code.metadata,
          version: this.incrementVersion(code.metadata.version),
          generatedAt: new Date()
        }
      };

      this.status = 'idle';
      return optimizedCode;
    } catch (error) {
      this.status = 'error';
      console.error('Error optimizing performance:', error);
      // Return original code if optimization fails
      return code;
    }
  }

  /**
   * Generates HTML structure for the game
   */
  private async generateHTML(design: DetailedGameDesign): Promise<string> {
    const systemPrompt = `You are an HTML5 game developer creating the HTML structure for a browser game. Generate clean, semantic HTML with proper canvas setup and game UI elements.

Requirements:
1. HTML5 canvas element with proper dimensions
2. Game UI elements (score, lives, instructions, etc.)
3. Keyboard event handling setup
4. Responsive design considerations
5. Accessibility features where appropriate
6. Clean, semantic structure

Game Design:
${JSON.stringify(design, null, 2)}

Generate complete HTML document with:
- Proper DOCTYPE and meta tags
- Canvas element with correct dimensions
- UI elements for game state display
- Control instructions display
- Game over/win screens
- Loading states

Respond with complete HTML code only.`;

    const userPrompt = `Generate HTML structure for this game.`;

    return await this.invokeModel(systemPrompt, userPrompt);
  }

  /**
   * Generates CSS styles for the game
   */
  private async generateCSS(design: DetailedGameDesign): Promise<string> {
    const systemPrompt = `You are a CSS expert creating styles for an HTML5 canvas game. Generate modern, responsive CSS that creates an engaging visual experience.

Requirements:
1. Canvas styling and positioning
2. Game UI styling (score, lives, buttons)
3. Responsive design for different screen sizes
4. Game state styling (loading, playing, game over)
5. Control instructions styling
6. Color scheme matching game aesthetics
7. Smooth animations and transitions

Game Design:
${JSON.stringify(design.specification.aesthetics, null, 2)}
Canvas Size: ${design.implementation.canvasSize.width}x${design.implementation.canvasSize.height}

Generate complete CSS with:
- Modern flexbox/grid layouts
- Responsive canvas sizing
- Attractive UI styling
- Game state transitions
- Color scheme from design
- Typography choices

Respond with complete CSS code only.`;

    const userPrompt = `Generate CSS styles for this game.`;

    return await this.invokeModel(systemPrompt, userPrompt);
  }

  /**
   * Generates JavaScript game code with entity-component architecture
   */
  private async generateJavaScript(design: DetailedGameDesign): Promise<string> {
    const systemPrompt = `You are an expert JavaScript game developer creating a complete HTML5 Canvas game with entity-component architecture. Generate clean, well-structured code that implements all game mechanics.

CRITICAL REQUIREMENTS:
1. Entity-Component-System (ECS) architecture
2. Proper game loop with requestAnimationFrame
3. Keyboard input handling for standard gaming keys (WASD, arrows, spacebar)
4. Collision detection system
5. Game state management (menu, playing, game over)
6. Score and lives tracking
7. Clean, modular code structure
8. Performance optimized rendering
9. Error handling and edge cases
10. Complete implementation of all game mechanics

Game Design to implement:
${JSON.stringify(design, null, 2)}

Code Structure Requirements:
- Game class as main controller
- Entity class for game objects
- Component classes for different behaviors
- System classes for game logic
- Input manager for keyboard handling
- Renderer for canvas drawing
- Game state manager
- Collision detection utilities

Generate complete, working JavaScript code that:
1. Implements ALL specified game mechanics
2. Uses proper ECS architecture
3. Handles all keyboard controls from the design
4. Includes complete game loop
5. Has proper collision detection
6. Manages game states properly
7. Is performance optimized
8. Includes error handling

Respond with complete JavaScript code only - no explanations.`;

    const userPrompt = `Generate complete JavaScript game implementation.`;

    return await this.invokeModel(systemPrompt, userPrompt);
  }

  /**
   * Generates simple assets (shapes and basic sprites)
   */
  private async generateAssets(design: DetailedGameDesign): Promise<AssetFile[]> {
    const assets: AssetFile[] = [];
    
    // Generate simple shape-based sprites for each entity
    for (const entity of design.architecture.entities) {
      if (entity.sprite) {
        const assetCode = await this.generateSpriteCode(entity, design.specification.aesthetics);
        assets.push({
          name: `${entity.name}-sprite`,
          type: 'sprite',
          content: assetCode,
          url: `data:image/svg+xml;base64,${btoa(assetCode)}`
        });
      }
    }
    
    return assets;
  }

  /**
   * Generates SVG sprite code for entities
   */
  private async generateSpriteCode(entity: any, aesthetics: any): Promise<string> {
    const systemPrompt = `You are a game asset designer creating simple SVG sprites for HTML5 games. Generate clean, simple SVG code for game entities.

Requirements:
1. Simple geometric shapes
2. Appropriate colors from the game's palette
3. Scalable vector graphics
4. Optimized for game rendering
5. Clear visual distinction

Entity: ${JSON.stringify(entity, null, 2)}
Aesthetics: ${JSON.stringify(aesthetics, null, 2)}

Generate SVG code for this entity that:
- Uses simple shapes (rectangles, circles, polygons)
- Matches the game's visual style
- Is optimized for canvas rendering
- Has appropriate size (32x32 or 64x64 pixels)

Respond with complete SVG code only.`;

    const userPrompt = `Generate SVG sprite for ${entity.name}.`;

    return await this.invokeModel(systemPrompt, userPrompt);
  }

  /**
   * Applies bug fixes to game code based on error reports
   */
  private async applyBugFixes(code: GameCode, errors: GameError[]): Promise<GameCode> {
    const systemPrompt = `You are a JavaScript debugging expert fixing game code issues. Analyze the errors and apply precise fixes while maintaining all functionality.

Current JavaScript code:
${code.javascript}

Errors to fix:
${JSON.stringify(errors, null, 2)}

Fix each error by:
1. Identifying the root cause
2. Applying minimal, targeted fixes
3. Ensuring no new bugs are introduced
4. Maintaining code structure and performance
5. Preserving all game functionality

Common fix patterns:
- Syntax errors: Fix typos, missing brackets, semicolons
- Runtime errors: Add null checks, bounds checking
- Logic errors: Fix game mechanics, collision detection
- Performance errors: Optimize loops, reduce calculations

Respond with the complete fixed JavaScript code only.`;

    const userPrompt = `Fix all reported errors in this game code.`;

    const fixedJS = await this.invokeModel(systemPrompt, userPrompt);
    
    return {
      ...code,
      javascript: fixedJS
    };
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
        max_tokens: 8000,
        temperature: 0.3, // Lower temperature for more consistent code generation
        top_p: 0.9
      })
    });

    const response = await this.client.send(command);
    const responseBody = JSON.parse(new TextDecoder().decode(response.body));
    
    return responseBody.content[0].text;
  }

  /**
   * Increments version number for code updates
   */
  private incrementVersion(version: string): string {
    const parts = version.split('.');
    const patch = parseInt(parts[2] || '0') + 1;
    return `${parts[0]}.${parts[1]}.${patch}`;
  }

  /**
   * Initialize the agent with AWS SDK components
   */
  private async initializeAgent(): Promise<void> {
    try {
      // Register agent with communication system
      this.communication.registerAgent({
        agentId: this.agentId,
        agentName: 'Code Generation Agent',
        agentType: 'code-generation',
        capabilities: [
          {
            name: 'code-generation',
            description: 'Generate complete HTML5/JavaScript game code from design',
            inputSchema: { type: 'DetailedGameDesign' },
            outputSchema: { type: 'GameCode' },
            estimatedLatency: 8000,
            reliability: 0.93
          },
          {
            name: 'bug-fixing',
            description: 'Fix bugs and errors in game code',
            inputSchema: { type: 'GameCode', errors: 'TestResult[]' },
            outputSchema: { type: 'GameCode' },
            estimatedLatency: 4000,
            reliability: 0.88
          },
          {
            name: 'code-optimization',
            description: 'Optimize game code for performance',
            inputSchema: { type: 'GameCode' },
            outputSchema: { type: 'GameCode' },
            estimatedLatency: 3000,
            reliability: 0.90
          }
        ],
        status: 'active',
        lastHeartbeat: new Date(),
        metadata: {
          version: this.version,
          model: this.model,
          templateCount: this.codeTemplates.length
        }
      });

      this.telemetry?.logInfo('Code Generation Agent initialized', {
        agentId: this.agentId,
        version: this.version,
        capabilities: 3,
        templateCount: this.codeTemplates.length
      });

    } catch (error) {
      this.telemetry?.logError('Failed to initialize Code Generation Agent', error as Error, {
        agentId: this.agentId
      });
    }
  }

  /**
   * Initializes code templates for modular generation
   */
  private initializeCodeTemplates(): CodeTemplate[] {
    return [
      {
        id: 'basic-game-loop',
        name: 'Basic Game Loop',
        category: 'gameLoop',
        description: 'Standard game loop with update and render cycles',
        dependencies: [],
        template: `
class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.running = false;
    this.lastTime = 0;
    this.deltaTime = 0;
  }
  
  start() {
    this.running = true;
    this.gameLoop();
  }
  
  gameLoop(currentTime = 0) {
    if (!this.running) return;
    
    this.deltaTime = currentTime - this.lastTime;
    this.lastTime = currentTime;
    
    this.update(this.deltaTime);
    this.render();
    
    requestAnimationFrame((time) => this.gameLoop(time));
  }
  
  update(deltaTime) {
    // Update game logic
  }
  
  render() {
    // Clear and render
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }
}`,
        variables: {}
      },
      {
        id: 'keyboard-input',
        name: 'Keyboard Input Handler',
        category: 'controls',
        description: 'Handles keyboard input for game controls',
        dependencies: [],
        template: `
class InputManager {
  constructor() {
    this.keys = {};
    this.setupEventListeners();
  }
  
  setupEventListeners() {
    document.addEventListener('keydown', (e) => {
      this.keys[e.code] = true;
      e.preventDefault();
    });
    
    document.addEventListener('keyup', (e) => {
      this.keys[e.code] = false;
      e.preventDefault();
    });
  }
  
  isPressed(keyCode) {
    return !!this.keys[keyCode];
  }
  
  // Standard gaming keys
  get up() { return this.isPressed('ArrowUp') || this.isPressed('KeyW'); }
  get down() { return this.isPressed('ArrowDown') || this.isPressed('KeyS'); }
  get left() { return this.isPressed('ArrowLeft') || this.isPressed('KeyA'); }
  get right() { return this.isPressed('ArrowRight') || this.isPressed('KeyD'); }
  get space() { return this.isPressed('Space'); }
  get enter() { return this.isPressed('Enter'); }
}`,
        variables: {}
      },
      {
        id: 'entity-component',
        name: 'Entity Component System',
        category: 'entity',
        description: 'Basic ECS architecture for game objects',
        dependencies: [],
        template: `
class Entity {
  constructor(x = 0, y = 0) {
    this.id = Math.random().toString(36).substr(2, 9);
    this.x = x;
    this.y = y;
    this.components = new Map();
    this.active = true;
  }
  
  addComponent(component) {
    this.components.set(component.constructor.name, component);
    component.entity = this;
    return this;
  }
  
  getComponent(componentClass) {
    return this.components.get(componentClass.name);
  }
  
  hasComponent(componentClass) {
    return this.components.has(componentClass.name);
  }
  
  removeComponent(componentClass) {
    this.components.delete(componentClass.name);
    return this;
  }
}

class Component {
  constructor() {
    this.entity = null;
  }
}`,
        variables: {}
      },
      {
        id: 'collision-system',
        name: 'Collision Detection System',
        category: 'system',
        description: 'Basic AABB collision detection',
        dependencies: ['entity-component'],
        template: `
class CollisionSystem {
  static checkAABB(entity1, entity2) {
    const bounds1 = entity1.getComponent(BoundsComponent);
    const bounds2 = entity2.getComponent(BoundsComponent);
    
    if (!bounds1 || !bounds2) return false;
    
    return entity1.x < entity2.x + bounds2.width &&
           entity1.x + bounds1.width > entity2.x &&
           entity1.y < entity2.y + bounds2.height &&
           entity1.y + bounds1.height > entity2.y;
  }
  
  static checkCollisions(entities) {
    const collisions = [];
    
    for (let i = 0; i < entities.length; i++) {
      for (let j = i + 1; j < entities.length; j++) {
        if (this.checkAABB(entities[i], entities[j])) {
          collisions.push([entities[i], entities[j]]);
        }
      }
    }
    
    return collisions;
  }
}

class BoundsComponent extends Component {
  constructor(width, height) {
    super();
    this.width = width;
    this.height = height;
  }
}`,
        variables: {}
      },
      {
        id: 'render-system',
        name: 'Rendering System',
        category: 'rendering',
        description: 'Canvas rendering system for entities',
        dependencies: ['entity-component'],
        template: `
class RenderSystem {
  constructor(ctx) {
    this.ctx = ctx;
  }
  
  render(entities) {
    entities.forEach(entity => {
      if (!entity.active) return;
      
      const sprite = entity.getComponent(SpriteComponent);
      const bounds = entity.getComponent(BoundsComponent);
      
      if (sprite && bounds) {
        this.renderSprite(entity, sprite, bounds);
      }
    });
  }
  
  renderSprite(entity, sprite, bounds) {
    this.ctx.fillStyle = sprite.color || '#000';
    
    if (sprite.shape === 'rectangle') {
      this.ctx.fillRect(entity.x, entity.y, bounds.width, bounds.height);
    } else if (sprite.shape === 'circle') {
      this.ctx.beginPath();
      this.ctx.arc(entity.x + bounds.width/2, entity.y + bounds.height/2, bounds.width/2, 0, Math.PI * 2);
      this.ctx.fill();
    }
  }
}

class SpriteComponent extends Component {
  constructor(shape = 'rectangle', color = '#000') {
    super();
    this.shape = shape;
    this.color = color;
  }
}`,
        variables: {}
      }
    ];
  }

  /**
   * Assesses the complexity of a game design for autonomous decision-making
   */
  private assessDesignComplexity(design: DetailedGameDesign): number {
    let complexity = 0;
    
    // Entity complexity
    const entityCount = design.architecture?.entities?.length || 0;
    complexity += Math.min(entityCount * 0.1, 0.4);
    
    // System complexity
    const systemCount = design.architecture?.systems?.length || 0;
    complexity += Math.min(systemCount * 0.15, 0.3);
    
    // Mechanics complexity
    const mechanicsCount = design.specification?.mechanics?.length || 0;
    complexity += Math.min(mechanicsCount * 0.05, 0.2);
    
    // Canvas size complexity
    const canvasSize = design.implementation?.canvasSize;
    if (canvasSize) {
      const pixelCount = canvasSize.width * canvasSize.height;
      complexity += Math.min(pixelCount / 1000000, 0.1); // Normalize to 0-0.1
    }
    
    return Math.min(complexity, 1.0);
  }

  /**
   * Initializes entity component templates
   */
  /*
  private initializeEntityTemplates(): EntityComponentTemplate[] {
    return [
      {
        componentName: 'MovementComponent',
        properties: {
          velocityX: 0,
          velocityY: 0,
          speed: 100,
          maxSpeed: 200
        },
        methods: ['move', 'setVelocity', 'stop'],
        template: `
class MovementComponent extends Component {
  constructor(speed = 100) {
    super();
    this.velocityX = 0;
    this.velocityY = 0;
    this.speed = speed;
    this.maxSpeed = speed * 2;
  }
  
  move(deltaTime) {
    this.entity.x += this.velocityX * deltaTime / 1000;
    this.entity.y += this.velocityY * deltaTime / 1000;
  }
  
  setVelocity(x, y) {
    this.velocityX = Math.max(-this.maxSpeed, Math.min(this.maxSpeed, x));
    this.velocityY = Math.max(-this.maxSpeed, Math.min(this.maxSpeed, y));
  }
  
  stop() {
    this.velocityX = 0;
    this.velocityY = 0;
  }
}`
      },
      {
        componentName: 'HealthComponent',
        properties: {
          health: 100,
          maxHealth: 100,
          invulnerable: false
        },
        methods: ['takeDamage', 'heal', 'isDead'],
        template: `
class HealthComponent extends Component {
  constructor(maxHealth = 100) {
    super();
    this.maxHealth = maxHealth;
    this.health = maxHealth;
    this.invulnerable = false;
  }
  
  takeDamage(amount) {
    if (this.invulnerable) return false;
    
    this.health = Math.max(0, this.health - amount);
    return this.health <= 0;
  }
  
  heal(amount) {
    this.health = Math.min(this.maxHealth, this.health + amount);
  }
  
  isDead() {
    return this.health <= 0;
  }
}`
      },
      {
        componentName: 'PlayerControlComponent',
        properties: {
          inputManager: null,
          controlScheme: 'wasd'
        },
        methods: ['update', 'handleInput'],
        template: `
class PlayerControlComponent extends Component {
  constructor(inputManager, controlScheme = 'wasd') {
    super();
    this.inputManager = inputManager;
    this.controlScheme = controlScheme;
  }
  
  update() {
    const movement = this.entity.getComponent(MovementComponent);
    if (!movement) return;
    
    let vx = 0, vy = 0;
    
    if (this.inputManager.left) vx = -movement.speed;
    if (this.inputManager.right) vx = movement.speed;
    if (this.inputManager.up) vy = -movement.speed;
    if (this.inputManager.down) vy = movement.speed;
    
    movement.setVelocity(vx, vy);
  }
}`
      }
    ];
  }
  */
}