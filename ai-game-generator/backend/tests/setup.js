import { vi } from 'vitest';
import dotenv from 'dotenv';

// Load environment variables from .env file
dotenv.config();

// Global test setup
console.log('🧪 Setting up test environment...');
console.log(`📡 API Gateway URL: ${process.env.API_GATEWAY_URL || 'Not configured'}`);
console.log(`🔌 WebSocket URL: ${process.env.WEBSOCKET_URL || 'Not configured'}`);

// Ensure required environment variables
if (!process.env.AWS_REGION) process.env.AWS_REGION = 'us-east-1';
if (!process.env.BEDROCK_REGION) process.env.BEDROCK_REGION = 'us-east-1';
process.env.NODE_ENV = 'test';

// Disable axios request/response interceptors to avoid serialization issues
process.env.AXIOS_DISABLE_INTERCEPTORS = 'true';

// Global mocks that apply to all tests
vi.mock('puppeteer', () => ({
    default: {
        launch: vi.fn().mockResolvedValue({
            newPage: vi.fn().mockResolvedValue({
                goto: vi.fn(),
                evaluate: vi.fn().mockResolvedValue(true),
                close: vi.fn()
            }),
            close: vi.fn()
        })
    }
}));

// Mock console methods for cleaner test output
const originalConsoleError = console.error;
console.error = (...args) => {
    // Only show errors that aren't expected test errors
    if (!args[0]?.toString().includes('Mock') && !args[0]?.toString().includes('Test')) {
        originalConsoleError(...args);
    }
};

// Global test utilities
global.createMockEvent = (overrides = {}) => ({
    httpMethod: 'POST',
    resource: '/test',
    body: null,
    headers: {},
    pathParameters: null,
    queryStringParameters: null,
    requestContext: {
        requestId: 'test-request-id',
        stage: 'test'
    },
    ...overrides
});

global.createMockContext = (overrides = {}) => ({
    getRemainingTimeInMillis: () => 30000,
    functionName: 'test-function',
    functionVersion: '1',
    invokedFunctionArn: 'arn:aws:lambda:us-east-1:123456789012:function:test',
    memoryLimitInMB: '128',
    awsRequestId: 'test-request-id',
    ...overrides
});

console.log('✅ Test environment setup complete');