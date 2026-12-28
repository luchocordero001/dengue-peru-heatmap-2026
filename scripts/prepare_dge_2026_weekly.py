#!/usr/bin/env python3
"""
prepare_dge_2026_weekly.py — Consolida la extracción semanal 2026 en formato compacto.

Salidas en `web/data/` (contrato #20 acordado con @map-architect):
  1. `web/data/distritos_index.json`:
     - `metadata` con `semanas`, `departamentos_semanal`, `nacional_semanal`, totales y cobertura.
     - `distritos`: lista con `idx (0..N-1)`, `ubigeo`, `departamento`, `provincia`, `distrito`,
       `lat`, `lng`, `bbox`, `casos`, `puntos`, `geo_casos`, `ref_casos`, `otros_casos`,
       `pct_geo`, `semanal: [[se, total, geo, ref, otros], ...]`.
  2. `web/data/dengue_2026_weekly.json`:
     - `metadata` con `tipos: ["georreferenciado", "referencial", "total"]`, totales y periodo.
     - `points`: lista compacta de tuplas `[lng5, lat5, weight, distrito_idx, tipo_code, semana]`.
"""

from __future__ import annotations

import argparse
import json
import math
import sys
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

SCRIPT_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPT_DIR))
from extract_dge_2026_weekly import build_2026_weeks  # noqa: E402
from prepare_dge_2026_heatmap import (  # noqa: E402
    DEFAULT_OUTPUT_DIR,
    DEFAULT_POLY_PATH,
    DEFAULT_UBIGEO_PATH,
    DistrictLocator,
    norm_dep,
)
from prepare_heatmap_data import (  # noqa: E402
    PERU_LAT_MAX,
    PERU_LAT_MIN,
    PERU_LNG_MAX,
    PERU_LNG_MIN,
    is_valid_peru_coord,
)

DEFAULT_WEEKLY_RAW = SCRIPT_DIR / ".cache" / "dge_2026_weekly"
DEFAULT_ANNUAL_RAW = SCRIPT_DIR / ".cache" / "dge_2026"
TIPOS = ["georreferenciado", "referencial", "total"]


def main() -> int:
    parser = argparse.ArgumentParser(description="Genera web/data/dengue_2026_weekly.json y distritos_index.json.")
    parser.add_argument("--raw-dir", type=Path, default=DEFAULT_WEEKLY_RAW)
    parser.add_argument("--annual-dir", type=Path, default=DEFAULT_ANNUAL_RAW)
    parser.add_argument("--poly-path", type=Path, default=DEFAULT_POLY_PATH)
    parser.add_argument("--ubigeo-path", type=Path, default=DEFAULT_UBIGEO_PATH)
    parser.add_argument("--output-dir", type=Path, default=DEFAULT_OUTPUT_DIR)
    args = parser.parse_args()

    locator = DistrictLocator(args.poly_path, args.ubigeo_path)
    loc_cache: dict[tuple[str, float, float], tuple[dict[str, str], str]] = {}

    weeks_cal = build_2026_weeks(include_se0=True, max_se=52)
    week_meta_map = {w["se"]: w for w in weeks_cal}
    se0_has_cases = False
    max_se_seen = 1

    # Estructuras agregadas
    dep_semanal: dict[str, dict[str, dict[str, int]]] = {}
    nac_semanal: dict[int, dict[str, int]] = defaultdict(
        lambda: {
            "notificados": 0,
            "georreferenciados": 0,
            "mapeados": 0,
            "geo_mapeados": 0,
            "ref_mapeados": 0,
            "otros_mapeados": 0,
        }
    )

    # Por (ubigeo, semana, lng5, lat5, tipo_code) -> weight
    raw_points: list[tuple[float, float, int, str, int, int]] = []
    dist_info: dict[str, dict[str, Any]] = {}
    dist_week_agg: dict[str, dict[int, list[int]]] = defaultdict(lambda: defaultdict(lambda: [0, 0, 0, 0]))

    pip_hits = 0
    nearest_hits = 0
    dropped_oob = 0
    files_read = 0

    dep_dirs = sorted(p for p in args.raw_dir.iterdir() if p.is_dir())
    if not dep_dirs:
        raise FileNotFoundError(f"Sin carpetas de departamento en {args.raw_dir}")

    for dd in dep_dirs:
        dep_files = sorted(dd.glob("SE_*.json"))
        if not dep_files:
            continue
        sample = json.loads(dep_files[0].read_text(encoding="utf-8"))
        depa = norm_dep(sample["departamento"])
        dep_semanal[depa] = {}

        for wf in dep_files:
            data = json.loads(wf.read_text(encoding="utf-8"))
            files_read += 1
            se = int(data["se"])
            if se > max_se_seen:
                max_se_seen = se
            notif = int(data.get("casos_notificados") or 0)
            geo_dge = int(data.get("casos_georreferenciados") or 0)
            if se == 0 and (notif > 0 or data.get("raw_total_points_count", 0) > 0):
                se0_has_cases = True

            wk_mapeados = 0
            wk_geo = 0
            wk_ref = 0
            wk_otros = 0

            for tipo_code, field in ((0, "geo_pts"), (1, "ref_pts"), (2, "extra_total_pts")):
                agg: dict[tuple[float, float], int] = defaultdict(int)
                for pt in data.get(field, []):
                    lat5 = round(float(pt[0]), 5)
                    lng5 = round(float(pt[1]), 5)
                    w = int(pt[2])
                    if w < 1:
                        continue
                    if not is_valid_peru_coord(lat5, lng5):
                        dropped_oob += w
                        continue
                    agg[(lng5, lat5)] += w

                for (lng5, lat5), w in agg.items():
                    ck = (depa, round(lat5, 4), round(lng5, 4))
                    if ck not in loc_cache:
                        loc_cache[ck] = locator.locate(depa, lat5, lng5)
                    loc, method = loc_cache[ck]
                    if method == "pip":
                        pip_hits += 1
                    else:
                        nearest_hits += 1

                    ub = loc["ubigeo"]
                    raw_points.append((lng5, lat5, w, ub, tipo_code, se))

                    wk_mapeados += w
                    if tipo_code == 0:
                        wk_geo += w
                    elif tipo_code == 1:
                        wk_ref += w
                    else:
                        wk_otros += w

                    d = dist_info.get(ub)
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
                        dist_info[ub] = d
                    d["casos"] += w
                    d["puntos"] += 1
                    if tipo_code == 0:
                        d["geo_casos"] += w
                    elif tipo_code == 1:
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

                    dw = dist_week_agg[ub][se]
                    dw[0] += w
                    dw[1 + tipo_code] += w

            dep_semanal[depa][str(se)] = {
                "notificados": notif,
                "georreferenciados": geo_dge,
                "mapeados": wk_mapeados,
            }
            ns = nac_semanal[se]
            ns["notificados"] += notif
            ns["georreferenciados"] += geo_dge
            ns["mapeados"] += wk_mapeados
            ns["geo_mapeados"] += wk_geo
            ns["ref_mapeados"] += wk_ref
            ns["otros_mapeados"] += wk_otros

    # Incluir HUANCAVELICA, MOQUEGUA, TACNA en departamentos_semanal desde anual si existen
    for dname in ("HUANCAVELICA", "MOQUEGUA", "TACNA"):
        if dname in dep_semanal:
            continue
        ap = args.annual_dir / f"{dname.replace(' ', '_')}.json"
        if ap.exists():
            aj = json.loads(ap.read_text(encoding="utf-8"))
            dep_semanal[dname] = {
                "anual_only": {
                    "notificados": int(aj.get("casos_notificados") or 0),
                    "georreferenciados": int(aj.get("casos_georreferenciados") or 0),
                    "mapeados": 0,
                }
            }

    # Ordenar distritos por casos desc y asignar idx 0..N-1
    sorted_dist_keys = sorted(
        dist_info.keys(),
        key=lambda u: (-dist_info[u]["casos"], dist_info[u]["departamento"], dist_info[u]["provincia"], dist_info[u]["distrito"]),
    )
    ub_to_idx = {u: i for i, u in enumerate(sorted_dist_keys)}

    distritos_list: list[dict[str, Any]] = []
    for i, u in enumerate(sorted_dist_keys):
        d = dist_info[u]
        semanal_rows = []
        for se in sorted(dist_week_agg[u].keys()):
            tot, g, r, o = dist_week_agg[u][se]
            semanal_rows.append([se, tot, g, r, o])
        pct_geo = round((d["geo_casos"] * 100.0 / d["casos"]), 1) if d["casos"] > 0 else 0.0
        distritos_list.append(
            {
                "idx": i,
                "ubigeo": d["ubigeo"],
                "departamento": d["departamento"],
                "provincia": d["provincia"],
                "distrito": d["distrito"],
                "lat": round(d["sum_lat"] / d["casos"], 5),
                "lng": round(d["sum_lng"] / d["casos"], 5),
                "bbox": [d["min_lng"], d["min_lat"], d["max_lng"], d["max_lat"]],
                "casos": d["casos"],
                "puntos": d["puntos"],
                "geo_casos": d["geo_casos"],
                "ref_casos": d["ref_casos"],
                "otros_casos": d["otros_casos"],
                "pct_geo": pct_geo,
                "semanal": semanal_rows,
            }
        )

    # Construir lista compacta ordenada por (semana, distrito_idx, tipo_code)
    points_compact: list[list[Any]] = [
        [lng5, lat5, w, ub_to_idx[ub], tipo_code, se]
        for (lng5, lat5, w, ub, tipo_code, se) in raw_points
    ]
    points_compact.sort(key=lambda x: (x[5], x[3], x[4]))

    # Semanas en metadata (dinámico: incluye SE 0 solo si tuvo casos, si no 1..max_se_seen)
    max_se = max_se_seen
    se_keys = [0] + list(range(1, max_se + 1)) if se0_has_cases else list(range(1, max_se + 1))
    semanas_list = [
        {"se": w, "inicio": week_meta_map[w]["inicio"], "fin": week_meta_map[w]["fin"]}
        for w in se_keys
    ]
    end_iso = week_meta_map[max_se]["fin"]
    end_ddmmyyyy = f"{end_iso[8:10]}-{end_iso[5:7]}-{end_iso[0:4]}"
    nacional_semanal = [
        {
            "se": se,
            **nac_semanal[se],
            "pct_geo": round(
                (nac_semanal[se]["geo_mapeados"] * 100.0 / nac_semanal[se]["mapeados"]), 1
            ) if nac_semanal[se]["mapeados"] > 0 else 0.0,
        }
        for se in se_keys
    ]

    total_casos = sum(p[2] for p in points_compact)
    total_geo = sum(p[2] for p in points_compact if p[4] == 0)
    total_ref = sum(p[2] for p in points_compact if p[4] == 1)
    total_otros = sum(p[2] for p in points_compact if p[4] == 2)
    total_notif = sum(nac_semanal[se]["notificados"] for se in se_keys)
    total_geo_dge = sum(nac_semanal[se]["georreferenciados"] for se in se_keys)

    # Validación vs extracción anual
    ann_notif = 0
    ann_raw = 0
    if args.annual_dir.exists():
        for ap in args.annual_dir.glob("*.json"):
            aj = json.loads(ap.read_text(encoding="utf-8"))
            ann_notif += int(aj.get("casos_notificados") or 0)
            ann_raw += int(aj.get("raw_total_points_count") or 0)

    metadata: dict[str, Any] = {
        "source": f"CDC Perú / DGE — Mapa de Calor Dengue (En vivo 2026, SE 01–SE {max_se:02d})",
        "source_url": "https://app7.dge.gob.pe/maps2/shiny_dengue_heatmap_web/",
        "dge_shiny_url": "https://app7.dge.gob.pe/maps2/shiny_dengue_heatmap_web/",
        "is_live_dge": True,
        "is_fallback": False,
        "anio": 2026,
        "years": [2026],
        "periodo": f"2026-01-01 al {end_iso}" if se0_has_cases else f"2026-01-04 al {end_iso}",
        "fecha_corte": end_ddmmyyyy,
        "ultima_semana": max_se,
        "latest_epidemiological_week": f"2026-SE{max_se:02d}",
        "se0_has_cases": se0_has_cases,
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "tipos": TIPOS,
        "total_puntos": len(points_compact),
        "total_casos": total_casos,
        "total_casos_georreferenciados": total_geo,
        "total_casos_referenciales": total_ref,
        "total_casos_otros": total_otros,
        "casos_notificados_dge": total_notif,
        "casos_georreferenciados_dge": total_geo_dge,
        "pct_geo_nacional": round(total_geo * 100.0 / total_casos, 1) if total_casos else 0.0,
        "total_distritos": len(distritos_list),
        "total_distritos_peru": locator.total_ubigeo_peru,
        "dropped_out_of_peru": dropped_oob,
        "annual_check": {
            "annual_notificados": ann_notif,
            "weekly_notificados": total_notif,
            "diff_notificados": total_notif - ann_notif,
            "annual_raw_pts": ann_raw,
            "weekly_raw_pts": total_casos,
            "diff_raw_pts": total_casos - ann_raw,
        },
        "ubigeo_assignment": f"point-in-polygon ({pip_hits}) + centroide más cercano ({nearest_hits})",
        "note": (
            f"Serie semanal oficial 2026 extraída en vivo desde el Shiny Server del CDC/DGE Perú "
            f"({files_read} consultas depto×SE). Total mapeado semanal: {total_casos:,} casos "
            f"en {len(points_compact):,} puntos y {len(distritos_list)} distritos."
        ),
        "semanas": semanas_list,
        "nacional_semanal": nacional_semanal,
        "departamentos_semanal": dep_semanal,
    }

    # Validaciones estrictas
    assert total_casos == sum(d["casos"] for d in distritos_list)
    assert len(points_compact) == sum(d["puntos"] for d in distritos_list)
    for p in points_compact:
        lng, lat, w, di, tc, se = p
        assert math.isfinite(lng) and math.isfinite(lat)
        assert PERU_LNG_MIN <= lng <= PERU_LNG_MAX and PERU_LAT_MIN <= lat <= PERU_LAT_MAX
        assert w >= 1 and 0 <= di < len(distritos_list) and tc in (0, 1, 2) and 0 <= se <= max_se

    weekly_payload = {
        "metadata": {k: v for k, v in metadata.items() if k not in ("departamentos_semanal",)},
        "points": points_compact,
    }
    index_payload = {
        "metadata": metadata,
        "distritos": distritos_list,
    }

    args.output_dir.mkdir(parents=True, exist_ok=True)
    wk_path = args.output_dir / "dengue_2026_weekly.json"
    idx_path = args.output_dir / "distritos_index.json"
    wk_path.write_text(json.dumps(weekly_payload, ensure_ascii=False, separators=(",", ":"), allow_nan=False), encoding="utf-8")
    idx_path.write_text(json.dumps(index_payload, ensure_ascii=False, separators=(",", ":"), allow_nan=False), encoding="utf-8")

    print(f"[OK] {wk_path} ({wk_path.stat().st_size/1024/1024:.2f} MB) -> {len(points_compact):,} puntos, {total_casos:,} casos, se0_has_cases={se0_has_cases}")
    print(f"[OK] {idx_path} ({idx_path.stat().st_size/1024:.1f} KB) -> {len(distritos_list)} distritos")
    print(f"[CHECK vs ANUAL] notif: weekly={total_notif:,} vs annual={ann_notif:,} (diff={total_notif-ann_notif:+,}) | mapeados: weekly={total_casos:,} vs annual={ann_raw:,} (diff={total_casos-ann_raw:+,})")
    print(f"[INFO] pip={pip_hits:,} ({pip_hits*100/(pip_hits+nearest_hits):.1f}%), nearest={nearest_hits:,}, OOB={dropped_oob}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
