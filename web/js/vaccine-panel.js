/* ============================================================================
   Pestaña "Vacunación (TAK-003 / Qdenga)" — Datos reales REUNIS 20/12/2026
   y Simulador interactivo basado EXCLUSIVAMENTE en la matriz verificada (#97):
   - TIDES 54m / 4.5 años (Tricou et al. 2024; EMA EPAR Tabla 4)
   - Caída interanual Año 1–3 (DEN-301 Tabla 5, #94/#97)
   - 1.ª dosis en brote agudo 14–89d (Ranzani et al. 2025; Petri et al. 2024)
   - Fracción demográfica real 6–20a (23.95% Perú; propia por distrito)
   ============================================================================ */

window.DengueVaccinePanel = (function () {
  const nf = new Intl.NumberFormat("es-PE");
  const PERU_F_6_20 = 0.2395; // 8,298,030 / 34,644,046 (poblacion_distrital_2026.csv)

  // Matriz verificada TIDES 54 meses / 4.5 años (Tricou 2024; EMA EPAR Tabla 4, #97)
  // Donde evidencia no demuestra protección (DENV-3/4 seroneg., DENV-4 hosp.) se usa 0% neutral.
  const VE_TIDES_54M = {
    DENV1: { pos: { vcd: 56.1, hosp: 66.8 }, neg: { vcd: 45.4, hosp: 78.4 } },
    DENV2: { pos: { vcd: 80.4, hosp: 95.8 }, neg: { vcd: 88.1, hosp: 100.0 } },
    DENV3: { pos: { vcd: 52.3, hosp: 74.0 }, neg: { vcd: 0.0, hosp: 0.0 } },
    DENV4: { pos: { vcd: 70.6, hosp: 0.0 }, neg: { vcd: 0.0, hosp: 0.0 } },
  };

  // Factores relativos Año 1–3 citados en #97 (DEN-301 Tabla 5, #94)
  const HORIZON_FACTOR = {
    y1: { label: "2 dosis — Año 1", vcd: 1.0, hosp: 1.0 },
    y2: { label: "2 dosis — Año 2", vcd: 0.70, hosp: 0.80 },
    y3: { label: "2 dosis — Año 3", vcd: 0.56, hosp: 0.74 },
    tides45: { label: "Acumulado 4.5 años (TIDES)", vcd: 1.0, hosp: 1.0 },
    acute_d1: { label: "Brote actual (14–89 d post D1)", vcd: 1.0, hosp: 1.0 },
  };

  // 1.ª dosis (14–89 d post D1): Ranzani et al. 2025 (DENV-1/2), Petri et al. 2024 (DENV-3 = 0%)
  const VE_1D = {
    DENV1: { vcd: 50.2, hosp: 67.5 },
    DENV2: { vcd: 50.2, hosp: 67.5 },
    DENV3: { vcd: 0.0, hosp: 0.0 },
    DENV4: { vcd: 0.0, hosp: 0.0 },
  };

  const HIGH_SEROPREV_DEPS = new Set([
    "LORETO", "UCAYALI", "PIURA", "TUMBES", "SAN MARTIN", "MADRE DE DIOS",
  ]);
  const LOW_SEROPREV_DEPS = new Set([
    "LIMA", "CALLAO", "ICA", "AREQUIPA", "MOQUEGUA", "TACNA",
  ]);

  const VACCINE_REFS = [
    { label: "Tricou et al. (2024) — Lancet Global Health: TIDES 4.5 años por serotipo", url: "https://doi.org/10.1016/S2214-109X(23)00522-3" },
    { label: "Ranzani et al. (2025) — Lancet Infect. Dis.: efectividad 1 dosis TAK-003 (São Paulo)", url: "https://doi.org/10.1016/S1473-3099(25)00382-2" },
    { label: "Petri et al. (2024) — Vaccine: eficacia temprana post 1.ª dosis (DEN-301)", url: "https://doi.org/10.1016/j.vaccine.2024.126309" },
    { label: "EMA EPAR — Qdenga Product Information (Secc. 5.1, Tabla 4)", url: "https://www.ema.europa.eu/en/documents/product-information/qdenga-epar-product-information_en.pdf" },
    { label: "Imperial College Model (2025) — Nature Medicine: impacto poblacional TAK-003", url: "https://doi.org/10.1038/s41591-025-03771-y" },
    { label: "ten Bosch et al. (2018) — PLoS Pathog.: 84–88% transmisión desde inaparentes", url: "https://doi.org/10.1371/journal.ppat.1006965" },
    { label: "REUNIS MINSA — Tablero oficial de vacunación dengue (corte 20/12/2026)", url: "https://www.minsa.gob.pe/reunis/?op=2&niv=9&tbl=6" },
  ];

  // Estado local del simulador y tabla cruzada
  const simState = {
    lastScopeKey: null,
    horizon: "acute_d1",
    serotype: "DENV3",
    seroprevPct: 40,
    cobD1Pct: 23,
    cobD2Pct: 10,
    tableView: "lima43", // "lima43" | "priorizados" | "unvac"
    prioSort: "brecha_d2", // "brecha_d2" | "casos" | "cob_d1" | "cob_d2"
  };

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function defaultSeroprevForScope(scopeKey, dep) {
    if (scopeKey === "PERU") return 40;
    if (scopeKey === "METRO:LIMA" || scopeKey === "METRO:LIMA_CALLAO") return 20;
    if (HIGH_SEROPREV_DEPS.has(dep)) return 65;
    if (LOW_SEROPREV_DEPS.has(dep)) return 20;
    return 40;
  }

  function resolveVaccineScope(vaccinesData, activeKey, forecastScopeData) {
    if (!vaccinesData) return null;
    const nat = vaccinesData.national;
    const lm = vaccinesData.lima_metro;

    if (!activeKey || activeKey === "PERU") {
      return {
        kind: "national",
        key: "PERU",
        label: "Perú (88 distritos priorizados)",
        dep: "",
        priorizado: true,
        f6_20: PERU_F_6_20,
        stats: nat,
        meta_d1: nat.meta_d1,
        vigente_d1: nat.vigente_d1,
        vigente_d2: nat.vigente_d2,
        acum_d1: nat.acum_d1,
        acum_d2: nat.acum_d2,
        pob_6_20: nat.pob_6_20_est,
        cob_meta_d1_pct: nat.cob_meta_d1_pct,
        cob_meta_d2_pct: nat.cob_meta_d2_pct,
        cob_pob_d1_pct: nat.cob_pob_d1_pct,
        cob_pob_d2_pct: nat.cob_pob_d2_pct,
        brecha_d2_neta: nat.brecha_d2_neta,
        d1_ritmo_14d: nat.d1_ritmo_14d,
        d2_ritmo_14d: nat.d2_ritmo_14d,
        meta_cob_pct: nat.pob_6_20_est > 0 ? Math.min(95, (nat.meta_d1 / nat.pob_6_20_est) * 100) : 26,
      };
    }

    if (activeKey === "METRO:LIMA" || activeKey === "METRO:LIMA_CALLAO") {
      return {
        kind: "metro",
        key: activeKey,
        label: activeKey === "METRO:LIMA" ? "Lima Metropolitana (43 distritos)" : "Lima Metropolitana + Callao",
        dep: "LIMA",
        priorizado: true,
        f6_20: 0.219,
        stats: lm,
        meta_d1: lm.meta_d1,
        vigente_d1: lm.vigente_d1,
        vigente_d2: lm.vigente_d2,
        acum_d1: lm.vigente_d1,
        acum_d2: lm.vigente_d2,
        pob_6_20: lm.pob_6_20_total_43,
        pob_6_20_prior: lm.pob_6_20_priorizados,
        cob_meta_d1_pct: lm.cob_meta_d1_pct,
        cob_meta_d2_pct: lm.cob_meta_d2_pct,
        cob_pob_d1_pct: lm.cob_pob_43_d1_pct,
        cob_pob_d2_pct: lm.pob_6_20_total_43 > 0 ? (lm.vigente_d2 / lm.pob_6_20_total_43) * 100 : 0,
        cob_pob_prior_d1_pct: lm.cob_pob_prior_d1_pct,
        cob_pob_prior_d2_pct: lm.cob_pob_prior_d2_pct,
        brecha_d2_neta: vaccinesData.regions?.["LIMA METROPOLITANA"]?.brecha_d2_neta ?? 244,
        meta_cob_pct: lm.pob_6_20_total_43 > 0 ? Math.min(95, (lm.meta_d1 / lm.pob_6_20_total_43) * 100) : 9,
      };
    }

    if (activeKey.startsWith("DEP:")) {
      const dep = activeKey.slice(4);
      const reg = vaccinesData.regions?.[dep] || (dep === "LIMA" ? vaccinesData.regions?.["LIMA METROPOLITANA"] : null);
      if (!reg) {
        return {
          kind: "unvac_region",
          key: activeKey,
          label: dep,
          dep,
          priorizado: false,
          f6_20: PERU_F_6_20,
          casos_2026: forecastScopeData?.total_cases_2026 || 0,
          rt_current: forecastScopeData?.rt_current || null,
          cob_pob_d1_pct: 0,
          cob_pob_d2_pct: 0,
          meta_cob_pct: 30,
        };
      }
      return {
        kind: "region",
        key: activeKey,
        label: `${dep} (${reg.distritos_priorizados} dist. priorizados)`,
        dep,
        priorizado: true,
        f6_20: PERU_F_6_20,
        stats: reg,
        meta_d1: reg.meta_d1,
        vigente_d1: reg.vigente_d1,
        vigente_d2: reg.vigente_d2,
        acum_d1: reg.acum_d1,
        acum_d2: reg.acum_d2,
        pob_6_20: reg.pob_6_20_est,
        cob_meta_d1_pct: reg.cob_meta_d1_pct,
        cob_meta_d2_pct: reg.cob_meta_d2_pct,
        cob_pob_d1_pct: reg.cob_pob_d1_pct,
        cob_pob_d2_pct: reg.cob_pob_d2_pct,
        brecha_d2_neta: reg.brecha_d2_neta,
        meta_cob_pct: reg.pob_6_20_est > 0 ? Math.min(95, (reg.meta_d1 / reg.pob_6_20_est) * 100) : 30,
      };
    }

    if (activeKey.startsWith("UBI:")) {
      const ubi = activeKey.slice(4);
      const d = vaccinesData.districts?.[ubi];
      if (d) {
        return {
          kind: "district",
          key: activeKey,
          label: `${d.distrito} (${d.departamento})`,
          dep: d.departamento,
          priorizado: true,
          f6_20: d.pob_total > 0 ? d.pob_6_20_est / d.pob_total : PERU_F_6_20,
          stats: d,
          meta_d1: d.meta_d1,
          vigente_d1: d.vigente_d1,
          vigente_d2: d.vigente_d2,
          historico_d1: d.historico_d1,
          historico_d2: d.historico_d2,
          acum_d1: d.acum_d1,
          acum_d2: d.acum_d2,
          pob_6_20: d.pob_6_20_est,
          pob_total: d.pob_total,
          cob_meta_d1_pct: d.cob_meta_d1_pct,
          cob_meta_d2_pct: d.cob_meta_d2_pct,
          cob_pob_d1_pct: d.cob_pob_d1_pct,
          cob_pob_d2_pct: d.cob_pob_d2_pct,
          brecha_d2_neta: d.brecha_d2_neta,
          d1_ritmo_14d: d.d1_ritmo_14d,
          d2_ritmo_14d: d.d2_ritmo_14d,
          alerta_d2_mayor_d1: d.alerta_d2_mayor_d1,
          supera_meta_d1: d.supera_meta_d1,
          casos_2026: d.casos_2026,
          casos_se48: d.casos_se48,
          rt_current: d.rt_current,
          series_se: d.series_se,
          meta_cob_pct: d.pob_6_20_est > 0 ? Math.min(95, (d.meta_d1 / d.pob_6_20_est) * 100) : 30,
        };
      }
      const l43 = lm?.distritos_43?.find((x) => x.ubigeo === ubi);
      const unvac = vaccinesData.top_unvaccinated_outbreaks?.find((x) => x.ubigeo === ubi);
      const dep = forecastScopeData?.departamento || unvac?.departamento || (ubi.startsWith("1501") ? "LIMA" : "");
      return {
        kind: "unvac_district",
        key: activeKey,
        label: forecastScopeData?.label || l43?.distrito || unvac?.distrito || ubi,
        dep,
        ubigeo: ubi,
        priorizado: false,
        f6_20: PERU_F_6_20,
        casos_2026: l43?.casos_2026 ?? unvac?.casos_2026 ?? forecastScopeData?.total_cases_2026 ?? 0,
        casos_se48: l43?.casos_se48 ?? unvac?.casos_se48 ?? forecastScopeData?.se48_cases ?? 0,
        rt_current: l43?.rt_current ?? unvac?.rt_current ?? forecastScopeData?.rt_current ?? null,
        cob_pob_d1_pct: 0,
        cob_pob_d2_pct: 0,
        meta_cob_pct: 30,
      };
    }

    return null;
  }

  function computeTak003Impact(horizon, serotype, seroprevPct, cobD1Pct, cobD2Pct, f6_20) {
    const s = Math.max(0, Math.min(1, seroprevPct / 100));
    const c1 = Math.max(0, Math.min(1, cobD1Pct / 100));
    const c2 = Math.max(0, Math.min(c1, cobD2Pct / 100));
    const c1Solo = Math.max(0, c1 - c2);

    const mix = serotype === "MIXTO" ? ["DENV1", "DENV2", "DENV3"] : [serotype];
    const hf = HORIZON_FACTOR[horizon] || HORIZON_FACTOR.tides45;

    let ve1Vcd = 0;
    let ve1Hosp = 0;
    let ve2Vcd = 0;
    let ve2Hosp = 0;

    for (const st of mix) {
      ve1Vcd += VE_1D[st].vcd;
      ve1Hosp += VE_1D[st].hosp;
      const m = VE_TIDES_54M[st];
      const baseVcd = s * m.pos.vcd + (1 - s) * m.neg.vcd;
      const baseHosp = s * m.pos.hosp + (1 - s) * m.neg.hosp;
      ve2Vcd += baseVcd * hf.vcd;
      ve2Hosp += baseHosp * hf.hosp;
    }
    const n = mix.length;
    ve1Vcd /= n;
    ve1Hosp /= n;
    ve2Vcd /= n;
    ve2Hosp /= n;

    let rObjHosp = 0;
    let rObjVcd = 0;
    if (horizon === "acute_d1") {
      rObjHosp = c1 * ve1Hosp;
      rObjVcd = c1 * ve1Vcd;
    } else {
      rObjHosp = c1Solo * ve1Hosp + c2 * ve2Hosp;
      rObjVcd = c1Solo * ve1Vcd + c2 * ve2Vcd;
    }

    rObjHosp = Math.max(0, Math.min(99, rObjHosp));
    rObjVcd = Math.max(0, Math.min(99, rObjVcd));
    const rPobHosp = Math.max(0, Math.min(99, f6_20 * rObjHosp));

    return {
      rObjHosp,
      rObjVcd,
      rPobHosp,
      veEff2dHosp: ve2Hosp,
      veEff2dVcd: ve2Vcd,
      ve1dHosp: ve1Hosp,
      ve1dVcd: ve1Vcd,
    };
  }

  function renderDailyOrWeeklySvg(vaccinesData, scopeInfo) {
    const W = 400;
    const H = 166;
    const PAD = { t: 16, r: 34, b: 22, l: 38 };
    const iW = W - PAD.l - PAD.r;
    const iH = H - PAD.t - PAD.b;

    if (scopeInfo.kind === "national" && Array.isArray(vaccinesData.daily_total) && vaccinesData.daily_total.length) {
      const rows = vaccinesData.daily_total;
      const maxDaily = Math.max(100, ...rows.map((r) => Number(r[1] || 0))) * 1.08;
      const maxPct = Math.max(25, ...rows.map((r) => Number(r[5] || 0))) * 1.1;
      const stepX = iW / rows.length;
      const barW = Math.max(1.2, stepX - 0.5);

      const bars = rows.map((r, i) => {
        const val = Number(r[1] || 0);
        const h = (val / maxDaily) * iH;
        return `<rect x="${(PAD.l + i * stepX).toFixed(1)}" y="${(PAD.t + iH - h).toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(0.5, h).toFixed(1)}" fill="rgba(56,189,248,0.48)"/>`;
      }).join("");

      const d1Line = rows.map((r, i) => `${(PAD.l + i * stepX + stepX / 2).toFixed(1)},${(PAD.t + iH - (Number(r[5] || 0) / maxPct) * iH).toFixed(1)}`).join(" ");
      const d2Line = rows.map((r, i) => `${(PAD.l + i * stepX + stepX / 2).toFixed(1)},${(PAD.t + iH - (Number(r[6] || 0) / maxPct) * iH).toFixed(1)}`).join(" ");

      const grid = [0, 0.5, 1].map((f) => {
        const y = PAD.t + iH - f * iH;
        return `<line x1="${PAD.l}" y1="${y.toFixed(1)}" x2="${W - PAD.r}" y2="${y.toFixed(1)}" class="epi-grid"/>
          <text x="${PAD.l - 4}" y="${(y + 3).toFixed(1)}" text-anchor="end" class="epi-tick">${((maxDaily * f) / 1000).toFixed(1)}k</text>
          <text x="${W - PAD.r + 4}" y="${(y + 3).toFixed(1)}" text-anchor="start" class="epi-tick">${(maxPct * f).toFixed(0)}%</text>`;
      }).join("");

      return `
        <svg class="analysis-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Curva diaria de vacunación 2026 Perú">
          ${grid}
          ${bars}
          <polyline points="${d1Line}" fill="none" stroke="#f97316" stroke-width="2"/>
          <polyline points="${d2Line}" fill="none" stroke="#10b981" stroke-width="2"/>
          <text x="${PAD.l}" y="${H - 5}" text-anchor="start" class="epi-xlabel">05 ago</text>
          <text x="${(PAD.l + iW / 2).toFixed(1)}" y="${H - 5}" text-anchor="middle" class="epi-xlabel">oct 2026</text>
          <text x="${W - PAD.r}" y="${H - 5}" text-anchor="end" class="epi-xlabel">20 dic</text>
        </svg>`;
    }

    if (scopeInfo.kind === "district" && Array.isArray(scopeInfo.series_se) && scopeInfo.series_se.length) {
      const rows = scopeInfo.series_se;
      const maxD = Math.max(10, ...rows.map((r) => Math.max(Number(r[1] || 0), Number(r[2] || 0)))) * 1.1;
      const maxAcc = Math.max(10, ...rows.map((r) => Number(r[3] || 0))) * 1.1;
      const stepX = iW / rows.length;
      const barW = Math.max(3, stepX * 0.42);

      const bars = rows.map((r, i) => {
        const x = PAD.l + i * stepX;
        const h1 = (Number(r[1] || 0) / maxD) * iH;
        const h2 = (Number(r[2] || 0) / maxD) * iH;
        return `<rect x="${(x + 1).toFixed(1)}" y="${(PAD.t + iH - h1).toFixed(1)}" width="${barW.toFixed(1)}" height="${h1.toFixed(1)}" fill="rgba(56,189,248,0.6)"/>
          <rect x="${(x + 1 + barW).toFixed(1)}" y="${(PAD.t + iH - h2).toFixed(1)}" width="${barW.toFixed(1)}" height="${h2.toFixed(1)}" fill="rgba(16,185,129,0.7)"/>`;
      }).join("");

      const accLine = rows.map((r, i) => `${(PAD.l + i * stepX + stepX / 2).toFixed(1)},${(PAD.t + iH - (Number(r[3] || 0) / maxAcc) * iH).toFixed(1)}`).join(" ");
      const grid = [0, 0.5, 1].map((f) => {
        const y = PAD.t + iH - f * iH;
        return `<line x1="${PAD.l}" y1="${y.toFixed(1)}" x2="${W - PAD.r}" y2="${y.toFixed(1)}" class="epi-grid"/>
          <text x="${PAD.l - 4}" y="${(y + 3).toFixed(1)}" text-anchor="end" class="epi-tick">${Math.round(maxD * f)}</text>
          <text x="${W - PAD.r + 4}" y="${(y + 3).toFixed(1)}" text-anchor="start" class="epi-tick">${maxAcc >= 1000 ? `${((maxAcc * f) / 1000).toFixed(1)}k` : Math.round(maxAcc * f)}</text>`;
      }).join("");

      return `
        <svg class="analysis-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Curva semanal de vacunación distrital">
          ${grid}
          ${bars}
          <polyline points="${accLine}" fill="none" stroke="#f97316" stroke-width="2"/>
          <text x="${PAD.l}" y="${H - 5}" text-anchor="start" class="epi-xlabel">SE ${String(rows[0][0]).padStart(2, "0")}</text>
          <text x="${W - PAD.r}" y="${H - 5}" text-anchor="end" class="epi-xlabel">SE ${String(rows[rows.length - 1][0]).padStart(2, "0")}</text>
        </svg>`;
    }

    // Comparativo de barras (% meta vs % pob 6–20) para METRO:LIMA, regiones o no priorizados
    const barsData = [
      { label: "D1 vs Meta", val: Number(scopeInfo.cob_meta_d1_pct || 0), color: "#f97316" },
      { label: "D2 vs Meta", val: Number(scopeInfo.cob_meta_d2_pct || 0), color: "#eab308" },
      { label: "D1 vs 6–20a", val: Number(scopeInfo.cob_pob_d1_pct || 0), color: "#38bdf8" },
      { label: "D2 vs 6–20a", val: Number(scopeInfo.cob_pob_d2_pct || 0), color: "#10b981" },
    ];
    if (scopeInfo.kind === "metro") {
      barsData.splice(2, 0, { label: "D1 (4 prior.)", val: Number(scopeInfo.cob_pob_prior_d1_pct || 0), color: "#a855f7" });
    }
    const maxP = Math.max(25, ...barsData.map((b) => b.val)) * 1.15;
    const step = iW / barsData.length;
    return `
      <svg class="analysis-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Comparativo de cobertura D1 y D2">
        ${[0, 0.5, 1].map((f) => {
          const y = PAD.t + iH - f * iH;
          return `<line x1="${PAD.l}" y1="${y.toFixed(1)}" x2="${W - PAD.r}" y2="${y.toFixed(1)}" class="epi-grid"/>
            <text x="${PAD.l - 4}" y="${(y + 3).toFixed(1)}" text-anchor="end" class="epi-tick">${Math.round(maxP * f)}%</text>`;
        }).join("")}
        ${barsData.map((b, i) => {
          const bh = Math.max(2, (Math.min(maxP, b.val) / maxP) * iH);
          const x = PAD.l + i * step + step * 0.2;
          const bw = step * 0.6;
          return `<rect x="${x.toFixed(1)}" y="${(PAD.t + iH - bh).toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="3" fill="${b.color}"/>
            <text x="${(x + bw / 2).toFixed(1)}" y="${(PAD.t + iH - bh - 4).toFixed(1)}" text-anchor="middle" font-size="9" font-weight="700" fill="var(--text)">${b.val.toFixed(1)}%</text>
            <text x="${(x + bw / 2).toFixed(1)}" y="${H - 5}" text-anchor="middle" class="epi-xlabel">${b.label}</text>`;
        }).join("")}
      </svg>`;
  }

  function buildImpactBarsHtml(realImp, simImp) {
    const row = (title, realPct, simPct, color) => {
      const remReal = Math.max(0, 100 - realPct);
      const remSim = Math.max(0, 100 - simPct);
      return `
        <div class="vac-imp-group">
          <div class="vac-imp-head"><span>${title}</span><span class="vac-imp-vals">Hoy: <b>−${realPct.toFixed(1)}%</b> · Sim: <b style="color:${color}">−${simPct.toFixed(1)}%</b></span></div>
          <div class="vac-cmp-row"><span>Sin vac.</span><div class="pyr-track"><div class="pyr-fill" style="width:100%;background:#64748b"></div></div><span>100%</span></div>
          <div class="vac-cmp-row"><span>Real hoy</span><div class="pyr-track"><div class="pyr-fill" style="width:${remReal.toFixed(1)}%;background:#f59e0b"></div></div><span>${remReal.toFixed(1)}%</span></div>
          <div class="vac-cmp-row"><span>Simulado</span><div class="pyr-track"><div class="pyr-fill" style="width:${remSim.toFixed(1)}%;background:${color}"></div></div><span>${remSim.toFixed(1)}%</span></div>
        </div>`;
    };
    return `
      ${row("Hospitalizaciones en cohorte 6–20 años", realImp.rObjHosp, simImp.rObjHosp, "#10b981")}
      ${row("Dengue sintomático (VCD) en 6–20 años", realImp.rObjVcd, simImp.rObjVcd, "#38bdf8")}
      ${row("Hospitalizaciones totales poblacionales", realImp.rPobHosp, simImp.rPobHosp, "#f97316")}
    `;
  }

  function buildCrossTableHtml(vaccinesData, activeKey) {
    if (simState.tableView === "lima43") {
      const rows = vaccinesData.lima_metro?.distritos_43 || [];
      return `
        <table class="drill-table">
          <thead>
            <tr><th>Distrito (Lima Metro)</th><th>Estado</th><th>Casos 26</th><th>SE 48</th><th>Rt</th><th>Meta D1</th><th>D1 / D2</th><th>% 6–20a</th></tr>
          </thead>
          <tbody>
            ${rows.map((r) => {
              const key = `UBI:${r.ubigeo}`;
              const rtVal = Number(r.rt_current || 0);
              const rtCls = rtVal < 1 ? "is-low" : rtVal <= 1.2 ? "is-mid" : "is-high";
              return `
                <tr data-vac-jump="${escapeHtml(key)}" class="${key === activeKey ? "is-active-row" : ""}">
                  <td><span class="drill-name">${escapeHtml(r.distrito)}</span></td>
                  <td><span class="vac-badge ${r.priorizado ? "is-prio" : "is-none"}">${r.priorizado ? "Priorizado" : "Sin vac."}</span></td>
                  <td>${nf.format(r.casos_2026 || 0)}</td>
                  <td>${nf.format(r.casos_se48 || 0)}</td>
                  <td>${rtVal > 0 ? `<span class="rt-badge ${rtCls}">${rtVal.toFixed(2)}</span>` : "—"}</td>
                  <td>${r.meta_d1 > 0 ? nf.format(r.meta_d1) : "—"}</td>
                  <td>${nf.format(r.vigente_d1 || 0)} / ${nf.format(r.vigente_d2 || 0)}</td>
                  <td>${Number(r.cob_pob_d1_pct || 0).toFixed(1)}%</td>
                </tr>`;
            }).join("")}
          </tbody>
        </table>`;
    }

    if (simState.tableView === "priorizados") {
      const rows = Object.values(vaccinesData.districts || {}).slice();
      rows.sort((a, b) => {
        if (simState.prioSort === "casos") return (b.casos_2026 || 0) - (a.casos_2026 || 0);
        if (simState.prioSort === "cob_d1") return (b.cob_pob_d1_pct || 0) - (a.cob_pob_d1_pct || 0);
        if (simState.prioSort === "cob_d2") return (b.cob_pob_d2_pct || 0) - (a.cob_pob_d2_pct || 0);
        return (b.brecha_d2_neta || 0) - (a.brecha_d2_neta || 0);
      });
      return `
        <table class="drill-table">
          <thead>
            <tr><th>Distrito (88 prior.)</th><th>Región</th><th>Casos 26</th><th>D1 % Pob</th><th>D2 % Pob</th><th>Brecha D2</th><th>Meta %</th></tr>
          </thead>
          <tbody>
            ${rows.map((r) => {
              const key = `UBI:${r.ubigeo}`;
              return `
                <tr data-vac-jump="${escapeHtml(key)}" class="${key === activeKey ? "is-active-row" : ""}">
                  <td><span class="drill-name">${escapeHtml(r.distrito)}</span>${r.en_historico ? `<span class="drill-sub">Hist.</span>` : ""}</td>
                  <td>${escapeHtml(r.departamento)}</td>
                  <td>${nf.format(r.casos_2026 || 0)}</td>
                  <td>${Number(r.cob_pob_d1_pct || 0).toFixed(1)}%</td>
                  <td>${Number(r.cob_pob_d2_pct || 0).toFixed(1)}%</td>
                  <td class="${r.brecha_d2_neta > 1000 ? "drill-low-geo" : ""}">${nf.format(r.brecha_d2_neta || 0)}</td>
                  <td>${Number(r.cob_meta_d1_pct || 0).toFixed(1)}%${r.supera_meta_d1 ? " ★" : ""}</td>
                </tr>`;
            }).join("")}
          </tbody>
        </table>`;
    }

    const rows = vaccinesData.top_unvaccinated_outbreaks || [];
    return `
      <table class="drill-table">
        <thead>
          <tr><th>Distrito sin vac. (Top 25)</th><th>Departamento</th><th>Casos 26</th><th>SE 48</th><th>Rt</th><th>% Geo</th></tr>
        </thead>
        <tbody>
          ${rows.map((r) => {
            const key = `UBI:${r.ubigeo}`;
            const rtVal = Number(r.rt_current || 0);
            const rtCls = rtVal < 1 ? "is-low" : rtVal <= 1.2 ? "is-mid" : "is-high";
            return `
              <tr data-vac-jump="${escapeHtml(key)}" class="${key === activeKey ? "is-active-row" : ""}">
                <td><span class="drill-name">${escapeHtml(r.distrito)}</span>${r.en_lima_metro ? `<span class="drill-sub">Lima</span>` : ""}</td>
                <td>${escapeHtml(r.departamento)}</td>
                <td>${nf.format(r.casos_2026 || 0)}</td>
                <td>${nf.format(r.casos_se48 || 0)}</td>
                <td>${rtVal > 0 ? `<span class="rt-badge ${rtCls}">${rtVal.toFixed(2)}</span>` : "—"}</td>
                <td class="${Number(r.pct_geo) < 50 ? "drill-low-geo" : ""}">${Number(r.pct_geo || 0).toFixed(1)}%</td>
              </tr>`;
          }).join("")}
        </tbody>
      </table>`;
  }

  function render(bodyEl, ctx, activeKey, onJumpScope) {
    const vd = ctx.vaccinesData;
    if (!vd) {
      bodyEl.innerHTML = `<div class="modal-panel"><p class="note-meta">Datos de vacunación aún no disponibles (<code>web/data/vaccines_2026.json</code>).</p></div>`;
      return;
    }
    const forecastScopeData = ctx.forecastData?.scopes?.[activeKey] || null;
    const scopeInfo = resolveVaccineScope(vd, activeKey, forecastScopeData);

    // Al cambiar de ámbito, precargar cobertura real y seroprevalencia por defecto
    if (simState.lastScopeKey !== activeKey) {
      simState.lastScopeKey = activeKey;
      simState.seroprevPct = defaultSeroprevForScope(activeKey, scopeInfo.dep);
      simState.cobD1Pct = Math.round(Math.min(95, Number(scopeInfo.cob_pob_d1_pct || 0)));
      simState.cobD2Pct = Math.round(Math.min(simState.cobD1Pct, Number(scopeInfo.cob_pob_d2_pct || 0)));
    }

    const stockRegions = vd.national?.stock_quiebre_regiones || [];
    const realImp = computeTak003Impact(
      simState.horizon,
      simState.serotype,
      simState.seroprevPct,
      Number(scopeInfo.cob_pob_d1_pct || 0),
      Number(scopeInfo.cob_pob_d2_pct || 0),
      scopeInfo.f6_20
    );
    const simImp = computeTak003Impact(
      simState.horizon,
      simState.serotype,
      simState.seroprevPct,
      simState.cobD1Pct,
      simState.cobD2Pct,
      scopeInfo.f6_20
    );

    const unvacBanner = !scopeInfo.priorizado
      ? `<div class="modal-disclaimer">
          <strong>Distrito no priorizado en REUNIS al 20/12/2026 (0 dosis registradas).</strong>
          Casos 2026: <strong>${nf.format(scopeInfo.casos_2026 || 0)}</strong> · SE 48: <strong>${nf.format(scopeInfo.casos_se48 || 0)}</strong>${scopeInfo.rt_current ? ` · Rt: <strong>${Number(scopeInfo.rt_current).toFixed(2)}</strong>` : ""}. Puedes usar el simulador debajo para evaluar un escenario hipotético de despliegue.
        </div>`
      : "";

    const specialAlert = scopeInfo.alerta_d2_mayor_d1
      ? `<div class="modal-disclaimer"><strong>Nota de calidad REUNIS:</strong> este distrito registra más 2.ª dosis que 1.ª dosis por contabilización según <em>lugar de aplicación</em> (no residencia).</div>`
      : "";

    const stockWarningHtml = activeKey === "PERU" && stockRegions.length
      ? `<div class="modal-disclaimer">
          <strong>Riesgo de quiebre de stock antes del 15/01/2027 (${stockRegions.length} regiones):</strong>
          ${stockRegions.map((s) => `${escapeHtml(s.region_minsa)} (${s.primer_faltante.slice(5)})`).join(" · ")}.
          Stock nacional estimado: <strong>${nf.format(vd.national.stock_estimado || 0)}</strong> dosis.
        </div>`
      : "";

    const kpiHtml = scopeInfo.priorizado
      ? `
        <div class="sim-kpis">
          <div class="sim-kpi">
            <span class="sim-kpi-label">Vigente D1 vs. Meta MINSA</span>
            <span class="sim-kpi-val" style="color:#f97316">${Number(scopeInfo.cob_meta_d1_pct || 0).toFixed(1)}%</span>
            <span class="sim-kpi-sub">${nf.format(scopeInfo.vigente_d1 || 0)} / ${nf.format(scopeInfo.meta_d1 || 0)}${scopeInfo.d1_ritmo_14d ? ` · ${Math.round(scopeInfo.d1_ritmo_14d)}/d` : ""}</span>
          </div>
          <div class="sim-kpi">
            <span class="sim-kpi-label">Vigente D2 vs. Meta MINSA</span>
            <span class="sim-kpi-val" style="color:#eab308">${Number(scopeInfo.cob_meta_d2_pct || 0).toFixed(1)}%</span>
            <span class="sim-kpi-sub">${nf.format(scopeInfo.vigente_d2 || 0)} dosis${scopeInfo.d2_ritmo_14d ? ` · ${Math.round(scopeInfo.d2_ritmo_14d)}/d` : ""}</span>
          </div>
          <div class="sim-kpi">
            <span class="sim-kpi-label">Acumulado vs. Pob. 6–20a</span>
            <span class="sim-kpi-val" style="color:#38bdf8">${Number(scopeInfo.cob_pob_d1_pct || 0).toFixed(1)}% / ${Number(scopeInfo.cob_pob_d2_pct || 0).toFixed(1)}%</span>
            <span class="sim-kpi-sub">D1 / D2 · pob. ${nf.format(scopeInfo.pob_6_20 || 0)}</span>
          </div>
          <div class="sim-kpi">
            <span class="sim-kpi-label">Brecha D2 (a 3 meses)</span>
            <span class="sim-kpi-val" style="color:#ef4444">${nf.format(Math.max(0, scopeInfo.brecha_d2_neta || 0))}</span>
            <span class="sim-kpi-sub">Corte REUNIS 20/12/2026</span>
          </div>
        </div>`
      : "";

    const denv3Warn = simState.serotype === "DENV3" || simState.serotype === "MIXTO"
      ? `<div class="modal-disclaimer"><strong>Cautela científica (DENV-3):</strong> con DENV-3 la 1.ª dosis no tiene eficacia demostrada (0% por defecto; Petri et al. 2024) y en seronegativos la evidencia de 2 dosis es imprecisa/no demostrada (IC cruza 0; Tricou 2024 / EMA EPAR).</div>`
      : "";

    const chartTitleLeft = scopeInfo.kind === "national"
      ? "Curva diaria real 2026 (05/08–20/12)"
      : scopeInfo.kind === "district" && scopeInfo.series_se?.length
        ? `Curva semanal real (SE 31–SE 51)`
        : "Cobertura real vs. Meta y Pob. 6–20a";

    bodyEl.innerHTML = `
      ${unvacBanner}
      ${specialAlert}
      ${kpiHtml}
      ${stockWarningHtml}

      <div class="sim-charts-grid">
        <div class="chart-box">
          <div class="chart-box-head">
            <span class="chart-box-title">${escapeHtml(chartTitleLeft)}</span>
            <span class="chart-box-sub">Act. MINSA 21/12/2026</span>
          </div>
          ${renderDailyOrWeeklySvg(vd, scopeInfo)}
          <div class="chart-legend-inline">
            ${scopeInfo.kind === "national"
              ? `<span><i style="background:#38bdf8"></i>D1 diarias</span><span><i style="background:#f97316"></i>% D1 acum.</span><span><i style="background:#10b981"></i>% D2 acum.</span>`
              : scopeInfo.kind === "district"
                ? `<span><i style="background:#38bdf8"></i>D1/sem</span><span><i style="background:#10b981"></i>D2/sem</span><span><i style="background:#f97316"></i>D1 acum.</span>`
                : `<span>Comparativo directo (sin mezclar denominadores)</span>`}
          </div>
        </div>

        <div class="chart-box">
          <div class="chart-box-head">
            <span class="chart-box-title">Simulador TAK-003 (Qdenga)</span>
            <span class="chart-box-sub">f(6–20a) = ${(scopeInfo.f6_20 * 100).toFixed(1)}%</span>
          </div>
          <div id="vac-impact-bars">${buildImpactBarsHtml(realImp, simImp)}</div>
          <div class="vac-rt-footnote">
            Efecto indirecto sobre Rt en brote agudo: <strong style="color:#f59e0b;white-space:nowrap">≈ 0%</strong> (76% fuera de 6–20a; 84–88% inaparentes).
          </div>
        </div>
      </div>

      <div class="sim-controls-box">
        <div class="vac-selects-row">
          <div class="field">
            <label for="vac-horizon-sel">Horizonte de protección</label>
            <select id="vac-horizon-sel">
              <option value="acute_d1" ${simState.horizon === "acute_d1" ? "selected" : ""}>Brote actual (14–89 d post D1)</option>
              <option value="y1" ${simState.horizon === "y1" ? "selected" : ""}>Preventivo 2 dosis (Año 1)</option>
              <option value="y2" ${simState.horizon === "y2" ? "selected" : ""}>Preventivo 2 dosis (Año 2)</option>
              <option value="y3" ${simState.horizon === "y3" ? "selected" : ""}>Preventivo 2 dosis (Año 3)</option>
              <option value="tides45" ${simState.horizon === "tides45" ? "selected" : ""}>Acumulado 4.5 años (TIDES)</option>
            </select>
          </div>
          <div class="field">
            <label for="vac-sero-sel">Serotipo dominante</label>
            <select id="vac-sero-sel">
              <option value="DENV1" ${simState.serotype === "DENV1" ? "selected" : ""}>DENV-1</option>
              <option value="DENV2" ${simState.serotype === "DENV2" ? "selected" : ""}>DENV-2</option>
              <option value="DENV3" ${simState.serotype === "DENV3" ? "selected" : ""}>DENV-3 (SJL: 93–98%)</option>
              <option value="MIXTO" ${simState.serotype === "MIXTO" ? "selected" : ""}>Mixto (D1 / D2 / D3)</option>
            </select>
          </div>
        </div>

        <div class="sim-scenarios">
          <button type="button" class="scenario-btn" data-vac-preset="real">Real hoy (REUNIS)</button>
          <button type="button" class="scenario-btn" data-vac-preset="meta">Meta MINSA</button>
          <button type="button" class="scenario-btn" data-vac-preset="ideal">Escenario ideal 80% (2 dosis)</button>
        </div>

        <div class="vac-sliders-grid">
          <div class="slider-group">
            <div class="slider-row">
              <label for="vac-seroprev">Seroprevalencia basal (6–20a)</label>
              <output id="vac-seroprev-out">${simState.seroprevPct}%</output>
            </div>
            <input id="vac-seroprev" type="range" min="10" max="80" step="5" value="${simState.seroprevPct}" />
          </div>
          <div class="slider-group">
            <div class="slider-row">
              <label for="vac-d1">Cobertura 1.ª dosis (6–20a)</label>
              <output id="vac-d1-out">${simState.cobD1Pct}%</output>
            </div>
            <input id="vac-d1" type="range" min="0" max="95" step="1" value="${simState.cobD1Pct}" />
          </div>
          <div class="slider-group">
            <div class="slider-row">
              <label for="vac-d2">Cobertura 2.ª dosis (≤ D1)</label>
              <output id="vac-d2-out">${simState.cobD2Pct}%</output>
            </div>
            <input id="vac-d2" type="range" min="0" max="90" step="1" value="${simState.cobD2Pct}" />
          </div>
        </div>

        <div id="vac-sim-kpis" class="sim-kpis">
          <div class="sim-kpi"><span class="sim-kpi-label">Red. Hosp. (6–20a)</span><span class="sim-kpi-val" style="color:#10b981">−${simImp.rObjHosp.toFixed(1)}%</span><span class="sim-kpi-sub">Hoy: −${realImp.rObjHosp.toFixed(1)}%</span></div>
          <div class="sim-kpi"><span class="sim-kpi-label">Red. VCD (6–20a)</span><span class="sim-kpi-val" style="color:#38bdf8">−${simImp.rObjVcd.toFixed(1)}%</span><span class="sim-kpi-sub">Hoy: −${realImp.rObjVcd.toFixed(1)}%</span></div>
          <div class="sim-kpi"><span class="sim-kpi-label">Red. Hosp. total pob.</span><span class="sim-kpi-val" style="color:#f97316">−${simImp.rPobHosp.toFixed(1)}%</span><span class="sim-kpi-sub">Hoy: −${realImp.rPobHosp.toFixed(1)}%</span></div>
          <div class="sim-kpi"><span class="sim-kpi-label">Efecto en Rt (brote)</span><span class="sim-kpi-val" style="color:#f59e0b">≈ 0%</span><span class="sim-kpi-sub">Mínimo a corto plazo</span></div>
        </div>
        <div id="vac-denv3-warn">${denv3Warn}</div>
      </div>

      <div class="modal-panel">
        <div class="drill-head">
          <div class="vac-subtabs" role="group" aria-label="Vistas de tabla de vacunación">
            <button type="button" class="drill-sort-btn ${simState.tableView === "lima43" ? "active" : ""}" data-vac-view="lima43">Lima Metro (43)</button>
            <button type="button" class="drill-sort-btn ${simState.tableView === "priorizados" ? "active" : ""}" data-vac-view="priorizados">88 Priorizados</button>
            <button type="button" class="drill-sort-btn ${simState.tableView === "unvac" ? "active" : ""}" data-vac-view="unvac">Brotes sin vac. (Top 25)</button>
          </div>
          <div id="vac-prio-sort" class="drill-sort-group ${simState.tableView === "priorizados" ? "" : "hidden"}">
            <span>Ordenar:</span>
            <button type="button" class="drill-sort-btn ${simState.prioSort === "brecha_d2" ? "active" : ""}" data-prio-sort="brecha_d2">Brecha D2</button>
            <button type="button" class="drill-sort-btn ${simState.prioSort === "casos" ? "active" : ""}" data-prio-sort="casos">Casos</button>
            <button type="button" class="drill-sort-btn ${simState.prioSort === "cob_d1" ? "active" : ""}" data-prio-sort="cob_d1">% D1</button>
            <button type="button" class="drill-sort-btn ${simState.prioSort === "cob_d2" ? "active" : ""}" data-prio-sort="cob_d2">% D2</button>
          </div>
        </div>
        <div id="vac-table-wrap" class="drill-table-wrap">${buildCrossTableHtml(vd, activeKey)}</div>
      </div>

      <div class="modal-panel">
        <h3>Evidencia científica y fuente oficial (TAK-003 / REUNIS)</h3>
        <ul class="refs-list">
          ${VACCINE_REFS.map((r) => `<li><a href="${escapeHtml(r.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(r.label)}</a></li>`).join("")}
        </ul>
      </div>
    `;

    // Actualización in-place sin destruir el DOM (cero pérdida de foco en sliders)
    function updateSimInPlace() {
      if (simState.cobD2Pct > simState.cobD1Pct) simState.cobD2Pct = simState.cobD1Pct;
      const d1El = bodyEl.querySelector("#vac-d1");
      const d2El = bodyEl.querySelector("#vac-d2");
      const spEl = bodyEl.querySelector("#vac-seroprev");
      if (d1El) d1El.value = String(simState.cobD1Pct);
      if (d2El) d2El.value = String(simState.cobD2Pct);
      if (spEl) spEl.value = String(simState.seroprevPct);

      const d1Out = bodyEl.querySelector("#vac-d1-out");
      const d2Out = bodyEl.querySelector("#vac-d2-out");
      const spOut = bodyEl.querySelector("#vac-seroprev-out");
      if (d1Out) d1Out.textContent = `${simState.cobD1Pct}%`;
      if (d2Out) d2Out.textContent = `${simState.cobD2Pct}%`;
      if (spOut) spOut.textContent = `${simState.seroprevPct}%`;

      const rI = computeTak003Impact(simState.horizon, simState.serotype, simState.seroprevPct, Number(scopeInfo.cob_pob_d1_pct || 0), Number(scopeInfo.cob_pob_d2_pct || 0), scopeInfo.f6_20);
      const sI = computeTak003Impact(simState.horizon, simState.serotype, simState.seroprevPct, simState.cobD1Pct, simState.cobD2Pct, scopeInfo.f6_20);

      const barsWrap = bodyEl.querySelector("#vac-impact-bars");
      if (barsWrap) barsWrap.innerHTML = buildImpactBarsHtml(rI, sI);
      const kpisWrap = bodyEl.querySelector("#vac-sim-kpis");
      if (kpisWrap) {
        kpisWrap.innerHTML = `
          <div class="sim-kpi"><span class="sim-kpi-label">Red. Hosp. (6–20a)</span><span class="sim-kpi-val" style="color:#10b981">−${sI.rObjHosp.toFixed(1)}%</span><span class="sim-kpi-sub">Hoy: −${rI.rObjHosp.toFixed(1)}%</span></div>
          <div class="sim-kpi"><span class="sim-kpi-label">Red. VCD (6–20a)</span><span class="sim-kpi-val" style="color:#38bdf8">−${sI.rObjVcd.toFixed(1)}%</span><span class="sim-kpi-sub">Hoy: −${rI.rObjVcd.toFixed(1)}%</span></div>
          <div class="sim-kpi"><span class="sim-kpi-label">Red. Hosp. total pob.</span><span class="sim-kpi-val" style="color:#f97316">−${sI.rPobHosp.toFixed(1)}%</span><span class="sim-kpi-sub">Hoy: −${rI.rPobHosp.toFixed(1)}%</span></div>
          <div class="sim-kpi"><span class="sim-kpi-label">Efecto en Rt (brote)</span><span class="sim-kpi-val" style="color:#f59e0b">≈ 0%</span><span class="sim-kpi-sub">Mínimo a corto plazo</span></div>`;
      }
      const warnEl = bodyEl.querySelector("#vac-denv3-warn");
      if (warnEl) {
        warnEl.innerHTML = simState.serotype === "DENV3" || simState.serotype === "MIXTO"
          ? `<div class="modal-disclaimer"><strong>Cautela científica (DENV-3):</strong> con DENV-3 la 1.ª dosis no tiene eficacia demostrada (0% por defecto; Petri et al. 2024) y en seronegativos la evidencia de 2 dosis es imprecisa/no demostrada (IC cruza 0; Tricou 2024 / EMA EPAR).</div>`
          : "";
      }
    }

    function bindJumpRows() {
      bodyEl.querySelectorAll("tr[data-vac-jump]").forEach((tr) => {
        tr.addEventListener("click", () => {
          if (onJumpScope) onJumpScope(tr.dataset.vacJump);
        });
      });
    }

    bodyEl.querySelector("#vac-horizon-sel").addEventListener("change", (e) => {
      simState.horizon = e.target.value;
      updateSimInPlace();
    });
    bodyEl.querySelector("#vac-sero-sel").addEventListener("change", (e) => {
      simState.serotype = e.target.value;
      updateSimInPlace();
    });
    bodyEl.querySelector("#vac-seroprev").addEventListener("input", (e) => {
      simState.seroprevPct = Number(e.target.value);
      updateSimInPlace();
    });
    bodyEl.querySelector("#vac-d1").addEventListener("input", (e) => {
      simState.cobD1Pct = Number(e.target.value);
      updateSimInPlace();
    });
    bodyEl.querySelector("#vac-d2").addEventListener("input", (e) => {
      simState.cobD2Pct = Math.min(simState.cobD1Pct, Number(e.target.value));
      updateSimInPlace();
    });
    bodyEl.querySelectorAll("[data-vac-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const p = btn.dataset.vacPreset;
        if (p === "real") {
          simState.cobD1Pct = Math.round(Math.min(95, Number(scopeInfo.cob_pob_d1_pct || 0)));
          simState.cobD2Pct = Math.round(Math.min(simState.cobD1Pct, Number(scopeInfo.cob_pob_d2_pct || 0)));
        } else if (p === "meta") {
          simState.cobD1Pct = Math.round(Math.min(95, Number(scopeInfo.meta_cob_pct || 30)));
          simState.cobD2Pct = Math.round(Math.min(simState.cobD1Pct, Number(scopeInfo.meta_cob_pct || 30) * 0.8));
        } else if (p === "ideal") {
          simState.cobD1Pct = 80;
          simState.cobD2Pct = 80;
          if (simState.horizon === "acute_d1") {
            simState.horizon = "y1";
            const sel = bodyEl.querySelector("#vac-horizon-sel");
            if (sel) sel.value = "y1";
          }
        }
        updateSimInPlace();
      });
    });

    bodyEl.querySelectorAll("[data-vac-view]").forEach((btn) => {
      btn.addEventListener("click", () => {
        simState.tableView = btn.dataset.vacView;
        bodyEl.querySelectorAll("[data-vac-view]").forEach((b) => b.classList.toggle("active", b.dataset.vacView === simState.tableView));
        const sortBar = bodyEl.querySelector("#vac-prio-sort");
        if (sortBar) sortBar.classList.toggle("hidden", simState.tableView !== "priorizados");
        const tw = bodyEl.querySelector("#vac-table-wrap");
        if (tw) {
          tw.innerHTML = buildCrossTableHtml(vd, activeKey);
          bindJumpRows();
        }
      });
    });

    bodyEl.querySelectorAll("[data-prio-sort]").forEach((btn) => {
      btn.addEventListener("click", () => {
        simState.prioSort = btn.dataset.prioSort;
        bodyEl.querySelectorAll("[data-prio-sort]").forEach((b) => b.classList.toggle("active", b.dataset.prioSort === simState.prioSort));
        const tw = bodyEl.querySelector("#vac-table-wrap");
        if (tw) {
          tw.innerHTML = buildCrossTableHtml(vd, activeKey);
          bindJumpRows();
        }
      });
    });

    bindJumpRows();
  }

  /**
   * Etiqueta corta para la columna "Vac. D1 (6–20a)" de la tabla #drill-tbody.
   */
  function getShortCoverageBadge(vaccinesData, scopeKey) {
    if (!vaccinesData) return "—";
    if (scopeKey === "METRO:LIMA" || scopeKey === "METRO:LIMA_CALLAO") {
      return `${Number(vaccinesData.lima_metro?.cob_pob_43_d1_pct || 0).toFixed(1)}%`;
    }
    if (scopeKey.startsWith("DEP:")) {
      const dep = scopeKey.slice(4);
      const reg = vaccinesData.regions?.[dep] || (dep === "LIMA" ? vaccinesData.regions?.["LIMA METROPOLITANA"] : null);
      return reg ? `${Number(reg.cob_pob_d1_pct || 0).toFixed(1)}%` : "Sin vac.";
    }
    if (scopeKey.startsWith("UBI:")) {
      const d = vaccinesData.districts?.[scopeKey.slice(4)];
      return d ? `${Number(d.cob_pob_d1_pct || 0).toFixed(1)}%` : "Sin vac.";
    }
    return "—";
  }

  return { render, resolveVaccineScope, getShortCoverageBadge, computeTak003Impact };
})();
