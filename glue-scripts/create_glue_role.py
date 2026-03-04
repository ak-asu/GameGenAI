#!/usr/bin/env python3
"""
Create IAM role for AWS Glue service
"""

import boto3
import json
from botocore.exceptions import ClientError

def create_iam_client():
    """Create IAM client"""
    return boto3.client('iam', region_name='us-east-1')

def create_glue_service_role(iam_client, role_name):
    """Create IAM role for Glue service"""
    
    # Trust policy for Glue service
    trust_policy = {
        "Version": "2012-10-17",
        "Statement": [
            {
                "Effect": "Allow",
                "Principal": {
                    "Service": "glue.amazonaws.com"
                },
                "Action": "sts:AssumeRole"
            }
        ]
    }
    
    try:
        # Create the role
        response = iam_client.create_role(
            RoleName=role_name,
            AssumeRolePolicyDocument=json.dumps(trust_policy),
            Description='IAM role for AWS Glue service to access S3 and other resources',
            MaxSessionDuration=3600
        )
        print(f"✓ Created IAM role: {role_name}")
        return response['Role']['Arn']
    except ClientError as e:
        if e.response['Error']['Code'] == 'EntityAlreadyExists':
            print(f"⚠ Role {role_name} already exists")
            # Get existing role ARN
            response = iam_client.get_role(RoleName=role_name)
            return response['Role']['Arn']
        else:
            print(f"✗ Error creating role: {e}")
            return None

def attach_glue_policies(iam_client, role_name):
    """Attach necessary policies to the Glue role"""
    
    # AWS managed policies for Glue
    managed_policies = [
        'arn:aws:iam::aws:policy/service-role/AWSGlueServiceRole',
        'arn:aws:iam::aws:policy/AmazonS3FullAccess'
    ]
    
    for policy_arn in managed_policies:
        try:
            iam_client.attach_role_policy(
                RoleName=role_name,
                PolicyArn=policy_arn
            )
            print(f"✓ Attached policy: {policy_arn.split('/')[-1]}")
        except ClientError as e:
            if e.response['Error']['Code'] == 'NoSuchEntity':
                print(f"⚠ Policy already attached: {policy_arn.split('/')[-1]}")
            else:
                print(f"✗ Error attaching policy {policy_arn}: {e}")
                return False
    
    return True

def create_custom_glue_policy(iam_client, role_name, account_id):
    """Create and attach custom policy for additional permissions"""
    
    policy_name = 'GlueCustomPolicy'
    
    # Custom policy for additional permissions
    custom_policy = {
        "Version": "2012-10-17",
        "Statement": [
            {
                "Effect": "Allow",
                "Action": [
                    "s3:GetObject",
                    "s3:PutObject",
                    "s3:DeleteObject",
                    "s3:ListBucket"
                ],
                "Resource": [
                    f"arn:aws:s3:::ai-game-generator-analytics",
                    f"arn:aws:s3:::ai-game-generator-analytics/*",
                    f"arn:aws:s3:::ai-game-generator-scripts",
                    f"arn:aws:s3:::ai-game-generator-scripts/*"
                ]
            },
            {
                "Effect": "Allow",
                "Action": [
                    "logs:CreateLogGroup",
                    "logs:CreateLogStream",
                    "logs:PutLogEvents"
                ],
                "Resource": f"arn:aws:logs:us-east-1:{account_id}:log-group:/aws-glue/*"
            },
            {
                "Effect": "Allow",
                "Action": [
                    "glue:GetDatabase",
                    "glue:GetTable",
                    "glue:GetPartitions",
                    "glue:CreateTable",
                    "glue:UpdateTable",
                    "glue:DeleteTable"
                ],
                "Resource": "*"
            }
        ]
    }
    
    try:
        # Create the policy
        iam_client.create_policy(
            PolicyName=policy_name,
            PolicyDocument=json.dumps(custom_policy),
            Description='Custom policy for AI Game Generator Glue jobs'
        )
        print(f"✓ Created custom policy: {policy_name}")
    except ClientError as e:
        if e.response['Error']['Code'] == 'EntityAlreadyExists':
            print(f"⚠ Custom policy {policy_name} already exists")
        else:
            print(f"✗ Error creating custom policy: {e}")
            return False
    
    # Attach the custom policy
    try:
        policy_arn = f"arn:aws:iam::{account_id}:policy/{policy_name}"
        iam_client.attach_role_policy(
            RoleName=role_name,
            PolicyArn=policy_arn
        )
        print(f"✓ Attached custom policy to role")
        return True
    except ClientError as e:
        print(f"✗ Error attaching custom policy: {e}")
        return False

def main():
    """Main function"""
    role_name = 'GlueServiceRole'
    
    print(f"Creating IAM role for AWS Glue: {role_name}")
    print("=" * 50)
    
    # Get account ID
    try:
        sts_client = boto3.client('sts')
        account_id = sts_client.get_caller_identity()['Account']
        print(f"✓ Account ID: {account_id}")
    except Exception as e:
        print(f"✗ Failed to get account ID: {e}")
        return False
    
    # Create IAM client
    try:
        iam_client = create_iam_client()
        print("✓ Connected to IAM")
    except Exception as e:
        print(f"✗ Failed to connect to IAM: {e}")
        return False
    
    # Create the role
    role_arn = create_glue_service_role(iam_client, role_name)
    if not role_arn:
        return False
    
    # Attach managed policies
    if not attach_glue_policies(iam_client, role_name):
        return False
    
    # Create and attach custom policy
    if not create_custom_glue_policy(iam_client, role_name, account_id):
        return False
    
    print("=" * 50)
    print("✓ Glue IAM role setup complete!")
    print(f"Role ARN: {role_arn}")
    print(f"\nYou can now create Glue jobs using:")
    print(f"--role {role_arn}")
    
    return True

if __name__ == "__main__":
    main()