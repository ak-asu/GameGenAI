/**
 * Integration tests for Amazon Q Lambda function
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { handler } from '../amazon-q-integration.js';

// Mock AWS SDK
const mockSend = vi.fn();
const mockQBusinessClient = vi.fn(() => ({
  send: mockSend
}));

vi.mock('@aws-sdk/client-qbusiness', () => ({
  QBusinessClient: mockQBusinessClient,
  ChatSyncCommand: vi.fn((params) => ({ params }))
}));

// Mock AWS Lambda Powertools
vi.mock('@aws-lambda-powertools/logger', () => ({
  Logger: vi.fn(() => ({
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn()
  }))
}));

describe('Amazon Q Integration Lambda', () => {
  const mockContext = {
    awsRequestId: 'test-request-123',
    functionName: 'amazon-q-integration',
    functionVersion: '1',
    invokedFunctionArn: 'arn:aws:lambda:us-east-1:123456789012:function:amazon-q-integration',
    memoryLimitInMB: '128',
    remainingTimeInMillis: () => 30000
  };

  beforeEach(() => {
    // Set up environment variables
    process.env.AWS_REGION = 'us-east-1';
    process.env.AMAZON_Q_APPLICATION_ID = 'test-app-123';
    process.env.AMAZON_Q_USER_ID = 'test-user';
    
    mockSend.mockClear();
    mockQBusinessClient.mockClear();
  });

  afterEach(() => {
    vi.clearAllMocks();
    delete process.env.AMAZON_Q_APPLICATION_ID;
    delete process.env.AMAZON_Q_USER_ID;
  });

  it('handles CORS preflight requests', async () => {
    const event = {
      httpMethod: 'OPTIONS',
      path: '/api/amazon-q/query',
      headers: {},
      body: null
    };

    const result = await handler(event, mockContext);

    expect(result.statusCode).toBe(200);
    expect(result.headers['Access-Control-Allow-Origin']).toBe('*');
    expect(result.headers['Access-Control-Allow-Methods']).toContain('POST');
    expect(JSON.parse(result.body)).toEqual({ message: 'OK' });
  });

  it('processes valid Amazon Q requests', async () => {
    const mockQResponse = {
      systemMessage: 'Here are some suggestions for improving your game performance: 1. Use requestAnimationFrame for smooth animations. 2. Implement object pooling for bullets.',
      conversationId: 'conv-123',
      systemMessageId: 'msg-456',
      sourceAttributions: []
    };

    mockSend.mockResolvedValueOnce(mockQResponse);

    const event = {
      httpMethod: 'POST',
      path: '/api/amazon-q/query',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question: 'How can I improve game performance?',
        context: {
          gameCode: 'function gameLoop() { /* game code */ }',
          gameMetrics: { fps: 45, memoryUsage: 80 },
          gameType: 'shooter',
          sessionId: 'session-123'
        }
      })
    };

    const result = await handler(event, mockContext);

    expect(result.statusCode).toBe(200);
    expect(mockSend).toHaveBeenCalledTimes(1);

    const responseBody = JSON.parse(result.body);
    expect(responseBody.success).toBe(true);
    expect(responseBody.data.answer).toContain('suggestions for improving');
    expect(responseBody.data.conversationId).toBe('conv-123');
    expect(responseBody.data.messageId).toBe('msg-456');
    expect(responseBody.data.suggestions).toHaveLength(2);
    expect(responseBody.data.suggestions[0]).toContain('requestAnimationFrame');
    expect(responseBody.data.confidence).toBeGreaterThan(0.5);
  });

  it('returns error for missing question', async () => {
    const event = {
      httpMethod: 'POST',
      path: '/api/amazon-q/query',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        context: { sessionId: 'session-123' }
      })
    };

    const result = await handler(event, mockContext);

    expect(result.statusCode).toBe(400);
    const responseBody = JSON.parse(result.body);
    expect(responseBody.success).toBe(false);
    expect(responseBody.error).toBe('Question is required');
  });

  it('returns error when Amazon Q Application ID is not configured', async () => {
    delete process.env.AMAZON_Q_APPLICATION_ID;

    const event = {
      httpMethod: 'POST',
      path: '/api/amazon-q/query',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question: 'How can I improve my game?'
      })
    };

    const result = await handler(event, mockContext);

    expect(result.statusCode).toBe(500);
    const responseBody = JSON.parse(result.body);
    expect(responseBody.success).toBe(false);
    expect(responseBody.error).toBe('Amazon Q not properly configured');
  });

  it('provides fallback response when Amazon Q API fails', async () => {
    mockSend.mockRejectedValueOnce(new Error('Amazon Q service unavailable'));

    const event = {
      httpMethod: 'POST',
      path: '/api/amazon-q/query',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question: 'How can I fix performance issues?',
        context: { sessionId: 'session-123' }
      })
    };

    const result = await handler(event, mockContext);

    expect(result.statusCode).toBe(200);
    const responseBody = JSON.parse(result.body);
    expect(responseBody.success).toBe(true);
    expect(responseBody.data.fallback).toBe(true);
    expect(responseBody.data.answer).toContain('performance optimization');
    expect(responseBody.data.suggestions).toHaveLength(3);
    expect(responseBody.data.confidence).toBe(0.3);
  });

  it('builds enhanced prompts with game context', async () => {
    const mockQResponse = {
      systemMessage: 'Based on your platformer game code, here are optimization suggestions.',
      conversationId: 'conv-789',
      systemMessageId: 'msg-101',
      sourceAttributions: []
    };

    mockSend.mockResolvedValueOnce(mockQResponse);

    const event = {
      httpMethod: 'POST',
      path: '/api/amazon-q/query',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question: 'Optimize my game',
        context: {
          gameCode: 'function update() { player.move(); }',
          gameMetrics: { fps: 30, memoryUsage: 120, loadTime: 5 },
          gameType: 'platformer',
          currentErrors: ['Collision detection error', 'Memory leak detected'],
          userHistory: [
            { action: 'generate_game', description: 'Created platformer game' },
            { action: 'test_performance', description: 'Ran performance test' }
          ],
          sessionId: 'session-456'
        }
      })
    };

    const result = await handler(event, mockContext);

    expect(result.statusCode).toBe(200);
    expect(mockSend).toHaveBeenCalledTimes(1);

    // Verify the enhanced prompt was built correctly
    const callArgs = mockSend.mock.calls[0][0];
    const prompt = callArgs.params.userMessage;
    
    expect(prompt).toContain('2D browser game using the AI Game Generator platform');
    expect(prompt).toContain('function update() { player.move(); }');
    expect(prompt).toContain('FPS: 30');
    expect(prompt).toContain('Memory Usage: 120');
    expect(prompt).toContain('Game Type: platformer');
    expect(prompt).toContain('Collision detection error');
    expect(prompt).toContain('Memory leak detected');
    expect(prompt).toContain('generate_game: Created platformer game');
    expect(prompt).toContain('Optimize my game');
  });

  it('extracts actionable suggestions correctly', async () => {
    const mockQResponse = {
      systemMessage: `Here are my recommendations:
      
1. Use requestAnimationFrame for smooth animations
2. Implement object pooling for bullets and enemies
- Add collision detection optimization
- Consider using Web Workers for heavy calculations
I suggest implementing a sprite batching system
You should optimize your rendering pipeline`,
      conversationId: 'conv-suggestions',
      systemMessageId: 'msg-suggestions',
      sourceAttributions: []
    };

    mockSend.mockResolvedValueOnce(mockQResponse);

    const event = {
      httpMethod: 'POST',
      path: '/api/amazon-q/query',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question: 'How to optimize my game?',
        context: { sessionId: 'session-789' }
      })
    };

    const result = await handler(event, mockContext);

    expect(result.statusCode).toBe(200);
    const responseBody = JSON.parse(result.body);
    
    expect(responseBody.data.suggestions).toContain('Use requestAnimationFrame for smooth animations');
    expect(responseBody.data.suggestions).toContain('Implement object pooling for bullets and enemies');
    expect(responseBody.data.suggestions).toContain('Add collision detection optimization');
    expect(responseBody.data.suggestions).toContain('Consider using Web Workers for heavy calculations');
    expect(responseBody.data.suggestions).toHaveLength(5); // Limited to top 5
  });

  it('categorizes responses correctly', async () => {
    const mockQResponse = {
      systemMessage: 'To improve performance and optimize your game graphics, consider using sprite animations and better memory management. The gameplay mechanics should be responsive with good visual feedback.',
      conversationId: 'conv-categories',
      systemMessageId: 'msg-categories',
      sourceAttributions: []
    };

    mockSend.mockResolvedValueOnce(mockQResponse);

    const event = {
      httpMethod: 'POST',
      path: '/api/amazon-q/query',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question: 'General game improvement advice',
        context: { sessionId: 'session-categories' }
      })
    };

    const result = await handler(event, mockContext);

    expect(result.statusCode).toBe(200);
    const responseBody = JSON.parse(result.body);
    
    const categories = responseBody.data.categories;
    expect(categories).toHaveLength(3);
    
    // Should detect performance, visual, and gameplay categories
    const categoryNames = categories.map(cat => cat.category);
    expect(categoryNames).toContain('performance');
    expect(categoryNames).toContain('visual');
    expect(categoryNames).toContain('gameplay');
    
    // Performance should have highest relevance due to multiple keywords
    const performanceCategory = categories.find(cat => cat.category === 'performance');
    expect(performanceCategory.relevance).toBeGreaterThan(0);
    expect(performanceCategory.matchedKeywords).toContain('performance');
    expect(performanceCategory.matchedKeywords).toContain('memory');
  });

  it('calculates confidence scores appropriately', async () => {
    const detailedResponse = {
      systemMessage: `Here's a comprehensive guide to optimizing your 2D browser game:

1. Performance Optimization
   - Use requestAnimationFrame for smooth animations
   - Implement object pooling for frequently created objects
   - Optimize canvas drawing operations

2. Code Structure
   \`\`\`javascript
   function gameLoop() {
     update();
     render();
     requestAnimationFrame(gameLoop);
   }
   \`\`\`

3. Memory Management
   - Clean up unused sprites and collision detection
   - Monitor FPS and memory usage regularly`,
      conversationId: 'conv-detailed',
      systemMessageId: 'msg-detailed',
      sourceAttributions: []
    };

    mockSend.mockResolvedValueOnce(detailedResponse);

    const event = {
      httpMethod: 'POST',
      path: '/api/amazon-q/query',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question: 'Detailed optimization guide',
        context: { sessionId: 'session-detailed' }
      })
    };

    const result = await handler(event, mockContext);

    expect(result.statusCode).toBe(200);
    const responseBody = JSON.parse(result.body);
    
    // Should have high confidence due to:
    // - Long detailed response (>500 chars)
    // - Structured format with numbered lists
    // - Code examples
    // - Game development terms (canvas, sprite, collision, fps)
    expect(responseBody.data.confidence).toBeGreaterThan(0.8);
  });

  it('handles malformed request bodies gracefully', async () => {
    const event = {
      httpMethod: 'POST',
      path: '/api/amazon-q/query',
      headers: { 'Content-Type': 'application/json' },
      body: 'invalid json{'
    };

    const result = await handler(event, mockContext);

    expect(result.statusCode).toBe(200); // Should return fallback response
    const responseBody = JSON.parse(result.body);
    expect(responseBody.success).toBe(true);
    expect(responseBody.data.fallback).toBe(true);
  });

  it('generates unique client tokens', async () => {
    const mockQResponse = {
      systemMessage: 'Test response',
      conversationId: 'conv-token-test',
      systemMessageId: 'msg-token-test',
      sourceAttributions: []
    };

    mockSend.mockResolvedValueOnce(mockQResponse);

    const event = {
      httpMethod: 'POST',
      path: '/api/amazon-q/query',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question: 'Test question',
        context: { sessionId: 'session-token-test' }
      })
    };

    await handler(event, mockContext);

    expect(mockSend).toHaveBeenCalledTimes(1);
    const callArgs = mockSend.mock.calls[0][0];
    const clientToken = callArgs.params.clientToken;
    
    expect(clientToken).toMatch(/^ai-game-gen-\d+-[a-z0-9]+$/);
  });
});