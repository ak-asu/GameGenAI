import PostgreSQLService, { type AgentMemory, type UserData } from '../database/PostgreSQLService';
import DynamoDBService, { type SessionData, type RealtimeGameData } from '../database/DynamoDBService';
import WebSearchService, { type SearchResponse } from './WebSearchService';
import CodeExecutionService, { type ExecutionResult, type GameTestResult } from './CodeExecutionService';
import circuitBreakerService from './CircuitBreakerService';

interface ExternalToolsConfig {
  postgresql: {
    host: string;
    port: number;
    database: string;
    username: string;
    password: string;
    ssl?: boolean;
  };
  dynamodb: {
    region: string;
  };
  webSearch: {
    bingApiKey?: string;
    googleApiKey?: string;
    googleSearchEngineId?: string;
  };
  codeExecution: {
    timeout: number;
    memoryLimit: number;
  };
}

interface ToolExecutionResult<T = any> {
  success: boolean;
  data?: T;
  error?: string;
  executionTime: number;
  fromFallback: boolean;
  serviceName: string;
}

class ExternalToolsIntegration {
  private postgresService: PostgreSQLService;
  private dynamoService: DynamoDBService;
  private webSearchService: WebSearchService;
  private codeExecutionService: CodeExecutionService;
  private isInitialized: boolean = false;

  constructor(config: ExternalToolsConfig) {
    // Initialize services
    this.postgresService = new PostgreSQLService(config.postgresql);
    this.dynamoService = new DynamoDBService(config.dynamodb.region);
    this.webSearchService = new WebSearchService();
    this.codeExecutionService = new CodeExecutionService();

    // Configure web search
    if (config.webSearch.bingApiKey) {
      this.webSearchService.setBingApiKey(config.webSearch.bingApiKey);
    }
    if (config.webSearch.googleApiKey && config.webSearch.googleSearchEngineId) {
      this.webSearchService.setGoogleApiKey(
        config.webSearch.googleApiKey,
        config.webSearch.googleSearchEngineId
      );
    }

    this.setupCircuitBreakers();
  }

  async initialize(): Promise<void> {
    if (this.isInitialized) return;

    try {
      // Initialize PostgreSQL
      await this.postgresService.initialize();
      console.log('PostgreSQL service initialized');

      // Test DynamoDB connection
      const dynamoHealthy = await this.dynamoService.healthCheck();
      if (!dynamoHealthy) {
        throw new Error('DynamoDB health check failed');
      }
      console.log('DynamoDB service initialized');

      // Test web search
      const searchHealthy = await this.webSearchService.healthCheck();
      if (!searchHealthy) {
        console.warn('Web search service health check failed - will use fallbacks');
      }

      // Test code execution
      const codeHealthy = await this.codeExecutionService.healthCheck();
      if (!codeHealthy) {
        console.warn('Code execution service health check failed - will use fallbacks');
      }

      this.isInitialized = true;
      console.log('External tools integration initialized successfully');
    } catch (error) {
      console.error('Failed to initialize external tools integration:', error);
      throw error;
    }
  }

  private setupCircuitBreakers(): void {
    // PostgreSQL circuit breaker
    circuitBreakerService.registerService('postgresql', {
      failureThreshold: 3,
      recoveryTimeout: 30000,
      halfOpenMaxCalls: 2
    }, {
      type: 'degraded_service',
      config: {
        degradedCall: () => ({
          success: false,
          error: 'Database temporarily unavailable',
          data: null
        })
      }
    });

    // DynamoDB circuit breaker
    circuitBreakerService.registerService('dynamodb', {
      failureThreshold: 5,
      recoveryTimeout: 60000,
      halfOpenMaxCalls: 3
    }, {
      type: 'cache',
      config: {
        cacheKey: 'dynamodb_fallback'
      }
    });

    // Web search circuit breaker
    circuitBreakerService.registerService('web_search', {
      failureThreshold: 3,
      recoveryTimeout: 120000,
      halfOpenMaxCalls: 2
    }, {
      type: 'default',
      config: {
        defaultValue: {
          query: '',
          totalResults: 0,
          results: [],
          searchTime: 0,
          cached: false,
          error: 'Search service unavailable'
        }
      }
    });

    // Code execution circuit breaker
    circuitBreakerService.registerService('code_execution', {
      failureThreshold: 5,
      recoveryTimeout: 60000,
      halfOpenMaxCalls: 3
    }, {
      type: 'degraded_service',
      config: {
        degradedCall: () => ({
          success: false,
          error: 'Code execution temporarily unavailable',
          executionTime: 0
        })
      }
    });
  }

  // Agent Memory Operations with Circuit Breaker
  async storeAgentMemory(memory: AgentMemory): Promise<ToolExecutionResult<string>> {
    const startTime = Date.now();
    
    try {
      const result = await circuitBreakerService.executeWithCircuitBreaker(
        'postgresql',
        () => this.postgresService.storeAgentMemory(memory),
        () => this.fallbackStoreMemory(memory)
      );

      return {
        success: true,
        data: result,
        executionTime: Date.now() - startTime,
        fromFallback: false,
        serviceName: 'postgresql'
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
        executionTime: Date.now() - startTime,
        fromFallback: true,
        serviceName: 'postgresql'
      };
    }
  }

  async getAgentMemory(agentId: string, sessionId?: string): Promise<ToolExecutionResult<AgentMemory[]>> {
    const startTime = Date.now();
    
    try {
      const result = await circuitBreakerService.executeWithCircuitBreaker(
        'postgresql',
        () => this.postgresService.getAgentMemory(agentId, sessionId),
        () => this.fallbackGetMemory(agentId, sessionId)
      );

      return {
        success: true,
        data: result,
        executionTime: Date.now() - startTime,
        fromFallback: false,
        serviceName: 'postgresql'
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
        executionTime: Date.now() - startTime,
        fromFallback: true,
        serviceName: 'postgresql'
      };
    }
  }

  // Session Management with Circuit Breaker
  async createSession(sessionData: Omit<SessionData, 'createdAt' | 'lastActivity'>): Promise<ToolExecutionResult<void>> {
    const startTime = Date.now();
    
    try {
      const result = await circuitBreakerService.executeWithCircuitBreaker(
        'dynamodb',
        () => this.dynamoService.createSession(sessionData),
        () => this.fallbackCreateSession(sessionData)
      );

      return {
        success: true,
        data: result,
        executionTime: Date.now() - startTime,
        fromFallback: false,
        serviceName: 'dynamodb'
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
        executionTime: Date.now() - startTime,
        fromFallback: true,
        serviceName: 'dynamodb'
      };
    }
  }

  async getSession(sessionId: string): Promise<ToolExecutionResult<SessionData | null>> {
    const startTime = Date.now();
    
    try {
      const result = await circuitBreakerService.executeWithCircuitBreaker(
        'dynamodb',
        () => this.dynamoService.getSession(sessionId),
        () => this.fallbackGetSession(sessionId)
      );

      return {
        success: true,
        data: result,
        executionTime: Date.now() - startTime,
        fromFallback: false,
        serviceName: 'dynamodb'
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
        executionTime: Date.now() - startTime,
        fromFallback: true,
        serviceName: 'dynamodb'
      };
    }
  }

  // Web Search with Circuit Breaker
  async searchWeb(query: string, maxResults: number = 10): Promise<ToolExecutionResult<SearchResponse>> {
    const startTime = Date.now();
    
    try {
      const result = await circuitBreakerService.executeWithCircuitBreaker(
        'web_search',
        () => this.webSearchService.searchWeb(query, maxResults),
        () => this.fallbackWebSearch(query, maxResults)
      );

      return {
        success: true,
        data: result,
        executionTime: Date.now() - startTime,
        fromFallback: false,
        serviceName: 'web_search'
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
        executionTime: Date.now() - startTime,
        fromFallback: true,
        serviceName: 'web_search'
      };
    }
  }

  async searchGameDevelopment(query: string): Promise<ToolExecutionResult<SearchResponse>> {
    const startTime = Date.now();
    
    try {
      const result = await circuitBreakerService.executeWithCircuitBreaker(
        'web_search',
        () => this.webSearchService.searchGameDevelopment(query),
        () => this.fallbackGameDevSearch(query)
      );

      return {
        success: true,
        data: result,
        executionTime: Date.now() - startTime,
        fromFallback: false,
        serviceName: 'web_search'
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
        executionTime: Date.now() - startTime,
        fromFallback: true,
        serviceName: 'web_search'
      };
    }
  }

  // Code Execution with Circuit Breaker
  async executeGameCode(gameCode: string): Promise<ToolExecutionResult<ExecutionResult>> {
    const startTime = Date.now();
    
    try {
      const result = await circuitBreakerService.executeWithCircuitBreaker(
        'code_execution',
        () => this.codeExecutionService.executeGameCode(gameCode),
        () => this.fallbackCodeExecution(gameCode)
      );

      return {
        success: true,
        data: result,
        executionTime: Date.now() - startTime,
        fromFallback: false,
        serviceName: 'code_execution'
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
        executionTime: Date.now() - startTime,
        fromFallback: true,
        serviceName: 'code_execution'
      };
    }
  }

  async testGameFunctionality(gameCode: string, gameId: string): Promise<ToolExecutionResult<GameTestResult>> {
    const startTime = Date.now();
    
    try {
      const result = await circuitBreakerService.executeWithCircuitBreaker(
        'code_execution',
        () => this.codeExecutionService.testGameFunctionality(gameCode, gameId),
        () => this.fallbackGameTest(gameCode, gameId)
      );

      return {
        success: true,
        data: result,
        executionTime: Date.now() - startTime,
        fromFallback: false,
        serviceName: 'code_execution'
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
        executionTime: Date.now() - startTime,
        fromFallback: true,
        serviceName: 'code_execution'
      };
    }
  }

  // Fallback implementations
  private async fallbackStoreMemory(memory: AgentMemory): Promise<string> {
    // Store in DynamoDB as fallback
    const cacheKey = `memory:${memory.agentId}:${memory.sessionId}:${Date.now()}`;
    await this.dynamoService.cacheToolResult({
      cacheKey,
      toolType: 'database_query',
      data: memory,
      createdAt: Date.now(),
      expiresAt: Date.now() + (24 * 60 * 60 * 1000)
    });
    return cacheKey;
  }

  private async fallbackGetMemory(agentId: string, sessionId?: string): Promise<AgentMemory[]> {
    // Try to get from DynamoDB cache
    const cached = await this.dynamoService.getToolCacheByType('database_query', 50);
    return cached
      .filter(item => {
        const memory = item.data as AgentMemory;
        return memory.agentId === agentId && (!sessionId || memory.sessionId === sessionId);
      })
      .map(item => item.data as AgentMemory);
  }

  private async fallbackCreateSession(sessionData: any): Promise<void> {
    // Create minimal session in memory or log
    console.log('Fallback: Session created in memory only', sessionData);
  }

  private async fallbackGetSession(sessionId: string): Promise<SessionData | null> {
    // Return minimal session data
    return {
      sessionId,
      userId: 'unknown',
      createdAt: Date.now(),
      lastActivity: Date.now(),
      expiresAt: Date.now() + (60 * 60 * 1000),
      status: 'active'
    };
  }

  private async fallbackWebSearch(query: string, _maxResults: number): Promise<SearchResponse> {
    return {
      query,
      totalResults: 0,
      results: [],
      searchTime: 0,
      cached: false
    };
  }

  private async fallbackGameDevSearch(query: string): Promise<SearchResponse> {
    // Return some basic game development resources
    return {
      query,
      totalResults: 3,
      results: [
        {
          title: 'MDN Web Docs - Canvas API',
          url: 'https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API',
          snippet: 'The Canvas API provides a means for drawing graphics via JavaScript and the HTML canvas element.',
          displayUrl: 'developer.mozilla.org'
        },
        {
          title: 'HTML5 Game Development',
          url: 'https://html5gamedevelopment.com/',
          snippet: 'Learn HTML5 game development with tutorials and examples.',
          displayUrl: 'html5gamedevelopment.com'
        },
        {
          title: 'JavaScript Game Development',
          url: 'https://javascript.info/game-development',
          snippet: 'Modern JavaScript tutorial for game development.',
          displayUrl: 'javascript.info'
        }
      ],
      searchTime: 0,
      cached: false
    };
  }

  private async fallbackCodeExecution(gameCode: string): Promise<ExecutionResult> {
    // Basic syntax validation as fallback
    try {
      new Function(gameCode);
      return {
        success: true,
        output: 'Basic syntax validation passed (fallback mode)',
        executionTime: 0
      };
    } catch (error) {
      return {
        success: false,
        error: `Syntax error: ${error instanceof Error ? error.message : String(error)}`,
        executionTime: 0
      };
    }
  }

  private async fallbackGameTest(gameCode: string, gameId: string): Promise<GameTestResult> {
    return {
      gameId,
      testType: 'syntax',
      result: await this.fallbackCodeExecution(gameCode),
      timestamp: Date.now(),
      gameCode,
      testCases: []
    };
  }

  // Utility methods
  async storeRealtimeData(data: RealtimeGameData): Promise<ToolExecutionResult<void>> {
    const startTime = Date.now();
    
    try {
      await this.dynamoService.storeRealtimeData(data);
      return {
        success: true,
        executionTime: Date.now() - startTime,
        fromFallback: false,
        serviceName: 'dynamodb'
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
        executionTime: Date.now() - startTime,
        fromFallback: false,
        serviceName: 'dynamodb'
      };
    }
  }

  async getUserData(userId: string): Promise<ToolExecutionResult<UserData | null>> {
    const startTime = Date.now();
    
    try {
      const result = await circuitBreakerService.executeWithCircuitBreaker(
        'postgresql',
        () => this.postgresService.getUserData(userId)
      );

      return {
        success: true,
        data: result,
        executionTime: Date.now() - startTime,
        fromFallback: false,
        serviceName: 'postgresql'
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
        executionTime: Date.now() - startTime,
        fromFallback: true,
        serviceName: 'postgresql'
      };
    }
  }

  // Health check for all services
  async healthCheck(): Promise<{
    overall: boolean;
    services: {
      postgresql: boolean;
      dynamodb: boolean;
      webSearch: boolean;
      codeExecution: boolean;
    };
    circuitBreakers: { [serviceName: string]: boolean };
  }> {
    const services = {
      postgresql: await this.postgresService.getConnectionStatus(),
      dynamodb: await this.dynamoService.healthCheck(),
      webSearch: await this.webSearchService.healthCheck(),
      codeExecution: await this.codeExecutionService.healthCheck()
    };

    const circuitBreakers = await circuitBreakerService.healthCheck();

    const overall = Object.values(services).every(status => status);

    return {
      overall,
      services,
      circuitBreakers
    };
  }

  // Cleanup
  async shutdown(): Promise<void> {
    try {
      await this.postgresService.close();
      circuitBreakerService.shutdown();
      console.log('External tools integration shut down successfully');
    } catch (error) {
      console.error('Error during shutdown:', error);
    }
  }
}

export default ExternalToolsIntegration;
export type { ExternalToolsConfig, ToolExecutionResult };