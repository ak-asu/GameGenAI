// Nova Model Service for Lambda Functions
import { BedrockRuntimeClient, InvokeModelCommand } from "@aws-sdk/client-bedrock-runtime";
import { Logger } from '@aws-lambda-powertools/logger';

const logger = new Logger();

export class NovaModelService {
    constructor(region = process.env.AWS_REGION) {
        this.client = new BedrockRuntimeClient({ region });
        this.region = region;
    }

    /**
     * Invoke Nova Pro model for complex reasoning tasks
     */
    async invokeNovaPro(prompt, systemPrompt = "") {
        const payload = {
            messages: [
                {
                    role: "system",
                    content: systemPrompt || "You are an expert game developer creating 2D browser games."
                },
                {
                    role: "user", 
                    content: prompt
                }
            ],
            max_tokens: 4000,
            temperature: 0.7,
            top_p: 0.9
        };

        const command = new InvokeModelCommand({
            modelId: "amazon.nova-pro-v1:0",
            contentType: "application/json",
            accept: "application/json",
            body: JSON.stringify(payload)
        });

        try {
            logger.info('Invoking Nova Pro model', { promptLength: prompt.length });
            const response = await this.client.send(command);
            const result = JSON.parse(new TextDecoder().decode(response.body));
            
            logger.info('Nova Pro response received', { 
                outputTokens: result.usage?.outputTokens || 0,
                inputTokens: result.usage?.inputTokens || 0
            });
            
            return {
                text: result.content[0].text,
                modelId: "amazon.nova-pro-v1:0",
                usage: result.usage
            };
        } catch (error) {
            logger.error('Nova Pro invocation error', { error: error.message });
            throw new Error(`Nova Pro model invocation failed: ${error.message}`);
        }
    }

    /**
     * Invoke Nova Lite model for lightweight tasks
     */
    async invokeNovaLite(prompt, systemPrompt = "") {
        const payload = {
            messages: [
                {
                    role: "system",
                    content: systemPrompt || "You are a helpful AI assistant for game development."
                },
                {
                    role: "user",
                    content: prompt
                }
            ],
            max_tokens: 2000,
            temperature: 0.5,
            top_p: 0.9
        };

        const command = new InvokeModelCommand({
            modelId: "amazon.nova-lite-v1:0",
            contentType: "application/json",
            accept: "application/json", 
            body: JSON.stringify(payload)
        });

        try {
            logger.info('Invoking Nova Lite model', { promptLength: prompt.length });
            const response = await this.client.send(command);
            const result = JSON.parse(new TextDecoder().decode(response.body));
            
            logger.info('Nova Lite response received', { 
                outputTokens: result.usage?.outputTokens || 0,
                inputTokens: result.usage?.inputTokens || 0
            });
            
            return {
                text: result.content[0].text,
                modelId: "amazon.nova-lite-v1:0",
                usage: result.usage
            };
        } catch (error) {
            logger.error('Nova Lite invocation error', { error: error.message });
            throw new Error(`Nova Lite model invocation failed: ${error.message}`);
        }
    }

    /**
     * Invoke Nova Micro model for simple operations
     */
    async invokeNovaMicro(prompt) {
        const payload = {
            messages: [
                {
                    role: "user",
                    content: prompt
                }
            ],
            max_tokens: 1000,
            temperature: 0.3,
            top_p: 0.8
        };

        const command = new InvokeModelCommand({
            modelId: "amazon.nova-micro-v1:0",
            contentType: "application/json",
            accept: "application/json",
            body: JSON.stringify(payload)
        });

        try {
            logger.info('Invoking Nova Micro model', { promptLength: prompt.length });
            const response = await this.client.send(command);
            const result = JSON.parse(new TextDecoder().decode(response.body));
            
            logger.info('Nova Micro response received', { 
                outputTokens: result.usage?.outputTokens || 0,
                inputTokens: result.usage?.inputTokens || 0
            });
            
            return {
                text: result.content[0].text,
                modelId: "amazon.nova-micro-v1:0",
                usage: result.usage
            };
        } catch (error) {
            logger.error('Nova Micro invocation error', { error: error.message });
            throw new Error(`Nova Micro model invocation failed: ${error.message}`);
        }
    }

    /**
     * Intelligent model routing based on task complexity
     */
    async routeToOptimalModel(prompt, complexity = 'medium', systemPrompt = '') {
        const complexityMap = {
            'simple': 'nova-micro',
            'medium': 'nova-lite', 
            'complex': 'nova-pro'
        };

        // Auto-detect complexity if not specified or is 'medium'
        const detectedComplexity = complexity === 'medium' ? this.detectComplexity(prompt) : complexity;
        const selectedModel = complexityMap[detectedComplexity] || 'nova-lite';
        
        logger.info('Model routing decision', { 
            requestedComplexity: complexity,
            detectedComplexity,
            selectedModel,
            promptLength: prompt.length
        });
        
        switch(selectedModel) {
            case 'nova-pro':
                return this.invokeNovaPro(prompt, systemPrompt);
            case 'nova-lite':
                return this.invokeNovaLite(prompt, systemPrompt);
            case 'nova-micro':
                return this.invokeNovaMicro(prompt);
            default:
                return this.invokeNovaLite(prompt, systemPrompt);
        }
    }

    /**
     * Detect task complexity based on prompt characteristics
     */
    detectComplexity(prompt) {
        const complexKeywords = [
            'multi-level', 'complex', 'advanced', 'sophisticated', 'intricate',
            'physics', 'ai', 'algorithm', 'optimization', 'architecture',
            'multiplayer', 'networking', 'database', 'real-time', 'rpg',
            'inventory', 'character progression', 'dialogue system'
        ];
        
        const mediumKeywords = [
            'interactive', 'animation', 'sound', 'graphics', 'collision',
            'scoring', 'levels', 'power-ups', 'enemies', 'obstacles',
            'platformer', 'shooter', 'puzzle', 'strategy'
        ];

        const simpleKeywords = [
            'basic', 'simple', 'easy', 'minimal', 'quick', 'pong',
            'snake', 'tic-tac-toe', 'click', 'button', 'memory game'
        ];

        const lowerPrompt = prompt.toLowerCase();
        
        // Check for complex indicators first
        if (complexKeywords.some(keyword => lowerPrompt.includes(keyword)) || 
            prompt.length > 500 ||
            (prompt.match(/\b(and|with|including|featuring)\b/g) || []).length > 3) {
            return 'complex';
        }
        
        // Check for medium indicators before simple
        if (mediumKeywords.some(keyword => lowerPrompt.includes(keyword))) {
            return 'medium';
        }
        
        // Check for simple indicators
        if (simpleKeywords.some(keyword => lowerPrompt.includes(keyword)) ||
            prompt.length < 50) {
            return 'simple';
        }
        
        // Default to medium complexity for ambiguous cases
        return 'medium';
    }

    /**
     * Get model performance metrics and capabilities
     */
    getModelCapabilities() {
        return {
            'nova-pro': {
                maxTokens: 4000,
                bestFor: ['complex reasoning', 'code generation', 'detailed analysis'],
                cost: 'high',
                speed: 'slow',
                accuracy: 'highest'
            },
            'nova-lite': {
                maxTokens: 2000,
                bestFor: ['general tasks', 'moderate complexity', 'balanced performance'],
                cost: 'medium',
                speed: 'medium',
                accuracy: 'high'
            },
            'nova-micro': {
                maxTokens: 1000,
                bestFor: ['simple tasks', 'quick responses', 'basic operations'],
                cost: 'low',
                speed: 'fast',
                accuracy: 'good'
            }
        };
    }
}

export default NovaModelService;