// DynamoDB Decision Capture and Storage System
// Requirement 11.2: Create decision capture and storage system using DynamoDB

import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { 
  DynamoDBDocumentClient, 
  PutCommand, 
  GetCommand, 
  QueryCommand, 
  UpdateCommand,
  ScanCommand,
  BatchWriteCommand
} from "@aws-sdk/lib-dynamodb";
// import { v4 as uuidv4 } from 'uuid';
import type { Decision, DecisionOutcome, UserFeedback } from '../autonomous/DecisionLogger';
import type { ReasoningChain } from '../autonomous/ReasoningChain';
import type { ChainOfThoughtResult } from './ChainOfThoughtPrompts';

export interface StoredDecision extends Decision {
  ttl?: number; // Time to live for automatic cleanup
  version: string;
  tags: string[];
  metadata: Record<string, any>;
}

export interface DecisionQuery {
  agentId?: string;
  operation?: string;
  dateRange?: { start: Date; end: Date };
  confidenceRange?: { min: number; max: number };
  outcome?: boolean;
  tags?: string[];
  limit?: number;
  lastEvaluatedKey?: Record<string, any>;
}

export interface DecisionAnalytics {
  totalDecisions: number;
  averageConfidence: number;
  successRate: number;
  decisionsByAgent: Record<string, number>;
  decisionsByOperation: Record<string, number>;
  confidenceDistribution: { range: string; count: number }[];
  outcomeAnalysis: {
    successful: number;
    failed: number;
    pending: number;
  };
  trendAnalysis: {
    dailyDecisions: { date: string; count: number }[];
    qualityTrend: { date: string; avgConfidence: number }[];
  };
}

export class DynamoDBDecisionStorage {
  private client: DynamoDBClient;
  private docClient: DynamoDBDocumentClient;
  private tableName: string;
  private indexName: string;
  private ttlDays: number;

  constructor(
    region: string = process.env.AWS_REGION || 'us-east-1',
    tableName: string = process.env.DECISIONS_TABLE_NAME || 'ai-game-generator-decisions',
    ttlDays: number = 90
  ) {
    this.client = new DynamoDBClient({ region });
    this.docClient = DynamoDBDocumentClient.from(this.client);
    this.tableName = tableName;
    this.indexName = `${tableName}-agent-timestamp-index`;
    this.ttlDays = ttlDays;
  }

  /**
   * Store a decision in DynamoDB
   */
  async storeDecision(
    decision: Decision,
    chainOfThought?: ChainOfThoughtResult,
    tags: string[] = [],
    metadata: Record<string, any> = {}
  ): Promise<StoredDecision> {
    const ttl = Math.floor(Date.now() / 1000) + (this.ttlDays * 24 * 60 * 60);
    
    const storedDecision: StoredDecision = {
      ...decision,
      ttl,
      version: '1.0',
      tags: [...tags, decision.operation, decision.agentId],
      metadata: {
        ...metadata,
        chainOfThought,
        storedAt: new Date().toISOString(),
        region: process.env.AWS_REGION
      }
    };

    try {
      const command = new PutCommand({
        TableName: this.tableName,
        Item: storedDecision,
        ConditionExpression: 'attribute_not_exists(id)' // Prevent overwrites
      });

      await this.docClient.send(command);
      
      console.log(`Decision ${decision.id} stored successfully in DynamoDB`);
      return storedDecision;
    } catch (error) {
      console.error('Failed to store decision in DynamoDB:', error);
      throw new Error(`Failed to store decision: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Store a reasoning chain in DynamoDB
   */
  async storeReasoningChain(
    chain: ReasoningChain,
    chainOfThought?: ChainOfThoughtResult
  ): Promise<void> {
    const ttl = Math.floor(Date.now() / 1000) + (this.ttlDays * 24 * 60 * 60);
    
    const storedChain = {
      id: chain.id,
      type: 'reasoning_chain',
      agentId: chain.agentId,
      operation: chain.operation,
      context: chain.context,
      steps: chain.steps,
      finalDecision: chain.finalDecision,
      totalConfidence: chain.totalConfidence,
      startTime: chain.startTime.toISOString(),
      endTime: chain.endTime?.toISOString(),
      status: chain.status,
      chainOfThought,
      ttl,
      version: '1.0',
      tags: ['reasoning_chain', chain.operation, chain.agentId],
      metadata: {
        stepCount: chain.steps.length,
        duration: chain.endTime ? chain.endTime.getTime() - chain.startTime.getTime() : null,
        storedAt: new Date().toISOString()
      }
    };

    try {
      const command = new PutCommand({
        TableName: this.tableName,
        Item: storedChain
      });

      await this.docClient.send(command);
      console.log(`Reasoning chain ${chain.id} stored successfully`);
    } catch (error) {
      console.error('Failed to store reasoning chain:', error);
      throw error;
    }
  }

  /**
   * Retrieve a decision by ID
   */
  async getDecision(decisionId: string): Promise<StoredDecision | null> {
    try {
      const command = new GetCommand({
        TableName: this.tableName,
        Key: { id: decisionId }
      });

      const response = await this.docClient.send(command);
      return response.Item as StoredDecision || null;
    } catch (error) {
      console.error('Failed to retrieve decision:', error);
      throw error;
    }
  }

  /**
   * Query decisions with filters
   */
  async queryDecisions(query: DecisionQuery): Promise<{
    decisions: StoredDecision[];
    lastEvaluatedKey?: Record<string, any>;
    count: number;
  }> {
    try {
      let command;
      
      if (query.agentId) {
        // Use GSI to query by agent ID
        command = new QueryCommand({
          TableName: this.tableName,
          IndexName: this.indexName,
          KeyConditionExpression: 'agentId = :agentId',
          ExpressionAttributeValues: {
            ':agentId': query.agentId
          },
          Limit: query.limit || 50,
          ExclusiveStartKey: query.lastEvaluatedKey,
          ScanIndexForward: false // Most recent first
        });
      } else {
        // Full table scan with filters
        const filterExpressions: string[] = [];
        const expressionAttributeValues: Record<string, any> = {};
        const expressionAttributeNames: Record<string, string> = {};

        if (query.operation) {
          filterExpressions.push('#operation = :operation');
          expressionAttributeNames['#operation'] = 'operation';
          expressionAttributeValues[':operation'] = query.operation;
        }

        if (query.confidenceRange) {
          filterExpressions.push('confidence BETWEEN :minConf AND :maxConf');
          expressionAttributeValues[':minConf'] = query.confidenceRange.min;
          expressionAttributeValues[':maxConf'] = query.confidenceRange.max;
        }

        if (query.dateRange) {
          filterExpressions.push('#timestamp BETWEEN :startDate AND :endDate');
          expressionAttributeNames['#timestamp'] = 'timestamp';
          expressionAttributeValues[':startDate'] = query.dateRange.start.toISOString();
          expressionAttributeValues[':endDate'] = query.dateRange.end.toISOString();
        }

        if (query.outcome !== undefined) {
          filterExpressions.push('outcome.success = :outcome');
          expressionAttributeValues[':outcome'] = query.outcome;
        }

        if (query.tags && query.tags.length > 0) {
          const tagConditions = query.tags.map((tag, index) => {
            expressionAttributeValues[`:tag${index}`] = tag;
            return `contains(tags, :tag${index})`;
          });
          filterExpressions.push(`(${tagConditions.join(' OR ')})`);
        }

        command = new ScanCommand({
          TableName: this.tableName,
          FilterExpression: filterExpressions.length > 0 ? filterExpressions.join(' AND ') : undefined,
          ExpressionAttributeValues: Object.keys(expressionAttributeValues).length > 0 ? expressionAttributeValues : undefined,
          ExpressionAttributeNames: Object.keys(expressionAttributeNames).length > 0 ? expressionAttributeNames : undefined,
          Limit: query.limit || 50,
          ExclusiveStartKey: query.lastEvaluatedKey
        });
      }

      const response = await this.docClient.send(command);
      
      return {
        decisions: (response.Items as StoredDecision[]) || [],
        lastEvaluatedKey: response.LastEvaluatedKey,
        count: response.Count || 0
      };
    } catch (error) {
      console.error('Failed to query decisions:', error);
      throw error;
    }
  }

  /**
   * Update decision outcome
   */
  async updateDecisionOutcome(
    decisionId: string,
    outcome: DecisionOutcome
  ): Promise<void> {
    try {
      const command = new UpdateCommand({
        TableName: this.tableName,
        Key: { id: decisionId },
        UpdateExpression: 'SET outcome = :outcome, updatedAt = :updatedAt',
        ExpressionAttributeValues: {
          ':outcome': outcome,
          ':updatedAt': new Date().toISOString()
        },
        ConditionExpression: 'attribute_exists(id)'
      });

      await this.docClient.send(command);
      console.log(`Decision outcome updated for ${decisionId}`);
    } catch (error) {
      console.error('Failed to update decision outcome:', error);
      throw error;
    }
  }

  /**
   * Add user feedback to a decision
   */
  async addUserFeedback(
    decisionId: string,
    feedback: UserFeedback
  ): Promise<void> {
    try {
      const command = new UpdateCommand({
        TableName: this.tableName,
        Key: { id: decisionId },
        UpdateExpression: 'SET #outcome.userFeedback = :feedback, updatedAt = :updatedAt',
        ExpressionAttributeNames: {
          '#outcome': 'outcome'
        },
        ExpressionAttributeValues: {
          ':feedback': feedback,
          ':updatedAt': new Date().toISOString()
        },
        ConditionExpression: 'attribute_exists(id)'
      });

      await this.docClient.send(command);
      console.log(`User feedback added to decision ${decisionId}`);
    } catch (error) {
      console.error('Failed to add user feedback:', error);
      throw error;
    }
  }

  /**
   * Get decision analytics
   */
  async getAnalytics(query: DecisionQuery = {}): Promise<DecisionAnalytics> {
    try {
      // Get all decisions matching the query
      const allDecisions: StoredDecision[] = [];
      let lastEvaluatedKey: Record<string, any> | undefined;
      
      do {
        const result = await this.queryDecisions({
          ...query,
          limit: 1000,
          lastEvaluatedKey
        });
        
        allDecisions.push(...result.decisions);
        lastEvaluatedKey = result.lastEvaluatedKey;
      } while (lastEvaluatedKey);

      // Calculate analytics
      const totalDecisions = allDecisions.length;
      const averageConfidence = totalDecisions > 0 
        ? allDecisions.reduce((sum, d) => sum + d.confidence, 0) / totalDecisions 
        : 0;

      const decisionsWithOutcome = allDecisions.filter(d => d.outcome);
      const successRate = decisionsWithOutcome.length > 0
        ? decisionsWithOutcome.filter(d => d.outcome!.success).length / decisionsWithOutcome.length
        : 0;

      // Group by agent
      const decisionsByAgent: Record<string, number> = {};
      allDecisions.forEach(d => {
        decisionsByAgent[d.agentId] = (decisionsByAgent[d.agentId] || 0) + 1;
      });

      // Group by operation
      const decisionsByOperation: Record<string, number> = {};
      allDecisions.forEach(d => {
        decisionsByOperation[d.operation] = (decisionsByOperation[d.operation] || 0) + 1;
      });

      // Confidence distribution
      const confidenceRanges = [
        { range: '0-20%', min: 0, max: 0.2 },
        { range: '20-40%', min: 0.2, max: 0.4 },
        { range: '40-60%', min: 0.4, max: 0.6 },
        { range: '60-80%', min: 0.6, max: 0.8 },
        { range: '80-100%', min: 0.8, max: 1.0 }
      ];

      const confidenceDistribution = confidenceRanges.map(range => ({
        range: range.range,
        count: allDecisions.filter(d => d.confidence >= range.min && d.confidence < range.max).length
      }));

      // Outcome analysis
      const outcomeAnalysis = {
        successful: decisionsWithOutcome.filter(d => d.outcome!.success).length,
        failed: decisionsWithOutcome.filter(d => !d.outcome!.success).length,
        pending: totalDecisions - decisionsWithOutcome.length
      };

      // Trend analysis (last 30 days)
      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
      
      const recentDecisions = allDecisions.filter(d => 
        new Date(d.timestamp) >= thirtyDaysAgo
      );

      const dailyDecisions: { date: string; count: number }[] = [];
      const qualityTrend: { date: string; avgConfidence: number }[] = [];

      // Group by day
      const dayGroups: Record<string, StoredDecision[]> = {};
      recentDecisions.forEach(d => {
        const day = new Date(d.timestamp).toISOString().split('T')[0];
        if (!dayGroups[day]) dayGroups[day] = [];
        dayGroups[day].push(d);
      });

      Object.entries(dayGroups).forEach(([date, decisions]) => {
        dailyDecisions.push({ date, count: decisions.length });
        const avgConfidence = decisions.reduce((sum, d) => sum + d.confidence, 0) / decisions.length;
        qualityTrend.push({ date, avgConfidence });
      });

      return {
        totalDecisions,
        averageConfidence,
        successRate,
        decisionsByAgent,
        decisionsByOperation,
        confidenceDistribution,
        outcomeAnalysis,
        trendAnalysis: {
          dailyDecisions: dailyDecisions.sort((a, b) => a.date.localeCompare(b.date)),
          qualityTrend: qualityTrend.sort((a, b) => a.date.localeCompare(b.date))
        }
      };
    } catch (error) {
      console.error('Failed to get analytics:', error);
      throw error;
    }
  }

  /**
   * Get decision patterns for learning
   */
  async getDecisionPatterns(agentId?: string): Promise<{
    successPatterns: Array<{ pattern: string; successRate: number; count: number }>;
    failurePatterns: Array<{ pattern: string; failureRate: number; count: number }>;
    confidencePatterns: Array<{ operation: string; avgConfidence: number; count: number }>;
  }> {
    try {
      const query: DecisionQuery = agentId ? { agentId } : {};
      const result = await this.queryDecisions(query);
      const decisions = result.decisions.filter(d => d.outcome);

      // Success patterns
      const operationSuccess: Record<string, { success: number; total: number }> = {};
      decisions.forEach(d => {
        if (!operationSuccess[d.operation]) {
          operationSuccess[d.operation] = { success: 0, total: 0 };
        }
        operationSuccess[d.operation].total++;
        if (d.outcome!.success) {
          operationSuccess[d.operation].success++;
        }
      });

      const successPatterns = Object.entries(operationSuccess)
        .map(([pattern, stats]) => ({
          pattern,
          successRate: stats.success / stats.total,
          count: stats.total
        }))
        .sort((a, b) => b.successRate - a.successRate);

      const failurePatterns = Object.entries(operationSuccess)
        .map(([pattern, stats]) => ({
          pattern,
          failureRate: (stats.total - stats.success) / stats.total,
          count: stats.total
        }))
        .sort((a, b) => b.failureRate - a.failureRate);

      // Confidence patterns
      const operationConfidence: Record<string, { totalConfidence: number; count: number }> = {};
      result.decisions.forEach(d => {
        if (!operationConfidence[d.operation]) {
          operationConfidence[d.operation] = { totalConfidence: 0, count: 0 };
        }
        operationConfidence[d.operation].totalConfidence += d.confidence;
        operationConfidence[d.operation].count++;
      });

      const confidencePatterns = Object.entries(operationConfidence)
        .map(([operation, stats]) => ({
          operation,
          avgConfidence: stats.totalConfidence / stats.count,
          count: stats.count
        }))
        .sort((a, b) => b.avgConfidence - a.avgConfidence);

      return {
        successPatterns,
        failurePatterns,
        confidencePatterns
      };
    } catch (error) {
      console.error('Failed to get decision patterns:', error);
      throw error;
    }
  }

  /**
   * Batch store multiple decisions
   */
  async batchStoreDecisions(decisions: Decision[]): Promise<void> {
    if (decisions.length === 0) return;

    const ttl = Math.floor(Date.now() / 1000) + (this.ttlDays * 24 * 60 * 60);
    
    // DynamoDB batch write supports up to 25 items
    const batches = [];
    for (let i = 0; i < decisions.length; i += 25) {
      batches.push(decisions.slice(i, i + 25));
    }

    try {
      for (const batch of batches) {
        const writeRequests = batch.map(decision => ({
          PutRequest: {
            Item: {
              ...decision,
              ttl,
              version: '1.0',
              tags: [decision.operation, decision.agentId],
              metadata: {
                batchStored: true,
                storedAt: new Date().toISOString()
              }
            }
          }
        }));

        const command = new BatchWriteCommand({
          RequestItems: {
            [this.tableName]: writeRequests
          }
        });

        await this.docClient.send(command);
      }

      console.log(`Batch stored ${decisions.length} decisions`);
    } catch (error) {
      console.error('Failed to batch store decisions:', error);
      throw error;
    }
  }

  /**
   * Clean up expired decisions (manual cleanup if TTL is not enabled)
   */
  async cleanupExpiredDecisions(): Promise<number> {
    try {
      const expiredDate = new Date();
      expiredDate.setDate(expiredDate.getDate() - this.ttlDays);

      const result = await this.queryDecisions({
        dateRange: { start: new Date(0), end: expiredDate },
        limit: 1000
      });

      let deletedCount = 0;
      for (const decision of result.decisions) {
        try {
          const command = new UpdateCommand({
            TableName: this.tableName,
            Key: { id: decision.id },
            UpdateExpression: 'SET #ttl = :ttl',
            ExpressionAttributeNames: { '#ttl': 'ttl' },
            ExpressionAttributeValues: { ':ttl': Math.floor(Date.now() / 1000) + 60 } // Expire in 1 minute
          });

          await this.docClient.send(command);
          deletedCount++;
        } catch (error) {
          console.warn(`Failed to mark decision ${decision.id} for deletion:`, error);
        }
      }

      console.log(`Marked ${deletedCount} expired decisions for cleanup`);
      return deletedCount;
    } catch (error) {
      console.error('Failed to cleanup expired decisions:', error);
      throw error;
    }
  }

  /**
   * Get health status of the storage system
   */
  async getHealthStatus(): Promise<{
    healthy: boolean;
    latency: number;
    errorRate: number;
    storageSize: number;
  }> {
    const startTime = Date.now();
    
    try {
      // Test basic connectivity
      await this.docClient.send(new GetCommand({
        TableName: this.tableName,
        Key: { id: 'health-check-' + Date.now() }
      }));

      const latency = Date.now() - startTime;
      
      // Get recent decisions to estimate error rate
      const recentResult = await this.queryDecisions({
        dateRange: { 
          start: new Date(Date.now() - 24 * 60 * 60 * 1000), 
          end: new Date() 
        },
        limit: 100
      });

      const decisionsWithOutcome = recentResult.decisions.filter(d => d.outcome);
      const errorRate = decisionsWithOutcome.length > 0
        ? decisionsWithOutcome.filter(d => !d.outcome!.success).length / decisionsWithOutcome.length
        : 0;

      return {
        healthy: latency < 1000, // Consider healthy if latency < 1s
        latency,
        errorRate,
        storageSize: recentResult.count
      };
    } catch (error) {
      console.error('Health check failed:', error);
      return {
        healthy: false,
        latency: Date.now() - startTime,
        errorRate: 1.0,
        storageSize: 0
      };
    }
  }
}

export default DynamoDBDecisionStorage;