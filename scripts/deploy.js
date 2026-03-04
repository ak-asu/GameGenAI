#!/usr/bin/env node

/**
 * Unified Deployment Script for AI Game Generator
 * Consolidates all deployment operations into a single command
 */

import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load deployment configuration
const config = JSON.parse(fs.readFileSync(path.join(__dirname, '../deployment-config.json'), 'utf8'));

// Parse command line arguments
const args = process.argv.slice(2);
const infrastructureOnly = args.includes('--infrastructure-only');
const backendOnly = args.includes('--backend-only');
const frontendOnly = args.includes('--frontend-only');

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
  log(`Executing: ${command}`, 'cyan');
  try {
    return execSync(command, { stdio: 'inherit', ...options });
  } catch (error) {
    log(`Error executing: ${command}`, 'red');
    throw error;
  }
}

function checkPrerequisites() {
  log('🔍 Checking prerequisites...', 'blue');
  
  try {
    exec('aws sts get-caller-identity', { stdio: 'pipe' });
    log('✅ AWS CLI configured', 'green');
  } catch {
    log('❌ AWS CLI not configured. Run: aws configure', 'red');
    process.exit(1);
  }

  try {
    exec('terraform version', { stdio: 'pipe' });
    log('✅ Terraform available', 'green');
  } catch {
    log('❌ Terraform not installed', 'red');
    process.exit(1);
  }

  try {
    exec('npm --version', { stdio: 'pipe' });
    log('✅ npm available', 'green');
  } catch {
    log('❌ npm not installed', 'red');
    process.exit(1);
  }
}

function deployInfrastructure() {
  log('🏗️ Deploying infrastructure...', 'blue');
  
  process.chdir(path.join(__dirname, '../terraform'));
  
  exec('terraform init');
  exec(`terraform plan -var-file="environments/prod.tfvars" -out=tfplan`);
  exec('terraform apply tfplan');
  
  log('✅ Infrastructure deployed', 'green');
  process.chdir(path.join(__dirname, '..'));
}

function deployBackend() {
  log('🚀 Deploying backend services...', 'blue');
  
  // Setup permissions if needed
  setupPermissions();
  
  // Deploy CDK stack
  process.chdir(path.join(__dirname, '../ai-game-generator/backend'));
  
  if (!fs.existsSync('node_modules')) {
    log('Installing backend dependencies...', 'yellow');
    exec('npm install');
  }
  
  exec('npm run build');
  exec('npx cdk deploy --all --require-approval never');
  
  // Deploy Lambda functions with integrated functionality
  deployLambdaFunctions();
  
  // Setup AWS services
  setupAWSServices();
  
  log('✅ Backend deployed', 'green');
  process.chdir(path.join(__dirname, '..'));
}

function setupPermissions() {
  log('🔐 Setting up deployment permissions...', 'blue');
  
  exec(`node ${path.join(__dirname, 'setup-aws-services.js')} --permissions-only`);
}

function deployLambdaFunctions() {
  log('📦 Deploying Lambda functions...', 'blue');
  
  process.chdir(path.join(__dirname, '../lambda'));
  
  if (!fs.existsSync('node_modules')) {
    log('Installing Lambda dependencies...', 'yellow');
    exec('npm install --production');
  }
  
  // Create deployment package
  log('Creating Lambda deployment package...', 'yellow');
  
  if (fs.existsSync('enhanced-agent-orchestrator.zip')) {
    fs.unlinkSync('enhanced-agent-orchestrator.zip');
  }
  
  exec('zip -r enhanced-agent-orchestrator.zip enhanced-agent-orchestrator-consolidated.js nova-model-service.js sagemaker-service.js package.json node_modules/ -x "*.zip" "__tests__/*" "*.sh" "*.md"');
  
  // Deploy or update function
  const functionName = config.lambda.functions['agent-orchestrator'].name;
  
  try {
    // Try to update existing function
    exec(`aws lambda update-function-code --function-name ${functionName} --zip-file fileb://enhanced-agent-orchestrator.zip --region ${config.aws.region}`);
    log(`✅ Updated Lambda function: ${functionName}`, 'green');
  } catch (error) {
    log(`⚠️ Function ${functionName} may not exist, will be created by CDK`, 'yellow');
  }
  
  // Update environment variables
  const envVars = JSON.stringify({ Variables: config.lambda.environment });
  fs.writeFileSync('/tmp/lambda-env.json', envVars);
  
  try {
    exec(`aws lambda update-function-configuration --function-name ${functionName} --environment file:///tmp/lambda-env.json --region ${config.aws.region}`);
    exec(`aws lambda update-function-configuration --function-name ${functionName} --tracing-config Mode=Active --region ${config.aws.region}`);
    log(`✅ Updated function configuration: ${functionName}`, 'green');
  } catch (error) {
    log(`⚠️ Could not update function configuration (may not exist yet)`, 'yellow');
  }
  
  // Setup monitoring
  setupLambdaMonitoring();
  
  // Cleanup
  if (fs.existsSync('enhanced-agent-orchestrator.zip')) {
    fs.unlinkSync('enhanced-agent-orchestrator.zip');
  }
  
  process.chdir(path.join(__dirname, '..'));
}

function setupLambdaMonitoring() {
  log('📊 Setting up Lambda monitoring...', 'blue');
  
  const accountId = exec('aws sts get-caller-identity --query Account --output text', { stdio: 'pipe' }).toString().trim();
  
  // Create SNS topic for alerts
  try {
    const snsTopicArn = exec(`aws sns create-topic --name ai-game-generator-alerts --region ${config.aws.region} --query TopicArn --output text`, { stdio: 'pipe' }).toString().trim();
    
    // Create log groups and set retention
    const logGroups = [
      '/aws/lambda/enhanced-agent-orchestrator',
      '/aws/lambda/bedrock-agent-integration',
      '/aws/lambda/amazon-q-integration'
    ];
    
    logGroups.forEach(logGroup => {
      try {
        exec(`aws logs create-log-group --log-group-name "${logGroup}" --region ${config.aws.region}`, { stdio: 'pipe' });
        exec(`aws logs put-retention-policy --log-group-name "${logGroup}" --retention-in-days 14 --region ${config.aws.region}`, { stdio: 'pipe' });
      } catch (error) {
        // Log group may already exist
      }
    });
    
    // Create metric filters and alarms
    try {
      exec(`aws logs put-metric-filter --log-group-name "/aws/lambda/enhanced-agent-orchestrator" --filter-name "ErrorCount" --filter-pattern '[timestamp, requestId, level="ERROR", ...]' --metric-transformations metricName=LambdaErrors,metricNamespace=AIGameGenerator/Lambda,metricValue=1,defaultValue=0 --region ${config.aws.region}`, { stdio: 'pipe' });
      
      exec(`aws cloudwatch put-metric-alarm --alarm-name "AIGameGenerator-Lambda-HighErrorRate" --alarm-description "High error rate in Lambda functions" --metric-name "LambdaErrors" --namespace "AIGameGenerator/Lambda" --statistic "Sum" --period 300 --evaluation-periods 2 --threshold 5 --comparison-operator "GreaterThanThreshold" --alarm-actions "${snsTopicArn}" --region ${config.aws.region}`, { stdio: 'pipe' });
      
      log('✅ Lambda monitoring configured', 'green');
    } catch (error) {
      log('⚠️ Some monitoring components may already exist', 'yellow');
    }
  } catch (error) {
    log('⚠️ Could not setup monitoring, continuing...', 'yellow');
  }
}

function setupAWSServices() {
  log('⚙️ Setting up AWS services...', 'blue');
  
  // Setup Glue infrastructure
  setupGlueInfrastructure();
  
  // Fix SageMaker endpoints if needed
  fixSageMakerEndpoints();
  
  log('✅ AWS services configured', 'green');
}

function setupGlueInfrastructure() {
  log('🔧 Setting up AWS Glue infrastructure...', 'blue');
  
  exec(`node ${path.join(__dirname, 'setup-aws-services.js')} --glue-only`);
}

function fixSageMakerEndpoints() {
  log('🔧 Checking SageMaker endpoints...', 'blue');
  
  exec(`node ${path.join(__dirname, 'setup-aws-services.js')} --sagemaker-only`);
}

function deployFrontend() {
  log('🌐 Deploying frontend...', 'blue');
  
  process.chdir(path.join(__dirname, '../ai-game-generator'));
  
  if (!fs.existsSync('node_modules')) {
    log('Installing frontend dependencies...', 'yellow');
    exec('npm install');
  }
  
  exec('npm run build');
  
  // Deploy to S3
  exec(`aws s3 sync dist/ s3://${config.frontend.s3_bucket}/ --delete --region ${config.aws.region}`);
  
  // Invalidate CloudFront
  exec(`aws cloudfront create-invalidation --distribution-id ${config.frontend.cloudfront_distribution} --paths "/*"`);
  
  log('✅ Frontend deployed', 'green');
  process.chdir(path.join(__dirname, '..'));
}

function setupMonitoring() {
  log('📊 Setting up monitoring...', 'blue');
  
  exec(`node ${path.join(__dirname, 'setup-aws-services.js')} --monitoring-only`);
  
  log('✅ Monitoring configured', 'green');
}

function main() {
  log('🚀 AI Game Generator Deployment', 'cyan');
  log('================================', 'cyan');
  
  checkPrerequisites();
  
  if (infrastructureOnly) {
    deployInfrastructure();
  } else if (backendOnly) {
    deployBackend();
  } else if (frontendOnly) {
    deployFrontend();
  } else {
    // Full deployment - deploy backend first to create Lambda functions
    deployBackend();
    deployInfrastructure();
    deployFrontend();
    setupMonitoring();
  }
  
  log('🎉 Deployment completed successfully!', 'green');
  log(`Frontend: https://${config.frontend.cloudfront_distribution}.cloudfront.net`, 'cyan');
  log(`API: ${config.lambda.environment.API_GATEWAY_URL}`, 'cyan');
  log(`WebSocket: ${config.lambda.environment.WEBSOCKET_URL}`, 'cyan');
}

// Run main function if this is the entry point
if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}

export { main, deployInfrastructure, deployBackend, deployFrontend };