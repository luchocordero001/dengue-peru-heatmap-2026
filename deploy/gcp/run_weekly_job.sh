#!/usr/bin/env bash
# =============================================================================
# run_weekly_job.sh — Entrypoint de Cloud Run Job semanal DGE Dengue Perú
# 1) Opcional: extracción incremental en vivo desde DGE Shiny Server (CDP)
# 2) Preparación del dataset semanal compacto
# 3) Solver adaptativo ST-DBSCAN + tracker
# 4) Pre-compresión .gz + staging analítico GCS
# 5) Subida idempotente a gs://${GCS_BUCKET}/
# =============================================================================
set -euo pipefail

GCS_BUCKET="${GCS_BUCKET:-}"
SKIP_EXTRACT="${SKIP_EXTRACT:-0}"
WORKERS="${WORKERS:-2}"
DELAY="${DELAY:-0.2}"

echo "[$(date -u +%FT%TZ)] === Inicio DGE Dengue Weekly Job ==="

if [[ "${SKIP_EXTRACT}" != "1" ]]; then
  echo "[1/4] Extracción semanal DGE en vivo (workers=${WORKERS}, delay=${DELAY})..."
  python3 scripts/extract_dge_2026_weekly.py --workers "${WORKERS}" --delay "${DELAY}"
  echo "[2/4] Consolidación semanal compacta..."
  python3 scripts/prepare_dge_2026_weekly.py
else
  echo "[1-2/4] SKIP_EXTRACT=1 -> usando web/data/ existente."
fi

echo "[3/6] Solver adaptativo ST-DBSCAN + tracking..."
python3 scripts/solve_spatiotemporal_clusters.py

echo "[4/6] Estimación Rt semanal y pronóstico corto (+4 sem)..."
python3 scripts/compute_epi_forecast.py

echo "[5/6] Backtesting rodante (+1–4 sem, WIS y cobertura P10–P90)..."
python3 scripts/run_forecast_backtest.py

echo "[6/6] Build release (.gz) + staging analítico GCS..."
python3 scripts/build_release_and_gcs_stage.py --validate-bq-schemas

if [[ -n "${GCS_BUCKET}" ]]; then
  echo "[UPLOAD] Sincronizando dist/gcs_stage/ -> gs://${GCS_BUCKET}/ ..."
  gcloud storage rsync -r --checksums-only dist/gcs_stage/ "gs://${GCS_BUCKET}/"
  echo "[UPLOAD] Sincronizando web/ (assets + .gz) -> gs://${GCS_BUCKET}/web/ ..."
  gcloud storage cp -r web/data/*.json.gz "gs://${GCS_BUCKET}/web/data/"
  echo "[OK] Publicación GCS completada."
else
  echo "[INFO] GCS_BUCKET no definido; staging local validado en dist/gcs_stage/."
fi

echo "[$(date -u +%FT%TZ)] === Fin DGE Dengue Weekly Job ==="
