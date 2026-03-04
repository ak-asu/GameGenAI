# DynamoDB tables for session management and real-time data

# Session Management Table
resource "aws_dynamodb_table" "session_management" {
  name           = "ai-game-generator-sessions"
  billing_mode   = "PAY_PER_REQUEST"
  hash_key       = "session_id"
  stream_enabled = true
  stream_view_type = "NEW_AND_OLD_IMAGES"

  attribute {
    name = "session_id"
    type = "S"
  }

  attribute {
    name = "user_id"
    type = "S"
  }

  attribute {
    name = "created_at"
    type = "N"
  }

  global_secondary_index {
    name     = "UserIdIndex"
    hash_key = "user_id"
    range_key = "created_at"
  }

  ttl {
    attribute_name = "expires_at"
    enabled        = true
  }

  point_in_time_recovery {
    enabled = true
  }

  tags = {
    Name        = "AI Game Generator Sessions"
    Environment = var.environment
  }
}

# Real-time Game Data Table
resource "aws_dynamodb_table" "realtime_game_data" {
  name           = "ai-game-generator-realtime-data"
  billing_mode   = "PAY_PER_REQUEST"
  hash_key       = "game_id"
  range_key      = "timestamp"
  stream_enabled = true
  stream_view_type = "NEW_AND_OLD_IMAGES"

  attribute {
    name = "game_id"
    type = "S"
  }

  attribute {
    name = "timestamp"
    type = "N"
  }

  attribute {
    name = "session_id"
    type = "S"
  }

  attribute {
    name = "event_type"
    type = "S"
  }

  global_secondary_index {
    name     = "SessionIdIndex"
    hash_key = "session_id"
    range_key = "timestamp"
  }

  global_secondary_index {
    name     = "EventTypeIndex"
    hash_key = "event_type"
    range_key = "timestamp"
  }

  ttl {
    attribute_name = "expires_at"
    enabled        = true
  }

  point_in_time_recovery {
    enabled = true
  }

  tags = {
    Name        = "AI Game Generator Real-time Data"
    Environment = var.environment
  }
}

# External Tool Cache Table
resource "aws_dynamodb_table" "external_tool_cache" {
  name           = "ai-game-generator-tool-cache"
  billing_mode   = "PAY_PER_REQUEST"
  hash_key       = "cache_key"

  attribute {
    name = "cache_key"
    type = "S"
  }

  attribute {
    name = "tool_type"
    type = "S"
  }

  attribute {
    name = "created_at"
    type = "N"
  }

  global_secondary_index {
    name     = "ToolTypeIndex"
    hash_key = "tool_type"
    range_key = "created_at"
  }

  ttl {
    attribute_name = "expires_at"
    enabled        = true
  }

  tags = {
    Name        = "AI Game Generator Tool Cache"
    Environment = var.environment
  }
}

# Agent Communication Table
resource "aws_dynamodb_table" "agent_communication" {
  name           = "ai-game-generator-agent-comm"
  billing_mode   = "PAY_PER_REQUEST"
  hash_key       = "communication_id"
  range_key      = "timestamp"
  stream_enabled = true
  stream_view_type = "NEW_AND_OLD_IMAGES"

  attribute {
    name = "communication_id"
    type = "S"
  }

  attribute {
    name = "timestamp"
    type = "N"
  }

  attribute {
    name = "source_agent"
    type = "S"
  }

  attribute {
    name = "target_agent"
    type = "S"
  }

  global_secondary_index {
    name     = "SourceAgentIndex"
    hash_key = "source_agent"
    range_key = "timestamp"
  }

  global_secondary_index {
    name     = "TargetAgentIndex"
    hash_key = "target_agent"
    range_key = "timestamp"
  }

  ttl {
    attribute_name = "expires_at"
    enabled        = true
  }

  point_in_time_recovery {
    enabled = true
  }

  tags = {
    Name        = "AI Game Generator Agent Communication"
    Environment = var.environment
  }
}

# Outputs
output "session_management_table_name" {
  description = "Name of the session management DynamoDB table"
  value       = aws_dynamodb_table.session_management.name
}

output "session_management_table_arn" {
  description = "ARN of the session management DynamoDB table"
  value       = aws_dynamodb_table.session_management.arn
}

output "realtime_game_data_table_name" {
  description = "Name of the real-time game data DynamoDB table"
  value       = aws_dynamodb_table.realtime_game_data.name
}

output "realtime_game_data_table_arn" {
  description = "ARN of the real-time game data DynamoDB table"
  value       = aws_dynamodb_table.realtime_game_data.arn
}

output "external_tool_cache_table_name" {
  description = "Name of the external tool cache DynamoDB table"
  value       = aws_dynamodb_table.external_tool_cache.name
}

output "agent_communication_table_name" {
  description = "Name of the agent communication DynamoDB table"
  value       = aws_dynamodb_table.agent_communication.name
}