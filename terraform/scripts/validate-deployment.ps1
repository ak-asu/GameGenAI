# PowerShell script to validate Terraform deployment
param(
    [Parameter(Mandatory=$true)]
    [ValidateSet("dev", "staging", "prod")]
    [string]$Environment
)

Write-Host "Validating deployment for environment: $Environment" -ForegroundColor Green

# Set working directory to terraform folder
$TerraformDir = Split-Path -Parent $PSScriptRoot
Set-Location $TerraformDir

# Function to check if a resource exists
function Test-AWSResource {
    param(
        [string]$ResourceType,
        [string]$ResourceId,
        [string]$Description
    )
    
    Write-Host "Checking $Description..." -ForegroundColor Yellow
    
    try {
        switch ($ResourceType) {
            "s3-bucket" {
                aws s3api head-bucket --bucket $ResourceId 2>$null
            }
            "dynamodb-table" {
                aws dynamodb describe-table --table-name $ResourceId --query "Table.TableName" --output text 2>$null
            }
            "bedrock-agent" {
                aws bedrock-agent get-agent --agent-id $ResourceId --query "agent.agentId" --output text 2>$null
            }
            "sagemaker-endpoint" {
                aws sagemaker describe-endpoint --endpoint-name $ResourceId --query "EndpointName" --output text 2>$null
            }
            "glue-database" {
                aws glue get-database --name $ResourceId --query "Database.Name" --output text 2>$null
            }
            "api-gateway" {
                aws apigateway get-rest-api --rest-api-id $ResourceId --query "id" --output text 2>$null
            }
        }
        
        if ($LASTEXITCODE -eq 0) {
            Write-Host "✓ $Description exists" -ForegroundColor Green
            return $true
        } else {
            Write-Host "✗ $Description not found" -ForegroundColor Red
            return $false
        }
    } catch {
        Write-Host "✗ Error checking $Description" -ForegroundColor Red
        return $false
    }
}

# Get Terraform outputs
Write-Host "Retrieving Terraform outputs..." -ForegroundColor Yellow
$OutputsFile = "outputs-$Environment.json"

if (-not (Test-Path $OutputsFile)) {
    Write-Host "Outputs file not found. Running terraform output..." -ForegroundColor Yellow
    terraform output -json | Out-File -FilePath $OutputsFile -Encoding UTF8
}

if (Test-Path $OutputsFile) {
    $Outputs = Get-Content $OutputsFile | ConvertFrom-Json
    Write-Host "Terraform outputs loaded successfully" -ForegroundColor Green
} else {
    Write-Error "Could not retrieve Terraform outputs"
    exit 1
}

# Validation results
$ValidationResults = @()

# Validate state backend
Write-Host "`nValidating state backend..." -ForegroundColor Cyan
$StateBucket = "ai-game-generator-terraform-state-$Environment"
$LockTable = "ai-game-generator-terraform-locks-$Environment"

$ValidationResults += Test-AWSResource -ResourceType "s3-bucket" -ResourceId $StateBucket -Description "Terraform state bucket"
$ValidationResults += Test-AWSResource -ResourceType "dynamodb-table" -ResourceId $LockTable -Description "Terraform lock table"

# Validate Bedrock resources
Write-Host "`nValidating Bedrock resources..." -ForegroundColor Cyan
if ($Outputs.bedrock_agent_id) {
    $ValidationResults += Test-AWSResource -ResourceType "bedrock-agent" -ResourceId $Outputs.bedrock_agent_id.value -Description "Bedrock Agent"
}

if ($Outputs.s3_bucket_name) {
    $ValidationResults += Test-AWSResource -ResourceType "s3-bucket" -ResourceId $Outputs.s3_bucket_name.value -Description "Game templates S3 bucket"
}

# Validate SageMaker resources
Write-Host "`nValidating SageMaker resources..." -ForegroundColor Cyan
if ($Outputs.game_quality_endpoint_name) {
    $ValidationResults += Test-AWSResource -ResourceType "sagemaker-endpoint" -ResourceId $Outputs.game_quality_endpoint_name.value -Description "Game quality endpoint"
}

if ($Outputs.engagement_endpoint_name) {
    $ValidationResults += Test-AWSResource -ResourceType "sagemaker-endpoint" -ResourceId $Outputs.engagement_endpoint_name.value -Description "Engagement prediction endpoint"
}

# Validate Glue resources
Write-Host "`nValidating Glue resources..." -ForegroundColor Cyan
if ($Outputs.glue_database_name) {
    $ValidationResults += Test-AWSResource -ResourceType "glue-database" -ResourceId $Outputs.glue_database_name.value -Description "Glue database"
}

# Validate API Gateway
Write-Host "`nValidating API Gateway..." -ForegroundColor Cyan
if ($Outputs.api_gateway_id) {
    $ValidationResults += Test-AWSResource -ResourceType "api-gateway" -ResourceId $Outputs.api_gateway_id.value -Description "API Gateway"
}

# Summary
Write-Host "`nValidation Summary:" -ForegroundColor Cyan
$SuccessCount = ($ValidationResults | Where-Object { $_ -eq $true }).Count
$TotalCount = $ValidationResults.Count

Write-Host "Passed: $SuccessCount/$TotalCount" -ForegroundColor $(if ($SuccessCount -eq $TotalCount) { "Green" } else { "Yellow" })

if ($SuccessCount -eq $TotalCount) {
    Write-Host "All resources validated successfully!" -ForegroundColor Green
    
    # Display important endpoints
    Write-Host "`nImportant endpoints:" -ForegroundColor Cyan
    if ($Outputs.api_gateway_dev_url) {
        Write-Host "API Gateway (Dev): $($Outputs.api_gateway_dev_url.value)" -ForegroundColor White
    }
    if ($Outputs.api_gateway_prod_url) {
        Write-Host "API Gateway (Prod): $($Outputs.api_gateway_prod_url.value)" -ForegroundColor White
    }
    
    exit 0
} else {
    Write-Host "Some resources failed validation. Check the output above." -ForegroundColor Red
    exit 1
}