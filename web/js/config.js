/* ============================================================================
   Configuración central — Mapa de calor continuo DGE Dengue Perú
   ============================================================================ */

window.DENGUE_CONFIG = {
  // Bounds nacionales del Perú: [[minLng, minLat], [maxLng, maxLat]]
  peruBounds: [
    [-81.8, -18.55],
    [-68.25, 0.25],
  ],
  peruCenter: [-75.02, -9.19],
  initialZoom: 5.2,
  minZoom: 4,
  maxZoom: 19,

  // Rutas de datos generados por @data-engineer y @solver-engineer
  dataPaths: {
    weekly: "data/dengue_2026_weekly.json?v=20261228se50",
    geojson: "data/dengue_points.geojson?v=20261222a",
    index: "data/distritos_index.json?v=20261228se50",
    clusters: "data/clusters_2026_weekly.json?v=20261228se50",
    solverMetrics: "data/solver_metrics.json?v=20261228se50",
    boundaries: "data/peru_distritos_limites.geojson?v=20261222a",
    forecast: "data/epi_forecast_2026.json?v=20261228se50",
    backtest: "data/backtest_2026.json?v=20261228se50",
    vaccines: "data/vaccines_2026.json?v=20261222a",
  },

  // Estados del ciclo de vida de focos ST-DBSCAN (colores consistentes en mapa y leyenda)
  clusterStates: {
    nuevo: { label: "Nuevo", color: "#a855f7" },
    expandiendo: { label: "Expandiendo", color: "#ef4444" },
    desplazando: { label: "Desplazando", color: "#f97316" },
    estable: { label: "Estable", color: "#eab308" },
    fusion: { label: "Fusión", color: "#ec4899" },
    apagandose: { label: "Apagándose", color: "#38bdf8" },
  },

  regimeLabels: {
    BWh_normal: "Costa árida (BWh normal)",
    Transicion: "Transición climática/epi",
    Brote_FEN: "Brote tropicalizado (FEN)",
    Selva_endemica: "Selva endémica",
  },

  // Mapas base raster sin API key (Esri ArcGIS Gray Canvas con etiquetas + OSM)
  basemaps: {
    dark: {
      id: "dark",
      label: "Oscuro",
      theme: "dark",
      tiles: [
        "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}",
      ],
      labelTiles: [
        "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}",
      ],
      tileSize: 256,
      maxzoom: 16,
      attribution: 'Tiles &copy; <a href="https://www.esri.com/" target="_blank" rel="noopener">Esri</a> — World Dark Gray Canvas',
      background: "#1b1f24",
    },
    light: {
      id: "light",
      label: "Claro",
      theme: "light",
      tiles: [
        "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}",
      ],
      labelTiles: [
        "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}",
      ],
      tileSize: 256,
      maxzoom: 16,
      attribution: 'Tiles &copy; <a href="https://www.esri.com/" target="_blank" rel="noopener">Esri</a> — World Light Gray Canvas',
      background: "#eef0f2",
    },
    osm: {
      id: "osm",
      label: "Calles",
      theme: "light",
      tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
      labelTiles: null,
      tileSize: 256,
      maxzoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
      background: "#e5e7eb",
    },
  },

  // Parámetros por defecto del usuario
  defaults: {
    basemap: "light",
    radiusMultiplier: 1.0,
    intensityMultiplier: 1.0,
    opacity: 0.9,
    showPoints: false,
    showBoundaries: true,
  },

  // Curvas base de interpolación por zoom calibradas para puntos reales a nivel domicilio/foco 2026
  // (98,505 puntos únicos / 166,768 casos en 625 distritos) SIN desaparecer entre z0 y z22.
  heatmapCurves: {
    // Radio compacto en zoom bajo (ciudades definidas sin desbordar al océano) y amplio
    // progresivamente en zoom barrial/casa (foco claro por cuadra/manzana).
    radiusStops: [
      [3, 4],
      [5, 7],
      [7, 10],
      [9, 12],
      [11, 15],
      [13, 20],
      [15, 28],
      [17, 38],
      [20, 52],
    ],
    // Intensidad progresiva: contenida en zoom nacional (evita saturar Trujillo/Chiclayo/Piura
    // con miles de puntos superpuestos) y elevada en zoom barrial/casa (donde un solo domicilio
    // debe mantenerse claramente visible).
    intensityStops: [
      [3, 0.36],
      [5, 0.44],
      [7, 0.54],
      [9, 0.68],
      [11, 0.88],
      [13, 1.18],
      [15, 1.60],
      [17, 2.05],
      [20, 2.45],
    ],
    // Opacidad NUNCA baja a 0 — solo cede mínimamente en z15+ para leer calles debajo
    opacityStops: [
      [3, 0.98],
      [9, 0.96],
      [12, 0.92],
      [15, 0.86],
      [18, 0.82],
      [22, 0.80],
    ],
  },

  // Rampa de color perceptual: arranca visible desde densidad 0.008 para que ni un solo domicilio
  // aislado desaparezca al alejar (z5) o acercar (z17), con transición limpia hasta rojo crítico.
  colorRamps: {
    dark: [
      "interpolate",
      ["linear"],
      ["heatmap-density"],
      0.0, "rgba(0, 0, 0, 0)",
      0.008, "rgba(30, 58, 138, 0.34)",
      0.05, "rgba(37, 99, 235, 0.58)",
      0.16, "rgba(6, 182, 212, 0.76)",
      0.34, "rgba(132, 204, 22, 0.86)",
      0.54, "rgba(250, 204, 21, 0.93)",
      0.74, "rgba(249, 115, 22, 0.97)",
      0.92, "rgba(220, 38, 38, 1.0)",
      1.0, "rgba(185, 28, 28, 1.0)",
    ],
    light: [
      "interpolate",
      ["linear"],
      ["heatmap-density"],
      0.0, "rgba(0, 0, 0, 0)",
      0.008, "rgba(29, 78, 216, 0.38)",
      0.06, "rgba(29, 78, 216, 0.64)",
      0.20, "rgba(8, 145, 178, 0.78)",
      0.38, "rgba(101, 163, 13, 0.85)",
      0.58, "rgba(234, 179, 8, 0.92)",
      0.76, "rgba(234, 88, 12, 0.96)",
      0.92, "rgba(185, 28, 28, 1.0)",
      1.0, "rgba(153, 27, 27, 1.0)",
    ],
  },

  // Ponderación sublinear calibrada para mezcla real domicilio (weight 1–174) + EESS (weight 1–1,772):
  // un domicilio único (weight=1 -> 0.22) se mantiene nítido sin ser borrado por focos masivos.
  weightExpression: [
    "interpolate",
    ["linear"],
    ["max", 1, ["to-number", ["coalesce", ["get", "weight"], ["get", "casos"], ["get", "peso"], 1], 1]],
    1, 0.22,
    3, 0.36,
    10, 0.54,
    30, 0.72,
    100, 0.86,
    400, 0.96,
    1500, 1.0,
  ],

  // Multiplicador automático según cantidad de semanas visibles para que una sola semana
  // mantenga intensidad clara y continua en z4.5–z17 sin desaparecer.
  getTemporalBoost(windowWeeks) {
    if (!windowWeeks || windowWeeks >= 18) return { radius: 1.0, intensity: 1.0 };
    if (windowWeeks >= 8) return { radius: 1.04, intensity: 1.12 };
    if (windowWeeks >= 4) return { radius: 1.08, intensity: 1.25 };
    if (windowWeeks === 3) return { radius: 1.12, intensity: 1.38 };
    if (windowWeeks === 2) return { radius: 1.16, intensity: 1.55 };
    return { radius: 1.22, intensity: 1.78 };
  },

  // Etiquetas de escala de zoom
  getZoomPhase(z) {
    if (z < 7.5) return "Nacional";
    if (z < 11.5) return "Regional";
    if (z < 14.8) return "Distrital";
    return "Barrial";
  },

  // Presets de navegación rápida
  zoomPresets: {
    nacional: { zoom: 5.2, mode: "peru" },
    regional: { zoom: 10.0, mode: "focus" },
    distrital: { zoom: 13.5, mode: "focus" },
    barrial: { zoom: 16.5, mode: "focus" },
  },
};
