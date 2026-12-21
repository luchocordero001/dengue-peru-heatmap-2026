#!/usr/bin/env python3
"""
prepare_dge_2026_heatmap.py — Convierte la extracción en vivo DGE 2026 a GeoJSON + índice distrital.

Entradas:
  1. `scripts/.cache/dge_2026/<DEPA>.json` (generados por `scripts/extract_dge_2026.py`).
  2. `scripts/.cache/peru_distrital_simple.geojson` (polígonos distritales INEI para point-in-polygon).
  3. `scripts/.cache/ubigeo_distrito.csv` (+ suplementos recientes para fallback de centroide más cercano).

Salidas en `web/data/`:
  1. `dengue_points.geojson`: FeatureCollection `Point` con `is_live_dge: true`, redondeo a 5 decimales
     (~1.1 m), agrupando duplicados exactos `(lng5, lat5, tipo)` acumulando `weight` (= `casos`).
     Cada Feature:
       {
         "type": "Feature",
         "geometry": { "type": "Point", "coordinates": [lng, lat] },
         "properties": {
           "weight": <int >= 1>,
           "casos": <int >= 1>,
           "departamento": "PIURA",
           "provincia": "PIURA",
           "distrito": "PIURA",
           "ubigeo": "200101",
           "anio": 2026,
           "tipo": "georreferenciado" | "referencial" | "total"
         }
       }
  2. `distritos_index.json`: Índice 1:1 de todos los distritos con puntos reales 2026,
     incluyendo desglose `geo_casos`, `ref_casos`, `otros_casos`, `bbox` real de los puntos y centroide.
  3. Resumen por departamento incluido dentro de `metadata.departamentos_resumen`.

Uso:
  python scripts/prepare_dge_2026_heatmap.py
"""

from __future__ import annotations

import argparse
import csv
import json
import math
import sys
import unicodedata
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

SCRIPT_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPT_DIR))
from prepare_heatmap_data import (  # noqa: E402
    PERU_LAT_MAX,
    PERU_LAT_MIN,
    PERU_LNG_MAX,
    PERU_LNG_MIN,
    SUPPLEMENTAL_COORDS,
    is_valid_peru_coord,
)

DEFAULT_RAW_DIR = SCRIPT_DIR / ".cache" / "dge_2026"
DEFAULT_POLY_PATH = SCRIPT_DIR / ".cache" / "peru_distrital_simple.geojson"
DEFAULT_UBIGEO_PATH = SCRIPT_DIR / ".cache" / "ubigeo_distrito.csv"
DEFAULT_OUTPUT_DIR = SCRIPT_DIR.parent / "web" / "data"


def norm_dep(text: str) -> str:
    s = unicodedata.normalize("NFD", str(text or "")).encode("ascii", "ignore").decode("ascii")
    return " ".join(s.upper().strip().split())


def _ring_bbox(ring: list[list[float]]) -> tuple[float, float, float, float]:
    xs = [pt[0] for pt in ring]
    ys = [pt[1] for pt in ring]
    return min(xs), min(ys), max(xs), max(ys)


def _point_in_ring(lng: float, lat: float, ring: list[list[float]]) -> bool:
    inside = False
    n = len(ring)
    if n < 3:
        return False
    x1, y1 = ring[n - 1][0], ring[n - 1][1]
    for i in range(n):
        x2, y2 = ring[i][0], ring[i][1]
        if (y2 > lat) != (y1 > lat):
            x_intersect = (x1 - x2) * (lat - y2) / (y1 - y2) + x2
            if lng < x_intersect:
                inside = not inside
        x1, y1 = x2, y2
    return inside


class DistrictLocator:
    """Asigna (ubigeo, departamento, provincia, distrito) vía point-in-polygon + fallback por centroide."""

    def __init__(self, poly_path: Path, ubigeo_path: Path) -> None:
        self.polys_by_dep: dict[str, list[dict[str, Any]]] = defaultdict(list)
        self.centroids_by_dep: dict[str, list[dict[str, Any]]] = defaultdict(list)
        self.all_centroids: list[dict[str, Any]] = []
        self.total_ubigeo_peru = 0
        self._load_ubigeo(ubigeo_path)
        self._load_polygons(poly_path)

    def _load_ubigeo(self, ubigeo_path: Path) -> None:
        seen: set[str] = set()
        with open(ubigeo_path, encoding="utf-8-sig", newline="") as fh:
            for row in csv.DictReader(fh):
                self.total_ubigeo_peru += 1
                raw = (row.get("inei") or "").strip()
                if not raw.isdigit():
                    continue
                ub = raw.zfill(6)
                try:
                    lat = float((row.get("latitude") or "").strip())
                    lng = float((row.get("longitude") or "").strip())
                except ValueError:
                    continue
                if not is_valid_peru_coord(lat, lng):
                    continue
                dep = norm_dep(row.get("departamento") or "")
                prov = norm_dep(row.get("provincia") or "")
                dist = norm_dep(row.get("distrito") or "")
                item = {
                    "ubigeo": ub,
                    "departamento": dep,
                    "provincia": prov,
                    "distrito": dist,
                    "lat": lat,
                    "lng": lng,
                }
                self.centroids_by_dep[dep].append(item)
                self.all_centroids.append(item)
                seen.add(ub)

        for ub, info in SUPPLEMENTAL_COORDS.items():
            if ub in seen:
                continue
            dep = norm_dep(info["departamento"])
            item = {
                "ubigeo": ub,
                "departamento": dep,
                "provincia": norm_dep(info["provincia"]),
                "distrito": norm_dep(info["distrito"]),
                "lat": info["lat"],
                "lng": info["lng"],
            }
            self.centroids_by_dep[dep].append(item)
            self.all_centroids.append(item)

    def _load_polygons(self, poly_path: Path) -> None:
        data = json.loads(poly_path.read_text(encoding="utf-8"))
        for feat in data.get("features", []):
            geom = feat.get("geometry")
            if not geom:
                continue
            props = feat.get("properties") or {}
            ub_raw = str(props.get("IDDIST") or "").strip()
            if not ub_raw.isdigit():
                continue
            ub = ub_raw.zfill(6)
            dep = norm_dep(props.get("NOMBDEP") or "")
            prov = norm_dep(props.get("NOMBPROV") or "")
            dist = norm_dep(props.get("NOMBDIST") or "")
            gtype = geom.get("type")
            coords = geom.get("coordinates") or []

            poly_list: list[tuple[tuple[float, float, float, float], list[list[float]], list[list[list[float]]]]] = []
            if gtype == "Polygon" and coords:
                outer = coords[0]
                holes = coords[1:]
                poly_list.append((_ring_bbox(outer), outer, holes))
            elif gtype == "MultiPolygon":
                for poly in coords:
                    if poly:
                        outer = poly[0]
                        holes = poly[1:]
                        poly_list.append((_ring_bbox(outer), outer, holes))

            if not poly_list:
                continue
            minx = min(b[0] for b, _, _ in poly_list)
            miny = min(b[1] for b, _, _ in poly_list)
            maxx = max(b[2] for b, _, _ in poly_list)
            maxy = max(b[3] for b, _, _ in poly_list)
            self.polys_by_dep[dep].append(
                {
                    "ubigeo": ub,
                    "departamento": dep,
                    "provincia": prov,
                    "distrito": dist,
                    "bbox": (minx, miny, maxx, maxy),
                    "polys": poly_list,
                }
            )

    def locate(self, depa: str, lat: float, lng: float) -> tuple[dict[str, str], str]:
        dep_n = norm_dep(depa)
        # 1. Point-in-polygon dentro del departamento
        for poly in self.polys_by_dep.get(dep_n, []):
            minx, miny, maxx, maxy = poly["bbox"]
            if not (minx <= lng <= maxx and miny <= lat <= maxy):
                continue
            for (px0, py0, px1, py1), outer, holes in poly["polys"]:
                if not (px0 <= lng <= px1 and py0 <= lat <= py1):
                    continue
                if _point_in_ring(lng, lat, outer):
                    if any(_point_in_ring(lng, lat, h) for h in holes):
                        continue
                    return (
                        {
                            "ubigeo": poly["ubigeo"],
                            "departamento": dep_n,
                            "provincia": poly["provincia"],
                            "distrito": poly["distrito"],
                        },
                        "pip",
                    )

        # 2. Fallback: centroide distrital más cercano dentro del mismo departamento
        candidates = self.centroids_by_dep.get(dep_n) or self.all_centroids
        best = min(
            candidates,
            key=lambda c: (c["lat"] - lat) ** 2 + (c["lng"] - lng) ** 2,
        )
        return (
            {
                "ubigeo": best["ubigeo"],
                "departamento": dep_n,
                "provincia": best["provincia"],
                "distrito": best["distrito"],
            },
            "nearest",
        )


def main() -> int:
    parser = argparse.ArgumentParser(description="Construye web/data/* a partir de la extracción DGE 2026.")
    parser.add_argument("--raw-dir", type=Path, default=DEFAULT_RAW_DIR)
    parser.add_argument("--poly-path", type=Path, default=DEFAULT_POLY_PATH)
    parser.add_argument("--ubigeo-path", type=Path, default=DEFAULT_UBIGEO_PATH)
    parser.add_argument("--output-dir", type=Path, default=DEFAULT_OUTPUT_DIR)
    args = parser.parse_args()

    raw_files = sorted(args.raw_dir.glob("*.json"))
    if not raw_files:
        raise FileNotFoundError(f"No hay archivos JSON en {args.raw_dir}")

    locator = DistrictLocator(args.poly_path, args.ubigeo_path)
    print(f"[INFO] Cargados polígonos en {len(locator.polys_by_dep)} deptos | catálogo UBIGEO: {locator.total_ubigeo_peru}")

    features: list[dict[str, Any]] = []
    dist_agg: dict[str, dict[str, Any]] = {}
    dep_summary: list[dict[str, Any]] = []

    total_notif_dge = 0
    total_geo_dge = 0
    total_raw_pts_dge = 0
    total_casos_mapa = 0
    total_geo_mapa = 0
    total_ref_mapa = 0
    total_extra_mapa = 0
    pip_hits = 0
    nearest_hits = 0
    dropped_oob = 0
    start_dates: set[str] = set()
    end_dates: set[str] = set()
    loc_cache: dict[tuple[str, float, float], tuple[dict[str, str], str]] = {}

    for rf in raw_files:
        data = json.loads(rf.read_text(encoding="utf-8"))
        depa = norm_dep(data["departamento"])
        start_dates.add(data.get("start_date", "2026-01-01"))
        end_dates.add(data.get("end_date", "2026-12-12"))

        notif = int(data.get("casos_notificados") or 0)
        geo_dge = int(data.get("casos_georreferenciados") or 0)
        raw_pts = int(data.get("raw_total_points_count") or 0)
        total_notif_dge += notif
        total_geo_dge += geo_dge
        total_raw_pts_dge += raw_pts

        dep_summary.append(
            {
                "departamento": depa,
                "casos_notificados": notif,
                "casos_georreferenciados": geo_dge,
                "puntos_mapa_raw": raw_pts,
                "geo_unique_points": int(data.get("geo_unique_points") or 0),
                "ref_unique_points": int(data.get("ref_unique_points") or 0),
                "extra_unique_points": int(data.get("extra_unique_points") or 0),
            }
        )

        # Deduplicación garantizada por (lng5, lat5, tipo) dentro del departamento
        groups = [
            ("georreferenciado", data.get("geo_pts", [])),
            ("referencial", data.get("ref_pts", [])),
            ("total", data.get("extra_total_pts", [])),
        ]
        for tipo, pts in groups:
            agg: dict[tuple[float, float], int] = defaultdict(int)
            for pt in pts:
                lat5 = round(float(pt[0]), 5)
                lng5 = round(float(pt[1]), 5)
                w = int(pt[2])
                if w < 1:
                    continue
                if not is_valid_peru_coord(lat5, lng5):
                    dropped_oob += w
                    continue
                agg[(lng5, lat5)] += w

            for (lng5, lat5), w in sorted(agg.items()):
                ck = (depa, round(lat5, 4), round(lng5, 4))
                if ck not in loc_cache:
                    loc_cache[ck] = locator.locate(depa, lat5, lng5)
                loc, method = loc_cache[ck]
                if method == "pip":
                    pip_hits += 1
                else:
                    nearest_hits += 1

                features.append(
                    {
                        "type": "Feature",
                        "geometry": {
                            "type": "Point",
                            "coordinates": [lng5, lat5],
                        },
                        "properties": {
                            "weight": w,
                            "casos": w,
                            "departamento": loc["departamento"],
                            "provincia": loc["provincia"],
                            "distrito": loc["distrito"],
                            "ubigeo": loc["ubigeo"],
                            "anio": 2026,
                            "tipo": tipo,
                        },
                    }
                )

                total_casos_mapa += w
                if tipo == "georreferenciado":
                    total_geo_mapa += w
                elif tipo == "referencial":
                    total_ref_mapa += w
                else:
                    total_extra_mapa += w

                ub = loc["ubigeo"]
                d = dist_agg.get(ub)
                if d is None:
                    d = {
                        "ubigeo": ub,
                        "departamento": loc["departamento"],
                        "provincia": loc["provincia"],
                        "distrito": loc["distrito"],
                        "casos": 0,
                        "puntos": 0,
                        "geo_casos": 0,
                        "ref_casos": 0,
                        "otros_casos": 0,
                        "sum_lat": 0.0,
                        "sum_lng": 0.0,
                        "min_lng": lng5,
                        "min_lat": lat5,
                        "max_lng": lng5,
                        "max_lat": lat5,
                    }
                    dist_agg[ub] = d
                d["casos"] += w
                d["puntos"] += 1
                if tipo == "georreferenciado":
                    d["geo_casos"] += w
                elif tipo == "referencial":
                    d["ref_casos"] += w
                else:
                    d["otros_casos"] += w
                d["sum_lat"] += lat5 * w
                d["sum_lng"] += lng5 * w
                if lng5 < d["min_lng"]:
                    d["min_lng"] = lng5
                if lat5 < d["min_lat"]:
                    d["min_lat"] = lat5
                if lng5 > d["max_lng"]:
                    d["max_lng"] = lng5
                if lat5 > d["max_lat"]:
                    d["max_lat"] = lat5

    distritos_list: list[dict[str, Any]] = []
    for d in dist_agg.values():
        distritos_list.append(
            {
                "ubigeo": d["ubigeo"],
                "departamento": d["departamento"],
                "provincia": d["provincia"],
                "distrito": d["distrito"],
                "lat": round(d["sum_lat"] / d["casos"], 5),
                "lng": round(d["sum_lng"] / d["casos"], 5),
                "casos": d["casos"],
                "puntos": d["puntos"],
                "geo_casos": d["geo_casos"],
                "ref_casos": d["ref_casos"],
                "otros_casos": d["otros_casos"],
                "bbox": [d["min_lng"], d["min_lat"], d["max_lng"], d["max_lat"]],
            }
        )
    distritos_list.sort(key=lambda x: (-x["casos"], x["departamento"], x["provincia"], x["distrito"]))
    dep_summary.sort(key=lambda x: -x["casos_notificados"])

    start_s = min(start_dates)
    end_s = max(end_dates)
    metadata: dict[str, Any] = {
        "source": "CDC Perú / DGE — Mapa de Calor Dengue (En vivo 2026)",
        "source_url": "https://app7.dge.gob.pe/maps2/shiny_dengue_heatmap_web/",
        "dge_shiny_url": "https://app7.dge.gob.pe/maps2/shiny_dengue_heatmap_web/",
        "is_live_dge": True,
        "is_fallback": False,
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "periodo": f"{start_s} al {end_s}",
        "fecha_corte": "12-12-2026 (SE 49)",
        "years": [2026],
        "latest_epidemiological_week": "2026-SE49",
        "departamentos_consultados": len(raw_files),
        "departamentos_con_casos": sum(1 for d in dep_summary if d["casos_notificados"] > 0),
        "casos_notificados_dge": total_notif_dge,
        "casos_georreferenciados_dge": total_geo_dge,
        "total_puntos_mapa_raw": total_raw_pts_dge,
        "total_puntos": len(features),
        "total_casos": total_casos_mapa,
        "total_casos_georreferenciados": total_geo_mapa,
        "total_casos_referenciales": total_ref_mapa,
        "total_casos_otros": total_extra_mapa,
        "total_distritos": len(distritos_list),
        "total_distritos_peru": locator.total_ubigeo_peru,
        "dropped_out_of_peru": dropped_oob,
        "ubigeo_assignment": f"point-in-polygon ({pip_hits}) + centroide más cercano ({nearest_hits})",
        "aggregation": "deduplicado a 5 decimales (~1.1 m) por (lng, lat, tipo) conservando weight = coincidencias",
        "note": (
            f"Datos reales 2026 extraídos en vivo desde el Shiny Server público del CDC/DGE Perú "
            f"({start_s} al {end_s}, SE 49) para los 25 departamentos. "
            f"Total notificado DGE: {total_notif_dge:,} casos ({total_geo_dge:,} georreferenciados). "
            f"En el mapa: {total_casos_mapa:,} casos agrupados en {len(features):,} puntos únicos "
            f"a ~1.1 m en {len(distritos_list)} distritos "
            f"(georreferenciado={total_geo_mapa:,}, referencial={total_ref_mapa:,}, otros={total_extra_mapa:,})."
        ),
        "departamentos_resumen": dep_summary,
    }

    geojson = {"type": "FeatureCollection", "metadata": metadata, "features": features}
    index = {"metadata": metadata, "distritos": distritos_list}

    # Validación estricta
    assert len(features) > 0 and len(distritos_list) > 0
    ub_geo = {f["properties"]["ubigeo"] for f in features}
    ub_idx = {d["ubigeo"] for d in distritos_list}
    assert ub_geo == ub_idx, f"UBIGEO mismatch: {len(ub_geo ^ ub_idx)}"
    assert sum(f["properties"]["weight"] for f in features) == sum(d["casos"] for d in distritos_list) == total_casos_mapa
    assert sum(d["puntos"] for d in distritos_list) == len(features)
    for f in features:
        lng, lat = f["geometry"]["coordinates"]
        assert math.isfinite(lat) and math.isfinite(lng)
        assert PERU_LAT_MIN <= lat <= PERU_LAT_MAX and PERU_LNG_MIN <= lng <= PERU_LNG_MAX
        assert len(f["properties"]["ubigeo"]) == 6 and f["properties"]["ubigeo"].isdigit()
        assert f["properties"]["weight"] >= 1

    args.output_dir.mkdir(parents=True, exist_ok=True)
    geo_path = args.output_dir / "dengue_points.geojson"
    idx_path = args.output_dir / "distritos_index.json"
    geo_path.write_text(json.dumps(geojson, ensure_ascii=False, separators=(",", ":"), allow_nan=False), encoding="utf-8")
    idx_path.write_text(json.dumps(index, ensure_ascii=False, indent=2, allow_nan=False), encoding="utf-8")

    print(f"[OK] {geo_path} ({geo_path.stat().st_size / 1024 / 1024:.2f} MB) -> {len(features):,} puntos únicos, {total_casos_mapa:,} casos, {len(distritos_list)} distritos")
    print(f"[OK] {idx_path} ({idx_path.stat().st_size / 1024:.1f} KB)")
    print(f"[INFO] DGE notificados={total_notif_dge:,} | geo DGE={total_geo_dge:,} | raw pts DGE={total_raw_pts_dge:,} | OOB descartados={dropped_oob}")
    print(f"[INFO] Asignación UBIGEO: pip={pip_hits:,} ({pip_hits*100/(pip_hits+nearest_hits):.1f}%), nearest={nearest_hits:,}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
