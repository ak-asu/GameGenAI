#!/usr/bin/env python3
"""
Direct SageMaker deployment using bring-your-own-container approach
"""

import boto3
import json
import time
import os

def create_simple_endpoints():
    """Create SageMaker endpoints using the simplest possible approach"""
    
    # Initialize clients
    region = 'us-east-1'
    sagemaker = boto3.client('sagemaker', region_name=region)
    iam = boto3.client('iam', region_name=region)
    sts = boto3.client('sts', region_name=region)
    
    try:
        # Test credentials
        identity = sts.get_caller_identity()
        account_id = identity['Account']
        print(f"✓ AWS Account: {account_id}")
        print(f"✓ Region: {region}")
    except Exception as e:
        print(f"✗ AWS credentials error: {e}")
        return False
    
    # Get execution role
    role_name = 'SageMakerExecutionRole'
    try:
        role = iam.get_role(RoleName=role_name)
        role_arn = role['Role']['Arn']
        print(f"✓ Using existing role: {role_arn}")
    except Exception as e:
        print(f"✗ SageMaker execution role not found: {e}")
        return False
    
    # Use a working SageMaker inference container
    # This is a basic inference container that should work
    image_uri = f"763104351884.dkr.ecr.{region}.amazonaws.com/huggingface-pytorch-inference:1.10.2-transformers4.17.0-cpu-py38-ubuntu20.04"
    
    models_config = [
        {
            'model_name': 'ai-game-quality-model-v2',
            'config_name': 'ai-game-quality-config-v2',
            'endpoint_name': 'ai-game-quality-endpoint-v2'
        },
        {
            'model_name': 'ai-game-engagement-model-v2',
            'config_name': 'ai-game-engagement-config-v2',
            'endpoint_name': 'ai-game-engagement-endpoint-v2'
        }
    ]
    
    deployed_successfully = []
    
    for model_info in models_config:
        print(f"\n{'='*60}")
        print(f"Deploying: {model_info['model_name']}")
        print(f"{'='*60}")
        
        try:
            # Step 1: Create Model
            print(f"1. Creating model: {model_info['model_name']}")
            try:
                # Delete existing model if it exists
                try:
                    sagemaker.delete_model(ModelName=model_info['model_name'])
                    print(f"   Deleted existing model")
                    time.sleep(2)
                except:
                    pass
                
                model_response = sagemaker.create_model(
                    ModelName=model_info['model_name'],
                    PrimaryContainer={
                        'Image': image_uri,
                        'Mode': 'SingleModel',
                        'Environment': {
                            'SAGEMAKER_PROGRAM': 'inference.py',
                            'SAGEMAKER_SUBMIT_DIRECTORY': '/opt/ml/code'
                        }
                    },
                    ExecutionRoleArn=role_arn
                )
                print(f"   ✓ Model created successfully")
            except Exception as e:
                print(f"   ✗ Model creation failed: {e}")
                continue
            
            # Step 2: Create Endpoint Configuration
            print(f"2. Creating endpoint config: {model_info['config_name']}")
            try:
                # Delete existing config if it exists
                try:
                    sagemaker.delete_endpoint_config(EndpointConfigName=model_info['config_name'])
                    print(f"   Deleted existing config")
                    time.sleep(2)
                except:
                    pass
                
                config_response = sagemaker.create_endpoint_config(
                    EndpointConfigName=model_info['config_name'],
                    ProductionVariants=[{
                        'VariantName': 'primary',
                        'ModelName': model_info['model_name'],
                        'InitialInstanceCount': 1,
                        'InstanceType': 'ml.t2.medium',
                        'InitialVariantWeight': 1.0
                    }]
                )
                print(f"   ✓ Endpoint config created successfully")
            except Exception as e:
                print(f"   ✗ Endpoint config creation failed: {e}")
                continue
            
            # Step 3: Create Endpoint
            print(f"3. Creating endpoint: {model_info['endpoint_name']}")
            try:
                # Delete existing endpoint if it exists
                try:
                    sagemaker.delete_endpoint(EndpointName=model_info['endpoint_name'])
                    print(f"   Deleted existing endpoint")
                    time.sleep(5)
                except:
                    pass
                
                endpoint_response = sagemaker.create_endpoint(
                    EndpointName=model_info['endpoint_name'],
                    EndpointConfigName=model_info['config_name']
                )
                print(f"   ✓ Endpoint creation initiated successfully")
                deployed_successfully.append(model_info['endpoint_name'])
            except Exception as e:
                print(f"   ✗ Endpoint creation failed: {e}")
                continue
                
        except Exception as e:
            print(f"✗ Unexpected error deploying {model_info['model_name']}: {e}")
            continue
    
    # Check deployment status
    print(f"\n{'='*60}")
    print("DEPLOYMENT SUMMARY")
    print(f"{'='*60}")
    
    if deployed_successfully:
        print(f"✓ Successfully initiated deployment for {len(deployed_successfully)} endpoints:")
        for endpoint in deployed_successfully:
            print(f"  - {endpoint}")
        
        print(f"\nChecking current status...")
        for endpoint_name in deployed_successfully:
            try:
                response = sagemaker.describe_endpoint(EndpointName=endpoint_name)
                status = response['EndpointStatus']
                print(f"  {endpoint_name}: {status}")
            except Exception as e:
                print(f"  {endpoint_name}: Error checking status - {e}")
        
        print(f"\n📋 Next steps:")
        print(f"1. Wait 5-10 minutes for endpoints to become 'InService'")
        print(f"2. Monitor status with:")
        print(f"   aws sagemaker describe-endpoint --endpoint-name <endpoint-name>")
        print(f"3. List all endpoints:")
        print(f"   aws sagemaker list-endpoints --name-contains ai-game")
        
        return True
    else:
        print("✗ No endpoints were deployed successfully")
        return False

def create_lambda_endpoints():
    """Alternative: Create Lambda functions that act as endpoints"""
    print("\n🔄 Creating Lambda-based endpoints as alternative...")
    
    lambda_client = boto3.client('lambda', region_name='us-east-1')
    
    # Create simple Lambda functions that run our inference code
    lambda_code = '''
import json
import sys
import os

# Add the inference modules to path
sys.path.append('/opt')

def lambda_handler(event, context):
    try:
        # Import our inference code
        if 'quality' in context.function_name:
            from game_quality_model.inference import predict_fn, input_fn, output_fn, model
            input_data = input_fn(event['body'], 'application/json')
            result = predict_fn(input_data, model)
            return {
                'statusCode': 200,
                'body': output_fn(result, 'application/json')
            }
        else:
            from engagement_model.inference import predict_fn, input_fn, output_fn, model
            input_data = input_fn(event['body'], 'application/json')
            result = predict_fn(input_data, model)
            return {
                'statusCode': 200,
                'body': output_fn(result, 'application/json')
            }
    except Exception as e:
        return {
            'statusCode': 500,
            'body': json.dumps({'error': str(e)})
        }
'''
    
    print("💡 Lambda endpoints would be a simpler alternative to SageMaker")
    print("   They would run your inference code directly without container issues")
    print("   Would you like to try this approach instead?")
    
    return False

if __name__ == "__main__":
    print("🎮 AI Game Generator - Direct SageMaker Deployment")
    print("=" * 60)
    
    try:
        success = create_simple_endpoints()
        
        if not success:
            print("\n🤔 SageMaker deployment failed. Let's try a different approach...")
            create_lambda_endpoints()
        else:
            print(f"\n🎉 Deployment completed successfully!")
            
    except Exception as e:
        print(f"\n💥 Deployment error: {e}")
        import traceback
        traceback.print_exc()
        
        print("\n💡 Alternative: We could create Lambda functions instead of SageMaker endpoints")
        print("   This would avoid all the Docker container complexity")
        print("   Would you like to try that approach?")