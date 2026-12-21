/* ============================================================================
   Capa vectorial de límites distritales del Perú — MapLibre GL JS
   - Fronteras finas y sutiles en z4–z7, nítidas en z8–z18.
   - Adaptación automática a Oscuro / Claro / Calles.
   - Resaltado de alto contraste para Departamento / Provincia / Distrito activo.
   - Solo líneas (cero fill): nunca bloquea clics ni tooltips en puntos/focos.
   ============================================================================ */

window.DengueBoundaryLayers = (function () {
  const SOURCE_ID = "peru-distritos-boundaries";
  const LYR_ALL = "boundaries-all-line";
  const LYR_HL_GLOW = "boundaries-highlight-glow";
  const LYR_HL_LINE = "boundaries-highlight-line";

  const EMPTY_FILTER = ["==", ["get", "ubigeo"], "__NONE__"];

  function getPalette(theme) {
    if (theme === "light") {
      return {
        allColor: "#1e293b",
        hlGlow: "rgba(255, 255, 255, 0.85)",
        hlColor: "#1d4ed8",
      };
    }
    return {
      allColor: "#cbd5e1",
      hlGlow: "rgba(15, 23, 42, 0.82)",
      hlColor: "#38bdf8",
    };
  }

  function addLayers(map, config, geojson, state, beforeLayerId) {
    if (!geojson || !Array.isArray(geojson.features) || geojson.features.length === 0) return;

    const theme = config.basemaps[state.basemap]?.theme || "dark";
    const pal = getPalette(theme);
    const vis = state.showBoundaries ? "visible" : "none";
    const before = beforeLayerId && map.getLayer(beforeLayerId) ? beforeLayerId : undefined;

    if (!map.getSource(SOURCE_ID)) {
      map.addSource(SOURCE_ID, {
        type: "geojson",
        data: geojson,
        tolerance: 0.25,
      });
    }

    if (!map.getLayer(LYR_ALL)) {
      map.addLayer(
        {
          id: LYR_ALL,
          type: "line",
          source: SOURCE_ID,
          layout: {
            visibility: vis,
            "line-join": "round",
            "line-cap": "round",
          },
          paint: {
            "line-color": pal.allColor,
            "line-width": [
              "interpolate", ["linear"], ["zoom"],
              4, 0.35,
              7, 0.65,
              10, 1.1,
              13, 1.55,
              16, 2.0,
            ],
            "line-opacity": [
              "interpolate", ["linear"], ["zoom"],
              4, 0.22,
              7, 0.36,
              10, 0.56,
              13, 0.72,
              16, 0.82,
            ],
          },
        },
        before
      );
    }

    if (!map.getLayer(LYR_HL_GLOW)) {
      map.addLayer(
        {
          id: LYR_HL_GLOW,
          type: "line",
          source: SOURCE_ID,
          filter: EMPTY_FILTER,
          layout: {
            visibility: vis,
            "line-join": "round",
            "line-cap": "round",
          },
          paint: {
            "line-color": pal.hlGlow,
            "line-width": [
              "interpolate", ["linear"], ["zoom"],
              5, 3.0,
              10, 4.8,
              14, 6.2,
              17, 7.0,
            ],
            "line-opacity": 0.9,
          },
        },
        before
      );
    }

    if (!map.getLayer(LYR_HL_LINE)) {
      map.addLayer(
        {
          id: LYR_HL_LINE,
          type: "line",
          source: SOURCE_ID,
          filter: EMPTY_FILTER,
          layout: {
            visibility: vis,
            "line-join": "round",
            "line-cap": "round",
          },
          paint: {
            "line-color": pal.hlColor,
            "line-width": [
              "interpolate", ["linear"], ["zoom"],
              5, 1.4,
              10, 2.2,
              14, 3.0,
              17, 3.4,
            ],
            "line-opacity": 0.98,
          },
        },
        before
      );
    }
  }

  function setVisibility(map, visible) {
    const vis = visible ? "visible" : "none";
    for (const id of [LYR_ALL, LYR_HL_GLOW, LYR_HL_LINE]) {
      if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", vis);
    }
  }

  function updateTheme(map, config, basemapKey) {
    const theme = config.basemaps[basemapKey]?.theme || "dark";
    const pal = getPalette(theme);
    if (map.getLayer(LYR_ALL)) map.setPaintProperty(LYR_ALL, "line-color", pal.allColor);
    if (map.getLayer(LYR_HL_GLOW)) map.setPaintProperty(LYR_HL_GLOW, "line-color", pal.hlGlow);
    if (map.getLayer(LYR_HL_LINE)) map.setPaintProperty(LYR_HL_LINE, "line-color", pal.hlColor);
  }

  function updateHighlight(map, scope = {}) {
    if (!map.getLayer(LYR_HL_LINE) || !map.getLayer(LYR_HL_GLOW)) return;
    let filter = EMPTY_FILTER;
    if (scope.ubigeo) {
      filter = ["==", ["get", "ubigeo"], String(scope.ubigeo).padStart(6, "0")];
    } else if (scope.departamento && scope.provincia) {
      filter = [
        "all",
        ["==", ["get", "departamento"], String(scope.departamento).toUpperCase()],
        ["==", ["get", "provincia"], String(scope.provincia).toUpperCase()],
      ];
    } else if (scope.departamento) {
      filter = ["==", ["get", "departamento"], String(scope.departamento).toUpperCase()];
    }
    map.setFilter(LYR_HL_GLOW, filter);
    map.setFilter(LYR_HL_LINE, filter);
  }

  return {
    SOURCE_ID,
    LYR_ALL,
    LYR_HL_LINE,
    addLayers,
    setVisibility,
    updateTheme,
    updateHighlight,
  };
})();
