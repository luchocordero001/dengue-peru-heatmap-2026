#!/usr/bin/env bash
# =============================================================================
# deploy.sh — Despliegue idempotente en 1 comando (Linux/macOS/Cloud Shell)
# Uso:
#   ./deploy/gcp/deploy.sh <PROJECT_ID> [REGION] [ENV] [BUCKET_NAME]
# Ejemplo:
#   ./deploy/gcp/deploy.sh mi-proyecto-gcp southamerica-east1 prod
# =============================================================================
set -euo pipefail

PROJECT_ID="${1:?Uso: $0 <PROJECT_ID> [REGION] [ENV] [BUCKET_NAME]}"
REGION="${2:-southamerica-east1}"
ENVIRONMENT="${3:-prod}"
BUCKET_NAME="${4:-${PROJECT_ID}-dge-dengue-${ENVIRONMENT}}"
REPO_ID="dge-dengue-${ENVIRONMENT}"
REGISTRY="${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPO_ID}"
WEB_IMAGE="${REGISTRY}/dge-dengue-web:latest"
JOB_IMAGE="${REGISTRY}/dge-dengue-job:latest"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"
cd "${REPO_ROOT}"

echo "=== DGE Dengue Heatmap Perú — Deploy GCP ==="
echo "Proyecto: ${PROJECT_ID} | Región: ${REGION} | Ambiente: ${ENVIRONMENT} | Bucket: gs://${BUCKET_NAME}"

command -v gcloud >/dev/null 2>&1 || { echo "[ERROR] gcloud CLI no está instalado."; exit 1; }

echo "[1/5] Pre-compresión .gz + staging analítico GCS..."
python3 scripts/build_release_and_gcs_stage.py --validate-bq-schemas

echo "[2/5] Configurando proyecto y habilitando APIs..."
gcloud config set project "${PROJECT_ID}" >/dev/null
gcloud services enable \
  run.googleapis.com \
  storage.googleapis.com \
  bigquery.googleapis.com \
  cloudscheduler.googleapis.com \
  artifactregistry.googleapis.com \
  cloudbuild.googleapis.com \
  iam.googleapis.com

echo "[3/5] Asegurando Artifact Registry y construyendo imágenes..."
if ! gcloud artifacts repositories describe "${REPO_ID}" --location="${REGION}" >/dev/null 2>&1; then
  gcloud artifacts repositories create "${REPO_ID}" \
    --repository-format=docker \
    --location="${REGION}" \
    --description="Imágenes Docker DGE Dengue Heatmap Perú"
fi

TMP_WEB_CB="$(mktemp --suffix=.yaml)"
TMP_JOB_CB="$(mktemp --suffix=.yaml)"
trap 'rm -f "${TMP_WEB_CB}" "${TMP_JOB_CB}"' EXIT

cat > "${TMP_WEB_CB}" <<EOF
steps:
- name: 'gcr.io/cloud-builders/docker'
  args: ['build', '-f', 'deploy/gcp/Dockerfile', '-t', '${WEB_IMAGE}', '.']
images: ['${WEB_IMAGE}']
EOF

cat > "${TMP_JOB_CB}" <<EOF
steps:
- name: 'gcr.io/cloud-builders/docker'
  args: ['build', '-f', 'deploy/gcp/Dockerfile.job', '-t', '${JOB_IMAGE}', '.']
images: ['${JOB_IMAGE}']
EOF

gcloud builds submit --config="${TMP_WEB_CB}" .
gcloud builds submit --config="${TMP_JOB_CB}" .

echo "[4/5] Aplicando Terraform..."
command -v terraform >/dev/null 2>&1 || { echo "[ERROR] terraform no está instalado."; exit 1; }
(
  cd deploy/gcp/terraform
  terraform init -input=false
  terraform apply -auto-approve \
    -var="project_id=${PROJECT_ID}" \
    -var="region=${REGION}" \
    -var="environment=${ENVIRONMENT}" \
    -var="bucket_name=${BUCKET_NAME}" \
    -var="web_image=${WEB_IMAGE}" \
    -var="job_image=${JOB_IMAGE}"
)

echo "[5/5] Sincronizando dist/gcs_stage/ -> gs://${BUCKET_NAME}/ ..."
gcloud storage rsync -r --checksums-only dist/gcs_stage/ "gs://${BUCKET_NAME}/"

echo "=== Despliegue finalizado ==="
echo "Web URL:"
(cd deploy/gcp/terraform && terraform output -raw cloud_run_web_url)
echo ""
