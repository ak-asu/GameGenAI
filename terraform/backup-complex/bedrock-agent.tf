# Amazon Bedrock Agent Configuration
resource "aws_bedrock_agent" "game_generator_agent" {
  agent_name                  = "ai-game-generator-agent"
  agent_resource_role_arn     = aws_iam_role.bedrock_agent_role.arn
  foundation_model           = "amazon.nova-pro-v1:0"
  description                = "AI agent for game generation with reasoning capabilities"
  idle_session_ttl_in_seconds = 1800
  
  instruction = <<EOF
You are an AI game generation agent that creates 2D browser games from natural language prompts. 
You have access to game templates, code generation capabilities, and quality assessment tools.
Always use reasoning to explain your decisions and provide transparent game generation logic.

Your capabilities include:
1. Analyzing user prompts for game requirements
2. Selecting appropriate game templates and mechanics
3. Generating HTML5/JavaScript game code
4. Providing quality assessments and recommendations
5. Explaining your reasoning process step by step

When generating games:
- Use HTML5 Canvas for rendering
- Implement keyboard controls
- Target 60fps performance
- Write clean, bug-free code
- Include simple 2D graphics
- Provide clear game instructions
EOF

  agent_collaboration_role = "SUPERVISOR"
  
  tags = {
    Project     = var.project_name
    Environment = var.environment
    Purpose     = "AI Game Generation"
  }
}

# Create agent alias for deployment
resource "aws_bedrock_agent_alias" "game_generator_alias" {
  agent_alias_name = "production"
  agent_id         = aws_bedrock_agent.game_generator_agent.id
  description      = "Production alias for AI game generator agent"
  
  tags = {
    Project     = var.project_name
    Environment = var.environment
  }
}

# Knowledge Base for Game Templates
resource "aws_bedrock_knowledge_base" "game_templates" {
  name        = "game-templates-kb"
  description = "Knowledge base containing game templates and patterns"
  role_arn    = aws_iam_role.bedrock_kb_role.arn

  knowledge_base_configuration {
    vector_knowledge_base_configuration {
      embedding_model_arn = "arn:aws:bedrock:${data.aws_region.current.name}::foundation-model/amazon.titan-embed-text-v1"
    }
    type = "VECTOR"
  }

  storage_configuration {
    opensearch_serverless_configuration {
      collection_arn    = aws_opensearchserverless_collection.kb_collection.arn
      vector_index_name = "game-templates-index"
      field_mapping {
        vector_field   = "vector"
        text_field     = "text"
        metadata_field = "metadata"
      }
    }
    type = "OPENSEARCH_SERVERLESS"
  }
  
  tags = {
    Project     = var.project_name
    Environment = var.environment
  }
}

# OpenSearch Serverless Collection for Knowledge Base
resource "aws_opensearchserverless_collection" "kb_collection" {
  name = "${var.project_name}-kb-collection"
  type = "VECTORSEARCH"
  
  tags = {
    Project     = var.project_name
    Environment = var.environment
  }
}

# OpenSearch Serverless Security Policy
resource "aws_opensearchserverless_security_policy" "kb_encryption_policy" {
  name = "${var.project_name}-kb-encryption-policy"
  type = "encryption"
  
  policy = jsonencode({
    Rules = [
      {
        Resource = [
          "collection/${var.project_name}-kb-collection"
        ]
        ResourceType = "collection"
      }
    ]
    AWSOwnedKey = true
  })
}

resource "aws_opensearchserverless_security_policy" "kb_network_policy" {
  name = "${var.project_name}-kb-network-policy"
  type = "network"
  
  policy = jsonencode([
    {
      Rules = [
        {
          Resource = [
            "collection/${var.project_name}-kb-collection"
          ]
          ResourceType = "collection"
        }
      ]
      AllowFromPublic = true
    }
  ])
}

# Data Access Policy for OpenSearch Serverless
resource "aws_opensearchserverless_access_policy" "kb_data_policy" {
  name = "${var.project_name}-kb-data-policy"
  type = "data"
  
  policy = jsonencode([
    {
      Rules = [
        {
          Resource = [
            "collection/${var.project_name}-kb-collection"
          ]
          Permission = [
            "aoss:CreateCollectionItems",
            "aoss:DeleteCollectionItems", 
            "aoss:UpdateCollectionItems",
            "aoss:DescribeCollectionItems"
          ]
          ResourceType = "collection"
        },
        {
          Resource = [
            "index/${var.project_name}-kb-collection/*"
          ]
          Permission = [
            "aoss:CreateIndex",
            "aoss:DeleteIndex",
            "aoss:UpdateIndex",
            "aoss:DescribeIndex",
            "aoss:ReadDocument",
            "aoss:WriteDocument"
          ]
          ResourceType = "index"
        }
      ]
      Principal = [
        aws_iam_role.bedrock_kb_role.arn
      ]
    }
  ])
}