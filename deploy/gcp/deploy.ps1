<#
.SYNOPSIS
  Despliegue idempotente en 1 comando de DGE Dengue Heatmap Perú en GCP.
  Pre-comprime datasets, construye dist/gcs_stage/, sube al bucket analítico,
  construye/sube contenedores a Artifact Registry y aplica Terraform.

.EXAMPLE
  .\deploy\gcp\deploy.ps1 -ProjectId "mi-proyecto-gcp" -Region "southamerica-east1" -Environment "prod"
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)]
  [string]$ProjectId,

  [string]$Region = "southamerica-east1",
  [string]$Environment = "prod",
  [string]$BucketName = "",
  [switch]$SkipTerraform,
  [switch]$SkipDockerBuild,
  [switch]$RunJobNow
)

$ErrorActionPreference = "Stop"
$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
if ([string]::IsNullOrWhiteSpace($BucketName)) {
  $BucketName = "$ProjectId-dge-dengue-$Environment"
}

$RepoId = "dge-dengue-$Environment"
$RegistryPrefix = "$Region-docker.pkg.dev/$ProjectId/$RepoId"
$WebImage = "$RegistryPrefix/dge-dengue-web:latest"
$JobImage = "$RegistryPrefix/dge-dengue-job:latest"

Write-Host "=== DGE Dengue Heatmap Perú — Deploy GCP ===" -ForegroundColor Cyan
Write-Host "Proyecto: $ProjectId | Región: $Region | Ambiente: $Environment | Bucket: gs://$BucketName"

if (-not (Get-Command gcloud -ErrorAction SilentlyContinue)) {
  throw "gcloud CLI no está instalado o no está en PATH. Instálalo y ejecuta 'gcloud auth login'."
}

Push-Location $RepoRoot
try {
  Write-Host "[1/6] Ejecutando build_release_and_gcs_stage.py..." -ForegroundColor Yellow
  python scripts/build_release_and_gcs_stage.py --validate-bq-schemas
  if ($LASTEXITCODE -ne 0) { throw "Falló build_release_and_gcs_stage.py" }

  Write-Host "[2/6] Configurando proyecto GCP y APIs base..." -ForegroundColor Yellow
  gcloud config set project $ProjectId | Out-Null
  gcloud services enable run.googleapis.com storage.googleapis.com bigquery.googleapis.com `
    cloudscheduler.googleapis.com artifactregistry.googleapis.com cloudbuild.googleapis.com iam.googleapis.com

  if (-not $SkipDockerBuild) {
    Write-Host "[3/6] Asegurando repositorio Artifact Registry y construyendo imágenes (Cloud Build)..." -ForegroundColor Yellow
    $repoExists = gcloud artifacts repositories describe $RepoId --location=$Region 2>$null
    if ($LASTEXITCODE -ne 0) {
      gcloud artifacts repositories create $RepoId --repository-format=docker --location=$Region `
        --description="Imágenes Docker DGE Dengue Heatmap Perú"
    }

    $tmpWebCb = [System.IO.Path]::GetTempFileName() + ".yaml"
    @"
steps:
- name: 'gcr.io/cloud-builders/docker'
  args: ['build', '-f', 'deploy/gcp/Dockerfile', '-t', '$WebImage', '.']
images: ['$WebImage']
"@ | Set-Content -Path $tmpWebCb -Encoding UTF8
    gcloud builds submit --config=$tmpWebCb .
    Remove-Item $tmpWebCb -Force -ErrorAction SilentlyContinue
    if ($LASTEXITCODE -ne 0) { throw "Falló Cloud Build de imagen web" }

    $tmpJobCb = [System.IO.Path]::GetTempFileName() + ".yaml"
    @"
steps:
- name: 'gcr.io/cloud-builders/docker'
  args: ['build', '-f', 'deploy/gcp/Dockerfile.job', '-t', '$JobImage', '.']
images: ['$JobImage']
"@ | Set-Content -Path $tmpJobCb -Encoding UTF8
    gcloud builds submit --config=$tmpJobCb .
    Remove-Item $tmpJobCb -Force -ErrorAction SilentlyContinue
    if ($LASTEXITCODE -ne 0) { throw "Falló Cloud Build de imagen job" }
  } else {
    Write-Host "[3/6] SkipDockerBuild activo." -ForegroundColor DarkGray
  }

  if (-not $SkipTerraform) {
    Write-Host "[4/6] Aplicando infraestructura con Terraform..." -ForegroundColor Yellow
    if (-not (Get-Command terraform -ErrorAction SilentlyContinue)) {
      throw "terraform no está instalado. Instálalo o usa -SkipTerraform."
    }
    Push-Location (Join-Path $RepoRoot "deploy\gcp\terraform")
    try {
      terraform init -input=false
      terraform apply -auto-approve `
        -var="project_id=$ProjectId" `
        -var="region=$Region" `
        -var="environment=$Environment" `
        -var="bucket_name=$BucketName" `
        -var="web_image=$WebImage" `
        -var="job_image=$JobImage"
      if ($LASTEXITCODE -ne 0) { throw "Falló terraform apply" }
    } finally {
      Pop-Location
    }
  } else {
    Write-Host "[4/6] SkipTerraform activo." -ForegroundColor DarkGray
  }

  Write-Host "[5/6] Subiendo dist/gcs_stage/ -> gs://$BucketName/ ..." -ForegroundColor Yellow
  gcloud storage rsync -r --checksums-only dist/gcs_stage/ "gs://$BucketName/"
  if ($LASTEXITCODE -ne 0) { throw "Falló rsync al bucket GCS" }

  if ($RunJobNow) {
    Write-Host "[6/6] Ejecutando Cloud Run Job semanal..." -ForegroundColor Yellow
    gcloud run jobs execute "dge-dengue-weekly-job-$Environment" --region=$Region --wait
  } else {
    Write-Host "[6/6] Listo. Usa -RunJobNow para ejecutar el job inmediatamente." -ForegroundColor Green
  }

  Write-Host "=== Despliegue finalizado ===" -ForegroundColor Green
  Write-Host "Consultas analíticas: deploy/gcp/analytics_queries.sql"
} finally {
  Pop-Location
}
