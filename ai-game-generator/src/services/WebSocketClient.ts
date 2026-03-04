// WebSocket client for real-time communication with backend agents
export interface WebSocketMessage {
  action: string;
  data: any;
  timestamp: number;
  sessionId: string;
}

export interface AgentStatus {
  agentType: 'prompt' | 'design' | 'code' | 'test' | 'monitor';
  status: 'idle' | 'processing' | 'completed' | 'error';
  progress?: number;
  message?: string;
  timestamp: number;
}

export interface GameGenerationProgress {
  stage: 'parsing' | 'designing' | 'coding' | 'testing' | 'deploying';
  progress: number;
  message: string;
  agentStatuses: AgentStatus[];
  estimatedTimeRemaining?: number;
}

export interface WebSocketConfig {
  url: string;
  sessionId: string;
  reconnectAttempts?: number;
  reconnectDelay?: number;
  heartbeatInterval?: number;
}

export class WebSocketClient {
  private ws: WebSocket | null = null;
  private config: WebSocketConfig;
  private reconnectCount = 0;
  private heartbeatTimer: number | null = null;
  private isConnected = false;
  private messageQueue: WebSocketMessage[] = [];
  
  // Event handlers
  private onConnectHandlers: Array<() => void> = [];
  private onDisconnectHandlers: Array<() => void> = [];
  private onMessageHandlers: Array<(message: WebSocketMessage) => void> = [];
  private onErrorHandlers: Array<(error: Event) => void> = [];
  private onProgressHandlers: Array<(progress: GameGenerationProgress) => void> = [];
  private onAgentStatusHandlers: Array<(status: AgentStatus) => void> = [];

  constructor(config: WebSocketConfig) {
    this.config = {
      reconnectAttempts: 5,
      reconnectDelay: 1000,
      heartbeatInterval: 30000,
      ...config
    };
  }

  /**
   * Connect to WebSocket server
   */
  async connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      try {
        this.ws = new WebSocket(this.config.url);

        this.ws.onopen = () => {
          console.log('WebSocket connected');
          this.isConnected = true;
          this.reconnectCount = 0;
          
          // Send session initialization
          this.send({
            action: 'initialize',
            data: { sessionId: this.config.sessionId },
            timestamp: Date.now(),
            sessionId: this.config.sessionId
          });

          // Start heartbeat
          this.startHeartbeat();

          // Process queued messages
          this.processMessageQueue();

          // Notify handlers
          this.onConnectHandlers.forEach(handler => handler());
          
          resolve();
        };

        this.ws.onmessage = (event) => {
          try {
            const message: WebSocketMessage = JSON.parse(event.data);
            this.handleMessage(message);
          } catch (error) {
            console.error('Failed to parse WebSocket message:', error);
          }
        };

        this.ws.onerror = (error) => {
          console.error('WebSocket error:', error);
          this.onErrorHandlers.forEach(handler => handler(error));
          reject(error);
        };

        this.ws.onclose = (event) => {
          console.log('WebSocket disconnected:', event.code, event.reason);
          this.isConnected = false;
          this.stopHeartbeat();
          
          // Notify handlers
          this.onDisconnectHandlers.forEach(handler => handler());

          // Attempt reconnection if not intentional
          if (event.code !== 1000 && this.reconnectCount < (this.config.reconnectAttempts || 5)) {
            this.scheduleReconnect();
          }
        };

      } catch (error) {
        reject(error);
      }
    });
  }

  /**
   * Disconnect from WebSocket server
   */
  disconnect(): void {
    if (this.ws) {
      this.ws.close(1000, 'Client disconnect');
      this.ws = null;
    }
    this.stopHeartbeat();
    this.isConnected = false;
  }

  /**
   * Send message to server
   */
  send(message: WebSocketMessage): void {
    if (this.isConnected && this.ws) {
      this.ws.send(JSON.stringify(message));
    } else {
      // Queue message for later sending
      this.messageQueue.push(message);
    }
  }

  /**
   * Send game generation request
   */
  generateGame(prompt: string): void {
    this.send({
      action: 'generateGame',
      data: { prompt },
      timestamp: Date.now(),
      sessionId: this.config.sessionId
    });
  }

  /**
   * Send clarification response
   */
  sendClarification(response: string, context: any): void {
    this.send({
      action: 'clarificationResponse',
      data: { response, context },
      timestamp: Date.now(),
      sessionId: this.config.sessionId
    });
  }

  /**
   * Request random game generation
   */
  generateRandomGame(): void {
    this.send({
      action: 'generateRandomGame',
      data: {},
      timestamp: Date.now(),
      sessionId: this.config.sessionId
    });
  }

  /**
   * Report runtime error
   */
  reportRuntimeError(error: any): void {
    this.send({
      action: 'runtimeError',
      data: error,
      timestamp: Date.now(),
      sessionId: this.config.sessionId
    });
  }

  /**
   * Request game fix
   */
  requestGameFix(gameId: string, error: any): void {
    this.send({
      action: 'fixGame',
      data: { gameId, error },
      timestamp: Date.now(),
      sessionId: this.config.sessionId
    });
  }

  // Event handler registration methods
  onConnect(handler: () => void): void {
    this.onConnectHandlers.push(handler);
  }

  onDisconnect(handler: () => void): void {
    this.onDisconnectHandlers.push(handler);
  }

  onMessage(handler: (message: WebSocketMessage) => void): void {
    this.onMessageHandlers.push(handler);
  }

  onError(handler: (error: Event) => void): void {
    this.onErrorHandlers.push(handler);
  }

  onProgress(handler: (progress: GameGenerationProgress) => void): void {
    this.onProgressHandlers.push(handler);
  }

  onAgentStatus(handler: (status: AgentStatus) => void): void {
    this.onAgentStatusHandlers.push(handler);
  }

  // Private methods
  private handleMessage(message: WebSocketMessage): void {
    // Handle specific message types
    switch (message.action) {
      case 'gameGenerationProgress':
        this.onProgressHandlers.forEach(handler => handler(message.data));
        break;
      case 'agentStatus':
        this.onAgentStatusHandlers.forEach(handler => handler(message.data));
        break;
      case 'gameGenerated':
      case 'clarificationRequired':
      case 'gameError':
      case 'hotPatch':
        // Forward to general message handlers
        this.onMessageHandlers.forEach(handler => handler(message));
        break;
      case 'heartbeat':
        // Respond to heartbeat
        this.send({
          action: 'heartbeatResponse',
          data: {},
          timestamp: Date.now(),
          sessionId: this.config.sessionId
        });
        break;
      default:
        console.log('Unknown WebSocket message:', message);
        this.onMessageHandlers.forEach(handler => handler(message));
    }
  }

  private scheduleReconnect(): void {
    this.reconnectCount++;
    const delay = this.config.reconnectDelay! * Math.pow(2, this.reconnectCount - 1);
    
    console.log(`Scheduling reconnect attempt ${this.reconnectCount} in ${delay}ms`);
    
    setTimeout(() => {
      if (!this.isConnected) {
        console.log(`Reconnect attempt ${this.reconnectCount}`);
        this.connect().catch(error => {
          console.error('Reconnect failed:', error);
        });
      }
    }, delay);
  }

  private startHeartbeat(): void {
    if (this.config.heartbeatInterval) {
      this.heartbeatTimer = window.setInterval(() => {
        if (this.isConnected) {
          this.send({
            action: 'heartbeat',
            data: {},
            timestamp: Date.now(),
            sessionId: this.config.sessionId
          });
        }
      }, this.config.heartbeatInterval);
    }
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private processMessageQueue(): void {
    while (this.messageQueue.length > 0) {
      const message = this.messageQueue.shift();
      if (message) {
        this.send(message);
      }
    }
  }

  // Getters
  get connected(): boolean {
    return this.isConnected;
  }

  get readyState(): number {
    return this.ws?.readyState || WebSocket.CLOSED;
  }
}