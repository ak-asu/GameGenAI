# PowerShell script to initialize Terraform for Windows
param(
    [Parameter(Mandatory=$true)]
    [ValidateSet("dev", "staging", "prod")]
    [string]$Environment
)

Write-Host "Initializing Terraform for environment: $Environment" -ForegroundColor Green

# Set working directory to terraform folder
$TerraformDir = Split-Path -Parent $PSScriptRoot
Set-Location $TerraformDir

# Check if Terraform is installed
if (-not (Get-Command terraform -ErrorAction SilentlyContinue)) {
    Write-Error "Terraform is not installed or not in PATH"
    exit 1
}

# Check if AWS CLI is installed and configured
if (-not (Get-Command aws -ErrorAction SilentlyContinue)) {
    Write-Error "AWS CLI is not installed or not in PATH"
    exit 1
}

# Verify AWS credentials
Write-Host "Verifying AWS credentials..." -ForegroundColor Yellow
try {
    aws sts get-caller-identity | Out-Null
    Write-Host "AWS credentials verified" -ForegroundColor Green
} catch {
    Write-Error "AWS credentials not configured or invalid"
    exit 1
}

# Bootstrap state backend if it doesn't exist
Write-Host "Checking if state backend exists..." -ForegroundColor Yellow
$StateBucket = "ai-game-generator-terraform-state-$Environment"
$BucketExists = aws s3api head-bucket --bucket $StateBucket 2>$null
if ($LASTEXITCODE -ne 0) {
    Write-Host "State backend doesn't exist. Creating..." -ForegroundColor Yellow
    
    # Apply bootstrap configuration
    Set-Location "bootstrap"
    terraform init
    terraform plan -var="environment=$Environment" -out="bootstrap.tfplan"
    terraform apply "bootstrap.tfplan"
    
    if ($LASTEXITCODE -ne 0) {
        Write-Error "Failed to create state backend"
        exit 1
    }
    
    Set-Location ".."
    Write-Host "State backend created successfully" -ForegroundColor Green
}

# Initialize main Terraform configuration
Write-Host "Initializing main Terraform configuration..." -ForegroundColor Yellow

# Create backend configuration file
$BackendConfig = @"
bucket         = "ai-game-generator-terraform-state-$Environment"
key            = "ai-game-generator/$Environment/terraform.tfstate"
region         = "us-east-1"
dynamodb_table = "ai-game-generator-terraform-locks-$Environment"
encrypt        = true
"@

$BackendConfig | Out-File -FilePath "backend-$Environment.hcl" -Encoding UTF8

# Initialize with backend configuration
terraform init -backend-config="backend-$Environment.hcl" -reconfigure

if ($LASTEXITCODE -eq 0) {
    Write-Host "Terraform initialized successfully for $Environment environment" -ForegroundColor Green
} else {
    Write-Error "Failed to initialize Terraform"
    exit 1
}

Write-Host "Next steps:" -ForegroundColor Cyan
Write-Host "1. Review and customize environments/$Environment.tfvars" -ForegroundColor White
Write-Host "2. Run: terraform plan -var-file=`"environments/$Environment.tfvars`"" -ForegroundColor White
Write-Host "3. Run: terraform apply -var-file=`"environments/$Environment.tfvars`"" -ForegroundColor White