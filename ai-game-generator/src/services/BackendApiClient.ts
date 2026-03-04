// Backend API client for HTTP requests to the agent orchestration system
import type { 
  GameCode, 
  GeneratedGame
} from '../types';

export interface ApiConfig {
  baseUrl: string;
  apiKey?: string;
  timeout?: number;
  retryAttempts?: number;
}

export interface ApiResponse<T = any> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
  timestamp: number;
}

export interface GameGenerationRequest {
  prompt: string;
  sessionId: string;
  preferences?: {
    genre?: string;
    difficulty?: string;
    visualStyle?: string;
  };
}

export interface ClarificationRequest {
  sessionId: string;
  conversationId: string;
  response: string;
  context: any;
}

export interface GameFixRequest {
  gameId: string;
  sessionId: string;
  error: {
    type: string;
    message: string;
    stack?: string;
  };
}

export interface GameGenerationResponse {
  gameId: string;
  status: 'processing' | 'completed' | 'error';
  message?: string;
}

export class BackendApiClient {
  private config: ApiConfig;
  private abortController: AbortController | null = null;

  constructor(config: ApiConfig) {
    this.config = {
      timeout: 30000,
      retryAttempts: 3,
      ...config
    };
  }

  /**
   * Generate a game from a text prompt
   */
  async generateGame(request: GameGenerationRequest): Promise<ApiResponse<GameGenerationResponse>> {
    return this.makeRequest('/games', {
      method: 'POST',
      body: JSON.stringify(request)
    });
  }

  /**
   * Generate a random game
   */
  async generateRandomGame(sessionId: string): Promise<ApiResponse<GameGenerationResponse>> {
    return this.makeRequest('/games', {
      method: 'POST',
      body: JSON.stringify({ 
        prompt: 'Generate a random fun game',
        sessionId 
      })
    });
  }

  /**
   * Send clarification response
   */
  async sendClarification(request: ClarificationRequest): Promise<ApiResponse<GameGenerationResponse>> {
    return this.makeRequest('/games', {
      method: 'POST',
      body: JSON.stringify({
        prompt: request.response,
        sessionId: request.sessionId,
        context: request.context
      })
    });
  }

  /**
   * Request game fix for runtime errors
   */
  async requestGameFix(request: GameFixRequest): Promise<ApiResponse<GameCode>> {
    return this.makeRequest(`/games/${request.gameId}`, {
      method: 'PUT',
      body: JSON.stringify({
        action: 'fix',
        error: request.error,
        sessionId: request.sessionId
      })
    });
  }

  /**
   * Get game by ID
   */
  async getGame(gameId: string): Promise<ApiResponse<GeneratedGame>> {
    return this.makeRequest(`/games/${gameId}`, {
      method: 'GET'
    });
  }

  /**
   * Get session games
   */
  async getSessionGames(sessionId: string): Promise<ApiResponse<GeneratedGame[]>> {
    return this.makeRequest(`/games?sessionId=${sessionId}`, {
      method: 'GET'
    });
  }

  /**
   * Update game metadata
   */
  async updateGameMetadata(gameId: string, metadata: Partial<GeneratedGame>): Promise<ApiResponse<GeneratedGame>> {
    return this.makeRequest(`/games/${gameId}`, {
      method: 'PUT',
      body: JSON.stringify(metadata)
    });
  }

  /**
   * Report runtime error (via WebSocket)
   */
  async reportRuntimeError(error: {
    gameId: string;
    sessionId: string;
    error: any;
    timestamp: number;
  }): Promise<ApiResponse<void>> {
    // Runtime errors are reported via WebSocket, not HTTP
    console.log('Runtime error reported via WebSocket:', error);
    return {
      success: true,
      data: undefined,
      timestamp: Date.now()
    };
  }

  /**
   * Report performance metrics (via WebSocket)
   */
  async reportPerformanceMetrics(metrics: {
    gameId: string;
    sessionId: string;
    metrics: any;
    timestamp: number;
  }): Promise<ApiResponse<void>> {
    // Performance metrics are reported via WebSocket, not HTTP
    console.log('Performance metrics reported via WebSocket:', metrics);
    return {
      success: true,
      data: undefined,
      timestamp: Date.now()
    };
  }

  /**
   * Get agent status
   */
  async getAgentStatus(sessionId: string): Promise<ApiResponse<any>> {
    return this.makeRequest(`/sessions/${sessionId}`, {
      method: 'GET'
    });
  }

  /**
   * Query Amazon Q for assistance (placeholder - not implemented in backend)
   */
  async queryAmazonQ(request: {
    question: string;
    context: any;
    conversationId?: string;
    parentMessageId?: string;
  }): Promise<ApiResponse<any>> {
    // Amazon Q integration is handled separately
    console.log('Amazon Q query:', request);
    return {
      success: false,
      error: 'Amazon Q integration not implemented in backend yet',
      timestamp: Date.now()
    };
  }

  /**
   * Cancel current operation
   */
  cancelCurrentRequest(): void {
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }
  }

  /**
   * Health check
   */
  async healthCheck(): Promise<ApiResponse<{ status: string; timestamp: number }>> {
    return this.makeRequest('/games', {
      method: 'GET'
    });
  }

  // Private methods
  private async makeRequest<T = any>(
    endpoint: string, 
    options: RequestInit = {}
  ): Promise<ApiResponse<T>> {
    const url = `${this.config.baseUrl}${endpoint}`;
    
    // Create new abort controller for this request
    this.abortController = new AbortController();
    
    const requestOptions: RequestInit = {
      ...options,
      signal: this.abortController.signal,
      headers: {
        'Content-Type': 'application/json',
        ...this.getAuthHeaders(),
        ...options.headers
      }
    };

    let lastError: Error | null = null;
    
    // Retry logic
    for (let attempt = 0; attempt < (this.config.retryAttempts || 3); attempt++) {
      try {
        const response = await this.fetchWithTimeout(url, requestOptions);
        
        if (!response.ok) {
          const errorData = await this.parseErrorResponse(response);
          return {
            success: false,
            error: errorData.message || `HTTP ${response.status}: ${response.statusText}`,
            timestamp: Date.now()
          };
        }

        const data = await response.json();
        return {
          success: true,
          data,
          timestamp: Date.now()
        };

      } catch (error) {
        lastError = error instanceof Error ? error : new Error('Unknown error');
        
        // Don't retry if request was aborted
        if (lastError.name === 'AbortError') {
          return {
            success: false,
            error: 'Request cancelled',
            timestamp: Date.now()
          };
        }

        // Don't retry on the last attempt
        if (attempt === (this.config.retryAttempts || 3) - 1) {
          break;
        }

        // Wait before retrying (exponential backoff)
        await this.delay(Math.pow(2, attempt) * 1000);
      }
    }

    return {
      success: false,
      error: lastError?.message || 'Request failed after retries',
      timestamp: Date.now()
    };
  }

  private async fetchWithTimeout(url: string, options: RequestInit): Promise<Response> {
    const timeoutId = setTimeout(() => {
      if (this.abortController) {
        this.abortController.abort();
      }
    }, this.config.timeout);

    try {
      const response = await fetch(url, options);
      clearTimeout(timeoutId);
      return response;
    } catch (error) {
      clearTimeout(timeoutId);
      throw error;
    }
  }

  private getAuthHeaders(): Record<string, string> {
    const headers: Record<string, string> = {};
    
    if (this.config.apiKey) {
      headers['Authorization'] = `Bearer ${this.config.apiKey}`;
    }

    return headers;
  }

  private async parseErrorResponse(response: Response): Promise<{ message: string }> {
    try {
      const errorData = await response.json();
      return {
        message: errorData.message || errorData.error || 'Unknown error'
      };
    } catch {
      return {
        message: `HTTP ${response.status}: ${response.statusText}`
      };
    }
  }

  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

// Default configuration for development
export const createDefaultApiClient = (): BackendApiClient => {
  const config: ApiConfig = {
    baseUrl: import.meta.env.VITE_API_BASE_URL || 'http://localhost:3001',
    apiKey: import.meta.env.VITE_API_KEY,
    timeout: 60000, // 60 seconds for game generation
    retryAttempts: 3
  };

  return new BackendApiClient(config);
};

// Singleton instance
let apiClientInstance: BackendApiClient | null = null;

export const getApiClient = (): BackendApiClient => {
  if (!apiClientInstance) {
    apiClientInstance = createDefaultApiClient();
  }
  return apiClientInstance;
};