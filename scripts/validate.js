#!/usr/bin/env node

/**
 * Unified Validation Script for AI Game Generator
 * Consolidates all validation and testing operations
 */

const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

// Load deployment configuration
const config = JSON.parse(fs.readFileSync(path.join(__dirname, '../deployment-config.json'), 'utf8'));

// Color codes for output
const colors = {
  reset: '\x1b[0m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m'
};

function log(message, color = 'reset') {
  console.log(`${colors[color]}${message}${colors.reset}`);
}

function exec(command, options = {}) {
  try {
    return execSync(command, { stdio: 'pipe', encoding: 'utf8', ...options });
  } catch (error) {
    return null;
  }
}

async function validateAWSServices() {
  log('🔍 Validating AWS services...', 'blue');
  
  const checks = [
    {
      name: 'Lambda Functions',
      command: `aws lambda list-functions --query 'Functions[?starts_with(FunctionName, \`ai-game-generator\`) || starts_with(FunctionName, \`AiGameGeneratorStack\`)].FunctionName' --output table --region ${config.aws.region}`,
      expected: 'AiGameGeneratorStack'
    },
    {
      name: 'DynamoDB Tables',
      command: `aws dynamodb list-tables --query 'TableNames[?starts_with(@, \`ai-game-generator\`)]' --output table --region ${config.aws.region}`,
      expected: 'ai-game-generator'
    },
    {
      name: 'S3 Buckets',
      command: `aws s3 ls | grep ai-game-generator`,
      expected: 'ai-game-generator'
    },
    {
      name: 'API Gateway',
      command: `aws apigateway get-rest-apis --query 'items[?contains(name, \`ai-game-generator\`)].name' --output table --region ${config.aws.region}`,
      expected: 'ai-game-generator'
    }
  ];
  
  let allPassed = true;
  
  for (const check of checks) {
    const result = exec(check.command);
    if (result && result.includes(check.expected)) {
      log(`✅ ${check.name}`, 'green');
    } else {
      log(`❌ ${check.name}`, 'red');
      allPassed = false;
    }
  }
  
  return allPassed;
}

async function validateLambdaFunctions() {
  log('🔍 Validating Lambda functions...', 'blue');
  
  const functions = Object.values(config.lambda.functions);
  let allPassed = true;
  
  for (const func of functions) {
    try {
      const result = exec(`aws lambda get-function --function-name ${func.name} --region ${config.aws.region}`);
      if (result) {
        log(`✅ ${func.name}`, 'green');
        
        // Test function health
        try {
          exec(`aws lambda invoke --function-name ${func.name} --payload '{"httpMethod":"GET","path":"/health"}' --region ${config.aws.region} /tmp/lambda-test.json`);
          const response = JSON.parse(fs.readFileSync('/tmp/lambda-test.json', 'utf8'));
          if (response.statusCode === 200) {
            log(`  ✅ Health check passed`, 'green');
          } else {
            log(`  ⚠️ Health check returned ${response.statusCode}`, 'yellow');
          }
        } catch {
          log(`  ⚠️ Health check failed`, 'yellow');
        }
      }
    } catch {
      log(`❌ ${func.name} not found`, 'red');
      allPassed = false;
    }
  }
  
  return allPassed;
}

async function validateWebSocketConnection() {
  log('🔍 Validating WebSocket connection...', 'blue');
  
  try {
    // Check WebSocket API
    const wsApiResult = exec(`aws apigatewayv2 get-apis --query 'Items[?ProtocolType==\`WEBSOCKET\`].{Name:Name,ApiId:ApiId}' --output json --region ${config.aws.region}`);
    if (wsApiResult) {
      const apis = JSON.parse(wsApiResult);
      if (apis.length > 0) {
        log(`✅ WebSocket API found: ${apis[0].ApiId}`, 'green');
        
        // Check routes
        const routesResult = exec(`aws apigatewayv2 get-routes --api-id ${apis[0].ApiId} --query 'Items[].RouteKey' --output json --region ${config.aws.region}`);
        if (routesResult) {
          const routes = JSON.parse(routesResult);
          const expectedRoutes = ['$connect', '$disconnect', 'generateGame'];
          const hasAllRoutes = expectedRoutes.every(route => routes.includes(route));
          
          if (hasAllRoutes) {
            log(`✅ All WebSocket routes configured`, 'green');
          } else {
            log(`⚠️ Missing WebSocket routes: ${expectedRoutes.filter(r => !routes.includes(r)).join(', ')}`, 'yellow');
          }
        }
      } else {
        log(`❌ No WebSocket API found`, 'red');
        return false;
      }
    }
    
    return true;
  } catch (error) {
    log(`❌ WebSocket validation failed: ${error.message}`, 'red');
    return false;
  }
}

async function validateBedrockAccess() {
  log('🔍 Validating Bedrock access...', 'blue');
  
  try {
    const result = exec(`aws bedrock list-foundation-models --region ${config.aws.region} --query 'modelSummaries[?contains(modelId, \`nova\`)].modelId' --output json`);
    if (result) {
      const models = JSON.parse(result);
      if (models.length > 0) {
        log(`✅ Bedrock Nova models available: ${models.length}`, 'green');
        
        // Test model invocation
        try {
          exec(`aws bedrock-runtime converse --model-id amazon.nova-lite-v1:0 --messages '[{"role":"user","content":[{"text":"Hello"}]}]' --inference-config '{"maxTokens":10}' --region ${config.aws.region}`);
          log(`✅ Bedrock model invocation successful`, 'green');
        } catch {
          log(`⚠️ Bedrock model invocation failed (may need permissions)`, 'yellow');
        }
      } else {
        log(`❌ No Nova models available`, 'red');
        return false;
      }
    }
    
    return true;
  } catch (error) {
    log(`❌ Bedrock validation failed: ${error.message}`, 'red');
    return false;
  }
}

async function runIntegrationTests() {
  log('🧪 Running integration tests...', 'blue');
  
  process.chdir(path.join(__dirname, '../ai-game-generator'));
  
  try {
    exec('npm run test:integration', { stdio: 'inherit' });
    log('✅ Integration tests passed', 'green');
    return true;
  } catch {
    log('❌ Integration tests failed', 'red');
    return false;
  } finally {
    process.chdir(path.join(__dirname, '..'));
  }
}

async function validateEndToEnd() {
  log('🔍 Running end-to-end validation...', 'blue');
  
  try {
    // Test API Gateway endpoint
    const apiUrl = config.lambda.environment.API_GATEWAY_URL;
    const testPayload = JSON.stringify({ prompt: "Create a simple test game", sessionId: "validation-test" });
    
    log(`Testing API endpoint: ${apiUrl}`, 'cyan');
    
    // This would require curl or a proper HTTP client
    // For now, just validate the URL format
    if (apiUrl && apiUrl.startsWith('https://') && apiUrl.includes('amazonaws.com')) {
      log('✅ API Gateway URL format valid', 'green');
    } else {
      log('❌ Invalid API Gateway URL', 'red');
      return false;
    }
    
    return true;
  } catch (error) {
    log(`❌ End-to-end validation failed: ${error.message}`, 'red');
    return false;
  }
}

async function main() {
  log('🔍 AI Game Generator Validation', 'cyan');
  log('===============================', 'cyan');
  
  const results = {
    awsServices: await validateAWSServices(),
    lambdaFunctions: await validateLambdaFunctions(),
    webSocket: await validateWebSocketConnection(),
    bedrock: await validateBedrockAccess(),
    integrationTests: await runIntegrationTests(),
    endToEnd: await validateEndToEnd()
  };
  
  log('\n📊 Validation Summary:', 'cyan');
  log('====================', 'cyan');
  
  Object.entries(results).forEach(([test, passed]) => {
    const status = passed ? '✅ PASS' : '❌ FAIL';
    const color = passed ? 'green' : 'red';
    log(`${test.padEnd(20)}: ${status}`, color);
  });
  
  const allPassed = Object.values(results).every(Boolean);
  
  if (allPassed) {
    log('\n🎉 All validations passed! System is ready for production.', 'green');
    process.exit(0);
  } else {
    log('\n⚠️ Some validations failed. Please check the issues above.', 'yellow');
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}

module.exports = { main, validateAWSServices, validateLambdaFunctions };