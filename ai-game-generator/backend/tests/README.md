# Deployed API Testing Suite

This test suite **tests your actual deployed API endpoints** - hitting your real AWS Lambda functions through API Gateway.

## 🎯 What Gets Tested

### **✅ API Endpoint Tests** (`tests/unit/agents.test.js`)
- **POST /games**: Game generation endpoint
- **GET /games**: List all games endpoint
- **GET /games/{gameId}**: Get specific game endpoint
- **PUT /games/{gameId}**: Update game endpoint
- **GET /sessions/{sessionId}**: Session management endpoint

## 🚀 Running Tests

### **Prerequisites**
1. **Deploy your backend first:**
   ```bash
   npm run build
   npm run deploy
   ```

2. **Configure API endpoints:**
   ```bash
   # Copy environment template
   cp .env.example .env
   
   # Update .env with your deployed API Gateway URLs
   API_GATEWAY_URL=https://your-actual-api-id.execute-api.us-east-1.amazonaws.com/prod
   WEBSOCKET_URL=wss://your-actual-websocket-id.execute-api.us-east-1.amazonaws.com/prod
   ```

### **Run All Tests**
```bash
npm test
```

### **Run API Tests**
```bash
npm run test:api         # API endpoint tests only
```

### **Watch Mode (for development)**
```bash
npm run test:watch
```

## 📊 Test Results

The tests will show you:
- ✅ **Which API endpoints work correctly**
- ❌ **Which endpoints have issues or errors**
- ⏱️ **Response times and performance**
- 🔗 **End-to-end workflow success**
- 🐛 **Specific API error details**

## 🔧 Test Configuration

### **Real Services Tested**
- ✅ **Your deployed Lambda functions**
- ✅ **API Gateway routing**
- ✅ **WebSocket connections**
- ✅ **AWS service integrations**
- ✅ **Error handling and responses**

### **What's NOT Mocked**
- ❌ No mocked AWS services
- ❌ No fake responses
- ❌ No simulated data
- ✅ **Tests hit your actual deployed endpoints**

## 🐛 Debugging Failed Tests

### **Check Test Output**
```bash
npm test -- --reporter=verbose
```

### **Run Single Test File**
```bash
npx vitest tests/unit/agents.test.js
```

### **Debug Mode**
```bash
npx vitest --inspect-brk tests/unit/agents.test.js
```

## 📝 Adding New Tests

### **Unit Test Example**
```javascript
import { describe, it, expect } from 'vitest';
import { YourAgent } from '../../dist/agents/YourAgent.js';

describe('YourAgent', () => {
  it('should do something', async () => {
    const agent = new YourAgent();
    const result = await agent.process(input, context);
    expect(result.success).toBe(true);
  });
});
```

### **Integration Test Example**
```javascript
import { handler } from '../../dist/lambda/your-function/index.js';

it('should handle API request', async () => {
  const event = createMockEvent({
    body: JSON.stringify({ test: 'data' })
  });
  const result = await handler(event, createMockContext());
  expect(result.statusCode).toBe(200);
});
```

## 🔍 What Makes This Different

### **❌ Unit/Mock Tests**
- Fake AWS responses
- Mocked services
- No real deployment testing

### **✅ Deployed API Testing (this suite)**
- Tests your actual deployed endpoints
- Tests your actual AWS Lambda functions
- Tests your actual API Gateway routing
- Tests your actual error responses
- Tests your actual performance

## 🎯 Test Coverage Goals

- **Unit Tests**: 80%+ coverage of core logic
- **Integration Tests**: All Lambda handlers tested
- **E2E Tests**: Critical user workflows covered
- **Error Scenarios**: Edge cases and failures tested

## 🚨 Common Issues

### **"Module not found" errors**
- Run `npm run build` first
- Check that dist/ folder exists

### **AWS SDK errors**
- Tests use mocked AWS services
- Check that mocks are properly configured

### **Timeout errors**
- Increase timeout in vitest.config.js
- Check for infinite loops in your code

### **Memory issues**
- Large test suites may need more memory
- Run tests in smaller batches if needed