#!/usr/bin/env python3
"""
extract_dge_2026.py — Extractor en vivo 2026 desde el Shiny Server público del CDC/DGE Perú.

Usa Chrome headless + CDP (`Network.webSocketFrameReceived`) para capturar los datos
exactos que transmite `https://app7.dge.gob.pe/maps2/shiny_dengue_heatmap_web/`
para los 25 departamentos del Perú (periodo 2026-01-01 a 2026-12-12, SE 49),
respetando pausas corteses entre departamentos, timeouts amplios y guardado incremental
en `scripts/.cache/dge_2026/<DEPA>.json` (reanudable).

Uso:
  python scripts/extract_dge_2026.py
  python scripts/extract_dge_2026.py --departments PIURA,TUMBES
  python scripts/extract_dge_2026.py --force
"""

from __future__ import annotations

import argparse
import json
import re
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from typing import Any

SCRIPT_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPT_DIR))
from cdp_client import SimpleCDPClient, get_page_ws_url  # noqa: E402

DGE_URL = "https://app7.dge.gob.pe/maps2/shiny_dengue_heatmap_web/"
DEFAULT_START = "2026-01-01"
DEFAULT_END = "2026-12-12"
DEFAULT_OUT_DIR = SCRIPT_DIR / ".cache" / "dge_2026"

ALL_DEPARTMENTS = [
    "AMAZONAS", "ANCASH", "APURIMAC", "AREQUIPA", "AYACUCHO",
    "CAJAMARCA", "CALLAO", "CUSCO", "HUANCAVELICA", "HUANUCO",
    "ICA", "JUNIN", "LA LIBERTAD", "LAMBAYEQUE", "LIMA",
    "LORETO", "MADRE DE DIOS", "MOQUEGUA", "PASCO", "PIURA",
    "PUNO", "SAN MARTIN", "TACNA", "TUMBES", "UCAYALI",
]

CHROME_CANDIDATES = [
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
]

_COINC_RE = re.compile(r"(\d+)")
_TOTAL_RE = re.compile(r"Total de casos notificados[^\d]*(\d+)", re.I)
_GEO_RE = re.compile(r"Coordenadas georreferenciadas[^\d]*(\d+)", re.I)
_DAYS_RE = re.compile(r"(\d+)\s*d[ií]as", re.I)


def find_browser() -> str:
    for p in CHROME_CANDIDATES:
        if Path(p).exists():
            return p
    raise FileNotFoundError("No se encontró Chrome/Edge en rutas estándar de Windows.")


def parse_coincidencias(val: Any) -> int:
    if isinstance(val, (int, float)):
        return max(1, int(val))
    m = _COINC_RE.search(str(val or ""))
    return max(1, int(m.group(1))) if m else 1


def parse_info_ui(text: str) -> dict[str, int | None]:
    total_m = _TOTAL_RE.search(text)
    geo_m = _GEO_RE.search(text)
    days_m = _DAYS_RE.search(text)
    no_cases = "no se reportaron casos" in text.lower()
    return {
        "casos_notificados": 0 if no_cases else (int(total_m.group(1)) if total_m else None),
        "casos_georreferenciados": 0 if no_cases else (int(geo_m.group(1)) if geo_m else None),
        "dias": int(days_m.group(1)) if days_m else None,
        "sin_casos": no_cases,
    }


def extract_dept_from_frames(ws_frames: list[str]) -> dict[str, Any]:
    """Extrae puntos georreferenciados, referenciales y conteo total de frames Shiny WS."""
    geo_pts: list[list[Any]] = []
    ref_pts: list[list[Any]] = []
    total_pts_count = 0
    total_pts_sample_raw: list[list[float]] = []
    errors: list[str] = []

    for raw in ws_frames:
        try:
            arr = json.loads(raw[1:])
        except json.JSONDecodeError:
            continue
        for m in arr:
            if "#0|m|" not in m:
                continue
            try:
                obj = json.loads(m.split("#0|m|", 1)[1])
            except json.JSONDecodeError:
                continue
            if "custom" in obj and "alert" in obj["custom"]:
                errors.append(str(obj["custom"]["alert"]))
            lc = obj.get("custom", {}).get("leaflet-calls", {})
            for c in lc.get("calls", []):
                if c.get("method") != "addCircleMarkers":
                    continue
                args = c.get("args", [])
                if len(args) < 5:
                    continue
                def _as_list(val: Any) -> list[Any]:
                    if isinstance(val, list):
                        return val
                    if val is None:
                        return []
                    return [val]

                lats = _as_list(args[0])
                lngs = _as_list(args[1])
                group = str(args[4] or "")
                labels = _as_list(args[10]) if len(args) > 10 else None

                if "Total" in group:
                    total_pts_count = len(lats)
                    if total_pts_count and not lats is None:
                        total_pts_sample_raw = [
                            [round(float(la), 5), round(float(lo), 5)]
                            for la, lo in zip(lats, lngs)
                            if la is not None and lo is not None
                        ]
                elif "Georreferenciado" in group:
                    geo_pts = []
                    for i, (la, lo) in enumerate(zip(lats, lngs)):
                        if la is None or lo is None:
                            continue
                        w = parse_coincidencias(labels[i]) if labels and i < len(labels) else 1
                        geo_pts.append([round(float(la), 5), round(float(lo), 5), w])
                elif "Referencial" in group:
                    ref_pts = []
                    for i, (la, lo) in enumerate(zip(lats, lngs)):
                        if la is None or lo is None:
                            continue
                        w = parse_coincidencias(labels[i]) if labels and i < len(labels) else 1
                        ref_pts.append([round(float(la), 5), round(float(lo), 5), w])

    # Detectar puntos en "Puntos - Total" que no figuren en Geo ni Ref (otros/sin subgrupo)
    extra_total_pts: list[list[Any]] = []
    if total_pts_count > 0:
        total_counts: dict[tuple[float, float], int] = {}
        for la, lo in total_pts_sample_raw:
            k = (round(float(la), 5), round(float(lo), 5))
            total_counts[k] = total_counts.get(k, 0) + 1
        covered: dict[tuple[float, float], int] = {}
        for la, lo, w in geo_pts:
            k = (round(float(la), 5), round(float(lo), 5))
            covered[k] = covered.get(k, 0) + int(w)
        for la, lo, w in ref_pts:
            k = (round(float(la), 5), round(float(lo), 5))
            covered[k] = covered.get(k, 0) + int(w)
        for k, cnt in total_counts.items():
            rem = cnt - covered.get(k, 0)
            if rem > 0:
                extra_total_pts.append([k[0], k[1], rem])

    return {
        "geo_pts": geo_pts,
        "ref_pts": ref_pts,
        "extra_total_pts": extra_total_pts,
        "total_pts_raw_count": total_pts_count,
        "errors": errors,
    }


def _dedupe_pts(pts: list[list[Any]]) -> list[list[Any]]:
    agg: dict[tuple[float, float], int] = {}
    for la, lo, w in pts:
        key = (round(float(la), 5), round(float(lo), 5))
        agg[key] = agg.get(key, 0) + int(w)
    return [[la, lo, w] for (la, lo), w in sorted(agg.items())]


def query_department_with_session(
    cdp: SimpleCDPClient,
    depa: str,
    start_date: str,
    end_date: str,
    max_wait: float = 90.0,
) -> dict[str, Any]:
    cdp.events.clear()
    # Limpiar info_ui previa vía JS no intrusivo para detectar cuándo llega la nueva respuesta
    old_info = cdp.eval_js("document.getElementById('info_ui')?.innerText || ''") or ""
    cdp.eval_js(
        f"""
        (function() {{
          const s = document.getElementById('fdepa').selectize;
          s.setValue({json.dumps(depa)}, false);
          const inputs = document.querySelectorAll('#fdate input');
          const d = [{json.dumps(start_date)}, {json.dumps(end_date)}];
          inputs.forEach((inp, i) => {{
            if (window.$ && $(inp).data('datepicker')) $(inp).bsDatepicker('update', d[i]);
            else inp.value = d[i];
            inp.dispatchEvent(new Event('change', {{ bubbles: true }}));
          }});
          Shiny.setInputValue('fprov', '0');
          Shiny.setInputValue('fdist', '0');
          Shiny.setInputValue('fdate', d);
          setTimeout(() => document.getElementById('run').click(), 350);
        }})()
        """
    )

    ws_frames: list[str] = []
    saw_marker_or_info = False
    saw_geo = False
    saw_heatmap = False
    t0 = time.monotonic()
    last_ws = t0

    while time.monotonic() - t0 < max_wait:
        evs = cdp.pump_events(0.8)
        for ev in evs:
            mname = ev.get("method")
            if mname == "Network.webSocketFrameReceived":
                payload = ev.get("params", {}).get("response", {}).get("payloadData", "")
                if payload.startswith('a["'):
                    ws_frames.append(payload)
                    last_ws = time.monotonic()
                    if "addCircleMarkers" in payload or "No se reportaron casos" in payload:
                        saw_marker_or_info = True
                    if "Puntos - Georreferenciado" in payload:
                        saw_geo = True
                    if "addWebGLHeatmap" in payload:
                        saw_heatmap = True
                elif payload.startswith("c["):
                    raise RuntimeError(f"WebSocket cerrado por el servidor: {payload}")
        # Esperar a que lleguen geo + heatmap (o sin casos) y no haya frames nuevos en 5s
        if (saw_geo and saw_heatmap or (saw_marker_or_info and saw_heatmap)) and (time.monotonic() - last_ws > 5.0):
            info_now = cdp.eval_js("document.getElementById('info_ui')?.innerText || ''") or ""
            if info_now.strip() and (
                info_now != old_info
                or "reportaron" in info_now.lower()
                or "últimos" in info_now.lower()
            ):
                info_check = parse_info_ui(info_now)
                if not info_check["casos_georreferenciados"] or saw_geo or (time.monotonic() - last_ws > 15.0):
                    break
            if time.monotonic() - last_ws > 15.0:
                break

    info_text = cdp.eval_js("document.getElementById('info_ui')?.innerText || ''") or ""
    info_meta = parse_info_ui(info_text)
    extracted = extract_dept_from_frames(ws_frames)
    if extracted["errors"]:
        raise RuntimeError(f"Error reportado por Shiny: {extracted['errors']}")
    if not ws_frames:
        raise RuntimeError("No se recibieron frames WebSocket para el departamento.")

    # Verificar que efectivamente obtuvimos info_ui o markers
    if info_meta["casos_notificados"] is None and extracted["total_pts_raw_count"] == 0:
        raise RuntimeError(f"Respuesta incompleta para {depa}: info_ui={info_text!r}")

    geo_dedup = _dedupe_pts(extracted["geo_pts"])
    ref_dedup = _dedupe_pts(extracted["ref_pts"])
    extra_dedup = _dedupe_pts(extracted["extra_total_pts"])

    return {
        "departamento": depa,
        "start_date": start_date,
        "end_date": end_date,
        "fetched_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "casos_notificados": info_meta["casos_notificados"],
        "casos_georreferenciados": info_meta["casos_georreferenciados"],
        "sin_casos": info_meta["sin_casos"],
        "dias": info_meta["dias"],
        "raw_total_points_count": extracted["total_pts_raw_count"],
        "geo_cases_sum": sum(p[2] for p in geo_dedup),
        "ref_cases_sum": sum(p[2] for p in ref_dedup),
        "extra_cases_sum": sum(p[2] for p in extra_dedup),
        "geo_unique_points": len(geo_dedup),
        "ref_unique_points": len(ref_dedup),
        "extra_unique_points": len(extra_dedup),
        "geo_pts": geo_dedup,  # [[lat5, lng5, weight], ...]
        "ref_pts": ref_dedup,  # [[lat5, lng5, weight], ...]
        "extra_total_pts": extra_dedup,  # [[lat5, lng5, weight], ...]
        "elapsed_s": round(time.monotonic() - t0, 1),
    }


def launch_browser_and_open(browser_path: str, port: int) -> tuple[subprocess.Popen[bytes], SimpleCDPClient, str]:
    tmp_profile = tempfile.mkdtemp(prefix="dge_2026_")
    proc = subprocess.Popen(
        [
            browser_path,
            "--headless=new",
            "--disable-gpu",
            "--no-sandbox",
            "--disable-dev-shm-usage",
            f"--remote-debugging-port={port}",
            f"--user-data-dir={tmp_profile}",
            "--window-size=1280,800",
            DGE_URL,
        ],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    for _ in range(40):
        try:
            ws_url = get_page_ws_url(port)
            break
        except Exception:
            time.sleep(0.3)
    else:
        proc.kill()
        raise RuntimeError("Chrome CDP no inició a tiempo.")

    cdp = SimpleCDPClient(ws_url, timeout=30)
    cdp.call("Network.enable", {"maxTotalBufferSize": 120_000_000, "maxResourceBufferSize": 40_000_000})
    cdp.call("Runtime.enable")

    for _ in range(50):
        ready = cdp.eval_js(
            "!!(document.getElementById('fdepa')?.selectize && "
            "Object.keys(document.getElementById('fdepa').selectize.options).length > 20)"
        )
        if ready:
            break
        cdp.pump_events(0.5)
    else:
        raise RuntimeError("La app Shiny no cargó las opciones de #fdepa a tiempo.")

    return proc, cdp, tmp_profile


def close_browser(proc: subprocess.Popen[bytes] | None, cdp: SimpleCDPClient | None, tmp_profile: str | None) -> None:
    if cdp:
        cdp.close()
    if proc:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except Exception:
            proc.kill()
    if tmp_profile:
        shutil.rmtree(tmp_profile, ignore_errors=True)


def main() -> int:
    parser = argparse.ArgumentParser(description="Extrae datos 2026 en vivo desde DGE Shiny vía Chrome CDP.")
    parser.add_argument("--departments", help="Lista separada por comas (default: los 25 departamentos).")
    parser.add_argument("--start-date", default=DEFAULT_START)
    parser.add_argument("--end-date", default=DEFAULT_END)
    parser.add_argument("--out-dir", type=Path, default=DEFAULT_OUT_DIR)
    parser.add_argument("--force", action="store_true", help="Re-extrae incluso si ya existe caché.")
    parser.add_argument("--port", type=int, default=9229)
    parser.add_argument("--delay", type=float, default=1.2, help="Pausa cortés entre departamentos (s).")
    parser.add_argument("--max-retries", type=int, default=2)
    args = parser.parse_args()

    args.out_dir.mkdir(parents=True, exist_ok=True)
    if args.departments:
        deps = [d.strip().upper() for d in args.departments.split(",") if d.strip()]
    else:
        deps = list(ALL_DEPARTMENTS)

    todo = []
    for d in deps:
        fname = d.replace(" ", "_") + ".json"
        if args.force or not (args.out_dir / fname).exists():
            todo.append(d)

    print(f"[INFO] Departamentos totales: {len(deps)} | pendientes: {len(todo)} | rango: {args.start_date}..{args.end_date}")
    if not todo:
        print("[OK] Todos los departamentos ya están en caché.")
        return 0

    browser_path = find_browser()
    proc, cdp, tmp_profile = None, None, None
    failed: list[str] = []

    try:
        for idx, depa in enumerate(todo, 1):
            fname = depa.replace(" ", "_") + ".json"
            out_path = args.out_dir / fname
            success = False
            for attempt in range(1, args.max_retries + 1):
                try:
                    if cdp is None:
                        print(f"[BROWSER] Iniciando sesión limpia en Chrome headless (puerto {args.port})...")
                        proc, cdp, tmp_profile = launch_browser_and_open(browser_path, args.port)
                    print(f"[{idx}/{len(todo)}] Extrayendo {depa} (intento {attempt})...", flush=True)
                    res = query_department_with_session(cdp, depa, args.start_date, args.end_date, max_wait=120.0)
                    out_path.write_text(json.dumps(res, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
                    print(
                        f"  [OK] {depa}: notif={res['casos_notificados']} | raw_pts={res['raw_total_points_count']} | "
                        f"geo={res['geo_cases_sum']} ({res['geo_unique_points']} u) | "
                        f"ref={res['ref_cases_sum']} ({res['ref_unique_points']} u) | {res['elapsed_s']}s",
                        flush=True,
                    )
                    success = True
                    break
                except Exception as exc:
                    print(f"  [WARN] {depa} intento {attempt} falló: {exc}", flush=True)
                    close_browser(proc, cdp, tmp_profile)
                    proc, cdp, tmp_profile = None, None, None
                    time.sleep(2.0)

            if not success:
                failed.append(depa)

            if idx < len(todo):
                time.sleep(args.delay)
    finally:
        close_browser(proc, cdp, tmp_profile)

    if failed:
        print(f"[FAIL] Departamentos pendientes con error: {failed}")
        return 1
    print("[DONE] Extracción 2026 completada para todos los departamentos solicitados.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
