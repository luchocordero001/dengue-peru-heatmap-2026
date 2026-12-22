# Arquitectura del Sistema — DGE Dengue Heatmap Perú

Documentación macro de la arquitectura end-to-end, contratos de datos, presupuestos de rendimiento, infraestructura GCP y operación del sistema **DGE Dengue Heatmap Perú** (serie semanal en vivo 2026, `SE 01–SE 49`).

---

## 1. Visión general end-to-end

```mermaid
flowchart LR
    DGE["Portal Shiny CDC/DGE<br/>(SockJS / WebSocket)"] --> EXT["extract_dge_2026_weekly.py<br/>(CDP headless, 3 workers)"]
    ERA5["Open-Meteo ERA5<br/>(22 deptos, SE 01–49)"] --> CLIM["fetch_climate_2026.py<br/>(climate_2026_weekly.json)"]
    EXT --> PREP["prepare_dge_2026_weekly.py<br/>(PiP UBIGEO + compactación)"]
    PREP --> DATA["web/data/<br/>dengue_2026_weekly.json<br/>distritos_index.json"]
    DATA --> SOLVER["solve_spatiotemporal_clusters.py<br/>(ST-DBSCAN adaptativo O(N))"]
    CLIM --> SOLVER
    SOLVER --> CDATA["web/data/<br/>clusters_2026_weekly.json<br/>solver_metrics.json"]
    DATA --> STAGE["build_release_and_gcs_stage.py<br/>(gzip -9 + NDJSON/CSV + SHA-256)"]
    CDATA --> STAGE
    STAGE --> GCS["GCS Bucket<br/>processed/ + analytics/ + manifest.json"]
    STAGE --> WEB["Cloud Run Service / serve_web.py<br/>(Nginx Alpine, gzip_static on)"]
    GCS --> BQ["BigQuery External Tables<br/>/ DuckDB local"]
    SCHED["Cloud Scheduler<br/>(Lunes 06:00 PET)"] --> JOB["Cloud Run Job<br/>(Dockerfile.job)"]
    JOB --> EXT
```

### Principios de diseño
1. **Cero dependencias externas en Python**: todo el pipeline (`scripts/*.py`) corre con **Python 3.12 stdlib puro** (`gzip`, `json`, `csv`, `hashlib`, `http.server`, `socketserver`).
2. **Continuidad visual WebGL (`z0–z22`)**: MapLibre GL JS renderiza `heatmap` en píxeles de pantalla interpolados por zoom (resolviendo el colapso de radio métrico fijo `1100 m` de `lfx-webgl-heatmap` en el visor original de la DGE).
3. **Rigor epidemiológico en clustering**: el solver ST-DBSCAN consume **exclusivamente puntos `georreferenciado` (`tipo_code == 0`, domicilios reales)**, excluyendo `44,900` casos referenciales y `13,006` otros para evitar falsos megaclústeres sobre hospitales/EESS (ej. Chiclayo `24.2%` geo).
4. **Paridad local ↔ producción**: `scripts/serve_web.py` replica el comportamiento de Nginx Alpine en Cloud Run (`gzip_static`, compresión dinámica, `Cache-Control`, `ETag`/`304`, `/healthz`).
5. **Lakehouse zero-copy**: los archivos analíticos (`*.jsonl.gz` y `*.csv`) en `dist/gcs_stage/` se consultan directamente como **External Tables de BigQuery** y vistas de **DuckDB** sin ETL adicional.

---

## 2. Inventario del repositorio

### Pipeline de datos y servidor (`scripts/`)
| Archivo | Rol |
|---|---|
| `cdp_client.py` | Cliente WebSocket RFC6455 minimalista (stdlib) para Chrome DevTools Protocol. |
| `extract_dge_2026_weekly.py` | Extracción semanal reanudable (`22` deptos activos × `50` cortes `SE 00–49`, `1,100` cachés JSON). |
| `extract_dge_2026.py` | Extracción acumulada anual 2026 (referencia de conciliación `diff = 0`). |
| `prepare_dge_2026_weekly.py` | Consolidación a tuplas compactas + *point-in-polygon* UBIGEO (`99.7%` PiP, `0.3%` centroide INEI, `0` OOB). |
| `prepare_dge_2026_heatmap.py` | Pipeline GeoJSON anual 2026 (`dengue_points.geojson`, legado/fallback). |
| `prepare_district_boundaries.py` | Genera `web/data/peru_distritos_limites.geojson` (`1,826` polígonos INEI normalizados por UBIGEO 6 dig, `831.8 KB` raw / `149.5 KB` gz). |
| `fetch_dge_data.py` / `prepare_heatmap_data.py` | Inspección SockJS y pipeline histórico Datos Abiertos `2000–2025`. |
| `fetch_climate_2026.py` | Descarga batch Open-Meteo ERA5 (`tmean_c`, `tmin_c`, `rain_7d_mm`, `rain_14d_mm`) para `22` deptos × `49` SE. |
| `solve_spatiotemporal_clusters.py` | Solver adaptativo ST-DBSCAN (`spatial-grid O(N)`), calibración *k-distance*, detector de régimen `BWh/FEN/Selva` con histéresis, anti-percolación y tracker `SE t-1 → SE t`. |
| `compute_epi_forecast.py` | Estimación bayesiana de $R_t$ semanal (Cori/*EpiEstim*, `w=[0.10,0.40,0.35,0.12,0.03]`, prior `Gamma(1.5,1.5)`) y pronóstico corto `+1..+4 sem` Monte Carlo (`P10–P50–P90`) para `386` ámbitos (`PERU` + `METRO:LIMA` + `METRO:LIMA_CALLAO` + `22` deptos + `361` distritos `>=15` casos). |
| `run_forecast_backtest.py` | Backtesting rodante sin *data leakage* (`t_0 ∈ [15..47]`, `target_se <= 48`), WIS (Bracher et al. 2021), `rWIS` vs persistencia y cobertura `P10–P90` para `214` ámbitos (`PERU`, `METRO:*`, `22` deptos, `189` distritos `>=100` casos). |
| `prepare_vaccines_2026.py` | Cruza datos reales REUNIS (`G:\...\03Dengue\output\02_Vacunas\cobertura_reunis\`, corte `2026-12-20`) contra `distritos_index.json` y `epi_forecast_2026.json` → `web/data/vaccines_2026.json` (`88` distritos priorizados, `43` Lima Metro, `138` días). |
| `prepare_policy_eval_2026.py` | Consolida severidad por edad, perfiles de 39 distritos, réplica CDC, matriz TAK-003, REUNIS, fiscal y transparencia → `web/data/policy_eval_2026.json` (`53.1 KB` raw / `15.4 KB` gz). |
| `build_release_and_gcs_stage.py` | Pre-compresión determinista `.json.gz`, generación de `dist/gcs_stage/` (NDJSON/CSV/manifest SHA-256) y validación estricta contra esquemas BigQuery. |
| `serve_web.py` | Servidor HTTP multi-hilo local con `gzip_static`, compresión dinámica, `Cache-Control`, `ETag`/`304` y `/healthz`. |

### Frontend (`web/`)
| Archivo | Rol |
|---|---|
| `index.html` | Shell UI: sidebar de filtros/métricas, HUD superior derecho, curva epidémica, presets de zoom y modal de metodología/rendimiento. |
| `css/styles.css` | Estilos oscuros/claros responsivos sin solapamientos en `1280×800`. |
| `js/config.js` | Bounds Perú, mapas base (Esri Dark/Light, OSM), curvas WebGL `z3–z22`, `getTemporalBoost()`. |
| `js/data-loader.js` | Carga paralela `Promise.allSettled`, pre-indexación `pointsBySe`, normalización y telemetría `performance.now()`. |
| `js/heatmap-layers.js` | Capas `heatmap`, `circle` y `hit-area` en MapLibre GL JS. |
| `js/cluster-layers.js` | Elipses SDE, trayectorias `track_id`, vectores con flecha (`m/sem`), popup detallado y exportación GeoJSON/CSV. |
| `js/epi-curve.js` | Curva epidémica SVG interactiva (`1 sem`, `Últ. 2/3/4`, `Acum.`, `Rango`, `Play/Pausa`). |
| `js/app.js` | Orquestador de estado, filtros en cascada, búsqueda por distrito/UBIGEO y métricas en vivo. |
| `js/fallback-data.js` | Respaldo embebido en caso de indisponibilidad de `web/data/`. |

### Infraestructura GCP (`deploy/gcp/`)
| Archivo | Rol |
|---|---|
| `Dockerfile` + `nginx.conf` | Imagen web Cloud Run (multi-stage: pre-compresión `.gz` + Nginx 1.27 Alpine, `$PORT`, `gzip_static on`, `/healthz`). |
| `Dockerfile.job` + `run_weekly_job.sh` | Imagen Cloud Run Job (Python 3.12 + Chromium + gcloud CLI) para actualización semanal automatizada. |
| `terraform/main.tf`, `variables.tf`, `outputs.tf`, `terraform.tfvars.example` | Artifact Registry, GCS Bucket (versioning, lifecycle `raw/` & `analytics/`, UBLA), Cloud Run Service, Cloud Run Job, Cloud Scheduler (`0 6 * * 1 America/Lima`), BigQuery Dataset + External Tables e IAM mínimo privilegio. |
| `schemas/clusters_bq_schema.json` | Esquema BigQuery exacto (`36` campos) para `clusters_2026_weekly`. |
| `schemas/regimes_bq_schema.json` | Esquema BigQuery exacto (`21` campos) para `regimes_2026_weekly`. |
| `analytics_queries.sql` | 4 consultas SQL (BigQuery/DuckDB): focos más rápidos, saltos `BWh→FEN`, ranking para brigadas y auditoría `<50%` geo. |
| `deploy.ps1` / `deploy.sh` | Scripts idempotentes de 1 comando (build → Cloud Build → Terraform → GCS rsync). |

---

## 3. Contratos de datos exactos

### 3.1 `web/data/dengue_2026_weekly.json`
- `metadata`: periodo `2026-01-04` al `2026-12-12`, `ultima_semana: 49`, `tipos: ["georreferenciado", "referencial", "total"]`, `total_puntos: 117369`, `total_casos: 166768`, `annual_check` (`diff_raw_pts = 0`).
- `points`: lista compacta `[lng5, lat5, weight, distrito_idx, tipo_code, semana]`.

### 3.2 `web/data/distritos_index.json`
- `metadata`: idéntica a `dengue_2026_weekly.json` más `departamentos_semanal` y `nacional_semanal`.
- `distritos[i]`: `{ idx, ubigeo (str 6 dig), departamento, provincia, distrito, lat, lng, bbox, casos, puntos, geo_casos, ref_casos, otros_casos, pct_geo, semanal: [[se, total, geo, ref, otros], ...] }`.

### 3.3 `web/data/clusters_2026_weekly.json` (v1.0.0)
- `metadata`: `{ schema_version, only_georreferenciado: true, geo_points_input: 103499, geo_cases_input: 108862, climate_source, regimes, states, regimes_tuple_fields, totals }`.
- `weeks["1".."49"]`: focos `{ id, track_id, se, didx, ubigeo, distrito, departamento, centroid, prev_centroid, radius_m, sde: { major_m, minor_m, angle_deg }, cases, houses, regime, params: { eps_s, eps_t, min_pts, anti_percolacion }, dx_m, dy_m, speed_m_wk, bearing_deg, cardinal, radius_ratio, cases_delta_pct, age_wk, merged_from, state }`.
- `tracks[track_id]`: resumen longitudinal (`se_start`, `se_end`, `weeks_active`, `peak_se`, `peak_cases`, `total_cases`, `origin`, `latest`, `net_disp_m`, `cum_disp_m`, `avg_speed_m_wk`, `bearing_deg`, `cardinal`, `dominant_regime`, `anti_percolacion_count`, `latest_state`).
- `regimes_by_district[ubigeo]`: tuplas `[se, regime, eps_s, eps_t, min_pts, anti_percolacion, geo_cases_wk, growth_pct, t_mean_c, precip_14d_mm]`.

### 3.4 `web/data/solver_metrics.json` (v1.0.0)
- Timing real (`total_solve_s`, `st_dbscan_s`, `tracking_s`, `regime_detect_s`, `k_distance_s`, `avg_week_ms`, `p95_week_ms`, `baseline_naive`), outputs (`clusters_total`, `tracks_total`, `regimes_triggered`, `anti_percolation_splits`, `lifecycle_counts`), `k_distance_calibration`, `anti_percolation_examples`, `chiclayo_verification`, `climate` y `per_week_ms`.

### 3.5 Estructura del GCS Bucket (`dist/gcs_stage/`)
| Ruta | Formato | Contenido / Tamaño real |
|---|---|---|
| `processed/weekly/dengue_2026_weekly.json.gz` | JSON.gz | Tuplas semanales (`833.1 KB`) |
| `processed/weekly/distritos_index.json.gz` | JSON.gz | Índice de 625 distritos (`77.2 KB`) |
| `processed/boundaries/peru_distritos_limites.geojson.gz` | GeoJSON.gz | `1,826` límites distritales INEI (`149.5 KB`) |
| `analytics/clusters/clusters_2026_weekly.jsonl.gz` | NDJSON.gz | `3,875` filas clúster-semana (`233.9 KB`, BQ PASS) |
| `analytics/clusters/cluster_tracks_2026.csv` | CSV UTF-8 | `1,783` trayectorias `track_id` (`233.7 KB`) |
| `analytics/regimes/regimes_2026_weekly.jsonl.gz` | NDJSON.gz | `8,810` filas distrito-semana (`126.6 KB`, BQ PASS) |
| `analytics/forecast/epi_forecast_2026.json.gz` | JSON.gz | $R_t$ semanal y pronóstico `P10–P50–P90` (`386` ámbitos, `125.7 KB`) |
| `analytics/backtest/backtest_2026.json.gz` | JSON.gz | Backtesting rodante `+1–4 sem` WIS/`rWIS` (`214` ámbitos, `118.2 KB`) |
| `analytics/vaccines/vaccines_2026.json.gz` | JSON.gz | Cobertura TAK-003 REUNIS `88` priorizados + Lima `43` (`22.2 KB`) |
| `analytics/policy/policy_eval_2026.json.gz` | JSON.gz | Evaluación *in vivo* de política pública 10 tuercas (`15.4 KB`) |
| `analytics/metrics/solver_benchmarks.json` | JSON | Métricas de rendimiento y calibración (`14.9 KB`) |
| `manifest.json` | JSON | SHA-256, tamaños, conteos, validación BQ y timestamps |

---

## 4. Presupuestos de rendimiento y resultados reales

### 4.1 Compresión de red (`web/data/`)
| Archivo | Sin comprimir | Precomprimido `.gz` | Ahorro |
|---|---:|---:|---:|
| `backtest_2026.json` | `477.7 KB` | `118.2 KB` | **`-75.3%`** |
| `clusters_2026_weekly.json` | `3,118.7 KB` | `330.5 KB` | **`-89.4%`** |
| `dengue_2026_weekly.json` | `3,545.9 KB` | `833.1 KB` | **`-76.5%`** |
| `distritos_index.json` | `380.8 KB` | `77.2 KB` | **`-79.7%`** |
| `epi_forecast_2026.json` | `613.8 KB` | `125.7 KB` | **`-79.5%`** |
| `policy_eval_2026.json` | `53.1 KB` | `15.4 KB` | **`-70.9%`** |
| `solver_metrics.json` | `14.9 KB` | `2.9 KB` | **`-80.8%`** |
| `vaccines_2026.json` | `110.4 KB` | `22.2 KB` | **`-79.9%`** |
| `peru_distritos_limites.geojson` | `831.8 KB` | `149.5 KB` | **`-82.0%`** |
| **Total payload web** | **`9,147.2 KB`** | **`1,674.6 KB`** | **`-81.7%`** |

### 4.2 Presupuesto vs. medido
| Dimensión | Presupuesto | Resultado medido |
|---|---|---|
| Solver ST-DBSCAN (`49` SE Perú completo) | `< 4.0 s` | **`0.905 s`** (`st_dbscan: 0.579 s`, `11.81 ms/wk` promedio, `p95: 52.63 ms`) |
| Speedup vs baseline naive `O(N²)` | `> 2×` | **`18.4×`** kernel muestra (`232.2 → 12.6 ms`) / **`4.5×`** pipeline extrapolado (`2.62 s → 0.58 s`) |
| Tracking longitudinal `SE t-1 → SE t` | `< 0.5 s` | **`0.025 s`** (`1,783` tracks, radio máx `1,119 m`, `0` clústeres `> 1,200 m`) |
| Transferencia de datos inicial (gzip) | `< 2.0 MB` | **`1.64 MB`** (`-81.7%` vs raw, 9 datasets incl. evaluación *in vivo* de política pública) |
| Validación de calidad Chiclayo (`24.2%` geo) | Sin megaclúster EESS | **`2,198` geo usados** (`5,577` ref excluidos), máx foco **`36` casos/sem**, `anti_percolacion: 0` |
| Validación de esquemas BigQuery | `100%` filas | **`PASS`** (`3,875` clústeres + `8,810` regímenes) |

---

## 5. Estrategia de caché, seguridad y privacidad

- **Cabeceras HTTP (`serve_web.py` y `nginx.conf`)**:
  - `index.html`: `no-cache, must-revalidate`
  - `data/*`: `public, max-age=300, stale-while-revalidate=3600` (con `Vary: Accept-Encoding` y `ETag`)
  - `js/*`, `css/*`: `public, max-age=3600, must-revalidate`
  - `/healthz`: `no-store` (`200 OK` JSON para probes de Cloud Run)
- **IAM de mínimo privilegio (Terraform)**:
  - `dge-dengue-web-<env>`: solo `roles/storage.objectViewer`.
  - `dge-dengue-job-<env>`: `roles/storage.objectUser` en el bucket analítico.
  - `dge-dengue-sched-<env>`: `roles/run.invoker` exclusivamente sobre el Cloud Run Job.
  - Bucket con `uniform_bucket_level_access = true`, `public_access_prevention = "enforced"` y `versioning = true`.
- **Privacidad (Ley N.° 29733 — Perú)**: el sistema consume exclusivamente datos agregados/anonimizados publicados por el portal público del CDC/DGE; no almacena nombres, DNI ni direcciones textuales de pacientes.

---

## 6. Guía de operación y mantenimiento

### Desarrollo local (paridad con Cloud Run)
```powershell
# 1. Actualizar clima ERA5 (opcional) y recalcular ST-DBSCAN
python scripts/fetch_climate_2026.py
python scripts/solve_spatiotemporal_clusters.py

# 2. Pre-comprimir web/data/*.json y generar dist/gcs_stage/ validado
python scripts/build_release_and_gcs_stage.py --validate-bq-schemas

# 3. Levantar servidor local optimizado con gzip_static
python scripts/serve_web.py --port 8080
```

### Operación en GCP (cuando `gcloud` y `terraform` estén instalados)
```powershell
gcloud auth login
.\deploy\gcp\deploy.ps1 -ProjectId "TU_PROYECTO_GCP" -Region "southamerica-east1" -Environment "prod"
```
- **Actualización automática**: Cloud Scheduler ejecuta `dge-dengue-weekly-job-prod` cada **lunes a las 06:00 `America/Lima`**.
- **Lifecycle de costos**: `raw/` pasa a `NEARLINE` (30d) → `COLDLINE` (90d) → `ARCHIVE` (365d); versiones archivadas de `analytics/` pasan a `COLDLINE` (180d) conservando máximo 5 versiones.
- **Analítica**: ejecutar las 4 consultas de [`deploy/gcp/analytics_queries.sql`](deploy/gcp/analytics_queries.sql) en BigQuery o DuckDB local.
