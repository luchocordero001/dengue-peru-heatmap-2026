/* ============================================================================
   Aplicación principal — Mapa de Calor Continuo de Dengue Perú (DGE)
   Integra: datos semanales 2026 (SE 01–49), curva epidémica interactiva,
   capa ST-DBSCAN de focos/trayectorias, exportación GeoJSON/CSV y métricas
   reales de rendimiento del solver y del navegador.
   ============================================================================ */

(function () {
  const APP_BOOT_TS = performance.now();
  const cfg = window.DENGUE_CONFIG;
  const loader = window.DengueDataLoader;
  const ALL_CLUSTER_STATES = ["nuevo", "expandiendo", "desplazando", "estable", "fusion", "apagandose"];
  const GROWING_CLUSTER_STATES = ["nuevo", "expandiendo", "desplazando"];

  const layers = window.DengueHeatmapLayers;
  const boundaryLayers = window.DengueBoundaryLayers;
  const clusterLayers = window.DengueClusterLayers;
  const myZone = window.DengueMyZone;
  const analysisCenter = window.DengueAnalysisCenter;

  const state = {
    basemap: cfg.defaults.basemap,
    radiusMultiplier: cfg.defaults.radiusMultiplier,
    intensityMultiplier: cfg.defaults.intensityMultiplier,
    opacity: cfg.defaults.opacity,
    showPoints: cfg.defaults.showPoints,
    showBoundaries: cfg.defaults.showBoundaries,
    showClusters: true,
    activeClusterStates: new Set(ALL_CLUSTER_STATES),
    departamento: "",
    provincia: "",
    distritoKey: "",
    tipo: "",
    anio: "",
    semana: "",
    epiMode: "acumulado",
    epiStartSe: 1,
    epiEndSe: 49,
    epiActiveSe: 49,
    windowWeeks: 49,
  };

  let allData = null;
  let calendarMap = new Map();
  let filteredFeatures = [];
  let aggregatedFeatures = [];
  let activeClusters = [];
  let activeClustersUnfiltered = [];
  let lastGeoStats = { geo: 0, ref: 0, oth: 0, total: 0 };
  let epiCurve = null;
  let map = null;
  let activePopup = null;
  let searchActiveIndex = -1;
  let searchMatches = [];
  let isPickingZone = false;
  let lastZoneResult = null;

  const perfStats = {
    fetchMs: 0,
    parseMs: 0,
    mapReadyMs: 0,
    readyMs: 0,
    lastFrameMs: 0,
    lastPlayFrameMs: 0,
  };

  let hitStats = null; // { total_views, today_views, storage }
  let epiCaveatText =
    "Los puntos del mapa muestran únicamente casos sintomáticos notificados a la vigilancia pasiva del CDC Perú / MINSA y con coordenada domiciliaria válida (65.3 % nacional en 2026; <50 % en distritos como Chiclayo, SJM o Surco). Según estudios de cohorte en Perú (Iquitos) y América Latina, 75–90 % de las infecciones son inaparentes/asintomáticas y solo una fracción de los sintomáticos llega a notificarse (factores de expansión ~5×, rango 3–10×), por lo que 1 punto domiciliario representa ~20–160 infecciones reales (~31 en el escenario central nacional). Además, las últimas 1–2 semanas (ej. SE 48 → SE 49: 17,725 → 12,604, −28.9 %) son provisionales por rezago de notificación y el corrimiento de los focos refleja cambios de centroide por movilidad humana/notificaciones, no el vuelo del mosquito (50–100 m).";

  // Referencias DOM
  const dom = {
    shell: document.getElementById("app"),
    sidebarToggle: document.getElementById("sidebar-toggle"),
    sourceBadge: document.getElementById("data-source-badge"),
    sourceLabel: document.getElementById("data-source-label"),
    brandSubtitle: document.getElementById("brand-subtitle"),
    noteDetail: document.getElementById("data-note-detail"),
    metricCasos: document.getElementById("metric-casos"),
    metricCasosSub: document.getElementById("metric-casos-sub"),
    metricDistritos: document.getElementById("metric-distritos"),
    metricDistritosSub: document.getElementById("metric-distritos-sub"),
    metricPuntos: document.getElementById("metric-puntos"),
    metricZoomState: document.getElementById("metric-zoom-state"),
    geoCard: document.getElementById("geo-quality-card"),
    geoPctBadge: document.getElementById("geo-pct-badge"),
    geoBarDom: document.getElementById("geo-bar-dom"),
    geoBarRef: document.getElementById("geo-bar-ref"),
    geoBarOth: document.getElementById("geo-bar-oth"),
    geoCountDom: document.getElementById("geo-count-dom"),
    geoCountRef: document.getElementById("geo-count-ref"),
    geoCountOth: document.getElementById("geo-count-oth"),
    geoNotifiedRow: document.getElementById("geo-notified-row"),
    geoLowWarning: document.getElementById("geo-low-warning"),
    vaccineMiniCard: document.getElementById("vaccine-mini-card"),
    vacMiniBadge: document.getElementById("vac-mini-badge"),
    vacMiniBody: document.getElementById("vac-mini-body"),
    btnOpenVaccines: document.getElementById("btn-open-vaccines"),
    clustersSection: document.getElementById("clusters-section"),
    clustersCount: document.getElementById("clusters-active-count"),
    toggleClusters: document.getElementById("toggle-clusters"),
    regimeRow: document.getElementById("regime-active-row"),
    regimeBadge: document.getElementById("regime-active-badge"),
    btnExportGeojson: document.getElementById("btn-export-geojson"),
    btnExportCsv: document.getElementById("btn-export-csv"),
    lcFilterBtns: Array.from(document.querySelectorAll(".lc-chip-btn[data-state]")),
    lcAllBtn: document.getElementById("btn-lc-all"),
    lcGrowingBtn: document.getElementById("btn-lc-growing"),
    epiRtBadge: document.getElementById("epi-rt-badge"),
    epiAnalysisBtn: document.getElementById("epi-analysis-btn"),
    btnOpenMetrics: document.getElementById("btn-open-metrics"),
    metricsModal: document.getElementById("metrics-modal"),
    modalTabs: Array.from(document.querySelectorAll(".modal-tab[data-tab]")),
    btnCloseMetrics: document.getElementById("btn-close-metrics"),
    metricsModalBody: document.getElementById("metrics-modal-body"),
    visitCounter: document.getElementById("visit-counter"),
    searchInput: document.getElementById("district-search"),
    searchClear: document.getElementById("search-clear"),
    searchResults: document.getElementById("search-results"),
    selDepto: document.getElementById("filter-departamento"),
    selProv: document.getElementById("filter-provincia"),
    selDist: document.getElementById("filter-distrito"),
    tipoFilterGroup: document.getElementById("tipo-filter-group"),
    tipoBtns: Array.from(document.querySelectorAll(".seg-btn[data-tipo]")),
    temporalRow: document.getElementById("temporal-filters"),
    selAnio: document.getElementById("filter-anio"),
    selSemana: document.getElementById("filter-semana"),
    btnResetFilters: document.getElementById("btn-reset-filters"),
    btnResetStyle: document.getElementById("btn-reset-style"),
    ctrlRadius: document.getElementById("ctrl-radius"),
    outRadius: document.getElementById("out-radius"),
    ctrlIntensity: document.getElementById("ctrl-intensity"),
    outIntensity: document.getElementById("out-intensity"),
    ctrlOpacity: document.getElementById("ctrl-opacity"),
    outOpacity: document.getElementById("out-opacity"),
    togglePoints: document.getElementById("toggle-points"),
    toggleBoundaries: document.getElementById("toggle-boundaries"),
    zoomReadout: document.getElementById("zoom-readout"),
    basemapBtns: Array.from(document.querySelectorAll(".basemap-btn")),
    presetBtns: Array.from(document.querySelectorAll(".preset-btn")),
    epiCard: document.getElementById("epi-curve-card"),
    loadingOverlay: document.getElementById("loading-overlay"),
    loadingMessage: document.getElementById("loading-message"),
    toast: document.getElementById("toast"),
  };

  const nf = new Intl.NumberFormat("es-PE");
  let toastTimer = null;

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function normalizeSearch(str) {
    return String(str ?? "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toUpperCase()
      .trim();
  }

  function showToast(msg, duration = 3200) {
    dom.toast.textContent = msg;
    dom.toast.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      dom.toast.classList.add("hidden");
    }, duration);
  }

  function downloadFile(content, filename, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function getSidebarPadding() {
    const isMobile = window.innerWidth <= 780;
    const isCollapsed = dom.shell.classList.contains("sidebar-collapsed");
    if (isMobile) {
      return isCollapsed
        ? { top: 64, bottom: 72, left: 24, right: 24 }
        : { top: 64, bottom: Math.round(window.innerHeight * 0.56), left: 20, right: 20 };
    }
    return {
      top: 56,
      bottom: 64,
      left: isCollapsed ? 52 : 386,
      right: epiCurve && !epiCurve.isCollapsed() && allData?.isWeekly ? 410 : 52,
    };
  }

  function updateSourceBadge(meta) {
    dom.sourceBadge.classList.remove("is-loading", "is-live", "is-open", "is-sample");
    if (meta.is_fallback) {
      dom.sourceBadge.classList.add("is-sample");
      dom.sourceLabel.textContent = "Respaldo local (demostración)";
    } else if (meta.is_live_dge) {
      dom.sourceBadge.classList.add("is-live");
      const yearTag = meta.anio || (Array.isArray(meta.years) && meta.years.length === 1 ? meta.years[0] : "");
      dom.sourceBadge.title = meta.source || "Datos en vivo DGE / CDC Perú";
      dom.sourceLabel.textContent = yearTag
        ? `DGE Perú ${yearTag} (En vivo)`
        : (meta.source || "DGE Perú (En vivo)");
      if (dom.brandSubtitle) {
        const lastSe = meta.ultima_semana ? `SE ${String(meta.ultima_semana).padStart(2, "0")}` : "";
        dom.brandSubtitle.textContent = lastSe
          ? `Cobertura continua · Corte ${lastSe}`
          : `Cobertura continua · ${yearTag || "Todos los distritos"}`;
      }
      if (yearTag) {
        document.title = `Mapa de Calor Dengue Perú ${yearTag} — DGE (En vivo)`;
      }
    } else if (/datosabiertos|cdc|minsa|open/i.test(String(meta.source || "")) && !meta.is_sample) {
      dom.sourceBadge.classList.add("is-open");
      dom.sourceBadge.title = meta.source || "Datos abiertos CDC / DGE";
      dom.sourceLabel.textContent = meta.years && meta.years.length
        ? `CDC/MINSA Datos Abiertos (${meta.years[0]}–${meta.years[meta.years.length - 1]})`
        : "CDC/MINSA Datos Abiertos";
    } else {
      dom.sourceBadge.classList.add("is-sample");
      dom.sourceLabel.textContent = meta.source || "Dataset estructurado (referencia)";
    }

    const parts = [];
    if (meta.note) parts.push(meta.note);
    if (meta.fecha_corte) parts.push(`Fecha de corte: ${meta.fecha_corte}`);
    else if (meta.generated_at) parts.push(`Generado: ${String(meta.generated_at).slice(0, 10)}`);
    dom.noteDetail.textContent = parts.join(" · ");
  }

  function populateSelect(selectEl, items, defaultLabel, currentValue) {
    const frag = document.createDocumentFragment();
    const defOpt = document.createElement("option");
    defOpt.value = "";
    defOpt.textContent = defaultLabel;
    frag.appendChild(defOpt);

    for (const item of items) {
      const opt = document.createElement("option");
      if (typeof item === "string" || typeof item === "number") {
        opt.value = String(item);
        opt.textContent = String(item);
      } else {
        opt.value = item.value;
        opt.textContent = item.label;
      }
      frag.appendChild(opt);
    }

    selectEl.innerHTML = "";
    selectEl.appendChild(frag);
    if (currentValue && Array.from(selectEl.options).some((o) => o.value === currentValue)) {
      selectEl.value = currentValue;
    } else {
      selectEl.value = "";
    }
  }

  function refreshLocationSelects() {
    const distritos = allData.index.distritos;
    const provs = state.departamento
      ? Array.from(
          new Set(
            distritos.filter((d) => d.departamento === state.departamento).map((d) => d.provincia)
          )
        ).sort((a, b) => a.localeCompare(b, "es"))
      : [];

    dom.selProv.disabled = !state.departamento;
    populateSelect(
      dom.selProv,
      provs,
      state.departamento ? "Todas las provincias" : "Selecciona departamento",
      state.provincia
    );
    state.provincia = dom.selProv.value;

    let distList = distritos;
    if (state.departamento) distList = distList.filter((d) => d.departamento === state.departamento);
    if (state.provincia) distList = distList.filter((d) => d.provincia === state.provincia);

    const distOptions = distList
      .slice()
      .sort((a, b) => a.distrito.localeCompare(b.distrito, "es"))
      .map((d) => ({
        value: d.key,
        label: state.provincia
          ? `${d.distrito} (${nf.format(d.casos)})`
          : `${d.distrito} — ${d.departamento} (${nf.format(d.casos)})`,
      }));

    populateSelect(dom.selDist, distOptions, "Todos los distritos", state.distritoKey);
    state.distritoKey = dom.selDist.value;
  }

  function refreshTipoFilter() {
    const tipos = allData.index.tipos || [];
    const hasGeoRefSplit = tipos.includes("georreferenciado") || tipos.includes("referencial");
    dom.tipoFilterGroup.classList.toggle("hidden", !hasGeoRefSplit);
    for (const btn of dom.tipoBtns) {
      const t = btn.dataset.tipo;
      const available = !t || tipos.includes(t);
      btn.classList.toggle("hidden", !available);
      const active = t === state.tipo;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", String(active));
    }
  }

  function refreshTemporalSelects() {
    if (allData.isWeekly) {
      dom.temporalRow.classList.add("hidden");
      return;
    }
    const { years, weeks } = allData.index;
    const hasTemporal = years.length > 1 || weeks.length > 1;
    dom.temporalRow.classList.toggle("hidden", !hasTemporal);
    if (!hasTemporal) return;

    populateSelect(dom.selAnio, years, "Todos", state.anio);
    populateSelect(
      dom.selSemana,
      weeks.map((w) => ({ value: String(w), label: `SE ${String(w).padStart(2, "0")}` })),
      "Todas",
      state.semana
    );
  }

  function getSelectedDistrictObj() {
    if (!state.distritoKey) return null;
    return allData.index.distritos.find((d) => d.key === state.distritoKey) || null;
  }

  function getWeekBoundsFromMode(mode, activeSe) {
    const weeks = allData.index.weeks;
    const minSe = weeks[0] ?? 1;
    const maxSe = weeks[weeks.length - 1] ?? 49;
    const anchor = Math.max(minSe, Math.min(maxSe, activeSe ?? maxSe));

    if (mode === "1w") return { start: anchor, end: anchor, activeSe: anchor };
    if (mode === "2w") return { start: Math.max(minSe, anchor - 1), end: anchor, activeSe: anchor };
    if (mode === "3w") return { start: Math.max(minSe, anchor - 2), end: anchor, activeSe: anchor };
    if (mode === "4w") return { start: Math.max(minSe, anchor - 3), end: anchor, activeSe: anchor };
    if (mode === "rango") {
      return {
        start: Math.max(minSe, Math.min(maxSe, state.epiStartSe)),
        end: Math.max(minSe, Math.min(maxSe, state.epiEndSe)),
        activeSe: Math.max(minSe, Math.min(maxSe, state.epiEndSe)),
      };
    }
    return { start: minSe, end: anchor, activeSe: anchor };
  }

  function setEpiWindow(mode, activeSe, startOverride, endOverride) {
    state.epiMode = mode;
    if (mode === "rango" && startOverride !== undefined && endOverride !== undefined) {
      state.epiStartSe = startOverride;
      state.epiEndSe = endOverride;
      state.epiActiveSe = endOverride;
    } else {
      const b = getWeekBoundsFromMode(mode, activeSe !== undefined ? activeSe : state.epiActiveSe);
      state.epiStartSe = b.start;
      state.epiEndSe = b.end;
      state.epiActiveSe = b.activeSe;
    }
    state.windowWeeks = Math.max(1, state.epiEndSe - state.epiStartSe + 1);
  }

  function computeWeeklySeries() {
    if (!allData.isWeekly) return [];
    const bySe = new Map();
    for (const w of allData.calendarWeeks) {
      bySe.set(w.se, { se: w.se, inicio: w.inicio, fin: w.fin, total: 0, geo: 0, ref: 0, otros: 0 });
    }

    const matchingDists = allData.index.distritos.filter((d) => {
      if (state.departamento && d.departamento !== state.departamento) return false;
      if (state.provincia && d.provincia !== state.provincia) return false;
      if (state.distritoKey && d.key !== state.distritoKey) return false;
      return true;
    });

    for (const d of matchingDists) {
      for (const row of d.semanal) {
        const se = Number(row[0]);
        let bucket = bySe.get(se);
        if (!bucket) {
          bucket = { se, inicio: "", fin: "", total: 0, geo: 0, ref: 0, otros: 0 };
          bySe.set(se, bucket);
        }
        bucket.total += Number(row[1] || 0);
        bucket.geo += Number(row[2] || 0);
        bucket.ref += Number(row[3] || 0);
        bucket.otros += Number(row[4] || 0);
      }
    }

    const series = Array.from(bySe.values()).sort((a, b) => a.se - b.se);
    for (const r of series) {
      r.pctGeo = r.total > 0 ? (r.geo / r.total) * 100 : 0;
      if (state.tipo === "georreferenciado") r.displayValue = r.geo;
      else if (state.tipo === "referencial") r.displayValue = r.ref;
      else if (state.tipo === "total") r.displayValue = r.otros;
      else r.displayValue = r.total;
    }
    return series;
  }

  function computeNotifiedForScope() {
    if (!allData.isWeekly || state.provincia || state.distritoKey) return null;
    const s = state.epiStartSe;
    const e = state.epiEndSe;

    if (state.departamento) {
      const depMap = allData.departamentosSemanal?.[state.departamento];
      if (!depMap) return null;
      let sum = 0;
      for (let se = s; se <= e; se++) {
        const rec = depMap[String(se)];
        if (rec && Number.isFinite(Number(rec.notificados))) sum += Number(rec.notificados);
      }
      return sum > 0 ? sum : null;
    }

    if (Array.isArray(allData.nacionalSemanal) && allData.nacionalSemanal.length > 0) {
      let sum = 0;
      for (const rec of allData.nacionalSemanal) {
        if (rec.se >= s && rec.se <= e && Number.isFinite(Number(rec.notificados))) {
          sum += Number(rec.notificados);
        }
      }
      return sum > 0 ? sum : null;
    }
    return null;
  }

  function computeActiveData() {
    if (allData.isWeekly) {
      const dByIdx = allData.distritosByIdx;
      const tCodeFilter = state.tipo ? allData.tiposArr.indexOf(state.tipo) : -1;
      const seStart = state.epiStartSe;
      const seEnd = state.epiEndSe;
      const matchedTuples = [];

      let totalCasos = 0;
      let geoCasos = 0;
      let refCasos = 0;
      let othCasos = 0;
      const distSet = new Set();

      // Índice rápido por semana O(week_points) en vez de escanear todo el año
      const pBySe = allData.pointsBySe;
      const hasGeoFilter = Boolean(state.departamento || state.provincia || state.distritoKey);
      for (let se = seStart; se <= seEnd; se++) {
        const bucket = pBySe.get(se);
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const pt = bucket[i];
          const d = dByIdx[pt[3]];
          if (!d) continue;
          if (hasGeoFilter) {
            if (state.departamento && d.departamento !== state.departamento) continue;
            if (state.provincia && d.provincia !== state.provincia) continue;
            if (state.distritoKey && d.key !== state.distritoKey) continue;
          }

          const tCode = pt[4];
          const w = pt[2];
          if (tCode === 0) geoCasos += w;
          else if (tCode === 1) refCasos += w;
          else othCasos += w;

          if (tCodeFilter !== -1 && tCode !== tCodeFilter) continue;

          matchedTuples.push(pt);
          totalCasos += w;
          distSet.add(d.key);
        }
      }

      const anio = Number(allData.metadata.anio || 2026);
      const dedup = seEnd > seStart;
      const renderFeatures = loader.buildGeojsonFromWeekly(
        matchedTuples,
        dByIdx,
        allData.tiposArr,
        calendarMap,
        anio,
        dedup
      );

      return {
        renderFeatures,
        totalCasos,
        rawPointCount: matchedTuples.length,
        distCount: distSet.size,
        geoStats: { geo: geoCasos, ref: refCasos, oth: othCasos, total: geoCasos + refCasos + othCasos },
      };
    }

    // Camino estándar GeoJSON
    const yearFilter = state.anio ? Number(state.anio) : null;
    const weekFilter = state.semana ? Number(state.semana) : null;
    const hasFilter =
      state.departamento || state.provincia || state.distritoKey || state.tipo || yearFilter !== null || weekFilter !== null;

    let geoCasos = 0;
    let refCasos = 0;
    let othCasos = 0;
    const distSet = new Set();
    let totalCasos = 0;
    const matched = [];

    const src = allData.geojson.features;
    for (let i = 0; i < src.length; i++) {
      const f = src[i];
      const p = f.properties;
      if (state.departamento && p.departamento !== state.departamento) continue;
      if (state.provincia && p.provincia !== state.provincia) continue;
      if (state.distritoKey) {
        const key = p.ubigeo || `${p.departamento}|${p.provincia}|${p.distrito}`;
        if (key !== state.distritoKey) continue;
      }
      if (yearFilter !== null && p.anio !== yearFilter) continue;
      if (weekFilter !== null && p.semana !== weekFilter) continue;

      const t = String(p.tipo || "").toLowerCase();
      if (t === "georreferenciado") geoCasos += p.weight;
      else if (t === "referencial") refCasos += p.weight;
      else othCasos += p.weight;

      if (state.tipo && t !== state.tipo) continue;

      matched.push(f);
      totalCasos += p.weight;
      distSet.add(p.ubigeo || `${p.departamento}|${p.provincia}|${p.distrito}`);
    }

    const renderFeatures = allData.metadata.is_stacked_centroids
      ? loader.aggregateByCoordinate(hasFilter ? matched : src)
      : (hasFilter ? matched : src);

    return {
      renderFeatures,
      totalCasos,
      rawPointCount: matched.length,
      distCount: distSet.size,
      geoStats: { geo: geoCasos, ref: refCasos, oth: othCasos, total: geoCasos + refCasos + othCasos },
    };
  }

  /**
   * Obtiene los focos ST-DBSCAN activos para la semana ancla (o última semana con
   * actividad dentro de la ventana) filtrados por ámbito geográfico.
   */
  function computeActiveClusters() {
    if (!allData.clusters || !clusterLayers) return { list: [], trails: new Map() };
    const { bySe, trailsByTrack } = allData.clusters;
    const anchorSe = state.epiActiveSe || state.epiEndSe || 49;
    const rawList = bySe.get(anchorSe) || [];

    const selectedDist = getSelectedDistrictObj();
    const allInScope = rawList.filter((c) => {
      if (state.departamento && c.departamento !== state.departamento) return false;
      if (selectedDist && c.ubigeo !== selectedDist.ubigeo) return false;
      if (state.provincia && !selectedDist) {
        const dObj = allData.index.distritos.find((d) => d.ubigeo === c.ubigeo);
        if (!dObj || dObj.provincia !== state.provincia) return false;
      }
      return true;
    });

    const list = allInScope.filter((c) => state.activeClusterStates.has(c.state));

    const trails = new Map();
    for (const c of list) {
      if (!c.track_id || trails.has(c.track_id)) continue;
      const fullTrail = trailsByTrack.get(c.track_id);
      if (!fullTrail) continue;
      const sliced = fullTrail.filter((pt) => pt.se <= anchorSe).map((pt) => pt.coord);
      if (sliced.length >= 2) trails.set(c.track_id, sliced);
    }
    return { allInScope, list, trails };
  }

  function updateLifecycleChipsUi(allInScope) {
    const counts = {};
    for (const s of ALL_CLUSTER_STATES) counts[s] = 0;
    for (const c of allInScope) {
      if (counts[c.state] !== undefined) counts[c.state] += 1;
    }

    for (const btn of dom.lcFilterBtns) {
      const st = btn.dataset.state;
      const isAct = state.activeClusterStates.has(st);
      btn.classList.toggle("active", isAct);
      btn.setAttribute("aria-pressed", String(isAct));
      const cntEl = btn.querySelector("[data-count-for]");
      if (cntEl) cntEl.textContent = nf.format(counts[st] || 0);
    }

    const isAll = state.activeClusterStates.size === ALL_CLUSTER_STATES.length;
    const isGrowing =
      state.activeClusterStates.size === GROWING_CLUSTER_STATES.length &&
      GROWING_CLUSTER_STATES.every((s) => state.activeClusterStates.has(s));
    const isFading =
      state.activeClusterStates.size === 1 && state.activeClusterStates.has("apagandose");

    const growingTotal = (counts.nuevo || 0) + (counts.expandiendo || 0) + (counts.desplazando || 0);
    const fadingTotal = counts.apagandose || 0;
    const sumGrowingEl = document.getElementById("lc-sum-growing");
    const sumFadingEl = document.getElementById("lc-sum-fading");
    const sumFadingSubEl = document.getElementById("lc-sum-fading-sub");
    const cardGrowingEl = document.getElementById("lc-card-growing");
    const cardFadingEl = document.getElementById("lc-card-fading");
    const btnFadingEl = document.getElementById("btn-lc-fading");

    if (sumGrowingEl) sumGrowingEl.textContent = nf.format(growingTotal);
    if (sumFadingEl) sumFadingEl.textContent = nf.format(fadingTotal);
    if (sumFadingSubEl) {
      const lastSe = allData?.metadata?.ultima_semana || 49;
      sumFadingSubEl.textContent = state.epiActiveSe >= lastSe - 1
        ? "Bajando (SE prov.)"
        : "Bajando ≥ 25 %";
    }
    if (cardGrowingEl) {
      cardGrowingEl.classList.toggle("active", isGrowing);
      cardGrowingEl.setAttribute("aria-pressed", String(isGrowing));
    }
    if (cardFadingEl) {
      cardFadingEl.classList.toggle("active", isFading);
      cardFadingEl.setAttribute("aria-pressed", String(isFading));
    }

    if (dom.lcAllBtn) {
      dom.lcAllBtn.classList.toggle("active", isAll);
      dom.lcAllBtn.setAttribute("aria-pressed", String(isAll));
    }
    if (dom.lcGrowingBtn) {
      dom.lcGrowingBtn.classList.toggle("active", isGrowing);
      dom.lcGrowingBtn.setAttribute("aria-pressed", String(isGrowing));
    }
    if (btnFadingEl) {
      btnFadingEl.classList.toggle("active", isFading);
      btnFadingEl.setAttribute("aria-pressed", String(isFading));
    }
  }

  function updateRtBadge() {
    if (!dom.epiRtBadge || !analysisCenter || !allData?.forecast) {
      if (dom.epiRtBadge) dom.epiRtBadge.classList.add("hidden");
      return;
    }
    const selDist = getSelectedDistrictObj();
    const info = analysisCenter.getCurrentRtBadge(allData.forecast, {
      ubigeo: selDist?.ubigeo || "",
      distrito: selDist?.distrito || "",
      departamento: state.departamento,
    });
    if (!info) {
      dom.epiRtBadge.classList.add("hidden");
      return;
    }
    dom.epiRtBadge.classList.remove("hidden", "is-low", "is-mid", "is-high");
    const cls = info.rt < 1.0 ? "is-low" : (info.rt <= 1.2 ? "is-mid" : "is-high");
    dom.epiRtBadge.classList.add(cls);
    dom.epiRtBadge.textContent = `Rt ${info.rt.toFixed(2)} (SE ${String(info.se).padStart(2, "0")})`;
    const ciTxt = info.lo !== null && info.hi !== null ? ` [IC95%: ${info.lo.toFixed(2)}–${info.hi.toFixed(2)}]` : "";
    dom.epiRtBadge.title = `Número reproductivo efectivo en ${info.scope}${ciTxt} (Cori / EpiEstim)`;
  }

  function updateClustersPanel(list, allInScope) {
    const hasClustersData = Boolean(allData.clusters && clusterLayers);
    dom.clustersSection.classList.toggle("hidden", !hasClustersData);
    if (!hasClustersData) return;

    const seLabel = `SE ${String(state.epiActiveSe).padStart(2, "0")}`;
    const shownCount = list.length;
    const totalCount = (allInScope || list).length;
    dom.clustersCount.textContent = shownCount === totalCount
      ? `${nf.format(shownCount)} ${shownCount === 1 ? "foco" : "focos"} · ${seLabel}`
      : `${nf.format(shownCount)}/${nf.format(totalCount)} · ${seLabel}`;

    updateLifecycleChipsUi(allInScope || list);

    // Régimen dominante en la vista activa
    const regCounts = new Map();
    let antiCount = 0;
    for (const c of list) {
      regCounts.set(c.regime, (regCounts.get(c.regime) || 0) + 1);
      if (c.anti_percolacion) antiCount += 1;
    }
    if (regCounts.size > 0) {
      let topReg = "";
      let topN = -1;
      for (const [r, n] of regCounts.entries()) {
        if (n > topN) {
          topN = n;
          topReg = r;
        }
      }
      const nice = cfg.regimeLabels[topReg] || topReg;
      dom.regimeBadge.textContent = antiCount > 0 ? `${nice} · ${antiCount} anti-perc.` : nice;
      dom.regimeRow.classList.remove("hidden");
    } else {
      dom.regimeRow.classList.add("hidden");
    }
  }

  function updateGeoQualityCard(geoStats) {
    const show = (geoStats.geo > 0 || geoStats.ref > 0) && geoStats.total > 0;
    dom.geoCard.classList.toggle("hidden", !show);
    if (!show) return;

    const pctDom = (geoStats.geo / geoStats.total) * 100;
    const pctRef = (geoStats.ref / geoStats.total) * 100;
    const pctOth = Math.max(0, 100 - pctDom - pctRef);
    const isLow = pctDom < 50;

    dom.geoPctBadge.textContent = `${pctDom.toFixed(1)}% domicilio`;
    dom.geoPctBadge.classList.toggle("is-low", isLow);

    dom.geoBarDom.style.width = `${pctDom.toFixed(2)}%`;
    dom.geoBarRef.style.width = `${pctRef.toFixed(2)}%`;
    dom.geoBarOth.style.width = `${pctOth.toFixed(2)}%`;

    dom.geoCountDom.textContent = nf.format(geoStats.geo);
    dom.geoCountRef.textContent = nf.format(geoStats.ref);
    dom.geoCountOth.textContent = nf.format(geoStats.oth);

    const notified = computeNotifiedForScope();
    if (notified !== null) {
      dom.geoNotifiedRow.textContent = `Notificados DGE: ${nf.format(notified)} · Mapeados: ${nf.format(geoStats.total)}`;
      dom.geoNotifiedRow.classList.remove("hidden");
    } else {
      dom.geoNotifiedRow.classList.add("hidden");
    }

    dom.geoLowWarning.classList.toggle("hidden", !isLow);
  }

  function getScopeLabel() {
    if (state.distritoKey) {
      const d = getSelectedDistrictObj();
      return d ? d.distrito : "Distrito";
    }
    if (state.provincia) return `Prov. ${state.provincia}`;
    if (state.departamento) return `Dpto. ${state.departamento}`;
    return "Perú";
  }

  function updateMetrics(result) {
    dom.metricCasos.textContent = nf.format(result.totalCasos);
    dom.metricDistritos.textContent = nf.format(result.distCount);
    const totalRef = allData.metadata.total_distritos_peru;
    dom.metricDistritosSub.textContent = totalRef
      ? `De ${nf.format(totalRef)} en Perú`
      : `De ${nf.format(allData.index.totalDistritos)} en dataset`;
    dom.metricPuntos.textContent = nf.format(result.renderFeatures.length);

    if (allData.isWeekly) {
      const seTxt = state.epiStartSe === state.epiEndSe
        ? `SE ${String(state.epiStartSe).padStart(2, "0")}`
        : `SE ${String(state.epiStartSe).padStart(2, "0")}–${String(state.epiEndSe).padStart(2, "0")}`;
      dom.metricCasosSub.textContent = `${getScopeLabel()} · ${seTxt}`;
    } else {
      dom.metricCasosSub.textContent = getScopeLabel() === "Perú" ? "Todos los distritos" : getScopeLabel();
    }

    updateGeoQualityCard(result.geoStats);
    updateVaccineMiniCard();
  }

  function updateVaccineMiniCard() {
    if (!dom.vaccineMiniCard || !allData?.vaccines || !window.DengueVaccinePanel) return;
    const selDist = getSelectedDistrictObj();
    let scopeKey = "PERU";
    if (selDist?.ubigeo) scopeKey = `UBI:${selDist.ubigeo}`;
    else if (state.departamento === "LIMA" && state.provincia === "LIMA") scopeKey = "METRO:LIMA";
    else if (state.departamento) scopeKey = `DEP:${state.departamento}`;

    const fScope = allData?.forecast?.scopes?.[scopeKey] || null;
    const info = window.DengueVaccinePanel.resolveVaccineScope(allData.vaccines, scopeKey, fScope);
    if (!info) {
      dom.vaccineMiniCard.classList.add("hidden");
      return;
    }

    dom.vaccineMiniCard.classList.remove("hidden");
    dom.vacMiniBadge.classList.remove("is-prio", "is-none");
    if (info.priorizado) {
      dom.vacMiniBadge.classList.add("is-prio");
      dom.vacMiniBadge.textContent = info.kind === "national" ? "88 dist." : (info.kind === "metro" ? "4/43 dist." : "Priorizado");
      dom.vacMiniBody.innerHTML = `D1: <strong>${Number(info.cob_pob_d1_pct || 0).toFixed(1)}%</strong> · D2: <strong>${Number(info.cob_pob_d2_pct || 0).toFixed(1)}%</strong> <span class="vac-mini-sub">(pob. 6–20a)</span>`;
    } else {
      dom.vacMiniBadge.classList.add("is-none");
      dom.vacMiniBadge.textContent = "Sin vac.";
      dom.vacMiniBody.textContent = "No priorizado en REUNIS (0 dosis registradas)";
    }
  }

  function applyFilters({ fitMap = false, fromPlay = false } = {}) {
    const t0 = performance.now();
    const result = computeActiveData();
    filteredFeatures = result.renderFeatures;
    aggregatedFeatures = result.renderFeatures;
    lastGeoStats = result.geoStats;

    layers.setData(map, { type: "FeatureCollection", features: aggregatedFeatures });
    layers.updatePaint(map, cfg, state);
    updateMetrics(result);
    updateRtBadge();

    if (boundaryLayers && allData.boundaries) {
      const selDist = getSelectedDistrictObj();
      boundaryLayers.updateHighlight(map, {
        ubigeo: selDist?.ubigeo || "",
        departamento: state.departamento,
        provincia: state.provincia,
      });
    }

    if (allData.clusters && clusterLayers) {
      const cl = computeActiveClusters();
      activeClustersUnfiltered = cl.allInScope;
      activeClusters = cl.list;
      clusterLayers.setData(map, cl.list, cl.trails);
      updateClustersPanel(cl.list, cl.allInScope);
    }

    if (allData.isWeekly && epiCurve) {
      epiCurve.render(
        computeWeeklySeries(),
        {
          mode: state.epiMode,
          start: state.epiStartSe,
          end: state.epiEndSe,
          activeSe: state.epiActiveSe,
        },
        { windowCases: result.totalCasos, scopeLabel: getScopeLabel() }
      );
    }

    const elapsed = Number((performance.now() - t0).toFixed(2));
    perfStats.lastFrameMs = elapsed;
    if (fromPlay) perfStats.lastPlayFrameMs = elapsed;

    if (fitMap && !fromPlay) {
      if (aggregatedFeatures.length === 0) {
        showToast("Sin registros para el filtro seleccionado.");
        return;
      }
      const hasGeoFilter = Boolean(state.departamento || state.provincia || state.distritoKey);
      if (!hasGeoFilter) {
        fitPeru();
      } else {
        fitFeatures(aggregatedFeatures, state.distritoKey ? 13.5 : 11.5);
      }
    }
  }

  function fitPeru(duration = 700) {
    if (!map) return;
    map.fitBounds(cfg.peruBounds, {
      padding: getSidebarPadding(),
      duration,
      maxZoom: 6.2,
    });
  }

  function fitFeatures(features, maxZoom = 13.5, duration = 750) {
    if (!map || !features.length) return;
    let minLng = Infinity,
      minLat = Infinity,
      maxLng = -Infinity,
      maxLat = -Infinity;
    for (const f of features) {
      const [lng, lat] = f.geometry.coordinates;
      if (lng < minLng) minLng = lng;
      if (lat < minLat) minLat = lat;
      if (lng > maxLng) maxLng = lng;
      if (lat > maxLat) maxLat = lat;
    }

    if (Math.abs(maxLng - minLng) < 0.002 && Math.abs(maxLat - minLat) < 0.002) {
      map.flyTo({
        center: [(minLng + maxLng) / 2, (minLat + maxLat) / 2],
        zoom: Math.min(maxZoom, 13.8),
        padding: getSidebarPadding(),
        duration,
      });
      return;
    }

    map.fitBounds(
      [
        [minLng, minLat],
        [maxLng, maxLat],
      ],
      { padding: getSidebarPadding(), duration, maxZoom }
    );
  }

  function getFocusCoordinate() {
    const selected = getSelectedDistrictObj();
    if (selected) {
      if (!allData.metadata.is_stacked_centroids) {
        const geoMatch = aggregatedFeatures.find(
          (f) => f.properties.ubigeo === selected.ubigeo && f.properties.tipo === "georreferenciado"
        );
        if (geoMatch) return geoMatch.geometry.coordinates;
      }
      return [selected.lng, selected.lat];
    }

    if (allData.metadata.is_stacked_centroids) {
      if (aggregatedFeatures.length > 0) {
        let top = aggregatedFeatures[0];
        for (const f of aggregatedFeatures) {
          if (f.properties.weight > top.properties.weight) top = f;
        }
        return top.geometry.coordinates;
      }
    } else if (aggregatedFeatures.length > 0) {
      const targetTipo = state.tipo || "georreferenciado";
      const counts = new Map();
      let bestU = null,
        bestC = -1;
      for (const f of aggregatedFeatures) {
        if (f.properties.tipo === targetTipo) {
          const u = f.properties.ubigeo;
          if (!u) continue;
          const next = (counts.get(u) || 0) + 1;
          counts.set(u, next);
          if (next > bestC) {
            bestC = next;
            bestU = u;
          }
        }
      }
      if (bestU) {
        const sample = aggregatedFeatures.find(
          (f) => f.properties.ubigeo === bestU && f.properties.tipo === targetTipo
        );
        if (sample) return sample.geometry.coordinates;
      }
      return aggregatedFeatures[0].geometry.coordinates;
    }

    const topDist = allData?.index?.distritos?.[0];
    return topDist ? [topDist.lng, topDist.lat] : cfg.peruCenter;
  }

  function updateZoomReadout() {
    if (!map) return;
    const z = map.getZoom();
    const phase = cfg.getZoomPhase(z);
    dom.zoomReadout.textContent = `Zoom ${z.toFixed(1)} · ${phase}`;

    let activePreset = "nacional";
    if (z >= 15.0) activePreset = "barrial";
    else if (z >= 12.0) activePreset = "distrital";
    else if (z >= 8.0) activePreset = "regional";

    for (const btn of dom.presetBtns) {
      btn.classList.toggle("active", btn.dataset.preset === activePreset);
    }
  }

  function updateSliderOutputs() {
    dom.outRadius.textContent = `${state.radiusMultiplier.toFixed(1)}×`;
    dom.outIntensity.textContent = `${state.intensityMultiplier.toFixed(1)}×`;
    dom.outOpacity.textContent = `${Math.round(state.opacity * 100)}%`;
  }

  function setBasemap(key) {
    if (!cfg.basemaps[key] || state.basemap === key) return;
    state.basemap = key;
    document.documentElement.setAttribute("data-theme", cfg.basemaps[key].theme);
    for (const btn of dom.basemapBtns) {
      const isActive = btn.dataset.basemap === key;
      btn.classList.toggle("active", isActive);
      btn.setAttribute("aria-pressed", String(isActive));
    }
    if (map && map.isStyleLoaded()) {
      layers.switchBasemap(map, cfg, state);
      if (boundaryLayers && allData?.boundaries) {
        boundaryLayers.updateTheme(map, cfg, state.basemap);
      }
    }
  }

  function renderSearchResults(query) {
    const clean = normalizeSearch(query);
    dom.searchClear.classList.toggle("hidden", !query);

    if (!clean) {
      searchMatches = [];
      searchActiveIndex = -1;
      dom.searchResults.classList.add("hidden");
      dom.searchResults.innerHTML = "";
      return;
    }

    searchMatches = allData.index.distritos
      .filter((d) => d.searchText.includes(clean))
      .slice(0, 10);

    searchActiveIndex = searchMatches.length > 0 ? 0 : -1;

    if (searchMatches.length === 0) {
      dom.searchResults.innerHTML = `<li class="search-empty">Sin distritos para «${escapeHtml(query)}»</li>`;
      dom.searchResults.classList.remove("hidden");
      return;
    }

    dom.searchResults.innerHTML = searchMatches
      .map(
        (d, idx) => `
      <li role="option" data-idx="${idx}" class="${idx === 0 ? "is-active" : ""}">
        <div class="search-result-top">
          <span class="search-result-name">${escapeHtml(d.distrito)}</span>
          <span class="search-result-cases">${nf.format(d.casos)} casos</span>
        </div>
        <span class="search-result-sub">${escapeHtml(d.provincia)}, ${escapeHtml(d.departamento)}${d.ubigeo ? ` · UBIGEO ${escapeHtml(d.ubigeo)}` : ""}</span>
      </li>`
      )
      .join("");
    dom.searchResults.classList.remove("hidden");
  }

  function selectDistrictFromSearch(d) {
    state.departamento = d.departamento;
    dom.selDepto.value = d.departamento;
    state.provincia = d.provincia;
    state.distritoKey = d.key;
    refreshLocationSelects();
    dom.searchInput.value = d.distrito;
    dom.searchClear.classList.remove("hidden");
    dom.searchResults.classList.add("hidden");
    applyFilters({ fitMap: true });
    showToast(`Enfocado: ${d.distrito} (${d.departamento})`);
  }

  function showClusterPopup(props, lngLat) {
    if (isPickingZone) return;
    const stMeta = cfg.clusterStates[props.state] || { label: props.state, color: "#eab308" };
    const regLabel = cfg.regimeLabels[props.regime] || props.regime;
    const speedTxt = Number(props.speed_m_wk || 0) > 0
      ? `${Math.round(props.speed_m_wk)} m/sem (${props.cardinal || `${Math.round(props.bearing_deg)}°`})`
      : "Sin desplazamiento";
    const deltaTxt = props.cases_delta_pct !== null && props.cases_delta_pct !== undefined && Number.isFinite(Number(props.cases_delta_pct))
      ? `${Number(props.cases_delta_pct) >= 0 ? "+" : ""}${Number(props.cases_delta_pct).toFixed(1)}%`
      : "—";
    const antiHtml = props.anti_percolacion
      ? `<div class="popup-warn">Anti-percolación aplicada (sub-foco particionado)</div>`
      : "";
    const lastSe = allData?.metadata?.ultima_semana || 49;
    const provHtml = Number(props.se) >= lastSe - 1 && props.state === "apagandose"
      ? `<div class="popup-warn">SE provisional (rezago de notificación): no desmovilizar brigadas solo por esta caída.</div>`
      : "";
    const mergedRaw = typeof props.merged_from === "string" ? (() => { try { return JSON.parse(props.merged_from); } catch { return []; } })() : (props.merged_from || []);
    const mergedRow = Array.isArray(mergedRaw) && mergedRaw.length > 0
      ? `<dt>Fusión de</dt><dd>${escapeHtml(mergedRaw.join(", "))}</dd>`
      : "";

    const html = `
      <div>
        <h3 class="popup-title">${escapeHtml(props.distrito)} <span class="popup-tag" style="background:${stMeta.color}">${escapeHtml(stMeta.label)}</span></h3>
        <p class="popup-sub">${escapeHtml(props.departamento)} · ${escapeHtml(props.track_id || "Foco")} · SE ${String(props.se).padStart(2, "0")}</p>
        <dl class="popup-grid">
          <dt>Casos / Viviendas</dt>
          <dd class="popup-accent">${nf.format(props.cases)} / ${nf.format(props.houses)}</dd>
          <dt>Delta semanal</dt>
          <dd>${escapeHtml(deltaTxt)}</dd>
          <dt>Radio / SDE</dt>
          <dd>${Math.round(props.radius_m)} m (${Math.round(props.major_m)}×${Math.round(props.minor_m)} m)</dd>
          <dt title="Cambio de centroide por movilidad humana/notificaciones (no vuelo del mosquito)">Corrimiento foco</dt>
          <dd>${escapeHtml(speedTxt)}</dd>
          <dt>Régimen</dt>
          <dd>${escapeHtml(regLabel)}</dd>
          <dt>Parámetros</dt>
          <dd>${props.eps_s}m · ${props.eps_t}s · min ${props.min_pts}</dd>
          <dt>Antigüedad track</dt>
          <dd>${props.age_wk} / ${props.track_len} sem</dd>
          ${mergedRow}
          <dt>UBIGEO</dt>
          <dd>${escapeHtml(props.ubigeo || "—")}</dd>
        </dl>
        ${antiHtml}
        ${provHtml}
      </div>`;

    if (activePopup) activePopup.remove();
    activePopup = new maplibregl.Popup({ offset: 12, maxWidth: "320px" })
      .setLngLat(lngLat || [Number(props.lng), Number(props.lat)])
      .setHTML(html)
      .addTo(map);
  }

  function showFeaturePopup(feature, lngLat) {
    if (isPickingZone) return;
    const p = feature.properties;
    const [lng, lat] = feature.geometry.coordinates;
    const temporal = p.periodo || (
      p.anio && p.semana
        ? `SE ${String(p.semana).padStart(2, "0")} — ${p.anio}`
        : p.anio
          ? String(p.anio)
          : "No especificado"
    );

    const clinicalRows = (p.confirmados !== undefined || p.probables !== undefined)
      ? `
          <dt>Confirmados</dt>
          <dd>${nf.format(p.confirmados || 0)}</dd>
          <dt>Probables</dt>
          <dd>${nf.format(p.probables || 0)}</dd>
          <dt>Con alarma / Graves</dt>
          <dd>${nf.format(p.con_alarma || 0)} / ${nf.format(p.grave || 0)}</dd>`
      : "";

    const tipoDisplayMap = {
      georreferenciado: "Georreferenciado (domicilio)",
      referencial: "Referencial (EESS / CP)",
      total: "Otros (Puntos - Total)",
      mixto: "Mixto (domicilio + ref.)",
      agregado: "Centroide distrital",
    };
    const tipoRow = p.tipo && tipoDisplayMap[p.tipo]
      ? `<dt>Precisión</dt><dd>${escapeHtml(tipoDisplayMap[p.tipo])}</dd>`
      : "";

    const distObj = p.ubigeo
      ? allData.index.distritos.find((d) => d.ubigeo === p.ubigeo)
      : null;
    const pctGeoVal = Number.isFinite(Number(p.pct_geo))
      ? Number(p.pct_geo)
      : (distObj && Number.isFinite(Number(distObj.pct_geo)) ? Number(distObj.pct_geo) : null);
    const pctGeoRow = pctGeoVal !== null
      ? `<dt>Georref. distrito</dt><dd style="color:${pctGeoVal < 50 ? "#f59e0b" : "inherit"}">${pctGeoVal.toFixed(1)}%${pctGeoVal < 50 ? " (baja)" : ""}</dd>`
      : "";

    const regRow = p.registros && p.registros > 1
      ? `<dt>Registros</dt><dd>${nf.format(p.registros)}</dd>`
      : "";

    const html = `
      <div>
        <h3 class="popup-title">${escapeHtml(p.distrito)}</h3>
        <p class="popup-sub">${escapeHtml(p.provincia)}, ${escapeHtml(p.departamento)}</p>
        <dl class="popup-grid">
          <dt>Casos</dt>
          <dd class="popup-accent">${nf.format(p.weight)}</dd>
          ${tipoRow}
          ${pctGeoRow}
          ${clinicalRows}
          ${regRow}
          <dt>UBIGEO</dt>
          <dd>${escapeHtml(p.ubigeo || "—")}</dd>
          <dt>Periodo</dt>
          <dd>${escapeHtml(temporal)}</dd>
          <dt>Coordenadas</dt>
          <dd>${lat.toFixed(5)}, ${lng.toFixed(5)}</dd>
        </dl>
      </div>`;

    if (activePopup) activePopup.remove();
    activePopup = new maplibregl.Popup({ offset: 12, maxWidth: "290px" })
      .setLngLat(lngLat || [lng, lat])
      .setHTML(html)
      .addTo(map);
  }

  function updateVisitCounterUi(data) {
    if (!data || !Number.isFinite(Number(data.total_views))) return;
    const storage = String(data.storage || "local-json");
    // No mostrar contador engañoso ("0 visitas") si Cloudflare Pages aún corre sin KV persistente
    if (storage === "ephemeral-memory") {
      if (dom.visitCounter) dom.visitCounter.classList.add("hidden");
      return;
    }
    const total = Math.max(1, Number(data.total_views));
    const today = Math.max(1, Number(data.today_views ?? 0));
    hitStats = {
      total_views: total,
      today_views: today,
      storage,
    };
    if (dom.visitCounter) {
      dom.visitCounter.textContent = `${nf.format(hitStats.total_views)} visitas · hoy: ${nf.format(hitStats.today_views)}`;
      dom.visitCounter.classList.remove("hidden");
    }
  }

  async function syncVisitCounter() {
    try {
      // GitHub Pages es 100 % estático sin /api/hits; evitar 404 innecesario en consola
      if (window.location.hostname.endsWith(".github.io")) return;
      const storageKey = "dge_dengue_hit_counted_v1";
      let alreadyCounted = false;
      try {
        alreadyCounted = sessionStorage.getItem(storageKey) === "1";
      } catch {
        alreadyCounted = false;
      }

      const res = alreadyCounted
        ? await fetch("/api/hits", { method: "GET", cache: "no-store" })
        : await fetch("/api/hits", { method: "POST", cache: "no-store" });

      if (!res.ok) return;
      const data = await res.json();
      updateVisitCounterUi(data);

      if (!alreadyCounted) {
        try {
          sessionStorage.setItem(storageKey, "1");
        } catch {
          // Ignorar si sessionStorage no está disponible
        }
      }
    } catch {
      // Degradación silenciosa limpia en hosts estáticos puros sin /api/hits
    }
  }

  function getAnalysisContext() {
    const selDist = getSelectedDistrictObj();
    return {
      scopeLabel: getScopeLabel(),
      departamento: state.departamento,
      provincia: state.provincia,
      ubigeo: selDist?.ubigeo || "",
      distrito: selDist?.distrito || "",
      forecastData: allData?.forecast || null,
      backtestData: allData?.backtest || null,
      vaccinesData: allData?.vaccines || null,
      solverMetrics: allData?.solverMetrics || null,
      perfStats,
      hitStats,
      geoStats: lastGeoStats,
      activePointsCount: aggregatedFeatures.length,
      activeClustersCount: activeClusters.length,
      activeSe: state.epiActiveSe,
      epiCaveatText,
      onSyncScopeToMap: syncScopeFromModalToMap,
    };
  }

  function syncScopeFromModalToMap(scopeKey, scopeData) {
    if (!scopeKey || scopeKey === "PERU") {
      state.departamento = "";
      state.provincia = "";
      state.distritoKey = "";
    } else if (scopeKey === "METRO:LIMA") {
      state.departamento = "LIMA";
      state.provincia = "LIMA";
      state.distritoKey = "";
    } else if (scopeKey === "METRO:LIMA_CALLAO") {
      state.departamento = "LIMA";
      state.provincia = "";
      state.distritoKey = "";
    } else if (scopeKey.startsWith("DEP:")) {
      state.departamento = scopeKey.slice(4);
      state.provincia = "";
      state.distritoKey = "";
    } else if (scopeKey.startsWith("UBI:")) {
      const ubi = scopeKey.slice(4);
      const d = allData.index.distritos.find((x) => x.ubigeo === ubi);
      if (d) {
        state.departamento = d.departamento;
        state.provincia = d.provincia;
        state.distritoKey = d.key;
      } else if (scopeData?.departamento) {
        state.departamento = scopeData.departamento;
        state.provincia = scopeData.provincia || "";
        state.distritoKey = "";
      }
    }
    dom.selDepto.value = state.departamento;
    refreshLocationSelects();
    dom.metricsModal.classList.add("hidden");
    applyFilters({ fitMap: true });
    showToast(`Mapa ubicado en: ${scopeData?.label || scopeKey}`);
  }

  function openAnalysisModal(tab, resetOverride = false) {
    if (!analysisCenter) return;
    if (resetOverride) analysisCenter.resetScope();
    analysisCenter.render(dom.metricsModal, dom.metricsModalBody, tab || analysisCenter.getActiveTab(), getAnalysisContext());
    dom.metricsModal.classList.remove("hidden");
  }

  function renderMetricsModal() {
    openAnalysisModal("methodology");
  }

  function exportClusters(format) {
    if (!activeClusters.length) {
      showToast("No hay focos ST-DBSCAN activos en la selección actual.");
      return;
    }
    const scopeSlug = getScopeLabel().replace(/[^A-Za-z0-9]+/g, "_").toUpperCase();
    const seSlug = `SE${String(state.epiActiveSe).padStart(2, "0")}`;
    if (format === "geojson") {
      const payload = clusterLayers.buildExportGeojson(activeClusters, {
        anio: Number(allData.metadata.anio || 2026),
        semana: state.epiActiveSe,
        scope: getScopeLabel(),
        only_georreferenciado: true,
      });
      downloadFile(
        JSON.stringify(payload, null, 2),
        `focos_dengue_2026_${seSlug}_${scopeSlug}.geojson`,
        "application/geo+json"
      );
      showToast(`Exportados ${activeClusters.length} focos en GeoJSON.`);
    } else {
      const csv = clusterLayers.buildExportCsv(activeClusters);
      downloadFile(csv, `focos_dengue_2026_${seSlug}_${scopeSlug}.csv`, "text/csv;charset=utf-8");
      showToast(`Exportados ${activeClusters.length} focos en CSV.`);
    }
  }

  function bindEvents() {
    dom.sidebarToggle.addEventListener("click", () => {
      const collapsed = dom.shell.classList.toggle("sidebar-collapsed");
      dom.sidebarToggle.setAttribute("aria-expanded", String(!collapsed));
      setTimeout(() => map && map.resize(), 260);
    });

    dom.selDepto.addEventListener("change", () => {
      state.departamento = dom.selDepto.value;
      state.provincia = "";
      state.distritoKey = "";
      refreshLocationSelects();
      applyFilters({ fitMap: true });
    });

    dom.selProv.addEventListener("change", () => {
      state.provincia = dom.selProv.value;
      state.distritoKey = "";
      refreshLocationSelects();
      applyFilters({ fitMap: true });
    });

    dom.selDist.addEventListener("change", () => {
      state.distritoKey = dom.selDist.value;
      if (state.distritoKey) {
        const d = getSelectedDistrictObj();
        if (d) {
          state.departamento = d.departamento;
          dom.selDepto.value = d.departamento;
          state.provincia = d.provincia;
          refreshLocationSelects();
          dom.selDist.value = d.key;
        }
      }
      applyFilters({ fitMap: true });
    });

    dom.selAnio.addEventListener("change", () => {
      state.anio = dom.selAnio.value;
      applyFilters({ fitMap: false });
    });

    dom.selSemana.addEventListener("change", () => {
      state.semana = dom.selSemana.value;
      applyFilters({ fitMap: false });
    });

    for (const btn of dom.tipoBtns) {
      btn.addEventListener("click", () => {
        state.tipo = btn.dataset.tipo || "";
        refreshTipoFilter();
        applyFilters({ fitMap: false });
      });
    }

    dom.btnResetFilters.addEventListener("click", () => {
      if (epiCurve) epiCurve.stopPlay();
      state.departamento = "";
      state.provincia = "";
      state.distritoKey = "";
      state.tipo = "";
      state.anio = "";
      state.semana = "";
      if (allData.isWeekly && allData.index.weeks.length) {
        const lastSe = allData.index.weeks[allData.index.weeks.length - 1];
        setEpiWindow("acumulado", lastSe);
      }
      dom.selDepto.value = "";
      dom.selAnio.value = "";
      dom.selSemana.value = "";
      dom.searchInput.value = "";
      dom.searchClear.classList.add("hidden");
      dom.searchResults.classList.add("hidden");
      refreshLocationSelects();
      refreshTipoFilter();
      applyFilters({ fitMap: true });
    });

    dom.searchInput.addEventListener("input", (e) => renderSearchResults(e.target.value));

    dom.searchInput.addEventListener("keydown", (e) => {
      if (dom.searchResults.classList.contains("hidden") || searchMatches.length === 0) return;
      if (e.key === "ArrowDown") {
        e.preventDefault();
        searchActiveIndex = (searchActiveIndex + 1) % searchMatches.length;
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        searchActiveIndex = (searchActiveIndex - 1 + searchMatches.length) % searchMatches.length;
      } else if (e.key === "Enter") {
        e.preventDefault();
        if (searchMatches[searchActiveIndex]) selectDistrictFromSearch(searchMatches[searchActiveIndex]);
        return;
      } else if (e.key === "Escape") {
        dom.searchResults.classList.add("hidden");
        return;
      } else {
        return;
      }
      Array.from(dom.searchResults.children).forEach((li, i) => {
        li.classList.toggle("is-active", i === searchActiveIndex);
      });
    });

    dom.searchResults.addEventListener("click", (e) => {
      const li = e.target.closest("li[data-idx]");
      if (!li) return;
      const d = searchMatches[Number(li.dataset.idx)];
      if (d) selectDistrictFromSearch(d);
    });

    dom.searchClear.addEventListener("click", () => {
      dom.searchInput.value = "";
      renderSearchResults("");
      dom.searchInput.focus();
    });

    document.addEventListener("click", (e) => {
      if (!e.target.closest(".search-wrapper")) dom.searchResults.classList.add("hidden");
    });

    dom.ctrlRadius.addEventListener("input", (e) => {
      state.radiusMultiplier = Number(e.target.value);
      updateSliderOutputs();
      layers.updatePaint(map, cfg, state);
    });

    dom.ctrlIntensity.addEventListener("input", (e) => {
      state.intensityMultiplier = Number(e.target.value);
      updateSliderOutputs();
      layers.updatePaint(map, cfg, state);
    });

    dom.ctrlOpacity.addEventListener("input", (e) => {
      state.opacity = Number(e.target.value);
      updateSliderOutputs();
      layers.updatePaint(map, cfg, state);
    });

    dom.togglePoints.addEventListener("change", (e) => {
      state.showPoints = e.target.checked;
      layers.setPointsVisibility(map, state.showPoints);
      showToast(
        state.showPoints
          ? "Puntos individuales superpuestos sobre el mapa de calor."
          : "Puntos individuales ocultos (mapa de calor continuo activo)."
      );
    });

    if (dom.toggleBoundaries) {
      dom.toggleBoundaries.addEventListener("change", (e) => {
        state.showBoundaries = e.target.checked;
        if (boundaryLayers) boundaryLayers.setVisibility(map, state.showBoundaries);
        showToast(
          state.showBoundaries
            ? "Límites distritales visibles."
            : "Límites distritales ocultos."
        );
      });
    }

    dom.toggleClusters.addEventListener("change", (e) => {
      state.showClusters = e.target.checked;
      if (clusterLayers) clusterLayers.setVisibility(map, state.showClusters);
      showToast(
        state.showClusters
          ? "Focos ST-DBSCAN y trayectorias visibles."
          : "Focos ST-DBSCAN ocultos."
      );
    });

    dom.btnExportGeojson.addEventListener("click", () => exportClusters("geojson"));
    dom.btnExportCsv.addEventListener("click", () => exportClusters("csv"));

    // Filtros interactivos por ciclo de vida ST-DBSCAN
    for (const btn of dom.lcFilterBtns) {
      btn.addEventListener("click", () => {
        const st = btn.dataset.state;
        if (!st) return;
        if (state.activeClusterStates.has(st)) {
          state.activeClusterStates.delete(st);
        } else {
          state.activeClusterStates.add(st);
        }
        if (allData.clusters && clusterLayers) {
          const cl = computeActiveClusters();
          activeClustersUnfiltered = cl.allInScope;
          activeClusters = cl.list;
          clusterLayers.setData(map, cl.list, cl.trails);
          updateClustersPanel(cl.list, cl.allInScope);
        }
      });
    }

    if (dom.lcAllBtn) {
      dom.lcAllBtn.addEventListener("click", () => {
        state.activeClusterStates = new Set(ALL_CLUSTER_STATES);
        if (allData.clusters && clusterLayers) {
          const cl = computeActiveClusters();
          activeClustersUnfiltered = cl.allInScope;
          activeClusters = cl.list;
          clusterLayers.setData(map, cl.list, cl.trails);
          updateClustersPanel(cl.list, cl.allInScope);
        }
      });
    }

    function applyClusterStatePreset(statesList) {
      state.activeClusterStates = new Set(statesList);
      if (allData.clusters && clusterLayers) {
        const cl = computeActiveClusters();
        activeClustersUnfiltered = cl.allInScope;
        activeClusters = cl.list;
        clusterLayers.setData(map, cl.list, cl.trails);
        updateClustersPanel(cl.list, cl.allInScope);
      }
    }

    if (dom.lcGrowingBtn) {
      dom.lcGrowingBtn.addEventListener("click", () => applyClusterStatePreset(GROWING_CLUSTER_STATES));
    }
    const btnFading = document.getElementById("btn-lc-fading");
    if (btnFading) {
      btnFading.addEventListener("click", () => applyClusterStatePreset(["apagandose"]));
    }
    const cardGrowing = document.getElementById("lc-card-growing");
    if (cardGrowing) {
      cardGrowing.addEventListener("click", () => {
        const already = state.activeClusterStates.size === GROWING_CLUSTER_STATES.length &&
          GROWING_CLUSTER_STATES.every((s) => state.activeClusterStates.has(s));
        applyClusterStatePreset(already ? ALL_CLUSTER_STATES : GROWING_CLUSTER_STATES);
      });
    }
    const cardFading = document.getElementById("lc-card-fading");
    if (cardFading) {
      cardFading.addEventListener("click", () => {
        const already = state.activeClusterStates.size === 1 && state.activeClusterStates.has("apagandose");
        applyClusterStatePreset(already ? ALL_CLUSTER_STATES : ["apagandose"]);
      });
    }

    dom.btnOpenMetrics.addEventListener("click", () => openAnalysisModal("forecast", true));
    if (dom.btnOpenVaccines) {
      dom.btnOpenVaccines.addEventListener("click", () => openAnalysisModal("vaccines", true));
    }
    const btnOpenLegal = document.getElementById("btn-open-legal");
    if (btnOpenLegal) {
      btnOpenLegal.addEventListener("click", () => {
        openAnalysisModal("methodology", false);
        requestAnimationFrame(() => {
          const panel = dom.metricsModalBody?.querySelector("#legal-disclaimer-panel");
          if (panel) panel.scrollIntoView({ behavior: "smooth", block: "start" });
        });
      });
    }
    if (dom.epiAnalysisBtn) {
      dom.epiAnalysisBtn.addEventListener("click", () => openAnalysisModal("forecast", true));
    }
    for (const tabBtn of dom.modalTabs) {
      tabBtn.addEventListener("click", () => openAnalysisModal(tabBtn.dataset.tab));
    }
    dom.btnCloseMetrics.addEventListener("click", () => dom.metricsModal.classList.add("hidden"));
    dom.metricsModal.addEventListener("click", (e) => {
      if (e.target === dom.metricsModal) dom.metricsModal.classList.add("hidden");
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !dom.metricsModal.classList.contains("hidden")) {
        dom.metricsModal.classList.add("hidden");
      }
    });

    dom.btnResetStyle.addEventListener("click", () => {
      state.radiusMultiplier = cfg.defaults.radiusMultiplier;
      state.intensityMultiplier = cfg.defaults.intensityMultiplier;
      state.opacity = cfg.defaults.opacity;
      state.showPoints = cfg.defaults.showPoints;
      dom.ctrlRadius.value = String(state.radiusMultiplier);
      dom.ctrlIntensity.value = String(state.intensityMultiplier);
      dom.ctrlOpacity.value = String(state.opacity);
      dom.togglePoints.checked = state.showPoints;
      updateSliderOutputs();
      layers.updatePaint(map, cfg, state);
      layers.setPointsVisibility(map, state.showPoints);
    });

    for (const btn of dom.basemapBtns) {
      btn.addEventListener("click", () => setBasemap(btn.dataset.basemap));
    }

    for (const btn of dom.presetBtns) {
      btn.addEventListener("click", () => {
        const preset = cfg.zoomPresets[btn.dataset.preset];
        if (!preset || !map) return;
        if (preset.mode === "peru") {
          fitPeru();
        } else {
          map.flyTo({
            center: getFocusCoordinate(),
            zoom: preset.zoom,
            padding: getSidebarPadding(),
            duration: 650,
          });
        }
      });
    }
  }

  function bindMapInteractions() {
    map.on("zoom", updateZoomReadout);
    map.on("moveend", updateZoomReadout);

    if (clusterLayers) {
      map.on("mouseenter", clusterLayers.LYR_CENTROIDS, () => {
        map.getCanvas().style.cursor = "pointer";
      });
      map.on("mouseleave", clusterLayers.LYR_CENTROIDS, () => {
        map.getCanvas().style.cursor = "";
      });
      map.on("click", clusterLayers.LYR_CENTROIDS, (e) => {
        if (!e.features || e.features.length === 0) return;
        e.originalEvent._clusterHandled = true;
        showClusterPopup(e.features[0].properties, e.lngLat);
      });
    }

    map.on("mouseenter", layers.HIT_LAYER_ID, () => {
      map.getCanvas().style.cursor = "pointer";
    });
    map.on("mouseleave", layers.HIT_LAYER_ID, () => {
      map.getCanvas().style.cursor = "";
    });
    map.on("click", layers.HIT_LAYER_ID, (e) => {
      if (e.originalEvent?._clusterHandled) return;
      if (!e.features || e.features.length === 0) return;
      const best = e.features.reduce((acc, f) =>
        Number(f.properties.weight || 1) > Number(acc.properties.weight || 1) ? f : acc
      );
      showFeaturePopup(best, e.lngLat);
    });
  }

  function setupEpiCurve() {
    if (!allData.isWeekly || !window.DengueEpiCurve || !dom.epiCard) return;

    calendarMap = new Map(allData.calendarWeeks.map((w) => [w.se, w]));
    const firstSe = allData.index.weeks[0] ?? 1;
    const lastSe = allData.index.weeks[allData.index.weeks.length - 1] ?? 49;
    setEpiWindow("acumulado", lastSe);
    state.epiStartSe = firstSe;
    state.epiEndSe = lastSe;
    state.windowWeeks = Math.max(1, lastSe - firstSe + 1);

    epiCurve = window.DengueEpiCurve.create(dom.epiCard, {
      onSelectWeek(se, opts = {}) {
        if (opts.fromBarClick && (state.epiMode === "acumulado" || state.epiMode === "rango")) {
          setEpiWindow("1w", se);
        } else if (opts.fromPlay && state.epiMode === "acumulado") {
          setEpiWindow("acumulado", se);
        } else if (opts.fromStep && state.epiMode === "rango") {
          setEpiWindow("1w", se);
        } else {
          setEpiWindow(state.epiMode, se);
        }
        applyFilters({ fitMap: false, fromPlay: Boolean(opts.fromPlay) });
      },
      onSelectMode(mode, anchorOverride) {
        const anchor = anchorOverride !== undefined ? anchorOverride : state.epiActiveSe;
        if (mode === "rango") {
          setEpiWindow("rango", anchor, state.epiStartSe, state.epiEndSe);
        } else if (mode === "acumulado") {
          setEpiWindow("acumulado", allData.index.weeks[allData.index.weeks.length - 1] ?? anchor);
        } else {
          setEpiWindow(mode, anchor);
        }
        applyFilters({ fitMap: false });
      },
      onSelectRange(startSe, endSe) {
        setEpiWindow("rango", endSe, startSe, endSe);
        applyFilters({ fitMap: false });
      },
    });
  }

  function bindRichTooltips() {
    const tipEl = document.getElementById("rich-tooltip");
    if (!tipEl) return;

    const HELP_CONTENT = {
      stdbscan: `
        <div class="rtip-head">
          <span class="rtip-dot" style="background:#f97316"></span>
          <h4 class="rtip-title">¿Qué son los Focos ST-DBSCAN?</h4>
        </div>
        <p class="rtip-lead">
          Es un algoritmo espacio-temporal que agrupa automáticamente <strong>casas con casos cercanos en distancia</strong> (120–250 m) <strong>y en tiempo</strong> (2–3 semanas) para identificar focos activos de transmisión. Solo usa <strong>domicilios georreferenciados</strong> (excluye hospitales/EESS).
        </p>
        <div class="rtip-block">
          <div class="rtip-subtitle">Cómo se interpreta en el mapa</div>
          <ul class="rtip-list">
            <li><strong>Elipse punteada (SDE):</strong> rodea la zona donde se concentran los casos del foco y su dirección principal.</li>
            <li><strong>Flecha semanal:</strong> muestra hacia dónde se corrió el centro del foco respecto a la semana previa <em>(movilidad humana y nuevas notificaciones, no vuelo del zancudo)</em>.</li>
            <li><strong>Color del círculo:</strong> indica si el foco es nuevo, está creciendo, moviéndose, fusionándose o bajando.</li>
          </ul>
        </div>
        <p class="rtip-tip">
          <strong>Cómo usarlo:</strong> haz clic en un estado (o en <strong>Crecientes</strong>) para filtrar, pulsa cualquier círculo en el mapa para ver su ficha, dale <strong>Play</strong> en la curva para ver el movimiento semanal o exporta los focos a GeoJSON/CSV.
        </p>
      `,
      growing: `
        <div class="rtip-head">
          <span class="rtip-dot" style="background:#ef4444"></span>
          <h4 class="rtip-title">Filtro rápido: Focos crecientes</h4>
        </div>
        <p class="rtip-lead">
          Muestra únicamente los focos prioritarios: <strong>Nuevo + Expandiendo + Desplazando</strong>, ocultando focos estables o en descenso. También filtra los archivos al pulsar <strong>Exportar GeoJSON / CSV</strong>.
        </p>
      `,
      "state-nuevo": `
        <div class="rtip-head">
          <span class="rtip-dot" style="background:#a855f7"></span>
          <h4 class="rtip-title">Foco Nuevo</h4>
        </div>
        <p class="rtip-lead">
          Aparece en esta semana epidemiológica sin un foco previo en esa zona la semana anterior. Señal clave de posible <strong>brote incipiente</strong> en manzanas antes sin agrupación.
        </p>
      `,
      "state-expandiendo": `
        <div class="rtip-head">
          <span class="rtip-dot" style="background:#ef4444"></span>
          <h4 class="rtip-title">Foco en Expansión</h4>
        </div>
        <p class="rtip-lead">
          Foco ya activo cuyos casos domiciliarios <strong>aumentaron ≥ 25 %</strong> o cuyo radio se amplió respecto a la semana previa. Prioridad alta de alerta temprana.
        </p>
      `,
      "state-desplazando": `
        <div class="rtip-head">
          <span class="rtip-dot" style="background:#f97316"></span>
          <h4 class="rtip-title">Foco en Desplazamiento</h4>
        </div>
        <p class="rtip-lead">
          El centro del foco se corrió <strong>&gt; 120 m en una semana</strong> hacia manzanas vecinas (mostrado con la flecha). Refleja corrimiento de notificaciones y movilidad humana en la zona.
        </p>
      `,
      "state-estable": `
        <div class="rtip-head">
          <span class="rtip-dot" style="background:#eab308"></span>
          <h4 class="rtip-title">Foco Estable</h4>
        </div>
        <p class="rtip-lead">
          Mantiene un volumen de casos y una extensión territorial similares a la semana anterior (transmisión persistente en el mismo sector).
        </p>
      `,
      "state-fusion": `
        <div class="rtip-head">
          <span class="rtip-dot" style="background:#ec4899"></span>
          <h4 class="rtip-title">Fusión de Focos</h4>
        </div>
        <p class="rtip-lead">
          Dos o más focos vecinos crecieron hasta conectarse en una sola zona activa (típico cuando la transmisión se acelera entre barrios contiguos).
        </p>
      `,
      "state-apagandose": `
        <div class="rtip-head">
          <span class="rtip-dot" style="background:#38bdf8"></span>
          <h4 class="rtip-title">Foco Apagándose</h4>
        </div>
        <p class="rtip-lead">
          Sus casos cayeron <strong>≥ 25 %</strong> frente a la semana anterior. <em>Ojo:</em> en las últimas 1–2 semanas (SE 48–49) puede reflejar <strong>rezago de notificación</strong> y no el fin real del foco.
        </p>
      `,
      regime: `
        <div class="rtip-head">
          <span class="rtip-dot" style="background:#f59e0b"></span>
          <h4 class="rtip-title">Régimen adaptativo (BWh ↔ FEN)</h4>
        </div>
        <p class="rtip-lead">
          Ajusta automáticamente el radio espacial (120–250 m), la ventana temporal (2–3 sem) y el mínimo de casos según el clima local (ERA5) y la aceleración semanal. Si un foco supera 1,200 m, activa <strong>anti-percolación</strong> para dividirlo en sub-focos manejables.
        </p>
      `,
    };

    let activeTrigger = null;

    const sidebarEl = document.getElementById("sidebar");

    function positionTooltip(el) {
      const rect = el.getBoundingClientRect();
      const sidebarRect = sidebarEl ? sidebarEl.getBoundingClientRect() : rect;
      const vw = window.innerWidth;
      const vh = window.innerHeight;

      tipEl.style.left = "0px";
      tipEl.style.top = "0px";
      const tw = tipEl.offsetWidth || 320;
      const th = tipEl.offsetHeight || 160;

      let left;
      let top;
      if (vw >= 720 && sidebarRect.right + 12 + tw <= vw - 12) {
        left = Math.max(rect.right, sidebarRect.right) + 12;
        top = rect.top - 10;
      } else {
        left = Math.max(12, Math.min(vw - tw - 12, rect.left));
        top = rect.bottom + 8;
        if (top + th > vh - 12) top = Math.max(12, rect.top - th - 8);
      }
      top = Math.max(12, Math.min(vh - th - 12, top));
      tipEl.style.left = `${Math.round(left)}px`;
      tipEl.style.top = `${Math.round(top)}px`;
    }

    function showTip(el) {
      const key = el.getAttribute("data-help");
      const html = HELP_CONTENT[key];
      if (!html) return;
      activeTrigger = el;
      tipEl.innerHTML = html;
      tipEl.classList.remove("hidden");
      tipEl.setAttribute("aria-hidden", "false");
      positionTooltip(el);
      requestAnimationFrame(() => tipEl.classList.add("visible"));
    }

    function hideTip() {
      activeTrigger = null;
      tipEl.classList.remove("visible");
      tipEl.classList.add("hidden");
      tipEl.setAttribute("aria-hidden", "true");
    }

    document.querySelectorAll("[data-help]").forEach((el) => {
      el.addEventListener("mouseenter", () => showTip(el));
      el.addEventListener("mouseleave", () => {
        if (activeTrigger === el) hideTip();
      });
      el.addEventListener("focusin", () => showTip(el));
      el.addEventListener("focusout", () => {
        if (activeTrigger === el) hideTip();
      });
      if (el.classList.contains("help-dot")) {
        el.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (activeTrigger === el && !tipEl.classList.contains("hidden")) hideTip();
          else showTip(el);
        });
      }
    });

    const sidebarScroll = sidebarEl?.querySelector(".sidebar-body");
    if (sidebarScroll) sidebarScroll.addEventListener("scroll", hideTip, { passive: true });
    window.addEventListener("resize", () => {
      if (activeTrigger && !tipEl.classList.contains("hidden")) positionTooltip(activeTrigger);
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") hideTip();
    });
  }

  function setPickZoneMode(enabled) {
    isPickingZone = Boolean(enabled);
    const pickBtn = document.getElementById("btn-pick-zone");
    const mapEl = document.getElementById("map");
    if (pickBtn) {
      pickBtn.classList.toggle("is-picking", isPickingZone);
      pickBtn.textContent = isPickingZone
        ? "Haz clic sobre tu cuadra en el mapa (Esc para cancelar)…"
        : "O marcar mi cuadra haciendo clic en el mapa";
    }
    if (mapEl) mapEl.classList.toggle("is-pick-zone", isPickingZone);
  }

  function clearMyZone() {
    setPickZoneMode(false);
    lastZoneResult = null;
    if (myZone && map) myZone.clearMarkerAndRings(map);
    const card = document.getElementById("my-zone-card");
    const clearBtn = document.getElementById("btn-clear-zone");
    if (card) {
      card.classList.add("hidden");
      card.innerHTML = "";
    }
    if (clearBtn) clearBtn.classList.add("hidden");
  }

  function checkMyZoneAt(lng, lat, { source = "gps", accuracyM = null, fly = true } = {}) {
    if (!myZone || !allData || !map) return null;
    setPickZoneMode(false);

    const card = document.getElementById("my-zone-card");
    const clearBtn = document.getElementById("btn-clear-zone");
    if (!myZone.isInsidePeru(lng, lat)) {
      if (card) {
        card.className = "my-zone-card level-low";
        card.innerHTML = `
          <h4 class="mz-title">Ubicación fuera del Perú</h4>
          <p class="mz-detail">Las coordenadas detectadas (${lat.toFixed(4)}, ${lng.toFixed(4)}) están fuera del ámbito del mapa. Usa <strong>«O marcar mi cuadra haciendo clic en el mapa»</strong> para elegir cualquier punto del Perú.</p>
          <p class="mz-privacy">🔒 Tu ubicación se procesa solo en tu navegador.</p>`;
      }
      if (clearBtn) clearBtn.classList.remove("hidden");
      return null;
    }

    const res = myZone.evaluateZone(lng, lat, allData);
    lastZoneResult = res;
    myZone.setMarkerAndRings(map, lng, lat);

    if (fly) {
      map.flyTo({
        center: [lng, lat],
        zoom: 15.1,
        padding: getSidebarPadding(),
        duration: 850,
      });
    }

    const distName = res.district
      ? `${res.district.distrito}${res.district.departamento ? ` (${res.district.departamento})` : ""}`
      : "Ubicación seleccionada";
    const accTxt = source === "gps" && Number.isFinite(accuracyM)
      ? ` · precisión GPS ±${Math.round(accuracyM)} m`
      : source === "map"
        ? " · punto marcado en mapa"
        : "";
    const pctGeoTxt = res.pctGeo !== null ? ` · ${res.pctGeo.toFixed(1)}% geo en distrito` : "";

    const nearestTxt = res.nearestCluster
      ? `Foco activo ST-DBSCAN más cercano a <strong>${nf.format(res.nearestCluster.distM)} m</strong> (${escapeHtml(res.nearestCluster.distrito)}, SE ${String(res.nearestCluster.se).padStart(2, "0")}, ${nf.format(res.nearestCluster.cases)} casos).`
      : (res.nearestRecentM !== null
          ? `Caso domiciliario reciente más cercano a <strong>${nf.format(res.nearestRecentM)} m</strong>.`
          : `Sin casos domiciliarios registrados a ≤ 1 km en ${res.recentRange}.`);

    const lowGeoWarn = (res.pctGeo !== null && res.pctGeo < 50)
      ? `<p class="mz-warn">⚠ En <strong>${escapeHtml(res.district?.distrito || "este distrito")}</strong> solo el <strong>${res.pctGeo.toFixed(1)} %</strong> de casos tiene domicilio exacto (${res.recent.ref1000 > 0 ? `+${nf.format(res.recent.ref1000)} referenciales cerca` : "el resto figura en EESS/CP"}). Que salgan pocos casos cerca <strong>no descarta</strong> transmisión en tu manzana.</p>`
      : (res.level === "none" || res.level === "low"
          ? `<p class="mz-warn">Recuerda: 75–90 % de las infecciones son asintomáticas y las últimas 1–2 SE tienen rezago de notificación. Mantén prevención en casa.</p>`
          : "");

    if (card) {
      card.className = `my-zone-card level-${res.level}`;
      card.innerHTML = `
        <div class="mz-head">
          <div>
            <h4 class="mz-title">${escapeHtml(res.headline)}</h4>
            <div class="mz-dist">${escapeHtml(distName)}${escapeHtml(pctGeoTxt)}${escapeHtml(accTxt)}</div>
          </div>
        </div>
        <div class="mz-grid">
          <div class="mz-box">
            <span class="mz-box-rad" style="color:#ef4444">≤ 250 m</span>
            <span class="mz-box-val">${nf.format(res.recent.r250)}</span>
            <span class="mz-box-sub">${res.recentRange} · 2026: ${nf.format(res.year.r250)}</span>
          </div>
          <div class="mz-box">
            <span class="mz-box-rad" style="color:#f97316">≤ 500 m</span>
            <span class="mz-box-val">${nf.format(res.recent.r500)}</span>
            <span class="mz-box-sub">${res.recentRange} · 2026: ${nf.format(res.year.r500)}</span>
          </div>
          <div class="mz-box">
            <span class="mz-box-rad" style="color:#38bdf8">≤ 1 km</span>
            <span class="mz-box-val">${nf.format(res.recent.r1000)}</span>
            <span class="mz-box-sub">${res.recentRange} · 2026: ${nf.format(res.year.r1000)}</span>
          </div>
        </div>
        <p class="mz-detail">${nearestTxt}</p>
        ${lowGeoWarn}
        <ul class="mz-actions">
          <li><strong>Revisa criaderos hoy:</strong> tapa cilindros/baldes y lava floreros o bebederos (el <em>Aedes</em> vuela 50–150 m).</li>
          <li><strong>Ante fiebre:</strong> no te automediques con AINEs (ibuprofeno, naproxeno, diclofenaco).</li>
          <li><strong>Signos de alarma:</strong> dolor abdominal intenso, vómitos persistentes o sangrado → acude a un EESS.</li>
        </ul>
        <p class="mz-privacy">🔒 Cálculo 100 % en tu navegador: tu ubicación no se envía ni se guarda.</p>
      `;
    }
    if (clearBtn) clearBtn.classList.remove("hidden");
    return res;
  }

  function bindMyZone() {
    const btn = document.getElementById("btn-my-zone");
    const pickBtn = document.getElementById("btn-pick-zone");
    const clearBtn = document.getElementById("btn-clear-zone");
    const card = document.getElementById("my-zone-card");
    if (!btn || !myZone) return;

    btn.addEventListener("click", () => {
      if (!navigator.geolocation) {
        if (card) {
          card.className = "my-zone-card level-low";
          card.innerHTML = `<h4 class="mz-title">GPS no disponible en este navegador</h4><p class="mz-detail">Usa <strong>«O marcar mi cuadra haciendo clic en el mapa»</strong> para consultar tu zona directamente.</p>`;
        }
        setPickZoneMode(true);
        return;
      }

      btn.classList.add("is-busy");
      const titleEl = btn.querySelector("strong");
      const prevTitle = titleEl ? titleEl.textContent : "";
      if (titleEl) titleEl.textContent = "Buscando tu ubicación en el dispositivo…";

      navigator.geolocation.getCurrentPosition(
        (pos) => {
          btn.classList.remove("is-busy");
          if (titleEl) titleEl.textContent = prevTitle;
          checkMyZoneAt(pos.coords.longitude, pos.coords.latitude, {
            source: "gps",
            accuracyM: pos.coords.accuracy,
            fly: true,
          });
          showToast("Zona analizada localmente (250 m / 500 m / 1 km).");
        },
        (err) => {
          btn.classList.remove("is-busy");
          if (titleEl) titleEl.textContent = prevTitle;
          const msg =
            err.code === 1
              ? "Permiso de ubicación denegado. Puedes activar el GPS o marcar tu cuadra directamente haciendo clic en el mapa."
              : "No se pudo obtener tu GPS rápido. Haz clic directamente sobre tu cuadra en el mapa para ver los casos cercanos.";
          if (card) {
            card.className = "my-zone-card level-low";
            card.innerHTML = `
              <h4 class="mz-title">Marca tu casa en el mapa</h4>
              <p class="mz-detail">${msg}</p>
              <p class="mz-privacy">🔒 Nunca enviamos ni guardamos tu ubicación.</p>`;
          }
          if (clearBtn) clearBtn.classList.remove("hidden");
          setPickZoneMode(true);
        },
        { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 }
      );
    });

    if (pickBtn) {
      pickBtn.addEventListener("click", () => {
        setPickZoneMode(!isPickingZone);
        if (isPickingZone) showToast("Haz clic sobre tu cuadra en el mapa.");
      });
    }

    if (clearBtn) {
      clearBtn.addEventListener("click", clearMyZone);
    }

    if (map) {
      map.on("click", (e) => {
        if (!isPickingZone) return;
        checkMyZoneAt(e.lngLat.lng, e.lngLat.lat, { source: "map", fly: true });
      });
    }

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && isPickingZone) setPickZoneMode(false);
    });
  }

  async function init() {
    try {
      dom.loadingMessage.textContent = "Cargando datos de dengue del Perú…";
      allData = await loader.loadAll(cfg);
      perfStats.fetchMs = allData.loadTiming?.fetchMs || 0;
      perfStats.parseMs = allData.loadTiming?.parseMs || 0;

      updateSourceBadge(allData.metadata);
      setupEpiCurve();
      populateSelect(dom.selDepto, allData.index.departamentos, "Todos los departamentos", "");
      refreshLocationSelects();
      refreshTipoFilter();
      refreshTemporalSelects();
      updateSliderOutputs();

      const initialResult = computeActiveData();
      filteredFeatures = initialResult.renderFeatures;
      aggregatedFeatures = initialResult.renderFeatures;
      lastGeoStats = initialResult.geoStats;
      updateMetrics(initialResult);
      updateRtBadge();

      let initialClusters = { allInScope: [], list: [], trails: new Map() };
      if (allData.clusters && clusterLayers) {
        initialClusters = computeActiveClusters();
        activeClustersUnfiltered = initialClusters.allInScope;
        activeClusters = initialClusters.list;
        updateClustersPanel(initialClusters.list, initialClusters.allInScope);
      }

      if (allData.isWeekly && epiCurve) {
        epiCurve.render(
          computeWeeklySeries(),
          {
            mode: state.epiMode,
            start: state.epiStartSe,
            end: state.epiEndSe,
            activeSe: state.epiActiveSe,
          },
          { windowCases: initialResult.totalCasos, scopeLabel: getScopeLabel() }
        );
      }

      dom.loadingMessage.textContent = "Inicializando motor WebGL…";
      map = new maplibregl.Map({
        container: "map",
        style: layers.createInitialStyle(cfg, state.basemap),
        center: cfg.peruCenter,
        zoom: cfg.initialZoom,
        minZoom: cfg.minZoom,
        maxZoom: cfg.maxZoom,
        attributionControl: true,
        antialias: true,
      });

      map.addControl(new maplibregl.NavigationControl({ showCompass: true, showZoom: true }), "bottom-right");
      map.addControl(new maplibregl.ScaleControl({ maxWidth: 110, unit: "metric" }), "bottom-left");

      map.on("load", () => {
        layers.addDengueLayers(map, cfg, { type: "FeatureCollection", features: aggregatedFeatures }, state);
        if (boundaryLayers && allData.boundaries) {
          boundaryLayers.addLayers(map, cfg, allData.boundaries, state, layers.POINTS_LAYER_ID);
        }
        if (clusterLayers && allData.clusters) {
          clusterLayers.addLayers(map, cfg, state.showClusters);
          clusterLayers.setData(map, initialClusters.list, initialClusters.trails);
        }
        fitPeru(0);
        updateZoomReadout();
        bindMapInteractions();

        perfStats.readyMs = Math.round(performance.now() - APP_BOOT_TS);
        perfStats.mapReadyMs = perfStats.readyMs - perfStats.fetchMs - perfStats.parseMs;

        dom.loadingOverlay.classList.add("is-hidden");
        setTimeout(() => dom.loadingOverlay.classList.add("hidden"), 300);

        if (allData.metadata.is_fallback) {
          showToast("Usando respaldo local porque web/data/ no está disponible.", 5000);
        }
      });

      map.on("error", (e) => {
        console.warn("[MapLibre]", e?.error?.message || e);
      });

      bindEvents();
      bindRichTooltips();
      bindMyZone();
      syncVisitCounter();

      window.__dengueApp = {
        getMap: () => map,
        getState: () => Object.assign({}, state),
        getPerf: () => Object.assign({}, perfStats),
        getStats: () => ({
          isWeekly: allData.isWeekly,
          hasClusters: Boolean(allData.clusters),
          hasBoundaries: Boolean(allData.boundaries),
          activeClusters: activeClusters.length,
          totalFeatures: allData.isWeekly ? allData.weeklyPoints.length : allData.geojson.features.length,
          filteredFeatures: filteredFeatures.length,
          aggregatedPoints: aggregatedFeatures.length,
          totalDistritos: allData.index.totalDistritos,
          zoom: map ? map.getZoom() : null,
          epiWindow: allData.isWeekly
            ? { mode: state.epiMode, start: state.epiStartSe, end: state.epiEndSe, activeSe: state.epiActiveSe }
            : null,
          perf: Object.assign({}, perfStats),
          heatmapVisible: map && map.getLayer(layers.HEATMAP_LAYER_ID)
            ? map.getLayoutProperty(layers.HEATMAP_LAYER_ID, "visibility") !== "none"
            : false,
          clustersVisible: state.showClusters && Boolean(allData.clusters),
          boundariesVisible: Boolean(boundaryLayers && allData.boundaries && map && map.getLayer(boundaryLayers.LYR_ALL) && map.getLayoutProperty(boundaryLayers.LYR_ALL, "visibility") !== "none"),
          hits: hitStats ? Object.assign({}, hitStats) : null,
          pointsVisible: map && map.getLayer(layers.POINTS_LAYER_ID)
            ? map.getLayoutProperty(layers.POINTS_LAYER_ID, "visibility") === "visible"
            : false,
          metadata: allData.metadata,
        }),
        getFocusCoordinate,
        setTemporalWindow: (mode, activeSe, startSe, endSe) => {
          if (!allData.isWeekly) return false;
          setEpiWindow(mode, activeSe, startSe, endSe);
          applyFilters({ fitMap: false });
          return true;
        },
        openMetricsModal: (tab) => openAnalysisModal(tab || "methodology"),
        openAnalysisTab: (tab) => openAnalysisModal(tab || "forecast"),
        checkMyZoneAt: (lng, lat) => checkMyZoneAt(lng, lat, { source: "map", fly: true }),
        clearMyZone,
        setClusterStatesFilter: (statesArr) => {
          state.activeClusterStates = new Set(Array.isArray(statesArr) ? statesArr : ALL_CLUSTER_STATES);
          if (allData.clusters && clusterLayers) {
            const cl = computeActiveClusters();
            activeClustersUnfiltered = cl.allInScope;
            activeClusters = cl.list;
            clusterLayers.setData(map, cl.list, cl.trails);
            updateClustersPanel(cl.list, cl.allInScope);
          }
          return activeClusters.length;
        },
      };
    } catch (err) {
      console.error("[DengueHeatmap] Error inicializando:", err);
      dom.loadingMessage.textContent = `Error al cargar la aplicación: ${err.message}`;
    }
  }

  init();
})();
