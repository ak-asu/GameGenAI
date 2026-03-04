import { Logger } from '@aws-lambda-powertools/logger';
import ExternalToolsIntegration from '../src/services/external/ExternalToolsIntegration.js';

const logger = new Logger();

// Initialize external tools integration
const externalTools = new ExternalToolsIntegration({
  postgresql: {
    host: process.env.RDS_ENDPOINT,
    port: parseInt(process.env.RDS_PORT || '5432'),
    database: process.env.RDS_DATABASE || 'ai_game_generator',
    username: process.env.RDS_USERNAME,
    password: process.env.RDS_PASSWORD,
    ssl: process.env.RDS_SSL === 'true'
  },
  dynamodb: {
    region: process.env.AWS_REGION || 'us-east-1'
  },
  webSearch: {
    bingApiKey: process.env.BING_SEARCH_API_KEY,
    googleApiKey: process.env.GOOGLE_SEARCH_API_KEY,
    googleSearchEngineId: process.env.GOOGLE_SEARCH_ENGINE_ID
  },
  codeExecution: {
    timeout: parseInt(process.env.CODE_EXECUTION_TIMEOUT || '10000'),
    memoryLimit: parseInt(process.env.CODE_EXECUTION_MEMORY_LIMIT || '50')
  }
});

// Initialize on cold start
let isInitialized = false;

export const handler = async (event) => {
  logger.info('External tools handler started', { event });

  try {
    // Initialize if not already done
    if (!isInitialized) {
      await externalTools.initialize();
      isInitialized = true;
    }

    const { action, payload } = JSON.parse(event.body || '{}');

    let result;

    switch (action) {
      case 'store_agent_memory':
        result = await externalTools.storeAgentMemory(payload);
        break;

      case 'get_agent_memory':
        result = await externalTools.getAgentMemory(payload.agentId, payload.sessionId);
        break;

      case 'create_session':
        result = await externalTools.createSession(payload);
        break;

      case 'get_session':
        result = await externalTools.getSession(payload.sessionId);
        break;

      case 'search_web':
        result = await externalTools.searchWeb(payload.query, payload.maxResults);
        break;

      case 'search_game_development':
        result = await externalTools.searchGameDevelopment(payload.query);
        break;

      case 'execute_game_code':
        result = await externalTools.executeGameCode(payload.gameCode);
        break;

      case 'test_game_functionality':
        result = await externalTools.testGameFunctionality(payload.gameCode, payload.gameId);
        break;

      case 'store_realtime_data':
        result = await externalTools.storeRealtimeData(payload);
        break;

      case 'get_user_data':
        result = await externalTools.getUserData(payload.userId);
        break;

      case 'health_check':
        result = await externalTools.healthCheck();
        break;

      // Agent Memory Operations
      case 'store_conversation_memory':
        result = await externalTools.storeAgentMemory({
          agentId: payload.agentId,
          sessionId: payload.sessionId,
          memoryType: 'conversation',
          content: payload.conversation,
          metadata: payload.metadata
        });
        break;

      case 'store_decision_memory':
        result = await externalTools.storeAgentMemory({
          agentId: payload.agentId,
          sessionId: payload.sessionId,
          memoryType: 'decision',
          content: payload.decision,
          metadata: payload.metadata
        });
        break;

      case 'get_conversation_history':
        result = await externalTools.getAgentMemory(
          payload.agentId, 
          payload.sessionId
        );
        // Filter for conversation type
        if (result.success && result.data) {
          result.data = result.data.filter(memory => memory.memoryType === 'conversation');
        }
        break;

      // Session Management Operations
      case 'update_session':
        const session = await externalTools.getSession(payload.sessionId);
        if (session.success && session.data) {
          // Update session with new data
          result = await externalTools.createSession({
            ...session.data,
            ...payload.updates,
            sessionId: payload.sessionId
          });
        } else {
          result = { success: false, error: 'Session not found' };
        }
        break;

      case 'get_user_sessions':
        // This would require additional implementation in DynamoDB service
        result = { success: false, error: 'Not implemented yet' };
        break;

      // Web Search Operations
      case 'search_bug_solutions':
        result = await externalTools.searchWeb(
          `"${payload.errorMessage}" ${payload.technology || 'javascript'} solution fix stackoverflow`,
          payload.maxResults || 3
        );
        break;

      case 'search_best_practices':
        result = await externalTools.searchWeb(
          `${payload.domain} best practices guidelines standards`,
          payload.maxResults || 5
        );
        break;

      case 'extract_knowledge':
        const searchResult = await externalTools.searchWeb(payload.query, payload.maxResults || 5);
        if (searchResult.success && searchResult.data) {
          result = {
            success: true,
            data: extractKnowledgeFromSearch(searchResult.data),
            executionTime: searchResult.executionTime,
            fromFallback: searchResult.fromFallback,
            serviceName: searchResult.serviceName
          };
        } else {
          result = searchResult;
        }
        break;

      // Code Execution Operations
      case 'validate_game_syntax':
        try {
          new Function(payload.gameCode);
          result = {
            success: true,
            data: {
              success: true,
              output: 'Syntax validation passed',
              executionTime: 0
            },
            executionTime: 0,
            fromFallback: false,
            serviceName: 'code_execution'
          };
        } catch (error) {
          result = {
            success: true,
            data: {
              success: false,
              error: `Syntax error: ${error.message}`,
              executionTime: 0
            },
            executionTime: 0,
            fromFallback: false,
            serviceName: 'code_execution'
          };
        }
        break;

      case 'performance_test':
        result = await externalTools.executeGameCode(payload.gameCode);
        // Add performance-specific analysis
        if (result.success && result.data) {
          result.data.performanceAnalysis = analyzePerformance(payload.gameCode);
        }
        break;

      // Real-time Data Operations
      case 'store_game_event':
        result = await externalTools.storeRealtimeData({
          gameId: payload.gameId,
          timestamp: Date.now(),
          sessionId: payload.sessionId,
          eventType: payload.eventType,
          data: payload.data,
          expiresAt: Date.now() + (24 * 60 * 60 * 1000) // 24 hours
        });
        break;

      case 'store_performance_metric':
        result = await externalTools.storeRealtimeData({
          gameId: payload.gameId,
          timestamp: Date.now(),
          sessionId: payload.sessionId,
          eventType: 'performance_metric',
          data: payload.metrics,
          expiresAt: Date.now() + (7 * 24 * 60 * 60 * 1000) // 7 days
        });
        break;

      // Inter-agent Communication
      case 'send_agent_message':
        // This would use DynamoDB agent communication table
        result = await externalTools.storeRealtimeData({
          gameId: `agent_comm_${payload.sourceAgent}_${payload.targetAgent}`,
          timestamp: Date.now(),
          sessionId: payload.sessionId || 'agent_communication',
          eventType: 'agent_message',
          data: {
            sourceAgent: payload.sourceAgent,
            targetAgent: payload.targetAgent,
            messageType: payload.messageType,
            payload: payload.messagePayload,
            status: 'sent'
          },
          expiresAt: Date.now() + (60 * 60 * 1000) // 1 hour
        });
        break;

      default:
        result = {
          success: false,
          error: `Unknown action: ${action}`,
          executionTime: 0,
          fromFallback: false,
          serviceName: 'handler'
        };
    }

    return {
      statusCode: 200,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization'
      },
      body: JSON.stringify({
        success: true,
        action,
        result,
        timestamp: Date.now()
      })
    };

  } catch (error) {
    logger.error('External tools handler error', { error: error.message, stack: error.stack });

    return {
      statusCode: 500,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*'
      },
      body: JSON.stringify({
        success: false,
        error: error.message,
        timestamp: Date.now()
      })
    };
  }
};

// Helper function to extract knowledge from search results
function extractKnowledgeFromSearch(searchResponse) {
  if (!searchResponse.results || searchResponse.results.length === 0) {
    return {
      summary: 'No relevant information found.',
      keyPoints: [],
      sources: [],
      relevantLinks: []
    };
  }

  const keyPoints = [];
  const sources = [];
  const relevantLinks = [];

  searchResponse.results.forEach(result => {
    // Extract key points from snippets
    const sentences = result.snippet.split(/[.!?]+/).filter(s => s.trim().length > 10);
    keyPoints.push(...sentences.slice(0, 2).map(s => s.trim()));
    
    // Collect sources
    sources.push(result.title);
    relevantLinks.push(result.url);
  });

  // Create summary from top results
  const topSnippets = searchResponse.results.slice(0, 3).map(r => r.snippet);
  const summary = topSnippets.join(' ').substring(0, 500) + '...';

  return {
    summary,
    keyPoints: [...new Set(keyPoints)].slice(0, 10), // Remove duplicates, limit to 10
    sources: [...new Set(sources)].slice(0, 5),
    relevantLinks: [...new Set(relevantLinks)].slice(0, 5)
  };
}

// Helper function to analyze performance
function analyzePerformance(gameCode) {
  const analysis = {
    potentialIssues: [],
    recommendations: [],
    complexity: 'medium'
  };

  // Check for potential performance issues
  if (gameCode.includes('while(true)') || gameCode.includes('for(;;)')) {
    analysis.potentialIssues.push('Infinite loops detected');
    analysis.recommendations.push('Replace infinite loops with controlled loops');
  }

  const forLoops = (gameCode.match(/for\s*\(/g) || []).length;
  if (forLoops > 5) {
    analysis.potentialIssues.push('Multiple nested loops detected');
    analysis.recommendations.push('Consider optimizing loop structures');
    analysis.complexity = 'high';
  }

  if (gameCode.includes('setInterval') && gameCode.includes('requestAnimationFrame')) {
    analysis.potentialIssues.push('Mixed timing mechanisms');
    analysis.recommendations.push('Use requestAnimationFrame for game loops');
  }

  if (!gameCode.includes('requestAnimationFrame')) {
    analysis.recommendations.push('Consider using requestAnimationFrame for smooth animation');
  }

  return analysis;
}

// Handle OPTIONS requests for CORS
export const optionsHandler = async (event) => {
  return {
    statusCode: 200,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization'
    },
    body: ''
  };
};