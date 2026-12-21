# Capa de Datos — DGE Dengue Heatmap Perú

Documentación técnica del análisis del portal público **MAPA DE CALOR DE DENGUE** del CDC/DGE Perú y del pipeline reproducible que genera los datos consumidos por `web/`.

---

## 1. Arquitectura observada en el sitio oficial de la DGE

URL analizada: `https://app7.dge.gob.pe/maps2/shiny_dengue_heatmap_web/`

### Stack y protocolo
- **Servidor:** `openresty` delante de **Shiny Server** (`X-Powered-By: Shiny Server`).
- **Frontend:** R Shiny (`bslib` + `bootstrap 5.3.1` + `selectize 0.15.2` + `bootstrap-datepicker 1.9.0` + `htmlwidgets 1.6.4` + `leaflet 1.3.1` / `leaflet-binding 2.2.2`).
- **Transporte en tiempo real:** SockJS (`/__sockjs__/info` devuelve `{"websocket":true,"origins":["*:*"],"cookie_needed":false,...}`), compatible con WebSocket y HTTP XHR polling (`/__sockjs__/n=<robustId>/<srv>/<sess>/xhr` y `/xhr_send`).
- **Framing de Shiny Server:** cada mensaje sobre SockJS usa la envoltura robusta `<HEX_ID>#<payload>` con confirmaciones `ACK <NEXT_HEX_ID>` y multiplexación por canal (`0#0|o|` abre el canal 0 antes del mensaje `init` en formato `1#0|m|<json>`).

### Inputs y outputs observados
- **Filtros en la barra lateral:**
  - `fdepa` (`selectize`): Departamento (por defecto `"0"` = `"Seleccione un departamento"`). Lista las 25 regiones del Perú (24 departamentos + Callao).
  - `fprov` (`selectize`): Provincia en cascada (se repuebla al cambiar `fdepa`, incluye `"0"` = `"(Todos)"`).
  - `fdist` (`selectize`): Distrito en cascada (se repuebla al cambiar `fprov`, incluye `"0"` = `"(Todos)"`).
  - `fdate` (`dateRangeInput`): rango de fechas (`2026-01-01` a `2026-12-12`, por defecto último mes).
  - `radio` (`uiOutput`): renderiza dinámicamente el slider `#rheat` (`Radio de influencia (m)`, por defecto `1100 m`).
  - `run` (`actionButton`): botón **"Procesar"**.
- **Outputs:**
  - `mapa`: widget `leaflet` con `fitBounds` inicial `[-18.3509277, -81.3281035, -0.038606, -68.6522791]` (Perú completo).
  - `info_ui`: panel flotante arrastrable.
- **Restricción geográfica:** `#fdepa` obliga a seleccionar **1 solo departamento** (no incluye `"(Todos)"`); solo `#fprov` y `#fdist` permiten `"(Todos)"`. No existen endpoints REST/GeoJSON/WMS públicos: todo dato viaja por **Shiny Server SockJS/WebSocket** (`layer.setData(data)`).
- **Capas Leaflet registradas por el servidor al iniciar:**
  - Mapas base: `Google Maps`, `Satelital` (`Esri.WorldImagery`), `Topográfico` (`Esri.WorldTopoMap`).
  - Capas superpuestas (`overlayGroups`):
    - `Puntos - Total` *(activa por defecto)* — usa **`Leaflet.markercluster 1.0.5`** (agrupa y oculta puntos individuales en zoom bajo).
    - `Puntos - Georreferenciado²` *(oculta por defecto)* — círculos SVG rojos (domicilios geocodificados, sin clustering).
    - `Puntos - Referencial³` *(oculta por defecto)* — círculos SVG azules (centro poblado/EESS, sin clustering).
    - `Mapa de calor - Total` *(oculta por defecto)* — usa **`lfx-webgl-heatmap-0.2.7`** (`addWebGLHeatmap`).
    - `Mapa de calor - Georreferenciado` *(oculta por defecto)* — usa **`lfx-webgl-heatmap-0.2.7`** (`addWebGLHeatmap`).
    - `Establecimiento - MINSA` *(oculta por defecto)*
    - `Establecimiento - No MINSA` *(oculta por defecto)*
- **Dependencias iniciales de `mapa`:** `jquery@3.6.0`, `leaflet@1.3.1`, `proj4@2.6.2`, `Proj4Leaflet@1.0.1`, `rstudio_leaflet@1.3.1`, `leaflet-binding@2.2.2`, `leaflet-providers@2.0.0`, `leaflet-providers-plugin@2.2.2`. Tras pulsar **"Procesar"** se cargan dinámicamente `Leaflet.markercluster 1.0.5` y `lfx-webgl-heatmap-0.2.7`.
- **Evidencia de campo (Piura):** una consulta de Piura entregó **10,518 casos notificados** (**7,710 georreferenciados**). Los selectores en cascada (`fdepa` → `fprov` → `fdist`) responden vía SockJS desde Python; enviar `run:shiny.action` sin el estado completo de sesión de navegador provocó la terminación del proceso R de esa sesión (`"The application unexpectedly exited"`).

---

## 2. Causa raíz exacta de por qué desaparecen zonas afectadas al hacer zoom en el sitio original

Inspección en vivo sobre `lfx-webgl-heatmap-0.2.7` (`lfx-webgl-heatmap-prod.js`):

1. **Radio en metros físicos (`units: "m"`) convertido a píxeles con `_scalem(latlng)`:**
   - El slider `#rheat` (`Radio de influencia (m)`, valor por defecto **`1100 m`**) pasa a `addPoint()` actuando como **diámetro**, no como radio.
   - En cada `draw()`, `_scalem(latlng)` convierte esos `1100 m` a píxeles de pantalla mediante `Math.max(Math.round(n.x - o.x), 1)`:
     - **Al alejar (zoom 9 → 8 → 7 → 6):** `1100 m` colapsan a **1–2 px**; por el `smoothstep` radial del shader WebGL, **el mapa de calor desaparece por completo en zoom 7 y zoom 6**.
     - **Al acercar (zoom 14–15):** `1100 m` se convierten en una mancha gigante que cubre varias pantallas y diluye los focos locales.
2. **Capas de mapa de calor ocultas por defecto:** el usuario entra viendo `Puntos - Total` (agrupado por `Leaflet.markercluster 1.0.5`) y debe activar manualmente `Mapa de calor - Total` o `Mapa de calor - Georreferenciado`.
3. **Consulta limitada a 1 departamento a la vez:** `#fdepa` no ofrece `"(Todos)"`, impidiendo una vista nacional continua de todos los distritos del Perú.

**Solución adoptada en este proyecto:**
- Capa `heatmap` WebGL nativa de **MapLibre GL JS** configurada en **píxeles interpolados por zoom** (`z3` a `z22`), nunca en metros fijos: `heatmap-radius` crece suavemente, `heatmap-intensity` se sostiene y `heatmap-opacity` **nunca** cae a `0`.
- Ponderación comprimida (curva logarítmica en `heatmap-weight`) + agregación dinámica por coordenada única para que distritos con `1` caso sigan visibles junto a focos de miles de casos sin saturar en rojo.
- Vista nacional por defecto (`"Todos los distritos"`) y filtrado 100 % en cliente sin recortes por `bounds` ni `zoom`.

---

## 3. Pipeline reproducible en Python (`scripts/`)

Solo utiliza la **biblioteca estándar de Python 3.12+** (sin dependencias externas obligatorias).

### Flujo semanal en vivo 2026 (SE 01–SE 49, activo en `web/data/`)
- [`scripts/extract_dge_2026_weekly.py`](extract_dge_2026_weekly.py): 3 workers Chrome CDP persistentes en paralelo sobre los 22 departamentos activos × 50 cortes (`SE 00` 01–03 ene + `SE 01` 04–10 ene hasta `SE 49` 06–12 dic 2026), con caché reanudable en `scripts/.cache/dge_2026_weekly/<DEPA>/SE_<NN>.json` y soporte `_as_list` para coordenadas escalares de R `jsonlite::toJSON(auto_unbox=TRUE)`.
- [`scripts/prepare_dge_2026_weekly.py`](prepare_dge_2026_weekly.py): consolida los 1,100 archivos semanales en formato compacto:
  - `web/data/dengue_2026_weekly.json` (**3.46 MB**, **117,369** puntos `[lng5, lat5, weight, distrito_idx, tipo_code, semana]`, **166,768** casos — cuadre exacto `diff=0` contra el acumulado anual).
  - `web/data/distritos_index.json` (**380.8 KB**, **625** distritos con `idx`, `pct_geo`, `semanal: [[se, total, geo, ref, otros], ...]`, `nacional_semanal` y `departamentos_semanal`).

```powershell
python scripts/extract_dge_2026_weekly.py --workers 3 --delay 0.15
python scripts/prepare_dge_2026_weekly.py
```

### Flujo acumulado en vivo 2026 (referencia)
- [`scripts/cdp_client.py`](cdp_client.py): cliente WebSocket RFC6455 minimalista (solo stdlib) para Chrome DevTools Protocol.
- [`scripts/extract_dge_2026.py`](extract_dge_2026.py): abre `https://app7.dge.gob.pe/maps2/shiny_dengue_heatmap_web/` en Chrome headless, consulta los **25 departamentos** (`2026-01-01` al `2026-12-12`, SE 49) y captura vía `Network.webSocketFrameReceived` los puntos exactos de `Puntos - Georreferenciado²`, `Puntos - Referencial³` y `Puntos - Total` (más los totales de `info_ui`). Guarda caché incremental en `scripts/.cache/dge_2026/<DEPA>.json`.
- [`scripts/prepare_dge_2026_heatmap.py`](prepare_dge_2026_heatmap.py): redondea coordenadas a 5 decimales (~1.1 m), agrupa duplicados `(lng, lat, tipo)` acumulando `weight = coincidencias`, asigna `ubigeo`/`provincia`/`distrito` vía **point-in-polygon** sobre `peru_distrital_simple.geojson` (99.7 %) + centroide INEI más cercano (0.3 %), valida integridad (`allow_nan=False`, coords Perú, 1:1 con `distritos_index.json`) y escribe `web/data/dengue_points.geojson` y `web/data/distritos_index.json` con `is_live_dge: true`.

```powershell
# Extracción en vivo 2026 (reanudable por departamento)
python scripts/extract_dge_2026.py --delay 1.2

# Generación y validación de web/data/ (2026 en vivo)
python scripts/prepare_dge_2026_heatmap.py
```

### Flujo histórico Datos Abiertos (2000–2025)
- [`scripts/fetch_dge_data.py`](fetch_dge_data.py):
  - Cliente respetuoso de SockJS/Shiny Server para inspeccionar el servicio público de la DGE (`--probe`, `--list-departments`, `--list-provinces`, `--list-districts`) con rate limiting, backoff exponencial y timeouts.
  - Descargador oficial (`--download-open-data`) con caché en `scripts/.cache/`.
- [`scripts/prepare_heatmap_data.py`](prepare_heatmap_data.py):
  - Integra los microdatos públicos oficiales del **CDC Perú / MINSA** (`datos_abiertos_vigilancia_dengue_2000_2025_0.csv`, 1,065,274 registros 2000–2025) con el catálogo **UBIGEO INEI** (`ubigeo_distrito.csv`, 1,893 distritos).
  - Completa con coordenadas verificadas de capital distrital 10 distritos de creación reciente (2021–2022, ej. `130112` Alto Trujillo, distritos VRAEM en La Convención/La Mar, Padre Abad y Tocache) cuyas coordenadas aparecen como `NA` en el catálogo base.
  - Agrega por `(ubigeo, anio, semana)` preservando `ubigeo` como cadena de 6 dígitos con ceros a la izquierda, sin inventar direcciones domiciliarias falsas.
  - Valida estrictamente cada salida: UTF-8, sin `NaN`/`Infinity`/`null` (`allow_nan=False`), coordenadas dentro del Perú (`lat [-18.5, 0.2]`, `lng [-81.5, -68.5]`), `weight >= 1` y consistencia exacta 1:1 entre `dengue_points.geojson` y `distritos_index.json`.

### Ejecución
```powershell
# Descargar e inspeccionar la app Shiny de la DGE
python scripts/fetch_dge_data.py --probe --list-provinces TUMBES

# Generar el dataset por defecto (2024–2025) en web/data/
python scripts/prepare_heatmap_data.py --years 2024,2025

# Incluir un rango más amplio si se desea (ej. 2023–2025 o 2000–2025)
python scripts/prepare_heatmap_data.py --years 2023-2025
```

---

## 4. Esquema de salida en `web/data/`

1. `web/data/dengue_points.geojson` (`FeatureCollection` de `Point`):
   - `metadata`: `{ source, source_url, dge_shiny_url, is_live_dge, is_fallback, generated_at, years, latest_epidemiological_week, total_puntos, total_casos, total_distritos, total_distritos_peru, aggregation, note }`
   - `features[i].geometry`: `{ "type": "Point", "coordinates": [lng, lat] }`
   - `features[i].properties`: `{ weight, casos, departamento, provincia, distrito, ubigeo, anio, semana, tipo, confirmados, probables, sin_alarma, con_alarma, grave }`
2. `web/data/distritos_index.json`:
   - `metadata`: idéntica a la anterior.
   - `distritos[i]`: `{ ubigeo, departamento, provincia, distrito, lat, lng, casos, puntos, confirmados, probables, bbox }`

---

## 5. Consideraciones para cubrir todos los distritos del Perú (~1,893 distritos)

- **Distribución epidemiológica real:** de los 1,893 distritos del Perú (más `130112` Alto Trujillo = 1,894), históricamente **662 distritos** han registrado notificaciones de dengue entre 2000 y 2025 (los distritos altoandinos sin presencia de *Aedes aegypti* tienen 0 casos).
- **Integridad de códigos UBIGEO:** preservar siempre `ubigeo` como `string` de 6 dígitos (ej. `"010101"`, nunca entero) y mantener un suplemento versionado para distritos creados recientemente por ley.
- **Granularidad espacial vs. privacidad:**
  - Los datos abiertos públicos del CDC/MINSA están anonimizados a nivel **distrito/localidad**. No exponen coordenadas de viviendas.
  - Un mapa con nivel domiciliario real requiere acceso autorizado a la base NotiWeb/RENACE o a la sesión interna del CDC/DGE (respetando la Ley N.° 29733 de Protección de Datos Personales en Perú).
- **Rendimiento para cobertura nacional completa:**
  - Para **2024–2025** (~17,870 features agregados `ubigeo+anio+semana`), el GeoJSON pesa ~3–5 MB sin comprimir y MapLibre GL JS lo renderiza en GPU en <200 ms.
  - Para series históricas completas (**2000–2025**) o puntos de localidad/manzana (>100,000 puntos), se recomienda pregenerar **vector tiles (PMTiles/MVT)** con `tippecanoe` manteniendo `drop-rate = 0` o agregación multi-escala, para no perder ningún distrito ni foco al alejar el zoom.
- **Actualización periódica:** el CDC actualiza la publicación de manera semanal (y Datos Abiertos suele publicar cortes acumulados). Automatizar la ejecución de `prepare_heatmap_data.py --force-download` vía cron/GitHub Actions permite mantener `web/data/` sincronizado sin depender de sesiones Shiny efímeras.
