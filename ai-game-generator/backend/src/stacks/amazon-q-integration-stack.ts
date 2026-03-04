import * as cdk from 'aws-cdk-lib';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as apigateway from 'aws-cdk-lib/aws-apigateway';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as logs from 'aws-cdk-lib/aws-logs';
import { Construct } from 'constructs';

export interface AmazonQIntegrationStackProps extends cdk.StackProps {
  amazonQApplicationId?: string;
  amazonQUserId?: string;
}

export class AmazonQIntegrationStack extends cdk.Stack {
  public readonly lambdaFunction: lambda.Function;
  public readonly apiGateway: apigateway.RestApi;

  constructor(scope: Construct, id: string, props?: AmazonQIntegrationStackProps) {
    super(scope, id, props);

    // Create IAM role for Lambda function
    const lambdaRole = new iam.Role(this, 'AmazonQLambdaRole', {
      assumedBy: new iam.ServicePrincipal('lambda.amazonaws.com'),
      description: 'IAM role for Amazon Q integration Lambda function',
      managedPolicies: [
        iam.ManagedPolicy.fromAwsManagedPolicyName('service-role/AWSLambdaBasicExecutionRole'),
      ],
      inlinePolicies: {
        AmazonQBusinessAccess: new iam.PolicyDocument({
          statements: [
            new iam.PolicyStatement({
              effect: iam.Effect.ALLOW,
              actions: [
                'qbusiness:ChatSync',
                'qbusiness:GetApplication',
                'qbusiness:ListConversations',
                'qbusiness:GetConversation'
              ],
              resources: ['*'], // Restrict to specific application ARN in production
            }),
            new iam.PolicyStatement({
              effect: iam.Effect.ALLOW,
              actions: [
                'logs:CreateLogGroup',
                'logs:CreateLogStream',
                'logs:PutLogEvents'
              ],
              resources: ['*'],
            }),
          ],
        }),
      },
    });

    // Create CloudWatch Log Group
    const logGroup = new logs.LogGroup(this, 'AmazonQIntegrationLogGroup', {
      retention: logs.RetentionDays.ONE_WEEK,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    // Create Lambda function
    this.lambdaFunction = new lambda.Function(this, 'AmazonQIntegrationFunction', {
      runtime: lambda.Runtime.NODEJS_20_X,
      handler: 'index.handler',
      code: lambda.Code.fromAsset('dist/lambda/amazon-q-integration'),
      role: lambdaRole,
      timeout: cdk.Duration.seconds(30),
      memorySize: 512,
      environment: {
        AMAZON_Q_APPLICATION_ID: props?.amazonQApplicationId || '',
        AMAZON_Q_USER_ID: props?.amazonQUserId || 'default-user',
        NODE_OPTIONS: '--enable-source-maps',
      },
      logGroup: logGroup,
      description: 'Lambda function for Amazon Q Business integration',
    });

    // Create API Gateway
    this.apiGateway = new apigateway.RestApi(this, 'AmazonQIntegrationApi', {
      restApiName: 'Amazon Q Integration API',
      description: 'API Gateway for Amazon Q Business integration',
      defaultCorsPreflightOptions: {
        allowOrigins: apigateway.Cors.ALL_ORIGINS,
        allowMethods: apigateway.Cors.ALL_METHODS,
        allowHeaders: [
          'Content-Type',
          'X-Amz-Date',
          'Authorization',
          'X-Api-Key',
          'X-Amz-Security-Token',
        ],
      },
      deployOptions: {
        stageName: 'prod',
        throttlingRateLimit: 100,
        throttlingBurstLimit: 200,
        loggingLevel: apigateway.MethodLoggingLevel.INFO,
        dataTraceEnabled: true,
        metricsEnabled: true,
      },
    });

    // Create Lambda integration
    const lambdaIntegration = new apigateway.LambdaIntegration(this.lambdaFunction, {
      requestTemplates: { 'application/json': '{ "statusCode": "200" }' },
      proxy: true,
    });

    // Create API Gateway resources and methods
    const amazonQResource = this.apiGateway.root.addResource('amazon-q');
    const queryResource = amazonQResource.addResource('query');
    
    queryResource.addMethod('POST', lambdaIntegration, {
      methodResponses: [
        {
          statusCode: '200',
        },
        {
          statusCode: '400',
        },
        {
          statusCode: '500',
        },
      ],
    });

    // Output important values
    new cdk.CfnOutput(this, 'ApiGatewayUrl', {
      value: this.apiGateway.url,
      description: 'API Gateway URL for Amazon Q integration',
      exportName: 'AmazonQIntegrationApiUrl',
    });

    new cdk.CfnOutput(this, 'LambdaFunctionArn', {
      value: this.lambdaFunction.functionArn,
      description: 'ARN of the Amazon Q integration Lambda function',
      exportName: 'AmazonQIntegrationLambdaArn',
    });

    new cdk.CfnOutput(this, 'LambdaFunctionName', {
      value: this.lambdaFunction.functionName,
      description: 'Name of the Amazon Q integration Lambda function',
      exportName: 'AmazonQIntegrationLambdaName',
    });

    // Add tags
    cdk.Tags.of(this).add('Project', 'AI-Game-Generator');
    cdk.Tags.of(this).add('Component', 'Amazon-Q-Integration');
    cdk.Tags.of(this).add('Environment', props?.amazonQApplicationId ? 'Production' : 'Development');
  }
}