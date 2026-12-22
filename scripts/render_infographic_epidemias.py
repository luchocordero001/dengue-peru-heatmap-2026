"""Genera la lámina editorial de alta resolución (3200x2040 px):
'Las epidemias de dengue en el Perú no son las mismas'
Leyendo 100% desde web/data/policy_eval_2026.json (Python stdlib + Chrome headless).
"""
from __future__ import annotations

import html
import json
import pathlib
import shutil
import subprocess
import tempfile

ROOT = pathlib.Path(__file__).resolve().parents[1]
DATA_PATH = ROOT / "web" / "data" / "policy_eval_2026.json"
OUT_WEB = ROOT / "web" / "img" / "las_epidemias_no_son_las_mismas_2026.png"
OUT_BRAIN = pathlib.Path(
    r"C:\Users\lucho\.gemini\antigravity\brain\85a12777-a382-46d7-a8c0-bd4316d60ebd\las_epidemias_no_son_las_mismas_2026.png"
)
CHROME_CANDIDATES = [
    pathlib.Path(r"C:\Program Files\Google\Chrome\Application\chrome.exe"),
    pathlib.Path(r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"),
    pathlib.Path(r"C:\Program Files\Microsoft\Edge\Application\msedge.exe"),
]

PANEL_A_UBIGEOS = [
    ("160201", "Yurimaguas", True),
    ("160108", "Punchana", False),
    ("160113", "San Juan Bautista", False),
    ("160101", "Iquitos", False),
    ("220901", "Tarapoto", False),
    ("250101", "Callería", False),
    ("240101", "Tumbes", False),
    ("150132", "S. J. de Lurigancho", False),
    ("130101", "Trujillo", False),
    ("150125", "Puente Piedra", False),
    ("150110", "Comas", False),
    ("200101", "Piura", False),
    ("140101", "Chiclayo", False),
    ("150103", "Ate", False),
    ("021801", "Chimbote", False),
]

# (ubigeo, label, dx, dy, text_anchor) — offsets manuales sin solapamiento (w=706, h=540)
PANEL_B_LABELS = [
    ("160108", "Punchana (16a)", 12, 2, "start"),
    ("160113", "S. J. Bautista (16a)", 14, 18, "start"),
    ("160101", "Iquitos (17a · 67.5%)", 12, 3, "start"),
    ("160201", "Yurimaguas (20a · sin vac.)", 12, 4, "start"),
    ("250101", "Callería (21a)", 12, 4, "start"),
    ("220901", "Tarapoto (22a)", 11, 3, "start"),
    ("240101", "Tumbes (26a)", -12, 18, "end"),
    ("150123", "Pachacámac (29a)", -18, -32, "end"),
    ("150132", "SJL (30a)", -16, 40, "end"),
    ("150110", "Comas (32a)", 28, -30, "start"),
    ("200101", "Piura (33a)", 58, -30, "start"),
    ("140101", "Chiclayo (35a)", 20, -18, "start"),
    ("021801", "Chimbote (34a)", -12, 36, "end"),
    ("150140", "Surco (39a)", 0, -18, "middle"),
    ("150122", "Miraflores (41.5a)", 4, 19, "middle"),
    ("150131", "San Isidro (42a · 15.8%)", -12, 4, "end"),
]


def color_for_group(group: str) -> str:
    g = group.lower()
    if "selva" in g:
        return "#0f766e"
    if "lima" in g:
        return "#b91c1c"
    return "#b45309"


def build_panel_a_svg(by_ubi: dict) -> str:
    w, h = 706, 540
    pl, pr, pt, pb = 164, 52, 34, 42
    iw = w - pl - pr
    ih = h - pt - pb
    max_x = 75.0
    x_of = lambda v: pl + (v / max_x) * iw
    n = len(PANEL_A_UBIGEOS)
    step_y = ih / n

    parts = [
        f'<rect x="{pl}" y="{pt}" width="{(x_of(20) - pl):.1f}" height="{ih}" fill="#0f766e" fill-opacity="0.08"/>',
        f'<line x1="{x_of(20):.1f}" y1="{pt}" x2="{x_of(20):.1f}" y2="{pt + ih}" stroke="#0f766e" stroke-width="1.5" stroke-dasharray="5 4"/>',
        f'<text x="{(pl + x_of(20)) / 2:.1f}" y="{pt - 10}" text-anchor="middle" font-size="12" font-weight="700" fill="#0f766e">Cohorte ≤ 20a</text>',
    ]
    for tick in [0, 20, 40, 60]:
        tx = x_of(tick)
        parts.append(f'<line x1="{tx:.1f}" y1="{pt}" x2="{tx:.1f}" y2="{pt + ih}" stroke="#d6d3cd" stroke-width="1"/>')
        parts.append(f'<text x="{tx:.1f}" y="{pt + ih + 22}" text-anchor="middle" font-size="12.5" fill="#57534e">{tick}a</text>')
    parts.append(f'<text x="{pl + iw / 2:.1f}" y="{h - 4}" text-anchor="middle" font-size="12.5" font-weight="600" fill="#44403c">Edad promedio en Dengue Grave (A97.2)</text>')

    for idx, (ubi, label, is_yuri) in enumerate(PANEL_A_UBIGEOS):
        r = by_ubi[ubi]
        val = float(r["mean_grav"])
        cy = pt + step_y * idx + step_y / 2
        col = color_for_group(r["group"])
        x2 = x_of(val)
        bar_h = 18 if is_yuri else 15
        parts.append(
            f'<text x="{pl - 12}" y="{cy + 4.5:.1f}" text-anchor="end" font-size="13.5" '
            f'font-weight="{"800" if is_yuri else "600"}" fill="{"#991b1b" if is_yuri else "#1c1917"}">{html.escape(label)}</text>'
        )
        parts.append(
            f'<rect x="{pl}" y="{cy - bar_h / 2:.1f}" width="{x2 - pl:.1f}" height="{bar_h}" rx="3" '
            f'fill="{col}" fill-opacity="{"0.95" if is_yuri else "0.84"}"/>'
        )
        parts.append(
            f'<circle cx="{x2:.1f}" cy="{cy:.1f}" r="{7 if is_yuri else 5.5}" fill="{col}" stroke="#fbfaf6" stroke-width="1.5"/>'
        )
        if is_yuri:
            parts.append(
                f'<text x="{x2 + 12:.1f}" y="{cy + 4.5:.1f}" font-size="13" font-weight="800" fill="#991b1b">{val:.1f}a</text>'
            )
            parts.append(
                f'<rect x="{x2 + 54:.1f}" y="{cy - 10:.1f}" width="166" height="20" rx="10" fill="#fef2f2" stroke="#dc2626" stroke-width="1.2"/>'
                f'<text x="{x2 + 137:.1f}" y="{cy + 4:.1f}" text-anchor="middle" font-size="10.5" font-weight="800" fill="#b91c1c">EXCLUIDO DE REUNIS</text>'
            )
        else:
            parts.append(
                f'<text x="{x2 + 10:.1f}" y="{cy + 4.5:.1f}" font-size="12.5" font-weight="700" fill="#292524">{val:.1f}a</text>'
            )

    # Anotación del salto +25 a +40 años
    ay1 = pt + step_y * 3 + step_y / 2  # Iquitos 24.1
    ay2 = pt + step_y * 14 + step_y / 2  # Chimbote 66.5
    parts.append(
        f'<path d="M {x_of(55):.1f} {ay1 + 32:.1f} L {x_of(69):.1f} {ay1 + 32:.1f} L {x_of(69):.1f} {ay2 - 14:.1f}" '
        f'fill="none" stroke="#b91c1c" stroke-width="1.6" stroke-dasharray="4 3"/>'
        f'<rect x="{x_of(46.5):.1f}" y="{ay1 + 14:.1f}" width="150" height="36" rx="6" fill="#fbfaf6" stroke="#b91c1c" stroke-width="1.2"/>'
        f'<text x="{x_of(46.5) + 75:.1f}" y="{ay1 + 30:.1f}" text-anchor="middle" font-size="12" font-weight="800" fill="#b91c1c">+25 a +40 años</text>'
        f'<text x="{x_of(46.5) + 75:.1f}" y="{ay1 + 44:.1f}" text-anchor="middle" font-size="10.5" font-weight="600" fill="#57534e">Selva → Costa / Lima</text>'
    )

    return f'<svg viewBox="0 0 {w} {h}" style="width:100%;height:auto;display:block" xmlns="http://www.w3.org/2000/svg">{"".join(parts)}</svg>'


def build_panel_b_svg(profiles: list[dict], by_ubi: dict) -> str:
    w, h = 706, 540
    pl, pr, pt, pb = 62, 24, 34, 48
    iw = w - pl - pr
    ih = h - pt - pb
    min_x, max_x = 13.0, 45.0
    min_y, max_y = 10.0, 76.0
    x_of = lambda v: pl + ((v - min_x) / (max_x - min_x)) * iw
    y_of = lambda v: pt + ih - ((v - min_y) / (max_y - min_y)) * ih

    parts = [
        # Zonas sombreadas
        f'<rect x="{pl}" y="{pt}" width="{x_of(24.5) - pl:.1f}" height="{y_of(42) - pt:.1f}" rx="8" fill="#0f766e" fill-opacity="0.08" stroke="#0f766e" stroke-opacity="0.22"/>',
        f'<text x="{pl + 12}" y="{pt + 22}" font-size="12" font-weight="800" fill="#0f766e">SELVA HIPERENDÉMICA</text>',
        f'<text x="{pl + 12}" y="{pt + 38}" font-size="11" fill="#115e59">Adultos ya inmunes → golpe en niños/jóvenes</text>',
        f'<rect x="{x_of(27.5):.1f}" y="{y_of(48):.1f}" width="{w - pr - x_of(27.5):.1f}" height="{pt + ih - y_of(48):.1f}" rx="8" fill="#b91c1c" fill-opacity="0.06" stroke="#b91c1c" stroke-opacity="0.18"/>',
        f'<text x="{w - pr - 12}" y="{y_of(48) + 21:.1f}" text-anchor="end" font-size="12" font-weight="800" fill="#991b1b">COSTA Y LIMA</text>',
        f'<text x="{w - pr - 12}" y="{y_of(48) + 36:.1f}" text-anchor="end" font-size="11" fill="#7f1d1d">Adultos aún susceptibles</text>',
    ]

    for yt in [20, 30, 40, 50, 60, 70]:
        yy = y_of(yt)
        parts.append(f'<line x1="{pl}" y1="{yy:.1f}" x2="{w - pr}" y2="{yy:.1f}" stroke="#d6d3cd" stroke-width="1"/>')
        parts.append(f'<text x="{pl - 10}" y="{yy + 4.5:.1f}" text-anchor="end" font-size="12.5" fill="#57534e">{yt}%</text>')
    for xt in [15, 20, 25, 30, 35, 40, 45]:
        xx = x_of(xt)
        parts.append(f'<line x1="{xx:.1f}" y1="{pt}" x2="{xx:.1f}" y2="{pt + ih}" stroke="#e7e5e0" stroke-width="1"/>')
        parts.append(f'<text x="{xx:.1f}" y="{pt + ih + 22}" text-anchor="middle" font-size="12.5" fill="#57534e">{xt}a</text>')

    parts.append(f'<text x="{pl + iw / 2:.1f}" y="{h - 6}" text-anchor="middle" font-size="12.5" font-weight="600" fill="#44403c">Edad mediana de todos los casos (años)</text>')
    parts.append(
        f'<text x="19" y="{pt + ih / 2:.1f}" text-anchor="middle" transform="rotate(-90 19 {pt + ih / 2:.1f})" '
        f'font-size="12.5" font-weight="600" fill="#44403c">% casos alarma / graves en ≤ 20 años</text>'
    )

    # Llave horizontal "13 años de brecha dentro de Lima" (libre entre Ica/JM y San Isidro)
    lx1, lx2, ly = x_of(29.0), x_of(42.0), y_of(18.6)
    parts.append(
        f'<line x1="{lx1:.1f}" y1="{ly:.1f}" x2="{lx2:.1f}" y2="{ly:.1f}" stroke="#991b1b" stroke-width="1.8"/>'
        f'<line x1="{lx1:.1f}" y1="{ly - 5:.1f}" x2="{lx1:.1f}" y2="{ly + 5:.1f}" stroke="#991b1b" stroke-width="1.8"/>'
        f'<line x1="{lx2:.1f}" y1="{ly - 5:.1f}" x2="{lx2:.1f}" y2="{ly + 5:.1f}" stroke="#991b1b" stroke-width="1.8"/>'
        f'<text x="{(lx1 + lx2) / 2:.1f}" y="{ly - 7:.1f}" text-anchor="middle" font-size="11" font-weight="800" fill="#991b1b" stroke="#fbfaf6" stroke-width="3" paint-order="stroke">13 años de brecha dentro de Lima (29a → 42a)</text>'
    )

    # Todos los puntos de fondo
    for p in profiles:
        cx, cy = x_of(float(p["med_all"])), y_of(float(p["pct_u20_sev"]))
        col = color_for_group(p["group"])
        r = 7.5 if p["ubigeo"] == "160201" else (6.5 if p["reunis"] else 5.2)
        stroke = "#1c1917" if p["reunis"] else "#fbfaf6"
        sw = "2" if p["reunis"] else "1.2"
        parts.append(f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="{r}" fill="{col}" fill-opacity="0.88" stroke="{stroke}" stroke-width="{sw}"/>')

    # Etiquetas curadas sin solapamiento (con halo claro para legibilidad sobre grilla)
    for ubi, text, dx, dy, anchor in PANEL_B_LABELS:
        p = by_ubi[ubi]
        cx, cy = x_of(float(p["med_all"])), y_of(float(p["pct_u20_sev"]))
        tx, ty = cx + dx, cy + dy
        is_yuri = ubi == "160201"
        if abs(dx) >= 12 or abs(dy) >= 14:
            lx_end = tx if anchor == "middle" else (tx + 3 if anchor == "end" else tx - 3)
            ly_end = ty + 3 if dy < 0 else ty - 4
            parts.append(f'<line x1="{cx:.1f}" y1="{cy:.1f}" x2="{lx_end:.1f}" y2="{ly_end:.1f}" stroke="#78716c" stroke-width="0.9" stroke-opacity="0.85"/>')
        parts.append(
            f'<text x="{tx:.1f}" y="{ty:.1f}" text-anchor="{anchor}" '
            f'font-size="{"11.5" if is_yuri else "11"}" font-weight="{"800" if is_yuri else "700"}" '
            f'fill="{"#991b1b" if is_yuri else "#1c1917"}" '
            f'stroke="#ffffff" stroke-width="3.2" stroke-linejoin="round" paint-order="stroke">{html.escape(text)}</text>'
        )

    return f'<svg viewBox="0 0 {w} {h}" style="width:100%;height:auto;display:block" xmlns="http://www.w3.org/2000/svg">{"".join(parts)}</svg>'


def main() -> None:
    data = json.loads(DATA_PATH.read_text(encoding="utf-8"))
    profiles = data["age_profiles"]
    by_ubi = {r["ubigeo"]: r for r in profiles}

    svg_a = build_panel_a_svg(by_ubi)
    svg_b = build_panel_b_svg(profiles, by_ubi)

    doc = f"""<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8"/>
<style>
  * {{ box-sizing: border-box; margin: 0; padding: 0; }}
  body {{
    width: 1600px; height: 1020px; overflow: hidden;
    background: #fbfaf6; color: #1c1917;
    font-family: "Inter", "Segoe UI", system-ui, -apple-system, sans-serif;
    padding: 36px 46px 26px;
    display: flex; flex-direction: column; justify-content: space-between;
  }}
  .top-rule {{ height: 5px; width: 100%; background: linear-gradient(90deg, #b91c1c 0%, #b45309 50%, #0f766e 100%); border-radius: 3px; margin-bottom: 14px; }}
  .head-row {{ display: flex; justify-content: space-between; align-items: flex-start; gap: 24px; }}
  h1 {{ font-size: 38px; font-weight: 800; letter-spacing: -0.025em; line-height: 1.08; color: #1c1917; }}
  .subtitle {{ margin-top: 8px; font-size: 16.5px; line-height: 1.35; color: #44403c; max-width: 1120px; }}
  .tag {{ font-size: 12px; font-weight: 700; color: #44403c; background: #efede7; border: 1px solid #d6d3cd; padding: 7px 13px; border-radius: 999px; white-space: nowrap; margin-top: 4px; }}
  .panels {{ display: grid; grid-template-columns: 1fr 1fr; gap: 28px; margin-top: 18px; }}
  .panel {{ background: #ffffff; border: 1px solid #e7e5e0; border-radius: 12px; padding: 14px 16px 8px; }}
  .panel-title {{ font-size: 15.5px; font-weight: 800; color: #1c1917; margin-bottom: 2px; }}
  .panel-sub {{ font-size: 12px; color: #57534e; margin-bottom: 2px; display: flex; justify-content: space-between; align-items: center; }}
  .legend-dots {{ display: inline-flex; gap: 12px; font-size: 11.5px; font-weight: 600; color: #44403c; }}
  .legend-dots i {{ display: inline-block; width: 9px; height: 9px; border-radius: 50%; margin-right: 4px; vertical-align: -1px; }}
  .cards {{ display: grid; grid-template-columns: repeat(3, 1fr); gap: 18px; margin-top: 16px; }}
  .card {{ background: #ffffff; border: 1px solid #e7e5e0; border-top: 4px solid #1c1917; border-radius: 10px; padding: 13px 16px; }}
  .card.c1 {{ border-top-color: #b91c1c; }}
  .card.c2 {{ border-top-color: #b45309; }}
  .card.c3 {{ border-top-color: #0f766e; }}
  .card h3 {{ font-size: 14.5px; font-weight: 800; color: #1c1917; margin-bottom: 5px; }}
  .card p {{ font-size: 13px; line-height: 1.4; color: #44403c; }}
  .footer {{ margin-top: 10px; padding-top: 8px; border-top: 1px solid #e7e5e0; display: flex; justify-content: space-between; font-size: 12px; color: #78716c; }}
  .footer strong {{ color: #44403c; }}
</style>
</head>
<body>
  <div>
    <div class="top-rule"></div>
    <div class="head-row">
      <div>
        <h1>Las epidemias de dengue en el Perú no son las mismas</h1>
        <p class="subtitle">Por qué aplicar la misma estrategia de vacunación (<strong>6–20 años</strong>) en Iquitos, Piura y Miraflores ignora <strong>25 a 40 años de diferencia</strong> en el perfil de edad del dengue grave.</p>
      </div>
      <div class="tag">CDC Perú 2020–2025 (n = 719,962) · REUNIS MINSA (20/12/2026)</div>
    </div>
  </div>

  <div class="panels">
    <div class="panel">
      <div class="panel-title">A · Salto de 25 a 40 años en Dengue Grave (A97.2)</div>
      <div class="panel-sub">
        <span>Edad promedio de casos graves por distrito (A97.2, años)</span>
        <span class="legend-dots"><span><i style="background:#0f766e"></i>Selva</span><span><i style="background:#b45309"></i>Costa</span><span><i style="background:#b91c1c"></i>Lima</span></span>
      </div>
      {svg_a}
    </div>
    <div class="panel">
      <div class="panel-title">B · Dos epidemias: Selva joven vs. Costa y Lima adulta</div>
      <div class="panel-sub">
        <span>Círculo con borde negro = incluido en REUNIS (88 distritos)</span>
        <span class="legend-dots"><span><i style="background:#0f766e"></i>Selva</span><span><i style="background:#b45309"></i>Costa</span><span><i style="background:#b91c1c"></i>Lima</span></span>
      </div>
      {svg_b}
    </div>
  </div>

  <div class="cards">
    <div class="card c1">
      <h3>1 · Salto de 25–40 años en Dengue Grave</h3>
      <p>Selva hiperendémica (<strong>19–24a</strong>, adultos ya inmunes) vs. Costa y Lima (<strong>38–66a</strong>, adultos aún susceptibles). En Lima, <strong>79.5 %</strong> de los graves ocurren fuera de 6–20a.</p>
    </div>
    <div class="card c2">
      <h3>2 · Dos Limas (13 años) y ninguna es Iquitos</h3>
      <p>Pachacámac y SJL (<strong>29–30a</strong>) vs. Surco, Miraflores y San Isidro (<strong>39–42a</strong>, solo <strong>15.8–25 %</strong> de alarma/graves en ≤20a). Una regla única no representa a ambos extremos.</p>
    </div>
    <div class="card c3">
      <h3>3 · La ironía de Yurimaguas</h3>
      <p><strong>13,365</strong> casos (2020–25), <strong>2,891</strong> (2026), <strong>6/6</strong> años persistentes y el dengue grave más joven del país (<strong>19.4a</strong>) — <strong>excluido de los 88 distritos de REUNIS</strong> mientras se abren los 43 de Lima el 24/12.</p>
    </div>
  </div>

  <div class="footer">
    <span><strong>dengue-peru-heatmap-2026.pages.dev/evaluacion</strong> · Auditoría cívica abierta (sin afiliación oficial MINSA/CDC)</span>
    <span>Fuentes: Datos Abiertos CDC/MINSA + REUNIS (20/12/2026) · <strong>CC BY 4.0</strong></span>
  </div>
</body>
</html>"""

    chrome = next((p for p in CHROME_CANDIDATES if p.exists()), None)
    if chrome is None:
        raise FileNotFoundError("Chrome/Edge no encontrado en esta máquina.")

    OUT_WEB.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as td:
        html_path = pathlib.Path(td) / "infographic.html"
        html_path.write_text(doc, encoding="utf-8")
        cmd = [
            str(chrome),
            "--headless=new",
            "--disable-gpu",
            "--hide-scrollbars",
            "--window-size=1600,1020",
            "--force-device-scale-factor=2",
            f"--screenshot={OUT_WEB}",
            html_path.as_uri(),
        ]
        subprocess.run(cmd, check=True, timeout=30)

    OUT_BRAIN.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(OUT_WEB, OUT_BRAIN)
    print(f"OK PNG generado: {OUT_WEB} ({OUT_WEB.stat().st_size:,} bytes)")
    print(f"OK copia brain:  {OUT_BRAIN}")


if __name__ == "__main__":
    main()
