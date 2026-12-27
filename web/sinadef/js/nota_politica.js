/* nota_politica.js — Nota de Política: Marco de Inteligencia Epidemiológica en 5 Momentos (v4/v5)
 * 01 Detectar · 02 Comprender (Tiempo/Población/Causas) · 03 Orientar · 04 Configurar · 05 Conducir
 * Alimentada en vivo desde sinadef_analytics.json, sinadef_attribution.json y sinadef_policy_note.json.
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
    const r12 = nat.recent_12w;
    const dp = AN.daily_pulse;
    const dpNat = dp?.series?.["NAT:ALL"];
    const openDays = dp?.open_week_days || 5;
    const expDaily = dpNat ? Number(dpNat.exp_daily || Math.round((dpNat.open_exp7 || 3096) / 7)) : 442;
    const rateSe51 = lw ? Math.round(lw.observed / 7) : 713;
    const rateSe52 = dpNat ? Math.round(dpNat.open_obs / Math.max(1, openDays)) : 714;
    const excessDailySe52 = Math.round(rateSe52 - expDaily);
    const pctDailySe52 = expDaily > 0 ? ((rateSe52 - expDaily) / expDaily) * 100 : 61.4;
    const openOver = dpNat ? dpNat.open_obs - dpNat.open_exp7 : 472;

    const sens = AN.baseline_sensitivity || [];
    const trendRow = sens.find((s) => s.id === "post_24_25_trend");
    const trend12 = trendRow ? trendRow.recent_12w : { excess: 3482, excess_lo95: 2199, excess_hi95: 4765 };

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

    // Attribution ecological decomposition (from ATTR)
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
      dengue_direct: { lbl: "Dengue certificado en SINADEF (en 80+ Lima/Callao: 0.5%)", col: "#be123c" },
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

    const st = Object.fromEntries((PNOTE.strata || []).map((x) => [x.tag, x]));
    const inst = Object.fromEntries((PNOTE.institutions || []).map((x) => [x.label, x]));
    const olsTot = (PNOTE.ols || []).find((r) => r.target.includes("Total")) || { r2: 0.48, dge_b: 12.1, dge_p: 0.002 };

    const inst80Counts = {
      "EESS MINSA": "176/75 vs. 36/38",
      "EESS EsSalud": "229/117 vs. 148/95",
      "Clínicas Privadas": "82/50 vs. 53/41",
      "FF.AA. / PNP / Otros": "59/30 vs. 33/27",
      "Domicilio": "560/326 vs. 249/166",
    };
    const instRowsHtml = (PNOTE.institutions || [])
      .map(
        (r) => `<tr>
          <td><strong>${esc(r.label)}</strong></td>
          <td class="num"><strong>${fmtPct(r.ps_hi, 1)}</strong></td>
          <td class="num">${fmtPct(r.ps_lo, 1)}</td>
          <td class="num"><strong>${r.delta_pp >= 0 ? "+" : ""}${Number(r.delta_pp).toFixed(1)} pp</strong></td>
          <td class="num">${fmtPct(r.ps_hi_80, 0)} vs ${fmtPct(r.ps_lo_80, 0)}<br><span class="ie-muted-sm">(${inst80Counts[r.label] || "obs/esp"})</span></td>
        </tr>`
      )
      .join("");

    const ucodRowsHtml = [
      ["card", "Significativa"],
      ["pneu", "No concluyente"],
      ["diab", "No significativa"],
      ["seps", "Brecha negativa"],
    ]
      .map(([k, verdict]) => {
        const s = st[k];
        if (!s) return "";
        const isSig = s.p_dge < 0.05;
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

    // Trajectory datasets for Moment 2 (Territory)
    function buildTrajGroups(blk, isLima) {
      const metaPeru = [
        ["Crisis instalada", "Incremento temprano y muy intenso. Predomina la Costa Norte.", "Chiclayo, Lambayeque, Trujillo, Piura, Santa y Barranca.", "Reforzar inmediatamente capacidad hospitalaria, triaje y seguimiento domiciliario."],
        ["Crisis en aceleración", "Incluye territorios de Lima, Callao e Ica (rezago de 2–3 semanas).", "Lima, Callao, Huaura, Ascope, Chincha, Cañete e Ica.", "Anticipar camas, triaje geriátrico y monitoreo diario antes de mayor presión."],
        ["Menor incremento grupal", "Predominan Sierra y Selva, con excepciones locales puntuales.", "Huaral, Tacna, Huancabamba, Pisco, Huamanga y Huánuco.", "Mantener vigilancia activa para detectar cambios tempranos por provincia."],
      ];
      const metaLima = [
        ["Incremento temprano y sostenido", "Aumento temprano e intenso en Lima Norte, SJM y Callao.", "Independencia, Puente Piedra, Comas, Los Olivos, San Juan de Miraflores y Callao.", "Sostener contención hospitalaria, atención geriátrica y seguimiento domiciliario."],
        ["Aceleración progresiva", "Aceleración en distritos del litoral y ejes intermedios.", "San Miguel, Villa El Salvador, Bellavista, Miraflores, SMP y Magdalena del Mar.", "Reforzar capacidad de observación clínica y anticipar presión en emergencias."],
        ["Aceleración reciente (señal preliminar)", "Incremento más pronunciado en el pulso parcial navideño (4 días).", "San Juan de Lurigancho, Ate, Lince, Surquillo, Pueblo Libre, San Isidro y La Molina.", "Evaluar hoy presión en emergencias y activar refuerzos preventivos esta semana."],
      ];
      const meta = isLima ? metaLima : metaPeru;
      return (blk.clusters || []).map((c, idx) => {
        const wv = c.mean_weekly_ps || [];
        const ps50 = wv.length >= 11 ? wv[10] : c.ps_mid_dec;
        const ps51 = wv.length >= 12 ? wv[11] : c.ps_se51;
        return {
          name: meta[idx][0],
          n: c.n_units,
          values: [c.ps_late_nov, ps50, ps51, c.ps_se52_4d],
          excess: c.exc_12w_total,
          desc: meta[idx][1],
          examples: meta[idx][2],
          action: meta[idx][3],
        };
      });
    }

    const datasets = {
      peru: {
        title: `${PNOTE.waves_prov.n_total} provincias, tres patrones de evolución (agrupados en SE 40–51)`,
        unit: "provincias",
        groups: buildTrajGroups(PNOTE.waves_prov, false),
      },
      lima: {
        title: `${PNOTE.waves_lima.n_total} distritos de Lima y Callao, tres patrones de evolución (agrupados en SE 40–51)`,
        unit: "distritos",
        groups: buildTrajGroups(PNOTE.waves_lima, true),
      },
    };

    host.innerHTML = `
      <!-- Hero compacto con controles integrados en una sola línea (sin doble cabecera ni KPIs repetidos) -->
      <section class="ie-hero">
        <div class="ie-hero-top">
          <div class="ie-eyebrow"><span class="ie-dot"></span>Nota de política · Perú · Corte ${esc(cutShort)} (sem. cerrada al ${esc(lastSunShort)} · provisional)</div>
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
                <span class="ie-metric-k">Últimas 12 semanas cerradas (al ${esc(lastSunShort)})</span>
                <strong>${fmtSigned(r12.excess)}</strong>
                <p><b style="color:var(--nav);">${fmtPct(r12.p_score_pct, 1)} sobre lo esperado</b> · defunciones adicionales</p>
                <small>IC 95%: ${fmtInt(r12.excess_lo95)}–${fmtInt(r12.excess_hi95)} · base 2024–25.</small>
              </div>
              <div class="ie-metric">
                <span class="ie-metric-k">Última semana cerrada (SE ${lw?.iso_week ?? 51} · provisional)</span>
                <strong>${fmtSigned(lw?.excess)}</strong>
                <p><b style="color:var(--nav);">${fmtPct(lw?.p_score_pct, 1)} sobre lo esperado</b> (${fmtInt(lw?.observed)} vs. ${fmtInt(lw?.expected)})</p>
                <small>IC 95%: ${fmtInt(lw?.excess_lo95)}–${fmtInt(lw?.excess_hi95)} · ~${rateSe51} def./día.</small>
              </div>
              <div class="ie-metric">
                <span class="ie-metric-k">Semana en curso (SE ${dp?.open_iso_week ?? 52} · ${openDays} de 7 días)</span>
                <strong>${fmtSigned(excessDailySe52)}/día</strong>
                <p><b style="color:var(--nav);">${fmtPct(pctDailySe52, 1)} sobre lo esperado diario</b> (${rateSe52} vs. ${Math.round(expDaily)}/día)</p>
                <small>${fmtInt(dpNat?.open_obs)} registradas en ${openDays} días · preliminar, sujeta a rezago.</small>
              </div>
            </div>

            <div class="ie-card ie-pulse">
              <div>
                <h3>Pulso de la semana en curso · SE ${dp?.open_iso_week ?? 52} (al ${esc(cutShort)})</h3>
                <div class="ie-barrow">
                  <div class="ie-barlabel"><span>Esperadas en 7 días completos</span><strong>${fmtInt(dpNat?.open_exp7)}</strong></div>
                  <div class="ie-track"><div class="ie-fill expected" style="width:${Math.min(100, (dpNat?.open_exp7 || 3096) / 40).toFixed(1)}%"></div></div>
                </div>
                <div class="ie-barrow">
                  <div class="ie-barlabel"><span>Registradas en solo ${openDays} días (aún con rezago)</span><strong style="color:var(--nav);">${fmtInt(dpNat?.open_obs)}</strong></div>
                  <div class="ie-track"><div class="ie-fill" style="width:${Math.min(100, (dpNat?.open_obs || 3568) / 40).toFixed(1)}%"></div></div>
                  <div class="ie-scale"><span>0</span><span>2,000</span><span>4,000</span></div>
                </div>
                <p class="ie-source">Valores absolutos de una semana parcial (${openDays} de 7 días). El ritmo registrado sigue alto (~${rateSe52}/día frente a ~${rateSe51}/día en SE ${lw?.iso_week ?? 51}); no permite determinar que la mortalidad se haya estabilizado. El rezago puede modificar las cifras.</p>
              </div>
              <div>
                <div class="ie-pulse-big">${fmtSigned(openOver)}</div>
                <p style="font-weight:700;margin-top:6px;font-size:13.5px;">Defunciones registradas por encima del total esperado para toda la semana, cuando todavía faltan ${Math.max(0, 7 - openDays)} días. No equivale a la estimación del exceso de una semana cerrada.</p>
                <p class="ie-source">La señal de exceso se mantiene robusta incluso bajo líneas base más conservadoras (ver tabla de sensibilidad abajo).</p>
              </div>
            </div>

            <details>
              <summary>Ver sensibilidad a la línea base (2024–25 sin tendencia vs. tendencia lineal vs. 2018–19 ajustado)</summary>
              <div class="inside ie-scrolltable">
                <p style="margin-bottom:8px;">La magnitud acumulada cambia según la línea base —por ejemplo, con tendencia lineal 2024–25 el exceso de 12 semanas baja a <strong>${fmtSigned(trend12.excess)}</strong> (IC: ${fmtInt(trend12.excess_lo95)}–${fmtInt(trend12.excess_hi95)}) al incorporar la tendencia observada tras el quiebre de 2023, posiblemente asociada a cambios de cobertura—, pero en <strong>todas</strong> las especificaciones SE ${lw?.iso_week ?? 51} supera el +41%.</p>
                <table>
                  <thead><tr><th>Línea base comparada</th><th class="num">SE ${lw?.iso_week ?? 51} (1 sem.)</th><th class="num">Últimas 12 sem. (IC 95%)</th><th class="num">% 12 sem.</th></tr></thead>
                  <tbody>${sensRowsHtml}</tbody>
                </table>
              </div>
            </details>

            <div class="ie-notice"><strong>Señal validada dentro de los modelos analizados.</strong> En SE ${lw?.iso_week ?? 51}, el exceso supera el +41% incluso con la especificación más conservadora mostrada. El pulso de SE ${dp?.open_iso_week ?? 52} sigue extraordinariamente elevado; su carácter parcial impide concluir estabilización.</div>
            <div class="ie-moment-product"><div><span>Producto de este momento</span><h3>Señal epidemiológica que amerita investigación y acción</h3><p>Exceso extraordinario, persistente en la ventana reciente y robusto ante distintas líneas de base; registros recientes provisionales.</p></div></div>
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
                  <summary>Ver cifras por semana (SE 47–49, SE 50, SE 51 y SE 52* parcial) y acumulado 12 sem.</summary>
                  <div class="inside ie-scrolltable">
                    <table>
                      <thead><tr><th>Patrón (agrupado en SE 40–51)</th><th class="num">Terr.</th><th class="num">SE 47–49</th><th class="num">SE 50</th><th class="num">SE 51</th><th class="num">SE 52* (4d)</th><th class="num">Exceso 12s</th></tr></thead>
                      <tbody id="ie-trajectory-table"></tbody>
                    </table>
                  </div>
                </details>
                <p class="ie-source">
                  <strong>Cautelas metodológicas y conciliación con la meseta nacional:</strong> (1) El agrupamiento Ward se ejecutó desde su diseño original únicamente sobre mortalidad natural de <strong>SE 40–51</strong> (excluyendo SE 52* de la matriz de distancia; por ello los grupos y promedios de SE 40–51 son estables). (2) Al separar <strong>SE 50</strong> y <strong>SE 51</strong> con la misma ventana semanal se ve por qué el ritmo nacional luce como meseta (~713 vs. ~714/día): las 25 provincias de Sierra/Selva pasan de +19.9% en SE 51 a +15.6% en SE 52*, y en Lima Norte/SJM/Callao pasan de +115.7% a +106.1%. (3) <strong>SE 52*</strong> es un <strong>dato parcial de 4 días (21–24 dic.)</strong>, sin intervalos de confianza y sujeto a rezago (no intercambiable con el pulso de 5 días del Momento 1).
                </p>
              </div>
              <div class="ie-notice">
                <strong>Señal débil y posible regresión a la media en 14 distritos de Lima y Callao:</strong> en el grupo de menor exceso hasta SE 51 (SJL, Ate, Lince, Surquillo, Pueblo Libre, San Isidro y La Molina, entre otros), el dato parcial de 4 días en SE 52* pasa de <strong>+46.2% en SE 51 a +79.5%</strong>. Al haber sido seleccionados por tener menor exceso previo, parte de este rebote en una ventana de 4 días puede deberse a <strong>regresión a la media</strong> y ruido muestral; conviene corroborarlo con la demanda real de emergencias antes de asumirlo como tendencia consolidada.
              </div>
            </div>

            <!-- Sub-panel 2B: Población y redes (CON EXCESOS ABSOLUTOS + 0-5 COMPLETADOS!) -->
            <div class="ie-research-pane" data-ie-pane="population">
              <h3 class="ie-research-heading">¿En quiénes y dónde ocurre la mortalidad?</h3>
              <div class="ie-card ie-agecard" style="margin-bottom:13px;">
                <div class="ie-agehero">
                  <strong>${fmtPct(st["80p"]?.ps_hi, 1)}</strong>
                  <p>Exceso relativo en personas de 80 años y más en los 11 distritos de Lima y Callao con mayor tasa reportada de dengue (SE 48–51).</p>
                  <small class="ie-muted-sm" style="display:block;margin-top:6px;">En términos absolutos, <strong>60+ concentra el 86.3% del exceso</strong> en Lima y Callao (+1,604 de +1,860) y el <strong>82.1% a escala nacional</strong> (+4,073 de +4,959).</small>
                </div>
                <div>
                  <h3>Tanto en exceso relativo como absoluto, los adultos mayores concentran el golpe</h3>
                  <p style="font-size:13.5px;color:var(--ink-soft);">
                    El grupo de <strong>6 a 59 años también registra un exceso elevado (+46.5% en distritos con mayor dengue y +32.8% en los de menor dengue; +266 defunciones, 14.3% del exceso limeño)</strong>. Lo que no alcanza significación estadística en 6–59 años es la <strong>asociación con la tasa distrital de dengue</strong> (ρ = +0.12, p = 0.508), lo cual no equivale a ausencia de exceso ni permite inferir por sí solo mayor participación del calor o la influenza.
                  </p>
                  <p class="ie-question">Más de la mitad de todas las muertes adicionales ocurren en mayores de 80 años (+1,044 en Lima/Callao; +2,584 en el país) y más de 8 de cada 10 en mayores de 60.</p>
                </div>
              </div>

              <div class="ie-card" style="margin-bottom:13px;">
                <h3>Mayores de 80 años: contraste entre distritos (SE 48–51)</h3>
                <div class="ie-barrow compact"><div class="ie-barlabel"><span>11 distritos con menor tasa de dengue notificada (+153 def.)</span><strong>+41.8%</strong></div><div class="ie-track sm"><div class="ie-fill low" style="width:41.8%"></div></div></div>
                <div class="ie-barrow compact"><div class="ie-barlabel"><span>11 distritos con mayor tasa de dengue notificada (+509 def.)</span><strong style="color:var(--nav);">+85.3%</strong></div><div class="ie-track sm"><div class="ie-fill" style="width:85.3%"></div></div><div class="ie-scale"><span>0%</span><span>50%</span><span>100%</span></div></div>
                <p class="ie-source"><strong>Brecha: +43.5 puntos porcentuales (ρ = +0.56, p = 0.001).</strong> Asociación ecológica territorial, no atribución individual.</p>
              </div>

              <div class="ie-grid-2">
                <div class="ie-card">
                  <h3>Desglose por edad · absoluto y relativo (Lima y Callao, n = 33 · SE 48–51)</h3>
                  <div class="ie-scrolltable">
                    <table>
                      <thead><tr><th>Grupo de edad</th><th class="num">Exceso abs. (% tot.)</th><th class="num">Mayor DGE</th><th class="num">Menor DGE</th><th class="num">Spearman ρ</th><th>Perú SE 48–51</th></tr></thead>
                      <tbody>
                        <tr><td><strong>80 años y más</strong></td><td class="num"><strong style="color:#901031;">+1,044 (56.2%)</strong></td><td class="num"><strong>+85.3%</strong></td><td class="num">+41.8%</td><td class="num">+0.56 <span class="ie-muted-sm">(p=0.001)</span></td><td class="num"><strong>+2,584 (52.1%)</strong></td></tr>
                        <tr><td><strong>60 a 79 años</strong></td><td class="num"><strong>+560 (30.1%)</strong></td><td class="num">+48.5%</td><td class="num">+28.2%</td><td class="num">+0.38 <span class="ie-muted-sm">(p=0.029)</span></td><td class="num">+1,490 (30.0%)</td></tr>
                        <tr><td><strong>6 a 59 años</strong></td><td class="num">+266 (14.3%)</td><td class="num">+46.5%</td><td class="num">+32.8%</td><td class="num">+0.12 <span class="ie-muted-sm">(p=0.508)</span></td><td class="num">+808 (16.3%)</td></tr>
                        <tr><td><strong>0 a 5 años</strong></td><td class="num">-11 (-0.6%)</td><td class="num">-15.3%</td><td class="num">-45.5%</td><td class="num">+0.14 <span class="ie-muted-sm">(p=0.445)</span></td><td class="num">+78 (1.6%)</td></tr>
                      </tbody>
                    </table>
                  </div>
                  <p class="ie-source"><strong>Conciliación de totales (SE 48–51):</strong> los +1,044 en 80+ corresponden a los <strong>33 distritos mayores</strong> de Lima y Callao (mortalidad natural, promedio simple 2024–25), mientras que los +1,226 de «Explicar» incluyen los <strong>50 distritos completos</strong> de Lima y Callao (todas las causas, modelo Serfling). A nivel nacional, los +4,959 (edades 0–120, corte 25 dic.) difieren de los +4,728 del panel de «Explicar» (corte 22 dic., antes de 3 días de rezago tardío). Comparar formalmente la asociación dengue-mortalidad entre edades requiere términos de interacción.</p>
                </div>

                <div class="ie-card">
                  <h3>Desglose por red e institución (distrito de residencia, SE 48–51)</h3>
                  <div class="ie-scrolltable">
                    <table>
                      <thead><tr><th>Lugar / Red</th><th class="num">Mayor DGE</th><th class="num">Menor DGE</th><th class="num">Brecha</th><th class="num">En 80+ (obs/esp)</th></tr></thead>
                      <tbody>${instRowsHtml}</tbody>
                    </table>
                  </div>
                  <p class="ie-source">
                    <strong>Matices por red:</strong> (1) En <strong>MINSA 80+</strong>, el −4% en distritos de menor dengue se apoya en un denominador reducido (<strong>36 obs. vs. 37.5 esp.</strong> frente a <strong>176 vs. 75 esp.</strong> en mayor dengue), ya que los distritos residenciales de ese grupo concentran las defunciones de 80+ en EsSalud, clínicas privadas y domicilio. (2) En <strong>Clínicas Privadas</strong>, la brecha de +54.7 pp surge del bajo exceso en distritos de menor dengue (+3.6%); en los de mayor dengue (+58.3%) es menor que en MINSA (+68.7%) o EsSalud (+71.3%).
                  </p>
                </div>
              </div>
            </div>

            <!-- Sub-panel 2C: Causas e hipótesis -->
            <div class="ie-research-pane" data-ie-pane="causes">
              <h3 class="ie-research-heading">¿Qué mecanismos podrían explicar la anomalía?</h3>
              <div id="ie-ucod-mosaic-host">
                <div class="ie-card" style="margin-bottom:13px;">
                  <h3>La anomalía no se limita al dengue: cinco grupos de causas UCOD (Perú, 1–22 dic. 2026 vs. 2025)</h3>
                  <div class="ie-coastal-grid">
                    <div><strong>+1,242</strong><span>Neumonía / IRA (+91.1% · 1,363→2,605)</span></div>
                    <div><strong>+964</strong><span>Cardiovascular (+48.6% · 1,985→2,949)</span></div>
                    <div><strong>+432</strong><span>Dengue UCOD (2→434 def.)</span></div>
                    <div><strong>+284</strong><span>Diabetes / Renal (+40.4% · 703→987)</span></div>
                    <div><strong>+124</strong><span>Sepsis (+53.0% · 234→358)</span></div>
                  </div>
                </div>
              </div>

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
                    <text x="210" y="229" text-anchor="middle" font-size="11" fill="#57534e">Concentrado en adultos mayores (82–86% en 60+)</text>
                  </svg>
                  <p class="ie-source">Flechas discontinuas: hipótesis de trabajo. La evidencia ecológica disponible es compatible con varios mecanismos simultáneos y no reemplaza el diagnóstico clínico.</p>
                </div>

                <div class="ie-card">
                  <h3>Escenario explicativo cuantitativo nacional (SE 48–51)</h3>
                  <p class="ie-muted-sm" style="margin-bottom:8px;">Panel de 26 regiones sobre exceso natural (${fmtInt(decompBlk?.excess_natural || 4728)} def. en SE 48–51, corte al 22 dic. —vs. 4,959 al 25 dic. en el desglose etario—). Pesos orientativos del modelo ecológico de «Explicar», no fracciones atribuibles causales identificadas.</p>
                  ${decompBarsHtml}
                  <p class="ie-source"><strong>Lectura prudente:</strong> el modelo asigna el mayor peso al calor nocturno (45.8%); el componente asociado a DGE (26.8%) no distingue subregistro, descompensaciones precipitadas por dengue o presión asistencial. No debe interpretarse como contribución causal cuantificada.</p>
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
                  <h3>Contraste distrital en Lima y Callao (n = 33 · SE 48–51)</h3>
                  <p class="ie-muted-sm" style="margin-bottom:10px;">Incluso en los 11 distritos con menor tasa notificada de dengue existe un exceso elevado; en los de mayor tasa notificada el exceso es mayor.</p>
                  <div class="ie-barrow">
                    <div class="ie-barlabel"><span>11 distritos de menor tasa DGE</span><strong style="color:#b45309;">${fmtPct(st.all?.ps_lo, 1)}</strong></div>
                    <div class="ie-track"><div class="ie-fill low" style="width:${((st.all?.ps_lo || 34.3) / 0.75).toFixed(1)}%"></div></div>
                  </div>
                  <div class="ie-barrow">
                    <div class="ie-barlabel"><span>11 distritos de mayor tasa DGE</span><strong style="color:var(--nav);">${fmtPct(st.all?.ps_hi, 1)}</strong></div>
                    <div class="ie-track"><div class="ie-fill" style="width:${((st.all?.ps_hi || 60.8) / 0.75).toFixed(1)}%"></div></div>
                    <div class="ie-scale"><span>0%</span><span>35%</span><span>75%</span></div>
                  </div>
                  <p class="ie-source">Brecha territorial observada: <strong>+${Number(st.all?.delta_pp || 26.4).toFixed(1)} pp</strong> (Spearman ρ = +${Number(st.all?.rho_dge || 0.61).toFixed(2)}, p &lt; 0.001). Es una asociación ecológica territorial; no equivale a una fracción atribuible al dengue.</p>
                </div>

                <div class="ie-card">
                  <h3>Contraste por causas CIE-10 (UCOD en Lima y Callao, SE 48–51)</h3>
                  <p class="ie-muted-sm" style="margin-bottom:8px;">Solo el grupo cardiovascular alcanza el umbral nominal de significación (p &lt; 0.05) frente a la tasa DGE. Análisis exploratorio; considerar comparaciones múltiples y confusión residual.</p>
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
                    <li><strong>Regresión exploratoria frágil:</strong> el modelo multivariable de ${PNOTE.n_reg} distritos (R² = ${Number(olsTot.r2).toFixed(2)}; log tasa DGE: +${Number(olsTot.dge_b).toFixed(1)} pp/DE, p = ${Number(olsTot.dge_p).toFixed(3)}) utiliza 5 predictores para una muestra pequeña, no dispone de datos distritales de influenza y emplea grillas ERA5-Land de ~9 km (insuficientes para separar microclimas entre distritos vecinos). Parte del efecto térmico o viral residual podría confundirse con dengue.</li>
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
              <h3>Diagnóstico situacional provisional</h3>
              <p>Exceso extraordinario con trayectorias territoriales diferenciadas; tanto el mayor exceso relativo (+85.3%) como más de la mitad del exceso absoluto (52–56% en 80+; 82–86% en 60+) se concentran en adultos mayores; incremento simultáneo en redes asistenciales y domicilios. Las diferencias ecológicas por dengue y edad, junto con la concurrencia de causas de muerte, justifican contrastar los posibles efectos del calor, el dengue, la influenza y la presión asistencial.</p>
              <p style="margin-top:6px;"><strong>Incertidumbres críticas:</strong> contribuciones causales individuales, completitud reciente, exposición térmica local y circulación viral distrital. La evidencia disponible permite actuar sin esperar a resolverlas todas.</p>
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
              <p class="ie-muted-sm">Agrupamiento descriptivo SE 40–51; dato parcial SE 52* al 24 dic. No constituye un ranking causal.</p>
              <div class="ie-priority-grid">
                <div class="ie-priority contain"><span>Contener · ahora</span><h4>7 provincias de crisis instalada</h4><b>+2,484</b><small>Exceso 12 semanas (grupo)</small><p>Predomina costa norte. Proteger a vulnerables y sostener capacidad asistencial; ejemplos: Chiclayo, Trujillo, Piura.</p></div>
                <div class="ie-priority anticipate"><span>Anticipar · ahora</span><h4>11 provincias en aceleración</h4><b>+3,321</b><small>Exceso 12 semanas (grupo)</small><p>Lima, Callao, Ica y otros. Preparar capacidad y observar señales anticipatorias. En Lima y Callao, 14 distritos con aceleración preliminar reciente.</p></div>
                <div class="ie-priority watch"><span>Vigilar · diariamente</span><h4>25 provincias de menor incremento grupal</h4><b>+764</b><small>Exceso 12 semanas (grupo)</small><p>Predominan sierra y selva, con excepciones. No desactivar vigilancia; detectar cambios a escala local.</p></div>
              </div>
              <p class="ie-source">Grupos de las 43 provincias analizadas, no total nacional. El conjunto de 34 distritos de Lima y Callao se analiza en otra escala; no sumar con provincias.</p>
            </div>

            <div class="ie-grid-2" style="margin-bottom:13px;">
              <div class="ie-card">
                <h3>¿A quiénes proteger primero?</h3>
                <div class="ie-orient-hl"><strong>60+ / 80+</strong><span>82% del exceso nacional y 86% en Lima y Callao</span></div>
                <p style="font-size:13px;color:var(--ink-soft);">Priorizar por vulnerabilidad clínica, funcional y social, particularmente quienes viven solos o con dependencia. Más de la mitad de todas las muertes adicionales ocurren en mayores de 80 años (+2,584 en el país; +1,044 en Lima/Callao).</p>
                <p class="ie-source">Requiere padrones nominales autorizados y denominadores operativos por red y distrito.</p>
              </div>
              <div class="ie-card">
                <h3>¿Cuándo intervenir?</h3>
                <div class="ie-orient-hl"><strong>14</strong><span>distritos con aceleración preliminar reciente</span></div>
                <p style="font-size:13px;color:var(--ink-soft);">Corroborar la señal de +46.2% (SE 51) a +79.5% (dato parcial de 4 días, sujeto a posible regresión a la media) con la demanda real de emergencias y preparar capacidad preventiva.</p>
                <p class="ie-source">El dato parcial de 4 días no predice necesariamente el pico ni la saturación.</p>
              </div>
            </div>

            <div class="ie-card">
              <h3>De la evidencia al producto de decisión</h3>
              <div class="ie-scrolltable">
                <table>
                  <thead><tr><th>Hallazgo</th><th>Decisión que informa</th><th>Producto accionable necesario</th></tr></thead>
                  <tbody>
                    <tr><td>Trayectorias territoriales diferenciadas</td><td>Contener, anticipar o vigilar</td><td>Lista de territorios y redes priorizados, con fecha y nivel de incertidumbre.</td></tr>
                    <tr><td>82–86% del exceso concentrado en mayores de 60 años (más de la mitad en 80+)</td><td>Priorizar protección de adultos mayores y crónicos</td><td>Denominadores y padrón nominal autorizado de personas vulnerables, residencia y red responsable.</td></tr>
                    <tr><td>Exceso en EESS y domicilio</td><td>Combinar fortalecimiento asistencial y atención comunitaria</td><td>Capacidad por establecimiento, tiempos de atención, cobertura domiciliaria y brechas.</td></tr>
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
                  <div class="ie-signal-box"><strong>Justificación:</strong> el exceso es alto incluso en distritos con menor tasa notificada de dengue (+34.3%). Proteger a la población vulnerable frente al calor y la infección es pertinente aunque cambie la hipótesis causal.</div>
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
                  <h3>Reforzar emergencias donde la mortalidad recién empieza a subir</h3>
                  <div class="ie-signal-box"><strong>Señal preliminar:</strong> en 14 distritos de Lima y Callao el dato parcial de 4 días pasa de +46.2% (SE 51) a +79.5% (sujeto a posible regresión a la media), mientras Costa Norte y Lima Norte sostienen crisis instalada.</div>
                  <h4>¿Qué hacer?</h4>
                  <ul>
                    <li>Emitir una alerta clínica para emergencias públicas y privadas sobre manejo de adultos mayores con enfermedades crónicas ante la posible concurrencia de calor, dengue e influenza.</li>
                    <li>Evaluar diariamente ocupación de emergencias, camas, capacidad diagnóstica y personal en los 14 distritos de aceleración reciente.</li>
                    <li>Reforzar triaje geriátrico, observación clínica y unidades de vigilancia clínica (UVICLIN) sin desatender los territorios con crisis instalada.</li>
                  </ul>
                  <p class="where"><strong>¿Dónde?</strong> SJL, Ate, Lince, Surquillo, Pueblo Libre, San Isidro y La Molina (preventivo) + Costa Norte, Lima Norte, SJM y Callao (contención).</p>
                  <p class="owner"><strong>Responsables:</strong> MINSA, DIRIS, EsSalud y clínicas privadas.</p>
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
                    <li>Aplicar <strong>algoritmo diagnóstico de dengue (NAAT/RT-PCR o NS1 más IgM en fase aguda; IgM según tiempo de evolución)</strong> junto con <strong>panel viral respiratorio</strong>.</li>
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
                <div class="ie-signal-box"><strong>Lección de sensibilidad:</strong> el exceso acumulado varía de ${fmtSigned(trend12.excess)} (con tendencia lineal) a ${fmtSigned(r12.excess)} (sin tendencia); gobernar por resultados exige acordar primero la métrica.</div>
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
                  <li>Defunciones según edad, causa y lugar.</li>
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
                    <tr><td>Exceso absoluto y relativo de mortalidad (con IC y rezago)</td><td>Distrito, edad y causa</td><td>Priorizar territorios y población</td></tr>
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
        <p>Los datos oficiales del propio Estado permiten reconocer la magnitud de esta anomalía, los territorios donde está instalada, aquellos donde podría estar acelerándose y las poblaciones que requieren mayor protección.</p>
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

    /* Interactive 3-line trajectory chart (Moment 2 · Territory) */
    const colors = ["#901031", "#c26a13", "#5c6c7c"];
    const backgrounds = ["#fdf1f4", "#fff6e7", "#f2f4f7"];
    const periods = ["SE 47–49", "SE 50", "SE 51", "SE 52* (4d)"];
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

      const xs = [68, 200, 332, 464];
      const y = (v) => 274 - v * 1.38;
      for (let v = 0; v <= 180; v += 30) {
        svg.append(
          elem("line", { x1: 52, y1: y(v), x2: 492, y2: y(v), class: "axis" }),
          elem("text", { x: 45, y: y(v) + 4, "text-anchor": "end" }, `${v}%`)
        );
      }
      periods.forEach((p, i) => svg.append(elem("text", { x: xs[i], y: 302, "text-anchor": "middle", "font-weight": i >= 2 ? "700" : "500" }, p)));

      data.groups.forEach((g, i) => {
        const dim = active >= 0 && active !== i ? " dim" : "";
        const solidPts = [0, 1, 2].map((j) => `${xs[j]},${y(g.values[j]).toFixed(1)}`).join(" ");
        svg.append(
          elem("polyline", { points: solidPts, stroke: colors[i], class: `series${dim}` }),
          elem("line", { x1: xs[2], y1: y(g.values[2]), x2: xs[3], y2: y(g.values[3]), stroke: colors[i], "stroke-dasharray": "6 4", class: `series${dim}` })
        );
        g.values.forEach((v, j) => {
          const label = `${g.name} · ${periods[j]} · ${fmtPct(v, 1)}`;
          const dot = elem("circle", {
            cx: xs[j], cy: y(v), r: 5.2,
            fill: j === 3 ? "#fff" : colors[i],
            stroke: colors[i], "stroke-width": j === 3 ? "2.6" : "2",
            class: `point${dim}`, tabindex: "0", role: "img", "aria-label": label,
          });
          dot.addEventListener("mouseenter", () => showTip(label, xs[j], y(v)));
          dot.addEventListener("focus", () => showTip(label, xs[j], y(v)));
          dot.addEventListener("mouseleave", () => { if (tooltip) tooltip.hidden = true; });
          dot.addEventListener("blur", () => { if (tooltip) tooltip.hidden = true; });
          svg.append(dot);
        });
        let dy = 0;
        if (scale === "lima") { if (i === 0) dy = -8; if (i === 1) dy = 9; }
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
        b.innerHTML = `<div class="row"><strong>${esc(g.name)}</strong><b>${fmtPct(g.values[3], 1)}</b></div><p>${g.n} ${data.unit} · SE 51: ${fmtPct(g.values[2], 1)} → SE 52*: ${fmtPct(g.values[3], 1)} · ${esc(g.desc)}</p>`;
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
        detailEl.innerHTML = `<h4>La decisión cambia según el territorio</h4><p><strong>Crisis instalada:</strong> sostener contención ahora. <strong>Aceleración:</strong> reforzar capacidad y anticipar demanda. <strong>Menor incremento / aceleración reciente:</strong> verificar presión en emergencias esta semana. Pulse un grupo para ver ejemplos.</p>`;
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
