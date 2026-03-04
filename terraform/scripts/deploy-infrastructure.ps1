# PowerShell script to deploy infrastructure
param(
    [Parameter(Mandatory=$true)]
    [ValidateSet("dev", "staging", "prod")]
    [string]$Environment,
    
    [switch]$AutoApprove,
    [switch]$Destroy,
    [switch]$PlanOnly
)

Write-Host "Deploying infrastructure for environment: $Environment" -ForegroundColor Green

# Set working directory to terraform folder
$TerraformDir = Split-Path -Parent $PSScriptRoot
Set-Location $TerraformDir

# Verify Terraform is initialized
if (-not (Test-Path ".terraform")) {
    Write-Error "Terraform not initialized. Run init-terraform.ps1 first."
    exit 1
}

# Check if environment variables file exists
$VarFile = "environments/$Environment.tfvars"
if (-not (Test-Path $VarFile)) {
    Write-Error "Environment variables file not found: $VarFile"
    Write-Host "Please create the file based on terraform.tfvars.example" -ForegroundColor Yellow
    exit 1
}

# Validate Terraform configuration
Write-Host "Validating Terraform configuration..." -ForegroundColor Yellow
terraform validate
if ($LASTEXITCODE -ne 0) {
    Write-Error "Terraform configuration validation failed"
    exit 1
}

if ($Destroy) {
    # Destroy infrastructure
    Write-Host "Destroying infrastructure for $Environment..." -ForegroundColor Red
    Write-Host "WARNING: This will destroy all resources!" -ForegroundColor Red
    
    if (-not $AutoApprove) {
        $Confirmation = Read-Host "Are you sure you want to destroy all resources? (yes/no)"
        if ($Confirmation -ne "yes") {
            Write-Host "Destruction cancelled" -ForegroundColor Yellow
            exit 0
        }
    }
    
    terraform destroy -var-file=$VarFile $(if ($AutoApprove) { "-auto-approve" })
} else {
    # Plan infrastructure changes
    Write-Host "Planning infrastructure changes..." -ForegroundColor Yellow
    terraform plan -var-file=$VarFile -out="$Environment.tfplan"
    
    if ($LASTEXITCODE -ne 0) {
        Write-Error "Terraform planning failed"
        exit 1
    }
    
    if ($PlanOnly) {
        Write-Host "Plan completed. Review the changes above." -ForegroundColor Green
        exit 0
    }
    
    # Apply infrastructure changes
    if (-not $AutoApprove) {
        Write-Host "Review the plan above and confirm to proceed..." -ForegroundColor Yellow
        $Confirmation = Read-Host "Apply these changes? (yes/no)"
        if ($Confirmation -ne "yes") {
            Write-Host "Deployment cancelled" -ForegroundColor Yellow
            exit 0
        }
    }
    
    Write-Host "Applying infrastructure changes..." -ForegroundColor Yellow
    terraform apply "$Environment.tfplan"
    
    if ($LASTEXITCODE -eq 0) {
        Write-Host "Infrastructure deployed successfully!" -ForegroundColor Green
        
        # Show important outputs
        Write-Host "`nImportant outputs:" -ForegroundColor Cyan
        terraform output
        
        # Save outputs to file
        terraform output -json | Out-File -FilePath "outputs-$Environment.json" -Encoding UTF8
        Write-Host "`nOutputs saved to outputs-$Environment.json" -ForegroundColor Green
    } else {
        Write-Error "Infrastructure deployment failed"
        exit 1
    }
}

Write-Host "`nDeployment completed for $Environment environment" -ForegroundColor Green