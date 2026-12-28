#!/usr/bin/env python3
"""
Short-term Epidemiological Nowcast/Forecast & Effective Reproduction Number (R_t)
for Peru Dengue 2026 (SE 01-SE 49 -> SE 49 nowcast + SE 50-SE 53 forecast).

Pure Python 3.12 stdlib (zero numpy/scipy dependencies).

Methods:
1. Effective reproduction number R_t (Cori et al., 2013 / EpiEstim):
   - Discrete serial interval distribution for dengue (lags 1..5 weeks).
   - Sliding window tau = 2 weeks ending at week t.
   - Conjugate Gamma(a0, b0) prior -> Gamma(a0 + sum(I), b0 + sum(Lambda)) posterior.
   - Exact deterministic posterior quantiles (2.5%, 50%, 97.5%) via regularized
     incomplete gamma function + bisection.
   - SE 49 is flagged as `provisional` (right-truncation / reporting delay).

2. Short-term probabilistic forecast (anchored strictly on consolidated SE 48):
   - Outputs `SE 49` (nowcast comparing against provisional reported value) and
     `SE 50..SE 53` (+1..+4 weeks ahead).
   - Monte Carlo renewal equation with Gamma-Poisson (overdispersed) incidence and
     log-normal random-walk uncertainty on R_t (grows honestly with horizon h).
   - Exposes `recent_cases` ([SE 44..SE 48]) and `serial_interval_weights` so the
     browser What-If simulator runs the exact same renewal kernel in real time.

Coverage:
  - "PERU" (national notified series)
  - "METRO:LIMA" (Lima Metropolitana, ubigeo 1501*, mapped series)
  - "METRO:LIMA_CALLAO" (Lima Metropolitana + Callao, ubigeo 1501*/0701*, mapped series)
  - All 22 active departments ("DEP:<DEPARTAMENTO>", notified series)
  - All districts with >= 15 cases in 2026 ("UBI:<UBIGEO>", mapped series)

Output:
  - web/data/epi_forecast_2026.json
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

ROOT = Path(__file__).resolve().parent.parent
DISTRITOS_INDEX_PATH = ROOT / "web" / "data" / "distritos_index.json"
CLIMATE_CACHE_PATH = ROOT / "scripts" / ".cache" / "climate_2026_weekly.json"
OUT_PATH = ROOT / "web" / "data" / "epi_forecast_2026.json"

SCHEMA_VERSION = "1.0.0"

# Default discrete serial interval for dengue (lags 1..5 weeks)
# Mean = 1*0.10 + 2*0.40 + 3*0.35 + 4*0.12 + 5*0.03 = 2.58 weeks (~18.1 days)
DEFAULT_SI_WEIGHTS = [0.10, 0.40, 0.35, 0.12, 0.03]
DEFAULT_SI_LAGS = [1, 2, 3, 4, 5]

# Weakly informative Gamma prior (mean=1.0, sd=0.82) prevents tiny-count spikes
PRIOR_SHAPE = 1.5
PRIOR_RATE = 1.5

WINDOW_TAU = 2
LAST_CONSOLIDATED_SE = 49
PROVISIONAL_SES = [50]
MIN_DISTRICT_CASES = 15
FORECAST_HORIZON_AFTER_PROV = 4  # SE 51, 52, 53, 54


# ---------------------------------------------------------------------------
# Exact Gamma CDF & Quantile (pure stdlib)
# ---------------------------------------------------------------------------
def _gammainc_series(a: float, x: float) -> float:
    """Series expansion for regularized lower incomplete gamma P(a, x)."""
    if x <= 0.0:
        return 0.0
    ap = a
    term = 1.0 / a
    total = term
    for _ in range(250):
        ap += 1.0
        term *= x / ap
        total += term
        if abs(term) < abs(total) * 1e-12:
            break
    log_pref = -x + a * math.log(x) - math.lgamma(a)
    if log_pref < -700:
        return 0.0
    return max(0.0, min(1.0, total * math.exp(log_pref)))


def _gammaincc_cf(a: float, x: float) -> float:
    """Continued fraction (modified Lentz) for upper incomplete gamma Q(a, x)."""
    fpmin = 1e-300
    b = x + 1.0 - a
    c = 1.0 / fpmin
    d = 1.0 / (b if abs(b) > fpmin else fpmin)
    h = d
    for i in range(1, 250):
        an = -i * (i - a)
        b += 2.0
        d = an * d + b
        if abs(d) < fpmin:
            d = fpmin
        c = b + an / c
        if abs(c) < fpmin:
            c = fpmin
        d = 1.0 / d
        delta = d * c
        h *= delta
        if abs(delta - 1.0) < 1e-11:
            break
    log_pref = -x + a * math.log(x) - math.lgamma(a)
    if log_pref < -700:
        return 0.0
    return max(0.0, min(1.0, math.exp(log_pref) * h))


def gamma_cdf(x: float, a: float, b: float) -> float:
    """CDF of Gamma(shape=a, rate=b) evaluated at x."""
    if x <= 0.0:
        return 0.0
    z = x * b
    if z < a + 1.0:
        return _gammainc_series(a, z)
    return 1.0 - _gammaincc_cf(a, z)


def gamma_quantile(p: float, a: float, b: float) -> float:
    """Deterministic quantile function of Gamma(shape=a, rate=b)."""
    if p <= 0.0:
        return 0.0
    if a > 30.0:
        # Fast Wilson-Hilferty initialization + tight bisection
        z_approx = {0.025: -1.959964, 0.5: 0.0, 0.975: 1.959964}.get(p, 0.0)
        c = 1.0 / (9.0 * a)
        guess = a * max(1e-6, (1.0 - c + z_approx * math.sqrt(c)) ** 3) / b
        lo = max(0.0, guess * 0.5)
        hi = max(guess * 1.5, (a + 6.0 * math.sqrt(a)) / b)
    else:
        lo = 0.0
        hi = (a + 12.0 * math.sqrt(a) + 12.0) / b
    while gamma_cdf(hi, a, b) < p:
        hi *= 1.8
    for _ in range(36):
        mid = 0.5 * (lo + hi)
        if gamma_cdf(mid, a, b) < p:
            lo = mid
        else:
            hi = mid
        if hi - lo < max(1e-5, mid * 1e-4):
            break
    return 0.5 * (lo + hi)


# ---------------------------------------------------------------------------
# Poisson sampler (pure stdlib)
# ---------------------------------------------------------------------------
def sample_poisson(lam: float, rng: random.Random) -> int:
    """Fast Poisson draw (exact Knuth for small lambda, Normal-rounded for large)."""
    if lam <= 0.0:
        return 0
    if lam < 28.0:
        L = math.exp(-lam)
        k = 0
        p = 1.0
        while p > L:
            k += 1
            p *= rng.random()
        return k - 1
    # Accurate Gaussian approximation for lam >= 28 (SD = sqrt(lam))
    val = rng.gauss(lam, math.sqrt(lam))
    return max(0, int(round(val)))


def percentile_sorted(sorted_vals: list[float], q: float) -> float:
    n = len(sorted_vals)
    if n == 0:
        return 0.0
    pos = (n - 1) * q
    lo = int(math.floor(pos))
    hi = min(n - 1, lo + 1)
    frac = pos - lo
    return sorted_vals[lo] * (1.0 - frac) + sorted_vals[hi] * frac


# ---------------------------------------------------------------------------
# Climate context loader (Open-Meteo ERA5 cache)
# ---------------------------------------------------------------------------
def load_climate_summary(path: Path) -> dict[str, dict[str, float | None]]:
    """Extracts recent (SE 45-48) climate context per department."""
    if not path.exists():
        return {}
    try:
        raw = json.load(path.open("r", encoding="utf-8"))
    except Exception:
        return {}

    out: dict[str, dict[str, float | None]] = {}
    deps = raw.get("departamentos") or {}
    for dep_name, entry in deps.items():
        dep_u = dep_name.strip().upper().replace("_", " ")
        sem = entry.get("semanal") or {}
        t_recent = []
        r_recent = []
        t_early = []
        for se in range(max(1, LAST_CONSOLIDATED_SE - 3), LAST_CONSOLIDATED_SE + 1):
            row = sem.get(str(se))
            if not row:
                continue
            if row.get("tmean_c") is not None:
                t_recent.append(float(row["tmean_c"]))
            if row.get("rain_14d_mm") is not None:
                r_recent.append(float(row["rain_14d_mm"]))
        for se in range(28, 36):
            row = sem.get(str(se))
            if row and row.get("tmean_c") is not None:
                t_early.append(float(row["tmean_c"]))
        tm = round(sum(t_recent) / len(t_recent), 1) if t_recent else None
        rm = round(r_recent[-1], 1) if r_recent else None
        dt = round(tm - (sum(t_early) / len(t_early)), 1) if (tm is not None and t_early) else None
        out[dep_u] = {
            "tmean_recent_c": tm,
            "rain_14d_recent_mm": rm,
            "tmean_delta_vs_inv_c": dt,
        }
    return out


# ---------------------------------------------------------------------------
# Core R_t & Probabilistic Forecast computation per scope
# ---------------------------------------------------------------------------
def compute_scope(
    series: list[int],  # 1-indexed: length 50 (index 1..49)
    label: str,
    level: str,
    total_cases: int,
    pct_geo: float,
    series_kind: str,
    si_weights: list[float],
    climate_ctx: dict[str, float | None] | None,
    mc_samples: int,
    rng: random.Random,
    departamento: str | None = None,
    provincia: str | None = None,
    ubigeo: str | None = None,
    parent_scope: str | None = None,
    prior_shape: float = PRIOR_SHAPE,
    prior_rate: float = PRIOR_RATE,
    tau: int = WINDOW_TAU,
    last_cons_se: int = LAST_CONSOLIDATED_SE,
) -> dict[str, Any]:
    max_se = len(series) - 1  # 49
    max_lag = len(si_weights)

    # 1. Infectiousness Lambda[t] = sum_{k=1..max_lag} w[k-1] * I[t-k]
    lam = [0.0] * (max_se + 1)
    for t in range(2, max_se + 1):
        acc = 0.0
        for k in range(1, max_lag + 1):
            if t - k >= 1:
                acc += si_weights[k - 1] * series[t - k]
        lam[t] = acc

    # 2. Cori R_t posterior for SE 5..49 (and compact array from first meaningful SE)
    weekly_rows: list[list[Any]] = []
    post_by_se: dict[int, tuple[float, float]] = {}
    first_active = next((se for se in range(1, max_se + 1) if series[se] > 0), max_se)
    start_se = max(5, first_active) if level != "distrital" else max(5, first_active - 1)
    # Always include at least SE 35..49 for districts with late outbreaks
    if level == "distrital":
        start_se = min(start_se, max_se - 14)

    rt_current = None
    rt_ci95 = None
    rt_se = last_cons_se

    for t in range(1, max_se + 1):
        s0 = max(1, t - tau + 1)
        i_sum = sum(series[s] for s in range(s0, t + 1))
        lam_sum = sum(lam[s] for s in range(s0, t + 1))
        a_post = prior_shape + i_sum
        b_post = prior_rate + lam_sum
        post_by_se[t] = (a_post, b_post)

        if t < start_se:
            continue

        if lam_sum < 0.8 and i_sum == 0:
            weekly_rows.append([t, series[t], None, None, None])
            continue

        r_med = round(gamma_quantile(0.5, a_post, b_post), 2)
        r_lo = round(gamma_quantile(0.025, a_post, b_post), 2)
        r_hi = round(gamma_quantile(0.975, a_post, b_post), 2)
        weekly_rows.append([t, series[t], r_med, r_lo, r_hi])

        if t == last_cons_se:
            rt_current = r_med
            rt_ci95 = [r_lo, r_hi]

    if rt_current is None:
        a_c, b_c = post_by_se[last_cons_se]
        rt_current = round(gamma_quantile(0.5, a_c, b_c), 2)
        rt_ci95 = [
            round(gamma_quantile(0.025, a_c, b_c), 2),
            round(gamma_quantile(0.975, a_c, b_c), 2),
        ]

    # 3. Smoothed 4-week growth rate & doubling time (using last 6 consolidated weeks)
    early_2w = 0.5 * (series[last_cons_se - 5] + series[last_cons_se - 4])
    late_2w = 0.5 * (series[last_cons_se - 1] + series[last_cons_se])
    if early_2w > 0.5:
        growth_pct_4w = round(((late_2w - early_2w) / early_2w) * 100.0, 1)
    elif late_2w > 0:
        growth_pct_4w = 100.0
    else:
        growth_pct_4w = 0.0

    doubling_time_wk: float | None = None
    if late_2w > early_2w and early_2w >= 1.0:
        ratio = late_2w / early_2w
        doubling_time_wk = round(4.0 * math.log(2.0) / math.log(ratio), 1)
        if doubling_time_wk > 52.0:
            doubling_time_wk = None

    # 4. Short-term Monte Carlo forecast anchored on last_cons_se (SE 48)
    # Horizons: SE 49 (nowcast), SE 50, SE 51, SE 52, SE 53
    a_base, b_base = post_by_se[last_cons_se]
    recent_5 = [series[last_cons_se - max_lag + 1 + i] for i in range(max_lag)]
    forecast_ses = list(range(last_cons_se + 1, max_se + FORECAST_HORIZON_AFTER_PROV + 1))
    n_h = len(forecast_ses)

    # Random-walk log-Rt volatility + mild negative-binomial overdispersion
    sigma_rt_step = 0.09 if level == "nacional" else (0.11 if level == "departamental" else 0.14)
    # Overdispersion shape (larger = closer to Poisson; smaller = wider intervals)
    disp_k = 45.0 if level == "nacional" else (25.0 if level == "departamental" else 14.0)

    buckets: list[list[float]] = [[] for _ in range(n_h)]

    for _ in range(mc_samples):
        rt_draw = rng.gammavariate(a_base, 1.0 / b_base)
        rt_draw = max(0.25, min(3.2, rt_draw))
        hist = list(recent_5)
        log_r = math.log(rt_draw)
        for h in range(n_h):
            if h > 0:
                # Growing uncertainty with horizon + tiny mean reversion toward 1.0
                log_r = 0.96 * log_r + rng.gauss(0.0, sigma_rt_step)
            r_h = max(0.2, min(3.5, math.exp(log_r)))
            # Weighted infectiousness from latest 5 weeks (newest at end)
            lam_h = (
                si_weights[0] * hist[-1]
                + si_weights[1] * hist[-2]
                + si_weights[2] * hist[-3]
                + si_weights[3] * hist[-4]
                + si_weights[4] * hist[-5]
            )
            mu = r_h * lam_h
            if mu > 0.0:
                # Gamma-Poisson mixture (Negative Binomial)
                lam_od = rng.gammavariate(disp_k, mu / disp_k)
                i_h = sample_poisson(lam_od, rng)
            else:
                i_h = 0
            buckets[h].append(float(i_h))
            hist.append(i_h)

    forecast_rows: list[dict[str, Any]] = []
    for h, se in enumerate(forecast_ses):
        vals = sorted(buckets[h])
        is_nc = se in PROVISIONAL_SES
        row: dict[str, Any] = {
            "se": se,
            "is_nowcast": is_nc,
            "p10": int(round(percentile_sorted(vals, 0.10))),
            "p50": int(round(percentile_sorted(vals, 0.50))),
            "p90": int(round(percentile_sorted(vals, 0.90))),
        }
        if is_nc:
            row["observed_provisional"] = series[se]
        forecast_rows.append(row)

    out: dict[str, Any] = {
        "label": label,
        "level": level,
        "departamento": departamento,
        "provincia": provincia,
        "ubigeo": ubigeo,
        "parent_scope": parent_scope,
        "total_cases_2026": int(total_cases),
        "se48_cases": int(series[last_cons_se]),
        "se49_cases_provisional": int(series[max_se]),
        "last_cons_cases": int(series[last_cons_se]),
        "last_prov_cases": int(series[max_se]),
        "pct_geo": round(pct_geo, 1),
        "data_series_kind": series_kind,
        "last_consolidated_se": last_cons_se,
        "rt_current": rt_current,
        "rt_ci95": rt_ci95,
        "rt_se": rt_se,
        "doubling_time_wk": doubling_time_wk,
        "growth_pct_4w": growth_pct_4w,
        "recent_cases": recent_5,
        "weekly": weekly_rows,
        "forecast": forecast_rows,
    }
    if climate_ctx is not None:
        out["climate_context"] = climate_ctx
    return out


def main() -> int:
    parser = argparse.ArgumentParser(description="Compute R_t & short-term dengue forecast 2026")
    parser.add_argument("--pretty", action="store_true", help="Pretty-print JSON output")
    parser.add_argument("--seed", type=int, default=20261221, help="Deterministic RNG seed")
    args = parser.parse_args()

    t0 = time.perf_counter()

    di_raw = json.load(DISTRITOS_INDEX_PATH.open("r", encoding="utf-8"))
    meta_di = di_raw["metadata"]
    distritos = di_raw["distritos"]
    climate_by_dep = load_climate_summary(CLIMATE_CACHE_PATH)

    si_weights = list(DEFAULT_SI_WEIGHTS)
    si_mean = sum(l * w for l, w in zip(DEFAULT_SI_LAGS, si_weights))
    rng = random.Random(args.seed)

    scopes: dict[str, dict[str, Any]] = {}

    # 1. National scope ("PERU", official notified series)
    max_data_se = int(meta_di.get("ultima_semana", 50))
    last_cons = max_data_se - 1
    global LAST_CONSOLIDATED_SE, PROVISIONAL_SES
    LAST_CONSOLIDATED_SE = last_cons
    PROVISIONAL_SES = [max_data_se]

    nat_series = [0] * (max_data_se + 1)
    for row in meta_di["nacional_semanal"]:
        se = int(row["se"])
        if 1 <= se <= max_data_se:
            nat_series[se] = int(row["notificados"])
    nat_total = sum(nat_series)
    nat_geo_pct = float(meta_di.get("pct_geo_nacional", 65.3))

    # Case-weighted national climate summary
    w_tm, w_rn, w_dt = 0.0, 0.0, 0.0
    tw_tm, tw_rn, tw_dt = 0.0, 0.0, 0.0
    deps_sem = meta_di["departamentos_semanal"]
    dep_totals: dict[str, int] = {}
    for dep_name, d_map in deps_sem.items():
        if "anual_only" in d_map:
            continue
        dtot = sum(int(v["notificados"]) for k, v in d_map.items() if k.isdigit())
        dep_totals[dep_name] = dtot
        ctx = climate_by_dep.get(dep_name.strip().upper())
        if not ctx:
            continue
        if ctx["tmean_recent_c"] is not None:
            w_tm += dtot * ctx["tmean_recent_c"]
            tw_tm += dtot
        if ctx["rain_14d_recent_mm"] is not None:
            w_rn += dtot * ctx["rain_14d_recent_mm"]
            tw_rn += dtot
        if ctx["tmean_delta_vs_inv_c"] is not None:
            w_dt += dtot * ctx["tmean_delta_vs_inv_c"]
            tw_dt += dtot

    peru_climate = {
        "tmean_recent_c": round(w_tm / tw_tm, 1) if tw_tm > 0 else None,
        "rain_14d_recent_mm": round(w_rn / tw_rn, 1) if tw_rn > 0 else None,
        "tmean_delta_vs_inv_c": round(w_dt / tw_dt, 1) if tw_dt > 0 else None,
    }

    scopes["PERU"] = compute_scope(
        nat_series,
        label="Perú (Nacional)",
        level="nacional",
        total_cases=nat_total,
        pct_geo=nat_geo_pct,
        series_kind="notificados",
        si_weights=si_weights,
        climate_ctx=peru_climate,
        mc_samples=2000,
        rng=rng,
        departamento=None,
        provincia=None,
        ubigeo=None,
        parent_scope=None,
        last_cons_se=last_cons,
    )

    # 1b. Metropolitan scopes: Lima Metropolitana (1501*) & Lima Metro + Callao (1501*|0701*)
    def _agg_districts(pred):
        ser = [0] * (max_data_se + 1)
        geo = 0
        tot = 0
        n_active = 0
        n_modeled = 0
        for d in distritos:
            if not pred(d):
                continue
            n_active += 1
            if d["casos"] >= MIN_DISTRICT_CASES:
                n_modeled += 1
            geo += int(d.get("geo_casos", 0))
            tot += int(d["casos"])
            for row in d.get("semanal", []):
                se = int(row[0])
                if 1 <= se <= max_data_se:
                    ser[se] += int(row[1])
        pct_g = (100.0 * geo / tot) if tot > 0 else 0.0
        return ser, tot, pct_g, n_active, n_modeled

    lm_ser, lm_tot, lm_pct_g, lm_act, lm_mod = _agg_districts(
        lambda d: d["ubigeo"].startswith("1501")
    )
    scopes["METRO:LIMA"] = compute_scope(
        lm_ser,
        label="Lima Metropolitana",
        level="metropolitano",
        total_cases=lm_tot,
        pct_geo=lm_pct_g,
        series_kind="mapeados",
        si_weights=si_weights,
        climate_ctx=climate_by_dep.get("LIMA"),
        mc_samples=1500,
        rng=rng,
        departamento="LIMA",
        provincia="LIMA",
        ubigeo=None,
        parent_scope="PERU",
        last_cons_se=last_cons,
    )
    scopes["METRO:LIMA"]["active_districts"] = lm_act
    scopes["METRO:LIMA"]["modeled_districts"] = lm_mod

    lmc_ser, lmc_tot, lmc_pct_g, lmc_act, lmc_mod = _agg_districts(
        lambda d: d["ubigeo"].startswith("1501") or d["ubigeo"].startswith("0701")
    )
    scopes["METRO:LIMA_CALLAO"] = compute_scope(
        lmc_ser,
        label="Lima Metropolitana + Callao",
        level="metropolitano",
        total_cases=lmc_tot,
        pct_geo=lmc_pct_g,
        series_kind="mapeados",
        si_weights=si_weights,
        climate_ctx=climate_by_dep.get("LIMA"),
        mc_samples=1500,
        rng=rng,
        departamento="LIMA",
        provincia=None,
        ubigeo=None,
        parent_scope="PERU",
        last_cons_se=last_cons,
    )
    scopes["METRO:LIMA_CALLAO"]["active_districts"] = lmc_act
    scopes["METRO:LIMA_CALLAO"]["modeled_districts"] = lmc_mod

    # 2. 22 active departments ("DEP:<DEPARTAMENTO>", official notified series)
    dep_count = 0
    for dep_name in sorted(deps_sem.keys()):
        d_map = deps_sem[dep_name]
        if "anual_only" in d_map:
            continue
        dep_series = [0] * (max_data_se + 1)
        geo_sum = 0
        map_sum = 0
        for k, v in d_map.items():
            if not k.isdigit():
                continue
            se = int(k)
            if 1 <= se <= max_data_se:
                dep_series[se] = int(v["notificados"])
                geo_sum += int(v.get("georreferenciados", 0))
                map_sum += int(v.get("mapeados", 0))
        dep_tot = sum(dep_series)
        if dep_tot <= 0:
            continue
        pct_geo = (100.0 * geo_sum / map_sum) if map_sum > 0 else 0.0
        dep_mod = sum(
            1
            for d in distritos
            if d["departamento"] == dep_name and d["casos"] >= MIN_DISTRICT_CASES
        )
        scopes[f"DEP:{dep_name}"] = compute_scope(
            dep_series,
            label=dep_name.title(),
            level="departamental",
            total_cases=dep_tot,
            pct_geo=pct_geo,
            series_kind="notificados",
            si_weights=si_weights,
            climate_ctx=climate_by_dep.get(dep_name.strip().upper()),
            mc_samples=1200,
            rng=rng,
            departamento=dep_name,
            provincia=None,
            ubigeo=None,
            parent_scope="PERU",
            last_cons_se=last_cons,
        )
        scopes[f"DEP:{dep_name}"]["modeled_districts"] = dep_mod
        dep_count += 1

    # 3. Districts with >= 15 cases in 2026 ("UBI:<UBIGEO>", mapped series)
    dist_count = 0
    for d in sorted(distritos, key=lambda x: -x["casos"]):
        if d["casos"] < MIN_DISTRICT_CASES:
            continue
        d_series = [0] * (max_data_se + 1)
        for row in d.get("semanal", []):
            se = int(row[0])
            if 1 <= se <= max_data_se:
                d_series[se] = int(row[1])  # mapped total
        ub = d["ubigeo"]
        if ub.startswith("1501"):
            parent = "METRO:LIMA"
        elif ub.startswith("0701"):
            parent = "DEP:CALLAO"
        else:
            parent = f"DEP:{d['departamento']}"
        scopes[f"UBI:{ub}"] = compute_scope(
            d_series,
            label=f"{d['distrito'].title()} ({d['departamento'].title()})",
            level="distrital",
            total_cases=int(d["casos"]),
            pct_geo=float(d["pct_geo"]),
            series_kind="mapeados",
            si_weights=si_weights,
            climate_ctx=None,  # inherits from department on frontend if desired
            mc_samples=350,
            rng=rng,
            departamento=d["departamento"],
            provincia=d["provincia"],
            ubigeo=ub,
            parent_scope=parent,
            last_cons_se=last_cons,
        )
        dist_count += 1

    elapsed_s = time.perf_counter() - t0

    payload: dict[str, Any] = {
        "metadata": {
            "schema_version": SCHEMA_VERSION,
            "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "anio": 2026,
            "last_data_se": max_data_se,
            "last_consolidated_se": last_cons,
            "provisional_ses": [max_data_se],
            "forecast_ses": list(range(last_cons + 1, max_data_se + FORECAST_HORIZON_AFTER_PROV + 1)),
            "serial_interval_weights": si_weights,
            "serial_interval_lags_wk": DEFAULT_SI_LAGS,
            "serial_interval_mean_wk": round(si_mean, 2),
            "prior_gamma": {"shape": PRIOR_SHAPE, "rate": PRIOR_RATE},
            "window_tau_wk": WINDOW_TAU,
            "weekly_tuple_fields": ["se", "cases", "rt", "rt_lo", "rt_hi"],
            "rt_method": "Cori/EpiEstim conjugado Gamma-Poisson (ventana deslizante 2 sem)",
            "forecast_method": (
                f"Ecuación de renovación Monte Carlo Gamma-Poisson "
                f"(anclada en SE {last_cons} consolidada; SE {max_data_se} nowcast provisional + SE {max_data_se + 1}–{max_data_se + FORECAST_HORIZON_AFTER_PROV})"
            ),
            "mc_samples": {"nacional": 2000, "metropolitano": 1500, "departamental": 1200, "distrital": 350},
            "min_district_cases": MIN_DISTRICT_CASES,
            "coverage": {"nacional": 1, "metropolitano": 2, "departments": dep_count, "districts": dist_count},
            "compute_time_s": round(elapsed_s, 3),
            "disclaimer": (
                f"Pronóstico probabilístico corto (+1 a +4 sem) basado exclusivamente en casos "
                f"notificados y dinámica reciente. SE {max_data_se} es provisional por rezago de notificación "
                f"(right-truncation). No predice fecha de pico ni escenarios >4-6 sem sin datos de "
                f"inmunidad por serotipo, ovitrampas ni movilidad humana."
            ),
        },
        "scopes": scopes,
    }

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    indent = 2 if args.pretty else None
    separators = (",", ": ") if args.pretty else (",", ":")
    with OUT_PATH.open("w", encoding="utf-8") as fh:
        json.dump(payload, fh, ensure_ascii=False, allow_nan=False, indent=indent, separators=separators)

    sz_kb = OUT_PATH.stat().st_size / 1024.0
    p = scopes["PERU"]
    print(f"=== Epi Forecast & R_t 2026 ===")
    print(f"Scopes: 1 nacional + 2 metro + {dep_count} deptos + {dist_count} distritos | time={elapsed_s:.3f}s")
    print(f"File: {OUT_PATH.name} ({sz_kb:.1f} KB raw)")
    print(f"PERU: Rt(SE {p['rt_se']})={p['rt_current']} {p['rt_ci95']} | growth_4w={p['growth_pct_4w']}% | doubling={p['doubling_time_wk']}w")
    for mk in ("METRO:LIMA", "METRO:LIMA_CALLAO"):
        ms = scopes[mk]
        print(f"  {mk:18s}: Rt={ms['rt_current']} {ms['rt_ci95']} | SE48={ms['se48_cases']} | SE49_prov={ms['se49_cases_provisional']} | growth_4w={ms['growth_pct_4w']}% | pct_geo={ms['pct_geo']}% | dists={ms['modeled_districts']}/{ms['active_districts']}")
    print(f"PERU forecast: {p['forecast']}")
    for dep in ("LA LIBERTAD", "LAMBAYEQUE", "PIURA", "LIMA"):
        ds = scopes.get(f"DEP:{dep}")
        if ds:
            print(f"  {dep:12s}: Rt={ds['rt_current']} {ds['rt_ci95']} | growth_4w={ds['growth_pct_4w']}% | SE50 p50={ds['forecast'][1]['p50']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
