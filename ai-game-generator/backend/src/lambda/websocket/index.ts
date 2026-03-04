import { APIGatewayProxyEvent, APIGatewayProxyResult, Context } from 'aws-lambda';
import { LambdaClient, InvokeCommand } from '@aws-sdk/client-lambda';
import { ApiGatewayManagementApiClient, PostToConnectionCommand } from '@aws-sdk/client-apigatewaymanagementapi';

const lambdaClient = new LambdaClient({ region: process.env.AWS_REGION });

interface WebSocketMessage {
  action: string;
  data?: any;
}

interface ConnectionInfo {
  connectionId: string;
  domainName: string;
  stage: string;
}

// In-memory storage for connections (in production, use DynamoDB)
const connections = new Map<string, ConnectionInfo>();

export const handler = async (
  event: APIGatewayProxyEvent,
  context: Context
): Promise<APIGatewayProxyResult> => {
  console.log('WebSocket event:', JSON.stringify(event, null, 2));

  const { requestContext } = event;
  const { connectionId, routeKey, domainName, stage } = requestContext;

  if (!connectionId) {
    return { statusCode: 400, body: 'Connection ID missing' };
  }

  try {
    switch (routeKey) {
      case '$connect':
        return await handleConnect(connectionId, domainName!, stage!);
      
      case '$disconnect':
        return await handleDisconnect(connectionId);
      
      case 'generateGame':
        return await handleGenerateGame(connectionId, event.body, domainName!, stage!);
      
      case 'getGameStatus':
        return await handleGetGameStatus(connectionId, event.body, domainName!, stage!);
      
      case '$default':
        return await handleDefault(connectionId, event.body, domainName!, stage!);
      
      default:
        console.log(`Unknown route: ${routeKey}`);
        return { statusCode: 400, body: 'Unknown route' };
    }
  } catch (error) {
    console.error('WebSocket handler error:', error);
    return { statusCode: 500, body: 'Internal server error' };
  }
};

async function handleConnect(connectionId: string, domainName: string, stage: string): Promise<APIGatewayProxyResult> {
  console.log(`Client connected: ${connectionId}`);
  
  connections.set(connectionId, {
    connectionId,
    domainName,
    stage,
  });

  // Don't send a message during $connect - the connection isn't fully established yet
  // The client can send a message after connecting to confirm the connection is working

  return { statusCode: 200, body: 'Connected' };
}

async function handleDisconnect(connectionId: string): Promise<APIGatewayProxyResult> {
  console.log(`Client disconnected: ${connectionId}`);
  connections.delete(connectionId);
  return { statusCode: 200, body: 'Disconnected' };
}

async function handleGenerateGame(
  connectionId: string,
  body: string | null,
  domainName: string,
  stage: string
): Promise<APIGatewayProxyResult> {
  if (!body) {
    await sendToConnection(connectionId, domainName, stage, {
      type: 'error',
      message: 'Request body is required',
    });
    return { statusCode: 400, body: 'Bad request' };
  }

  try {
    const message: any = JSON.parse(body);
    
    // Handle different message formats
    let prompt: string | undefined;
    let sessionId: string | undefined;
    
    if (message.data && message.data.prompt) {
      prompt = message.data.prompt;
    } else if (message.prompt) {
      prompt = message.prompt;
    }
    
    if (message.sessionId) {
      sessionId = message.sessionId;
    } else if (message.data && message.data.sessionId) {
      sessionId = message.data.sessionId;
    }

    if (!prompt || !sessionId) {
      console.log('Missing prompt or sessionId:', { prompt, sessionId, message });
      await sendToConnection(connectionId, domainName, stage, {
        type: 'error',
        message: 'Prompt and sessionId are required',
        debug: { receivedMessage: message }
      });
      return { statusCode: 400, body: 'Bad request' };
    }

    // Send initial acknowledgment
    await sendToConnection(connectionId, domainName, stage, {
      type: 'gameGeneration',
      status: 'started',
      message: 'Game generation started...',
    });

    // Invoke the agent orchestrator Lambda function
    const orchestratorFunction = process.env.AGENT_ORCHESTRATOR_FUNCTION;
    if (!orchestratorFunction) {
      throw new Error('AGENT_ORCHESTRATOR_FUNCTION environment variable not set');
    }

    const invokeCommand = new InvokeCommand({
      FunctionName: orchestratorFunction,
      InvocationType: 'Event', // Asynchronous invocation
      Payload: JSON.stringify({
        httpMethod: 'POST',
        resource: '/games',
        body: JSON.stringify({
          prompt,
          sessionId,
          connectionId, // Pass connection ID for real-time updates
        }),
      }),
    });

    await lambdaClient.send(invokeCommand);

    // The orchestrator will send real-time progress updates via WebSocket
    console.log(`Game generation request sent to orchestrator for session ${sessionId}`);

    return { statusCode: 200, body: 'Game generation started' };
  } catch (error) {
    console.error('Generate game error:', error);
    await sendToConnection(connectionId, domainName, stage, {
      type: 'error',
      message: 'Failed to start game generation',
    });
    return { statusCode: 500, body: 'Internal server error' };
  }
}

async function handleGetGameStatus(
  connectionId: string,
  body: string | null,
  domainName: string,
  stage: string
): Promise<APIGatewayProxyResult> {
  if (!body) {
    await sendToConnection(connectionId, domainName, stage, {
      type: 'error',
      message: 'Request body is required',
    });
    return { statusCode: 400, body: 'Bad request' };
  }

  try {
    const message: WebSocketMessage = JSON.parse(body);
    const { gameId } = message.data;

    if (!gameId) {
      await sendToConnection(connectionId, domainName, stage, {
        type: 'error',
        message: 'Game ID is required',
      });
      return { statusCode: 400, body: 'Bad request' };
    }

    // In a real implementation, this would query the game status
    await sendToConnection(connectionId, domainName, stage, {
      type: 'gameStatus',
      gameId,
      status: 'processing',
      message: 'Game status retrieved',
    });

    return { statusCode: 200, body: 'Status sent' };
  } catch (error) {
    console.error('Get game status error:', error);
    await sendToConnection(connectionId, domainName, stage, {
      type: 'error',
      message: 'Failed to get game status',
    });
    return { statusCode: 500, body: 'Internal server error' };
  }
}

async function handleDefault(
  connectionId: string,
  body: string | null,
  domainName: string,
  stage: string
): Promise<APIGatewayProxyResult> {
  console.log(`Default route for connection ${connectionId}, body: ${body}`);
  
  await sendToConnection(connectionId, domainName, stage, {
    type: 'echo',
    message: 'Message received',
    originalMessage: body ? JSON.parse(body) : null,
  });

  return { statusCode: 200, body: 'Message processed' };
}

async function sendToConnection(
  connectionId: string,
  domainName: string,
  stage: string,
  data: any
): Promise<void> {
  const apiGatewayClient = new ApiGatewayManagementApiClient({
    endpoint: `https://${domainName}/${stage}`,
  });

  try {
    const command = new PostToConnectionCommand({
      ConnectionId: connectionId,
      Data: JSON.stringify(data),
    });

    await apiGatewayClient.send(command);
    console.log(`Message sent to connection ${connectionId}:`, data);
  } catch (error) {
    console.error(`Failed to send message to connection ${connectionId}:`, error);
    
    // If the connection is stale, remove it from our tracking
    if ((error as any).statusCode === 410) {
      connections.delete(connectionId);
    }
    
    throw error;
  }
}