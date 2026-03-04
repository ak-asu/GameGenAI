import { APIGatewayProxyEvent, APIGatewayProxyResult, Context } from 'aws-lambda';
import { AgentOrchestrator } from '../../agents/orchestrator/AgentOrchestrator';
import { TestDebugAgent } from '../../agents/TestDebugAgent';
import { RuntimeMonitorAgent } from '../../agents/RuntimeMonitorAgent';

interface GameGenerationRequest {
  prompt: string;
  sessionId: string;
  userId?: string;
}

interface GameGenerationResponse {
  gameId: string;
  status: 'processing' | 'completed' | 'error';
  message?: string;
  gameCode?: {
    html: string;
    css: string;
    javascript: string;
  };
}

// Initialize orchestrator and dependencies
let orchestrator: AgentOrchestrator;

async function initializeOrchestrator(): Promise<void> {
  if (orchestrator) return;

  const region = process.env.AWS_REGION || 'us-east-1';

  // Initialize orchestrator
  orchestrator = new AgentOrchestrator(region);

  // Register agents
  const testAgent = new TestDebugAgent();
  const monitorAgent = new RuntimeMonitorAgent();

  await orchestrator.registerAgent(testAgent);
  await orchestrator.registerAgent(monitorAgent);
}

export const handler = async (
  event: APIGatewayProxyEvent,
  context: Context
): Promise<APIGatewayProxyResult> => {
  console.log('Event:', JSON.stringify(event, null, 2));

  const headers = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type,X-Amz-Date,Authorization,X-Api-Key',
    'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
  };

  try {
    // Initialize orchestrator on first invocation
    await initializeOrchestrator();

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
    if (path === '/games' && httpMethod === 'POST') {
      return await handleGameGeneration(body, headers);
    } else if (path === '/games' && httpMethod === 'GET') {
      return await handleGetGames(event.queryStringParameters, headers);
    } else if (path === '/games/{gameId}' && httpMethod === 'GET') {
      return await handleGetGame(pathParameters?.gameId, headers);
    } else if (path === '/games/{gameId}' && httpMethod === 'PUT') {
      return await handleUpdateGame(pathParameters?.gameId, body, headers);
    } else if (path === '/sessions/{sessionId}' && httpMethod === 'GET') {
      return await handleGetSession(pathParameters?.sessionId, headers);
    }

    return {
      statusCode: 404,
      headers,
      body: JSON.stringify({ error: 'Not found' }),
    };
  } catch (error) {
    console.error('Error:', error);
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ error: 'Internal server error' }),
    };
  }
};

async function handleGameGeneration(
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

  const request: GameGenerationRequest & { connectionId?: string } = JSON.parse(body);

  if (!request.prompt || !request.sessionId) {
    return {
      statusCode: 400,
      headers,
      body: JSON.stringify({ error: 'Prompt and sessionId are required' }),
    };
  }

  try {
    // Start the agent orchestration process using the new orchestrator
    const gameId = await orchestrator.startGameGeneration(
      request.prompt,
      request.sessionId,
      request.userId,
      request.connectionId
    );

    const result: GameGenerationResponse = {
      gameId,
      status: 'processing',
      message: 'Game generation started. Use WebSocket connection for real-time updates.',
    };

    return {
      statusCode: 202,
      headers,
      body: JSON.stringify(result),
    };
  } catch (error) {
    console.error('Game generation error:', error);
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ error: 'Failed to start game generation' }),
    };
  }
}

async function handleGetGames(
  queryParams: { [key: string]: string | undefined } | null,
  headers: Record<string, string>
): Promise<APIGatewayProxyResult> {
  const sessionId = queryParams?.sessionId;

  if (!sessionId) {
    return {
      statusCode: 400,
      headers,
      body: JSON.stringify({ error: 'sessionId query parameter is required' }),
    };
  }

  try {
    const session = await orchestrator.getSession(sessionId);
    if (!session) {
      return {
        statusCode: 404,
        headers,
        body: JSON.stringify({ error: 'Session not found' }),
      };
    }

    // Return games from session
    const games = [{
      gameId: session.gameId,
      status: session.status,
      prompt: session.memory.prompt,
      createdAt: session.createdAt,
      updatedAt: session.updatedAt,
      completedAt: session.completedAt
    }];

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({ games, sessionId }),
    };
  } catch (error) {
    console.error('Get games error:', error);
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ error: 'Failed to retrieve games' }),
    };
  }
}

async function handleGetGame(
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
    // Find session by gameId (this would be more efficient with a gameId index)
    // For now, we'll return a not implemented response
    return {
      statusCode: 501,
      headers,
      body: JSON.stringify({ error: 'Get game by ID not implemented yet' }),
    };
  } catch (error) {
    console.error('Get game error:', error);
    return {
      statusCode: 404,
      headers,
      body: JSON.stringify({ error: 'Game not found' }),
    };
  }
}

async function handleUpdateGame(
  gameId: string | undefined,
  body: string | null,
  headers: Record<string, string>
): Promise<APIGatewayProxyResult> {
  if (!gameId || !body) {
    return {
      statusCode: 400,
      headers,
      body: JSON.stringify({ error: 'gameId and request body are required' }),
    };
  }

  // Placeholder for game update logic
  return {
    statusCode: 200,
    headers,
    body: JSON.stringify({ message: 'Game update endpoint - not implemented yet' }),
  };
}

async function handleGetSession(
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
    const session = await orchestrator.getSession(sessionId);
    if (!session) {
      return {
        statusCode: 404,
        headers,
        body: JSON.stringify({ error: 'Session not found' }),
      };
    }

    // Return session details
    const sessionData = {
      sessionId: session.sessionId,
      gameId: session.gameId,
      status: session.status,
      currentStep: session.currentStep,
      prompt: session.memory.prompt,
      createdAt: session.createdAt,
      updatedAt: session.updatedAt,
      completedAt: session.completedAt,
      gameCode: session.memory.gameCode,
      testResults: session.memory.testResults,
      errors: session.memory.errors
    };

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify(sessionData),
    };
  } catch (error) {
    console.error('Get session error:', error);
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ error: 'Failed to retrieve session' }),
    };
  }
}