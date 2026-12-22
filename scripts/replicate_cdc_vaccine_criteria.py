#!/usr/bin/env python3
"""
replicate_cdc_vaccine_criteria.py — Réplica empírica del algoritmo CDC/MINSA
(infografía de diciembre 2026) vs. los 88 distritos realmente priorizados en REUNIS.

Fuentes locales (Python 3.12 stdlib puro, 0 descargas):
  - Histórico 2020–2025: G:\\Mi unidad\\01Proyectos\\60Intercorp\\03Dengue\\05_VigEpi\\entradas\\datos_abiertos_vigilancia_dengue_2000_2025_0.csv
  - Casos 2026 (SE 01–49): web/data/distritos_index.json
  - Población 2026 (1,892 distritos): G:\\Mi unidad\\01Proyectos\\60Intercorp\\03Dengue\\output\\02_Vacunas\\cobertura_reunis\\poblacion_distrital_2026.csv
  - 88 priorizados REUNIS: web/data/vaccines_2026.json

Salidas:
  - docs/replica_criterios_vacunacion_cdc_2026.json
  - docs/replica_criterios_vacunacion_cdc_2026.csv
"""

from __future__ import annotations

import csv
import json
import math
import statistics
import sys
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

SCRIPT_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = SCRIPT_DIR.parent
DEFAULT_HIST_CSV = Path(
    r"G:\Mi unidad\01Proyectos\60Intercorp\03Dengue\05_VigEpi\entradas\datos_abiertos_vigilancia_dengue_2000_2025_0.csv"
)
DEFAULT_POB_CSV = Path(
    r"G:\Mi unidad\01Proyectos\60Intercorp\03Dengue\output\02_Vacunas\cobertura_reunis\poblacion_distrital_2026.csv"
)
DEFAULT_INDEX_2026 = PROJECT_ROOT / "web" / "data" / "distritos_index.json"
DEFAULT_VAX_JSON = PROJECT_ROOT / "web" / "data" / "vaccines_2026.json"
DEFAULT_OUT_DIR = PROJECT_ROOT / "docs"

HIST_YEARS = [2020, 2021, 2022, 2023, 2024, 2025]


def run_variant(
    name: str,
    quantile_mode: str,  # "q1_low" | "q5_high" | "p50"
    dx_mode: str,  # "cp" | "c_only"
    cases_by_ub_yr: dict[str, dict[int, int]],
    cases_2026: dict[str, int],
    pop_by_ub: dict[str, dict[str, Any]],
    reunis_88: set[str],
    lima43_ubs: set[str],
    all_reunis_info: dict[str, dict[str, Any]],
) -> dict[str, Any]:
    # Paso 1: distritos con pob > 10,000 y tasas por 100,000 hab. en 2020..2025
    eligible_ubs = [ub for ub, info in pop_by_ub.items() if info["poblacion_total"] > 10_000]
    thresholds: dict[str, dict[str, Any]] = {}

    for yr in HIST_YEARS:
        rates_pos = []
        for ub in eligible_ubs:
            c = cases_by_ub_yr.get(ub, {}).get(yr, 0)
            if c > 0:
                pop = pop_by_ub[ub]["poblacion_total"]
                rates_pos.append(c * 100_000.0 / pop)
        rates_pos.sort()
        n = len(rates_pos)
        q_size = max(1, math.ceil(n * 0.20))
        if quantile_mode == "q1_low":
            slice_vals = rates_pos[:q_size]
        elif quantile_mode == "q5_high":
            slice_vals = rates_pos[-q_size:]
        else:
            slice_vals = rates_pos
        ref = statistics.median(slice_vals) if slice_vals else 0.0
        thresholds[str(yr)] = {
            "n_pos_pob_gt_10k": n,
            "quintile_n": len(slice_vals),
            "ref_rate_per_100k": round(ref, 4),
            "min_pos": round(rates_pos[0], 4) if rates_pos else 0.0,
            "p50_pos": round(statistics.median(rates_pos), 4) if rates_pos else 0.0,
            "max_pos": round(rates_pos[-1], 4) if rates_pos else 0.0,
        }

    # Paso 2: contar cuántos años (2020..2025) cada distrito con pob > 10,000 supera la referencia
    years_above: dict[str, int] = {}
    years_above_list: dict[str, list[int]] = {}
    for ub in eligible_ubs:
        yrs_hit = []
        pop = pop_by_ub[ub]["poblacion_total"]
        for yr in HIST_YEARS:
            c = cases_by_ub_yr.get(ub, {}).get(yr, 0)
            rate = (c * 100_000.0 / pop) if c > 0 else 0.0
            if rate > thresholds[str(yr)]["ref_rate_per_100k"]:
                yrs_hit.append(yr)
        years_above[ub] = len(yrs_hit)
        years_above_list[ub] = yrs_hit

    persist_ubs = [ub for ub in eligible_ubs if years_above[ub] >= 4]

    # Paso 3: Criterio 3 — Pareto 80 % por casos acumulados 2024 + 2025 + 2026
    ranked = []
    for ub in persist_ubs:
        c24 = cases_by_ub_yr.get(ub, {}).get(2024, 0)
        c25 = cases_by_ub_yr.get(ub, {}).get(2025, 0)
        c26 = cases_2026.get(ub, 0)
        c24_26 = c24 + c25 + c26
        ranked.append((ub, c24_26, c24, c25, c26))
    ranked.sort(key=lambda x: (-x[1], x[0]))

    total_24_26_persist = sum(x[1] for x in ranked)
    pareto_ubs: list[str] = []
    pareto_detail: dict[str, dict[str, Any]] = {}
    cum = 0
    for rank_idx, (ub, c24_26, c24, c25, c26) in enumerate(ranked, 1):
        prev_share = (cum / total_24_26_persist) if total_24_26_persist else 0.0
        cum += c24_26
        cum_share = (cum / total_24_26_persist) if total_24_26_persist else 0.0
        in_pareto = prev_share < 0.80
        if in_pareto:
            pareto_ubs.append(ub)
        pareto_detail[ub] = {
            "rank_persist": rank_idx,
            "in_pareto_80": in_pareto,
            "c2024": c24,
            "c2025": c25,
            "c2026": c26,
            "c2024_2026": c24_26,
            "cum_share_pct": round(cum_share * 100.0, 2),
        }

    pareto_set = set(pareto_ubs)
    tp = sorted(pareto_set & reunis_88)
    fp = sorted(pareto_set - reunis_88)  # Cumplen regla pero EXCLUIDOS de REUNIS
    fn = sorted(reunis_88 - pareto_set)  # En REUNIS pero NO salen en la réplica

    prec = (len(tp) / len(pareto_set)) if pareto_set else 0.0
    rec = (len(tp) / len(reunis_88)) if reunis_88 else 0.0
    f1 = (2 * prec * rec / (prec + rec)) if (prec + rec) else 0.0
    jaccard = (len(tp) / len(pareto_set | reunis_88)) if (pareto_set | reunis_88) else 0.0

    def _dist_row(ub: str) -> dict[str, Any]:
        pi = pop_by_ub.get(ub, {"departamento": "", "provincia": "", "distrito": "", "poblacion_total": 0})
        pd = pareto_detail.get(ub)
        c24 = cases_by_ub_yr.get(ub, {}).get(2024, 0)
        c25 = cases_by_ub_yr.get(ub, {}).get(2025, 0)
        c26 = cases_2026.get(ub, 0)
        return {
            "ubigeo": ub,
            "departamento": pi["departamento"],
            "provincia": pi["provincia"],
            "distrito": pi["distrito"],
            "pob_total_2026": pi["poblacion_total"],
            "years_above_ref": years_above.get(ub, 0),
            "years_hit": years_above_list.get(ub, []),
            "c2024": c24,
            "c2025": c25,
            "c2026": c26,
            "c2024_2026": c24 + c25 + c26,
            "cum_share_pct": pd["cum_share_pct"] if pd else None,
            "rank_persist": pd["rank_persist"] if pd else None,
            "in_persist": ub in persist_ubs,
            "in_pareto_80": ub in pareto_set,
            "in_reunis_88": ub in reunis_88,
            "en_historico_reunis": bool(all_reunis_info.get(ub, {}).get("en_historico", False)),
            "en_lima_metro": ub in lima43_ubs,
            "reason_if_not_pareto": (
                None
                if ub in pareto_set
                else (
                    "pob<=10000"
                    if pop_by_ub.get(ub, {}).get("poblacion_total", 0) <= 10_000
                    else (f"persist={years_above.get(ub, 0)}<4" if ub not in persist_ubs else "fuera_pareto_80")
                )
            ),
        }

    excluded_sorted = sorted((_dist_row(u) for u in fp), key=lambda x: -x["c2024_2026"])
    reunis_not_in_replica = sorted((_dist_row(u) for u in fn), key=lambda x: -x["c2024_2026"])
    lima_rows = sorted((_dist_row(u) for u in lima43_ubs), key=lambda x: -x["c2024_2026"])
    lima_persist = [x for x in lima_rows if x["in_persist"]]
    lima_pareto = [x for x in lima_rows if x["in_pareto_80"]]

    return {
        "variant": name,
        "quantile_mode": quantile_mode,
        "dx_mode": dx_mode,
        "thresholds_2020_2025": thresholds,
        "counts": {
            "eligible_pob_gt_10k": len(eligible_ubs),
            "persist_ge_4_of_6": len(persist_ubs),
            "total_cases_2024_2026_persist": total_24_26_persist,
            "pareto_80_candidates": len(pareto_set),
            "reunis_actual": len(reunis_88),
            "intersection_tp": len(tp),
            "excluded_fp": len(fp),
            "reunis_only_fn": len(fn),
            "precision_pct": round(prec * 100.0, 1),
            "recall_pct": round(rec * 100.0, 1),
            "f1_pct": round(f1 * 100.0, 1),
            "jaccard_pct": round(jaccard * 100.0, 1),
            "lima_metro_persist": len(lima_persist),
            "lima_metro_pareto": len(lima_pareto),
            "lima_metro_reunis": len([x for x in lima_rows if x["in_reunis_88"]]),
        },
        "top_15_excluded_from_reunis": excluded_sorted[:15],
        "reunis_not_in_replica": reunis_not_in_replica,
        "lima_metro_43_persist_or_reunis": [x for x in lima_rows if x["in_persist"] or x["in_reunis_88"]],
        "lima_metro_43_all": lima_rows,
        "_sets": {
            "persist": set(persist_ubs),
            "pareto": pareto_set,
            "years_above": years_above,
            "pareto_detail": pareto_detail,
        },
    }


def main() -> int:
    # 1. Población distrital 2026 (1,892 distritos)
    pop_by_ub: dict[str, dict[str, Any]] = {}
    with open(DEFAULT_POB_CSV, encoding="utf-8-sig", newline="") as fh:
        for r in csv.DictReader(fh):
            ub = r["ubigeo"].strip().zfill(6)
            pop_by_ub[ub] = {
                "departamento": r["departamento"].strip().upper(),
                "provincia": r["provincia"].strip().upper(),
                "distrito": r["distrito"].strip().upper(),
                "poblacion_total": int(round(float(r["poblacion_total"]))),
                "pob_6_20_est": round(float(r["pob_6_20_est"])),
            }

    # 2. Casos históricos 2020–2025 (C+P y solo C)
    cases_cp: dict[str, dict[int, int]] = defaultdict(lambda: defaultdict(int))
    cases_c: dict[str, dict[int, int]] = defaultdict(lambda: defaultdict(int))
    rows_20_25 = 0
    with open(DEFAULT_HIST_CSV, encoding="utf-8", errors="replace", newline="") as fh:
        for r in csv.DictReader(fh):
            ano_s = (r.get("ano") or "").strip()
            if not ano_s.isdigit():
                continue
            ano = int(ano_s)
            if ano < 2020 or ano > 2025:
                continue
            ub_s = (r.get("ubigeo") or "").strip()
            if not ub_s.isdigit():
                continue
            ub = ub_s.zfill(6)
            rows_20_25 += 1
            cases_cp[ub][ano] += 1
            if (r.get("tipo_dx") or "").strip().upper() == "C":
                cases_c[ub][ano] += 1

    # 3. Casos 2026 (SE 01–49) y 88 priorizados REUNIS
    idx26 = json.loads(DEFAULT_INDEX_2026.read_text(encoding="utf-8"))
    cases_2026: dict[str, int] = {
        str(d["ubigeo"]).zfill(6): int(d["casos"]) for d in idx26["distritos"]
    }
    vax = json.loads(DEFAULT_VAX_JSON.read_text(encoding="utf-8"))
    all_reunis_info = vax["districts"]
    reunis_88 = set(all_reunis_info.keys())
    lima43_ubs = {x["ubigeo"].zfill(6) for x in vax["lima_metro"]["distritos_43"]}

    # 4. Correr matriz de sensibilidad (3 modos de referencia × 2 definiciones dx = 6 variantes)
    variants: list[dict[str, Any]] = []
    for qm in ("q1_low", "q5_high", "p50"):
        for dx_mode, cdict in (("cp", cases_cp), ("c_only", cases_c)):
            v = run_variant(
                f"{qm}__{dx_mode}",
                qm,
                dx_mode,
                cdict,
                cases_2026,
                pop_by_ub,
                reunis_88,
                lima43_ubs,
                all_reunis_info,
            )
            variants.append(v)

    print(f"[INFO] Pob distritos={len(pop_by_ub)} | Filas 2020-2025={rows_20_25:,} | Distritos 2026={len(cases_2026)} | REUNIS={len(reunis_88)}")
    print("\n=== RESUMEN DE SENSIBILIDAD ===")
    print(f"{'Variante':18s} {'Persist':>7s} {'Pareto':>6s} {'TP':>4s} {'FP(exc)':>7s} {'FN(Ronly)':>9s} {'Prec%':>6s} {'Rec%':>6s} {'F1%':>6s} {'Jacc%':>6s} {'LimaP':>6s} {'Lima80':>6s}")
    for v in variants:
        c = v["counts"]
        print(
            f"{v['variant']:18s} {c['persist_ge_4_of_6']:7d} {c['pareto_80_candidates']:6d} "
            f"{c['intersection_tp']:4d} {c['excluded_fp']:7d} {c['reunis_only_fn']:9d} "
            f"{c['precision_pct']:6.1f} {c['recall_pct']:6.1f} {c['f1_pct']:6.1f} {c['jaccard_pct']:6.1f} "
            f"{c['lima_metro_persist']:6d} {c['lima_metro_pareto']:6d}"
        )

    # Elegir mejor variante C+P por F1 para CSV principal (y conservar las 6 en JSON)
    cp_vars = [v for v in variants if v["dx_mode"] == "cp"]
    best_cp = max(cp_vars, key=lambda x: x["counts"]["f1_pct"])
    v_q1 = next(v for v in variants if v["variant"] == "q1_low__cp")
    v_q5 = next(v for v in variants if v["variant"] == "q5_high__cp")

    # Exportar CSV detallado con las columnas clave para ambas lecturas Q1 inferior y Q5 superior (C+P) + REUNIS + Lima 43
    out_csv = DEFAULT_OUT_DIR / "replica_criterios_vacunacion_cdc_2026.csv"
    out_json = DEFAULT_OUT_DIR / "replica_criterios_vacunacion_cdc_2026.json"
    DEFAULT_OUT_DIR.mkdir(parents=True, exist_ok=True)

    csv_ubs = sorted(
        set(v_q1["_sets"]["persist"])
        | set(v_q5["_sets"]["persist"])
        | reunis_88
        | lima43_ubs
    )
    fieldnames = [
        "ubigeo", "departamento", "provincia", "distrito", "poblacion_total_2026", "pob_6_20_est",
        "en_lima_metro", "en_reunis_88", "en_historico_reunis",
        "c2020", "c2021", "c2022", "c2023", "c2024", "c2025", "c2026", "c2024_2026",
        "q1_years_above", "q1_persist_ge4", "q1_pareto_80", "q1_cum_share_pct",
        "q5_years_above", "q5_persist_ge4", "q5_pareto_80", "q5_cum_share_pct",
    ]
    rows_out = []
    for ub in csv_ubs:
        pi = pop_by_ub.get(ub, {"departamento": "", "provincia": "", "distrito": "", "poblacion_total": 0, "pob_6_20_est": 0})
        c_yr = {yr: cases_cp.get(ub, {}).get(yr, 0) for yr in HIST_YEARS}
        c26 = cases_2026.get(ub, 0)
        q1_pd = v_q1["_sets"]["pareto_detail"].get(ub)
        q5_pd = v_q5["_sets"]["pareto_detail"].get(ub)
        rows_out.append({
            "ubigeo": ub,
            "departamento": pi["departamento"],
            "provincia": pi["provincia"],
            "distrito": pi["distrito"],
            "poblacion_total_2026": pi["poblacion_total"],
            "pob_6_20_est": pi["pob_6_20_est"],
            "en_lima_metro": int(ub in lima43_ubs),
            "en_reunis_88": int(ub in reunis_88),
            "en_historico_reunis": int(bool(all_reunis_info.get(ub, {}).get("en_historico", False))),
            "c2020": c_yr[2020],
            "c2021": c_yr[2021],
            "c2022": c_yr[2022],
            "c2023": c_yr[2023],
            "c2024": c_yr[2024],
            "c2025": c_yr[2025],
            "c2026": c26,
            "c2024_2026": c_yr[2024] + c_yr[2025] + c26,
            "q1_years_above": v_q1["_sets"]["years_above"].get(ub, 0),
            "q1_persist_ge4": int(ub in v_q1["_sets"]["persist"]),
            "q1_pareto_80": int(ub in v_q1["_sets"]["pareto"]),
            "q1_cum_share_pct": q1_pd["cum_share_pct"] if q1_pd else "",
            "q5_years_above": v_q5["_sets"]["years_above"].get(ub, 0),
            "q5_persist_ge4": int(ub in v_q5["_sets"]["persist"]),
            "q5_pareto_80": int(ub in v_q5["_sets"]["pareto"]),
            "q5_cum_share_pct": q5_pd["cum_share_pct"] if q5_pd else "",
        })
    rows_out.sort(key=lambda r: -r["c2024_2026"])

    with open(out_csv, "w", encoding="utf-8", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=fieldnames)
        w.writeheader()
        w.writerows(rows_out)

    # Limpiar _sets internos antes de guardar JSON
    clean_variants = {}
    for v in variants:
        cv = {k: val for k, val in v.items() if k != "_sets"}
        clean_variants[v["variant"]] = cv

    json_payload = {
        "metadata": {
            "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "hist_source": str(DEFAULT_HIST_CSV),
            "pob_source": str(DEFAULT_POB_CSV),
            "cases_2026_source": str(DEFAULT_INDEX_2026),
            "reunis_source": str(DEFAULT_VAX_JSON),
            "rows_2020_2025": rows_20_25,
            "pop_districts_total": len(pop_by_ub),
            "best_cp_variant_by_f1": best_cp["variant"],
            "note": (
                "Réplica empírica de la infografía de diciembre 2026 (criterio 2: persistencia >=4/6 años "
                "2020–2025 sobre mediana del primer quintil con pob>10,000 y tasa>0; criterio 3: Pareto 80% "
                "2024–2026). Incluye sensibilidad Q1 inferior (P10), Q5 superior/top 20% (P90) y P50, "
                "tanto para C+P como solo Confirmados (C)."
            ),
        },
        "variants": clean_variants,
    }
    out_json.write_text(json.dumps(json_payload, ensure_ascii=False, indent=2, allow_nan=False), encoding="utf-8")

    print(f"\n[OK] {out_csv} ({len(rows_out)} filas, {out_csv.stat().st_size/1024:.1f} KB)")
    print(f"[OK] {out_json} ({out_json.stat().st_size/1024:.1f} KB)")
    print(f"[BEST C+P BY F1]: {best_cp['variant']} -> F1={best_cp['counts']['f1_pct']}%, TP={best_cp['counts']['intersection_tp']}/{best_cp['counts']['pareto_80_candidates']} vs REUNIS {best_cp['counts']['reunis_actual']}")
    print("\n--- TOP 15 EXCLUIDOS (q1_low__cp) ---")
    for x in v_q1["top_15_excluded_from_reunis"][:10]:
        print(f"  {x['ubigeo']} {x['departamento']:12s} {x['distrito']:22s} c24_26={x['c2024_2026']:6d} (26:{x['c2026']:4d}) yrs={x['years_above_ref']} lima={int(x['en_lima_metro'])}")
    print("\n--- TOP 15 EXCLUIDOS (q5_high__cp) ---")
    for x in v_q5["top_15_excluded_from_reunis"][:10]:
        print(f"  {x['ubigeo']} {x['departamento']:12s} {x['distrito']:22s} c24_26={x['c2024_2026']:6d} (26:{x['c2026']:4d}) yrs={x['years_above_ref']} lima={int(x['en_lima_metro'])}")
    print("\n--- REUNIS NOT IN REPLICA (q1_low__cp) ---")
    for x in v_q1["reunis_not_in_replica"]:
        print(f"  {x['ubigeo']} {x['departamento']:12s} {x['distrito']:22s} c24_26={x['c2024_2026']:6d} yrs={x['years_above_ref']} hist={int(x['en_historico_reunis'])} reason={x['reason_if_not_pareto']}")
    print("\n--- LIMA METRO PERSIST/REUNIS (q1_low__cp) ---")
    for x in v_q1["lima_metro_43_persist_or_reunis"][:20]:
        print(f"  {x['ubigeo']} {x['distrito']:24s} c24_26={x['c2024_2026']:6d} (26:{x['c2026']:4d}) yrs={x['years_above_ref']} p80={int(x['in_pareto_80'])} reunis={int(x['in_reunis_88'])}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
