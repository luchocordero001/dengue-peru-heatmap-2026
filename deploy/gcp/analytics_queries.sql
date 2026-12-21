-- =============================================================================
-- DGE Dengue Heatmap Perú — Consultas Analíticas (BigQuery & DuckDB)
-- Tablas BigQuery creadas por Terraform:
--   `<project>.dge_dengue_analytics.clusters_2026_weekly`
--   `<project>.dge_dengue_analytics.regimes_2026_weekly`
-- En DuckDB local sobre `dist/gcs_stage/`:
--   CREATE VIEW clusters AS SELECT * FROM read_json_auto('dist/gcs_stage/analytics/clusters/clusters_2026_weekly.jsonl.gz');
--   CREATE VIEW regimes  AS SELECT * FROM read_json_auto('dist/gcs_stage/analytics/regimes/regimes_2026_weekly.jsonl.gz');
--   CREATE VIEW tracks   AS SELECT * FROM read_csv_auto('dist/gcs_stage/analytics/clusters/cluster_tracks_2026.csv');
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. FOCOS EN MOVIMIENTO MÁS RÁPIDOS (últimas 6 semanas o acumulado 2026)
--    [BigQuery Standard SQL]
-- -----------------------------------------------------------------------------
SELECT
  track_id,
  departamento,
  provincia,
  distrito,
  ubigeo,
  COUNT(*) AS semanas_activas,
  SUM(cases) AS casos_totales_foco,
  MAX(cases) AS pico_casos_sem,
  ROUND(AVG(speed_m_wk), 1) AS vel_media_m_wk,
  ROUND(MAX(speed_m_wk), 1) AS vel_max_m_wk,
  ANY_VALUE(cardinal HAVING MAX se) AS rumbo_reciente,
  ANY_VALUE(regime HAVING MAX se) AS regimen_reciente,
  ANY_VALUE(state HAVING MAX se) AS estado_reciente,
  MIN(se) AS se_inicio,
  MAX(se) AS se_fin
FROM `dge_dengue_analytics.clusters_2026_weekly`
WHERE speed_m_wk IS NOT NULL
  AND cases >= 5
GROUP BY track_id, departamento, provincia, distrito, ubigeo
HAVING COUNT(*) >= 2
ORDER BY vel_media_m_wk DESC
LIMIT 25;

-- [Equivalente DuckDB]
-- SELECT track_id, departamento, distrito, ubigeo,
--        COUNT(*) AS semanas_activas, SUM(cases) AS casos_totales_foco,
--        ROUND(AVG(speed_m_wk), 1) AS vel_media_m_wk,
--        ROUND(MAX(speed_m_wk), 1) AS vel_max_m_wk,
--        arg_max(cardinal, se) AS rumbo_reciente,
--        arg_max(regime, se) AS regimen_reciente
-- FROM clusters
-- WHERE speed_m_wk IS NOT NULL AND cases >= 5
-- GROUP BY ALL HAVING COUNT(*) >= 2
-- ORDER BY vel_media_m_wk DESC LIMIT 25;


-- -----------------------------------------------------------------------------
-- 2. CAMBIOS DE RÉGIMEN CLIMÁTICO/EPI (BWh_normal -> Transicion -> Brote_FEN)
--    Detecta el salto exacto por distrito y los parámetros ST-DBSCAN aplicados
-- -----------------------------------------------------------------------------
WITH ordered AS (
  SELECT
    ubigeo,
    departamento,
    provincia,
    distrito,
    se,
    regime,
    LAG(regime) OVER (PARTITION BY ubigeo ORDER BY se) AS prev_regime,
    eps_s_m,
    eps_t_wk,
    min_pts,
    anti_percolacion,
    geo_cases_wk,
    growth_pct,
    t_mean_c,
    precip_14d_mm
  FROM `dge_dengue_analytics.regimes_2026_weekly`
)
SELECT
  departamento,
  distrito,
  ubigeo,
  se,
  prev_regime,
  regime AS new_regime,
  eps_s_m,
  eps_t_wk,
  min_pts,
  geo_cases_wk,
  ROUND(growth_pct, 1) AS growth_pct,
  ROUND(t_mean_c, 1) AS t_mean_c,
  ROUND(precip_14d_mm, 1) AS precip_14d_mm,
  anti_percolacion
FROM ordered
WHERE prev_regime IS NOT NULL
  AND prev_regime != regime
ORDER BY
  CASE WHEN prev_regime = 'BWh_normal' AND regime IN ('Transicion', 'Brote_FEN') THEN 0 ELSE 1 END,
  se ASC,
  geo_cases_wk DESC;


-- -----------------------------------------------------------------------------
-- 3. RANKING OPERATIVO PARA BRIGADAS (Priorización semanal por intensidad y expansión)
--    Score combina casos domiciliarios, expansión/movimiento, densidad y edad activa
-- -----------------------------------------------------------------------------
WITH latest_se AS (
  SELECT MAX(se) AS max_se FROM `dge_dengue_analytics.clusters_2026_weekly`
)
SELECT
  c.se,
  c.departamento,
  c.provincia,
  c.distrito,
  c.ubigeo,
  c.track_id,
  c.state,
  c.regime,
  c.cases,
  c.houses,
  ROUND(c.radius_m, 0) AS radio_m,
  ROUND(c.centroid_lat, 5) AS lat,
  ROUND(c.centroid_lng, 5) AS lng,
  ROUND(COALESCE(c.speed_m_wk, 0), 0) AS speed_m_wk,
  c.cardinal,
  c.anti_percolacion,
  ROUND(
    c.cases * 1.5
    + c.houses * 0.8
    + CASE c.state
        WHEN 'expandiendo' THEN 25
        WHEN 'nuevo' THEN 20
        WHEN 'desplazando' THEN 18
        WHEN 'fusion' THEN 22
        WHEN 'estable' THEN 8
        ELSE 0
      END
    + CASE WHEN c.regime = 'Brote_FEN' THEN 15 WHEN c.regime = 'Transicion' THEN 8 ELSE 0 END
    + LEAST(COALESCE(c.speed_m_wk, 0) / 50.0, 20.0),
    1
  ) AS brigade_priority_score
FROM `dge_dengue_analytics.clusters_2026_weekly` c
JOIN latest_se l ON c.se BETWEEN l.max_se - 1 AND l.max_se
ORDER BY brigade_priority_score DESC
LIMIT 50;


-- -----------------------------------------------------------------------------
-- 4. AUDITORÍA DE DISTRITOS CON < 50% GEORREFERENCIACIÓN DOMICILIARIA
--    Garantiza que NO se creen falsos focos sobre hospitales/EESS (ej. Chiclayo 24.2%)
-- -----------------------------------------------------------------------------
WITH dist_audit AS (
  SELECT
    ubigeo,
    departamento,
    provincia,
    distrito,
    MAX(pct_geo_anual) AS pct_geo_anual,
    SUM(COALESCE(total_cases_wk, geo_cases_wk)) AS total_casos,
    SUM(geo_cases_wk) AS geo_casos,
    SUM(COALESCE(ref_cases_wk, 0)) AS ref_casos,
    SUM(COALESCE(otros_cases_wk, 0)) AS otros_casos
  FROM `dge_dengue_analytics.regimes_2026_weekly`
  GROUP BY ubigeo, departamento, provincia, distrito
),
cluster_check AS (
  SELECT
    ubigeo,
    COUNT(*) AS cluster_weeks,
    SUM(cases) AS clustered_geo_cases,
    LOGICAL_AND(only_georreferenciado) AS all_only_geo
  FROM `dge_dengue_analytics.clusters_2026_weekly`
  GROUP BY ubigeo
)
SELECT
  d.departamento,
  d.provincia,
  d.distrito,
  d.ubigeo,
  d.total_casos,
  d.geo_casos,
  d.ref_casos,
  d.otros_casos,
  ROUND(d.pct_geo_anual, 1) AS pct_geo_anual,
  COALESCE(c.cluster_weeks, 0) AS focos_semanas,
  COALESCE(c.clustered_geo_cases, 0) AS casos_en_focos_geo,
  COALESCE(c.all_only_geo, TRUE) AS verificado_solo_domicilios
FROM dist_audit d
LEFT JOIN cluster_check c ON d.ubigeo = c.ubigeo
WHERE d.pct_geo_anual < 50.0
ORDER BY d.total_casos DESC
LIMIT 40;
