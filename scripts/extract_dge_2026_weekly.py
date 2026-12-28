#!/usr/bin/env python3
"""
extract_dge_2026_weekly.py — Extracción semanal en vivo 2026 (SE 00 + SE 01–SE 49).

Reutiliza sesiones Chrome headless + CDP persistentes por departamento (con N workers
paralelos corteses) para extraer todos los puntos georreferenciados, referenciales y
totales de cada `(departamento, SE)` desde:
  https://app7.dge.gob.pe/maps2/shiny_dengue_heatmap_web/

Calendario epidemiológico 2026 (domingo–sábado):
  - SE 00 (días previos): 2026-01-01 a 2026-01-03 (verificado para no perder casos)
  - SE 01: 2026-01-04 a 2026-01-10
  - ...
  - SE 49: 2026-12-06 a 2026-12-12

Caché reanudable en: `scripts/.cache/dge_2026_weekly/<DEPA>/SE_<NN>.json`.
"""

from __future__ import annotations

import argparse
import concurrent.futures
import json
import sys
import threading
import time
from datetime import date, timedelta
from pathlib import Path
from typing import Any

SCRIPT_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPT_DIR))
from extract_dge_2026 import (  # noqa: E402
    _dedupe_pts,
    close_browser,
    extract_dept_from_frames,
    find_browser,
    launch_browser_and_open,
    parse_info_ui,
)

DEFAULT_OUT_DIR = SCRIPT_DIR / ".cache" / "dge_2026_weekly"
DEFAULT_ANNUAL_DIR = SCRIPT_DIR / ".cache" / "dge_2026"

# Los 22 departamentos con puntos en el mapa 2026 (HUANCAVELICA, MOQUEGUA = 0; TACNA = 0 en mapa)
ACTIVE_DEPARTMENTS_2026 = [
    "LA LIBERTAD", "LAMBAYEQUE", "PIURA", "LIMA", "SAN MARTIN",
    "ANCASH", "LORETO", "UCAYALI", "TUMBES", "MADRE DE DIOS",
    "AMAZONAS", "JUNIN", "HUANUCO", "ICA", "PASCO",
    "CAJAMARCA", "CALLAO", "CUSCO", "AYACUCHO", "PUNO",
    "APURIMAC", "AREQUIPA",
]

_PRINT_LOCK = threading.Lock()


def log(msg: str) -> None:
    with _PRINT_LOCK:
        print(msg, flush=True)


def build_2026_weeks(include_se0: bool = True, max_se: int = 50) -> list[dict[str, Any]]:
    weeks: list[dict[str, Any]] = []
    if include_se0:
        weeks.append({"se": 0, "inicio": "2026-01-01", "fin": "2026-01-03", "expected_dias": 2})
    se1_start = date(2026, 1, 4)
    for se in range(1, max_se + 1):
        s = se1_start + timedelta(days=(se - 1) * 7)
        e = s + timedelta(days=6)
        weeks.append({"se": se, "inicio": s.isoformat(), "fin": e.isoformat(), "expected_dias": 6})
    return weeks


def query_week(
    cdp: Any,
    depa: str,
    wk: dict[str, Any],
    max_wait: float = 45.0,
) -> dict[str, Any]:
    s, e, se, exp_dias = wk["inicio"], wk["fin"], wk["se"], wk["expected_dias"]
    cdp.events.clear()
    cdp.eval_js(
        f"""
        (function() {{
          const d = [{json.dumps(s)}, {json.dumps(e)}];
          document.querySelectorAll('#fdate input').forEach((inp, i) => {{
            if (window.$ && $(inp).data('datepicker')) $(inp).bsDatepicker('update', d[i]);
            else inp.value = d[i];
            inp.dispatchEvent(new Event('change', {{ bubbles: true }}));
          }});
          Shiny.setInputValue('fdate', d);
          document.getElementById('run').click();
        }})()
        """
    )

    ws_frames: list[str] = []
    saw_heatmap = False
    saw_geo = False
    saw_info_update = False
    t0 = time.monotonic()
    last_ws = t0

    while time.monotonic() - t0 < max_wait:
        evs = cdp.pump_events(0.2)
        for ev in evs:
            if ev.get("method") != "Network.webSocketFrameReceived":
                continue
            payload = ev.get("params", {}).get("response", {}).get("payloadData", "")
            if payload.startswith('a["'):
                ws_frames.append(payload)
                last_ws = time.monotonic()
                if "addWebGLHeatmap" in payload:
                    saw_heatmap = True
                if "Puntos - Georreferenciado" in payload:
                    saw_geo = True
                if '"info_ui"' in payload:
                    saw_info_update = True
            elif payload.startswith("c["):
                raise RuntimeError(f"WebSocket cerrado: {payload}")

        idle_for = time.monotonic() - last_ws
        # Condición rápida: heatmap + info_ui listos y silencio breve
        if saw_heatmap and saw_info_update and idle_for > 0.9:
            break
        if saw_geo and saw_heatmap and idle_for > 1.2:
            break
        if len(ws_frames) >= 4 and idle_for > 3.2:
            break

    info_text = cdp.eval_js("document.getElementById('info_ui')?.innerText || ''") or ""
    info_meta = parse_info_ui(info_text)
    extracted = extract_dept_from_frames(ws_frames)
    if extracted["errors"]:
        raise RuntimeError(f"Error Shiny: {extracted['errors']}")
    if not ws_frames:
        raise RuntimeError("Sin frames WS")

    # Verificar que info_ui corresponde al periodo solicitado (evita leer respuesta previa)
    if info_meta["dias"] is not None and info_meta["dias"] != exp_dias:
        raise RuntimeError(f"info_ui desfasado: dias={info_meta['dias']} != {exp_dias}")

    geo_dedup = _dedupe_pts(extracted["geo_pts"])
    ref_dedup = _dedupe_pts(extracted["ref_pts"])
    extra_dedup = _dedupe_pts(extracted["extra_total_pts"])
    geo_sum = sum(p[2] for p in geo_dedup)

    # Verificar que no se perdió el frame de georreferenciados en semanas con volumen real
    if (info_meta["casos_georreferenciados"] or 0) > 2 and geo_sum == 0:
        raise RuntimeError(
            f"Faltan puntos geo (dge={info_meta['casos_georreferenciados']}, captured=0)"
        )

    return {
        "departamento": depa,
        "se": se,
        "inicio": s,
        "fin": e,
        "dias": info_meta["dias"],
        "casos_notificados": info_meta["casos_notificados"] or 0,
        "casos_georreferenciados": info_meta["casos_georreferenciados"] or 0,
        "raw_total_points_count": extracted["total_pts_raw_count"],
        "geo_cases_sum": geo_sum,
        "ref_cases_sum": sum(p[2] for p in ref_dedup),
        "extra_cases_sum": sum(p[2] for p in extra_dedup),
        "geo_pts": geo_dedup,
        "ref_pts": ref_dedup,
        "extra_total_pts": extra_dedup,
    }


def worker_run(
    worker_id: int,
    port: int,
    departments: list[str],
    weeks: list[dict[str, Any]],
    out_dir: Path,
    annual_dir: Path,
    force: bool,
    refresh_from: int | None,
    delay: float,
    browser_path: str,
) -> list[str]:
    failed: list[str] = []
    proc, cdp, tmp_profile = None, None, None
    current_depa: str | None = None

    try:
        for depa in departments:
            dep_dir = out_dir / depa.replace(" ", "_")
            dep_dir.mkdir(parents=True, exist_ok=True)
            todo = [
                wk for wk in weeks
                if force
                or (refresh_from is not None and wk["se"] >= refresh_from)
                or not (dep_dir / f"SE_{wk['se']:02d}.json").exists()
            ]
            if not todo:
                log(f"[W{worker_id}] {depa}: ya completo en caché.")
                continue

            t_dep = time.monotonic()
            dep_ok = 0
            dep_notif = 0
            dep_raw = 0
            for wk in todo:
                out_path = dep_dir / f"SE_{wk['se']:02d}.json"
                done = False
                for attempt in range(1, 4):
                    try:
                        if cdp is None:
                            proc, cdp, tmp_profile = launch_browser_and_open(browser_path, port)
                            current_depa = None
                        if current_depa != depa:
                            cdp.eval_js(
                                f"""
                                (function() {{
                                  document.getElementById('fdepa').selectize.setValue({json.dumps(depa)}, false);
                                  Shiny.setInputValue('fprov', '0');
                                  Shiny.setInputValue('fdist', '0');
                                }})()
                                """
                            )
                            cdp.pump_events(0.9)
                            current_depa = depa
                        res = query_week(cdp, depa, wk, max_wait=45.0)
                        out_path.write_text(
                            json.dumps(res, ensure_ascii=False, separators=(",", ":")),
                            encoding="utf-8",
                        )
                        dep_ok += 1
                        dep_notif += res["casos_notificados"]
                        dep_raw += res["raw_total_points_count"]
                        done = True
                        break
                    except Exception as exc:
                        log(f"[W{worker_id}] WARN {depa} SE{wk['se']:02d} (try {attempt}): {exc}")
                        close_browser(proc, cdp, tmp_profile)
                        proc, cdp, tmp_profile = None, None, None
                        current_depa = None
                        time.sleep(1.5)
                if not done:
                    failed.append(f"{depa}:SE{wk['se']:02d}")
                if delay > 0:
                    time.sleep(delay)

            # Resumen rápido del departamento vs anual
            sum_notif = 0
            sum_raw = 0
            for wk in weeks:
                p = dep_dir / f"SE_{wk['se']:02d}.json"
                if p.exists():
                    j = json.loads(p.read_text(encoding="utf-8"))
                    sum_notif += j.get("casos_notificados", 0)
                    sum_raw += j.get("raw_total_points_count", 0)
            ann_p = annual_dir / f"{depa.replace(' ', '_')}.json"
            ann_info = ""
            if ann_p.exists():
                ann = json.loads(ann_p.read_text(encoding="utf-8"))
                ann_info = f" (anual={ann.get('casos_notificados')}, diff={sum_notif - (ann.get('casos_notificados') or 0)})"
            log(
                f"[W{worker_id}] OK {depa}: {dep_ok}/{len(todo)} sem | "
                f"sum_notif={sum_notif}{ann_info} | sum_raw={sum_raw} | {time.monotonic()-t_dep:.1f}s"
            )
    finally:
        close_browser(proc, cdp, tmp_profile)
    return failed


def main() -> int:
    parser = argparse.ArgumentParser(description="Extrae SE 00–SE N (2026) desde DGE Shiny.")
    parser.add_argument("--departments", help="Subconjunto separado por comas.")
    parser.add_argument("--max-se", type=int, default=50, help="Última semana epidemiológica a extraer (default 50).")
    parser.add_argument("--refresh-from", type=int, default=None, help="Re-extraer desde esta SE aunque exista en caché (para rezagos).")
    parser.add_argument("--workers", type=int, default=3)
    parser.add_argument("--base-port", type=int, default=9240)
    parser.add_argument("--delay", type=float, default=0.15)
    parser.add_argument("--force", action="store_true")
    parser.add_argument("--no-se0", action="store_true")
    parser.add_argument("--out-dir", type=Path, default=DEFAULT_OUT_DIR)
    args = parser.parse_args()

    deps = (
        [d.strip().upper() for d in args.departments.split(",") if d.strip()]
        if args.departments
        else list(ACTIVE_DEPARTMENTS_2026)
    )
    weeks = build_2026_weeks(include_se0=not args.no_se0, max_se=args.max_se)
    args.out_dir.mkdir(parents=True, exist_ok=True)
    browser_path = find_browser()

    n_workers = max(1, min(args.workers, len(deps)))
    # Distribución balanceada round-robin (lista ya viene ordenada de mayor a menor volumen)
    buckets: list[list[str]] = [[] for _ in range(n_workers)]
    for i, d in enumerate(deps):
        buckets[i % n_workers].append(d)

    log(f"[INFO] Iniciando extracción semanal 2026: {len(deps)} deptos × {len(weeks)} sem (max_se={args.max_se}, refresh_from={args.refresh_from}) | {n_workers} workers")
    t0 = time.monotonic()
    all_failed: list[str] = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=n_workers) as pool:
        futs = [
            pool.submit(
                worker_run,
                wid,
                args.base_port + wid,
                buckets[wid],
                weeks,
                args.out_dir,
                DEFAULT_ANNUAL_DIR,
                args.force,
                args.refresh_from,
                args.delay,
                browser_path,
            )
            for wid in range(n_workers)
        ]
        for f in futs:
            all_failed.extend(f.result())

    log(f"[DONE] Tiempo total: {(time.monotonic()-t0)/60:.1f} min | fallidos: {len(all_failed)}")
    if all_failed:
        log(f"[FAIL] {all_failed[:30]}")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
