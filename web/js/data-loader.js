/* ============================================================================
   Cargador y normalizador de datos — DGE Dengue Heatmap Perú
   Consume web/data/dengue_points.geojson + web/data/distritos_index.json
   con respaldo limpio a window.DENGUE_FALLBACK_DATA si aún no existen.
   ============================================================================ */

window.DengueDataLoader = (function () {
  function normStr(val, fallback = "") {
    if (val === null || val === undefined) return fallback;
    return String(val).trim();
  }

  function normUpper(val, fallback = "SIN DATO") {
    const s = normStr(val, fallback);
    return s ? s.toUpperCase() : fallback;
  }

  function normUbigeo(val) {
    const s = normStr(val, "");
    if (!s) return "";
    return /^\d+$/.test(s) ? s.padStart(6, "0") : s;
  }

  function isValidPeruCoord(lng, lat) {
    return (
      typeof lng === "number" &&
      typeof lat === "number" &&
      Number.isFinite(lng) &&
      Number.isFinite(lat) &&
      lat >= -19.2 &&
      lat <= 0.6 &&
      lng >= -82.2 &&
      lng <= -68.0
    );
  }

  function normalizeFeature(raw) {
    if (!raw || raw.type !== "Feature" || !raw.geometry || raw.geometry.type !== "Point") {
      return null;
    }
    const coords = raw.geometry.coordinates;
    if (!Array.isArray(coords) || coords.length < 2) return null;
    const lng = Number(coords[0]);
    const lat = Number(coords[1]);
    if (!isValidPeruCoord(lng, lat)) return null;

    const p = raw.properties || {};
    const weightRaw = Number(p.weight ?? p.casos ?? p.peso ?? 1);
    const weight = Number.isFinite(weightRaw) && weightRaw >= 1 ? weightRaw : 1;

    const anioNum = p.anio !== undefined && p.anio !== null && p.anio !== "" ? Number(p.anio) : null;
    const semanaNum = p.semana !== undefined && p.semana !== null && p.semana !== "" ? Number(p.semana) : null;

    const toNonNegInt = (v) => {
      const n = Number(v);
      return Number.isFinite(n) && n >= 0 ? n : null;
    };

    return {
      type: "Feature",
      geometry: { type: "Point", coordinates: [lng, lat] },
      properties: {
        weight,
        departamento: normUpper(p.departamento, "SIN DEPARTAMENTO"),
        provincia: normUpper(p.provincia, "SIN PROVINCIA"),
        distrito: normUpper(p.distrito, "SIN DISTRITO"),
        ubigeo: normUbigeo(p.ubigeo),
        anio: Number.isFinite(anioNum) ? anioNum : null,
        semana: Number.isFinite(semanaNum) ? semanaNum : null,
        tipo: normStr(p.tipo, ""),
        confirmados: toNonNegInt(p.confirmados),
        probables: toNonNegInt(p.probables),
        sin_alarma: toNonNegInt(p.sin_alarma),
        con_alarma: toNonNegInt(p.con_alarma),
        grave: toNonNegInt(p.grave),
      },
    };
  }

  function buildIndexFromFeatures(features, externalDistritos) {
    const byKey = new Map();

    // Semilla desde distritos_index.json si está disponible
    if (Array.isArray(externalDistritos)) {
      for (const d of externalDistritos) {
        const departamento = normUpper(d.departamento);
        const provincia = normUpper(d.provincia);
        const distrito = normUpper(d.distrito);
        const ubigeo = normUbigeo(d.ubigeo);
        const key = ubigeo || `${departamento}|${provincia}|${distrito}`;

        const lat = Number(d.lat);
        const lng = Number(d.lng);
        const bbox = Array.isArray(d.bbox) && d.bbox.length === 4 && d.bbox.every((n) => Number.isFinite(Number(n)))
          ? d.bbox.map(Number)
          : null;

        byKey.set(key, {
          key,
          ubigeo,
          departamento,
          provincia,
          distrito,
          lat: Number.isFinite(lat) ? lat : null,
          lng: Number.isFinite(lng) ? lng : null,
          casos: 0,
          puntos: 0,
          externalCasos: Number.isFinite(Number(d.casos)) ? Number(d.casos) : null,
          minLng: bbox ? bbox[0] : Infinity,
          minLat: bbox ? bbox[1] : Infinity,
          maxLng: bbox ? bbox[2] : -Infinity,
          maxLat: bbox ? bbox[3] : -Infinity,
          sumLat: 0,
          sumLng: 0,
        });
      }
    }

    const yearsSet = new Set();
    const weeksSet = new Set();
    const tiposSet = new Set();
    let totalCasos = 0;

    for (const f of features) {
      const p = f.properties;
      const [lng, lat] = f.geometry.coordinates;
      const key = p.ubigeo || `${p.departamento}|${p.provincia}|${p.distrito}`;

      if (p.anio !== null) yearsSet.add(p.anio);
      if (p.semana !== null) weeksSet.add(p.semana);
      if (p.tipo) tiposSet.add(p.tipo.toLowerCase());
      totalCasos += p.weight;

      let entry = byKey.get(key);
      if (!entry) {
        entry = {
          key,
          ubigeo: p.ubigeo,
          departamento: p.departamento,
          provincia: p.provincia,
          distrito: p.distrito,
          lat: null,
          lng: null,
          casos: 0,
          puntos: 0,
          externalCasos: null,
          minLng: Infinity,
          minLat: Infinity,
          maxLng: -Infinity,
          maxLat: -Infinity,
          sumLat: 0,
          sumLng: 0,
        };
        byKey.set(key, entry);
      }

      entry.casos += p.weight;
      entry.puntos += 1;
      entry.sumLat += lat;
      entry.sumLng += lng;
      if (lng < entry.minLng) entry.minLng = lng;
      if (lat < entry.minLat) entry.minLat = lat;
      if (lng > entry.maxLng) entry.maxLng = lng;
      if (lat > entry.maxLat) entry.maxLat = lat;
    }

    const distritos = [];
    for (const entry of byKey.values()) {
      // Solo incluimos distritos con puntos reales cargables en el mapa
      if (entry.puntos === 0) continue;
      const lat = entry.lat ?? entry.sumLat / entry.puntos;
      const lng = entry.lng ?? entry.sumLng / entry.puntos;
      distritos.push({
        key: entry.key,
        ubigeo: entry.ubigeo,
        departamento: entry.departamento,
        provincia: entry.provincia,
        distrito: entry.distrito,
        lat,
        lng,
        casos: entry.casos,
        puntos: entry.puntos,
        bbox: [entry.minLng, entry.minLat, entry.maxLng, entry.maxLat],
        searchText: `${entry.distrito} ${entry.provincia} ${entry.departamento} ${entry.ubigeo}`
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .toUpperCase(),
      });
    }

    distritos.sort((a, b) => b.casos - a.casos || a.distrito.localeCompare(b.distrito, "es"));

    // Árbol Departamento -> Provincia -> Distrito
    const departamentos = Array.from(new Set(distritos.map((d) => d.departamento))).sort((a, b) => a.localeCompare(b, "es"));
    const years = Array.from(yearsSet).sort((a, b) => a - b);
    const weeks = Array.from(weeksSet).sort((a, b) => a - b);
    const tipos = Array.from(tiposSet).sort();

    return {
      distritos,
      departamentos,
      years,
      weeks,
      tipos,
      totalCasos,
      totalPuntos: features.length,
      totalDistritos: distritos.length,
    };
  }

  async function fetchJsonSafe(url) {
    const res = await fetch(url, { cache: "default" });
    if (!res.ok) throw new Error(`HTTP ${res.status} al cargar ${url}`);
    return res.json();
  }

  function normalizeClustersPayload(raw) {
    if (!raw || !raw.weeks || typeof raw.weeks !== "object") return null;
    const bySe = new Map();
    const trailsByTrack = new Map();
    const allTracks = raw.tracks || {};
    const distByUbigeo = {};

    const seKeys = Object.keys(raw.weeks)
      .map(Number)
      .filter(Number.isFinite)
      .sort((a, b) => a - b);

    for (const se of seKeys) {
      const list = raw.weeks[String(se)];
      if (!Array.isArray(list)) continue;
      const normList = [];
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        if (!c || !Array.isArray(c.centroid) || c.centroid.length < 2) continue;
        const sde = c.sde || {};
        const params = c.params || {};
        const tMeta = c.track_id ? allTracks[c.track_id] : null;
        const rec = {
          cluster_id: c.id || c.cluster_id || "",
          track_id: c.track_id || "",
          se: Number(c.se ?? se),
          didx: c.didx,
          ubigeo: normUbigeo(c.ubigeo),
          distrito: normUpper(c.distrito),
          departamento: normUpper(c.departamento),
          provincia: normStr(c.provincia, ""),
          centroid: [Number(c.centroid[0]), Number(c.centroid[1])],
          prev_centroid: Array.isArray(c.prev_centroid) && c.prev_centroid.length >= 2
            ? [Number(c.prev_centroid[0]), Number(c.prev_centroid[1])]
            : null,
          radius_m: Number(c.radius_m || 0),
          major_m: Number(sde.major_m ?? c.major_m ?? c.radius_m ?? 0),
          minor_m: Number(sde.minor_m ?? c.minor_m ?? c.radius_m ?? 0),
          angle_deg: Number(sde.angle_deg ?? c.angle_deg ?? 0),
          cases: Number(c.cases || 0),
          houses: Number(c.houses || 0),
          regime: normStr(c.regime, "BWh_normal"),
          eps_s: Number(params.eps_s ?? c.eps_s ?? 0),
          eps_t: Number(params.eps_t ?? c.eps_t ?? 0),
          min_pts: Number(params.min_pts ?? c.min_pts ?? 0),
          anti_percolacion: Boolean(params.anti_percolacion ?? c.anti_percolacion),
          dx_m: Number(c.dx_m || 0),
          dy_m: Number(c.dy_m || 0),
          speed_m_wk: Number(c.speed_m_wk || 0),
          bearing_deg: Number(c.bearing_deg || 0),
          cardinal: normStr(c.cardinal, ""),
          radius_ratio: Number(c.radius_ratio || 1),
          cases_delta_pct: Number.isFinite(Number(c.cases_delta_pct)) ? Number(c.cases_delta_pct) : null,
          age_wk: Number(c.age_wk || 1),
          merged_from: Array.isArray(c.merged_from) ? c.merged_from : [],
          state: normStr(c.state, "estable").toLowerCase(),
          track_len: tMeta ? Number(tMeta.weeks_active || 1) : 1,
        };
        normList.push(rec);

        if (rec.track_id) {
          let arr = trailsByTrack.get(rec.track_id);
          if (!arr) {
            arr = [];
            trailsByTrack.set(rec.track_id, arr);
          }
          arr.push({ se: rec.se, coord: rec.centroid });
        }
      }
      bySe.set(se, normList);
    }

    // Ordenar trayectorias por SE ascendente
    for (const arr of trailsByTrack.values()) {
      arr.sort((a, b) => a.se - b.se);
    }

    if (raw.regimes_by_district && typeof raw.regimes_by_district === "object") {
      Object.assign(distByUbigeo, raw.regimes_by_district);
    }

    return {
      metadata: raw.metadata || {},
      bySe,
      tracks: allTracks,
      trailsByTrack,
      regimesByDistrict: distByUbigeo,
      regimeFields: raw.metadata?.regimes_tuple_fields || [
        "se", "regime", "eps_s", "eps_t", "min_pts", "anti_percolacion",
        "geo_cases_wk", "growth_pct", "t_mean_c", "precip_14d_mm",
      ],
    };
  }

  async function loadAll(config) {
    const t0 = performance.now();

    // Carga paralela única de datos semanales, índice, clústeres ST-DBSCAN y benchmarks
    const requests = [
      config.dataPaths.weekly ? fetchJsonSafe(config.dataPaths.weekly) : Promise.reject("no weekly"),
      fetchJsonSafe(config.dataPaths.index),
      config.dataPaths.clusters ? fetchJsonSafe(config.dataPaths.clusters) : Promise.reject("no clusters"),
      config.dataPaths.solverMetrics ? fetchJsonSafe(config.dataPaths.solverMetrics) : Promise.reject("no metrics"),
      config.dataPaths.boundaries ? fetchJsonSafe(config.dataPaths.boundaries) : Promise.reject("no boundaries"),
      config.dataPaths.forecast ? fetchJsonSafe(config.dataPaths.forecast) : Promise.reject("no forecast"),
      config.dataPaths.backtest ? fetchJsonSafe(config.dataPaths.backtest) : Promise.reject("no backtest"),
      config.dataPaths.vaccines ? fetchJsonSafe(config.dataPaths.vaccines) : Promise.reject("no vaccines"),
    ];
    const [weeklyRes, idxRes, clustersRes, metricsRes, boundariesRes, forecastRes, backtestRes, vaccinesRes] = await Promise.allSettled(requests);
    const tFetch = performance.now();

    const clustersData = clustersRes.status === "fulfilled"
      ? normalizeClustersPayload(clustersRes.value)
      : null;
    const solverMetrics = metricsRes.status === "fulfilled" ? metricsRes.value : null;
    const boundariesData = boundariesRes.status === "fulfilled" && boundariesRes.value?.features?.length
      ? boundariesRes.value
      : null;
    const forecastData = forecastRes.status === "fulfilled" && (forecastRes.value?.scopes || forecastRes.value?.series)
      ? forecastRes.value
      : null;
    const backtestData = backtestRes.status === "fulfilled" && backtestRes.value?.scopes
      ? backtestRes.value
      : null;
    const vaccinesData = vaccinesRes.status === "fulfilled" && vaccinesRes.value?.national
      ? vaccinesRes.value
      : null;

    if (
      weeklyRes.status === "fulfilled" &&
      weeklyRes.value &&
      Array.isArray(weeklyRes.value.points) &&
      weeklyRes.value.points.length > 0 &&
      idxRes.status === "fulfilled" &&
      idxRes.value &&
      Array.isArray(idxRes.value.distritos) &&
      idxRes.value.distritos.length > 0
    ) {
      const ds = buildWeeklyDataset(weeklyRes.value, idxRes.value);
      const tEnd = performance.now();
      ds.clusters = clustersData;
      ds.solverMetrics = solverMetrics;
      ds.boundaries = boundariesData;
      ds.forecast = forecastData;
      ds.backtest = backtestData;
      ds.vaccines = vaccinesData;
      ds.loadTiming = {
        fetchMs: Math.round(tFetch - t0),
        parseMs: Math.round(tEnd - tFetch),
        totalLoaderMs: Math.round(tEnd - t0),
      };
      return ds;
    }

    // 2. Fallback al GeoJSON anual/estándar
    let rawGeojson = null;
    let rawIndex = idxRes.status === "fulfilled" ? idxRes.value : null;
    let usedFallback = false;

    try {
      const geo = await fetchJsonSafe(config.dataPaths.geojson);
      if (geo && Array.isArray(geo.features) && geo.features.length > 0) {
        rawGeojson = geo;
      }
    } catch (err) {
      console.warn("[DengueDataLoader] GeoJSON no disponible:", err);
    }

    if (!rawGeojson) {
      usedFallback = true;
      rawGeojson = window.DENGUE_FALLBACK_DATA.geojson;
      rawIndex = window.DENGUE_FALLBACK_DATA.index;
    }

    const features = [];
    for (const f of rawGeojson.features) {
      const norm = normalizeFeature(f);
      if (norm) features.push(norm);
    }

    const externalDistritos = rawIndex?.distritos || [];
    const index = buildIndexFromFeatures(features, externalDistritos);

    const coordKeys = new Set();
    for (const f of features) {
      const [lng, lat] = f.geometry.coordinates;
      coordKeys.add(`${lng.toFixed(5)}|${lat.toFixed(5)}`);
    }
    const isStackedCentroids =
      index.totalDistritos > 0 &&
      index.totalPuntos > index.totalDistritos * 2 &&
      coordKeys.size <= index.totalDistritos * 1.15;

    const metadata = Object.assign(
      {},
      rawIndex?.metadata || {},
      rawGeojson.metadata || {},
      {
        is_weekly: false,
        is_fallback: usedFallback || Boolean(rawGeojson.metadata?.is_fallback),
        is_stacked_centroids: isStackedCentroids,
        total_puntos: index.totalPuntos,
        total_casos: index.totalCasos,
        total_distritos: index.totalDistritos,
      }
    );

    const tEnd = performance.now();
    return {
      isWeekly: false,
      geojson: { type: "FeatureCollection", features },
      index,
      metadata,
      clusters: clustersData,
      solverMetrics,
      boundaries: boundariesData,
      forecast: forecastData,
      backtest: backtestData,
      vaccines: vaccinesData,
      loadTiming: {
        fetchMs: Math.round(tFetch - t0),
        parseMs: Math.round(tEnd - tFetch),
        totalLoaderMs: Math.round(tEnd - t0),
      },
    };
  }

  function buildWeeklyDataset(weeklyJson, indexJson) {
    const tiposArr = Array.isArray(weeklyJson.metadata?.tipos) && weeklyJson.metadata.tipos.length
      ? weeklyJson.metadata.tipos.map((t) => String(t).toLowerCase())
      : ["georreferenciado", "referencial", "total"];

    const rawDistritos = indexJson.distritos;
    const distritosByIdx = new Array(rawDistritos.length);
    const distritos = [];
    const weeksSet = new Set();

    let totalCasos = 0;
    let totalGeo = 0;
    let totalRef = 0;
    let totalOtros = 0;

    for (let i = 0; i < rawDistritos.length; i++) {
      const d = rawDistritos[i];
      const dIdx = Number.isInteger(d.idx) ? d.idx : i;
      const departamento = normUpper(d.departamento);
      const provincia = normUpper(d.provincia);
      const distrito = normUpper(d.distrito);
      const ubigeo = normUbigeo(d.ubigeo);
      const geoCasos = Number(d.geo_casos || 0);
      const refCasos = Number(d.ref_casos || 0);
      const otrosCasos = Number(d.otros_casos || 0);
      const casos = Number(d.casos || (geoCasos + refCasos + otrosCasos));
      const pctGeo = Number.isFinite(Number(d.pct_geo))
        ? Number(d.pct_geo)
        : (casos > 0 ? (geoCasos / casos) * 100 : 0);

      const semanal = Array.isArray(d.semanal) ? d.semanal : [];
      for (const sRow of semanal) {
        if (Array.isArray(sRow) && Number.isFinite(Number(sRow[0]))) {
          weeksSet.add(Number(sRow[0]));
        }
      }

      const obj = {
        idx: dIdx,
        key: ubigeo || `${departamento}|${provincia}|${distrito}`,
        ubigeo,
        departamento,
        provincia,
        distrito,
        lat: Number(d.lat),
        lng: Number(d.lng),
        casos,
        puntos: Number(d.puntos || 0),
        geo_casos: geoCasos,
        ref_casos: refCasos,
        otros_casos: otrosCasos,
        pct_geo: pctGeo,
        semanal,
        bbox: Array.isArray(d.bbox) && d.bbox.length === 4 ? d.bbox.map(Number) : [Number(d.lng), Number(d.lat), Number(d.lng), Number(d.lat)],
        searchText: `${distrito} ${provincia} ${departamento} ${ubigeo}`
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .toUpperCase(),
      };
      distritosByIdx[dIdx] = obj;
      distritos.push(obj);

      totalCasos += casos;
      totalGeo += geoCasos;
      totalRef += refCasos;
      totalOtros += otrosCasos;
    }

    const distritosSorted = distritos.slice().sort((a, b) => b.casos - a.casos || a.distrito.localeCompare(b.distrito, "es"));
    const departamentos = Array.from(new Set(distritos.map((d) => d.departamento))).sort((a, b) => a.localeCompare(b, "es"));

    const metaWeeks = Array.isArray(indexJson.metadata?.semanas) ? indexJson.metadata.semanas : [];
    const weeksMap = new Map();
    for (const w of metaWeeks) {
      weeksMap.set(Number(w.se), { se: Number(w.se), inicio: w.inicio || "", fin: w.fin || "" });
    }
    for (const se of weeksSet) {
      if (!weeksMap.has(se)) weeksMap.set(se, { se, inicio: "", fin: "" });
    }
    const calendarWeeks = Array.from(weeksMap.values()).sort((a, b) => a.se - b.se);

    const rawPts = weeklyJson.points;
    const validPts = [];
    const pointsBySe = new Map();
    for (let i = 0; i < rawPts.length; i++) {
      const pt = rawPts[i];
      if (!Array.isArray(pt) || pt.length < 6) continue;
      const lng = Number(pt[0]);
      const lat = Number(pt[1]);
      if (!isValidPeruCoord(lng, lat)) continue;
      const dObj = distritosByIdx[Number(pt[3])];
      if (!dObj) continue;
      const se = Number(pt[5]) || 0;
      const tuple = [
        lng,
        lat,
        Math.max(1, Number(pt[2]) || 1),
        Number(pt[3]),
        Number(pt[4]) || 0,
        se,
      ];
      validPts.push(tuple);
      let bucket = pointsBySe.get(se);
      if (!bucket) {
        bucket = [];
        pointsBySe.set(se, bucket);
      }
      bucket.push(tuple);
    }

    const metadata = Object.assign(
      {},
      indexJson.metadata || {},
      weeklyJson.metadata || {},
      {
        is_weekly: true,
        is_fallback: false,
        is_stacked_centroids: false,
        tipos: tiposArr,
        total_puntos: validPts.length,
        total_casos: Number(indexJson.metadata?.total_casos || totalCasos),
        total_distritos: distritos.length,
      }
    );

    return {
      isWeekly: true,
      weeklyPoints: validPts,
      pointsBySe,
      tiposArr,
      distritosByIdx,
      calendarWeeks,
      departamentosSemanal: indexJson.metadata?.departamentos_semanal || {},
      nacionalSemanal: indexJson.metadata?.nacional_semanal || [],
      index: {
        distritos: distritosSorted,
        departamentos,
        years: [Number(metadata.anio || 2026)],
        weeks: calendarWeeks.map((w) => w.se),
        tipos: tiposArr,
        totalCasos: metadata.total_casos,
        totalGeo,
        totalRef,
        totalOtros,
        totalPuntos: validPts.length,
        totalDistritos: distritos.length,
      },
      metadata,
    };
  }

  /**
   * Construye GeoJSON FeatureCollection desde tuplas semanales filtradas,
   * deduplicando (lng5, lat5, tipo_code) cuando la ventana abarca varias semanas.
   */
  function buildGeojsonFromWeekly(tuples, distritosByIdx, tiposArr, calendarMap, anio, dedup) {
    const features = [];
    if (!dedup) {
      for (let i = 0; i < tuples.length; i++) {
        const [lng, lat, weight, dIdx, tCode, se] = tuples[i];
        const d = distritosByIdx[dIdx];
        if (!d) continue;
        const wMeta = calendarMap.get(se);
        features.push({
          type: "Feature",
          geometry: { type: "Point", coordinates: [lng, lat] },
          properties: {
            weight,
            casos: weight,
            departamento: d.departamento,
            provincia: d.provincia,
            distrito: d.distrito,
            ubigeo: d.ubigeo,
            pct_geo: d.pct_geo,
            anio,
            semana: se,
            tipo: tiposArr[tCode] || "georreferenciado",
            periodo: wMeta && wMeta.inicio
              ? `SE ${String(se).padStart(2, "0")} (${wMeta.inicio.slice(8, 10)}/${wMeta.inicio.slice(5, 7)}–${wMeta.fin.slice(8, 10)}/${wMeta.fin.slice(5, 7)})`
              : `SE ${String(se).padStart(2, "0")} — ${anio}`,
          },
        });
      }
      return features;
    }

    const accMap = new Map();
    for (let i = 0; i < tuples.length; i++) {
      const [lng, lat, weight, dIdx, tCode, se] = tuples[i];
      const key = `${lng}|${lat}|${tCode}`;
      let acc = accMap.get(key);
      if (!acc) {
        acc = { lng, lat, weight: 0, dIdx, tCode, minSe: se, maxSe: se, regs: 0 };
        accMap.set(key, acc);
      }
      acc.weight += weight;
      acc.regs += 1;
      if (se < acc.minSe) acc.minSe = se;
      if (se > acc.maxSe) acc.maxSe = se;
    }

    for (const acc of accMap.values()) {
      const d = distritosByIdx[acc.dIdx];
      if (!d) continue;
      const seLabel = acc.minSe === acc.maxSe
        ? `SE ${String(acc.minSe).padStart(2, "0")} — ${anio}`
        : `SE ${String(acc.minSe).padStart(2, "0")}–${String(acc.maxSe).padStart(2, "0")} (${anio})`;
      features.push({
        type: "Feature",
        geometry: { type: "Point", coordinates: [acc.lng, acc.lat] },
        properties: {
          weight: acc.weight,
          casos: acc.weight,
          departamento: d.departamento,
          provincia: d.provincia,
          distrito: d.distrito,
          ubigeo: d.ubigeo,
          pct_geo: d.pct_geo,
          anio,
          registros: acc.regs,
          tipo: tiposArr[acc.tCode] || "georreferenciado",
          periodo: seLabel,
        },
      });
    }
    return features;
  }

  /**
   * Agrega registros que comparten exactamente la misma coordenada (ej. múltiples
   * semanas epidemiológicas en el centroide distrital) para evitar saturación
   * artificial en el shader WebGL `heatmap`, preservando intactos puntos distintos.
   */
  function aggregateByCoordinate(features) {
    const map = new Map();
    for (const f of features) {
      const [lng, lat] = f.geometry.coordinates;
      const p = f.properties;
      const key = `${lng.toFixed(5)}|${lat.toFixed(5)}|${p.ubigeo || p.distrito}`;

      let acc = map.get(key);
      if (!acc) {
        acc = {
          lng,
          lat,
          departamento: p.departamento,
          provincia: p.provincia,
          distrito: p.distrito,
          ubigeo: p.ubigeo,
          tipo: p.tipo ? p.tipo.toLowerCase() : "",
          tipos: new Set(p.tipo ? [p.tipo.toLowerCase()] : []),
          weight: 0,
          registros: 0,
          hasClinical: false,
          confirmados: 0,
          probables: 0,
          sin_alarma: 0,
          con_alarma: 0,
          grave: 0,
          minAnio: Infinity,
          maxAnio: -Infinity,
          minSem: Infinity,
          maxSem: -Infinity,
        };
        map.set(key, acc);
      }

      acc.weight += p.weight;
      acc.registros += 1;
      if (p.tipo) acc.tipos.add(p.tipo.toLowerCase());

      if (p.confirmados !== null || p.probables !== null || p.sin_alarma !== null || p.con_alarma !== null || p.grave !== null) {
        acc.hasClinical = true;
        acc.confirmados += p.confirmados || 0;
        acc.probables += p.probables || 0;
        acc.sin_alarma += p.sin_alarma || 0;
        acc.con_alarma += p.con_alarma || 0;
        acc.grave += p.grave || 0;
      }

      if (p.anio !== null) {
        if (p.anio < acc.minAnio) acc.minAnio = p.anio;
        if (p.anio > acc.maxAnio) acc.maxAnio = p.anio;
      }
      if (p.semana !== null) {
        if (p.semana < acc.minSem) acc.minSem = p.semana;
        if (p.semana > acc.maxSem) acc.maxSem = p.semana;
      }
    }

    const out = [];
    for (const acc of map.values()) {
      let periodo = "No especificado";
      if (Number.isFinite(acc.minAnio)) {
        const anioStr = acc.minAnio === acc.maxAnio ? `${acc.minAnio}` : `${acc.minAnio}–${acc.maxAnio}`;
        if (Number.isFinite(acc.minSem)) {
          const s1 = String(acc.minSem).padStart(2, "0");
          const s2 = String(acc.maxSem).padStart(2, "0");
          periodo = acc.minSem === acc.maxSem ? `SE ${s1} — ${anioStr}` : `${anioStr} (SE ${s1}–${s2})`;
        } else {
          periodo = anioStr;
        }
      }

      const tipoLabel = acc.tipos.size > 1
        ? "mixto"
        : (acc.tipos.size === 1 ? Array.from(acc.tipos)[0] : acc.tipo);

      const props = {
        weight: acc.weight,
        casos: acc.weight,
        departamento: acc.departamento,
        provincia: acc.provincia,
        distrito: acc.distrito,
        ubigeo: acc.ubigeo,
        tipo: tipoLabel,
        registros: acc.registros,
        periodo,
      };
      if (acc.hasClinical) {
        props.confirmados = acc.confirmados;
        props.probables = acc.probables;
        props.sin_alarma = acc.sin_alarma;
        props.con_alarma = acc.con_alarma;
        props.grave = acc.grave;
      }

      out.push({
        type: "Feature",
        geometry: { type: "Point", coordinates: [acc.lng, acc.lat] },
        properties: props,
      });
    }
    return out;
  }

  return { loadAll, aggregateByCoordinate, buildGeojsonFromWeekly };
})();
