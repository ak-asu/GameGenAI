import * as cdk from 'aws-cdk-lib';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as apigateway from 'aws-cdk-lib/aws-apigateway';
import * as apigatewayv2 from '@aws-cdk/aws-apigatewayv2-alpha';
import * as apigatewayv2Integrations from '@aws-cdk/aws-apigatewayv2-integrations-alpha';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as logs from 'aws-cdk-lib/aws-logs';
import { Construct } from 'constructs';

export class AiGameGeneratorStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    // S3 bucket for game storage
    const gameStorageBucket = new s3.Bucket(this, 'GameStorageBucket', {
      bucketName: `ai-game-generator-storage-${this.account}`,
      versioned: true,
      cors: [
        {
          allowedMethods: [s3.HttpMethods.GET, s3.HttpMethods.POST, s3.HttpMethods.PUT],
          allowedOrigins: ['*'],
          allowedHeaders: ['*'],
        },
      ],
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
    });

    // DynamoDB table for session storage
    const sessionsTable = new dynamodb.Table(this, 'SessionsTable', {
      tableName: 'ai-game-generator-sessions',
      partitionKey: { name: 'sessionId', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      pointInTimeRecovery: true,
    });

    // Base IAM role for Lambda functions
    const baseLambdaRole = new iam.Role(this, 'BaseLambdaRole', {
      assumedBy: new iam.ServicePrincipal('lambda.amazonaws.com'),
      managedPolicies: [
        iam.ManagedPolicy.fromAwsManagedPolicyName('service-role/AWSLambdaBasicExecutionRole'),
      ],
    });

    // IAM role for Agent Orchestrator with Bedrock access
    const agentOrchestratorRole = new iam.Role(this, 'AgentOrchestratorRole', {
      assumedBy: new iam.ServicePrincipal('lambda.amazonaws.com'),
      managedPolicies: [
        iam.ManagedPolicy.fromAwsManagedPolicyName('service-role/AWSLambdaBasicExecutionRole'),
      ],
    });

    agentOrchestratorRole.addToPolicy(
      new iam.PolicyStatement({
        effect: iam.Effect.ALLOW,
        actions: [
          'bedrock:InvokeModel',
          'bedrock:InvokeModelWithResponseStream',
          'bedrock:ListFoundationModels',
          'bedrock:GetFoundationModel',
        ],
        resources: [
          `arn:aws:bedrock:${this.region}::foundation-model/amazon.nova-pro-v1:0`,
          `arn:aws:bedrock:${this.region}::foundation-model/amazon.nova-lite-v1:0`,
          `arn:aws:bedrock:${this.region}:${this.account}:agent/*`,
          `arn:aws:bedrock:${this.region}:${this.account}:agent-alias/*`,
        ],
      })
    );

    agentOrchestratorRole.addToPolicy(
      new iam.PolicyStatement({
        effect: iam.Effect.ALLOW,
        actions: [
          's3:GetObject',
          's3:PutObject',
          's3:DeleteObject',
          's3:ListBucket',
        ],
        resources: [
          gameStorageBucket.bucketArn,
          `${gameStorageBucket.bucketArn}/*`,
        ],
      })
    );

    // Grant DynamoDB permissions to agent orchestrator
    sessionsTable.grantReadWriteData(agentOrchestratorRole);

    // IAM role for Storage Service
    const storageServiceRole = new iam.Role(this, 'StorageServiceRole', {
      assumedBy: new iam.ServicePrincipal('lambda.amazonaws.com'),
      managedPolicies: [
        iam.ManagedPolicy.fromAwsManagedPolicyName('service-role/AWSLambdaBasicExecutionRole'),
      ],
    });

    storageServiceRole.addToPolicy(
      new iam.PolicyStatement({
        effect: iam.Effect.ALLOW,
        actions: [
          's3:GetObject',
          's3:PutObject',
          's3:DeleteObject',
          's3:ListBucket',
        ],
        resources: [
          gameStorageBucket.bucketArn,
          `${gameStorageBucket.bucketArn}/*`,
        ],
      })
    );

    // IAM role for WebSocket function
    const websocketRole = new iam.Role(this, 'WebSocketRole', {
      assumedBy: new iam.ServicePrincipal('lambda.amazonaws.com'),
      managedPolicies: [
        iam.ManagedPolicy.fromAwsManagedPolicyName('service-role/AWSLambdaBasicExecutionRole'),
      ],
    });

    // CloudWatch Log Group for agent orchestrator
    const agentOrchestratorLogGroup = new logs.LogGroup(this, 'AgentOrchestratorLogGroup', {
      retention: logs.RetentionDays.ONE_WEEK,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    // WebSocket API Gateway for real-time communication (moved up to reference in Lambda)
    const webSocketApi = new apigatewayv2.WebSocketApi(this, 'AiGameGeneratorWebSocketApi', {
      apiName: 'AI Game Generator WebSocket API',
      description: 'WebSocket API for real-time game generation updates',
    });

    // Lambda function for agent orchestration
    const agentOrchestratorFunction = new lambda.Function(this, 'AgentOrchestratorFunction', {
      runtime: lambda.Runtime.NODEJS_18_X,
      handler: 'index.handler',
      code: lambda.Code.fromAsset('dist/lambda/agent-orchestrator'),
      role: agentOrchestratorRole,
      timeout: cdk.Duration.minutes(15),
      memorySize: 1024,
      environment: {
        GAME_STORAGE_BUCKET: gameStorageBucket.bucketName,
        BEDROCK_REGION: this.region,
        WEBSOCKET_ENDPOINT: `https://${webSocketApi.apiId}.execute-api.${this.region}.amazonaws.com/prod`,
        SESSIONS_TABLE: sessionsTable.tableName,
      },
      logGroup: agentOrchestratorLogGroup,
    });

    // CloudWatch Log Group for WebSocket function
    const websocketLogGroup = new logs.LogGroup(this, 'WebSocketLogGroup', {
      retention: logs.RetentionDays.ONE_WEEK,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    // Lambda function for WebSocket connection management
    const websocketFunction = new lambda.Function(this, 'WebSocketFunction', {
      runtime: lambda.Runtime.NODEJS_18_X,
      handler: 'index.handler',
      code: lambda.Code.fromAsset('dist/lambda/websocket'),
      role: websocketRole,
      timeout: cdk.Duration.minutes(5),
      memorySize: 512,
      environment: {
        AGENT_ORCHESTRATOR_FUNCTION: agentOrchestratorFunction.functionName,
      },
      logGroup: websocketLogGroup,
    });

    // CloudWatch Log Group for storage service
    const storageServiceLogGroup = new logs.LogGroup(this, 'StorageServiceLogGroup', {
      retention: logs.RetentionDays.ONE_WEEK,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    // Lambda function for storage service operations
    const storageServiceFunction = new lambda.Function(this, 'StorageServiceFunction', {
      runtime: lambda.Runtime.NODEJS_18_X,
      handler: 'index.handler',
      code: lambda.Code.fromAsset('dist/lambda/storage-service'),
      role: storageServiceRole,
      timeout: cdk.Duration.minutes(10),
      memorySize: 1024,
      environment: {
        GAME_STORAGE_BUCKET: gameStorageBucket.bucketName,
      },
      logGroup: storageServiceLogGroup,
    });

    // REST API Gateway for HTTP endpoints
    const restApi = new apigateway.RestApi(this, 'AiGameGeneratorRestApi', {
      restApiName: 'AI Game Generator REST API',
      description: 'REST API for AI Game Generator',
      defaultCorsPreflightOptions: {
        allowOrigins: apigateway.Cors.ALL_ORIGINS,
        allowMethods: apigateway.Cors.ALL_METHODS,
        allowHeaders: ['Content-Type', 'X-Amz-Date', 'Authorization', 'X-Api-Key'],
      },
    });

    // Grant invoke permissions
    agentOrchestratorFunction.grantInvoke(websocketFunction);
    
    // Add Lambda invoke permission to WebSocket role
    websocketRole.addToPolicy(
      new iam.PolicyStatement({
        effect: iam.Effect.ALLOW,
        actions: ['lambda:InvokeFunction'],
        resources: [agentOrchestratorFunction.functionArn],
      })
    );

    // REST API endpoints
    const gamesResource = restApi.root.addResource('games');
    gamesResource.addMethod('POST', new apigateway.LambdaIntegration(agentOrchestratorFunction));
    gamesResource.addMethod('GET', new apigateway.LambdaIntegration(agentOrchestratorFunction));

    const gameResource = gamesResource.addResource('{gameId}');
    gameResource.addMethod('GET', new apigateway.LambdaIntegration(agentOrchestratorFunction));
    gameResource.addMethod('PUT', new apigateway.LambdaIntegration(agentOrchestratorFunction));

    // Storage service endpoints
    const storageResource = restApi.root.addResource('storage');
    storageResource.addMethod('POST', new apigateway.LambdaIntegration(storageServiceFunction));
    storageResource.addMethod('GET', new apigateway.LambdaIntegration(storageServiceFunction));

    const sessionsResource = restApi.root.addResource('sessions');
    sessionsResource.addMethod('POST', new apigateway.LambdaIntegration(storageServiceFunction));
    sessionsResource.addMethod('GET', new apigateway.LambdaIntegration(storageServiceFunction));

    const sessionResource = sessionsResource.addResource('{sessionId}');
    sessionResource.addMethod('GET', new apigateway.LambdaIntegration(agentOrchestratorFunction));
    sessionResource.addMethod('PUT', new apigateway.LambdaIntegration(storageServiceFunction));
    sessionResource.addMethod('DELETE', new apigateway.LambdaIntegration(storageServiceFunction));

    // WebSocket API was moved up to be referenced in Lambda environment

    // WebSocket integrations
    const webSocketIntegration = new apigatewayv2Integrations.WebSocketLambdaIntegration(
      'WebSocketIntegration',
      websocketFunction
    );

    webSocketApi.addRoute('$connect', {
      integration: webSocketIntegration,
    });

    webSocketApi.addRoute('$disconnect', {
      integration: webSocketIntegration,
    });

    webSocketApi.addRoute('$default', {
      integration: webSocketIntegration,
    });

    webSocketApi.addRoute('generateGame', {
      integration: webSocketIntegration,
    });

    webSocketApi.addRoute('getGameStatus', {
      integration: webSocketIntegration,
    });

    // WebSocket API stage
    const webSocketStage = new apigatewayv2.WebSocketStage(this, 'WebSocketStage', {
      webSocketApi,
      stageName: 'prod',
      autoDeploy: true,
    });

    // Grant WebSocket API permissions to WebSocket Lambda role
    websocketRole.addToPolicy(
      new iam.PolicyStatement({
        effect: iam.Effect.ALLOW,
        actions: ['execute-api:ManageConnections'],
        resources: [
          `arn:aws:execute-api:${this.region}:${this.account}:${webSocketApi.apiId}/*`,
        ],
      })
    );

    // Grant WebSocket API permissions to agent orchestrator
    agentOrchestratorRole.addToPolicy(
      new iam.PolicyStatement({
        effect: iam.Effect.ALLOW,
        actions: ['execute-api:ManageConnections'],
        resources: [
          `arn:aws:execute-api:${this.region}:${this.account}:${webSocketApi.apiId}/*`,
        ],
      })
    );

    // CloudWatch Log Groups
    new logs.LogGroup(this, 'RestApiLogGroup', {
      logGroupName: `/aws/apigateway/${restApi.restApiId}`,
      retention: logs.RetentionDays.ONE_WEEK,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    new logs.LogGroup(this, 'WebSocketApiLogGroup', {
      logGroupName: `/aws/apigateway/${webSocketApi.apiId}`,
      retention: logs.RetentionDays.ONE_WEEK,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    // Outputs
    new cdk.CfnOutput(this, 'RestApiUrl', {
      value: restApi.url,
      description: 'REST API Gateway URL',
    });

    new cdk.CfnOutput(this, 'WebSocketApiUrl', {
      value: webSocketStage.url,
      description: 'WebSocket API Gateway URL',
    });

    new cdk.CfnOutput(this, 'GameStorageBucketName', {
      value: gameStorageBucket.bucketName,
      description: 'S3 bucket for game storage',
    });
  }
}