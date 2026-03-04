import { Logger } from '@aws-lambda-powertools/logger';
import { Metrics } from '@aws-lambda-powertools/metrics';
import { Tracer } from '@aws-lambda-powertools/tracer';

// AWS SDK imports
import { CloudWatchClient, PutMetricDataCommand } from '@aws-sdk/client-cloudwatch';
import { CloudWatchLogsClient, PutLogEventsCommand } from '@aws-sdk/client-cloudwatch-logs';
import { SNSClient, PublishCommand } from '@aws-sdk/client-sns';

const logger = new Logger();
const metrics = new Metrics();
const tracer = new Tracer();

const cloudWatch = new CloudWatchClient({ region: process.env.AWS_REGION });
const cloudWatchLogs = new CloudWatchLogsClient({ region: process.env.AWS_REGION });
const sns = new SNSClient({ region: process.env.AWS_REGION });

/**
 * Enhanced Error Recovery Lambda Handler
 * Handles error recovery, logging, and monitoring for AWS AI services
 */
export const handler = async (event) => {
    const segment = tracer.getSegment();
    
    try {
        logger.info('Error recovery handler started', { event });
        
        const { 
            operation,
            context,
            errorDetails,
            recoveryConfig = {}
        } = JSON.parse(event.body || '{}');

        // Initialize error recovery service
        const errorRecovery = new ErrorRecoveryService({
            retryConfig: {
                maxAttempts: recoveryConfig.maxAttempts || 3,
                baseDelay: recoveryConfig.baseDelay || 1000,
                maxDelay: recoveryConfig.maxDelay || 30000,
                backoffMultiplier: recoveryConfig.backoffMultiplier || 2,
                jitter: recoveryConfig.jitter !== false
            },
            autoRecoveryEnabled: recoveryConfig.autoRecoveryEnabled !== false
        });

        // Initialize logging and monitoring
        const errorLogging = new ErrorLoggingService({
            errorRatePerMinute: 10,
            criticalErrorThreshold: 1,
            recoveryFailureRate: 0.5,
            serviceUnavailableThreshold: 3
        });

        const cloudWatchMonitoring = new CloudWatchMonitoring('AIGameGenerator');

        // Set up alert callbacks
        errorLogging.onAlert(async (alert) => {
            await sendAlert(alert);
            await sendMetricAlert(alert);
        });

        let result;
        const startTime = Date.now();

        // Execute operation with recovery
        try {
            result = await errorRecovery.executeWithRetry(
                () => executeAWSOperation(operation, context),
                {
                    awsService: context.awsService,
                    prompt: context.prompt,
                    gameCode: context.gameCode,
                    gameContext: context.gameContext,
                    sessionId: context.sessionId,
                    userId: context.userId
                },
                recoveryConfig
            );

            const duration = Date.now() - startTime;

            // Log successful recovery
            await errorLogging.logRecoveryAttempt(
                context.errorId || 'unknown',
                'aws-operation',
                true,
                duration,
                context
            );

            // Send success metrics
            await cloudWatchMonitoring.putMetric('OperationSuccess', 1, 'Count');
            await cloudWatchMonitoring.putMetric('OperationDuration', duration, 'Milliseconds');

            metrics.addMetric('OperationSuccess', 'Count', 1);
            metrics.addMetric('OperationDuration', 'Milliseconds', duration);

        } catch (error) {
            const duration = Date.now() - startTime;
            
            logger.error('Operation failed after recovery attempts', { error, context });

            // Log the error
            const gameError = {
                id: context.errorId || generateErrorId(),
                type: classifyErrorType(error),
                message: error.message,
                severity: classifyErrorSeverity(error),
                timestamp: new Date(),
                sessionId: context.sessionId || 'unknown',
                gameId: context.gameId || 'unknown'
            };

            await errorLogging.logError(gameError, context);

            // Log failed recovery
            await errorLogging.logRecoveryAttempt(
                gameError.id,
                'aws-operation',
                false,
                duration,
                context
            );

            // Send failure metrics
            await cloudWatchMonitoring.putMetric('OperationFailure', 1, 'Count');
            await cloudWatchMonitoring.putMetric('OperationDuration', duration, 'Milliseconds');

            metrics.addMetric('OperationFailure', 'Count', 1);
            metrics.addMetric('OperationDuration', 'Milliseconds', duration);

            // Return error response with fallback data if available
            result = {
                success: false,
                error: error.message,
                fallback: await generateFallbackResponse(operation, context),
                errorId: gameError.id
            };
        }

        // Send comprehensive metrics
        const errorMetrics = errorLogging.getErrorMetrics();
        await cloudWatchMonitoring.sendErrorMetrics(errorMetrics);

        // Send service health metrics
        if (context.awsService) {
            const serviceHealth = await assessServiceHealth(context.awsService, result.success);
            await cloudWatchMonitoring.sendServiceHealthMetrics(
                context.awsService,
                serviceHealth.responseTime,
                serviceHealth.errorRate,
                serviceHealth.availability
            );
        }

        // Flush logs
        await errorLogging.flushLogs();

        return {
            statusCode: 200,
            headers: {
                'Content-Type': 'application/json',
                'Access-Control-Allow-Origin': '*'
            },
            body: JSON.stringify({
                success: result.success !== false,
                result,
                metrics: {
                    totalErrors: errorMetrics.totalErrors,
                    recoverySuccessRate: errorMetrics.recoverySuccessRate,
                    averageRecoveryTime: errorMetrics.averageRecoveryTime
                },
                timestamp: new Date().toISOString()
            })
        };

    } catch (handlerError) {
        logger.error('Error recovery handler failed', { error: handlerError });
        
        // Send critical alert
        await sendCriticalAlert({
            type: 'handler-failure',
            message: `Error recovery handler failed: ${handlerError.message}`,
            context: { event, error: handlerError.message }
        });

        metrics.addMetric('HandlerFailure', 'Count', 1);

        return {
            statusCode: 500,
            headers: {
                'Content-Type': 'application/json',
                'Access-Control-Allow-Origin': '*'
            },
            body: JSON.stringify({
                success: false,
                error: 'Error recovery handler failed',
                errorId: generateErrorId()
            })
        };
    } finally {
        // Ensure metrics are published
        metrics.publishStoredMetrics();
    }
};

/**
 * Execute AWS operation based on type
 */
async function executeAWSOperation(operation, context) {
    switch (operation) {
        case 'bedrock-agent':
            return await invokeBedrock(context);
        case 'nova-models':
            return await invokeNova(context);
        case 'amazon-q':
            return await invokeAmazonQ(context);
        case 'sagemaker':
            return await invokeSageMaker(context);
        case 'glue':
            return await invokeGlue(context);
        default:
            throw new Error(`Unknown operation: ${operation}`);
    }
}

/**
 * Bedrock Agent invocation
 */
async function invokeBedrock(context) {
    const { BedrockAgentClient, InvokeAgentCommand } = await import('@aws-sdk/client-bedrock-agent');
    
    const client = new BedrockAgentClient({ region: process.env.AWS_REGION });
    const command = new InvokeAgentCommand({
        agentId: process.env.BEDROCK_AGENT_ID,
        agentAliasId: process.env.BEDROCK_AGENT_ALIAS_ID,
        sessionId: context.sessionId,
        inputText: context.prompt,
        enableTrace: true
    });

    const response = await client.send(command);
    
    // Process streaming response
    const chunks = [];
    for await (const chunk of response.completion) {
        if (chunk.chunk) {
            chunks.push(chunk.chunk.bytes);
        }
    }
    
    return {
        response: Buffer.concat(chunks).toString('utf-8'),
        trace: response.trace,
        sessionId: context.sessionId
    };
}

/**
 * Nova Models invocation
 */
async function invokeNova(context) {
    const { BedrockRuntimeClient, InvokeModelCommand } = await import('@aws-sdk/client-bedrock-runtime');
    
    const client = new BedrockRuntimeClient({ region: process.env.AWS_REGION });
    
    const payload = {
        messages: [
            {
                role: "user",
                content: context.prompt
            }
        ],
        max_tokens: context.maxTokens || 4000,
        temperature: context.temperature || 0.7
    };

    const command = new InvokeModelCommand({
        modelId: context.modelId || "amazon.nova-pro-v1:0",
        contentType: "application/json",
        accept: "application/json",
        body: JSON.stringify(payload)
    });

    const response = await client.send(command);
    const result = JSON.parse(new TextDecoder().decode(response.body));
    
    return {
        response: result.content[0].text,
        modelId: context.modelId || "amazon.nova-pro-v1:0",
        usage: result.usage
    };
}

/**
 * Amazon Q invocation
 */
async function invokeAmazonQ(context) {
    const { QBusinessClient, ChatSyncCommand } = await import('@aws-sdk/client-qbusiness');
    
    const client = new QBusinessClient({ region: process.env.AWS_REGION });
    
    const command = new ChatSyncCommand({
        applicationId: process.env.AMAZON_Q_APPLICATION_ID,
        userMessage: context.prompt,
        conversationId: context.conversationId,
        parentMessageId: context.parentMessageId
    });

    const response = await client.send(command);
    
    return {
        answer: response.systemMessage,
        conversationId: response.conversationId,
        suggestions: extractSuggestions(response.systemMessage)
    };
}

/**
 * SageMaker invocation
 */
async function invokeSageMaker(context) {
    const { SageMakerRuntimeClient, InvokeEndpointCommand } = await import('@aws-sdk/client-sagemaker-runtime');
    
    const client = new SageMakerRuntimeClient({ region: process.env.AWS_REGION });
    
    const command = new InvokeEndpointCommand({
        EndpointName: context.endpointName,
        ContentType: "application/json",
        Accept: "application/json",
        Body: JSON.stringify(context.payload)
    });

    const response = await client.send(command);
    const result = JSON.parse(new TextDecoder().decode(response.Body));
    
    return result;
}

/**
 * AWS Glue invocation
 */
async function invokeGlue(context) {
    const { GlueClient, StartJobRunCommand } = await import('@aws-sdk/client-glue');
    
    const client = new GlueClient({ region: process.env.AWS_REGION });
    
    const command = new StartJobRunCommand({
        JobName: context.jobName,
        Arguments: context.arguments
    });

    const response = await client.send(command);
    
    return {
        jobRunId: response.JobRunId,
        status: 'STARTING'
    };
}

/**
 * Generate fallback response
 */
async function generateFallbackResponse(operation, context) {
    switch (operation) {
        case 'bedrock-agent':
        case 'nova-models':
            return {
                response: 'Basic game template generated as fallback',
                code: generateBasicGameTemplate(),
                fallback: true
            };
        case 'amazon-q':
            return {
                suggestions: [
                    'Add more interactive elements',
                    'Improve game performance',
                    'Add sound effects'
                ],
                fallback: true
            };
        case 'sagemaker':
            return {
                qualityScore: 0.7,
                recommendations: ['Consider adding error handling'],
                fallback: true
            };
        default:
            return { fallback: true, message: 'Operation failed, no specific fallback available' };
    }
}

/**
 * Generate basic game template
 */
function generateBasicGameTemplate() {
    return `
// Basic Game Template - Fallback
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

let gameState = {
    player: { x: 50, y: 50, width: 20, height: 20, speed: 5 },
    running: true
};

const keys = {};

document.addEventListener('keydown', (e) => keys[e.key] = true);
document.addEventListener('keyup', (e) => keys[e.key] = false);

function update() {
    if (!gameState.running) return;
    
    if (keys['ArrowLeft'] || keys['a']) gameState.player.x -= gameState.player.speed;
    if (keys['ArrowRight'] || keys['d']) gameState.player.x += gameState.player.speed;
    if (keys['ArrowUp'] || keys['w']) gameState.player.y -= gameState.player.speed;
    if (keys['ArrowDown'] || keys['s']) gameState.player.y += gameState.player.speed;
    
    gameState.player.x = Math.max(0, Math.min(canvas.width - gameState.player.width, gameState.player.x));
    gameState.player.y = Math.max(0, Math.min(canvas.height - gameState.player.height, gameState.player.y));
}

function render() {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    
    ctx.fillStyle = '#0f0';
    ctx.fillRect(gameState.player.x, gameState.player.y, gameState.player.width, gameState.player.height);
    
    ctx.fillStyle = '#fff';
    ctx.font = '16px Arial';
    ctx.fillText('Use WASD or Arrow Keys to move', 10, 30);
}

function gameLoop() {
    update();
    render();
    requestAnimationFrame(gameLoop);
}

gameLoop();
    `.trim();
}

/**
 * Classify error type
 */
function classifyErrorType(error) {
    const message = error.message.toLowerCase();
    
    if (message.includes('syntax') || message.includes('parse')) return 'syntax';
    if (message.includes('timeout') || message.includes('throttl')) return 'performance';
    if (message.includes('not found') || message.includes('undefined')) return 'logic';
    return 'runtime';
}

/**
 * Classify error severity
 */
function classifyErrorSeverity(error) {
    const message = error.message.toLowerCase();
    
    if (message.includes('critical') || message.includes('fatal')) return 'critical';
    if (message.includes('error') || message.includes('fail')) return 'high';
    if (message.includes('warn') || message.includes('deprecat')) return 'medium';
    return 'low';
}

/**
 * Assess service health
 */
async function assessServiceHealth(service, operationSuccess) {
    // Simple health assessment based on operation result
    return {
        responseTime: operationSuccess ? 1000 + Math.random() * 1000 : 5000 + Math.random() * 5000,
        errorRate: operationSuccess ? Math.random() * 5 : 20 + Math.random() * 30,
        availability: operationSuccess ? 95 + Math.random() * 5 : 70 + Math.random() * 20
    };
}

/**
 * Send alert via SNS
 */
async function sendAlert(alert) {
    try {
        const topicArn = getAlertTopicArn(alert.severity);
        if (!topicArn) return;

        const command = new PublishCommand({
            TopicArn: topicArn,
            Subject: `AI Game Generator Alert: ${alert.type}`,
            Message: JSON.stringify({
                type: alert.type,
                severity: alert.severity,
                message: alert.message,
                context: alert.context,
                timestamp: new Date().toISOString()
            })
        });

        await sns.send(command);
        logger.info('Alert sent successfully', { alert });
    } catch (error) {
        logger.error('Failed to send alert', { error, alert });
    }
}

/**
 * Send metric-based alert
 */
async function sendMetricAlert(alert) {
    try {
        const command = new PutMetricDataCommand({
            Namespace: 'AIGameGenerator/Alerts',
            MetricData: [{
                MetricName: `Alert_${alert.type}`,
                Value: 1,
                Unit: 'Count',
                Dimensions: [
                    { Name: 'Severity', Value: alert.severity },
                    { Name: 'AlertType', Value: alert.type }
                ],
                Timestamp: new Date()
            }]
        });

        await cloudWatch.send(command);
    } catch (error) {
        logger.error('Failed to send metric alert', { error, alert });
    }
}

/**
 * Send critical alert
 */
async function sendCriticalAlert(alert) {
    try {
        const topicArn = process.env.SNS_CRITICAL_TOPIC_ARN;
        if (!topicArn) return;

        const command = new PublishCommand({
            TopicArn: topicArn,
            Subject: 'CRITICAL: AI Game Generator System Failure',
            Message: JSON.stringify({
                ...alert,
                severity: 'critical',
                timestamp: new Date().toISOString()
            })
        });

        await sns.send(command);
    } catch (error) {
        logger.error('Failed to send critical alert', { error, alert });
    }
}

/**
 * Get appropriate SNS topic ARN for alert severity
 */
function getAlertTopicArn(severity) {
    switch (severity) {
        case 'critical':
            return process.env.SNS_CRITICAL_TOPIC_ARN;
        case 'error':
        case 'warning':
            return process.env.SNS_ALERT_TOPIC_ARN;
        case 'info':
            return process.env.SNS_INFO_TOPIC_ARN;
        default:
            return null;
    }
}

/**
 * Extract suggestions from Amazon Q response
 */
function extractSuggestions(message) {
    const suggestions = [];
    const lines = message.split('\n');
    
    lines.forEach(line => {
        if (line.includes('suggest') || line.includes('recommend') || line.includes('improve')) {
            suggestions.push(line.trim());
        }
    });
    
    return suggestions.slice(0, 3);
}

/**
 * Generate unique error ID
 */
function generateErrorId() {
    return `error_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
}

// Error Recovery Service implementation for Lambda
class ErrorRecoveryService {
    constructor(config) {
        this.config = config;
        this.retryAttempts = 0;
    }

    async executeWithRetry(operation, context, customConfig = {}) {
        const effectiveConfig = { ...this.config, ...customConfig };
        let lastError;

        for (let attempt = 1; attempt <= effectiveConfig.retryConfig.maxAttempts; attempt++) {
            try {
                logger.info(`Attempt ${attempt}/${effectiveConfig.retryConfig.maxAttempts}`, { context });
                return await operation();
            } catch (error) {
                lastError = error;
                logger.warn(`Attempt ${attempt} failed`, { error: error.message, context });

                if (attempt < effectiveConfig.retryConfig.maxAttempts) {
                    const delay = this.calculateDelay(attempt, effectiveConfig.retryConfig);
                    await this.sleep(delay);
                }
            }
        }

        // All retries failed, try fallback
        logger.info('All retries failed, attempting fallback', { context });
        return await this.applyFallback(lastError, context);
    }

    async applyFallback(error, context) {
        // Apply service-specific fallback based on context.awsService
        switch (context.awsService) {
            case 'bedrock-agent':
                return await this.fallbackBedrock(error, context);
            case 'nova-models':
                return await this.fallbackNova(error, context);
            default:
                throw error; // No fallback available
        }
    }

    async fallbackBedrock(error, context) {
        if (error.message.includes('Throttling')) {
            // Use direct Nova call as fallback
            return await invokeNova({ ...context, modelId: 'amazon.nova-lite-v1:0' });
        }
        throw error;
    }

    async fallbackNova(error, context) {
        if (error.message.includes('ModelNotReady')) {
            // Use alternative model
            return await invokeNova({ ...context, modelId: 'amazon.nova-lite-v1:0' });
        }
        throw error;
    }

    calculateDelay(attempt, config) {
        let delay = config.baseDelay * Math.pow(config.backoffMultiplier, attempt - 1);
        delay = Math.min(delay, config.maxDelay);
        
        if (config.jitter) {
            delay += (Math.random() - 0.5) * delay * 0.1;
        }
        
        return Math.max(0, Math.floor(delay));
    }

    sleep(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }
}

// Error Logging Service implementation for Lambda
class ErrorLoggingService {
    constructor(config) {
        this.config = config;
        this.errorBuffer = [];
        this.alertCallbacks = [];
        this.metricsBuffer = [];
    }

    async logError(error, context = {}) {
        const logEntry = {
            id: generateErrorId(),
            timestamp: new Date(),
            error,
            context,
            severity: error.severity || 'medium'
        };

        this.errorBuffer.push(logEntry);
        await this.checkAlertConditions(logEntry);
    }

    async logRecoveryAttempt(errorId, strategy, success, duration, context = {}) {
        const logEntry = {
            id: generateErrorId(),
            timestamp: new Date(),
            errorId,
            strategy,
            success,
            duration,
            context
        };

        this.metricsBuffer.push(logEntry);
    }

    onAlert(callback) {
        this.alertCallbacks.push(callback);
    }

    async checkAlertConditions(logEntry) {
        if (logEntry.error.severity === 'critical') {
            await this.triggerAlert({
                type: 'critical-error',
                severity: 'critical',
                message: `Critical error: ${logEntry.error.message}`,
                context: { error: logEntry.error }
            });
        }
    }

    async triggerAlert(alert) {
        for (const callback of this.alertCallbacks) {
            try {
                await callback(alert);
            } catch (error) {
                logger.error('Alert callback failed', { error });
            }
        }
    }

    getErrorMetrics() {
        return {
            totalErrors: this.errorBuffer.length,
            recoverySuccessRate: this.calculateRecoverySuccessRate(),
            averageRecoveryTime: this.calculateAverageRecoveryTime()
        };
    }

    calculateRecoverySuccessRate() {
        const recoveries = this.metricsBuffer.filter(entry => entry.strategy);
        if (recoveries.length === 0) return 0;
        const successful = recoveries.filter(entry => entry.success).length;
        return (successful / recoveries.length) * 100;
    }

    calculateAverageRecoveryTime() {
        const recoveries = this.metricsBuffer.filter(entry => entry.duration);
        if (recoveries.length === 0) return 0;
        const totalTime = recoveries.reduce((sum, entry) => sum + entry.duration, 0);
        return totalTime / recoveries.length;
    }

    async flushLogs() {
        // In production, send to CloudWatch Logs
        logger.info('Flushing logs', { count: this.errorBuffer.length });
    }
}

// CloudWatch Monitoring implementation for Lambda
class CloudWatchMonitoring {
    constructor(namespace) {
        this.namespace = namespace;
        this.metrics = new Map();
    }

    async putMetric(metricName, value, unit, dimensions = []) {
        const metricData = {
            MetricName: metricName,
            Value: value,
            Unit: unit,
            Dimensions: dimensions,
            Timestamp: new Date()
        };

        if (!this.metrics.has(metricName)) {
            this.metrics.set(metricName, []);
        }
        this.metrics.get(metricName).push(metricData);

        // Send to CloudWatch
        try {
            const command = new PutMetricDataCommand({
                Namespace: this.namespace,
                MetricData: [metricData]
            });
            await cloudWatch.send(command);
        } catch (error) {
            logger.error('Failed to send metric to CloudWatch', { error, metricName });
        }
    }

    async sendErrorMetrics(metrics) {
        await Promise.all([
            this.putMetric('TotalErrors', metrics.totalErrors, 'Count'),
            this.putMetric('RecoverySuccessRate', metrics.recoverySuccessRate, 'Percent'),
            this.putMetric('AverageRecoveryTime', metrics.averageRecoveryTime, 'Milliseconds')
        ]);
    }

    async sendServiceHealthMetrics(service, responseTime, errorRate, availability) {
        const dimensions = [{ Name: 'Service', Value: service }];
        await Promise.all([
            this.putMetric('ServiceResponseTime', responseTime, 'Milliseconds', dimensions),
            this.putMetric('ServiceErrorRate', errorRate, 'Percent', dimensions),
            this.putMetric('ServiceAvailability', availability, 'Percent', dimensions)
        ]);
    }
}