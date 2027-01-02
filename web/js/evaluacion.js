/* evaluacion.js — Historia visual interactiva · Dengue Perú 2026
   Alimentado 100% por web/data/policy_eval_2026.json (CDC 2020–2025, DGE SE 49, REUNIS 20 dic. 2026). */
(function () {
  "use strict";

  const fmtInt = (n) => Math.round(Number(n) || 0).toLocaleString("es-PE");
  const fmtPct = (n, d = 1) => `${Number(n).toFixed(d)}%`;
  const esc = (s) =>
    String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  /* Helper: build 100-dot waffle HTML from [{count, color, label}] */
  function buildWaffle(segments) {
    const dots = [];
    let total = 0;
    segments.forEach((seg) => {
      const c = Math.max(0, Math.min(100 - total, Math.round(seg.count)));
      for (let i = 0; i < c; i++) {
        dots.push(`<span class="wdot" style="background:${seg.color}"></span>`);
      }
      total += c;
    });
    while (total < 100) {
      dots.push(`<span class="wdot" style="background:rgba(255,255,255,0.18)"></span>`);
      total++;
    }
    const leg = segments
      .map(
        (s) =>
          `<span class="wleg-item"><span class="wleg-sw" style="background:${s.color}"></span>${esc(s.label)}</span>`
      )
      .join("");
    return `<div class="waffle-wrap"><div class="waffle-grid" aria-hidden="true">${dots.join("")}</div><div class="waffle-legend">${leg}</div></div>`;
  }

  /* Helper: attach mouse tooltip inside a relative container */
  function positionTip(tip, wrap, evt) {
    const rect = wrap.getBoundingClientRect();
    const x = evt.clientX - rect.left + 12;
    const y = evt.clientY - rect.top - 12;
    tip.style.left = Math.min(Math.max(8, x), Math.max(8, rect.width - 255)) + "px";
    tip.style.top = Math.max(8, y) + "px";
  }

  /* =========================================================================
     0. HERO CARD (3 pestañas: Las dos epidemias | En la Selva | El brote en Lima)
     ========================================================================= */
  function renderHeroCard(D) {
    const host = document.getElementById("hero-card");
    let tab = "graves";

    const lima = D.lima_outcomes;
    const pr5 = D.prob_grave_regions?.by5 || {};
    const b90 = D.reunis_live?.brecha_90d || { loreto_pct: 31.7, iquitos_pct: 40.3, nacional_pct: 27.0 };

    /* Real 17-bin dengue-grave age silhouette SVG */
    function miniCurveSvg(arr, strokeCol, fillCol, hiStart, hiEnd) {
      const W = 180, H = 54, pl = 4, pr = 4, pt = 6, pb = 14;
      const cw = W - pl - pr, ch = H - pt - pb;
      const maxV = Math.max(...arr, 14.5);
      const xAt = (i) => pl + (i / (arr.length - 1)) * cw;
      const yAt = (v) => pt + ch - (v / maxV) * ch;
      const pts = arr.map((v, i) => `${xAt(i).toFixed(1)},${yAt(v).toFixed(1)}`);
      const area = `M ${xAt(0).toFixed(1)},${(pt + ch).toFixed(1)} L ${pts.join(" L ")} L ${xAt(arr.length - 1).toFixed(1)},${(pt + ch).toFixed(1)} Z`;

      const hx1 = xAt(hiStart), hx2 = xAt(hiEnd);
      const hiPts = arr.slice(hiStart, hiEnd + 1).map((v, k) => `${xAt(hiStart + k).toFixed(1)},${yAt(v).toFixed(1)}`);
      const hiArea = `M ${hx1.toFixed(1)},${(pt + ch).toFixed(1)} L ${hiPts.join(" L ")} L ${hx2.toFixed(1)},${(pt + ch).toFixed(1)} Z`;

      return `<svg viewBox="0 0 ${W} ${H}" class="chart-svg" aria-hidden="true">
        <path d="${area}" fill="${fillCol}" opacity="0.14" />
        <path d="${hiArea}" fill="${strokeCol}" opacity="0.40" />
        <polyline fill="none" stroke="${strokeCol}" stroke-width="2" stroke-linejoin="round" points="${pts.join(" ")}" />
        <line x1="${pl}" x2="${W - pr}" y1="${pt + ch}" y2="${pt + ch}" stroke="#D6D0CC" stroke-width="1" />
        <text x="${pl}" y="${H - 2}" font-size="8.5" fill="#78716C">0a</text>
        <text x="${xAt(4).toFixed(1)}" y="${H - 2}" text-anchor="middle" font-size="8.5" fill="#78716C">20a</text>
        <text x="${xAt(12).toFixed(1)}" y="${H - 2}" text-anchor="middle" font-size="8.5" fill="#78716C">60a</text>
        <text x="${W - pr}" y="${H - 2}" text-anchor="end" font-size="8.5" fill="#78716C">80+</text>
      </svg>`;
    }

    function draw() {
      const tabsHtml = `
        <div class="pill-tabs" role="tablist" aria-label="Resumen visual">
          <button type="button" class="pill-tab ${tab === "graves" ? "active" : ""}" data-ht="graves">Las dos epidemias</button>
          <button type="button" class="pill-tab ${tab === "selva" ? "active" : ""}" data-ht="selva">En la Selva</button>
          <button type="button" class="pill-tab ${tab === "brote" ? "active" : ""}" data-ht="brote">El brote en Lima</button>
        </div>`;

      let body = "";
      if (tab === "graves") {
        const selvaCurve = pr5.SELVA?.share_grave || [11,12.6,13.9,9.5,9.5,8.2,7.4,6.5,2.2,1.7,3.9,3,3,2.8,1.5,1.1,2.2];
        const cRegs = ["PIURA", "COSTA_NC", "LIMA"].filter((k) => pr5[k]?.g);
        let costaCurve = [5,4,4,4,4,4,5,5,5,4,5,6,5,6,6,8,14];
        if (cRegs.length) {
          const totG = cRegs.reduce((acc, k) => acc + (pr5[k].g_total || 0), 0) || 1;
          costaCurve = Array.from({ length: 17 }, (_, i) => {
            const sumI = cRegs.reduce((acc, k) => acc + (pr5[k].g[i] || 0), 0);
            return (100 * sumI) / totG;
          });
        }

        body = `
          <div class="epi-duo">
            <div class="epi-box epi-selva">
              <div class="epi-tag">Perfil 1 · Selva hiperendémica</div>
              <div class="epi-age">~21 años</div>
              <div class="epi-sub">Mediana en graves · CDC 2020–2025 (n = 538)</div>
              ${miniCurveSvg(selvaCurve, "#0F766E", "#14B8A6", 1, 4)}
            </div>
            <div class="epi-box epi-costa">
              <div class="epi-tag">Perfil 2 · Costa Norte y Lima</div>
              <div class="epi-age">45–60 años</div>
              <div class="epi-sub">Mediana en graves · Lima 45a, Costa N. 46–60a</div>
              ${miniCurveSvg(costaCurve, "#C81E37", "#EF4444", 12, 16)}
            </div>
          </div>

          <div class="conn-row">
            <div class="conn-cell conn-ok">
              <svg viewBox="0 0 18 22" style="width:14px;height:18px;flex-shrink:0"><path d="M9 20V4M4 9l5-5 5 5" fill="none" stroke="#0F766E" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
              <span>Mayor concordancia con el perfil estudiado</span>
            </div>
            <div class="conn-cell conn-no">
              <svg viewBox="0 0 18 22" style="width:14px;height:18px;flex-shrink:0"><path d="M9 20V4M4 9l5-5 5 5" fill="none" stroke="#C81E37" stroke-width="2.4" stroke-dasharray="3,2" stroke-linecap="round" stroke-linejoin="round"/></svg>
              <span>Diferencias en edad, exposición y serotipo</span>
            </div>
          </div>

          <div class="vax-box">
            <div class="vax-head">
              <span class="vax-title">Misma estrategia: Vacuna Qdenga (6 a 20 años)</span>
              <span class="vax-badge">2 dosis · 3 meses</span>
            </div>
            <div class="vax-cols">
              <div class="vax-metric">
                <div class="vm-k">Eficacia en ensayo (TIDES)</div>
                <div class="vm-v" style="color:#0F766E">84% <span style="font-family:var(--sans);font-size:11px;font-weight:600;color:#57534E">hosp.</span></div>
                <div class="vm-d">Acumulada a 4.5 años, 2 dosis, en 4–16 años (todos los serotipos; no extrapolable directo a Lima verano 2027).</div>
              </div>
              <div class="vax-metric">
                <div class="vm-k">Efectividad en campo</div>
                <ul class="vm-list">
                  <li><strong>Brasil (São Paulo):</strong> 68–88% hosp. y 50–73% casos (1–2 dosis).</li>
                  <li><strong>Perú (INS, piloto 4 reg.):</strong> 39.6% (1 dosis) y <strong>70%</strong> (2 dosis) en casos.</li>
                </ul>
              </div>
            </div>
            <div class="vax-d3">
              <strong>Serotipo 3 (DENV-3):</strong> en personas sin exposición previa, el ensayo clínico <strong>no demostró eficacia frente al DENV-3</strong> y persiste incertidumbre (cautela OMS en baja/moderada transmisión). En SJL la vigilancia local reporta 93–98% DENV-3 (dato local, muestras limitadas).
            </div>
          </div>`;
      } else if (tab === "selva") {
        body = `
          <div class="hero-kpis">
            <div class="hkpi">
              <div class="hkpi-val c-teal">70%</div>
              <div class="hkpi-lbl">efectividad en campo con <strong>2 dosis</strong> reportada por el <strong>INS</strong> en el piloto (39.6% con 1 dosis)</div>
            </div>
            <div class="hkpi">
              <div class="hkpi-val c-gold">${Math.round(b90.loreto_pct)} de 100</div>
              <div class="hkpi-lbl">en <strong>Loreto</strong> con plazo ≥90 días vencido aún sin 2.ª dosis (${Math.round(b90.iquitos_pct)}% Iquitos · ${Math.round(b90.nacional_pct)}% país, REUNIS agregado)</div>
            </div>
          </div>
          <div class="hsub-note" style="border-left-color:#0F766E;">
            <strong>Mayor concordancia epidemiológica:</strong> en Loreto, Ucayali y San Martín el dengue circula hace décadas; casi <strong>4 de cada 10</strong> casos graves tienen 6–20 años, en línea con las zonas de alta transmisión priorizadas por la OMS.
          </div>
          <div class="hsub-note" style="border-left-color:#C81E37;">
            <strong>Brecha por corregir:</strong> <strong>Yurimaguas</strong> tiene los casos graves más jóvenes del país (mediana 20 años) y brotes 6 años seguidos — pero sigue fuera incluso tras ampliarse REUNIS a 134 distritos (con los 43 de Lima).
          </div>`;
      } else {
        body = `
          <div class="hero-kpis">
            <div class="hkpi">
              <div class="hkpi-val c-crimson">Solo 2 de 10</div>
              <div class="hkpi-lbl">casos graves en <strong>Lima</strong> tienen 6–20 años · <strong>3 de 10</strong> son mayores de 60 (fuera de la campaña)</div>
            </div>
            <div class="hkpi">
              <div class="hkpi-val c-cobalt">${fmtPct(lima.incidencia.cob_d1_lima43_pct, 1)}</div>
              <div class="hkpi-lbl">de jóvenes (6–20) en los 43 distritos tiene 1.ª dosis (el brote se duplica cada ~2 sem)</div>
            </div>
          </div>
          <div class="hsub-note" style="border-left-color:#C81E37;">
            <strong>Límite en el verano 2027:</strong> con 1.6% cubierto, esquema de 2 dosis a 3 meses e incertidumbre frente a DENV-3 (reportado en 93–98% de muestras locales de SJL), el aporte de la vacuna sobre hospitalizaciones este verano es acotado.
          </div>
          <div class="hsub-note" style="border-left-color:#B97510;">
            <strong>Oportunidad de asignación:</strong> reservar stock para completar 2.ª dosis en zonas hiperendémicas y fortalecer la protección clínica de los mayores de 60 maximiza las vidas salvadas con los recursos disponibles.
          </div>`;
      }

      host.innerHTML = tabsHtml + body;
      host.querySelectorAll("[data-ht]").forEach((btn) => {
        btn.addEventListener("click", () => {
          tab = btn.dataset.ht;
          draw();
        });
      });
    }
    draw();
  }

  /* =========================================================================
     0B. RESULTADO — Presupuesto por Resultados: Anemia vs. Dengue y 2 apuestas
     ========================================================================= */
  function renderResultadoSection() {
    const host = document.getElementById("sec-resultado-body");
    if (!host) return;
    host.innerHTML = `
      <figure class="mef-diagram-card" aria-label="Comparación entre MEF tradicional que asigna insumos y MEF estratégico que empieza por el resultado">
        <h3 class="mef-diagram-title">Al asignar el presupuesto, primero el resultado</h3>
        <svg class="mef-diagram-svg" viewBox="0 0 1040 370" role="img" aria-label="MEF tradicional: Insumo a Producto a Resultado con signo de interrogación, empieza por el dinero. MEF estratégico: empieza por el resultado de reducir a la mitad las muertes hacia Producto y hacia Insumo UVICLIN.">
          <defs>
            <marker id="arr-gray" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto">
              <path d="M1,1.5 L8.5,5 L1,8.5 Z" fill="#6B7280" />
            </marker>
            <marker id="arr-blue" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto">
              <path d="M1,1.5 L8.5,5 L1,8.5 Z" fill="#1D4ED8" />
            </marker>
            <marker id="arr-red-left" viewBox="0 0 10 10" refX="2" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto">
              <path d="M9,1.5 L1.5,5 L9,8.5 Z" fill="#B91C1C" />
            </marker>
          </defs>

          <!-- Separador central -->
          <line x1="520" y1="8" x2="520" y2="356" stroke="#E5E0DC" stroke-width="1.5" />

          <!-- LADO IZQUIERDO: MEF TRADICIONAL -->
          <text x="252" y="30" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-size="20" font-weight="800" fill="#1C1917">MEF tradicional</text>
          <text x="252" y="54" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-size="14" font-weight="500" fill="#57534E">Asigna presupuesto</text>

          <!-- Encabezados izquierda -->
          <text x="86" y="106" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-size="16" font-weight="800" fill="#57534E">Insumo</text>
          <text x="252" y="106" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-size="16" font-weight="800" fill="#1D4ED8">Producto</text>
          <text x="418" y="106" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-size="16" font-weight="800" fill="#B91C1C">Resultado</text>

          <!-- Cajas izquierda -->
          <rect x="20" y="120" width="132" height="128" rx="22" fill="#FFFFFF" stroke="#6B7280" stroke-width="4" />
          <text x="86" y="156" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-size="13.5" font-weight="500" fill="#44403C">Camas, vacunas,</text>
          <text x="86" y="176" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-size="13.5" font-weight="500" fill="#44403C">inspecciones,</text>
          <text x="86" y="196" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-size="13.5" font-weight="500" fill="#44403C">cientos de</text>
          <text x="86" y="216" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-size="13.5" font-weight="500" fill="#44403C">millones</text>

          <line x1="154" y1="184" x2="180" y2="184" stroke="#6B7280" stroke-width="3" marker-end="url(#arr-gray)" />

          <rect x="186" y="120" width="132" height="128" rx="22" fill="#FFFFFF" stroke="#1D4ED8" stroke-width="4" />
          <text x="252" y="168" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-size="13.5" font-weight="600" fill="#1D4ED8">Dosis aplicadas,</text>
          <text x="252" y="188" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-size="13.5" font-weight="600" fill="#1D4ED8">viviendas</text>
          <text x="252" y="208" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-size="13.5" font-weight="600" fill="#1D4ED8">visitadas</text>

          <line x1="320" y1="184" x2="346" y2="184" stroke="#1D4ED8" stroke-width="3" marker-end="url(#arr-blue)" />

          <rect x="352" y="120" width="132" height="128" rx="22" fill="#FFF7F7" stroke="#B91C1C" stroke-width="4" />
          <text x="418" y="205" text-anchor="middle" font-family="Newsreader, Georgia, serif" font-size="62" font-weight="700" fill="#B91C1C">?</text>

          <!-- Flecha inferior izquierda (de izquierda a derecha) -->
          <line x1="22" y1="286" x2="480" y2="286" stroke="#6B7280" stroke-width="2.2" stroke-dasharray="10,7" marker-end="url(#arr-gray)" />
          <text x="252" y="320" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-size="15.5" font-weight="800" fill="#57534E">Empieza por el dinero</text>
          <text x="252" y="344" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-size="14.5" font-weight="600" fill="#57534E">¿Cuánto vamos a gastar?</text>

          <!-- LADO DERECHO: MEF ESTRATÉGICO -->
          <text x="788" y="30" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-size="20" font-weight="800" fill="#1C1917">MEF estratégico</text>
          <text x="788" y="54" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-size="14" font-weight="500" fill="#57534E">Asigna para lograr un resultado</text>

          <!-- Encabezados derecha -->
          <text x="622" y="106" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-size="16" font-weight="800" fill="#57534E">Insumo</text>
          <text x="788" y="106" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-size="16" font-weight="800" fill="#1D4ED8">Producto</text>
          <text x="954" y="106" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-size="16" font-weight="800" fill="#B91C1C">Resultado</text>

          <!-- Cajas derecha -->
          <rect x="556" y="120" width="132" height="128" rx="22" fill="#FFFFFF" stroke="#6B7280" stroke-width="4" />
          <text x="622" y="168" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-size="13.5" font-weight="700" fill="#44403C">UVICLIN:</text>
          <text x="622" y="188" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-size="13.5" font-weight="500" fill="#44403C">personal, camas</text>
          <text x="622" y="208" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-size="13.5" font-weight="500" fill="#44403C">y equipos</text>

          <line x1="690" y1="184" x2="716" y2="184" stroke="#6B7280" stroke-width="3" marker-end="url(#arr-gray)" />

          <rect x="722" y="120" width="132" height="128" rx="22" fill="#FFFFFF" stroke="#1D4ED8" stroke-width="4" />
          <text x="788" y="158" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-size="13.5" font-weight="600" fill="#1D4ED8">Pacientes con</text>
          <text x="788" y="178" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-size="13.5" font-weight="600" fill="#1D4ED8">signos de alarma</text>
          <text x="788" y="198" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-size="13.5" font-weight="600" fill="#1D4ED8">atendidos a</text>
          <text x="788" y="218" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-size="13.5" font-weight="600" fill="#1D4ED8">tiempo</text>

          <line x1="856" y1="184" x2="882" y2="184" stroke="#1D4ED8" stroke-width="3" marker-end="url(#arr-blue)" />

          <rect x="888" y="120" width="132" height="128" rx="22" fill="#FFF7F7" stroke="#B91C1C" stroke-width="4" />
          <text x="954" y="168" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-size="14.5" font-weight="800" fill="#B91C1C">Reducir a la</text>
          <text x="954" y="189" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-size="14.5" font-weight="800" fill="#B91C1C">mitad las</text>
          <text x="954" y="210" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-size="14.5" font-weight="800" fill="#B91C1C">muertes</text>

          <!-- Flecha inferior derecha (de derecha a izquierda, empezando por el resultado) -->
          <line x1="560" y1="286" x2="1018" y2="286" stroke="#B91C1C" stroke-width="2.4" stroke-dasharray="10,7" marker-start="url(#arr-red-left)" />
          <text x="788" y="320" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-size="15.5" font-weight="800" fill="#B91C1C">Empieza por el resultado</text>
          <text x="788" y="344" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-size="14.5" font-weight="700" fill="#B91C1C">¿Cuántas muertes vamos a evitar?</text>
        </svg>
      </figure>

      <div class="ppr-compare-card" aria-label="Discusión centrada en los medios versus centrada en los resultados">
        <div class="ppr-cols">
          <div class="ppr-col">
            <h4 class="ppr-col-h">Una discusión centrada en los medios</h4>
            <ul class="ppr-list">
              <li>¿Cuántas dosis adquirimos?</li>
              <li>¿Cuántas viviendas inspeccionamos?</li>
              <li>¿Cuántas fumigaciones realizamos?</li>
              <li>¿Cuántas camas habilitamos?</li>
            </ul>
          </div>
          <div class="ppr-col ppr-col-res">
            <h4 class="ppr-col-h">Una discusión centrada en los resultados</h4>
            <ul class="ppr-list">
              <li>¿Cuántas infecciones evitamos?</li>
              <li>¿Cuántos casos graves prevenimos?</li>
              <li>¿Cuántas hospitalizaciones evitamos?</li>
              <li>¿Cuántas vidas salvamos?</li>
            </ul>
          </div>
        </div>
        <div class="ppr-arrow" aria-hidden="true">↓</div>
        <div class="ppr-bottom">
          ¿Qué combinación de intervenciones permite alcanzar el mayor impacto sanitario, con los recursos y el tiempo disponibles?
        </div>
      </div>

      <div class="res-strip" aria-label="Hechos presupuestales y aritméticos en Lima Metropolitana y Callao">
        <article class="res-fact">
          <div class="res-fact-k">Presupuesto aprobado · RM 1034</div>
          <div class="res-fact-val is-crimson">«Sin producto»</div>
          <p class="res-fact-p">
            Aunque el plan 2026 contempla una meta nacional de letalidad (0.14%), los <strong>S/ 69.5 millones</strong> de la RM 1034 entraron en categoría 9002 (<em>3999999. Sin producto</em>): sin indicador territorial de hospitalizaciones o muertes evitadas.
          </p>
        </article>
        <article class="res-fact">
          <div class="res-fact-k">Prueba del 31 dic. · 300k de 350k dosis</div>
          <div class="res-fact-val is-gold">0 a 3 de 100</div>
          <p class="res-fact-p">
            DIGEMID confirmó <strong>350 mil dosis</strong> (23 dic.). Aun destinando <strong>300 mil</strong> como 1.ª dosis a Lima y Callao (<strong>25× el ritmo actual</strong>), evitarían <strong>0 a 3 de cada 100 hospitalizaciones</strong> (con incertidumbre frente a DENV-3).
          </p>
        </article>
        <article class="res-fact">
          <div class="res-fact-k">Decisión abierta · Compra 2027</div>
          <div class="res-fact-val">S/ 162 millones</div>
          <p class="res-fact-p">
            Previstos para 2.5 millones de dosis que llegarían <strong>después del verano</strong> (mayo–julio 2027). Aun con partidas aparte para camas, <strong>el personal en campo es el mismo</strong>.
          </p>
        </article>
      </div>

      <div class="bets-grid" aria-label="Las dos apuestas estratégicas posibles">
        <article class="bet-card bet-hosp">
          <div class="bet-head">
            <span class="bet-tag">Apuesta A · Cortar contagios antes del pico</span>
            <span class="bet-badge is-warn">Choca con dos muros este verano</span>
          </div>
          <h3 class="bet-title">Reducir a la mitad las hospitalizaciones</h3>
          <p class="bet-sub">Exige bajar drásticamente los nuevos contagios antes de que el brote escale en cada distrito.</p>

          <div class="bet-list">
            <div class="bet-item">
              <div class="bet-item-h">1. La vacuna (6–20 años) no mueve la aguja del verano</div>
              <p class="bet-item-p">
                En Lima Metropolitana y Callao hay <strong>2.34 millones</strong> de jóvenes de 6 a 20 años, que solo explican el <strong>32.4%</strong> de los casos con alarma o graves. Incluso con 300 mil primeras dosis antes de enero, la reducción total es <strong>0% a 2.8%</strong> —y <strong>~0%</strong> donde predomina el serotipo 3 (93–98% en SJL).
              </p>
            </div>
            <div class="bet-item">
              <div class="bet-item-h">2. Las «colas operativas» invisibles del control vectorial</div>
              <p class="bet-item-p">
                En una metrópoli de <strong>más de 3 millones de viviendas</strong>, <strong>no hay capacidad real para hacer un barrido censal casa por casa</strong> que revise criaderos, <strong>ni una fumigación universal</strong> (que exige al menos 3 ciclos cada 3–5 días sobre todo el polígono). Sin una red fija de trampas con los municipios, las brigadas llegan detrás de los casos, semanas tarde.
              </p>
            </div>
          </div>

          <div class="bet-foot">
            <strong>Conclusión operativa:</strong> solo es viable para el próximo verano si hoy se instala vigilancia entomológica fina con municipios para focalizar dónde intervenir antes del brote.
          </div>
        </article>

        <article class="bet-card bet-mort">
          <div class="bet-head">
            <span class="bet-tag">Apuesta B · Reconocer que estamos tarde</span>
            <span class="bet-badge is-ok">Alcanzable este mismo verano</span>
          </div>
          <h3 class="bet-title">Reducir a la mitad las muertes esperadas</h3>
          <p class="bet-sub">Si el brote ya arrancó, el reloj del 31 de diciembre debe ponerse en evitar que quien enferma muera.</p>

          <div class="bet-list">
            <div class="bet-item">
              <div class="bet-item-h">1. Unidades de vigilancia clínica (UVICLIN) listas antes del 31 dic.</div>
              <p class="bet-item-p">
                No basta anunciar camas en papel: se necesitan <strong>unidades clínicas con enfermeras y médicos dedicados</strong> en los establecimientos I-3 y I-4 de los distritos de mayor carga, sin distraer ese personal en campañas masivas de bajo impacto inmediato.
              </p>
            </div>
            <div class="bet-item">
              <div class="bet-item-h">2. Triaje febril rápido, hidratación oportuna y cero AINEs</div>
              <p class="bet-item-p">
                Captar signos de alarma e iniciar hidratación protocolizada <strong>antes del choque</strong> es la palanca más costo-efectiva para cortar letalidad —junto con una campaña clara contra la automedicación con antiinflamatorios (AINEs/aspirina).
              </p>
            </div>
            <div class="bet-item">
              <div class="bet-item-h">3. Seguimiento nominal (24–48 h) a mayores de 60 y comórbidos</div>
              <p class="bet-item-p">
                En Lima, casi <strong>3 de cada 10 casos graves</strong> ocurren en mayores de 60 años (totalmente fuera de la vacuna). Cruzar la alerta con el padrón de hogares permite vigilar en casa a los adultos mayores febriles antes de que se descompensen.
              </p>
            </div>
          </div>

          <div class="bet-foot">
            <strong>Conclusión operativa:</strong> esta sí es una meta verificable para enero–abril —medible cada semana por letalidad en mayores de 60 y tiempo hasta hidratación.
          </div>
        </article>
      </div>

      <details id="calculo-300k" class="calc-acc">
        <summary>¿De dónde sale el «0 a 3 de cada 100 hospitalizaciones» con 300 mil de las 350 mil dosis confirmadas?</summary>
        <div class="calc-body">
          <div class="calc-steps">
            <div class="calc-step">
              <div class="calc-step-k">Paso 1 · Supuesto de asignación</div>
              <div class="calc-step-v">12.8% (15.0% c/350k)</div>
              <p class="calc-step-p">DIGEMID confirmó <strong>350,000 dosis</strong> (23 dic.) para todo el país. Suponiendo <strong>300,000</strong> destinadas a Lima Metro + Callao (<strong>2,338,491</strong> jóvenes de 6–20a), cubrirían <strong>12.8%</strong> —exigiendo <strong>37,500 dosis/día</strong> en 8 días (25× el ritmo actual de 1,525/día).</p>
            </div>
            <div class="calc-step">
              <div class="calc-step-k">Paso 2 · Peso en hospitalizaciones</div>
              <div class="calc-step-v">32.4% en 6–20 años</div>
              <p class="calc-step-p">Según el CDC (2020–2025), solo <strong>32.4%</strong> de los casos con signos de alarma o graves en Lima ocurre en 6–20 años (2,914 de 8,993) —y apenas <strong>20.5%</strong> del dengue grave. La edad muestra correspondencia con la carga grave, aunque no determina sola la estrategia.</p>
            </div>
            <div class="calc-step">
              <div class="calc-step-k">Paso 3 · Efectividad de 1 dosis</div>
              <div class="calc-step-v">0% a 67.5%</div>
              <p class="calc-step-p">El 84% del ensayo TIDES corresponde a 2 dosis acumuladas en 4.5 años (4–16a), no extrapolable directo a 1 dosis este verano. Multiplicar Paso 1 × Paso 2 × Paso 3 fija el rango esperado.</p>
            </div>
          </div>

          <table class="calc-table" aria-label="Escenarios de reducción de hospitalizaciones con 300 mil y 350 mil primeras dosis">
            <thead>
              <tr>
                <th>Escenario de efectividad (1 sola dosis)</th>
                <th>Supuesto 300 mil (Lima + Callao)</th>
                <th>Tope 350 mil íntegras (Lima + Callao)</th>
                <th>Dengue grave (300k / 350k)</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><strong>Incertidumbre frente a DENV-3</strong> (en seronegativos sin eficacia demostrada · Petri 2024; dato local SJL: 93–98%)</td>
                <td><strong>~0.0%</strong> (0 de 100)</td>
                <td><strong>~0.0%</strong> (0 de 100)</td>
                <td>~0.0%</td>
              </tr>
              <tr>
                <td><strong>Referencia piloto Perú INS</strong> (39.6% sintomático con 1 dosis en zona hiperendémica)</td>
                <td><strong>−1.6%</strong> (~2 de 100)</td>
                <td><strong>−1.9%</strong> (~2 de 100)</td>
                <td>−1.0% / −1.2%</td>
              </tr>
              <tr>
                <td><strong>Tope optimista Brasil · DENV-1/2</strong> (Ranzani 2025: 67.5% hospitalización con 1 dosis)</td>
                <td><strong>−2.8%</strong> (~3 de 100)</td>
                <td><strong>−3.3%</strong> (~3 de 100)</td>
                <td>−1.8% / −2.1%</td>
              </tr>
            </tbody>
          </table>

          <p class="calc-note">
            <strong>Tres precisiones adicionales:</strong> (1) aplicar las 300–350 mil dosis como primeras aplicaciones deja <strong>cero reserva para la 2.ª dosis a 90 días</strong> y reduce stock para zonas hiperendémicas; (2) la 1.ª dosis demora ~14 días en generar respuesta inmune; y (3) aunque el plan 2026 contempla una meta nacional de letalidad de <strong>0.14%</strong>, en la <strong>RM 1034-2026/MINSA</strong> (Anexo N.° 2, pág. 5) los S/ 69,521,173 figuran en categoría <em>9002</em>, producto <em>3999999. SIN PRODUCTO</em>.
          </p>
        </div>
      </details>
    `;

    const openLink = document.getElementById("open-calculo-link");
    const calcAcc = document.getElementById("calculo-300k");
    if (openLink && calcAcc) {
      openLink.addEventListener("click", (ev) => {
        ev.preventDefault();
        calcAcc.open = true;
        calcAcc.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }
  }

  /* =========================================================================
     1. EDAD — Curva en J P(Grave|notificado) + 4 grupos + Alarma+Grave (U)
     ========================================================================= */
  function renderEdadSection(D) {
    const host = document.getElementById("sec-edad-body");
    const pr = D.prob_grave_regions;
    const BINS = pr.bins;
    const G4 = ["< 6 años", "6–20 (vacuna)", "21–59 años", "60+ años"];

    const REG_META = [
      { key: "PERU", label: "Perú total", col: "#1C1917", w: 2.8, dash: "", on: true },
      { key: "SELVA", label: "Selva hiperend.", col: "#0F766E", w: 2.3, dash: "", on: true },
      { key: "PIURA", label: "Piura", col: "#D97706", w: 2.2, dash: "", on: true },
      { key: "COSTA_NC", label: "Lamb./LL/Áncash", col: "#C81E37", w: 2.0, dash: "5,3", on: false },
      { key: "LIMA", label: "Lima + Callao", col: "#1D4ED8", w: 2.2, dash: "", on: true },
    ];

    let view = "curve"; // curve | g4 | ag

    host.innerHTML = `
      <div class="chart-card">
        <div>
          <div class="chart-head">
            <div>
              <h3 class="chart-title" id="edad-ctitle">De cada 100 casos registrados, ¿cuántos se vuelven graves?</h3>
              <p class="chart-sub">720 mil casos en el Perú (2020–2025). Toca una región para compararla.</p>
            </div>
            <div class="pill-tabs" id="edad-tabs">
              <button type="button" class="pill-tab active" data-ev="curve">Dengue grave</button>
              <button type="button" class="pill-tab" data-ev="g4">4 edades</button>
              <button type="button" class="pill-tab" data-ev="ag">Con signos de alarma</button>
            </div>
          </div>
          <div class="chip-row" id="edad-chips"></div>
          <div class="chart-svg-wrap" id="edad-wrap">
            <svg id="edad-svg" class="chart-svg" viewBox="0 0 680 285" role="img" aria-label="Probabilidad de dengue grave por edad"></svg>
            <div id="edad-tip" class="chart-tip hidden"></div>
          </div>
        </div>
        <div class="chart-foot" id="edad-foot"></div>
      </div>

      <aside class="synth-card">
        <div>
          <p class="synth-kicker">El gran descalce</p>
          <div class="synth-big">11× <span>más riesgo</span></div>
          <p class="synth-text">
            En mayores de <strong>80 años</strong>, <strong>1 de cada 36</strong> casos se vuelve dengue grave.
            En la edad que hoy se vacuna (<strong>6 a 20 años</strong>), el riesgo es el más bajo de toda la vida:
            <strong>1 de cada 395</strong>.
          </p>
        </div>

        <div class="waffle-wrap">
          <div style="font-size:11.5px;font-weight:700;color:#F5B349;margin-bottom:8px;">Casos graves por cada 1,000 enfermos (Perú)</div>
          <div style="display:flex;flex-direction:column;gap:7px;font-size:12px;">
            <div>
              <div style="display:flex;justify-content:space-between;margin-bottom:2px;"><span>6 a 20 años (vacuna)</span><strong>2.5 de cada 1,000</strong></div>
              <div style="height:8px;border-radius:99px;background:rgba(255,255,255,0.12);overflow:hidden;"><div style="width:9%;height:100%;background:#14B8A6;"></div></div>
            </div>
            <div>
              <div style="display:flex;justify-content:space-between;margin-bottom:2px;"><span>60 años o más</span><strong>10 de cada 1,000</strong></div>
              <div style="height:8px;border-radius:99px;background:rgba(255,255,255,0.12);overflow:hidden;"><div style="width:36%;height:100%;background:#F5B349;"></div></div>
            </div>
            <div>
              <div style="display:flex;justify-content:space-between;margin-bottom:2px;"><span>80 años o más</span><strong>28 de cada 1,000</strong></div>
              <div style="height:8px;border-radius:99px;background:rgba(255,255,255,0.12);overflow:hidden;"><div style="width:100%;height:100%;background:#EF4444;"></div></div>
            </div>
          </div>
        </div>

        <div class="synth-callout">
          <strong>¿Por qué no se vacuna a mayores de 60?</strong> Esta vacuna solo se probó en niños de <strong>4 a 16 años</strong> en zonas de altísima transmisión. Sin vacuna para ellos, proteger a los mayores exige <strong>atención temprana e hidratación oportuna</strong>.
        </div>
      </aside>
    `;

    const svg = document.getElementById("edad-svg");
    const tip = document.getElementById("edad-tip");
    const wrap = document.getElementById("edad-wrap");
    const foot = document.getElementById("edad-foot");
    const chipsHost = document.getElementById("edad-chips");

    function drawChips() {
      chipsHost.innerHTML = REG_META.map(
        (r, i) => `
          <button type="button" class="chip ${r.on ? "" : "off"}" data-ri="${i}">
            <span class="chip-dot" style="background:${r.col}"></span>${r.label}
          </button>`
      ).join("");
      chipsHost.querySelectorAll("[data-ri]").forEach((b) => {
        b.addEventListener("click", () => {
          const r = REG_META[+b.dataset.ri];
          if (r.on && REG_META.filter((x) => x.on).length === 1) return;
          r.on = !r.on;
          drawChips();
          drawChart();
        });
      });
    }

    function drawChart() {
      const active = REG_META.filter((r) => r.on);
      const W = 680, H = 285;
      if (view === "g4") {
        const pad = { l: 46, r: 14, t: 22, b: 34 };
        const cw = W - pad.l - pad.r, ch = H - pad.t - pad.b;
        const maxY = 1.5;
        const yPos = (v) => pad.t + ch - (v / maxY) * ch;
        let html = "";
        for (const tv of [0, 0.3, 0.6, 0.9, 1.2, 1.5]) {
          const y = yPos(tv);
          html += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="#E7E2DE" stroke-dasharray="${tv === 0 ? "" : "3,3"}" />`;
          html += `<text x="${pad.l - 6}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="#78716C">${tv.toFixed(1)}%</text>`;
        }
        const grpW = cw / 4;
        const barW = Math.min(24, (grpW * 0.78) / active.length - 3);
        const totW = active.length * (barW + 3) - 3;

        G4.forEach((gl, gi) => {
          const gx = pad.l + gi * grpW + grpW / 2;
          if (gi === 1) html += `<rect x="${(pad.l + gi * grpW + 6).toFixed(1)}" y="${pad.t}" width="${(grpW - 12).toFixed(1)}" height="${ch}" fill="#0F766E" opacity="0.08" rx="6" />`;
          if (gi === 3) html += `<rect x="${(pad.l + gi * grpW + 6).toFixed(1)}" y="${pad.t}" width="${(grpW - 12).toFixed(1)}" height="${ch}" fill="#C81E37" opacity="0.07" rx="6" />`;
          html += `<text x="${gx.toFixed(1)}" y="${H - 10}" text-anchor="middle" font-size="11.5" font-weight="${gi === 1 || gi === 3 ? "700" : "600"}" fill="${gi === 3 ? "#C81E37" : "#1C1917"}">${gl}</text>`;

          active.forEach((r, ri) => {
            const d4 = pr.by4[r.key][gi];
            const val = d4.prob_grave;
            const x = gx - totW / 2 + ri * (barW + 3);
            const y = yPos(val);
            const bh = Math.max(2, pad.t + ch - y);
            html += `<rect data-gi="${gi}" data-rk="${r.key}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${bh.toFixed(1)}" rx="3" fill="${r.col}" opacity="0.9" style="cursor:pointer" />`;
            if (barW >= 16) {
              html += `<text x="${(x + barW / 2).toFixed(1)}" y="${(y - 4).toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="700" fill="#1C1917">${val.toFixed(2)}%</text>`;
            }
          });
        });
        svg.innerHTML = html;
        svg.querySelectorAll("[data-gi]").forEach((el) => {
          el.addEventListener("mousemove", (e) => {
            const gi = +el.dataset.gi;
            const r = REG_META.find((x) => x.key === el.dataset.rk);
            const d4 = pr.by4[r.key][gi];
            const base = pr.by4[r.key][1].prob_grave || 0.25;
            tip.innerHTML = `<div style="font-weight:700">${r.label} · ${G4[gi]}</div>
              <div style="color:#F5B349;font-weight:700;margin-top:2px;">${d4.prob_grave.toFixed(2)}% (1 en ${Math.round(d4.n / Math.max(1, d4.a972))})</div>
              <div style="opacity:0.85">${fmtInt(d4.a972)} graves / ${fmtInt(d4.n)} notificados · ${(d4.prob_grave / base).toFixed(1)}× vs 6–20a</div>`;
            tip.classList.remove("hidden");
            positionTip(tip, wrap, e);
          });
          el.addEventListener("mouseleave", () => tip.classList.add("hidden"));
        });
        foot.innerHTML = `<strong>Contraste inmunológico:</strong> en la <strong>Selva</strong>, 6–20a (0.43%) casi duplica el riesgo de Costa/Lima por segundas infecciones tempranas, mientras 60+ sube poco (0.79%). En <strong>Piura y Costa N-C</strong>, 60+ salta a <strong>1.28% (5× a 6.4× el riesgo de 6–20a)</strong>.`;
        return;
      }

      const isAG = view === "ag";
      const pad = { l: 46, r: 16, t: 26, b: 32 };
      const cw = W - pad.l - pad.r, ch = H - pad.t - pad.b;
      const maxVal = Math.max(...active.flatMap((r) => (isAG ? pr.by5[r.key].prob_ag : pr.by5[r.key].prob_grave)));
      const maxY = isAG ? 22 : maxVal > 3.2 ? 4.5 : 3.2;
      const ticks = isAG ? [0, 5, 10, 15, 20] : maxY > 3.5 ? [0, 1, 2, 3, 4] : [0, 0.5, 1, 1.5, 2, 2.5, 3];
      const xPos = (i) => pad.l + (i + 0.5) * (cw / BINS.length);
      const yPos = (v) => pad.t + ch - (v / maxY) * ch;

      let html = "";
      const bx1 = pad.l + 1.0 * (cw / BINS.length);
      const bw = 3.15 * (cw / BINS.length);
      html += `<rect x="${bx1.toFixed(1)}" y="${pad.t}" width="${bw.toFixed(1)}" height="${ch}" fill="#0F766E" opacity="0.10" rx="4" />`;
      html += `<text x="${(bx1 + bw / 2).toFixed(1)}" y="${pad.t - 8}" text-anchor="middle" font-size="11" font-weight="700" fill="#0F766E">Vacuna (6–20a)</text>`;

      const sx1 = pad.l + 12.0 * (cw / BINS.length);
      const sw = 5.0 * (cw / BINS.length);
      html += `<rect x="${sx1.toFixed(1)}" y="${pad.t}" width="${sw.toFixed(1)}" height="${ch}" fill="#C81E37" opacity="0.07" rx="4" />`;
      html += `<text x="${(sx1 + sw / 2).toFixed(1)}" y="${pad.t - 8}" text-anchor="middle" font-size="11" font-weight="700" fill="#C81E37">60+ (sin vacuna)</text>`;

      for (const tv of ticks) {
        const y = yPos(tv);
        html += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="#E7E2DE" stroke-dasharray="${tv === 0 ? "" : "3,3"}" />`;
        html += `<text x="${pad.l - 6}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="#78716C">${isAG ? tv + "%" : tv.toFixed(1) + "%"}</text>`;
      }
      BINS.forEach((b, i) => {
        if (i % 2 === 0 || i === BINS.length - 1) {
          html += `<text x="${xPos(i).toFixed(1)}" y="${H - 10}" text-anchor="middle" font-size="11" fill="#78716C">${b}</text>`;
        }
      });

      for (const r of active) {
        const arr = isAG ? pr.by5[r.key].prob_ag : pr.by5[r.key].prob_grave;
        const pts = arr.map((v, i) => `${xPos(i).toFixed(1)},${yPos(v).toFixed(1)}`).join(" ");
        html += `<polyline fill="none" stroke="${r.col}" stroke-width="${r.w}" ${r.dash ? `stroke-dasharray="${r.dash}"` : ""} stroke-linejoin="round" stroke-linecap="round" points="${pts}" />`;
        arr.forEach((v, i) => {
          html += `<circle cx="${xPos(i).toFixed(1)}" cy="${yPos(v).toFixed(1)}" r="${r.key === "PERU" ? 3 : 2.4}" fill="${r.col}" />`;
        });
      }

      if (!isAG && REG_META[0].on) {
        html += `<line x1="${xPos(7).toFixed(1)}" x2="${xPos(7).toFixed(1)}" y1="${(yPos(0.95) + 4).toFixed(1)}" y2="${(yPos(0.262) - 5).toFixed(1)}" stroke="#57534E" stroke-width="1" stroke-dasharray="2,2" />`;
        html += `<text x="${xPos(7).toFixed(1)}" y="${yPos(0.95).toFixed(1)}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#1C1917">Valle plano: ~0.25%</text>`;
        html += `<text x="${(xPos(14) + 4).toFixed(1)}" y="${(yPos(2.79) + 4).toFixed(1)}" text-anchor="end" font-size="11" font-weight="700" fill="#C81E37">Perú 80+: 2.79% (11×) →</text>`;
      }

      const colW = cw / BINS.length;
      BINS.forEach((b, i) => {
        html += `<rect data-bi="${i}" x="${(pad.l + i * colW).toFixed(1)}" y="${pad.t}" width="${colW.toFixed(1)}" height="${ch}" fill="transparent" style="cursor:crosshair" />`;
      });

      svg.innerHTML = html;
      svg.querySelectorAll("[data-bi]").forEach((el) => {
        el.addEventListener("mousemove", (e) => {
          const i = +el.dataset.bi;
          const rows = active
            .map((r) => {
              const v = (isAG ? pr.by5[r.key].prob_ag : pr.by5[r.key].prob_grave)[i];
              const oneIn = v > 0 ? Math.round(100 / v) : "—";
              return `<div style="display:flex;justify-content:space-between;gap:12px;">
                <span><span style="display:inline-block;width:7px;height:7px;border-radius:50%;background:${r.col};margin-right:5px;"></span>${r.label}</span>
                <strong>${v.toFixed(2)}% <span style="font-weight:400;opacity:0.75">(1/${oneIn})</span></strong>
              </div>`;
            })
            .join("");
          tip.innerHTML = `<div style="font-weight:700;color:#F5B349;margin-bottom:4px;">Edad ${BINS[i]} años · ${isAG ? "Alarma + Grave" : "Dengue Grave (A97.2)"}</div>${rows}`;
          tip.classList.remove("hidden");
          positionTip(tip, wrap, e);
        });
        el.addEventListener("mouseleave", () => tip.classList.add("hidden"));
      });

      foot.innerHTML = isAG
        ? `<strong>Signos de alarma vs. dengue grave:</strong> los niños y adolescentes presentan muchos signos de alarma (dolor abdominal o vómitos que se resuelven hidratándolos a tiempo), pero el dengue grave real se concentra en los adultos mayores.`
        : `<strong>Riesgo por edad:</strong> entre 6 y 20 años el riesgo es mínimo (0.25%). En mayores de 80 sube a <strong>2.8% en Perú</strong>, <strong>3.1% en Piura</strong> y <strong>4.1% en Lambayeque, La Libertad y Áncash (20×)</strong>.`;
    }

    document.getElementById("edad-tabs").querySelectorAll("[data-ev]").forEach((btn) => {
      btn.addEventListener("click", () => {
        view = btn.dataset.ev;
        document.getElementById("edad-tabs").querySelectorAll("[data-ev]").forEach((b) => b.classList.toggle("active", b === btn));
        drawChart();
      });
    });

    drawChips();
    drawChart();
  }

  /* =========================================================================
     2. REGIONES — Barras apiladas 4 grupos + 39 distritos + 4 tarjetas
     ========================================================================= */
  function renderRegionesSection(D) {
    const host = document.getElementById("sec-regiones-body");
    const cardsHost = document.getElementById("sec-regiones-cards");
    const s4 = D.stacked_4groups;

    const ROWS = [
      { key: "SELVA_HIPER", label: "Selva hiperendémica", bold: false },
      { key: "TUMBES", label: "Tumbes", bold: false },
      { key: "PIURA", label: "Piura", bold: false },
      { key: "PERU", label: "Perú (Total nacional)", bold: true },
      { key: "LAMB_LL_ANC", label: "Lamb. · La Lib. · Áncash", bold: false },
      { key: "LIMA_PERIFERIA", label: "Lima Periferia", bold: false },
      { key: "ICA_LIMA_PROV", label: "Ica + Lima Provincias", bold: false },
      { key: "LIMA_MODERNA", label: "Lima Moderna (12 dist.)", bold: false },
    ];
    const SEGS = [
      { lbl: "< 6 años", col: "#8B5CF6" },
      { lbl: "6–20 (vacuna)", col: "#0F766E" },
      { lbl: "21–59 años", col: "#3B82F6" },
      { lbl: "60+ años", col: "#C81E37" },
    ];

    let mode = "grav"; // grav | all | sev | dist

    host.innerHTML = `
      <div class="chart-card">
        <div>
          <div class="chart-head">
            <div>
              <h3 class="chart-title" id="reg-ctitle">¿Qué edades concentran los casos en cada región?</h3>
              <p class="chart-sub">Cada barra suma 100%. Cambia arriba entre graves, todos los casos o 39 distritos.</p>
            </div>
            <div class="pill-tabs" id="reg-tabs">
              <button type="button" class="pill-tab active" data-rm="grav">Graves</button>
              <button type="button" class="pill-tab" data-rm="all">Todos</button>
              <button type="button" class="pill-tab" data-rm="sev">Con alarma</button>
              <button type="button" class="pill-tab" data-rm="dist">39 distritos</button>
            </div>
          </div>
          <div class="chip-row" id="reg-leg">
            ${SEGS.map((s) => `<span class="chip" style="cursor:default;"><span class="chip-dot" style="background:${s.col}"></span>${s.lbl}</span>`).join("")}
          </div>
          <div class="chart-svg-wrap" id="reg-wrap">
            <svg id="reg-svg" class="chart-svg" viewBox="0 0 680 296" role="img" aria-label="Distribución por grupos de edad según región"></svg>
            <div id="reg-tip" class="chart-tip hidden"></div>
          </div>
        </div>
        <div class="chart-foot" id="reg-foot"></div>
      </div>

      <aside class="synth-card" id="reg-synth"></aside>
    `;

    const svg = document.getElementById("reg-svg");
    const tip = document.getElementById("reg-tip");
    const wrap = document.getElementById("reg-wrap");
    const foot = document.getElementById("reg-foot");
    const synth = document.getElementById("reg-synth");
    const leg = document.getElementById("reg-leg");

    function updateSynth() {
      if (mode === "grav") {
        synth.innerHTML = `
          <div>
            <p class="synth-kicker">En Dengue Grave (A97.2)</p>
            <div class="synth-big">Solo 2 de 10 <span>en 6–20a</span></div>
            <p class="synth-text">
              En <strong>Piura (19%)</strong>, <strong>Lima Periferia (20%)</strong> y <strong>Costa Norte-Centro (15%)</strong>,
              solo 2 de cada 10 casos graves tienen entre 6 y 20 años — mientras <strong>3 a 4 de cada 10 son mayores de 60</strong>.
              En la <strong>Selva</strong>, casi 4 de cada 10 (36%) están en 6–20 años.
            </p>
          </div>
          ${buildWaffle([
            { count: 19, color: "#14B8A6", label: "6–20a (19%)" },
            { count: 48, color: "#60A5FA", label: "<6 y 21–59 (48%)" },
            { count: 33, color: "#EF4444", label: "60+ (33% · Piura)" },
          ])}
          <div class="synth-callout">
            <strong>Qué recomienda la OMS:</strong> usar esta vacuna en <strong>zonas donde el dengue circula hace años</strong> — como la <strong>Selva</strong>, no como Lima Moderna.
          </div>`;
      } else if (mode === "all") {
        synth.innerHTML = `
          <div>
            <p class="synth-kicker">En todos los casos (720k)</p>
            <div class="synth-big">39.6% <span>vs</span> 17.9%</div>
            <p class="synth-text">
              La participación de <strong>6–20 años</strong> cae a menos de la mitad al pasar de la <strong>Selva hiperendémica (39.6%)</strong>
              a <strong>Lima Moderna (17.9%)</strong>. En Piura es 29.6% y en Lima Periferia 26.7%.
            </p>
          </div>
          ${buildWaffle([
            { count: 18, color: "#14B8A6", label: "6–20a Lima Mod. (18%)" },
            { count: 66, color: "#60A5FA", label: "<6 y 21–59 (66%)" },
            { count: 16, color: "#EF4444", label: "60+ (16%)" },
          ])}
          <div class="synth-callout">
            <strong>Por qué cambia la edad:</strong> mientras más alta es la transmisión histórica, más temprano ocurre la primera infección y más joven es el promedio de los casos.
          </div>`;
      } else if (mode === "sev") {
        synth.innerHTML = `
          <div>
            <p class="synth-kicker">En Alarma + Grave (81k)</p>
            <div class="synth-big">43% <span>vs</span> 25%</div>
            <p class="synth-text">
              En la <strong>Selva</strong>, <strong>42.8%</strong> de los casos con alarma o graves ocurre en <strong>6–20 años</strong> (51.8% menores de 20).
              En <strong>Costa Norte-Centro</strong> y <strong>Lima Moderna</strong> baja a <strong>29.5%</strong> y <strong>25.4%</strong>.
            </p>
          </div>
          ${buildWaffle([
            { count: 43, color: "#14B8A6", label: "6–20a Selva (43%)" },
            { count: 51, color: "#60A5FA", label: "<6 y 21–59 (51%)" },
            { count: 6, color: "#EF4444", label: "60+ Selva (6%)" },
          ])}
          <div class="synth-callout">
            <strong>Conclusión operativa:</strong> la Selva hiperendémica es el escenario exacto para el cual se diseñó TAK-003. En Lima y la Costa el peso recae en adultos.
          </div>`;
      } else {
        synth.innerHTML = `
          <div>
            <p class="synth-kicker">39 distritos comparados</p>
            <div class="synth-big">25 a 40 <span>años</span></div>
            <p class="synth-text">
              Esa es la brecha en la edad promedio del dengue grave entre la <strong>Selva</strong>
              (Yurimaguas <strong>19.4a</strong>, Punchana <strong>21.1a</strong>, Iquitos <strong>24.1a</strong>) y la
              <strong>Costa y Lima</strong> (Piura <strong>49.6a</strong>, Chiclayo <strong>56.1a</strong>, Ate <strong>60.1a</strong>, Chimbote <strong>66.5a</strong>).
            </p>
          </div>
          <div class="synth-callout">
            <strong>Dentro de Lima hay 13 años de brecha:</strong> SJL / Pte. Piedra / Pachacámac tienen mediana de <strong>29–30 años</strong>; Surco / Miraflores / San Isidro llegan a <strong>39–42 años</strong>. Ningún distrito limeño se parece a Iquitos.
          </div>`;
      }
    }

    function draw() {
      updateSynth();
      if (mode === "dist") {
        leg.innerHTML = `
          <span class="chip" style="cursor:default;"><span class="chip-dot" style="background:#0F766E"></span>Selva hiperendémica</span>
          <span class="chip" style="cursor:default;"><span class="chip-dot" style="background:#D97706"></span>Costa Norte</span>
          <span class="chip" style="cursor:default;"><span class="chip-dot" style="background:#1D4ED8"></span>Lima Periferia</span>
          <span class="chip" style="cursor:default;"><span class="chip-dot" style="background:#C81E37"></span>Lima Moderna</span>`;
        const profs = (D.age_profiles || []).filter((p) => p.mean_grav && p.n_grav >= 3);
        const W = 680, H = 296, pad = { l: 50, r: 24, t: 22, b: 36 };
        const cw = W - pad.l - pad.r, ch = H - pad.t - pad.b;
        const xPos = (v) => pad.l + ((v - 12) / (46 - 12)) * cw;
        const yPos = (v) => pad.t + ch - ((v - 14) / (72 - 14)) * ch;
        const colOf = (g) => (g === "Selva" ? "#0F766E" : g === "Costa Norte" ? "#D97706" : g === "Lima Moderna" ? "#C81E37" : "#1D4ED8");

        let html = "";
        for (const yv of [20, 30, 40, 50, 60, 70]) {
          const y = yPos(yv);
          html += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="#E7E2DE" stroke-dasharray="3,3" />`;
          html += `<text x="${pad.l - 6}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="10.5" fill="#78716C">${yv}a</text>`;
        }
        for (const xv of [15, 20, 25, 30, 35, 40, 45]) {
          const x = xPos(xv);
          html += `<line x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${pad.t}" y2="${pad.t + ch}" stroke="#F1ECE9" />`;
          html += `<text x="${x.toFixed(1)}" y="${H - 12}" text-anchor="middle" font-size="10.5" fill="#78716C">${xv}a</text>`;
        }
        html += `<text x="${pad.l + cw / 2}" y="${H - 1}" text-anchor="middle" font-size="10.5" font-weight="600" fill="#57534E">Mediana de edad de todos los casos →</text>`;
        html += `<text x="12" y="${pad.t + ch / 2}" text-anchor="middle" font-size="10.5" font-weight="600" fill="#57534E" transform="rotate(-90 12 ${pad.t + ch / 2})">Edad promedio Dengue Grave →</text>`;

        const labelSet = new Set(["Yurimaguas", "Iquitos", "Punchana", "Piura", "SJL", "San Juan de Lurigancho", "Comas", "Ate", "Chiclayo", "Chimbote", "Santiago de Surco", "Miraflores"]);
        profs.forEach((p, idx) => {
          const cx = xPos(p.med_all), cy = yPos(p.mean_grav);
          const col = colOf(p.group);
          const r = Math.min(9, Math.max(4.5, Math.sqrt(p.n_grav) * 1.1));
          html += `<circle data-pi="${idx}" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(1)}" fill="${col}" opacity="0.86" stroke="#FFFFFF" stroke-width="1.2" style="cursor:pointer" />`;
          if (labelSet.has(p.name)) {
            const dx = p.name === "Chimbote" || p.name === "Miraflores" || p.name === "Comas" ? -8 : 8;
            const dy = p.name === "Piura" ? -7 : p.name === "Comas" ? 11 : 3.5;
            const anch = dx < 0 ? "end" : "start";
            html += `<text x="${(cx + dx).toFixed(1)}" y="${(cy + dy).toFixed(1)}" text-anchor="${anch}" font-size="10" font-weight="700" fill="#1C1917">${esc(p.name)}</text>`;
          }
        });
        svg.innerHTML = html;
        svg.querySelectorAll("[data-pi]").forEach((el) => {
          el.addEventListener("mousemove", (e) => {
            const p = profs[+el.dataset.pi];
            tip.innerHTML = `<div style="font-weight:700;color:#F5B349">${esc(p.name)} (${esc(p.group)})</div>
              <div>Mediana todos: <strong>${p.med_all}a</strong> · Grave prom.: <strong>${p.mean_grav}a</strong></div>
              <div style="opacity:0.85">Alarma/Grave ≤20a: <strong>${p.pct_u20_sev}%</strong> · ${p.reunis ? "En REUNIS 88" : "Fuera de REUNIS 88"}</div>`;
            tip.classList.remove("hidden");
            positionTip(tip, wrap, e);
          });
          el.addEventListener("mouseleave", () => tip.classList.add("hidden"));
        });
        foot.innerHTML = `<strong>Cada círculo es un distrito (tamaño = casos graves).</strong> Abajo a la izquierda: Selva hiperendémica (epidemia joven). Arriba a la derecha: Costa y Lima (epidemia adulta).`;
        return;
      }

      leg.innerHTML = SEGS.map((s) => `<span class="chip" style="cursor:default;"><span class="chip-dot" style="background:${s.col}"></span>${s.lbl}</span>`).join("");

      const W = 680, H = 296;
      const pad = { l: 162, r: 72, t: 22, b: 22 };
      const cw = W - pad.l - pad.r, ch = H - pad.t - pad.b;
      const rowH = ch / ROWS.length;

      let html = "";
      html += `<text x="${pad.l}" y="13" font-size="11" font-weight="700" fill="#78716C">Distribución 100% por grupo de edad</text>`;
      html += `<text x="${W - 4}" y="13" text-anchor="end" font-size="11" font-weight="700" fill="#0F766E">En 6–20a</text>`;
      for (const pct of [0, 25, 50, 75, 100]) {
        const x = pad.l + (pct / 100) * cw;
        html += `<line x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${pad.t}" y2="${pad.t + ch}" stroke="#E7E2DE" stroke-dasharray="${pct === 0 || pct === 100 ? "" : "2,3"}" />`;
        html += `<text x="${x.toFixed(1)}" y="${H - 5}" text-anchor="middle" font-size="10.5" fill="#78716C">${pct}%</text>`;
      }

      ROWS.forEach((row, idx) => {
        const d = s4[row.key][mode];
        const y = pad.t + idx * rowH + 4;
        const bh = Math.min(21, rowH - 8);
        const cy = y + bh / 2;

        if (row.bold) {
          html += `<rect x="0" y="${(pad.t + idx * rowH).toFixed(1)}" width="${W}" height="${rowH.toFixed(1)}" fill="#F5EBE8" rx="4" />`;
        }
        html += `<text x="${pad.l - 8}" y="${(cy + 4).toFixed(1)}" text-anchor="end" font-size="11.5" font-weight="${row.bold ? "800" : "600"}" fill="#1C1917">${row.label}</text>`;

        let cx = pad.l;
        const sumP = d.pcts.reduce((a, b) => a + b, 0) || 100;
        d.pcts.forEach((val, si) => {
          const bw = (val / sumP) * cw;
          if (bw > 0.3) {
            html += `<rect x="${cx.toFixed(1)}" y="${y.toFixed(1)}" width="${Math.max(0.5, bw - 0.8).toFixed(1)}" height="${bh}" rx="2" fill="${SEGS[si].col}" opacity="${si === 1 || si === 3 ? "0.94" : "0.78"}" />`;
            if (bw >= 30) {
              html += `<text x="${(cx + bw / 2).toFixed(1)}" y="${(cy + 3.5).toFixed(1)}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#FFFFFF">${val.toFixed(0)}%</text>`;
            }
          }
          cx += bw;
        });

        const inPct = d.pcts[1].toFixed(0);
        html += `<text x="${W - 4}" y="${(cy + 4).toFixed(1)}" text-anchor="end" font-size="11.5" font-weight="800" fill="${inPct >= 30 ? "#0F766E" : "#C81E37"}">${inPct}%</text>`;
        html += `<rect data-ri="${idx}" x="0" y="${(pad.t + idx * rowH).toFixed(1)}" width="${W}" height="${rowH.toFixed(1)}" fill="transparent" style="cursor:pointer" />`;
      });

      svg.innerHTML = html;
      svg.querySelectorAll("[data-ri]").forEach((el) => {
        el.addEventListener("mousemove", (e) => {
          const row = ROWS[+el.dataset.ri];
          const d = s4[row.key][mode];
          tip.innerHTML = `<div style="font-weight:700;color:#F5B349;margin-bottom:4px;">${row.label} (n = ${fmtInt(d.n)})</div>` +
            d.pcts.map((v, i) => `<div style="display:flex;justify-content:space-between;gap:12px;"><span>${SEGS[i].lbl}</span><strong>${v.toFixed(1)}%</strong></div>`).join("") +
            `<div style="margin-top:4px;padding-top:4px;border-top:1px solid rgba(255,255,255,0.18);">En 6–20 años (vacuna): <strong>${d.pcts[1].toFixed(1)}%</strong></div>`;
          tip.classList.remove("hidden");
          positionTip(tip, wrap, e);
        });
        el.addEventListener("mouseleave", () => tip.classList.add("hidden"));
      });

      foot.innerHTML = mode === "grav"
        ? `<strong>En dengue grave:</strong> los mayores de 60 (rojo) concentran <strong>33% en Piura</strong>, <strong>30% en Lima</strong>, <strong>40% en la Costa Norte</strong> y <strong>47% en Ica</strong> — frente a solo 11% en la Selva.`
        : `<strong>Tendencia clara:</strong> el peso de jóvenes de 6–20 años cae a menos de la mitad desde la Selva hacia la Costa y Lima Moderna.`;
    }

    document.getElementById("reg-tabs").querySelectorAll("[data-rm]").forEach((btn) => {
      btn.addEventListener("click", () => {
        mode = btn.dataset.rm;
        document.getElementById("reg-tabs").querySelectorAll("[data-rm]").forEach((b) => b.classList.toggle("active", b === btn));
        draw();
      });
    });

    // 4 Regional editorial cards (Selva featured in dark burgundy, like Hierro)
    const regCards = [
      {
        feat: true,
        tag: "Sí cumple criterio OMS",
        title: "Selva hiperendémica",
        med: "21 años",
        p620: 35.9,
        p60: 10.6,
        note: "Loreto, Ucayali y San Martín: adultos con inmunidad acumulada; casi la mitad del dengue grave ocurre en menores de 20 años.",
      },
      {
        feat: false,
        tag: "Epidemia mixta → adulta",
        title: "Piura",
        med: "41 años",
        p620: 18.7,
        p60: 32.6,
        note: "Aunque recibió el piloto, hoy solo 2 de cada 10 graves en Piura tienen 6–20 años, mientras 1 de cada 3 es adulto mayor (riesgo 5.1×).",
      },
      {
        feat: false,
        tag: "Alta vulnerabilidad 60+",
        title: "Lamb. · La Lib. · Áncash",
        med: "50 años",
        p620: 14.7,
        p60: 40.1,
        note: "4 de cada 10 casos graves son mayores de 60 años; en 80+ el riesgo de dengue grave sube a 4.1% (20× más que 6–20a).",
      },
      {
        feat: false,
        tag: "Dos Limas · 13a brecha",
        title: "Lima Metropolitana",
        med: "45–51 años",
        p620: 20.2,
        p60: 29.7,
        note: "SJL/Pte. Piedra (med. 29–30a) vs. Miraflores/San Isidro (39–42a). Ningún distrito limeño se parece a Iquitos.",
      },
    ];
    cardsHost.innerHTML = regCards
      .map(
        (c) => `
        <article class="reg-card ${c.feat ? "featured" : ""}">
          <span class="reg-card-tag">${c.tag}</span>
          <h3 class="reg-card-title">${c.title}</h3>
          <div class="reg-stat-row"><span>Mediana grave</span><strong>${c.med}</strong></div>
          <div class="reg-stat-row"><span>Grave en 6–20a</span><strong>${c.p620.toFixed(0)}%</strong></div>
          <div class="reg-stat-row"><span>Grave en 60+</span><strong style="color:${c.feat ? "#F5B349" : "#C81E37"}">${c.p60.toFixed(0)}%</strong></div>
          <div class="reg-mini-bar-bg" aria-hidden="true">
            <div style="width:${c.p620}%;background:#14B8A6;"></div>
            <div style="width:${Math.max(0, 100 - c.p620 - c.p60)}%;background:transparent;"></div>
            <div style="width:${c.p60}%;background:#EF4444;"></div>
          </div>
          <p class="reg-card-note">${c.note}</p>
        </article>`
      )
      .join("");

    draw();
  }

  /* =========================================================================
     3. CRITERIOS — Réplica CDC vs REUNIS 88 + Yurimaguas + 43 distritos Lima
     ========================================================================= */
  function renderCriteriosSection(D) {
    const host = document.getElementById("sec-criterios-body");
    const rep = D.criteria_replica;
    const sq = rep.summary_q1;
    const ls = rep.lima_summary;
    let tab = "match"; // match | excl | lima

    host.innerHTML = `
      <div class="chart-card">
        <div>
          <div class="chart-head">
            <div>
              <h3 class="chart-title">Regla anunciada por el MINSA vs. 88 distritos vacunados</h3>
              <p class="chart-sub">Cruce con datos oficiales 2020–2026: distritos con brotes repetidos y mayor carga.</p>
            </div>
            <div class="pill-tabs" id="crit-tabs">
              <button type="button" class="pill-tab active" data-ct="match">48 de 88 coinciden</button>
              <button type="button" class="pill-tab" data-ct="excl">26 excluidos</button>
              <button type="button" class="pill-tab" data-ct="lima">43 de Lima</button>
            </div>
          </div>
          <div id="crit-stage"></div>
        </div>
        <div class="chart-foot" id="crit-foot"></div>
      </div>

      <aside class="synth-card">
        <div>
          <p class="synth-kicker">La ironía de la lista</p>
          <div class="synth-big">Yurimaguas <span>fuera</span></div>
          <p class="synth-text">
            Tuvo brotes <strong>6 años seguidos</strong> y tiene los casos graves <strong>más jóvenes del país (19 años en promedio)</strong>.
            Es el lugar de libro donde sí funciona vacunar escolares — pero quedó fuera de los 88 elegidos, mientras se abren puntos en Miraflores y San Isidro.
          </p>
        </div>
        ${buildWaffle([
          { count: 55, color: "#14B8A6", label: "48 coinciden (55%)" },
          { count: 45, color: "#F5B349", label: "40 entraron sin cumplir regla (45%)" },
        ])}
        <div class="synth-callout">
          <strong>Actualización 22–23 dic.:</strong> REUNIS ya subió de 88 a <strong>134 distritos</strong> incorporando los <strong>43 distritos de Lima/Callao</strong> (sin norma modificatoria publicada), mientras <strong>Yurimaguas sigue fuera</strong>.
        </div>
      </aside>
    `;

    const stage = document.getElementById("crit-stage");
    const foot = document.getElementById("crit-foot");

    function draw() {
      if (tab === "match") {
        stage.innerHTML = `
          <svg viewBox="0 0 640 250" class="chart-svg" role="img" aria-label="Comparación entre 74 distritos que cumplen la regla CDC y 88 en REUNIS">
            <text x="0" y="18" font-size="12" font-weight="700" fill="#1C1917">1. Distritos que cumplen la regla anunciada (brotes repetidos + alta carga): 74</text>
            <rect x="0" y="28" width="400" height="34" rx="6" fill="#0F766E" />
            <rect x="404" y="28" width="236" height="34" rx="6" fill="#C81E37" />
            <text x="200" y="49" text-anchor="middle" font-size="12.5" font-weight="700" fill="#FFFFFF">48 sí entraron a vacunarse</text>
            <text x="522" y="49" text-anchor="middle" font-size="12" font-weight="700" fill="#FFFFFF">26 quedaron fuera (Yurimaguas, 8 Lima)</text>

            <text x="0" y="96" font-size="12" font-weight="700" fill="#1C1917">2. Distritos realmente vacunados en 2026: 88</text>
            <rect x="0" y="106" width="348" height="34" rx="6" fill="#0F766E" />
            <rect x="352" y="106" width="288" height="34" rx="6" fill="#D97706" />
            <text x="174" y="127" text-anchor="middle" font-size="12.5" font-weight="700" fill="#FFFFFF">48 cumplen la regla (55%)</text>
            <text x="496" y="127" text-anchor="middle" font-size="12.5" font-weight="700" fill="#FFFFFF">40 no pasan la regla (ej. SJM, Trujillo)</text>

            <text x="0" y="174" font-size="12" font-weight="700" fill="#1C1917">3. Lima (43 distritos): de 4 priorizados a abrir todos desde el 24 de diciembre</text>
            <rect x="0" y="184" width="46" height="30" rx="5" fill="#0F766E" />
            <rect x="50" y="184" width="118" height="30" rx="5" fill="#C81E37" />
            <rect x="172" y="184" width="22" height="30" rx="5" fill="#D97706" />
            <rect x="198" y="184" width="442" height="30" rx="5" fill="#E7E2DE" />
            <text x="23" y="203" text-anchor="middle" font-size="11" font-weight="700" fill="#FFFFFF">3</text>
            <text x="109" y="203" text-anchor="middle" font-size="11" font-weight="700" fill="#FFFFFF">8 excluidos</text>
            <text x="183" y="203" text-anchor="middle" font-size="11" font-weight="700" fill="#FFFFFF">1</text>
            <text x="419" y="203" text-anchor="middle" font-size="11" font-weight="700" fill="#57534E">31 con pocos brotes previos (abiertos desde el 24/12)</text>
            <text x="0" y="234" font-size="11" fill="#57534E">■ 3 cumplieron y entraron · ■ 8 cumplieron pero quedaron fuera · ■ 1 entró sin cumplir (SJM)</text>
          </svg>`;
        foot.innerHTML = `<strong>Falta el informe original:</strong> sin publicar la hoja de cálculo del Ministerio, no es posible saber por qué entraron 40 distritos fuera de regla y salieron 26 que sí calificaban.`;
      } else if (tab === "excl") {
        const rows = (rep.excluded_top || []).slice(0, 14);
        stage.innerHTML = `
          <div class="ed-table-wrap">
            <table class="ed-table">
              <thead><tr><th>Distrito</th><th>Depto.</th><th class="num">Años con brote</th><th class="num">Casos 24–26</th><th class="num">2026</th></tr></thead>
              <tbody>
                ${rows
                  .map(
                    (r) => `<tr class="${r.dist === "YURIMAGUAS" ? "hl-row" : ""}">
                      <td>${esc(r.dist)} ${r.dist === "YURIMAGUAS" ? '<span class="badge badge-red">19.4a grave</span>' : r.lima ? '<span class="badge badge-blue">Lima</span>' : ""}</td>
                      <td>${esc(r.dep)}</td>
                      <td class="num">${r.yrs}/6</td>
                      <td class="num">${fmtInt(r.c24_26)}</td>
                      <td class="num">${fmtInt(r.c26)}</td>
                    </tr>`
                  )
                  .join("")}
              </tbody>
            </table>
          </div>`;
        foot.innerHTML = `<strong>26 distritos calificaron y quedaron fuera de REUNIS 88:</strong> incluye <strong>Yurimaguas</strong> (Loreto) y <strong>8 de los 11 distritos de Lima</strong> que sí pasaban la regla (Comas, Puente Piedra, VMT, Independencia, Lurigancho, Lima, Pachacámac, Chaclacayo).`;
      } else {
        const rows = (ls.rows || []).slice(0, 16);
        stage.innerHTML = `
          <div class="ed-table-wrap">
            <table class="ed-table">
              <thead><tr><th>Distrito (Lima)</th><th class="num">Años con brote</th><th class="num">Casos 24–26</th><th class="num">2026</th><th>Estado previo al 24/12</th></tr></thead>
              <tbody>
                ${rows
                  .map((r) => {
                    const st = r.r88 && r.p80
                      ? '<span class="badge badge-teal">Cumplió y entró</span>'
                      : r.r88
                      ? '<span class="badge badge-gold">Entró sin regla</span>'
                      : r.p80
                      ? '<span class="badge badge-red">Cumplió · Excluido</span>'
                      : '<span class="badge badge-gray">Sin persistencia</span>';
                    return `<tr><td>${esc(r.dist)}</td><td class="num">${r.yrs}/6</td><td class="num">${fmtInt(r.c24_26)}</td><td class="num">${fmtInt(r.c26)}</td><td>${st}</td></tr>`;
                  })
                  .join("")}
              </tbody>
            </table>
          </div>`;
        foot.innerHTML = `<strong>De un extremo al otro:</strong> primero quedaron fuera 8 distritos limeños con alta carga histórica; luego se anunció abrir los 43 distritos sin restricción de DNI — arriesgando diluir el lote de 350,000 dosis.`;
      }
    }

    document.getElementById("crit-tabs").querySelectorAll("[data-ct]").forEach((btn) => {
      btn.addEventListener("click", () => {
        tab = btn.dataset.ct;
        document.getElementById("crit-tabs").querySelectorAll("[data-ct]").forEach((b) => b.classList.toggle("active", b === btn));
        draw();
      });
    });
    draw();
  }

  /* =========================================================================
     4. HISTORIA — Línea de tiempo en 4 líneas paralelas + Balance de dosis
     ========================================================================= */
  function renderHistoriaSection(D) {
    const host = document.getElementById("sec-historia-body");
    if (!host) return;
    const ledger = D.dose_ledger || [];
    const toneColor = {
      teal: "#0F766E",
      blue: "#1D4ED8",
      gold: "#B97510",
      crimson: "#C81E37",
      gray: "#78716C",
    };

    /* 4 parallel tracks aligned on 4 time columns: 0=2024, 1=2025-Oct26, 2=Nov-Dic26, 3=2027 */
    const TRACKS = [
      {
        id: "terr",
        name: "Territorio",
        sub: "Dónde se vacuna",
        col: "#B91C1C",
        nodes: [
          { colIdx: 0, icon: "pin", l1: "16 distritos", l2: "Piloto 4 regiones", date: "Nov 2024 · RM 764", detail: "Arranca el piloto focalizado en 16 distritos de Tumbes, Piura, Loreto y Ucayali." },
          { colIdx: 1, icon: "map", l1: "88 distritos", l2: "Incl. 4 de Lima", date: "Ago–Oct 2026 · NTS 243", detail: "Escala a 88 distritos priorizados (en Lima solo SJL, Ate, Carabayllo y SJM; Yurimaguas quedó fuera)." },
          { colIdx: 2, icon: "city", l1: "43 de Lima", l2: "Sin nueva norma", date: "22–24 Dic 2026 · Anuncio", detail: "MINSA anuncia abrir los 43 distritos de Lima y Callao desde el 24/12 sin nueva Resolución Ministerial." },
          { colIdx: 3, icon: "flag", l1: "497 distritos*", l2: "Anunciado ene. 27", date: "21 Dic 2026 · COEN", detail: "Anuncio presidencial de escalar a 497 distritos desde enero 2027 (>2.1 M personas), aún sin listado ni decreto." },
        ],
      },
      {
        id: "edad",
        name: "Edad",
        sub: "A quién se vacuna",
        col: "#0F766E",
        nodes: [
          { colIdx: 0, icon: "kid", l1: "10–16 años", l2: "Piloto inicial", date: "Nov 2024 · RM 764", detail: "Población objetivo inicial alineada con el rango probado en el ensayo clínico (4–16 años)." },
          { colIdx: 1, icon: "grad", l1: "10–20 años", l2: "Ampliación 2026", date: "Oct 2026 · RM 946", detail: "Se amplía hasta los 20 años e ingresan EsSalud y sanidades como puntos de vacunación." },
          { colIdx: 2, icon: "kids", l1: "6–20 años", l2: "Norma vigente", date: "03 Dic 2026 · RM 1059", detail: "RM 1059 baja la edad mínima a 6 años en distritos priorizados (mantiene 2 dosis separadas por 3 meses)." },
          { colIdx: 3, icon: "lock", l1: "60+ sigue fuera", l2: "Sin vacuna", dashed: true, date: "Sin cambio", detail: "Los mayores de 60 concentran 30–47% del dengue grave en Costa y Lima, pero no tienen vacuna aprobada." },
        ],
      },
      {
        id: "dosis",
        name: "Dosis",
        sub: "Compras y entregas",
        col: "#9A5B13",
        nodes: [
          { colIdx: 0, icon: "box", l1: "445 mil dosis", l2: ">S/ 34 M (OPS)", date: "2024–2025 · Piloto", detail: "445,500 dosis aprobadas vía OPS (~444,780 recibidas en dos envíos) para 222,750 menores." },
          { colIdx: 1.72, icon: "card", l1: "1.16 M aprob.", l2: "S/ 69.5 M", date: "20 Nov 2026 · RM 1034", detail: "Transferencia autorizada a la OPS por 1,157,760 dosis (S/ 60 por dosis; S/ 120 el esquema completo)." },
          { colIdx: 2.32, icon: "truck", l1: "+350 mil", l2: "Entrega parcial", date: "22 Dic 2026 · CENARES", detail: "MINSA reporta ingreso de 350,000 dosis a almacén central (parte del lote de 1.16 M; ~808k aún pendientes)." },
          { colIdx: 3, icon: "clock", l1: "2.5 M trámite", l2: "May–jul 2027", dashed: true, date: "21 Dic 2026 · En compra", detail: "4.to lote anunciado por S/ 162 M sin contrato abierto: llegaría después del pico de verano 2027." },
        ],
      },
      {
        id: "evid",
        name: "Evidencia",
        sub: "Qué se evaluó",
        col: "#334155",
        nodes: [
          { colIdx: 0, icon: "lab", l1: "Guía OMS", l2: "Alta transmisión", date: "May 2024 · OMS", detail: "La OMS recomienda vacunar solo en zonas de alta transmisión histórica y advierte que no frena brotes activos." },
          { colIdx: 1, icon: "warn", l1: "27% sin 2.ª dosis", l2: "32% Loreto (≥90d)", date: "Corte 22 Dic 2026 · REUNIS", detail: "Brecha agregada de quienes ya cumplieron 90 días: 27.0% nacional (79,846/295,790) y 31.7% en Loreto (40.3% Iquitos) sin 2.ª dosis registrada. Sin cruce nominal por DNI." },
          { colIdx: 2, icon: "lock", l1: "0 informes", l2: "Criterios cerrados", date: "Dic 2026 · Transparencia", detail: "Siguen sin publicarse los 4 expedientes técnicos del MINSA ni el informe del CDC que eligió los distritos." },
        ],
      },
    ];

    /* Minimalist monochrome icons above nodes (18x18 centered at x,y) */
    function iconSvg(kind, x, y, col) {
      const g = (inner) => `<g transform="translate(${(x - 9).toFixed(1)},${(y - 9).toFixed(1)})" fill="none" stroke="${col}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${inner}</g>`;
      switch (kind) {
        case "pin":   return g(`<path d="M9 16s5-4.7 5-8.5a5 5 0 0 0-10 0C4 11.3 9 16 9 16z" fill="${col}" fill-opacity="0.14"/><circle cx="9" cy="7.5" r="1.8" fill="${col}"/>`);
        case "map":   return g(`<path d="M2 5l4.5-2 5 2 4.5-2v10l-4.5 2-5-2L2 15V5z"/><path d="M6.5 3v10M11.5 5v10"/>`);
        case "city":  return g(`<rect x="2.5" y="7" width="5" height="9"/><rect x="7.5" y="3" width="8" height="13"/><path d="M10 6h1.5M10 9h1.5M10 12h1.5M13 6h1M13 9h1"/>`);
        case "flag":  return g(`<path d="M4 16V3h10l-2 3.5L14 10H4"/>`);
        case "kid":   return g(`<circle cx="9" cy="5.5" r="2.6"/><path d="M4.5 15.5c.4-3 2-4.5 4.5-4.5s4.1 1.5 4.5 4.5"/>`);
        case "grad":  return g(`<path d="M2 7l7-3.5L16 7 9 10.5 2 7z"/><path d="M5 8.8v3.7c0 1.2 1.8 2.2 4 2.2s4-1 4-2.2V8.8"/>`);
        case "kids":  return g(`<circle cx="6.2" cy="6" r="2.1"/><path d="M2.5 15c.3-2.4 1.6-3.6 3.7-3.6"/><circle cx="12" cy="5.5" r="2.4"/><path d="M7.5 15.5c.4-2.8 2-4.2 4.5-4.2s4 1.4 4.4 4.2"/>`);
        case "box":   return g(`<path d="M3 6.5L9 3l6 3.5v7L9 17l-6-3.5v-7z"/><path d="M3 6.5L9 10l6-3.5M9 10v7"/>`);
        case "card":  return g(`<rect x="2" y="4.5" width="14" height="9.5" rx="2"/><path d="M2 8h14M5 11.5h3"/>`);
        case "truck": return g(`<rect x="2" y="5" width="9" height="7"/><path d="M11 7.5h3.2L16 10v2h-5"/><circle cx="5.2" cy="13.5" r="1.5"/><circle cx="13.2" cy="13.5" r="1.5"/>`);
        case "clock": return g(`<circle cx="9" cy="9" r="6.5"/><path d="M9 5.5V9l2.5 1.5"/>`);
        case "lab":   return g(`<path d="M7 3h4M8 3v4.5L3.8 14a1.3 1.3 0 0 0 1.1 2h8.2a1.3 1.3 0 0 0 1.1-2L10 7.5V3"/>`);
        case "warn":  return g(`<path d="M9 3L2.2 15h13.6L9 3z"/><path d="M9 7.8v3.2M9 13.2h.01"/>`);
        case "lock":  return g(`<rect x="4" y="8.5" width="10" height="7" rx="1.5" fill="${col}" fill-opacity="0.16"/><path d="M6.2 8.5V6a2.8 2.8 0 0 1 5.6 0v2.5"/>`);
        default:      return g(`<circle cx="9" cy="9" r="4"/>`);
      }
    }

    let tab = "tl"; // tl | doses
    let selKey = "evid:2"; // default highlight: 0 informes abiertos

    host.innerHTML = `
      <div class="chart-card">
        <div>
          <div class="chart-head">
            <div>
              <h3 class="chart-title">Cuatro líneas en paralelo (2024–2027)</h3>
              <p class="chart-sub">Territorio y edad aceleran; las entregas llegan después del verano y la evaluación sigue cerrada. Toca cualquier círculo.</p>
            </div>
            <div class="pill-tabs" id="hist-tabs">
              <button type="button" class="pill-tab active" data-hst="tl">Líneas paralelas</button>
              <button type="button" class="pill-tab" data-hst="doses">Dosis y compras</button>
            </div>
          </div>

          <div id="hist-stage"></div>
        </div>
        <div class="chart-foot" id="hist-foot"></div>
      </div>

      <aside class="synth-card">
        <div>
          <p class="synth-kicker">Verano 2026–2027 vs. llegadas</p>
          <div class="synth-big">350 mil <span>hoy</span><br />2.5&nbsp;M <span>en mayo</span></div>
          <p class="synth-text">
            El verano se enfrentará con las dosis en almacén (<strong>~170–200 mil</strong>) más el envío de
            <strong>350 mil dosis</strong> recibido el 22 de diciembre. El gran lote anunciado
            (<strong>2.5 millones · S/ 162 M</strong>) llegaría recién entre <strong>mayo y julio de 2027</strong>.
          </p>
        </div>

        <div class="waffle-wrap">
          <div style="font-size:11.5px;font-weight:700;color:#F5B349;margin-bottom:8px;">Cómo escaló la campaña sin evaluación previa</div>
          <div style="display:flex;flex-direction:column;gap:6px;font-size:12px;">
            <div style="display:flex;justify-content:space-between;"><span>Piloto nov. 2024</span><strong>16 distritos · 445 mil dosis</strong></div>
            <div style="display:flex;justify-content:space-between;"><span>Campaña 2026</span><strong>88 distritos · 1.16 M aprobadas</strong></div>
            <div style="display:flex;justify-content:space-between;"><span>Anuncio dic. 2026</span><strong style="color:#F5B349">43 Lima + 497 distritos*</strong></div>
            <div style="display:flex;justify-content:space-between;padding-top:5px;border-top:1px solid rgba(255,255,255,0.14);"><span>Evaluación pública del piloto</span><strong style="color:#FCA5A5">Ninguna publicada</strong></div>
          </div>
        </div>

        <div class="synth-callout">
          <strong>Para no contar doble:</strong> anunciar una compra no es lo mismo que tener las vacunas en los centros de salud. Hay que distinguir siempre <em>anunciado</em>, <em>aprobado</em>, <em>recibido</em> y <em>aplicado</em>.
        </div>
      </aside>
    `;

    const stage = document.getElementById("hist-stage");
    const foot = document.getElementById("hist-foot");

    function draw() {
      if (tab === "tl") {
        const W = 670, H = 352;
        const leftLbl = 104, rightPad = 56, topPad = 24;
        const xCols = [leftLbl + 44, leftLbl + 196, leftLbl + 356, W - rightPad];
        const xAt = (ci) => {
          const i0 = Math.floor(ci);
          const f = ci - i0;
          if (i0 >= xCols.length - 1) return xCols[xCols.length - 1];
          return xCols[i0] + f * (xCols[i0 + 1] - xCols[i0]);
        };
        const colHdrs = ["2024", "2025 – Oct 26", "Nov – Dic 2026", "2027*"];
        const rowH = 80;

        let svg = `<div class="chart-svg-wrap"><svg viewBox="0 0 ${W} ${H}" class="chart-svg" style="min-width:560px" role="img" aria-label="Línea de tiempo en cuatro líneas paralelas: territorio, edad, dosis y evidencia">`;

        // Vertical time columns + headers
        xCols.forEach((x, idx) => {
          svg += `<line x1="${x}" x2="${x}" y1="${topPad}" y2="${H - 8}" stroke="#EDE7E4" stroke-dasharray="3,3" />`;
          svg += `<text x="${x}" y="14" text-anchor="middle" font-size="10.5" font-weight="800" fill="${idx === 2 ? "#9E142D" : "#78716C"}">${colHdrs[idx]}</text>`;
        });

        let activeNode = null;

        TRACKS.forEach((tr, ti) => {
          const y = topPad + 36 + ti * rowH;

          // Left track label
          svg += `<text x="6" y="${y - 2}" font-size="12" font-weight="800" fill="${tr.col}">${tr.name}</text>`;
          svg += `<text x="6" y="${y + 12}" font-size="9.8" fill="#78716C">${tr.sub}</text>`;

          // Track horizontal segments between nodes
          const nodes = tr.nodes;
          if (nodes.length) {
            // Lead-in stub from left
            svg += `<line x1="${leftLbl}" x2="${xAt(nodes[0].colIdx).toFixed(1)}" y1="${y}" y2="${y}" stroke="${tr.col}" stroke-width="4" stroke-linecap="round" />`;
            for (let j = 0; j < nodes.length - 1; j++) {
              const x1 = xAt(nodes[j].colIdx), x2 = xAt(nodes[j + 1].colIdx);
              const isDash = !!nodes[j + 1].dashed;
              svg += `<line x1="${x1.toFixed(1)}" x2="${x2.toFixed(1)}" y1="${y}" y2="${y}" stroke="${tr.col}" stroke-width="4" ${isDash ? 'stroke-dasharray="6,5" opacity="0.55"' : ""} />`;
            }
          }

          // Nodes + icons above + 2-line caption below
          nodes.forEach((n, ni) => {
            const key = `${tr.id}:${ni}`;
            const isSel = key === selKey;
            if (isSel) activeNode = { tr, n };
            const cx = xAt(n.colIdx);
            const r = isSel ? 9.5 : 7.5;
            svg += `<g data-nk="${key}" style="cursor:pointer">`;
            svg += iconSvg(n.icon, cx, y - 22, n.dashed ? "#78716C" : tr.col);
            if (isSel) {
              svg += `<circle cx="${cx.toFixed(1)}" cy="${y}" r="13.5" fill="${tr.col}" opacity="0.16" />`;
            }
            svg += `<circle cx="${cx.toFixed(1)}" cy="${y}" r="${r}" fill="#FFFFFF" stroke="${tr.col}" stroke-width="${isSel ? 4.2 : 3.4}" ${n.dashed ? 'stroke-dasharray="3,2"' : ""} />`;
            svg += `<text x="${cx.toFixed(1)}" y="${y + 21}" text-anchor="middle" font-size="10.5" font-weight="800" fill="${n.dashed ? "#57534E" : "#1C1917"}">${esc(n.l1)}</text>`;
            svg += `<text x="${cx.toFixed(1)}" y="${y + 33}" text-anchor="middle" font-size="9.4" fill="#78716C">${esc(n.l2)}</text>`;
            svg += `<rect x="${(cx - 44).toFixed(1)}" y="${y - 34}" width="88" height="72" fill="transparent" />`;
            svg += `</g>`;
          });
        });

        svg += `</svg></div>`;
        if (!activeNode) activeNode = { tr: TRACKS[3], n: TRACKS[3].nodes[2] };
        const detHtml = `<div class="ptl-detail">
          <strong style="color:${activeNode.tr.col}">${esc(activeNode.tr.name)} · ${esc(activeNode.n.date)}:</strong>
          ${esc(activeNode.n.detail)}
        </div>`;

        stage.innerHTML = svg + detHtml;
        stage.querySelectorAll("[data-nk]").forEach((g) => {
          g.addEventListener("click", () => {
            selKey = g.dataset.nk;
            draw();
          });
        });
        foot.innerHTML = `<strong>*Al 23 dic. 2026:</strong> la apertura a los 43 distritos de Lima (24/12) y 497 distritos (ene. 2027) fue anunciada en prensa oficial, aún sin nueva Resolución Ministerial.`;
      } else {
        const maxV = 2500000;
        let html = `<div class="tl-scroll">`;
        ledger.forEach((grp) => {
          html += `<div class="dose-grp-title">${esc(grp.group)}</div>`;
          (grp.items || []).forEach((it) => {
            const w = Math.max(2.5, (it.value / maxV) * 100);
            const col = toneColor[it.tone] || "#1D4ED8";
            html += `<div class="dose-row">
              <div class="dose-row-top">
                <strong>${esc(it.label)}</strong>
                <div style="display:flex;align-items:center;gap:8px;">
                  <span class="badge badge-gray">${esc(it.badge)}</span>
                  <span class="dose-row-val" style="color:${col}">${fmtInt(it.value)}</span>
                </div>
              </div>
              <div class="dose-bar-bg"><div class="dose-bar-fill" style="width:${w.toFixed(1)}%;background:${col}"></div></div>
              <div class="dose-row-sub">${esc(it.sub)}</div>
            </div>`;
          });
        });
        html += `<div class="dose-warn"><strong>Para no contar doble:</strong> el «3.er lote de 1.4 M» citado el 21/12 y las 400 mil dosis del Plan de Emergencia deben conciliarse con las <strong>1.16 M dosis</strong> ya aprobadas por RM 1034 antes de sumarse aparte.</div></div>`;
        stage.innerHTML = html;
        foot.innerHTML = `<strong>Separación clara:</strong> distingue dosis ya aplicadas en personas, compras con presupuesto aprobado y lotes anunciados sin contrato ni entrega física.`;
      }
    }

    document.getElementById("hist-tabs").querySelectorAll("[data-hst]").forEach((btn) => {
      btn.addEventListener("click", () => {
        tab = btn.dataset.hst;
        document.getElementById("hist-tabs").querySelectorAll("[data-hst]").forEach((b) => b.classList.toggle("active", b === btn));
        draw();
      });
    });
    draw();
  }

  /* =========================================================================
     4. DOS DOSIS — Avance diario + Regiones/stock + Eficacia TIDES serotipos
     ========================================================================= */
  function renderDosisSection(D) {
    const host = document.getElementById("sec-dosis-body");
    const nat = D.reunis_live.national;
    const b90 = D.reunis_live.brecha_90d || { loreto_pct: 31.7, iquitos_pct: 40.3, nacional_pct: 27.0, nacional_esperadas: 295790, nacional_brecha: nat.brecha_d2_neta };
    const daily = D.reunis_live.daily_total || [];
    const regs = D.reunis_live.regions_top || [];
    const quiebreSet = new Set((nat.stock_quiebre_regiones || []).map((x) => x.region_minsa));
    const tides = D.tak003_matrix.tides_54m;
    const pctD1 = Math.round(nat.cob_meta_d1_pct);
    const pctD2 = Math.round(nat.cob_meta_d2_pct);
    let tab = "daily"; // daily | reg | sero

    host.innerHTML = `
      <div class="chart-card">
        <div>
          <div class="chart-head">
            <div>
              <h3 class="chart-title">Avance real de vacunación y cuello de botella de la 2.ª dosis</h3>
              <p class="chart-sub">Tablero REUNIS (corte ${esc(D.reunis_live.meta?.corte_reunis || "22 dic. 2026")}, ${D.reunis_live.meta?.distritos_priorizados || 134} distritos) y eficacia por variante.</p>
            </div>
            <div class="pill-tabs" id="dos-tabs">
              <button type="button" class="pill-tab active" data-dt="daily">Avance diario</button>
              <button type="button" class="pill-tab" data-dt="reg">Regiones y stock</button>
              <button type="button" class="pill-tab" data-dt="sero">Por variante</button>
            </div>
          </div>
          <div id="dos-stage"></div>
        </div>
        <div class="chart-foot" id="dos-foot"></div>
      </div>

      <aside class="synth-card">
        <div>
          <p class="synth-kicker">Campaña vigente · De cada 100 de la meta (${fmtInt(nat.meta_d1)})</p>
          <div class="synth-big">${pctD1} con 1.ª <span>·</span> ${pctD2} con 2.ª</div>
          <p class="synth-text">
            Hoy se ponen <strong>${fmtInt(nat.d1_ritmo_14d)} primeras dosis al día</strong> frente a solo
            <strong>${fmtInt(nat.d2_ritmo_14d)} segundas dosis</strong>. Entre quienes ya cumplieron el plazo de 90 días,
            <strong>${Math.round(b90.nacional_pct)} de cada 100</strong> en el país (y <strong>${Math.round(b90.loreto_pct)} de cada 100</strong> en Loreto; <strong>${Math.round(b90.iquitos_pct)}%</strong> en Iquitos) aún no registran 2.ª dosis.
          </p>
        </div>
        ${buildWaffle([
          { count: Math.max(1, pctD2), color: "#F5B349", label: `Esquema completo (${nat.cob_meta_d2_pct.toFixed(1)}%)` },
          { count: Math.max(1, pctD1 - pctD2), color: "#60A5FA", label: `Solo 1.ª dosis (${(nat.cob_meta_d1_pct - nat.cob_meta_d2_pct).toFixed(1)}%)` },
          { count: Math.max(0, 100 - pctD1), color: "rgba(255,255,255,0.18)", label: `Aún sin vacunar (${(100 - nat.cob_meta_d1_pct).toFixed(1)}%)` },
        ])}
        <div class="synth-callout">
          <strong>Dato agregado REUNIS (sin cruce por DNI):</strong> <strong>${fmtInt(b90.nacional_brecha)}</strong> de ${fmtInt(b90.nacional_esperadas)} personas con plazo ≥90d vencido figuran sin 2.ª dosis. Se aprobaron <strong>S/ 69.5 millones</strong> por 1.16 M dosis y 5 regiones proyectan quiebre de stock antes del 15/01/2027.
        </div>
      </aside>
    `;

    const stage = document.getElementById("dos-stage");
    const foot = document.getElementById("dos-foot");

    function draw() {
      if (tab === "daily") {
        const baseD1 = daily.length ? daily[0][3] : 256988;
        const baseD2 = daily.length ? daily[0][4] : 186687;
        const W = 640, H = 250, pl = 52, pr = 22, pt = 20, pb = 28;
        const cw = W - pl - pr, ch = H - pt - pb;
        const maxV = 260000;
        const pts1 = [], pts2 = [];
        daily.forEach((row, idx) => {
          const x = pl + (idx / Math.max(1, daily.length - 1)) * cw;
          const v1 = Math.max(0, row[3] - baseD1);
          const v2 = Math.max(0, row[4] - baseD2);
          pts1.push(`${x.toFixed(1)},${(pt + ch - (v1 / maxV) * ch).toFixed(1)}`);
          pts2.push(`${x.toFixed(1)},${(pt + ch - (v2 / maxV) * ch).toFixed(1)}`);
        });

        let grid = "";
        for (const tv of [0, 65000, 130000, 195000, 260000]) {
          const y = pt + ch - (tv / maxV) * ch;
          grid += `<line x1="${pl}" x2="${W - pr}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="#E7E2DE" stroke-dasharray="${tv === 0 ? "" : "3,3"}" />`;
          grid += `<text x="${pl - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="#78716C">${Math.round(tv / 1000)}k</text>`;
        }
        stage.innerHTML = `
          <svg viewBox="0 0 ${W} ${H}" class="chart-svg" role="img" aria-label="Evolución diaria de 1ra y 2da dosis campaña 2026">
            ${grid}
            <polyline fill="none" stroke="#1D4ED8" stroke-width="3" stroke-linejoin="round" points="${pts1.join(" ")}" />
            <polyline fill="none" stroke="#B97510" stroke-width="3" stroke-linejoin="round" points="${pts2.join(" ")}" />
            <text x="${W - pr - 4}" y="${pt + 22}" text-anchor="end" font-size="12" font-weight="800" fill="#1D4ED8">1.ª dosis vigente: ${fmtInt(nat.vigente_d1)} (${nat.cob_meta_d1_pct.toFixed(1)}%)</text>
            <text x="${W - pr - 4}" y="${pt + ch - 26}" text-anchor="end" font-size="12" font-weight="800" fill="#B97510">2.ª dosis vigente: ${fmtInt(nat.vigente_d2)} (${nat.cob_meta_d2_pct.toFixed(1)}%)</text>
            <text x="${pl}" y="${H - 6}" font-size="11" fill="#78716C">05 ago. 2026</text>
            <text x="${pl + cw * 0.5}" y="${H - 6}" text-anchor="middle" font-size="11" fill="#78716C">15 oct. 2026</text>
            <text x="${W - pr}" y="${H - 6}" text-anchor="end" font-size="11" fill="#78716C">22 dic. 2026</text>
          </svg>`;
        foot.innerHTML = `<strong>Riesgo de dilución:</strong> cada primera dosis aplicada hoy genera una obligación de segunda dosis a los 90 días. Sin reserva bloqueada, ampliar a 407–497 distritos multiplica esquemas incompletos.`;
      } else if (tab === "reg") {
        const rows = regs.slice(0, 8);
        stage.innerHTML = `
          <div class="ed-table-wrap">
            <table class="ed-table">
              <thead><tr><th>Región</th><th class="num">Meta</th><th class="num">1.ª dosis</th><th class="num">2.ª dosis</th><th>Alerta stock</th></tr></thead>
              <tbody>
                ${rows
                  .map((r) => {
                    const risk = quiebreSet.has(r.reg)
                      ? '<span class="badge badge-red">Quiebre &lt;15/01</span>'
                      : '<span class="badge badge-gray">En seguimiento</span>';
                    return `<tr class="${quiebreSet.has(r.reg) ? "hl-row" : ""}">
                      <td>${esc(r.reg)}</td>
                      <td class="num">${fmtInt(r.meta)}</td>
                      <td class="num"><strong>${r.pct_d1.toFixed(1)}%</strong></td>
                      <td class="num">${r.pct_d2.toFixed(1)}%</td>
                      <td>${risk}</td>
                    </tr>`;
                  })
                  .join("")}
              </tbody>
            </table>
          </div>`;
        foot.innerHTML = `<strong>5 regiones con alerta de stock antes del 15/01/2027:</strong> Cusco, Ica, La Libertad, Lima Metropolitana y Huánuco. Lima Metro acumula solo 18.2% D1 y 0.2% D2 en sus 4 distritos previos.`;
      } else {
        const seros = ["DENV-1", "DENV-2", "DENV-3", "DENV-4"];
        stage.innerHTML = `
          <div class="ed-table-wrap">
            <table class="ed-table">
              <thead><tr><th>Variante</th><th class="num">Ya tuvo dengue (caso)</th><th class="num">Ya tuvo dengue (hosp.)</th><th class="num">Nunca tuvo (caso)</th><th class="num">Nunca tuvo (hosp.)</th></tr></thead>
              <tbody>
                ${seros
                  .map((s) => {
                    const v = tides[s];
                    const negV = v.neg_ns ? `<span class="badge badge-red">Sin eficacia (${v.neg_vcd}%)</span>` : `${v.neg_vcd}%`;
                    const negH = v.neg_hosp == null ? "—" : v.neg_ns ? `<span class="badge badge-red">Sin eficacia</span>` : `${v.neg_hosp}%`;
                    return `<tr class="${s === "DENV-3" ? "hl-row" : ""}">
                      <td><strong>${s}</strong> ${s === "DENV-3" ? '<span class="badge badge-gold">Predomina SJL</span>' : ""}</td>
                      <td class="num">${v.pos_vcd}%</td>
                      <td class="num"><strong>${v.pos_hosp != null ? v.pos_hosp + "%" : "—"}</strong></td>
                      <td class="num">${negV}</td>
                      <td class="num">${negH}</td>
                    </tr>`;
                  })
                  .join("")}
              </tbody>
            </table>
          </div>`;
        foot.innerHTML = `<strong>Por qué importa la variante:</strong> la vacuna protege muy bien frente a DENV-2 y en quienes ya tuvieron dengue antes, pero <strong>no demostró eficacia frente a DENV-3 en quienes nunca se infectaron</strong> ni con una sola dosis.`;
      }
    }

    document.getElementById("dos-tabs").querySelectorAll("[data-dt]").forEach((btn) => {
      btn.addEventListener("click", () => {
        tab = btn.dataset.dt;
        document.getElementById("dos-tabs").querySelectorAll("[data-dt]").forEach((b) => b.classList.toggle("active", b === btn));
        draw();
      });
    });
    draw();
  }

  /* =========================================================================
     6. EL ESTADO — De la foto al video (Cadena 5 cajas + Malla + ROF) + 4 pilares
     ========================================================================= */
  function renderEstadoSection() {
    const radarHost = document.getElementById("sec-estado-radar");
    const cardsHost = document.getElementById("sec-estado-cards");

    if (radarHost) {
      const BOXES = [
        {
          wk: "Sem -5/-4", t: "Huevos y clima", s: "Ovitrampas", hb: "FALTA RED", hs: "Solo puntuales", sb: "MALLA FIJA", ss: "Semanal municipal",
          what: "Mide si el zancudo ya está poniendo huevos en el barrio y si el calor acelera su ciclo.",
          hoy: "No hay una red fija semanal. Poner trampas solo donde ya hubo brote llega tarde y deja ciegos a los barrios vecinos.",
          sat: "Personal municipal y de salud revisan cada semana una malla fija de ovitrampas en toda la ciudad.",
        },
        {
          wk: "Sem -3/-2", t: "Zancudo adulto", s: "Trampa tipo Singapur", hb: "CAJA VACÍA", hs: "No los medimos", sb: "RADAR ADULTO", ss: "Mide los que pican",
          what: "Captura hembras adultas (las que realmente pican y contagian) y permite detectar qué variante del virus circula.",
          hoy: "Solo contamos larvas cada dos meses, un dato que no predice bien dónde ni cuándo va a estallar el brote.",
          sat: "En Singapur usan más de 70 mil trampas de adultos: cuando suben en una cuadra, el riesgo de brote se triplica y actúan 3 semanas antes.",
        },
        {
          wk: "Sem -2/-1", t: "Contagio oculto", s: "3 de 4 sin síntomas", hb: "INVISIBLE", hs: "Nadie lo ve", sb: "ANTICIPADO", ss: "Cortado a tiempo",
          what: "La gran mayoría de contagios ocurre sin fiebre ni consulta médica (solo 1 de cada 4 personas tiene síntomas).",
          hoy: "Al no medir zancudos antes, esta ola silenciosa crece varias semanas sin aparecer en ningún reporte.",
          sat: "La alerta previa de ovitrampas, trampas de adultos y clima permite fumigar y eliminar criaderos antes de que crezca.",
        },
        {
          wk: "Semana 0", t: "Caso registrado", s: "Llega con rezago", hb: "AQUÍ ACTUAMOS", hs: "Solo 1 de cada 30", sb: "CONFIRMA", ss: "Ajusta la alerta",
          what: "Son solo los enfermos que acuden al médico y entran al sistema — apenas ~1 de cada 30 infecciones reales, y con 1–2 semanas de retraso.",
          hoy: "Hoy las brigadas salen recién aquí: es correr detrás de una foto tomada hace un mes.",
          sat: "Corrigiendo el retraso de registro, los casos sirven para confirmar la alerta y dirigir recursos, no como despertador tardío.",
        },
        {
          wk: "Sem +1/+2", t: "Hospital y graves", s: "Golpea a 60+", hb: "SATURACIÓN", hs: "Tarde para fumigar", sb: "LISTO ANTES", ss: "Salas para 60+",
          what: "Pacientes con complicaciones graves (en Costa y Lima, 3 a 4 de cada 10 son mayores de 60 años).",
          hoy: "Aquí ya no sirve fumigar ni poner primera dosis: los hospitales terminan apagando incendios.",
          sat: "Con 3 semanas de aviso, se preparan salas de hidratación y se visita antes a los adultos mayores más vulnerables.",
        },
      ];

      let view = "chain", mode = "hoy", sel = 1;

      radarHost.innerHTML = `
        <div class="chart-card">
          <div>
            <div class="chart-head">
              <div class="pill-tabs" id="sat-vtabs">
                <button type="button" class="pill-tab active" data-sv="chain">1. Cadena (5 cajas)</button>
                <button type="button" class="pill-tab" data-sv="grid">2. ¿Por qué focalizado falla?</button>
                <button type="button" class="pill-tab" data-sv="arch">3. Tablero 3 capas + ROF</button>
              </div>
              <div class="pill-tabs" id="sat-mtabs">
                <button type="button" class="pill-tab act-red" data-sm="hoy">Hoy en Perú</button>
                <button type="button" class="pill-tab" data-sm="sat">Alerta Temprana</button>
              </div>
            </div>
            <div id="sat-stage"></div>
          </div>
          <div id="sat-insp" class="sat-inspector"></div>
        </div>

        <aside class="synth-card">
          <div>
            <p class="synth-kicker">El reloj que nadie mira</p>
            <div class="synth-big">3 a 5 <span>sem tarde</span></div>
            <p class="synth-text">
              Cuando la curva sube en <strong>NOTIWEB</strong> y salen las brigadas a fumigar, el zancudo adulto ya picó hace semanas y el brote saltó de manzana.
              <strong>Seguir los casos es correr detrás de una foto vieja.</strong>
            </p>
          </div>

          <div class="waffle-wrap">
            <div style="font-size:11.5px;font-weight:700;color:#F5B349;margin-bottom:6px;">El iceberg de la transmisión (Bhatt 2013 · CDC)</div>
            <div style="display:flex;flex-direction:column;gap:6px;font-size:11.5px;">
              <div>
                <div style="display:flex;justify-content:space-between;margin-bottom:2px;"><span>Infecciones reales (75–90% sin clínica)</span><strong>100%</strong></div>
                <div style="height:7px;border-radius:99px;background:rgba(255,255,255,0.14);overflow:hidden;"><div style="width:100%;height:100%;background:rgba(255,255,255,0.45);"></div></div>
              </div>
              <div>
                <div style="display:flex;justify-content:space-between;margin-bottom:2px;"><span>Sintomáticos (96 M / 390 M global)</span><strong>~25%</strong></div>
                <div style="height:7px;border-radius:99px;background:rgba(255,255,255,0.14);overflow:hidden;"><div style="width:25%;height:100%;background:#F5B349;"></div></div>
              </div>
              <div>
                <div style="display:flex;justify-content:space-between;margin-bottom:2px;"><span>Notificados al CDC (+1–2 sem rezago)</span><strong>~3% (1/30)</strong></div>
                <div style="height:7px;border-radius:99px;background:rgba(255,255,255,0.14);overflow:hidden;"><div style="width:4%;height:100%;background:#EF4444;"></div></div>
              </div>
            </div>
          </div>

          <div class="synth-callout">
            <strong>No hace falta una nueva ley:</strong> el MINSA ya tiene la función de inteligencia sanitaria. Su nuevo reglamento interno (ROF) puede convertirla en un <strong>Sistema de Alerta Temprana</strong> junto a municipios, DIRIS y universidades.
          </div>
        </aside>
      `;

      const stage = document.getElementById("sat-stage");
      const insp = document.getElementById("sat-insp");
      const vTabs = document.getElementById("sat-vtabs");
      const mTabs = document.getElementById("sat-mtabs");

      function drawChain() {
        const W = 680, H = 205, bw = 118, bh = 102, gap = 15, x0 = 12, y0 = 32;
        const isHoy = mode === "hoy";
        let s = `<div class="chart-svg-wrap"><svg viewBox="0 0 ${W} ${H}" class="chart-svg" style="min-width:560px" role="img" aria-label="Cadena causal de 5 cajas desde ovitrampa hasta hospitalización">`;
        s += `<line x1="12" x2="${W - 18}" y1="14" y2="14" stroke="#D6D0CC" stroke-width="1.4"/>`;
        s += `<polygon points="${W - 18},10 ${W - 10},14 ${W - 18},18" fill="#78716C"/>`;
        s += `<text x="12" y="10" font-size="9.5" font-weight="800" fill="#78716C">ANTICIPACIÓN (3–5 SEM ANTES)</text>`;
        s += `<text x="${W - 12}" y="10" text-anchor="end" font-size="9.5" font-weight="800" fill="#C81E37">CONSECUENCIA CLÍNICA</text>`;

        BOXES.forEach((b, i) => {
          const x = x0 + i * (bw + gap);
          const isSel = i === sel;
          const col = isHoy ? (i === 2 ? "#B97510" : "#C81E37") : i < 2 ? "#0F766E" : "#1D4ED8";
          if (i < 4) {
            const ax1 = x + bw + 1, ax2 = x + bw + gap - 4, ay = y0 + bh / 2;
            s += `<line x1="${ax1}" x2="${ax2}" y1="${ay}" y2="${ay}" stroke="${isHoy && i < 2 ? "#C81E37" : "#A8A29E"}" stroke-width="1.8" ${isHoy && i < 2 ? 'stroke-dasharray="3,3"' : ""}/>`;
            s += `<polygon points="${ax2},${ay - 3.5} ${ax2 + 4.5},${ay} ${ax2},${ay + 3.5}" fill="${isHoy && i < 2 ? "#C81E37" : "#A8A29E"}"/>`;
          }
          const dash = isHoy && i < 3 ? 'stroke-dasharray="4,3"' : "";
          s += `<g data-bi="${i}" style="cursor:pointer">
            <rect x="${x}" y="${y0}" width="${bw}" height="${bh}" rx="9" fill="${isSel ? "#FFF9F5" : "#FFFFFF"}" stroke="${col}" stroke-width="${isSel ? 2.5 : 1.4}" ${dash}/>
            <rect x="${x}" y="${y0}" width="${bw}" height="20" rx="9" fill="${col}" opacity="0.12"/>
            <text x="${x + bw / 2}" y="${y0 + 13.5}" text-anchor="middle" font-size="9.5" font-weight="800" fill="${col}">${b.wk}</text>
            <text x="${x + bw / 2}" y="${y0 + 38}" text-anchor="middle" font-size="11.2" font-weight="800" fill="#1C1917">${b.t}</text>
            <text x="${x + bw / 2}" y="${y0 + 52}" text-anchor="middle" font-size="9.6" fill="#78716C">${b.s}</text>
            <rect x="${x + 8}" y="${y0 + 62}" width="${bw - 16}" height="17" rx="8" fill="${col}"/>
            <text x="${x + bw / 2}" y="${y0 + 73.5}" text-anchor="middle" font-size="8.8" font-weight="800" fill="#FFFFFF">${isHoy ? b.hb : b.sb}</text>
            <text x="${x + bw / 2}" y="${y0 + 93}" text-anchor="middle" font-size="8.8" fill="#57534E">${isHoy ? b.hs : b.ss}</text>
          </g>`;
        });

        if (isHoy) {
          const bx = x0 + 3 * (bw + gap) + bw / 2;
          s += `<line x1="${bx}" x2="${bx}" y1="${y0 + bh + 4}" y2="${y0 + bh + 22}" stroke="#C81E37" stroke-width="2"/>`;
          s += `<polygon points="${bx - 4.5},${y0 + bh + 8} ${bx},${y0 + bh + 2} ${bx + 4.5},${y0 + bh + 8}" fill="#C81E37"/>`;
          s += `<rect x="180" y="${y0 + bh + 22}" width="440" height="36" rx="8" fill="#FEE2E2" stroke="#FCA5A5"/>`;
          s += `<text x="400" y="${y0 + bh + 37}" text-anchor="middle" font-size="11" font-weight="800" fill="#991B1B">Hoy el Estado reacciona RECIÉN aquí (3–5 semanas tarde)</text>`;
          s += `<text x="400" y="${y0 + bh + 51}" text-anchor="middle" font-size="9.8" fill="#57534E">Cuando fumigas detrás del caso notificado, el brote ya se desplazó de manzana.</text>`;
        } else {
          const bx1 = x0 + bw / 2, bx2 = x0 + (bw + gap) + bw / 2;
          s += `<line x1="${bx1}" x2="${bx1}" y1="${y0 + bh + 22}" y2="${y0 + bh + 4}" stroke="#0F766E" stroke-width="2"/>`;
          s += `<line x1="${bx2}" x2="${bx2}" y1="${y0 + bh + 22}" y2="${y0 + bh + 4}" stroke="#0F766E" stroke-width="2"/>`;
          s += `<polygon points="${bx2 - 4.5},${y0 + bh + 8} ${bx2},${y0 + bh + 2} ${bx2 + 4.5},${y0 + bh + 8}" fill="#0F766E"/>`;
          s += `<rect x="12" y="${y0 + bh + 22}" width="470" height="36" rx="8" fill="#CCFBF1" stroke="#5EEAD4"/>`;
          s += `<text x="247" y="${y0 + bh + 37}" text-anchor="middle" font-size="11" font-weight="800" fill="#115E59">Alerta Temprana actúa AQUÍ (3 semanas ANTES de hospitales)</text>`;
          s += `<text x="247" y="${y0 + bh + 51}" text-anchor="middle" font-size="9.8" fill="#1C1917">Ovitrampa + Gravitrap (GAI) + Clima activan 3 ciclos y preparan UVICLIN para 60+.</text>`;
        }
        s += `</svg></div>`;
        stage.innerHTML = s;
        stage.querySelectorAll("[data-bi]").forEach((el) => el.addEventListener("click", () => { sel = +el.dataset.bi; drawChain(); }));

        const b = BOXES[sel];
        insp.innerHTML = `
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <strong>Caja ${sel + 1} (${b.wk}): ${b.t} — ${b.s}</strong>
            <span style="font-size:11px;color:#78716C">Haz clic en cualquier caja arriba</span>
          </div>
          <div class="sat-insp-grid">
            <div class="sat-insp-box"><div class="sat-insp-lbl">Qué mide</div>${b.what}</div>
            <div class="sat-insp-box b-red"><div class="sat-insp-lbl" style="color:#991B1B">Tuerca suelta hoy</div>${b.hoy}</div>
            <div class="sat-insp-box b-teal"><div class="sat-insp-lbl" style="color:#115E59">Con Alerta Temprana</div>${b.sat}</div>
          </div>`;
      }

      function drawGrid() {
        const oldC = new Set(["1,1", "2,1", "1,2"]);
        const newC = new Set(["4,1", "5,1", "4,2", "5,2"]);
        function mapSvg(fixed) {
          let out = "";
          for (let r = 0; r < 4; r++) {
            for (let c = 0; c < 6; c++) {
              const k = `${c},${r}`, x = 6 + c * 48, y = 22 + r * 34;
              const o = oldC.has(k), n = newC.has(k);
              let fill = "#FFFFFF", st = "#D6D0CC", txt = "", tcol = "#FFFFFF", dash = "";
              if (!fixed) {
                if (o) { fill = "#C81E37"; st = "#C81E37"; txt = "Caso"; }
                else if (n) { fill = "#FEF3C7"; st = "#D97706"; txt = "CIEGO ?"; tcol = "#92400E"; dash = 'stroke-dasharray="3,2"'; }
              } else {
                if (o) { fill = "#A8A29E"; st = "#78716C"; txt = "Viejo"; }
                else if (n) { fill = "#0F766E"; st = "#0F766E"; txt = "GAI ↑"; }
              }
              out += `<rect x="${x}" y="${y}" width="42" height="28" rx="5" fill="${fill}" stroke="${st}" stroke-width="${n ? 1.7 : 1}" ${dash}/>`;
              if ((!fixed && o) || fixed) {
                out += `<circle cx="${x + 35}" cy="${y + 7}" r="3" fill="${(o && !fixed) || (n && fixed) ? "#FFFFFF" : "#0F766E"}"/>`;
              }
              if (txt) out += `<text x="${x + 19}" y="${y + 18}" text-anchor="middle" font-size="8.8" font-weight="800" fill="${tcol}">${txt}</text>`;
            }
          }
          return `<svg viewBox="0 0 300 164" class="chart-svg"><text x="6" y="13" font-size="9.5" fill="#78716C">${fixed ? "Trampas fijas (●) en toda la malla → ve el nuevo foco 3 sem antes" : "Trampas (●) solo donde ya hubo casos → el resto a ciegas"}</text>${out}</svg>`;
        }
        stage.innerHTML = `
          <div class="sat-cmp2">
            <div class="sat-cmp-box bad">
              <div class="sat-cmp-h" style="color:#C81E37">✗ Ovitrampas «focalizadas» tras brote (NO camina)</div>
              ${mapSvg(false)}
              <div class="sat-cmp-note">Mide el pasado. Cuando el zancudo adulto crece 4 cuadras al costado, nadie lo detecta hasta que llegan pacientes al hospital.</div>
            </div>
            <div class="sat-cmp-box good">
              <div class="sat-cmp-h" style="color:#0F766E">✓ Malla territorial fija tipo Singapur (SÍ funciona)</div>
              ${mapSvg(true)}
              <div class="sat-cmp-note"><strong>Singapur (&gt;70,000 Gravitraps):</strong> red permanente por manzana. GAI alto = 3–4× riesgo de brote → control antes del primer grave.</div>
            </div>
          </div>`;
        insp.innerHTML = `<strong>Híbrido viable para Perú:</strong> <strong>malla fija semanal de ovitrampas</strong> operada por personal municipal (bajo costo, cobertura continua de manzanas) + <strong>Gravitraps / GAT centinela</strong> en polígonos críticos para medir hembras adultas y detectar serotipos en pools.`;
      }

      function drawArch() {
        stage.innerHTML = `<div class="chart-svg-wrap"><svg viewBox="0 0 680 205" class="chart-svg" style="min-width:540px" role="img" aria-label="Arquitectura 3 capas hacia Inteligencia Sanitaria en el nuevo ROF MINSA">
          <rect x="6" y="10" width="194" height="52" rx="9" fill="#FAF8F7" stroke="#0F766E" stroke-width="1.6"/>
          <text x="16" y="29" font-size="11" font-weight="800" fill="#0F766E">1. Red vectorial fija</text>
          <text x="16" y="44" font-size="9.8" fill="#57534E">Ovitrampas + Gravitrap + serotipo</text>
          <text x="16" y="56" font-size="9" fill="#78716C">Municipios + DIRIS + INS</text>

          <rect x="6" y="76" width="194" height="52" rx="9" fill="#FAF8F7" stroke="#B97510" stroke-width="1.6"/>
          <text x="16" y="95" font-size="11" font-weight="800" fill="#B97510">2. Clima y FEN</text>
          <text x="16" y="110" font-size="9.8" fill="#57534E">Temperatura, humedad y lluvia</text>
          <text x="16" y="122" font-size="9" fill="#78716C">SENAMHI / Open-Meteo + Academia</text>

          <rect x="6" y="142" width="194" height="52" rx="9" fill="#FAF8F7" stroke="#1D4ED8" stroke-width="1.6"/>
          <text x="16" y="161" font-size="11" font-weight="800" fill="#1D4ED8">3. Casos en tiempo real</text>
          <text x="16" y="176" font-size="9.8" fill="#57534E">NOTIWEB + corrección de rezago</text>
          <text x="16" y="188" font-size="9" fill="#78716C">CDC + DIRIS + EsSalud</text>

          <path d="M200 36 C228 36,228 102,252 102" fill="none" stroke="#0F766E" stroke-width="2"/>
          <path d="M200 102 L252 102" fill="none" stroke="#B97510" stroke-width="2"/>
          <path d="M200 168 C228 168,228 102,252 102" fill="none" stroke="#1D4ED8" stroke-width="2"/>
          <polygon points="250,97 258,102 250,107" fill="#4A0E1C"/>

          <rect x="258" y="36" width="168" height="132" rx="12" fill="#4A0E1C"/>
          <text x="342" y="59" text-anchor="middle" font-size="9.2" font-weight="800" fill="#F5B349">NUEVO ROF · MINSA</text>
          <text x="342" y="83" text-anchor="middle" font-size="14" font-weight="800" fill="#FFFFFF">Inteligencia</text>
          <text x="342" y="101" text-anchor="middle" font-size="14" font-weight="800" fill="#FFFFFF">Sanitaria (SAT)</text>
          <text x="342" y="123" text-anchor="middle" font-size="10" fill="rgba(255,248,245,0.88)">Un solo tablero abierto:</text>
          <text x="342" y="138" text-anchor="middle" font-size="10.5" font-weight="800" fill="#F5B349">de la foto al video</text>
          <text x="342" y="156" text-anchor="middle" font-size="9" fill="rgba(255,248,245,0.74)">CDC · DIRIS · Municipios · Academia</text>

          <path d="M426 102 C452 102,452 36,476 36" fill="none" stroke="#4A0E1C" stroke-width="1.7"/>
          <path d="M426 102 L476 102" fill="none" stroke="#4A0E1C" stroke-width="1.7"/>
          <path d="M426 102 C452 102,452 168,476 168" fill="none" stroke="#4A0E1C" stroke-width="1.7"/>

          <rect x="478" y="10" width="194" height="52" rx="9" fill="#FFFFFF" stroke="#E7E2DE"/>
          <text x="488" y="29" font-size="11" font-weight="800" fill="#1C1917">Control vectorial oportuno</text>
          <text x="488" y="44" font-size="9.8" fill="#57534E">Criaderos + 3 ciclos cada 3–5d</text>
          <text x="488" y="56" font-size="9.8" fill="#57534E">solo donde sube el adulto</text>

          <rect x="478" y="76" width="194" height="52" rx="9" fill="#FFFFFF" stroke="#E7E2DE"/>
          <text x="488" y="95" font-size="11" font-weight="800" fill="#1C1917">Escudo clínico 60+</text>
          <text x="488" y="110" font-size="9.8" fill="#57534E">Activar UVICLIN + visitas con</text>
          <text x="488" y="122" font-size="9.8" fill="#57534E">padrón PGH/MIDIS antes del pico</text>

          <rect x="478" y="142" width="194" height="52" rx="9" fill="#FFFFFF" stroke="#E7E2DE"/>
          <text x="488" y="161" font-size="11" font-weight="800" fill="#1C1917">Vacuna bien focalizada</text>
          <text x="488" y="176" font-size="9.8" fill="#57534E">Zonas hiperendémicas con serotipo</text>
          <text x="488" y="188" font-size="9.8" fill="#57534E">y 2.ª dosis asegurada a 90 días</text>
        </svg></div>`;
        insp.innerHTML = `<strong>Rectoría que ya existe en la ley:</strong> el nuevo ROF del MINSA es la oportunidad concreta para transformar la inteligencia sanitaria en un <strong>Sistema de Alerta Temprana</strong> articulando DIRIS, municipios y academia.`;
      }

      function renderSat() {
        vTabs.querySelectorAll("[data-sv]").forEach((b) => b.classList.toggle("active", b.dataset.sv === view));
        mTabs.style.display = view === "chain" ? "inline-flex" : "none";
        mTabs.querySelectorAll("[data-sm]").forEach((b) => {
          b.className = "pill-tab" + (b.dataset.sm === mode ? (mode === "hoy" ? " act-red" : " act-teal") : "");
        });
        if (view === "chain") drawChain();
        else if (view === "grid") drawGrid();
        else drawArch();
      }

      vTabs.querySelectorAll("[data-sv]").forEach((b) => b.addEventListener("click", () => { view = b.dataset.sv; renderSat(); }));
      mTabs.querySelectorAll("[data-sm]").forEach((b) => b.addEventListener("click", () => { mode = b.dataset.sm; renderSat(); }));
      renderSat();
    }

    const cards = [
      {
        border: "b-teal",
        num: "2–4 sem",
        title: "Malla fija de trampas (tipo Singapur)",
        desc: "Ovitrampas revisadas cada semana por municipios + trampas de zancudos adultos en zonas críticas para adelantarse al brote.",
        fix: "Fumigar solo donde sube el zancudo adulto, en 3 pasadas completas cada 3–5 días.",
      },
      {
        border: "b-gold",
        num: "1 tablero",
        title: "Alerta temprana en el nuevo ROF",
        desc: "Juntar en un solo mapa las trampas de zancudos, el clima y los casos con corrección de rezago bajo la rectoría del MINSA.",
        fix: "Construido entre el MINSA, los equipos de las DIRIS, municipios y universidades.",
      },
      {
        border: "b-blue",
        num: "0%",
        title: "Sistemas que hoy no conversan",
        desc: "Los registros de vacunados, enfermos, hospitalizados y fallecidos están separados — así no se sabe quién faltó a su 2.ª dosis ni cuánto protegió.",
        fix: "Cruzar los registros de forma anónima y publicar los informes técnicos del Ministerio.",
      },
      {
        border: "b-crimson",
        num: "60+",
        title: "Padrón de hogares para proteger mayores",
        desc: "El Perú ya tiene un padrón casa por casa (el mismo usado para bonos), pero hoy no se usa para ubicar y cuidar a los mayores en zonas de brote.",
        fix: "Cruzar el padrón con las zonas de alerta para visitar y atender antes a los mayores de 60.",
      },
    ];
    cardsHost.innerHTML = cards
      .map(
        (c) => `
        <article class="diag-card ${c.border}">
          <div class="diag-num">${c.num}</div>
          <h3 class="diag-title">${c.title}</h3>
          <p class="diag-desc">${c.desc}</p>
          <div class="diag-fix">${c.fix}</div>
        </article>`
      )
      .join("");
  }

  /* =========================================================================
     6. QUÉ HACER — 3 decisiones de sistema + Panel interactivo por rol
     ========================================================================= */
  function renderQueHacerSection() {
    document.getElementById("sec-hacer-system").innerHTML = `
      <article class="sys-card">
        <span class="sys-num">Decisión 01</span>
        <h3 class="sys-title">Asegurar la 2.ª dosis y priorizar la Selva</h3>
        <p class="sys-body">Guardar vacunas para completar la segunda dosis a los 3 meses y corregir exclusiones como Yurimaguas antes de repartir dosis en distritos de bajo riesgo.</p>
      </article>
      <article class="sys-card">
        <span class="sys-num">Decisión 02</span>
        <h3 class="sys-title">Proteger a los mayores de 60 en Costa y Lima</h3>
        <p class="sys-body">Donde 3 a 4 de cada 10 casos graves son adultos mayores sin vacuna, lo urgente es atención rápida, hidratación oportuna y visitas usando el padrón de hogares.</p>
      </article>
      <article class="sys-card">
        <span class="sys-num">Decisión 03</span>
        <h3 class="sys-title">Medir zancudos cada semana con municipios</h3>
        <p class="sys-body">Pasar de la foto al video: red fija de trampas con gobiernos locales, cruce de datos de salud y publicación abierta de los informes técnicos.</p>
      </article>
    `;

    const ROLES = {
      familia: {
        label: "Soy familia",
        cards: [
          { k: "Cuidado en casa", t: "Vigila a los mayores de 60 años", p: "Si un adulto mayor tiene fiebre, dolor detrás de los ojos o decaimiento, no esperes complicaciones: la hidratación temprana y la consulta oportuna salvan vidas." },
          { k: "Signos de alarma", t: "Acude de inmediato si aparecen", p: "Dolor abdominal intenso y continuo, vómitos persistentes, sangrado de encías/nariz, somnolencia o irritabilidad son señales de alerta para ir a urgencias hoy mismo." },
          { k: "Si te vacunaste", t: "No pierdas la 2.ª dosis a los 3 meses", p: "La protección duradera de TAK-003 exige las dos dosis. Mientras tanto, elimina agua estancada en casa: la vacuna no reemplaza el control de criaderos." },
        ],
      },
      salud: {
        label: "Soy personal de salud",
        cards: [
          { k: "Triaje clínico", t: "Prioriza 60+, gestantes y comórbidos", p: "En Costa y Lima el riesgo de dengue grave es 4× a 20× mayor en adultos mayores. Protocoliza hidratación y seguimiento a las 24–48 h antes del periodo crítico." },
          { k: "Registro nominal", t: "Anota distrito real y fecha exacta", p: "Registrar residencia verificada, fecha de D1 y signos clínicos permite cerrar la brecha de segunda dosis y evaluar efectividad real en el terreno." },
          { k: "Comunicación honesta", t: "Explica qué sí y qué no hace la vacuna", p: "Aclara a las familias que 1 dosis no frena el brote en curso, que la 2.ª dosis es indispensable a los 90 días y que el control de criaderos sigue siendo vital." },
        ],
      },
      gestion: {
        label: "Gestiono un servicio",
        cards: [
          { k: "Logística", t: "Bloquea reserva de stock para 2.ª dosis", p: "Evita que el ritmo de primeras dosis quiebre el almacén antes de enero: planifica entregas con trazabilidad por cohorte de 90 días." },
          { k: "Control vectorial", t: "Pasa de fumigar tarde a vigilar semanal", p: "Articula con el municipio una red centinela de ovitrampas/Gravitrap y aplica 3 ciclos completos de control espacial (cada 3–5 días) solo en polígonos críticos." },
          { k: "Focalización", t: "Cruza focos activos con padrón local", p: "Usa el mapa de focos en expansión junto al padrón de hogares vulnerables para dirigir visitas domiciliarias y UVICLIN donde el brote acelera." },
        ],
      },
      investigo: {
        label: "Investigo / fiscalizo",
        cards: [
          { k: "Transparencia", t: "Pide los 4 expedientes vía Ley 27806", p: "Abajo en Fuentes tienes el texto exacto (1,129 caracteres) listo para pegar en la mesa de partes virtual del MINSA con los códigos de expediente oficiales." },
          { k: "Datos abiertos", t: "Audita y replica cada número", p: "Todo el código, la réplica CDC vs. REUNIS (CSV/JSON) y los microdatos procesados están abiertos en el repositorio para verificación independiente." },
          { k: "Evidencia local", t: "Exige seroprevalencia y serotipos", p: "Impulsa estudios rápidos de seroprevalencia en sueros residuales y publicación semanal de serotipos INS para guiar la estrategia 2027 con evidencia local." },
        ],
      },
    };

    const pillsHost = document.getElementById("role-pills");
    const cardsHost = document.getElementById("role-cards");
    let activeRole = "familia";

    function drawRoles() {
      pillsHost.innerHTML = Object.entries(ROLES)
        .map(
          ([k, r]) =>
            `<button type="button" class="role-pill ${k === activeRole ? "active" : ""}" data-role="${k}" role="tab" aria-selected="${k === activeRole}">${r.label}</button>`
        )
        .join("");
      cardsHost.innerHTML = ROLES[activeRole].cards
        .map(
          (c) => `
          <article class="role-card">
            <div class="role-card-kicker">${c.k}</div>
            <h4>${c.t}</h4>
            <p>${c.p}</p>
          </article>`
        )
        .join("");
      pillsHost.querySelectorAll("[data-role]").forEach((btn) => {
        btn.addEventListener("click", () => {
          activeRole = btn.dataset.role;
          drawRoles();
        });
      });
    }
    drawRoles();
  }

  /* =========================================================================
     7. FUENTES — Acordeones colapsados (Método + Ley 27806 + 13 referencias)
     ========================================================================= */
  function renderFuentesSection(D) {
    const host = document.getElementById("fuentes-accordions");
    const logs = (D.changelog || [])
      .map((c) => `<li><span class="log-date">${esc(c.date)}</span><span class="badge badge-gray">${esc(c.tag)}</span><span>${esc(c.text)}</span></li>`)
      .join("");
    const refs = (D.references || [])
      .map((r) => `<li><a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.label)}</a></li>`)
      .join("");
    const reqText = D.transparency?.short_text || "";

    host.innerHTML = `
      <details class="acc">
        <summary>¿Qué significa cada dato y bitácora de decisiones (dic. 2026)?</summary>
        <div class="acc-body">
          <p><strong>Nota metodológica:</strong> las probabilidades por edad usan como denominador los <strong>casos notificados</strong> al CDC (2020–2025, n = 719,962). Como 75–90% de las infecciones son asintomáticas, el riesgo por infección real es mucho menor, pero el salto relativo de <strong>4× a 20×</strong> en mayores de 60–80 años es consistente con la mortalidad observada.</p>
          <p><strong>Cálculo auditable de dosis en Lima Metropolitana y Callao (corte REUNIS 22/12/2026 · DIGEMID 23/12/2026):</strong> DIGEMID confirmó el ingreso de <strong>350,000 dosis</strong> a nivel nacional. Población de 6 a 20 años en 50 distritos = 2,338,491 (2,066,695 Lima Metro + 271,796 Callao); meta REUNIS = 935,703 (71.2% de los 1,314,225 nacional); avance al 22 dic. = 40,597 D1 (1.74%) y 430 D2 (0.02%), ritmo 1,525 D1/día. Bajo el supuesto de destinar 300,000 D1 a Lima y Callao en 8 días (37,500/día = 24.6× el ritmo actual; 12.83% de cobertura) —o incluso el tope íntegro de 350,000 (14.97%)— multiplicado por el peso de 6–20 años en alarma/graves en Lima (32.4%, CDC: 2,914/8,993) y efectividad 1 dosis: ~0.0% frente a DENV-3 en seronegativos (Petri 2024; vigilancia local SJL 93–98% con muestras limitadas), −1.6% / −1.9% con referencia Perú INS (39.6%) y −2.8% / −3.3% en el tope optimista Brasil DENV-1/2 (Ranzani 2025, 67.5% hosp.) —es decir, <strong>0 a 3 de cada 100 hospitalizaciones</strong>. Las edades mostradas en portada son <strong>medianas de dengue grave A97.2 (CDC 2020–2025)</strong>: ~21 años en Selva hiperendémica (n = 538) vs. 45 años en Lima (n = 264) y 46–60 años en Costa Norte (n = 1,109). El plan 2026 contempla una meta nacional de letalidad de 0.14%; en la <strong>RM 1034-2026/MINSA (Anexo N.° 2, pág. 5)</strong>, los S/ 69,521,173 figuran en categoría <em>9002</em>, producto <em>3999999. SIN PRODUCTO</em>.</p>
          <ul class="log-list">${logs}</ul>
        </div>
      </details>

      <details class="acc">
        <summary>Solicitud de acceso a la información pública (Ley N.° 27806) — copiar en 1 clic</summary>
        <div class="acc-body">
          <p>Texto listo (1,129 caracteres) para presentar en el Portal de Transparencia del MINSA pidiendo los 4 expedientes citados en las resoluciones y el listado técnico de distritos:</p>
          <div class="copy-box" id="ley-copy-text">${esc(reqText)}</div>
          <button type="button" class="btn-outline" id="ley-copy-btn">Copiar texto de solicitud</button>
        </div>
      </details>

      <details class="acc">
        <summary>Referencias científicas y resoluciones ministeriales (${(D.references || []).length} fuentes)</summary>
        <div class="acc-body">
          <ol class="ref-list">${refs}</ol>
        </div>
      </details>
    `;

    const copyBtn = document.getElementById("ley-copy-btn");
    if (copyBtn) {
      copyBtn.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(reqText);
          copyBtn.textContent = "✓ Copiado al portapapeles";
          setTimeout(() => (copyBtn.textContent = "Copiar texto de solicitud"), 2200);
        } catch {
          copyBtn.textContent = "Selecciona y copia el cuadro de arriba";
        }
      });
    }
  }

  /* =========================================================================
     Sticky Nav Scroll-Spy
     ========================================================================= */
  function initScrollSpy() {
    const links = Array.from(document.querySelectorAll(".snav-link"));
    const sections = links
      .map((a) => document.getElementById(a.dataset.sec))
      .filter(Boolean);
    if (!("IntersectionObserver" in window) || !sections.length) return;

    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) {
            links.forEach((l) => l.classList.toggle("active", l.dataset.sec === e.target.id));
          }
        });
      },
      { rootMargin: "-25% 0px -65% 0px", threshold: 0.01 }
    );
    sections.forEach((s) => io.observe(s));
    window.addEventListener(
      "scroll",
      () => {
        if (window.scrollY < 260) {
          links.forEach((l) => l.classList.toggle("active", l.dataset.sec === "resultado"));
        }
      },
      { passive: true }
    );
  }

  /* =========================================================================
     Bootstrap
     ========================================================================= */
  async function init() {
    try {
      const resp = await fetch("data/policy_eval_2026.json?v=20270102se51", { cache: "no-store" });
      if (!resp.ok) throw new Error("HTTP " + resp.status);
      const D = await resp.json();

      const cutEl = document.getElementById("footer-cut");
      if (cutEl && D.meta) {
        cutEl.textContent = `Corte DGE ${D.meta.dge_cut} · REUNIS ${D.meta.reunis_cut} · Act. ${D.meta.updated_at}`;
      }

      renderHeroCard(D);
      renderResultadoSection();
      renderEdadSection(D);
      renderRegionesSection(D);
      renderCriteriosSection(D);
      renderHistoriaSection(D);
      renderDosisSection(D);
      renderEstadoSection();
      renderQueHacerSection();
      renderFuentesSection(D);
      initScrollSpy();
    } catch (err) {
      const hc = document.getElementById("hero-card");
      if (hc) hc.innerHTML = `<div class="hero-card-loading">No se pudo cargar data/policy_eval_2026.json (${esc(err.message)}).</div>`;
      console.error("[evaluacion]", err);
    }
  }

  init();
})();
