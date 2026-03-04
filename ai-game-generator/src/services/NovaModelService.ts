import { BedrockRuntimeClient, InvokeModelCommand } from "@aws-sdk/client-bedrock-runtime";

interface NovaModelConfig {
    region?: string;
    maxTokens?: number;
    temperature?: number;
    topP?: number;
}

interface NovaResponse {
    text: string;
    modelId: string;
    usage?: {
        inputTokens: number;
        outputTokens: number;
    };
}

export class NovaModelService {
    public client: BedrockRuntimeClient;
    private config: NovaModelConfig;

    constructor(config: NovaModelConfig = {}) {
        this.config = {
            region: config.region || (typeof process !== 'undefined' ? process.env.AWS_REGION : undefined) || 'us-east-1',
            maxTokens: config.maxTokens || 4000,
            temperature: config.temperature || 0.7,
            topP: config.topP || 0.9
        };
        
        this.client = new BedrockRuntimeClient({ 
            region: this.config.region 
        });
    }

    /**
     * Invoke Nova Pro model for complex reasoning tasks
     */
    async invokeNovaPro(prompt: string, systemPrompt: string = ""): Promise<NovaResponse> {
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
            max_tokens: this.config.maxTokens,
            temperature: this.config.temperature,
            top_p: this.config.topP
        };

        const command = new InvokeModelCommand({
            modelId: "amazon.nova-pro-v1:0",
            contentType: "application/json",
            accept: "application/json",
            body: JSON.stringify(payload)
        });

        try {
            const response = await this.client.send(command);
            const result = JSON.parse(new TextDecoder().decode(response.body));
            
            return {
                text: result.content?.[0]?.text || '',
                modelId: "amazon.nova-pro-v1:0",
                usage: result.usage
            };
        } catch (error) {
            console.error('Nova Pro invocation error:', error);
            throw new Error(`Nova Pro model invocation failed: ${error instanceof Error ? error.message : String(error)}`);
        }
    }

    /**
     * Invoke Nova Lite model for lightweight tasks
     */
    async invokeNovaLite(prompt: string, systemPrompt: string = ""): Promise<NovaResponse> {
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
            max_tokens: Math.min(this.config.maxTokens || 2000, 2000),
            temperature: this.config.temperature || 0.5,
            top_p: this.config.topP || 0.9
        };

        const command = new InvokeModelCommand({
            modelId: "amazon.nova-lite-v1:0",
            contentType: "application/json",
            accept: "application/json", 
            body: JSON.stringify(payload)
        });

        try {
            const response = await this.client.send(command);
            const responseText = new TextDecoder().decode(response.body);
            
            let result;
            try {
                result = JSON.parse(responseText);
            } catch (parseError) {
                console.error('Nova Lite JSON parsing error:', parseError);
                throw new SyntaxError(`Invalid JSON response: ${responseText.substring(0, 100)}...`);
            }
            
            return {
                text: result.content?.[0]?.text || '',
                modelId: "amazon.nova-lite-v1:0",
                usage: result.usage
            };
        } catch (error) {
            console.error('Nova Lite invocation error:', error);
            throw error; // Re-throw the original error to preserve error types
        }
    }

    /**
     * Invoke Nova Micro model for simple operations
     */
    async invokeNovaMicro(prompt: string): Promise<NovaResponse> {
        const payload = {
            messages: [
                {
                    role: "user",
                    content: prompt
                }
            ],
            max_tokens: Math.min(this.config.maxTokens || 1000, 1000),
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
            const response = await this.client.send(command);
            const result = JSON.parse(new TextDecoder().decode(response.body));
            
            return {
                text: result.content?.[0]?.text || '',
                modelId: "amazon.nova-micro-v1:0",
                usage: result.usage
            };
        } catch (error) {
            console.error('Nova Micro invocation error:', error);
            throw new Error(`Nova Micro model invocation failed: ${error instanceof Error ? error.message : String(error)}`);
        }
    }

    /**
     * Intelligent model routing based on task complexity
     */
    async routeToOptimalModel(prompt: string, complexity: 'simple' | 'medium' | 'complex' = 'medium', systemPrompt?: string): Promise<string> {
        const complexityMap = {
            'simple': 'nova-micro',
            'medium': 'nova-lite', 
            'complex': 'nova-pro'
        };

        // Auto-detect complexity if not specified
        const detectedComplexity = complexity === 'medium' ? this.detectComplexity(prompt) : complexity;
        const selectedModel = complexityMap[detectedComplexity] || 'nova-lite';
        
        console.log(`Routing to ${selectedModel} model for complexity: ${detectedComplexity}`);
        
        let response: NovaResponse;
        switch(selectedModel) {
            case 'nova-pro':
                response = await this.invokeNovaPro(prompt, systemPrompt);
                break;
            case 'nova-lite':
                response = await this.invokeNovaLite(prompt, systemPrompt);
                break;
            case 'nova-micro':
                response = await this.invokeNovaMicro(prompt);
                break;
            default:
                response = await this.invokeNovaLite(prompt, systemPrompt);
        }
        
        return response.text;
    }

    /**
     * Detect task complexity based on prompt characteristics
     */
    private detectComplexity(prompt: string): 'simple' | 'medium' | 'complex' {
        const complexKeywords = [
            'multi-level', 'complex', 'advanced', 'sophisticated', 'intricate',
            'physics', 'AI', 'algorithm', 'optimization', 'architecture',
            'multiplayer', 'networking', 'database', 'real-time'
        ];
        
        const mediumKeywords = [
            'interactive', 'animation', 'sound', 'graphics', 'collision',
            'scoring', 'levels', 'power-ups', 'enemies', 'obstacles',
            'platformer', 'shooter', 'puzzle', 'strategy'
        ];

        const simpleKeywords = [
            'basic', 'simple', 'easy', 'minimal', 'quick', 'pong',
            'snake', 'tic-tac-toe', 'click', 'button'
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
     * Batch process multiple prompts with optimal model selection
     */
    async batchProcess(requests: Array<{prompt: string, complexity?: 'simple' | 'medium' | 'complex', systemPrompt?: string}>): Promise<NovaResponse[]> {
        const promises = requests.map(async request => {
            const text = await this.routeToOptimalModel(request.prompt, request.complexity, request.systemPrompt);
            return {
                text,
                modelId: 'batch-processed',
                usage: undefined
            } as NovaResponse;
        });
        
        return Promise.all(promises);
    }

    /**
     * Get model performance metrics
     */
    getModelCapabilities() {
        return {
            'nova-pro': {
                maxTokens: 4000,
                bestFor: ['complex reasoning', 'code generation', 'detailed analysis'],
                cost: 'high',
                speed: 'slow'
            },
            'nova-lite': {
                maxTokens: 2000,
                bestFor: ['general tasks', 'moderate complexity', 'balanced performance'],
                cost: 'medium',
                speed: 'medium'
            },
            'nova-micro': {
                maxTokens: 1000,
                bestFor: ['simple tasks', 'quick responses', 'basic operations'],
                cost: 'low',
                speed: 'fast'
            }
        };
    }
}

export default NovaModelService;