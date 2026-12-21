#!/usr/bin/env python3
"""
prepare_heatmap_data.py — Pipeline ETL reproducible CDC/MINSA Perú -> MapLibre GeoJSON.

Entradas oficiales:
  1. datos_abiertos_vigilancia_dengue_2000_2025_0.csv (datosabiertos.gob.pe, CDC/MINSA Perú)
  2. ubigeo_distrito.csv (INEI / jmcastagnetto ubigeo-peru-aumentado, 1,893 distritos)
  (Si no existen en `scripts/.cache/`, los descarga automáticamente usando `fetch_dge_data.py`.)

Salidas en `web/data/` (contrato acordado con @map-architect):
  1. `dengue_points.geojson`: FeatureCollection de Point agregados por (ubigeo, anio, semana).
     Cada feature usa el centroide distrital real INEI (sin inventar domicilios falsos) y guarda:
       - weight (= casos totales del distrito en esa semana, >= 1)
       - casos (= weight, alias explícito)
       - departamento, provincia, distrito, ubigeo (string 6 dígitos con ceros a la izquierda)
       - anio, semana, tipo ("agregado")
       - confirmados, probables, sin_alarma, con_alarma, grave
  2. `distritos_index.json`: Índice ligero 1:1 con los distritos presentes en el GeoJSON para
     selectores en cascada, buscador instantáneo y flyTo/fitBounds.

Uso:
  python scripts/prepare_heatmap_data.py
  python scripts/prepare_heatmap_data.py --years 2024,2025
  python scripts/prepare_heatmap_data.py --years 2023-2025 --output-dir web/data
"""

from __future__ import annotations

import argparse
import csv
import json
import math
import sys
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from fetch_dge_data import (
    DEFAULT_CACHE_DIR,
    OPEN_DATA_DATASET_URL,
    download_open_data,
)

DEFAULT_OUTPUT_DIR = Path(__file__).resolve().parent.parent / "web" / "data"

# Límites geográficos válidos del Perú (con pequeño margen fronterizo)
PERU_LAT_MIN, PERU_LAT_MAX = -18.5, 0.2
PERU_LNG_MIN, PERU_LNG_MAX = -81.5, -68.5

# Suplemento documentado para distritos creados recientemente (2021–2022) que tienen
# coordenadas `NA` o aún no figuran en `ubigeo-peru-aumentado` (valores de capital distrital).
SUPPLEMENTAL_COORDS: dict[str, dict[str, Any]] = {
    "130112": {
        "departamento": "LA LIBERTAD",
        "provincia": "TRUJILLO",
        "distrito": "ALTO TRUJILLO",
        "lat": -8.059444,
        "lng": -79.015556,
        "ref": "Ley N.° 31644 (2022), capital Alto Trujillo",
    },
    "080918": {
        "departamento": "CUSCO",
        "provincia": "LA CONVENCION",
        "distrito": "UNION ASHANINKA",
        "lat": -12.323611,
        "lng": -73.940278,
        "ref": "Capital Mantaro, La Convención",
    },
    "080917": {
        "departamento": "CUSCO",
        "provincia": "LA CONVENCION",
        "distrito": "MANITEA",
        "lat": -12.792222,
        "lng": -73.622500,
        "ref": "Capital Tawantinsuyo, La Convención",
    },
    "080916": {
        "departamento": "CUSCO",
        "provincia": "LA CONVENCION",
        "distrito": "CIELO PUNCO",
        "lat": -12.808056,
        "lng": -73.604444,
        "ref": "Capital Chirumpiari, La Convención",
    },
    "080915": {
        "departamento": "CUSCO",
        "provincia": "LA CONVENCION",
        "distrito": "KUMPIRUSHIATO",
        "lat": -12.636667,
        "lng": -73.204167,
        "ref": "Capital Kepashiato, La Convención",
    },
    "250307": {
        "departamento": "UCAYALI",
        "provincia": "PADRE ABAD",
        "distrito": "BOQUERON",
        "lat": -9.059444,
        "lng": -75.635833,
        "ref": "Capital Boquerón, Padre Abad",
    },
    "250306": {
        "departamento": "UCAYALI",
        "provincia": "PADRE ABAD",
        "distrito": "HUIPOCA",
        "lat": -8.976389,
        "lng": -75.447222,
        "ref": "Capital Huipoca, Padre Abad",
    },
    "050513": {
        "departamento": "AYACUCHO",
        "provincia": "LA MAR",
        "distrito": "RIO MAGDALENA",
        "lat": -12.824800,
        "lng": -73.592000,
        "ref": "Capital Monterrico, La Mar",
    },
    "050512": {
        "departamento": "AYACUCHO",
        "provincia": "LA MAR",
        "distrito": "UNION PROGRESO",
        "lat": -12.932800,
        "lng": -73.533300,
        "ref": "Capital San Antonio, La Mar",
    },
    "221006": {
        "departamento": "SAN MARTIN",
        "provincia": "TOCACHE",
        "distrito": "SANTA LUCIA",
        "lat": -8.347600,
        "lng": -76.387300,
        "ref": "Capital Santa Lucía, Tocache",
    },
}


def parse_years_spec(spec: str) -> set[int]:
    years: set[int] = set()
    for part in spec.split(","):
        part = part.strip()
        if not part:
            continue
        if "-" in part:
            a_s, b_s = part.split("-", 1)
            a, b = int(a_s.strip()), int(b_s.strip())
            if a > b:
                a, b = b, a
            years.update(range(a, b + 1))
        else:
            years.add(int(part))
    if not years:
        raise ValueError(f"Especificación de años vacía o inválida: {spec!r}")
    return years


def is_valid_peru_coord(lat: float, lng: float) -> bool:
    return (
        math.isfinite(lat)
        and math.isfinite(lng)
        and PERU_LAT_MIN <= lat <= PERU_LAT_MAX
        and PERU_LNG_MIN <= lng <= PERU_LNG_MAX
    )


def load_ubigeo_catalog(ubigeo_csv: Path) -> tuple[dict[str, dict[str, Any]], int]:
    catalog: dict[str, dict[str, Any]] = {}
    total_rows = 0
    with open(ubigeo_csv, encoding="utf-8-sig", newline="") as fh:
        for row in csv.DictReader(fh):
            total_rows += 1
            raw_code = (row.get("inei") or "").strip()
            if not raw_code.isdigit():
                continue
            ub = raw_code.zfill(6)
            try:
                lat = float((row.get("latitude") or "").strip())
                lng = float((row.get("longitude") or "").strip())
            except ValueError:
                continue
            if not is_valid_peru_coord(lat, lng):
                continue
            catalog[ub] = {
                "departamento": (row.get("departamento") or "").strip().upper(),
                "provincia": (row.get("provincia") or "").strip().upper(),
                "distrito": (row.get("distrito") or "").strip().upper(),
                "lat": round(lat, 6),
                "lng": round(lng, 6),
            }

    # Incorporar suplementos documentados para distritos recientes con NA/faltantes
    for ub, info in SUPPLEMENTAL_COORDS.items():
        if ub not in catalog and is_valid_peru_coord(info["lat"], info["lng"]):
            catalog[ub] = {
                "departamento": info["departamento"],
                "provincia": info["provincia"],
                "distrito": info["distrito"],
                "lat": round(info["lat"], 6),
                "lng": round(info["lng"], 6),
            }
    return catalog, total_rows


def build_datasets(
    dengue_csv: Path,
    catalog: dict[str, dict[str, Any]],
    total_ubigeo_peru: int,
    years_filter: set[int],
) -> tuple[dict[str, Any], dict[str, Any], dict[str, int]]:
    # Clave: (ubigeo, anio, semana) -> contadores
    buckets: dict[tuple[str, int, int], dict[str, int]] = defaultdict(
        lambda: {
            "casos": 0,
            "confirmados": 0,
            "probables": 0,
            "sin_alarma": 0,
            "con_alarma": 0,
            "grave": 0,
        }
    )

    stats = {
        "rows_scanned": 0,
        "rows_in_years": 0,
        "rows_matched": 0,
        "rows_unmatched": 0,
        "rows_bad_week": 0,
    }
    unmatched_codes: dict[str, int] = defaultdict(int)

    with open(dengue_csv, encoding="utf-8", errors="replace", newline="") as fh:
        for row in csv.DictReader(fh):
            stats["rows_scanned"] += 1
            ano_s = (row.get("ano") or "").strip()
            if not ano_s.isdigit():
                continue
            ano = int(ano_s)
            if ano not in years_filter:
                continue
            stats["rows_in_years"] += 1

            sem_s = (row.get("semana") or "").strip()
            if not sem_s.isdigit():
                stats["rows_bad_week"] += 1
                continue
            sem = int(sem_s)
            if not (1 <= sem <= 53):
                stats["rows_bad_week"] += 1
                continue

            ub_raw = (row.get("ubigeo") or "").strip()
            ub = ub_raw.zfill(6) if ub_raw.isdigit() else ""
            if ub not in catalog:
                stats["rows_unmatched"] += 1
                unmatched_codes[ub_raw or "EMPTY"] += 1
                continue

            stats["rows_matched"] += 1
            b = buckets[(ub, ano, sem)]
            b["casos"] += 1

            tdx = (row.get("tipo_dx") or "").strip().upper()
            if tdx == "C":
                b["confirmados"] += 1
            elif tdx == "P":
                b["probables"] += 1

            enf = (row.get("enfermedad") or "").strip().upper()
            if "GRAVE" in enf:
                b["grave"] += 1
            elif "CON SIGNOS" in enf:
                b["con_alarma"] += 1
            else:
                b["sin_alarma"] += 1

    if unmatched_codes:
        print(f"[WARN] UBIGEOs no emparejados: {dict(unmatched_codes)}")

    features: list[dict[str, Any]] = []
    dist_agg: dict[str, dict[str, Any]] = {}
    total_casos = 0
    years_present: set[int] = set()
    max_week_by_year: dict[int, int] = {}

    for (ub, ano, sem) in sorted(buckets.keys()):
        counts = buckets[(ub, ano, sem)]
        meta = catalog[ub]
        casos = counts["casos"]
        total_casos += casos
        years_present.add(ano)
        if sem > max_week_by_year.get(ano, 0):
            max_week_by_year[ano] = sem

        lat = meta["lat"]
        lng = meta["lng"]
        features.append(
            {
                "type": "Feature",
                "geometry": {
                    "type": "Point",
                    "coordinates": [lng, lat],
                },
                "properties": {
                    "weight": casos,
                    "casos": casos,
                    "departamento": meta["departamento"],
                    "provincia": meta["provincia"],
                    "distrito": meta["distrito"],
                    "ubigeo": ub,
                    "anio": ano,
                    "semana": sem,
                    "tipo": "agregado",
                    "confirmados": counts["confirmados"],
                    "probables": counts["probables"],
                    "sin_alarma": counts["sin_alarma"],
                    "con_alarma": counts["con_alarma"],
                    "grave": counts["grave"],
                },
            }
        )

        d = dist_agg.get(ub)
        if d is None:
            d = {
                "ubigeo": ub,
                "departamento": meta["departamento"],
                "provincia": meta["provincia"],
                "distrito": meta["distrito"],
                "lat": lat,
                "lng": lng,
                "casos": 0,
                "puntos": 0,
                "confirmados": 0,
                "probables": 0,
                "bbox": [lng, lat, lng, lat],
            }
            dist_agg[ub] = d
        d["casos"] += casos
        d["puntos"] += 1
        d["confirmados"] += counts["confirmados"]
        d["probables"] += counts["probables"]

    distritos_list = sorted(
        dist_agg.values(),
        key=lambda x: (-x["casos"], x["departamento"], x["provincia"], x["distrito"]),
    )

    years_sorted = sorted(years_present)
    years_label = (
        f"{years_sorted[0]}" if len(years_sorted) == 1 else f"{years_sorted[0]}–{years_sorted[-1]}"
    )
    latest_year = years_sorted[-1] if years_sorted else 0
    latest_week = max_week_by_year.get(latest_year, 0)

    metadata: dict[str, Any] = {
        "source": f"CDC Perú / MINSA — Datos Abiertos ({years_label}) + UBIGEO INEI",
        "source_url": OPEN_DATA_DATASET_URL,
        "dge_shiny_url": "https://app7.dge.gob.pe/maps2/shiny_dengue_heatmap_web/",
        "is_live_dge": False,
        "is_fallback": False,
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "years": years_sorted,
        "latest_epidemiological_week": f"{latest_year}-SE{latest_week:02d}" if latest_year else "",
        "total_puntos": len(features),
        "total_casos": total_casos,
        "total_distritos": len(distritos_list),
        "total_distritos_peru": total_ubigeo_peru,
        "aggregation": "ubigeo+anio+semana (centroides distritales INEI)",
        "note": (
            f"Datos oficiales anonimizados del CDC/MINSA Perú ({years_label}, {total_casos:,} "
            f"notificaciones en {len(distritos_list)} distritos afectados), agregados por "
            "(ubigeo, anio, semana) sobre centroides distritales INEI reales (sin coordenadas "
            "domiciliarias fabricadas). La app Shiny de la DGE "
            "(app7.dge.gob.pe/maps2/shiny_dengue_heatmap_web/) restringe la consulta por "
            "departamento/provincia/distrito y fecha vía SockJS."
        ),
    }

    geojson = {
        "type": "FeatureCollection",
        "metadata": metadata,
        "features": features,
    }
    index = {
        "metadata": metadata,
        "distritos": distritos_list,
    }
    return geojson, index, stats


def validate_outputs(geojson: dict[str, Any], index: dict[str, Any]) -> None:
    features = geojson["features"]
    distritos = index["distritos"]
    if not features:
        raise AssertionError("GeoJSON vacío: no se generaron features.")
    if not distritos:
        raise AssertionError("Índice vacío: no se generaron distritos.")

    sum_weight = 0
    ub_set_geo: set[str] = set()
    for i, f in enumerate(features):
        coords = f["geometry"]["coordinates"]
        if len(coords) != 2:
            raise AssertionError(f"Feature {i}: coordenadas inválidas {coords}")
        lng, lat = coords
        if not is_valid_peru_coord(lat, lng):
            raise AssertionError(f"Feature {i}: fuera del Perú ({lat}, {lng})")
        p = f["properties"]
        ub = p["ubigeo"]
        if not (isinstance(ub, str) and len(ub) == 6 and ub.isdigit()):
            raise AssertionError(f"Feature {i}: ubigeo inválido {ub!r}")
        w = p["weight"]
        if not (isinstance(w, (int, float)) and math.isfinite(w) and w >= 1):
            raise AssertionError(f"Feature {i}: weight inválido {w!r}")
        sum_weight += int(w)
        ub_set_geo.add(ub)

    ub_set_idx = {d["ubigeo"] for d in distritos}
    if ub_set_geo != ub_set_idx:
        raise AssertionError(
            f"Inconsistencia UBIGEO GeoJSON vs índice: "
            f"diff={len(ub_set_geo ^ ub_set_idx)}"
        )

    sum_idx_casos = sum(d["casos"] for d in distritos)
    sum_idx_puntos = sum(d["puntos"] for d in distritos)
    if sum_idx_casos != sum_weight:
        raise AssertionError(f"Suma de casos no coincide: {sum_idx_casos} != {sum_weight}")
    if sum_idx_puntos != len(features):
        raise AssertionError(f"Suma de puntos no coincide: {sum_idx_puntos} != {len(features)}")

    for d in distritos:
        if not is_valid_peru_coord(d["lat"], d["lng"]):
            raise AssertionError(f"Distrito {d['ubigeo']} fuera del Perú.")


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Genera web/data/dengue_points.geojson y distritos_index.json desde datos oficiales CDC Perú."
    )
    parser.add_argument(
        "--years",
        default="2024,2025",
        help="Años a incluir (ej. '2024,2025' o '2023-2025'). Por defecto: 2024,2025.",
    )
    parser.add_argument("--cache-dir", type=Path, default=DEFAULT_CACHE_DIR)
    parser.add_argument("--output-dir", type=Path, default=DEFAULT_OUTPUT_DIR)
    parser.add_argument(
        "--force-download", action="store_true", help="Re-descarga los CSV aunque estén en caché."
    )
    args = parser.parse_args()

    years_filter = parse_years_spec(args.years)
    dengue_csv, ubigeo_csv = download_open_data(args.cache_dir, force=args.force_download)

    catalog, total_ubigeo_peru = load_ubigeo_catalog(ubigeo_csv)
    print(f"[INFO] Catálogo UBIGEO cargado: {len(catalog)} distritos válidos (base CSV: {total_ubigeo_peru} filas).")

    geojson, index, stats = build_datasets(dengue_csv, catalog, total_ubigeo_peru, years_filter)
    validate_outputs(geojson, index)

    args.output_dir.mkdir(parents=True, exist_ok=True)
    geo_path = args.output_dir / "dengue_points.geojson"
    idx_path = args.output_dir / "distritos_index.json"

    # allow_nan=False garantiza JSON estricto sin NaN/Infinity
    geo_text = json.dumps(geojson, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    idx_text = json.dumps(index, ensure_ascii=False, indent=2, allow_nan=False)

    geo_path.write_text(geo_text, encoding="utf-8")
    idx_path.write_text(idx_text, encoding="utf-8")

    meta = geojson["metadata"]
    print(
        f"[OK] Filas leídas: {stats['rows_scanned']:,} | en años {sorted(years_filter)}: "
        f"{stats['rows_in_years']:,} | emparejadas: {stats['rows_matched']:,} | "
        f"no emparejadas: {stats['rows_unmatched']:,} | semana inválida: {stats['rows_bad_week']:,}"
    )
    print(
        f"[OK] {geo_path} ({geo_path.stat().st_size / 1024 / 1024:.2f} MB) -> "
        f"{meta['total_puntos']:,} features, {meta['total_casos']:,} casos, "
        f"{meta['total_distritos']} distritos (última SE: {meta['latest_epidemiological_week']})"
    )
    print(f"[OK] {idx_path} ({idx_path.stat().st_size / 1024:.1f} KB)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
