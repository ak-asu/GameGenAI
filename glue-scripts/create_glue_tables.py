#!/usr/bin/env python3
"""
Create AWS Glue tables for AI Game Generator analytics
"""

import boto3
import json
from botocore.exceptions import ClientError

def create_glue_client():
    """Create AWS Glue client"""
    return boto3.client('glue', region_name='us-east-1')

def create_game_sessions_table(glue_client, database_name):
    """Create table for game sessions data"""
    table_input = {
        'Name': 'game_sessions',
        'Description': 'Table for storing game session analytics data',
        'StorageDescriptor': {
            'Columns': [
                {'Name': 'session_id', 'Type': 'string'},
                {'Name': 'user_id', 'Type': 'string'},
                {'Name': 'game_id', 'Type': 'string'},
                {'Name': 'start_time', 'Type': 'timestamp'},
                {'Name': 'end_time', 'Type': 'timestamp'},
                {'Name': 'duration_seconds', 'Type': 'int'},
                {'Name': 'score', 'Type': 'int'},
                {'Name': 'level_reached', 'Type': 'int'},
                {'Name': 'actions_count', 'Type': 'int'},
                {'Name': 'completion_status', 'Type': 'string'}
            ],
            'Location': 's3://ai-game-generator-analytics/game-sessions/',
            'InputFormat': 'org.apache.hadoop.mapred.TextInputFormat',
            'OutputFormat': 'org.apache.hadoop.hive.ql.io.HiveIgnoreKeyTextOutputFormat',
            'SerdeInfo': {
                'SerializationLibrary': 'org.apache.hadoop.hive.serde2.lazy.LazySimpleSerDe',
                'Parameters': {
                    'field.delim': ',',
                    'skip.header.line.count': '1'
                }
            }
        },
        'PartitionKeys': [
            {'Name': 'year', 'Type': 'string'},
            {'Name': 'month', 'Type': 'string'},
            {'Name': 'day', 'Type': 'string'}
        ]
    }
    
    try:
        response = glue_client.create_table(
            DatabaseName=database_name,
            TableInput=table_input
        )
        print(f"✓ Created table: game_sessions")
        return True
    except ClientError as e:
        if e.response['Error']['Code'] == 'AlreadyExistsException':
            print(f"⚠ Table game_sessions already exists")
            return True
        else:
            print(f"✗ Error creating game_sessions table: {e}")
            return False

def create_game_metadata_table(glue_client, database_name):
    """Create table for game metadata"""
    table_input = {
        'Name': 'game_metadata',
        'Description': 'Table for storing game metadata and properties',
        'StorageDescriptor': {
            'Columns': [
                {'Name': 'game_id', 'Type': 'string'},
                {'Name': 'game_name', 'Type': 'string'},
                {'Name': 'game_type', 'Type': 'string'},
                {'Name': 'created_date', 'Type': 'timestamp'},
                {'Name': 'prompt_text', 'Type': 'string'},
                {'Name': 'difficulty_level', 'Type': 'string'},
                {'Name': 'estimated_playtime', 'Type': 'int'},
                {'Name': 'quality_score', 'Type': 'double'},
                {'Name': 'engagement_score', 'Type': 'double'},
                {'Name': 'total_plays', 'Type': 'int'},
                {'Name': 'average_score', 'Type': 'double'},
                {'Name': 'average_completion_rate', 'Type': 'double'}
            ],
            'Location': 's3://ai-game-generator-analytics/game-metadata/',
            'InputFormat': 'org.apache.hadoop.mapred.TextInputFormat',
            'OutputFormat': 'org.apache.hadoop.hive.ql.io.HiveIgnoreKeyTextOutputFormat',
            'SerdeInfo': {
                'SerializationLibrary': 'org.apache.hadoop.hive.serde2.lazy.LazySimpleSerDe',
                'Parameters': {
                    'field.delim': ',',
                    'skip.header.line.count': '1'
                }
            }
        }
    }
    
    try:
        response = glue_client.create_table(
            DatabaseName=database_name,
            TableInput=table_input
        )
        print(f"✓ Created table: game_metadata")
        return True
    except ClientError as e:
        if e.response['Error']['Code'] == 'AlreadyExistsException':
            print(f"⚠ Table game_metadata already exists")
            return True
        else:
            print(f"✗ Error creating game_metadata table: {e}")
            return False

def create_user_interactions_table(glue_client, database_name):
    """Create table for user interaction events"""
    table_input = {
        'Name': 'user_interactions',
        'Description': 'Table for storing detailed user interaction events',
        'StorageDescriptor': {
            'Columns': [
                {'Name': 'event_id', 'Type': 'string'},
                {'Name': 'session_id', 'Type': 'string'},
                {'Name': 'user_id', 'Type': 'string'},
                {'Name': 'game_id', 'Type': 'string'},
                {'Name': 'event_type', 'Type': 'string'},
                {'Name': 'event_timestamp', 'Type': 'timestamp'},
                {'Name': 'event_data', 'Type': 'string'},
                {'Name': 'x_coordinate', 'Type': 'int'},
                {'Name': 'y_coordinate', 'Type': 'int'},
                {'Name': 'level', 'Type': 'int'},
                {'Name': 'score_at_event', 'Type': 'int'}
            ],
            'Location': 's3://ai-game-generator-analytics/user-interactions/',
            'InputFormat': 'org.apache.hadoop.mapred.TextInputFormat',
            'OutputFormat': 'org.apache.hadoop.hive.ql.io.HiveIgnoreKeyTextOutputFormat',
            'SerdeInfo': {
                'SerializationLibrary': 'org.apache.hadoop.hive.serde2.lazy.LazySimpleSerDe',
                'Parameters': {
                    'field.delim': ',',
                    'skip.header.line.count': '1'
                }
            }
        },
        'PartitionKeys': [
            {'Name': 'year', 'Type': 'string'},
            {'Name': 'month', 'Type': 'string'},
            {'Name': 'day', 'Type': 'string'}
        ]
    }
    
    try:
        response = glue_client.create_table(
            DatabaseName=database_name,
            TableInput=table_input
        )
        print(f"✓ Created table: user_interactions")
        return True
    except ClientError as e:
        if e.response['Error']['Code'] == 'AlreadyExistsException':
            print(f"⚠ Table user_interactions already exists")
            return True
        else:
            print(f"✗ Error creating user_interactions table: {e}")
            return False

def main():
    """Main function to create all Glue tables"""
    database_name = 'ai_game_generator_db'
    
    print(f"Creating Glue tables for database: {database_name}")
    print("=" * 50)
    
    # Create Glue client
    try:
        glue_client = create_glue_client()
        print("✓ Connected to AWS Glue")
    except Exception as e:
        print(f"✗ Failed to connect to AWS Glue: {e}")
        return False
    
    # Verify database exists
    try:
        glue_client.get_database(Name=database_name)
        print(f"✓ Database {database_name} exists")
    except ClientError as e:
        if e.response['Error']['Code'] == 'EntityNotFoundException':
            print(f"✗ Database {database_name} does not exist. Please create it first.")
            print(f"Run: aws glue create-database --database-input Name={database_name}")
            return False
        else:
            print(f"✗ Error checking database: {e}")
            return False
    
    # Create tables
    success_count = 0
    total_tables = 3
    
    if create_game_sessions_table(glue_client, database_name):
        success_count += 1
    
    if create_game_metadata_table(glue_client, database_name):
        success_count += 1
    
    if create_user_interactions_table(glue_client, database_name):
        success_count += 1
    
    print("=" * 50)
    print(f"Table creation complete: {success_count}/{total_tables} successful")
    
    if success_count == total_tables:
        print("✓ All tables created successfully!")
        
        # List created tables
        print("\nCreated tables:")
        try:
            response = glue_client.get_tables(DatabaseName=database_name)
            for table in response['TableList']:
                print(f"  - {table['Name']}")
        except Exception as e:
            print(f"Could not list tables: {e}")
        
        return True
    else:
        print("⚠ Some tables failed to create. Check the errors above.")
        return False

if __name__ == "__main__":
    main()