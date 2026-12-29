# Registro de cambios (Changelog) · DGE Dengue Heatmap Perú 2026

Historial público de lanzamientos, cortes semanales y mejoras analíticas del observatorio unificado (**Luis Cordero Muñoz**).

## [v1.0.0] — 2026-12-28
- **Actualización DGE SE 50 (corte 19 dic. 2026):** `196,308` casos notificados (`+25,384` en una semana), `191,074` mapeados en `654` distritos (`130,695` puntos), `4,718` focos ST-DBSCAN, `2,092` trayectorias y pronóstico $R_t$ anclado en SE 49 consolidada (`Perú Rt=1.39`, `Lima Metro Rt=2.38`).
- **Actualización SINADEF SE 52 (corte 27 dic. 2026):** cierre semanal SE 52, filtro por tipo de seguro en `Detectar` y `Explicar`, y Nota de política recalculada en SE 49–52.
- **Registro abierto por correo (`/api/register`):** capa liviana sin contraseña para descarga de bases procesadas (CSV/JSON), exportación de láminas PNG 16:9 y suscripción a alertas, manteniendo 100% libre toda la exploración visual del sitio.
- **Gobernanza abierta y citación:** adición de `CITATION.cff`, `CHANGELOG.md` y licencia dual explícita (**MIT** para código + **CC BY 4.0** para análisis, gráficos y evaluaciones).

## [0.9.0] — 2026-12-25 — 2026-12-27
- **Integración del Monitor de Mortalidad SINADEF (`/sinadef/`):** 5 pestañas (`Detectar`, `Explorar`, `Explicar`, `Nota de política`, `Metodología`), Escáner CIE-10 OMS Vol. 2 (3 vistas + PNG 16:9), superposición con Olas COVID-19 y filtro por tipo de seguro.

## [0.8.0] — 2026-12-22 — 2026-12-24
- **Evaluación de Política Vacunal TAK-003 (`/evaluacion`):** análisis de focalización (Lima 43 vs. 134 distritos REUNIS), severidad histórica CDC 2020–2025 (`719,962` casos), brecha de 2.ª dosis a ≥90 días e infografía descargable.
- **Centro de Análisis, Simulador What-If y Backtesting rodante:** Cori/EpiEstim $R_t$ en 400+ ámbitos, pronóstico probabilístico `+1 a +4 sem.` (P10–P90) y validación estricta sin fuga de datos (WIS).

## [0.7.0] — 2026-12-20 — 2026-12-21
- **Lanzamiento inicial del Mapa de Calor Continuo Dengue 2026 (`/`):** MapLibre GL WebGL, serie semanal SE 01–49, buscador ciudadano privado «Mi Zona» (`250 m / 500 m / 1 km`), límites distritales INEI (`1,826` polígonos) y solver ST-DBSCAN adaptativo con clima ERA5-Land.
