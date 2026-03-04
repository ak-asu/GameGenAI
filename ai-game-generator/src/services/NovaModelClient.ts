// import { BackendApiClient } from './BackendApiClient';

export interface NovaModelRequest {
    prompt: string;
    complexity?: 'simple' | 'medium' | 'complex';
    sessionId?: string;
    useNovaEnhancement?: boolean;
    directNovaOnly?: boolean;
    systemPrompt?: string;
}

export interface NovaModelResponse {
    response: string;
    sessionId: string;
    traces: Array<{
        traceId: string;
        timestamp: string;
        step: string;
        reasoning: string;
        usage?: {
            inputTokens: number;
            outputTokens: number;
        };
    }>;
    modelUsed: string;
    complexity: string;
    timestamp: string;
    capabilities: {
        [key: string]: {
            maxTokens: number;
            bestFor: string[];
            cost: string;
            speed: string;
            accuracy?: string;
        };
    };
}

export interface NovaTestResult {
    testType: string;
    results: any;
    timestamp: string;
    capabilities: any;
}

export class NovaModelClient {
    private baseUrl: string;

    constructor(baseUrl?: string) {
        this.baseUrl = baseUrl || (typeof process !== 'undefined' ? process.env.VITE_API_BASE_URL : undefined) || 'https://api.example.com';
    }

    /**
     * Generate game using Nova models with intelligent routing
     */
    async generateGame(request: NovaModelRequest): Promise<NovaModelResponse> {
        try {
            const response = await fetch(`${this.baseUrl}/bedrock-agent`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    prompt: request.prompt,
                    complexity: request.complexity || 'medium',
                    sessionId: request.sessionId,
                    useNovaEnhancement: request.useNovaEnhancement !== false,
                    directNovaOnly: request.directNovaOnly || false,
                    enableTrace: true
                })
            });

            if (!response.ok) {
                throw new Error(`Nova model request failed: ${response.status} ${response.statusText}`);
            }

            const data = await response.json();
            return data as NovaModelResponse;
        } catch (error) {
            console.error('Nova model generation error:', error);
            throw error;
        }
    }

    /**
     * Test Nova model performance and routing
     */
    async testModels(testType: 'performance' | 'routing' | 'comparison' | 'validation' | 'all' = 'performance', prompts?: string[]): Promise<NovaTestResult> {
        try {
            const response = await fetch(`${this.baseUrl}/nova-test`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    testType,
                    prompts: prompts || [],
                    runAllTests: testType === 'all'
                })
            });

            if (!response.ok) {
                throw new Error(`Nova model test failed: ${response.status} ${response.statusText}`);
            }

            const data = await response.json();
            return data as NovaTestResult;
        } catch (error) {
            console.error('Nova model test error:', error);
            throw error;
        }
    }

    /**
     * Get Nova model capabilities and performance metrics
     */
    async getModelCapabilities(): Promise<any> {
        try {
            const response = await fetch(`${this.baseUrl}/nova-test/health`, {
                method: 'GET',
                headers: {
                    'Content-Type': 'application/json',
                }
            });

            if (!response.ok) {
                throw new Error(`Failed to get model capabilities: ${response.status} ${response.statusText}`);
            }

            const data = await response.json();
            return data.capabilities;
        } catch (error) {
            console.error('Error getting model capabilities:', error);
            throw error;
        }
    }

    /**
     * Batch process multiple game generation requests
     */
    async batchGenerateGames(requests: NovaModelRequest[]): Promise<NovaModelResponse[]> {
        const promises = requests.map(request => this.generateGame(request));
        return Promise.all(promises);
    }

    /**
     * Auto-detect optimal complexity for a prompt
     */
    detectComplexity(prompt: string): 'simple' | 'medium' | 'complex' {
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
     * Generate game with automatic complexity detection
     */
    async generateGameWithAutoComplexity(prompt: string, sessionId?: string): Promise<NovaModelResponse> {
        const complexity = this.detectComplexity(prompt);

        return this.generateGame({
            prompt,
            complexity,
            sessionId,
            useNovaEnhancement: true
        });
    }

    /**
     * Compare different Nova models for the same prompt
     */
    async compareModels(prompt: string): Promise<NovaTestResult> {
        return this.testModels('comparison', [prompt]);
    }

    /**
     * Validate Nova model response quality
     */
    async validateResponse(prompt: string): Promise<NovaTestResult> {
        return this.testModels('validation', [prompt]);
    }

    /**
     * Get performance metrics for Nova models
     */
    async getPerformanceMetrics(testPrompts?: string[]): Promise<NovaTestResult> {
        return this.testModels('performance', testPrompts);
    }

    /**
     * Test model routing accuracy
     */
    async testRouting(): Promise<NovaTestResult> {
        return this.testModels('routing');
    }

    /**
     * Run comprehensive Nova model health check
     */
    async runHealthCheck(): Promise<{
        status: string;
        service: string;
        modelUsed?: string;
        responseLength?: number;
        timestamp: string;
        capabilities?: any;
        error?: string;
    }> {
        try {
            const response = await fetch(`${this.baseUrl}/nova-test/health`, {
                method: 'GET',
                headers: {
                    'Content-Type': 'application/json',
                }
            });

            const data = await response.json();
            return data;
        } catch (error) {
            console.error('Nova model health check error:', error);
            return {
                status: 'unhealthy',
                service: 'nova-model-client',
                error: error instanceof Error ? error.message : String(error),
                timestamp: new Date().toISOString()
            };
        }
    }
}

export default NovaModelClient;