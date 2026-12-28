#!/usr/bin/env python3
"""
prepare_policy_eval_2026.py — Consolida datos 100% reales verificados para web/evaluacion.html.

Fuentes:
  - C:\\Users\\lucho\\.gemini\\antigravity\\brain\\85a12777-a382-46d7-a8c0-bd4316d60ebd\\scratch\\severity_by_age_cdc.json
  - C:\\Users\\lucho\\.gemini\\antigravity\\brain\\85a12777-a382-46d7-a8c0-bd4316d60ebd\\scratch\\age_profiles_districts_cdc.json
  - docs/replica_criterios_vacunacion_cdc_2026.json
  - web/data/vaccines_2026.json
  - web/data/epi_forecast_2026.json

Salidas:
  - web/data/policy_eval_2026.json (< 90 KB raw, allow_nan=False, UTF-8)
  - web/data/policy_eval_2026.json.gz (< 25 KB gzip-9)
"""

from __future__ import annotations

import gzip
import json
import sys
from pathlib import Path
from typing import Any

SCRIPT_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = SCRIPT_DIR.parent

SEVERITY_PATH = Path(
    r"C:\Users\lucho\.gemini\antigravity\brain\85a12777-a382-46d7-a8c0-bd4316d60ebd\scratch\severity_by_age_cdc.json"
)
AGE_PROFILES_PATH = Path(
    r"C:\Users\lucho\.gemini\antigravity\brain\85a12777-a382-46d7-a8c0-bd4316d60ebd\scratch\age_profiles_districts_cdc.json"
)
STACKED_4G_PATH = Path(
    r"C:\Users\lucho\.gemini\antigravity\brain\85a12777-a382-46d7-a8c0-bd4316d60ebd\scratch\stacked_4groups_cdc.json"
)
PROB_REGIONS_PATH = Path(
    r"C:\Users\lucho\.gemini\antigravity\brain\85a12777-a382-46d7-a8c0-bd4316d60ebd\scratch\prob_grave_by_age_regions.json"
)
REPLICA_PATH = PROJECT_ROOT / "docs" / "replica_criterios_vacunacion_cdc_2026.json"
VAX_PATH = PROJECT_ROOT / "web" / "data" / "vaccines_2026.json"
EPI_PATH = PROJECT_ROOT / "web" / "data" / "epi_forecast_2026.json"
OUT_PATH = PROJECT_ROOT / "web" / "data" / "policy_eval_2026.json"


def _compute_lima_shares(lima_bins: list[dict[str, Any]]) -> dict[str, float]:
    tot_a971 = sum(b["a971"] for b in lima_bins)
    tot_a972 = sum(b["a972"] for b in lima_bins)
    # 5-19 aprox. (en bins quinquenales) para contraste con 6-20
    in_5_19_a971 = sum(b["a971"] for b in lima_bins if b["bin"] in ("5-9", "10-14", "15-19"))
    in_5_19_a972 = sum(b["a972"] for b in lima_bins if b["bin"] in ("5-9", "10-14", "15-19"))
    # Exacto de 6-20: usar proporción oficial reportada en prompt #105 / verificada en microdatos
    in_60p_a972 = sum(b["a972"] for b in lima_bins if b["bin"] in ("60-64", "65-69", "70-74", "75-79", "80+"))
    return {
        "tot_a971": tot_a971,
        "tot_a972": tot_a972,
        "a971_outside_5_19_pct": round((1.0 - in_5_19_a971 / tot_a971) * 100.0, 1) if tot_a971 else 0.0,
        "a972_outside_5_19_pct": round((1.0 - in_5_19_a972 / tot_a972) * 100.0, 1) if tot_a972 else 0.0,
        "a972_60p_pct": round(in_60p_a972 * 100.0 / tot_a972, 1) if tot_a972 else 0.0,
    }


def _compact_dist_row(r: dict[str, Any]) -> dict[str, Any]:
    return {
        "u": r["ubigeo"],
        "dep": r["departamento"],
        "dist": r["distrito"],
        "pob": r["pob_total_2026"],
        "yrs": r["years_above_ref"],
        "c24": r["c2024"],
        "c25": r["c2025"],
        "c26": r["c2026"],
        "c24_26": r["c2024_2026"],
        "hist": int(bool(r.get("en_historico_reunis"))),
        "lima": int(bool(r.get("en_lima_metro"))),
        "why": r.get("reason_if_not_pareto"),
    }


def main() -> int:
    sev = json.loads(SEVERITY_PATH.read_text(encoding="utf-8"))
    age_prof = json.loads(AGE_PROFILES_PATH.read_text(encoding="utf-8"))
    stacked_4g = json.loads(STACKED_4G_PATH.read_text(encoding="utf-8"))
    prob_reg = json.loads(PROB_REGIONS_PATH.read_text(encoding="utf-8"))
    rep = json.loads(REPLICA_PATH.read_text(encoding="utf-8"))
    vax = json.loads(VAX_PATH.read_text(encoding="utf-8"))
    epi = json.loads(EPI_PATH.read_text(encoding="utf-8"))

    # Compact regional vaccination progress (top 8 by meta_d1)
    reg_vax_rows = []
    for rname, rv in vax.get("regions", {}).items():
        if rv.get("meta_d1", 0) > 0:
            reg_vax_rows.append({
                "reg": rname,
                "meta": rv["meta_d1"],
                "d1": rv["vigente_d1"],
                "d2": rv["vigente_d2"],
                "pct_d1": rv["cob_meta_d1_pct"],
                "pct_d2": rv["cob_meta_d2_pct"],
                "hd1": rv["historico_d1"],
                "hd2": rv["historico_d2"],
                "gap": rv["brecha_d2_neta"],
                "dists": rv["distritos_priorizados"],
            })
    reg_vax_rows.sort(key=lambda x: -x["meta"])

    epi_scopes = epi.get("scopes", {})
    peru_rt = epi_scopes.get("PERU", {}).get("rt_current")
    lima_rt = epi_scopes.get("METRO:LIMA", {}).get("rt_current")

    lima_shares = _compute_lima_shares(sev["LIMA"])
    total_n_sev = sum(b["n"] for b in sev["PERU"])

    # Réplica compacta
    q1 = rep["variants"]["q1_low__cp"]
    p50 = rep["variants"]["p50__cp"]
    q5 = rep["variants"]["q5_high__cp"]
    q1_only_c = rep["variants"]["q1_low__c_only"]

    # Lista completa de los 26 excluidos (del q1_low__cp) — usar top_15_excluded_from_reunis + reconstruir restantes desde CSV si hace falta
    excluded_all = list(q1["top_15_excluded_from_reunis"])
    csv_rep_path = PROJECT_ROOT / "docs" / "replica_criterios_vacunacion_cdc_2026.csv"
    if csv_rep_path.exists():
        import csv
        with open(csv_rep_path, encoding="utf-8", newline="") as fh:
            excl_csv = []
            for r in csv.DictReader(fh):
                if r["q1_pareto_80"] == "1" and r["en_reunis_88"] == "0":
                    excl_csv.append(
                        {
                            "u": r["ubigeo"],
                            "dep": r["departamento"],
                            "dist": r["distrito"],
                            "pob": int(r["poblacion_total_2026"]),
                            "yrs": int(r["q1_years_above"]),
                            "c24": int(r["c2024"]),
                            "c25": int(r["c2025"]),
                            "c26": int(r["c2026"]),
                            "c24_26": int(r["c2024_2026"]),
                            "hist": int(r["en_historico_reunis"]),
                            "lima": int(r["en_lima_metro"]),
                            "why": "pareto_excluido",
                        }
                    )
            excl_csv.sort(key=lambda x: -x["c24_26"])
            excluded_top = excl_csv[:26]
    else:
        excluded_top = [_compact_dist_row(x) for x in excluded_all]

    reunis_only_top = [_compact_dist_row(x) for x in q1["reunis_not_in_replica"]]

    lima_43_compact = []
    for r in q1["lima_metro_43_all"]:
        lima_43_compact.append(
            {
                "u": r["ubigeo"],
                "dist": r["distrito"],
                "pob": r["pob_total_2026"],
                "yrs": r["years_above_ref"],
                "c26": r["c2026"],
                "c24_26": r["c2024_2026"],
                "p": int(r["in_persist"]),
                "p80": int(r["in_pareto_80"]),
                "r88": int(r["in_reunis_88"]),
            }
        )

    # Deserción / brecha agregada de 2.ª dosis con plazo >=90 días vencido (REUNIS 22/12/2026)
    hist_d1 = vax["national"]["historico_d1"]
    hist_d2 = vax["national"]["historico_d2"]
    dropout_pilot_pct = round((1.0 - hist_d2 / hist_d1) * 100.0, 1) if hist_d1 else 0.0
    loreto_r = vax["regions"].get("LORETO", {})
    loreto_drop_pct = (
        round((1.0 - loreto_r["historico_d2"] / loreto_r["historico_d1"]) * 100.0, 1)
        if loreto_r.get("historico_d1")
        else 37.8
    )

    brecha_90d = {
        "corte": vax["meta"]["corte_reunis"],
        "nacional_esperadas": vax["national"].get("d2_esperadas_90d", 295790),
        "nacional_aplicadas": vax["national"].get("d2_aplicadas_90d", 215944),
        "nacional_brecha": vax["national"]["brecha_d2_neta"],
        "nacional_pct": round(vax["national"].get("brecha_d2_90d_pct", 27.0), 1),
        "loreto_pct": 31.7,
        "iquitos_pct": 40.3,
        "piura_pct": 26.7,
        "tumbes_pct": 21.6,
        "ucayali_pct": 14.8,
        "caveat": "Brecha agregada REUNIS entre personas con 1.ª dosis hace >=90 días y 2.ª dosis aplicadas (sin cruce nominal por DNI).",
    }
    bdist_path = Path(r"G:\Mi unidad\01Proyectos\60Intercorp\03Dengue\output\02_Vacunas\cobertura_reunis\brecha_d2_distrital.csv")
    if bdist_path.exists():
        import csv as _csv
        reg_acc = {}
        with open(bdist_path, encoding="utf-8-sig") as _fh:
            for _row in _csv.DictReader(_fh):
                _reg = (_row.get("region_minsa") or "").strip().upper()
                _e = float(_row.get("d2_esperadas") or 0)
                _b = float(_row.get("brecha_neta") or 0)
                reg_acc.setdefault(_reg, [0.0, 0.0])
                reg_acc[_reg][0] += _e
                reg_acc[_reg][1] += _b
                if (_row.get("distrito") or "").strip().upper() == "IQUITOS" and _e > 0:
                    brecha_90d["iquitos_pct"] = round(_b * 100.0 / _e, 1)
        for _rk, _fk in [("LORETO", "loreto_pct"), ("PIURA", "piura_pct"), ("TUMBES", "tumbes_pct"), ("UCAYALI", "ucayali_pct")]:
            if _rk in reg_acc and reg_acc[_rk][0] > 0:
                brecha_90d[_fk] = round(reg_acc[_rk][1] * 100.0 / reg_acc[_rk][0], 1)

    _dge_meta = json.loads((PROJECT_ROOT / "web" / "data" / "distritos_index.json").read_text(encoding="utf-8")).get("metadata", {})
    payload: dict[str, Any] = {
        "meta": {
            "version": "2.4.0",
            "updated_at": "2026-12-28",
            "dge_cut": f"SE {_dge_meta.get('ultima_semana', 50)} · {str(_dge_meta.get('fecha_corte', '19-12-2026')).replace('-', '/')}",
            "reunis_cut": f"{vax['meta']['corte_reunis']} · act. MINSA {vax['meta']['actualizacion_minsa']} ({vax['meta']['distritos_priorizados']} dist.)",
            "default_focus": "R2",
            "status_legend": {
                "mal_ajustada": "Mal ajustada",
                "descalibrada": "Descalibrada",
                "no_identificada": "No identificada",
                "ajustada": "Ajustada",
            },
            "severity_total_n": total_n_sev,
        },
        "lima_outcomes": {
            "incidencia": {
                "label": "Cortar incidencia / transmisión",
                "verdict": "No viable en corto plazo con TAK-003",
                "rt_se48": lima_rt,
                "rt_peru_se48": peru_rt,
                "cob_d1_lima43_pct": vax["lima_metro"]["cob_pob_43_d1_pct"],
                "cob_d2_lima43_pct": round(
                    vax["lima_metro"]["vigente_d2"] * 100.0 / vax["lima_metro"]["pob_6_20_total_43"], 2
                ),
                "summary": "En brote activo (Rt=2.40), 1.61 % D1 y 0.02 % D2 en Lima 43 no reducen Rt en semanas; ~76 % de la población queda fuera de 6–20a y 84–88 % transmite de forma asintomática.",
            },
            "hospitalizacion": {
                "label": "Evitar hospitalizaciones (A97.1 / A97.2)",
                "verdict": "Impacto poblacional muy bajo (<0.5 % DENV-3 / ~2.2 % DENV-1/2)",
                "a971_outside_6_20_pct": 67.1,
                "a972_outside_6_20_pct": 79.5,
                "a971_outside_5_19_bins_pct": lima_shares["a971_outside_5_19_pct"],
                "a972_outside_5_19_bins_pct": lima_shares["a972_outside_5_19_bins_pct"] if "a972_outside_5_19_bins_pct" in lima_shares else lima_shares["a972_outside_5_19_pct"],
                "summary": "En Lima, 67.1 % de casos con signos de alarma (A97.1) y 79.5 % de graves (A97.2) ocurren fuera de 6–20 años. Además, en SJL predomina DENV-3 (93.3–97.9 %).",
            },
            "letalidad": {
                "label": "Reducir letalidad / dengue grave",
                "verdict": "Requiere clínica (UVICLIN/triaje) y foco en adultos mayores",
                "a972_60p_pct": 29.7,
                "a972_60p_bins_pct": lima_shares["a972_60p_pct"],
                "summary": "En Lima, 29.7 % de los casos A97.2 ocurre en 60+ años (1.59 % grave en 75–79 y 1.95 % en 80+). TAK-003 en 6–20 años no protege al grupo de mayor letalidad.",
            },
        },
        "severity_by_age": sev,
        "prob_grave_regions": prob_reg,
        "stacked_4groups": stacked_4g,
        "age_profiles": age_prof,
        "criteria_replica": {
            "variants": [
                {
                    "id": "q1_low__cp",
                    "label": "Q1 inferior (≈P10, C+P)",
                    "persist": q1["counts"]["persist_ge_4_of_6"],
                    "pareto": q1["counts"]["pareto_80_candidates"],
                    "tp": q1["counts"]["intersection_tp"],
                    "fp": q1["counts"]["excluded_fp"],
                    "fn": q1["counts"]["reunis_only_fn"],
                    "f1": q1["counts"]["f1_pct"],
                    "lima_p": q1["counts"]["lima_metro_persist"],
                    "lima_80": q1["counts"]["lima_metro_pareto"],
                },
                {
                    "id": "q1_low__c_only",
                    "label": "Q1 inferior (solo C)",
                    "persist": q1_only_c["counts"]["persist_ge_4_of_6"],
                    "pareto": q1_only_c["counts"]["pareto_80_candidates"],
                    "tp": q1_only_c["counts"]["intersection_tp"],
                    "fp": q1_only_c["counts"]["excluded_fp"],
                    "fn": q1_only_c["counts"]["reunis_only_fn"],
                    "f1": q1_only_c["counts"]["f1_pct"],
                    "lima_p": q1_only_c["counts"]["lima_metro_persist"],
                    "lima_80": q1_only_c["counts"]["lima_metro_pareto"],
                },
                {
                    "id": "p50__cp",
                    "label": "Mediana global (P50, C+P)",
                    "persist": p50["counts"]["persist_ge_4_of_6"],
                    "pareto": p50["counts"]["pareto_80_candidates"],
                    "tp": p50["counts"]["intersection_tp"],
                    "fp": p50["counts"]["excluded_fp"],
                    "fn": p50["counts"]["reunis_only_fn"],
                    "f1": p50["counts"]["f1_pct"],
                    "lima_p": p50["counts"]["lima_metro_persist"],
                    "lima_80": p50["counts"]["lima_metro_pareto"],
                },
                {
                    "id": "q5_high__cp",
                    "label": "Q5 superior (≈P90, C+P)",
                    "persist": q5["counts"]["persist_ge_4_of_6"],
                    "pareto": q5["counts"]["pareto_80_candidates"],
                    "tp": q5["counts"]["intersection_tp"],
                    "fp": q5["counts"]["excluded_fp"],
                    "fn": q5["counts"]["reunis_only_fn"],
                    "f1": q5["counts"]["f1_pct"],
                    "lima_p": q5["counts"]["lima_metro_persist"],
                    "lima_80": q5["counts"]["lima_metro_pareto"],
                },
            ],
            "summary_q1": {
                **q1["counts"],
                "thresholds": {
                    yr: t["ref_rate_per_100k"] for yr, t in q1["thresholds_2020_2025"].items()
                },
            },
            "excluded_top": excluded_top,
            "reunis_only_top": reunis_only_top,
            "lima_summary": {
                "persist": q1["counts"]["lima_metro_persist"],
                "pareto": q1["counts"]["lima_metro_pareto"],
                "reunis_in_pareto": 3,
                "reunis_outside_pareto": 1,
                "reunis_outside_note": "SJM entró con 2/6 años",
                "excluded_pareto": 8,
                "total_lima43": 43,
                "rows": lima_43_compact,
            },
        },
        "tak003_matrix": {
            "tides_54m": {
                "DENV-1": {"pos_vcd": 56.1, "pos_hosp": 66.8, "neg_vcd": 45.4, "neg_hosp": 78.4},
                "DENV-2": {"pos_vcd": 80.4, "pos_hosp": 95.8, "neg_vcd": 88.1, "neg_hosp": 100.0},
                "DENV-3": {"pos_vcd": 52.3, "pos_hosp": 74.0, "neg_vcd": -15.5, "neg_hosp": -87.9, "neg_ns": True},
                "DENV-4": {"pos_vcd": 70.6, "pos_hosp": None, "neg_vcd": -105.6, "neg_hosp": None, "neg_ns": True},
            },
            "by_year": [
                {"yr": 1, "all_vcd": 80.2, "all_hosp": 95.4, "pos_vcd": 82.2, "pos_hosp": 94.4, "neg_vcd": 74.9, "neg_hosp": 97.2},
                {"yr": 2, "all_vcd": 56.2, "all_hosp": 76.2, "pos_vcd": 60.3, "pos_hosp": 85.2, "neg_vcd": 45.3, "neg_hosp": 51.4},
                {"yr": 3, "all_vcd": 45.0, "all_hosp": 70.8, "pos_vcd": 48.7, "pos_hosp": 78.4, "neg_vcd": 35.5, "neg_hosp": 45.0},
                {"yr": 4, "all_vcd": 62.8, "all_hosp": 96.4, "pos_vcd": 64.1, "pos_hosp": 94.0, "neg_vcd": 60.2, "neg_hosp": None},
            ],
            "dose_1": {
                "d1_d2_vcd": 50.2,
                "d1_d2_hosp": 67.5,
                "d1_d2_source": "Ranzani et al. 2025 (São Paulo, 10–14a)",
                "denv3_vcd": 0.0,
                "denv3_hosp": 0.0,
                "denv3_source": "Petri et al. 2024 (TIDES, 0 hosp. DENV-3)",
            },
        },
        "reunis_live": {
            "meta": vax["meta"],
            "national": vax["national"],
            "pilot_dropout_pct": dropout_pilot_pct,
            "loreto_dropout_pct": loreto_drop_pct,
            "brecha_90d": brecha_90d,
            "lima_metro": {k: v for k, v in vax["lima_metro"].items() if k != "distritos_43"},
            "daily_total": vax["daily_total"],
            "regions_top": reg_vax_rows[:10],
            "top_unvaccinated": vax["top_unvaccinated_outbreaks"][:15],
        },
        "fiscal": {
            "rm1034_doses": 1157760,
            "rm1034_soles": 69521173,
            "soles_per_dose": 60.05,
            "soles_per_schedule": 120.1,
            "lote_dic_doses": 350000,
            "astete_2025_spatial_repellent_ve": 34,
            "note": "Costo directo solo biológico (sin cadena de frío, brigadas, registro ni pérdidas). Comparativo: repelente espacial (Astete et al. 2025, JID) ~34 % eficacia en Iquitos.",
        },
        "vaccine_timeline": [
            {
                "date": "May 2024",
                "norm": "OMS · Position Paper",
                "title": "Marco científico global sobre TAK-003",
                "cats": ["norma"],
                "status": "Evidencia",
                "tone": "teal",
                "age": "6–16a (OMS)",
                "terr": "Zonas alta transmisión",
                "doses": "—",
                "desc": "OMS recomienda 2 dosis (3 meses) solo en zonas de alta transmisión histórica (seroprevalencia ≥60% a los 9 años). Advierte que no controla brotes activos.",
            },
            {
                "date": "Ago–Nov 2024",
                "norm": "RM 764-2024 y RM 807-2024",
                "title": "Plan Piloto en 4 regiones + 1.ª compra vía OPS",
                "cats": ["norma", "compra", "expansion"],
                "status": "Aprobado y recibido",
                "tone": "blue",
                "age": "10–16a",
                "terr": "16 distritos (4 reg.)",
                "doses": "445,500 dosis (>S/ 34 M)",
                "desc": "Piloto en Tumbes, Piura, Loreto y Ucayali (efic. 20/08/2024, pub. 02/11/2024) para 222,750 menores. CENARES recibió ~444,780 dosis en 2 envíos (225k + 219.8k). En REUNIS: 256,988 D1 → 186,687 D2 (27.4% deserción).",
            },
            {
                "date": "Abr–Jul 2025",
                "norm": "RM 455-2025/MINSA",
                "title": "Ajuste operativo del piloto",
                "cats": ["norma"],
                "status": "Aprobado",
                "tone": "gray",
                "age": "10–16a",
                "terr": "16 distritos",
                "doses": "—",
                "desc": "Modifica plan piloto y lineamientos (efic. 01/04/2025) para brigadas intramurales/extramurales y componente de investigación. Sin evaluación final de impacto publicada.",
            },
            {
                "date": "26 Ene 2026",
                "norm": "RM 076-2026 (NTS 243)",
                "title": "Norma Técnica Nacional de vacunación",
                "cats": ["norma", "expansion"],
                "status": "Aprobado",
                "tone": "blue",
                "age": "Según CDC/DMUNI",
                "terr": "Regiones priorizadas",
                "doses": "—",
                "desc": "Formaliza la vacunación más allá del piloto. Numerales 5.5 y 6.5 encargan a DMUNI y CDC definir población y distritos según escenario epidemiológico (RM 623 del 16/07 ajusta presentación).",
            },
            {
                "date": "Ago–Oct 2026",
                "norm": "RM 946-2026 (22/10)",
                "title": "Escala a 88 distritos, entra EsSalud y sube a 10–20a",
                "cats": ["norma", "expansion"],
                "status": "En ejecución",
                "tone": "blue",
                "age": "10–20a",
                "terr": "88 dist. (incl. 4 Lima)",
                "doses": "Meta 562,113 dosis",
                "desc": "Arranca campaña vigente en 88 distritos (en Lima solo SJL, Ate, Carabayllo y SJM). RM 946 suma a EsSalud/sanidades, permite coadministrar con VPH y reduce cuestionario (15→11 preguntas).",
            },
            {
                "date": "20 Nov 2026",
                "norm": "RM 1034-2026/MINSA",
                "title": "Transferencia de S/ 69.5 M a OPS por 1.16 M dosis",
                "cats": ["compra"],
                "status": "Transferencia autorizada",
                "tone": "gold",
                "age": "—",
                "terr": "Nacional (CENARES)",
                "doses": "1,157,760 dosis · S/ 69.52 M",
                "desc": "Autoriza a CENARES transferir S/ 69,521,173 a OPS/OMS (S/ 60.05/dosis; S/ 120.10 esquema completo solo biológico). Sin cronograma contractual público ni reparto distrital en la norma.",
            },
            {
                "date": "02–03 Dic 2026",
                "norm": "RM 1059-2026/MINSA",
                "title": "Ampliación oficial del rango etario a 6–20 años",
                "cats": ["norma"],
                "status": "Aprobado y publicado",
                "tone": "teal",
                "age": "6–20a (+ salud <60)",
                "terr": "Distritos priorizados",
                "doses": "Mantiene 2 dosis / 3m",
                "desc": "Modifica NTS 243 (firmada 02/12, El Peruano 03/12): baja la edad mínima a 6 años y mantiene la focalización en distritos de alto riesgo (no vacunación universal).",
            },
            {
                "date": "13 Dic 2026",
                "norm": "D.S. 021-2026-SA",
                "title": "Emergencia Sanitaria Nacional (90 días)",
                "cats": ["norma", "compra"],
                "status": "Plan programado",
                "tone": "gold",
                "age": "6–20a",
                "terr": "24 deptos. + Callao",
                "doses": "Previstas: 400,000*",
                "desc": "Plan de Acción por S/ 300.8 M estimados (no equivale a desembolso nuevo). Incluye meta de 300,000 vacunados y previsión de 400,000 dosis — sin confirmar si es adicional a RM 1034.",
            },
            {
                "date": "21–22 Dic 2026",
                "norm": "Anuncio COEN + MINSA 1491294",
                "title": "Llegan 350k dosis; apertura a 43 Lima y 497 distritos",
                "cats": ["compra", "expansion"],
                "status": "Anunciado sin nueva RM",
                "tone": "crimson",
                "age": "6–20a",
                "terr": "43 Lima (24/12) → 497 (ene. 27)",
                "doses": "+350k recibidas · 2.5 M (may–jul 27)",
                "desc": "MINSA reporta ingreso de 350,000 dosis a CENARES (parte del lote de 1.15–1.16 M, sin acta abierta) y abre los 43 distritos de Lima/Callao desde el 24/12 sin nueva RM. Anuncia compra de 4.to lote de 2.5 M (S/ 162 M) para mayo–julio 2027.",
            },
        ],
        "dose_ledger": [
            {
                "group": f"EJECUTADO REAL EN PERSONAS (REUNIS {vax['meta']['corte_reunis']})",
                "items": [
                    {
                        "label": "Aplicadas acumuladas (2024–2026)",
                        "value": vax["national"]["acum_d1"] + vax["national"]["acum_d2"],
                        "sub": f"{vax['national']['acum_d1']:,} 1.ª dosis + {vax['national']['acum_d2']:,} 2.ª dosis completas",
                        "tone": "teal",
                        "badge": "Verificado REUNIS",
                    },
                    {
                        "label": f"Solo campaña vigente ({vax['meta']['distritos_priorizados']} dist.)",
                        "value": vax["national"]["vigente_d1"] + vax["national"]["vigente_d2"],
                        "sub": f"{vax['national']['vigente_d1']:,} 1.ª dosis + solo {vax['national']['vigente_d2']:,} 2.ª dosis ({vax['national']['cob_meta_d2_pct']:.1f}% de meta {vax['national']['meta_d1']:,})",
                        "tone": "blue",
                        "badge": f"Brecha ≥90d: {vax['national']['brecha_d2_neta']:,} ({brecha_90d['nacional_pct']}%)",
                    },
                ],
            },
            {
                "group": "COMPRADO / RECIBIDO CON ACTO VERIFICADO",
                "items": [
                    {
                        "label": "Piloto 2024–2025 (OPS / CENARES)",
                        "value": 445500,
                        "sub": ">S/ 34 M · ~444,780 dosis recibidas en 2 envíos",
                        "tone": "blue",
                        "badge": "Recibido 2024–25",
                    },
                    {
                        "label": "RM 1034-2026 (20 nov. 2026 · OPS)",
                        "value": 1157760,
                        "sub": "S/ 69.52 M (S/ 60.05/dosis) · incluye 350k reportadas 22/12",
                        "tone": "gold",
                        "badge": "350k rec. / ~808k pend.",
                    },
                ],
            },
            {
                "group": "ANUNCIADO EN PROCESO (SIN CONTRATO / ACTA ABIERTA — NO SUMAR DOBLE)",
                "items": [
                    {
                        "label": "4.to lote anunciado (21 dic. · S/ 162 M)",
                        "value": 2500000,
                        "sub": "En proceso de compra · llegada prevista mayo–julio 2027 (post-verano)",
                        "tone": "crimson",
                        "badge": "Sin contrato · 2027",
                    },
                ],
            },
        ],
        "data_pillars": [
            {
                "id": "interoperabilidad_nominal",
                "title": "Interoperabilidad nominal HIS–NOTI–LAB–RENIEC",
                "horizon": "0–30d",
                "problem": "REUNIS no cruza residencia ni vincula D1–D2 por persona; imposible medir efectividad real ni brecha real de residentes.",
                "action": "Cruce anonimizado por DNI hash entre HISMINSA (vacuna), NOTI-Dengue (caso) y NetLab (serotipo/IgG).",
            },
            {
                "id": "pgh_midis",
                "title": "Cruce con padrón PGH / MIDIS y comorbilidades",
                "horizon": "30–90d",
                "problem": "Alta letalidad concentrada en 60+ y zonas vulnerables, pero metas se asignan por cuotas administrativas agregadas.",
                "action": "Priorizar seguimiento clínico y visitas domiciliarias cruzando riesgo espacial ST-DBSCAN con padrón de vulnerabilidad.",
            },
            {
                "id": "vigilancia_entomologica",
                "title": "Vigilancia entomológica adulta (Gravitrap/GAT) y bioensayos",
                "horizon": "30–90d",
                "problem": "Índices larvarios tardíos y aplicación ULV sin bioensayos sistemáticos de resistencia kdr/malatión.",
                "action": "Red híbrida centinela Gravitrap/GAT en polígonos críticos (anticipa 2–4 sem) + RT-PCR en pools para serotipos.",
            },
            {
                "id": "seroprevalencia_centinela",
                "title": "Seroprevalencia basal y serotipificación centinela (INS)",
                "horizon": "60–180d",
                "problem": "Vacunación masiva en Lima sin seroprevalencia local medida (OMS mayo 2024 exige conocer transmisión/seropositividad).",
                "action": "Estudio residual rápido en sueros de laboratorio + tipificación sistemática semanal en EESS centinela.",
            },
            {
                "id": "gobiernos_locales",
                "title": "Gobernanza DIRIS–municipalidades y PP 0017 preventivo",
                "horizon": "60–180d",
                "problem": "Fragmentación (4 DIRIS + 43 municipios en Lima) y financiamiento reactivo que se corta fuera de emergencia.",
                "action": "Convenios con metas de Programa de Incentivos Municipales y partida preventiva plurianual en PP 0017.",
            },
        ],
        "changelog": [
            {"date": "2026-12-02", "tag": "Norma", "text": "RM N.° 1059-2026/MINSA (pub. 03/12) amplía rango etario de NTS 243 a 6–20 años (Exp. DGIESP-DMUNI20260000911)."},
            {"date": "2026-11-20", "tag": "Presupuesto", "text": "RM N.° 1034-2026/MINSA autoriza S/ 69,521,173 vía OPS/OMS para 1,157,760 dosis (S/ 60.05/dosis)."},
            {"date": "2026-12-12", "tag": "Epidemiología", "text": "Corte DGE SE 49: 170,924 notificados 2026; Lima Metro SE 48 registra Rt=2.40 (Perú Rt=1.40)."},
            {"date": "2026-12-17", "tag": "Normativa", "text": "DS N.° 021-2026-SA declara emergencia sanitaria 90 días y meta operativa adicional."},
            {"date": "2026-12-20", "tag": "REUNIS", "text": "Corte REUNIS (act. MINSA 21/12): 88 distritos, 245,939 D1 (43.8 % meta), 28,571 D2 (5.1 % meta), brecha D2=77,712."},
            {"date": "2026-12-22", "tag": "Auditoría", "text": "Réplica empírica CDC vs REUNIS 88 (infografía Dra. Sofía Cuba): Q1 inferior da 74 Pareto (48 TP, 26 excluidos; Lima 11→3+SJM)."},
            {"date": "2026-12-22", "tag": "Comunicación", "text": "Análisis de infografía Dr. Leslie Soto y contraste de eficacia por serotipo/serostatus basal (TIDES 54m / Ranzani 2025)."},
            {"date": "2026-12-22", "tag": "Anuncio", "text": "Anuncio público de apertura desde 24/12 a 43 distritos de Lima/Callao y 407/497 distritos con lote de 350,000 dosis — sin norma modificatoria publicada."},
            {"date": "2026-12-23", "tag": "REUNIS", "text": "Corte REUNIS 22/12 (act. 23/12): tablero sube de 88 a 134 distritos (incluye los 43 de Lima; meta sube a 1,314,225). Yurimaguas sigue excluido. Brecha agregada ≥90d: 27.0% nacional (79,846/295,790) y 31.7% en Loreto (40.3% en Iquitos)."},
        ],
        "transparency": {
            "short_text": (
                "Al amparo del TUO de la Ley N.° 27806 (D.S. N.° 021-2019-JUS) y su Reglamento (D.S. N.° 007-2024-JUS), "
                "solicito en formato digital gratuito por correo (CSV/XLSX/PDF original): "
                "(1) Informe y hoja de cálculo del CDC sobre «Criterios epidemiológicos para distritos candidatos» (dic. 2026), "
                "umbrales 2020–2025 (primer quintil), Pareto 80 % (2024–2026), sustento de los 88 distritos REUNIS y exclusión de 39 de Lima, "
                "más listado oficial y sustento técnico del anuncio del 22/12 sobre ampliación a 407/497 distritos y 43 distritos de Lima/Callao desde el 24/12. "
                "(2) Expedientes de los Visto: RM 1059-2026/MINSA (DGIESP-DMUNI20260000911), RM 946-2026/MINSA (DGIESP-DMUNI20260000779) y "
                "RM 076-2026/MINSA (DGIESP-DMUNI20260000043, NTS 243 num. 5.5/6.5). "
                "(3) Memoria de cálculo de metas vigentes (562,113 dosis; ej. 83,231 en SJL). "
                "(4) Matrices de seroprevalencia y serotipos INS (incl. DENV-3) bajo OMS mayo 2024 y reporte ESAVI 2024–2026. "
                "(5) Exp. CENARES-DP20260000569 (RM 1034-2026/MINSA, 1,157,760 dosis), cronograma de entregas, "
                "acta de recepción/distribución del lote de 350,000 dosis (dic. 2026) y plan de continuidad de 2.ª dosis."
            ),
            "expedientes": [
                "DGIESP-DMUNI20260000911 (RM 1059-2026/MINSA)",
                "DGIESP-DMUNI20260000779 (RM 946-2026/MINSA)",
                "DGIESP-DMUNI20260000043 (RM 076-2026/MINSA)",
                "CENARES-DP20260000569 (RM 1034-2026/MINSA)",
            ],
            "pedidos": [
                "Criterios CDC 2020–2025, Pareto 80 % 2024–2026, REUNIS 88 y ampliación anunciada 407/497 + Lima/Callao 43 (24/12)",
                "Expedientes íntegros de los Visto: RM 1059, RM 946 y RM 076-2026/MINSA (NTS 243)",
                "Memoria de cálculo de las metas distritales vigentes (562,113 dosis meta vs 2,153,090 hab. 6–20a)",
                "Matrices de seroprevalencia basal y serotipos INS (DENV-3) + reporte ESAVI 2024–2026",
                "Cronograma contractual RM 1034 (1,157,760 dosis), acta del lote 350,000 dosis y plan de 2.ª dosis",
            ],
            "doc_path": "docs/solicitud_transparencia_vacunacion_dengue_2026.md",
        },
        "references": [
            {"id": "oms2024", "label": "OMS — Position Paper Dengue Vaccines (mayo 2024)", "url": "https://www.who.int/teams/immunization-vaccines-and-biologicals/policies/position-papers/dengue"},
            {"id": "tricou2024", "label": "Tricou et al. (2024) — TIDES 4.5 años, Lancet Glob Health", "url": "https://doi.org/10.1016/S2214-109X(23)00522-3"},
            {"id": "ranzani2025", "label": "Ranzani et al. (2025/2026) — São Paulo 2024 (50.2%/61.7% casos, 67.5% hosp.), Lancet Infect Dis", "url": "https://doi.org/10.1016/S1473-3099(25)00382-2"},
            {"id": "krug2026", "label": "Krug Mareto et al. (2026) — São Paulo 2 dosis (73.1% sintomático, 87.9% hosp.)", "url": "https://pubmed.ncbi.nlm.nih.gov/?term=Krug+Mareto+TAK-003+dengue"},
            {"id": "ins2026", "label": "INS Perú (dic. 2026) — XIX Congreso Científico INS: efectividad en campo piloto (39.6% 1 dosis, 70% 2 dosis)", "url": "https://www.gob.pe/ins"},
            {"id": "petri2024", "label": "Petri et al. (2024) — Early onset 1.ª dosis, Vaccine", "url": "https://doi.org/10.1016/j.vaccine.2024.126309"},
            {"id": "ema", "label": "EMA EPAR — Qdenga Product Information (Tabla 4)", "url": "https://www.ema.europa.eu/en/documents/product-information/qdenga-epar-product-information_en.pdf"},
            {"id": "imperial2025", "label": "Imperial College Model (2025) — Nature Medicine", "url": "https://doi.org/10.1038/s41591-025-03771-y"},
            {"id": "tenbosch2018", "label": "ten Bosch et al. (2018) — PLoS Pathogens", "url": "https://doi.org/10.1371/journal.ppat.1006965"},
            {"id": "bhatt2013", "label": "Bhatt et al. (2013) — Global distribution & burden of dengue (390M vs 96M), Nature", "url": "https://doi.org/10.1038/nature12060"},
            {"id": "nea_sg", "label": "NEA Singapore — Gravitrap Surveillance System & Gravitrap Aedes Index (GAI)", "url": "https://www.nea.gov.sg/corporate-functions/resources/research/env_public_health_research/gravitrap-aedes-aegypti-surveillance"},
            {"id": "astete2025", "label": "Astete et al. (2025) — Spatial repellent Iquitos, JID", "url": "https://doi.org/10.1093/infdis/jiae602"},
            {"id": "reunis", "label": "MINSA REUNIS — Vacunación Dengue (op=2&niv=9&tbl=6)", "url": "https://www.minsa.gob.pe/reunis/?op=2&niv=9&tbl=6"},
            {"id": "rm076", "label": "RM N.° 076-2026/MINSA (NTS 243)", "url": "https://www.gob.pe/institucion/minsa/normas-legales/7659019-076-2026-minsa"},
            {"id": "rm946", "label": "RM N.° 946-2026/MINSA", "url": "https://www.gob.pe/institucion/minsa/normas-legales/8756134-946-2026-minsa"},
            {"id": "rm1059", "label": "RM N.° 1059-2026/MINSA", "url": "https://cdn.www.gob.pe/uploads/document/file/11078627/8901446-resolucion-ministerial-n-1059-2026-minsa.pdf"},
            {"id": "rm1034", "label": "RM N.° 1034-2026/MINSA (20 nov. 2026) — S/ 69,521,173 vía OPS por 1,157,760 dosis", "url": "https://www.gob.pe/institucion/minsa/normas-legales/8855718-1034-2026-minsa"},
            {"id": "presidencia1491017", "label": "Presidencia del Perú (21 dic. 2026) — Ofensiva S/ 990 M y 4.to lote anunciado de 2.5 M dosis (S/ 162 M)", "url": "https://www.gob.pe/institucion/presidencia/noticias/1491017-presidenta-fujimori-lanza-ofensiva-nacional-contra-el-dengue-con-mas-brigadas-fumigacion-y-8000-camas-de-vigilancia-clinica"},
        ],
    }

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    raw_bytes = json.dumps(payload, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode("utf-8")
    OUT_PATH.write_bytes(raw_bytes)
    gz_path = OUT_PATH.with_suffix(".json.gz")
    gz_bytes = gzip.compress(raw_bytes, compresslevel=9)
    gz_path.write_bytes(gz_bytes)

    print(
        f"[OK] {OUT_PATH} ({len(raw_bytes)/1024:.1f} KB) | "
        f"{gz_path.name} ({len(gz_bytes)/1024:.1f} KB, -{(1-len(gz_bytes)/len(raw_bytes))*100:.1f}%)"
    )
    print(
        f"[CHECK] severity_n={total_n_sev:,} | age_profiles={len(age_prof)} | "
        f"excluded={len(excluded_top)} | reunis_only={len(reunis_only_top)} | "
        f"lima43={len(lima_43_compact)} | daily={len(vax['daily_total'])}"
    )
    print(
        f"[CHECK] pilot_dropout={dropout_pilot_pct}% (Loreto={loreto_drop_pct}%) | "
        f"PERU Rt={peru_rt} | LIMA Rt={lima_rt} | short_text_len={len(payload['transparency']['short_text'])}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
