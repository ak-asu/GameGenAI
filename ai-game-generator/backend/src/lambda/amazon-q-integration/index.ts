/**
 * Amazon Q Integration Lambda Function
 * Deployed as part of the AI Game Generator backend infrastructure
 */

import { APIGatewayProxyEvent, APIGatewayProxyResult, Context } from 'aws-lambda';
import { QBusinessClient, ChatSyncCommand } from "@aws-sdk/client-qbusiness";
import { Logger } from '@aws-lambda-powertools/logger';

const logger = new Logger({ serviceName: 'amazon-q-integration' });
const qClient = new QBusinessClient({ region: process.env.AWS_REGION });

// Environment variables
const AMAZON_Q_APPLICATION_ID = process.env.AMAZON_Q_APPLICATION_ID;
const AMAZON_Q_USER_ID = process.env.AMAZON_Q_USER_ID || 'default-user';

interface AmazonQRequest {
  question: string;
  context?: {
    gameCode?: string;
    gameMetrics?: any;
    gameType?: string;
    currentErrors?: string[];
    userHistory?: any[];
    sessionId: string;
  };
  conversationId?: string;
  parentMessageId?: string;
}

interface AmazonQResponse {
  answer: string;
  conversationId: string | null;
  messageId: string | null;
  suggestions: string[];
  categories: Array<{
    category: string;
    relevance: number;
    matchedKeywords: string[];
  }>;
  confidence: number;
  sources: any[];
  fallback?: boolean;
}

/**
 * Lambda handler for Amazon Q integration
 */
export const handler = async (
  event: APIGatewayProxyEvent,
  context: Context
): Promise<APIGatewayProxyResult> => {
  logger.info('Amazon Q integration request received', { 
    requestId: context.awsRequestId,
    path: event.path,
    method: event.httpMethod
  });

  // Handle CORS preflight
  if (event.httpMethod === 'OPTIONS') {
    return createCorsResponse(200, { message: 'OK' });
  }

  try {
    // Parse and validate request
    const request: AmazonQRequest = JSON.parse(event.body || '{}');
    
    if (!request.question) {
      return createCorsResponse(400, { 
        success: false, 
        error: 'Question is required' 
      });
    }

    if (!AMAZON_Q_APPLICATION_ID) {
      logger.error('Amazon Q Application ID not configured');
      return createCorsResponse(500, {
        success: false,
        error: 'Amazon Q not properly configured'
      });
    }

    // Build enhanced prompt with game context
    const enhancedPrompt = buildEnhancedPrompt(request.question, request.context);
    
    // Query Amazon Q Business API
    const qResponse = await queryAmazonQ(
      enhancedPrompt, 
      request.conversationId, 
      request.parentMessageId
    );
    
    // Process and format response
    const formattedResponse = formatAmazonQResponse(qResponse);
    
    logger.info('Amazon Q response processed successfully', { 
      requestId: context.awsRequestId,
      questionLength: request.question.length,
      responseLength: formattedResponse.answer.length,
      suggestionsCount: formattedResponse.suggestions.length,
      confidence: formattedResponse.confidence
    });
    
    return createCorsResponse(200, {
      success: true,
      data: formattedResponse,
      timestamp: Date.now()
    });
    
  } catch (error) {
    logger.error('Amazon Q integration failed', { 
      requestId: context.awsRequestId,
      error: error instanceof Error ? error.message : 'Unknown error',
      stack: error instanceof Error ? error.stack : undefined
    });
    
    // Return fallback response for better user experience
    const fallbackResponse = generateFallbackResponse(event.body);
    
    return createCorsResponse(200, {
      success: true,
      data: fallbackResponse,
      timestamp: Date.now()
    });
  }
};

/**
 * Build enhanced prompt with game context
 */
function buildEnhancedPrompt(question: string, context?: AmazonQRequest['context']): string {
  let enhancedPrompt = `
Context: I'm working on a 2D browser game using the AI Game Generator platform.
`;

  if (context) {
    if (context.gameCode) {
      enhancedPrompt += `
Current Game Code Preview:
${context.gameCode.substring(0, 500)}${context.gameCode.length > 500 ? '...' : ''}
`;
    }
    
    if (context.gameMetrics) {
      enhancedPrompt += `
Game Performance Metrics:
- FPS: ${context.gameMetrics.fps || 'Unknown'}
- Memory Usage: ${context.gameMetrics.memoryUsage || 'Unknown'}
- Load Time: ${context.gameMetrics.loadTime || 'Unknown'}
`;
    }
    
    if (context.gameType) {
      enhancedPrompt += `Game Type: ${context.gameType}\n`;
    }
    
    if (context.currentErrors && context.currentErrors.length > 0) {
      enhancedPrompt += `
Current Issues:
${context.currentErrors.map(error => `- ${error}`).join('\n')}
`;
    }
    
    if (context.userHistory && context.userHistory.length > 0) {
      const recentActions = context.userHistory.slice(-3);
      enhancedPrompt += `
Recent User Actions:
${recentActions.map(action => `- ${action.action}: ${action.description}`).join('\n')}
`;
    }
  }

  enhancedPrompt += `
Question: ${question}

Please provide specific, actionable advice for improving this game. Focus on:
1. Concrete implementation suggestions
2. Performance optimization tips
3. User experience improvements
4. Common pitfalls to avoid
5. Best practices for 2D browser games

Format your response with clear sections and actionable recommendations.
`;

  return enhancedPrompt;
}

/**
 * Query Amazon Q Business API
 */
async function queryAmazonQ(
  prompt: string, 
  conversationId?: string, 
  parentMessageId?: string
): Promise<any> {
  const command = new ChatSyncCommand({
    applicationId: AMAZON_Q_APPLICATION_ID!,
    userId: AMAZON_Q_USER_ID,
    userMessage: prompt,
    conversationId: conversationId,
    parentMessageId: parentMessageId,
    clientToken: generateClientToken()
  });

  logger.info('Sending request to Amazon Q', { 
    applicationId: AMAZON_Q_APPLICATION_ID,
    promptLength: prompt.length,
    conversationId: conversationId
  });

  const response = await qClient.send(command);
  
  logger.info('Amazon Q response received', {
    conversationId: response.conversationId,
    systemMessageId: response.systemMessageId,
    responseLength: response.systemMessage?.length || 0
  });
  
  return response;
}

/**
 * Format Amazon Q response for frontend consumption
 */
function formatAmazonQResponse(qResponse: any): AmazonQResponse {
  const systemMessage = qResponse.systemMessage || '';
  
  return {
    answer: systemMessage,
    conversationId: qResponse.conversationId,
    messageId: qResponse.systemMessageId,
    suggestions: extractActionableSuggestions(systemMessage),
    categories: categorizeResponse(systemMessage),
    confidence: calculateConfidenceScore(systemMessage),
    sources: qResponse.sourceAttributions || []
  };
}

/**
 * Extract actionable suggestions from Amazon Q response
 */
function extractActionableSuggestions(message: string): string[] {
  const suggestions: string[] = [];
  const lines = message.split('\n');
  
  // Look for numbered lists, bullet points, and recommendation patterns
  const suggestionPatterns = [
    /^\d+\.\s*(.+)/,  // Numbered lists
    /^[-*]\s*(.+)/,   // Bullet points
    /(?:suggest|recommend|consider|try|implement|add|improve|optimize|use)\s+(.+)/gi
  ];
  
  lines.forEach(line => {
    const trimmedLine = line.trim();
    
    suggestionPatterns.forEach(pattern => {
      const match = trimmedLine.match(pattern);
      if (match && match[1]) {
        const suggestion = match[1].trim();
        if (suggestion.length > 10 && suggestion.length < 200) {
          suggestions.push(suggestion);
        }
      }
    });
  });
  
  // Remove duplicates and return top 5 suggestions
  const uniqueSuggestions = [...new Set(suggestions)];
  return uniqueSuggestions.slice(0, 5);
}

/**
 * Categorize response content
 */
function categorizeResponse(message: string): Array<{
  category: string;
  relevance: number;
  matchedKeywords: string[];
}> {
  const categories: Array<{
    category: string;
    relevance: number;
    matchedKeywords: string[];
  }> = [];
  const lowerMessage = message.toLowerCase();
  
  const categoryKeywords = {
    'performance': ['fps', 'performance', 'optimize', 'memory', 'speed', 'lag'],
    'gameplay': ['mechanic', 'gameplay', 'player', 'control', 'interaction'],
    'visual': ['visual', 'graphics', 'animation', 'sprite', 'color', 'ui'],
    'audio': ['sound', 'audio', 'music', 'effect'],
    'code': ['code', 'function', 'variable', 'class', 'method', 'bug'],
    'design': ['design', 'layout', 'structure', 'pattern', 'architecture']
  };
  
  Object.entries(categoryKeywords).forEach(([category, keywords]) => {
    const matches = keywords.filter(keyword => lowerMessage.includes(keyword));
    if (matches.length > 0) {
      categories.push({
        category,
        relevance: matches.length / keywords.length,
        matchedKeywords: matches
      });
    }
  });
  
  return categories.sort((a, b) => b.relevance - a.relevance);
}

/**
 * Calculate confidence score based on response characteristics
 */
function calculateConfidenceScore(message: string): number {
  let score = 0.5; // Base score
  
  // Increase confidence for longer, detailed responses
  if (message.length > 200) score += 0.1;
  if (message.length > 500) score += 0.1;
  
  // Increase confidence for structured responses
  if (message.includes('1.') || message.includes('2.')) score += 0.1;
  if (message.includes('```') || message.includes('function')) score += 0.1;
  
  // Increase confidence for specific game development terms
  const gameDevTerms = ['canvas', 'sprite', 'collision', 'animation', 'fps', 'gameloop'];
  const termMatches = gameDevTerms.filter(term => 
    message.toLowerCase().includes(term)
  ).length;
  score += Math.min(termMatches * 0.05, 0.2);
  
  return Math.min(score, 1.0);
}

/**
 * Generate fallback response when Amazon Q is unavailable
 */
function generateFallbackResponse(requestBody?: string | null): AmazonQResponse {
  let question = '';
  try {
    const parsed = JSON.parse(requestBody || '{}');
    question = parsed.question || '';
  } catch (e) {
    // Ignore parsing errors
  }
  
  const fallbackSuggestions = [
    "Check your game loop for performance bottlenecks",
    "Ensure proper collision detection implementation",
    "Add visual feedback for all player interactions",
    "Test your game across different browsers",
    "Implement proper error handling for edge cases"
  ];
  
  let fallbackAnswer = "I'm currently unable to access the full knowledge base, but here are some general recommendations for 2D browser game development:\n\n";
  
  // Provide context-specific fallback based on question keywords
  const lowerQuestion = question.toLowerCase();
  if (lowerQuestion.includes('performance') || lowerQuestion.includes('fps')) {
    fallbackAnswer += "For performance optimization:\n- Use requestAnimationFrame for smooth animations\n- Implement object pooling for frequently created objects\n- Optimize canvas drawing operations\n- Monitor memory usage and clean up unused objects";
  } else if (lowerQuestion.includes('bug') || lowerQuestion.includes('error')) {
    fallbackAnswer += "For debugging:\n- Use browser developer tools for error tracking\n- Add console logging for game state monitoring\n- Test edge cases and boundary conditions\n- Implement proper error handling";
  } else if (lowerQuestion.includes('gameplay') || lowerQuestion.includes('mechanic')) {
    fallbackAnswer += "For gameplay improvements:\n- Ensure controls are responsive and intuitive\n- Provide clear visual feedback for actions\n- Balance difficulty progression\n- Add engaging sound effects and visual polish";
  } else {
    fallbackAnswer += "General recommendations:\n- Follow established game development patterns\n- Test thoroughly across different devices\n- Prioritize user experience and accessibility\n- Keep code clean and well-documented";
  }
  
  return {
    answer: fallbackAnswer,
    conversationId: null,
    messageId: null,
    suggestions: fallbackSuggestions.slice(0, 3),
    categories: [{ category: 'general', relevance: 1.0, matchedKeywords: [] }],
    confidence: 0.3,
    sources: [],
    fallback: true
  };
}

/**
 * Generate unique client token for request tracking
 */
function generateClientToken(): string {
  return `ai-game-gen-${Date.now()}-${Math.random().toString(36).substring(2, 11)}`;
}

/**
 * Create CORS-enabled response
 */
function createCorsResponse(statusCode: number, body: any): APIGatewayProxyResult {
  return {
    statusCode,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Amz-Date,X-Api-Key,X-Amz-Security-Token',
      'Access-Control-Allow-Methods': 'GET,POST,OPTIONS,PUT,DELETE'
    },
    body: JSON.stringify(body)
  };
}