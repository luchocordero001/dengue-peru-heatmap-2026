/* ============================================================================
   Capas vectoriales ST-DBSCAN — Focos, Elipses SDE y Trayectorias 2026
   Renderiza en MapLibre GL JS (sin sprites externos) sobre el mapa de calor:
   - Elipses SDE (fill + contorno por ciclo de vida)
   - Trayectorias históricas por track_id
   - Vectores / flechas de desplazamiento semanal (m/sem)
   - Centroides interactivos con popup y export GeoJSON / CSV para brigadas
   ============================================================================ */

window.DengueClusterLayers = (function () {
  const SRC_ELLIPSES = "clusters-ellipses-src";
  const SRC_TRACKS = "clusters-tracks-src";
  const SRC_VECTORS = "clusters-vectors-src";
  const SRC_ARROWS = "clusters-arrows-src";
  const SRC_CENTROIDS = "clusters-centroids-src";

  const LYR_ELLIPSES_FILL = "clusters-ellipses-fill";
  const LYR_ELLIPSES_LINE = "clusters-ellipses-line";
  const LYR_TRACKS = "clusters-tracks-line";
  const LYR_VECTORS = "clusters-vectors-line";
  const LYR_ARROWS = "clusters-arrows-fill";
  const LYR_CENTROIDS = "clusters-centroids-circle";

  const EMPTY_FC = { type: "FeatureCollection", features: [] };

  const METERS_PER_DEG_LAT = 111320;

  function metersToDegOffset(lng, lat, dxM, dyM) {
    const cosLat = Math.max(0.2, Math.cos((lat * Math.PI) / 180));
    return [lng + dxM / (METERS_PER_DEG_LAT * cosLat), lat + dyM / METERS_PER_DEG_LAT];
  }

  /**
   * Construye un polígono elíptico SDE (24 vértices) en coords [lng, lat].
   * Convención del solver: angle_deg horario desde el Norte [0, 180).
   */
  function buildEllipseRing(lng, lat, majorM, minorM, angleDeg = 0, segments = 24) {
    const a = Math.max(35, Number(majorM) || 80); // semi-eje mayor (Norte cuando angle=0)
    const b = Math.max(30, Number(minorM) || a); // semi-eje menor (Este cuando angle=0)
    const rad = ((Number(angleDeg) || 0) * Math.PI) / 180;
    const cosA = Math.cos(rad);
    const sinA = Math.sin(rad);
    const ring = [];
    for (let i = 0; i <= segments; i++) {
      const t = (i / segments) * Math.PI * 2;
      const lx = Math.cos(t) * b; // perpendicular al eje mayor
      const ly = Math.sin(t) * a; // eje mayor
      // Rotación horaria (azimuth desde Norte)
      const rx = lx * cosA + ly * sinA;
      const ry = -lx * sinA + ly * cosA;
      ring.push(metersToDegOffset(lng, lat, rx, ry));
    }
    return ring;
  }

  /**
   * Construye un pequeño triángulo (punta de flecha) orientado hacia [toLng, toLat].
   */
  function buildArrowHead(fromLng, fromLat, toLng, toLat, headLenM = 55) {
    const cosLat = Math.max(0.2, Math.cos((toLat * Math.PI) / 180));
    const dx = (toLng - fromLng) * METERS_PER_DEG_LAT * cosLat;
    const dy = (toLat - fromLat) * METERS_PER_DEG_LAT;
    const len = Math.hypot(dx, dy);
    if (len < 15) return null;

    const scaled = Math.min(Math.max(headLenM, len * 0.22), Math.max(45, len * 0.45));
    const ux = dx / len;
    const uy = dy / len;
    const px = -uy;
    const py = ux;
    const baseW = scaled * 0.52;

    const tip = [toLng, toLat];
    const left = metersToDegOffset(toLng, toLat, -ux * scaled + px * baseW, -uy * scaled + py * baseW);
    const right = metersToDegOffset(toLng, toLat, -ux * scaled - px * baseW, -uy * scaled - py * baseW);
    return [tip, left, right, tip];
  }

  function stateColorExpression(config) {
    const expr = ["match", ["downcase", ["coalesce", ["get", "state"], "estable"]]];
    for (const [key, meta] of Object.entries(config.clusterStates || {})) {
      expr.push(key, meta.color);
    }
    expr.push("#eab308");
    return expr;
  }

  function addLayers(map, config, visible) {
    const vis = visible ? "visible" : "none";
    const colorExpr = stateColorExpression(config);

    const sources = [SRC_ELLIPSES, SRC_TRACKS, SRC_VECTORS, SRC_ARROWS, SRC_CENTROIDS];
    for (const id of sources) {
      if (!map.getSource(id)) {
        map.addSource(id, { type: "geojson", data: EMPTY_FC });
      }
    }

    if (!map.getLayer(LYR_ELLIPSES_FILL)) {
      map.addLayer({
        id: LYR_ELLIPSES_FILL,
        type: "fill",
        source: SRC_ELLIPSES,
        layout: { visibility: vis },
        paint: {
          "fill-color": colorExpr,
          "fill-opacity": [
            "interpolate", ["linear"], ["zoom"],
            4, 0.08,
            10, 0.16,
            14, 0.20,
            17, 0.18,
          ],
        },
      });
    }

    if (!map.getLayer(LYR_ELLIPSES_LINE)) {
      map.addLayer({
        id: LYR_ELLIPSES_LINE,
        type: "line",
        source: SRC_ELLIPSES,
        layout: { visibility: vis },
        paint: {
          "line-color": colorExpr,
          "line-width": [
            "interpolate", ["linear"], ["zoom"],
            4, 0.6,
            10, 1.3,
            14, 2.0,
            17, 2.4,
          ],
          "line-opacity": 0.9,
          "line-dasharray": [3, 2],
        },
      });
    }

    if (!map.getLayer(LYR_TRACKS)) {
      map.addLayer({
        id: LYR_TRACKS,
        type: "line",
        source: SRC_TRACKS,
        layout: {
          visibility: vis,
          "line-cap": "round",
          "line-join": "round",
        },
        paint: {
          "line-color": colorExpr,
          "line-width": [
            "interpolate", ["linear"], ["zoom"],
            4, 0.8,
            10, 1.6,
            14, 2.4,
          ],
          "line-opacity": 0.55,
        },
      });
    }

    if (!map.getLayer(LYR_VECTORS)) {
      map.addLayer({
        id: LYR_VECTORS,
        type: "line",
        source: SRC_VECTORS,
        layout: {
          visibility: vis,
          "line-cap": "round",
        },
        paint: {
          "line-color": "#f8fafc",
          "line-width": [
            "interpolate", ["linear"], ["zoom"],
            4, 1.0,
            10, 1.8,
            14, 2.6,
          ],
          "line-opacity": 0.92,
        },
      });
    }

    if (!map.getLayer(LYR_ARROWS)) {
      map.addLayer({
        id: LYR_ARROWS,
        type: "fill",
        source: SRC_ARROWS,
        layout: { visibility: vis },
        paint: {
          "fill-color": colorExpr,
          "fill-opacity": 0.96,
          "fill-outline-color": "#0f172a",
        },
      });
    }

    if (!map.getLayer(LYR_CENTROIDS)) {
      map.addLayer({
        id: LYR_CENTROIDS,
        type: "circle",
        source: SRC_CENTROIDS,
        layout: { visibility: vis },
        paint: {
          "circle-radius": [
            "interpolate", ["linear"],
            ["max", 1, ["to-number", ["coalesce", ["get", "cases"], 1], 1]],
            4, 4.2,
            15, 6.2,
            40, 8.2,
            120, 10.6,
            400, 13.5,
          ],
          "circle-color": colorExpr,
          "circle-stroke-color": "#ffffff",
          "circle-stroke-width": [
            "interpolate", ["linear"], ["zoom"],
            4, 0.9,
            11, 1.6,
            16, 2.1,
          ],
          "circle-opacity": 0.94,
        },
      });
    }
  }

  function setVisibility(map, visible) {
    const vis = visible ? "visible" : "none";
    for (const id of [LYR_ELLIPSES_FILL, LYR_ELLIPSES_LINE, LYR_TRACKS, LYR_VECTORS, LYR_ARROWS, LYR_CENTROIDS]) {
      if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", vis);
    }
  }

  /**
   * Actualiza todas las capas ST-DBSCAN para el conjunto de focos filtrados
   * y sus trayectorias acumuladas hasta `endSe`.
   */
  function setData(map, clusters, trackTrailsMap) {
    if (!map.getSource(SRC_CENTROIDS)) return;

    const ellipseFeats = [];
    const vectorFeats = [];
    const arrowFeats = [];
    const centroidFeats = [];
    const trackFeats = [];
    const seenTracks = new Set();

    for (let i = 0; i < clusters.length; i++) {
      const c = clusters[i];
      if (!Array.isArray(c.centroid) || c.centroid.length < 2) continue;
      const [lng, lat] = c.centroid;
      const props = {
        track_id: c.track_id || "",
        cluster_id: c.cluster_id || "",
        se: c.se,
        cases: c.cases,
        houses: c.houses,
        radius_m: c.radius_m,
        major_m: c.major_m,
        minor_m: c.minor_m,
        angle_deg: c.angle_deg,
        ubigeo: c.ubigeo,
        distrito: c.distrito,
        departamento: c.departamento,
        provincia: c.provincia || "",
        regime: c.regime,
        eps_s: c.eps_s,
        eps_t: c.eps_t,
        min_pts: c.min_pts,
        anti_percolacion: Boolean(c.anti_percolacion),
        dx_m: c.dx_m,
        dy_m: c.dy_m,
        speed_m_wk: c.speed_m_wk,
        bearing_deg: c.bearing_deg,
        cardinal: c.cardinal,
        radius_ratio: c.radius_ratio,
        cases_delta_pct: c.cases_delta_pct,
        state: c.state || "estable",
        track_len: c.track_len || 1,
        lng,
        lat,
      };

      centroidFeats.push({
        type: "Feature",
        geometry: { type: "Point", coordinates: [lng, lat] },
        properties: props,
      });

      const major = Number(c.major_m) > 0 ? Number(c.major_m) : Number(c.radius_m) || 120;
      const minor = Number(c.minor_m) > 0 ? Number(c.minor_m) : Number(c.radius_m) || 100;
      ellipseFeats.push({
        type: "Feature",
        geometry: {
          type: "Polygon",
          coordinates: [buildEllipseRing(lng, lat, major, minor, c.angle_deg || 0, 24)],
        },
        properties: props,
      });

      if (Array.isArray(c.prev_centroid) && c.prev_centroid.length >= 2 && Number(c.speed_m_wk || 0) >= 15) {
        const [pLng, pLat] = c.prev_centroid;
        vectorFeats.push({
          type: "Feature",
          geometry: { type: "LineString", coordinates: [[pLng, pLat], [lng, lat]] },
          properties: props,
        });
        const head = buildArrowHead(pLng, pLat, lng, lat, Math.max(40, Math.min(180, (c.speed_m_wk || 80) * 0.28)));
        if (head) {
          arrowFeats.push({
            type: "Feature",
            geometry: { type: "Polygon", coordinates: [head] },
            properties: props,
          });
        }
      }

      if (trackTrailsMap && c.track_id && !seenTracks.has(c.track_id)) {
        seenTracks.add(c.track_id);
        const trail = trackTrailsMap.get(c.track_id);
        if (trail && trail.length >= 2) {
          trackFeats.push({
            type: "Feature",
            geometry: { type: "LineString", coordinates: trail },
            properties: { track_id: c.track_id, state: c.state || "estable" },
          });
        }
      }
    }

    map.getSource(SRC_ELLIPSES).setData({ type: "FeatureCollection", features: ellipseFeats });
    map.getSource(SRC_TRACKS).setData({ type: "FeatureCollection", features: trackFeats });
    map.getSource(SRC_VECTORS).setData({ type: "FeatureCollection", features: vectorFeats });
    map.getSource(SRC_ARROWS).setData({ type: "FeatureCollection", features: arrowFeats });
    map.getSource(SRC_CENTROIDS).setData({ type: "FeatureCollection", features: centroidFeats });
  }

  function buildExportGeojson(clusters, meta = {}) {
    return {
      type: "FeatureCollection",
      metadata: Object.assign({ exported_at: new Date().toISOString(), count: clusters.length }, meta),
      features: clusters
        .filter((c) => Array.isArray(c.centroid) && c.centroid.length >= 2)
        .map((c) => ({
          type: "Feature",
          geometry: { type: "Point", coordinates: [c.centroid[0], c.centroid[1]] },
          properties: {
            track_id: c.track_id || "",
            semana: c.se,
            departamento: c.departamento,
            provincia: c.provincia || "",
            distrito: c.distrito,
            ubigeo: c.ubigeo,
            estado: c.state,
            casos: c.cases,
            viviendas: c.houses,
            radio_m: c.radius_m,
            elipse_mayor_m: c.major_m,
            elipse_menor_m: c.minor_m,
            angulo_deg: c.angle_deg,
            velocidad_m_sem: c.speed_m_wk,
            rumbo_deg: c.bearing_deg,
            cardinal: c.cardinal,
            delta_casos_pct: c.cases_delta_pct,
            radio_ratio: c.radius_ratio,
            regimen: c.regime,
            eps_s: c.eps_s,
            eps_t: c.eps_t,
            min_pts: c.min_pts,
            anti_percolacion: Boolean(c.anti_percolacion),
          },
        })),
    };
  }

  function csvCell(v) {
    if (v === null || v === undefined) return "";
    const s = String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }

  function buildExportCsv(clusters) {
    const headers = [
      "track_id", "se", "departamento", "provincia", "distrito", "ubigeo",
      "lng", "lat", "state", "cases", "houses", "radius_m", "major_m", "minor_m",
      "speed_m_wk", "bearing_deg", "cardinal", "cases_delta_pct", "radius_ratio",
      "regime", "eps_s", "eps_t", "min_pts", "anti_percolacion",
    ];
    const lines = [headers.join(",")];
    for (const c of clusters) {
      const [lng, lat] = Array.isArray(c.centroid) ? c.centroid : ["", ""];
      lines.push(
        [
          c.track_id, c.se, c.departamento, c.provincia || "", c.distrito, c.ubigeo,
          lng, lat, c.state, c.cases, c.houses, c.radius_m, c.major_m, c.minor_m,
          c.speed_m_wk, c.bearing_deg, c.cardinal, c.cases_delta_pct, c.radius_ratio,
          c.regime, c.eps_s, c.eps_t, c.min_pts, c.anti_percolacion ? "true" : "false",
        ].map(csvCell).join(",")
      );
    }
    return lines.join("\n");
  }

  return {
    LYR_CENTROIDS,
    LYR_ELLIPSES_FILL,
    addLayers,
    setVisibility,
    setData,
    buildExportGeojson,
    buildExportCsv,
  };
})();
