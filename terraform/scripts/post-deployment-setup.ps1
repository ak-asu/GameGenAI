# PowerShell script for post-deployment setup tasks
param(
    [Parameter(Mandatory=$true)]
    [ValidateSet("dev", "staging", "prod")]
    [string]$Environment
)

Write-Host "Running post-deployment setup for environment: $Environment" -ForegroundColor Green

# Set working directory to terraform folder
$TerraformDir = Split-Path -Parent $PSScriptRoot
Set-Location $TerraformDir

# Function to safely get Terraform output
function Get-TerraformOutput {
    param([string]$OutputName)
    
    try {
        $Output = terraform output -raw $OutputName 2>$null
        if ($LASTEXITCODE -eq 0) {
            return $Output
        }
    } catch {
        Write-Warning "Could not retrieve output: $OutputName"
    }
    return $null
}

Write-Host "Retrieving deployment outputs..." -ForegroundColor Yellow

# Get key outputs
$S3Bucket = Get-TerraformOutput "s3_bucket_name"
$KnowledgeBaseId = Get-TerraformOutput "knowledge_base_id"
$SageMakerBucket = Get-TerraformOutput "sagemaker_bucket_name"
$ApiGatewayUrl = Get-TerraformOutput "api_gateway_dev_url"
$BedrockAgentId = Get-TerraformOutput "bedrock_agent_id"

# Task 1: Upload game templates to Knowledge Base S3 bucket
if ($S3Bucket) {
    Write-Host "`nUploading game templates to Knowledge Base..." -ForegroundColor Cyan
    
    $TemplateFiles = @(
        "docs/game-templates-reference.md",
        "docs/game-development-guidelines.md",
        "docs/monitoring-and-observability-guide.md"
    )
    
    foreach ($File in $TemplateFiles) {
        if (Test-Path "../$File") {
            $Key = "templates/" + (Split-Path $File -Leaf)
            Write-Host "Uploading $File to s3://$S3Bucket/$Key" -ForegroundColor White
            aws s3 cp "../$File" "s3://$S3Bucket/$Key"
            
            if ($LASTEXITCODE -eq 0) {
                Write-Host "✓ Uploaded successfully" -ForegroundColor Green
            } else {
                Write-Host "✗ Upload failed" -ForegroundColor Red
            }
        } else {
            Write-Warning "File not found: $File"
        }
    }
} else {
    Write-Warning "S3 bucket name not found in outputs"
}

# Task 2: Create sample SageMaker model artifacts
if ($SageMakerBucket) {
    Write-Host "`nCreating sample SageMaker model artifacts..." -ForegroundColor Cyan
    
    # Create temporary model files
    $TempDir = New-Item -ItemType Directory -Path "temp-models" -Force
    
    # Create sample game quality model
    $GameQualityModel = @"
import json
import joblib
import numpy as np

def model_fn(model_dir):
    # Load your trained model here
    # This is a placeholder implementation
    return None

def input_fn(request_body, request_content_type):
    if request_content_type == 'application/json':
        return json.loads(request_body)
    else:
        raise ValueError(f"Unsupported content type: {request_content_type}")

def predict_fn(input_data, model):
    # Placeholder quality assessment logic
    code_length = len(input_data.get('code', ''))
    complexity_score = min(code_length / 1000, 1.0)
    
    return {
        'quality_score': 0.7 + (complexity_score * 0.3),
        'recommendations': [
            'Consider adding more comments',
            'Optimize performance for mobile devices',
            'Add error handling'
        ],
        'performance_metrics': {
            'predicted_fps': 60,
            'memory_usage': 50,
            'load_time': 2.5
        }
    }

def output_fn(prediction, content_type):
    if content_type == 'application/json':
        return json.dumps(prediction)
    else:
        raise ValueError(f"Unsupported content type: {content_type}")
"@
    
    $GameQualityModel | Out-File -FilePath "$TempDir/inference.py" -Encoding UTF8
    
    # Create model archive
    Compress-Archive -Path "$TempDir/inference.py" -DestinationPath "$TempDir/game-quality-model.tar.gz" -Force
    
    # Upload to S3
    Write-Host "Uploading game quality model to S3..." -ForegroundColor White
    aws s3 cp "$TempDir/game-quality-model.tar.gz" "s3://$SageMakerBucket/models/game-quality-model.tar.gz"
    
    if ($LASTEXITCODE -eq 0) {
        Write-Host "✓ Game quality model uploaded" -ForegroundColor Green
    } else {
        Write-Host "✗ Game quality model upload failed" -ForegroundColor Red
    }
    
    # Create engagement model
    $EngagementModel = @"
import json
import numpy as np

def model_fn(model_dir):
    return None

def input_fn(request_body, request_content_type):
    if request_content_type == 'application/json':
        return json.loads(request_body)
    else:
        raise ValueError(f"Unsupported content type: {request_content_type}")

def predict_fn(input_data, model):
    features = input_data.get('features', {})
    
    # Simple engagement prediction logic
    game_type = features.get('game_type', 'arcade')
    difficulty = features.get('difficulty', 'medium')
    
    base_score = 0.6
    if game_type == 'puzzle':
        base_score += 0.1
    if difficulty == 'easy':
        base_score += 0.15
    
    return {
        'engagement_score': min(base_score, 1.0),
        'retention_probability': 0.7,
        'improvements': [
            'Add progressive difficulty',
            'Include achievement system',
            'Add social features'
        ]
    }

def output_fn(prediction, content_type):
    if content_type == 'application/json':
        return json.dumps(prediction)
    else:
        raise ValueError(f"Unsupported content type: {content_type}")
"@
    
    $EngagementModel | Out-File -FilePath "$TempDir/engagement_inference.py" -Encoding UTF8
    Compress-Archive -Path "$TempDir/engagement_inference.py" -DestinationPath "$TempDir/engagement-model.tar.gz" -Force
    
    Write-Host "Uploading engagement model to S3..." -ForegroundColor White
    aws s3 cp "$TempDir/engagement-model.tar.gz" "s3://$SageMakerBucket/models/engagement-model.tar.gz"
    
    if ($LASTEXITCODE -eq 0) {
        Write-Host "✓ Engagement model uploaded" -ForegroundColor Green
    } else {
        Write-Host "✗ Engagement model upload failed" -ForegroundColor Red
    }
    
    # Cleanup
    Remove-Item -Recurse -Force $TempDir
} else {
    Write-Warning "SageMaker bucket name not found in outputs"
}

# Task 3: Test API Gateway endpoints
if ($ApiGatewayUrl) {
    Write-Host "`nTesting API Gateway endpoints..." -ForegroundColor Cyan
    
    try {
        # Test health endpoint
        Write-Host "Testing health endpoint..." -ForegroundColor White
        $HealthResponse = Invoke-RestMethod -Uri "$ApiGatewayUrl/health" -Method GET -TimeoutSec 10
        Write-Host "✓ Health endpoint responding" -ForegroundColor Green
    } catch {
        Write-Host "✗ Health endpoint test failed: $($_.Exception.Message)" -ForegroundColor Red
    }
    
    # Test CORS
    try {
        Write-Host "Testing CORS configuration..." -ForegroundColor White
        $CorsResponse = Invoke-WebRequest -Uri "$ApiGatewayUrl/health" -Method OPTIONS -TimeoutSec 10
        if ($CorsResponse.Headers["Access-Control-Allow-Origin"]) {
            Write-Host "✓ CORS configured" -ForegroundColor Green
        } else {
            Write-Host "⚠ CORS headers not found" -ForegroundColor Yellow
        }
    } catch {
        Write-Host "⚠ CORS test failed: $($_.Exception.Message)" -ForegroundColor Yellow
    }
} else {
    Write-Warning "API Gateway URL not found in outputs"
}

# Task 4: Verify Bedrock Agent status
if ($BedrockAgentId) {
    Write-Host "`nChecking Bedrock Agent status..." -ForegroundColor Cyan
    
    try {
        $AgentStatus = aws bedrock-agent get-agent --agent-id $BedrockAgentId --query "agent.agentStatus" --output text
        
        if ($AgentStatus -eq "PREPARED") {
            Write-Host "✓ Bedrock Agent is ready" -ForegroundColor Green
        } elseif ($AgentStatus -eq "PREPARING") {
            Write-Host "⚠ Bedrock Agent is still preparing" -ForegroundColor Yellow
        } else {
            Write-Host "⚠ Bedrock Agent status: $AgentStatus" -ForegroundColor Yellow
        }
    } catch {
        Write-Host "✗ Could not check Bedrock Agent status" -ForegroundColor Red
    }
} else {
    Write-Warning "Bedrock Agent ID not found in outputs"
}

# Task 5: Create environment configuration file
Write-Host "`nCreating environment configuration file..." -ForegroundColor Cyan

$EnvConfig = @{
    environment = $Environment
    deployment_date = (Get-Date).ToString("yyyy-MM-dd HH:mm:ss")
    s3_bucket = $S3Bucket
    knowledge_base_id = $KnowledgeBaseId
    sagemaker_bucket = $SageMakerBucket
    api_gateway_url = $ApiGatewayUrl
    bedrock_agent_id = $BedrockAgentId
}

$EnvConfig | ConvertTo-Json -Depth 3 | Out-File -FilePath "deployment-config-$Environment.json" -Encoding UTF8
Write-Host "✓ Configuration saved to deployment-config-$Environment.json" -ForegroundColor Green

# Task 6: Display next steps
Write-Host "`nPost-deployment setup completed!" -ForegroundColor Green
Write-Host "`nNext steps:" -ForegroundColor Cyan
Write-Host "1. Test the complete workflow by generating a game" -ForegroundColor White
Write-Host "2. Monitor CloudWatch dashboards for system health" -ForegroundColor White
Write-Host "3. Set up additional monitoring alerts if needed" -ForegroundColor White
Write-Host "4. Configure backup strategies for critical data" -ForegroundColor White
Write-Host "5. Review and optimize costs in AWS Cost Explorer" -ForegroundColor White

if ($ApiGatewayUrl) {
    Write-Host "`nAPI Gateway URL: $ApiGatewayUrl" -ForegroundColor Yellow
    Write-Host "Test with: curl $ApiGatewayUrl/health" -ForegroundColor White
}

Write-Host "`nDeployment configuration saved to: deployment-config-$Environment.json" -ForegroundColor Yellow