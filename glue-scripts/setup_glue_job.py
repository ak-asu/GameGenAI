#!/usr/bin/env python3
"""
Setup AWS Glue job with proper S3 script location
"""

import boto3
import json
from botocore.exceptions import ClientError

def create_s3_client():
    """Create S3 client"""
    return boto3.client('s3', region_name='us-east-1')

def create_glue_client():
    """Create Glue client"""
    return boto3.client('glue', region_name='us-east-1')

def get_account_id():
    """Get AWS account ID"""
    sts_client = boto3.client('sts')
    return sts_client.get_caller_identity()['Account']

def create_scripts_bucket(s3_client, bucket_name):
    """Create S3 bucket for Glue scripts"""
    try:
        # Check if bucket exists
        s3_client.head_bucket(Bucket=bucket_name)
        print(f"✓ Bucket {bucket_name} already exists")
        return True
    except ClientError as e:
        error_code = int(e.response['Error']['Code'])
        if error_code == 404:
            # Bucket doesn't exist, create it
            try:
                s3_client.create_bucket(Bucket=bucket_name)
                print(f"✓ Created bucket: {bucket_name}")
                return True
            except ClientError as create_error:
                print(f"✗ Error creating bucket {bucket_name}: {create_error}")
                return False
        else:
            print(f"✗ Error checking bucket {bucket_name}: {e}")
            return False

def upload_glue_script(s3_client, bucket_name, script_path, script_key):
    """Upload Glue job script to S3"""
    try:
        s3_client.upload_file(script_path, bucket_name, script_key)
        print(f"✓ Uploaded script: s3://{bucket_name}/{script_key}")
        return True
    except Exception as e:
        print(f"✗ Error uploading script: {e}")
        return False

def create_glue_job(glue_client, job_name, role_arn, script_location):
    """Create AWS Glue job"""
    
    job_config = {
        'Name': job_name,
        'Description': 'Process AI Game Generator analytics data',
        'Role': role_arn,
        'Command': {
            'Name': 'glueetl',
            'ScriptLocation': script_location,
            'PythonVersion': '3'
        },
        'DefaultArguments': {
            '--job-language': 'python',
            '--job-bookmark-option': 'job-bookmark-enable',
            '--enable-metrics': '',
            '--enable-continuous-cloudwatch-log': 'true',
            '--enable-spark-ui': 'true',
            '--spark-event-logs-path': 's3://ai-game-generator-scripts/spark-logs/'
        },
        'MaxRetries': 1,
        'Timeout': 60,  # 60 minutes
        'MaxCapacity': 2.0,
        'GlueVersion': '3.0'
    }
    
    try:
        response = glue_client.create_job(**job_config)
        print(f"✓ Created Glue job: {job_name}")
        return True
    except ClientError as e:
        if e.response['Error']['Code'] == 'AlreadyExistsException':
            print(f"⚠ Glue job {job_name} already exists")
            return True
        else:
            print(f"✗ Error creating Glue job: {e}")
            return False

def main():
    """Main function"""
    bucket_name = 'ai-game-generator-scripts'
    job_name = 'ai-game-data-processor'
    script_key = 'glue-job.py'
    script_path = 'glue-job.py'
    
    print(f"Setting up AWS Glue job: {job_name}")
    print("=" * 50)
    
    # Get account ID
    try:
        account_id = get_account_id()
        print(f"✓ Account ID: {account_id}")
    except Exception as e:
        print(f"✗ Failed to get account ID: {e}")
        return False
    
    # Create S3 client
    try:
        s3_client = create_s3_client()
        print("✓ Connected to S3")
    except Exception as e:
        print(f"✗ Failed to connect to S3: {e}")
        return False
    
    # Create Glue client
    try:
        glue_client = create_glue_client()
        print("✓ Connected to Glue")
    except Exception as e:
        print(f"✗ Failed to connect to Glue: {e}")
        return False
    
    # Create scripts bucket
    if not create_scripts_bucket(s3_client, bucket_name):
        return False
    
    # Upload Glue script
    script_location = f"s3://{bucket_name}/{script_key}"
    if not upload_glue_script(s3_client, bucket_name, script_path, script_key):
        return False
    
    # Check if IAM role exists
    role_arn = f"arn:aws:iam::{account_id}:role/GlueServiceRole"
    try:
        iam_client = boto3.client('iam')
        iam_client.get_role(RoleName='GlueServiceRole')
        print(f"✓ IAM role exists: GlueServiceRole")
    except ClientError as e:
        if e.response['Error']['Code'] == 'NoSuchEntity':
            print(f"✗ IAM role GlueServiceRole does not exist")
            print(f"Please run: python create_glue_role.py")
            return False
        else:
            print(f"✗ Error checking IAM role: {e}")
            return False
    
    # Create Glue job
    if not create_glue_job(glue_client, job_name, role_arn, script_location):
        return False
    
    print("=" * 50)
    print("✓ Glue job setup complete!")
    print(f"Job name: {job_name}")
    print(f"Script location: {script_location}")
    print(f"Role ARN: {role_arn}")
    
    print(f"\nTo run the job:")
    print(f"aws glue start-job-run --job-name {job_name}")
    
    return True

if __name__ == "__main__":
    main()