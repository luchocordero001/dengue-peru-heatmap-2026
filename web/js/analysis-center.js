/* ============================================================================
   Centro de Análisis y Simulación Epidemiológica — DGE Dengue Perú 2026
   4 pestañas:
   1. Rt y Simulador (+4 sem)  — SVG Rt + P10–P50–P90 + What-If en tiempo real
   2. Subregistro y Pirámide   — Cascada 100 infecciones + sliders + DOIs
   3. Entomología (Aedes)      — Línea de tiempo desfase vs EIP + tarjetas + DOIs
   4. Metodología y Rendimiento — Solver, navegador, regímenes, atribución y hits
   ============================================================================ */

window.DengueAnalysisCenter = (function () {
  const nf = new Intl.NumberFormat("es-PE");

  const DEFAULT_SERIAL_WEIGHTS = [0.10, 0.40, 0.35, 0.12, 0.03];

  const FORECAST_REFS = [
    { label: "Bracher et al. (2021) — PLoS Comput. Biol.: Weighted Interval Score (WIS)", url: "https://doi.org/10.1371/journal.pcbi.1008618" },
    { label: "Cori et al. (2013) — Am. J. Epidemiol.: marco bayesiano EpiEstim para Rt", url: "https://doi.org/10.1093/aje/kwt133" },
    { label: "Bastos et al. (2019) — Stat. Med.: nowcasting bayesiano de rezago (InfoDengue)", url: "https://doi.org/10.1002/sim.8303" },
    { label: "McGough et al. (2020) — PLoS Comput. Biol.: NobBS validado en dengue Puerto Rico", url: "https://doi.org/10.1371/journal.pcbi.1007735" },
    { label: "Johansson et al. (2019) — PNAS: límites de pronóstico >4–6 sem (Iquitos/San Juan)", url: "https://doi.org/10.1073/pnas.1909865116" },
  ];

  // Referencias 100% verificadas en #59 (@epidemiologist)
  const EPI_REFS = [
    { label: "Bhatt et al. (2013) — Nature: 390 M infecciones/año (96 M aparentes, ~75% inaparentes)", url: "https://doi.org/10.1038/nature12060" },
    { label: "Grange et al. (2014) — Front. Immunol.: 75–90% inaparentes en cohortes globales", url: "https://doi.org/10.3389/fimmu.2014.00280" },
    { label: "Olkowski et al. (2013) — J. Infect. Dis.: Iquitos DENV-3 (1:13) y DENV-4 (1:9) sintomáticos", url: "https://doi.org/10.1093/infdis/jit273" },
    { label: "Forshey et al. (2016) — PLoS NTD: Iquitos, protección homotípica incompleta en DENV-2", url: "https://doi.org/10.1371/journal.pntd.0004398" },
    { label: "Duong et al. (2015) — PNAS: asintomáticos transmiten dengue eficientemente al vector", url: "https://doi.org/10.1073/pnas.1508114112" },
    { label: "ten Bosch et al. (2018) — PLoS Pathog.: 84–88% de la transmisión proviene de inaparentes", url: "https://doi.org/10.1371/journal.ppat.1006965" },
    { label: "Shepard et al. (2016) — Lancet Infect. Dis.: 58.4 M sintomáticos (~34% sin atención formal)", url: "https://doi.org/10.1016/S1473-3099(16)00146-8" },
    { label: "Sarti et al. (2016) — Int. J. Infect. Dis.: Latam (5 países), vigilancia activa >10× pasiva", url: "https://doi.org/10.1016/j.ijid.2016.01.015" },
    { label: "Standish et al. (2010) — PLoS NTD: Nicaragua cohorte 14–28× (media 21.3×) vs. pasiva", url: "https://doi.org/10.1371/journal.pntd.0000633" },
  ];

  const ENTO_REFS = [
    { label: "Chan & Johansson (2012) — PLoS ONE: periodos de incubación EIP/IIP de dengue", url: "https://doi.org/10.1371/journal.pone.0050972" },
    { label: "Mordecai et al. (2017) — PLoS NTD: temperatura y transmisión (óptimo 26–29 °C)", url: "https://doi.org/10.1371/journal.pntd.0005568" },
    { label: "Harrington et al. (2005) — AJTMH: dispersión y rango de vuelo de Ae. aegypti", url: "https://doi.org/10.4269/ajtmh.2005.72.209" },
    { label: "Stoddard et al. (2013) — PNAS: movilidad humana casa-a-casa (Iquitos, Perú)", url: "https://doi.org/10.1073/pnas.1213349110" },
    { label: "Esu et al. (2010) — Trop. Med. Int. Health: revisión sistemática de fumigación ULV", url: "https://doi.org/10.1111/j.1365-3156.2010.02489.x" },
    { label: "Pinto, Palomino et al. (2019) — Parasites & Vectors: resistencia kdr en Perú", url: "https://doi.org/10.1186/s13071-019-3739-6" },
    { label: "Bowman et al. (2014) — PLoS NTD: índices Stegomyia vs. transmisión de dengue", url: "https://doi.org/10.1371/journal.pntd.0002848" },
    { label: "Astete et al. (2025) — J. Infect. Dis.: repelentes espaciales en Iquitos (~34% VE)", url: "https://doi.org/10.1093/infdis/jiae602" },
    { label: "MINSA Perú — RM N.° 228-2023-MINSA (NTS N.° 198-MINSA/DIGESA-2023, ovitrampas)", url: "https://www.gob.pe/minsa" },
  ];

  let activeTab = "forecast";
  let modalScopeKey = null; // null => sincronizado con mapa; o "PERU" | "METRO:LIMA" | "METRO:LIMA_CALLAO" | "DEP:*" | "UBI:*"
  let drillSort = "se48"; // "se48" | "rt"
  let btHorizon = 1; // 1..4
  let simDeltaPct = 0; // -40..+30
  let simHorizon = 4; // 1..4
  let pyrSymptomaticPct = 25; // 10..25
  let pyrExpansionFactor = 5.0; // 3..10
  let scopeEventsBound = false;
  let lastCtx = null;
  let lastModalEl = null;
  let lastBodyEl = null;

  let modalRefs = {
    epiRefs: EPI_REFS,
    entoRefs: ENTO_REFS,
  };

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  /**
   * Busca la serie de pronóstico para una llave explícita o para el ámbito activo:
   * 1) overrideKey -> 2) UBI:<ubigeo> -> 3) DEP:<DEPA> -> 4) PERU
   */
  function pickForecastSeries(forecastData, ctx, overrideKey) {
    if (!forecastData) return null;
    const s = forecastData.scopes || forecastData.series;
    if (!s) return null;
    const keyToUse = overrideKey || modalScopeKey;
    if (keyToUse && s[keyToUse]) {
      return { key: keyToUse, label: s[keyToUse].label || keyToUse, data: s[keyToUse] };
    }
    if (ctx.ubigeo) {
      const k1 = `UBI:${ctx.ubigeo}`;
      if (s[k1]) return { key: k1, label: s[k1].label || ctx.distrito || ctx.ubigeo, data: s[k1] };
      if (s[ctx.ubigeo]) return { key: ctx.ubigeo, label: ctx.distrito || ctx.ubigeo, data: s[ctx.ubigeo] };
    }
    if (ctx.departamento === "LIMA" && ctx.provincia === "LIMA" && s["METRO:LIMA"]) {
      return { key: "METRO:LIMA", label: s["METRO:LIMA"].label || "Lima Metropolitana", data: s["METRO:LIMA"] };
    }
    if (ctx.departamento) {
      const k2 = `DEP:${ctx.departamento}`;
      if (s[k2]) return { key: k2, label: s[k2].label || ctx.departamento, data: s[k2] };
      if (s[ctx.departamento]) return { key: ctx.departamento, label: ctx.departamento, data: s[ctx.departamento] };
    }
    if (s.PERU) return { key: "PERU", label: s.PERU.label || "Perú", data: s.PERU };
    const firstKey = Object.keys(s)[0];
    return firstKey ? { key: firstKey, label: s[firstKey].label || firstKey, data: s[firstKey] } : null;
  }

  function inferParentScope(key, scopeData, allScopes) {
    if (scopeData?.parent_scope && allScopes[scopeData.parent_scope]) return scopeData.parent_scope;
    if (key.startsWith("UBI:")) {
      const ubi = key.slice(4);
      if (ubi.startsWith("1501") && allScopes["METRO:LIMA"]) return "METRO:LIMA";
      if (scopeData?.departamento && allScopes[`DEP:${scopeData.departamento}`]) return `DEP:${scopeData.departamento}`;
    }
    return "PERU";
  }

  function buildBreadcrumbChain(forecastData, activeKey) {
    const s = forecastData?.scopes || {};
    const chain = [];
    let cur = activeKey;
    const seen = new Set();
    while (cur && s[cur] && !seen.has(cur)) {
      seen.add(cur);
      chain.unshift({ key: cur, label: s[cur].label || cur });
      if (cur === "PERU") break;
      cur = inferParentScope(cur, s[cur], s);
    }
    if (!chain.length || chain[0].key !== "PERU") {
      if (s.PERU) chain.unshift({ key: "PERU", label: s.PERU.label || "Perú" });
    }
    return chain;
  }

  function getChildRowsForScope(forecastData, activeKey) {
    const s = forecastData?.scopes || {};
    const entries = Object.entries(s);
    let title = "Desglose territorial";
    let rows = [];

    if (activeKey === "PERU") {
      title = "Desglose: Lima Metropolitana y Departamentos";
      rows = entries.filter(([k, d]) => k === "METRO:LIMA" || k === "METRO:LIMA_CALLAO" || d.level === "departamento" || k.startsWith("DEP:"));
    } else if (activeKey === "METRO:LIMA") {
      title = "Distritos de Lima Metropolitana (clic para simular)";
      rows = entries.filter(([k]) => k.startsWith("UBI:1501"));
    } else if (activeKey === "METRO:LIMA_CALLAO") {
      title = "Distritos de Lima Metropolitana + Callao";
      rows = entries.filter(([k]) => k.startsWith("UBI:1501") || k.startsWith("UBI:0701"));
    } else if (activeKey.startsWith("DEP:")) {
      const dep = activeKey.slice(4);
      title = `Distritos de ${dep} (clic para simular)`;
      rows = entries.filter(([k, d]) => k.startsWith("UBI:") && (d.departamento === dep || d.parent_scope === activeKey || (dep === "LIMA" && d.parent_scope === "METRO:LIMA")));
    } else if (activeKey.startsWith("UBI:")) {
      const parentKey = inferParentScope(activeKey, s[activeKey], s);
      if (parentKey === "METRO:LIMA") {
        title = "Otros distritos en Lima Metropolitana";
        rows = entries.filter(([k]) => k.startsWith("UBI:1501"));
      } else if (parentKey.startsWith("DEP:")) {
        const dep = parentKey.slice(4);
        title = `Otros distritos en ${dep}`;
        rows = entries.filter(([k, d]) => k.startsWith("UBI:") && (d.departamento === dep || d.parent_scope === parentKey));
      }
    }

    const mapped = rows.map(([key, d]) => {
      const lastConsSe = Number(d.last_consolidated_se ?? forecastData.metadata?.last_consolidated_se ?? 48);
      const provSes = forecastData.metadata?.provisional_ses || [49];
      const histRows = normalizeWeeklyRows(d.weekly || d.rt_weekly, provSes);
      const se48Row = histRows.find((r) => r.se === lastConsSe);
      const se48Cases = Number(d.se48_cases ?? se48Row?.cases ?? 0);
      const rtCur = Number(d.rt_current ?? 0);
      const fcAll = Array.isArray(d.forecast) ? d.forecast : [];
      const nowcast = fcAll.find((r) => r.is_nowcast);
      const future = fcAll.filter((r) => !r.is_nowcast);
      const baseSum = future.slice(0, simHorizon).reduce((a, r) => a + Number(r.p50 || 0), 0);
      const weights = forecastData.metadata?.serial_interval_weights || DEFAULT_SERIAL_WEIGHTS;
      const anchor = Array.isArray(d.recent_cases) && d.recent_cases.length
        ? d.recent_cases.map(Number)
        : histRows.filter((r) => r.se <= lastConsSe).slice(-5).map((r) => Number(r.cases || 0));
      const off = nowcast ? 1 : 0;
      const simRes = simulateRenewal(anchor, rtCur > 0 ? rtCur : 1.0, weights, simDeltaPct, simHorizon + off);
      const simSum = simRes.simulated.slice(off, off + simHorizon).reduce((a, v) => a + v, 0);

      return {
        key,
        label: d.label || key,
        isFeatured: key === "METRO:LIMA" || key === "METRO:LIMA_CALLAO",
        isActive: key === activeKey,
        se48: se48Cases,
        rt: rtCur,
        growth4w: Number.isFinite(Number(d.growth_pct_4w)) ? Number(d.growth_pct_4w) : null,
        baseSum,
        simSum,
        pctGeo: Number.isFinite(Number(d.pct_geo)) ? Number(d.pct_geo) : null,
        levelLabel: key === "METRO:LIMA" || key === "METRO:LIMA_CALLAO" ? "Metro" : "",
      };
    });

    mapped.sort((a, b) => {
      if (a.isFeatured !== b.isFeatured) return a.isFeatured ? -1 : 1;
      if (drillSort === "rt") return (b.rt || 0) - (a.rt || 0) || b.se48 - a.se48;
      return b.se48 - a.se48 || (b.rt || 0) - (a.rt || 0);
    });

    return { title, rows: mapped };
  }

  /**
   * Normaliza filas semanales tanto si vienen en tuplas compactas [se, cases, rt, rt_lo, rt_hi]
   * (esquema v1.0.0 #60) como en objetos.
   */
  function normalizeWeeklyRows(rawRows, provisionalSes) {
    if (!Array.isArray(rawRows)) return [];
    const provSet = new Set(Array.isArray(provisionalSes) ? provisionalSes.map(Number) : [49]);
    return rawRows.map((r) => {
      if (Array.isArray(r)) {
        const se = Number(r[0]);
        return {
          se,
          cases: Number(r[1] || 0),
          rt: r[2] !== null && r[2] !== undefined ? Number(r[2]) : null,
          rt_lo: r[3] !== null && r[3] !== undefined ? Number(r[3]) : null,
          rt_hi: r[4] !== null && r[4] !== undefined ? Number(r[4]) : null,
          provisional: provSet.has(se),
        };
      }
      return {
        se: Number(r.se),
        cases: Number(r.cases || 0),
        rt: r.rt !== null && r.rt !== undefined ? Number(r.rt) : null,
        rt_lo: r.rt_lo !== null && r.rt_lo !== undefined ? Number(r.rt_lo) : null,
        rt_hi: r.rt_hi !== null && r.rt_hi !== undefined ? Number(r.rt_hi) : null,
        provisional: Boolean(r.provisional ?? provSet.has(Number(r.se))),
      };
    });
  }

  /**
   * Obtiene el Rt más reciente consolidado para mostrar en el badge de la curva.
   */
  function getCurrentRtBadge(forecastData, ctx) {
    // El badge de la curva en el mapa siempre refleja el ámbito del mapa (no el override del modal)
    const picked = pickForecastSeries(forecastData, ctx, "__MAP__");
    if (!picked || !picked.data) return null;
    const d = picked.data;
    const lastConsSe = Number(d.last_consolidated_se ?? forecastData.metadata?.last_consolidated_se ?? 48);
    if (Number.isFinite(Number(d.rt_current)) && Number(d.rt_current) > 0) {
      return {
        rt: Number(d.rt_current),
        lo: Array.isArray(d.rt_ci95) ? Number(d.rt_ci95[0]) : null,
        hi: Array.isArray(d.rt_ci95) ? Number(d.rt_ci95[1]) : null,
        se: Number(d.rt_se ?? d.rt_current_se ?? lastConsSe),
        scope: picked.label,
      };
    }
    const hist = normalizeWeeklyRows(d.weekly || d.rt_weekly, forecastData.metadata?.provisional_ses);
    const cons = hist.filter((r) => !r.provisional && Number.isFinite(r.rt) && r.rt > 0);
    if (!cons.length) return null;
    const last = cons[cons.length - 1];
    return { rt: last.rt, lo: last.rt_lo, hi: last.rt_hi, se: last.se, scope: picked.label };
  }

  /**
   * Simulación What-If por ecuación de renovación discreta usando los mismos
   * pesos de intervalo serial del solver Python.
   */
  function simulateRenewal(historyCases, baseRt, weights, deltaPct, horizon) {
    const w = Array.isArray(weights) && weights.length ? weights : DEFAULT_SERIAL_WEIGHTS;
    const wSum = w.reduce((a, b) => a + b, 0) || 1;
    const wn = w.map((v) => v / wSum);
    // Alineado con el tope de estabilidad de scripts/compute_epi_forecast.py (rt_draw in [0.25, 3.2])
    const effectiveBaseRt = Math.max(0.25, Math.min(3.2, Number(baseRt) || 1.0));
    const rtSim = Math.max(0.25, Math.min(3.8, effectiveBaseRt * (1 + deltaPct / 100)));
    const buf = historyCases.slice();
    const out = [];

    for (let h = 1; h <= horizon; h++) {
      let lambda = 0;
      for (let lag = 0; lag < wn.length; lag++) {
        const idx = buf.length - 1 - lag;
        if (idx >= 0) lambda += wn[lag] * buf[idx];
      }
      const next = Math.max(0, Math.round(rtSim * lambda));
      buf.push(next);
      out.push(next);
    }
    return { effectiveBaseRt, capped: Number(baseRt) > 3.2, rtSim, simulated: out };
  }

  function renderRtSvg(rtRows) {
    const W = 400;
    const H = 164;
    const PAD = { t: 14, r: 10, b: 22, l: 34 };
    const iW = W - PAD.l - PAD.r;
    const iH = H - PAD.t - PAD.b;

    const valid = rtRows.filter((r) => Number.isFinite(Number(r.rt)) && Number(r.rt) > 0);
    if (!valid.length) {
      return `<div class="note-meta">Sin suficientes datos semanales para estimar Rt en este ámbito.</div>`;
    }
    const maxY = Math.max(2.0, ...valid.map((r) => Math.min(3.5, Number(r.rt_hi ?? r.rt) || 1.5)));
    const xOf = (i) => PAD.l + (valid.length === 1 ? iW / 2 : (i / (valid.length - 1)) * iW);
    const yOf = (v) => PAD.t + iH - (Math.max(0, Math.min(maxY, v)) / maxY) * iH;

    const polyUpper = valid.map((r, i) => `${xOf(i).toFixed(1)},${yOf(Number(r.rt_hi ?? r.rt)).toFixed(1)}`);
    const polyLower = valid.slice().reverse().map((r, j) => {
      const i = valid.length - 1 - j;
      return `${xOf(i).toFixed(1)},${yOf(Number(r.rt_lo ?? r.rt)).toFixed(1)}`;
    });
    const ribbon = `${polyUpper.join(" ")} ${polyLower.join(" ")}`;
    const linePts = valid.map((r, i) => `${xOf(i).toFixed(1)},${yOf(Number(r.rt)).toFixed(1)}`).join(" ");

    const y1 = yOf(1.0);
    const ticks = [0, 0.5, 1.0, 1.5, Math.round(maxY * 10) / 10];
    const grid = ticks.map((t) => `
      <line x1="${PAD.l}" y1="${yOf(t).toFixed(1)}" x2="${W - PAD.r}" y2="${yOf(t).toFixed(1)}" class="epi-grid"/>
      <text x="${PAD.l - 5}" y="${(yOf(t) + 3).toFixed(1)}" text-anchor="end" class="epi-tick">${t.toFixed(1)}</text>
    `).join("");

    const provMarkers = valid
      .map((r, i) => r.provisional
        ? `<circle cx="${xOf(i).toFixed(1)}" cy="${yOf(Number(r.rt)).toFixed(1)}" r="3.4" fill="#f59e0b" stroke="#0f172a" stroke-width="1"/>`
        : "")
      .join("");

    const xLabels = [0, Math.floor(valid.length / 2), valid.length - 1]
      .filter((v, idx, arr) => arr.indexOf(v) === idx)
      .map((idx) => `<text x="${xOf(idx).toFixed(1)}" y="${H - 5}" text-anchor="${idx === 0 ? "start" : idx === valid.length - 1 ? "end" : "middle"}" class="epi-xlabel">SE ${String(valid[idx].se).padStart(2, "0")}</text>`)
      .join("");

    return `
      <svg class="analysis-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Serie semanal de Rt con banda 95%">
        ${grid}
        <line x1="${PAD.l}" y1="${y1.toFixed(1)}" x2="${W - PAD.r}" y2="${y1.toFixed(1)}" stroke="#ef4444" stroke-width="1.2" stroke-dasharray="4 3" opacity="0.85"/>
        <text x="${W - PAD.r - 2}" y="${(y1 - 3).toFixed(1)}" text-anchor="end" font-size="8.5" fill="#ef4444" font-weight="700">Rt = 1.0</text>
        <polygon points="${ribbon}" fill="rgba(56, 189, 248, 0.22)"/>
        <polyline points="${linePts}" fill="none" stroke="#38bdf8" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
        ${provMarkers}
        ${xLabels}
      </svg>`;
  }

  function renderForecastSvg(recentRows, forecastRows, simValues, horizon) {
    const W = 400;
    const H = 164;
    const PAD = { t: 14, r: 10, b: 22, l: 38 };
    const iW = W - PAD.l - PAD.r;
    const iH = H - PAD.t - PAD.b;

    const fc = forecastRows.slice(0, horizon);
    const sim = simValues.slice(0, horizon);
    const totalPts = recentRows.length + fc.length;
    if (totalPts === 0) return `<div class="note-meta">Sin serie disponible.</div>`;

    const allVals = [
      ...recentRows.map((r) => Number(r.cases || 0)),
      ...fc.map((r) => Number(r.p90 ?? r.p50 ?? 0)),
      ...sim,
    ];
    const maxY = Math.max(10, ...allVals) * 1.08;
    const xOf = (idx) => PAD.l + (totalPts === 1 ? iW / 2 : (idx / (totalPts - 1)) * iW);
    const yOf = (v) => PAD.t + iH - (Math.max(0, v) / maxY) * iH;

    const obsLine = recentRows.map((r, i) => `${xOf(i).toFixed(1)},${yOf(Number(r.cases || 0)).toFixed(1)}`).join(" ");
    const anchorIdx = recentRows.length - 1;
    const anchorVal = recentRows.length ? Number(recentRows[anchorIdx].cases || 0) : 0;

    // Bandas P10–P90 desde el punto ancla consolidado
    const bandUpper = [
      `${xOf(anchorIdx).toFixed(1)},${yOf(anchorVal).toFixed(1)}`,
      ...fc.map((r, i) => `${xOf(anchorIdx + 1 + i).toFixed(1)},${yOf(Number(r.p90 ?? r.p50)).toFixed(1)}`),
    ];
    const bandLower = [
      ...fc.slice().reverse().map((r, j) => {
        const i = fc.length - 1 - j;
        return `${xOf(anchorIdx + 1 + i).toFixed(1)},${yOf(Number(r.p10 ?? r.p50)).toFixed(1)}`;
      }),
      `${xOf(anchorIdx).toFixed(1)},${yOf(anchorVal).toFixed(1)}`,
    ];

    const p50Line = [
      `${xOf(anchorIdx).toFixed(1)},${yOf(anchorVal).toFixed(1)}`,
      ...fc.map((r, i) => `${xOf(anchorIdx + 1 + i).toFixed(1)},${yOf(Number(r.p50)).toFixed(1)}`),
    ].join(" ");

    const simLine = [
      `${xOf(anchorIdx).toFixed(1)},${yOf(anchorVal).toFixed(1)}`,
      ...sim.map((v, i) => `${xOf(anchorIdx + 1 + i).toFixed(1)},${yOf(v).toFixed(1)}`),
    ].join(" ");

    const fmtTick = (v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(Math.round(v)));
    const grid = [0, 0.5, 1].map((frac) => {
      const val = maxY * frac;
      return `<line x1="${PAD.l}" y1="${yOf(val).toFixed(1)}" x2="${W - PAD.r}" y2="${yOf(val).toFixed(1)}" class="epi-grid"/>
        <text x="${PAD.l - 5}" y="${(yOf(val) + 3).toFixed(1)}" text-anchor="end" class="epi-tick">${fmtTick(val)}</text>`;
    }).join("");

    const labelsAll = [
      ...recentRows.map((r) => `SE ${String(r.se).padStart(2, "0")}`),
      ...fc.map((r) => `SE ${String(r.se).padStart(2, "0")}`),
    ];
    const xLabelIdxs = [0, anchorIdx, labelsAll.length - 1].filter((v, i, a) => v >= 0 && a.indexOf(v) === i);
    const xLabels = xLabelIdxs.map((idx) => `<text x="${xOf(idx).toFixed(1)}" y="${H - 5}" text-anchor="${idx === 0 ? "start" : idx === labelsAll.length - 1 ? "end" : "middle"}" class="epi-xlabel">${labelsAll[idx]}</text>`).join("");

    return `
      <svg class="analysis-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Pronóstico P10-P50-P90 y simulación What-If">
        ${grid}
        <line x1="${xOf(anchorIdx).toFixed(1)}" y1="${PAD.t}" x2="${xOf(anchorIdx).toFixed(1)}" y2="${PAD.t + iH}" stroke="rgba(148,163,184,0.45)" stroke-dasharray="3 3"/>
        <polygon points="${bandUpper.join(" ")} ${bandLower.join(" ")}" fill="rgba(249, 115, 22, 0.22)"/>
        <polyline points="${obsLine}" fill="none" stroke="#94a3b8" stroke-width="2" stroke-linejoin="round"/>
        <polyline points="${p50Line}" fill="none" stroke="#f97316" stroke-width="2" stroke-dasharray="4 2" stroke-linejoin="round"/>
        <polyline points="${simLine}" fill="none" stroke="#10b981" stroke-width="2.4" stroke-linejoin="round"/>
        ${xLabels}
      </svg>`;
  }

  function renderBacktestSvg(tuples, h) {
    const W = 400;
    const H = 160;
    const PAD = { t: 14, r: 10, b: 22, l: 38 };
    const iW = W - PAD.l - PAD.r;
    const iH = H - PAD.t - PAD.b;

    if (!Array.isArray(tuples) || tuples.length === 0) {
      return `<div class="note-meta">Sin puntos evaluados para +${h} sem.</div>`;
    }
    const maxY = Math.max(10, ...tuples.map((t) => Math.max(Number(t[1] || 0), Number(t[4] || 0)))) * 1.08;
    const xOf = (i) => PAD.l + (tuples.length === 1 ? iW / 2 : (i / (tuples.length - 1)) * iW);
    const yOf = (v) => PAD.t + iH - (Math.max(0, v) / maxY) * iH;

    const bandUp = tuples.map((t, i) => `${xOf(i).toFixed(1)},${yOf(Number(t[4] || 0)).toFixed(1)}`);
    const bandLo = tuples.slice().reverse().map((t, j) => {
      const i = tuples.length - 1 - j;
      return `${xOf(i).toFixed(1)},${yOf(Number(t[2] || 0)).toFixed(1)}`;
    });
    const p50Line = tuples.map((t, i) => `${xOf(i).toFixed(1)},${yOf(Number(t[3] || 0)).toFixed(1)}`).join(" ");
    const obsLine = tuples.map((t, i) => `${xOf(i).toFixed(1)},${yOf(Number(t[1] || 0)).toFixed(1)}`).join(" ");

    const fmtTick = (v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(Math.round(v)));
    const grid = [0, 0.5, 1].map((frac) => {
      const val = maxY * frac;
      return `<line x1="${PAD.l}" y1="${yOf(val).toFixed(1)}" x2="${W - PAD.r}" y2="${yOf(val).toFixed(1)}" class="epi-grid"/>
        <text x="${PAD.l - 5}" y="${(yOf(val) + 3).toFixed(1)}" text-anchor="end" class="epi-tick">${fmtTick(val)}</text>`;
    }).join("");

    const labelIdxs = [0, Math.floor(tuples.length / 2), tuples.length - 1].filter((v, i, a) => a.indexOf(v) === i);
    const xLabels = labelIdxs
      .map((idx) => `<text x="${xOf(idx).toFixed(1)}" y="${H - 5}" text-anchor="${idx === 0 ? "start" : idx === tuples.length - 1 ? "end" : "middle"}" class="epi-xlabel">SE ${String(tuples[idx][0]).padStart(2, "0")}</text>`)
      .join("");

    return `
      <svg class="analysis-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Backtesting histórico horizonte +${h} semanas">
        ${grid}
        <polygon points="${bandUp.join(" ")} ${bandLo.join(" ")}" fill="rgba(56, 189, 248, 0.22)"/>
        <polyline points="${p50Line}" fill="none" stroke="#38bdf8" stroke-width="1.8" stroke-dasharray="4 2" stroke-linejoin="round"/>
        <polyline points="${obsLine}" fill="none" stroke="#f97316" stroke-width="2.1" stroke-linejoin="round"/>
        ${xLabels}
      </svg>`;
  }

  function buildBacktestSection(ctx, activeKey) {
    const bt = ctx.backtestData;
    if (!bt || !bt.scopes) return "";

    let btKey = activeKey;
    let btScope = bt.scopes[btKey];
    let fallbackFromLabel = null;
    if (!btScope) {
      const parentKey = inferParentScope(activeKey, ctx.forecastData?.scopes?.[activeKey], ctx.forecastData?.scopes || {});
      if (parentKey && bt.scopes[parentKey]) {
        fallbackFromLabel = ctx.forecastData?.scopes?.[activeKey]?.label || activeKey;
        btKey = parentKey;
        btScope = bt.scopes[parentKey];
      } else if (bt.scopes.PERU) {
        fallbackFromLabel = ctx.forecastData?.scopes?.[activeKey]?.label || activeKey;
        btKey = "PERU";
        btScope = bt.scopes.PERU;
      }
    }
    if (!btScope || !btScope.metrics_by_h) return "";

    const hKeys = [1, 2, 3, 4].filter((h) => btScope.metrics_by_h[String(h)]);
    if (!hKeys.includes(btHorizon)) btHorizon = hKeys[0] || 1;

    const rwisCls = (v) => (v < 1.0 ? "is-good" : v <= 1.15 ? "is-mid" : "is-bad");
    const beatsList = hKeys.filter((h) => Number(btScope.metrics_by_h[String(h)].rwis) < 1.0);
    const curM = btScope.metrics_by_h[String(btHorizon)];
    const cov80 = Number(curM?.coverage_80_pct ?? 0);
    const calTxt = cov80 < 65
      ? "intervalos estrechos (subestiman incertidumbre)"
      : cov80 > 92
        ? "intervalos anchos/conservadores"
        : "calibración razonable frente a la meta nominal de 80%";
    const winTxt = beatsList.length > 0
      ? `Supera a la persistencia (rWIS < 1.00) en ${beatsList.map((h) => `+${h}s`).join(", ")}.`
      : "No supera a la persistencia en este ámbito (típico en mesetas o cambios bruscos de régimen).";

    const originRange = Array.isArray(bt.metadata?.origin_se_range)
      ? `SE ${bt.metadata.origin_se_range[0]}–${bt.metadata.origin_se_range[1]}`
      : "SE 15–47";

    const fallbackBanner = fallbackFromLabel
      ? `<div class="bt-fallback-row">
          <span><strong>${escapeHtml(fallbackFromLabel)}</strong> (&lt;100 casos) no tiene backtesting individual; mostrando <strong>${escapeHtml(btScope.label || btKey)}</strong>.</span>
          <button type="button" class="drill-sort-btn" data-bt-jump="${escapeHtml(btKey)}">Ir a ${escapeHtml(btScope.label || btKey)}</button>
        </div>`
      : "";

    return `
      <div class="modal-panel bt-section">
        <div class="bt-head">
          <h3>Validación histórica (Backtesting rodante 2026 · ${originRange} → máx. SE 48)</h3>
          <div class="bt-horizon-group" role="group" aria-label="Horizonte de backtesting">
            ${hKeys.map((h) => `<button type="button" class="bt-h-btn ${btHorizon === h ? "active" : ""}" data-bt-h="${h}">+${h}s</button>`).join("")}
          </div>
        </div>
        ${fallbackBanner}
        <div class="bt-grid">
          <div class="drill-table-wrap" style="max-height:none">
            <table class="bt-table">
              <thead>
                <tr>
                  <th>Horiz.</th>
                  <th>Cob. 80%</th>
                  <th>sMAPE</th>
                  <th>WIS</th>
                  <th>rWIS</th>
                </tr>
              </thead>
              <tbody>
                ${hKeys.map((h) => {
                  const m = btScope.metrics_by_h[String(h)];
                  const rwisVal = Number(m.rwis || 0);
                  return `
                    <tr data-bt-h-row="${h}" class="${btHorizon === h ? "is-active-row" : ""}">
                      <td><strong>+${h} sem</strong> <span class="drill-sub">(n=${m.n_eval})</span></td>
                      <td>${Number(m.coverage_80_pct || 0).toFixed(1)}%</td>
                      <td>${Number(m.smape_pct || 0).toFixed(1)}%</td>
                      <td>${Number(m.wis || 0).toFixed(1)}</td>
                      <td><span class="bt-rwis-pill ${rwisCls(rwisVal)}">${rwisVal.toFixed(2)}</span></td>
                    </tr>`;
                }).join("")}
              </tbody>
            </table>
          </div>
          <div class="chart-box" style="padding:8px 10px">
            <div class="chart-box-head">
              <span class="chart-box-title">${escapeHtml(btScope.label || btKey)} · pred. +${btHorizon}s atrás</span>
              <span class="chart-box-sub">Sin data leakage</span>
            </div>
            ${renderBacktestSvg(btScope.points_by_h?.[String(btHorizon)] || [], btHorizon)}
            <div class="chart-legend-inline">
              <span><i style="background:#f97316"></i>Real obs.</span>
              <span><i style="background:#38bdf8"></i>P50 (banda P10–P90)</span>
            </div>
          </div>
        </div>
        <p class="bt-note"><strong>Lectura (+${btHorizon}s):</strong> ${winTxt} Cobertura P10–P90 = <strong>${cov80.toFixed(1)}%</strong> (${calTxt}). <em>rWIS &lt; 1.00 = menor error que persistencia (Bracher et al., 2021).</em></p>
      </div>`;
  }

  function renderForecastTab(bodyEl, ctx) {
    const picked = pickForecastSeries(ctx.forecastData, ctx);
    if (!picked) {
      bodyEl.innerHTML = `<div class="modal-panel"><p class="note-meta">Pronóstico aún no disponible (<code>web/data/epi_forecast_2026.json</code>).</p></div>`;
      return;
    }

    const d = picked.data;
    const lastConsSe = Number(d.last_consolidated_se ?? ctx.forecastData.metadata?.last_consolidated_se ?? 48);
    const provSes = ctx.forecastData.metadata?.provisional_ses || [49];
    const rtRows = normalizeWeeklyRows(d.weekly || d.rt_weekly, provSes);
    const histCasesRows = rtRows.filter((r) => Number(r.se) <= lastConsSe);
    const recentRows = histCasesRows.slice(-10);
    const forecastAll = Array.isArray(d.forecast) ? d.forecast : [];
    const nowcastRow = forecastAll.find((r) => r.is_nowcast) || null;
    const futureRows = forecastAll.filter((r) => !r.is_nowcast);
    const forecastRows = futureRows.length ? futureRows : forecastAll;
    const baseRt = Number(d.rt_current ?? rtRows.filter((r) => !r.provisional && r.rt > 0).slice(-1)[0]?.rt ?? 1.0);
    const weights = ctx.forecastData.metadata?.serial_interval_weights || d.serial_interval_weights || DEFAULT_SERIAL_WEIGHTS;
    const anchorCases = Array.isArray(d.recent_cases) && d.recent_cases.length
      ? d.recent_cases.map(Number)
      : histCasesRows.map((r) => Number(r.cases || 0));

    const offset = nowcastRow ? 1 : 0;
    const simFull = simulateRenewal(anchorCases, baseRt, weights, simDeltaPct, simHorizon + offset);
    const sim = {
      effectiveBaseRt: simFull.effectiveBaseRt,
      capped: simFull.capped,
      rtSim: simFull.rtSim,
      simulated: simFull.simulated.slice(offset, offset + simHorizon),
    };
    const nowcastNote = nowcastRow
      ? ` · Nowcast SE ${String(nowcastRow.se).padStart(2, "0")}: <strong>${nf.format(nowcastRow.p50)}</strong> (vs ${nf.format(nowcastRow.observed_provisional ?? 0)} provisionales)`
      : "";
    const lastProjSe = forecastRows[simHorizon - 1]?.se ?? (lastConsSe + offset + simHorizon);

    const baseCum = forecastRows.slice(0, simHorizon).reduce((a, r) => a + Number(r.p50 || 0), 0);
    const simCum = sim.simulated.reduce((a, v) => a + v, 0);
    const diffPct = baseCum > 0 ? ((simCum - baseCum) / baseCum) * 100 : 0;

    const presets = [
      { label: "Sin cambios (0%)", delta: 0 },
      { label: "Control vectorial (−20%)", delta: -20 },
      { label: "Intervención intensa (−35%)", delta: -35 },
      { label: "Aceleración FEN (+20%)", delta: 20 },
    ];

    const prevBodyScroll = bodyEl.scrollTop;
    const prevTableScroll = bodyEl.querySelector(".drill-table-wrap")?.scrollTop || 0;

    function buildKpisHtml(simObj, bCum, sCum, dPct, lProjSe) {
      return `
          <div class="sim-kpi">
            <span class="sim-kpi-label">Rt base → simulado</span>
            <span class="sim-kpi-val">${simObj.effectiveBaseRt.toFixed(2)} → ${simObj.rtSim.toFixed(2)}</span>
            <span class="sim-kpi-sub">${simObj.capped ? `Acotado desde ${baseRt.toFixed(2)} (máx 3.2)` : (d.doubling_time_wk ? `Dup. base: ${Number(d.doubling_time_wk).toFixed(1)} sem` : "Tasa semanal")}</span>
          </div>
          <div class="sim-kpi">
            <span class="sim-kpi-label">Base acum. (P50)</span>
            <span class="sim-kpi-val">${nf.format(bCum)}</span>
            <span class="sim-kpi-sub">Próximas ${simHorizon} sem</span>
          </div>
          <div class="sim-kpi">
            <span class="sim-kpi-label">Simulado acum.</span>
            <span class="sim-kpi-val" style="color:#10b981">${nf.format(sCum)}</span>
            <span class="sim-kpi-sub">${dPct >= 0 ? "+" : ""}${dPct.toFixed(1)}% vs base P50</span>
          </div>
          <div class="sim-kpi">
            <span class="sim-kpi-label">Últ. sem proyectada</span>
            <span class="sim-kpi-val">${nf.format(simObj.simulated[simObj.simulated.length - 1] || 0)}</span>
            <span class="sim-kpi-sub">SE ${String(lProjSe).padStart(2, "0")}</span>
          </div>`;
    }

    function buildDrillRowsHtml(rows) {
      const vp = window.DengueVaccinePanel;
      return rows.map((r) => {
        const vacTxt = vp && ctx.vaccinesData ? vp.getShortCoverageBadge(ctx.vaccinesData, r.key) : "—";
        const vacCls = vacTxt === "Sin vac." ? "drill-unvac" : "";
        return `
                <tr data-drill-key="${escapeHtml(r.key)}" class="${r.isFeatured ? "is-featured" : ""} ${r.isActive ? "is-active-row" : ""}">
                  <td><span class="drill-name">${escapeHtml(r.label)}</span>${r.levelLabel ? `<span class="drill-sub">${r.levelLabel}</span>` : ""}</td>
                  <td>${nf.format(r.se48)}</td>
                  <td><span class="rt-badge ${rtBadgeCls(r.rt)}">${r.rt > 0 ? r.rt.toFixed(2) : "—"}</span></td>
                  <td>${r.growth4w !== null ? `${r.growth4w >= 0 ? "+" : ""}${r.growth4w.toFixed(0)}%` : "—"}</td>
                  <td>${nf.format(r.baseSum)}</td>
                  <td class="drill-sim">${nf.format(r.simSum)}</td>
                  <td class="${vacCls}">${escapeHtml(vacTxt)}</td>
                  <td class="${r.pctGeo !== null && r.pctGeo < 50 ? "drill-low-geo" : ""}">${r.pctGeo !== null ? `${r.pctGeo.toFixed(1)}%` : "—"}</td>
                </tr>
              `;
      }).join("");
    }

    const drill = getChildRowsForScope(ctx.forecastData, picked.key);
    const rtBadgeCls = (v) => (v < 1.0 ? "is-low" : v <= 1.2 ? "is-mid" : "is-high");
    const drillHtml = drill.rows.length > 0 ? `
      <div class="modal-panel">
        <div class="drill-head">
          <h3>${escapeHtml(drill.title)}</h3>
          <div class="drill-sort-group">
            <span>Ordenar:</span>
            <button type="button" class="drill-sort-btn ${drillSort === "se48" ? "active" : ""}" data-sort="se48">SE ${String(lastConsSe).padStart(2, "0")}</button>
            <button type="button" class="drill-sort-btn ${drillSort === "rt" ? "active" : ""}" data-sort="rt">Rt</button>
          </div>
        </div>
        <div class="drill-table-wrap">
          <table class="drill-table">
            <thead>
              <tr>
                <th>Ámbito</th>
                <th>SE ${String(lastConsSe).padStart(2, "0")}</th>
                <th>Rt (SE ${String(lastConsSe).padStart(2, "0")})</th>
                <th>Crec. 4s</th>
                <th id="drill-th-base">Base +${simHorizon}s</th>
                <th id="drill-th-sim">Sim. +${simHorizon}s</th>
                <th>Vac. D1</th>
                <th>% Geo</th>
              </tr>
            </thead>
            <tbody id="drill-tbody">
              ${buildDrillRowsHtml(drill.rows)}
            </tbody>
          </table>
        </div>
      </div>` : "";

    bodyEl.innerHTML = `
      <div class="sim-charts-grid">
        <div class="chart-box">
          <div class="chart-box-head">
            <span class="chart-box-title">Rt semanal — ${escapeHtml(picked.label)}</span>
            <span class="chart-box-sub">Cori / EpiEstim (SE cons. ${String(lastConsSe).padStart(2, "0")})</span>
          </div>
          ${renderRtSvg(rtRows)}
          <div class="chart-legend-inline">
            <span><i style="background:#38bdf8"></i>Rt (banda 95% CrI)</span>
            <span><i style="background:#ef4444"></i>Umbral 1.0</span>
            <span><i style="background:#f59e0b;border-radius:50%;width:6px;height:6px"></i>SE ${String(lastConsSe + 1).padStart(2, "0")} provisional</span>
          </div>
        </div>

        <div class="chart-box">
          <div class="chart-box-head">
            <span class="chart-box-title" id="sim-forecast-title">Pronóstico corto (+${simHorizon} sem) y What-If</span>
            <span class="chart-box-sub">Desde SE ${String(lastConsSe).padStart(2, "0")} consolidada</span>
          </div>
          <div id="sim-forecast-svg-wrap">${renderForecastSvg(recentRows, forecastRows, sim.simulated, simHorizon)}</div>
          <div class="chart-legend-inline">
            <span><i style="background:#94a3b8"></i>Observado</span>
            <span><i style="background:#f97316"></i>Base P50 (P10–P90)</span>
            <span><i style="background:#10b981"></i>Simulado What-If</span>
          </div>
        </div>
      </div>

      <div class="sim-controls-box">
        <div class="sim-scenarios" role="group" aria-label="Escenarios rápidos">
          ${presets.map((p) => `<button type="button" class="scenario-btn ${simDeltaPct === p.delta ? "active" : ""}" data-delta="${p.delta}">${p.label}</button>`).join("")}
        </div>
        <div class="sim-sliders-row">
          <div class="slider-group">
            <div class="slider-row">
              <label for="sim-delta-slider">Efecto intervención / clima sobre Rt</label>
              <output id="sim-delta-out">${simDeltaPct > 0 ? "+" : ""}${simDeltaPct}%</output>
            </div>
            <input id="sim-delta-slider" type="range" min="-40" max="30" step="5" value="${simDeltaPct}" />
          </div>
          <div class="slider-group">
            <div class="slider-row">
              <label for="sim-horizon-slider">Horizonte de proyección</label>
              <output id="sim-horizon-out">${simHorizon} sem</output>
            </div>
            <input id="sim-horizon-slider" type="range" min="1" max="4" step="1" value="${simHorizon}" />
          </div>
        </div>
        <div id="sim-kpis-wrap" class="sim-kpis">
          ${buildKpisHtml(sim, baseCum, simCum, diffPct, lastProjSe)}
        </div>
      </div>

      ${drillHtml}

      <div id="bt-section-wrap">${buildBacktestSection(ctx, picked.key)}</div>

      <div class="modal-disclaimer">
        <strong>Horizonte y límites del pronóstico:</strong> El simulador usa las semanas consolidadas hasta <strong>SE ${String(lastConsSe).padStart(2, "0")}</strong> (excluyendo SE ${String(lastConsSe + 1).padStart(2, "0")} para evitar sesgo a la baja por rezago de notificación)${nowcastNote}. Es útil como referencia exploratoria de <strong>1–4 semanas</strong>; no se publican predicciones deterministas a &gt;4–6 semanas porque dependen de inmunidad por serotipo (DENV-1/2/3/4), densidad vectorial (ovitrampas) y movilidad humana no observadas.
      </div>

      <div class="modal-panel">
        <h3>Referencias de estimación Rt y pronóstico (DOI)</h3>
        <ul class="refs-list">
          ${FORECAST_REFS.map((ref) => `<li><a href="${escapeHtml(ref.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(ref.label)}</a></li>`).join("")}
        </ul>
      </div>
    `;

    function bindDrillRowClicks() {
      bodyEl.querySelectorAll("tr[data-drill-key]").forEach((tr) => {
        tr.addEventListener("click", () => {
          modalScopeKey = tr.dataset.drillKey;
          bodyEl.scrollTop = 0;
          render(lastModalEl, lastBodyEl, activeTab, lastCtx);
        });
      });
    }

    function updateSimulationInPlace() {
      const sf = simulateRenewal(anchorCases, baseRt, weights, simDeltaPct, simHorizon + offset);
      const sm = {
        effectiveBaseRt: sf.effectiveBaseRt,
        capped: sf.capped,
        rtSim: sf.rtSim,
        simulated: sf.simulated.slice(offset, offset + simHorizon),
      };
      const bCum = forecastRows.slice(0, simHorizon).reduce((a, r) => a + Number(r.p50 || 0), 0);
      const sCum = sm.simulated.reduce((a, v) => a + v, 0);
      const dPct = bCum > 0 ? ((sCum - bCum) / bCum) * 100 : 0;
      const lProjSe = forecastRows[simHorizon - 1]?.se ?? (lastConsSe + offset + simHorizon);

      const deltaOut = bodyEl.querySelector("#sim-delta-out");
      if (deltaOut) deltaOut.textContent = `${simDeltaPct > 0 ? "+" : ""}${simDeltaPct}%`;
      const horOut = bodyEl.querySelector("#sim-horizon-out");
      if (horOut) horOut.textContent = `${simHorizon} sem`;
      const deltaSlider = bodyEl.querySelector("#sim-delta-slider");
      if (deltaSlider && Number(deltaSlider.value) !== simDeltaPct) deltaSlider.value = String(simDeltaPct);
      const fcTitle = bodyEl.querySelector("#sim-forecast-title");
      if (fcTitle) fcTitle.textContent = `Pronóstico corto (+${simHorizon} sem) y What-If`;
      const svgWrap = bodyEl.querySelector("#sim-forecast-svg-wrap");
      if (svgWrap) svgWrap.innerHTML = renderForecastSvg(recentRows, forecastRows, sm.simulated, simHorizon);
      const kpiWrap = bodyEl.querySelector("#sim-kpis-wrap");
      if (kpiWrap) kpiWrap.innerHTML = buildKpisHtml(sm, bCum, sCum, dPct, lProjSe);

      bodyEl.querySelectorAll(".scenario-btn").forEach((btn) => {
        btn.classList.toggle("active", Number(btn.dataset.delta) === simDeltaPct);
      });

      const thBase = bodyEl.querySelector("#drill-th-base");
      if (thBase) thBase.textContent = `Base +${simHorizon}s`;
      const thSim = bodyEl.querySelector("#drill-th-sim");
      if (thSim) thSim.textContent = `Sim. +${simHorizon}s`;
      const tbody = bodyEl.querySelector("#drill-tbody");
      if (tbody) {
        const nextDrill = getChildRowsForScope(ctx.forecastData, picked.key);
        tbody.innerHTML = buildDrillRowsHtml(nextDrill.rows);
        bindDrillRowClicks();

    function bindBacktestEvents() {
      const wrap = bodyEl.querySelector("#bt-section-wrap");
      if (!wrap) return;
      const rerenderBt = () => {
        wrap.innerHTML = buildBacktestSection(ctx, picked.key);
        bindBacktestEvents();
      };
      wrap.querySelectorAll("[data-bt-h]").forEach((btn) => {
        btn.addEventListener("click", () => {
          btHorizon = Number(btn.dataset.btH);
          rerenderBt();
        });
      });
      wrap.querySelectorAll("tr[data-bt-h-row]").forEach((tr) => {
        tr.addEventListener("click", () => {
          btHorizon = Number(tr.dataset.btHRow);
          rerenderBt();
        });
      });
      wrap.querySelectorAll("[data-bt-jump]").forEach((btn) => {
        btn.addEventListener("click", () => {
          modalScopeKey = btn.dataset.btJump;
          bodyEl.scrollTop = 0;
          render(lastModalEl, lastBodyEl, activeTab, lastCtx);
        });
      });
    }
    bindBacktestEvents();
      }
    }

    bodyEl.querySelector("#sim-delta-slider").addEventListener("input", (e) => {
      simDeltaPct = Number(e.target.value);
      updateSimulationInPlace();
    });
    bodyEl.querySelector("#sim-horizon-slider").addEventListener("input", (e) => {
      simHorizon = Number(e.target.value);
      updateSimulationInPlace();
    });
    bodyEl.querySelectorAll(".scenario-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        simDeltaPct = Number(btn.dataset.delta);
        updateSimulationInPlace();
      });
    });
    bodyEl.querySelectorAll(".drill-sort-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        drillSort = btn.dataset.sort;
        bodyEl.querySelectorAll(".drill-sort-btn").forEach((b) => {
          b.classList.toggle("active", b.dataset.sort === drillSort);
        });
        const tbody = bodyEl.querySelector("#drill-tbody");
        if (tbody) {
          const nextDrill = getChildRowsForScope(ctx.forecastData, picked.key);
          tbody.innerHTML = buildDrillRowsHtml(nextDrill.rows);
          bindDrillRowClicks();

    function bindBacktestEvents() {
      const wrap = bodyEl.querySelector("#bt-section-wrap");
      if (!wrap) return;
      const rerenderBt = () => {
        wrap.innerHTML = buildBacktestSection(ctx, picked.key);
        bindBacktestEvents();
      };
      wrap.querySelectorAll("[data-bt-h]").forEach((btn) => {
        btn.addEventListener("click", () => {
          btHorizon = Number(btn.dataset.btH);
          rerenderBt();
        });
      });
      wrap.querySelectorAll("tr[data-bt-h-row]").forEach((tr) => {
        tr.addEventListener("click", () => {
          btHorizon = Number(tr.dataset.btHRow);
          rerenderBt();
        });
      });
      wrap.querySelectorAll("[data-bt-jump]").forEach((btn) => {
        btn.addEventListener("click", () => {
          modalScopeKey = btn.dataset.btJump;
          bodyEl.scrollTop = 0;
          render(lastModalEl, lastBodyEl, activeTab, lastCtx);
        });
      });
    }
    bindBacktestEvents();
        }
      });
    });
    bindDrillRowClicks();

    function bindBacktestEvents() {
      const wrap = bodyEl.querySelector("#bt-section-wrap");
      if (!wrap) return;
      const rerenderBt = () => {
        wrap.innerHTML = buildBacktestSection(ctx, picked.key);
        bindBacktestEvents();
      };
      wrap.querySelectorAll("[data-bt-h]").forEach((btn) => {
        btn.addEventListener("click", () => {
          btHorizon = Number(btn.dataset.btH);
          rerenderBt();
        });
      });
      wrap.querySelectorAll("tr[data-bt-h-row]").forEach((tr) => {
        tr.addEventListener("click", () => {
          btHorizon = Number(tr.dataset.btHRow);
          rerenderBt();
        });
      });
      wrap.querySelectorAll("[data-bt-jump]").forEach((btn) => {
        btn.addEventListener("click", () => {
          modalScopeKey = btn.dataset.btJump;
          bodyEl.scrollTop = 0;
          render(lastModalEl, lastBodyEl, activeTab, lastCtx);
        });
      });
    }
    bindBacktestEvents();

    if (prevBodyScroll > 0) bodyEl.scrollTop = prevBodyScroll;
    const newTableWrap = bodyEl.querySelector(".drill-table-wrap");
    if (newTableWrap && prevTableScroll > 0) newTableWrap.scrollTop = prevTableScroll;
  }

  function renderPyramidTab(bodyEl, ctx) {
    const picked = pickForecastSeries(ctx.forecastData, ctx);
    const geoStats = ctx.geoStats || { geo: 0, ref: 0, oth: 0, total: 1 };
    const mappedPctOfNotif = 0.976; // 166,768 / 170,922 nacional 2026
    const useOverride = Boolean(picked && modalScopeKey && picked.data);
    const pctGeo = useOverride && Number.isFinite(Number(picked.data.pct_geo))
      ? Number(picked.data.pct_geo) / 100
      : (geoStats.total > 0 ? geoStats.geo / geoStats.total : 0.653);
    const activeTotal = useOverride ? Number(picked.data.total_cases_2026 || 0) : geoStats.total;
    const activeGeoCount = useOverride ? Math.round(activeTotal * pctGeo) : geoStats.geo;
    const activeLabel = useOverride ? picked.label : ctx.scopeLabel;

    // Cascada sobre 100 infecciones reales
    const inf = 100;
    const symp = pyrSymptomaticPct;
    const care = symp * 0.66; // Shepard 2016
    const notif = symp / pyrExpansionFactor;
    const mapped = notif * mappedPctOfNotif;
    const geoDot = mapped * pctGeo;

    const realPerPoint = geoDot > 0 ? inf / geoDot : 0;
    const estRealScope = geoDot > 0 ? Math.round(activeGeoCount * realPerPoint) : 0;

    const rows = [
      { label: "Infecciones reales (total)", val: inf, color: "#64748b" },
      { label: `Sintomáticos (${pyrSymptomaticPct}%)`, val: symp, color: "#38bdf8" },
      { label: "Buscan atención formal (~66%)", val: care, color: "#06b6d4" },
      { label: `Notificados (EF = ${pyrExpansionFactor.toFixed(1)}×)`, val: notif, color: "#eab308" },
      { label: "Mapeados en visor (~97.6%)", val: mapped, color: "#f97316" },
      { label: `Punto domicilio (${(pctGeo * 100).toFixed(1)}% geo)`, val: geoDot, color: "#ef4444" },
    ];

    bodyEl.innerHTML = `
      <div class="sim-controls-box">
        <div class="sim-sliders-row">
          <div class="slider-group">
            <div class="slider-row">
              <label for="pyr-symp-slider">% de infecciones con síntomas</label>
              <output>${pyrSymptomaticPct}% (${100 - pyrSymptomaticPct}% inaparentes)</output>
            </div>
            <input id="pyr-symp-slider" type="range" min="10" max="25" step="1" value="${pyrSymptomaticPct}" />
          </div>
          <div class="slider-group">
            <div class="slider-row">
              <label for="pyr-ef-slider">Factor de expansión pasivo (EF)</label>
              <output>${pyrExpansionFactor.toFixed(1)}×</output>
            </div>
            <input id="pyr-ef-slider" type="range" min="3" max="10" step="0.5" value="${pyrExpansionFactor}" />
          </div>
        </div>
        <div class="sim-kpis">
          <div class="sim-kpi">
            <span class="sim-kpi-label">Ámbito activo</span>
            <span class="sim-kpi-val" style="font-size:13.5px">${escapeHtml(activeLabel)}</span>
            <span class="sim-kpi-sub">${(pctGeo * 100).toFixed(1)}% geo domiciliaria</span>
          </div>
          <div class="sim-kpi">
            <span class="sim-kpi-label">Multiplicador mapa</span>
            <span class="sim-kpi-val" style="color:#f97316">1 : ${realPerPoint > 0 ? Math.round(realPerPoint) : "—"}</span>
            <span class="sim-kpi-sub">infecciones reales / punto</span>
          </div>
          <div class="sim-kpi">
            <span class="sim-kpi-label">Puntos geo activos</span>
            <span class="sim-kpi-val">${nf.format(activeGeoCount)}</span>
            <span class="sim-kpi-sub">de ${nf.format(activeTotal)} casos</span>
          </div>
          <div class="sim-kpi">
            <span class="sim-kpi-label">Infecciones reales est.</span>
            <span class="sim-kpi-val" style="color:#38bdf8">~${nf.format(estRealScope)}</span>
            <span class="sim-kpi-sub">rango orientativo</span>
          </div>
        </div>
      </div>

      <div class="modal-panel">
        <h3>Cascada de vigilancia (de cada 100 infecciones reales)</h3>
        <div class="pyramid-stack">
          ${rows.map((r) => `
            <div class="pyr-row">
              <span class="pyr-label">${escapeHtml(r.label)}</span>
              <div class="pyr-track"><div class="pyr-fill" style="width:${Math.max(1.5, r.val).toFixed(1)}%;background:${r.color}"></div></div>
              <span class="pyr-val">${r.val.toFixed(1)}</span>
            </div>
          `).join("")}
        </div>
      </div>

      <div class="modal-panel">
        <h3>Literatura científica verificada (DOI)</h3>
        <ul class="refs-list">
          ${modalRefs.epiRefs.map((ref) => `<li><a href="${escapeHtml(ref.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(ref.label)}</a></li>`).join("")}
        </ul>
      </div>
    `;

    bodyEl.querySelector("#pyr-symp-slider").addEventListener("input", (e) => {
      pyrSymptomaticPct = Number(e.target.value);
      renderPyramidTab(bodyEl, ctx);
    });
    bodyEl.querySelector("#pyr-ef-slider").addEventListener("input", (e) => {
      pyrExpansionFactor = Number(e.target.value);
      renderPyramidTab(bodyEl, ctx);
    });
  }

  function renderEntomologyTab(bodyEl) {
    bodyEl.innerHTML = `
      <div class="modal-panel">
        <h3>Desfase biológico-operativo (por qué fumigar por casos llega tarde)</h3>
        <div class="ento-timeline">
          <div class="ento-bar-row">
            <strong>EIP mosquito (25 °C)</strong>
            <div class="ento-seg-track">
              <div class="ento-seg" style="width:39%;background:#0284c7">~15 días hasta infectante</div>
            </div>
            <span>~2.1 sem</span>
          </div>
          <div class="ento-bar-row">
            <strong>EIP mosquito (30 °C)</strong>
            <div class="ento-seg-track">
              <div class="ento-seg" style="width:17%;background:#ef4444">~6.5 d</div>
            </div>
            <span>~0.9 sem</span>
          </div>
          <div class="ento-bar-row">
            <strong>Caso → Brigada ULV</strong>
            <div class="ento-seg-track">
              <div class="ento-seg" style="width:20%;background:#6366f1">IIP 4–10d</div>
              <div class="ento-seg" style="width:12%;background:#0ea5e9">Cons.</div>
              <div class="ento-seg" style="width:16%;background:#f59e0b">NotiWeb</div>
              <div class="ento-seg" style="width:18%;background:#f97316">Geo/SE</div>
              <div class="ento-seg" style="width:24%;background:#dc2626">Brigada ULV</div>
            </div>
            <span>2–5.5 sem</span>
          </div>
        </div>
        <p class="note-meta" style="margin:4px 0 0">Al llegar la nebulización espacial (ULV) tras un caso notificado, el mosquito infectante suele haber muerto y una nueva generación de adultos ya emergió de criaderos domésticos.</p>
      </div>

      <div class="ento-cards-grid">
        <div class="ento-card">
          <h4>EIP térmico (25 °C vs 30 °C)</h4>
          <p>El calor acorta la replicación viral en <em>Ae. aegypti</em> de <strong>~15 d (25 °C)</strong> a <strong>~6.5 d (30 °C)</strong>; la transmisión se maximiza entre <strong>26–29 °C</strong> (rango 18–34 °C).</p>
        </div>
        <div class="ento-card">
          <h4>Vuelo corto vs. movilidad humana</h4>
          <p><em>Ae. aegypti</em> suele permanecer a <strong>50–100 m</strong> (máx. raro ~500 m). Un vector de <strong>350–1,200 m/sem</strong> refleja movilidad humana casa-a-casa (Iquitos, Perú), no enjambres migrando.</p>
        </div>
        <div class="ento-card">
          <h4>Dos motores en costa (BWh vs FEN)</h4>
          <p><strong>Piura</strong> = brote pluvial FEN (<code>P14d 292.5 mm</code>, criaderos externos). <strong>Chimbote, El Porvenir, Chao y Lima</strong> = brote <strong>térmico-hídrico seco</strong> (calor + agua almacenada en viviendas).</p>
        </div>
        <div class="ento-card">
          <h4>Límites de ULV y resistencia <em>kdr</em></h4>
          <p>La ULV solo mata adultos en vuelo (0 % huevos/larvas/pupas). En Perú se documentó resistencia a piretroides (<code>kdr</code>: <code>V1016I</code>/<code>F1534C</code>). Priorizar <strong>control larvario/focal</strong>.</p>
        </div>
        <div class="ento-card" style="grid-column: 1 / -1">
          <h4>Foto censal vs. video de ovitrampas (IPO / IDH — NTS N.° 198-MINSA)</h4>
          <p>Los índices larvarios clásicos (IA/IB) predicen mal los brotes (transmisión bajo <code>IB=5</code>). Una red centinela semanal de <strong>ovitrampas georreferenciadas (IPO e IDH)</strong> anticipa brotes <strong>2–4 semanas</strong> antes que los casos (MVP Lima Sur malla <code>400×400 m</code>: SJM ~120–150, Chorrillos ~150–180, Surco ~150–190 trampas).</p>
        </div>
      </div>

      <div class="modal-panel">
        <h3>Normativa y literatura entomológica verificada</h3>
        <ul class="refs-list">
          ${modalRefs.entoRefs.map((ref) => `<li><a href="${escapeHtml(ref.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(ref.label)}</a></li>`).join("")}
        </ul>
      </div>
    `;
  }

  function renderMethodologyTab(bodyEl, ctx) {
    const sm = ctx.solverMetrics;
    const tm = sm?.timing || {};
    const out = sm?.outputs || {};
    const base = tm.baseline_naive || {};
    const ps = ctx.perfStats || {};

    const solverRows = sm
      ? `
        <tr><td>Algoritmo</td><td>${escapeHtml(sm.algorithm || "ST-DBSCAN (spatial-grid)")}</td></tr>
        <tr><td>Solo domicilios georref.</td><td>${sm.only_georreferenciado ? "Sí (0 ref/EESS)" : "No"}</td></tr>
        <tr><td>Tiempo total solver (49 SE)</td><td>${Number(tm.total_solve_s ?? 0).toFixed(2)} s</td></tr>
        <tr><td>Promedio / P95 semanal</td><td>${Number(tm.avg_week_ms ?? 0).toFixed(1)} / ${Number(tm.p95_week_ms ?? 0).toFixed(1)} ms</td></tr>
        <tr><td>Tracking SE t-1 → t</td><td>${Number(tm.tracking_s ?? 0).toFixed(2)} s</td></tr>
        ${base.extrapolated_full_49w_s ? `<tr><td>Baseline naive (extrap.)</td><td>${Number(base.extrapolated_full_49w_s).toFixed(2)} s (${Number(base.speedup_x || 0).toFixed(1)}× pipeline${base.kernel_speedup_x ? ` · ${Number(base.kernel_speedup_x).toFixed(1)}× kernel` : ""})</td></tr>` : ""}
        <tr><td>Foco-semanas / Tracks</td><td>${nf.format(out.clusters_total || 0)} / ${nf.format(out.tracks_total || 0)}</td></tr>
        <tr><td>Divisiones anti-percolación</td><td>${nf.format(out.anti_percolation_splits || 0)}</td></tr>
        <tr><td>Transiciones de régimen</td><td>${nf.format(out.regime_transitions_count || 0)}</td></tr>
      `
      : `<tr><td colspan="2">Métricas del solver aún no disponibles (<code>web/data/solver_metrics.json</code>).</td></tr>`;

    const climateNote = sm?.climate
      ? `Clima: ${escapeHtml(sm.climate.source || sm.climate.mode || "Perfil regional base")} (${sm.climate.departments_covered || 0} deptos).`
      : "";

    const cv = sm?.chiclayo_verification;
    const chiclayoNote = cv
      ? `Verificación Chiclayo: ${nf.format(cv.geo_cases_used || 0)}/${nf.format(cv.total_cases_2026 || 0)} geo (${Number(cv.pct_geo || 0).toFixed(1)}%), ${nf.format(cv.ref_cases_excluded || 0)} ref + ${nf.format(cv.otros_cases_excluded || 0)} otros excluidos → ${nf.format(cv.cluster_weeks_generated || 0)} focos-sem (máx. ${nf.format(cv.max_cluster_cases_wk || 0)} casos/sem).`
      : "";

    bodyEl.innerHTML = `
      <div class="modal-grid">
        <div class="modal-panel">
          <h3>Solver ST-DBSCAN (Python)</h3>
          <table class="kv-table">${solverRows}</table>
        </div>
        <div class="modal-panel">
          <h3>Rendimiento en navegador</h3>
          <table class="kv-table">
            <tr><td>Descarga paralela (fetch)</td><td>${ps.fetchMs || 0} ms</td></tr>
            <tr><td>Parseo e indexación</td><td>${ps.parseMs || 0} ms</td></tr>
            <tr><td>Carga total lista</td><td>${ps.readyMs || 0} ms</td></tr>
            <tr><td>Último filtro / frame</td><td>${ps.lastFrameMs || 0} ms</td></tr>
            <tr><td>Último paso Play</td><td>${ps.lastPlayFrameMs || ps.lastFrameMs || 0} ms</td></tr>
            <tr><td>Puntos activos en mapa</td><td>${nf.format(ctx.activePointsCount || 0)}</td></tr>
            <tr><td>Focos activos (SE ${String(ctx.activeSe).padStart(2, "0")})</td><td>${nf.format(ctx.activeClustersCount || 0)}</td></tr>
            ${ctx.hitStats ? `<tr><td>Visitas (total / hoy)</td><td>${nf.format(ctx.hitStats.total_views)} / ${nf.format(ctx.hitStats.today_views)}</td></tr>` : ""}
          </table>
        </div>
      </div>

      <div class="modal-disclaimer">
        <strong>Limitación epidemiológica y uso responsable:</strong> ${escapeHtml(ctx.epiCaveatText)}
        Los focos ST-DBSCAN se calculan exclusivamente sobre domicilios georreferenciados (<code>tipo = georreferenciado</code>), excluyendo hospitales/EESS referenciales.
      </div>

      <div class="modal-panel">
        <h3>Regímenes adaptativos (histéresis 2 semanas)</h3>
        <table class="regime-table">
          <thead>
            <tr><th>Régimen</th><th>eps_s</th><th>eps_t</th><th>min_pts</th><th>Criterio</th></tr>
          </thead>
          <tbody>
            <tr><td>Costa árida (BWh normal)</td><td>220 m</td><td>3 sem</td><td>4</td><td>Estación base / baja aceleración</td></tr>
            <tr><td>Transición</td><td>200 m</td><td>2 sem</td><td>5</td><td>Aceleración moderada / cambio térmico</td></tr>
            <tr><td>Brote tropicalizado (FEN)</td><td>170 m</td><td>2 sem</td><td>7</td><td>Crecimiento &gt; +35 % o alta humedad</td></tr>
            <tr><td>Selva endémica</td><td>250 m</td><td>2 sem</td><td>5</td><td>Amazonía húmeda persistente</td></tr>
            <tr><td>Anti-percolación</td><td>100–120 m</td><td>2 sem</td><td>↑</td><td>Radio &gt; 1,200 m o &gt; 40 % del distrito</td></tr>
          </tbody>
        </table>
      </div>

      ${(climateNote || chiclayoNote) ? `<p class="note-meta" style="margin:0">${[climateNote, chiclayoNote].filter(Boolean).join(" · ")}</p>` : ""}

      <div id="legal-disclaimer-panel" class="modal-panel legal-panel">
        <h3>Aviso legal, fuentes de datos, privacidad y licencia de uso</h3>
        <div class="legal-grid">
          <div class="legal-card">
            <h4>1. Iniciativa independiente (sin afiliación oficial)</h4>
            <p>
              Este visor es un proyecto cívico, abierto y sin fines de lucro de visualización y análisis epidemiológico.
              <strong>No es un portal oficial</strong> ni está afiliado, avalado o patrocinado por el Ministerio de Salud (MINSA), el CDC Perú ni el INEI.
            </p>
          </div>

          <div class="legal-card">
            <h4>2. Fuentes de datos y derechos originales</h4>
            <ul class="legal-list">
              <li><strong>Vigilancia de dengue 2026:</strong> visor público del <a href="https://app7.dge.gob.pe/maps2/shiny_dengue_heatmap_web/" target="_blank" rel="noopener noreferrer">CDC Perú / MINSA — DGE</a>. Todos los derechos sobre los datos epidemiológicos originales pertenecen al MINSA / CDC Perú.</li>
              <li><strong>Vacunación TAK-003 (Qdenga):</strong> <a href="https://www.minsa.gob.pe/reunis/?op=2&amp;niv=9&amp;tbl=6" target="_blank" rel="noopener noreferrer">REUNIS / CENARES — MINSA Perú</a> (corte 20/12/2026, actualización 21/12/2026; denominadores MINSA/INEI 2026).</li>
              <li><strong>Límites administrativos:</strong> cartografía distrital referencial basada en el <strong>INEI</strong> (algunos distritos recientes pueden no figurar en la capa simplificada).</li>
              <li><strong>Clima 2026:</strong> reanálisis ERA5 vía <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo</a> (Copernicus / ECMWF, CC BY 4.0).</li>
              <li><strong>Mapas base:</strong> Esri (<em>World Light/Dark Gray Canvas</em>) y <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> (ODbL).</li>
            </ul>
          </div>

          <div class="legal-card">
            <h4>3. Descargo médico y epidemiológico</h4>
            <p>
              La información se ofrece solo con fines <strong>informativos, educativos y exploratorios</strong>. No constituye consejo médico ni sustituye las directivas oficiales de salud pública.
              Ante fiebre o signos de alarma, acude a un establecimiento de salud y evita automedicarte. Los focos ST-DBSCAN, el <em>Rt</em> y el simulador no son predicciones deterministas.
            </p>
          </div>

          <div class="legal-card">
            <h4>4. Privacidad y Ley N.° 29733 (Perú)</h4>
            <p>
              No se recolectan, almacenan ni muestran nombres, DNI, direcciones exactas ni historias clínicas.
              La función <strong>«Ver si hay casos de dengue en mi zona»</strong> calcula todo <strong>100 % en tu navegador</strong> (tu ubicación nunca sale de tu dispositivo).
              El contador de visitas (<code>/api/hits</code>) es estrictamente agregado y no usa cookies ni direcciones IP.
            </p>
          </div>

          <div class="legal-card legal-card-wide">
            <h4>5. Licencia de uso y atribución abierta</h4>
            <p>
              <strong>Código fuente:</strong> <a href="https://github.com/luchocordero001/dengue-peru-heatmap-2026/blob/main/LICENSE" target="_blank" rel="noopener noreferrer">Licencia MIT</a> — libre uso, copia, modificación y redistribución citando el repositorio (<a href="https://github.com/luchocordero001/dengue-peru-heatmap-2026" target="_blank" rel="noopener noreferrer">github.com/luchocordero001/dengue-peru-heatmap-2026</a>). El software se entrega <strong>«tal cual» (AS IS)</strong>, sin garantía de ningún tipo.
              <strong>Derivados analíticos y visualizaciones:</strong> <a href="https://creativecommons.org/licenses/by/4.0/deed.es" target="_blank" rel="noopener noreferrer">Creative Commons CC BY 4.0</a> — puedes compartir capturas y análisis citando la fuente original (<strong>CDC Perú / MINSA</strong>) y este proyecto.
            </p>
          </div>
        </div>
      </div>
    `;
  }

  function normSearch(str) {
    return String(str ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim();
  }

  function bindScopeBarOnce(modalEl) {
    if (scopeEventsBound || !modalEl) return;
    scopeEventsBound = true;

    const pills = modalEl.querySelectorAll(".scope-pill[data-scope]");
    const searchInput = modalEl.querySelector("#modal-scope-search");
    const resultsEl = modalEl.querySelector("#modal-scope-results");
    const syncBtn = modalEl.querySelector("#modal-sync-map-btn");

    pills.forEach((btn) => {
      btn.addEventListener("click", () => {
        if (!lastCtx?.forecastData?.scopes?.[btn.dataset.scope]) return;
        modalScopeKey = btn.dataset.scope;
        if (searchInput) searchInput.value = "";
        if (resultsEl) resultsEl.classList.add("hidden");
        render(lastModalEl, lastBodyEl, activeTab, lastCtx);
      });
    });

    if (searchInput && resultsEl) {
      searchInput.addEventListener("input", () => {
        const q = normSearch(searchInput.value);
        if (!q || !lastCtx?.forecastData?.scopes) {
          resultsEl.classList.add("hidden");
          return;
        }
        const entries = Object.entries(lastCtx.forecastData.scopes)
          .filter(([k, d]) => normSearch(`${d.label} ${k} ${d.departamento || ""} ${d.ubigeo || ""}`).includes(q))
          .sort((a, b) => Number(b[1].total_cases_2026 || 0) - Number(a[1].total_cases_2026 || 0))
          .slice(0, 10);

        if (!entries.length) {
          resultsEl.innerHTML = `<li class="search-empty">Sin ámbitos para «${escapeHtml(searchInput.value)}»</li>`;
          resultsEl.classList.remove("hidden");
          return;
        }
        resultsEl.innerHTML = entries.map(([k, d]) => `
          <li role="option" data-scope-key="${escapeHtml(k)}">
            <div class="search-result-top">
              <span class="search-result-name">${escapeHtml(d.label || k)}</span>
              <span class="search-result-cases">${nf.format(d.total_cases_2026 || 0)} casos</span>
            </div>
            <span class="search-result-sub">${escapeHtml(d.level || "")}${d.rt_current ? ` · Rt ${Number(d.rt_current).toFixed(2)}` : ""}${d.pct_geo !== undefined ? ` · ${Number(d.pct_geo).toFixed(1)}% geo` : ""}</span>
          </li>`).join("");
        resultsEl.classList.remove("hidden");
      });

      resultsEl.addEventListener("click", (e) => {
        const li = e.target.closest("li[data-scope-key]");
        if (!li) return;
        modalScopeKey = li.dataset.scopeKey;
        searchInput.value = "";
        resultsEl.classList.add("hidden");
        render(lastModalEl, lastBodyEl, activeTab, lastCtx);
      });

      document.addEventListener("click", (e) => {
        if (!e.target.closest(".scope-search-wrap")) {
          resultsEl.classList.add("hidden");
        }
      });
    }

    if (syncBtn) {
      syncBtn.addEventListener("click", () => {
        if (lastCtx?.onSyncScopeToMap) {
          const picked = pickForecastSeries(lastCtx.forecastData, lastCtx);
          if (picked) lastCtx.onSyncScopeToMap(picked.key, picked.data);
        }
      });
    }
  }

  function render(modalEl, bodyEl, tab, ctx) {
    lastModalEl = modalEl;
    lastBodyEl = bodyEl;
    lastCtx = ctx;
    activeTab = tab || activeTab || "forecast";
    bindScopeBarOnce(modalEl);

    const picked = pickForecastSeries(ctx.forecastData, ctx);
    const activeKey = picked?.key || "PERU";
    const activeLabel = picked?.label || ctx.scopeLabel;

    // Actualizar pills de ámbito (ocultar si el dataset aún no trae METRO:*)
    const allScopes = ctx.forecastData?.scopes || {};
    modalEl.querySelectorAll(".scope-pill[data-scope]").forEach((btn) => {
      const k = btn.dataset.scope;
      btn.classList.toggle("hidden", !allScopes[k]);
      btn.classList.toggle("active", k === activeKey);
    });

    // Render breadcrumb clicable
    const bcEl = modalEl.querySelector("#modal-breadcrumb");
    if (bcEl) {
      const chain = buildBreadcrumbChain(ctx.forecastData, activeKey);
      bcEl.innerHTML = chain
        .map((c, idx) => idx < chain.length - 1
          ? `<button type="button" class="bc-link" data-bc-key="${escapeHtml(c.key)}">${escapeHtml(c.label)}</button><span>›</span>`
          : `<span class="bc-current">${escapeHtml(c.label)}</span>`)
        .join("");
      bcEl.querySelectorAll(".bc-link").forEach((b) => {
        b.addEventListener("click", () => {
          modalScopeKey = b.dataset.bcKey;
          render(lastModalEl, lastBodyEl, activeTab, lastCtx);
        });
      });
    }

    modalEl.querySelectorAll(".modal-tab").forEach((btn) => {
      const isAct = btn.dataset.tab === activeTab;
      btn.classList.toggle("active", isAct);
      btn.setAttribute("aria-selected", String(isAct));
    });
    const scopeEl = modalEl.querySelector("#metrics-modal-scope");
    if (scopeEl) {
      scopeEl.textContent = `Simulando: ${activeLabel} · Datos reales CDC/MINSA DGE 2026 (SE 01–49)`;
    }

    if (activeTab === "forecast") renderForecastTab(bodyEl, ctx);
    else if (activeTab === "vaccines") {
      if (window.DengueVaccinePanel) {
        window.DengueVaccinePanel.render(bodyEl, ctx, activeKey, (nextKey) => {
          modalScopeKey = nextKey;
          bodyEl.scrollTop = 0;
          render(lastModalEl, lastBodyEl, activeTab, lastCtx);
        });
      } else {
        bodyEl.innerHTML = `<div class="modal-panel"><p class="note-meta">Módulo de vacunación no cargado.</p></div>`;
      }
    }
    else if (activeTab === "pyramid") renderPyramidTab(bodyEl, ctx);
    else if (activeTab === "entomology") renderEntomologyTab(bodyEl);
    else renderMethodologyTab(bodyEl, ctx);
  }

  function resetScope() {
    modalScopeKey = null;
  }

  function setReferences({ epiRefs, entoRefs } = {}) {
    if (Array.isArray(epiRefs) && epiRefs.length) modalRefs.epiRefs = epiRefs;
    if (Array.isArray(entoRefs) && entoRefs.length) modalRefs.entoRefs = entoRefs;
  }

  return {
    getCurrentRtBadge,
    render,
    resetScope,
    setScope: (k) => { modalScopeKey = k || null; },
    setReferences,
    getActiveTab: () => activeTab,
  };
})();
