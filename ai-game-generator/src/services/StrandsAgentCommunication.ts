import { Logger } from '@aws-lambda-powertools/logger';
// import { Tracer } from '@aws-lambda-powertools/tracer';
import { Metrics, MetricUnits } from '@aws-lambda-powertools/metrics';
import { EventEmitter } from 'events';

const logger = new Logger();
// const tracer = new Tracer();
const metrics = new Metrics();

export interface StrandMessage {
  id: string;
  fromAgent: string;
  toAgent: string;
  messageType: 'request' | 'response' | 'notification' | 'broadcast';
  payload: any;
  timestamp: Date;
  correlationId?: string;
  priority: 'low' | 'medium' | 'high' | 'critical';
  ttl?: number; // Time to live in milliseconds
}

export interface AgentCapability {
  name: string;
  description: string;
  inputSchema: any;
  outputSchema: any;
  estimatedLatency: number; // in milliseconds
  reliability: number; // 0-1 score
}

export interface AgentRegistration {
  agentId: string;
  agentName: string;
  agentType: 'game-design' | 'code-generation' | 'quality-assessment' | 'optimization' | 'testing';
  capabilities: AgentCapability[];
  status: 'active' | 'inactive' | 'busy' | 'error';
  lastHeartbeat: Date;
  metadata?: Record<string, any>;
}

export interface ConversationContext {
  conversationId: string;
  participants: string[];
  topic: string;
  startTime: Date;
  lastActivity: Date;
  messageCount: number;
  status: 'active' | 'completed' | 'failed' | 'timeout';
}

export interface AgentWorkflow {
  workflowId: string;
  name: string;
  description: string;
  steps: Array<{
    stepId: string;
    agentId: string;
    capability: string;
    dependsOn?: string[];
    timeout?: number;
  }>;
  status: 'pending' | 'running' | 'completed' | 'failed';
  currentStep?: string;
  results: Map<string, any>;
}

/**
 * Strands Agent Communication System
 * Implements multi-agent communication patterns with message routing, workflow orchestration,
 * and capability discovery
 */
export class StrandsAgentCommunication extends EventEmitter {
  private agents: Map<string, AgentRegistration> = new Map();
  private conversations: Map<string, ConversationContext> = new Map();
  private workflows: Map<string, AgentWorkflow> = new Map();
  private messageQueue: StrandMessage[] = [];
  private messageHistory: Map<string, StrandMessage[]> = new Map();
  private routingTable: Map<string, string[]> = new Map(); // capability -> agent IDs
  
  constructor() {
    super();
    this.startMessageProcessor();
    this.startHeartbeatMonitor();
  }

  /**
   * Register an agent in the communication system
   */
  registerAgent(registration: AgentRegistration): void {
    logger.info('Registering agent', { 
      agentId: registration.agentId,
      agentName: registration.agentName,
      agentType: registration.agentType,
      capabilityCount: registration.capabilities.length
    });

    this.agents.set(registration.agentId, {
      ...registration,
      lastHeartbeat: new Date()
    });

    // Update routing table
    for (const capability of registration.capabilities) {
      const agentIds = this.routingTable.get(capability.name) || [];
      if (!agentIds.includes(registration.agentId)) {
        agentIds.push(registration.agentId);
        this.routingTable.set(capability.name, agentIds);
      }
    }

    metrics.addMetric('AgentRegistered', MetricUnits.Count, 1);
    this.emit('agentRegistered', registration);
  }

  /**
   * Unregister an agent
   */
  unregisterAgent(agentId: string): void {
    logger.info('Unregistering agent', { agentId });

    const agent = this.agents.get(agentId);
    if (agent) {
      // Remove from routing table
      for (const capability of agent.capabilities) {
        const agentIds = this.routingTable.get(capability.name) || [];
        const index = agentIds.indexOf(agentId);
        if (index > -1) {
          agentIds.splice(index, 1);
          if (agentIds.length === 0) {
            this.routingTable.delete(capability.name);
          } else {
            this.routingTable.set(capability.name, agentIds);
          }
        }
      }

      this.agents.delete(agentId);
      metrics.addMetric('AgentUnregistered', MetricUnits.Count, 1);
      this.emit('agentUnregistered', agentId);
    }
  }

  /**
   * Send a message between agents
   */
  async sendMessage(message: Omit<StrandMessage, 'id' | 'timestamp'>): Promise<string> {
    const fullMessage: StrandMessage = {
      ...message,
      id: this.generateMessageId(),
      timestamp: new Date()
    };

    logger.info('Sending message', {
      messageId: fullMessage.id,
      fromAgent: fullMessage.fromAgent,
      toAgent: fullMessage.toAgent,
      messageType: fullMessage.messageType,
      priority: fullMessage.priority
    });

    // Validate agents exist
    if (!this.agents.has(fullMessage.fromAgent)) {
      throw new Error(`Sender agent not found: ${fullMessage.fromAgent}`);
    }

    if (fullMessage.messageType !== 'broadcast' && !this.agents.has(fullMessage.toAgent)) {
      throw new Error(`Recipient agent not found: ${fullMessage.toAgent}`);
    }

    // Add to queue based on priority
    this.enqueueMessage(fullMessage);

    // Store in message history
    const history = this.messageHistory.get(fullMessage.correlationId || fullMessage.id) || [];
    history.push(fullMessage);
    this.messageHistory.set(fullMessage.correlationId || fullMessage.id, history);

    metrics.addMetric('MessageSent', MetricUnits.Count, 1);
    this.emit('messageSent', fullMessage);

    return fullMessage.id;
  }

  /**
   * Broadcast a message to all agents of a specific type
   */
  async broadcastMessage(
    fromAgent: string,
    agentType: AgentRegistration['agentType'],
    payload: any,
    priority: StrandMessage['priority'] = 'medium'
  ): Promise<string[]> {
    const targetAgents = Array.from(this.agents.values())
      .filter(agent => agent.agentType === agentType && agent.status === 'active')
      .map(agent => agent.agentId);

    const messageIds: string[] = [];

    for (const targetAgent of targetAgents) {
      const messageId = await this.sendMessage({
        fromAgent,
        toAgent: targetAgent,
        messageType: 'broadcast',
        payload,
        priority
      });
      messageIds.push(messageId);
    }

    logger.info('Broadcast message sent', {
      fromAgent,
      agentType,
      targetCount: targetAgents.length,
      messageIds
    });

    return messageIds;
  }

  /**
   * Find agents by capability
   */
  findAgentsByCapability(capabilityName: string): AgentRegistration[] {
    const agentIds = this.routingTable.get(capabilityName) || [];
    return agentIds
      .map(id => this.agents.get(id))
      .filter((agent): agent is AgentRegistration => 
        agent !== undefined && agent.status === 'active'
      )
      .sort((a, b) => {
        // Sort by reliability and estimated latency
        const capA = a.capabilities.find(c => c.name === capabilityName);
        const capB = b.capabilities.find(c => c.name === capabilityName);
        
        if (!capA || !capB) return 0;
        
        // Higher reliability first, then lower latency
        const reliabilityDiff = capB.reliability - capA.reliability;
        if (Math.abs(reliabilityDiff) > 0.1) return reliabilityDiff;
        
        return capA.estimatedLatency - capB.estimatedLatency;
      });
  }

  /**
   * Start a conversation between agents
   */
  startConversation(
    participants: string[],
    topic: string,
    initiator: string
  ): string {
    const conversationId = this.generateConversationId();
    
    const context: ConversationContext = {
      conversationId,
      participants,
      topic,
      startTime: new Date(),
      lastActivity: new Date(),
      messageCount: 0,
      status: 'active'
    };

    this.conversations.set(conversationId, context);

    logger.info('Conversation started', {
      conversationId,
      participants,
      topic,
      initiator
    });

    // Notify participants
    for (const participant of participants) {
      if (participant !== initiator) {
        this.sendMessage({
          fromAgent: 'system',
          toAgent: participant,
          messageType: 'notification',
          payload: {
            type: 'conversation_started',
            conversationId,
            topic,
            initiator,
            participants
          },
          priority: 'medium',
          correlationId: conversationId
        });
      }
    }

    metrics.addMetric('ConversationStarted', MetricUnits.Count, 1);
    this.emit('conversationStarted', context);

    return conversationId;
  }

  /**
   * Execute a workflow across multiple agents
   */
  async executeWorkflow(workflow: AgentWorkflow): Promise<Map<string, any>> {
    logger.info('Starting workflow execution', {
      workflowId: workflow.workflowId,
      name: workflow.name,
      stepCount: workflow.steps.length
    });

    workflow.status = 'running';
    this.workflows.set(workflow.workflowId, workflow);

    try {
      const results = new Map<string, any>();
      const completedSteps = new Set<string>();

      // Execute steps in dependency order
      while (completedSteps.size < workflow.steps.length) {
        const readySteps = workflow.steps.filter(step => {
          if (completedSteps.has(step.stepId)) return false;
          
          if (!step.dependsOn || step.dependsOn.length === 0) return true;
          
          return step.dependsOn.every(depId => completedSteps.has(depId));
        });

        if (readySteps.length === 0) {
          throw new Error('Workflow has circular dependencies or missing steps');
        }

        // Execute ready steps in parallel
        const stepPromises = readySteps.map(async (step) => {
          workflow.currentStep = step.stepId;
          
          const agent = this.agents.get(step.agentId);
          if (!agent) {
            throw new Error(`Agent not found for step ${step.stepId}: ${step.agentId}`);
          }

          const capability = agent.capabilities.find(c => c.name === step.capability);
          if (!capability) {
            throw new Error(`Capability not found: ${step.capability} on agent ${step.agentId}`);
          }

          // Prepare input with dependency results
          const input: any = { workflowId: workflow.workflowId, stepId: step.stepId };
          if (step.dependsOn) {
            input.dependencies = {};
            for (const depId of step.dependsOn) {
              input.dependencies[depId] = results.get(depId);
            }
          }

          // Send execution request
          await this.sendMessage({
            fromAgent: 'workflow-orchestrator',
            toAgent: step.agentId,
            messageType: 'request',
            payload: {
              capability: step.capability,
              input,
              timeout: step.timeout || 30000
            },
            priority: 'high',
            correlationId: workflow.workflowId
          });

          // Wait for response (simplified - in real implementation would use proper async handling)
          return new Promise((resolve, reject) => {
            const timeout = setTimeout(() => {
              reject(new Error(`Step ${step.stepId} timed out`));
            }, step.timeout || 30000);

            const responseHandler = (message: StrandMessage) => {
              if (message.correlationId === workflow.workflowId && 
                  message.fromAgent === step.agentId &&
                  message.messageType === 'response') {
                clearTimeout(timeout);
                this.off('messageProcessed', responseHandler);
                resolve({ stepId: step.stepId, result: message.payload });
              }
            };

            this.on('messageProcessed', responseHandler);
          });
        });

        const stepResults = await Promise.all(stepPromises);
        
        for (const { stepId, result } of stepResults as any[]) {
          results.set(stepId, result);
          completedSteps.add(stepId);
        }
      }

      workflow.status = 'completed';
      workflow.results = results;

      logger.info('Workflow completed successfully', {
        workflowId: workflow.workflowId,
        stepCount: completedSteps.size
      });

      metrics.addMetric('WorkflowCompleted', MetricUnits.Count, 1);
      this.emit('workflowCompleted', workflow);

      return results;

    } catch (error) {
      workflow.status = 'failed';
      
      logger.error('Workflow execution failed', {
        workflowId: workflow.workflowId,
        error: error instanceof Error ? error.message : String(error)
      });

      metrics.addMetric('WorkflowFailed', MetricUnits.Count, 1);
      this.emit('workflowFailed', workflow, error);

      throw error;
    }
  }

  /**
   * Get agent status
   */
  getAgentStatus(agentId: string): AgentRegistration | undefined {
    return this.agents.get(agentId);
  }

  /**
   * Get all registered agents
   */
  getAllAgents(): AgentRegistration[] {
    return Array.from(this.agents.values());
  }

  /**
   * Get conversation context
   */
  getConversation(conversationId: string): ConversationContext | undefined {
    return this.conversations.get(conversationId);
  }

  /**
   * Get workflow status
   */
  getWorkflow(workflowId: string): AgentWorkflow | undefined {
    return this.workflows.get(workflowId);
  }

  /**
   * Get message history for a conversation or correlation ID
   */
  getMessageHistory(correlationId: string): StrandMessage[] {
    return this.messageHistory.get(correlationId) || [];
  }

  /**
   * Health check for the communication system
   */
  async healthCheck(): Promise<{
    status: 'healthy' | 'degraded' | 'unhealthy';
    activeAgents: number;
    activeConversations: number;
    runningWorkflows: number;
    queuedMessages: number;
    lastCheck: Date;
  }> {
    const activeAgents = Array.from(this.agents.values())
      .filter(agent => agent.status === 'active').length;
    
    const activeConversations = Array.from(this.conversations.values())
      .filter(conv => conv.status === 'active').length;
    
    const runningWorkflows = Array.from(this.workflows.values())
      .filter(workflow => workflow.status === 'running').length;

    let status: 'healthy' | 'degraded' | 'unhealthy' = 'healthy';
    
    if (activeAgents === 0) status = 'unhealthy';
    else if (this.messageQueue.length > 100) status = 'degraded';

    return {
      status,
      activeAgents,
      activeConversations,
      runningWorkflows,
      queuedMessages: this.messageQueue.length,
      lastCheck: new Date()
    };
  }

  /**
   * Process messages from the queue
   */
  private startMessageProcessor(): void {
    setInterval(() => {
      if (this.messageQueue.length === 0) return;

      // Sort by priority and timestamp
      this.messageQueue.sort((a, b) => {
        const priorityOrder = { critical: 0, high: 1, medium: 2, low: 3 };
        const priorityDiff = priorityOrder[a.priority] - priorityOrder[b.priority];
        if (priorityDiff !== 0) return priorityDiff;
        
        return a.timestamp.getTime() - b.timestamp.getTime();
      });

      // Process up to 10 messages per cycle
      const messagesToProcess = this.messageQueue.splice(0, 10);
      
      for (const message of messagesToProcess) {
        this.processMessage(message);
      }
    }, 100); // Process every 100ms
  }

  /**
   * Process a single message
   */
  private processMessage(message: StrandMessage): void {
    // Check TTL
    if (message.ttl && Date.now() - message.timestamp.getTime() > message.ttl) {
      logger.warn('Message expired', { messageId: message.id });
      metrics.addMetric('MessageExpired', MetricUnits.Count, 1);
      return;
    }

    // Update conversation context if applicable
    if (message.correlationId) {
      const conversation = this.conversations.get(message.correlationId);
      if (conversation) {
        conversation.lastActivity = new Date();
        conversation.messageCount += 1;
      }
    }

    logger.debug('Processing message', {
      messageId: message.id,
      fromAgent: message.fromAgent,
      toAgent: message.toAgent,
      messageType: message.messageType
    });

    metrics.addMetric('MessageProcessed', MetricUnits.Count, 1);
    this.emit('messageProcessed', message);
  }

  /**
   * Add message to queue based on priority
   */
  private enqueueMessage(message: StrandMessage): void {
    this.messageQueue.push(message);
  }

  /**
   * Monitor agent heartbeats
   */
  private startHeartbeatMonitor(): void {
    setInterval(() => {
      const now = new Date();
      const staleThreshold = 5 * 60 * 1000; // 5 minutes

      for (const [agentId, agent] of this.agents.entries()) {
        if (now.getTime() - agent.lastHeartbeat.getTime() > staleThreshold) {
          logger.warn('Agent heartbeat stale', { agentId, lastHeartbeat: agent.lastHeartbeat });
          
          agent.status = 'inactive';
          this.agents.set(agentId, agent);
          
          metrics.addMetric('AgentHeartbeatStale', MetricUnits.Count, 1);
          this.emit('agentHeartbeatStale', agent);
        }
      }
    }, 60000); // Check every minute
  }

  /**
   * Generate unique message ID
   */
  private generateMessageId(): string {
    return `msg-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * Generate unique conversation ID
   */
  private generateConversationId(): string {
    return `conv-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  }
}

export default StrandsAgentCommunication;