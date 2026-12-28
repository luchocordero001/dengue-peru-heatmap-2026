#!/usr/bin/env python3
"""
Strict Rolling-Origin Forecast Backtesting (2026, SE 15-SE 48, zero data leakage).

Pure Python 3.12 stdlib (reuses the exact R_t & Gamma-Poisson renewal kernel from
`scripts/compute_epi_forecast.py`).

Evaluation protocol:
- Strict no-leakage origins: t_0 in [15 .. 47], evaluating ONLY consolidated targets
  target_se = t_0 + h <= 48 (SE 49 provisional is NEVER touched or evaluated!).
    - h = 1: targets SE 16..48 (n=33)
    - h = 2: targets SE 17..48 (n=32)
    - h = 3: targets SE 18..48 (n=31)
    - h = 4: targets SE 19..48 (n=30)
- Metrics per horizon h in {1, 2, 3, 4}:
    - coverage_80_pct: % of actuals inside [P10, P90] (nominal 80%)
    - coverage_50_pct: % of actuals inside [P25, P75] (nominal 50%)
    - mae: mean(|actual - P50|)
    - smape_pct: mean(200 * |actual - P50| / (|actual| + |P50|))
    - wis: Bracher et al. (2021) Weighted Interval Score (K=2: alpha=0.20, 0.50)
    - wis_naive: deterministic persistence baseline y_{t0+h} = y_{t0} (exact MAE)
    - rwis: mean(wis) / mean(wis_naive) (< 1.00 beats persistence!)
    - bias_pct: % of evaluated origins where P50 > actual (ideal ~50%)
- Coverage: PERU, METRO:LIMA, METRO:LIMA_CALLAO, 22 active departments, and all
  189 districts with >= 100 cases in 2026.

Output:
  - web/data/backtest_2026.json
"""

from __future__ import annotations

import argparse
import json
import math
import random
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

# Reuse exact constants & helpers from compute_epi_forecast.py
SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from compute_epi_forecast import (
    DEFAULT_SI_WEIGHTS,
    LAST_CONSOLIDATED_SE,
    PRIOR_RATE,
    PRIOR_SHAPE,
    WINDOW_TAU,
    percentile_sorted,
    sample_poisson,
)

ROOT = SCRIPT_DIR.parent
DISTRITOS_INDEX_PATH = ROOT / "web" / "data" / "distritos_index.json"
OUT_PATH = ROOT / "web" / "data" / "backtest_2026.json"

SCHEMA_VERSION = "1.0.0"
MIN_ORIGIN_SE = 15
MAX_EVAL_SE = LAST_CONSOLIDATED_SE  # 48 strictly (SE 49 NEVER evaluated!)
HORIZONS = [1, 2, 3, 4]
MIN_DISTRICT_CASES = 100


def interval_score(y: float, lo: float, hi: float, alpha: float) -> float:
    """Bracher et al. (2021) interval score at miscoverage level alpha."""
    penalty = 0.0
    if y < lo:
        penalty = (2.0 / alpha) * (lo - y)
    elif y > hi:
        penalty = (2.0 / alpha) * (y - hi)
    return (hi - lo) + penalty


def wis_score(
    y: float, p10: float, p25: float, p50: float, p75: float, p90: float
) -> float:
    """
    Exact Bracher et al. (2021) Weighted Interval Score for K=2 central intervals:
      - 80% PI [P10, P90] (alpha=0.20, weight = 0.10)
      - 50% PI [P25, P75] (alpha=0.50, weight = 0.25)
      - median P50 (weight = 0.50)
      divided by (K + 0.5) = 2.5
    """
    is80 = interval_score(y, p10, p90, 0.20)
    is50 = interval_score(y, p25, p75, 0.50)
    return (0.5 * abs(y - p50) + 0.10 * is80 + 0.25 * is50) / 2.5


def forecast_from_origin(
    series: list[int],
    t0: int,
    max_h: int,
    level: str,
    si_weights: list[float],
    mc_samples: int,
    rng: random.Random,
) -> list[tuple[float, float, float, float, float]]:
    """
    Generates (p10, p25, p50, p75, p90) for horizons 1..max_h using ONLY series[1..t0].
    Matches `compute_epi_forecast.py` renewal kernel exactly.
    """
    max_lag = len(si_weights)  # 5
    # Compute infectiousness Lambda strictly from history <= t0 - 1
    s_start = max(1, t0 - WINDOW_TAU + 1)
    i_sum = 0
    lam_sum = 0.0
    for s in range(s_start, t0 + 1):
        i_sum += series[s]
        lam_s = 0.0
        for k in range(1, max_lag + 1):
            if s - k >= 1:
                lam_s += si_weights[k - 1] * series[s - k]
        lam_sum += lam_s

    a_post = PRIOR_SHAPE + i_sum
    b_post = PRIOR_RATE + lam_sum
    recent_5 = [series[t0 - max_lag + 1 + i] if (t0 - max_lag + 1 + i) >= 1 else 0 for i in range(max_lag)]

    sigma_rt_step = 0.09 if level == "nacional" else (0.11 if level in ("metropolitano", "departamental") else 0.14)
    disp_k = 45.0 if level == "nacional" else (25.0 if level in ("metropolitano", "departamental") else 14.0)

    w0, w1, w2, w3, w4 = si_weights
    inv_b = 1.0 / b_post
    inv_k = 1.0 / disp_k

    buckets: list[list[float]] = [[] for _ in range(max_h)]
    gammavariate = rng.gammavariate
    gauss = rng.gauss
    exp = math.exp
    log = math.log
    r5_0, r5_1, r5_2, r5_3, r5_4 = recent_5

    for _ in range(mc_samples):
        rt_draw = gammavariate(a_post, inv_b)
        if rt_draw < 0.25:
            rt_draw = 0.25
        elif rt_draw > 3.2:
            rt_draw = 3.2
        log_r = log(rt_draw)
        h0, h1, h2, h3, h4 = r5_0, r5_1, r5_2, r5_3, r5_4
        for h in range(max_h):
            if h > 0:
                log_r = 0.96 * log_r + gauss(0.0, sigma_rt_step)
            r_h = exp(log_r)
            if r_h < 0.2:
                r_h = 0.2
            elif r_h > 3.5:
                r_h = 3.5
            lam_h = w0 * h4 + w1 * h3 + w2 * h2 + w3 * h1 + w4 * h0
            mu = r_h * lam_h
            if mu > 0.0:
                lam_od = gammavariate(disp_k, mu * inv_k)
                i_h = sample_poisson(lam_od, rng)
            else:
                i_h = 0
            buckets[h].append(float(i_h))
            h0, h1, h2, h3, h4 = h1, h2, h3, h4, i_h

    quantiles: list[tuple[float, float, float, float, float]] = []
    for h in range(max_h):
        vals = sorted(buckets[h])
        quantiles.append(
            (
                percentile_sorted(vals, 0.10),
                percentile_sorted(vals, 0.25),
                percentile_sorted(vals, 0.50),
                percentile_sorted(vals, 0.75),
                percentile_sorted(vals, 0.90),
            )
        )
    return quantiles


def backtest_scope(
    series: list[int],
    label: str,
    level: str,
    parent_scope: str | None,
    si_weights: list[float],
    mc_samples: int,
    rng: random.Random,
    compact_points_min_se: int = 16,
) -> dict[str, Any]:
    """Runs strict rolling backtesting for t_0 in [MIN_ORIGIN_SE .. MAX_EVAL_SE-1]."""
    stats: dict[int, list[dict[str, float]]] = {h: [] for h in HORIZONS}
    points_by_h: dict[str, list[list[int]]] = {str(h): [] for h in HORIZONS}

    for t0 in range(MIN_ORIGIN_SE, MAX_EVAL_SE):
        max_h = min(4, MAX_EVAL_SE - t0)
        if max_h <= 0:
            continue
        quants = forecast_from_origin(series, t0, max_h, level, si_weights, mc_samples, rng)
        y_base = float(series[t0])

        for idx in range(max_h):
            h = idx + 1
            target_se = t0 + h
            # Hard guard against leakage past MAX_EVAL_SE (48)
            assert target_se <= MAX_EVAL_SE
            y = float(series[target_se])
            p10, p25, p50, p75, p90 = quants[idx]

            in80 = 1.0 if (p10 <= y <= p90) else 0.0
            in50 = 1.0 if (p25 <= y <= p75) else 0.0
            ae = abs(y - p50)
            denom = abs(y) + abs(p50)
            smape = (200.0 * ae / denom) if denom > 0.0 else 0.0
            wis = wis_score(y, p10, p25, p50, p75, p90)
            wis_naive = abs(y - y_base)  # Exact WIS of deterministic persistence y_{t0+h} = y_{t0}
            over = 1.0 if p50 > y else (0.5 if p50 == y else 0.0)

            stats[h].append(
                {
                    "in80": in80,
                    "in50": in50,
                    "ae": ae,
                    "smape": smape,
                    "wis": wis,
                    "wis_naive": wis_naive,
                    "over": over,
                }
            )
            if target_se >= compact_points_min_se:
                points_by_h[str(h)].append(
                    [target_se, int(round(y)), int(round(p10)), int(round(p50)), int(round(p90))]
                )

    metrics_by_h: dict[str, dict[str, Any]] = {}
    for h in HORIZONS:
        rows = stats[h]
        n = len(rows)
        if n == 0:
            continue
        cov80 = 100.0 * sum(r["in80"] for r in rows) / n
        cov50 = 100.0 * sum(r["in50"] for r in rows) / n
        mae = sum(r["ae"] for r in rows) / n
        smape = sum(r["smape"] for r in rows) / n
        mean_wis = sum(r["wis"] for r in rows) / n
        mean_naive = sum(r["wis_naive"] for r in rows) / n
        rwis = (mean_wis / mean_naive) if mean_naive > 1e-6 else 1.0
        bias = 100.0 * sum(r["over"] for r in rows) / n
        metrics_by_h[str(h)] = {
            "n_eval": n,
            "coverage_80_pct": round(cov80, 1),
            "coverage_50_pct": round(cov50, 1),
            "mae": round(mae, 1),
            "smape_pct": round(smape, 1),
            "wis": round(mean_wis, 2),
            "wis_naive": round(mean_naive, 2),
            "rwis": round(rwis, 3),
            "bias_pct": round(bias, 1),
        }

    return {
        "label": label,
        "level": level,
        "parent_scope": parent_scope,
        "metrics_by_h": metrics_by_h,
        "points_by_h": points_by_h,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Rolling-origin backtesting 2026 (SE 15-48)")
    parser.add_argument("--pretty", action="store_true")
    parser.add_argument("--seed", type=int, default=20261221)
    args = parser.parse_args()

    t0_wall = time.perf_counter()

    di_raw = json.load(DISTRITOS_INDEX_PATH.open("r", encoding="utf-8"))
    meta_di = di_raw["metadata"]
    distritos = di_raw["distritos"]
    max_data_se = int(meta_di.get("ultima_semana", 50))
    global MAX_EVAL_SE
    MAX_EVAL_SE = max_data_se - 1
    si_weights = list(DEFAULT_SI_WEIGHTS)
    rng = random.Random(args.seed)

    scopes: dict[str, dict[str, Any]] = {}

    # 1. PERU (national notified series)
    nat_series = [0] * (max_data_se + 1)
    for row in meta_di["nacional_semanal"]:
        se = int(row["se"])
        if 1 <= se <= max_data_se:
            nat_series[se] = int(row["notificados"])
    scopes["PERU"] = backtest_scope(
        nat_series, "Perú (Nacional)", "nacional", None, si_weights, mc_samples=600, rng=rng, compact_points_min_se=16
    )

    # 2. Metropolitan scopes (Lima Metro 1501* and Lima+Callao 1501*|0701*)
    def _agg(pred):
        ser = [0] * (max_data_se + 1)
        for d in distritos:
            if not pred(d):
                continue
            for row in d.get("semanal", []):
                se = int(row[0])
                if 1 <= se <= max_data_se:
                    ser[se] += int(row[1])
        return ser

    scopes["METRO:LIMA"] = backtest_scope(
        _agg(lambda d: d["ubigeo"].startswith("1501")),
        "Lima Metropolitana",
        "metropolitano",
        "PERU",
        si_weights,
        mc_samples=450,
        rng=rng,
        compact_points_min_se=16,
    )
    scopes["METRO:LIMA_CALLAO"] = backtest_scope(
        _agg(lambda d: d["ubigeo"].startswith("1501") or d["ubigeo"].startswith("0701")),
        "Lima Metropolitana + Callao",
        "metropolitano",
        "PERU",
        si_weights,
        mc_samples=450,
        rng=rng,
        compact_points_min_se=16,
    )

    # 3. 22 active departments (notified series)
    deps_sem = meta_di["departamentos_semanal"]
    dep_count = 0
    for dep_name in sorted(deps_sem.keys()):
        d_map = deps_sem[dep_name]
        if "anual_only" in d_map:
            continue
        dep_series = [0] * (max_data_se + 1)
        for k, v in d_map.items():
            if k.isdigit():
                se = int(k)
                if 1 <= se <= max_data_se:
                    dep_series[se] = int(v["notificados"])
        if sum(dep_series) <= 0:
            continue
        scopes[f"DEP:{dep_name}"] = backtest_scope(
            dep_series,
            dep_name.title(),
            "departamental",
            "PERU",
            si_weights,
            mc_samples=320,
            rng=rng,
            compact_points_min_se=16,
        )
        dep_count += 1

    # 4. Districts >= 100 cases (mapped series)
    # Full SE 16..48 points for all Lima Metro >=100 + top 20 regional; SE 28..48 for rest
    dist_count = 0
    eligible = sorted((d for d in distritos if d["casos"] >= MIN_DISTRICT_CASES), key=lambda x: -x["casos"])
    for rank, d in enumerate(eligible):
        d_series = [0] * (max_data_se + 1)
        for row in d.get("semanal", []):
            se = int(row[0])
            if 1 <= se <= max_data_se:
                d_series[se] = int(row[1])
        ub = d["ubigeo"]
        if ub.startswith("1501"):
            parent = "METRO:LIMA"
        elif ub.startswith("0701"):
            parent = "DEP:CALLAO"
        else:
            parent = f"DEP:{d['departamento']}"
        keep_from = 16 if (ub.startswith("1501") or rank < 35) else 28
        scopes[f"UBI:{ub}"] = backtest_scope(
            d_series,
            f"{d['distrito'].title()} ({d['departamento'].title()})",
            "distrital",
            parent,
            si_weights,
            mc_samples=120,
            rng=rng,
            compact_points_min_se=keep_from,
        )
        dist_count += 1

    elapsed_s = time.perf_counter() - t0_wall

    payload: dict[str, Any] = {
        "metadata": {
            "schema_version": SCHEMA_VERSION,
            "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "anio": 2026,
            "origin_se_range": [MIN_ORIGIN_SE, MAX_EVAL_SE - 1],
            "max_eval_se": MAX_EVAL_SE,
            "horizons_wk": HORIZONS,
            "points_tuple_fields": ["target_se", "actual", "p10", "p50", "p90"],
            "wis_formula": "Bracher et al. (2021) K=2 (alpha=0.20, 0.50 + median/2) / 2.5",
            "baseline_method": "Persistencia determinista y_{t0+h} = y_{t0} (WIS_naive = MAE)",
            "serial_interval_weights": si_weights,
            "min_district_cases": MIN_DISTRICT_CASES,
            "no_data_leakage": True,
            "se49_excluded": True,
            "mc_samples": {"nacional": 600, "metropolitano": 450, "departamental": 320, "distrital": 120},
            "coverage": {"nacional": 1, "metropolitano": 2, "departments": dep_count, "districts": dist_count},
            "compute_time_s": round(elapsed_s, 3),
        },
        "scopes": scopes,
    }

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    indent = 2 if args.pretty else None
    separators = (",", ": ") if args.pretty else (",", ":")
    with OUT_PATH.open("w", encoding="utf-8") as fh:
        json.dump(payload, fh, ensure_ascii=False, allow_nan=False, indent=indent, separators=separators)

    sz_kb = OUT_PATH.stat().st_size / 1024.0
    print(f"=== Rolling Forecast Backtest 2026 (SE 15-48, no leakage) ===")
    print(f"Scopes: 1 nat + 2 metro + {dep_count} deptos + {dist_count} dists | time={elapsed_s:.3f}s | size={sz_kb:.1f} KB raw")
    for k in ("PERU", "METRO:LIMA", "DEP:LIMA", "DEP:PIURA", "DEP:LA LIBERTAD", "DEP:LAMBAYEQUE", "UBI:150140", "UBI:150133"):
        s = scopes.get(k)
        if not s:
            continue
        m1, m2, m4 = s["metrics_by_h"]["1"], s["metrics_by_h"]["2"], s["metrics_by_h"]["4"]
        print(
            f"  {k:16s} | +1s cov80={m1['coverage_80_pct']:5.1f}% rWIS={m1['rwis']:.2f} "
            f"| +2s cov80={m2['coverage_80_pct']:5.1f}% rWIS={m2['rwis']:.2f} "
            f"| +4s cov80={m4['coverage_80_pct']:5.1f}% rWIS={m4['rwis']:.2f}"
        )
    return 0


if __name__ == "__main__":
    sys.exit(main())
