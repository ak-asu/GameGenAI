#!/usr/bin/env node

/**
 * Comprehensive AWS Services Setup Script
 * Consolidates functionality from all specialized scripts
 */

import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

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
    if (options.allowFailure) {
      return null;
    }
    throw error;
  }
}

function setupPermissions() {
  log('🔐 Setting up deployment permissions...', 'blue');
  
  try {
    const accountId = exec('aws sts get-caller-identity --query Account --output text').trim();
    const policyFile = path.join(__dirname, '../terraform/iam-policy-for-deployment.json');
    
    if (!fs.existsSync(policyFile)) {
      log('⚠️ Policy file not found, skipping permission setup', 'yellow');
      return;
    }
    
    // Create policy
    const policyArn = `arn:aws:iam::${accountId}:policy/AIGameGeneratorDeploymentPolicy`;
    
    try {
      exec(`aws iam create-policy --policy-name AIGameGeneratorDeploymentPolicy --policy-document file://${policyFile} --description "Policy for deploying AI Game Generator infrastructure"`);
      log('✅ Created deployment policy', 'green');
    } catch (error) {
      log('⚠️ Policy may already exist', 'yellow');
    }
    
    // Attach to user
    try {
      exec(`aws iam attach-user-policy --user-name ak --policy-arn ${policyArn}`);
      log('✅ Attached policy to user ak', 'green');
    } catch (error) {
      log('⚠️ Policy may already be attached', 'yellow');
    }
    
  } catch (error) {
    log(`❌ Permission setup failed: ${error.message}`, 'red');
  }
}

function setupGlueInfrastructure() {
  log('🔧 Setting up AWS Glue infrastructure...', 'blue');
  
  try {
    const accountId = exec('aws sts get-caller-identity --query Account --output text').trim();
    
    // Create Glue database
    try {
      exec(`aws glue create-database --database-input Name=ai_game_generator_db,Description="Database for AI Game Generator data processing" --region ${config.aws.region}`);
      log('✅ Created Glue database', 'green');
    } catch (error) {
      log('⚠️ Glue database may already exist', 'yellow');
    }
    
    // Create S3 buckets for Glue
    const bucketSuffix = Math.random().toString(36).substring(2, 8);
    const glueScriptsBucket = `ai-game-generator-glue-scripts-${bucketSuffix}`;
    const processedDataBucket = `ai-game-generator-processed-game-data-${bucketSuffix}`;
    
    try {
      exec(`aws s3 mb s3://${glueScriptsBucket} --region ${config.aws.region}`);
      exec(`aws s3 mb s3://${processedDataBucket} --region ${config.aws.region}`);
      
      // Enable versioning
      exec(`aws s3api put-bucket-versioning --bucket ${glueScriptsBucket} --versioning-configuration Status=Enabled`);
      exec(`aws s3api put-bucket-versioning --bucket ${processedDataBucket} --versioning-configuration Status=Enabled`);
      
      log(`✅ Created Glue S3 buckets: ${glueScriptsBucket}, ${processedDataBucket}`, 'green');
    } catch (error) {
      log('⚠️ S3 buckets may already exist', 'yellow');
    }
    
    // Create IAM role for Glue
    const glueRoleName = 'ai-game-generator-glue-job-role';
    
    try {
      const trustPolicy = {
        "Version": "2012-10-17",
        "Statement": [{
          "Effect": "Allow",
          "Principal": { "Service": "glue.amazonaws.com" },
          "Action": "sts:AssumeRole"
        }]
      };
      
      fs.writeFileSync('/tmp/glue-trust-policy.json', JSON.stringify(trustPolicy, null, 2));
      
      exec(`aws iam create-role --role-name ${glueRoleName} --assume-role-policy-document file:///tmp/glue-trust-policy.json`);
      exec(`aws iam attach-role-policy --role-name ${glueRoleName} --policy-arn arn:aws:iam::aws:policy/service-role/AWSGlueServiceRole`);
      
      // Create custom S3 policy
      const s3Policy = {
        "Version": "2012-10-17",
        "Statement": [{
          "Effect": "Allow",
          "Action": ["s3:GetObject", "s3:PutObject", "s3:DeleteObject", "s3:ListBucket"],
          "Resource": [
            `arn:aws:s3:::${glueScriptsBucket}`,
            `arn:aws:s3:::${glueScriptsBucket}/*`,
            `arn:aws:s3:::${processedDataBucket}`,
            `arn:aws:s3:::${processedDataBucket}/*`,
            "arn:aws:s3:::ai-game-generator-*"
          ]
        }]
      };
      
      fs.writeFileSync('/tmp/glue-s3-policy.json', JSON.stringify(s3Policy, null, 2));
      exec(`aws iam put-role-policy --role-name ${glueRoleName} --policy-name ai-game-generator-glue-s3-policy --policy-document file:///tmp/glue-s3-policy.json`);
      
      log('✅ Created Glue IAM role', 'green');
    } catch (error) {
      log('⚠️ Glue IAM role may already exist', 'yellow');
    }
    
    // Create Glue job
    try {
      const glueRoleArn = `arn:aws:iam::${accountId}:role/${glueRoleName}`;
      
      const jobCommand = {
        Name: "glueetl",
        ScriptLocation: `s3://${glueScriptsBucket}/scripts/game-data-processor.py`,
        PythonVersion: "3"
      };
      
      const defaultArguments = {
        "--job-language": "python",
        "--job-bookmark-option": "job-bookmark-enable",
        "--enable-metrics": "true",
        "--enable-continuous-cloudwatch-log": "true",
        "--DATABASE_NAME": "ai_game_generator_db",
        "--S3_INPUT_PATH": `s3://ai-game-generator-game-storage/raw-game-data/`,
        "--S3_OUTPUT_PATH": `s3://${processedDataBucket}/processed/`
      };
      
      exec(`aws glue create-job --name "game-data-processor" --role ${glueRoleArn} --description "Process game data for ML training and analytics" --glue-version "4.0" --command '${JSON.stringify(jobCommand)}' --default-arguments '${JSON.stringify(defaultArguments)}' --execution-property MaxConcurrentRuns=2 --max-retries 1 --timeout 60 --worker-type "G.1X" --number-of-workers 2`);
      
      log('✅ Created Glue job', 'green');
    } catch (error) {
      log('⚠️ Glue job may already exist', 'yellow');
    }
    
    // Cleanup temp files
    try {
      fs.unlinkSync('/tmp/glue-trust-policy.json');
      fs.unlinkSync('/tmp/glue-s3-policy.json');
    } catch (error) {
      // Ignore cleanup errors
    }
    
  } catch (error) {
    log(`❌ Glue setup failed: ${error.message}`, 'red');
  }
}

function setupSageMakerEndpoints() {
  log('🤖 Setting up SageMaker endpoints...', 'blue');
  
  try {
    const qualityEndpoint = 'ai-game-quality-endpoint-v2';
    const engagementEndpoint = 'ai-game-engagement-endpoint-v2';
    
    // Check if endpoints exist
    const endpoints = [qualityEndpoint, engagementEndpoint];
    
    for (const endpoint of endpoints) {
      try {
        const status = exec(`aws sagemaker describe-endpoint --endpoint-name ${endpoint} --region ${config.aws.region} --query 'EndpointStatus' --output text`).trim();
        
        if (status === 'InService') {
          log(`✅ ${endpoint} is in service`, 'green');
        } else {
          log(`⚠️ ${endpoint} status: ${status}`, 'yellow');
        }
      } catch (error) {
        log(`⚠️ ${endpoint} does not exist or needs setup`, 'yellow');
        
        // Create basic endpoint configuration for missing endpoints
        try {
          const timestamp = Date.now();
          const modelName = `${endpoint}-model-${timestamp}`;
          const configName = `${endpoint}-config-${timestamp}`;
          
          // Note: This is a placeholder - actual model deployment requires model artifacts
          log(`ℹ️ ${endpoint} would need model artifacts to be deployed`, 'cyan');
        } catch (createError) {
          log(`⚠️ Could not create ${endpoint}`, 'yellow');
        }
      }
    }
    
  } catch (error) {
    log(`❌ SageMaker setup failed: ${error.message}`, 'red');
  }
}

function setupMonitoring() {
  log('📊 Setting up comprehensive monitoring...', 'blue');
  
  try {
    const accountId = exec('aws sts get-caller-identity --query Account --output text').trim();
    
    // Create SNS topic for alerts
    let snsTopicArn;
    try {
      snsTopicArn = exec(`aws sns create-topic --name ai-game-generator-alerts --region ${config.aws.region} --query TopicArn --output text`).trim();
      log('✅ Created SNS topic for alerts', 'green');
    } catch (error) {
      snsTopicArn = `arn:aws:sns:${config.aws.region}:${accountId}:ai-game-generator-alerts`;
      log('⚠️ SNS topic may already exist', 'yellow');
    }
    
    // Create log groups
    const logGroups = [
      '/aws/lambda/enhanced-agent-orchestrator',
      '/aws/lambda/bedrock-agent-integration',
      '/aws/lambda/amazon-q-integration',
      '/aws/lambda/ai-game-generator-agent-orchestrator'
    ];
    
    logGroups.forEach(logGroup => {
      try {
        exec(`aws logs create-log-group --log-group-name "${logGroup}" --region ${config.aws.region}`);
        exec(`aws logs put-retention-policy --log-group-name "${logGroup}" --retention-in-days ${config.monitoring.log_retention_days} --region ${config.aws.region}`);
      } catch (error) {
        // Log group may already exist
      }
    });
    
    log('✅ Created CloudWatch log groups', 'green');
    
    // Create metric filters
    try {
      exec(`aws logs put-metric-filter --log-group-name "/aws/lambda/enhanced-agent-orchestrator" --filter-name "ErrorCount" --filter-pattern '[timestamp, requestId, level="ERROR", ...]' --metric-transformations metricName=LambdaErrors,metricNamespace=AIGameGenerator/Lambda,metricValue=1,defaultValue=0 --region ${config.aws.region}`);
      
      exec(`aws logs put-metric-filter --log-group-name "/aws/lambda/enhanced-agent-orchestrator" --filter-name "HighProcessingTime" --filter-pattern '[timestamp, requestId, level, message="*processingTime*", processingTime>30000]' --metric-transformations metricName=HighProcessingTime,metricNamespace=AIGameGenerator/Performance,metricValue=1,defaultValue=0 --region ${config.aws.region}`);
      
      log('✅ Created metric filters', 'green');
    } catch (error) {
      log('⚠️ Metric filters may already exist', 'yellow');
    }
    
    // Create alarms
    try {
      exec(`aws cloudwatch put-metric-alarm --alarm-name "AIGameGenerator-Lambda-HighErrorRate" --alarm-description "High error rate in Lambda functions" --metric-name "LambdaErrors" --namespace "AIGameGenerator/Lambda" --statistic "Sum" --period 300 --evaluation-periods 2 --threshold 5 --comparison-operator "GreaterThanThreshold" --alarm-actions "${snsTopicArn}" --region ${config.aws.region}`);
      
      exec(`aws cloudwatch put-metric-alarm --alarm-name "AIGameGenerator-Lambda-HighProcessingTime" --alarm-description "High processing time in Lambda functions" --metric-name "HighProcessingTime" --namespace "AIGameGenerator/Performance" --statistic "Sum" --period 300 --evaluation-periods 2 --threshold 3 --comparison-operator "GreaterThanThreshold" --alarm-actions "${snsTopicArn}" --region ${config.aws.region}`);
      
      log('✅ Created CloudWatch alarms', 'green');
    } catch (error) {
      log('⚠️ Alarms may already exist', 'yellow');
    }
    
    // Subscribe to alerts if email provided
    if (config.monitoring.alert_email) {
      try {
        exec(`aws sns subscribe --topic-arn ${snsTopicArn} --protocol email --notification-endpoint ${config.monitoring.alert_email} --region ${config.aws.region}`);
        log(`✅ Subscribed ${config.monitoring.alert_email} to alerts`, 'green');
      } catch (error) {
        log('⚠️ Email subscription may already exist', 'yellow');
      }
    }
    
  } catch (error) {
    log(`❌ Monitoring setup failed: ${error.message}`, 'red');
  }
}

function grantAdminPermissions() {
  log('👑 Checking admin permissions...', 'blue');
  
  try {
    // Check current user permissions
    const currentUser = exec('aws sts get-caller-identity --query Arn --output text').trim();
    log(`Current user: ${currentUser}`, 'cyan');
    
    // List attached policies
    try {
      const policies = exec('aws iam list-attached-user-policies --user-name ak --query AttachedPolicies[].PolicyName --output text').trim();
      
      if (policies.includes('PowerUserAccess') || policies.includes('AdministratorAccess')) {
        log('✅ User has sufficient permissions', 'green');
      } else {
        log('⚠️ User may need additional permissions for full deployment', 'yellow');
        log('ℹ️ Consider running: aws iam attach-user-policy --user-name ak --policy-arn arn:aws:iam::aws:policy/PowerUserAccess', 'cyan');
      }
    } catch (error) {
      log('⚠️ Could not check user policies', 'yellow');
    }
    
  } catch (error) {
    log(`❌ Permission check failed: ${error.message}`, 'red');
  }
}

function main() {
  log('🚀 AWS Services Comprehensive Setup', 'cyan');
  log('==================================', 'cyan');
  
  const args = process.argv.slice(2);
  
  if (args.includes('--permissions-only')) {
    setupPermissions();
    grantAdminPermissions();
  } else if (args.includes('--glue-only')) {
    setupGlueInfrastructure();
  } else if (args.includes('--sagemaker-only')) {
    setupSageMakerEndpoints();
  } else if (args.includes('--monitoring-only')) {
    setupMonitoring();
  } else {
    // Full setup
    setupPermissions();
    grantAdminPermissions();
    setupGlueInfrastructure();
    setupSageMakerEndpoints();
    setupMonitoring();
  }
  
  log('🎉 AWS services setup completed!', 'green');
  log('', 'reset');
  log('Next steps:', 'cyan');
  log('1. Run: npm run deploy', 'white');
  log('2. Run: npm run validate', 'white');
  log('3. Check CloudWatch dashboards for monitoring', 'white');
}

// Run main function if this is the entry point
if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}

export { 
  setupPermissions, 
  setupGlueInfrastructure, 
  setupSageMakerEndpoints, 
  setupMonitoring, 
  grantAdminPermissions 
};