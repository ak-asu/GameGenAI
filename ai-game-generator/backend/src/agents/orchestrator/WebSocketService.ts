import { ApiGatewayManagementApiClient, PostToConnectionCommand } from '@aws-sdk/client-apigatewaymanagementapi';

export interface WebSocketMessage {
  action: string;
  data: any;
  timestamp: number;
  sessionId?: string;
}

export interface GameGenerationProgress {
  stage: 'parsing' | 'designing' | 'coding' | 'testing' | 'deploying';
  progress: number;
  message: string;
  agentStatuses: AgentStatus[];
  estimatedTimeRemaining?: number;
}

export interface AgentStatus {
  agentType: 'prompt' | 'design' | 'code' | 'test' | 'monitor';
  status: 'idle' | 'processing' | 'completed' | 'error';
  progress?: number;
  message?: string;
  timestamp: number;
}

export class WebSocketService {
  private client: ApiGatewayManagementApiClient | null = null;
  private connectionId: string | null = null;
  private sessionId: string | null = null;
  private currentProgress: number = 0;
  private agentStatuses: AgentStatus[] = [];

  constructor(
    private websocketEndpoint?: string
  ) {
    if (websocketEndpoint) {
      this.client = new ApiGatewayManagementApiClient({
        endpoint: websocketEndpoint,
      });
    }
  }

  public setConnection(connectionId: string, sessionId?: string): void {
    this.connectionId = connectionId;
    this.sessionId = sessionId || null;
    this.currentProgress = 0;
    this.agentStatuses = [];
  }

  public async sendMessage(message: WebSocketMessage): Promise<void> {
    if (!this.client || !this.connectionId) {
      console.log('WebSocket not configured, message would be:', message);
      return;
    }

    try {
      const command = new PostToConnectionCommand({
        ConnectionId: this.connectionId,
        Data: JSON.stringify(message),
      });

      await this.client.send(command);
      console.log(`WebSocket message sent to ${this.connectionId}:`, message);
    } catch (error: any) {
      console.error(`Failed to send WebSocket message to ${this.connectionId}:`, error);
      
      // If the connection is stale (410), we should handle it gracefully
      if (error.statusCode === 410) {
        console.log(`Connection ${this.connectionId} is stale, removing from tracking`);
        this.connectionId = null;
      }
      
      // Don't throw the error - we don't want WebSocket failures to break the workflow
    }
  }

  public async sendProgress(step: string, message: string, progress?: number): Promise<void> {
    // Map step names to frontend stage names
    const stageMapping: Record<string, 'parsing' | 'designing' | 'coding' | 'testing' | 'deploying'> = {
      'initialization': 'parsing',
      'prompt': 'parsing',
      'design': 'designing',
      'code': 'coding',
      'test': 'testing',
      'monitor': 'deploying'
    };

    // Map step names to agent types
    const agentMapping: Record<string, 'prompt' | 'design' | 'code' | 'test' | 'monitor'> = {
      'initialization': 'prompt',
      'prompt': 'prompt',
      'design': 'design',
      'code': 'code',
      'test': 'test',
      'monitor': 'monitor'
    };

    const stage = stageMapping[step] || 'parsing';
    const agentType = agentMapping[step] || 'prompt';

    // Update progress based on step
    const progressMapping: Record<string, number> = {
      'initialization': 5,
      'prompt': 20,
      'design': 40,
      'code': 70,
      'test': 90,
      'monitor': 100
    };

    this.currentProgress = progress || progressMapping[step] || this.currentProgress;

    // Update agent status
    const existingAgentIndex = this.agentStatuses.findIndex(a => a.agentType === agentType);
    const agentStatus: AgentStatus = {
      agentType,
      status: 'processing',
      progress: this.currentProgress,
      message,
      timestamp: Date.now()
    };

    if (existingAgentIndex >= 0) {
      this.agentStatuses[existingAgentIndex] = agentStatus;
    } else {
      this.agentStatuses.push(agentStatus);
    }

    // Calculate estimated time remaining (rough estimate)
    const estimatedTimeRemaining = this.currentProgress > 0 
      ? Math.max(0, (100 - this.currentProgress) * 2) // 2 seconds per percent remaining
      : 120;

    const progressData: GameGenerationProgress = {
      stage,
      progress: this.currentProgress,
      message,
      agentStatuses: [...this.agentStatuses],
      estimatedTimeRemaining
    };

    await this.sendMessage({
      action: 'gameGenerationProgress',
      data: progressData,
      timestamp: Date.now(),
      sessionId: this.sessionId || undefined
    });
  }

  public async sendError(message: string, error?: string): Promise<void> {
    // Mark current agent as error
    if (this.agentStatuses.length > 0) {
      const lastAgent = this.agentStatuses[this.agentStatuses.length - 1];
      lastAgent.status = 'error';
      lastAgent.message = error || message;
    }

    await this.sendMessage({
      action: 'gameError',
      data: {
        message,
        error,
        agentStatuses: [...this.agentStatuses]
      },
      timestamp: Date.now(),
      sessionId: this.sessionId || undefined
    });
  }

  public async sendSuccess(data: any): Promise<void> {
    // Mark all agents as completed
    this.agentStatuses.forEach(agent => {
      agent.status = 'completed';
      agent.progress = 100;
    });

    this.currentProgress = 100;

    await this.sendMessage({
      action: 'gameGenerated',
      data: {
        ...data,
        progress: {
          stage: 'deploying' as const,
          progress: 100,
          message: 'Game generation completed successfully!',
          agentStatuses: [...this.agentStatuses]
        }
      },
      timestamp: Date.now(),
      sessionId: this.sessionId || undefined
    });
  }
}