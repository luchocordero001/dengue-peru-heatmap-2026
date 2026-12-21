/* ============================================================================
   "Ver si hay casos de dengue en mi zona" — Consulta ciudadana 100 % local
   Cálculo radial en el navegador (250 m / 500 m / 1 km), cero envío de ubicación.
   ============================================================================ */

window.DengueMyZone = (function () {
  const SRC_RINGS = "user-zone-rings-src";
  const SRC_PIN = "user-zone-pin-src";
  const LYR_RINGS_FILL = "user-zone-rings-fill";
  const LYR_RINGS_LINE = "user-zone-rings-line";
  const LYR_PIN_HALO = "user-zone-pin-halo";
  const LYR_PIN_CORE = "user-zone-pin-core";

  const RADII_M = [1000, 500, 250];
  const EARTH_R = 6371000;
  const DEG2RAD = Math.PI / 180;

  function haversineM(lng1, lat1, lng2, lat2) {
    const dLat = (lat2 - lat1) * DEG2RAD;
    const dLng = (lng2 - lng1) * DEG2RAD;
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * DEG2RAD) * Math.cos(lat2 * DEG2RAD) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 2 * EARTH_R * Math.asin(Math.min(1, Math.sqrt(a)));
  }

  function makeCircleFeature(lng, lat, radiusM, label) {
    const steps = 64;
    const coords = [];
    const latRad = lat * DEG2RAD;
    const dLat = (radiusM / EARTH_R) / DEG2RAD;
    const dLng = dLat / Math.max(0.15, Math.cos(latRad));
    for (let i = 0; i <= steps; i++) {
      const theta = (i / steps) * 2 * Math.PI;
      coords.push([
        Number((lng + dLng * Math.cos(theta)).toFixed(6)),
        Number((lat + dLat * Math.sin(theta)).toFixed(6)),
      ]);
    }
    return {
      type: "Feature",
      geometry: { type: "Polygon", coordinates: [coords] },
      properties: { radius_m: radiusM, label },
    };
  }

  function pointInRing(lng, lat, ring) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const xi = ring[i][0], yi = ring[i][1];
      const xj = ring[j][0], yj = ring[j][1];
      const intersect = (yi > lat) !== (yj > lat) && lng < ((xj - xi) * (lat - yi)) / ((yj - yi) || 1e-12) + xi;
      if (intersect) inside = !inside;
    }
    return inside;
  }

  function pointInPolygon(lng, lat, coords) {
    if (!coords || !coords.length) return false;
    if (!pointInRing(lng, lat, coords[0])) return false;
    for (let h = 1; h < coords.length; h++) {
      if (pointInRing(lng, lat, coords[h])) return false;
    }
    return true;
  }

  function findDistrictAt(lng, lat, allData) {
    const bFeats = allData?.boundaries?.features || [];
    for (const f of bFeats) {
      const g = f.geometry;
      if (!g) continue;
      if (g.type === "Polygon" && pointInPolygon(lng, lat, g.coordinates)) {
        return f.properties || null;
      }
      if (g.type === "MultiPolygon") {
        for (const poly of g.coordinates) {
          if (pointInPolygon(lng, lat, poly)) return f.properties || null;
        }
      }
    }
    // Fallback al distrito más cercano en distritos_index.json
    const dists = allData?.index?.distritos || [];
    let best = null;
    let bestD = Infinity;
    for (const d of dists) {
      const dist = haversineM(lng, lat, d.lng, d.lat);
      if (dist < bestD) {
        bestD = dist;
        best = d;
      }
    }
    if (best && bestD <= 25000) {
      return {
        ubigeo: best.ubigeo,
        departamento: best.departamento,
        provincia: best.provincia,
        distrito: best.distrito,
      };
    }
    return null;
  }

  function evaluateZone(lng, lat, allData) {
    const lastSe = Number(allData?.metadata?.ultima_semana || 49);
    const recentMinSe = Math.max(1, lastSe - 3); // últimas 4 semanas (SE 46–49)

    // Pre-filtro rápido por caja ~1.2 km en grados
    const dLatBox = 0.0115;
    const dLngBox = 0.0125;

    let recent250 = 0, recent500 = 0, recent1000 = 0;
    let year250 = 0, year500 = 0, year1000 = 0;
    let recentRef1000 = 0;
    let nearestRecentM = null;
    let nearestYearM = null;

    const pts = allData?.weeklyPoints || [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const pLng = p[0], pLat = p[1];
      if (Math.abs(pLat - lat) > dLatBox || Math.abs(pLng - lng) > dLngBox) continue;

      const dist = haversineM(lng, lat, pLng, pLat);
      if (dist > 1000) continue;

      const w = Number(p[2] || 1);
      const tipoCode = p[4]; // 0 = georreferenciado (domicilio), 1 = referencial
      const se = p[5];
      const isRecent = se >= recentMinSe && se <= lastSe;

      if (tipoCode === 0) {
        year1000 += w;
        if (dist <= 500) year500 += w;
        if (dist <= 250) year250 += w;
        if (nearestYearM === null || dist < nearestYearM) nearestYearM = dist;

        if (isRecent) {
          recent1000 += w;
          if (dist <= 500) recent500 += w;
          if (dist <= 250) recent250 += w;
          if (nearestRecentM === null || dist < nearestRecentM) nearestRecentM = dist;
        }
      } else if (isRecent) {
        recentRef1000 += w;
      }
    }

    // Foco ST-DBSCAN más cercano en las 2 últimas semanas (SE 49 o SE 48)
    let nearestCluster = null;
    const weeksMap = allData?.clusters?.weeks || {};
    const checkSes = [lastSe, lastSe - 1];
    for (const se of checkSes) {
      const list = weeksMap[String(se)] || [];
      for (const c of list) {
        const [cLng, cLat] = c.centroid || [0, 0];
        if (Math.abs(cLat - lat) > 0.035 || Math.abs(cLng - lng) > 0.035) continue;
        const dist = haversineM(lng, lat, cLng, cLat);
        if (dist <= 2500 && (!nearestCluster || dist < nearestCluster.distM)) {
          nearestCluster = {
            distM: Math.round(dist),
            se,
            cases: c.cases,
            state: c.state,
            distrito: c.distrito,
            radiusM: Math.round(c.radius_m || 0),
          };
        }
      }
      if (nearestCluster && nearestCluster.distM <= 1000) break;
    }

    const districtProps = findDistrictAt(lng, lat, allData);
    let districtStats = null;
    if (districtProps?.ubigeo) {
      districtStats = (allData?.index?.distritos || []).find((d) => d.ubigeo === districtProps.ubigeo) || null;
    }

    const pctGeo = districtStats && Number.isFinite(Number(districtStats.pct_geo))
      ? Number(districtStats.pct_geo)
      : null;

    let level = "none";
    let headline = "Sin casos domiciliarios cercanos reportados";
    if (recent250 > 0 || (nearestCluster && nearestCluster.distM <= 350)) {
      level = "high";
      headline = "Actividad muy cercana a tu casa (≤ 250 m)";
    } else if (recent500 > 0 || recent1000 > 0 || (nearestCluster && nearestCluster.distM <= 1000)) {
      level = "medium";
      headline = "Actividad reciente en tu barrio (≤ 1 km)";
    } else if (year1000 > 0) {
      level = "low";
      headline = "Sin casos recientes cercanos (con historial 2026)";
    }

    return {
      lng,
      lat,
      recentRange: `SE ${String(recentMinSe).padStart(2, "0")}–${String(lastSe).padStart(2, "0")}`,
      recent: { r250: recent250, r500: recent500, r1000: recent1000, ref1000: recentRef1000 },
      year: { r250: year250, r500: year500, r1000: year1000 },
      nearestRecentM: nearestRecentM !== null ? Math.round(nearestRecentM) : null,
      nearestYearM: nearestYearM !== null ? Math.round(nearestYearM) : null,
      nearestCluster,
      district: districtProps,
      districtCases2026: districtStats ? Number(districtStats.casos || 0) : null,
      pctGeo,
      level,
      headline,
    };
  }

  function ensureLayers(map) {
    if (!map) return;
    if (!map.getSource(SRC_RINGS)) {
      map.addSource(SRC_RINGS, { type: "geojson", data: { type: "FeatureCollection", features: [] } });
    }
    if (!map.getSource(SRC_PIN)) {
      map.addSource(SRC_PIN, { type: "geojson", data: { type: "FeatureCollection", features: [] } });
    }
    if (!map.getLayer(LYR_RINGS_FILL)) {
      map.addLayer({
        id: LYR_RINGS_FILL,
        type: "fill",
        source: SRC_RINGS,
        paint: {
          "fill-color": [
            "match",
            ["get", "radius_m"],
            250, "rgba(239, 68, 68, 0.14)",
            500, "rgba(249, 115, 22, 0.08)",
            "rgba(56, 189, 248, 0.05)",
          ],
          "fill-opacity": 1,
        },
      });
    }
    if (!map.getLayer(LYR_RINGS_LINE)) {
      map.addLayer({
        id: LYR_RINGS_LINE,
        type: "line",
        source: SRC_RINGS,
        paint: {
          "line-color": [
            "match",
            ["get", "radius_m"],
            250, "#ef4444",
            500, "#f97316",
            "#38bdf8",
          ],
          "line-width": [
            "match",
            ["get", "radius_m"],
            250, 2.2,
            500, 1.6,
            1.2,
          ],
          "line-dasharray": [3, 2],
          "line-opacity": 0.9,
        },
      });
    }
    if (!map.getLayer(LYR_PIN_HALO)) {
      map.addLayer({
        id: LYR_PIN_HALO,
        type: "circle",
        source: SRC_PIN,
        paint: {
          "circle-radius": 14,
          "circle-color": "#2563eb",
          "circle-opacity": 0.25,
          "circle-stroke-width": 1.5,
          "circle-stroke-color": "#60a5fa",
        },
      });
    }
    if (!map.getLayer(LYR_PIN_CORE)) {
      map.addLayer({
        id: LYR_PIN_CORE,
        type: "circle",
        source: SRC_PIN,
        paint: {
          "circle-radius": 6,
          "circle-color": "#2563eb",
          "circle-stroke-width": 2.4,
          "circle-stroke-color": "#ffffff",
        },
      });
    }
  }

  function setMarkerAndRings(map, lng, lat) {
    if (!map) return;
    ensureLayers(map);
    const rings = RADII_M.map((r) => makeCircleFeature(lng, lat, r, r >= 1000 ? "1 km" : `${r} m`));
    map.getSource(SRC_RINGS).setData({ type: "FeatureCollection", features: rings });
    map.getSource(SRC_PIN).setData({
      type: "FeatureCollection",
      features: [{ type: "Feature", geometry: { type: "Point", coordinates: [lng, lat] }, properties: {} }],
    });
  }

  function clearMarkerAndRings(map) {
    if (!map) return;
    const s1 = map.getSource(SRC_RINGS);
    if (s1) s1.setData({ type: "FeatureCollection", features: [] });
    const s2 = map.getSource(SRC_PIN);
    if (s2) s2.setData({ type: "FeatureCollection", features: [] });
  }

  function isInsidePeru(lng, lat) {
    return lat >= -18.6 && lat <= 0.3 && lng >= -81.8 && lng <= -68.2;
  }

  return {
    evaluateZone,
    ensureLayers,
    setMarkerAndRings,
    clearMarkerAndRings,
    isInsidePeru,
  };
})();
