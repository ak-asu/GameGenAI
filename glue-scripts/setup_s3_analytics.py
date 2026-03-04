#!/usr/bin/env python3
"""
Setup S3 bucket structure for AI Game Generator analytics
"""

import boto3
from botocore.exceptions import ClientError

def create_s3_client():
    """Create S3 client"""
    return boto3.client('s3', region_name='us-east-1')

def create_analytics_bucket(s3_client, bucket_name):
    """Create S3 bucket for analytics data"""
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

def create_folder_structure(s3_client, bucket_name):
    """Create folder structure in S3 bucket"""
    folders = [
        'game-sessions/',
        'game-metadata/',
        'user-interactions/',
        'processed-data/',
        'reports/'
    ]
    
    for folder in folders:
        try:
            s3_client.put_object(Bucket=bucket_name, Key=folder)
            print(f"✓ Created folder: {folder}")
        except ClientError as e:
            print(f"✗ Error creating folder {folder}: {e}")
            return False
    
    return True

def main():
    """Main function"""
    bucket_name = 'ai-game-generator-analytics'
    
    print(f"Setting up S3 analytics bucket: {bucket_name}")
    print("=" * 50)
    
    # Create S3 client
    try:
        s3_client = create_s3_client()
        print("✓ Connected to S3")
    except Exception as e:
        print(f"✗ Failed to connect to S3: {e}")
        return False
    
    # Create bucket
    if not create_analytics_bucket(s3_client, bucket_name):
        return False
    
    # Create folder structure
    if not create_folder_structure(s3_client, bucket_name):
        return False
    
    print("=" * 50)
    print("✓ S3 analytics setup complete!")
    print(f"\nBucket: s3://{bucket_name}")
    print("Folder structure:")
    print("  - game-sessions/")
    print("  - game-metadata/")
    print("  - user-interactions/")
    print("  - processed-data/")
    print("  - reports/")
    
    return True

if __name__ == "__main__":
    main()