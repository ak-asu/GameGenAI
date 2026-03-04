import { APIGatewayProxyEvent, APIGatewayProxyResult, Context } from 'aws-lambda';
import { RuntimeMonitorAgent, RuntimeError, PerformanceAlert } from '../../agents/RuntimeMonitorAgent';

const runtimeMonitor = new RuntimeMonitorAgent(
  process.env.AWS_REGION || 'us-east-1',
  process.env.WEBSOCKET_ENDPOINT
);

interface WebSocketMessage {
  action: string;
  data?: any;
}

export const handler = async (
  event: APIGatewayProxyEvent,
  context: Context
): Promise<APIGatewayProxyResult> => {
  console.log('Runtime monitor event:', JSON.stringify(event, null, 2));

  const { requestContext } = event;
  const { connectionId, routeKey } = requestContext;

  if (!connectionId) {
    return { statusCode: 400, body: 'Connection ID missing' };
  }

  try {
    switch (routeKey) {
      case 'startMonitoring':
        return await handleStartMonitoring(connectionId, event.body);
      
      case 'stopMonitoring':
        return await handleStopMonitoring(connectionId, event.body);
      
      case 'runtimeError':
        return await handleRuntimeError(connectionId, event.body);
      
      case 'performanceAlert':
        return await handlePerformanceAlert(connectionId, event.body);
      
      case 'getSessionStats':
        return await handleGetSessionStats(connectionId, event.body);
      
      default:
        console.log(`Unknown runtime monitor route: ${routeKey}`);
        return { statusCode: 400, body: 'Unknown route' };
    }
  } catch (error) {
    console.error('Runtime monitor handler error:', error);
    return { statusCode: 500, body: 'Internal server error' };
  }
};

async function handleStartMonitoring(
  connectionId: string,
  body: string | null
): Promise<APIGatewayProxyResult> {
  if (!body) {
    return { statusCode: 400, body: 'Request body is required' };
  }

  try {
    const message: WebSocketMessage = JSON.parse(body);
    const { sessionId, gameId } = message.data;

    if (!sessionId || !gameId) {
      return { statusCode: 400, body: 'sessionId and gameId are required' };
    }

    await runtimeMonitor.monitorGameplay(sessionId, gameId, connectionId);
    
    console.log(`Started monitoring session ${sessionId}, game ${gameId}`);
    return { statusCode: 200, body: 'Monitoring started' };
  } catch (error) {
    console.error('Start monitoring error:', error);
    return { statusCode: 500, body: 'Failed to start monitoring' };
  }
}

async function handleStopMonitoring(
  connectionId: string,
  body: string | null
): Promise<APIGatewayProxyResult> {
  if (!body) {
    return { statusCode: 400, body: 'Request body is required' };
  }

  try {
    const message: WebSocketMessage = JSON.parse(body);
    const { sessionId } = message.data;

    if (!sessionId) {
      return { statusCode: 400, body: 'sessionId is required' };
    }

    await runtimeMonitor.stopMonitoring(sessionId);
    
    console.log(`Stopped monitoring session ${sessionId}`);
    return { statusCode: 200, body: 'Monitoring stopped' };
  } catch (error) {
    console.error('Stop monitoring error:', error);
    return { statusCode: 500, body: 'Failed to stop monitoring' };
  }
}

async function handleRuntimeError(
  connectionId: string,
  body: string | null
): Promise<APIGatewayProxyResult> {
  if (!body) {
    return { statusCode: 400, body: 'Request body is required' };
  }

  try {
    const message: WebSocketMessage = JSON.parse(body);
    const runtimeError: RuntimeError = message.data;

    if (!runtimeError.sessionId || !runtimeError.gameId) {
      return { statusCode: 400, body: 'sessionId and gameId are required' };
    }

    await runtimeMonitor.processRuntimeError(runtimeError);
    
    console.log(`Processed runtime error for session ${runtimeError.sessionId}`);
    return { statusCode: 200, body: 'Error processed' };
  } catch (error) {
    console.error('Runtime error processing error:', error);
    return { statusCode: 500, body: 'Failed to process runtime error' };
  }
}

async function handlePerformanceAlert(
  connectionId: string,
  body: string | null
): Promise<APIGatewayProxyResult> {
  if (!body) {
    return { statusCode: 400, body: 'Request body is required' };
  }

  try {
    const message: WebSocketMessage = JSON.parse(body);
    const performanceAlert: PerformanceAlert = message.data;

    if (!performanceAlert.sessionId || !performanceAlert.gameId) {
      return { statusCode: 400, body: 'sessionId and gameId are required' };
    }

    await runtimeMonitor.processPerformanceAlert(performanceAlert);
    
    console.log(`Processed performance alert for session ${performanceAlert.sessionId}`);
    return { statusCode: 200, body: 'Performance alert processed' };
  } catch (error) {
    console.error('Performance alert processing error:', error);
    return { statusCode: 500, body: 'Failed to process performance alert' };
  }
}

async function handleGetSessionStats(
  connectionId: string,
  body: string | null
): Promise<APIGatewayProxyResult> {
  if (!body) {
    return { statusCode: 400, body: 'Request body is required' };
  }

  try {
    const message: WebSocketMessage = JSON.parse(body);
    const { sessionId } = message.data;

    if (!sessionId) {
      return { statusCode: 400, body: 'sessionId is required' };
    }

    const stats = runtimeMonitor.getSessionStats(sessionId);
    
    if (!stats) {
      return { statusCode: 404, body: 'Session not found' };
    }

    console.log(`Retrieved stats for session ${sessionId}`);
    return { 
      statusCode: 200, 
      body: JSON.stringify(stats),
      headers: {
        'Content-Type': 'application/json'
      }
    };
  } catch (error) {
    console.error('Get session stats error:', error);
    return { statusCode: 500, body: 'Failed to get session stats' };
  }
}