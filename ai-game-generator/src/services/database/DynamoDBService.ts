import { 
  DynamoDBClient, 
  PutItemCommand, 
  GetItemCommand, 
  UpdateItemCommand, 
  DeleteItemCommand, 
  QueryCommand, 
  ScanCommand,
  BatchWriteItemCommand
} from '@aws-sdk/client-dynamodb';
import { marshall, unmarshall } from '@aws-sdk/util-dynamodb';

interface SessionData {
  sessionId: string;
  userId: string;
  agentId?: string;
  gameContext?: any;
  preferences?: any;
  createdAt: number;
  lastActivity: number;
  expiresAt: number;
  status: 'active' | 'inactive' | 'expired';
}

interface RealtimeGameData {
  gameId: string;
  timestamp: number;
  sessionId: string;
  eventType: 'game_start' | 'game_end' | 'user_action' | 'performance_metric' | 'error';
  data: any;
  expiresAt: number;
}

interface ExternalToolCache {
  cacheKey: string;
  toolType: 'web_search' | 'code_execution' | 'api_call' | 'database_query';
  data: any;
  createdAt: number;
  expiresAt: number;
}

interface AgentCommunication {
  communicationId: string;
  timestamp: number;
  sourceAgent: string;
  targetAgent: string;
  messageType: 'request' | 'response' | 'notification' | 'error';
  payload: any;
  status: 'pending' | 'delivered' | 'failed';
  expiresAt: number;
}

class DynamoDBService {
  private client: DynamoDBClient;
  private sessionTableName: string;
  private realtimeDataTableName: string;
  private toolCacheTableName: string;
  private agentCommTableName: string;

  constructor(region: string = 'us-east-1') {
    this.client = new DynamoDBClient({ region });
    this.sessionTableName = process.env.SESSION_TABLE_NAME || 'ai-game-generator-sessions';
    this.realtimeDataTableName = process.env.REALTIME_DATA_TABLE_NAME || 'ai-game-generator-realtime-data';
    this.toolCacheTableName = process.env.TOOL_CACHE_TABLE_NAME || 'ai-game-generator-tool-cache';
    this.agentCommTableName = process.env.AGENT_COMM_TABLE_NAME || 'ai-game-generator-agent-comm';
  }

  // Session Management Operations
  async createSession(sessionData: Omit<SessionData, 'createdAt' | 'lastActivity'>): Promise<void> {
    const now = Date.now();
    const item: SessionData = {
      ...sessionData,
      createdAt: now,
      lastActivity: now,
      status: 'active'
    };

    const command = new PutItemCommand({
      TableName: this.sessionTableName,
      Item: marshall(item),
      ConditionExpression: 'attribute_not_exists(session_id)'
    });

    try {
      await this.client.send(command);
    } catch (error) {
      console.error('Error creating session:', error);
      throw error;
    }
  }

  async getSession(sessionId: string): Promise<SessionData | null> {
    const command = new GetItemCommand({
      TableName: this.sessionTableName,
      Key: marshall({ session_id: sessionId })
    });

    try {
      const result = await this.client.send(command);
      return result.Item ? unmarshall(result.Item) as SessionData : null;
    } catch (error) {
      console.error('Error getting session:', error);
      throw error;
    }
  }

  async updateSession(sessionId: string, updates: Partial<SessionData>): Promise<void> {
    const updateExpressions: string[] = [];
    const expressionAttributeNames: Record<string, string> = {};
    const expressionAttributeValues: Record<string, any> = {};

    // Always update last activity
    updates.lastActivity = Date.now();

    Object.entries(updates).forEach(([key, value], index) => {
      const attrName = `#attr${index}`;
      const attrValue = `:val${index}`;
      
      updateExpressions.push(`${attrName} = ${attrValue}`);
      expressionAttributeNames[attrName] = key;
      expressionAttributeValues[attrValue] = value;
    });

    const command = new UpdateItemCommand({
      TableName: this.sessionTableName,
      Key: marshall({ session_id: sessionId }),
      UpdateExpression: `SET ${updateExpressions.join(', ')}`,
      ExpressionAttributeNames: expressionAttributeNames,
      ExpressionAttributeValues: marshall(expressionAttributeValues)
    });

    try {
      await this.client.send(command);
    } catch (error) {
      console.error('Error updating session:', error);
      throw error;
    }
  }

  async deleteSession(sessionId: string): Promise<void> {
    const command = new DeleteItemCommand({
      TableName: this.sessionTableName,
      Key: marshall({ session_id: sessionId })
    });

    try {
      await this.client.send(command);
    } catch (error) {
      console.error('Error deleting session:', error);
      throw error;
    }
  }

  async getUserSessions(userId: string, limit: number = 10): Promise<SessionData[]> {
    const command = new QueryCommand({
      TableName: this.sessionTableName,
      IndexName: 'UserIdIndex',
      KeyConditionExpression: 'user_id = :userId',
      ExpressionAttributeValues: marshall({ ':userId': userId }),
      ScanIndexForward: false, // Most recent first
      Limit: limit
    });

    try {
      const result = await this.client.send(command);
      return result.Items?.map(item => unmarshall(item) as SessionData) || [];
    } catch (error) {
      console.error('Error getting user sessions:', error);
      throw error;
    }
  }

  // Real-time Game Data Operations
  async storeRealtimeData(data: RealtimeGameData): Promise<void> {
    const command = new PutItemCommand({
      TableName: this.realtimeDataTableName,
      Item: marshall(data)
    });

    try {
      await this.client.send(command);
    } catch (error) {
      console.error('Error storing realtime data:', error);
      throw error;
    }
  }

  async getGameData(gameId: string, limit: number = 50): Promise<RealtimeGameData[]> {
    const command = new QueryCommand({
      TableName: this.realtimeDataTableName,
      KeyConditionExpression: 'game_id = :gameId',
      ExpressionAttributeValues: marshall({ ':gameId': gameId }),
      ScanIndexForward: false, // Most recent first
      Limit: limit
    });

    try {
      const result = await this.client.send(command);
      return result.Items?.map(item => unmarshall(item) as RealtimeGameData) || [];
    } catch (error) {
      console.error('Error getting game data:', error);
      throw error;
    }
  }

  async getSessionGameData(sessionId: string, limit: number = 50): Promise<RealtimeGameData[]> {
    const command = new QueryCommand({
      TableName: this.realtimeDataTableName,
      IndexName: 'SessionIdIndex',
      KeyConditionExpression: 'session_id = :sessionId',
      ExpressionAttributeValues: marshall({ ':sessionId': sessionId }),
      ScanIndexForward: false,
      Limit: limit
    });

    try {
      const result = await this.client.send(command);
      return result.Items?.map(item => unmarshall(item) as RealtimeGameData) || [];
    } catch (error) {
      console.error('Error getting session game data:', error);
      throw error;
    }
  }

  async getEventTypeData(eventType: string, limit: number = 100): Promise<RealtimeGameData[]> {
    const command = new QueryCommand({
      TableName: this.realtimeDataTableName,
      IndexName: 'EventTypeIndex',
      KeyConditionExpression: 'event_type = :eventType',
      ExpressionAttributeValues: marshall({ ':eventType': eventType }),
      ScanIndexForward: false,
      Limit: limit
    });

    try {
      const result = await this.client.send(command);
      return result.Items?.map(item => unmarshall(item) as RealtimeGameData) || [];
    } catch (error) {
      console.error('Error getting event type data:', error);
      throw error;
    }
  }

  // External Tool Cache Operations
  async cacheToolResult(cacheData: ExternalToolCache): Promise<void> {
    const command = new PutItemCommand({
      TableName: this.toolCacheTableName,
      Item: marshall(cacheData)
    });

    try {
      await this.client.send(command);
    } catch (error) {
      console.error('Error caching tool result:', error);
      throw error;
    }
  }

  async getCachedResult(cacheKey: string): Promise<ExternalToolCache | null> {
    const command = new GetItemCommand({
      TableName: this.toolCacheTableName,
      Key: marshall({ cache_key: cacheKey })
    });

    try {
      const result = await this.client.send(command);
      return result.Item ? unmarshall(result.Item) as ExternalToolCache : null;
    } catch (error) {
      console.error('Error getting cached result:', error);
      throw error;
    }
  }

  async getToolCacheByType(toolType: string, limit: number = 20): Promise<ExternalToolCache[]> {
    const command = new QueryCommand({
      TableName: this.toolCacheTableName,
      IndexName: 'ToolTypeIndex',
      KeyConditionExpression: 'tool_type = :toolType',
      ExpressionAttributeValues: marshall({ ':toolType': toolType }),
      ScanIndexForward: false,
      Limit: limit
    });

    try {
      const result = await this.client.send(command);
      return result.Items?.map(item => unmarshall(item) as ExternalToolCache) || [];
    } catch (error) {
      console.error('Error getting tool cache by type:', error);
      throw error;
    }
  }

  // Agent Communication Operations
  async sendAgentMessage(communication: AgentCommunication): Promise<void> {
    const command = new PutItemCommand({
      TableName: this.agentCommTableName,
      Item: marshall(communication)
    });

    try {
      await this.client.send(command);
    } catch (error) {
      console.error('Error sending agent message:', error);
      throw error;
    }
  }

  async getAgentMessages(agentId: string, isSource: boolean = true, limit: number = 50): Promise<AgentCommunication[]> {
    const indexName = isSource ? 'SourceAgentIndex' : 'TargetAgentIndex';
    const keyCondition = isSource ? 'source_agent = :agentId' : 'target_agent = :agentId';

    const command = new QueryCommand({
      TableName: this.agentCommTableName,
      IndexName: indexName,
      KeyConditionExpression: keyCondition,
      ExpressionAttributeValues: marshall({ ':agentId': agentId }),
      ScanIndexForward: false,
      Limit: limit
    });

    try {
      const result = await this.client.send(command);
      return result.Items?.map(item => unmarshall(item) as AgentCommunication) || [];
    } catch (error) {
      console.error('Error getting agent messages:', error);
      throw error;
    }
  }

  async updateMessageStatus(communicationId: string, timestamp: number, status: string): Promise<void> {
    const command = new UpdateItemCommand({
      TableName: this.agentCommTableName,
      Key: marshall({ 
        communication_id: communicationId,
        timestamp: timestamp
      }),
      UpdateExpression: 'SET #status = :status',
      ExpressionAttributeNames: { '#status': 'status' },
      ExpressionAttributeValues: marshall({ ':status': status })
    });

    try {
      await this.client.send(command);
    } catch (error) {
      console.error('Error updating message status:', error);
      throw error;
    }
  }

  // Batch Operations
  async batchStoreRealtimeData(dataItems: RealtimeGameData[]): Promise<void> {
    const chunks = this.chunkArray(dataItems, 25); // DynamoDB batch limit

    for (const chunk of chunks) {
      const writeRequests = chunk.map(item => ({
        PutRequest: {
          Item: marshall(item)
        }
      }));

      const command = new BatchWriteItemCommand({
        RequestItems: {
          [this.realtimeDataTableName]: writeRequests
        }
      });

      try {
        await this.client.send(command);
      } catch (error) {
        console.error('Error batch storing realtime data:', error);
        throw error;
      }
    }
  }

  // Utility Methods
  private chunkArray<T>(array: T[], chunkSize: number): T[][] {
    const chunks: T[][] = [];
    for (let i = 0; i < array.length; i += chunkSize) {
      chunks.push(array.slice(i, i + chunkSize));
    }
    return chunks;
  }

  async healthCheck(): Promise<boolean> {
    try {
      const command = new ScanCommand({
        TableName: this.sessionTableName,
        Limit: 1
      });
      await this.client.send(command);
      return true;
    } catch (error) {
      console.error('DynamoDB health check failed:', error);
      return false;
    }
  }
}

export default DynamoDBService;
export type { SessionData, RealtimeGameData, ExternalToolCache, AgentCommunication };