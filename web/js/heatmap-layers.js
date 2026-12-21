/* ============================================================================
   Capas WebGL continuas para MapLibre GL JS — DGE Dengue Heatmap Perú
   Garantiza que las zonas afectadas NUNCA desaparezcan entre zoom 0 y zoom 22.
   ============================================================================ */

window.DengueHeatmapLayers = (function () {
  const SOURCE_ID = "dengue-source";
  const HEATMAP_LAYER_ID = "dengue-heatmap";
  const POINTS_LAYER_ID = "dengue-points";
  const HIT_LAYER_ID = "dengue-hit-area";
  const BASEMAP_SOURCE_ID = "basemap-raster";
  const BASEMAP_LAYER_ID = "basemap-layer";
  const LABELS_SOURCE_ID = "basemap-labels-raster";
  const LABELS_LAYER_ID = "basemap-labels-layer";
  const BG_LAYER_ID = "background-layer";

  function scaleStops(stops, multiplier, minValue = 0, maxValue = Infinity) {
    const expr = ["interpolate", ["linear"], ["zoom"]];
    for (const [z, v] of stops) {
      const scaled = Math.min(maxValue, Math.max(minValue, Number((v * multiplier).toFixed(3))));
      expr.push(z, scaled);
    }
    return expr;
  }

  function buildHeatmapPaint(config, state) {
    const basemap = config.basemaps[state.basemap] || config.basemaps.dark;
    const ramp = config.colorRamps[basemap.theme] || config.colorRamps.dark;
    const boost = config.getTemporalBoost ? config.getTemporalBoost(state.windowWeeks) : { radius: 1, intensity: 1 };

    return {
      "heatmap-weight": config.weightExpression,
      "heatmap-radius": scaleStops(config.heatmapCurves.radiusStops, state.radiusMultiplier * boost.radius, 3, 120),
      "heatmap-intensity": scaleStops(config.heatmapCurves.intensityStops, state.intensityMultiplier * boost.intensity, 0.12, 6.0),
      "heatmap-color": ramp,
      // NUNCA baja a 0 — solo atenúa ligeramente para lectura de calles en z15+
      "heatmap-opacity": scaleStops(config.heatmapCurves.opacityStops, state.opacity, 0.18, 1.0),
    };
  }

  function buildPointsPaint(config, state) {
    const isDark = (config.basemaps[state.basemap]?.theme || "dark") === "dark";
    return {
      "circle-radius": [
        "interpolate", ["linear"], ["zoom"],
        4, 1.4,
        7, 2.0,
        10, 2.8,
        13, 4.0,
        16, 6.0,
        18, 7.8,
      ],
      "circle-color": [
        "match",
        ["downcase", ["coalesce", ["get", "tipo"], ""]],
        "georreferenciado", "#ef4444",
        "referencial", "#38bdf8",
        "total", "#f59e0b",
        [
          "interpolate", ["linear"],
          ["max", 1, ["to-number", ["coalesce", ["get", "weight"], ["get", "casos"], ["get", "peso"], 1], 1]],
          1, "#38bdf8",
          10, "#a3e635",
          40, "#facc15",
          150, "#fb923c",
          500, "#ef4444",
        ],
      ],
      "circle-stroke-color": isDark ? "rgba(255,255,255,0.82)" : "rgba(15,23,42,0.72)",
      "circle-stroke-width": [
        "interpolate", ["linear"], ["zoom"],
        4, 0,
        10, 0.35,
        13, 0.9,
        16, 1.3,
        18, 1.6,
      ],
      "circle-opacity": [
        "interpolate", ["linear"], ["zoom"],
        4, 0.58,
        10, 0.72,
        14, 0.85,
        16, 0.92,
      ],
    };
  }

  function createInitialStyle(config, basemapKey) {
    const bm = config.basemaps[basemapKey] || config.basemaps.dark;
    const sources = {
      [BASEMAP_SOURCE_ID]: {
        type: "raster",
        tiles: bm.tiles,
        tileSize: bm.tileSize,
        maxzoom: bm.maxzoom || 19,
        attribution: bm.attribution,
      },
    };
    const layers = [
      {
        id: BG_LAYER_ID,
        type: "background",
        paint: { "background-color": bm.background },
      },
      {
        id: BASEMAP_LAYER_ID,
        type: "raster",
        source: BASEMAP_SOURCE_ID,
        minzoom: 0,
        maxzoom: 22,
      },
    ];

    if (bm.labelTiles && bm.labelTiles.length > 0) {
      sources[LABELS_SOURCE_ID] = {
        type: "raster",
        tiles: bm.labelTiles,
        tileSize: bm.tileSize,
        maxzoom: bm.maxzoom || 16,
      };
      layers.push({
        id: LABELS_LAYER_ID,
        type: "raster",
        source: LABELS_SOURCE_ID,
        minzoom: 0,
        maxzoom: 22,
        paint: { "raster-opacity": 0.9 },
      });
    }

    return { version: 8, sources, layers };
  }

  function addDengueLayers(map, config, initialGeojson, state) {
    if (!map.getSource(SOURCE_ID)) {
      map.addSource(SOURCE_ID, {
        type: "geojson",
        data: initialGeojson,
        buffer: 64,
        maxzoom: 22,
      });
    }

    // Colocar el heatmap debajo de las etiquetas de referencia para conservar legibilidad de nombres
    const beforeLabels = map.getLayer(LABELS_LAYER_ID) ? LABELS_LAYER_ID : undefined;

    // 1. Capa principal de calor GPU-acelerada (sin minzoom/maxzoom restrictivos)
    if (!map.getLayer(HEATMAP_LAYER_ID)) {
      map.addLayer(
        {
          id: HEATMAP_LAYER_ID,
          type: "heatmap",
          source: SOURCE_ID,
          minzoom: 0,
          maxzoom: 24,
          paint: buildHeatmapPaint(config, state),
        },
        beforeLabels
      );
    }

    // 2. Capa opcional de puntos individuales (controlada por toggle del usuario)
    if (!map.getLayer(POINTS_LAYER_ID)) {
      map.addLayer({
        id: POINTS_LAYER_ID,
        type: "circle",
        source: SOURCE_ID,
        minzoom: 0,
        maxzoom: 24,
        layout: {
          visibility: state.showPoints ? "visible" : "none",
        },
        paint: buildPointsPaint(config, state),
      });
    }

    // 3. Capa invisible de interacción para inspeccionar cualquier foco al hacer clic
    if (!map.getLayer(HIT_LAYER_ID)) {
      map.addLayer({
        id: HIT_LAYER_ID,
        type: "circle",
        source: SOURCE_ID,
        minzoom: 0,
        maxzoom: 24,
        paint: {
          "circle-radius": [
            "interpolate", ["linear"], ["zoom"],
            4, 10,
            10, 14,
            16, 20,
          ],
          "circle-opacity": 0,
          "circle-stroke-opacity": 0,
        },
      });
    }
  }

  function updatePaint(map, config, state) {
    if (!map.getLayer(HEATMAP_LAYER_ID)) return;
    const paint = buildHeatmapPaint(config, state);
    for (const [prop, val] of Object.entries(paint)) {
      map.setPaintProperty(HEATMAP_LAYER_ID, prop, val);
    }
    if (map.getLayer(POINTS_LAYER_ID)) {
      const pPaint = buildPointsPaint(config, state);
      for (const [prop, val] of Object.entries(pPaint)) {
        map.setPaintProperty(POINTS_LAYER_ID, prop, val);
      }
    }
  }

  function setPointsVisibility(map, visible) {
    if (!map.getLayer(POINTS_LAYER_ID)) return;
    map.setLayoutProperty(POINTS_LAYER_ID, "visibility", visible ? "visible" : "none");
  }

  function switchBasemap(map, config, state) {
    const bm = config.basemaps[state.basemap] || config.basemaps.dark;
    if (map.getLayer(BG_LAYER_ID)) {
      map.setPaintProperty(BG_LAYER_ID, "background-color", bm.background);
    }

    // Reemplaza fuentes raster base + etiquetas sin tocar ni recargar los datos de dengue
    if (map.getLayer(LABELS_LAYER_ID)) {
      map.removeLayer(LABELS_LAYER_ID);
    }
    if (map.getSource(LABELS_SOURCE_ID)) {
      map.removeSource(LABELS_SOURCE_ID);
    }
    if (map.getLayer(BASEMAP_LAYER_ID)) {
      map.removeLayer(BASEMAP_LAYER_ID);
    }
    if (map.getSource(BASEMAP_SOURCE_ID)) {
      map.removeSource(BASEMAP_SOURCE_ID);
    }

    map.addSource(BASEMAP_SOURCE_ID, {
      type: "raster",
      tiles: bm.tiles,
      tileSize: bm.tileSize,
      maxzoom: bm.maxzoom || 19,
      attribution: bm.attribution,
    });

    map.addLayer(
      {
        id: BASEMAP_LAYER_ID,
        type: "raster",
        source: BASEMAP_SOURCE_ID,
        minzoom: 0,
        maxzoom: 22,
      },
      HEATMAP_LAYER_ID
    );

    if (bm.labelTiles && bm.labelTiles.length > 0) {
      map.addSource(LABELS_SOURCE_ID, {
        type: "raster",
        tiles: bm.labelTiles,
        tileSize: bm.tileSize,
        maxzoom: bm.maxzoom || 16,
      });
      // Encima del heatmap y debajo de los puntos interactivos
      const beforePoints = map.getLayer(POINTS_LAYER_ID) ? POINTS_LAYER_ID : undefined;
      map.addLayer(
        {
          id: LABELS_LAYER_ID,
          type: "raster",
          source: LABELS_SOURCE_ID,
          minzoom: 0,
          maxzoom: 22,
          paint: { "raster-opacity": 0.9 },
        },
        beforePoints
      );
    }

    updatePaint(map, config, state);
  }

  function setData(map, geojson) {
    const src = map.getSource(SOURCE_ID);
    if (src) src.setData(geojson);
  }

  return {
    SOURCE_ID,
    HEATMAP_LAYER_ID,
    POINTS_LAYER_ID,
    HIT_LAYER_ID,
    createInitialStyle,
    addDengueLayers,
    updatePaint,
    setPointsVisibility,
    switchBasemap,
    setData,
  };
})();
