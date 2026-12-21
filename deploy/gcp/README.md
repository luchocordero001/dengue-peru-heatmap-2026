# Despliegue en GCP — DGE Dengue Heatmap Perú

Paquete de infraestructura *production-ready* para desplegar el visor web continuo, el pipeline batch semanal y el lakehouse analítico en Google Cloud Platform.

## Componentes

| Archivo | Función |
|---|---|
| `Dockerfile` + `nginx.conf` | Servicio web Nginx Alpine para **Cloud Run** (`$PORT`), con `gzip_static on`, `gzip on`, `Cache-Control` diferenciado (`data/` vs assets) y `/healthz`. |
| `Dockerfile.job` + `run_weekly_job.sh` | Contenedor Python 3.12 + Chromium para **Cloud Run Job** semanal (extracción DGE → solver ST-DBSCAN → staging → upload GCS). |
| `terraform/main.tf`, `variables.tf`, `outputs.tf` | GCS Bucket (versioning, lifecycle `raw/` & `analytics/`, UBLA), Artifact Registry, Cloud Run Service, Cloud Run Job + Cloud Scheduler (`0 6 * * 1 America/Lima`), BigQuery Dataset + External Tables e IAM de mínimo privilegio. |
| `schemas/clusters_bq_schema.json` | Esquema BigQuery exacto para `analytics/clusters/clusters_2026_weekly.jsonl.gz`. |
| `schemas/regimes_bq_schema.json` | Esquema BigQuery exacto para `analytics/regimes/regimes_2026_weekly.jsonl.gz`. |
| `analytics_queries.sql` | 4 consultas listas para BigQuery y DuckDB (focos más rápidos, cambios de régimen BWh→FEN, ranking operativo para brigadas y auditoría `<50%` geo). |
| `deploy.ps1` / `deploy.sh` | Scripts idempotentes de 1 comando para build, staging, Terraform apply y sincronización GCS. |

## Estructura del GCS Bucket (`dist/gcs_stage/`)

```text
gs://<bucket>/
├── processed/weekly/
│   ├── dengue_2026_weekly.json.gz
│   └── distritos_index.json.gz
├── analytics/
│   ├── clusters/
│   │   ├── clusters_2026_weekly.jsonl.gz   # External Table BigQuery
│   │   └── cluster_tracks_2026.csv         # Resumen por track_id
│   ├── regimes/
│   │   └── regimes_2026_weekly.jsonl.gz    # External Table BigQuery
│   └── metrics/
│       └── solver_benchmarks.json          # Benchmarks baseline vs grid
└── manifest.json                           # SHA-256, tamaños, conteos, validación BQ
```

## Despliegue en 1 comando

### PowerShell (Windows)
```powershell
gcloud auth login
.\deploy\gcp\deploy.ps1 -ProjectId "TU_PROYECTO_GCP" -Region "southamerica-east1" -Environment "prod"
```

### Bash (Linux / macOS / Cloud Shell)
```bash
gcloud auth login
chmod +x deploy/gcp/deploy.sh
./deploy/gcp/deploy.sh TU_PROYECTO_GCP southamerica-east1 prod
```

## Consultas locales con DuckDB (sin GCP)

```sql
CREATE VIEW clusters AS SELECT * FROM read_json_auto('dist/gcs_stage/analytics/clusters/clusters_2026_weekly.jsonl.gz');
CREATE VIEW regimes  AS SELECT * FROM read_json_auto('dist/gcs_stage/analytics/regimes/regimes_2026_weekly.jsonl.gz');
CREATE VIEW tracks   AS SELECT * FROM read_csv_auto('dist/gcs_stage/analytics/clusters/cluster_tracks_2026.csv');
```

## Validaciones rápidas locales

```powershell
# Pre-comprimir web/data/ y construir staging analítico + validación de esquemas BQ
python scripts/build_release_and_gcs_stage.py --validate-bq-schemas

# Servir localmente con gzip_static y /healthz (paridad con Cloud Run/Nginx)
python scripts/serve_web.py --port 8080
```
