#!/usr/bin/env python3
"""
build_release_and_gcs_stage.py — Pre-compresión .gz + Staging Analítico GCS Bucket.

Toma `web/data/`:
  - `dengue_2026_weekly.json`
  - `distritos_index.json`
  - `clusters_2026_weekly.json` (output de @solver-engineer, contrato #29)
  - `solver_metrics.json` (output de @solver-engineer, contrato #29)

Produce:
  1. `web/data/*.json.gz` (junto a cada `.json` para `gzip_static` en Nginx y `serve_web.py`).
  2. Estructura completa del GCS Bucket en `dist/gcs_stage/`:
     - `processed/weekly/dengue_2026_weekly.json.gz`
     - `processed/weekly/distritos_index.json.gz`
     - `analytics/clusters/clusters_2026_weekly.jsonl.gz` (NDJSON 1 fila por clúster-semana)
     - `analytics/clusters/cluster_tracks_2026.csv` (resumen por `track_id`)
     - `analytics/regimes/regimes_2026_weekly.jsonl.gz` (régimen BWh/FEN por distrito-semana)
     - `analytics/metrics/solver_benchmarks.json`
     - `manifest.json` (SHA-256, tamaños, conteos, ahorro de compresión, timestamps)
  3. Valida que todo JSON/NDJSON/CSV sea parseable y coincida 100 % con los esquemas
     BigQuery en `deploy/gcp/schemas/{clusters,regimes}_bq_schema.json`.

Solo utiliza la biblioteca estándar de Python 3.12+.
"""

from __future__ import annotations

import argparse
import csv
import gzip
import hashlib
import io
import json
import math
import shutil
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parent
DEFAULT_DATA_DIR = REPO_ROOT / "web" / "data"
DEFAULT_STAGE_DIR = REPO_ROOT / "dist" / "gcs_stage"
DEFAULT_SCHEMA_DIR = REPO_ROOT / "deploy" / "gcp" / "schemas"


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def gzip_bytes_deterministic(raw: bytes, level: int = 9) -> bytes:
    return gzip.compress(raw, compresslevel=level, mtime=0)


def validate_bq_row(row: dict[str, Any], schema: list[dict[str, Any]], label: str, row_idx: int) -> None:
    allowed = {col["name"] for col in schema}
    extra = set(row.keys()) - allowed
    if extra:
        raise ValueError(f"[{label} fila {row_idx}] Campos extra fuera del esquema BQ: {sorted(extra)}")

    for col in schema:
        name = col["name"]
        ctype = col["type"]
        mode = col.get("mode", "NULLABLE")
        val = row.get(name)

        if val is None:
            if mode == "REQUIRED":
                raise ValueError(f"[{label} fila {row_idx}] Campo REQUIRED es null: {name}")
            if mode == "REPEATED":
                raise ValueError(f"[{label} fila {row_idx}] Campo REPEATED debe ser lista, no null: {name}")
            continue

        if mode == "REPEATED":
            if not isinstance(val, list):
                raise ValueError(f"[{label} fila {row_idx}] {name} debe ser list, recibido {type(val).__name__}")
            for item in val:
                _validate_scalar(item, ctype, name, label, row_idx)
        else:
            _validate_scalar(val, ctype, name, label, row_idx)


def _validate_scalar(val: Any, ctype: str, name: str, label: str, row_idx: int) -> None:
    if ctype == "INTEGER":
        if isinstance(val, bool) or not isinstance(val, int):
            raise ValueError(f"[{label} fila {row_idx}] {name} INTEGER inválido: {val!r}")
    elif ctype == "FLOAT":
        if isinstance(val, bool) or not isinstance(val, (int, float)) or not math.isfinite(float(val)):
            raise ValueError(f"[{label} fila {row_idx}] {name} FLOAT inválido: {val!r}")
    elif ctype == "BOOLEAN":
        if not isinstance(val, bool):
            raise ValueError(f"[{label} fila {row_idx}] {name} BOOLEAN inválido: {val!r}")
    elif ctype in ("STRING", "TIMESTAMP"):
        if not isinstance(val, str):
            raise ValueError(f"[{label} fila {row_idx}] {name} {ctype} inválido: {val!r}")
        if ctype == "TIMESTAMP":
            # Validar formato ISO-8601 UTC
            datetime.fromisoformat(val.replace("Z", "+00:00"))
    else:
        raise ValueError(f"[{label}] Tipo BQ no soportado en validador: {ctype}")


def to_float_or_none(val: Any) -> float | None:
    if val is None or val == "":
        return None
    f = float(val)
    return f if math.isfinite(f) else None


def to_int_or_none(val: Any) -> int | None:
    if val is None or val == "":
        return None
    return int(round(float(val)))


def build_stage(
    data_dir: Path,
    stage_dir: Path,
    schema_dir: Path,
    validate_bq: bool = True,
    allow_missing_clusters: bool = False,
    compress_level: int = 9,
) -> dict[str, Any]:
    now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    if not data_dir.is_dir():
        raise FileNotFoundError(f"No existe data_dir: {data_dir}")

    # Limpiar staging anterior para build determinista
    if stage_dir.exists():
        shutil.rmtree(stage_dir)
    (stage_dir / "processed" / "weekly").mkdir(parents=True, exist_ok=True)
    (stage_dir / "processed" / "boundaries").mkdir(parents=True, exist_ok=True)
    (stage_dir / "analytics" / "clusters").mkdir(parents=True, exist_ok=True)
    (stage_dir / "analytics" / "regimes").mkdir(parents=True, exist_ok=True)
    (stage_dir / "analytics" / "metrics").mkdir(parents=True, exist_ok=True)
    (stage_dir / "analytics" / "forecast").mkdir(parents=True, exist_ok=True)
    (stage_dir / "analytics" / "backtest").mkdir(parents=True, exist_ok=True)
    (stage_dir / "analytics" / "vaccines").mkdir(parents=True, exist_ok=True)
    (stage_dir / "analytics" / "policy").mkdir(parents=True, exist_ok=True)

    # 1. Pre-comprimir todos los web/data/*.json + peru_distritos_limites.geojson -> .gz
    compression_report: list[dict[str, Any]] = []
    json_files = sorted(p for p in data_dir.glob("*.json") if p.is_file())
    boundaries_src = data_dir / "peru_distritos_limites.geojson"
    if boundaries_src.is_file():
        json_files.append(boundaries_src)
    if not json_files:
        raise FileNotFoundError(f"No se encontraron archivos *.json en {data_dir}")

    for jf in json_files:
        raw = jf.read_bytes()
        # Verificar JSON válido y sin NaN/Infinity
        json.loads(raw.decode("utf-8"), parse_constant=lambda c: (_ for _ in ()).throw(ValueError(f"Constante JSON inválida {c} en {jf.name}")))
        gz_bytes = gzip_bytes_deterministic(raw, level=compress_level)
        gz_path = jf.with_name(f"{jf.name}.gz")
        gz_path.write_bytes(gz_bytes)
        raw_kb = len(raw) / 1024.0
        gz_kb = len(gz_bytes) / 1024.0
        saved_pct = (1.0 - (len(gz_bytes) / len(raw))) * 100.0 if raw else 0.0
        compression_report.append(
            {
                "file": f"web/data/{jf.name}",
                "gz_file": f"web/data/{gz_path.name}",
                "raw_bytes": len(raw),
                "gz_bytes": len(gz_bytes),
                "raw_kb": round(raw_kb, 1),
                "gz_kb": round(gz_kb, 1),
                "saved_kb": round(raw_kb - gz_kb, 1),
                "saved_pct": round(saved_pct, 1),
            }
        )

    # 2. Copiar processed/weekly/*.json.gz al staging GCS
    for fname in ("dengue_2026_weekly.json", "distritos_index.json"):
        src_gz = data_dir / f"{fname}.gz"
        if not src_gz.exists():
            raise FileNotFoundError(f"Falta dataset requerido: {data_dir / fname}")
        shutil.copy2(src_gz, stage_dir / "processed" / "weekly" / src_gz.name)

    # 2b. Copiar límites distritales (processed/boundaries/peru_distritos_limites.geojson.gz) si existe
    boundary_features_count = 0
    if boundaries_src.is_file():
        b_gz = boundaries_src.with_name(f"{boundaries_src.name}.gz")
        shutil.copy2(b_gz, stage_dir / "processed" / "boundaries" / b_gz.name)
        b_obj = json.loads(boundaries_src.read_text(encoding="utf-8"))
        boundary_features_count = len(b_obj.get("features", []))

    # Cargar índice distrital para enriquecer NDJSON (provincia, semanal, pct_geo_anual)
    idx_data = json.loads((data_dir / "distritos_index.json").read_text(encoding="utf-8"))
    anio = int(idx_data.get("metadata", {}).get("anio", 2026))
    dist_by_ubigeo: dict[str, dict[str, Any]] = {}
    dist_se_map: dict[tuple[str, int], tuple[int, int, int, int]] = {}
    for d in idx_data.get("distritos", []):
        ub = str(d["ubigeo"]).zfill(6)
        dist_by_ubigeo[ub] = d
        for row in d.get("semanal", []):
            # [se, total, geo, ref, otros]
            if len(row) >= 5:
                dist_se_map[(ub, int(row[0]))] = (int(row[1]), int(row[2]), int(row[3]), int(row[4]))

    clusters_path = data_dir / "clusters_2026_weekly.json"
    metrics_path = data_dir / "solver_metrics.json"
    has_clusters = clusters_path.exists()
    has_metrics = metrics_path.exists()

    if not has_clusters and not allow_missing_clusters:
        raise FileNotFoundError(
            f"Falta {clusters_path}. Espera a @solver-engineer o ejecuta con --allow-missing-clusters."
        )

    clusters_rows_count = 0
    regimes_rows_count = 0
    tracks_rows_count = 0
    bq_validation = {"enabled": validate_bq, "clusters_validated": 0, "regimes_validated": 0, "status": "skipped"}

    clusters_schema = json.loads((schema_dir / "clusters_bq_schema.json").read_text(encoding="utf-8")) if validate_bq else []
    regimes_schema = json.loads((schema_dir / "regimes_bq_schema.json").read_text(encoding="utf-8")) if validate_bq else []

    if has_clusters:
        cdata = json.loads(clusters_path.read_text(encoding="utf-8"))
        cmeta = cdata.get("metadata", {})
        only_geo = bool(cmeta.get("only_georreferenciado", True))
        if not only_geo:
            raise ValueError("clusters_2026_weekly.json debe tener metadata.only_georreferenciado == true")

        # 3a. Exportar analytics/clusters/clusters_2026_weekly.jsonl.gz
        cluster_lines: list[str] = []
        weeks_map = cdata.get("weeks", {})
        for se_key in sorted(weeks_map.keys(), key=lambda x: int(x)):
            se_int = int(se_key)
            for c in weeks_map[se_key]:
                ub = str(c.get("ubigeo", "")).zfill(6)
                d_info = dist_by_ubigeo.get(ub, {})
                centroid = c["centroid"]
                prev_c = c.get("prev_centroid")
                sde = c.get("sde") or {}
                params = c.get("params") or {}
                row: dict[str, Any] = {
                    "anio": int(cmeta.get("anio", anio)),
                    "se": int(c.get("se", se_int)),
                    "cluster_id": str(c["id"]),
                    "track_id": str(c["track_id"]),
                    "ubigeo": ub,
                    "distrito": str(c.get("distrito") or d_info.get("distrito", "")),
                    "provincia": str(d_info.get("provincia")) if d_info.get("provincia") else None,
                    "departamento": str(c.get("departamento") or d_info.get("departamento", "")),
                    "centroid_lng": round(float(centroid[0]), 6),
                    "centroid_lat": round(float(centroid[1]), 6),
                    "prev_centroid_lng": round(float(prev_c[0]), 6) if isinstance(prev_c, list) and len(prev_c) >= 2 else None,
                    "prev_centroid_lat": round(float(prev_c[1]), 6) if isinstance(prev_c, list) and len(prev_c) >= 2 else None,
                    "radius_m": round(float(c["radius_m"]), 2),
                    "sde_major_m": round(float(sde["major_m"]), 2) if sde.get("major_m") is not None else None,
                    "sde_minor_m": round(float(sde["minor_m"]), 2) if sde.get("minor_m") is not None else None,
                    "sde_angle_deg": round(float(sde["angle_deg"]), 2) if sde.get("angle_deg") is not None else None,
                    "cases": int(c["cases"]),
                    "houses": int(c["houses"]),
                    "regime": str(c["regime"]),
                    "eps_s_m": int(round(float(params["eps_s"]))),
                    "eps_t_wk": int(round(float(params["eps_t"]))),
                    "min_pts": int(round(float(params["min_pts"]))),
                    "anti_percolacion": bool(params.get("anti_percolacion", False)),
                    "dx_m": round(float(c["dx_m"]), 2) if c.get("dx_m") is not None else None,
                    "dy_m": round(float(c["dy_m"]), 2) if c.get("dy_m") is not None else None,
                    "speed_m_wk": round(float(c["speed_m_wk"]), 2) if c.get("speed_m_wk") is not None else None,
                    "bearing_deg": round(float(c["bearing_deg"]), 2) if c.get("bearing_deg") is not None else None,
                    "cardinal": str(c["cardinal"]) if c.get("cardinal") else None,
                    "radius_ratio": round(float(c["radius_ratio"]), 4) if c.get("radius_ratio") is not None else None,
                    "cases_delta_pct": round(float(c["cases_delta_pct"]), 2) if c.get("cases_delta_pct") is not None else None,
                    "age_wk": int(c.get("age_wk", 1)),
                    "merged_from": [str(x) for x in (c.get("merged_from") or [])],
                    "state": str(c["state"]),
                    "distrito_pct_geo": to_float_or_none(d_info.get("pct_geo")),
                    "only_georreferenciado": True,
                    "ingested_at": now_iso,
                }
                if validate_bq:
                    validate_bq_row(row, clusters_schema, "clusters", clusters_rows_count)
                cluster_lines.append(json.dumps(row, ensure_ascii=False, separators=(",", ":"), allow_nan=False))
                clusters_rows_count += 1

        clusters_ndjson_raw = ("\n".join(cluster_lines) + ("\n" if cluster_lines else "")).encode("utf-8")
        clusters_out = stage_dir / "analytics" / "clusters" / "clusters_2026_weekly.jsonl.gz"
        clusters_out.write_bytes(gzip_bytes_deterministic(clusters_ndjson_raw, level=compress_level))

        # Verify round-trip gzip + JSONL parse
        with gzip.open(clusters_out, "rt", encoding="utf-8") as gz_in:
            parsed_c = sum(1 for line in gz_in if line.strip() and json.loads(line))
        assert parsed_c == clusters_rows_count, f"Round-trip mismatch clusters: {parsed_c} vs {clusters_rows_count}"

        # 3b. Exportar analytics/clusters/cluster_tracks_2026.csv
        tracks_fieldnames = [
            "track_id",
            "ubigeo",
            "departamento",
            "provincia",
            "distrito",
            "se_start",
            "se_end",
            "weeks_active",
            "peak_se",
            "peak_cases",
            "total_cases",
            "origin_lng",
            "origin_lat",
            "latest_lng",
            "latest_lat",
            "net_disp_m",
            "cum_disp_m",
            "avg_speed_m_wk",
            "bearing_deg",
            "cardinal",
            "dominant_regime",
            "anti_percolacion_count",
            "latest_state",
            "distrito_pct_geo",
        ]
        csv_buf = io.StringIO()
        writer = csv.DictWriter(csv_buf, fieldnames=tracks_fieldnames, lineterminator="\n")
        writer.writeheader()
        tracks_map = cdata.get("tracks", {})
        for tid in sorted(tracks_map.keys()):
            t = tracks_map[tid]
            ub = str(t.get("ubigeo", "")).zfill(6)
            d_info = dist_by_ubigeo.get(ub, {})
            orig = t.get("origin") or [None, None]
            latest = t.get("latest") or [None, None]
            writer.writerow(
                {
                    "track_id": tid,
                    "ubigeo": ub,
                    "departamento": t.get("departamento") or d_info.get("departamento", ""),
                    "provincia": d_info.get("provincia", ""),
                    "distrito": t.get("distrito") or d_info.get("distrito", ""),
                    "se_start": t.get("se_start", ""),
                    "se_end": t.get("se_end", ""),
                    "weeks_active": t.get("weeks_active", ""),
                    "peak_se": t.get("peak_se", ""),
                    "peak_cases": t.get("peak_cases", ""),
                    "total_cases": t.get("total_cases", ""),
                    "origin_lng": orig[0] if len(orig) >= 2 and orig[0] is not None else "",
                    "origin_lat": orig[1] if len(orig) >= 2 and orig[1] is not None else "",
                    "latest_lng": latest[0] if len(latest) >= 2 and latest[0] is not None else "",
                    "latest_lat": latest[1] if len(latest) >= 2 and latest[1] is not None else "",
                    "net_disp_m": t.get("net_disp_m", ""),
                    "cum_disp_m": t.get("cum_disp_m", ""),
                    "avg_speed_m_wk": t.get("avg_speed_m_wk", ""),
                    "bearing_deg": t.get("bearing_deg", ""),
                    "cardinal": t.get("cardinal", ""),
                    "dominant_regime": t.get("dominant_regime", ""),
                    "anti_percolacion_count": t.get("anti_percolacion_count", 0),
                    "latest_state": t.get("latest_state", ""),
                    "distrito_pct_geo": d_info.get("pct_geo", ""),
                }
            )
            tracks_rows_count += 1

        tracks_out = stage_dir / "analytics" / "clusters" / "cluster_tracks_2026.csv"
        tracks_out.write_text(csv_buf.getvalue(), encoding="utf-8")
        # Verify CSV parse
        with tracks_out.open("r", encoding="utf-8", newline="") as f:
            csv_rows = list(csv.DictReader(f))
        assert len(csv_rows) == tracks_rows_count

        # 3c. Exportar analytics/regimes/regimes_2026_weekly.jsonl.gz
        tuple_fields = cmeta.get(
            "regimes_tuple_fields",
            ["se", "regime", "eps_s", "eps_t", "min_pts", "anti_percolacion", "geo_cases_wk", "growth_pct", "t_mean_c", "precip_14d_mm"],
        )
        field_pos = {name: i for i, name in enumerate(tuple_fields)}
        regimes_by_dist = cdata.get("regimes_by_district", {})
        regime_lines: list[str] = []

        for ub_raw in sorted(regimes_by_dist.keys()):
            ub = str(ub_raw).zfill(6)
            d_info = dist_by_ubigeo.get(ub, {})
            for tup in regimes_by_dist[ub_raw]:
                def _get(k: str, default: Any = None) -> Any:
                    idx = field_pos.get(k)
                    return tup[idx] if idx is not None and idx < len(tup) else default

                se_val = int(_get("se", 0))
                dist_wk = dist_se_map.get((ub, se_val))
                tot_wk = dist_wk[0] if dist_wk else None
                geo_wk = int(_get("geo_cases_wk", dist_wk[1] if dist_wk else 0))
                ref_wk = dist_wk[2] if dist_wk else None
                oth_wk = dist_wk[3] if dist_wk else None
                pct_geo_wk = round(geo_wk * 100.0 / tot_wk, 1) if tot_wk and tot_wk > 0 else None

                rrow: dict[str, Any] = {
                    "anio": int(cmeta.get("anio", anio)),
                    "se": se_val,
                    "ubigeo": ub,
                    "distrito": str(d_info.get("distrito", ub)),
                    "provincia": str(d_info.get("provincia")) if d_info.get("provincia") else None,
                    "departamento": str(d_info.get("departamento", "")),
                    "regime": str(_get("regime", "BWh_normal")),
                    "eps_s_m": int(round(float(_get("eps_s", 220)))),
                    "eps_t_wk": int(round(float(_get("eps_t", 3)))),
                    "min_pts": int(round(float(_get("min_pts", 4)))),
                    "anti_percolacion": bool(_get("anti_percolacion", False)),
                    "geo_cases_wk": geo_wk,
                    "total_cases_wk": tot_wk,
                    "ref_cases_wk": ref_wk,
                    "otros_cases_wk": oth_wk,
                    "pct_geo_wk": pct_geo_wk,
                    "pct_geo_anual": to_float_or_none(d_info.get("pct_geo")),
                    "growth_pct": to_float_or_none(_get("growth_pct")),
                    "t_mean_c": to_float_or_none(_get("t_mean_c")),
                    "precip_14d_mm": to_float_or_none(_get("precip_14d_mm")),
                    "ingested_at": now_iso,
                }
                if validate_bq:
                    validate_bq_row(rrow, regimes_schema, "regimes", regimes_rows_count)
                regime_lines.append(json.dumps(rrow, ensure_ascii=False, separators=(",", ":"), allow_nan=False))
                regimes_rows_count += 1

        regimes_ndjson_raw = ("\n".join(regime_lines) + ("\n" if regime_lines else "")).encode("utf-8")
        regimes_out = stage_dir / "analytics" / "regimes" / "regimes_2026_weekly.jsonl.gz"
        regimes_out.write_bytes(gzip_bytes_deterministic(regimes_ndjson_raw, level=compress_level))

        with gzip.open(regimes_out, "rt", encoding="utf-8") as gz_in:
            parsed_r = sum(1 for line in gz_in if line.strip() and json.loads(line))
        assert parsed_r == regimes_rows_count, f"Round-trip mismatch regimes: {parsed_r} vs {regimes_rows_count}"

        if validate_bq:
            bq_validation = {
                "enabled": True,
                "clusters_validated": clusters_rows_count,
                "regimes_validated": regimes_rows_count,
                "status": "PASS",
            }

    # 4. Copiar analytics/metrics/solver_benchmarks.json
    if has_metrics:
        mraw = metrics_path.read_text(encoding="utf-8")
        json.loads(mraw, parse_constant=lambda c: (_ for _ in ()).throw(ValueError(f"Constante JSON inválida {c}")))
        (stage_dir / "analytics" / "metrics" / "solver_benchmarks.json").write_text(mraw, encoding="utf-8")

    # 4b. Copiar analytics/forecast/epi_forecast_2026.json.gz si existe
    forecast_path = data_dir / "epi_forecast_2026.json"
    has_forecast = forecast_path.is_file()
    forecast_scopes = 0
    if has_forecast:
        f_gz = forecast_path.with_name(f"{forecast_path.name}.gz")
        shutil.copy2(f_gz, stage_dir / "analytics" / "forecast" / f_gz.name)
        f_obj = json.loads(forecast_path.read_text(encoding="utf-8"))
        # Contar series disponibles de forma flexible según el esquema (contrato #57 usa "scopes")
        if isinstance(f_obj.get("scopes"), dict):
            forecast_scopes = len(f_obj["scopes"])
        elif isinstance(f_obj.get("series"), dict):
            forecast_scopes = len(f_obj["series"])
        else:
            for k in ("departamentos", "distritos"):
                if isinstance(f_obj.get(k), dict):
                    forecast_scopes += len(f_obj[k])
            if f_obj.get("peru") or f_obj.get("PERU"):
                forecast_scopes += 1
        with gzip.open(stage_dir / "analytics" / "forecast" / f_gz.name, "rt", encoding="utf-8") as gz_in:
            json.loads(gz_in.read())

    # 4c. Copiar analytics/backtest/backtest_2026.json.gz si existe
    backtest_path = data_dir / "backtest_2026.json"
    has_backtest = backtest_path.is_file()
    backtest_scopes = 0
    if has_backtest:
        bt_gz = backtest_path.with_name(f"{backtest_path.name}.gz")
        shutil.copy2(bt_gz, stage_dir / "analytics" / "backtest" / bt_gz.name)
        bt_obj = json.loads(backtest_path.read_text(encoding="utf-8"))
        if isinstance(bt_obj.get("scopes"), dict):
            backtest_scopes = len(bt_obj["scopes"])
        with gzip.open(stage_dir / "analytics" / "backtest" / bt_gz.name, "rt", encoding="utf-8") as gz_in:
            json.loads(gz_in.read())

    # 4d. Copiar analytics/vaccines/vaccines_2026.json.gz si existe
    vaccines_path = data_dir / "vaccines_2026.json"
    has_vaccines = vaccines_path.is_file()
    vaccines_districts = 0
    if has_vaccines:
        v_gz = vaccines_path.with_name(f"{vaccines_path.name}.gz")
        shutil.copy2(v_gz, stage_dir / "analytics" / "vaccines" / v_gz.name)
        v_obj = json.loads(vaccines_path.read_text(encoding="utf-8"))
        if isinstance(v_obj.get("districts"), dict):
            vaccines_districts = len(v_obj["districts"])
        with gzip.open(stage_dir / "analytics" / "vaccines" / v_gz.name, "rt", encoding="utf-8") as gz_in:
            json.loads(gz_in.read())

    # 4e. Copiar analytics/policy/policy_eval_2026.json.gz si existe
    policy_path = data_dir / "policy_eval_2026.json"
    has_policy_eval = policy_path.is_file()
    policy_eval_version = ""
    if has_policy_eval:
        pe_gz = policy_path.with_name(f"{policy_path.name}.gz")
        shutil.copy2(pe_gz, stage_dir / "analytics" / "policy" / pe_gz.name)
        pe_obj = json.loads(policy_path.read_text(encoding="utf-8"))
        policy_eval_version = str(pe_obj.get("meta", {}).get("version", ""))
        with gzip.open(stage_dir / "analytics" / "policy" / pe_gz.name, "rt", encoding="utf-8") as gz_in:
            json.loads(gz_in.read())

    # 5. Construir manifest.json con SHA-256, tamaños y conteos
    artifacts: list[dict[str, Any]] = []
    for p in sorted(stage_dir.rglob("*")):
        if not p.is_file() or p.name == "manifest.json":
            continue
        rel = p.relative_to(stage_dir).as_posix()
        artifacts.append(
            {
                "path": rel,
                "size_bytes": p.stat().st_size,
                "size_kb": round(p.stat().st_size / 1024.0, 1),
                "sha256": sha256_file(p),
            }
        )

    manifest = {
        "schema_version": "1.0.0",
        "generated_at": now_iso,
        "anio": anio,
        "source_dir": str(data_dir.relative_to(REPO_ROOT).as_posix()) if data_dir.is_relative_to(REPO_ROOT) else str(data_dir),
        "has_clusters": has_clusters,
        "has_solver_metrics": has_metrics,
        "has_epi_forecast": has_forecast,
        "has_backtest": has_backtest,
        "has_vaccines": has_vaccines,
        "has_policy_eval": has_policy_eval,
        "policy_eval_version": policy_eval_version,
        "counts": {
            "distritos": len(idx_data.get("distritos", [])),
            "boundary_features": boundary_features_count,
            "total_casos_mapeados": idx_data.get("metadata", {}).get("total_casos"),
            "total_casos_geo": idx_data.get("metadata", {}).get("total_casos_georreferenciados"),
            "cluster_week_rows": clusters_rows_count,
            "tracks_rows": tracks_rows_count,
            "regime_district_week_rows": regimes_rows_count,
            "forecast_scopes": forecast_scopes,
            "backtest_scopes": backtest_scopes,
            "vaccines_prioritized_districts": vaccines_districts,
        },
        "bq_schema_validation": bq_validation,
        "web_gzip_compression": compression_report,
        "artifacts": artifacts,
    }
    manifest_path = stage_dir / "manifest.json"
    manifest_path.write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2, allow_nan=False) + "\n",
        encoding="utf-8",
    )
    return manifest


def main() -> int:
    parser = argparse.ArgumentParser(description="Pre-comprime web/data/*.json y construye dist/gcs_stage/ para GCP/BigQuery.")
    parser.add_argument("--data-dir", type=Path, default=DEFAULT_DATA_DIR)
    parser.add_argument("--stage-dir", type=Path, default=DEFAULT_STAGE_DIR)
    parser.add_argument("--schema-dir", type=Path, default=DEFAULT_SCHEMA_DIR)
    parser.add_argument("--validate-bq-schemas", action="store_true", default=True)
    parser.add_argument("--no-validate-bq-schemas", dest="validate_bq_schemas", action="store_false")
    parser.add_argument("--allow-missing-clusters", action="store_true", help="Permite ejecutar antes de que existan los clústeres.")
    parser.add_argument("--level", type=int, default=9, help="Nivel de compresión gzip (1-9, default 9).")
    args = parser.parse_args()

    manifest = build_stage(
        data_dir=args.data_dir,
        stage_dir=args.stage_dir,
        schema_dir=args.schema_dir,
        validate_bq=args.validate_bq_schemas,
        allow_missing_clusters=args.allow_missing_clusters,
        compress_level=args.level,
    )

    print("=== Compresión gzip (web/data/) ===")
    total_raw = 0
    total_gz = 0
    for c in manifest["web_gzip_compression"]:
        total_raw += c["raw_bytes"]
        total_gz += c["gz_bytes"]
        print(f"  {c['file']}: {c['raw_kb']:>8.1f} KB -> {c['gz_kb']:>7.1f} KB  (-{c['saved_kb']:.1f} KB, -{c['saved_pct']:.1f}%)")
    if total_raw > 0:
        print(f"  TOTAL: {total_raw/1024:.1f} KB -> {total_gz/1024:.1f} KB  (-{(1-total_gz/total_raw)*100:.1f}%)")

    print("\n=== Staging GCS (dist/gcs_stage/) ===")
    for a in manifest["artifacts"]:
        print(f"  {a['path']:<52} {a['size_kb']:>8.1f} KB  sha256:{a['sha256'][:12]}")

    print(f"\n[OK] counts={manifest['counts']}")
    print(f"[OK] bq_schema_validation={manifest['bq_schema_validation']}")
    print(f"[OK] manifest escrito en {args.stage_dir / 'manifest.json'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
