#!/usr/bin/env python3
"""
fetch_climate_2026.py — Descarga señales climáticas reales 2026 (Open-Meteo ERA5) por departamento.

Calcula para los 22 departamentos activos de `web/data/distritos_index.json` (centroide
ponderado por casos 2026) las series semanales SE 01–SE 49:
  - `tmean_c`: temperatura media semanal (°C)
  - `tmin_c`: temperatura mínima media semanal (°C)
  - `rain_7d_mm`: precipitación acumulada de la semana (mm)
  - `rain_14d_mm`: precipitación acumulada en ventana de 14 días (SE t-1 + SE t, mm)

Salida: `scripts/.cache/climate_2026_weekly.json` (solo Python stdlib).
"""

from __future__ import annotations

import json
import ssl
import sys
import urllib.request
from collections import defaultdict
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any

SCRIPT_DIR = Path(__file__).resolve().parent
INDEX_PATH = SCRIPT_DIR.parent / "web" / "data" / "distritos_index.json"
OUT_PATH = SCRIPT_DIR / ".cache" / "climate_2026_weekly.json"

ARCHIVE_URL = "https://archive-api.open-meteo.com/v1/archive"
USER_AGENT = "Mozilla/5.0 (compatible; DGE-Dengue-Heatmap-Research/1.0)"


def compute_dept_centroids(index_path: Path) -> list[dict[str, Any]]:
    idx = json.loads(index_path.read_text(encoding="utf-8"))
    agg: dict[str, dict[str, float]] = defaultdict(lambda: {"w": 0.0, "lat": 0.0, "lng": 0.0})
    for d in idx["distritos"]:
        dep = d["departamento"]
        w = float(d["casos"])
        agg[dep]["w"] += w
        agg[dep]["lat"] += d["lat"] * w
        agg[dep]["lng"] += d["lng"] * w

    out = []
    for dep in sorted(agg.keys()):
        w = agg[dep]["w"]
        out.append(
            {
                "departamento": dep,
                "lat": round(agg[dep]["lat"] / w, 4),
                "lng": round(agg[dep]["lng"] / w, 4),
                "casos": int(w),
            }
        )
    return out


def fetch_batch(centroids: list[dict[str, Any]], start: str, end: str) -> list[dict[str, Any]]:
    lats = ",".join(str(c["lat"]) for c in centroids)
    lngs = ",".join(str(c["lng"]) for c in centroids)
    url = (
        f"{ARCHIVE_URL}?latitude={lats}&longitude={lngs}"
        f"&start_date={start}&end_date={end}"
        f"&daily=temperature_2m_mean,temperature_2m_min,precipitation_sum"
        f"&timezone=America/Lima"
    )
    ctx = ssl.create_default_context()
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=45, context=ctx) as resp:
        payload = json.loads(resp.read().decode("utf-8"))
    return payload if isinstance(payload, list) else [payload]


def date_to_se_2026(d_str: str, max_se: int = 50) -> int | None:
    d = date.fromisoformat(d_str)
    se1_start = date(2026, 1, 4)
    if d < se1_start:
        return None
    se = (d - se1_start).days // 7 + 1
    return se if 1 <= se <= max_se else None


def main() -> int:
    di_meta = json.loads(INDEX_PATH.read_text(encoding="utf-8")).get("metadata", {})
    max_se = int(di_meta.get("ultima_semana", 50))
    semanas = di_meta.get("semanas") or []
    end = semanas[-1]["fin"] if semanas else "2026-12-19"
    centroids = compute_dept_centroids(INDEX_PATH)
    start = "2026-01-01"
    print(f"[INFO] Consultando Open-Meteo ERA5 para {len(centroids)} departamentos ({start}..{end}, SE 1..{max_se})...")
    items = fetch_batch(centroids, start, end)
    if len(items) != len(centroids):
        raise RuntimeError(f"Cantidad inesperada de respuestas: {len(items)} vs {len(centroids)}")

    departamentos_out: dict[str, dict[str, Any]] = {}
    for c, item in zip(centroids, items):
        dep = c["departamento"]
        daily = item.get("daily") or {}
        times = daily.get("time") or []
        tmeans = daily.get("temperature_2m_mean") or []
        tmins = daily.get("temperature_2m_min") or []
        rains = daily.get("precipitation_sum") or []

        # Mapear fecha -> valores diarios para ventana exacta 14 días
        day_rain: dict[str, float] = {}
        by_se: dict[int, dict[str, list[Any]]] = defaultdict(lambda: {"tm": [], "tn": [], "pr": [], "dates": []})
        for dt_s, tm, tn, pr in zip(times, tmeans, tmins, rains):
            pr_v = float(pr) if pr is not None else 0.0
            day_rain[dt_s] = pr_v
            se = date_to_se_2026(dt_s, max_se=max_se)
            if se is None:
                continue
            by_se[se]["dates"].append(dt_s)
            if tm is not None:
                by_se[se]["tm"].append(float(tm))
            if tn is not None:
                by_se[se]["tn"].append(float(tn))
            by_se[se]["pr"].append(pr_v)

        semanal: dict[str, dict[str, float]] = {}
        all_rain = sorted(day_rain.items())
        date_idx = {dt_s: i for i, (dt_s, _) in enumerate(all_rain)}

        for se in range(1, max_se + 1):
            bucket = by_se.get(se)
            if not bucket or not bucket["dates"]:
                continue
            end_dt = bucket["dates"][-1]
            ei = date_idx[end_dt]
            rain_14d = sum(val for _, val in all_rain[max(0, ei - 13) : ei + 1])
            tmean = sum(bucket["tm"]) / len(bucket["tm"]) if bucket["tm"] else 0.0
            tmin = sum(bucket["tn"]) / len(bucket["tn"]) if bucket["tn"] else 0.0
            rain_7d = sum(bucket["pr"])
            semanal[str(se)] = {
                "tmean_c": round(tmean, 2),
                "tmin_c": round(tmin, 2),
                "rain_7d_mm": round(rain_7d, 1),
                "rain_14d_mm": round(rain_14d, 1),
            }

        # Resumen anual del departamento
        vals = list(semanal.values())
        departamentos_out[dep] = {
            "lat": c["lat"],
            "lng": c["lng"],
            "tmean_anual_c": round(sum(v["tmean_c"] for v in vals) / len(vals), 2) if vals else None,
            "rain_total_mm": round(sum(v["rain_7d_mm"] for v in vals), 1) if vals else 0.0,
            "semanal": semanal,
        }

    result = {
        "metadata": {
            "source": "Open-Meteo Historical Weather API (ERA5 reanalysis)",
            "source_url": ARCHIVE_URL,
            "periodo": f"{start} al {end}",
            "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "departamentos_count": len(departamentos_out),
            "note": "Centroides departamentales ponderados por casos 2026. Ventana rain_14d_mm = suma de 14 días previos al cierre de cada SE.",
        },
        "departamentos": departamentos_out,
    }
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(
        json.dumps(result, ensure_ascii=False, indent=2, allow_nan=False),
        encoding="utf-8",
    )
    print(f"[OK] {OUT_PATH} ({OUT_PATH.stat().st_size/1024:.1f} KB) -> {len(departamentos_out)} departamentos × 49 SE")
    # Mostrar 5 regiones representativas
    for dep in ("LA LIBERTAD", "LAMBAYEQUE", "PIURA", "LIMA", "LORETO"):
        if dep in departamentos_out:
            d = departamentos_out[dep]
            se48 = d["semanal"].get("48", {})
            print(f"  {dep:12s}: Tmean_anual={d['tmean_anual_c']}°C rain_total={d['rain_total_mm']}mm | SE48={se48}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
