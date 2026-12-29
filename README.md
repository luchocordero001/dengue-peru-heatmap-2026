# DGE Dengue Heatmap Perú — Visor Cívico Continuo y Focos ST-DBSCAN

Proyecto abierto de colaboración social que transforma los cortes públicos semanales del **CDC Perú / MINSA (DGE)** en un **mapa de calor continuo GPU-acelerado (WebGL)** con **límites distritales**, **curva epidémica interactiva** y **detección adaptativa de focos y trayectorias espacio-temporales (ST-DBSCAN)** para el Perú (`SE 01–SE 49`, 2026).

> [!IMPORTANT]
> **Aviso epidemiológico:** Los casos notificados al sistema pasivo (NotiWeb / DGE) representan **solo una fracción** de las infecciones reales (por infecciones inaparentes, búsqueda de atención y rezago de notificación). Esta herramienta **no reemplaza** los canales oficiales ni las directivas del MINSA / CDC Perú. Ver análisis completo en `docs/EPIDEMIOLOGY_REVIEW.md` y `docs/DENGUE_VECTOR_EXPERT_REVIEW.md`.

---

## ¿Qué resuelve?

El visor original de la DGE obliga a consultar **un solo departamento a la vez** y usa un radio físico fijo (`1100 m`) que **desaparece al alejar el mapa** (`z6–z8`) y se diluye al acercar (`z14–z16`). Este proyecto ofrece:

- **Cobertura continua nacional (`z0–z22`)** con MapLibre GL JS (GPU WebGL) y ponderación sublinear para no perder distritos pequeños ni saturar brotes masivos.
- **Serie semanal interactiva 2026 (`SE 01–SE 49`)**: `166,768` casos mapeados (`108,862` georreferenciados a domicilio, `65.3 %` nacional) en `625` distritos, con modos `1 sem`, `Últ. 2/3/4`, `Acum.`, `Rango` y animación `Play/Pausa`.
- **Límites distritales INEI (`1,826` polígonos)**: fronteras administrativas adaptadas a los 3 mapas base (`Oscuro`, `Claro`, `Calles`) con resaltado de alto contraste del distrito, provincia o departamento filtrado.
- **Solver adaptativo ST-DBSCAN + Tracker (`O(N)` spatial-grid)**:
  - Corre **exclusivamente sobre domicilios georreferenciados (`tipo_code == 0`)**, excluyendo hospitales/EESS referenciales (`44,900` ref + `13,006` otros) para evitar falsos megaclústeres (ej. Chiclayo `24.2 %` geo).
  - Detecta cambios de régimen con **histéresis de 2 semanas** usando clima real **Open-Meteo ERA5 2026**: `BWh_normal` (costa árida) ↔ `Transicion` ↔ `Brote_FEN` ↔ `Selva_endemica`.
  - **Anti-percolación automática**: particiona megaclústeres en sub-focos accionables por brigadas (radio máx. `1,119 m`, `0` clústeres `> 1,200 m`).
  - **Trayectorias semanales**: elipses SDE, velocidad (`m/sem`), rumbo cardinal, ciclo de vida (`nuevo`, `expandiendo`, `desplazando`, `estable`, `fusion`, `apagandose`) y exportación **GeoJSON / CSV** para brigadas.
- **Indicador de calidad espacial**: alerta ámbar automática cuando un distrito tiene `< 50 %` de georreferenciación domiciliaria.
- **Ultraligero**: payload total web comprimido en gzip **`1.36 MB`** (`-82.3 %` vs `7.71 MB` raw, incluyendo los `1,826` límites distritales); solver Perú completo en **`0.905 s`** (`18.4×` speedup de kernel).

---

## Inicio rápido local (Python 3.12 stdlib, cero `pip install`)

```powershell
# 1. Pre-comprimir web/data/ y validar staging analítico
python scripts/build_release_and_gcs_stage.py --validate-bq-schemas

# 2. Levantar servidor local optimizado con gzip_static, /healthz y /api/hits
python scripts/serve_web.py --port 8080
```

Abre `http://127.0.0.1:8080/`.

### Regenerar el pipeline completo desde datos en vivo
```powershell
python scripts/extract_dge_2026_weekly.py --workers 3 --delay 0.15
python scripts/prepare_dge_2026_weekly.py
python scripts/fetch_climate_2026.py
python scripts/prepare_district_boundaries.py
python scripts/solve_spatiotemporal_clusters.py
python scripts/build_release_and_gcs_stage.py --validate-bq-schemas
```

---

## Opciones de despliegue gratuito / nube

### 1. Cloudflare Pages + GitHub (recomendado para difusión cívica)
Publica `web/` gratis con CDN global, Brotli/Gzip y contador sin cookies (`/api/hits` con KV opcional `HITS_KV`).
- Guía paso a paso: [`deploy/cloudflare/README.md`](deploy/cloudflare/README.md)
- Función serverless: [`web/functions/api/hits.js`](web/functions/api/hits.js)
- Automatización semanal: [`.github/workflows/weekly-update.yml`](.github/workflows/weekly-update.yml)

### 2. GitHub Pages (estático puro)
Activa **Settings → Pages → Deploy from branch** apuntando a `main` / `web/` (el contador `/api/hits` degrada silenciosamente sin errores de consola).

### 3. Google Cloud Platform (Cloud Run + GCS + BigQuery + Scheduler)
Infraestructura completa lista para desplegar en 1 comando con Terraform, Docker Nginx Alpine, Cloud Run Job semanal y consultas analíticas BigQuery/DuckDB:
- Documentación y scripts: [`deploy/gcp/README.md`](deploy/gcp/README.md)
- Arquitectura macro y contratos: [`ARCHITECTURE.md`](ARCHITECTURE.md)

---

## Privacidad, fuentes y atribución

- **Privacidad (Ley N.° 29733 — Perú):** no se recolectan nombres, DNI, direcciones textuales ni PII. El contador `/api/hits` **no usa cookies, no registra IPs** y solo guarda conteos agregados.
- **Fuentes de datos:**
  - **CDC Perú / MINSA — Dirección General de Epidemiología (DGE):** portal público del Mapa de Calor de Dengue (`https://app7.dge.gob.pe/maps2/shiny_dengue_heatmap_web/`).
  - **INEI:** catálogo UBIGEO y polígonos distritales de referencia.
  - **Open-Meteo Historical Weather API (ERA5 reanalysis):** temperatura y precipitación semanal 2026 por departamento.

---

## Cómo colaborar

¡Aportes de epidemiólogos, entomólogos, desarrolladores GIS, municipalidades y ciudadanía son bienvenidos!

- **Reportar mejoras o errores:** abre un *Issue* indicando distrito/UBIGEO, semana epidemiológica (`SE`) y navegador.
- **Proponer cambios de código o calibración:** crea un *Pull Request* respetando la regla de Python 3.12 stdlib para `scripts/` y la restricción epidemiológica de clustering solo sobre puntos `georreferenciado`.
- **Áreas prioritarias de colaboración:** integración de ovitrampas centinela (IPO/IDH), nowcasting de rezago de notificación (`SE t-1` / `SE t`), accesibilidad móvil y validación de límites distritales nuevos (`070105`, `070107`, `250307`).

---

## Licencia, citación y uso

- **Código fuente:** distribuido bajo licencia **MIT** ([LICENSE](LICENSE)) — libre uso y adaptación conservando el aviso de autoría (`Copyright (c) 2026 Luis Cordero Muñoz`).
- **Análisis, pronósticos, notas de política y visualizaciones:** distribuidos bajo **Creative Commons Atribución 4.0 Internacional (CC BY 4.0)** — requiere atribución expresa a la autoría y a las fuentes públicas originales (CDC/MINSA, REUNIS/SINADEF, INEI, Open-Meteo ERA5).
- **Cómo citar:** usa el botón **"Cite this repository"** de GitHub ([CITATION.cff](CITATION.cff)) o cita como:
  > Cordero Muñoz, L. (2026). *DGE Dengue Heatmap Perú 2026: Mapa de Calor Continuo, Focos ST-DBSCAN, Pronóstico Rt y Evaluación de Política* (v1.0.0). https://github.com/luchocordero001/dengue-peru-heatmap-2026
- **Historial de cortes y mejoras:** ver [CHANGELOG.md](CHANGELOG.md).
