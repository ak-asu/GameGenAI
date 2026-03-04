import { APIGatewayProxyEvent, APIGatewayProxyResult, Context } from 'aws-lambda';
import { TestDebugAgent } from '../../agents/TestDebugAgent';
import { IterativeDebugger, CodeGenerationAgent } from '../../agents/IterativeDebugger';
import { GameCode, TestResult } from '../../agents/types';
import { S3Client, GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { BedrockRuntimeClient, InvokeModelCommand } from '@aws-sdk/client-bedrock-runtime';

const s3Client = new S3Client({ region: process.env.AWS_REGION });
const bedrockClient = new BedrockRuntimeClient({ region: process.env.BEDROCK_REGION || 'us-east-1' });

interface TestRequest {
  gameId: string;
  gameCode: GameCode;
  sessionId: string;
  iterativeDebugging?: boolean;
  maxIterations?: number;
}

interface TestResponse {
  gameId: string;
  testResult: TestResult;
  debugSession?: {
    sessionId: string;
    status: string;
    iterations: number;
    finalScore: number;
  };
  status: 'completed' | 'failed' | 'in_progress';
  message?: string;
}

// Mock Code Generation Agent for integration
class MockCodeGenerationAgent implements CodeGenerationAgent {
  private bedrockClient: BedrockRuntimeClient;

  constructor(bedrockClient: BedrockRuntimeClient) {
    this.bedrockClient = bedrockClient;
  }

  async fixBugs(code: GameCode, errors: TestResult[]): Promise<GameCode> {
    const errorMessages = errors.flatMap(result => 
      result.errors.map(error => `${error.type}: ${error.message}`)
    ).join('\n');

    const prompt = `
Fix the following game code errors:

Errors:
${errorMessages}

Current HTML:
${code.html}

Current CSS:
${code.css}

Current JavaScript:
${code.javascript}

Please provide the fixed code in JSON format:
{
  "html": "fixed HTML code",
  "css": "fixed CSS code", 
  "javascript": "fixed JavaScript code"
}`;

    const input = {
      modelId: 'amazon.nova-pro-v1:0',
      contentType: 'application/json',
      accept: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            role: 'user',
            content: prompt
          }
        ],
        max_tokens: 4000,
        temperature: 0.3,
      }),
    };

    try {
      const command = new InvokeModelCommand(input);
      const response = await this.bedrockClient.send(command);
      const responseBody = JSON.parse(new TextDecoder().decode(response.body));
      
      const content = responseBody.content?.[0]?.text || responseBody.completion || '';
      const fixedCode = JSON.parse(content);

      return {
        html: fixedCode.html || code.html,
        css: fixedCode.css || code.css,
        javascript: fixedCode.javascript || code.javascript,
        assets: code.assets,
        metadata: {
          ...code.metadata,
          version: (parseInt(code.metadata?.version || '1') + 1).toString(),
          generatedAt: new Date()
        }
      };
    } catch (error) {
      console.error('Code generation failed:', error);
      // Return original code if fixing fails
      return code;
    }
  }
}

export const handler = async (
  event: APIGatewayProxyEvent,
  context: Context
): Promise<APIGatewayProxyResult> => {
  console.log('Test Debug Agent Event:', JSON.stringify(event, null, 2));

  const headers = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type,X-Amz-Date,Authorization,X-Api-Key',
    'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
  };

  try {
    const { httpMethod, pathParameters, body } = event;
    const path = event.resource;

    // Handle CORS preflight
    if (httpMethod === 'OPTIONS') {
      return {
        statusCode: 200,
        headers,
        body: '',
      };
    }

    // Route handling
    if (path === '/test' && httpMethod === 'POST') {
      return await handleTestRequest(body, headers);
    } else if (path === '/test/{gameId}' && httpMethod === 'GET') {
      return await handleGetTestResult(pathParameters?.gameId, headers);
    } else if (path === '/debug/{sessionId}' && httpMethod === 'GET') {
      return await handleGetDebugSession(pathParameters?.sessionId, headers);
    } else if (path === '/debug/{sessionId}/report' && httpMethod === 'GET') {
      return await handleGetDebugReport(pathParameters?.sessionId, headers);
    }

    return {
      statusCode: 404,
      headers,
      body: JSON.stringify({ error: 'Not found' }),
    };
  } catch (error) {
    console.error('Test Debug Agent Error:', error);
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ error: 'Internal server error' }),
    };
  }
};

async function handleTestRequest(
  body: string | null,
  headers: Record<string, string>
): Promise<APIGatewayProxyResult> {
  if (!body) {
    return {
      statusCode: 400,
      headers,
      body: JSON.stringify({ error: 'Request body is required' }),
    };
  }

  const request: TestRequest = JSON.parse(body);
  
  if (!request.gameId || !request.gameCode || !request.sessionId) {
    return {
      statusCode: 400,
      headers,
      body: JSON.stringify({ error: 'gameId, gameCode, and sessionId are required' }),
    };
  }

  const testAgent = new TestDebugAgent(process.env.BEDROCK_REGION);
  
  try {
    await testAgent.initialize();

    let response: TestResponse;

    if (request.iterativeDebugging) {
      // Use iterative debugging
      const codeGenAgent = new MockCodeGenerationAgent(bedrockClient);
      const iterativeDebugger = new IterativeDebugger(testAgent, request.maxIterations || 5);
      
      const debugSession = await iterativeDebugger.startDebugSession(
        `${request.sessionId}-debug`,
        request.gameCode,
        codeGenAgent
      );

      // Store debug session results
      await storeDebugSession(request.gameId, debugSession);

      response = {
        gameId: request.gameId,
        testResult: debugSession.finalResult || {
          passed: false,
          errors: [],
          performance: { frameRate: 0, memoryUsage: 0, loadTime: 0, renderTime: 0, inputLatency: 0 },
          controlsValidation: [],
          playabilityScore: 0,
          testDuration: 0,
          timestamp: new Date()
        },
        debugSession: {
          sessionId: debugSession.sessionId,
          status: debugSession.status,
          iterations: debugSession.iterations.length,
          finalScore: debugSession.finalResult?.playabilityScore || 0
        },
        status: debugSession.status === 'completed' ? 'completed' : 'failed'
      };
    } else {
      // Simple testing without iterative debugging
      const testResult = await testAgent.runTests(request.gameCode);
      
      // Store test results
      await storeTestResult(request.gameId, testResult);

      response = {
        gameId: request.gameId,
        testResult,
        status: 'completed'
      };
    }

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify(response),
    };

  } catch (error) {
    console.error('Test execution error:', error);
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ 
        error: 'Test execution failed',
        details: error instanceof Error ? error.message : 'Unknown error'
      }),
    };
  } finally {
    await testAgent.cleanup();
  }
}

async function handleGetTestResult(
  gameId: string | undefined,
  headers: Record<string, string>
): Promise<APIGatewayProxyResult> {
  if (!gameId) {
    return {
      statusCode: 400,
      headers,
      body: JSON.stringify({ error: 'gameId is required' }),
    };
  }

  try {
    const testResult = await getTestResult(gameId);
    return {
      statusCode: 200,
      headers,
      body: JSON.stringify(testResult),
    };
  } catch (error) {
    console.error('Get test result error:', error);
    return {
      statusCode: 404,
      headers,
      body: JSON.stringify({ error: 'Test result not found' }),
    };
  }
}

async function handleGetDebugSession(
  sessionId: string | undefined,
  headers: Record<string, string>
): Promise<APIGatewayProxyResult> {
  if (!sessionId) {
    return {
      statusCode: 400,
      headers,
      body: JSON.stringify({ error: 'sessionId is required' }),
    };
  }

  try {
    const debugSession = await getDebugSession(sessionId);
    return {
      statusCode: 200,
      headers,
      body: JSON.stringify(debugSession),
    };
  } catch (error) {
    console.error('Get debug session error:', error);
    return {
      statusCode: 404,
      headers,
      body: JSON.stringify({ error: 'Debug session not found' }),
    };
  }
}

async function handleGetDebugReport(
  sessionId: string | undefined,
  headers: Record<string, string>
): Promise<APIGatewayProxyResult> {
  if (!sessionId) {
    return {
      statusCode: 400,
      headers,
      body: JSON.stringify({ error: 'sessionId is required' }),
    };
  }

  try {
    const debugReport = await getDebugReport(sessionId);
    return {
      statusCode: 200,
      headers,
      body: JSON.stringify(debugReport),
    };
  } catch (error) {
    console.error('Get debug report error:', error);
    return {
      statusCode: 404,
      headers,
      body: JSON.stringify({ error: 'Debug report not found' }),
    };
  }
}

async function storeTestResult(gameId: string, testResult: TestResult): Promise<void> {
  const bucketName = process.env.GAME_STORAGE_BUCKET;
  if (!bucketName) {
    throw new Error('GAME_STORAGE_BUCKET environment variable not set');
  }

  const command = new PutObjectCommand({
    Bucket: bucketName,
    Key: `games/${gameId}/test-result.json`,
    Body: JSON.stringify(testResult),
    ContentType: 'application/json',
  });

  await s3Client.send(command);
}

async function storeDebugSession(gameId: string, debugSession: any): Promise<void> {
  const bucketName = process.env.GAME_STORAGE_BUCKET;
  if (!bucketName) {
    throw new Error('GAME_STORAGE_BUCKET environment variable not set');
  }

  const command = new PutObjectCommand({
    Bucket: bucketName,
    Key: `games/${gameId}/debug-session.json`,
    Body: JSON.stringify(debugSession),
    ContentType: 'application/json',
  });

  await s3Client.send(command);
}

async function getTestResult(gameId: string): Promise<TestResult> {
  const bucketName = process.env.GAME_STORAGE_BUCKET;
  if (!bucketName) {
    throw new Error('GAME_STORAGE_BUCKET environment variable not set');
  }

  const command = new GetObjectCommand({
    Bucket: bucketName,
    Key: `games/${gameId}/test-result.json`,
  });

  const response = await s3Client.send(command);
  const body = await response.Body?.transformToString();
  
  if (!body) {
    throw new Error('Test result not found');
  }

  return JSON.parse(body);
}

async function getDebugSession(sessionId: string): Promise<any> {
  const bucketName = process.env.GAME_STORAGE_BUCKET;
  if (!bucketName) {
    throw new Error('GAME_STORAGE_BUCKET environment variable not set');
  }

  // Extract gameId from sessionId (assuming format: gameId-debug)
  const gameId = sessionId.replace('-debug', '');

  const command = new GetObjectCommand({
    Bucket: bucketName,
    Key: `games/${gameId}/debug-session.json`,
  });

  const response = await s3Client.send(command);
  const body = await response.Body?.transformToString();
  
  if (!body) {
    throw new Error('Debug session not found');
  }

  return JSON.parse(body);
}

async function getDebugReport(sessionId: string): Promise<any> {
  const debugSession = await getDebugSession(sessionId);
  
  // Generate report from debug session data
  const report = {
    sessionId: debugSession.sessionId,
    status: debugSession.status,
    totalIterations: debugSession.iterations.length,
    maxIterations: debugSession.maxIterations,
    startTime: debugSession.iterations[0]?.timestamp,
    endTime: debugSession.iterations[debugSession.iterations.length - 1]?.timestamp,
    initialScore: debugSession.iterations[0]?.testResult.playabilityScore || 0,
    finalScore: debugSession.finalResult?.playabilityScore || 0,
    totalErrors: {
      initial: debugSession.iterations[0]?.testResult.errors.length || 0,
      final: debugSession.finalResult?.errors.length || 0
    },
    criticalErrors: {
      initial: debugSession.iterations[0]?.testResult.errors.filter((e: any) => e.severity === 'critical').length || 0,
      final: debugSession.finalResult?.errors.filter((e: any) => e.severity === 'critical').length || 0
    },
    iterations: debugSession.iterations.map((iter: any) => ({
      iteration: iter.iteration,
      score: iter.testResult.playabilityScore,
      errorCount: iter.testResult.errors.length,
      criticalErrorCount: iter.testResult.errors.filter((e: any) => e.severity === 'critical').length,
      patchesApplied: iter.patches.length,
      timestamp: iter.timestamp
    }))
  };

  return report;
}