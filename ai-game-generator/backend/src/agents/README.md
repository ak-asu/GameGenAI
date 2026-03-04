# Test/Debug Agent Documentation

## Overview

The Test/Debug Agent is a comprehensive testing and debugging system for AI-generated games. It provides automated validation, error detection, and iterative debugging capabilities using headless browser testing and AI-powered error analysis.

## Architecture

### Core Components

1. **TestDebugAgent**: Main testing agent that validates game code
2. **IterativeDebugger**: Orchestrates multiple debugging iterations
3. **Types**: TypeScript interfaces for all data structures
4. **Lambda Integration**: AWS Lambda function for serverless execution

### Key Features

- **Syntax Validation**: Checks HTML, CSS, and JavaScript for syntax errors
- **Runtime Testing**: Executes games in headless browser environment
- **Performance Monitoring**: Measures frame rate, memory usage, and load times
- **Control Validation**: Tests keyboard input responsiveness
- **Gameplay Simulation**: Automated gameplay testing with input injection
- **Error Analysis**: AI-powered error analysis using Amazon Nova Lite
- **Iterative Debugging**: Automatic bug fixing with Code Generation Agent
- **Comprehensive Reporting**: Detailed test results and debug reports

## Usage

### Basic Testing

```typescript
import { TestDebugAgent } from './TestDebugAgent';
import { GameCode } from './types';

const agent = new TestDebugAgent('us-east-1');
await agent.initialize();

const gameCode: GameCode = {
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
};

const testResult = await agent.runTests(gameCode);
console.log('Test Result:', testResult);

await agent.cleanup();
```

### Iterative Debugging

```typescript
import { IterativeDebugger, CodeGenerationAgent } from './IterativeDebugger';

const debugger = new IterativeDebugger(agent, 5); // Max 5 iterations

const session = await debugger.startDebugSession(
  'debug-session-1',
  gameCode,
  codeGenerationAgent
);

const report = await debugger.generateDebugReport('debug-session-1');
console.log('Debug Report:', report);
```

### Lambda Integration

```typescript
// POST /test
{
  "gameId": "game-123",
  "gameCode": { /* GameCode object */ },
  "sessionId": "session-456",
  "iterativeDebugging": true,
  "maxIterations": 3
}

// Response
{
  "gameId": "game-123",
  "testResult": { /* TestResult object */ },
  "debugSession": {
    "sessionId": "session-456-debug",
    "status": "completed",
    "iterations": 2,
    "finalScore": 85
  },
  "status": "completed"
}
```

## Test Types

### 1. Syntax Validation

Validates code syntax before execution:

- **HTML**: Checks for required canvas element
- **CSS**: Basic syntax validation
- **JavaScript**: Syntax error detection using safe evaluation

### 2. Runtime Testing

Executes games in headless browser:

- **Error Monitoring**: Captures runtime exceptions
- **Performance Metrics**: Measures FPS, memory usage, load time
- **Execution Validation**: Ensures game runs without crashes

### 3. Control Validation

Tests keyboard input handling:

- **Standard Keys**: Arrow keys, WASD, Space
- **Response Time**: Measures input latency
- **Functionality**: Verifies game responds to input

### 4. Gameplay Simulation

Automated gameplay testing:

- **Input Injection**: Simulates user keyboard input
- **State Monitoring**: Tracks game state changes
- **Objective Testing**: Validates game mechanics
- **Crash Detection**: Identifies runtime failures

## Error Analysis

### Error Categories

1. **Syntax Errors**: Code syntax issues
2. **Runtime Errors**: Execution failures
3. **Logic Errors**: Game logic problems
4. **Performance Issues**: Poor performance metrics

### AI-Powered Analysis

Uses Amazon Nova Lite for:

- **Root Cause Analysis**: Identifies underlying issues
- **Impact Assessment**: Evaluates error severity
- **Fix Suggestions**: Provides repair recommendations
- **Pattern Recognition**: Identifies related error types

### Fallback Analysis

Rule-based analysis when AI fails:

- **Pattern Matching**: Common error patterns
- **Template Fixes**: Standard repair templates
- **Heuristic Analysis**: Basic error categorization

## Performance Metrics

### Measured Values

- **Frame Rate**: Frames per second during gameplay
- **Memory Usage**: JavaScript heap memory consumption
- **Load Time**: Time to initialize game
- **Render Time**: Time per frame render
- **Input Latency**: Keyboard response time

### Thresholds

Default performance thresholds:

```typescript
{
  minFrameRate: 30,        // Minimum acceptable FPS
  maxMemoryUsage: 100MB,   // Maximum memory usage
  maxLoadTime: 5000ms      // Maximum load time
}
```

## Playability Scoring

### Scoring Algorithm

Base score: 100 points

**Deductions:**
- Critical errors: -25 points each
- High severity errors: -15 points each
- Medium severity errors: -10 points each
- Low severity errors: -5 points each
- Poor performance: -20 points
- Slow loading: -15 points
- Control failures: -5 points each
- Crashes: -10 points each

### Score Interpretation

- **90-100**: Excellent game quality
- **70-89**: Good game quality
- **50-69**: Acceptable with minor issues
- **30-49**: Poor quality, needs fixes
- **0-29**: Unplayable, major issues

## Configuration

### Test Configuration

```typescript
interface TestConfiguration {
  timeout: number;                    // Test timeout (ms)
  maxRetries: number;                // Maximum retry attempts
  performanceThresholds: {
    minFrameRate: number;            // Minimum FPS
    maxMemoryUsage: number;          // Max memory (bytes)
    maxLoadTime: number;             // Max load time (ms)
  };
  controlTests: {
    keys: string[];                  // Keys to test
    responseTimeThreshold: number;   // Max response time (ms)
  };
  gameplayTests: {
    duration: number;                // Test duration (ms)
    objectives: string[];            // Test objectives
  };
}
```

### Default Configuration

```typescript
{
  timeout: 30000,
  maxRetries: 3,
  performanceThresholds: {
    minFrameRate: 30,
    maxMemoryUsage: 100 * 1024 * 1024, // 100MB
    maxLoadTime: 5000
  },
  controlTests: {
    keys: ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space'],
    responseTimeThreshold: 100
  },
  gameplayTests: {
    duration: 30000, // 30 seconds
    objectives: ['start_game', 'player_movement', 'game_mechanics', 'score_system']
  }
}
```

## Error Handling

### Graceful Degradation

- **Browser Failures**: Fallback to syntax-only validation
- **AI Service Failures**: Use rule-based error analysis
- **Timeout Handling**: Partial results with timeout indicators
- **Memory Issues**: Automatic cleanup and resource management

### Recovery Strategies

1. **Retry Logic**: Automatic retries for transient failures
2. **Fallback Methods**: Alternative testing approaches
3. **Partial Results**: Return available data on partial failures
4. **Error Reporting**: Detailed error context and stack traces

## Testing Framework

### Unit Tests

- **TestDebugAgent.test.ts**: Core agent functionality
- **IterativeDebugger.test.ts**: Debugging workflow
- **Types validation**: Data structure validation

### Integration Tests

- **TestDebugAgent.integration.test.ts**: End-to-end testing
- **Real browser testing**: Actual Puppeteer execution
- **Performance validation**: Real performance measurements

### Test Commands

```bash
# Run all tests
npm test

# Run unit tests only
npm test -- --testPathPattern="\.test\.ts$"

# Run integration tests only
npm test -- --testPathPattern="\.integration\.test\.ts$"

# Run with coverage
npm test -- --coverage

# Run specific test file
npm test TestDebugAgent.test.ts
```

## Deployment

### AWS Lambda

The TestDebugAgent is deployed as an AWS Lambda function:

- **Runtime**: Node.js 18.x
- **Memory**: 1024MB (for Puppeteer)
- **Timeout**: 5 minutes
- **Environment Variables**:
  - `BEDROCK_REGION`: AWS Bedrock region
  - `GAME_STORAGE_BUCKET`: S3 bucket for results

### Dependencies

- **Puppeteer**: Headless browser automation
- **AWS SDK**: Bedrock and S3 integration
- **TypeScript**: Type safety and development

### Infrastructure

```typescript
// CDK Stack configuration
const testDebugLambda = new Function(this, 'TestDebugAgent', {
  runtime: Runtime.NODEJS_18_X,
  handler: 'index.handler',
  code: Code.fromAsset('src/lambda/test-debug-agent'),
  memorySize: 1024,
  timeout: Duration.minutes(5),
  environment: {
    BEDROCK_REGION: 'us-east-1',
    GAME_STORAGE_BUCKET: gameStorageBucket.bucketName
  }
});
```

## Monitoring and Observability

### CloudWatch Metrics

- **Test Execution Time**: Duration of test runs
- **Success Rate**: Percentage of successful tests
- **Error Rate**: Frequency of test failures
- **Performance Scores**: Distribution of playability scores

### Logging

- **Structured Logging**: JSON-formatted log entries
- **Error Context**: Detailed error information
- **Performance Data**: Timing and resource usage
- **Debug Information**: Test execution details

### Alerting

- **High Error Rate**: Alert on test failure spikes
- **Performance Degradation**: Alert on slow test execution
- **Resource Usage**: Alert on memory/CPU issues
- **Service Availability**: Alert on service downtime

## Best Practices

### Game Code Requirements

1. **Canvas Element**: Must include HTML5 canvas
2. **Error Handling**: Implement proper error boundaries
3. **Performance**: Optimize for 60fps gameplay
4. **Controls**: Use standard gaming keys
5. **Initialization**: Proper game startup sequence

### Testing Guidelines

1. **Comprehensive Coverage**: Test all game aspects
2. **Realistic Scenarios**: Simulate actual gameplay
3. **Performance Focus**: Monitor resource usage
4. **Error Recovery**: Handle failures gracefully
5. **Iterative Improvement**: Use debugging feedback

### Development Workflow

1. **Test-Driven**: Write tests before implementation
2. **Continuous Integration**: Automated testing pipeline
3. **Performance Monitoring**: Regular performance checks
4. **Error Analysis**: Learn from failure patterns
5. **Documentation**: Keep documentation updated

## Troubleshooting

### Common Issues

1. **Puppeteer Launch Failures**
   - Check system dependencies
   - Verify memory allocation
   - Review security settings

2. **Test Timeouts**
   - Increase timeout values
   - Optimize game code
   - Check resource usage

3. **AI Service Errors**
   - Verify AWS credentials
   - Check service quotas
   - Review error messages

4. **Performance Issues**
   - Monitor memory usage
   - Check CPU utilization
   - Optimize test scenarios

### Debug Commands

```bash
# Enable debug logging
DEBUG=puppeteer:* npm test

# Run with verbose output
npm test -- --verbose

# Check memory usage
node --inspect-brk test-runner.js

# Profile performance
npm test -- --detectOpenHandles
```

## Future Enhancements

### Planned Features

1. **Visual Testing**: Screenshot comparison
2. **Audio Testing**: Sound validation
3. **Mobile Testing**: Touch input simulation
4. **Multiplayer Testing**: Multi-session validation
5. **A/B Testing**: Variant comparison

### Performance Improvements

1. **Parallel Testing**: Concurrent test execution
2. **Caching**: Result and analysis caching
3. **Optimization**: Faster test execution
4. **Resource Management**: Better memory usage
5. **Scaling**: Auto-scaling capabilities

### Integration Enhancements

1. **CI/CD Integration**: Pipeline integration
2. **Monitoring**: Enhanced observability
3. **Reporting**: Better visualization
4. **APIs**: Extended API surface
5. **Documentation**: Interactive guides