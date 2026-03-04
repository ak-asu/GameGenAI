import { DynamoDBClient, PutItemCommand, GetItemCommand, UpdateItemCommand, DeleteItemCommand, QueryCommand } from '@aws-sdk/client-dynamodb';
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { v4 as uuidv4 } from 'uuid';

import { AgentSession, SessionMemory, Logger } from './types';

export interface SessionManagerConfig {
  dynamoTableName: string;
  s3BucketName: string;
  region: string;
  sessionTtlHours: number;
  memoryCompressionThreshold: number;
}

export class SessionManager {
  private dynamoClient: DynamoDBClient;
  private s3Client: S3Client;
  private config: SessionManagerConfig;
  private logger: Logger;
  private memoryCache: Map<string, AgentSession> = new Map();
  private cacheMaxSize: number = 1000;

  constructor(config: SessionManagerConfig, logger: Logger) {
    this.config = config;
    this.logger = logger;
    this.dynamoClient = new DynamoDBClient({ region: config.region });
    this.s3Client = new S3Client({ region: config.region });
    
    // Start cleanup interval
    this.startCleanupInterval();
  }

  public async createSession(
    sessionId: string,
    gameId: string,
    prompt: string,
    userId?: string
  ): Promise<AgentSession> {
    const session: AgentSession = {
      sessionId,
      gameId,
      userId,
      status: 'initializing',
      currentStep: {
        name: 'initialization',
        status: 'pending',
        retryCount: 0
      },
      memory: {
        prompt,
        errors: [],
        agentOutputs: {},
        retryCount: 0,
        maxRetries: 3
      },
      createdAt: new Date(),
      updatedAt: new Date()
    };

    await this.persistSession(session);
    this.addToCache(session);
    
    this.logger.info('Session created', { sessionId, gameId });
    return session;
  }

  public async getSession(sessionId: string): Promise<AgentSession | null> {
    // Check cache first
    const cachedSession = this.memoryCache.get(sessionId);
    if (cachedSession) {
      this.logger.debug('Session retrieved from cache', { sessionId });
      return cachedSession;
    }

    // Retrieve from DynamoDB
    try {
      const response = await this.dynamoClient.send(new GetItemCommand({
        TableName: this.config.dynamoTableName,
        Key: { sessionId: { S: sessionId } }
      }));

      if (!response.Item) {
        this.logger.debug('Session not found', { sessionId });
        return null;
      }

      const session = await this.deserializeSession(response.Item);
      this.addToCache(session);
      
      this.logger.debug('Session retrieved from DynamoDB', { sessionId });
      return session;
    } catch (error) {
      this.logger.error('Failed to retrieve session', error as Error, { sessionId });
      return null;
    }
  }

  public async updateSession(session: AgentSession): Promise<void> {
    session.updatedAt = new Date();
    
    try {
      await this.persistSession(session);
      this.addToCache(session);
      
      this.logger.debug('Session updated', { 
        sessionId: session.sessionId,
        status: session.status,
        currentStep: session.currentStep.name
      });
    } catch (error) {
      this.logger.error('Failed to update session', error as Error, { 
        sessionId: session.sessionId 
      });
      throw error;
    }
  }

  public async deleteSession(sessionId: string): Promise<void> {
    try {
      // Remove from cache
      this.memoryCache.delete(sessionId);

      // Delete from DynamoDB
      await this.dynamoClient.send(new DeleteItemCommand({
        TableName: this.config.dynamoTableName,
        Key: { sessionId: { S: sessionId } }
      }));

      // Delete memory data from S3 if it exists
      try {
        await this.s3Client.send(new DeleteObjectCommand({
          Bucket: this.config.s3BucketName,
          Key: `sessions/${sessionId}/memory.json`
        }));
      } catch (s3Error) {
        // S3 object might not exist, which is fine
        this.logger.debug('S3 memory object not found during deletion', { sessionId });
      }

      this.logger.info('Session deleted', { sessionId });
    } catch (error) {
      this.logger.error('Failed to delete session', error as Error, { sessionId });
      throw error;
    }
  }

  public async getUserSessions(userId: string, limit: number = 50): Promise<AgentSession[]> {
    try {
      const response = await this.dynamoClient.send(new QueryCommand({
        TableName: this.config.dynamoTableName,
        IndexName: 'UserIdIndex',
        KeyConditionExpression: 'userId = :userId',
        ExpressionAttributeValues: {
          ':userId': { S: userId }
        },
        Limit: limit,
        ScanIndexForward: false // Most recent first
      }));

      if (!response.Items) {
        return [];
      }

      const sessions = await Promise.all(
        response.Items.map(item => this.deserializeSession(item))
      );

      this.logger.debug('Retrieved user sessions', { userId, count: sessions.length });
      return sessions;
    } catch (error) {
      this.logger.error('Failed to retrieve user sessions', error as Error, { userId });
      return [];
    }
  }

  public async getActiveSessions(): Promise<AgentSession[]> {
    try {
      const response = await this.dynamoClient.send(new QueryCommand({
        TableName: this.config.dynamoTableName,
        IndexName: 'StatusIndex',
        KeyConditionExpression: '#status = :status',
        ExpressionAttributeNames: {
          '#status': 'status'
        },
        ExpressionAttributeValues: {
          ':status': { S: 'processing' }
        }
      }));

      if (!response.Items) {
        return [];
      }

      const sessions = await Promise.all(
        response.Items.map(item => this.deserializeSession(item))
      );

      this.logger.debug('Retrieved active sessions', { count: sessions.length });
      return sessions;
    } catch (error) {
      this.logger.error('Failed to retrieve active sessions', error as Error);
      return [];
    }
  }

  public async isolateSession(sessionId: string): Promise<SessionMemory> {
    const session = await this.getSession(sessionId);
    if (!session) {
      throw new Error(`Session not found: ${sessionId}`);
    }

    // Create isolated copy of memory
    const isolatedMemory: SessionMemory = {
      prompt: session.memory.prompt,
      gameSpecification: session.memory.gameSpecification ? 
        JSON.parse(JSON.stringify(session.memory.gameSpecification)) : undefined,
      gameDesign: session.memory.gameDesign ? 
        JSON.parse(JSON.stringify(session.memory.gameDesign)) : undefined,
      gameCode: session.memory.gameCode ? 
        JSON.parse(JSON.stringify(session.memory.gameCode)) : undefined,
      testResults: session.memory.testResults ? 
        JSON.parse(JSON.stringify(session.memory.testResults)) : undefined,
      errors: JSON.parse(JSON.stringify(session.memory.errors)),
      agentOutputs: JSON.parse(JSON.stringify(session.memory.agentOutputs)),
      retryCount: session.memory.retryCount,
      maxRetries: session.memory.maxRetries
    };

    this.logger.debug('Session memory isolated', { sessionId });
    return isolatedMemory;
  }

  private async persistSession(session: AgentSession): Promise<void> {
    const memorySize = JSON.stringify(session.memory).length;
    let memoryRef: string | undefined;

    // If memory is large, store in S3 and keep reference in DynamoDB
    if (memorySize > this.config.memoryCompressionThreshold) {
      memoryRef = await this.storeMemoryInS3(session.sessionId, session.memory);
    }

    const item: any = {
      sessionId: { S: session.sessionId },
      gameId: { S: session.gameId },
      status: { S: session.status },
      currentStep: { S: JSON.stringify(session.currentStep) },
      createdAt: { S: session.createdAt.toISOString() },
      updatedAt: { S: session.updatedAt.toISOString() },
      ttl: { N: Math.floor((Date.now() + this.config.sessionTtlHours * 3600000) / 1000).toString() }
    };

    if (session.userId) {
      item.userId = { S: session.userId };
    }

    if (session.completedAt) {
      item.completedAt = { S: session.completedAt.toISOString() };
    }

    if (memoryRef) {
      item.memoryRef = { S: memoryRef };
    } else {
      item.memory = { S: JSON.stringify(session.memory) };
    }

    await this.dynamoClient.send(new PutItemCommand({
      TableName: this.config.dynamoTableName,
      Item: item
    }));
  }

  private async storeMemoryInS3(sessionId: string, memory: SessionMemory): Promise<string> {
    const key = `sessions/${sessionId}/memory.json`;
    
    await this.s3Client.send(new PutObjectCommand({
      Bucket: this.config.s3BucketName,
      Key: key,
      Body: JSON.stringify(memory),
      ContentType: 'application/json',
      ServerSideEncryption: 'AES256'
    }));

    this.logger.debug('Memory stored in S3', { sessionId, key });
    return key;
  }

  private async retrieveMemoryFromS3(memoryRef: string): Promise<SessionMemory> {
    const response = await this.s3Client.send(new GetObjectCommand({
      Bucket: this.config.s3BucketName,
      Key: memoryRef
    }));

    const body = await response.Body?.transformToString();
    if (!body) {
      throw new Error(`Memory not found in S3: ${memoryRef}`);
    }

    return JSON.parse(body);
  }

  private async deserializeSession(item: any): Promise<AgentSession> {
    let memory: SessionMemory;

    if (item.memoryRef) {
      memory = await this.retrieveMemoryFromS3(item.memoryRef.S);
    } else {
      memory = JSON.parse(item.memory.S);
    }

    const session: AgentSession = {
      sessionId: item.sessionId.S,
      gameId: item.gameId.S,
      userId: item.userId?.S,
      status: item.status.S,
      currentStep: JSON.parse(item.currentStep.S),
      memory,
      createdAt: new Date(item.createdAt.S),
      updatedAt: new Date(item.updatedAt.S)
    };

    if (item.completedAt) {
      session.completedAt = new Date(item.completedAt.S);
    }

    return session;
  }

  private addToCache(session: AgentSession): void {
    // Implement LRU cache eviction if needed
    if (this.memoryCache.size >= this.cacheMaxSize) {
      const firstKey = this.memoryCache.keys().next().value;
      if (firstKey) {
        this.memoryCache.delete(firstKey);
      }
    }

    this.memoryCache.set(session.sessionId, session);
  }

  private startCleanupInterval(): void {
    // Clean up expired sessions every hour
    setInterval(async () => {
      try {
        await this.cleanupExpiredSessions();
      } catch (error) {
        this.logger.error('Failed to cleanup expired sessions', error as Error);
      }
    }, 3600000); // 1 hour
  }

  private async cleanupExpiredSessions(): Promise<void> {
    const cutoffTime = new Date(Date.now() - this.config.sessionTtlHours * 3600000);
    
    // This would typically use a DynamoDB scan with filter expression
    // For now, we'll just clean up the memory cache
    for (const [sessionId, session] of this.memoryCache.entries()) {
      if (session.updatedAt < cutoffTime && 
          (session.status === 'completed' || session.status === 'error')) {
        this.memoryCache.delete(sessionId);
        this.logger.debug('Cleaned up expired session from cache', { sessionId });
      }
    }
  }

  public getMemoryCacheStats(): { size: number; maxSize: number } {
    return {
      size: this.memoryCache.size,
      maxSize: this.cacheMaxSize
    };
  }

  public clearMemoryCache(): void {
    this.memoryCache.clear();
    this.logger.info('Memory cache cleared');
  }
}