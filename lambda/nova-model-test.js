// Nova Model Testing and Validation Lambda Function
import { Logger } from '@aws-lambda-powertools/logger';
import NovaModelService from './nova-model-service.js';

const logger = new Logger();
const novaService = new NovaModelService();

export const handler = async (event) => {
    logger.info('Nova Model Test Handler started', { event });
    
    try {
        const { 
            testType = 'performance',
            prompts = [],
            complexity = 'medium',
            runAllTests = false
        } = JSON.parse(event.body || '{}');
        
        let results = {};
        
        switch (testType) {
            case 'performance':
                results = await runPerformanceTests(prompts.length > 0 ? prompts : getDefaultTestPrompts());
                break;
            case 'routing':
                results = await testModelRouting();
                break;
            case 'comparison':
                results = await compareModels(prompts.length > 0 ? prompts[0] : getDefaultTestPrompts()[0]);
                break;
            case 'validation':
                results = await validateModelResponses();
                break;
            case 'all':
            default:
                if (runAllTests) {
                    results = await runAllTests();
                } else {
                    results = await runPerformanceTests(getDefaultTestPrompts());
                }
                break;
        }
        
        return {
            statusCode: 200,
            headers: {
                'Content-Type': 'application/json',
                'Access-Control-Allow-Origin': '*'
            },
            body: JSON.stringify({
                testType,
                results,
                timestamp: new Date().toISOString(),
                capabilities: novaService.getModelCapabilities()
            })
        };
        
    } catch (error) {
        logger.error('Nova Model Test Error', { error: error.message, stack: error.stack });
        
        return {
            statusCode: 500,
            headers: {
                'Content-Type': 'application/json',
                'Access-Control-Allow-Origin': '*'
            },
            body: JSON.stringify({ 
                error: error.message,
                type: error.name || 'NovaModelTestError',
                timestamp: new Date().toISOString()
            })
        };
    }
};

async function runPerformanceTests(prompts) {
    logger.info('Running Nova model performance tests', { promptCount: prompts.length });
    
    const results = [];
    
    for (const prompt of prompts) {
        const startTime = Date.now();
        
        try {
            const response = await novaService.routeToOptimalModel(prompt, 'medium');
            const endTime = Date.now();
            
            results.push({
                prompt: prompt.substring(0, 100) + '...',
                modelUsed: response.modelId,
                responseTime: endTime - startTime,
                responseLength: response.text.length,
                usage: response.usage,
                success: true
            });
            
        } catch (error) {
            const endTime = Date.now();
            results.push({
                prompt: prompt.substring(0, 100) + '...',
                responseTime: endTime - startTime,
                error: error.message,
                success: false
            });
        }
    }
    
    const avgResponseTime = results.reduce((sum, r) => sum + r.responseTime, 0) / results.length;
    const successRate = results.filter(r => r.success).length / results.length;
    
    return {
        individual: results,
        summary: {
            totalTests: results.length,
            successRate: successRate,
            averageResponseTime: avgResponseTime,
            fastestResponse: Math.min(...results.map(r => r.responseTime)),
            slowestResponse: Math.max(...results.map(r => r.responseTime))
        }
    };
}

async function testModelRouting() {
    logger.info('Testing Nova model routing logic');
    
    const testCases = [
        { prompt: "Create a simple pong game", expectedModel: "amazon.nova-micro-v1:0" },
        { prompt: "Create an interactive platformer with enemies and power-ups", expectedModel: "amazon.nova-lite-v1:0" },
        { prompt: "Create a complex RPG with inventory system, character progression, AI enemies, and multiplayer networking", expectedModel: "amazon.nova-pro-v1:0" }
    ];
    
    const results = [];
    
    for (const testCase of testCases) {
        try {
            const detectedComplexity = novaService.detectComplexity(testCase.prompt);
            const response = await novaService.routeToOptimalModel(testCase.prompt);
            
            results.push({
                prompt: testCase.prompt.substring(0, 100) + '...',
                expectedModel: testCase.expectedModel,
                actualModel: response.modelId,
                detectedComplexity,
                routingCorrect: response.modelId === testCase.expectedModel,
                responseLength: response.text.length
            });
            
        } catch (error) {
            results.push({
                prompt: testCase.prompt.substring(0, 100) + '...',
                error: error.message,
                routingCorrect: false
            });
        }
    }
    
    const correctRoutings = results.filter(r => r.routingCorrect).length;
    
    return {
        testCases: results,
        summary: {
            totalTests: results.length,
            correctRoutings,
            routingAccuracy: correctRoutings / results.length
        }
    };
}

async function compareModels(prompt) {
    logger.info('Comparing Nova model responses', { prompt: prompt.substring(0, 50) });
    
    const models = ['nova-micro', 'nova-lite', 'nova-pro'];
    const results = {};
    
    for (const model of models) {
        const startTime = Date.now();
        
        try {
            let response;
            switch (model) {
                case 'nova-micro':
                    response = await novaService.invokeNovaMicro(prompt);
                    break;
                case 'nova-lite':
                    response = await novaService.invokeNovaLite(prompt);
                    break;
                case 'nova-pro':
                    response = await novaService.invokeNovaPro(prompt);
                    break;
            }
            
            const endTime = Date.now();
            
            results[model] = {
                responseTime: endTime - startTime,
                responseLength: response.text.length,
                usage: response.usage,
                success: true,
                preview: response.text.substring(0, 200) + '...'
            };
            
        } catch (error) {
            const endTime = Date.now();
            results[model] = {
                responseTime: endTime - startTime,
                error: error.message,
                success: false
            };
        }
    }
    
    return {
        prompt: prompt.substring(0, 100) + '...',
        modelComparison: results,
        summary: {
            fastestModel: Object.keys(results).reduce((a, b) => 
                results[a].responseTime < results[b].responseTime ? a : b
            ),
            longestResponse: Object.keys(results).reduce((a, b) => 
                (results[a].responseLength || 0) > (results[b].responseLength || 0) ? a : b
            )
        }
    };
}

async function validateModelResponses() {
    logger.info('Validating Nova model response quality');
    
    const validationPrompt = "Create a simple snake game with HTML5 canvas";
    const results = {};
    
    try {
        const response = await novaService.routeToOptimalModel(validationPrompt, 'medium');
        
        // Basic validation checks
        const hasHTML = response.text.toLowerCase().includes('<canvas');
        const hasJavaScript = response.text.toLowerCase().includes('javascript') || response.text.includes('function');
        const hasGameLogic = response.text.toLowerCase().includes('snake') || response.text.toLowerCase().includes('game');
        const isComplete = response.text.length > 500;
        
        results.validation = {
            modelUsed: response.modelId,
            responseLength: response.text.length,
            checks: {
                hasHTML,
                hasJavaScript,
                hasGameLogic,
                isComplete
            },
            overallScore: [hasHTML, hasJavaScript, hasGameLogic, isComplete].filter(Boolean).length / 4,
            usage: response.usage
        };
        
    } catch (error) {
        results.validation = {
            error: error.message,
            overallScore: 0
        };
    }
    
    return results;
}

async function runAllTests() {
    logger.info('Running comprehensive Nova model test suite');
    
    const [performance, routing, comparison, validation] = await Promise.all([
        runPerformanceTests(getDefaultTestPrompts()),
        testModelRouting(),
        compareModels("Create an interactive puzzle game with multiple levels"),
        validateModelResponses()
    ]);
    
    return {
        performance,
        routing,
        comparison,
        validation,
        summary: {
            overallHealth: calculateOverallHealth(performance, routing, comparison, validation)
        }
    };
}

function calculateOverallHealth(performance, routing, comparison, validation) {
    const performanceScore = performance.summary.successRate;
    const routingScore = routing.summary.routingAccuracy;
    const comparisonScore = Object.values(comparison.modelComparison).filter(r => r.success).length / 3;
    const validationScore = validation.validation.overallScore || 0;
    
    return (performanceScore + routingScore + comparisonScore + validationScore) / 4;
}

function getDefaultTestPrompts() {
    return [
        "Create a simple pong game",
        "Make a snake game with scoring",
        "Build a platformer with jumping mechanics",
        "Create a puzzle game with drag and drop",
        "Make a space shooter with enemies",
        "Build a memory matching game",
        "Create a breakout/brick breaker game",
        "Make a simple racing game"
    ];
}

// Health check for Nova models
export const healthCheck = async (event) => {
    try {
        const testPrompt = "Create a simple test game";
        const response = await novaService.routeToOptimalModel(testPrompt, 'simple');
        
        return {
            statusCode: 200,
            headers: {
                'Content-Type': 'application/json',
                'Access-Control-Allow-Origin': '*'
            },
            body: JSON.stringify({
                status: 'healthy',
                service: 'nova-model-service',
                modelUsed: response.modelId,
                responseLength: response.text.length,
                timestamp: new Date().toISOString(),
                capabilities: novaService.getModelCapabilities()
            })
        };
    } catch (error) {
        return {
            statusCode: 500,
            headers: {
                'Content-Type': 'application/json',
                'Access-Control-Allow-Origin': '*'
            },
            body: JSON.stringify({
                status: 'unhealthy',
                service: 'nova-model-service',
                error: error.message,
                timestamp: new Date().toISOString()
            })
        };
    }
};