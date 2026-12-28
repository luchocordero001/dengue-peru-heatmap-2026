/* nota_politica.js — Nota de Política: Marco de Inteligencia Epidemiológica en 5 Momentos (v5 · SE 52 dinámico)
 * 01 Detectar · 02 Comprender (Tiempo/Población/Causas) · 03 Orientar · 04 Configurar · 05 Conducir
 * Alimentada 100% en vivo desde sinadef_analytics.json, sinadef_attribution.json y sinadef_policy_note.json.
 */
(function () {
  "use strict";

  const fmtInt = (n) => (n == null || Number.isNaN(Number(n)) ? "—" : Math.round(Number(n)).toLocaleString("en-US"));
  const fmtSigned = (n) =>
    n == null || Number.isNaN(Number(n))
      ? "—"
      : `${Number(n) >= 0 ? "+" : ""}${Math.round(Number(n)).toLocaleString("en-US")}`;
  const fmtPct = (n, d = 1) =>
    n == null || Number.isNaN(Number(n)) ? "—" : `${Number(n) >= 0 ? "+" : ""}${Number(n).toFixed(d)}%`;
  const esc = (s) =>
    String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  function fmtDateShort(iso) {
    if (!iso || iso.length < 10) return iso || "—";
    const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
    return `${d} ${MESES[(m || 1) - 1]}. ${y}`;
  }

  window.renderSinadefPolicyNote = function renderSinadefPolicyNote(AN, AUDIT, ATTR, PNOTE, OBS) {
    const tabRoot = document.getElementById("tab-nota-politica");
    const host = document.getElementById("sec-policy-note-body");
    if (!host || !AN || !PNOTE) return;

    const cutIso = AUDIT?.overview?.max_fecha || AN.meta.max_fecha_raw;
    const cutShort = fmtDateShort(cutIso);
    const lastSunShort = fmtDateShort(AN.meta.last_complete_sunday);
    const nat = AN.national.postcovid_24_25.summary.ALL;
    const lw = nat.last_week;
    const r4 = nat.recent_4w;
    const r12 = nat.recent_12w;
    const lwNum = lw?.iso_week ?? PNOTE.meta?.last_iso_week ?? 52;
    const w4Lbl = PNOTE.meta?.w4_label || `SE ${lwNum - 3}–${lwNum}`;
    const w12Lbl = PNOTE.meta?.w12_label || `SE ${lwNum - 11}–${lwNum}`;
    const dp = AN.daily_pulse;
    const dpNat = dp?.series?.["NAT:ALL"];
    const openDays = dp?.open_week_days ?? 0;
    const hasOpenWeek = openDays > 0 && dpNat && dpNat.open_obs > 0;

    // Daily rates for closed last week vs previous week (from national weekly series)
    const natSer = AN.national?.postcovid_24_25?.series?.ALL || [];
    const axFrom19 = AN.axes?.from_2019 || [];
    let prevWeekRow = null;
    for (let i = natSer.length - 1; i >= 1; i--) {
      if (natSer[i] && natSer[i][0] != null && axFrom19[i] && !axFrom19[i][3]) {
        prevWeekRow = { obs: natSer[i - 1]?.[0], exp: natSer[i - 1]?.[1], w: axFrom19[i - 1]?.[2] };
        break;
      }
    }
    const rateLw = lw ? Math.round(lw.observed / 7) : 747;
    const expDailyLw = lw ? Math.round(lw.expected / 7) : 441;
    const ratePrevW = prevWeekRow && prevWeekRow.obs ? Math.round(prevWeekRow.obs / 7) : 714;
    const rateOpen = hasOpenWeek ? Math.round(dpNat.open_obs / openDays) : rateLw;
    const expDailyOpen = dpNat ? Number(dpNat.exp_daily || Math.round((dpNat.open_exp7 || lw.expected) / 7)) : expDailyLw;
    const excessDailyOpen = Math.round(rateOpen - expDailyOpen);
    const pctDailyOpen = expDailyOpen > 0 ? ((rateOpen - expDailyOpen) / expDailyOpen) * 100 : lw.p_score_pct;
    const openOver = hasOpenWeek ? dpNat.open_obs - dpNat.open_exp7 : lw.excess;

    // Sensitivity table
    const sens = AN.baseline_sensitivity || [];
    const trendRow = sens.find((s) => s.id === "post_24_25_trend");
    const trend12 = trendRow ? trendRow.recent_12w : { excess: 5500, excess_lo95: 4200, excess_hi95: 6800 };
    const minSensLwPct = sens.length ? Math.min(...sens.map((s) => Number(s.last_week?.p_score_pct ?? 50))) : 50;

    const sensRowsHtml = sens
      .map(
        (s) => `<tr>
          <td><strong>${esc(s.label)}</strong><br><span class="ie-muted-sm">${esc(s.note)}</span></td>
          <td class="num"><strong>${fmtSigned(s.last_week.excess)}</strong> (${fmtPct(s.last_week.p_score_pct, 1)})</td>
          <td class="num"><strong>${fmtSigned(s.recent_12w.excess)}</strong><br><span class="ie-muted-sm">IC: ${fmtSigned(s.recent_12w.excess_lo95)} a ${fmtSigned(s.recent_12w.excess_hi95)}</span></td>
          <td class="num">${fmtPct(s.recent_12w.p_score_pct, 1)}</td>
        </tr>`
      )
      .join("");

    // Ecological attribution reference panel (from ATTR)
    const decompBlk = ATTR?.decomposition_se48_51;
    const decompList = decompBlk?.components || [
      { key: "heat_el_nino", deaths: 2164, pct: 45.8 },
      { key: "flunet_irag", deaths: 617, pct: 13.1 },
      { key: "dengue_direct", deaths: 451, pct: 9.5 },
      { key: "dengue_indirect", deaths: 1266, pct: 26.8 },
      { key: "residual_other", deaths: 229, pct: 4.9 },
    ];
    const decompMeta = {
      heat_el_nino: { lbl: "Calor nocturno extremo (El Niño Costero)", col: "#c2410c" },
      flunet_irag: { lbl: "Influenza B + A (WHO/OPS FluNet, positividad 17.9%)", col: "#1d4e89" },
      dengue_direct: { lbl: `Dengue certificado en SINADEF (en 80+ Lima/Callao ${w4Lbl}: ${PNOTE.deng_80p_share ?? 0.4}%)`, col: "#be123c" },
      dengue_indirect: { lbl: "Componente asociado a dengue (DGE): mecanismos no separados", col: "#901031" },
      residual_other: { lbl: "Residuo del modelo (factores no identificados)", col: "#64748b" },
    };
    const decompBarsHtml = decompList
      .map((c) => {
        const m = decompMeta[c.key] || { lbl: c.label || c.key, col: "#64748b" };
        return `<div class="ie-barrow compact">
          <div class="ie-barlabel">
            <span>${esc(m.lbl)}</span>
            <strong style="color:${m.col};">${Number(c.pct).toFixed(1)}% <span class="ie-muted-sm">(${fmtInt(c.deaths)})</span></strong>
          </div>
          <div class="ie-track sm"><div class="ie-fill" style="width:${Math.max(2, Math.min(100, Number(c.pct))).toFixed(1)}%;background:${m.col};"></div></div>
        </div>`;
      })
      .join("");

    // Dynamic strata, age totals, institutions, insurance & OLS from PNOTE + AN
    const st = Object.fromEntries((PNOTE.strata || []).map((x) => [x.tag, x]));
    const peruAge = PNOTE.peru_age_w4 || { total_exc: 5928, share_60p: 82.3, exc_60p: 4877, groups: {} };
    const limaAge = PNOTE.lima_age_w4 || { total_exc: 2381, share_60p: 85.8, exc_60p: 2042 };
    const pg = peruAge.groups || {};
    const olsTot = (PNOTE.ols || []).find((r) => r.target.includes("Total")) || { r2: 0.26, dge_b: 14.4, dge_p: 0.0165 };
    const nTert = PNOTE.n_tert || 11;

    // Insurance summary for SE 52 (from AN.by_seguro)
    const segSummary = (AN.by_seguro || [])
      .map((s) => ({
        key: s.seguro,
        lw: s.summary?.ALL?.last_week,
        r4: s.summary?.ALL?.recent_4w,
      }))
      .filter((s) => s.lw);
    const segBadgesHtml = segSummary
      .map((s) => {
        const lblMap = { SIS: "SIS", ESSALUD: "EsSalud", PRIVADOS: "Privados", SANIDADES: "Sanidades" };
        return `<span style="display:inline-flex;align-items:center;gap:5px;padding:3px 9px;border-radius:999px;background:#faf6f7;border:1px solid #e7dcdf;font-size:11.8px;"><strong>${lblMap[s.key] || s.key}:</strong> <span style="color:#901031;font-weight:800;">${fmtPct(s.lw.p_score_pct, 1)}</span> <span class="ie-muted-sm">(${fmtSigned(s.lw.excess)})</span></span>`;
      })
      .join(" ");

    const instRowsHtml = (PNOTE.institutions || [])
      .map((r) => {
        const countsTxt =
          r.obs_hi_80 != null && r.obs_lo_80 != null
            ? `${fmtInt(r.obs_hi_80)}/${fmtInt(Math.round(r.exp_hi_80))} vs. ${fmtInt(r.obs_lo_80)}/${fmtInt(Math.round(r.exp_lo_80))}`
            : "obs/esp";
        return `<tr>
          <td><strong>${esc(r.label)}</strong></td>
          <td class="num"><strong>${fmtPct(r.ps_hi, 1)}</strong></td>
          <td class="num">${fmtPct(r.ps_lo, 1)}</td>
          <td class="num"><strong>${r.delta_pp >= 0 ? "+" : ""}${Number(r.delta_pp).toFixed(1)} pp</strong></td>
          <td class="num">${fmtPct(r.ps_hi_80, 0)} vs ${fmtPct(r.ps_lo_80, 0)}<br><span class="ie-muted-sm">(${countsTxt})</span></td>
        </tr>`;
      })
      .join("");

    const ucodVerdict = (s) => {
      if (!s) return ["—", false];
      if (s.delta_pp < 0) return ["Brecha negativa", false];
      if (s.p_dge < 0.05) return ["Significativa", true];
      if (s.p_dge < 0.07) return ["Borde de signif.", false];
      return ["No significativa", false];
    };
    const ucodRowsHtml = ["card", "pneu", "diab", "seps"]
      .map((k) => {
        const s = st[k];
        if (!s) return "";
        const [verdict, isSig] = ucodVerdict(s);
        return `<tr>
          <td><strong>${esc(s.label.replace(" (UCOD)", ""))}</strong></td>
          <td class="num">${fmtPct(s.ps_hi, 1)}</td>
          <td class="num">${fmtPct(s.ps_lo, 1)}</td>
          <td class="num"><strong style="color:${isSig ? "#901031" : "#57534e"};">${s.delta_pp >= 0 ? "+" : ""}${Number(s.delta_pp).toFixed(1)} pp</strong></td>
          <td class="num">${isSig ? "<strong>" : ""}p = ${Number(s.p_dge).toFixed(3)}${isSig ? "</strong>" : ""}</td>
          <td><span class="ie-mini-tag ${isSig ? "sig" : "ns"}">${verdict}</span></td>
        </tr>`;
      })
      .join("");

    // Trajectory datasets for Moment 2 (Territory): fixed SE 40-51 Ward groups evaluated through full 7-day SE 52
    function buildTrajGroups(blk, isLima) {
      const metaPeru = [
        ["Crisis instalada", "Incremento temprano y extremo. Predomina la Costa Norte.", "Chiclayo, Lambayeque, Trujillo, Piura, Santa y Barranca.", "Sostener contención hospitalaria máxima, triaje geriátrico y seguimiento domiciliario."],
        ["Crisis en aceleración", "Incluye Lima, Callao, Ica y ejes costeros intermedios.", "Lima, Callao, Huaura, Ascope, Chincha, Cañete e Ica.", "Ampliar camas, triaje geriátrico y monitoreo diario ante presión sostenida al alza."],
        ["Menor incremento grupal", "Predominan Sierra y Selva, con excepciones locales puntuales.", "Huaral, Tacna, Huancabamba, Pisco, Huamanga y Huánuco.", "Mantener vigilancia activa para detectar focos locales emergentes."],
      ];
      const metaLima = [
        ["Incremento temprano y sostenido", "Meseta crítica por encima de +100% en Lima Norte, SJM y Callao.", "Independencia, Puente Piedra, Comas, Los Olivos, San Juan de Miraflores y Callao.", "Sostener contención hospitalaria, atención geriátrica y seguimiento domiciliario."],
        ["Aceleración progresiva", "Aceleración continua en distritos del litoral y ejes intermedios.", "San Miguel, Villa El Salvador, Bellavista, Miraflores, SMP y Magdalena del Mar.", "Reforzar capacidad de observación clínica y absorber mayor demanda en emergencias."],
        ["Despegue confirmado en SE 52", "Los 14 distritos rezagados confirmaron el salto al completar los 7 días de SE 52.", "San Juan de Lurigancho, Ate, Lince, Surquillo, Pueblo Libre, San Isidro y La Molina.", "Activar hoy refuerzos preventivos en emergencias y triaje geriátrico en estos distritos."],
      ];
      const meta = isLima ? metaLima : metaPeru;
      return (blk.clusters || []).map((c, idx) => ({
        name: meta[idx][0],
        n: c.n_units,
        values: [c.ps_47_49 ?? c.ps_late_nov, c.ps_50 ?? c.ps_mid_dec, c.ps_51 ?? c.ps_se51, c.ps_last ?? c.ps_se52_4d],
        excess: c.exc_12w_total,
        desc: meta[idx][1],
        examples: meta[idx][2],
        action: meta[idx][3],
      }));
    }

    const provGroups = buildTrajGroups(PNOTE.waves_prov, false);
    const limaGroups = buildTrajGroups(PNOTE.waves_lima, true);
    const limaW3 = limaGroups[2] || { n: 14, values: [31.3, 29.4, 46.8, 75.1] };
    const limaW3Jump = limaW3.values[3] - limaW3.values[2];

    const datasets = {
      peru: {
        title: `${PNOTE.waves_prov.n_total} provincias, tres patrones de evolución (agrupados en SE 40–51 · evaluados a SE ${lwNum})`,
        unit: "provincias",
        groups: provGroups,
      },
      lima: {
        title: `${PNOTE.waves_lima.n_total} distritos de Lima y Callao, tres patrones (agrupados en SE 40–51 · evaluados a SE ${lwNum})`,
        unit: "distritos",
        groups: limaGroups,
      },
    };

    // Moment 1 Pulse card: adapts cleanly whether there is an open week or a freshly closed 7-day week!
    const pulseCardHtml = hasOpenWeek
      ? `<div class="ie-card ie-pulse">
          <div>
            <h3>Pulso de la semana en curso · SE ${dp.open_iso_week} (al ${esc(cutShort)})</h3>
            <div class="ie-barrow">
              <div class="ie-barlabel"><span>Esperadas en 7 días completos</span><strong>${fmtInt(dpNat.open_exp7)}</strong></div>
              <div class="ie-track"><div class="ie-fill expected" style="width:${Math.min(100, (dpNat.open_exp7 / Math.max(4500, dpNat.open_obs * 1.08)) * 100).toFixed(1)}%"></div></div>
            </div>
            <div class="ie-barrow">
              <div class="ie-barlabel"><span>Registradas en solo ${openDays} días (aún con rezago)</span><strong style="color:var(--nav);">${fmtInt(dpNat.open_obs)}</strong></div>
              <div class="ie-track"><div class="ie-fill" style="width:${Math.min(100, (dpNat.open_obs / Math.max(4500, dpNat.open_obs * 1.08)) * 100).toFixed(1)}%"></div></div>
              <div class="ie-scale"><span>0</span><span>2,500</span><span>5,000+</span></div>
            </div>
            <p class="ie-source">Valores absolutos de una semana parcial (${openDays} de 7 días). Ritmo de ~${rateOpen}/día frente a ~${rateLw}/día en SE ${lwNum}; el rezago puede incrementar las cifras.</p>
          </div>
          <div>
            <div class="ie-pulse-big">${fmtSigned(openOver)}</div>
            <p style="font-weight:700;margin-top:6px;font-size:13.5px;">Defunciones registradas por encima del total esperado para toda la semana cuando aún faltan ${Math.max(0, 7 - openDays)} días.</p>
            <p class="ie-source">La señal se mantiene robusta incluso bajo líneas base más conservadoras (ver tabla de sensibilidad abajo).</p>
          </div>
        </div>`
      : `<div class="ie-card ie-pulse">
          <div>
            <h3>Cierre semanal · SE ${lwNum} completa (21–27 dic. · provisional)</h3>
            <div class="ie-barrow">
              <div class="ie-barlabel"><span>Esperadas en 7 días (base 2024–25)</span><strong>${fmtInt(lw.expected)}</strong></div>
              <div class="ie-track"><div class="ie-fill expected" style="width:${Math.min(100, (lw.expected / 5600) * 100).toFixed(1)}%"></div></div>
            </div>
            <div class="ie-barrow">
              <div class="ie-barlabel"><span>Registradas en SE ${lwNum} (7 días, domingo 27 aún con rezago)</span><strong style="color:var(--nav);">${fmtInt(lw.observed)}</strong></div>
              <div class="ie-track"><div class="ie-fill" style="width:${Math.min(100, (lw.observed / 5600) * 100).toFixed(1)}%"></div></div>
              <div class="ie-scale"><span>0</span><span>2,800</span><span>5,600</span></div>
            </div>
            <p class="ie-source">Al completarse los 7 días de SE ${lwNum}, el ritmo diario nacional subió de <strong>~${ratePrevW}/día</strong> (SE ${lwNum - 1}) a <strong>~${rateLw}/día</strong> (vs. ~${expDailyLw}/día esperadas). Como el domingo ${esc(lastSunShort)} arrastra ~1 día de rezago de carga, la cifra final de SE ${lwNum} podría revisarse ligeramente al alza.</p>
          </div>
          <div>
            <div class="ie-pulse-big">${fmtPct(lw.p_score_pct, 1)}</div>
            <p style="font-weight:700;margin-top:6px;font-size:13.5px;">${fmtSigned(lw.excess)} defunciones por encima de lo esperado en una sola semana (IC 95%: ${fmtInt(lw.excess_lo95)}–${fmtInt(lw.excess_hi95)}), superando el pico de SE ${lwNum - 1}.</p>
            <p class="ie-source">En las últimas 4 semanas (${esc(w4Lbl)}) el exceso suma <strong>${fmtSigned(r4.excess)} (${fmtPct(r4.p_score_pct, 1)})</strong>; la señal persiste bajo todas las líneas base alternativas.</p>
          </div>
        </div>`;

    // Metric 3 in Moment 1
    const metric3Html = hasOpenWeek
      ? `<div class="ie-metric">
          <span class="ie-metric-k">Semana en curso (SE ${dp.open_iso_week} · ${openDays} de 7 días)</span>
          <strong>${fmtSigned(excessDailyOpen)}/día</strong>
          <p><b style="color:var(--nav);">${fmtPct(pctDailyOpen, 1)} sobre lo esperado diario</b> (${rateOpen} vs. ${Math.round(expDailyOpen)}/día)</p>
          <small>${fmtInt(dpNat.open_obs)} registradas en ${openDays} días · preliminar, sujeta a rezago.</small>
        </div>`
      : `<div class="ie-metric">
          <span class="ie-metric-k">Últimas 4 semanas cerradas (${esc(w4Lbl)})</span>
          <strong>${fmtSigned(r4.excess)}</strong>
          <p><b style="color:var(--nav);">${fmtPct(r4.p_score_pct, 1)} sobre lo esperado</b> (${fmtInt(r4.observed)} vs. ${fmtInt(r4.expected)})</p>
          <small>IC 95%: ${fmtInt(r4.excess_lo95)}–${fmtInt(r4.excess_hi95)} · bloque de aceleración aguda.</small>
        </div>`;

    host.innerHTML = `
      <!-- Hero compacto con controles integrados en una sola línea -->
      <section class="ie-hero">
        <div class="ie-hero-top">
          <div class="ie-eyebrow"><span class="ie-dot"></span>Nota de política · Perú · Corte ${esc(cutShort)} (SE ${lwNum} cerrada al ${esc(lastSunShort)} · provisional)</div>
          <div class="ie-toolbar-tools">
            <div class="ie-view-toggle" role="group" aria-label="Modo de lectura">
              <button type="button" class="active" id="ie-btn-tabs">Por momentos (1–5)</button>
              <button type="button" id="ie-btn-full">Documento completo</button>
            </div>
            <button type="button" class="btn" id="ie-btn-copy">Copiar enlace</button>
            <button type="button" class="btn" id="ie-btn-print">PDF</button>
            <button type="button" class="btn primary" id="ie-btn-daily">Pulso diario →</button>
          </div>
        </div>
        <h1>La mortalidad en la Costa peruana ha alcanzado niveles extraordinarios. <em>Los datos nos permiten anticipar la respuesta.</em></h1>
        <p class="ie-hero-lead">
          Sabemos dónde la situación es más grave, dónde se está agravando y qué población requiere mayor protección. <strong>Es momento de convertir esta información en decisiones.</strong>
        </p>
      </section>

      <!-- ======================== 5 MOMENTOS DE TRABAJO ======================== -->
      <section class="ie-deck" aria-label="De la inteligencia epidemiológica a la acción pública">
        <div class="ie-deck-title">De la inteligencia epidemiológica a la acción pública</div>
        <div class="ie-folder-tabs" role="tablist" aria-label="Cinco momentos de trabajo">
          <button type="button" class="ie-ftab active" role="tab" aria-selected="true" data-ie-step="1" style="--fc:var(--c1);--fbg:var(--c1-bg);--fbd:var(--c1-bd)">
            <div class="ie-fnum">01</div>
            <div class="ie-ftitle">Detectar</div>
            <div class="ie-fq">¿Qué ocurre?</div>
          </button>
          <button type="button" class="ie-ftab" role="tab" aria-selected="false" data-ie-step="2" style="--fc:var(--c2);--fbg:var(--c2-bg);--fbd:var(--c2-bd)">
            <div class="ie-fnum">02</div>
            <div class="ie-ftitle">Comprender</div>
            <div class="ie-fq">¿Cómo y por qué ocurre?</div>
          </button>
          <button type="button" class="ie-ftab" role="tab" aria-selected="false" data-ie-step="3" style="--fc:var(--c3);--fbg:var(--c3-bg);--fbd:var(--c3-bd)">
            <div class="ie-fnum">03</div>
            <div class="ie-ftitle">Orientar</div>
            <div class="ie-fq">¿Qué debemos hacer?</div>
          </button>
          <button type="button" class="ie-ftab" role="tab" aria-selected="false" data-ie-step="4" style="--fc:var(--c4);--fbg:var(--c4-bg);--fbd:var(--c4-bd)">
            <div class="ie-fnum">04</div>
            <div class="ie-ftitle">Configurar</div>
            <div class="ie-fq">¿Cómo organizamos la respuesta?</div>
          </button>
          <button type="button" class="ie-ftab" role="tab" aria-selected="false" data-ie-step="5" style="--fc:var(--c5);--fbg:var(--c5-bg);--fbd:var(--c5-bd)">
            <div class="ie-fnum">05</div>
            <div class="ie-ftitle">Conducir</div>
            <div class="ie-fq">¿Estamos logrando resultados?</div>
          </button>
        </div>

        <div class="ie-stage" id="ie-stage">
          <!-- ==================== MOMENTO 1: DETECTAR ==================== -->
          <article class="ie-step-panel active" id="ie-step-1" style="--sc:var(--c1);--pbg:var(--c1-bg);--pbd:var(--c1-bd);">
            <div class="ie-step-head">
              <div>
                <div class="ie-step-badge">Momento 1 · Detectar</div>
                <h2>Reconocer la anomalía y medir su gravedad</h2>
              </div>
              <div class="ie-step-pill">¿Está ocurriendo algo fuera de lo esperado?</div>
            </div>

            <div class="ie-grid-3" style="margin-bottom:13px;">
              <div class="ie-metric">
                <span class="ie-metric-k">Última semana cerrada (SE ${lwNum} · provisional)</span>
                <strong>${fmtSigned(lw?.excess)}</strong>
                <p><b style="color:var(--nav);">${fmtPct(lw?.p_score_pct, 1)} sobre lo esperado</b> (${fmtInt(lw?.observed)} vs. ${fmtInt(lw?.expected)})</p>
                <small>IC 95%: ${fmtInt(lw?.excess_lo95)}–${fmtInt(lw?.excess_hi95)} · ~${rateLw} def./día.</small>
              </div>
              ${metric3Html}
              <div class="ie-metric">
                <span class="ie-metric-k">Últimas 12 semanas cerradas (${esc(w12Lbl)})</span>
                <strong>${fmtSigned(r12.excess)}</strong>
                <p><b style="color:var(--nav);">${fmtPct(r12.p_score_pct, 1)} sobre lo esperado</b> · defunciones adicionales</p>
                <small>IC 95%: ${fmtInt(r12.excess_lo95)}–${fmtInt(r12.excess_hi95)} · base 2024–25.</small>
              </div>
            </div>

            ${pulseCardHtml}

            <details>
              <summary>Ver sensibilidad a la línea base (2024–25 sin tendencia vs. tendencia lineal vs. 2018–19 ajustado)</summary>
              <div class="inside ie-scrolltable">
                <p style="margin-bottom:8px;">La magnitud acumulada cambia según la línea base —por ejemplo, con tendencia lineal 2024–25 el exceso de 12 semanas baja a <strong>${fmtSigned(trend12.excess)}</strong> (IC: ${fmtInt(trend12.excess_lo95)}–${fmtInt(trend12.excess_hi95)}) al incorporar la deriva observada tras el quiebre de 2023—, pero en <strong>todas</strong> las especificaciones SE ${lwNum} supera el <strong>+${Math.floor(minSensLwPct)}%</strong>.</p>
                <table>
                  <thead><tr><th>Línea base comparada</th><th class="num">SE ${lwNum} (1 sem.)</th><th class="num">Últimas 12 sem. (IC 95%)</th><th class="num">% 12 sem.</th></tr></thead>
                  <tbody>${sensRowsHtml}</tbody>
                </table>
              </div>
            </details>

            <div class="ie-notice"><strong>Señal validada y en expansión.</strong> En SE ${lwNum} (21–27 dic.), el exceso nacional escaló a <strong>${fmtPct(lw?.p_score_pct, 1)}</strong> y supera el +${Math.floor(minSensLwPct)}% incluso con la línea base más conservadora mostrada. El cierre completo de SE ${lwNum} descarta que la semana navideña haya sido una meseta estable.</div>
            <div class="ie-moment-product"><div><span>Producto de este momento</span><h3>Señal epidemiológica que amerita investigación y acción</h3><p>Exceso extraordinario, acelerado en el cierre de SE ${lwNum} y robusto ante distintas líneas base; los últimos 1–2 días siguen sujetos a rezago de registro.</p></div></div>
            <div class="ie-step-nav"><span class="ie-muted-sm">Vigilancia de mortalidad · corte ${esc(cutShort)}</span><button type="button" class="btn primary" data-ie-go="2">2 · Comprender →</button></div>
          </article>

          <!-- ==================== MOMENTO 2: COMPRENDER ==================== -->
          <article class="ie-step-panel" id="ie-step-2" style="--sc:var(--c2);--pbg:var(--c2-bg);--pbd:var(--c2-bd);">
            <div class="ie-step-head">
              <div>
                <div class="ie-step-badge">Momento 2 · Comprender</div>
                <h2>Laboratorio de inteligencia epidemiológica</h2>
              </div>
              <div class="ie-step-pill">¿Cómo se configura la anomalía y qué podría explicarla?</div>
            </div>

            <div class="ie-invest-loop">
              <div><strong>Caracterizar</strong><small>Tiempo, territorio, población, redes y causas</small></div>
              <span>⇄</span>
              <div><strong>Formular hipótesis</strong><small>Mecanismos plausibles y explicaciones alternativas</small></div>
              <span>⇄</span>
              <div><strong>Contrastar y refinar</strong><small>Nueva evidencia, contradicciones e incertidumbre</small></div>
            </div>
            <p class="ie-source" style="margin:0 0 10px;">Proceso iterativo: ninguna dimensión es un paso obligatorio anterior a las demás. La caracterización y la investigación causal se retroalimentan.</p>

            <div class="ie-research-tabs" role="tablist" aria-label="Dimensiones de investigación">
              <button role="tab" aria-selected="true" class="active" type="button" data-ie-res="territory">Tiempo y territorio</button>
              <button role="tab" aria-selected="false" type="button" data-ie-res="population">Población y redes</button>
              <button role="tab" aria-selected="false" type="button" data-ie-res="causes">Causas e hipótesis</button>
            </div>

            <!-- Sub-panel 2A: Tiempo y territorio -->
            <div class="ie-research-pane active" data-ie-pane="territory">
              <h3 class="ie-research-heading">¿Dónde, cuándo y con qué velocidad?</h3>
              <div class="ie-card">
                <div class="ie-charttop">
                  <h3 id="ie-chartTitle" style="margin:0;">${esc(datasets.peru.title)}</h3>
                  <div class="ie-pills" role="tablist" aria-label="Escala territorial">
                    <button type="button" role="tab" id="ie-tab-peru" aria-selected="true">Perú · ${PNOTE.waves_prov.n_total} provincias</button>
                    <button type="button" role="tab" id="ie-tab-lima" aria-selected="false">Lima y Callao · ${PNOTE.waves_lima.n_total} distritos</button>
                  </div>
                </div>
                <div class="ie-chartcols">
                  <div class="ie-plotwrap" id="ie-plotwrap">
                    <svg id="ie-trajectory" class="ie-chart" viewBox="0 0 600 325" role="img" aria-labelledby="ie-chartTitle"></svg>
                    <div class="ie-tooltip" id="ie-tooltip" hidden></div>
                    <p class="ie-source" style="margin-top:4px;">Seleccione un grupo a la derecha para resaltarlo; pulse de nuevo para ver los tres.</p>
                  </div>
                  <div class="ie-legend" id="ie-groups"></div>
                </div>
                <div class="ie-detailbox" id="ie-group-detail" aria-live="polite"></div>
                <details>
                  <summary>Ver cifras por semana (SE 47–49, SE 50, SE 51 y SE ${lwNum} completa) y acumulado 12 sem. (${esc(w12Lbl)})</summary>
                  <div class="inside ie-scrolltable">
                    <table>
                      <thead><tr><th>Patrón (agrupado en SE 40–51)</th><th class="num">Terr.</th><th class="num">SE 47–49</th><th class="num">SE 50</th><th class="num">SE 51</th><th class="num">SE ${lwNum} (7d)</th><th class="num">Exceso 12s</th></tr></thead>
                      <tbody id="ie-trajectory-table"></tbody>
                    </table>
                  </div>
                </details>
                <p class="ie-source">
                  <strong>Validación prospectiva (fuera de muestra) en SE ${lwNum}:</strong> el agrupamiento Ward se fijó sobre mortalidad natural de <strong>SE 40–51</strong> y se evalúa ahora con los <strong>7 días completos de SE ${lwNum} (21–27 dic., provisional)</strong> sin redefinir los grupos. A escala nacional, las 7 provincias de Costa Norte escalan de ${fmtPct(provGroups[0]?.values[2], 1)} a <strong>${fmtPct(provGroups[0]?.values[3], 1)}</strong> y las 11 provincias en aceleración (Lima, Callao, Ica) de ${fmtPct(provGroups[1]?.values[2], 1)} a <strong>${fmtPct(provGroups[1]?.values[3], 1)}</strong>, mientras las 25 provincias de Sierra/Selva retroceden de ${fmtPct(provGroups[2]?.values[2], 1)} a <strong>${fmtPct(provGroups[2]?.values[3], 1)}</strong>.
                </p>
              </div>
              <div class="ie-notice">
                <strong>Confirmación en los ${limaW3.n} distritos rezagados de Lima y Callao:</strong> la señal preliminar de 4 días observada en Navidad se confirmó al cerrar los 7 días completos de SE ${lwNum}: el grupo de SJL, Ate, Lince, Surquillo, Pueblo Libre, San Isidro y La Molina pasó de <strong>${fmtPct(limaW3.values[2], 1)} en SE 51 a ${fmtPct(limaW3.values[3], 1)} en SE ${lwNum}</strong> (${fmtPct(limaW3Jump, 1)} en una sola semana). Aunque parte del rebote puede incorporar regresión parcial a la media por haberse agrupado en SE 40–51, la magnitud en 7 días completos respalda la preparación inmediata en emergencias.
              </div>
            </div>

            <!-- Sub-panel 2B: Población y redes (100% dinámico SE 49–52) -->
            <div class="ie-research-pane" data-ie-pane="population">
              <h3 class="ie-research-heading">¿En quiénes y dónde ocurre la mortalidad?</h3>
              <div class="ie-card ie-agecard" style="margin-bottom:13px;">
                <div class="ie-agehero">
                  <strong>${fmtPct(st["80p"]?.ps_hi, 1)}</strong>
                  <p>Exceso relativo en personas de 80 años y más en los ${nTert} distritos de Lima y Callao con mayor tasa reportada de dengue (${esc(w4Lbl)}).</p>
                  <small class="ie-muted-sm" style="display:block;margin-top:6px;">En términos absolutos, <strong>60+ concentra el ${limaAge.share_60p.toFixed(1)}% del exceso</strong> en Lima y Callao (${fmtSigned(limaAge.exc_60p)} de ${fmtSigned(limaAge.total_exc)}) y el <strong>${peruAge.share_60p.toFixed(1)}% a escala nacional</strong> (${fmtSigned(peruAge.exc_60p)} de ${fmtSigned(peruAge.total_exc)}).</small>
                </div>
                <div>
                  <h3>Tanto en exceso relativo como absoluto, los adultos mayores concentran el golpe</h3>
                  <p style="font-size:13.5px;color:var(--ink-soft);">
                    El grupo de <strong>6 a 59 años también registra un exceso elevado (${fmtPct(st["6_59"]?.ps_hi, 1)} en distritos con mayor dengue y ${fmtPct(st["6_59"]?.ps_lo, 1)} en los de menor dengue; ${fmtSigned(st["6_59"]?.exc_tot)} defunciones, ${st["6_59"]?.share_lima_pct}% del exceso limeño)</strong>. Lo que no alcanza significación estadística en 6–59 años es la <strong>asociación con la tasa distrital de dengue</strong> (ρ = ${Number(st["6_59"]?.rho_dge).toFixed(2)}, p = ${Number(st["6_59"]?.p_dge).toFixed(3)}), lo cual no equivale a ausencia de exceso ni permite inferir por sí solo mayor participación del calor o la influenza.
                  </p>
                  <p class="ie-question">Más de la mitad de todas las muertes adicionales ocurren en mayores de 80 años (${fmtSigned(st["80p"]?.exc_tot)} en Lima/Callao; ${fmtSigned(pg["80p"]?.exc)} en el país) y más de 8 de cada 10 en mayores de 60.</p>
                </div>
              </div>

              <div class="ie-card" style="margin-bottom:13px;">
                <h3>Mayores de 80 años: contraste entre distritos (${esc(w4Lbl)})</h3>
                <div class="ie-barrow compact"><div class="ie-barlabel"><span>${nTert} distritos con menor tasa de dengue notificada (${fmtSigned(st["80p"]?.exc_lo)} def.)</span><strong>${fmtPct(st["80p"]?.ps_lo, 1)}</strong></div><div class="ie-track sm"><div class="ie-fill low" style="width:${Math.min(100, (st["80p"]?.ps_lo || 52) / 1.15).toFixed(1)}%"></div></div></div>
                <div class="ie-barrow compact"><div class="ie-barlabel"><span>${nTert} distritos con mayor tasa de dengue notificada (${fmtSigned(st["80p"]?.exc_hi)} def.)</span><strong style="color:var(--nav);">${fmtPct(st["80p"]?.ps_hi, 1)}</strong></div><div class="ie-track sm"><div class="ie-fill" style="width:${Math.min(100, (st["80p"]?.ps_hi || 102) / 1.15).toFixed(1)}%"></div></div><div class="ie-scale"><span>0%</span><span>60%</span><span>115%</span></div></div>
                <p class="ie-source"><strong>Brecha: +${Number(st["80p"]?.delta_pp).toFixed(1)} puntos porcentuales (ρ = +${Number(st["80p"]?.rho_dge).toFixed(2)}, p = ${Number(st["80p"]?.p_dge).toFixed(4)}).</strong> Asociación ecológica territorial, no atribución individual.</p>
              </div>

              <div class="ie-grid-2">
                <div class="ie-card">
                  <h3>Desglose por edad · absoluto y relativo (Lima y Callao, n = ${PNOTE.n_districts} · ${esc(w4Lbl)})</h3>
                  <div class="ie-scrolltable">
                    <table>
                      <thead><tr><th>Grupo de edad</th><th class="num">Exceso abs. (% tot.)</th><th class="num">Mayor DGE</th><th class="num">Menor DGE</th><th class="num">Spearman ρ</th><th class="num">Perú ${esc(w4Lbl)}</th></tr></thead>
                      <tbody>
                        <tr><td><strong>80 años y más</strong></td><td class="num"><strong style="color:#901031;">${fmtSigned(st["80p"]?.exc_tot)} (${st["80p"]?.share_lima_pct}%)</strong></td><td class="num"><strong>${fmtPct(st["80p"]?.ps_hi, 1)}</strong></td><td class="num">${fmtPct(st["80p"]?.ps_lo, 1)}</td><td class="num">${st["80p"]?.rho_dge >= 0 ? "+" : ""}${Number(st["80p"]?.rho_dge).toFixed(2)} <span class="ie-muted-sm">(p=${Number(st["80p"]?.p_dge).toFixed(3)})</span></td><td class="num"><strong>${fmtSigned(pg["80p"]?.exc)} (${pg["80p"]?.share_pct}%)</strong></td></tr>
                        <tr><td><strong>60 a 79 años</strong></td><td class="num"><strong>${fmtSigned(st["60_79"]?.exc_tot)} (${st["60_79"]?.share_lima_pct}%)</strong></td><td class="num">${fmtPct(st["60_79"]?.ps_hi, 1)}</td><td class="num">${fmtPct(st["60_79"]?.ps_lo, 1)}</td><td class="num">${st["60_79"]?.rho_dge >= 0 ? "+" : ""}${Number(st["60_79"]?.rho_dge).toFixed(2)} <span class="ie-muted-sm">(p=${Number(st["60_79"]?.p_dge).toFixed(3)})</span></td><td class="num">${fmtSigned(pg["60_79"]?.exc)} (${pg["60_79"]?.share_pct}%)</td></tr>
                        <tr><td><strong>6 a 59 años</strong></td><td class="num">${fmtSigned(st["6_59"]?.exc_tot)} (${st["6_59"]?.share_lima_pct}%)</td><td class="num">${fmtPct(st["6_59"]?.ps_hi, 1)}</td><td class="num">${fmtPct(st["6_59"]?.ps_lo, 1)}</td><td class="num">${st["6_59"]?.rho_dge >= 0 ? "+" : ""}${Number(st["6_59"]?.rho_dge).toFixed(2)} <span class="ie-muted-sm">(p=${Number(st["6_59"]?.p_dge).toFixed(3)})</span></td><td class="num">${fmtSigned(pg["6_59"]?.exc)} (${pg["6_59"]?.share_pct}%)</td></tr>
                        <tr><td><strong>0 a 5 años</strong></td><td class="num">${fmtSigned(st["0_5"]?.exc_tot)} (${st["0_5"]?.share_lima_pct}%)</td><td class="num">${fmtPct(st["0_5"]?.ps_hi, 1)}</td><td class="num">${fmtPct(st["0_5"]?.ps_lo, 1)}</td><td class="num">${st["0_5"]?.rho_dge >= 0 ? "+" : ""}${Number(st["0_5"]?.rho_dge).toFixed(2)} <span class="ie-muted-sm">(p=${Number(st["0_5"]?.p_dge).toFixed(3)})</span></td><td class="num">${fmtSigned(pg["0_5"]?.exc)} (${pg["0_5"]?.share_pct}%)</td></tr>
                      </tbody>
                    </table>
                  </div>
                  <p class="ie-source"><strong>Conciliación de totales (${esc(w4Lbl)}, corte ${esc(cutShort)}):</strong> los ${fmtSigned(peruAge.total_exc)} del cuadro nacional corresponden a <strong>mortalidad natural</strong> (promedio simple 2024–25, edades 0–120), frente a los <strong>${fmtSigned(r4.excess)}</strong> de «Detectar» (todas las causas, modelo armónico Serfling). En Lima y Callao, la tabla cubre los ${PNOTE.n_districts} distritos mayores (${fmtSigned(limaAge.total_exc)} naturales). Comparar formalmente la asociación dengue-mortalidad entre edades requiere términos de interacción.</p>
                </div>

                <div class="ie-card">
                  <h3>Desglose por red e institución (distrito de residencia, ${esc(w4Lbl)})</h3>
                  <div class="ie-scrolltable">
                    <table>
                      <thead><tr><th>Lugar / Red</th><th class="num">Mayor DGE</th><th class="num">Menor DGE</th><th class="num">Brecha</th><th class="num">En 80+ (obs/esp)</th></tr></thead>
                      <tbody>${instRowsHtml}</tbody>
                    </table>
                  </div>
                  ${segBadgesHtml ? `<div style="margin-top:9px;display:flex;flex-wrap:wrap;gap:6px;align-items:center;"><span class="ie-muted-sm" style="font-weight:700;">Por seguro nacional (SE ${lwNum}):</span> ${segBadgesHtml}</div>` : ""}
                  <p class="ie-source">
                    <strong>Lectura por red:</strong> el exceso es positivo en <strong>todas</strong> las redes y domicilios tanto en distritos de mayor como de menor tasa DGE. En <strong>Clínicas Privadas</strong> la brecha (+${Number((PNOTE.institutions || []).find((x) => x.label.includes("Privad"))?.delta_pp ?? 68.6).toFixed(1)} pp) refleja sobre todo el bajo exceso en distritos residenciales de menor dengue (+${Number((PNOTE.institutions || []).find((x) => x.label.includes("Privad"))?.ps_lo ?? 8.5).toFixed(1)}%), mientras en los de mayor dengue alcanza un nivel similar a MINSA y EsSalud.
                  </p>
                </div>
              </div>
            </div>

            <!-- Sub-panel 2C: Causas e hipótesis -->
            <div class="ie-research-pane" data-ie-pane="causes">
              <h3 class="ie-research-heading">¿Qué mecanismos podrían explicar la anomalía?</h3>
              <div id="ie-ucod-mosaic-host"></div>

              <div class="ie-grid-2" style="margin-bottom:13px;">
                <div class="ie-card">
                  <h3>Tres exposiciones y posibles mecanismos de interacción</h3>
                  <svg viewBox="0 0 420 248" style="max-width:460px;width:100%;height:auto;display:block;margin:6px auto;" role="img" aria-label="Hipótesis causal compuesta">
                    <defs><marker id="ie-arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0L10 5L0 10" fill="#78716c"/></marker></defs>
                    <g fill="#faf6f7" stroke="#e5dcde"><rect x="6" y="6" width="130" height="44" rx="10"/><rect x="145" y="6" width="130" height="44" rx="10"/><rect x="284" y="6" width="130" height="44" rx="10"/></g>
                    <g text-anchor="middle" font-size="12.5" font-weight="700" fill="#1c1917"><text x="71" y="33">Calor nocturno</text><text x="210" y="33">Dengue</text><text x="349" y="33">Influenza</text></g>
                    <g fill="none" stroke="#78716c" stroke-width="1.5" stroke-dasharray="5 4" marker-end="url(#ie-arr)"><path d="M71 50V63L158 90"/><path d="M210 50V90"/><path d="M349 50V63L262 90"/><path d="M210 152V188"/></g>
                    <rect x="54" y="92" width="312" height="58" rx="10" fill="#fff8e6" stroke="#d97736"/>
                    <text x="210" y="116" text-anchor="middle" font-size="13" font-weight="700" fill="#1c1917">Posibles descompensaciones agudas</text>
                    <text x="210" y="135" text-anchor="middle" font-size="11" fill="#57534e">Cardiovasculares, respiratorias, metabólicas y renales</text>
                    <rect x="54" y="190" width="312" height="52" rx="10" fill="#fdf1f4" stroke="#901031"/>
                    <text x="210" y="212" text-anchor="middle" font-size="13" font-weight="800" fill="#901031">Exceso de mortalidad observado</text>
                    <text x="210" y="229" text-anchor="middle" font-size="11" fill="#57534e">Concentrado en adultos mayores (${peruAge.share_60p.toFixed(0)}–${limaAge.share_60p.toFixed(0)}% en 60+)</text>
                  </svg>
                  <p class="ie-source">Flechas discontinuas: hipótesis de trabajo. La evidencia ecológica disponible es compatible con varios mecanismos simultáneos y no reemplaza el diagnóstico clínico.</p>
                </div>

                <div class="ie-card">
                  <h3>Escenario explicativo cuantitativo nacional (panel ecológico SE 48–51)</h3>
                  <p class="ie-muted-sm" style="margin-bottom:8px;">Modelo de referencia de «Explicar» sobre panel de 26 regiones (${fmtInt(decompBlk?.excess_natural || 4728)} def. naturales en SE 48–51, ventana de disponibilidad simultánea de clima ERA5-Land y FluNet; los demás cuadros de esta nota ya incorporan ${esc(w4Lbl)} al ${esc(cutShort)}). Pesos orientativos, no fracciones causales identificadas.</p>
                  ${decompBarsHtml}
                  <p class="ie-source"><strong>Lectura prudente:</strong> el modelo asigna el mayor peso al calor nocturno (45.8%); el componente asociado a DGE (26.8%) no separa subregistro, descompensaciones precipitadas por dengue o presión asistencial. En mayores de 80 años de Lima y Callao (${esc(w4Lbl)}), solo <strong>${PNOTE.deng_80p_lima ?? 5} actas (${PNOTE.deng_80p_share ?? 0.4}%)</strong> consignan dengue como causa básica UCOD.</p>
                </div>
              </div>

              <div class="ie-card" style="margin-bottom:13px;">
                <h3>El impacto del dengue podría exceder las defunciones certificadas como dengue</h3>
                <div class="ie-mechanisms">
                  <div><strong>Infección no reconocida</strong><p>Dengue no diagnosticado o no consignado en el certificado de defunción.</p><small>Contrastar causas múltiples, laboratorio e historia clínica.</small></div>
                  <div><strong>Descompensación precipitada</strong><p>Infección que puede precipitar eventos agudos en personas con enfermedades crónicas.</p><small>Contrastar exposición reciente, mecanismo clínico y grupo comparador.</small></div>
                  <div><strong>Presión asistencial</strong><p>Posible deterioro de la oportunidad o capacidad de respuesta de los servicios.</p><small>Contrastar ocupación, demoras y letalidad ajustada.</small></div>
                </div>
                <p class="ie-source">Mecanismos potencialmente concurrentes; el modelo ecológico no los separa. No sumar como si fueran componentes independientes.</p>
              </div>

              <div class="ie-grid-2">
                <div class="ie-card">
                  <h3>Contraste distrital en Lima y Callao (n = ${PNOTE.n_districts} · ${esc(w4Lbl)})</h3>
                  <p class="ie-muted-sm" style="margin-bottom:10px;">Incluso en los ${nTert} distritos con menor tasa notificada de dengue existe un exceso elevado; en los de mayor tasa notificada el exceso es mayor.</p>
                  <div class="ie-barrow">
                    <div class="ie-barlabel"><span>${nTert} distritos de menor tasa DGE</span><strong style="color:#b45309;">${fmtPct(st.all?.ps_lo, 1)}</strong></div>
                    <div class="ie-track"><div class="ie-fill low" style="width:${Math.min(100, (st.all?.ps_lo || 44.9) / 0.85).toFixed(1)}%"></div></div>
                  </div>
                  <div class="ie-barrow">
                    <div class="ie-barlabel"><span>${nTert} distritos de mayor tasa DGE</span><strong style="color:var(--nav);">${fmtPct(st.all?.ps_hi, 1)}</strong></div>
                    <div class="ie-track"><div class="ie-fill" style="width:${Math.min(100, (st.all?.ps_hi || 70.1) / 0.85).toFixed(1)}%"></div></div>
                    <div class="ie-scale"><span>0%</span><span>40%</span><span>85%</span></div>
                  </div>
                  <p class="ie-source">Brecha territorial observada: <strong>+${Number(st.all?.delta_pp).toFixed(1)} pp</strong> (Spearman ρ = +${Number(st.all?.rho_dge).toFixed(2)}, p = ${Number(st.all?.p_dge).toFixed(4)}). Es una asociación ecológica territorial; no equivale a una fracción atribuible al dengue.</p>
                </div>

                <div class="ie-card">
                  <h3>Contraste por causas CIE-10 (UCOD en Lima y Callao, ${esc(w4Lbl)})</h3>
                  <p class="ie-muted-sm" style="margin-bottom:8px;">Solo el grupo cardiovascular alcanza significación nominal (p &lt; 0.05) frente a la tasa DGE; neumonía queda al borde (p = ${Number(st.pneu?.p_dge ?? 0.051).toFixed(3)}). Análisis exploratorio; considerar comparaciones múltiples y confusión residual.</p>
                  <div class="ie-scrolltable">
                    <table>
                      <thead><tr><th>Causa básica (UCOD)</th><th class="num">Mayor DGE</th><th class="num">Menor DGE</th><th class="num">Brecha</th><th class="num">Valor p</th><th>Resultado</th></tr></thead>
                      <tbody>${ucodRowsHtml}</tbody>
                    </table>
                  </div>
                </div>
              </div>

              <details>
                <summary>Consultar cautelas metodológicas y límites de esta evidencia</summary>
                <div class="inside">
                  <ul>
                    <li><strong>Regresión exploratoria frágil:</strong> el modelo multivariable de ${PNOTE.n_reg} distritos en ${esc(w4Lbl)} (R² = ${Number(olsTot.r2).toFixed(2)}; log tasa DGE: +${Number(olsTot.dge_b).toFixed(1)} pp/DE, p = ${Number(olsTot.dge_p).toFixed(3)}) utiliza 5 predictores para una muestra pequeña, no dispone de datos distritales de influenza y emplea grillas ERA5-Land de ~9 km (insuficientes para separar microclimas entre distritos vecinos). Parte del efecto térmico o viral residual podría confundirse con dengue.</li>
                    <li><strong>Por qué no usamos 2024 como prueba de sinergia:</strong> el año 2024 registró 6.6% menos defunciones en SINADEF que 2025 (recuperación gradual tras el quiebre de 2023), lo que empuja mecánicamente cualquier comparación directa 2024 vs. 2025 hacia cero o valores negativos.</li>
                    <li><strong>No son pruebas independientes:</strong> los desgloses por edad, institución y causa operan sobre el mismo conjunto de defunciones y distritos; aportan consistencia descriptiva, no validación externa independiente.</li>
                    <li><strong>Cierre metodológico:</strong> la verificación clínica y de laboratorio en emergencias (Momento 4 · Ruta de investigación) puede estimar prevalencia de infección y reforzar o debilitar hipótesis. Atribuir fracciones causales requiere además comparación válida, temporalidad, ajuste de confusores y evaluación de sesgos; una prueba positiva no demuestra por sí sola la causa de una descompensación o muerte.</li>
                  </ul>
                </div>
              </details>

              <div class="ie-card" style="margin-top:13px;">
                <h3>Plausibilidad externa: tres hipótesis que admiten mecanismos compartidos</h3>
                <div class="ie-mechanisms">
                  <div><strong>Dengue</strong><p>Una cohorte de Singapur (65,207 adultos con dengue confirmado) observó mayor riesgo cardiovascular en los 30 días posteriores: <strong>OR ajustado 2.92 para eventos cardiovasculares mayores (MACE)</strong> y 10.63 para un compuesto amplio que incluye arritmias y trombosis. En mayores de 60 años, el exceso absoluto fue de <strong>1.25 eventos por cada 100 personas</strong>.</p><small><a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC12554185/" target="_blank" rel="noopener">Estudio de cohorte (PMC12554185)</a> · Desenlace distinto al de influenza; no comparar directamente ni extrapolar a Perú.</small></div>
                  <div><strong>Estrés térmico</strong><p>La exposición a calor extremo puede agravar enfermedades cardiovasculares, respiratorias, diabéticas y renales, aun sin registro de golpe de calor.</p><small><a href="https://www.who.int/news-room/fact-sheets/detail/climate-change-heat-and-health" target="_blank" rel="noopener">OMS · Calor y salud</a>.</small></div>
                  <div><strong>Influenza</strong><p>Un estudio de casos autocontrolados estimó una razón de incidencias de <strong>infarto agudo de miocardio de 6.05</strong> (IC 95% 3.86–9.50) durante los siete días posteriores a influenza confirmada.</p><small><a href="https://www.nejm.org/doi/full/10.1056/NEJMoa1702090" target="_blank" rel="noopener">NEJM · Kwong et al.</a> (mide solo infarto en 7 días; no comparable directamente con el compuesto de 30 días de dengue); <a href="https://www.paho.org/es/documentos/actualizacion-regional-influenza-otros-virus-respiratorios-semana-epidemiologica-46-27" target="_blank" rel="noopener">OPS · SE 46 de 2026</a>.</small></div>
                </div>
                <p class="ie-source">Evidencia de plausibilidad biológica y epidemiológica con desenlaces y ventanas distintas entre sí; no valida los pesos del escenario ecológico peruano.</p>
              </div>
            </div>

            <div class="ie-synthesis">
              <h3>Diagnóstico situacional provisional (${esc(w4Lbl)})</h3>
              <p>Exceso extraordinario y aún en escalada al cierre de SE ${lwNum} (${fmtPct(lw?.p_score_pct, 1)} nacional; ${fmtPct(provGroups[0]?.values[3], 1)} en el grupo de Costa Norte); tanto el mayor exceso relativo (${fmtPct(st["80p"]?.ps_hi, 1)} en 80+ de alto dengue) como más de la mitad del exceso absoluto (${pg["80p"]?.share_pct ?? 52}–${st["80p"]?.share_lima_pct ?? 56}% en 80+; ${peruAge.share_60p.toFixed(0)}–${limaAge.share_60p.toFixed(0)}% en 60+) se concentran en adultos mayores, con incremento simultáneo en todas las redes asistenciales, seguros y domicilios. Las diferencias ecológicas por dengue y edad, junto con la concurrencia de causas de muerte, justifican contrastar clínicamente los posibles efectos del calor, el dengue, la influenza y la presión asistencial.</p>
              <p style="margin-top:6px;"><strong>Incertidumbres críticas:</strong> contribuciones causales individuales, completitud del último día, exposición térmica local y circulación viral distrital. La evidencia disponible permite actuar sin esperar a resolverlas todas.</p>
            </div>
            <div class="ie-moment-product"><div><span>Producto de este momento</span><h3>Diagnóstico situacional e hipótesis por contrastar</h3><p>Patrones observados, hipótesis compatibles, contradicciones, incertidumbres y nuevas preguntas de investigación.</p></div></div>
            <div class="ie-step-nav"><button type="button" class="btn" data-ie-go="1">← 1 · Detectar</button><button type="button" class="btn primary" data-ie-go="3">3 · Orientar →</button></div>
          </article>

          <!-- ==================== MOMENTO 3: ORIENTAR ==================== -->
          <article class="ie-step-panel" id="ie-step-3" style="--sc:var(--c3);--pbg:var(--c3-bg);--pbd:var(--c3-bd);">
            <div class="ie-step-head">
              <div>
                <div class="ie-step-badge">Momento 3 · Orientar</div>
                <h2>Transformar la evidencia en prioridades de intervención</h2>
              </div>
              <div class="ie-step-pill">¿Dónde, cuándo, sobre quiénes y con qué propósito?</div>
            </div>
            <div class="ie-decision-banner"><strong>Una misma señal no conduce a una respuesta uniforme.</strong> El diagnóstico se reorganiza según las decisiones que deben tomar los responsables de la respuesta. Estas son prioridades propuestas, no acciones oficialmente activadas.</div>

            <div class="ie-card" style="margin-bottom:13px;">
              <h3>Decisión territorial: contener, anticipar y vigilar</h3>
              <p class="ie-muted-sm">Agrupamiento descriptivo SE 40–51 evaluado al cierre completo de SE ${lwNum} (${esc(w12Lbl)}). No constituye un ranking causal.</p>
              <div class="ie-priority-grid">
                <div class="ie-priority contain"><span>Contener · ahora</span><h4>${provGroups[0]?.n ?? 7} provincias de crisis instalada</h4><b>${fmtSigned(provGroups[0]?.excess)}</b><small>Exceso 12 sem. · SE ${lwNum}: ${fmtPct(provGroups[0]?.values[3], 1)}</small><p>Predomina Costa Norte. Proteger a vulnerables y sostener capacidad asistencial máxima; ejemplos: Chiclayo, Trujillo, Piura.</p></div>
                <div class="ie-priority anticipate"><span>Anticipar · ahora</span><h4>${provGroups[1]?.n ?? 11} provincias en aceleración</h4><b>${fmtSigned(provGroups[1]?.excess)}</b><small>Exceso 12 sem. · SE ${lwNum}: ${fmtPct(provGroups[1]?.values[3], 1)}</small><p>Lima, Callao, Ica y otros ejes costeros. En Lima y Callao, los ${limaW3.n} distritos rezagados confirmaron su despegue en SE ${lwNum} (${fmtPct(limaW3.values[3], 1)}).</p></div>
                <div class="ie-priority watch"><span>Vigilar · diariamente</span><h4>${provGroups[2]?.n ?? 25} provincias de menor incremento grupal</h4><b>${fmtSigned(provGroups[2]?.excess)}</b><small>Exceso 12 sem. · SE ${lwNum}: ${fmtPct(provGroups[2]?.values[3], 1)}</small><p>Predominan Sierra y Selva, con focos locales puntuales (p. ej. Madre de Dios). Mantener vigilancia activa por provincia.</p></div>
              </div>
              <p class="ie-source">Grupos de las ${PNOTE.waves_prov.n_total} provincias analizadas, no total nacional. El conjunto de ${PNOTE.waves_lima.n_total} distritos de Lima y Callao se analiza en otra escala; no sumar con provincias.</p>
            </div>

            <div class="ie-grid-2" style="margin-bottom:13px;">
              <div class="ie-card">
                <h3>¿A quiénes proteger primero?</h3>
                <div class="ie-orient-hl"><strong>60+ / 80+</strong><span>${peruAge.share_60p.toFixed(1)}% del exceso nacional y ${limaAge.share_60p.toFixed(1)}% en Lima y Callao</span></div>
                <p style="font-size:13px;color:var(--ink-soft);">Priorizar por vulnerabilidad clínica, funcional y social, particularmente quienes viven solos o con dependencia. Más de la mitad de todas las muertes adicionales en ${esc(w4Lbl)} ocurren en mayores de 80 años (${fmtSigned(pg["80p"]?.exc)} en el país; ${fmtSigned(st["80p"]?.exc_tot)} en Lima/Callao).</p>
                <p class="ie-source">Requiere padrones nominales autorizados y denominadores operativos por red y distrito.</p>
              </div>
              <div class="ie-card">
                <h3>¿Cuándo intervenir?</h3>
                <div class="ie-orient-hl"><strong>${limaW3.n}</strong><span>distritos con despegue confirmado en SE ${lwNum}</span></div>
                <p style="font-size:13px;color:var(--ink-soft);">El grupo rezagado de Lima (SJL, Ate, Lince, Surquillo, Pueblo Libre, San Isidro, La Molina) saltó de ${fmtPct(limaW3.values[2], 1)} (SE 51) a <strong>${fmtPct(limaW3.values[3], 1)}</strong> al completarse los 7 días de SE ${lwNum}. Corroborar hoy la demanda de emergencias y reforzar capacidad preventiva.</p>
                <p class="ie-source">La ventana de anticipación se acorta con cada semana que avanza la onda metropolitana.</p>
              </div>
            </div>

            <div class="ie-card">
              <h3>De la evidencia al producto de decisión</h3>
              <div class="ie-scrolltable">
                <table>
                  <thead><tr><th>Hallazgo</th><th>Decisión que informa</th><th>Producto accionable necesario</th></tr></thead>
                  <tbody>
                    <tr><td>Trayectorias territoriales diferenciadas</td><td>Contener, anticipar o vigilar</td><td>Lista de territorios y redes priorizados, con fecha y nivel de incertidumbre.</td></tr>
                    <tr><td>${peruAge.share_60p.toFixed(0)}–${limaAge.share_60p.toFixed(0)}% del exceso concentrado en mayores de 60 años (más de la mitad en 80+)</td><td>Priorizar protección de adultos mayores y crónicos</td><td>Denominadores y padrón nominal autorizado de personas vulnerables, residencia y red responsable.</td></tr>
                    <tr><td>Exceso simultáneo en EESS, seguros (EsSalud, SIS, Sanidades) y domicilio</td><td>Combinar fortalecimiento asistencial interinstitucional y atención comunitaria</td><td>Capacidad por establecimiento, tiempos de atención, cobertura domiciliaria y brechas.</td></tr>
                    <tr><td>Posible concurrencia de calor, dengue e influenza</td><td>Medidas pertinentes aun con incertidumbre causal</td><td>Alertas térmicas locales, capacidad diagnóstica, vigilancia de infecciones y rutas clínicas.</td></tr>
                    <tr><td>Asociaciones ecológicas y pesos sensibles a especificación</td><td>Priorizar investigación que cambie decisiones</td><td>Protocolo de contraste clínico y criterios de revisión de hipótesis.</td></tr>
                  </tbody>
                </table>
              </div>
            </div>

            <div class="ie-notice"><strong>Dos procesos simultáneos:</strong> reducir daños mediante medidas de protección pertinentes y reducir incertidumbre mediante investigación. No esperar al cierre causal para actuar de forma proporcional.</div>
            <div class="ie-moment-product"><div><span>Producto de este momento</span><h3>Prioridades diferenciadas y requerimientos de información</h3><p>Territorios, población, oportunidad y propósito de intervención; productos accionables que alimentan la configuración operativa.</p></div></div>
            <div class="ie-step-nav"><button type="button" class="btn" data-ie-go="2">← 2 · Comprender</button><button type="button" class="btn primary" data-ie-go="4">4 · Configurar →</button></div>
          </article>

          <!-- ==================== MOMENTO 4: CONFIGURAR ==================== -->
          <article class="ie-step-panel" id="ie-step-4" style="--sc:var(--c4);--pbg:var(--c4-bg);--pbd:var(--c4-bd);">
            <div class="ie-step-head">
              <div>
                <div class="ie-step-badge">Momento 4 · Configurar</div>
                <h2>Convertir las prioridades en una respuesta operativa</h2>
              </div>
              <div class="ie-step-pill">¿Cómo organizamos la producción y entrega de las intervenciones?</div>
            </div>
            <div class="ie-decision-banner"><strong>Configurar no es emitir una recomendación.</strong> Significa definir población objetivo, paquete, modalidad de entrega, responsable, capacidad, recursos, plazo y mecanismos de resolución. Las tres rutas propuestas se ejecutan en paralelo, bajo la conducción de la sala de crisis.</div>

            <div class="ie-card" style="margin-bottom:13px;">
              <h3>Línea de producción · protección nominal de adultos mayores</h3>
              <div class="ie-delivery-flow">
                <div><b>Identificar</b><span>Padrón autorizado y criterios de riesgo</span></div>
                <div><b>Localizar</b><span>Vivienda y red de atención</span></div>
                <div><b>Asignar</b><span>Responsable municipal / sanitario</span></div>
                <div><b>Entregar</b><span>Contacto, protección y seguimiento</span></div>
                <div><b>Resolver</b><span>Referencia y atención oportuna</span></div>
                <div><b>Verificar</b><span>Cobertura efectiva y resultados</span></div>
              </div>
              <p class="ie-source">Propuesta de diseño operativo: no implica disponibilidad actual de padrones, capacidad instalada ni presupuesto. Acceso nominal bajo autorización y protección de datos personales.</p>
            </div>

            <div class="ie-routes" style="margin-bottom:13px;">
              <article class="ie-route">
                <div class="ie-route-main">
                  <span class="ie-rtag teal">1 · Sin arrepentimiento (1–7 días)</span>
                  <h3>Proteger a adultos mayores y personas con enfermedades crónicas</h3>
                  <div class="ie-signal-box"><strong>Justificación:</strong> el exceso es alto incluso en distritos con menor tasa notificada de dengue (${fmtPct(st.all?.ps_lo, 1)} en ${esc(w4Lbl)}). Proteger a la población vulnerable frente al calor y la infección es pertinente aunque cambie la hipótesis causal.</div>
                  <h4>¿Qué hacer?</h4>
                  <ul>
                    <li>Activar alertas por estrés térmico con SENAMHI usando <strong>umbrales locales por zona o anomalías respecto de lo habitual</strong> (p. ej., >percentil 90 o +3 °C sobre la normal nocturna de cada zona): un umbral fijo de 24 °C dejaría fuera a distritos prioritarios como SJL o Ate (promedio 22.7 °C en Lima Este). Promover enfriamiento, hidratación individualizada según condición clínica y evaluación médica de medicación cuando corresponda.</li>
                    <li>Con municipios y redes de salud, identificar nominalmente y contactar en domicilio a mayores de 80+ y crónicos que viven solos o con dependencia funcional; priorizar señales de alarma y referencia oportuna.</li>
                    <li>Garantizar diagnóstico y tratamiento oportuno de influenza sospechada o confirmada en adultos mayores de alto riesgo; no demorar antivirales indicados por esperar laboratorio. La vacunación de 6–20 años no sustituye la protección directa de mayores de 60.</li>
                  </ul>
                  <p class="where"><strong>¿Dónde?</strong> Toda la Costa afectada y Lima Metropolitana, priorizando hogares vulnerables.</p>
                  <p class="owner"><strong>Responsables:</strong> MINSA, EsSalud, SENAMHI y gobiernos locales.</p>
                </div>
                <div class="outcome"><strong>Resultado esperado:</strong> prevenir descompensaciones graves, hospitalizaciones y muertes domiciliarias evitables.</div>
              </article>

              <article class="ie-route">
                <div class="ie-route-main">
                  <span class="ie-rtag red">2 · Anticipación territorial (1–5 días)</span>
                  <h3>Reforzar emergencias donde la mortalidad está acelerando</h3>
                  <div class="ie-signal-box"><strong>Señal confirmada en SE ${lwNum}:</strong> los ${limaW3.n} distritos rezagados de Lima y Callao pasaron de ${fmtPct(limaW3.values[2], 1)} (SE 51) a ${fmtPct(limaW3.values[3], 1)} al cerrarse los 7 días de SE ${lwNum}, mientras Costa Norte (${fmtPct(provGroups[0]?.values[3], 1)}) y Lima Norte (${fmtPct(limaGroups[0]?.values[3], 1)}) sostienen crisis instalada.</div>
                  <h4>¿Qué hacer?</h4>
                  <ul>
                    <li>Emitir una alerta clínica para emergencias públicas, EsSalud, Sanidades y privadas sobre manejo de adultos mayores con enfermedades crónicas ante la posible concurrencia de calor, dengue (incluyendo cuadros atípicos o sin fiebre clásica) e influenza.</li>
                    <li>Evaluar diariamente ocupación de emergencias, camas, capacidad diagnóstica y personal en los ${limaW3.n} distritos de aceleración reciente.</li>
                    <li>Reforzar triaje geriátrico, observación clínica y unidades de vigilancia clínica (UVICLIN) sin desatender los territorios con crisis instalada.</li>
                  </ul>
                  <p class="where"><strong>¿Dónde?</strong> SJL, Ate, Lince, Surquillo, Pueblo Libre, San Isidro y La Molina (preventivo) + Costa Norte, Lima Norte, SJM y Callao (contención).</p>
                  <p class="owner"><strong>Responsables:</strong> MINSA, DIRIS, EsSalud, Sanidades y clínicas privadas.</p>
                </div>
                <div class="outcome"><strong>Resultado esperado:</strong> evitar saturación asistencial súbita, demoras en triaje y letalidad intrahospitalaria evitable.</div>
              </article>

              <article class="ie-route">
                <div class="ie-route-main">
                  <span class="ie-rtag amber">3 · Investigar (iniciar en 48–72 h)</span>
                  <h3>Investigación clínica rápida con diseño comparativo</h3>
                  <div class="ie-signal-box"><strong>Brecha a resolver:</strong> la evidencia ecológica es sugestiva pero insuficiente; un resultado positivo aislado tampoco prueba causalidad directa sin grupo comparador.</div>
                  <h4>¿Qué hacer?</h4>
                  <ul>
                    <li>Iniciar un estudio rápido en emergencias sobre adultos ≥60 años ingresados por descompensación cardíaca, diabética, renal o neumonía.</li>
                    <li>Aplicar <strong>algoritmo diagnóstico de dengue (NAAT/RT-PCR o NS1 más IgM en fase aguda; IgM según tiempo de evolución)</strong> junto con <strong>panel viral respiratorio</strong>, aprovechando la capacidad molecular y serológica instalada en redes públicas, EsSalud y privadas.</li>
                    <li>Incluir hospitales MINSA, EsSalud y clínicas privadas, <strong>distritos de baja circulación de dengue como contraste</strong> y un <strong>grupo comparador</strong> comparable por edad, comorbilidad, red y periodo; iniciar auditoría de 50 historias clínicas de fallecidos 80+.</li>
                  </ul>
                  <p class="where"><strong>¿Dónde?</strong> Lima Norte, SJM, Miraflores y Callao + establecimientos de distritos de contraste.</p>
                  <p class="owner"><strong>Responsables:</strong> INS, CDC Perú, MINSA, EsSalud y clínicas privadas.</p>
                </div>
                <div class="outcome"><strong>Resultado esperado:</strong> evidencia clínica inicial (no certeza absoluta en 72 h) para recalibrar protocolos y comunicación de riesgo.</div>
              </article>
            </div>

            <div class="ie-card">
              <h3>Dimensionamiento aún por cerrar: de la prioridad a los recursos</h3>
              <div class="ie-scrolltable">
                <table>
                  <thead><tr><th>Ruta</th><th>Unidad de producción</th><th>Datos para dimensionar</th><th>Resultado a verificar</th></tr></thead>
                  <tbody>
                    <tr><td><strong>Proteger</strong></td><td>Persona priorizada con contacto y seguimiento efectivo</td><td>Personas elegibles, cobertura, frecuencia, capacidad y costo por equipo</td><td>Proporción atendida y referencia efectiva</td></tr>
                    <tr><td><strong>Anticipar / contener</strong></td><td>Red y establecimiento con capacidad de respuesta</td><td>Ingresos, ocupación, personal, camas, tiempos, diagnóstico</td><td>Oportunidad de atención y capacidad resolutiva</td></tr>
                    <tr><td><strong>Investigar</strong></td><td>Paciente elegible evaluado según protocolo; historia revisada</td><td>Flujo de pacientes, muestra, laboratorios, criterios y grupo comparador</td><td>Evidencia clínica inicial con indicadores de calidad</td></tr>
                  </tbody>
                </table>
              </div>
              <p class="ie-source">Acordar denominadores, metas, costos y presupuesto con MINSA, MEF, EsSalud y gobiernos subnacionales. No se han supuesto cifras de demanda ni de recursos.</p>
            </div>

            <div class="ie-moment-product"><div><span>Producto de este momento</span><h3>Plan operativo configurable y verificable</h3><p>Tres rutas, responsables, productos, indicadores y plazos propuestos; metas y recursos pendientes de dimensionamiento con las redes y municipios.</p></div></div>
            <div class="ie-step-nav"><button type="button" class="btn" data-ie-go="3">← 3 · Orientar</button><button type="button" class="btn primary" data-ie-go="5">5 · Conducir →</button></div>
          </article>

          <!-- ==================== MOMENTO 5: CONDUCIR ==================== -->
          <article class="ie-step-panel" id="ie-step-5" style="--sc:var(--c5);--pbg:var(--c5-bg);--pbd:var(--c5-bd);">
            <div class="ie-step-head">
              <div>
                <div class="ie-step-badge">Momento 5 · Conducir</div>
                <h2>Sala de crisis: conducir por resultados y adaptar la respuesta</h2>
              </div>
              <div class="ie-step-pill">¿Qué se está logrando y qué debemos ajustar?</div>
            </div>

            <article class="ie-route governance">
              <div class="ie-route-main">
                <span class="ie-rtag blue">Conducción y coordinación inmediata</span>
                <h3>Sala de crisis integrada · conducción diaria por resultados</h3>
                <div class="ie-signal-box"><strong>Lección de sensibilidad:</strong> el exceso acumulado de 12 semanas varía de ${fmtSigned(trend12.excess)} (con tendencia lineal) a ${fmtSigned(r12.excess)} (sin tendencia); gobernar por resultados exige acordar primero la métrica.</div>
                <h4>¿Qué hacer?</h4>
                <ul>
                  <li>Activar una sala de crisis diaria integrando SINADEF, dengue DGE, influenza, temperaturas mínimas nocturnas, vigilancia entomológica y ocupación hospitalaria, con responsabilidades y acciones acordadas diariamente entre los tres niveles de gobierno.</li>
                  <li>Acordar técnicamente la línea base e indicadores de <strong>letalidad hospitalaria y oportunidad de atención en 60+</strong> antes de vincular desembolsos presupuestales a metas.</li>
                  <li>Publicar diariamente datos agregados con indicación explícita de completitud y rezago (protegiendo datos nominales).</li>
                </ul>
                <p class="where"><strong>¿Dónde?</strong> Nivel nacional y redes hospitalarias priorizadas.</p>
                <p class="owner"><strong>Responsables:</strong> PCM, MINSA, CDC Perú, MEF, EsSalud, gobiernos regionales y gobiernos locales.</p>
              </div>
              <div class="outcome"><strong>Resultado esperado:</strong> pasar de compras reactivas de insumos a conducción diaria verificable por resultados.</div>
            </article>

            <div class="ie-double-monitor">
              <div class="ie-card">
                <h3>¿Qué ocurre con el problema?</h3>
                <ul>
                  <li>Exceso absoluto y relativo, con incertidumbre y rezago.</li>
                  <li>Velocidad de cambio y nuevas anomalías territoriales.</li>
                  <li>Defunciones según edad, seguro, causa y lugar.</li>
                  <li>Ingresos y letalidad hospitalaria.</li>
                </ul>
              </div>
              <div class="ie-card">
                <h3>¿Qué ocurre con la respuesta?</h3>
                <ul>
                  <li>Contacto y cobertura efectiva de protección.</li>
                  <li>Oportunidad de atención y capacidad operativa.</li>
                  <li>Recursos movilizados y brechas de capacidad.</li>
                  <li>Avance del contraste clínico y acciones pendientes.</li>
                </ul>
              </div>
            </div>

            <div class="ie-card" style="margin-bottom:13px;">
              <h3>Matriz diaria para la conducción de la respuesta</h3>
              <p class="ie-muted-sm" style="margin-bottom:9px;">Cada indicador debe informar una decisión operativa concreta, no solo alimentar un tablero.</p>
              <div class="ie-scrolltable">
                <table>
                  <thead><tr><th>Indicador diario</th><th>Desagregación</th><th>Decisión que informa</th></tr></thead>
                  <tbody>
                    <tr><td>Exceso absoluto y relativo de mortalidad (con IC y rezago)</td><td>Distrito, seguro, edad y causa</td><td>Priorizar territorios y población</td></tr>
                    <tr><td>Velocidad de cambio (media móvil 7d vs. semana previa)</td><td>Distrito y red</td><td>Anticipar refuerzos antes del pico</td></tr>
                    <tr><td>Ingresos de emergencia por descompensaciones crónicas</td><td>Red, EESS y edad (60+/80+)</td><td>Dimensionar camas y triaje geriátrico</td></tr>
                    <tr><td>Positividad a dengue (NS1/PCR/IgM) e influenza en estudio clínico</td><td>EESS, edad y contraste</td><td>Calibrar protocolos clínicos y comunicación</td></tr>
                    <tr><td>Letalidad intrahospitalaria y ocupación de emergencias</td><td>Establecimiento</td><td>Redistribuir personal y camas UVICLIN</td></tr>
                    <tr><td>Adultos mayores 80+ y crónicos contactados en domicilio</td><td>Distrito / municipio</td><td>Medir cobertura de contacto y seguimiento efectivo</td></tr>
                    <tr><td>Defunciones domiciliarias y temperaturas mínimas nocturnas</td><td>Distrito y edad</td><td>Activar alertas de calor e intervención local</td></tr>
                  </tbody>
                </table>
              </div>
            </div>

            <div class="ie-card">
              <h3>Ciclo diario de conducción y aprendizaje</h3>
              <div class="ie-delivery-flow">
                <div><b>1. Actualizar</b><span>Información y completitud</span></div>
                <div><b>2. Interpretar</b><span>Problema y respuesta</span></div>
                <div><b>3. Decidir</b><span>Prioridades y responsables</span></div>
                <div><b>4. Ejecutar</b><span>Acción y seguimiento</span></div>
                <div><b>5. Evaluar</b><span>Resultados y brechas</span></div>
                <div><b>6. Ajustar</b><span>Volver a detectar y comprender</span></div>
              </div>
              <p class="ie-source">No se presenta un tablero de ejecución ya activado. Se propone el patrón de conducción; metas, responsables confirmados y resultados requieren información oficial diaria.</p>
            </div>

            <div class="ie-moment-product"><div><span>Producto de este momento</span><h3>Respuesta adaptativa y aprendizaje</h3><p>Verificar la ejecución, contextualizar los cambios de mortalidad, identificar brechas y ajustar intervenciones; retroalimentar la detección y la investigación.</p></div></div>
            <div class="ie-step-nav"><button type="button" class="btn" data-ie-go="4">← 4 · Configurar</button><button type="button" class="btn primary" data-ie-go="1">↻ Volver a detectar</button></div>
          </article>
        </div>
      </section>

      <!-- ======================== CIERRE + REFERENCIAS + AUTORÍA ======================== -->
      <section class="ie-close">
        <h2>Un llamado constructivo al Gobierno</h2>
        <p>Los datos oficiales del propio Estado permiten reconocer la magnitud de esta anomalía, los territorios donde está instalada, aquellos donde está acelerándose y las poblaciones que requieren mayor protección.</p>
        <p>El desafío no es solamente producir más información, sino convertirla en decisiones operativas diarias. <b>Urge activar una sala de crisis integrada, con datos oportunos y abiertos, movilizar los tres niveles de Gobierno, anticipar la presión sobre los servicios y proteger prioritariamente a las poblaciones más vulnerables.</b></p>
        <p><strong>No necesitamos resolver todas las incertidumbres epidemiológicas para empezar a proteger vidas hoy.</strong></p>
      </section>

      <details>
        <summary>Referencias técnicas para las decisiones clínicas y alertas de calor</summary>
        <div class="inside">
          <ul>
            <li><a href="https://www.who.int/docs/librariesprovider2/default-document-library/who-hhap-guidance-exec-summary-eng-2026.pdf" target="_blank" rel="noopener">OMS · Planes de acción frente al calor (2026)</a>: umbrales locales y alertas vinculadas a medidas.</li>
            <li><a href="https://www.cdc.gov/dengue/es/hcp/diagnosis-testing/pruebas-clinicas.html" target="_blank" rel="noopener">CDC · Guía de pruebas clínicas de dengue</a>: selección de pruebas según fase de infección.</li>
            <li><a href="https://www.cdc.gov/flu/hcp/antivirals/summary-clinicians.html" target="_blank" rel="noopener">CDC · Antivirales para influenza</a>: tratamiento oportuno en grupos prioritarios cuando está indicado.</li>
          </ul>
          <p class="ie-source">Referencias para orientar decisiones; corresponde aplicar los protocolos nacionales vigentes. No validan las cifras ni la atribución causal del modelo local.</p>
        </div>
      </details>

      <section class="ie-authorship" aria-label="Autoría y descargo de responsabilidad">
        <div>
          <h4>Autoría y contacto</h4>
          <p><strong>Luis Cordero Muñoz</strong><br>
          Iniciativa independiente de análisis de datos abiertos en salud pública · <a href="#detectar" data-tab-jump="detectar">Monitor de Mortalidad en el Perú</a></p>
          <p style="margin-top:6px;">Código abierto (MIT) y metodología auditable en <a href="https://github.com/luchocordero001/sinadef-exceso-mortalidad-peru" target="_blank" rel="noopener">GitHub ↗</a>.</p>
        </div>
        <div>
          <h4>Nota de alcance y descargo de responsabilidad (Disclaimer)</h4>
          <p>Este documento constituye una <strong>nota técnica independiente de análisis exploratorio y recomendaciones de política pública</strong> elaborada a partir de datos abiertos oficiales del SINADEF (REUNIS/MINSA, corte ${esc(cutShort)}), DGE, WHO/OPS FluNet y ERA5-Land. No representa una posición oficial del MINSA, INS, EsSalud, PCM ni del MEF.</p>
          <p style="margin-top:5px;">Las cifras recientes son <strong>provisionales</strong> y sujetas a rezago de registro; las asociaciones territoriales y descomposiciones ecológicas describen patrones poblacionales y <strong>no prueban causalidad clínica individual</strong>. Las rutas propuestas son insumos constructivos para discusión técnica y toma de decisiones.</p>
        </div>
      </section>`;

    /* ======================== INTERACTIVITY ======================== */
    const STEP_STYLES = {
      1: { bg: "var(--c1-bg)", bd: "var(--c1-bd)" },
      2: { bg: "var(--c2-bg)", bd: "var(--c2-bd)" },
      3: { bg: "var(--c3-bg)", bd: "var(--c3-bd)" },
      4: { bg: "var(--c4-bg)", bd: "var(--c4-bd)" },
      5: { bg: "var(--c5-bg)", bd: "var(--c5-bd)" },
    };
    const stage = document.getElementById("ie-stage");

    function setStep(n) {
      const s = Number(n);
      host.querySelectorAll("[data-ie-step]").forEach((b) => {
        const act = Number(b.dataset.ieStep) === s;
        b.classList.toggle("active", act);
        b.setAttribute("aria-selected", String(act));
      });
      host.querySelectorAll(".ie-step-panel").forEach((p) => {
        p.classList.toggle("active", p.id === `ie-step-${s}`);
      });
      if (stage && STEP_STYLES[s]) {
        stage.style.setProperty("--active-bg", STEP_STYLES[s].bg);
        stage.style.setProperty("--active-bd", STEP_STYLES[s].bd);
      }
      if (s === 2) renderTraj();
    }

    host.querySelectorAll("[data-ie-step]").forEach((b) =>
      b.addEventListener("click", () => setStep(b.dataset.ieStep))
    );
    host.querySelectorAll("[data-ie-go]").forEach((b) =>
      b.addEventListener("click", () => {
        setStep(b.dataset.ieGo);
        host.querySelector(".ie-deck")?.scrollIntoView({ behavior: "smooth", block: "start" });
      })
    );

    const btnTabs = document.getElementById("ie-btn-tabs");
    const btnFull = document.getElementById("ie-btn-full");
    btnTabs?.addEventListener("click", () => {
      tabRoot?.classList.remove("ie-mode-full");
      btnTabs.classList.add("active");
      btnFull?.classList.remove("active");
    });
    btnFull?.addEventListener("click", () => {
      tabRoot?.classList.add("ie-mode-full");
      btnFull.classList.add("active");
      btnTabs?.classList.remove("active");
      renderTraj();
    });

    document.getElementById("ie-btn-print")?.addEventListener("click", () => window.print());
    document.getElementById("ie-btn-copy")?.addEventListener("click", (e) => {
      const url = `${window.location.origin}${window.location.pathname}#nota-politica`;
      navigator.clipboard?.writeText(url).catch(() => {});
      const btn = e.currentTarget;
      const old = btn.textContent;
      btn.textContent = "Enlace copiado ✓";
      setTimeout(() => (btn.textContent = old), 1800);
    });
    document.getElementById("ie-btn-daily")?.addEventListener("click", () => {
      OBS?.activateTab?.("detectar");
      setTimeout(() => OBS?.openDailyPulse?.(), 60);
    });

    /* Moment 2 research sub-tabs */
    const resBtns = Array.from(host.querySelectorAll("[data-ie-res]"));
    function selectResearch(key) {
      resBtns.forEach((b) => {
        const yes = b.dataset.ieRes === key;
        b.classList.toggle("active", yes);
        b.setAttribute("aria-selected", String(yes));
      });
      host.querySelectorAll("[data-ie-pane]").forEach((p) =>
        p.classList.toggle("active", p.dataset.iePane === key)
      );
      if (key === "territory") renderTraj();
    }
    resBtns.forEach((b) => b.addEventListener("click", () => selectResearch(b.dataset.ieRes)));

    /* Interactive 3-line trajectory chart (Moment 2 · Territory, dynamic Y-axis for +181.9%!) */
    const colors = ["#901031", "#c26a13", "#5c6c7c"];
    const backgrounds = ["#fdf1f4", "#fff6e7", "#f2f4f7"];
    const periods = ["SE 47–49", "SE 50", "SE 51", `SE ${lwNum} (7d)`];
    const svg = document.getElementById("ie-trajectory");
    const tooltip = document.getElementById("ie-tooltip");
    const wrap = document.getElementById("ie-plotwrap");
    const groupsEl = document.getElementById("ie-groups");
    const detailEl = document.getElementById("ie-group-detail");
    const tableEl = document.getElementById("ie-trajectory-table");
    let scale = "peru";
    let active = -1;

    function elem(name, attrs = {}, value = "") {
      const el = document.createElementNS("http://www.w3.org/2000/svg", name);
      Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
      if (value) el.textContent = value;
      return el;
    }

    function showTip(label, x, y) {
      if (!tooltip || !svg || !wrap) return;
      tooltip.textContent = label;
      tooltip.hidden = false;
      const rect = svg.getBoundingClientRect();
      const hostR = wrap.getBoundingClientRect();
      const ratio = Math.min(rect.width / 600, rect.height / 325);
      const px = rect.left - hostR.left + (rect.width - 600 * ratio) / 2 + x * ratio;
      const py = rect.top - hostR.top + (rect.height - 325 * ratio) / 2 + y * ratio;
      tooltip.style.left = `${Math.max(80, Math.min(hostR.width - 80, px))}px`;
      tooltip.style.top = `${py}px`;
    }

    function renderTraj() {
      if (!svg || !groupsEl || !detailEl || !tableEl) return;
      const data = datasets[scale];
      const titleEl = document.getElementById("ie-chartTitle");
      if (titleEl) titleEl.textContent = data.title;
      ["peru", "lima"].forEach((id) => {
        document.getElementById(`ie-tab-${id}`)?.setAttribute("aria-selected", String(id === scale));
      });
      svg.replaceChildren(elem("title", {}, data.title));
      if (tooltip) tooltip.hidden = true;

      const maxVal = Math.max(...data.groups.flatMap((g) => g.values), 120);
      const maxY = Math.ceil((maxVal + 15) / 30) * 30;
      const stepY = maxY > 180 ? 40 : 30;
      const xs = [68, 200, 332, 464];
      const y = (v) => 274 - (v / maxY) * 246;

      for (let v = 0; v <= maxY; v += stepY) {
        svg.append(
          elem("line", { x1: 52, y1: y(v), x2: 492, y2: y(v), class: "axis" }),
          elem("text", { x: 45, y: y(v) + 4, "text-anchor": "end" }, `${v}%`)
        );
      }
      periods.forEach((p, i) => svg.append(elem("text", { x: xs[i], y: 302, "text-anchor": "middle", "font-weight": i >= 2 ? "700" : "500" }, p)));

      data.groups.forEach((g, i) => {
        const dim = active >= 0 && active !== i ? " dim" : "";
        const allPts = [0, 1, 2, 3].map((j) => `${xs[j]},${y(g.values[j]).toFixed(1)}`).join(" ");
        svg.append(
          elem("polyline", { points: allPts, stroke: colors[i], class: `series${dim}` })
        );
        g.values.forEach((v, j) => {
          const label = `${g.name} · ${periods[j]} · ${fmtPct(v, 1)}`;
          const dot = elem("circle", {
            cx: xs[j], cy: y(v), r: j === 3 ? 5.6 : 4.8,
            fill: j === 3 ? "#fff" : colors[i],
            stroke: colors[i], "stroke-width": j === 3 ? "2.8" : "2",
            class: `point${dim}`, tabindex: "0", role: "img", "aria-label": label,
          });
          dot.addEventListener("mouseenter", () => showTip(label, xs[j], y(v)));
          dot.addEventListener("focus", () => showTip(label, xs[j], y(v)));
          dot.addEventListener("mouseleave", () => { if (tooltip) tooltip.hidden = true; });
          dot.addEventListener("blur", () => { if (tooltip) tooltip.hidden = true; });
          svg.append(dot);
        });
        let dy = 0;
        if (scale === "lima") { if (i === 0) dy = -6; if (i === 1) dy = 8; }
        svg.append(
          elem("text", { x: 476, y: y(g.values[3]) + 4 + dy, style: `fill:${colors[i]}`, class: "direct", opacity: dim ? ".28" : "1" }, fmtPct(g.values[3], 1))
        );
      });

      groupsEl.replaceChildren();
      tableEl.replaceChildren();
      data.groups.forEach((g, i) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "ie-group";
        b.style.setProperty("--gcol", colors[i]);
        b.style.setProperty("--gbg", backgrounds[i]);
        b.setAttribute("aria-pressed", String(active === i));
        b.innerHTML = `<div class="row"><strong>${esc(g.name)}</strong><b>${fmtPct(g.values[3], 1)}</b></div><p>${g.n} ${data.unit} · SE 51: ${fmtPct(g.values[2], 1)} → SE ${lwNum}: ${fmtPct(g.values[3], 1)} · ${esc(g.desc)}</p>`;
        b.addEventListener("click", () => { active = active === i ? -1 : i; renderTraj(); });
        groupsEl.append(b);

        const tr = document.createElement("tr");
        [g.name, g.n, ...g.values.map((v) => fmtPct(v, 1)), fmtSigned(g.excess)].forEach((val, j) => {
          const td = document.createElement("td");
          td.textContent = val;
          if (j > 0) td.className = "num";
          tr.append(td);
        });
        tableEl.append(tr);
      });

      if (active >= 0) {
        const g = data.groups[active];
        detailEl.innerHTML = `<h4>${esc(g.name)} · ${g.n} ${data.unit}</h4><p><strong>Ejemplos:</strong> ${esc(g.examples)}</p><p><strong>Decisión sugerida:</strong> ${esc(g.action)}</p>`;
      } else {
        detailEl.innerHTML = `<h4>La decisión cambia según el territorio</h4><p><strong>Crisis instalada:</strong> sostener contención máxima ahora. <strong>Aceleración:</strong> reforzar capacidad y anticipar demanda. <strong>Despegue confirmado / menor incremento:</strong> verificar presión diaria en emergencias. Pulse un grupo para ver ejemplos.</p>`;
      }
    }

    document.getElementById("ie-tab-peru")?.addEventListener("click", () => { scale = "peru"; active = -1; renderTraj(); });
    document.getElementById("ie-tab-lima")?.addEventListener("click", () => { scale = "lima"; active = -1; renderTraj(); });
    renderTraj();

    // Mosaico automático de causas CIE-10 (Opción A embebida en Momento 2 · Causas e hipótesis)
    const mosaicHost = document.getElementById("ie-ucod-mosaic-host");
    if (mosaicHost && window.SinadefUcodScanner && OBS?.DATA?.UHIST) {
      window.SinadefUcodScanner.mount(mosaicHost, OBS.DATA.UHIST, {
        mode: "compact",
        defaultTerritory: "COSTA_9",
        defaultWeeks: 4,
        cutLabel: cutShort,
        onOpenFull: (tKey, winWeeks, viewName) => {
          OBS.activateTab?.("explicar", "bloque-scanner");
          setTimeout(() => OBS.syncUcodTerritory?.(tKey, { forceScanner: true, winWeeks, viewName }), 60);
        },
        onSelectCause: (tKey, bucket) => {
          OBS.activateTab?.("explicar", "bloque-causas");
          setTimeout(() => OBS.selectUcodCause?.(tKey, bucket), 60);
        },
      });
    }
  };
})();
