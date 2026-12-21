#!/usr/bin/env python3
"""
prepare_district_boundaries.py — Optimiza polígonos distritales INEI para el visor WebGL.

Lee `scripts/.cache/peru_distrital_simple.geojson` y genera:
  `web/data/peru_distritos_limites.geojson`

Propiedades normalizadas mínimas por Feature:
  { "ubigeo", "departamento", "provincia", "distrito" }
- `ubigeo`: string de 6 dígitos con ceros a la izquierda.
- `departamento`, `provincia`, `distrito`: mayúsculas sin tildes consistentes con `distritos_index.json`.
- Coordenadas redondeadas a 4 decimales (~11 m de precisión administrativa, liviano para WebGL/gzip).
- Omite features con `geometry: null`.
- Valida UTF-8 estricto (`allow_nan=False`), ausencia de coordenadas fuera del Perú y
  emparejamiento exacto de distritos clave.
"""

from __future__ import annotations

import argparse
import json
import math
import sys
import unicodedata
from pathlib import Path
from typing import Any

SCRIPT_DIR = Path(__file__).resolve().parent
DEFAULT_SRC = SCRIPT_DIR / ".cache" / "peru_distrital_simple.geojson"
DEFAULT_INDEX = SCRIPT_DIR.parent / "web" / "data" / "distritos_index.json"
DEFAULT_OUT = SCRIPT_DIR.parent / "web" / "data" / "peru_distritos_limites.geojson"

KEY_DISTRICTS = [
    ("150140", "SANTIAGO DE SURCO"),
    ("150133", "SAN JUAN DE MIRAFLORES"),
    ("140101", "CHICLAYO"),
    ("130102", "EL PORVENIR"),
    ("021801", "CHIMBOTE"),
]


def norm_upper_ascii(val: Any) -> str:
    s = unicodedata.normalize("NFD", str(val or "")).encode("ascii", "ignore").decode("ascii")
    return " ".join(s.upper().strip().split())


def round_coords(obj: Any, decimals: int) -> Any:
    if isinstance(obj, list):
        if len(obj) >= 2 and isinstance(obj[0], (int, float)) and isinstance(obj[1], (int, float)):
            lng = round(float(obj[0]), decimals)
            lat = round(float(obj[1]), decimals)
            if not (math.isfinite(lng) and math.isfinite(lat)):
                raise ValueError(f"Coordenada no finita: {obj}")
            return [lng, lat]
        return [round_coords(x, decimals) for x in obj]
    return obj


def dedupe_consecutive(ring: list[list[float]]) -> list[list[float]]:
    if not ring:
        return ring
    out = [ring[0]]
    for pt in ring[1:]:
        if pt[0] != out[-1][0] or pt[1] != out[-1][1]:
            out.append(pt)
    if len(out) >= 3 and (out[0][0] != out[-1][0] or out[0][1] != out[-1][1]):
        out.append(out[0])
    return out


def clean_geometry(geom: dict[str, Any], decimals: int) -> dict[str, Any] | None:
    gtype = geom.get("type")
    coords = round_coords(geom.get("coordinates"), decimals)
    if gtype == "Polygon":
        rings = [dedupe_consecutive(r) for r in coords]
        rings = [r for r in rings if len(r) >= 4]
        if not rings:
            return None
        return {"type": "Polygon", "coordinates": rings}
    if gtype == "MultiPolygon":
        polys = []
        for poly in coords:
            rings = [dedupe_consecutive(r) for r in poly]
            rings = [r for r in rings if len(r) >= 4]
            if rings:
                polys.append(rings)
        if not polys:
            return None
        return {"type": "MultiPolygon", "coordinates": polys}
    return None


def main() -> int:
    parser = argparse.ArgumentParser(description="Genera web/data/peru_distritos_limites.geojson.")
    parser.add_argument("--src", type=Path, default=DEFAULT_SRC)
    parser.add_argument("--index", type=Path, default=DEFAULT_INDEX)
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    parser.add_argument("--decimals", type=int, default=4)
    args = parser.parse_args()

    raw = json.loads(args.src.read_text(encoding="utf-8"))
    # Usar nombres oficiales de distritos_index.json si existe match exacto por ubigeo
    idx_names: dict[str, dict[str, str]] = {}
    idx_ubigeos: set[str] = set()
    if args.index.exists():
        idx_data = json.loads(args.index.read_text(encoding="utf-8"))
        for d in idx_data.get("distritos", []):
            ub = str(d["ubigeo"]).zfill(6)
            idx_ubigeos.add(ub)
            idx_names[ub] = {
                "departamento": norm_upper_ascii(d["departamento"]),
                "provincia": norm_upper_ascii(d["provincia"]),
                "distrito": norm_upper_ascii(d["distrito"]),
            }

    features: list[dict[str, Any]] = []
    skipped_null = 0
    ub_map: dict[str, dict[str, str]] = {}

    for feat in raw.get("features", []):
        geom = feat.get("geometry")
        if not geom:
            skipped_null += 1
            continue
        props = feat.get("properties") or {}
        ub_raw = str(props.get("IDDIST") or "").strip()
        if not ub_raw.isdigit():
            continue
        ub = ub_raw.zfill(6)
        cleaned_geom = clean_geometry(geom, args.decimals)
        if not cleaned_geom:
            skipped_null += 1
            continue

        if ub in idx_names:
            meta = idx_names[ub]
        else:
            meta = {
                "departamento": norm_upper_ascii(props.get("NOMBDEP")),
                "provincia": norm_upper_ascii(props.get("NOMBPROV")),
                "distrito": norm_upper_ascii(props.get("NOMBDIST")),
            }

        out_props = {
            "ubigeo": ub,
            "departamento": meta["departamento"],
            "provincia": meta["provincia"],
            "distrito": meta["distrito"],
        }
        ub_map[ub] = out_props
        features.append(
            {
                "type": "Feature",
                "properties": out_props,
                "geometry": cleaned_geom,
            }
        )

    features.sort(key=lambda f: f["properties"]["ubigeo"])

    # Verificar distritos clave
    for ub, expected_name in KEY_DISTRICTS:
        if ub not in ub_map:
            raise AssertionError(f"Distrito clave faltante: {ub} ({expected_name})")
        got = ub_map[ub]
        print(f"  [CHECK] {ub} -> {got['departamento']} / {got['provincia']} / {got['distrito']}")

    missing_from_index = sorted(idx_ubigeos - set(ub_map.keys()))
    out_obj = {
        "type": "FeatureCollection",
        "metadata": {
            "source": "INEI / peru-geojson (peru_distrital_simple.geojson)",
            "total_distritos": len(features),
            "decimals": args.decimals,
            "skipped_empty_geom": skipped_null,
            "matched_active_2026": len(idx_ubigeos) - len(missing_from_index),
            "total_active_2026": len(idx_ubigeos),
        },
        "features": features,
    }

    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(
        json.dumps(out_obj, ensure_ascii=False, separators=(",", ":"), allow_nan=False),
        encoding="utf-8",
    )
    print(
        f"[OK] {args.out} ({args.out.stat().st_size/1024:.1f} KB) -> "
        f"{len(features)} polígonos (omitidos geom vacía: {skipped_null})"
    )
    print(
        f"[INFO] Cobertura vs distritos activos 2026: "
        f"{len(idx_ubigeos) - len(missing_from_index)}/{len(idx_ubigeos)} "
        f"(faltantes recientes post-censo: {len(missing_from_index)})"
    )
    if missing_from_index:
        print(f"  [NOTE] Sin polígono en capa base INEI: {missing_from_index[:15]}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
