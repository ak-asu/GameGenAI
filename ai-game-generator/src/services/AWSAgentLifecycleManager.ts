import {
  BedrockAgentClient,
  CreateAgentCommand,
  UpdateAgentCommand,
  DeleteAgentCommand,
  GetAgentCommand,
  ListAgentsCommand,
  CreateAgentAliasCommand,
  PrepareAgentCommand,
  type Agent,
  type AgentAlias,
  type AgentStatus,
  type AgentSummary
} from '@aws-sdk/client-bedrock-agent';
import {
  BedrockAgentRuntimeClient,
  InvokeAgentCommand
} from '@aws-sdk/client-bedrock-agent-runtime';
import { Logger } from '@aws-lambda-powertools/logger';
import { Metrics, MetricUnits } from '@aws-lambda-powertools/metrics';

const logger = new Logger();
const metrics = new Metrics();

export interface AgentConfiguration {
  agentName: string;
  description: string;
  foundationModel: string;
  instruction: string;
  agentResourceRoleArn?: string;
  idleSessionTTLInSeconds?: number;
  customerEncryptionKeyArn?: string;
  tags?: Record<string, string>;
}

export interface AgentAliasConfiguration {
  agentAliasName: string;
  description: string;
  routingConfiguration?: Array<{
    agentVersion: string;
  }>;
  tags?: Record<string, string>;
}

export interface AgentInvocationResult {
  completion: AsyncIterable<any>;
  sessionId: string;
  trace?: any[];
  citations?: any[];
  guardrailTrace?: any[];
}

export interface AgentMetrics {
  invocations: number;
  successRate: number;
  averageLatency: number;
  errorRate: number;
  lastInvocation: Date;
}

/**
 * AWS SDK for Agents Lifecycle Manager
 * Manages the complete lifecycle of Bedrock Agents including creation, updates, invocation, and monitoring
 */
export class AWSAgentLifecycleManager {
  private bedrockAgentClient: BedrockAgentClient;
  private bedrockAgentRuntimeClient: BedrockAgentRuntimeClient;
  public bedrockAgent: BedrockAgentRuntimeClient; // For testing access
  // private readonly region: string;
  private agentMetrics: Map<string, AgentMetrics> = new Map();

  constructor(region: string = process.env.AWS_REGION || 'us-east-1') {
    // this.region = region;
    this.bedrockAgentClient = new BedrockAgentClient({
      region,
      logger: logger as any,
      retryMode: 'adaptive',
      maxAttempts: 3
    });
    this.bedrockAgentRuntimeClient = new BedrockAgentRuntimeClient({
      region,
      logger: logger as any,
      retryMode: 'adaptive',
      maxAttempts: 3
    });
    this.bedrockAgent = this.bedrockAgentRuntimeClient; // Alias for testing
  }

  /**
   * Create a new Bedrock Agent
   */
  async createAgent(config: AgentConfiguration): Promise<Agent> {
    logger.info('Creating new Bedrock Agent', { agentName: config.agentName });

    try {
      const command = new CreateAgentCommand({
        agentName: config.agentName,
        description: config.description,
        foundationModel: config.foundationModel,
        instruction: config.instruction,
        idleSessionTTLInSeconds: config.idleSessionTTLInSeconds || 1800,
        customerEncryptionKeyArn: config.customerEncryptionKeyArn,
        tags: config.tags
      });

      const response = await this.bedrockAgentClient.send(command);

      logger.info('Agent created successfully', {
        agentId: response.agent?.agentId,
        agentName: config.agentName,
        status: response.agent?.agentStatus
      });

      metrics.addMetric('AgentCreated', MetricUnits.Count, 1);

      return response.agent!;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Failed to create agent', { error: errorMessage, agentName: config.agentName });
      metrics.addMetric('AgentCreationError', MetricUnits.Count, 1);
      throw new Error(`Failed to create agent: ${errorMessage}`);
    }
  }

  /**
   * Update an existing Bedrock Agent
   */
  async updateAgent(agentId: string, config: Partial<AgentConfiguration>): Promise<Agent> {
    logger.info('Updating Bedrock Agent', { agentId });

    try {
      const command = new UpdateAgentCommand({
        agentId,
        agentName: config.agentName,
        description: config.description,
        foundationModel: config.foundationModel,
        instruction: config.instruction,
        agentResourceRoleArn: config.agentResourceRoleArn || 'arn:aws:iam::123456789012:role/AmazonBedrockExecutionRoleForAgents_DefaultRole',
        idleSessionTTLInSeconds: config.idleSessionTTLInSeconds
      });

      const response = await this.bedrockAgentClient.send(command);

      logger.info('Agent updated successfully', {
        agentId,
        status: response.agent?.agentStatus
      });

      metrics.addMetric('AgentUpdated', MetricUnits.Count, 1);

      return response.agent!;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Failed to update agent', { error: errorMessage, agentId });
      metrics.addMetric('AgentUpdateError', MetricUnits.Count, 1);
      throw new Error(`Failed to update agent: ${errorMessage}`);
    }
  }

  /**
   * Prepare an agent for use (compile and validate)
   */
  async prepareAgent(agentId: string): Promise<AgentStatus> {
    logger.info('Preparing Bedrock Agent', { agentId });

    try {
      const command = new PrepareAgentCommand({ agentId });
      const response = await this.bedrockAgentClient.send(command);

      logger.info('Agent preparation initiated', {
        agentId,
        status: response.agentStatus,
        preparedAt: response.preparedAt
      });

      metrics.addMetric('AgentPrepared', MetricUnits.Count, 1);

      return response.agentStatus!;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Failed to prepare agent', { error: errorMessage, agentId });
      metrics.addMetric('AgentPreparationError', MetricUnits.Count, 1);
      throw new Error(`Failed to prepare agent: ${errorMessage}`);
    }
  }

  /**
   * Create an agent alias for deployment
   */
  async createAgentAlias(agentId: string, config: AgentAliasConfiguration): Promise<AgentAlias> {
    logger.info('Creating agent alias', { agentId, aliasName: config.agentAliasName });

    try {
      const command = new CreateAgentAliasCommand({
        agentId,
        agentAliasName: config.agentAliasName,
        description: config.description,
        routingConfiguration: config.routingConfiguration || [{ agentVersion: 'DRAFT' }],
        tags: config.tags
      });

      const response = await this.bedrockAgentClient.send(command);

      logger.info('Agent alias created successfully', {
        agentId,
        aliasId: response.agentAlias?.agentAliasId,
        aliasName: config.agentAliasName
      });

      metrics.addMetric('AgentAliasCreated', MetricUnits.Count, 1);

      return response.agentAlias!;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Failed to create agent alias', { error: errorMessage, agentId });
      metrics.addMetric('AgentAliasCreationError', MetricUnits.Count, 1);
      throw new Error(`Failed to create agent alias: ${errorMessage}`);
    }
  }

  /**
   * Invoke an agent with input text (simplified for testing)
   */
  async invokeAgent(
    inputText: string,
    sessionId?: string,
    agentId?: string,
    agentAliasId?: string,
    enableTrace: boolean = true
  ): Promise<{ response: string; trace?: any[] }> {
    const actualAgentId = agentId || process.env.BEDROCK_AGENT_ID || 'default-agent';
    const actualAliasId = agentAliasId || process.env.BEDROCK_AGENT_ALIAS_ID || 'default-alias';
    
    const result = await this.invokeAgentFull(actualAgentId, actualAliasId, inputText, sessionId, enableTrace);
    
    // Convert AsyncIterable to string for testing
    let responseText = '';
    for await (const chunk of result.completion) {
      if (chunk.chunk?.bytes) {
        const text = new TextDecoder().decode(chunk.chunk.bytes);
        responseText += text;
      }
    }
    
    return {
      response: responseText,
      trace: result.trace || []
    };
  }

  /**
   * Invoke an agent with input text (full implementation)
   */
  async invokeAgentFull(
    agentId: string,
    agentAliasId: string,
    inputText: string,
    sessionId?: string,
    enableTrace: boolean = true
  ): Promise<AgentInvocationResult> {
    const startTime = Date.now();
    logger.info('Invoking Bedrock Agent', {
      agentId,
      agentAliasId,
      sessionId,
      inputLength: inputText.length
    });

    try {
      const command = new InvokeAgentCommand({
        agentId,
        agentAliasId,
        sessionId: sessionId || this.generateSessionId(),
        inputText,
        enableTrace
      });

      const response = await this.bedrockAgentRuntimeClient.send(command);

      const latency = Date.now() - startTime;

      logger.info('Agent invocation successful', {
        agentId,
        sessionId: response.sessionId,
        latency
      });

      // Update metrics
      this.updateAgentMetrics(agentId, true, latency);
      metrics.addMetric('AgentInvocation', MetricUnits.Count, 1);
      metrics.addMetric('AgentLatency', MetricUnits.Milliseconds, latency);

      return {
        completion: response.completion!,
        sessionId: response.sessionId!,
        trace: enableTrace ? (response as any).trace : undefined,
        citations: (response as any).citations,
        guardrailTrace: (response as any).guardrailTrace
      };
    } catch (error) {
      const latency = Date.now() - startTime;
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Agent invocation failed', {
        error: errorMessage,
        agentId,
        latency
      });

      // Update metrics for failure
      this.updateAgentMetrics(agentId, false, latency);
      metrics.addMetric('AgentInvocationError', MetricUnits.Count, 1);

      throw new Error(`Agent invocation failed: ${errorMessage}`);
    }
  }

  /**
   * Get agent information
   */
  async getAgent(agentId: string): Promise<Agent> {
    try {
      const command = new GetAgentCommand({ agentId });
      const response = await this.bedrockAgentClient.send(command);
      return response.agent!;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Failed to get agent', { error: errorMessage, agentId });
      throw new Error(`Failed to get agent: ${errorMessage}`);
    }
  }

  /**
   * List all agents
   */
  async listAgents(maxResults?: number): Promise<AgentSummary[]> {
    try {
      const command = new ListAgentsCommand({ maxResults });
      const response = await this.bedrockAgentClient.send(command);
      return response.agentSummaries || [];
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Failed to list agents', { error: errorMessage });
      throw new Error(`Failed to list agents: ${errorMessage}`);
    }
  }

  /**
   * Delete an agent
   */
  async deleteAgent(agentId: string, skipResourceInUseCheck?: boolean): Promise<void> {
    logger.info('Deleting Bedrock Agent', { agentId });

    try {
      const command = new DeleteAgentCommand({
        agentId,
        skipResourceInUseCheck
      });

      await this.bedrockAgentClient.send(command);

      logger.info('Agent deleted successfully', { agentId });
      metrics.addMetric('AgentDeleted', MetricUnits.Count, 1);

      // Clean up metrics
      this.agentMetrics.delete(agentId);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Failed to delete agent', { error: errorMessage, agentId });
      metrics.addMetric('AgentDeletionError', MetricUnits.Count, 1);
      throw new Error(`Failed to delete agent: ${errorMessage}`);
    }
  }

  /**
   * Get agent metrics
   */
  getAgentMetrics(agentId: string): AgentMetrics | undefined {
    return this.agentMetrics.get(agentId);
  }

  /**
   * Get all agent metrics
   */
  getAllAgentMetrics(): Map<string, AgentMetrics> {
    return new Map(this.agentMetrics);
  }

  /**
   * Process streaming response from agent invocation
   */
  async processAgentResponse(completion: AsyncIterable<any>): Promise<string> {
    const chunks: string[] = [];

    try {
      for await (const chunk of completion) {
        if (chunk.chunk?.bytes) {
          const text = new TextDecoder().decode(chunk.chunk.bytes);
          chunks.push(text);
        }
      }

      return chunks.join('');
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Failed to process agent response', { error: errorMessage });
      throw new Error(`Failed to process agent response: ${errorMessage}`);
    }
  }

  /**
   * Health check for agent service
   */
  async healthCheck(): Promise<{
    status: 'healthy' | 'degraded' | 'unhealthy';
    agents: number;
    lastCheck: Date;
    errors?: string[];
  }> {
    const errors: string[] = [];
    let agentCount = 0;

    try {
      const agents = await this.listAgents(10);
      agentCount = agents.length;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      errors.push(`Failed to list agents: ${errorMessage}`);
    }

    const status = errors.length === 0 ? 'healthy' :
      errors.length < 2 ? 'degraded' : 'unhealthy';

    return {
      status,
      agents: agentCount,
      lastCheck: new Date(),
      errors: errors.length > 0 ? errors : undefined
    };
  }

  /**
   * Generate a unique session ID
   */
  private generateSessionId(): string {
    return `session-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * Update agent metrics
   */
  private updateAgentMetrics(agentId: string, success: boolean, latency: number): void {
    const existing = this.agentMetrics.get(agentId) || {
      invocations: 0,
      successRate: 0,
      averageLatency: 0,
      errorRate: 0,
      lastInvocation: new Date()
    };

    existing.invocations += 1;
    existing.lastInvocation = new Date();

    // Update success rate
    const successCount = Math.round(existing.successRate * (existing.invocations - 1)) + (success ? 1 : 0);
    existing.successRate = successCount / existing.invocations;
    existing.errorRate = 1 - existing.successRate;

    // Update average latency
    existing.averageLatency = ((existing.averageLatency * (existing.invocations - 1)) + latency) / existing.invocations;

    this.agentMetrics.set(agentId, existing);
  }
}

export default AWSAgentLifecycleManager;