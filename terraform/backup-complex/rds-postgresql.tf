# RDS PostgreSQL Database for persistent agent memory and user data
resource "aws_db_subnet_group" "ai_game_generator_db_subnet_group" {
  name       = "ai-game-generator-db-subnet-group"
  subnet_ids = [aws_subnet.private_subnet_1.id, aws_subnet.private_subnet_2.id]

  tags = {
    Name = "AI Game Generator DB subnet group"
  }
}

resource "aws_security_group" "rds_security_group" {
  name_prefix = "ai-game-generator-rds-"
  vpc_id      = aws_vpc.main.id

  ingress {
    from_port   = 5432
    to_port     = 5432
    protocol    = "tcp"
    cidr_blocks = [aws_vpc.main.cidr_block]
  }

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }

  tags = {
    Name = "AI Game Generator RDS Security Group"
  }
}

resource "aws_db_instance" "ai_game_generator_postgres" {
  identifier = "ai-game-generator-postgres"
  
  # Database configuration
  engine         = "postgres"
  engine_version = "15.4"
  instance_class = "db.t3.micro"
  
  # Storage configuration
  allocated_storage     = 20
  max_allocated_storage = 100
  storage_type          = "gp2"
  storage_encrypted     = true
  
  # Database settings
  db_name  = "ai_game_generator"
  username = var.db_username
  password = var.db_password
  port     = 5432
  
  # Network configuration
  db_subnet_group_name   = aws_db_subnet_group.ai_game_generator_db_subnet_group.name
  vpc_security_group_ids = [aws_security_group.rds_security_group.id]
  publicly_accessible    = false
  
  # Backup configuration
  backup_retention_period = 7
  backup_window          = "03:00-04:00"
  maintenance_window     = "sun:04:00-sun:05:00"
  
  # Monitoring
  monitoring_interval = 60
  monitoring_role_arn = aws_iam_role.rds_monitoring_role.arn
  
  # Performance Insights
  performance_insights_enabled = true
  performance_insights_retention_period = 7
  
  # Deletion protection
  deletion_protection = false
  skip_final_snapshot = true
  
  tags = {
    Name = "AI Game Generator PostgreSQL"
    Environment = var.environment
  }
}

# IAM role for RDS monitoring
resource "aws_iam_role" "rds_monitoring_role" {
  name = "rds-monitoring-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Action = "sts:AssumeRole"
        Effect = "Allow"
        Principal = {
          Service = "monitoring.rds.amazonaws.com"
        }
      }
    ]
  })
}

resource "aws_iam_role_policy_attachment" "rds_monitoring_policy" {
  role       = aws_iam_role.rds_monitoring_role.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonRDSEnhancedMonitoringRole"
}

# VPC and subnet resources (if not already defined)
resource "aws_vpc" "main" {
  count = var.create_vpc ? 1 : 0
  
  cidr_block           = "10.0.0.0/16"
  enable_dns_hostnames = true
  enable_dns_support   = true

  tags = {
    Name = "AI Game Generator VPC"
  }
}

resource "aws_subnet" "private_subnet_1" {
  count = var.create_vpc ? 1 : 0
  
  vpc_id            = aws_vpc.main[0].id
  cidr_block        = "10.0.1.0/24"
  availability_zone = data.aws_availability_zones.available.names[0]

  tags = {
    Name = "Private Subnet 1"
  }
}

resource "aws_subnet" "private_subnet_2" {
  count = var.create_vpc ? 1 : 0
  
  vpc_id            = aws_vpc.main[0].id
  cidr_block        = "10.0.2.0/24"
  availability_zone = data.aws_availability_zones.available.names[1]

  tags = {
    Name = "Private Subnet 2"
  }
}

data "aws_availability_zones" "available" {
  state = "available"
}

# Database variables
variable "db_username" {
  description = "Database username"
  type        = string
  default     = "ai_game_admin"
}

variable "db_password" {
  description = "Database password"
  type        = string
  sensitive   = true
}

# Note: Variables are defined in variables.tf

# Outputs
output "rds_endpoint" {
  description = "RDS instance endpoint"
  value       = aws_db_instance.ai_game_generator_postgres.endpoint
}

output "rds_port" {
  description = "RDS instance port"
  value       = aws_db_instance.ai_game_generator_postgres.port
}

output "database_name" {
  description = "Database name"
  value       = aws_db_instance.ai_game_generator_postgres.db_name
}