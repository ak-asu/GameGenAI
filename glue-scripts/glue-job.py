import sys
from awsglue.transforms import *
from awsglue.utils import getResolvedOptions
from pyspark.context import SparkContext
from awsglue.context import GlueContext
from awsglue.job import Job
from awsglue.dynamicframe import DynamicFrame
from pyspark.sql import functions as F
from pyspark.sql.types import *
import boto3
from datetime import datetime, timedelta

## @params: [JOB_NAME]
args = getResolvedOptions(sys.argv, ['JOB_NAME'])

sc = SparkContext()
glueContext = GlueContext(sc)
spark = glueContext.spark_session
job = Job(glueContext)
job.init(args['JOB_NAME'], args)

def process_game_sessions():
    """Process game session data for analytics"""
    
    # Read raw game session data from S3
    game_sessions_df = glueContext.create_dynamic_frame.from_catalog(
        database="ai_game_generator_db",
        table_name="game_sessions"
    ).toDF()
    
    if game_sessions_df.count() == 0:
        print("No game session data to process")
        return
    
    # Calculate session metrics
    processed_sessions = game_sessions_df.withColumn(
        "session_date", F.to_date(F.col("start_time"))
    ).withColumn(
        "hour_of_day", F.hour(F.col("start_time"))
    ).withColumn(
        "day_of_week", F.dayofweek(F.col("start_time"))
    ).withColumn(
        "completion_rate", 
        F.when(F.col("completion_status") == "completed", 1.0).otherwise(0.0)
    )
    
    # Aggregate daily metrics
    daily_metrics = processed_sessions.groupBy("session_date", "game_id").agg(
        F.count("session_id").alias("total_sessions"),
        F.avg("duration_seconds").alias("avg_duration"),
        F.avg("score").alias("avg_score"),
        F.avg("completion_rate").alias("completion_rate"),
        F.max("level_reached").alias("max_level_reached"),
        F.avg("actions_count").alias("avg_actions")
    )
    
    # Write processed data back to S3
    daily_metrics_df = DynamicFrame.fromDF(daily_metrics, glueContext, "daily_metrics")
    
    glueContext.write_dynamic_frame.from_options(
        frame=daily_metrics_df,
        connection_type="s3",
        connection_options={
            "path": "s3://ai-game-generator-analytics/processed-data/daily-metrics/",
            "partitionKeys": ["session_date"]
        },
        format="parquet"
    )
    
    print(f"Processed {daily_metrics.count()} daily metric records")

def process_user_interactions():
    """Process user interaction events"""
    
    # Read user interaction data
    interactions_df = glueContext.create_dynamic_frame.from_catalog(
        database="ai_game_generator_db",
        table_name="user_interactions"
    ).toDF()
    
    if interactions_df.count() == 0:
        print("No user interaction data to process")
        return
    
    # Calculate interaction patterns
    interaction_patterns = interactions_df.groupBy("game_id", "event_type").agg(
        F.count("event_id").alias("event_count"),
        F.avg("x_coordinate").alias("avg_x"),
        F.avg("y_coordinate").alias("avg_y"),
        F.countDistinct("session_id").alias("unique_sessions")
    )
    
    # Calculate hourly interaction volumes
    hourly_interactions = interactions_df.withColumn(
        "event_hour", F.hour(F.col("event_timestamp"))
    ).groupBy("event_hour", "game_id").agg(
        F.count("event_id").alias("interactions_per_hour")
    )
    
    # Write interaction patterns
    patterns_df = DynamicFrame.fromDF(interaction_patterns, glueContext, "interaction_patterns")
    glueContext.write_dynamic_frame.from_options(
        frame=patterns_df,
        connection_type="s3",
        connection_options={
            "path": "s3://ai-game-generator-analytics/processed-data/interaction-patterns/"
        },
        format="parquet"
    )
    
    # Write hourly data
    hourly_df = DynamicFrame.fromDF(hourly_interactions, glueContext, "hourly_interactions")
    glueContext.write_dynamic_frame.from_options(
        frame=hourly_df,
        connection_type="s3",
        connection_options={
            "path": "s3://ai-game-generator-analytics/processed-data/hourly-interactions/"
        },
        format="parquet"
    )
    
    print(f"Processed {interaction_patterns.count()} interaction pattern records")
    print(f"Processed {hourly_interactions.count()} hourly interaction records")

def generate_game_reports():
    """Generate summary reports for games"""
    
    # Read game metadata
    metadata_df = glueContext.create_dynamic_frame.from_catalog(
        database="ai_game_generator_db",
        table_name="game_metadata"
    ).toDF()
    
    if metadata_df.count() == 0:
        print("No game metadata to process")
        return
    
    # Calculate game performance metrics
    current_date = datetime.now().date()
    week_ago = current_date - timedelta(days=7)
    
    # Filter recent games
    recent_games = metadata_df.filter(
        F.col("created_date") >= F.lit(week_ago)
    )
    
    # Create game performance report
    game_report = recent_games.select(
        "game_id",
        "game_name",
        "game_type",
        "created_date",
        "quality_score",
        "engagement_score",
        "total_plays",
        "average_score",
        "average_completion_rate"
    ).withColumn(
        "performance_category",
        F.when(F.col("engagement_score") >= 0.8, "High")
        .when(F.col("engagement_score") >= 0.6, "Medium")
        .otherwise("Low")
    )
    
    # Write game report
    report_df = DynamicFrame.fromDF(game_report, glueContext, "game_report")
    glueContext.write_dynamic_frame.from_options(
        frame=report_df,
        connection_type="s3",
        connection_options={
            "path": f"s3://ai-game-generator-analytics/reports/weekly-game-report/{current_date}/"
        },
        format="parquet"
    )
    
    print(f"Generated report for {game_report.count()} games")

def main():
    """Main processing function"""
    print("Starting AI Game Generator data processing job...")
    
    try:
        # Process different data types
        process_game_sessions()
        process_user_interactions()
        generate_game_reports()
        
        print("Data processing job completed successfully!")
        
    except Exception as e:
        print(f"Error in data processing: {str(e)}")
        raise e

if __name__ == "__main__":
    main()

job.commit()