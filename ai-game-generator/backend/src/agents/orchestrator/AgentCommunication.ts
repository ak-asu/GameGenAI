import { ApiGatewayManagementApiClient, PostToConnectionCommand } from '@aws-sdk/client-apigatewaymanagementapi';
import { SQSClient, SendMessageCommand, ReceiveMessageCommand, DeleteMessageCommand } from '@aws-sdk/client-sqs';
import { v4 as uuidv4 } from 'uuid';

import { AgentMessage, AgentResponse, Logger, MetricsCollector } from './types';

export interface CommunicationConfig {
  region: string;
  websocketEndpoint?: string;
  sqsQueueUrl?: string;
  enableWebSocket: boolean;
  enableSQS: boolean;
  messageRetentionHours: number;
}

export interface ConnectionInfo {
  connectionId: string;
  sessionId: string;
  userId?: string;
  connectedAt: Date;
  lastActivity: Date;
}

export class AgentCommunication {
  private apiGatewayClient?: ApiGatewayManagementApiClient;
  private sqsClient?: SQSClient;
  private config: CommunicationConfig;
  private logger: Logger;
  private metrics: MetricsCollector;
  private connections: Map<string, ConnectionInfo> = new Map();
  private messageHandlers: Map<string, (message: AgentMessage) => Promise<void>> = new Map();

  constructor(config: CommunicationConfig, logger: Logger, metrics: MetricsCollector) {
    this.config = config;
    this.logger = logger;
    this.metrics = metrics;

    if (config.enableWebSocket && config.websocketEndpoint) {
      this.apiGatewayClient = new ApiGatewayManagementApiClient({
        region: config.region,
        endpoint: config.websocketEndpoint
      });
    }

    if (config.enableSQS && config.sqsQueueUrl) {
      this.sqsClient = new SQSClient({ region: config.region });
    }
  }

  // WebSocket connection management
  public async handleConnect(connectionId: string, sessionId: string, userId?: string): Promise<void> {
    const connectionInfo: ConnectionInfo = {
      connectionId,
      sessionId,
      userId,
      connectedAt: new Date(),
      lastActivity: new Date()
    };

    this.connections.set(connectionId, connectionInfo);
    
    this.logger.info('WebSocket connection established', { 
      connectionId, 
      sessionId, 
      userId 
    });

    this.metrics.increment('websocket.connections', 1);

    // Send welcome message
    await this.sendToConnection(connectionId, {
      type: 'connection_established',
      sessionId,
      timestamp: new Date().toISOString()
    });
  }

  public async handleDisconnect(connectionId: string): Promise<void> {
    const connection = this.connections.get(connectionId);
    if (connection) {
      this.connections.delete(connectionId);
      
      this.logger.info('WebSocket connection closed', { 
        connectionId, 
        sessionId: connection.sessionId,
        duration: Date.now() - connection.connectedAt.getTime()
      });

      this.metrics.increment('websocket.disconnections', 1);
    }
  }

  public async sendToConnection(connectionId: string, data: any): Promise<boolean> {
    if (!this.apiGatewayClient) {
      this.logger.warn('WebSocket not configured, cannot send message');
      return false;
    }

    try {
      await this.apiGatewayClient.send(new PostToConnectionCommand({
        ConnectionId: connectionId,
        Data: JSON.stringify(data)
      }));

      // Update last activity
      const connection = this.connections.get(connectionId);
      if (connection) {
        connection.lastActivity = new Date();
      }

      this.metrics.increment('websocket.messages_sent', 1);
      return true;
    } catch (error: any) {
      this.logger.error('Failed to send WebSocket message', error, { connectionId });
      
      // If connection is gone, remove it
      if (error.statusCode === 410) {
        this.connections.delete(connectionId);
      }
      
      this.metrics.increment('websocket.send_errors', 1);
      return false;
    }
  }

  public async broadcastToSession(sessionId: string, data: any): Promise<number> {
    let successCount = 0;
    
    for (const [connectionId, connection] of this.connections.entries()) {
      if (connection.sessionId === sessionId) {
        const success = await this.sendToConnection(connectionId, data);
        if (success) {
          successCount++;
        }
      }
    }

    this.logger.debug('Broadcast to session completed', { 
      sessionId, 
      successCount, 
      totalConnections: this.connections.size 
    });

    return successCount;
  }

  public async broadcastToUser(userId: string, data: any): Promise<number> {
    let successCount = 0;
    
    for (const [connectionId, connection] of this.connections.entries()) {
      if (connection.userId === userId) {
        const success = await this.sendToConnection(connectionId, data);
        if (success) {
          successCount++;
        }
      }
    }

    this.logger.debug('Broadcast to user completed', { 
      userId, 
      successCount 
    });

    return successCount;
  }

  // Agent message handling
  public async sendAgentMessage(message: AgentMessage): Promise<void> {
    // Send via WebSocket if available
    if (this.config.enableWebSocket) {
      await this.broadcastToSession(message.sessionId, {
        type: 'agent_message',
        message
      });
    }

    // Send via SQS for reliable processing
    if (this.config.enableSQS && this.sqsClient) {
      await this.sqsClient.send(new SendMessageCommand({
        QueueUrl: this.config.sqsQueueUrl,
        MessageBody: JSON.stringify(message),
        MessageAttributes: {
          sessionId: {
            StringValue: message.sessionId,
            DataType: 'String'
          },
          agentName: {
            StringValue: message.agentName,
            DataType: 'String'
          },
          messageType: {
            StringValue: message.type,
            DataType: 'String'
          }
        }
      }));
    }

    this.logger.debug('Agent message sent', { 
      messageId: message.id,
      sessionId: message.sessionId,
      agentName: message.agentName,
      type: message.type
    });

    this.metrics.increment('agent.messages_sent', 1, {
      agent: message.agentName,
      type: message.type
    });
  }

  public async receiveAgentMessages(maxMessages: number = 10): Promise<AgentMessage[]> {
    if (!this.config.enableSQS || !this.sqsClient) {
      return [];
    }

    try {
      const response = await this.sqsClient.send(new ReceiveMessageCommand({
        QueueUrl: this.config.sqsQueueUrl,
        MaxNumberOfMessages: maxMessages,
        WaitTimeSeconds: 1,
        MessageAttributeNames: ['All']
      }));

      if (!response.Messages) {
        return [];
      }

      const messages: AgentMessage[] = [];
      
      for (const sqsMessage of response.Messages) {
        try {
          const agentMessage: AgentMessage = JSON.parse(sqsMessage.Body!);
          messages.push(agentMessage);

          // Delete processed message
          await this.sqsClient.send(new DeleteMessageCommand({
            QueueUrl: this.config.sqsQueueUrl,
            ReceiptHandle: sqsMessage.ReceiptHandle
          }));

        } catch (error) {
          this.logger.error('Failed to parse agent message', error as Error, {
            messageId: sqsMessage.MessageId
          });
        }
      }

      this.metrics.increment('agent.messages_received', messages.length);
      return messages;
    } catch (error) {
      this.logger.error('Failed to receive agent messages', error as Error);
      return [];
    }
  }

  public registerMessageHandler(
    messageType: string, 
    handler: (message: AgentMessage) => Promise<void>
  ): void {
    this.messageHandlers.set(messageType, handler);
    this.logger.debug('Message handler registered', { messageType });
  }

  public async processMessages(): Promise<void> {
    const messages = await this.receiveAgentMessages();
    
    for (const message of messages) {
      const handler = this.messageHandlers.get(message.type);
      if (handler) {
        try {
          await handler(message);
          this.metrics.increment('agent.messages_processed', 1, {
            type: message.type
          });
        } catch (error) {
          this.logger.error('Message handler failed', error as Error, {
            messageId: message.id,
            messageType: message.type
          });
          this.metrics.increment('agent.message_handler_errors', 1, {
            type: message.type
          });
        }
      } else {
        this.logger.warn('No handler for message type', { 
          messageType: message.type,
          messageId: message.id 
        });
      }
    }
  }

  // Status updates
  public async sendStatusUpdate(
    sessionId: string, 
    status: string, 
    message?: string, 
    progress?: number
  ): Promise<void> {
    const statusMessage = {
      type: 'status_update',
      sessionId,
      status,
      message,
      progress,
      timestamp: new Date().toISOString()
    };

    await this.broadcastToSession(sessionId, statusMessage);
    
    this.logger.debug('Status update sent', { 
      sessionId, 
      status, 
      message, 
      progress 
    });
  }

  public async sendProgressUpdate(
    sessionId: string, 
    step: string, 
    progress: number, 
    message?: string
  ): Promise<void> {
    const progressMessage = {
      type: 'progress_update',
      sessionId,
      step,
      progress,
      message,
      timestamp: new Date().toISOString()
    };

    await this.broadcastToSession(sessionId, progressMessage);
    
    this.logger.debug('Progress update sent', { 
      sessionId, 
      step, 
      progress, 
      message 
    });
  }

  public async sendErrorNotification(
    sessionId: string, 
    error: string, 
    recoverable: boolean = true
  ): Promise<void> {
    const errorMessage = {
      type: 'error_notification',
      sessionId,
      error,
      recoverable,
      timestamp: new Date().toISOString()
    };

    await this.broadcastToSession(sessionId, errorMessage);
    
    this.logger.debug('Error notification sent', { 
      sessionId, 
      error, 
      recoverable 
    });
  }

  public async sendGameReady(
    sessionId: string, 
    gameId: string, 
    gameCode: any
  ): Promise<void> {
    const gameReadyMessage = {
      type: 'game_ready',
      sessionId,
      gameId,
      gameCode,
      timestamp: new Date().toISOString()
    };

    await this.broadcastToSession(sessionId, gameReadyMessage);
    
    this.logger.info('Game ready notification sent', { 
      sessionId, 
      gameId 
    });
  }

  // Utility methods
  public getActiveConnections(): ConnectionInfo[] {
    return Array.from(this.connections.values());
  }

  public getConnectionsBySession(sessionId: string): ConnectionInfo[] {
    return Array.from(this.connections.values())
      .filter(conn => conn.sessionId === sessionId);
  }

  public getConnectionsByUser(userId: string): ConnectionInfo[] {
    return Array.from(this.connections.values())
      .filter(conn => conn.userId === userId);
  }

  public async cleanupStaleConnections(maxIdleMinutes: number = 30): Promise<number> {
    const cutoffTime = new Date(Date.now() - maxIdleMinutes * 60000);
    let cleanedCount = 0;

    for (const [connectionId, connection] of this.connections.entries()) {
      if (connection.lastActivity < cutoffTime) {
        this.connections.delete(connectionId);
        cleanedCount++;
        
        this.logger.debug('Cleaned up stale connection', { 
          connectionId, 
          sessionId: connection.sessionId,
          lastActivity: connection.lastActivity
        });
      }
    }

    if (cleanedCount > 0) {
      this.logger.info('Cleaned up stale connections', { cleanedCount });
      this.metrics.increment('websocket.stale_connections_cleaned', cleanedCount);
    }

    return cleanedCount;
  }

  public createAgentMessage(
    sessionId: string,
    agentName: string,
    type: 'request' | 'response' | 'error' | 'status',
    payload: any,
    correlationId?: string
  ): AgentMessage {
    return {
      id: uuidv4(),
      sessionId,
      agentName,
      type,
      payload,
      timestamp: new Date(),
      correlationId
    };
  }
}