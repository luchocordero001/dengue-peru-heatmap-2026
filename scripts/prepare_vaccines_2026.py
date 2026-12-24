#!/usr/bin/env python3
"""
prepare_vaccines_2026.py — Integra datos reales de vacunación REUNIS (TAK-003 / Qdenga)
con el dataset epidemiológico DGE 2026 y `epi_forecast_2026.json`.

Fuentes (solo Python 3.12 stdlib):
  - `G:\\Mi unidad\\01Proyectos\\60Intercorp\\03Dengue\\output\\02_Vacunas\\cobertura_reunis\\`
  - `web/data/distritos_index.json`
  - `web/data/epi_forecast_2026.json`

Salidas:
  - `web/data/vaccines_2026.json` (< 150 KB raw, allow_nan=False, UTF-8)
  - `web/data/vaccines_2026.json.gz` (gzip nivel 9)
"""

from __future__ import annotations

import argparse
import csv
import gzip
import json
import sys
from collections import defaultdict
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any

SCRIPT_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = SCRIPT_DIR.parent
DEFAULT_REUNIS_DIR = Path(
    r"G:\Mi unidad\01Proyectos\60Intercorp\03Dengue\output\02_Vacunas\cobertura_reunis"
)
DEFAULT_INDEX_PATH = PROJECT_ROOT / "web" / "data" / "distritos_index.json"
DEFAULT_EPI_PATH = PROJECT_ROOT / "web" / "data" / "epi_forecast_2026.json"
DEFAULT_OUT_PATH = PROJECT_ROOT / "web" / "data" / "vaccines_2026.json"


def _int(val: Any) -> int:
    s = str(val or "").strip()
    if not s:
        return 0
    return int(round(float(s)))


def _float(val: Any) -> float:
    s = str(val or "").strip()
    if not s:
        return 0.0
    return float(s)


def _pct(num: float, den: float) -> float:
    return round((num * 100.0 / den), 2) if den > 0 else 0.0


def date_to_se_2026(d_str: str) -> int:
    """Calendario epidemiológico 2026 (domingo–sábado; SE 01 inicia 2026-01-04)."""
    d = date.fromisoformat(d_str)
    se1 = date(2026, 1, 4)
    if d < se1:
        return 0
    return (d - se1).days // 7 + 1


def load_csv(path: Path) -> list[dict[str, str]]:
    with open(path, encoding="utf-8-sig", newline="") as fh:
        return list(csv.DictReader(fh))


def main() -> int:
    parser = argparse.ArgumentParser(description="Genera web/data/vaccines_2026.json y .json.gz.")
    parser.add_argument("--reunis-dir", type=Path, default=DEFAULT_REUNIS_DIR)
    parser.add_argument("--index-path", type=Path, default=DEFAULT_INDEX_PATH)
    parser.add_argument("--epi-path", type=Path, default=DEFAULT_EPI_PATH)
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT_PATH)
    args = parser.parse_args()

    rdir = args.reunis_dir
    if not rdir.exists():
        raise FileNotFoundError(f"No existe el directorio REUNIS: {rdir}")

    # 1. Cargar datos DGE 2026 y Rt
    idx_data = json.loads(args.index_path.read_text(encoding="utf-8"))
    epi_data = json.loads(args.epi_path.read_text(encoding="utf-8"))
    epi_scopes = epi_data.get("scopes", {})

    dge_by_ub: dict[str, dict[str, Any]] = {}
    for d in idx_data.get("distritos", []):
        ub = str(d["ubigeo"]).zfill(6)
        se48 = 0
        for row in d.get("semanal", []):
            if row[0] == 48:
                se48 = int(row[1])
                break
        dge_by_ub[ub] = {
            "departamento": d["departamento"],
            "provincia": d["provincia"],
            "distrito": d["distrito"],
            "casos_2026": int(d["casos"]),
            "casos_se48": se48,
            "pct_geo": float(d.get("pct_geo", 0.0)),
        }

    def get_dge_metrics(ub: str) -> tuple[int, int, float | None, float]:
        sc = epi_scopes.get(f"UBI:{ub}")
        di = dge_by_ub.get(ub)
        casos_2026 = di["casos_2026"] if di else (int(sc["total_cases_2026"]) if sc else 0)
        casos_se48 = di["casos_se48"] if di else (int(sc["se48_cases"]) if sc else 0)
        rt_cur = sc.get("rt_current") if sc else None
        rt_val = round(float(rt_cur), 2) if isinstance(rt_cur, (int, float)) else None
        pct_geo = di["pct_geo"] if di else (float(sc.get("pct_geo", 0.0)) if sc else 0.0)
        return casos_2026, casos_se48, rt_val, round(pct_geo, 1)

    # 2. Cargar tablas REUNIS
    cob_rows = load_csv(rdir / "cobertura_distrital.csv")
    acum_rows = {r["ubigeo"].zfill(6): r for r in load_csv(rdir / "acumulado_distrital_6_20.csv")}
    brecha_rows = {r["ubigeo"].zfill(6): r for r in load_csv(rdir / "brecha_d2_distrital.csv")}
    daily_total_rows = load_csv(rdir / "serie_diaria_total.csv")
    daily_dist_rows = load_csv(rdir / "serie_diaria_distrital.csv")
    lima43_rows = load_csv(rdir / "Lima_43_distritos_contraste_REUNIS_2026-12-20.csv")
    stock_json = json.loads((rdir / "stock.json").read_text(encoding="utf-8"))
    brecha_json = json.loads((rdir / "brecha_d2.json").read_text(encoding="utf-8"))

    # Población total por ubigeo
    pob_total_by_ub: dict[str, int] = {}
    for r in load_csv(rdir / "poblacion_distrital_2026.csv"):
        pob_total_by_ub[r["ubigeo"].zfill(6)] = _int(r.get("poblacion_total"))

    # Riesgo de quiebre de stock regional al 15/01/2027
    quiebre_by_reg: dict[str, str] = {}
    proj_cov_path = rdir / "coberturas_distritos_2026-12-20_2027-01-15.csv"
    if proj_cov_path.exists():
        for r in load_csv(proj_cov_path):
            pf = (r.get("primer_faltante_regional") or "").strip()
            if pf:
                quiebre_by_reg[r["region_minsa"].strip()] = pf
    stock_quiebre_list = [
        {"region_minsa": reg, "primer_faltante": dt}
        for reg, dt in sorted(quiebre_by_reg.items(), key=lambda x: x[1])
    ]

    # 3. Agregar serie diaria distrital -> semanal (SE 31..51) + ritmo 14 días (últimos 14 días)
    corte_reunis = cob_rows[0]["corte"]
    actualizacion_minsa = cob_rows[0]["actualizacion_minsa"]
    last_dates = sorted({r["fecha"] for r in daily_total_rows})
    last14_set = set(last_dates[-14:])

    # ub -> {se: [d1_se, d2_se, last_acum_d1, last_acum_d2]}
    dist_se: dict[str, dict[int, list[int]]] = defaultdict(dict)
    dist_r14: dict[str, list[int]] = defaultdict(lambda: [0, 0])  # [d1_14d, d2_14d]
    # Ordenar cronológicamente para tomar acum_d1/d2 exacto al cierre de cada SE
    daily_dist_rows.sort(key=lambda r: (r["ubigeo"], r["fecha"]))
    for r in daily_dist_rows:
        ub = r["ubigeo"].zfill(6)
        dt_s = r["fecha"]
        d1 = _int(r["diarias_d1"])
        d2 = _int(r["diarias_d2"])
        ad1 = _int(r["acumuladas_d1"])
        ad2 = _int(r["acumuladas_d2"])
        if dt_s in last14_set:
            dist_r14[ub][0] += d1
            dist_r14[ub][1] += d2
        se = date_to_se_2026(dt_s)
        if se < 31:
            continue
        cur = dist_se[ub].get(se)
        if cur is None:
            dist_se[ub][se] = [d1, d2, ad1, ad2]
        else:
            cur[0] += d1
            cur[1] += d2
            cur[2] = ad1
            cur[3] = ad2

    # 4. Construir diccionario de 88 distritos priorizados
    districts: dict[str, dict[str, Any]] = {}
    regions_agg: dict[str, dict[str, Any]] = defaultdict(
        lambda: {
            "meta_d1": 0,
            "vigente_d1": 0,
            "vigente_d2": 0,
            "historico_d1": 0,
            "historico_d2": 0,
            "acum_d1": 0,
            "acum_d2": 0,
            "pob_6_20_est": 0.0,
            "brecha_d2_neta": 0,
            "distritos_priorizados": 0,
        }
    )

    sum_meta_d1 = 0
    sum_vig_d1 = 0
    sum_vig_d2 = 0
    sum_hist_d1 = 0
    sum_hist_d2 = 0
    sum_acum_d1 = 0
    sum_acum_d2 = 0
    sum_pob = 0.0
    superan_meta_d1 = 0
    hist_count = 0

    for r in sorted(cob_rows, key=lambda x: x["ubigeo"]):
        ub = r["ubigeo"].zfill(6)
        ac = acum_rows[ub]
        br = brecha_rows.get(ub, {})

        meta_d1 = _int(r["meta_d1"])
        vig_d1 = _int(r["dosis_d1"])
        vig_d2 = _int(r["dosis_d2"])
        hist_d1 = _int(ac.get("historico_d1"))
        hist_d2 = _int(ac.get("historico_d2"))
        acum_d1 = _int(ac["suma_d1"])
        acum_d2 = _int(ac["suma_d2"])
        en_hist = bool(_int(ac.get("en_historico")))
        pob_6_20 = round(_float(ac["pob_6_20_est"]), 1)
        pob_total = pob_total_by_ub.get(ub, 0)
        br_neta = _int(br.get("brecha_neta"))
        br_pct = round(_float(br.get("brecha_neta_pct")), 1)
        d1_sin3m = _int(br.get("d1_aun_sin_3_meses"))
        supera = bool(_int(r["supera_meta_d1"]))
        alerta_d2_gt_d1 = bool(_int(ac.get("alerta_d2_mayor_d1")))

        casos_2026, casos_se48, rt_cur, pct_geo = get_dge_metrics(ub)
        series_se = [
            [se, vals[0], vals[1], vals[2], vals[3]]
            for se, vals in sorted(dist_se.get(ub, {}).items())
        ]
        r14 = dist_r14.get(ub, [0, 0])

        region_minsa = r["region_minsa"].strip()
        dep = r["departamento"].strip()

        districts[ub] = {
            "ubigeo": ub,
            "departamento": dep,
            "region_minsa": region_minsa,
            "provincia": r["provincia"].strip(),
            "distrito": r["distrito"].strip(),
            "en_historico": en_hist,
            "meta_d1": meta_d1,
            "vigente_d1": vig_d1,
            "vigente_d2": vig_d2,
            "historico_d1": hist_d1,
            "historico_d2": hist_d2,
            "acum_d1": acum_d1,
            "acum_d2": acum_d2,
            "pob_6_20_est": round(pob_6_20),
            "pob_total": pob_total,
            "cob_meta_d1_pct": _pct(vig_d1, meta_d1),
            "cob_meta_d2_pct": _pct(vig_d2, meta_d1),
            "cob_pob_d1_pct": _pct(acum_d1, _float(ac["pob_6_20_est"])),
            "cob_pob_d2_pct": _pct(acum_d2, _float(ac["pob_6_20_est"])),
            "brecha_d2_neta": br_neta,
            "brecha_d2_pct": br_pct,
            "d1_sin_3_meses": d1_sin3m,
            "d1_ritmo_14d": round(r14[0] / 14.0, 1),
            "d2_ritmo_14d": round(r14[1] / 14.0, 1),
            "alerta_d2_mayor_d1": alerta_d2_gt_d1,
            "supera_meta_d1": supera,
            "casos_2026": casos_2026,
            "casos_se48": casos_se48,
            "rt_current": rt_cur,
            "pct_geo": pct_geo,
            "series_se": series_se,
        }

        reg = regions_agg[region_minsa]
        reg["meta_d1"] += meta_d1
        reg["vigente_d1"] += vig_d1
        reg["vigente_d2"] += vig_d2
        reg["historico_d1"] += hist_d1
        reg["historico_d2"] += hist_d2
        reg["acum_d1"] += acum_d1
        reg["acum_d2"] += acum_d2
        reg["pob_6_20_est"] += _float(ac["pob_6_20_est"])
        reg["brecha_d2_neta"] += br_neta
        reg["distritos_priorizados"] += 1

        sum_meta_d1 += meta_d1
        sum_vig_d1 += vig_d1
        sum_vig_d2 += vig_d2
        sum_hist_d1 += hist_d1
        sum_hist_d2 += hist_d2
        sum_acum_d1 += acum_d1
        sum_acum_d2 += acum_d2
        sum_pob += _float(ac["pob_6_20_est"])
        if supera:
            superan_meta_d1 += 1
        if en_hist:
            hist_count += 1

    # Finalizar regiones + alias "LIMA" -> "LIMA METROPOLITANA"
    regions: dict[str, dict[str, Any]] = {}
    for reg_name, ra in sorted(regions_agg.items()):
        regions[reg_name] = {
            "meta_d1": ra["meta_d1"],
            "vigente_d1": ra["vigente_d1"],
            "vigente_d2": ra["vigente_d2"],
            "historico_d1": ra["historico_d1"],
            "historico_d2": ra["historico_d2"],
            "acum_d1": ra["acum_d1"],
            "acum_d2": ra["acum_d2"],
            "pob_6_20_est": round(ra["pob_6_20_est"]),
            "cob_meta_d1_pct": _pct(ra["vigente_d1"], ra["meta_d1"]),
            "cob_meta_d2_pct": _pct(ra["vigente_d2"], ra["meta_d1"]),
            "cob_pob_d1_pct": _pct(ra["acum_d1"], ra["pob_6_20_est"]),
            "cob_pob_d2_pct": _pct(ra["acum_d2"], ra["pob_6_20_est"]),
            "brecha_d2_neta": ra["brecha_d2_neta"],
            "distritos_priorizados": ra["distritos_priorizados"],
        }
    if "LIMA METROPOLITANA" in regions and "LIMA" not in regions:
        regions["LIMA"] = {**regions["LIMA METROPOLITANA"], "alias_of": "LIMA METROPOLITANA"}

    # 5. Serie diaria total compacta (138 filas)
    daily_total: list[list[Any]] = []
    for r in daily_total_rows:
        daily_total.append(
            [
                r["fecha"],
                _int(r["diarias_d1"]),
                _int(r["diarias_d2"]),
                _int(r["acumuladas_d1"]),
                _int(r["acumuladas_d2"]),
                round(_float(r["cobertura_acum_6_20_d1_pct"]), 2),
                round(_float(r["cobertura_acum_6_20_d2_pct"]), 2),
            ]
        )

    # 6. Lima Metropolitana (43 distritos)
    distritos_43: list[dict[str, Any]] = []
    lima43_ubs: set[str] = set()
    pob_43_total = 0.0
    pob_43_prior = 0.0
    lima_meta_d1 = 0
    lima_vig_d1 = 0
    lima_vig_d2 = 0
    lima_prior_cnt = 0

    for r in lima43_rows:
        ub = r["UBIGEO"].zfill(6)
        lima43_ubs.add(ub)
        pob = _float(r["Población estimada de 6 a 20 años (2026)"])
        pob_43_total += pob
        prior = ub in districts
        meta_d1 = _int(r.get("Meta D1"))
        vig_d1 = _int(r.get("Dosis 1 vigentes"))
        vig_d2 = _int(r.get("Dosis 2 vigentes"))
        if prior:
            lima_prior_cnt += 1
            pob_43_prior += pob
            lima_meta_d1 += meta_d1
            lima_vig_d1 += vig_d1
            lima_vig_d2 += vig_d2
        casos_2026, casos_se48, rt_cur, pct_geo = get_dge_metrics(ub)
        distritos_43.append(
            {
                "ubigeo": ub,
                "distrito": r["Distrito de Lima Metropolitana"].strip(),
                "pob_6_20": round(pob),
                "priorizado": prior,
                "meta_d1": meta_d1,
                "vigente_d1": vig_d1,
                "vigente_d2": vig_d2,
                "cob_meta_d1_pct": _pct(vig_d1, meta_d1) if meta_d1 > 0 else 0.0,
                "cob_pob_d1_pct": _pct(vig_d1, pob),
                "cob_pob_d2_pct": _pct(vig_d2, pob),
                "casos_2026": casos_2026,
                "casos_se48": casos_se48,
                "rt_current": rt_cur,
                "pct_geo": pct_geo,
            }
        )
    distritos_43.sort(key=lambda x: (-x["casos_2026"], -x["casos_se48"], x["distrito"]))

    lima_metro = {
        "total_distritos": len(distritos_43),
        "priorizados": lima_prior_cnt,
        "sin_vacunacion": len(distritos_43) - lima_prior_cnt,
        "pob_6_20_total_43": round(pob_43_total),
        "pob_6_20_priorizados": round(pob_43_prior),
        "meta_d1": lima_meta_d1,
        "vigente_d1": lima_vig_d1,
        "vigente_d2": lima_vig_d2,
        "cob_meta_d1_pct": _pct(lima_vig_d1, lima_meta_d1),
        "cob_meta_d2_pct": _pct(lima_vig_d2, lima_meta_d1),
        "cob_pob_prior_d1_pct": _pct(lima_vig_d1, pob_43_prior),
        "cob_pob_prior_d2_pct": _pct(lima_vig_d2, pob_43_prior),
        "cob_pob_43_d1_pct": _pct(lima_vig_d1, pob_43_total),
        "distritos_43": distritos_43,
    }

    # 7. Top 25 distritos con brote 2026 NO priorizados en REUNIS
    unvac_candidates: list[dict[str, Any]] = []
    for ub, di in dge_by_ub.items():
        if ub in districts:
            continue
        casos_2026, casos_se48, rt_cur, pct_geo = get_dge_metrics(ub)
        unvac_candidates.append(
            {
                "ubigeo": ub,
                "departamento": di["departamento"],
                "provincia": di["provincia"],
                "distrito": di["distrito"],
                "casos_2026": casos_2026,
                "casos_se48": casos_se48,
                "rt_current": rt_cur,
                "pct_geo": pct_geo,
                "en_lima_metro": ub in lima43_ubs,
            }
        )
    unvac_candidates.sort(key=lambda x: (-x["casos_2026"], -x["casos_se48"], x["distrito"]))
    top_unvac = unvac_candidates[:25]

    # 8. Validar cuadre 100% exacto contra serie_diaria_total.csv
    last_tot = daily_total[-1]
    assert last_tot[3] == sum_acum_d1, f"acum_d1 mismatch: {last_tot[3]} != {sum_acum_d1}"
    assert last_tot[4] == sum_acum_d2, f"acum_d2 mismatch: {last_tot[4]} != {sum_acum_d2}"
    assert sum_hist_d1 + sum_vig_d1 == sum_acum_d1
    assert sum_hist_d2 + sum_vig_d2 == sum_acum_d2
    assert len(districts) >= 88, f"Expected >= 88 districts, got {len(districts)}"

    payload: dict[str, Any] = {
        "meta": {
            "vaccine": "TAK-003 (Qdenga, SISMED 54097)",
            "corte_reunis": corte_reunis,
            "actualizacion_minsa": actualizacion_minsa,
            "campana_inicio": "2026-08-05",
            "historico_periodo": "2024-11 a 2026-02",
            "distritos_priorizados": len(districts),
            "distritos_con_historico": hist_count,
            "fuente": "REUNIS MINSA (op=2&niv=9&tbl=6) + CENARES + Población MINSA/INEI 2026",
            "fuente_url": "https://www.minsa.gob.pe/reunis/?op=2&niv=9&tbl=6",
            "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "caveat": (
                "Cobertura contra metas usa solo campaña vigente (desde 05/08/2026) ÷ meta MINSA; "
                "cobertura contra población usa histórico + vigente ÷ pob. estimada 6–20 años. "
                "REUNIS contabiliza por lugar de aplicación (no residencia) y no vincula D1–D2 por persona."
            ),
        },
        "national": {
            "meta_d1": sum_meta_d1,
            "vigente_d1": sum_vig_d1,
            "vigente_d2": sum_vig_d2,
            "cob_meta_d1_pct": _pct(sum_vig_d1, sum_meta_d1),
            "cob_meta_d2_pct": _pct(sum_vig_d2, sum_meta_d1),
            "historico_d1": sum_hist_d1,
            "historico_d2": sum_hist_d2,
            "acum_d1": sum_acum_d1,
            "acum_d2": sum_acum_d2,
            "pob_6_20_est": round(sum_pob),
            "cob_pob_d1_pct": _pct(sum_acum_d1, sum_pob),
            "cob_pob_d2_pct": _pct(sum_acum_d2, sum_pob),
            "brecha_d2_neta": int(brecha_json["brecha_neta"]),
            "brecha_d2_positiva": int(brecha_json["brecha_positiva"]),
            "d2_esperadas_90d": int(brecha_json["d2_esperadas"]),
            "d2_aplicadas_90d": int(brecha_json["d2_aplicadas"]),
            "brecha_d2_90d_pct": _pct(int(brecha_json["brecha_neta"]), int(brecha_json["d2_esperadas"])),
            "d1_ritmo_14d": round(float(stock_json["ritmo_d1"]), 1),
            "d2_ritmo_14d": round(float(stock_json["ritmo_d2"]), 1),
            "stock_estimado": int(stock_json["estimado"]),
            "superan_meta_d1": superan_meta_d1,
            "stock_quiebre_regiones": stock_quiebre_list,
        },
        "daily_total": daily_total,
        "lima_metro": lima_metro,
        "regions": regions,
        "districts": districts,
        "top_unvaccinated_outbreaks": top_unvac,
    }

    args.out.parent.mkdir(parents=True, exist_ok=True)
    raw_text = json.dumps(payload, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    raw_bytes = raw_text.encode("utf-8")
    args.out.write_bytes(raw_bytes)

    gz_path = args.out.with_suffix(args.out.suffix + ".gz")
    gz_bytes = gzip.compress(raw_bytes, compresslevel=9)
    gz_path.write_bytes(gz_bytes)

    print(
        f"[OK] {args.out} ({len(raw_bytes)/1024:.1f} KB) | "
        f"{gz_path.name} ({len(gz_bytes)/1024:.1f} KB, -{(1-len(gz_bytes)/len(raw_bytes))*100:.1f}%)"
    )
    print(
        f"[CHECK 100%] corte={corte_reunis} | distritos={len(districts)} ({hist_count} c/hist) | "
        f"meta_d1={sum_meta_d1:,} | vig={sum_vig_d1:,}/{sum_vig_d2:,} ({_pct(sum_vig_d1, sum_meta_d1)}%/{_pct(sum_vig_d2, sum_meta_d1)}%) | "
        f"acum={sum_acum_d1:,}/{sum_acum_d2:,} ({_pct(sum_acum_d1, sum_pob)}%/{_pct(sum_acum_d2, sum_pob)}%)"
    )
    print(
        f"[INFO] daily_total={len(daily_total)} filas | lima43={lima_prior_cnt}/43 priorizados | "
        f"quiebre_regiones={stock_quiebre_list}"
    )
    print(
        f"[INFO] Top 5 sin vacunación: "
        + ", ".join(f"{x['distrito']} ({x['casos_2026']:,})" for x in top_unvac[:5])
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
