// Test setup for Jest
// This file is run before each test file

// Set up environment variables for testing
process.env.BEDROCK_REGION = 'us-east-1';
process.env.AWS_REGION = 'us-east-1';
process.env.GAME_STORAGE_BUCKET = 'test-game-storage-bucket';

// Global type declarations
declare global {
  var createMockGameCode: () => any;
  var createMockTestResult: () => any;
}

// Export to make this a module
export {};

// Mock AWS SDK clients for unit tests
jest.mock('@aws-sdk/client-bedrock-runtime', () => ({
  BedrockRuntimeClient: jest.fn().mockImplementation(() => ({
    send: jest.fn().mockResolvedValue({
      body: new TextEncoder().encode(JSON.stringify({
        content: [{
          text: JSON.stringify({
            errorType: 'syntax',
            rootCause: 'Test error analysis',
            impact: 'medium',
            fixComplexity: 'simple',
            suggestedFixes: ['Test fix suggestion'],
            relatedErrors: []
          })
        }]
      }))
    })
  })),
  InvokeModelCommand: jest.fn()
}));

jest.mock('@aws-sdk/client-s3', () => ({
  S3Client: jest.fn().mockImplementation(() => ({
    send: jest.fn().mockResolvedValue({
      Body: {
        transformToString: jest.fn().mockResolvedValue('{"test": "data"}')
      }
    })
  })),
  GetObjectCommand: jest.fn(),
  PutObjectCommand: jest.fn()
}));

// Increase timeout for integration tests
jest.setTimeout(60000);

// Global test utilities
(global as any).createMockGameCode = () => ({
  html: '<canvas id="gameCanvas" width="800" height="600"></canvas>',
  css: 'canvas { display: block; margin: 0 auto; }',
  javascript: `
    const canvas = document.getElementById('gameCanvas');
    const ctx = canvas.getContext('2d');
    
    function gameLoop() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = 'blue';
      ctx.fillRect(100, 100, 50, 50);
      requestAnimationFrame(gameLoop);
    }
    
    gameLoop();
  `
});

(global as any).createMockTestResult = () => ({
  passed: true,
  errors: [],
  performance: {
    frameRate: 60,
    memoryUsage: 1000000,
    loadTime: 500,
    renderTime: 16,
    inputLatency: 10
  },
  controlsValidation: [],
  playabilityScore: 85,
  testDuration: 2000,
  timestamp: new Date()
});

// Console log filtering for cleaner test output
const originalConsoleLog = console.log;
const originalConsoleError = console.error;

console.log = (...args) => {
  // Filter out Puppeteer and other verbose logs during testing
  const message = args.join(' ');
  if (message.includes('DevTools') || message.includes('Puppeteer')) {
    return;
  }
  originalConsoleLog.apply(console, args);
};

console.error = (...args) => {
  // Allow error logs but filter out expected test errors
  const message = args.join(' ');
  if (message.includes('Test execution error') && process.env.NODE_ENV === 'test') {
    return;
  }
  originalConsoleError.apply(console, args);
};