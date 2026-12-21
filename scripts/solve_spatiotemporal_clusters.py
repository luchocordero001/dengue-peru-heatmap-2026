#!/usr/bin/env python3
"""
Adaptive Spatio-Temporal DBSCAN (ST-DBSCAN) + Cluster Movement Tracker (2026).

Design highlights:
- Pure Python 3.12 stdlib (zero numpy/scipy/sklearn dependencies).
- Epidemiological guard: clusters ONLY `georreferenciado` points (`tipo_code == 0`,
  real domiciles). Referential EESS/CP (`tipo_code == 1`) and other (`tipo_code == 2`)
  points are strictly excluded to avoid artificial hospital megaclusters.
- Empirical k-distance calibration (k=4) per macro-region and top districts using a
  fast spatial-grid k-NN query.
- Regime detector with 2-week consecutive hysteresis combining:
    (a) 2026 weekly climate signal (from `scripts/.cache/climate_2026_weekly.json`
        if available; graceful degradation to regional climatology baseline otherwise),
    (b) weekly epidemic curve growth / Rt proxy / sustained wave intensity,
    (c) anti-percolation self-diagnosis (radius > 1,200 m or > 40% district geo share
        with >= 25 cases) that automatically refines eps_s down to 100-120 m and/or
        raises min_pts to split megaclusters into brigade-actionable sub-foci.
- O(N) metric spatial-grid hashing (`cell_size = eps_s`) with local equirectangular
  projection (sub-0.05% error across Peru's latitudes) weighted by case count.
- Real benchmark comparing naive O(N^2) DBSCAN on a representative sample (explicitly
  labeled extrapolated) vs the optimized spatial-grid solver across all 49 weeks.
- Week-to-week tracker (SE t-1 -> SE t) assigning persistent `track_id`, centroid shift
  (dx_m, dy_m, speed_m_wk, bearing_deg, cardinal), SDE ellipse, radius_ratio,
  cases_delta_pct, and lifecycle state (nuevo | expandiendo | desplazando | estable |
  fusion | apagandose).

Outputs:
  - web/data/clusters_2026_weekly.json
  - web/data/solver_metrics.json
"""

from __future__ import annotations

import argparse
import json
import math
import os
import sys
import time
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

# Workspace paths
ROOT = Path(__file__).resolve().parent.parent
WEEKLY_DATA_PATH = ROOT / "web" / "data" / "dengue_2026_weekly.json"
DISTRITOS_INDEX_PATH = ROOT / "web" / "data" / "distritos_index.json"
CLIMATE_CACHE_PATH = ROOT / "scripts" / ".cache" / "climate_2026_weekly.json"
OUT_CLUSTERS_PATH = ROOT / "web" / "data" / "clusters_2026_weekly.json"
OUT_METRICS_PATH = ROOT / "web" / "data" / "solver_metrics.json"

SCHEMA_VERSION = "1.0.0"

# Regime profiles (eps_s in meters, eps_t in weeks, min_pts in weighted cases)
REGIMES: dict[str, dict[str, Any]] = {
    "BWh_normal": {
        "eps_s": 220,
        "eps_t": 3,
        "min_pts": 4,
        "label": "BWh normal (costa árida)",
    },
    "Transicion": {
        "eps_s": 200,
        "eps_t": 2,
        "min_pts": 5,
        "label": "Transición epidémica",
    },
    "Brote_FEN": {
        "eps_s": 170,
        "eps_t": 2,
        "min_pts": 7,
        "label": "Brote FEN / tropicalizado",
    },
    "Selva_endemica": {
        "eps_s": 250,
        "eps_t": 2,
        "min_pts": 5,
        "label": "Selva endémica",
    },
}

LIFECYCLE_STATES = [
    "nuevo",
    "expandiendo",
    "desplazando",
    "estable",
    "fusion",
    "apagandose",
]

REGIMES_TUPLE_FIELDS = [
    "se",
    "regime",
    "eps_s",
    "eps_t",
    "min_pts",
    "anti_percolacion",
    "geo_cases_wk",
    "growth_pct",
    "t_mean_c",
    "precip_14d_mm",
]

# Macro-region classification of Peruvian departments with dengue surveillance
COSTA_BWH_DEPS = {
    "TUMBES",
    "PIURA",
    "LAMBAYEQUE",
    "LA LIBERTAD",
    "ANCASH",
    "LIMA",
    "CALLAO",
    "ICA",
    "AREQUIPA",
    "MOQUEGUA",
    "TACNA",
}

SELVA_DEPS = {
    "LORETO",
    "UCAYALI",
    "MADRE DE DIOS",
    "SAN MARTIN",
    "AMAZONAS",
    "HUANUCO",
    "JUNIN",
    "PASCO",
    "CUSCO",
    "PUNO",
    "AYACUCHO",
}

SIERRA_DEPS = {
    "CAJAMARCA",
    "APURIMAC",
    "HUANCAVELICA",
}

CARDINALS = ["N", "NE", "E", "SE", "S", "SO", "O", "NO"]


def macro_region(dep: str) -> str:
    dep_u = (dep or "").strip().upper()
    if dep_u in COSTA_BWH_DEPS:
        return "Costa_BWh"
    if dep_u in SELVA_DEPS:
        return "Selva"
    return "Sierra"


def meters_per_deg(lat_deg: float) -> tuple[float, float]:
    """Local equirectangular scale factors (m/deg_lng, m/deg_lat) at latitude."""
    phi = math.radians(lat_deg)
    m_lat = (
        111132.92
        - 559.82 * math.cos(2.0 * phi)
        + 1.175 * math.cos(4.0 * phi)
    )
    m_lng = (
        111412.84 * math.cos(phi)
        - 93.5 * math.cos(3.0 * phi)
    )
    return m_lng, m_lat


def haversine_m(lng1: float, lat1: float, lng2: float, lat2: float) -> float:
    """Great-circle distance in meters (used for cross-check / tracking accuracy)."""
    r = 6371000.0
    p1 = math.radians(lat1)
    p2 = math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp * 0.5) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl * 0.5) ** 2
    return 2.0 * r * math.asin(min(1.0, math.sqrt(a)))


def bearing_and_cardinal(dx_m: float, dy_m: float) -> tuple[float | None, str | None]:
    """Compass bearing (0=N, 90=E, 180=S, 270=O) and 8-wind Spanish cardinal."""
    if abs(dx_m) < 0.5 and abs(dy_m) < 0.5:
        return None, None
    angle = math.degrees(math.atan2(dx_m, dy_m)) % 360.0
    idx = int((angle + 22.5) // 45.0) % 8
    return round(angle, 1), CARDINALS[idx]


def percentile(vals: list[float], q: float) -> float:
    if not vals:
        return 0.0
    s = sorted(vals)
    pos = (len(s) - 1) * q
    lo = int(math.floor(pos))
    hi = min(len(s) - 1, lo + 1)
    frac = pos - lo
    return s[lo] * (1.0 - frac) + s[hi] * frac


def weighted_percentile(pairs: list[tuple[float, int]], q: float) -> float:
    """Weighted percentile of (value, weight) list."""
    if not pairs:
        return 0.0
    pairs_sorted = sorted(pairs, key=lambda x: x[0])
    total = sum(w for _, w in pairs_sorted)
    if total <= 0:
        return 0.0
    target = total * q
    acc = 0.0
    for val, w in pairs_sorted:
        acc += w
        if acc >= target:
            return val
    return pairs_sorted[-1][0]


# ---------------------------------------------------------------------------
# Flexible climate cache loader (integrates @data-engineer Open-Meteo output)
# ---------------------------------------------------------------------------
def load_climate_signals(path: Path) -> tuple[dict[tuple[str, int], dict[str, float | None]], dict[str, Any]]:
    """
    Loads `scripts/.cache/climate_2026_weekly.json` if present.
    Returns:
      - lookup[(DEP_UPPER, se)] = {"t_mean": ..., "t_min": ..., "precip_wk": ..., "precip_14d": ...}
      - meta summary dict
    Gracefully degrades if file is absent or malformed.
    """
    if not path.exists():
        return {}, {
            "available": False,
            "source": "climatology-fallback",
            "path": str(path.name),
            "departments_covered": 0,
            "fallback_note": (
                "Sin archivo climático semanal en caché; régimen calibrado con "
                "perfil macro-regional base (Costa BWh / Selva / Sierra) + señales endógenas."
            ),
        }

    try:
        with path.open("r", encoding="utf-8") as fh:
            raw = json.load(fh)
    except Exception as exc:
        return {}, {
            "available": False,
            "source": "climatology-fallback",
            "path": str(path.name),
            "departments_covered": 0,
            "fallback_note": f"Error leyendo caché climático ({exc}); usando fallback regional.",
        }

    def _num(d: dict[str, Any], *keys: str) -> float | None:
        for k in keys:
            if k in d and d[k] is not None:
                try:
                    v = float(d[k])
                    if math.isfinite(v):
                        return v
                except (TypeError, ValueError):
                    pass
        return None

    lookup: dict[tuple[str, int], dict[str, float | None]] = {}
    deps_raw = raw.get("departamentos") or raw.get("departments") or raw.get("data") or {}

    if isinstance(deps_raw, dict):
        for dep_name, entry in deps_raw.items():
            dep_u = dep_name.strip().upper().replace("_", " ")
            weeks_obj: Any = None
            if isinstance(entry, dict):
                weeks_obj = (
                    entry.get("semanal")
                    or entry.get("semanas")
                    or entry.get("weeks")
                    or entry.get("weekly")
                    or entry
                )
            elif isinstance(entry, list):
                weeks_obj = entry

            rows_by_se: list[tuple[int, dict[str, Any]]] = []
            if isinstance(weeks_obj, dict):
                for wk_k, wk_v in weeks_obj.items():
                    if not isinstance(wk_v, dict):
                        continue
                    try:
                        se_i = int(str(wk_k).upper().replace("SE", "").strip())
                    except ValueError:
                        se_v = wk_v.get("se") or wk_v.get("semana")
                        if se_v is None:
                            continue
                        se_i = int(se_v)
                    rows_by_se.append((se_i, wk_v))
            elif isinstance(weeks_obj, list):
                for wk_v in weeks_obj:
                    if not isinstance(wk_v, dict):
                        continue
                    se_v = wk_v.get("se") or wk_v.get("semana") or wk_v.get("week")
                    if se_v is None:
                        continue
                    rows_by_se.append((int(se_v), wk_v))

            rows_by_se.sort(key=lambda t: t[0])
            prev_precip = 0.0
            for se_i, wk_v in rows_by_se:
                t_mean = _num(wk_v, "t_mean", "t_media", "tmean_c", "temp_mean_c", "t_mean_c")
                t_min = _num(wk_v, "t_min", "t_minima", "tmin_c", "temp_min_c", "t_min_c")
                p_wk = _num(wk_v, "precip_mm", "precip_wk_mm", "rain_mm", "precipitacion_mm", "lluvia_mm")
                p_14d = _num(wk_v, "precip_14d_mm", "precip_14d", "lluvia_14d_mm", "rain_14d_mm")
                if p_14d is None and p_wk is not None:
                    p_14d = round(prev_precip + p_wk, 1)
                if p_wk is not None:
                    prev_precip = p_wk
                lookup[(dep_u, se_i)] = {
                    "t_mean": round(t_mean, 1) if t_mean is not None else None,
                    "t_min": round(t_min, 1) if t_min is not None else None,
                    "precip_wk": round(p_wk, 1) if p_wk is not None else None,
                    "precip_14d": round(p_14d, 1) if p_14d is not None else None,
                    "is_proxy": bool(wk_v.get("is_proxy", False)),
                }

    deps_covered = len({dep for dep, _ in lookup})
    meta_in = raw.get("metadata") if isinstance(raw.get("metadata"), dict) else {}
    src = str(meta_in.get("source") or raw.get("source") or "open-meteo-2026")
    note = str(meta_in.get("note") or raw.get("note") or "")
    has_real = bool(lookup)
    return lookup, {
        "available": has_real,
        "source": src if has_real else "climatology-fallback",
        "path": str(path.name),
        "departments_covered": deps_covered,
        "coverage": meta_in.get("coverage") or meta_in.get("periodo"),
        "has_proxy_weeks": bool(meta_in.get("has_proxy_weeks") or any(v.get("is_proxy") for v in lookup.values())),
        "fallback_note": note or None,
    }


# ---------------------------------------------------------------------------
# Fast spatial-grid k-distance calibration (k=4)
# ---------------------------------------------------------------------------
def compute_k_distance_for_points(
    pts_xy: list[tuple[float, float]], k: int = 4, max_sample: int = 600, init_cell: float = 120.0
) -> list[float]:
    """Compute k-th nearest neighbor distance (m) for unique residential points."""
    n = len(pts_xy)
    if n <= k:
        return []

    # Uniform stride sampling if very large district
    if n > max_sample:
        step = n / max_sample
        sample = [pts_xy[int(i * step)] for i in range(max_sample)]
    else:
        sample = pts_xy

    # Build grid over ALL unique points in district for true neighbor distances
    cell = init_cell
    inv = 1.0 / cell
    grid: dict[tuple[int, int], list[int]] = defaultdict(list)
    for idx, (x, y) in enumerate(pts_xy):
        grid[(int(math.floor(x * inv)), int(math.floor(y * inv)))].append(idx)

    k_dists: list[float] = []
    for sx, sy in sample:
        cx = int(math.floor(sx * inv))
        cy = int(math.floor(sy * inv))
        found_sq: list[float] = []
        # Expand ring radius until we have enough neighbors guaranteed closer than next ring
        for ring in (1, 2, 4, 8):
            found_sq.clear()
            for dx in range(-ring, ring + 1):
                for dy in range(-ring, ring + 1):
                    bucket = grid.get((cx + dx, cy + dy))
                    if not bucket:
                        continue
                    for j in bucket:
                        px, py = pts_xy[j]
                        d2 = (px - sx) * (px - sx) + (py - sy) * (py - sy)
                        if d2 > 1e-6:  # exclude self / exact duplicate
                            found_sq.append(d2)
            if len(found_sq) >= k:
                found_sq.sort()
                # Check if k-th distance is safely within ring boundary
                k_d = math.sqrt(found_sq[k - 1])
                if k_d <= ring * cell or ring == 8:
                    k_dists.append(k_d)
                    break
    return k_dists


def run_k_distance_calibration(
    district_unique_xy: dict[int, list[tuple[float, float]]],
    distritos: list[dict[str, Any]],
    k: int = 4,
) -> dict[str, Any]:
    """Empirical k-distance calibration across macro-regions and top districts."""
    region_dists: dict[str, list[float]] = defaultdict(list)
    region_count: Counter[str] = Counter()
    top_rows: list[dict[str, Any]] = []

    # Sort districts by unique geo points descending; calibrate all with >= 25 unique pts
    ordered = sorted(
        ((didx, pts) for didx, pts in district_unique_xy.items() if len(pts) >= 25),
        key=lambda t: len(t[1]),
        reverse=True,
    )

    for rank, (didx, pts) in enumerate(ordered[:120]):
        d = distritos[didx]
        reg = macro_region(d["departamento"])
        kd = compute_k_distance_for_points(pts, k=k, max_sample=250, init_cell=120.0)
        if not kd:
            continue
        p50 = percentile(kd, 0.50)
        p75 = percentile(kd, 0.75)
        p90 = percentile(kd, 0.90)
        region_dists[reg].extend(kd)
        region_count[reg] += 1
        if rank < 15:
            top_rows.append(
                {
                    "ubigeo": d["ubigeo"],
                    "distrito": d["distrito"],
                    "departamento": d["departamento"],
                    "region": reg,
                    "n_unique_geo_pts": len(pts),
                    "kdist_p50_m": round(p50, 1),
                    "kdist_p75_m": round(p75, 1),
                    "kdist_p90_m": round(p90, 1),
                    "kdist_elbow_m": round(min(300.0, max(100.0, p75 * 1.15)), 0),
                }
            )

    by_region: dict[str, Any] = {}
    for reg in ("Costa_BWh", "Selva", "Sierra"):
        vals = region_dists.get(reg, [])
        if vals:
            p50 = percentile(vals, 0.50)
            p75 = percentile(vals, 0.75)
            p90 = percentile(vals, 0.90)
            rec = int(round(min(260.0, max(150.0, p75 * 1.15)) / 5.0) * 5)
            by_region[reg] = {
                "districts_sampled": region_count[reg],
                "samples_n": len(vals),
                "p50_m": round(p50, 1),
                "p75_m": round(p75, 1),
                "p90_m": round(p90, 1),
                "recommended_eps_m": rec,
            }
        else:
            by_region[reg] = {
                "districts_sampled": 0,
                "samples_n": 0,
                "p50_m": 0,
                "p75_m": 0,
                "p90_m": 0,
                "recommended_eps_m": 220 if reg != "Selva" else 250,
            }

    return {
        "k": k,
        "note": (
            "Calibración empírica k-distance (vecino k=4 entre domicilios únicos "
            "tipo_code==0) sobre distritos activos con >=25 puntos georreferenciados."
        ),
        "by_macro_region": by_region,
        "top_districts": top_rows,
    }


# ---------------------------------------------------------------------------
# Regime detector with 2-week consecutive hysteresis
# ---------------------------------------------------------------------------
def detect_regimes(
    distritos: list[dict[str, Any]],
    district_week_geo_cases: dict[int, dict[int, int]],
    climate: dict[tuple[str, int], dict[str, float | None]],
    max_se: int = 49,
) -> tuple[dict[int, dict[int, dict[str, Any]]], int, Counter[str]]:
    """
    Computes adaptive regime per (district_idx, se) with 2-week hysteresis.
    Returns:
      - schedule[didx][se] = {regime, eps_s, eps_t, min_pts, growth_pct, t_mean, precip_14d}
      - total_transitions count
      - regime_counts Counter (active district-weeks)
    """
    schedule: dict[int, dict[int, dict[str, Any]]] = {}
    total_transitions = 0
    regime_counts: Counter[str] = Counter()

    for didx, wk_map in district_week_geo_cases.items():
        if not wk_map:
            continue
        d = distritos[didx]
        dep_u = d["departamento"].strip().upper()
        reg_type = macro_region(dep_u)
        default_regime = "Selva_endemica" if reg_type == "Selva" else "BWh_normal"

        current_regime = default_regime
        pending_regime: str | None = None
        pending_streak = 0
        history_cases: list[int] = [0] * (max_se + 1)
        d_sched: dict[int, dict[str, Any]] = {}

        for se in range(1, max_se + 1):
            curr = wk_map.get(se, 0)
            history_cases[se] = curr
            prev = history_cases[se - 1]
            prev2 = history_cases[se - 2] if se >= 2 else 0
            mean_prev2 = (prev + prev2) * 0.5
            peak_prev4 = max(history_cases[max(1, se - 4) : se], default=0)

            growth_pct: float | None = None
            if prev > 0:
                growth_pct = ((curr - prev) / prev) * 100.0
            elif curr >= 5:
                growth_pct = 100.0

            rt_proxy = (curr / mean_prev2) if mean_prev2 >= 1.5 else (1.5 if curr >= 6 else 1.0)

            clim = climate.get((dep_u, se))
            t_mean = clim["t_mean"] if clim else None
            t_min = clim["t_min"] if clim else None
            precip_14d = clim["precip_14d"] if clim else None

            climate_warm = False
            climate_fen = False
            if clim is not None:
                if (t_mean is not None and t_mean >= 23.0) or (t_min is not None and t_min >= 18.0):
                    climate_warm = True
                if (
                    (t_mean is not None and t_mean >= 25.0)
                    or (t_min is not None and t_min >= 19.5)
                    or (precip_14d is not None and precip_14d >= 15.0)
                ):
                    climate_fen = True

            # Candidate regime selection
            if reg_type == "Selva":
                # Selva stays in Selva_endemica unless an explosive surge hits Brote_FEN density
                if curr >= 45 and ((growth_pct is not None and growth_pct > 40.0) or curr >= 90):
                    candidate = "Brote_FEN"
                else:
                    candidate = "Selva_endemica"
            else:
                epi_growth = (growth_pct is not None and growth_pct > 35.0 and curr >= 5) or (
                    rt_proxy >= 1.35 and curr >= 6
                )
                epi_surge = curr >= 20 and (
                    epi_growth
                    or (peak_prev4 > 0 and curr >= 0.85 * peak_prev4 and curr >= 28)
                )
                if (epi_surge and (climate_fen or curr >= 30 or not climate)) or (
                    climate_fen and curr >= 15 and (growth_pct or 0.0) >= 10.0
                ):
                    candidate = "Brote_FEN"
                elif epi_growth or (climate_warm and curr >= 6) or (curr >= 12):
                    candidate = "Transicion"
                else:
                    candidate = "BWh_normal"

            # 2-week consecutive hysteresis
            if candidate != current_regime:
                if candidate == pending_regime:
                    pending_streak += 1
                else:
                    pending_regime = candidate
                    pending_streak = 1
                if pending_streak >= 2:
                    current_regime = candidate
                    pending_regime = None
                    pending_streak = 0
                    total_transitions += 1
            else:
                pending_regime = None
                pending_streak = 0

            cfg = REGIMES[current_regime]
            d_sched[se] = {
                "regime": current_regime,
                "eps_s": cfg["eps_s"],
                "eps_t": cfg["eps_t"],
                "min_pts": cfg["min_pts"],
                "growth_pct": round(growth_pct, 1) if growth_pct is not None else 0.0,
                "t_mean_c": t_mean,
                "precip_14d_mm": precip_14d,
            }
            if curr > 0:
                regime_counts[current_regime] += 1

        schedule[didx] = d_sched

    return schedule, total_transitions, regime_counts


# ---------------------------------------------------------------------------
# O(N) Spatial-Grid Weighted DBSCAN + naive O(N^2) baseline for benchmark
# ---------------------------------------------------------------------------
# Point tuple: (x_m, y_m, lng, lat, weight, se)
MetricPoint = tuple[float, float, float, float, int, int]


def dbscan_spatial_grid(
    pts: list[MetricPoint], eps_s: float, min_pts: int
) -> list[list[int]]:
    """
    Fast O(N) expected weighted DBSCAN using a 2D metric spatial hash grid.
    Returns list of clusters (each a list of indices into `pts`).
    """
    n = len(pts)
    if n == 0:
        return []
    eps_sq = eps_s * eps_s
    inv_cell = 1.0 / eps_s

    grid: dict[tuple[int, int], list[int]] = {}
    cells: list[tuple[int, int]] = []
    for i, p in enumerate(pts):
        key = (int(math.floor(p[0] * inv_cell)), int(math.floor(p[1] * inv_cell)))
        cells.append(key)
        bucket = grid.get(key)
        if bucket is None:
            grid[key] = [i]
        else:
            bucket.append(i)

    def region_query(idx: int) -> tuple[list[int], int]:
        px, py = pts[idx][0], pts[idx][1]
        cx, cy = cells[idx]
        nbrs: list[int] = []
        wsum = 0
        for dx in (-1, 0, 1):
            nx = cx + dx
            for dy in (-1, 0, 1):
                bucket = grid.get((nx, cy + dy))
                if bucket is None:
                    continue
                for j in bucket:
                    qj = pts[j]
                    ddx = qj[0] - px
                    ddy = qj[1] - py
                    if ddx * ddx + ddy * ddy <= eps_sq:
                        nbrs.append(j)
                        wsum += qj[4]
        return nbrs, wsum

    # 0 = unvisited, -1 = noise, >0 = cluster id
    labels = [0] * n
    clusters: list[list[int]] = []
    cid = 0

    for i in range(n):
        if labels[i] != 0:
            continue
        nbrs, wsum = region_query(i)
        if wsum < min_pts:
            labels[i] = -1
            continue
        cid += 1
        labels[i] = cid
        members = [i]
        seed_set = list(nbrs)
        in_seed = set(seed_set)
        pos = 0
        while pos < len(seed_set):
            j = seed_set[pos]
            pos += 1
            if labels[j] == -1:
                labels[j] = cid
                members.append(j)
            elif labels[j] == 0:
                labels[j] = cid
                members.append(j)
                j_nbrs, j_wsum = region_query(j)
                if j_wsum >= min_pts:
                    for nb in j_nbrs:
                        if labels[nb] <= 0 and nb not in in_seed:
                            seed_set.append(nb)
                            in_seed.add(nb)
        clusters.append(members)

    return clusters


def dbscan_naive_o_n2(
    pts: list[MetricPoint], eps_s: float, min_pts: int
) -> list[list[int]]:
    """Naive O(N^2) pairwise weighted DBSCAN (used ONLY for baseline benchmark)."""
    n = len(pts)
    if n == 0:
        return []
    eps_sq = eps_s * eps_s

    def region_query(idx: int) -> tuple[list[int], int]:
        px, py = pts[idx][0], pts[idx][1]
        nbrs: list[int] = []
        wsum = 0
        for j in range(n):
            qj = pts[j]
            ddx = qj[0] - px
            ddy = qj[1] - py
            if ddx * ddx + ddy * ddy <= eps_sq:
                nbrs.append(j)
                wsum += qj[4]
        return nbrs, wsum

    labels = [0] * n
    clusters: list[list[int]] = []
    cid = 0
    for i in range(n):
        if labels[i] != 0:
            continue
        nbrs, wsum = region_query(i)
        if wsum < min_pts:
            labels[i] = -1
            continue
        cid += 1
        labels[i] = cid
        members = [i]
        seed = list(nbrs)
        in_seed = set(seed)
        pos = 0
        while pos < len(seed):
            j = seed[pos]
            pos += 1
            if labels[j] == -1:
                labels[j] = cid
                members.append(j)
            elif labels[j] == 0:
                labels[j] = cid
                members.append(j)
                j_nbrs, j_wsum = region_query(j)
                if j_wsum >= min_pts:
                    for nb in j_nbrs:
                        if labels[nb] <= 0 and nb not in in_seed:
                            seed.append(nb)
                            in_seed.add(nb)
        clusters.append(members)
    return clusters


# ---------------------------------------------------------------------------
# Cluster geometry (weighted centroid, P85 radius, Standard Deviational Ellipse)
# ---------------------------------------------------------------------------
def compute_cluster_geometry(
    pts: list[MetricPoint],
    lat0: float,
    lng0: float,
    m_lng: float,
    m_lat: float,
) -> dict[str, Any]:
    """Computes weighted centroid, P85 effective radius (m), and SDE ellipse."""
    total_w = 0
    sx = 0.0
    sy = 0.0
    for p in pts:
        w = p[4]
        total_w += w
        sx += p[0] * w
        sy += p[1] * w

    cx = sx / total_w
    cy = sy / total_w

    # Weighted covariance and distances for P85
    dists_w: list[tuple[float, int]] = []
    vxx = 0.0
    vyy = 0.0
    vxy = 0.0
    for p in pts:
        dx = p[0] - cx
        dy = p[1] - cy
        w = p[4]
        dists_w.append((math.hypot(dx, dy), w))
        vxx += w * dx * dx
        vyy += w * dy * dy
        vxy += w * dx * dy

    vxx /= total_w
    vyy /= total_w
    vxy /= total_w

    p85 = weighted_percentile(dists_w, 0.85)
    radius_m = max(25.0, p85)

    # 2x2 symmetric eigen decomposition for SDE (1.5-sigma ~ 86% coverage along axis)
    trace = vxx + vyy
    diff = vxx - vyy
    disc = math.sqrt(max(0.0, diff * diff + 4.0 * vxy * vxy))
    lam1 = max(0.0, 0.5 * (trace + disc))
    lam2 = max(0.0, 0.5 * (trace - disc))

    major_m = max(radius_m, 1.5 * math.sqrt(lam1))
    minor_m = max(20.0, 1.5 * math.sqrt(lam2))

    if abs(vxy) < 1e-6 and abs(diff) < 1e-6:
        angle_deg = 0.0
    else:
        # Eigenvector (vx, vy) for lam1 in (East, North) coordinates
        if abs(vxy) >= 1e-6:
            vx = lam1 - vyy
            vy = vxy
        elif vxx >= vyy:
            vx, vy = 1.0, 0.0
        else:
            vx, vy = 0.0, 1.0
        # Compass orientation [0, 180) clockwise from North
        angle_deg = math.degrees(math.atan2(vx, vy)) % 180.0

    # Unique houses (5-decimal coordinates) inside current week points
    houses = len({(p[2], p[3]) for p in pts})
    c_lng = round(lng0 + cx / m_lng, 5)
    c_lat = round(lat0 + cy / m_lat, 5)

    return {
        "centroid": [c_lng, c_lat],
        "cx": cx,
        "cy": cy,
        "radius_m": int(round(radius_m)),
        "sde": {
            "major_m": int(round(major_m)),
            "minor_m": int(round(minor_m)),
            "angle_deg": round(angle_deg, 1),
        },
        "cases": total_w,
        "houses": houses,
    }


# ---------------------------------------------------------------------------
# Anti-percolation self-diagnosis & refinement
# ---------------------------------------------------------------------------
def apply_anti_percolation(
    cluster_pts: list[MetricPoint],
    curr_se: int,
    orig_geom: dict[str, Any],
    orig_eps_s: int,
    orig_min_pts: int,
    district_geo_cases_wk: int,
    lat0: float,
    lng0: float,
    m_lng: float,
    m_lat: float,
) -> tuple[list[tuple[dict[str, Any], int, int, bool]], dict[str, Any] | None]:
    """
    If a cluster exceeds radius > 1,200 m OR absorbs > 40% of the district's weekly
    geo cases (with >= 25 cases), automatically refine eps_s down to 100-120 m and/or
    increase min_pts to split it into brigade-actionable sub-foci.
    """
    cases = orig_geom["cases"]
    radius_m = orig_geom["radius_m"]
    share = (cases / district_geo_cases_wk) if district_geo_cases_wk > 0 else 0.0

    if cases < 25 or (radius_m <= 1200 and share <= 0.40):
        return [(orig_geom, orig_eps_s, orig_min_pts, False)], None

    # Candidate tightening ladder bounded strictly below orig_eps_s
    ladder: list[tuple[int, int]] = []
    for e in (150, 130, 120, 105):
        if e < orig_eps_s:
            ladder.append((e, orig_min_pts + (1 if e <= 130 else 0)))
    # Also try a higher min_pts at 100 m if very dense megacluster
    if orig_eps_s > 100:
        ladder.append((100, orig_min_pts + 2))

    best_sub: list[tuple[dict[str, Any], int, int, bool]] | None = None
    best_meta: dict[str, Any] | None = None
    min_curr_cases_keep = max(4, orig_min_pts // 2)

    for ref_eps, ref_min in ladder:
        sub_clusters = dbscan_spatial_grid(cluster_pts, float(ref_eps), ref_min)
        valid_geoms: list[dict[str, Any]] = []
        kept_cases = 0
        for idxs in sub_clusters:
            curr_pts = [cluster_pts[i] for i in idxs if cluster_pts[i][5] == curr_se]
            w_curr = sum(p[4] for p in curr_pts)
            if w_curr < min_curr_cases_keep:
                continue
            g = compute_cluster_geometry(curr_pts, lat0, lng0, m_lng, m_lat)
            valid_geoms.append(g)
            kept_cases += w_curr

        if not valid_geoms:
            continue

        # Accept refinement if it splits into >=2 actionable sub-foci (retaining >=45% cases)
        # or cuts radius below 1,200 m.
        max_sub_r = max(g["radius_m"] for g in valid_geoms)
        retention = kept_cases / max(1, cases)
        is_split = len(valid_geoms) >= 2 and retention >= 0.45
        is_shrunk = max_sub_r <= 1200 and radius_m > 1200 and retention >= 0.55

        if is_split or is_shrunk:
            best_sub = [(g, ref_eps, ref_min, True) for g in valid_geoms]
            best_meta = {
                "orig_eps_s": orig_eps_s,
                "refined_eps_s": ref_eps,
                "orig_min_pts": orig_min_pts,
                "refined_min_pts": ref_min,
                "orig_radius_m": radius_m,
                "orig_share_pct": round(share * 100.0, 1),
                "orig_cases": cases,
                "subclusters_after": len(valid_geoms),
                "retention_pct": round(retention * 100.0, 1),
                "max_sub_radius_m": max_sub_r,
            }
            # Stop early if we cleanly broke both percolation conditions
            if max_sub_r <= 1200 and (
                max(g["cases"] for g in valid_geoms) / max(1, district_geo_cases_wk) <= 0.40
            ):
                break

    if best_sub is not None:
        return best_sub, best_meta

    # Could not split further without erasing transmission: keep original, flagged
    return [(orig_geom, orig_eps_s, orig_min_pts, True)], {
        "orig_eps_s": orig_eps_s,
        "refined_eps_s": orig_eps_s,
        "orig_min_pts": orig_min_pts,
        "refined_min_pts": orig_min_pts,
        "orig_radius_m": radius_m,
        "orig_share_pct": round(share * 100.0, 1),
        "orig_cases": cases,
        "subclusters_after": 1,
        "retention_pct": 100.0,
        "max_sub_radius_m": radius_m,
    }


# ---------------------------------------------------------------------------
# Week-to-week cluster movement tracker (SE t-1 -> SE t)
# ---------------------------------------------------------------------------
def track_clusters_across_weeks(
    weeks_clusters: dict[int, list[dict[str, Any]]],
    max_se: int = 49,
) -> tuple[dict[str, dict[str, Any]], Counter[str]]:
    """
    Links clusters from SE t-1 -> SE t within each district using centroid distance
    and radius overlap. Mutates cluster dicts in place with tracking attributes and
    returns (tracks_summary_dict, lifecycle_counts).
    """
    next_track_num = 1
    lifecycle_counts: Counter[str] = Counter()
    track_histories: dict[str, list[dict[str, Any]]] = defaultdict(list)

    # Index previous week clusters by didx
    prev_by_dist: dict[int, list[dict[str, Any]]] = defaultdict(list)

    for se in range(1, max_se + 1):
        curr_list = weeks_clusters.get(se, [])
        curr_by_dist: dict[int, list[dict[str, Any]]] = defaultdict(list)
        for c in curr_list:
            curr_by_dist[c["didx"]].append(c)

        for didx, c_clusters in curr_by_dist.items():
            p_clusters = prev_by_dist.get(didx, [])
            if not p_clusters:
                for c in c_clusters:
                    tid = f"T{next_track_num:04d}"
                    next_track_num += 1
                    c["track_id"] = tid
                    c["prev_centroid"] = None
                    c["dx_m"] = 0
                    c["dy_m"] = 0
                    c["speed_m_wk"] = 0
                    c["bearing_deg"] = None
                    c["cardinal"] = None
                    c["radius_ratio"] = 1.0
                    c["cases_delta_pct"] = None
                    c["age_wk"] = 1
                    c["merged_from"] = []
                    c["state"] = "nuevo"
                    lifecycle_counts["nuevo"] += 1
                    track_histories[tid].append(c)
                continue

            # Map each previous cluster to its best matching current cluster
            preds_for_curr: dict[int, list[tuple[int, float]]] = defaultdict(list)
            lat0 = c_clusters[0]["centroid"][1]
            m_lng, m_lat = meters_per_deg(lat0)

            for pi, p in enumerate(p_clusters):
                plng, plat = p["centroid"]
                best_ci = -1
                best_score = -1e9
                best_d = 0.0
                for ci, c in enumerate(c_clusters):
                    clng, clat = c["centroid"]
                    dx = (clng - plng) * m_lng
                    dy = (clat - plat) * m_lat
                    d_m = math.hypot(dx, dy)
                    d_max = min(1800.0, max(650.0, 1.4 * (p["radius_m"] + c["radius_m"])))
                    if d_m > d_max:
                        continue
                    overlap = (p["radius_m"] + c["radius_m"] - d_m) / max(
                        p["radius_m"], c["radius_m"], 1.0
                    )
                    # Higher score = better match
                    score = overlap * 1.2 - (d_m / d_max)
                    if score > best_score:
                        best_score = score
                        best_ci = ci
                        best_d = d_m
                if best_ci >= 0:
                    preds_for_curr[best_ci].append((pi, best_d))

            # Assign tracks & states (if multiple current clusters could share a predecessor
            # we already mapped each predecessor to strictly one current cluster above ->
            # fusion is detected directly when len(preds) >= 2).
            for ci, c in enumerate(c_clusters):
                preds = preds_for_curr.get(ci, [])
                if not preds:
                    tid = f"T{next_track_num:04d}"
                    next_track_num += 1
                    c["track_id"] = tid
                    c["prev_centroid"] = None
                    c["dx_m"] = 0
                    c["dy_m"] = 0
                    c["speed_m_wk"] = 0
                    c["bearing_deg"] = None
                    c["cardinal"] = None
                    c["radius_ratio"] = 1.0
                    c["cases_delta_pct"] = None
                    c["age_wk"] = 1
                    c["merged_from"] = []
                    c["state"] = "nuevo"
                elif len(preds) >= 2:
                    # Fusion: inherit largest predecessor track_id
                    preds_sorted = sorted(
                        preds, key=lambda t: p_clusters[t[0]]["cases"], reverse=True
                    )
                    dom = p_clusters[preds_sorted[0][0]]
                    tid = dom["track_id"]
                    merged_ids = [p_clusters[pi]["track_id"] for pi, _ in preds_sorted[1:]]
                    dx = (c["centroid"][0] - dom["centroid"][0]) * m_lng
                    dy = (c["centroid"][1] - dom["centroid"][1]) * m_lat
                    speed = math.hypot(dx, dy)
                    brg, card = bearing_and_cardinal(dx, dy)
                    prev_cases_sum = sum(p_clusters[pi]["cases"] for pi, _ in preds_sorted)
                    delta_pct = (
                        ((c["cases"] - prev_cases_sum) / prev_cases_sum) * 100.0
                        if prev_cases_sum > 0
                        else 0.0
                    )
                    c["track_id"] = tid
                    c["prev_centroid"] = dom["centroid"]
                    c["dx_m"] = int(round(dx))
                    c["dy_m"] = int(round(dy))
                    c["speed_m_wk"] = int(round(speed))
                    c["bearing_deg"] = brg
                    c["cardinal"] = card
                    c["radius_ratio"] = round(c["radius_m"] / max(1, dom["radius_m"]), 2)
                    c["cases_delta_pct"] = round(delta_pct, 1)
                    c["age_wk"] = dom["age_wk"] + 1
                    c["merged_from"] = merged_ids
                    c["state"] = "fusion"
                else:
                    p = p_clusters[preds[0][0]]
                    tid = p["track_id"]
                    dx = (c["centroid"][0] - p["centroid"][0]) * m_lng
                    dy = (c["centroid"][1] - p["centroid"][1]) * m_lat
                    speed = math.hypot(dx, dy)
                    brg, card = bearing_and_cardinal(dx, dy)
                    r_ratio = c["radius_m"] / max(1, p["radius_m"])
                    delta_pct = (
                        ((c["cases"] - p["cases"]) / p["cases"]) * 100.0
                        if p["cases"] > 0
                        else 0.0
                    )
                    if delta_pct <= -25.0 or (r_ratio < 0.78 and delta_pct < 0.0):
                        state = "apagandose"
                    elif delta_pct >= 25.0 or r_ratio >= 1.25:
                        state = "expandiendo"
                    elif speed >= 150.0:
                        state = "desplazando"
                    else:
                        state = "estable"
                    c["track_id"] = tid
                    c["prev_centroid"] = p["centroid"]
                    c["dx_m"] = int(round(dx))
                    c["dy_m"] = int(round(dy))
                    c["speed_m_wk"] = int(round(speed))
                    c["bearing_deg"] = brg
                    c["cardinal"] = card
                    c["radius_ratio"] = round(r_ratio, 2)
                    c["cases_delta_pct"] = round(delta_pct, 1)
                    c["age_wk"] = p["age_wk"] + 1
                    c["merged_from"] = []
                    c["state"] = state

                lifecycle_counts[c["state"]] += 1
                track_histories[c["track_id"]].append(c)

        prev_by_dist = curr_by_dist

    # Build compact tracks summary
    tracks: dict[str, dict[str, Any]] = {}
    for tid, hist in track_histories.items():
        first = hist[0]
        last = hist[-1]
        peak = max(hist, key=lambda x: x["cases"])
        m_lng, m_lat = meters_per_deg(first["centroid"][1])
        net_dx = (last["centroid"][0] - first["centroid"][0]) * m_lng
        net_dy = (last["centroid"][1] - first["centroid"][1]) * m_lat
        net_disp = math.hypot(net_dx, net_dy)
        brg, card = bearing_and_cardinal(net_dx, net_dy)
        cum_disp = sum(h["speed_m_wk"] for h in hist[1:])
        steps = max(1, len(hist) - 1)
        avg_speed = (cum_disp / steps) if len(hist) > 1 else 0.0
        dom_regime = Counter(h["regime"] for h in hist).most_common(1)[0][0]
        anti_cnt = sum(1 for h in hist if h["params"]["anti_percolacion"])

        tracks[tid] = {
            "ubigeo": first["ubigeo"],
            "distrito": first["distrito"],
            "departamento": first["departamento"],
            "se_start": first["se"],
            "se_end": last["se"],
            "weeks_active": len(hist),
            "peak_se": peak["se"],
            "peak_cases": peak["cases"],
            "total_cases": sum(h["cases"] for h in hist),
            "origin": first["centroid"],
            "latest": last["centroid"],
            "net_disp_m": int(round(net_disp)),
            "cum_disp_m": int(round(cum_disp)),
            "avg_speed_m_wk": int(round(avg_speed)),
            "bearing_deg": brg,
            "cardinal": card,
            "dominant_regime": dom_regime,
            "anti_percolacion_count": anti_cnt,
            "latest_state": last["state"],
        }

    return tracks, lifecycle_counts


# ---------------------------------------------------------------------------
# Main pipeline
# ---------------------------------------------------------------------------
def solve(skip_baseline: bool = False) -> tuple[dict[str, Any], dict[str, Any]]:
    t_total_start = time.perf_counter()

    # 1. Load datasets
    with DISTRITOS_INDEX_PATH.open("r", encoding="utf-8") as fh:
        di_raw = json.load(fh)
    distritos: list[dict[str, Any]] = di_raw["distritos"]

    with WEEKLY_DATA_PATH.open("r", encoding="utf-8") as fh:
        wk_raw = json.load(fh)
    raw_points: list[list[Any]] = wk_raw["points"]
    max_se = int(wk_raw.get("metadata", {}).get("ultima_semana", 49))

    # 2. Load climate signals (graceful fallback if unavailable)
    climate, climate_meta = load_climate_signals(CLIMATE_CACHE_PATH)

    # 3. Filter strictly to tipo_code == 0 (georreferenciado / real domiciles)
    # Point tuple in JSON: [lng5, lat5, weight, distrito_idx, tipo_code, se]
    district_refs: dict[int, tuple[float, float, float, float]] = {}
    for d in distritos:
        lat0 = float(d["lat"])
        lng0 = float(d["lng"])
        m_lng, m_lat = meters_per_deg(lat0)
        district_refs[d["idx"]] = (lat0, lng0, m_lng, m_lat)

    geo_pts_count = 0
    geo_cases_count = 0
    excluded_ref_cases = 0
    excluded_otros_cases = 0

    district_week_pts: dict[int, dict[int, list[MetricPoint]]] = defaultdict(
        lambda: defaultdict(list)
    )
    district_week_geo_cases: dict[int, dict[int, int]] = defaultdict(lambda: defaultdict(int))
    district_unique_xy: dict[int, set[tuple[float, float]]] = defaultdict(set)

    for p in raw_points:
        lng, lat, weight, didx, tipo_code, se = (
            float(p[0]),
            float(p[1]),
            int(p[2]),
            int(p[3]),
            int(p[4]),
            int(p[5]),
        )
        if tipo_code != 0:
            if tipo_code == 1:
                excluded_ref_cases += weight
            else:
                excluded_otros_cases += weight
            continue
        if se < 1 or se > max_se:
            continue
        lat0, lng0, m_lng, m_lat = district_refs[didx]
        x_m = (lng - lng0) * m_lng
        y_m = (lat - lat0) * m_lat
        district_week_pts[didx][se].append((x_m, y_m, lng, lat, weight, se))
        district_week_geo_cases[didx][se] += weight
        district_unique_xy[didx].add((x_m, y_m))
        geo_pts_count += 1
        geo_cases_count += weight

    # 4. Empirical k-distance calibration
    t_kdist_start = time.perf_counter()
    unique_xy_lists = {didx: list(s) for didx, s in district_unique_xy.items()}
    k_dist_cal = run_k_distance_calibration(unique_xy_lists, distritos, k=4)
    k_distance_s = time.perf_counter() - t_kdist_start

    # 5. Regime detection with 2-week hysteresis
    t_reg_start = time.perf_counter()
    regime_schedule, regime_transitions_count, regimes_triggered = detect_regimes(
        distritos, district_week_geo_cases, climate, max_se=max_se
    )
    regime_detect_s = time.perf_counter() - t_reg_start

    # 6. Main O(N) ST-DBSCAN solve across all 49 weeks (timed cleanly)
    t_dbscan_start = time.perf_counter()
    weeks_clusters: dict[int, list[dict[str, Any]]] = {se: [] for se in range(1, max_se + 1)}
    per_week_ms: list[float] = []
    anti_percolation_splits = 0
    anti_percolation_examples: list[dict[str, Any]] = []
    anti_flag_by_dist_se: dict[tuple[int, int], bool] = {}

    # Track total sum(n^2) for accurate naive baseline extrapolation
    total_sum_n2 = 0
    sample_candidates: list[tuple[int, int, int, list[MetricPoint], int, int]] = []

    for se in range(1, max_se + 1):
        t_wk = time.perf_counter()
        wk_out = weeks_clusters[se]
        c_seq = 0

        for didx, wk_map in district_week_pts.items():
            curr_cases_wk = district_week_geo_cases[didx].get(se, 0)
            if curr_cases_wk < 2:
                continue

            rcfg = regime_schedule[didx][se]
            eps_s = int(rcfg["eps_s"])
            eps_t = int(rcfg["eps_t"])
            min_pts = int(rcfg["min_pts"])

            # Gather spatio-temporal sliding window [max(1, se - eps_t + 1), se]
            se_start = max(1, se - eps_t + 1)
            win_pts: list[MetricPoint] = []
            for s in range(se_start, se + 1):
                sp = wk_map.get(s)
                if sp:
                    win_pts.extend(sp)

            n_win = len(win_pts)
            if n_win == 0:
                continue
            total_sum_n2 += n_win * n_win

            # Record representative dense slices for naive baseline benchmark
            if not skip_baseline and se in (30, 40, 45, 48) and 200 <= n_win <= 1800:
                sample_candidates.append((n_win, didx, se, win_pts, eps_s, min_pts))

            # Fast skip if total window weight cannot reach min_pts
            if sum(p[4] for p in win_pts) < min_pts:
                continue

            raw_clusters = dbscan_spatial_grid(win_pts, float(eps_s), min_pts)
            if not raw_clusters:
                continue

            lat0, lng0, m_lng, m_lat = district_refs[didx]
            d = distritos[didx]
            min_curr_keep = max(4, min_pts // 2)
            any_anti = False

            for member_idxs in raw_clusters:
                cluster_win_pts = [win_pts[i] for i in member_idxs]
                curr_pts = [p for p in cluster_win_pts if p[5] == se]
                if not curr_pts:
                    continue
                curr_w = sum(p[4] for p in curr_pts)
                if curr_w < min_curr_keep:
                    continue

                geom = compute_cluster_geometry(curr_pts, lat0, lng0, m_lng, m_lat)

                # Anti-percolation self-diagnosis & automatic split
                refined_list, ap_meta = apply_anti_percolation(
                    cluster_win_pts,
                    se,
                    geom,
                    eps_s,
                    min_pts,
                    curr_cases_wk,
                    lat0,
                    lng0,
                    m_lng,
                    m_lat,
                )
                if ap_meta is not None:
                    any_anti = True
                    anti_percolation_splits += 1
                    if len(anti_percolation_examples) < 25:
                        anti_percolation_examples.append(
                            {
                                "ubigeo": d["ubigeo"],
                                "distrito": d["distrito"],
                                "departamento": d["departamento"],
                                "se": se,
                                "regime": rcfg["regime"],
                                **ap_meta,
                            }
                        )

                for rg, eff_eps, eff_min, ap_flag in refined_list:
                    c_seq += 1
                    wk_out.append(
                        {
                            "id": f"C{se:02d}-{c_seq:04d}",
                            "track_id": "",
                            "se": se,
                            "didx": didx,
                            "ubigeo": d["ubigeo"],
                            "distrito": d["distrito"],
                            "departamento": d["departamento"],
                            "centroid": rg["centroid"],
                            "prev_centroid": None,
                            "radius_m": rg["radius_m"],
                            "sde": rg["sde"],
                            "cases": rg["cases"],
                            "houses": rg["houses"],
                            "regime": rcfg["regime"],
                            "params": {
                                "eps_s": eff_eps,
                                "eps_t": eps_t,
                                "min_pts": eff_min,
                                "anti_percolacion": ap_flag,
                            },
                            "dx_m": 0,
                            "dy_m": 0,
                            "speed_m_wk": 0,
                            "bearing_deg": None,
                            "cardinal": None,
                            "radius_ratio": 1.0,
                            "cases_delta_pct": None,
                            "age_wk": 1,
                            "merged_from": [],
                            "state": "nuevo",
                        }
                    )

            if any_anti:
                anti_flag_by_dist_se[(didx, se)] = True

        # Sort weekly foci by cases descending so priority brigade foci appear first
        wk_out.sort(key=lambda item: (-item["cases"], item["ubigeo"]))
        for rank_i, item in enumerate(wk_out, start=1):
            item["id"] = f"C{se:02d}-{rank_i:04d}"

        per_week_ms.append(round((time.perf_counter() - t_wk) * 1000.0, 2))

    st_dbscan_s = time.perf_counter() - t_dbscan_start

    # 7. Week-to-week tracker
    t_track_start = time.perf_counter()
    tracks, lifecycle_counts = track_clusters_across_weeks(weeks_clusters, max_se=max_se)
    tracking_s = time.perf_counter() - t_track_start

    total_solve_s = k_distance_s + regime_detect_s + st_dbscan_s + tracking_s

    # 8. Naive O(N^2) baseline benchmark on representative sample (outside total_solve_s)
    baseline_info: dict[str, Any]
    if skip_baseline or not sample_candidates:
        baseline_info = {
            "method": "skipped",
            "sample_districts": [],
            "sample_n_points": 0,
            "sample_time_ms": 0.0,
            "extrapolated_full_49w_s": 0.0,
            "speedup_x": 0.0,
            "is_extrapolated": True,
        }
    else:
        # Pick up to 4 diverse representative district-week slices (~1,500-2,500 points)
        sample_candidates.sort(key=lambda t: t[0], reverse=True)
        chosen: list[tuple[int, int, int, list[MetricPoint], int, int]] = []
        seen_d: set[int] = set()
        for item in sample_candidates:
            if item[1] in seen_d:
                continue
            chosen.append(item)
            seen_d.add(item[1])
            if len(chosen) >= 4:
                break

        sample_sum_n2 = sum(it[0] * it[0] for it in chosen)
        sample_n = sum(it[0] for it in chosen)
        # Apples-to-apples pure kernel timing on the exact same slices
        t_grid_s = time.perf_counter()
        for _, _, _, wpts, es, mp in chosen:
            dbscan_spatial_grid(wpts, float(es), mp)
        sample_grid_s = time.perf_counter() - t_grid_s

        t_base_start = time.perf_counter()
        for _, _, _, wpts, es, mp in chosen:
            dbscan_naive_o_n2(wpts, float(es), mp)
        sample_time_s = time.perf_counter() - t_base_start

        extrapolated_s = sample_time_s * (total_sum_n2 / max(1, sample_sum_n2))
        kernel_speedup_x = sample_time_s / max(1e-6, sample_grid_s)
        speedup_x = extrapolated_s / max(1e-6, st_dbscan_s)

        baseline_info = {
            "method": "O(N^2) sin grilla espacial (muestra real representativa extrapolada por sum(n^2))",
            "sample_districts": [
                f"{distritos[it[1]]['distrito']} (SE {it[2]:02d}, n={it[0]})" for it in chosen
            ],
            "sample_n_points": sample_n,
            "sample_time_ms": round(sample_time_s * 1000.0, 2),
            "sample_grid_time_ms": round(sample_grid_s * 1000.0, 2),
            "kernel_speedup_x": round(kernel_speedup_x, 1),
            "sample_sum_n2": sample_sum_n2,
            "total_sum_n2": total_sum_n2,
            "extrapolated_full_49w_s": round(extrapolated_s, 2),
            "speedup_x": round(speedup_x, 1),
            "is_extrapolated": True,
        }

    # 9. Build compact regimes_by_district table (only active weeks with geo_cases_wk > 0)
    regimes_by_district: dict[str, list[list[Any]]] = {}
    for didx, wk_map in district_week_geo_cases.items():
        ubigeo = distritos[didx]["ubigeo"]
        rows: list[list[Any]] = []
        for se in sorted(wk_map.keys()):
            gc = wk_map[se]
            if gc <= 0:
                continue
            rc = regime_schedule[didx][se]
            rows.append(
                [
                    se,
                    rc["regime"],
                    rc["eps_s"],
                    rc["eps_t"],
                    rc["min_pts"],
                    bool(anti_flag_by_dist_se.get((didx, se), False)),
                    gc,
                    rc["growth_pct"],
                    rc["t_mean_c"],
                    rc["precip_14d_mm"],
                ]
            )
        if rows:
            regimes_by_district[ubigeo] = rows

    # 10. Chiclayo verification (must cluster ONLY 2,198 geo cases, never 5,577 ref)
    chic_d = next((d for d in distritos if d["ubigeo"] == "140101"), None)
    chic_clusters = [
        c for wk_c in weeks_clusters.values() for c in wk_c if c["ubigeo"] == "140101"
    ]
    chic_tracks = [t for t in tracks.values() if t["ubigeo"] == "140101"]
    chiclayo_verif = {
        "ubigeo": "140101",
        "distrito": "CHICLAYO",
        "total_cases_2026": chic_d["casos"] if chic_d else 0,
        "geo_cases_used": chic_d["geo_casos"] if chic_d else 0,
        "ref_cases_excluded": chic_d["ref_casos"] if chic_d else 0,
        "otros_cases_excluded": chic_d["otros_casos"] if chic_d else 0,
        "pct_geo": chic_d["pct_geo"] if chic_d else 0.0,
        "cluster_weeks_generated": len(chic_clusters),
        "tracks_generated": len(chic_tracks),
        "max_cluster_cases_wk": max((c["cases"] for c in chic_clusters), default=0),
        "anti_percolacion_count": sum(
            1 for c in chic_clusters if c["params"]["anti_percolacion"]
        ),
    }

    # Sort anti-percolation examples by orig_radius_m descending (most instructive first)
    anti_percolation_examples.sort(key=lambda x: (-x["orig_radius_m"], -x["orig_cases"]))

    all_clusters_count = sum(len(v) for v in weeks_clusters.values())
    districts_with_clusters = len({c["ubigeo"] for wk_c in weeks_clusters.values() for c in wk_c})

    generated_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    clusters_payload: dict[str, Any] = {
        "metadata": {
            "schema_version": SCHEMA_VERSION,
            "generated_at": generated_at,
            "source": "ST-DBSCAN adaptativo (solo tipo_code == 0 georreferenciado)",
            "anio": 2026,
            "se_range": [1, max_se],
            "only_georreferenciado": True,
            "geo_points_input": geo_pts_count,
            "geo_cases_input": geo_cases_count,
            "excluded_ref_cases": excluded_ref_cases,
            "excluded_otros_cases": excluded_otros_cases,
            "climate_source": climate_meta["source"],
            "climate_available": climate_meta["available"],
            "regimes": REGIMES,
            "states": LIFECYCLE_STATES,
            "regimes_tuple_fields": REGIMES_TUPLE_FIELDS,
            "sde_convention": "1.5-sigma ellipse (~86% axis coverage), angle_deg clockwise from North [0, 180)",
            "totals": {
                "cluster_weeks": all_clusters_count,
                "tracks": len(tracks),
                "districts_with_clusters": districts_with_clusters,
                "anti_percolation_splits": anti_percolation_splits,
            },
        },
        "weeks": {str(se): weeks_clusters[se] for se in range(1, max_se + 1)},
        "tracks": tracks,
        "regimes_by_district": regimes_by_district,
    }

    avg_week_ms = sum(per_week_ms) / max(1, len(per_week_ms))
    p95_week_ms = percentile(per_week_ms, 0.95)
    wall_total_s = time.perf_counter() - t_total_start

    metrics_payload: dict[str, Any] = {
        "schema_version": SCHEMA_VERSION,
        "generated_at": generated_at,
        "algorithm": "ST-DBSCAN adaptativo con spatial-grid hashing O(N) (Python 3.12 stdlib)",
        "only_georreferenciado": True,
        "input": {
            "geo_points": geo_pts_count,
            "geo_cases": geo_cases_count,
            "excluded_ref_cases": excluded_ref_cases,
            "excluded_otros_cases": excluded_otros_cases,
            "weeks_count": max_se,
            "districts_with_geo": len(district_week_geo_cases),
        },
        "timing": {
            "total_solve_s": round(total_solve_s, 4),
            "wall_incl_io_s": round(wall_total_s, 4),
            "st_dbscan_s": round(st_dbscan_s, 4),
            "tracking_s": round(tracking_s, 4),
            "regime_detect_s": round(regime_detect_s, 4),
            "k_distance_s": round(k_distance_s, 4),
            "avg_week_ms": round(avg_week_ms, 2),
            "p95_week_ms": round(p95_week_ms, 2),
            "baseline_naive": baseline_info,
        },
        "outputs": {
            "clusters_total": all_clusters_count,
            "tracks_total": len(tracks),
            "active_districts_with_clusters": districts_with_clusters,
            "regimes_triggered": {k: int(regimes_triggered.get(k, 0)) for k in REGIMES},
            "regime_transitions_count": regime_transitions_count,
            "anti_percolation_splits": anti_percolation_splits,
            "lifecycle_counts": {k: int(lifecycle_counts.get(k, 0)) for k in LIFECYCLE_STATES},
        },
        "k_distance_calibration": k_dist_cal,
        "anti_percolation_examples": anti_percolation_examples[:15],
        "chiclayo_verification": chiclayo_verif,
        "climate": climate_meta,
        "per_week_ms": per_week_ms,
    }

    return clusters_payload, metrics_payload


def main() -> int:
    parser = argparse.ArgumentParser(description="Adaptive ST-DBSCAN + Cluster Tracker 2026")
    parser.add_argument("--skip-baseline", action="store_true", help="Skip O(N^2) baseline benchmark")
    parser.add_argument("--pretty", action="store_true", help="Pretty-print JSON outputs")
    args = parser.parse_args()

    clusters_payload, metrics_payload = solve(skip_baseline=args.skip_baseline)

    OUT_CLUSTERS_PATH.parent.mkdir(parents=True, exist_ok=True)
    indent = 2 if args.pretty else None
    separators = (",", ": ") if args.pretty else (",", ":")

    with OUT_CLUSTERS_PATH.open("w", encoding="utf-8") as fh:
        json.dump(clusters_payload, fh, ensure_ascii=False, allow_nan=False, indent=indent, separators=separators)

    with OUT_METRICS_PATH.open("w", encoding="utf-8") as fh:
        json.dump(metrics_payload, fh, ensure_ascii=False, allow_nan=False, indent=2)

    c_mb = OUT_CLUSTERS_PATH.stat().st_size / (1024 * 1024)
    m_kb = OUT_METRICS_PATH.stat().st_size / 1024
    t = metrics_payload["timing"]
    o = metrics_payload["outputs"]
    b = t["baseline_naive"]

    print("=== Adaptive ST-DBSCAN Solver 2026 (geo-only) ===")
    print(f"Input: {metrics_payload['input']['geo_points']:,} geo pts / {metrics_payload['input']['geo_cases']:,} geo cases")
    print(f"Excluded: {metrics_payload['input']['excluded_ref_cases']:,} ref + {metrics_payload['input']['excluded_otros_cases']:,} otros")
    print(f"Climate: {metrics_payload['climate']['source']} (available={metrics_payload['climate']['available']}, deps={metrics_payload['climate']['departments_covered']})")
    print(f"Timing: total_solve_s={t['total_solve_s']:.3f}s | st_dbscan={t['st_dbscan_s']:.3f}s | tracking={t['tracking_s']:.3f}s | kdist={t['k_distance_s']:.3f}s | regime={t['regime_detect_s']:.3f}s")
    print(f"Week latency: avg={t['avg_week_ms']:.2f}ms | p95={t['p95_week_ms']:.2f}ms")
    print(f"Baseline O(N^2): sample={b['sample_n_points']} pts | naive={b['sample_time_ms']:.1f}ms vs grid={b.get('sample_grid_time_ms',0):.1f}ms (kernel={b.get('kernel_speedup_x',0)}x) -> extrapolated 49w={b['extrapolated_full_49w_s']:.2f}s (pipeline={b['speedup_x']}x)")
    print(f"Outputs: clusters={o['clusters_total']:,} | tracks={o['tracks_total']:,} | districts={o['active_districts_with_clusters']} | anti_percolation_splits={o['anti_percolation_splits']}")
    print(f"Regimes triggered (district-weeks): {o['regimes_triggered']} | transitions={o['regime_transitions_count']}")
    print(f"Lifecycle: {o['lifecycle_counts']}")
    print(f"Chiclayo verification: {metrics_payload['chiclayo_verification']}")
    print(f"Files: {OUT_CLUSTERS_PATH.name} ({c_mb:.2f} MB) | {OUT_METRICS_PATH.name} ({m_kb:.1f} KB)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
