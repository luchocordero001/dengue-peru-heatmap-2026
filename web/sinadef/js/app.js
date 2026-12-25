/* app.js — Vigilancia SINADEF Perú 2026 + Auditoría Forense + Exceso por Regiones (26), Urbanidad PCM, DIRIS, Lima 43, Lugar (EESS/Domicilio) y Región × Edad */
(function () {
  "use strict";

  const fmtInt = (n) => (n == null ? "—" : Math.round(Number(n)).toLocaleString("es-PE"));
  const fmtSigned = (n) => (n == null ? "—" : `${Number(n) > 0 ? "+" : ""}${Math.round(Number(n)).toLocaleString("es-PE")}`);
  const fmtPct = (n, d = 1) => (n == null ? "—" : `${Number(n) > 0 ? "+" : ""}${Number(n).toFixed(d)}%`);
  const esc = (s) =>
    String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const CODE_TO_FLAG = ["NORMAL", "ALERTA_95", "ANOMALIA_99", "FORECAST", "REZAGO", "CAIDA_ANOMALA"];
  const AGE_LIST = ["0-5", "6-20", "21-59", "60-79", "80+"];
  const LUGAR_LABELS = { ALL: "Todos", EESS: "EESS", DOM: "Domicilio" };

  function flagBadge(z) {
    if (z >= 2.58) return `<span class="badge b-red">Anomalía 99%</span>`;
    if (z >= 1.96) return `<span class="badge b-amber">Alerta 95%</span>`;
    if (z <= -1.96) return `<span class="badge b-blue">Baja / rezago</span>`;
    return `<span class="badge b-teal">Normal</span>`;
  }

  /* Hydrate compact array series [[obs, exp, lo95, hi95, z, flagCode], ...] with shared calendar axis */
  function hydrateSeries(compactRows, axisRows) {
    if (!compactRows || !axisRows) return [];
    const n = Math.min(compactRows.length, axisRows.length);
    const out = new Array(n);
    for (let i = 0; i < n; i++) {
      const a = axisRows[i]; // [week_str, iso_year, iso_week, is_fc, is_lag]
      const r = compactRows[i]; // [obs, exp, lo95, hi95, z, flagCode]
      const obs = r[0];
      const exp = r[1];
      const exc = obs == null ? null : obs - exp;
      const ps = obs == null || exp <= 0 ? null : (100 * exc) / exp;
      out[i] = {
        w: a[0], iy: a[1], iw: a[2], fc: a[3], lag: a[4],
        obs, exp, lo95: r[2], hi95: r[3], z: r[4],
        exc, ps, flag: CODE_TO_FLAG[r[5]] || "NORMAL",
      };
    }
    return out;
  }

  /* Reusable interactive SVG Weekly Observed + Expected + 95% PI + 12w Forecast chart */
  function renderWeeklyChart(hostEl, series, opts = {}) {
    const W = opts.width || 650;
    const H = opts.height || 275;
    const pl = 48, pr = 18, pt = 18, pb = 30;
    const cw = W - pl - pr, ch = H - pt - pb;

    const data = series || [];
    if (!data.length) {
      hostEl.innerHTML = `<div class="loading-box">Sin datos suficientes</div>`;
      return;
    }

    const vals = [];
    data.forEach((d) => {
      if (d.obs != null) vals.push(d.obs);
      if (d.hi95 != null) vals.push(d.hi95);
      if (d.lo95 != null) vals.push(d.lo95);
    });
    const maxV = Math.max(...vals, 5) * 1.08;
    const minV = opts.zeroBase ? 0 : Math.max(0, Math.min(...vals) * 0.86);
    const xAt = (i) => pl + (i / Math.max(1, data.length - 1)) * cw;
    const yAt = (v) => pt + ch - ((v - minV) / Math.max(1, maxV - minV)) * ch;

    const hiPts = data.map((d, i) => `${xAt(i).toFixed(1)},${yAt(d.hi95).toFixed(1)}`);
    const loPts = data.map((d, i) => `${xAt(i).toFixed(1)},${yAt(d.lo95).toFixed(1)}`).reverse();
    const bandPath = `M ${hiPts.join(" L ")} L ${loPts.join(" L ")} Z`;

    const firstFcIdx = data.findIndex((d) => d.fc);
    const firstLagIdx = data.findIndex((d) => d.lag);
    const fcRect =
      firstFcIdx >= 0
        ? `<rect x="${xAt(firstFcIdx).toFixed(1)}" y="${pt}" width="${(W - pr - xAt(firstFcIdx)).toFixed(1)}" height="${ch}" fill="#1D4ED8" opacity="0.06" />`
        : "";
    const lagRect =
      firstLagIdx >= 0 && firstFcIdx > firstLagIdx
        ? `<rect x="${xAt(firstLagIdx).toFixed(1)}" y="${pt}" width="${(xAt(firstFcIdx) - xAt(firstLagIdx)).toFixed(1)}" height="${ch}" fill="#D97706" opacity="0.11" />`
        : "";

    const expHist = data.filter((d) => !d.fc).map((d, i) => `${xAt(i).toFixed(1)},${yAt(d.exp).toFixed(1)}`);
    const expFc = data
      .map((d, i) => (d.fc || i === firstFcIdx - 1 ? `${xAt(i).toFixed(1)},${yAt(d.exp).toFixed(1)}` : null))
      .filter(Boolean);
    const obsPts = data
      .map((d, i) => (d.obs != null ? `${xAt(i).toFixed(1)},${yAt(d.obs).toFixed(1)}` : null))
      .filter(Boolean);

    const anomDots = data
      .map((d, i) => {
        if (d.fc || d.obs == null) return "";
        if (d.flag === "ANOMALIA_99") {
          return `<circle cx="${xAt(i).toFixed(1)}" cy="${yAt(d.obs).toFixed(1)}" r="3.6" fill="#B91C1C" stroke="#FFF" stroke-width="1" />`;
        }
        if (d.flag === "ALERTA_95") {
          return `<circle cx="${xAt(i).toFixed(1)}" cy="${yAt(d.obs).toFixed(1)}" r="3.0" fill="#D97706" stroke="#FFF" stroke-width="0.9" />`;
        }
        return "";
      })
      .join("");

    let yGrid = "";
    for (let k = 0; k <= 4; k++) {
      const v = minV + ((maxV - minV) * k) / 4;
      const y = yAt(v);
      yGrid += `<line x1="${pl}" x2="${W - pr}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="#E7E2DE" stroke-width="0.8" />
                <text x="${pl - 6}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" font-size="10" fill="#78716C">${fmtInt(v)}</text>`;
    }

    const seenY = new Set();
    let xTicks = "";
    data.forEach((d, i) => {
      if (!seenY.has(d.iy) && (d.iw <= 4 || i === 0)) {
        seenY.add(d.iy);
        const x = xAt(i);
        xTicks += `<line x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${pt}" y2="${pt + ch}" stroke="#E7E2DE" stroke-dasharray="3,3" stroke-width="0.8" />
                   <text x="${(x + 3).toFixed(1)}" y="${H - 8}" font-size="10.5" font-weight="700" fill="#57534E">${d.iy}</text>`;
      }
    });

    const tipId = "tip-" + Math.random().toString(36).slice(2, 8);
    const svgId = "svg-" + Math.random().toString(36).slice(2, 8);

    hostEl.innerHTML = `
      <div class="chart-wrap">
        <svg id="${svgId}" class="chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Curva semanal de mortalidad observada, esperada y forecast">
          ${yGrid}
          ${xTicks}
          ${lagRect}
          ${fcRect}
          <path d="${bandPath}" fill="#0F766E" opacity="0.16" />
          <polyline fill="none" stroke="#0F766E" stroke-width="1.9" points="${expHist.join(" ")}" />
          <polyline fill="none" stroke="#1D4ED8" stroke-width="2.1" stroke-dasharray="5,3" points="${expFc.join(" ")}" />
          <polyline fill="none" stroke="#1C1917" stroke-width="2.0" stroke-linejoin="round" points="${obsPts.join(" ")}" />
          ${anomDots}
          <line id="${svgId}-hover" x1="-10" x2="-10" y1="${pt}" y2="${pt + ch}" stroke="#B91C1C" stroke-dasharray="2,2" stroke-width="1.2" opacity="0" />
          <rect class="hit-area" x="${pl}" y="${pt}" width="${cw}" height="${ch}" fill="transparent" style="cursor:crosshair" />
        </svg>
        <div id="${tipId}" class="chart-tip hidden"></div>
      </div>
      <div class="chart-legend">
        <span class="leg-item"><span class="leg-sw" style="background:#1C1917"></span>Observado</span>
        <span class="leg-item"><span class="leg-sw" style="background:#0F766E"></span>Esperado + banda 95%</span>
        <span class="leg-item"><span class="leg-sw" style="background:#1D4ED8"></span>Forecast 12 sem.</span>
        <span class="leg-item"><span class="leg-sw" style="background:#B91C1C;height:8px;width:8px;border-radius:50%"></span>Anomalía ≥99%</span>
        <span class="leg-item"><span class="leg-sw" style="background:#D97706;height:8px;width:8px;border-radius:50%"></span>Alerta 95%</span>
      </div>`;

    const svg = document.getElementById(svgId);
    const tip = document.getElementById(tipId);
    const hoverLine = document.getElementById(`${svgId}-hover`);
    const hit = svg.querySelector(".hit-area");

    hit.addEventListener("mousemove", (evt) => {
      const rect = svg.getBoundingClientRect();
      const relX = ((evt.clientX - rect.left) / rect.width) * W;
      const idx = Math.max(0, Math.min(data.length - 1, Math.round(((relX - pl) / cw) * (data.length - 1))));
      const d = data[idx];
      const cx = xAt(idx);
      hoverLine.setAttribute("x1", cx.toFixed(1));
      hoverLine.setAttribute("x2", cx.toFixed(1));
      hoverLine.setAttribute("opacity", "1");

      const statusTxt = d.fc
        ? `<strong style="color:#93C5FD">FORECAST (proyección)</strong>`
        : d.flag === "ANOMALIA_99"
          ? `<strong style="color:#FCA5A5">ANOMALÍA 99% (Z=${d.z})</strong>`
          : d.flag === "ALERTA_95"
            ? `<strong style="color:#FDE68A">ALERTA 95% (Z=${d.z})</strong>`
            : `<span style="color:#5EEAD4">Normal (Z=${d.z})</span>`;

      tip.innerHTML = `
        <div style="font-weight:800;margin-bottom:3px;">SE ${d.iw} · ${d.iy} (${d.w})</div>
        <div>${statusTxt}</div>
        <div style="margin-top:4px;">Observado: <strong>${d.obs == null ? "—" : fmtInt(d.obs)}</strong></div>
        <div>Esperado: <strong>${fmtInt(d.exp)}</strong> (IC 95%: ${fmtInt(d.lo95)}–${fmtInt(d.hi95)})</div>
        ${d.exc != null ? `<div>Exceso: <strong>${fmtSigned(d.exc)}</strong> (${fmtPct(d.ps, 1)})</div>` : ""}`;
      tip.classList.remove("hidden");
      const tipX = Math.min(Math.max(8, evt.clientX - rect.left + 14), Math.max(8, rect.width - 245));
      tip.style.left = `${tipX}px`;
      tip.style.top = `10px`;
    });

    hit.addEventListener("mouseleave", () => {
      hoverLine.setAttribute("opacity", "0");
      tip.classList.add("hidden");
    });
  }

  /* 0. HEADER KPIS (Compactos sobre el lienzo principal) */
  function renderHero(AUDIT, AN) {
    const ov = AUDIT.overview;
    const ytd = AN.national.postcovid_24_25.summary.ALL.ytd_2026;
    const r12 = AN.national.postcovid_24_25.summary.ALL.recent_12w;

    document.getElementById("top-meta").textContent =
      `REUNIS al ${ov.max_fecha} (${ov.publication_lag_days}d)`;
    document.getElementById("footer-cut").textContent =
      `Corte SINADEF REUNIS ${ov.snapshot_date} · Última semana completa ${AN.meta.last_complete_sunday} · ${AN.meta.pcm_norma}`;

    document.getElementById("hero-kpis").innerHTML = `
      <span class="ikpi">2026 YTD: <strong class="is-red">${fmtSigned(ytd.excess)} (${fmtPct(ytd.p_score_pct, 1)})</strong></span>
      <span class="ikpi">Últ. 12 sem.: <strong class="is-red">${fmtSigned(r12.excess)} (${fmtPct(r12.p_score_pct, 1)})</strong></span>
      <span class="ikpi">Rezago: <strong class="is-teal">${ov.publication_lag_days}d · ${AUDIT.daily_log[0]?.pct_ubigeo_matched_peru || 99.3}% PCM</strong></span>`;
  }

  /* 01. LIENZO PRINCIPAL (IZQUIERDA FILTROS · DERECHA GRÁFICO) + MATRIZ SEPARADA EN #matriz */
  function renderAnomalias(AN) {
    const host = document.getElementById("sec-anomalias-body");
    const matHost = document.getElementById("sec-matriz-body");
    const ax19 = AN.axes.from_2019;
    const ax24 = AN.axes.from_2024;

    // Build PERÚ NACIONAL entry compatible with Regiones list (slice 2024..2027 from ax19)
    const idx2024 = ax19.findIndex((a) => a[1] >= 2024);
    const natObj = {
      region: "PERÚ NACIONAL",
      isNational: true,
      summary: AN.national.postcovid_24_25.summary,
      series: {
        ALL: AN.national.postcovid_24_25.series.ALL.slice(idx2024),
        EESS: AN.national.postcovid_24_25.series.EESS.slice(idx2024),
        DOM: AN.national.postcovid_24_25.series.DOM.slice(idx2024),
      },
    };
    const regionsWithNat = [natObj, ...AN.by_region];

    // State (arranca en PERÚ NACIONAL listo para explorar)
    let tab = "reg"; // reg | pcm | diris | lima43 | age
    let selKey = "PERÚ NACIONAL";
    let lugar = "ALL"; // ALL | EESS | DOM
    let crossAge = "ALL"; // ALL | 0-5 | 6-20 | 21-59 | 60-79 | 80+
    let filterQuery = "";
    let dirisSubFilter = "ALL";
    let hmMetric = "ps"; // ps | exc
    let natZoom = "2024"; // 2024 | 2019 (solo para PERÚ NACIONAL)

    function getActiveList() {
      if (tab === "reg") {
        return regionsWithNat
          .filter((x) => !filterQuery || x.region.toLowerCase().includes(filterQuery.toLowerCase()))
          .map((x) => ({
            key: x.region,
            title: x.region,
            sub: `EESS ${fmtPct(x.summary.EESS.recent_12w.p_score_pct, 1)} · Dom. ${fmtPct(x.summary.DOM.recent_12w.p_score_pct, 1)}`,
            obj: x,
          }));
      }
      if (tab === "pcm") {
        return AN.by_pcm.map((x) => ({
          key: x.tipologia,
          title: `${x.tipologia} · ${x.desc}`,
          sub: `EESS ${fmtPct(x.summary.EESS.recent_12w.p_score_pct, 1)} · Dom. ${fmtPct(x.summary.DOM.recent_12w.p_score_pct, 1)}`,
          obj: x,
        }));
      }
      if (tab === "diris") {
        return AN.by_diris.map((x) => ({
          key: x.diris,
          title: x.diris,
          sub: `EESS ${fmtPct(x.summary.EESS.recent_12w.p_score_pct, 1)} · Dom. ${fmtPct(x.summary.DOM.recent_12w.p_score_pct, 1)}`,
          obj: x,
        }));
      }
      if (tab === "lima43") {
        return AN.by_lima_district
          .filter((x) => {
            if (dirisSubFilter !== "ALL" && x.diris !== dirisSubFilter) return false;
            if (filterQuery && !`${x.distrito} ${x.diris}`.toLowerCase().includes(filterQuery.toLowerCase())) return false;
            return true;
          })
          .map((x) => ({
            key: x.ubigeo,
            title: x.distrito,
            sub: `${x.diris} · EESS ${fmtPct(x.summary.EESS.recent_12w.p_score_pct, 1)} · Dom. ${fmtPct(x.summary.DOM.recent_12w.p_score_pct, 1)}`,
            obj: x,
          }));
      }
      return AN.by_age.map((x) => ({
        key: x.grupo_edad,
        title: `Grupo ${x.grupo_edad} años`,
        sub: `EESS ${fmtPct(x.summary.EESS.recent_12w.p_score_pct, 1)} · Dom. ${fmtPct(x.summary.DOM.recent_12w.p_score_pct, 1)}`,
        obj: x,
      }));
    }

    function cellStyle(pScore, z) {
      if (z >= 2.58) return "background:#FEE2E2;color:#991B1B;";
      if (z >= 1.96) return "background:#FEF3C7;color:#92400E;";
      if (pScore > 5) return "background:#FFF7ED;color:#9A3412;";
      if (z <= -1.96) return "background:#DBEAFE;color:#1E40AF;";
      return "background:#F0FDF9;color:#115E59;";
    }

    function draw() {
      const list = getActiveList();
      let activeItem = list.find((x) => x.key === selKey) || list[0];
      if (!activeItem) {
        activeItem = {
          key: AN.by_region[0].region,
          title: AN.by_region[0].region,
          sub: "",
          obj: AN.by_region[0],
        };
      }
      const baseObj = activeItem.obj;

      // Determine whether cross-age series applies (Nacional, Región × Edad, or DIRIS × Edad)
      const isNat = Boolean(baseObj.isNational);
      const supportsCrossAge = tab === "reg" || tab === "diris";
      const activeAge = supportsCrossAge ? crossAge : "ALL";
      const activeLugar = activeAge !== "ALL" ? "ALL" : lugar;

      let summ, hydratedSeries, displayTitle;
      if (isNat && activeAge !== "ALL") {
        const ageObj = AN.by_age.find((a) => a.grupo_edad === activeAge);
        summ = ageObj.summary.ALL;
        hydratedSeries = hydrateSeries(ageObj.series.ALL, ax24);
        displayTitle = `PERÚ NACIONAL · Edad ${activeAge} años`;
      } else if (isNat) {
        summ = AN.national.postcovid_24_25.summary[activeLugar];
        hydratedSeries =
          natZoom === "2019"
            ? hydrateSeries(AN.national.postcovid_24_25.series[activeLugar], ax19)
            : hydrateSeries(baseObj.series[activeLugar], ax24);
        displayTitle =
          activeLugar === "ALL" ? "PERÚ NACIONAL" : `PERÚ NACIONAL · ${LUGAR_LABELS[activeLugar]}`;
      } else if (activeAge !== "ALL" && tab === "reg" && AN.region_age_series[`${activeItem.key}||${activeAge}`]) {
        const ca = AN.region_age_series[`${activeItem.key}||${activeAge}`];
        summ = ca.summary;
        hydratedSeries = hydrateSeries(ca.series, ax24);
        displayTitle = `${activeItem.title} · Edad ${activeAge} años`;
      } else if (activeAge !== "ALL" && tab === "diris" && AN.diris_age_series[`${activeItem.key}||${activeAge}`]) {
        const ca = AN.diris_age_series[`${activeItem.key}||${activeAge}`];
        summ = ca.summary;
        hydratedSeries = hydrateSeries(ca.series, ax24);
        displayTitle = `${activeItem.title} · Edad ${activeAge} años`;
      } else {
        summ = baseObj.summary[activeLugar];
        hydratedSeries = hydrateSeries(baseObj.series[activeLugar], ax24);
        displayTitle =
          activeLugar === "ALL" ? activeItem.title : `${activeItem.title} · ${LUGAR_LABELS[activeLugar]}`;
      }

      const r12 = summ.recent_12w;
      const ytd = summ.ytd_2026;
      const fc = summ.forecast_12w;
      const sEess = baseObj.summary.EESS.recent_12w;
      const sDom = baseObj.summary.DOM.recent_12w;

      host.innerHTML = `
        <div class="split-filter-left">
          <!-- IZQUIERDA: PANEL DE FILTROS -->
          <div class="card">
            <div style="font-weight:800;font-size:13px;margin-bottom:8px;color:#3B0E1D;">Filtrar por dimensión (ordenado por Z-score 12 sem.)</div>
            <div class="filter-tabs" role="tablist">
              <button type="button" class="ftab-btn ${tab === "reg" ? "active" : ""}" data-tab="reg">Regiones</button>
              <button type="button" class="ftab-btn ${tab === "pcm" ? "active" : ""}" data-tab="pcm">Urbanidad</button>
              <button type="button" class="ftab-btn ${tab === "diris" ? "active" : ""}" data-tab="diris">DIRIS</button>
              <button type="button" class="ftab-btn ${tab === "lima43" ? "active" : ""}" data-tab="lima43">Lima 43</button>
              <button type="button" class="ftab-btn ${tab === "age" ? "active" : ""}" data-tab="age">Edades</button>
            </div>

            ${tab === "reg" || tab === "lima43" ? `
            <div class="filter-search-row">
              <input type="search" id="anom-search" class="search-input" placeholder="${tab === "lima43" ? "Buscar distrito de Lima…" : "Buscar región…"}" value="${esc(filterQuery)}" />
              ${tab === "lima43" ? `
              <select id="anom-diris-sel" class="select-input">
                <option value="ALL" ${dirisSubFilter === "ALL" ? "selected" : ""}>Todas las DIRIS</option>
                ${AN.by_diris.map((d) => `<option value="${esc(d.diris)}" ${dirisSubFilter === d.diris ? "selected" : ""}>${esc(d.diris)}</option>`).join("")}
              </select>` : ""}
            </div>` : ""}

            <div class="rank-list" style="max-height:375px;">
              ${list
                .map((x) => {
                  const sc = x.obj.summary[activeLugar].recent_12w;
                  const isAct = x.key === activeItem.key;
                  return `<button type="button" class="rank-item ${isAct ? "active" : ""}" data-rk="${esc(x.key)}">
                    <div>
                      <div class="rank-name">${esc(x.title)}</div>
                      <div class="rank-sub">${fmtInt(sc.observed)} obs · ${fmtSigned(sc.excess)} (${fmtPct(sc.p_score_pct, 1)})</div>
                    </div>
                    <div style="font-size:11.5px;font-weight:800;color:${sc.z_window >= 2.58 ? "#B91C1C" : sc.z_window >= 1.96 ? "#B4690E" : "#57534E"}">Z=${sc.z_window}</div>
                    ${flagBadge(sc.z_window)}
                  </button>`;
                })
                .join("")}
            </div>
          </div>

          <!-- DERECHA: GRÁFICO + CRUCES EN VIVO (LUGAR EESS/DOMICILIO Y EDAD) -->
          <div class="card" id="anom-right-card">
            <div class="ctrl-row">
              <div>
                <h3 class="chart-title">${esc(displayTitle)}</h3>
                <p class="chart-sub">Últimas 12 sem.: <strong>${fmtInt(r12.observed)}</strong> obs. vs. ${fmtInt(r12.expected)} esp. (${fmtSigned(r12.excess)} · ${fmtPct(r12.p_score_pct, 1)} · Z=${r12.z_window})</p>
              </div>
              <div style="display:flex;align-items:center;gap:8px;">
                ${isNat && activeAge === "ALL" ? `
                <div class="pill-group">
                  <button type="button" class="pill-btn ${natZoom === "2024" ? "active" : ""}" data-nzm="2024">2024–27</button>
                  <button type="button" class="pill-btn ${natZoom === "2019" ? "active" : ""}" data-nzm="2019">2019–27 (COVID)</button>
                </div>` : ""}
                ${flagBadge(r12.z_window)}
              </div>
            </div>

            <div class="cross-bar">
              <div class="cross-group">
                <span class="cross-lbl">Lugar:</span>
                ${["ALL", "EESS", "DOM"]
                  .map(
                    (lk) =>
                      `<button type="button" class="mini-pill is-teal ${activeLugar === lk && activeAge === "ALL" ? "active" : ""}" data-lg="${lk}">${LUGAR_LABELS[lk]}</button>`
                  )
                  .join("")}
              </div>
              ${supportsCrossAge ? `
              <div class="cross-group">
                <span class="cross-lbl">Cruce edad:</span>
                <button type="button" class="mini-pill ${activeAge === "ALL" ? "active" : ""}" data-ca="ALL">Todas</button>
                ${AGE_LIST.map((g) => `<button type="button" class="mini-pill ${activeAge === g ? "active" : ""}" data-ca="${g}">${g}</button>`).join("")}
              </div>` : ""}
            </div>

            <div id="anom-chart-host"></div>

            <div class="grid-4" style="margin-top:14px;">
              <div style="background:#FAF7F6;border:1px solid #E7E2DE;border-radius:10px;padding:9px 11px;">
                <div style="font-size:10px;font-weight:800;color:#78716C;text-transform:uppercase;">Exceso 2026 YTD</div>
                <div style="font-family:var(--serif);font-size:19px;font-weight:700;color:#3B0E1D;">${fmtSigned(ytd.excess)}</div>
                <div style="font-size:11px;color:#57534E;">${fmtPct(ytd.p_score_pct, 1)} · ${ytd.n_anom99} sem. ≥99%</div>
              </div>
              <div style="background:#FAF7F6;border:1px solid #E7E2DE;border-radius:10px;padding:9px 11px;">
                <div style="font-size:10px;font-weight:800;color:#0F766E;text-transform:uppercase;">EESS (últ. 12 sem.)</div>
                <div style="font-family:var(--serif);font-size:19px;font-weight:700;color:#0F766E;">${fmtPct(sEess.p_score_pct, 1)}</div>
                <div style="font-size:11px;color:#57534E;">${fmtSigned(sEess.excess)} (Z=${sEess.z_window})</div>
              </div>
              <div style="background:#FAF7F6;border:1px solid #E7E2DE;border-radius:10px;padding:9px 11px;">
                <div style="font-size:10px;font-weight:800;color:#B4690E;text-transform:uppercase;">Domicilio (12 sem.)</div>
                <div style="font-family:var(--serif);font-size:19px;font-weight:700;color:#B4690E;">${fmtPct(sDom.p_score_pct, 1)}</div>
                <div style="font-size:11px;color:#57534E;">${fmtSigned(sDom.excess)} (Z=${sDom.z_window})</div>
              </div>
              <div style="background:#FAF7F6;border:1px solid #E7E2DE;border-radius:10px;padding:9px 11px;">
                <div style="font-size:10px;font-weight:800;color:#1D4ED8;text-transform:uppercase;">Forecast 12 sem.</div>
                <div style="font-family:var(--serif);font-size:19px;font-weight:700;color:#1D4ED8;">${fmtInt(fc.expected_total)}</div>
                <div style="font-size:10.5px;color:#57534E;">IC 95%: ${fmtInt(fc.pi95_lo_total)}–${fmtInt(fc.pi95_hi_total)}</div>
              </div>
            </div>
          </div>
        </div>`;

      // Render Matrix separately in #matriz section
      if (matHost) {
        matHost.innerHTML = `
        <div class="card">
          <div class="ctrl-row">
            <div>
              <h3 class="chart-title">Matriz de exceso: 26 Regiones × Lugar y Grupo de edad</h3>
              <p class="chart-sub">Últimas 12 semanas completas (SE 40–51 · hasta 20 dic. 2026). Haz clic en cualquier celda para ver esa curva exacta en el lienzo superior.</p>
            </div>
            <div class="pill-group">
              <button type="button" class="pill-btn ${hmMetric === "ps" ? "active" : ""}" data-hm="ps">P-score (%)</button>
              <button type="button" class="pill-btn ${hmMetric === "exc" ? "active" : ""}" data-hm="exc">Exceso (muertes)</button>
            </div>
          </div>
          <div class="hm-wrap">
            <table class="hm-tbl">
              <thead>
                <tr>
                  <th>Región (26)</th>
                  <th>Total 12s</th>
                  <th>EESS</th>
                  <th>Domicilio</th>
                  ${AGE_LIST.map((g) => `<th>${g} años</th>`).join("")}
                </tr>
              </thead>
              <tbody>
                ${AN.region_age_matrix
                  .map((row) => {
                    const fmtCell = (c) => (hmMetric === "ps" ? fmtPct(c.p_score_pct, 1) : fmtSigned(c.excess));
                    return `<tr>
                      <td>${esc(row.region)}</td>
                      <td class="hm-cell" style="${cellStyle(row.all_12w.p_score_pct, row.all_12w.z_window)}" data-jump-reg="${esc(row.region)}" data-jump-lg="ALL" data-jump-age="ALL">
                        ${fmtCell(row.all_12w)}<span class="hm-sub">Z=${row.all_12w.z_window}</span>
                      </td>
                      <td class="hm-cell" style="${cellStyle(row.eess_12w.p_score_pct, row.eess_12w.z_window)}" data-jump-reg="${esc(row.region)}" data-jump-lg="EESS" data-jump-age="ALL">
                        ${fmtCell(row.eess_12w)}<span class="hm-sub">${fmtSigned(row.eess_12w.excess)}</span>
                      </td>
                      <td class="hm-cell" style="${cellStyle(row.dom_12w.p_score_pct, row.dom_12w.z_window)}" data-jump-reg="${esc(row.region)}" data-jump-lg="DOM" data-jump-age="ALL">
                        ${fmtCell(row.dom_12w)}<span class="hm-sub">${fmtSigned(row.dom_12w.excess)}</span>
                      </td>
                      ${AGE_LIST.map((g) => {
                        const c = row.by_age[g];
                        return `<td class="hm-cell" style="${cellStyle(c.p_score_pct, c.z_window)}" data-jump-reg="${esc(row.region)}" data-jump-lg="ALL" data-jump-age="${g}">
                          ${fmtCell(c)}<span class="hm-sub">Z=${c.z_window}</span>
                        </td>`;
                      }).join("")}
                    </tr>`;
                  })
                  .join("")}
              </tbody>
            </table>
          </div>
        </div>`;
      }

      renderWeeklyChart(document.getElementById("anom-chart-host"), hydratedSeries, {
        width: 760,
        height: 268,
        zeroBase: isNat && natZoom === "2019",
      });

      // Wire events
      host.querySelectorAll("[data-nzm]").forEach((b) =>
        b.addEventListener("click", () => {
          natZoom = b.dataset.nzm;
          draw();
        })
      );
      host.querySelectorAll("[data-tab]").forEach((b) =>
        b.addEventListener("click", () => {
          tab = b.dataset.tab;
          filterQuery = "";
          crossAge = "ALL";
          const nl = getActiveList();
          selKey = nl[0]?.key || "";
          draw();
        })
      );
      host.querySelectorAll("[data-rk]").forEach((b) =>
        b.addEventListener("click", () => {
          selKey = b.dataset.rk;
          draw();
        })
      );
      host.querySelectorAll("[data-lg]").forEach((b) =>
        b.addEventListener("click", () => {
          lugar = b.dataset.lg;
          crossAge = "ALL";
          draw();
        })
      );
      host.querySelectorAll("[data-ca]").forEach((b) =>
        b.addEventListener("click", () => {
          crossAge = b.dataset.ca;
          if (crossAge !== "ALL") lugar = "ALL";
          draw();
        })
      );
      if (matHost) {
        matHost.querySelectorAll("[data-hm]").forEach((b) =>
          b.addEventListener("click", () => {
            hmMetric = b.dataset.hm;
            draw();
          })
        );
        matHost.querySelectorAll("[data-jump-reg]").forEach((td) =>
          td.addEventListener("click", () => {
            tab = "reg";
            filterQuery = "";
            selKey = td.dataset.jumpReg;
            lugar = td.dataset.jumpLg;
            crossAge = td.dataset.jumpAge;
            draw();
            document.getElementById("lienzo")?.scrollIntoView({ behavior: "smooth", block: "start" });
          })
        );
      }
      const sq = document.getElementById("anom-search");
      if (sq) {
        sq.addEventListener("input", (e) => {
          filterQuery = e.target.value;
          const pos = e.target.selectionStart;
          draw();
          const sq2 = document.getElementById("anom-search");
          if (sq2) {
            sq2.focus();
            sq2.setSelectionRange(pos, pos);
          }
        });
      }
      const dsel = document.getElementById("anom-diris-sel");
      if (dsel) {
        dsel.addEventListener("change", (e) => {
          dirisSubFilter = e.target.value;
          const nl = getActiveList();
          selKey = nl[0]?.key || selKey;
          draw();
        });
      }
    }
    draw();
  }

  /* 02. ATRIBUCIÓN CAUSAL DICIEMBRE 2026 + CODIFICADOR CIE-10 (OMS VOL. 2) */
  function renderDailyDualChart(container, series) {
    if (!container || !series || !series.length) return;
    const W = 620, H = 230, PL = 46, PR = 46, PT = 16, PB = 30;
    const CW = W - PL - PR, CH = H - PT - PB;
    const n = series.length;
    const maxNat = Math.max(...series.map((d) => d.natural), 100) * 1.08;
    const minNat = Math.min(...series.map((d) => d.natural), 200) * 0.88;
    const maxApp = Math.max(...series.map((d) => d.app_anom), 8) * 1.12;
    const minApp = Math.min(...series.map((d) => d.app_anom), 0);

    const sx = (i) => PL + (i / Math.max(1, n - 1)) * CW;
    const syN = (v) => PT + CH - ((v - minNat) / Math.max(1, maxNat - minNat)) * CH;
    const syA = (v) => PT + CH - ((v - minApp) / Math.max(1, maxApp - minApp)) * CH;

    const natPts = series.map((d, i) => `${sx(i).toFixed(1)},${syN(d.natural).toFixed(1)}`).join(" ");
    const appPts = series.map((d, i) => `${sx(i).toFixed(1)},${syA(d.app_anom).toFixed(1)}`).join(" ");
    const appArea = `${sx(0).toFixed(1)},${(PT + CH).toFixed(1)} ${appPts} ${sx(n - 1).toFixed(1)},${(PT + CH).toFixed(1)}`;
    // Scale violent deaths visually near the bottom baseline for contrast (or show exact value in tooltip)
    const maxV = Math.max(...series.map((d) => d.violent), 30);
    const syV = (v) => PT + CH - (v / (maxV * 3.8)) * CH;
    const violPts = series.map((d, i) => `${sx(i).toFixed(1)},${syV(d.violent).toFixed(1)}`).join(" ");

    const xTicks = [0, Math.floor(n * 0.25), Math.floor(n * 0.5), Math.floor(n * 0.75), n - 1];
    const uid = "dc-" + Math.random().toString(36).slice(2, 7);

    container.innerHTML = `
      <div class="chart-wrap" id="${uid}">
        <svg viewBox="0 0 ${W} ${H}" class="chart-svg" role="img" aria-label="Curva diaria costa: muertes naturales vs anomalía térmica">
          <polygon points="${appArea}" fill="rgba(217, 119, 6, 0.16)" />
          ${[0, 0.33, 0.66, 1].map((f) => {
            const y = PT + CH - f * CH;
            const vn = Math.round(minNat + f * (maxNat - minNat));
            const va = (minApp + f * (maxApp - minApp)).toFixed(1);
            return `<line x1="${PL}" x2="${W - PR}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="#ECE7E4" stroke-width="1"/>
              <text x="${PL - 6}" y="${(y + 3).toFixed(1)}" text-anchor="end" font-size="9.5" fill="#3B0E1D">${vn}</text>
              <text x="${W - PR + 6}" y="${(y + 3).toFixed(1)}" text-anchor="start" font-size="9.5" fill="#B4690E">+${va}°</text>`;
          }).join("")}
          <polyline fill="none" stroke="#D97706" stroke-width="1.8" points="${appPts}" />
          <polyline fill="none" stroke="#0F766E" stroke-width="1.4" stroke-dasharray="4,3" points="${violPts}" />
          <polyline fill="none" stroke="#3B0E1D" stroke-width="2.3" points="${natPts}" />
          ${xTicks.map((idx) => `<text x="${sx(idx).toFixed(1)}" y="${H - 9}" text-anchor="middle" font-size="9.5" fill="#57534E">${series[idx].fecha.slice(5)}</text>`).join("")}
          <line class="dhover" x1="0" x2="0" y1="${PT}" y2="${PT + CH}" stroke="#3B0E1D" stroke-dasharray="3,3" stroke-width="1" opacity="0" />
          <rect class="doverlay" x="${PL}" y="${PT}" width="${CW}" height="${CH}" fill="transparent" style="cursor:crosshair;" />
        </svg>
        <div class="chart-tip hidden"></div>
        <div class="chart-legend">
          <span class="leg-item"><span class="leg-sw" style="background:#3B0E1D;"></span>Muertes naturales/día (eje izq.)</span>
          <span class="leg-item"><span class="leg-sw" style="background:#D97706;"></span>Anomalía sensación térmica ΔAppT (eje der.)</span>
          <span class="leg-item"><span class="leg-sw" style="background:#0F766E;"></span>Control negativo: violentas (plano)</span>
        </div>
      </div>`;

    const wrap = document.getElementById(uid);
    const svg = wrap.querySelector("svg");
    const hl = wrap.querySelector(".dhover");
    const tip = wrap.querySelector(".chart-tip");
    const ov = wrap.querySelector(".doverlay");
    ov.addEventListener("mousemove", (ev) => {
      const rect = svg.getBoundingClientRect();
      const mx = ((ev.clientX - rect.left) / rect.width) * W;
      const idx = Math.max(0, Math.min(n - 1, Math.round(((mx - PL) / CW) * (n - 1))));
      const d = series[idx];
      const cx = sx(idx);
      hl.setAttribute("x1", cx); hl.setAttribute("x2", cx); hl.setAttribute("opacity", "0.7");
      tip.innerHTML = `
        <div style="font-weight:800;color:#F5B349;margin-bottom:4px;">${d.fecha} · Costa (9 reg.)</div>
        <div>Muertes naturales: <strong>${fmtInt(d.natural)}</strong></div>
        <div>Neumonía (A–F): <strong>${fmtInt(d.pneu)}</strong> · Dengue: <strong>${fmtInt(d.dengue)}</strong></div>
        <div>Control neg. (violentas): <strong style="color:#5EEAD4;">${fmtInt(d.violent)}</strong></div>
        <div style="margin-top:3px;border-top:1px solid rgba(255,255,255,0.14);padding-top:3px;">
          ΔAppT: <strong style="color:#FDE68A;">+${d.app_anom}°C</strong> · ΔTmin noche: <strong>+${d.tmin_anom}°C</strong>
        </div>`;
      tip.classList.remove("hidden");
      const px = (cx / W) * rect.width;
      tip.style.left = `${Math.min(rect.width - 240, Math.max(8, px > rect.width * 0.58 ? px - 245 : px + 14))}px`;
      tip.style.top = "12px";
    });
    ov.addEventListener("mouseleave", () => {
      hl.setAttribute("opacity", "0");
      tip.classList.add("hidden");
    });
  }

  function renderFlunetChart(container, series) {
    if (!container || !series || !series.length) return;
    const W = 560, H = 180, PL = 40, PR = 16, PT = 14, PB = 28;
    const CW = W - PL - PR, CH = H - PT - PB;
    const n = series.length;
    const maxP = Math.max(...series.map((d) => Math.max(d.inf_pos_pct, d.base_inf_pos)), 20) * 1.12;
    const sx = (i) => PL + (i / Math.max(1, n - 1)) * CW;
    const sy = (v) => PT + CH - (v / maxP) * CH;
    const infPts = series.map((d, i) => `${sx(i).toFixed(1)},${sy(d.inf_pos_pct).toFixed(1)}`).join(" ");
    const basePts = series.map((d, i) => `${sx(i).toFixed(1)},${sy(d.base_inf_pos).toFixed(1)}`).join(" ");
    const rsvPts = series.map((d, i) => `${sx(i).toFixed(1)},${sy(d.rsv_pos_pct).toFixed(1)}`).join(" ");
    const infArea = `${sx(0).toFixed(1)},${(PT + CH).toFixed(1)} ${infPts} ${sx(n - 1).toFixed(1)},${(PT + CH).toFixed(1)}`;
    container.innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" class="chart-svg" role="img" aria-label="WHO FluNet Peru positividad Influenza 2026">
        <polygon points="${infArea}" fill="rgba(29, 78, 216, 0.14)" />
        ${[0, 5, 10, 15, 20].filter((v) => v <= maxP).map((v) => `<line x1="${PL}" x2="${W - PR}" y1="${sy(v).toFixed(1)}" y2="${sy(v).toFixed(1)}" stroke="#ECE7E4" stroke-width="1"/><text x="${PL - 6}" y="${(sy(v) + 3).toFixed(1)}" text-anchor="end" font-size="9.5" fill="#78716C">${v}%</text>`).join("")}
        <polyline fill="none" stroke="#78716C" stroke-width="1.5" stroke-dasharray="4,3" points="${basePts}" />
        <polyline fill="none" stroke="#0F766E" stroke-width="1.5" points="${rsvPts}" />
        <polyline fill="none" stroke="#1D4ED8" stroke-width="2.4" points="${infPts}" />
        ${series.map((d, i) => `<circle cx="${sx(i).toFixed(1)}" cy="${sy(d.inf_pos_pct).toFixed(1)}" r="3" fill="#1D4ED8"><title>SE ${d.se}: Influenza ${d.inf_pos_pct}% (${d.inf_all}/${d.spec}: A=${d.inf_a}, B=${d.inf_b}) vs base ${d.base_inf_pos}% · VRS ${d.rsv_pos_pct}%</title></circle>`).join("")}
        ${series.filter((_, i) => i % 2 === 0 || i === n - 1).map((d) => {
          const i = series.indexOf(d);
          return `<text x="${sx(i).toFixed(1)}" y="${H - 8}" text-anchor="middle" font-size="9.5" fill="#57534E">S${d.se}</text>`;
        }).join("")}
      </svg>
      <div class="chart-legend">
        <span class="leg-item"><span class="leg-sw" style="background:#1D4ED8;"></span>Influenza 2026 (% pos., hasta 17.9% SE 48)</span>
        <span class="leg-item"><span class="leg-sw" style="background:#78716C;"></span>Línea base 2024–2025</span>
        <span class="leg-item"><span class="leg-sw" style="background:#0F766E;"></span>VRS 2026 (baja a 1.1%)</span>
      </div>`;
  }

  function renderUcodHistoryChart(container, axes, arr, label) {
    if (!container || !axes || !arr || !arr.length) return;
    const W = 680, H = 205, PL = 46, PR = 16, PT = 14, PB = 28;
    const CW = W - PL - PR, CH = H - PT - PB;
    const n = arr.length;
    const maxV = Math.max(...arr, 10) * 1.1;
    const minV = 0;
    const sx = (i) => PL + (i / Math.max(1, n - 1)) * CW;
    const sy = (v) => PT + CH - ((v - minV) / Math.max(1, maxV - minV)) * CH;
    const pts = arr.map((v, i) => `${sx(i).toFixed(1)},${sy(v).toFixed(1)}`).join(" ");
    const area = `${sx(0).toFixed(1)},${(PT + CH).toFixed(1)} ${pts} ${sx(n - 1).toFixed(1)},${(PT + CH).toFixed(1)}`;
    // Vertical year dividers at index 51 (2025-S01) and 102 (2026-S01)
    const x25 = sx(51), x26 = sx(102);
    const uid = "uh-" + Math.random().toString(36).slice(2, 7);
    container.innerHTML = `
      <div class="chart-wrap" id="${uid}">
        <svg viewBox="0 0 ${W} ${H}" class="chart-svg" role="img" aria-label="Curva semanal UCOD 2024-2026">
          <polygon points="${area}" fill="rgba(59, 14, 29, 0.10)" />
          ${[0, 0.33, 0.66, 1].map((f) => {
            const y = PT + CH - f * CH;
            const v = Math.round(minV + f * (maxV - minV));
            return `<line x1="${PL}" x2="${W - PR}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="#ECE7E4" stroke-width="1"/>
              <text x="${PL - 6}" y="${(y + 3).toFixed(1)}" text-anchor="end" font-size="9.5" fill="#78716C">${fmtInt(v)}</text>`;
          }).join("")}
          <line x1="${x25.toFixed(1)}" x2="${x25.toFixed(1)}" y1="${PT}" y2="${PT + CH}" stroke="#D6D3D1" stroke-dasharray="3,3" />
          <line x1="${x26.toFixed(1)}" x2="${x26.toFixed(1)}" y1="${PT}" y2="${PT + CH}" stroke="#D6D3D1" stroke-dasharray="3,3" />
          <polyline fill="none" stroke="#3B0E1D" stroke-width="2.1" points="${pts}" />
          <text x="${sx(25).toFixed(1)}" y="${H - 8}" text-anchor="middle" font-size="10" font-weight="700" fill="#57534E">2024</text>
          <text x="${sx(76).toFixed(1)}" y="${H - 8}" text-anchor="middle" font-size="10" font-weight="700" fill="#57534E">2025</text>
          <text x="${sx(127).toFixed(1)}" y="${H - 8}" text-anchor="middle" font-size="10" font-weight="700" fill="#B91C1C">2026</text>
          <line class="uhhover" x1="0" x2="0" y1="${PT}" y2="${PT + CH}" stroke="#B91C1C" stroke-dasharray="3,3" stroke-width="1" opacity="0" />
          <rect class="uhov" x="${PL}" y="${PT}" width="${CW}" height="${CH}" fill="transparent" style="cursor:crosshair;" />
        </svg>
        <div class="chart-tip hidden"></div>
      </div>`;
    const wrap = document.getElementById(uid);
    const svg = wrap.querySelector("svg");
    const hl = wrap.querySelector(".uhhover");
    const tip = wrap.querySelector(".chart-tip");
    wrap.querySelector(".uhov").addEventListener("mousemove", (ev) => {
      const rect = svg.getBoundingClientRect();
      const mx = ((ev.clientX - rect.left) / rect.width) * W;
      const idx = Math.max(0, Math.min(n - 1, Math.round(((mx - PL) / CW) * (n - 1))));
      const cx = sx(idx);
      hl.setAttribute("x1", cx); hl.setAttribute("x2", cx); hl.setAttribute("opacity", "0.75");
      tip.innerHTML = `<div style="font-weight:800;color:#F5B349;">${axes[idx]}</div><div>${esc(label)}: <strong>${fmtInt(arr[idx])}</strong> defunciones UCOD</div>`;
      tip.classList.remove("hidden");
      const px = (cx / W) * rect.width;
      tip.style.left = `${Math.min(rect.width - 210, Math.max(8, px > rect.width * 0.6 ? px - 215 : px + 14))}px`;
      tip.style.top = "10px";
    });
    wrap.querySelector(".uhov").addEventListener("mouseleave", () => {
      hl.setAttribute("opacity", "0");
      tip.classList.add("hidden");
    });
  }

  /* PESTAÑA 2: ¿QUÉ EXPLICA EL ESTALLIDO DE DICIEMBRE? (NARRATIVA CIUDADANA + METODOLOGÍA) */
  function renderEstallido(ATTR) {
    const host = document.getElementById("sec-estallido-body");
    if (!host || !ATTR) return;

    const dec = ATTR.decomposition_se48_51;
    const comps = dec.components;
    const compColors = {
      heat_el_nino: "#D97706",
      flunet_irag: "#1D4ED8",
      dengue_direct: "#B91C1C",
      dengue_indirect: "#7C2D12",
      residual_other: "#64748B",
      residual_irag: "#1D4ED8",
    };
    const nc = ATTR.negative_control_dec1_22;
    const lag1 = ATTR.daily_lag_analysis_coast.find((l) => l.lag_days === 1) || ATTR.daily_lag_analysis_coast[0];
    const repoUrl = "https://github.com/luchocordero001/sinadef-exceso-mortalidad-peru";

    host.innerHTML = `
      <!-- 1. NARRATIVA CIUDADANA CLARA (SIN JERGA) -->
      <div class="story-hero">
        <div style="font-size:11px;font-weight:800;letter-spacing:0.1em;text-transform:uppercase;color:#F5B349;">Lectura rápida para cualquier ciudadano · Noviembre–Diciembre 2026</div>
        <h2>¿Qué explica el estallido de muertes de diciembre en el Perú?</h2>
        <p>
          Entre el 23 de noviembre y el 22 de diciembre murieron <strong>${fmtSigned(dec.excess_natural)} personas por encima de lo normal</strong> en el país, concentradas casi por completo en la franja costera de Tumbes a Ica.
          <strong>¿Es un error de registro? No:</strong> las muertes por accidentes y violencia siguieron prácticamente iguales (<strong>${fmtPct(nc.violent_pct_change, 1)}</strong>), mientras las muertes por enfermedad saltaron <strong>${fmtPct(nc.natural_pct_change, 1)}</strong> en hospitales del MINSA, EsSalud, clínicas privadas y domicilios a la vez.
          <strong>¿Es solo dengue? Tampoco:</strong> el cruce de certificados SINADEF con clima diario y laboratorios oficiales demuestra que <strong>tres golpes coincidieron al mismo tiempo</strong>.
        </p>
        <div style="display:flex;flex-wrap:wrap;gap:10px;margin-top:14px;">
          <a href="#met-panel" class="gh-pill" style="background:rgba(245,179,73,0.22);border-color:#F5B349;">Ver descomposición estadística ↓</a>
          <a href="#met-dengue-donde" class="gh-pill">¿Dónde manda el dengue vs. el calor? ↓</a>
          <a href="${repoUrl}/blob/main/docs/METODOLOGIA.md" target="_blank" rel="noopener" class="gh-pill">Metodología abierta (GitHub) ↗</a>
        </div>
      </div>

      <!-- 2. LOS 3 GOLPES EXPLICADOS EN LENGUAJE SENCILLO -->
      <div class="story-grid">
        <article class="story-card is-amber">
          <div>
            <span class="badge b-amber">Golpe #1 · Motor principal</span>
            <div class="story-num" style="color:#B4690E;">45.8% <span style="font-size:14px;font-family:var(--sans);font-weight:700;color:#57534E;">(+2,152 muertes)</span></div>
            <h3 class="story-h">Calor nocturno extremo por El Niño Costero</h3>
            <p class="story-p">
              De Tumbes a Ica la sensación térmica subió <strong>+8 a +10.4 °C</strong> sobre lo normal, con noches de <strong>24 a 26 °C</strong>. Cuando el cuerpo no se enfría de noche, los adultos mayores de 60 y 80+ años sufren descompensaciones del corazón y pulmones. Casi ningún acta dice «golpe de calor»: se certifica como infarto o neumonía.
            </p>
          </div>
          <a href="#met-diario" class="story-link">Ver prueba diaria (r = +${lag1.r_natural} vs. violentas nulo) ↓</a>
        </article>

        <article class="story-card is-crimson">
          <div>
            <span class="badge b-red">Golpe #2 · Foco Costa Norte</span>
            <div class="story-num" style="color:#B91C1C;">9.6% <span style="font-size:14px;font-family:var(--sans);font-weight:700;color:#57534E;">directo · +26.9% indirecto</span></div>
            <h3 class="story-h">Brote de dengue y presión en emergencias</h3>
            <p class="story-p">
              En <strong>Lambayeque (27.6%)</strong> y en <strong>jóvenes y adultos de 6 a 59 años de la Costa Norte (42.3% en 6–20 años)</strong>, el dengue SÍ es la causa #1. En cambio, en <strong>Lima Metropolitana y Callao</strong> explica menos del <strong>2%</strong> y en mayores de 80 años solo <strong>0.5%</strong>. El componente indirecto refleja dengue sin diagnóstico y saturación de hospitales.
            </p>
          </div>
          <a href="#met-dengue-donde" class="story-link">Ver contraste Costa Norte vs. Lima y Callao ↓</a>
        </article>

        <article class="story-card is-cobalt">
          <div>
            <span class="badge b-blue">Golpe #3 · Ola viral silenciosa</span>
            <div class="story-num" style="color:#1D4ED8;">13.1% <span style="font-size:14px;font-family:var(--sans);font-weight:700;color:#57534E;">(+613 muertes)</span></div>
            <h3 class="story-h">Brote atípico de Influenza B y A en verano</h3>
            <p class="story-p">
              Los reportes oficiales del laboratorio peruano (INS-CDC) enviados a la <strong>OMS/OPS (FluNet)</strong> muestran que la positividad de influenza casi se triplicó justo en noviembre–diciembre (de 5% a <strong>17.9% en SE 48</strong>, con explosión de Influenza B). Esto explica el salto de <strong>+90% en neumonías</strong> aunque casi ningún acta mencione influenza.
            </p>
          </div>
          <a href="#met-flunet" class="story-link">Ver curva oficial WHO/OPS FluNet ↓</a>
        </article>
      </div>

      <!-- 3. CONTRASTE TERRITORIAL Y ETARIO: DÓNDE MANDA EL DENGUE VS. CALOR+INFLUENZA -->
      <div id="met-dengue-donde" class="card" style="margin-bottom:18px;border-top:4px solid #B91C1C;">
        <div class="ctrl-row">
          <div>
            <h3 class="chart-title">No todo el país vive la misma crisis: dónde manda el dengue vs. dónde mandan calor e influenza</h3>
            <p class="chart-sub">Comparación por Causa Básica real (UCOD OMS Vol. 2) en las últimas 4 semanas completas (SE 48–51 · 2026 vs. promedio 2024–2025).</p>
          </div>
          <button type="button" class="mini-pill" data-tab-jump="causas">Explorar las 48 geografías UCOD →</button>
        </div>
        <div class="grid-2">
          <div style="background:#FFF5F5;border:1px solid #FECACA;border-radius:12px;padding:14px 16px;">
            <div style="font-size:11px;font-weight:800;color:#991B1B;text-transform:uppercase;">Dónde el Dengue SÍ es la causa #1</div>
            <ul style="margin:8px 0 0;padding-left:18px;font-size:13px;line-height:1.65;color:#1C1917;">
              <li><strong>Lambayeque (+123.4%):</strong> Dengue = <strong>27.6%</strong> del exceso (197 muertes), por encima de infartos (+126) y neumonías (+110). En <strong>José Leonardo Ortiz (40.6%)</strong> y <strong>Pimentel (38.2%)</strong> domina abrumadoramente.</li>
              <li><strong>Jóvenes 6–20 años en Costa Norte:</strong> la mortalidad casi se triplicó (<strong>+192.3%</strong>) y el dengue explica el <strong>42.3%</strong>.</li>
              <li><strong>Adultos 21–59 años en Costa Norte:</strong> dengue es #1 con <strong>32.6%</strong> del exceso (+123 muertes).</li>
            </ul>
          </div>
          <div style="background:#FFFBEB;border:1px solid #FDE68A;border-radius:12px;padding:14px 16px;">
            <div style="font-size:11px;font-weight:800;color:#92400E;text-transform:uppercase;">Dónde mandan el Calor extremo + Influenza B/A</div>
            <ul style="margin:8px 0 0;padding-left:18px;font-size:13px;line-height:1.65;color:#1C1917;">
              <li><strong>Lima Metropolitana (+47.2%, +1,830 muertes):</strong> Dengue = solo <strong>1.9%</strong> (36 muertes) frente a <strong>+531 neumonías</strong> y <strong>+426 cardiovasculares</strong>.</li>
              <li><strong>Callao (+51.9%) e Ica (+40.6%):</strong> Dengue = <strong>1.9% a 3.1%</strong> pese a tener exceso masivo; igual en distritos limeños con casi nulo dengue notificado (Magdalena, Miraflores, La Victoria).</li>
              <li><strong>Mayores de 80 años en Lima + Callao (+70.2%, +1,226):</strong> Dengue = apenas <strong>0.5%</strong> (6 muertes) vs. <strong>+464 neumonías</strong>.</li>
            </ul>
          </div>
        </div>
      </div>

      <!-- 4. METODOLOGÍA Y PRUEBAS ESTADÍSTICAS (DESCOMPOSICIÓN 5 VÍAS) -->
      <div id="met-panel" class="card" style="margin-bottom:18px;border-top:4px solid #3B0E1D;">
        <div class="ctrl-row">
          <div>
            <h3 class="chart-title">Prueba estadística · Descomposición 5 vías del exceso natural (SE 48–51: ${fmtSigned(dec.excess_natural)} muertes)</h3>
            <p class="chart-sub">
              Panel Quasi-Poisson con efectos fijos de 26 regiones (<code>n = ${fmtInt(ATTR.panel_model.n_region_weeks)}</code> región-semanas, 2024–2026) · <strong>R² del pico = ${(dec.surge_r2_explained * 100).toFixed(1)}%</strong> · Contrafactual exacto de Shapley.
            </p>
          </div>
          <span class="badge b-teal">Control negativo: Violentas ${fmtPct(nc.violent_pct_change, 1)} vs. Naturales ${fmtPct(nc.natural_pct_change, 1)}</span>
        </div>

        <div style="display:flex;height:24px;border-radius:99px;overflow:hidden;margin:10px 0 14px;border:1px solid #E7E2DE;">
          ${comps.map((c) => `<div title="${esc(c.label)}: ${c.pct}%" style="width:${Math.max(2, c.pct)}%;background:${compColors[c.key] || "#78716C"};display:flex;align-items:center;justify-content:center;color:#FFF;font-size:11px;font-weight:800;">${c.pct >= 7 ? c.pct + "%" : ""}</div>`).join("")}
        </div>

        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(195px,1fr));gap:10px;">
          ${comps.map((c) => {
            const col = compColors[c.key] || "#3B0E1D";
            return `<div style="background:#FAF7F6;border:1px solid #E7E2DE;border-left:4px solid ${col};border-radius:10px;padding:10px 12px;">
              <div style="font-size:10.5px;font-weight:800;color:${col};text-transform:uppercase;">${c.pct}% del exceso</div>
              <div style="font-family:var(--serif);font-size:21px;font-weight:700;color:#1C1917;line-height:1.1;margin:2px 0;">${fmtSigned(c.deaths)}</div>
              <div style="font-size:11.5px;color:#57534E;line-height:1.35;">${esc(c.label)}</div>
            </div>`;
          }).join("")}
        </div>
      </div>

      <!-- 5. CURVA DIARIA COSTA + FLUNET + CORRELACIONES 26 REGIONES -->
      <div class="grid-2">
        <div id="met-diario" class="card">
          <h3 class="chart-title">Sincronía diaria en la Costa (15 oct – 22 dic 2026)</h3>
          <p class="chart-sub" style="margin-bottom:10px;">
            Lag 1 día vs. sensación térmica: <strong>Naturales r = +${lag1.r_natural}</strong> (<code>p = ${lag1.p_natural}</code>) · Neumonía <strong>r = +${lag1.r_pneu}</strong> · <strong>Violentas r = ${lag1.r_violent_neg_ctrl}</strong> (nulo).
          </p>
          <div id="attr-daily-chart"></div>
          ${ATTR.flunet_2026_se35_48 ? `
          <div id="met-flunet" style="margin-top:14px;padding-top:12px;border-top:1px solid #E7E2DE;">
            <h4 style="margin:0 0 2px;font-family:var(--serif);font-size:16px;color:#1D4ED8;">WHO/OPS FluNet Perú (INS-CDC): explosión de Influenza B + A</h4>
            <p class="chart-sub" style="margin-bottom:8px;">SE 40→48: muestras centinela IRAG <strong>5.4×</strong> (240→1,290/sem.) y positividad Influenza <strong>7.1% → 17.9%</strong> (185 Inf. B + 105 Inf. A en SE 48), mientras VRS cae a 1.1%.</p>
            <div id="attr-flunet-chart"></div>
          </div>` : ""}
        </div>

        <div id="met-correlaciones" class="card">
          <h3 class="chart-title">Correlación espacial entre 26 regiones (Dic. 1–22)</h3>
          <p class="chart-sub" style="margin-bottom:10px;">Qué explica mejor por qué la Costa explotó (+48% a +135%) y Sierra/Selva no.</p>
          <div class="tbl-wrap" style="margin-bottom:12px;">
            <table class="data-tbl">
              <thead><tr><th>Predictor regional</th><th class="num">Spearman ρ</th><th class="num">Pearson r</th><th class="num">p-valor</th></tr></thead>
              <tbody>
                ${ATTR.spatial_correlations_26reg.map((c) => `<tr>
                  <td><strong>${esc(c.label)}</strong></td>
                  <td class="num"><strong style="color:${c.spearman_rho >= 0.7 ? "#B91C1C" : c.spearman_rho >= 0.5 ? "#B4690E" : "#57534E"};">${c.spearman_rho > 0 ? "+" : ""}${c.spearman_rho.toFixed(3)}</strong></td>
                  <td class="num">${c.pearson_r > 0 ? "+" : ""}${c.pearson_r.toFixed(3)}</td>
                  <td class="num"><code>${c.pearson_p}</code></td>
                </tr>`).join("")}
              </tbody>
            </table>
          </div>
          <div style="font-size:11.5px;font-weight:800;color:#3B0E1D;margin-bottom:6px;">Top regiones: Exceso Dic. 1–22 vs. Calor (ΔAppT / ΔTmin) vs. Dengue A–F</div>
          <div class="tbl-wrap">
            <table class="data-tbl" style="font-size:11.5px;">
              <thead><tr><th>Región</th><th class="num">Exceso %</th><th class="num">ΔAppT</th><th class="num">ΔTmin</th><th class="num">Dengue A–F</th></tr></thead>
              <tbody>
                ${ATTR.regional_dec1_22_matrix.slice(0, 10).map((r) => `<tr>
                  <td><strong>${esc(r.region)}</strong></td>
                  <td class="num"><strong style="color:#B91C1C;">${fmtPct(r.excess_pct, 1)}</strong></td>
                  <td class="num"><strong style="color:#B4690E;">+${r.delta_app_tmax}°C</strong></td>
                  <td class="num">+${r.delta_tmin}°C</td>
                  <td class="num">${fmtInt(r.dengue_sinadef)} (${r.dengue_share_pct}%)</td>
                </tr>`).join("")}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    renderDailyDualChart(document.getElementById("attr-daily-chart"), ATTR.daily_coast_series);
    if (ATTR.flunet_2026_se35_48) {
      renderFlunetChart(document.getElementById("attr-flunet-chart"), ATTR.flunet_2026_se35_48);
    }
  }

  /* PESTAÑA 3: CAUSAS DE MUERTE Y CODIFICACIÓN CIE-10 (OMS VOL. 2 · UCOD) */
  function renderCausas(UCOD, UHIST) {
    const host = document.getElementById("sec-causas-body");
    if (!host) return;
    const bm = UCOD ? UCOD.benchmark_out_of_time_2026 : null;
    const rec = UCOD ? UCOD.dec2026_coding_recovery : null;

    host.innerHTML = `
      <div class="story-hero" style="background:linear-gradient(135deg,#0F4C4A 0%,#0F766E 100%);">
        <div style="font-size:11px;font-weight:800;letter-spacing:0.1em;text-transform:uppercase;color:#99F6E4;">El desafío de la codificación de causas de muerte · CIE-10 OMS Volumen 2</div>
        <h2>Por qué leer solo la «Causa A» de SINADEF oculta 2 de cada 3 causas reales de muerte.</h2>
        <p>
          En un certificado de defunción, la primera línea (<strong>Causa A</strong>) suele anotar el mecanismo final —<em>paro cardiorrespiratorio</em>, <em>insuficiencia respiratoria</em> o <em>falla multiorgánica</em>— y no la enfermedad que inició la cadena. Además, en el histórico de SINADEF hay <strong>870,205 menciones escritas en texto libre sin código CIE-10</strong>. Construimos un motor abierto de 4 capas que normaliza la clínica peruana, codifica el texto faltante y selecciona la <strong>Causa Básica de Defunción (UCOD)</strong> siguiendo las reglas oficiales de la OMS.
        </p>
      </div>

      <div class="pipe-4">
        <div class="pipe-box">
          <div class="pipe-step">Capa 01 · Normalizador</div>
          <div class="pipe-title">Clínica peruana</div>
          <p class="pipe-desc">Limpia tildes/errores y expande siglas locales (<code>IMA</code>, <code>PCR</code>, <code>FMO</code>, <code>DM2</code>, <code>HTA</code>, <code>ACV</code>, <code>ERC</code>, <code>NAC</code>, <code>ITU</code>).</p>
        </div>
        <div class="pipe-box">
          <div class="pipe-step">Capa 02 · Consenso</div>
          <div class="pipe-title">34,049 expresiones</div>
          <p class="pipe-desc">Aprende del propio SINADEF (3.63M pares texto–CIE10) con validación estricta fuera de tiempo 2026: <strong>89.3% cobertura</strong> y <strong>97.9% capítulo</strong>.</p>
        </div>
        <div class="pipe-box">
          <div class="pipe-step">Capa 03 · Agente CIE-10</div>
          <div class="pipe-title">313 reglas auditadas</div>
          <p class="pipe-desc">Especialista en CIE-10 OMS resuelve expresiones residuales y distingue causas válidas de códigos basura (<code>is_garbage</code>). Recupera <strong>85.2%</strong> en dic.</p>
        </div>
        <div class="pipe-box">
          <div class="pipe-step">Capa 04 · OMS Vol. 2</div>
          <div class="pipe-title">Causa Básica (UCOD)</div>
          <p class="pipe-desc">Aplica Principio General, Reglas 1–3 y Modificación A–F sobre A–F: colapsa códigos basura de <strong>67.4% → 6.1%</strong> y multiplica <strong>3.9×</strong> el dengue detectado.</p>
        </div>
      </div>

      <!-- EXPLORADOR HISTÓRICO UCOD 2024–2026 (48 TERRITORIOS) -->
      ${UHIST ? `
      <div class="card" style="margin-bottom:18px;border-top:4px solid #0F766E;">
        <div class="ctrl-row" style="margin-bottom:8px;">
          <div>
            <h3 class="chart-title">Curvas semanales de Causa Básica Real (UCOD OMS Vol. 2 · 2024–2026, n = ${fmtInt(UHIST.total_deaths_2024_2026)})</h3>
            <p class="chart-sub">
              Tabla curada <code>${esc(UHIST.bigquery_table)}</code> · ${fmtInt(UHIST.dictionary_sizes.empirical)} expr. consenso + <strong>${fmtInt(UHIST.dictionary_sizes.agent_cie10)} Agente CIE-10</strong> · Recuperación 2024–2026: <strong>${UHIST.uncoded_recovery_2024_2026.recovery_pct}%</strong>.
            </p>
          </div>
        </div>

        <div class="cross-bar" style="gap:8px;margin-bottom:10px;">
          <div class="pill-group" id="uh-macro-pills">
            ${(UHIST.macro_keys || []).map((k, idx) => `<button type="button" class="pill-btn ${idx === 0 ? "active" : ""}" data-ut="${esc(k)}">${esc(UHIST.territories[k].label)}</button>`).join("")}
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
            <select id="uh-reg-sel" class="select-input" style="padding:5px 10px;font-size:12px;">
              <option value="">Filtrar por Región (26)…</option>
              ${(UHIST.region_keys || []).map((k) => `<option value="${esc(k)}">${esc(UHIST.territories[k].label)}</option>`).join("")}
            </select>
            <select id="uh-city-sel" class="select-input" style="padding:5px 10px;font-size:12px;">
              <option value="">Ciudades principales (17)…</option>
              ${(UHIST.city_keys || []).map((k) => `<option value="${esc(k)}">${esc(UHIST.territories[k].label)}</option>`).join("")}
            </select>
          </div>
        </div>

        <div id="uh-scope-bar" style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;padding:7px 11px;margin-bottom:10px;border-radius:9px;background:#F5FAF9;border:1px solid #CCEAE4;font-size:12px;color:#115E59;"></div>

        <div class="cross-group" id="uh-bucket-pills" style="margin-bottom:12px;"></div>
        <div id="uh-chart-host"></div>
        <div class="grid-3" style="margin-top:12px;">
          ${UHIST.by_year.map((y) => `<div style="background:#FAF7F6;border:1px solid #E7E2DE;border-radius:10px;padding:9px 11px;">
            <div style="font-size:10.5px;font-weight:800;color:#0F766E;">AÑO ${y.anio} · n = ${fmtInt(y.total_deaths)}</div>
            <div style="font-size:12.5px;margin-top:3px;">Garbage Causa A → UCOD: <strong>${y.raw_a_garbage_pct}% → ${y.ucod_garbage_pct}%</strong></div>
            <div style="font-size:11.5px;color:#57534E;">Dengue Raw A → UCOD: <strong>${fmtInt(y.dengue_raw_a)} → ${fmtInt(y.dengue_ucod)}</strong> · ${fmtInt(y.mentions_recovered)} menciones rec.</div>
          </div>`).join("")}
        </div>
      </div>` : ""}

      <!-- TABLA ANTES VS DESPUÉS UCOD (DIC 1-22) -->
      ${UCOD ? `
      <div class="card">
        <div class="ctrl-row">
          <div>
            <h3 class="chart-title">Impacto Antes vs. Después: Causa A cruda → Causa Básica (UCOD OMS Vol. 2 · Dic. 1–22)</h3>
            <p class="chart-sub">
              Validación estricta fuera de tiempo (<code>2017–2025 → 2026</code>, <code>${fmtInt(bm.test_mentions_total)}</code> menciones): <strong>${bm.coverage_pct}% cobertura</strong> · <strong>${bm.exact_3char_acc_on_covered_pct}% exactitud 3 dígitos</strong> · <strong>${bm.chapter_acc_on_covered_pct}% capítulo</strong>.
            </p>
          </div>
          <span class="badge b-blue">${fmtInt(bm.dictionary_expressions)} consenso + ${fmtInt(bm.agent_expressions)} Agente CIE-10</span>
        </div>

        <div class="grid-4" style="margin-bottom:14px;">
          <div style="background:#FAF7F6;border:1px solid #E7E2DE;border-radius:10px;padding:9px 11px;">
            <div style="font-size:10px;font-weight:800;color:#78716C;text-transform:uppercase;">Sin código recuperados (Dic.)</div>
            <div style="font-family:var(--serif);font-size:20px;font-weight:700;color:#0F766E;">${rec.resolved_pct}%</div>
            <div style="font-size:11px;color:#57534E;">${fmtInt(rec.resolved_mentions_dec26)} de ${fmtInt(rec.uncoded_mentions_dec26)} menciones A–F</div>
          </div>
          <div style="background:#FAF7F6;border:1px solid #E7E2DE;border-radius:10px;padding:9px 11px;">
            <div style="font-size:10px;font-weight:800;color:#78716C;text-transform:uppercase;">Garbage / Vacío (Dic. 26)</div>
            <div style="font-family:var(--serif);font-size:20px;font-weight:700;color:#3B0E1D;">${rec.raw_a_garbage_pct}% → ${rec.ucod_garbage_pct}%</div>
            <div style="font-size:11px;color:#57534E;">De Causa A cruda a UCOD Vol. 2</div>
          </div>
          <div style="background:#FAF7F6;border:1px solid #E7E2DE;border-radius:10px;padding:9px 11px;">
            <div style="font-size:10px;font-weight:800;color:#B91C1C;text-transform:uppercase;">Dengue recuperado (1–22 dic.)</div>
            <div style="font-family:var(--serif);font-size:20px;font-weight:700;color:#B91C1C;">${rec.dengue_raw_a_2026} → ${rec.dengue_ucod_2026}</div>
            <div style="font-size:11px;color:#57534E;">+${rec.dengue_recovered_by_ucod} casos ocultos en B–F / texto</div>
          </div>
          <div style="background:#FAF7F6;border:1px solid #E7E2DE;border-radius:10px;padding:9px 11px;">
            <div style="font-size:10px;font-weight:800;color:#1D4ED8;text-transform:uppercase;">Precisión 3 díg. / Capítulo</div>
            <div style="font-family:var(--serif);font-size:20px;font-weight:700;color:#1D4ED8;">${bm.exact_3char_acc_on_covered_pct}% / ${bm.chapter_acc_on_covered_pct}%</div>
            <div style="font-size:11px;color:#57534E;">Holdout temporal real 2026</div>
          </div>
        </div>

        <div class="tbl-wrap">
          <table class="data-tbl">
            <thead>
              <tr>
                <th>Bloque causal (Dic. 1–22)</th>
                <th class="num">Causa A cruda (2026)</th>
                <th class="num">UCOD 2025</th>
                <th class="num">UCOD 2026</th>
                <th class="num">Exceso UCOD (Δ)</th>
                <th class="num">% Δ</th>
                <th class="num">Peso en Δ</th>
              </tr>
            </thead>
            <tbody>
              ${UCOD.before_after_ucod_buckets.map((b) => `<tr>
                <td><strong>${esc(b.bucket)}</strong></td>
                <td class="num" style="color:#78716C;">${fmtInt(b.raw_a_2026)}</td>
                <td class="num">${fmtInt(b.ucod_2025)}</td>
                <td class="num"><strong>${fmtInt(b.ucod_2026)}</strong></td>
                <td class="num"><strong style="color:${b.ucod_delta >= 200 ? "#B91C1C" : b.ucod_delta > 0 ? "#B4690E" : "#0F766E"};">${fmtSigned(b.ucod_delta)}</strong></td>
                <td class="num">${b.ucod_pct_change > 500 ? "+21,550%" : fmtPct(b.ucod_pct_change, 1)}</td>
                <td class="num"><strong>${b.share_excess_pct}%</strong></td>
              </tr>`).join("")}
            </tbody>
          </table>
        </div>
      </div>` : ""}
    `;

    if (UHIST && UHIST.territories) {
      const buckets = UHIST.buckets || Object.keys(UHIST.territories.NACIONAL.series);
      let curBucket = buckets[0];
      let curTerr = "NACIONAL";
      const regSel = document.getElementById("uh-reg-sel");
      const citySel = document.getElementById("uh-city-sel");
      const scopeBar = document.getElementById("uh-scope-bar");
      const bHost = document.getElementById("uh-bucket-pills");

      const calcSe48 = (arr) => {
        if (!arr || arr.length < 153) return { base: 0, v26: 0, delta: 0, pct: 0 };
        const s24 = arr.slice(47, 51).reduce((a, b) => a + b, 0);
        const s25 = arr.slice(98, 102).reduce((a, b) => a + b, 0);
        const v26 = arr.slice(149, 153).reduce((a, b) => a + b, 0);
        const base = 0.5 * (s24 + s25);
        const delta = v26 - base;
        const pct = base > 0 ? (100 * delta) / base : v26 > 0 ? 999 : 0;
        return { base, v26, delta, pct };
      };

      const drawUH = () => {
        const terr = UHIST.territories[curTerr] || UHIST.territories.NACIONAL;
        host.querySelectorAll("[data-ut]").forEach((x) => x.classList.toggle("active", x.dataset.ut === curTerr));
        if (regSel) regSel.value = curTerr.startsWith("REG:") ? curTerr : "";
        if (citySel) citySel.value = curTerr.startsWith("CITY:") ? curTerr : "";

        bHost.innerHTML = buckets
          .map((b) => {
            const st = calcSe48(terr.series[b]);
            const pctLbl = st.base < 1 && st.v26 > 0 ? `+${st.v26} casos` : st.pct > 500 ? ">+500%" : fmtPct(st.pct, 0);
            return `<button type="button" class="mini-pill ${b === curBucket ? "active" : ""}" data-ub="${esc(b)}">${esc(b.split(" (")[0])} (${pctLbl})</button>`;
          })
          .join("");
        bHost.querySelectorAll("[data-ub]").forEach((btn) =>
          btn.addEventListener("click", () => {
            curBucket = btn.dataset.ub;
            drawUH();
          })
        );

        const curArr = terr.series[curBucket] || [];
        const curSt = calcSe48(curArr);
        const pctTxt = curSt.base < 1 && curSt.v26 > 0 ? `+${curSt.v26}` : curSt.pct > 500 ? ">+500%" : fmtPct(curSt.pct, 1);
        scopeBar.innerHTML = `
          <div><strong>${esc(terr.label)}:</strong> ${esc(terr.desc)}</div>
          <div style="white-space:nowrap;">SE 48–51 (2026 vs. base 24–25): <strong>${fmtInt(curSt.v26)}</strong> vs. ${fmtInt(Math.round(curSt.base))} (<strong style="color:${curSt.pct >= 25 ? "#B91C1C" : "#0F766E"};">${pctTxt}</strong>)</div>`;

        renderUcodHistoryChart(document.getElementById("uh-chart-host"), UHIST.axes, curArr, `${terr.label} · ${curBucket}`);
      };

      drawUH();
      host.querySelectorAll("[data-ut]").forEach((btn) =>
        btn.addEventListener("click", () => {
          curTerr = btn.dataset.ut;
          drawUH();
        })
      );
      if (regSel) {
        regSel.addEventListener("change", (e) => {
          if (e.target.value) {
            curTerr = e.target.value;
            drawUH();
          }
        });
      }
      if (citySel) {
        citySel.addEventListener("change", (e) => {
          if (e.target.value) {
            curTerr = e.target.value;
            drawUH();
          }
        });
      }
    }
  }

  /* PESTAÑA 5: POR QUÉ UN DETECTOR DE EXCESO EN SALUD PÚBLICA */
  function renderVigilanciaEssay() {
    const host = document.getElementById("sec-vigilancia-essay");
    if (!host) return;
    host.innerHTML = `
      <div class="story-hero">
        <div style="font-size:11px;font-weight:800;letter-spacing:0.1em;text-transform:uppercase;color:#F5B349;">Inteligencia sanitaria · Vigilancia de mortalidad en tiempo real</div>
        <h2>¿Por qué el Perú necesita un detector automático de exceso de fallecidos en salud pública?</h2>
        <p>
          Los sistemas tradicionales vigilan enfermedades específicas (dengue, influenza, neumonía) y dependen de que el paciente acuda al establecimiento, se le tome una prueba de laboratorio y se notifique el caso. Cuando llega una amenaza sin diagnóstico explícito —como una ola de calor nocturna, un virus respiratorio no testeado o la saturación hospitalaria—, <strong>la vigilancia por enfermedad llega tarde o ciega</strong>. Un detector de exceso de mortalidad es <strong>agnóstico al diagnóstico</strong>: enciende la alerta en 48–72 horas y mide el resultado final que más importa: cuántas vidas se están perdiendo.
        </p>
      </div>

      <div class="story-grid">
        <article class="story-card is-teal">
          <div>
            <span class="badge b-teal">Estándar internacional</span>
            <h3 class="story-h" style="margin-top:8px;">Cómo lo usan Europa, EE.UU. y Reino Unido</h3>
            <p class="story-p">
              <strong>EuroMOMO</strong> (27 países europeos), el <strong>CDC Excess Deaths</strong> y la <strong>ONS británica</strong> publican curvas semanales de exceso por edad y territorio usando modelos Serfling/Farrington. En 2022–2024 detectaron olas de calor mortales y picos de influenza semanas antes de que cerraran los reportes hospitalarios. El Perú tiene una ventaja poco aprovechada: <strong>SINADEF publica cortes con solo 1 día de rezago</strong>.
            </p>
          </div>
          <span style="font-size:11.5px;font-weight:700;color:#0F766E;">Base técnica: Serfling/Farrington Quasi-Poisson + P-score/Z-score</span>
        </article>

        <article class="story-card is-amber">
          <div>
            <span class="badge b-amber">Lo que hoy falta desarrollar</span>
            <h3 class="story-h" style="margin-top:8px;">4 piezas para institucionalizarlo en MINSA / CDC</h3>
            <p class="story-p">
              1) <strong>Cortes diarios inmutables (SCD-2)</strong> con llave estable <code>entity_key</code> para corregir el rezago (nowcasting).<br/>
              2) <strong>Codificación automática CIE-10 Vol. 2 (UCOD)</strong> para dejar de analizar 67% de códigos basura.<br/>
              3) <strong>Tablero multifuente</strong> uniendo SINADEF + DGE (dengue/IRAG) + SENAMHI (calor nocturno) + INS (positividad viral).<br/>
              4) <strong>Gatillos operativos claros</strong> atados a presupuesto MEF y respuesta regional.
            </p>
          </div>
          <span style="font-size:11.5px;font-weight:700;color:#B4690E;">Este proyecto Open Source implementa las piezas 1, 2 y 3 hoy mismo</span>
        </article>

        <article class="story-card is-crimson">
          <div>
            <span class="badge b-red">Del dato a la acción</span>
            <h3 class="story-h" style="margin-top:8px;">Qué cambia cuando el MEF y MINSA miran exceso real</h3>
            <p class="story-p">
              Diciembre 2026 es el caso de libro: si solo miras la curva de casos de dengue, concentras presupuesto en vacunar de 6 a 20 años en Lima. Cuando miras el <strong>detector de exceso + UCOD + clima</strong>, ves de inmediato que el <strong>82% del exceso en Lima ocurre en mayores de 60 años</strong> por calor nocturno + influenza, mientras el dengue golpea jóvenes en Lambayeque y La Libertad. <strong>El detector orienta cada sol hacia donde realmente salva vidas.</strong>
            </p>
          </div>
          <a href="#bigquery" class="story-link">Ver arquitectura reproducible y repositorio GitHub ↓</a>
        </article>
      </div>

      <div class="card">
        <h3 class="chart-title">Propuesta de Protocolo Operativo de Alertas (de la anomalía estadística a la decisión sanitaria)</h3>
        <p class="chart-sub" style="margin-bottom:12px;">Cómo convertir las bandas estadísticas del monitor en acciones concretas para CDC/MINSA, DIRIS/GORE, EsSalud y MEF.</p>
        <div class="tbl-wrap">
          <table class="data-tbl">
            <thead>
              <tr>
                <th>Nivel de alerta</th>
                <th>Umbral estadístico</th>
                <th>Verificación obligatoria (24–48h)</th>
                <th>Respuesta operativa que se activa</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><span class="badge b-teal">VERDE · Basal</span></td>
                <td><code>Z &lt; 1.96</code></td>
                <td>Control rutinario de rezago urbano-rural y calidad CIE-10.</td>
                <td>Vigilancia pasiva, calibración de línea base y mantenimiento de stock crítico.</td>
              </tr>
              <tr>
                <td><span class="badge b-amber">ÁMBAR · Alerta 95%</span></td>
                <td><code>1.96 ≤ Z &lt; 2.58</code><br/><span style="font-size:11px;color:#78716C;">2 semanas seguidas</span></td>
                <td>1) Test de control negativo (violentas vs. naturales).<br/>2) Cruce por edad (6–20 vs. 60+), EESS vs. Domicilio y causas UCOD.</td>
                <td>Muestreo viral dirigido (INS), alerta a emergencias DIRIS/EsSalud, revisión de camas UVICLIN y alerta temprana SENAMHI.</td>
              </tr>
              <tr>
                <td><span class="badge b-red">ROJO · Anomalía 99%</span></td>
                <td><code>Z ≥ 2.58</code><br/><span style="font-size:11px;color:#78716C;">o salto WoW ≥ +20%</span></td>
                <td>Atribución rápida en 48h (Calor vs. Dengue vs. IRAG vs. Saturación EESS) por región y distrito.</td>
                <td><strong>Sala de crisis MINSA–EsSalud–GORE–MEF:</strong> triaje diferenciado, protección activa a mayores de 60+ en olas de calor, ampliación UVICLIN y reasignación presupuestal por resultado.</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  /* 03. TIPOLOGÍA PCM (9 tarjetas interactivas + curva + selector EESS/Domicilio) */
  function renderPcm(AUDIT, AN) {
    const host = document.getElementById("sec-pcm-body");
    const auditMap = Object.fromEntries(AUDIT.by_pcm.map((p) => [p.tipologia, p]));
    const ax24 = AN.axes.from_2024;
    let sel = "A0";
    let lugar = "ALL";

    function draw() {
      const item = AN.by_pcm.find((p) => p.tipologia === sel) || AN.by_pcm[0];
      const au = auditMap[item.tipologia] || {};
      const r12 = item.summary[lugar].recent_12w;

      host.innerHTML = `
        <div class="pcm-grid">
          ${AN.by_pcm
            .map((p) => {
              const a = auditMap[p.tipologia] || {};
              const s = p.summary[lugar].recent_12w;
              return `<button type="button" class="pcm-card ${p.tipologia === sel ? "active" : ""}" data-pcm="${esc(p.tipologia)}">
                <div class="pcm-head">
                  <span class="pcm-code">${esc(p.tipologia)}</span>
                  ${flagBadge(s.z_window)}
                </div>
                <div class="pcm-desc">${esc(p.desc)}</div>
                <div class="pcm-stats">
                  <span>Exceso 12s: <strong>${fmtPct(s.p_score_pct, 1)}</strong></span>
                  <span>CIE-10: <strong>${a.pct_cie10 ?? "—"}%</strong></span>
                  <span>Domic.: <strong>${a.pct_domicilio ?? "—"}%</strong></span>
                </div>
              </button>`;
            })
            .join("")}
        </div>

        <div class="card">
          <div class="ctrl-row">
            <div>
              <h3 class="chart-title">Tipología PCM ${esc(item.tipologia)} — ${esc(item.desc)} (${LUGAR_LABELS[lugar]})</h3>
              <p class="chart-sub">
                ${au.distritos_con_datos || "—"}/${au.distritos_total || "—"} distritos · Últimas 12 sem.: <strong>${fmtInt(r12.observed)}</strong> obs. vs. ${fmtInt(r12.expected)} esp. (${fmtSigned(r12.excess)} · ${fmtPct(r12.p_score_pct, 1)} · Z=${r12.z_window}) · EESS: <strong>${fmtPct(item.summary.EESS.recent_12w.p_score_pct, 1)}</strong> · Domicilio: <strong>${fmtPct(item.summary.DOM.recent_12w.p_score_pct, 1)}</strong>
              </p>
            </div>
            <div style="display:flex;gap:8px;align-items:center;">
              <div class="pill-group">
                ${["ALL", "EESS", "DOM"]
                  .map((lk) => `<button type="button" class="pill-btn ${lugar === lk ? "active" : ""}" data-plg="${lk}">${LUGAR_LABELS[lk]}</button>`)
                  .join("")}
              </div>
              ${flagBadge(r12.z_window)}
            </div>
          </div>
          <div id="pcm-chart-host"></div>
        </div>`;

      renderWeeklyChart(document.getElementById("pcm-chart-host"), hydrateSeries(item.series[lugar], ax24), { height: 260 });
      host.querySelectorAll("[data-pcm]").forEach((b) =>
        b.addEventListener("click", () => {
          sel = b.dataset.pcm;
          draw();
        })
      );
      host.querySelectorAll("[data-plg]").forEach((b) =>
        b.addEventListener("click", () => {
          lugar = b.dataset.plg;
          draw();
        })
      );
    }
    draw();
  }

  /* 03. AUDITORÍA FORENSE */
  function renderAuditoria(AUDIT, DIFF) {
    const host = document.getElementById("sec-auditoria-body");
    const maxY = Math.max(...AUDIT.by_year.map((y) => y.n), 1);

    const yrBars = AUDIT.by_year
      .map((y) => {
        const pct = Math.round((100 * y.n) / maxY);
        const col =
          y.year === 2020 || y.year === 2021
            ? "#B91C1C"
            : y.year === 2023
              ? "#D97706"
              : y.year >= 2024
                ? "#0F766E"
                : "#78716C";
        const tag =
          y.year === 2020 || y.year === 2021
            ? "COVID"
            : y.year === 2023
              ? "Caída DNIe (−24.5%)"
              : y.year === 2026
                ? "Hasta 23 dic."
                : "";
        return `<div class="bar-row" style="grid-template-columns:52px minmax(0,1fr) 155px;">
          <strong>${y.year}</strong>
          <div class="bar-track" style="height:13px;"><div class="bar-fill" style="width:${pct}%;background:${col};"></div></div>
          <div style="font-size:12px;text-align:right;"><strong>${fmtInt(y.n)}</strong> <span style="color:#78716C;font-size:10.5px;">${tag}</span></div>
        </div>`;
      })
      .join("");

    const fieldBars = AUDIT.field_audit
      .map((f) => {
        const col = f.complete_pct >= 98 ? "#0F766E" : f.complete_pct >= 80 ? "#D97706" : "#B91C1C";
        return `<div class="bar-row">
          <span>${esc(f.label)}</span>
          <div class="bar-track"><div class="bar-fill" style="width:${f.complete_pct}%;background:${col};"></div></div>
          <strong style="text-align:right;color:${col};">${f.complete_pct.toFixed(1)}%</strong>
        </div>`;
      })
      .join("");

    const tail = AUDIT.tail_truncation.daily || [];
    const tw = 560, th = 155, tpl = 40, tpr = 12, tpt = 14, tpb = 24;
    const tcw = tw - tpl - tpr, tch = th - tpt - tpb;
    const tMax = Math.max(...tail.map((d) => d.n), 10) * 1.1;
    const tx = (i) => tpl + (i / Math.max(1, tail.length - 1)) * tcw;
    const ty = (v) => tpt + tch - (v / tMax) * tch;
    const tPts = tail.map((d, i) => `${tx(i).toFixed(1)},${ty(d.n).toFixed(1)}`).join(" ");
    const refY = ty(AUDIT.tail_truncation.ref_daily_mean_days_60_20);

    host.innerHTML = `
      <!-- HALLAZGO VIVO DÍA A DÍA (24 -> 25 DIC 2026 · LLAVE ENTITY_KEY) -->
      <div class="card" style="margin-bottom:18px;border-top:4px solid #0F766E;">
        <div class="ctrl-row">
          <div>
            <h3 class="chart-title">Auditoría viva día a día: por qué creamos la llave inmutable <code>entity_key</code></h3>
            <p class="chart-sub">Al comparar dos cortes consecutivos reales de REUNIS (<code>24 dic.</code> vs. <code>25 dic. 2026</code>), probamos que la columna <code>N</code> NO es un ID fijo sino un contador de fila que se renumera al insertarse fallecidos antiguos.</p>
          </div>
          <span class="badge b-teal">SCD-2 · BigQuery + DuckDB</span>
        </div>
        <div class="grid-4" style="margin-bottom:10px;">
          <div style="background:#FAF7F6;border:1px solid #E7E2DE;border-radius:10px;padding:9px 11px;">
            <div style="font-size:10px;font-weight:800;color:#B91C1C;text-transform:uppercase;">Renumeración de N en 24h</div>
            <div style="font-family:var(--serif);font-size:20px;font-weight:700;color:#B91C1C;">309,154 filas</div>
            <div style="font-size:11px;color:#57534E;">Mismas personas corridas desde 2017</div>
          </div>
          <div style="background:#FAF7F6;border:1px solid #E7E2DE;border-radius:10px;padding:9px 11px;">
            <div style="font-size:10px;font-weight:800;color:#0F766E;text-transform:uppercase;">Altas reales (25 dic.)</div>
            <div style="font-family:var(--serif);font-size:20px;font-weight:700;color:#0F766E;">1,365 NEW</div>
            <div style="font-size:11px;color:#57534E;">910 de 2026 · mediana rezago 2.0 días</div>
          </div>
          <div style="background:#FAF7F6;border:1px solid #E7E2DE;border-radius:10px;padding:9px 11px;">
            <div style="font-size:10px;font-weight:800;color:#B4690E;text-transform:uppercase;">Mutaciones reales (entity_key)</div>
            <div style="font-family:var(--serif);font-size:20px;font-weight:700;color:#B4690E;">343 MUTATED</div>
            <div style="font-size:11px;color:#57534E;">Elimina 99.9% de falsas mutaciones</div>
          </div>
          <div style="background:#FAF7F6;border:1px solid #E7E2DE;border-radius:10px;padding:9px 11px;">
            <div style="font-size:10px;font-weight:800;color:#3B0E1D;text-transform:uppercase;">Desaparecidos (25 dic.)</div>
            <div style="font-family:var(--serif);font-size:20px;font-weight:700;color:#3B0E1D;">459 DISAPP.</div>
            <div style="font-size:11px;color:#57534E;">6 de 2026 + 453 reediciones 2017–25</div>
          </div>
        </div>
        <p style="margin:0;font-size:12px;color:#57534E;line-height:1.5;">
          <strong>Ejemplo real detectado hoy:</strong> en el corte del 25 de diciembre, un registro histórico de 2017 en Amazonas cambió de <code>I99X (FALLA MULTIORGANICA)</code> a <code>F523 (DISFUNCIÓN ORGÁSMICA)</code> — un error de recodificación automática en origen que pasa inadvertido si no se conservan snapshots diarios inmutables.
        </p>
      </div>

      <div class="flag-grid">
        ${AUDIT.red_flags
          .map(
            (rf) => `<article class="flag-card sev-${esc(rf.severity)}">
              <span class="badge ${rf.severity === "CRITICO" ? "b-red" : rf.severity === "ALTO" ? "b-amber" : "b-blue"}">${esc(rf.severity)}</span>
              <div class="flag-title">${esc(rf.title)}</div>
              <p class="flag-detail">${esc(rf.detail)}</p>
            </article>`
          )
          .join("")}
      </div>

      <div class="grid-2" style="margin-bottom:18px;">
        <div class="card">
          <h3 class="chart-title">Volumen anual SINADEF (2017–2026)</h3>
          <p class="chart-sub" style="margin-bottom:14px;">Muestra el ramp-up 2017–18, el choque COVID 2020–21 y el quiebre de cobertura DNIe en 2023.</p>
          ${yrBars}
        </div>
        <div class="card">
          <h3 class="chart-title">Completitud por campo (n = ${fmtInt(AUDIT.overview.total_rows)})</h3>
          <p class="chart-sub" style="margin-bottom:14px;">Porcentaje de registros válidos (excluyendo nulos, <code>SIN REGISTRO</code> e <code>IGNORADO</code>).</p>
          ${fieldBars}
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <h3 class="chart-title">Pulso diario reciente (últimos 60 días del corte REUNIS)</h3>
          <p class="chart-sub" style="margin-bottom:10px;">
            Promedio días −60 a −20: <strong>${AUDIT.tail_truncation.ref_daily_mean_days_60_20}/día</strong> · Últimos 14 días: <strong>${AUDIT.tail_truncation.last_14_daily_mean}/día</strong> (${fmtPct(AUDIT.tail_truncation.tail_drop_pct, 1)}).
          </p>
          <svg viewBox="0 0 ${tw} ${th}" class="chart-svg" aria-label="Curva diaria de los últimos 60 días">
            <line x1="${tpl}" x2="${tw - tpr}" y1="${refY.toFixed(1)}" y2="${refY.toFixed(1)}" stroke="#0F766E" stroke-dasharray="4,3" stroke-width="1.3" />
            <polyline fill="none" stroke="#3B0E1D" stroke-width="2" points="${tPts}" />
            <text x="${tpl - 5}" y="${(tpt + 5).toFixed(1)}" text-anchor="end" font-size="9.5" fill="#78716C">${fmtInt(tMax)}</text>
            <text x="${tpl - 5}" y="${(tpt + tch).toFixed(1)}" text-anchor="end" font-size="9.5" fill="#78716C">0</text>
            <text x="${tpl}" y="${th - 6}" font-size="9.5" fill="#57534E">${tail[0]?.date || ""}</text>
            <text x="${tw - tpr}" y="${th - 6}" text-anchor="end" font-size="9.5" font-weight="700" fill="#B91C1C">${tail[tail.length - 1]?.date || ""}</text>
          </svg>
        </div>
        <div class="card">
          <h3 class="chart-title">Puente geográfico RENIEC → INEI → Tipología PCM</h3>
          <p class="chart-sub" style="margin-bottom:10px;">Resolución del descalce entre el UBIGEO RENIEC de SINADEF y el UBIGEO INEI oficial de la PCM.</p>
          <div class="tbl-wrap">
            <table class="data-tbl">
              <thead><tr><th>Método de emparejamiento</th><th class="num">Registros</th><th class="num">% del total</th></tr></thead>
              <tbody>
                ${AUDIT.geo_match
                  .map((g) => `<tr><td><code>${esc(g.method)}</code></td><td class="num">${fmtInt(g.n)}</td><td class="num"><strong>${g.pct}%</strong></td></tr>`)
                  .join("")}
              </tbody>
            </table>
          </div>
          <p style="margin:10px 0 0;font-size:12px;color:#57534E;">
            <strong>Huellas clínicas idénticas:</strong> ${fmtInt(AUDIT.overview.duplicate_fingerprints)} (${AUDIT.overview.duplicate_fingerprint_pct}%).
          </p>
        </div>
      </div>

      ${DIFF ? `
      <div class="card" style="margin-top:18px;border-top:4px solid #3B0E1D;">
        <div class="ctrl-row">
          <div>
            <h3 class="chart-title">Prueba empírica entre cortes reales: 22 dic. 2025 vs. 24 dic. 2026</h3>
            <p class="chart-sub">Ventana compartida exacta (${esc(DIFF.meta.shared_window)}): <strong>${fmtInt(DIFF.summary.n_cut_2025)}</strong> vs. <strong>${fmtInt(DIFF.summary.n_cut_2026)}</strong> registros (neto <strong>${fmtSigned(DIFF.summary.net_delta)}</strong> · <strong>${fmtInt(DIFF.summary.mutated_clinical_fields)}</strong> mutaciones clínicas · <strong>${fmtInt(DIFF.summary.disappeared_core)}</strong> huellas ausentes).</p>
          </div>
          <span class="badge b-red">Evidencia multi-corte</span>
        </div>
        <div class="grid-2">
          <div>
            <div style="font-size:12px;font-weight:800;color:#3B0E1D;margin-bottom:8px;">Rezago real en 2025 (cuánto crecieron los meses 1 año después)</div>
            ${DIFF.months_2025.slice(-6).map((m) => {
              const w = Math.min(100, Math.round((m.lag_growth_pct / 8.0) * 100));
              const col = m.lag_growth_pct >= 5 ? "#B91C1C" : m.lag_growth_pct >= 1.8 ? "#D97706" : "#0F766E";
              return `<div class="bar-row" style="grid-template-columns:72px minmax(0,1fr) 115px;">
                <strong>2025-${String(m.month).padStart(2, "0")}</strong>
                <div class="bar-track"><div class="bar-fill" style="width:${w}%;background:${col};"></div></div>
                <span style="text-align:right;font-size:12px;"><strong style="color:${col};">+${m.lag_growth_pct}%</strong> (${fmtSigned(m.net_added)})</span>
              </div>`;
            }).join("")}
            <p style="margin:8px 0 0;font-size:11.5px;color:#57534E;">
              <strong>Efecto certificado manual:</strong> en <code>CDEF GRAL MANUAL</code> el <strong>${DIFF.by_cdef.find((c) => c.tipo_cdef.includes("MANUAL"))?.missing_pct ?? 1.88}%</strong> cambió o desapareció, frente a solo <strong>${DIFF.by_cdef.find((c) => c.tipo_cdef.includes("LINEA"))?.missing_pct ?? 0.13}%</strong> en certificados en línea (<strong>14.5×</strong> mayor inestabilidad).
            </p>
          </div>
          <div>
            <div style="font-size:12px;font-weight:800;color:#3B0E1D;margin-bottom:8px;">Gradiente urbano-rural del rezago tardío por Tipología PCM</div>
            ${DIFF.by_pcm.map((p) => {
              const w = Math.min(100, Math.round((p.late_pct / 1.15) * 100));
              const col = p.late_pct >= 0.7 ? "#B91C1C" : p.late_pct >= 0.3 ? "#D97706" : "#0F766E";
              return `<div class="bar-row" style="grid-template-columns:50px minmax(0,1fr) 118px;">
                <strong>${esc(p.tipologia)}</strong>
                <div class="bar-track"><div class="bar-fill" style="width:${w}%;background:${col};"></div></div>
                <span style="text-align:right;font-size:12px;"><strong style="color:${col};">${p.late_pct}%</strong> (${fmtInt(p.late_appeared)})</span>
              </div>`;
            }).join("")}
            <p style="margin:8px 0 0;font-size:11.5px;color:#57534E;">
              El rezago tardío salta <strong>13.4×</strong> entre Lima Metropolitana (<strong>A0: 0.08%</strong>) y distritos rurales dispersos (<strong>B3: 1.07%</strong>).
            </p>
          </div>
        </div>
      </div>` : ""}`;
  }

  /* 04. DISTRITOS Y CIE-10 */
  function renderDistritos(AN) {
    const host = document.getElementById("sec-distritos-body");
    document.getElementById("dist-lead").innerHTML =
      `Ventana auditada: <strong>${esc(AN.meta.anomaly_window)}</strong> (12 semanas completas) frente a las mismas semanas ISO de 2024–2025.`;

    let q = "";
    let pcmF = "ALL";
    const tipos = ["ALL", ...AN.by_pcm.map((p) => p.tipologia)];

    function draw() {
      const rows = AN.top_districts.filter((d) => {
        if (pcmF !== "ALL" && d.tipologia !== pcmF) return false;
        if (q && !`${d.dep} ${d.dist} ${d.ubigeo}`.toLowerCase().includes(q.toLowerCase())) return false;
        return true;
      });
      const cieMax = Math.max(...AN.cie_compare.map((c) => Math.max(c.n_2025, c.n_2026)), 1);

      host.innerHTML = `
        <div class="split-2">
          <div class="card">
            <div class="filter-bar">
              <input type="search" id="dist-q" class="search-input" placeholder="Buscar distrito o región…" value="${esc(q)}" />
              <select id="dist-pcm" class="select-input">
                ${tipos.map((t) => `<option value="${esc(t)}" ${t === pcmF ? "selected" : ""}>${t === "ALL" ? "Todas las tipologías PCM" : "Tipología " + t}</option>`).join("")}
              </select>
            </div>
            <div class="tbl-wrap">
              <table class="data-tbl">
                <thead>
                  <tr>
                    <th>Distrito (Región)</th>
                    <th>PCM</th>
                    <th class="num">Obs. 12s</th>
                    <th class="num">Exceso</th>
                    <th class="num">P-score</th>
                    <th class="num">% Dom.</th>
                    <th class="num">Z</th>
                    <th>Estado</th>
                  </tr>
                </thead>
                <tbody>
                  ${rows
                    .map(
                      (r) => `<tr>
                        <td><strong>${esc(r.dist)}</strong> <span style="color:#78716C;font-size:11px;">(${esc(r.dep)})</span></td>
                        <td><span class="badge b-gray">${esc(r.tipologia)}</span></td>
                        <td class="num">${fmtInt(r.obs)}</td>
                        <td class="num"><strong>${fmtSigned(r.excess)}</strong></td>
                        <td class="num">${fmtPct(r.p_score, 1)}</td>
                        <td class="num">${r.pct_dom}%</td>
                        <td class="num"><strong>${r.z_score}</strong></td>
                        <td>${flagBadge(r.z_score)}</td>
                      </tr>`
                    )
                    .join("")}
                </tbody>
              </table>
            </div>
          </div>

          <div class="card">
            <h3 class="chart-title">Capítulos CIE-10 (2026 vs. 2025 YTD)</h3>
            <p class="chart-sub" style="margin-bottom:14px;">Solo registros con código CIE-10 válido en Causa A (84.9% en 2026).</p>
            ${AN.cie_compare
              .map((c) => {
                const w26 = Math.round((100 * c.n_2026) / cieMax);
                const col = c.delta_pct >= 8 ? "#B91C1C" : c.delta_pct >= 3 ? "#D97706" : "#0F766E";
                return `<div style="margin-bottom:11px;">
                  <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:3px;">
                    <span><strong>${esc(c.label)}</strong></span>
                    <span style="color:${col};font-weight:800;">${fmtInt(c.n_2026)} (${fmtPct(c.delta_pct, 1)})</span>
                  </div>
                  <div class="bar-track"><div class="bar-fill" style="width:${w26}%;background:${col};"></div></div>
                </div>`;
              })
              .join("")}
          </div>
        </div>`;

      document.getElementById("dist-q").addEventListener("input", (e) => {
        q = e.target.value;
        draw();
      });
      document.getElementById("dist-pcm").addEventListener("change", (e) => {
        pcmF = e.target.value;
        draw();
      });
    }
    draw();
  }

  /* 05. BIGQUERY SCD-2 */
  function renderBigQuery(AUDIT) {
    const host = document.getElementById("sec-bigquery-body");
    const log = AUDIT.daily_log[0] || {};
    host.innerHTML = `
      <div class="bq-flow">
        <div class="bq-step">
          <div class="bq-num">Paso 01 · Captura diaria</div>
          <h3 class="bq-h">REUNIS → GitHub Actions (06:00 PET)</h3>
          <p class="bq-p">Descarga el ZIP oficial de <code>files.minsa.gob.pe</code> (37 cols, 1 día de rezago; respaldo <code>datosabiertos.gob.pe</code>), calcula la huella <code>SHA-256</code> y carga la partición diaria en <code>raw_sinadef_snapshots</code>.</p>
        </div>
        <div class="bq-step">
          <div class="bq-num">Paso 02 · Puente PCM</div>
          <h3 class="bq-h">RENIEC → INEI → RVM 001-2025</h3>
          <p class="bq-p">Extrae los 6 dígitos RENIEC de <code>COD_UBIGEO_DOMICILIO</code>, los cruza con los 1,891 distritos oficiales de la PCM y separa <code>LIMA METROPOLITANA</code> (43 dist. / 4 DIRIS) de <code>LIMA PROVINCIAS</code>.</p>
        </div>
        <div class="bq-step">
          <div class="bq-num">Paso 03 · MERGE SCD-2</div>
          <h3 class="bq-h">Desaparecidos y rezagos</h3>
          <p class="bq-p"><code>sinadef_consolidado</code> marca <code>ACTIVE</code>, <code>DISAPPEARED</code> (sin borrar el dato), <code>REAPPEARED</code> y <code>MUTATED</code>, y mide <code>reporting_delay_days</code> por certificado.</p>
        </div>
        <div class="bq-step">
          <div class="bq-num">Paso 04 · Vigilancia viva</div>
          <h3 class="bq-h">Triángulo de rezago y alertas</h3>
          <p class="bq-p">Vistas BigQuery y modelo Serfling/Farrington publican alertas semanales por 26 Regiones, Urbanidad PCM, DIRIS Lima, EESS vs. Domicilio y Región × Edad.</p>
        </div>
      </div>

      <div class="grid-2">
        <div class="bq-step">
          <div class="bq-num">Activación inmediata en tu GCP BigQuery</div>
          <pre class="bq-code"># 1. Cargar dimensión oficial PCM (1,891 distritos)
python src/build_pcm_dim.py

# 2. Ejecutar ingesta diaria + MERGE SCD-2 en BigQuery
python src/ingest_sinadef.py \\
  --target bigquery \\
  --project TU_PROYECTO_GCP \\
  --dataset sinadef_vigilancia

# 3. Subir tabla curada UCOD OMS Vol. 2 (2024–2026, ~490k defunciones)
python src/build_ucod_2024_2026.py \\
  --target bigquery \\
  --project TU_PROYECTO_GCP \\
  --dataset sinadef_vigilancia

# 4. GitHub Actions (.github/workflows/daily_sinadef_bq.yml)
# Configura secrets: GCP_PROJECT_ID y GCP_SA_KEY</pre>
        </div>
        <div class="bq-step">
          <div class="bq-num">Última corrida registrada en bitácora local (sinadef_daily_audit_log)</div>
          <ul style="margin:10px 0 0;padding-left:18px;font-size:13px;line-height:1.7;color:rgba(255,248,245,0.88);">
            <li>Fecha de snapshot: <strong>${esc(log.snapshot_date)}</strong> (<code>${esc(log.source_filename)}</code>)</li>
            <li>Registros crudos cargados: <strong>${fmtInt(log.raw_row_count)}</strong> (100% llaves N únicas)</li>
            <li>Fecha máxima de defunción: <strong>${esc(log.max_fecha_defuncion)}</strong> (rezago: <strong>${log.publication_lag_days} día</strong>)</li>
            <li>Emparejamiento a Tipología PCM (Perú): <strong>${log.pct_ubigeo_matched_peru}%</strong></li>
            <li>Código CIE-10 válido en Causa A: <strong>${log.pct_cie10_a_valid}%</strong></li>
          </ul>
        </div>
      </div>`;
  }

  function initTabs() {
    const validTabs = ["monitor", "estallido", "causas", "auditoria", "vigilancia"];
    const aliasMap = {
      lienzo: "monitor",
      matriz: "monitor",
      pcm: "monitor",
      distritos: "monitor",
      atribucion: "estallido",
      bigquery: "vigilancia",
    };

    function activateTab(rawId, scrollAnchor = null) {
      const targetTab = validTabs.includes(rawId) ? rawId : aliasMap[rawId] || "monitor";
      document.querySelectorAll(".tab-panel").forEach((p) => p.classList.toggle("active", p.id === `tab-${targetTab}`));
      document.querySelectorAll("[data-main-tab]").forEach((b) => {
        const isAct = b.dataset.mainTab === targetTab;
        b.classList.toggle("active", isAct);
        b.setAttribute("aria-selected", isAct ? "true" : "false");
      });
      if (history.replaceState) {
        history.replaceState(null, "", `#${targetTab}`);
      }
      if (scrollAnchor) {
        setTimeout(() => document.getElementById(scrollAnchor)?.scrollIntoView({ behavior: "smooth", block: "start" }), 40);
      } else {
        window.scrollTo({ top: 0, behavior: "instant" });
      }
    }

    document.addEventListener("click", (e) => {
      const tabBtn = e.target.closest("[data-main-tab]");
      if (tabBtn) {
        e.preventDefault();
        activateTab(tabBtn.dataset.mainTab);
        return;
      }
      const jumpBtn = e.target.closest("[data-tab-jump]");
      if (jumpBtn) {
        e.preventDefault();
        activateTab(jumpBtn.dataset.tabJump);
        return;
      }
    });

    const initialHash = (window.location.hash || "#monitor").replace("#", "").trim().toLowerCase();
    const anchorIfAlias = aliasMap[initialHash] ? initialHash : null;
    activateTab(initialHash || "monitor", anchorIfAlias);
  }

  async function init() {
    const [aResp, anResp, dResp, atResp, ucResp, uhResp] = await Promise.all([
      fetch("data/sinadef_audit.json?v=20261225k", { cache: "no-store" }),
      fetch("data/sinadef_analytics.json?v=20261225k", { cache: "no-store" }),
      fetch("data/sinadef_diff_2025_2026.json?v=20261225k", { cache: "no-store" }).catch(() => null),
      fetch("data/sinadef_attribution.json?v=20261225k", { cache: "no-store" }).catch(() => null),
      fetch("data/sinadef_cie10_ucod.json?v=20261225k", { cache: "no-store" }).catch(() => null),
      fetch("data/sinadef_ucod_history.json?v=20261225k", { cache: "no-store" }).catch(() => null),
    ]);
    const AUDIT = await aResp.json();
    const AN = await anResp.json();
    const DIFF = dResp && dResp.ok ? await dResp.json() : null;
    const ATTR = atResp && atResp.ok ? await atResp.json() : null;
    const UCOD = ucResp && ucResp.ok ? await ucResp.json() : null;
    const UHIST = uhResp && uhResp.ok ? await uhResp.json() : null;

    renderHero(AUDIT, AN);
    renderAnomalias(AN);
    renderEstallido(ATTR);
    renderCausas(UCOD, UHIST);
    renderPcm(AUDIT, AN);
    renderAuditoria(AUDIT, DIFF);
    renderDistritos(AN);
    renderVigilanciaEssay();
    renderBigQuery(AUDIT);
    initTabs();
  }

  init().catch((err) => {
    console.error("[sinadef]", err);
    const el = document.getElementById("hero-chart-card");
    if (el) el.innerHTML = `<div class="loading-box">Error cargando JSON: ${esc(err.message)}</div>`;
  });
})();
