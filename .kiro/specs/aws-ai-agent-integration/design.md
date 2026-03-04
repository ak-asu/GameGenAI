# Design Document

## Overview

This design document provides step-by-step implementation guidance for integrating comprehensive AWS AI services into the existing AI Game Generator application. The integration focuses on practical deployment steps, AWS console configurations, Terraform infrastructure-as-code scripts, and specific code modifications to achieve AWS AI agent qualification.

The design leverages the existing React frontend and serverless backend architecture, enhancing it with Amazon Bedrock AgentCore primitives, Amazon Q integration, SageMaker AI capabilities, and comprehensive AWS SDK implementations.

## Architecture

### Enhanced AWS AI Agent Architecture

```mermaid
graph TB
    subgraph "Existing Application"
        UI[React Frontend]
        API[API Gateway]
        Lambda[Lambda Functions]
        S3[S3 Storage]
    end
    
    subgraph "New AWS AI Integrations"
        AgentCore[Bedrock AgentCore]
        Nova[Nova Models]
        Q[Amazon Q]
        SageMaker[SageMaker AI]
        Transform[AWS Glue]
    end
    
    subgraph "Enhanced Infrastructure"
        RDS[RDS Database]
        DynamoDB[DynamoDB]
        CloudWatch[Enhanced Monitoring]
        EventBridge[Event Processing]
    end
    
    UI --> API
    API --> Lambda
    Lambda --> AgentCore
    Lambda --> Nova
    Lambda --> Q
    Lambda --> SageMaker
    Lambda --> Transform
    Lambda --> RDS
    Lambda --> DynamoDB
    Lambda --> S3
    
    AgentCore --> Nova
    SageMaker --> S3
    Transform --> S3
    CloudWatch --> Lambda
    EventBridge --> Lambda
```

### Integration Flow

```mermaid
sequenceDiagram
    participant User
    participant Frontend
    participant API
    participant AgentCore
    participant Nova
    participant Q
    participant SageMaker
    
    User->>Frontend: Submit game request
    Frontend->>API: POST /generate-game
    API->>AgentCore: Initialize agent workflow
    AgentCore->>Nova: Process with reasoning
    Nova->>AgentCore: Return structured response
    AgentCore->>SageMaker: Quality assessment
    SageMaker->>AgentCore: Quality score
    AgentCore->>Q: Get optimization suggestions
    Q->>AgentCore: Optimization recommendations
    AgentCore->>API: Complete game package
    API->>Frontend: Return enhanced game
    Frontend->>User: Display game with insights
```

## Components and Interfaces

### 1. Amazon Bedrock AgentCore Integration

#### AWS Console Setup Steps

1. **Navigate to Amazon Bedrock Console**
   - Go to AWS Console → Services → Amazon Bedrock
   - Select "Agents" from the left navigation
   - Click "Create Agent"

2. **Create Knowledge Base**
   - Agent name: `ai-game-generator-agent`
   - Description: `AI agent for game generation with reasoning capabilities`
   - Agent resource role: Create new role `AmazonBedrockExecutionRoleForAgents_ai-game-gen`

3. **Configure Agent Instructions**
   ```
   You are an AI game generation agent that creates 2D browser games from natural language prompts. 
   You have access to game templates, code generation capabilities, and quality assessment tools.
   Always use reasoning to explain your decisions and provide transparent game generation logic.
   ```

#### Terraform Configuration

```hcl
# terraform/bedrock-agent.tf
resource "aws_bedrock_agent" "game_generator_agent" {
  agent_name                  = "ai-game-generator-agent"
  agent_resource_role_arn     = aws_iam_role.bedrock_agent_role.arn
  foundation_model           = "amazon.nova-pro-v1:0"
  description                = "AI agent for game generation with reasoning capabilities"
  idle_session_ttl_in_seconds = 1800
  
  instruction = <<EOF
You are an AI game generation agent that creates 2D browser games from natural language prompts. 
You have access to game templates, code generation capabilities, and quality assessment tools.
Always use reasoning to explain your decisions and provide transparent game generation logic.
EOF

  agent_collaboration_role = "SUPERVISOR"
}

resource "aws_bedrock_knowledge_base" "game_templates" {
  name        = "game-templates-kb"
  description = "Knowledge base containing game templates and patterns"
  role_arn    = aws_iam_role.bedrock_kb_role.arn

  knowledge_base_configuration {
    vector_knowledge_base_configuration {
      embedding_model_arn = "arn:aws:bedrock:us-east-1::foundation-model/amazon.titan-embed-text-v1"
    }
    type = "VECTOR"
  }

  storage_configuration {
    opensearch_serverless_configuration {
      collection_arn    = aws_opensearchserverless_collection.kb_collection.arn
      vector_index_name = "game-templates-index"
      field_mapping {
        vector_field   = "vector"
        text_field     = "text"
        metadata_field = "metadata"
      }
    }
    type = "OPENSEARCH_SERVERLESS"
  }
}

resource "aws_iam_role" "bedrock_agent_role" {
  name = "AmazonBedrockExecutionRoleForAgents_ai-game-gen"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Action = "sts:AssumeRole"
        Effect = "Allow"
        Principal = {
          Service = "bedrock.amazonaws.com"
        }
      }
    ]
  })
}

resource "aws_iam_role_policy_attachment" "bedrock_agent_policy" {
  role       = aws_iam_role.bedrock_agent_role.name
  policy_arn = "arn:aws:iam::aws:policy/AmazonBedrockFullAccess"
}
```

#### Lambda Integration Code

```javascript
// lambda/enhanced-agent-orchestrator-consolidated.js (Bedrock Agent integration)
import { BedrockAgentClient, InvokeAgentCommand } from "@aws-sdk/client-bedrock-agent";

const bedrockAgent = new BedrockAgentClient({ region: process.env.AWS_REGION });

export const handler = async (event) => {
    try {
        const { prompt, sessionId } = JSON.parse(event.body);
        
        const command = new InvokeAgentCommand({
            agentId: process.env.BEDROCK_AGENT_ID,
            agentAliasId: process.env.BEDROCK_AGENT_ALIAS_ID,
            sessionId: sessionId,
            inputText: prompt,
            enableTrace: true
        });

        const response = await bedrockAgent.send(command);
        
        // Process streaming response
        const chunks = [];
        for await (const chunk of response.completion) {
            if (chunk.chunk) {
                chunks.push(chunk.chunk.bytes);
            }
        }
        
        const result = Buffer.concat(chunks).toString('utf-8');
        
        return {
            statusCode: 200,
            headers: {
                'Content-Type': 'application/json',
                'Access-Control-Allow-Origin': '*'
            },
            body: JSON.stringify({
                response: result,
                sessionId: sessionId,
                trace: response.trace
            })
        };
    } catch (error) {
        console.error('Bedrock Agent Error:', error);
        return {
            statusCode: 500,
            body: JSON.stringify({ error: error.message })
        };
    }
};
```

### 2. Amazon Nova Models Integration

#### AWS Console Setup

1. **Enable Nova Models**
   - Go to Bedrock Console → Model access
   - Request access to:
     - `amazon.nova-pro-v1:0` (for complex reasoning)
     - `amazon.nova-lite-v1:0` (for lightweight tasks)
     - `amazon.nova-micro-v1:0` (for simple operations)

2. **Configure Provisioned Throughput** (Optional for production)
   - Go to Provisioned Throughput → Create
   - Model: `amazon.nova-pro-v1:0`
   - Throughput units: 2 (adjust based on usage)

#### Code Integration

```javascript
// src/services/NovaModelService.js
import { BedrockRuntimeClient, InvokeModelCommand } from "@aws-sdk/client-bedrock-runtime";

class NovaModelService {
    constructor() {
        this.client = new BedrockRuntimeClient({ region: process.env.AWS_REGION });
    }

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

        const response = await this.client.send(command);
        const result = JSON.parse(new TextDecoder().decode(response.body));
        return result.content[0].text;
    }

    async invokeNovaLite(prompt) {
        const payload = {
            messages: [
                {
                    role: "user",
                    content: prompt
                }
            ],
            max_tokens: 2000,
            temperature: 0.5
        };

        const command = new InvokeModelCommand({
            modelId: "amazon.nova-lite-v1:0",
            contentType: "application/json",
            accept: "application/json", 
            body: JSON.stringify(payload)
        });

        const response = await this.client.send(command);
        const result = JSON.parse(new TextDecoder().decode(response.body));
        return result.content[0].text;
    }

    // Intelligent model routing based on task complexity
    async routeToOptimalModel(prompt, complexity = 'medium') {
        const complexityMap = {
            'simple': 'nova-micro',
            'medium': 'nova-lite', 
            'complex': 'nova-pro'
        };

        const selectedModel = complexityMap[complexity] || 'nova-lite';
        
        switch(selectedModel) {
            case 'nova-pro':
                return this.invokeNovaPro(prompt);
            case 'nova-lite':
                return this.invokeNovaLite(prompt);
            default:
                return this.invokeNovaLite(prompt);
        }
    }
}

export default NovaModelService;
```

### 3. Amazon Q Integration

#### AWS Console Setup

1. **Set up Amazon Q Business**
   - Go to Amazon Q Console
   - Create Application: `ai-game-generator-assistant`
   - Choose subscription: Q Business Pro (for advanced features)

2. **Configure Data Sources**
   - Add S3 data source pointing to game documentation
   - Add web crawler for game development resources
   - Configure sync schedule: Daily

#### React Component Integration

```jsx
// src/components/AmazonQAssistant.jsx
import React, { useState } from 'react';

const AmazonQAssistant = ({ gameContext, onSuggestion }) => {
    const [qResponse, setQResponse] = useState('');
    const [loading, setLoading] = useState(false);

    const askAmazonQ = async (question) => {
        setLoading(true);
        try {
            const response = await fetch('/api/amazon-q/query', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    question,
                    context: gameContext
                })
            });
            
            const data = await response.json();
            setQResponse(data.answer);
            
            if (data.suggestions) {
                onSuggestion(data.suggestions);
            }
        } catch (error) {
            console.error('Amazon Q Error:', error);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="amazon-q-assistant">
            <div className="q-header">
                <h3>🤖 Amazon Q Assistant</h3>
            </div>
            
            <div className="quick-actions">
                <button onClick={() => askAmazonQ("How can I improve this game's performance?")}>
                    Optimize Performance
                </button>
                <button onClick={() => askAmazonQ("What game mechanics would make this more engaging?")}>
                    Enhance Gameplay
                </button>
                <button onClick={() => askAmazonQ("Are there any bugs or issues in this game?")}>
                    Debug Issues
                </button>
            </div>
            
            {loading && <div className="loading">Amazon Q is thinking...</div>}
            
            {qResponse && (
                <div className="q-response">
                    <h4>💡 Amazon Q Suggestion:</h4>
                    <p>{qResponse}</p>
                </div>
            )}
        </div>
    );
};

export default AmazonQAssistant;
```

#### Lambda Function for Amazon Q

```javascript
// lambda/enhanced-agent-orchestrator-consolidated.js (Amazon Q integration)
import { QBusinessClient, ChatSyncCommand } from "@aws-sdk/client-qbusiness";

const qClient = new QBusinessClient({ region: process.env.AWS_REGION });

export const handler = async (event) => {
    try {
        const { question, context } = JSON.parse(event.body);
        
        const enhancedPrompt = `
        Context: I'm working on a 2D browser game with the following details:
        ${JSON.stringify(context, null, 2)}
        
        Question: ${question}
        
        Please provide specific, actionable advice for improving this game.
        `;

        const command = new ChatSyncCommand({
            applicationId: process.env.AMAZON_Q_APPLICATION_ID,
            userMessage: enhancedPrompt,
            conversationId: context.sessionId,
            parentMessageId: context.parentMessageId
        });

        const response = await qClient.send(command);
        
        return {
            statusCode: 200,
            headers: {
                'Content-Type': 'application/json',
                'Access-Control-Allow-Origin': '*'
            },
            body: JSON.stringify({
                answer: response.systemMessage,
                conversationId: response.conversationId,
                suggestions: extractSuggestions(response.systemMessage)
            })
        };
    } catch (error) {
        console.error('Amazon Q Error:', error);
        return {
            statusCode: 500,
            body: JSON.stringify({ error: error.message })
        };
    }
};

function extractSuggestions(message) {
    // Extract actionable suggestions from Q's response
    const suggestions = [];
    const lines = message.split('\n');
    
    lines.forEach(line => {
        if (line.includes('suggest') || line.includes('recommend') || line.includes('improve')) {
            suggestions.push(line.trim());
        }
    });
    
    return suggestions.slice(0, 3); // Return top 3 suggestions
}
```

### 4. Amazon SageMaker AI Integration

#### AWS Console Setup

1. **Create SageMaker Domain**
   - Go to SageMaker Console → Domains
   - Create domain: `ai-game-generator-domain`
   - Execution role: Create new role with S3 and Bedrock access

2. **Deploy Pre-built Models**
   - Go to SageMaker → Inference → Models
   - Create model for game quality assessment
   - Create endpoint configuration
   - Deploy endpoint

#### Terraform for SageMaker

```hcl
# terraform/sagemaker.tf
resource "aws_sagemaker_model" "game_quality_model" {
  name               = "game-quality-assessment-model"
  execution_role_arn = aws_iam_role.sagemaker_role.arn

  primary_container {
    image = "763104351884.dkr.ecr.us-east-1.amazonaws.com/huggingface-pytorch-inference:1.13.1-transformers4.26.0-cpu-py39-ubuntu20.04"
    
    environment = {
      SAGEMAKER_PROGRAM = "inference.py"
      SAGEMAKER_SUBMIT_DIRECTORY = "/opt/ml/code"
    }
  }
}

resource "aws_sagemaker_endpoint_configuration" "game_quality_config" {
  name = "game-quality-endpoint-config"

  production_variants {
    variant_name           = "primary"
    model_name            = aws_sagemaker_model.game_quality_model.name
    initial_instance_count = 1
    instance_type         = "ml.t2.medium"
  }
}

resource "aws_sagemaker_endpoint" "game_quality_endpoint" {
  name                 = "game-quality-endpoint"
  endpoint_config_name = aws_sagemaker_endpoint_configuration.game_quality_config.name
}
```

#### SageMaker Integration Code

```javascript
// src/services/SageMakerService.js
import { SageMakerRuntimeClient, InvokeEndpointCommand } from "@aws-sdk/client-sagemaker-runtime";

class SageMakerService {
    constructor() {
        this.client = new SageMakerRuntimeClient({ region: process.env.AWS_REGION });
    }

    async assessGameQuality(gameCode, gameMetrics) {
        const payload = {
            code: gameCode,
            metrics: gameMetrics,
            timestamp: new Date().toISOString()
        };

        const command = new InvokeEndpointCommand({
            EndpointName: process.env.SAGEMAKER_GAME_QUALITY_ENDPOINT,
            ContentType: "application/json",
            Accept: "application/json",
            Body: JSON.stringify(payload)
        });

        try {
            const response = await this.client.send(command);
            const result = JSON.parse(new TextDecoder().decode(response.Body));
            
            return {
                qualityScore: result.quality_score,
                recommendations: result.recommendations,
                performanceMetrics: result.performance_metrics,
                bugPredictions: result.bug_predictions
            };
        } catch (error) {
            console.error('SageMaker Quality Assessment Error:', error);
            throw error;
        }
    }

    async predictUserEngagement(gameFeatures, userHistory) {
        const payload = {
            features: gameFeatures,
            user_history: userHistory
        };

        const command = new InvokeEndpointCommand({
            EndpointName: process.env.SAGEMAKER_ENGAGEMENT_ENDPOINT,
            ContentType: "application/json",
            Accept: "application/json",
            Body: JSON.stringify(payload)
        });

        const response = await this.client.send(command);
        const result = JSON.parse(new TextDecoder().decode(response.Body));
        
        return {
            engagementScore: result.engagement_score,
            retentionProbability: result.retention_probability,
            suggestedImprovements: result.improvements
        };
    }
}

export default SageMakerService;
```

### 5. AWS Transform (Glue) Integration

#### AWS Console Setup

1. **Create Glue Database**
   - Go to AWS Glue Console → Databases
   - Create database: `ai_game_generator_db`

2. **Create Glue Job**
   - Go to Jobs → Create job
   - Job name: `game-data-processor`
   - IAM role: Create role with S3 and Glue permissions
   - Script location: S3 bucket for Glue scripts

#### Glue Job Script

```python
# glue-scripts/game-data-processor.py
import sys
from awsglue.transforms import *
from awsglue.utils import getResolvedOptions
from pyspark.context import SparkContext
from awsglue.context import GlueContext
from awsglue.job import Job
from pyspark.sql.functions import *
from pyspark.sql.types import *

args = getResolvedOptions(sys.argv, ['JOB_NAME', 'S3_INPUT_PATH', 'S3_OUTPUT_PATH'])

sc = SparkContext()
glueContext = GlueContext(sc)
spark = glueContext.spark_session
job = Job(glueContext)
job.init(args['JOB_NAME'], args)

# Read game data from S3
game_data = spark.read.json(args['S3_INPUT_PATH'])

# Transform game data for ML training
processed_data = game_data.select(
    col("gameId"),
    col("prompt"),
    col("generatedCode"),
    col("qualityScore"),
    col("playTime"),
    col("errorCount"),
    col("userRating"),
    from_json(col("gameMetrics"), 
        StructType([
            StructField("fps", DoubleType()),
            StructField("memoryUsage", DoubleType()),
            StructField("loadTime", DoubleType())
        ])
    ).alias("metrics")
).withColumn("processedAt", current_timestamp())

# Feature engineering for ML models
ml_features = processed_data.select(
    col("gameId"),
    col("qualityScore"),
    col("metrics.fps").alias("fps"),
    col("metrics.memoryUsage").alias("memory"),
    col("metrics.loadTime").alias("loadTime"),
    col("playTime"),
    col("errorCount"),
    col("userRating"),
    when(col("qualityScore") > 0.8, "high")
    .when(col("qualityScore") > 0.6, "medium")
    .otherwise("low").alias("qualityCategory")
)

# Write processed data back to S3
ml_features.write.mode("overwrite").parquet(args['S3_OUTPUT_PATH'])

job.commit()
```

### 6. Enhanced Lambda Functions

#### Updated Package.json Dependencies

```json
{
  "dependencies": {
    "@aws-sdk/client-bedrock-agent": "^3.899.0",
    "@aws-sdk/client-bedrock-runtime": "^3.899.0",
    "@aws-sdk/client-qbusiness": "^3.899.0",
    "@aws-sdk/client-sagemaker-runtime": "^3.899.0",
    "@aws-sdk/client-glue": "^3.899.0",
    "@aws-sdk/client-rds": "^3.899.0",
    "@aws-sdk/client-dynamodb": "^3.899.0",
    "aws-lambda-powertools": "^1.12.1"
  }
}
```

#### Enhanced Agent Orchestrator

```javascript
// lambda/enhanced-agent-orchestrator-consolidated.js
import { Logger } from '@aws-lambda-powertools/logger';
import NovaModelService from './services/NovaModelService.js';
import SageMakerService from './services/SageMakerService.js';
import { BedrockAgentClient, InvokeAgentCommand } from "@aws-sdk/client-bedrock-agent";

const logger = new Logger();
const novaService = new NovaModelService();
const sagemakerService = new SageMakerService();
const bedrockAgent = new BedrockAgentClient({ region: process.env.AWS_REGION });

export const handler = async (event) => {
    logger.info('Enhanced Agent Orchestrator started', { event });
    
    try {
        const { prompt, sessionId, complexity = 'medium' } = JSON.parse(event.body);
        
        // Step 1: Use Bedrock Agent for initial processing
        const agentResponse = await invokeBedrockAgent(prompt, sessionId);
        
        // Step 2: Route to appropriate Nova model based on complexity
        const enhancedResponse = await novaService.routeToOptimalModel(
            agentResponse.response, 
            complexity
        );
        
        // Step 3: Generate game code
        const gameCode = await generateGameCode(enhancedResponse);
        
        // Step 4: Assess quality with SageMaker
        const qualityAssessment = await sagemakerService.assessGameQuality(
            gameCode, 
            { complexity, sessionId }
        );
        
        // Step 5: Apply improvements if needed
        const finalGame = await applyQualityImprovements(gameCode, qualityAssessment);
        
        return {
            statusCode: 200,
            headers: {
                'Content-Type': 'application/json',
                'Access-Control-Allow-Origin': '*'
            },
            body: JSON.stringify({
                game: finalGame,
                qualityScore: qualityAssessment.qualityScore,
                recommendations: qualityAssessment.recommendations,
                sessionId: sessionId,
                reasoning: agentResponse.trace
            })
        };
        
    } catch (error) {
        logger.error('Agent orchestration failed', { error });
        return {
            statusCode: 500,
            body: JSON.stringify({ error: error.message })
        };
    }
};

async function invokeBedrockAgent(prompt, sessionId) {
    const command = new InvokeAgentCommand({
        agentId: process.env.BEDROCK_AGENT_ID,
        agentAliasId: process.env.BEDROCK_AGENT_ALIAS_ID,
        sessionId: sessionId,
        inputText: prompt,
        enableTrace: true
    });

    const response = await bedrockAgent.send(command);
    
    const chunks = [];
    for await (const chunk of response.completion) {
        if (chunk.chunk) {
            chunks.push(chunk.chunk.bytes);
        }
    }
    
    return {
        response: Buffer.concat(chunks).toString('utf-8'),
        trace: response.trace
    };
}

async function generateGameCode(gameSpec) {
    const codePrompt = `
    Generate a complete HTML5/JavaScript 2D game based on this specification:
    ${gameSpec}
    
    Requirements:
    - Use HTML5 Canvas
    - Keyboard controls only
    - 60fps performance
    - Error-free code
    - Simple 2D graphics
    `;
    
    return await novaService.invokeNovaPro(codePrompt, 
        "You are an expert game developer. Generate clean, efficient, bug-free game code."
    );
}

async function applyQualityImprovements(gameCode, qualityAssessment) {
    if (qualityAssessment.qualityScore < 0.7) {
        const improvementPrompt = `
        Improve this game code based on these recommendations:
        ${qualityAssessment.recommendations.join('\n')}
        
        Original code:
        ${gameCode}
        `;
        
        return await novaService.invokeNovaPro(improvementPrompt,
            "You are a game optimization expert. Improve the code while maintaining functionality."
        );
    }
    
    return gameCode;
}
```

## Data Models

### Enhanced Data Structures

```typescript
// types/aws-integration.ts
interface AWSAgentResponse {
    game: GeneratedGame;
    qualityScore: number;
    recommendations: string[];
    sessionId: string;
    reasoning: BedrockTrace[];
    amazonQSuggestions?: string[];
    sagemakerInsights?: SageMakerInsights;
}

interface BedrockTrace {
    traceId: string;
    timestamp: string;
    step: string;
    input: any;
    output: any;
    reasoning: string;
}

interface SageMakerInsights {
    qualityScore: number;
    performanceMetrics: {
        predictedFPS: number;
        memoryUsage: number;
        loadTime: number;
    };
    bugPredictions: BugPrediction[];
    engagementScore: number;
}

interface BugPrediction {
    type: 'syntax' | 'runtime' | 'logic' | 'performance';
    confidence: number;
    location: string;
    suggestion: string;
}

interface AmazonQContext {
    gameCode: string;
    gameMetrics: GameMetrics;
    userHistory: UserInteraction[];
    sessionId: string;
}
```

## Error Handling

### Enhanced Error Recovery

```javascript
// src/services/ErrorRecoveryService.js
class ErrorRecoveryService {
    constructor() {
        this.retryAttempts = 3;
        this.backoffMultiplier = 2;
    }

    async executeWithRetry(operation, context) {
        let lastError;
        
        for (let attempt = 1; attempt <= this.retryAttempts; attempt++) {
            try {
                return await operation();
            } catch (error) {
                lastError = error;
                
                if (this.isRetryableError(error) && attempt < this.retryAttempts) {
                    const delay = Math.pow(this.backoffMultiplier, attempt) * 1000;
                    await this.sleep(delay);
                    continue;
                }
                
                // Try fallback strategies
                return await this.applyFallbackStrategy(error, context);
            }
        }
        
        throw lastError;
    }

    isRetryableError(error) {
        const retryableErrors = [
            'ThrottlingException',
            'ServiceUnavailableException',
            'InternalServerError'
        ];
        
        return retryableErrors.some(errorType => 
            error.name === errorType || error.message.includes(errorType)
        );
    }

    async applyFallbackStrategy(error, context) {
        switch (error.name) {
            case 'BedrockAgentException':
                return await this.fallbackToDirectNova(context);
            case 'SageMakerException':
                return await this.fallbackToBasicQuality(context);
            case 'AmazonQException':
                return await this.fallbackToStaticSuggestions(context);
            default:
                throw error;
        }
    }

    async fallbackToDirectNova(context) {
        const novaService = new NovaModelService();
        return await novaService.invokeNovaLite(context.prompt);
    }

    async fallbackToBasicQuality(context) {
        // Basic quality assessment without SageMaker
        return {
            qualityScore: 0.7,
            recommendations: ["Consider adding more interactive elements"],
            performanceMetrics: { fps: 60, memory: 50, loadTime: 2 }
        };
    }

    sleep(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }
}

export default ErrorRecoveryService;
```

## Testing Strategy

### AWS Integration Testing

```javascript
// tests/aws-integration.test.js
import { describe, it, expect, beforeAll } from 'vitest';
import NovaModelService from '../src/services/NovaModelService.js';
import SageMakerService from '../src/services/SageMakerService.js';

describe('AWS AI Integration Tests', () => {
    let novaService;
    let sagemakerService;

    beforeAll(() => {
        novaService = new NovaModelService();
        sagemakerService = new SageMakerService();
    });

    it('should route to appropriate Nova model based on complexity', async () => {
        const simplePrompt = "Create a basic pong game";
        const complexPrompt = "Create a multi-level RPG with inventory system";

        const simpleResponse = await novaService.routeToOptimalModel(simplePrompt, 'simple');
        const complexResponse = await novaService.routeToOptimalModel(complexPrompt, 'complex');

        expect(simpleResponse).toBeDefined();
        expect(complexResponse).toBeDefined();
        expect(complexResponse.length).toBeGreaterThan(simpleResponse.length);
    });

    it('should assess game quality using SageMaker', async () => {
        const mockGameCode = `
            const canvas = document.createElement('canvas');
            const ctx = canvas.getContext('2d');
            // Simple game code
        `;

        const assessment = await sagemakerService.assessGameQuality(
            mockGameCode, 
            { complexity: 'medium', sessionId: 'test-123' }
        );

        expect(assessment.qualityScore).toBeGreaterThan(0);
        expect(assessment.recommendations).toBeInstanceOf(Array);
    });
});
```

## Deployment Instructions

### Complete Terraform Deployment

```bash
# Deploy all AWS resources
cd terraform
terraform init
terraform plan -var="environment=production"
terraform apply -auto-approve

# Deploy Lambda functions
cd ../lambda
npm install
zip -r functions.zip .
aws lambda update-function-code --function-name enhanced-agent-orchestrator --zip-file fileb://functions.zip

# Update frontend environment variables
cd ../ai-game-generator
echo "VITE_BEDROCK_AGENT_ID=$(terraform output -raw bedrock_agent_id)" >> .env
echo "VITE_SAGEMAKER_ENDPOINT=$(terraform output -raw sagemaker_endpoint)" >> .env
```

### Environment Variables

```bash
# .env file for Lambda functions
AWS_REGION=us-east-1
BEDROCK_AGENT_ID=your-agent-id
BEDROCK_AGENT_ALIAS_ID=your-alias-id
AMAZON_Q_APPLICATION_ID=your-q-app-id
SAGEMAKER_GAME_QUALITY_ENDPOINT=game-quality-endpoint
SAGEMAKER_ENGAGEMENT_ENDPOINT=engagement-endpoint
```

This design provides comprehensive, step-by-step implementation guidance for integrating all the AWS AI services with your existing application, complete with console instructions, Terraform scripts, and production-ready code examples.