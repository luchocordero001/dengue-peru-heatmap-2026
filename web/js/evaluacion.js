/* ============================================================================
   Evaluación in vivo · Política Pública de Dengue (Perú 2026)
   Tres Lentes (Rojo · Azul · Gris) + 10 Tuercas auditables (R1–R3, A1–A3, G1–G4)
   Consume data/policy_eval_2026.json?v=20261222b (cero librerías pesadas).
   ============================================================================ */

(function () {
  const nf = new Intl.NumberFormat("es-PE");
  const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

  const VOICES = [
    ["decisor", "Decisor"],
    ["epi", "Epidemiólogo"],
    ["inf", "Infectólogo"],
    ["fin", "Financiador"],
    ["imp", "Implementador"],
    ["loc", "Gob. Local / Datos"],
  ];

  const TUERCAS = [
    {
      id: "R1", lens: "R", status: "mal_ajustada", updated: "22/12/2026",
      title: "Objetivo real: ¿incidencia, hospitalización o letalidad?",
      q: "En pleno brote de Lima Metropolitana (Rt = 2.40), ¿qué resultado ciudadano concreto puede mover TAK-003 en verano 2027?",
      steelman: "Ante presión hospitalaria creciente, desplegar el biológico disponible en población escolar/juvenil protege cohortes priorizadas y reduce riesgo futuro.",
      voices: {
        decisor: "Necesita mostrar acción rápida, pero mezclar tres objetivos distintos induce expectativas irrealistas de frenar la curva.",
        epi: "84–88% de transmisión viene de asintomáticos y ~76% de la población está fuera de 6–20a; impacto en Rt agudo ≈ 0%.",
        inf: "En 60+ está el 29.7% de dengue grave A97.2; evitar muertes exige UVICLIN, triaje e hidratación, no solo vacuna.",
        fin: "Pagar S/ 120.1/esquema esperando cortar un brote activo erosiona la relación costo-efectividad.",
        imp: "Se necesita un mensaje honesto a familias: la 2.ª dosis llega a los 3 meses, fuera del pico actual.",
        loc: "Distritos piden metas claras de qué indicador medir semana a semana sin confundir casos con muertes.",
      },
      adjust: "Declarar oficialmente que TAK-003 es una intervención preventiva multianual (hospitalizaciones en cohortes 6–20a), NO un freno inmediato de brote ni reemplazo de UVICLIN/criaderos.",
    },
    {
      id: "R2", lens: "R", status: "descalibrada", updated: "22/12/2026",
      title: "Edades y severidad: «las epidemias no son las mismas»",
      q: "¿Por qué aplicar una única regla de 6–20 años cuando la edad del dengue grave varía 47 años entre Selva y Costa?",
      steelman: "La indicación de TIDES se demostró en 4–16 años y la norma nacional busca estandarizar el grupo elegible de 6–20 años en todo el país.",
      voices: {
        decisor: "Unificar un solo rango facilita la comunicación pública, pero oculta que el riesgo grave en Lima/Costa es adulto.",
        epi: "En Selva (Yurimaguas/Iquitos) la mediana grave es ~19–24a; en Chimbote, Ate o Chiclayo supera los 56–66a.",
        inf: "67.1% de A97.1 y 79.5% de A97.2 en Lima ocurren fuera de 6–20a; la vulnerabilidad en adultos mayores requiere protocolos clínicos reforzados.",
        fin: "Asignar el mismo gasto per cápita sin estratificar por perfil etario/seroprevalencia reduce hospitalizaciones evitadas.",
        imp: "En REUNIS al 20/12, el 100% de dosis vigentes eran 10–20 años; aún no se observan registros 6–9 años.",
        loc: "Sin perfiles distritales visibles en sala situacional, cada DIRIS aplica el mismo guion en contextos opuestos.",
      },
      adjust: "Mantener vigilancia clínica y UVICLIN priorizados en 60+ en Lima/Costa mientras se publica la edad real de los vacunados y se diferencia la estrategia Selva (cohortes jóvenes) vs Costa.",
    },
    {
      id: "R3", lens: "R", status: "no_identificada", updated: "22/12/2026",
      title: "Eficacia real TAK-003 por serotipo y seroestatus (DENV-3)",
      q: "¿Cuánta protección ofrece realmente la vacuna en una ciudad donde circula DENV-3 con baja seroprevalencia basal?",
      steelman: "La vacuna fue precalificada por la OMS (mayo 2024) con alta protección global frente a hospitalización en los ensayos clínicos pivotales.",
      voices: {
        decisor: "La autorización regulatoria respalda su uso, pero no exime de evaluar el serotipo circulante local.",
        epi: "En DEN-301/TIDES (54m), DENV-3 seronegativo tiene IC muy amplio que cruza cero (−87.9% hosp., NS); 1.ª dosis DENV-3 no demostró eficacia (Petri 2024).",
        inf: "En SJL se detectó DENV-3 en 93–98% de muestras secuenciadas; los vacunados con 1 dosis no deben bajar la guardia.",
        fin: "Invertir fuerte en zonas DENV-3 seronegativas sin monitoreo de seroprevalencia conlleva alta incertidumbre de retorno sanitario.",
        imp: "Informar claramente al público el beneficio diferenciado por serotipo y completar la 2.ª dosis reduce falsas seguridades.",
        loc: "Falta cruzar los datos de genotipificación del INS con el padrón de vacunación y los distritos priorizados.",
      },
      adjust: "Publicar matrices de serotipo (INS) junto con la campaña, exigir consentimiento informado claro en zonas DENV-3 y usar supuestos conservadores (VE seroneg. DENV-3 = 0%) en planificación.",
    },
    {
      id: "A1", lens: "A", status: "mal_ajustada", updated: "22/12/2026",
      title: "Selección territorial: ¿por qué 88 distritos y no los 74 del Pareto?",
      q: "¿Cuál es la regla técnica exacta que dejó fuera a Comas, Puente Piedra, VMT, Yurimaguas o Huanchaco de REUNIS?",
      steelman: "La priorización de CDC integra persistencia histórica (2020–2025), carga reciente (2024–2026) y criterios operativos/logísticos de factibilidad.",
      voices: {
        decisor: "Con stock limitado hay que priorizar, pero la ausencia de la lista oficial publicada alimenta sospechas de discrecionalidad.",
        epi: "La réplica Q1 inferior (≈P10) explica 48/88 (F1 = 59.3%), pero deja 26 excluidos que SÍ cumplen y 40 en REUNIS que no salen (incl. SJM con 2/6 años).",
        inf: "Trujillo y Nuevo Chimbote entraron pese a persistencia <4/6 por su altísima carga grave reciente; falta consistencia explícita.",
        fin: "Priorizar sin criterios auditables impide demostrar que cada sol evita el máximo número de casos graves.",
        imp: "El anuncio del 22/12 salta de 88 a 407/497 distritos sin publicar todavía la norma modificatoria ni el padrón oficial.",
        loc: "39 de 43 distritos de Lima Metropolitana tenían 0 dosis registradas al 20/12 pese a liderar el crecimiento (Rt 2.40).",
      },
      adjust: "Publicar la tabla reproducible con UBIGEO, umbrales anuales 2020–2025, puntaje final y justificación de excepciones para cada distrito incluido o excluido.",
    },
    {
      id: "A2", lens: "A", status: "mal_ajustada", updated: "22/12/2026",
      title: "Deserción y brecha de 2.ª dosis (intervalo 3 meses)",
      q: "Si el piloto histórico perdió 27.4% entre D1 y D2 (37.8% en Loreto), ¿cómo se cerrará la brecha actual de 77,712 D2?",
      steelman: "La campaña vigente arrancó el 5 de agosto y muchas primeras dosis aún no cumplen los 90 días requeridos para su refuerzo.",
      voices: {
        decisor: "Abrir nuevos distritos eleva titulares de D1, pero sin asegurar D2 se acumulan esquemas incompletos.",
        epi: "Ritmo 14d actual es 4,698 D1/d vs 537 D2/d (8.7:1). Con 27.4% de deserción histórica, la brecha se amplifica cada semana.",
        inf: "Una sola dosis no garantiza protección duradera (y frente a DENV-3 la evidencia es nula).",
        fin: "Cada D1 que no recibe su D2 pierde buena parte del valor sanitario invertido en S/ 60.05 por dosis.",
        imp: "Al no vincularse D1–D2 por DNI en reportes públicos, los EESS tienen poca trazabilidad para búsqueda activa de faltantes.",
        loc: "Los gobiernos locales podrían apoyar recordatorios barriales si recibieran metas nominales de segundas dosis vencidas.",
      },
      adjust: "Fijar meta vinculante de retención D2 (≥85%) por establecimiento, activar recordatorios SMS/brigadas al día 90 y reportar públicamente la cohorte elegible vencida.",
    },
    {
      id: "A3", lens: "A", status: "descalibrada", updated: "22/12/2026",
      title: "Dilución de stock y riesgo de quiebre antes del 15/01/2027",
      q: "¿Qué ocurre cuando anuncias 43 distritos de Lima/Callao y 407/497 distritos con un lote de 350,000 dosis?",
      steelman: "Ampliar puntos de vacunación acelera el consumo del lote disponible y responde a la demanda social en zonas en brote.",
      voices: {
        decisor: "La presión política exige abrir más distritos, pero prometer cobertura universal con stock escaso genera frustración.",
        epi: "350,000 dosis = 175,000 esquemas completos frente a 2.07 M de jóvenes 6–20a solo en Lima Metro (8.5% máximo teórico).",
        inf: "5 regiones ya proyectan quiebre de stock antes del 15/01/2027 (Cusco, Ica, La Libertad, Lima Metro, Huánuco).",
        fin: "Sin cronograma contractual confirmado de los 1.15M de RM 1034, comprometer nuevas cohortes crea riesgo de interrupción.",
        imp: "El almacén central debe reservar explícitamente dosis D2 antes de abrir nuevas colas de D1.",
        loc: "Publicar stock real por EESS evita colas inútiles y pérdida de confianza ciudadana.",
      },
      adjust: "Aplicar regla de reserva protegida para D2 (ring-fencing), publicar stock semanal por región/EESS y escalonar aperturas según llegadas físicas verificadas.",
    },
    {
      id: "G1", lens: "G", status: "mal_ajustada", updated: "22/12/2026",
      title: "Silos de datos e interoperabilidad nominal (PGH / MIDIS)",
      q: "¿Por qué en 2026 el Estado aún no cruza vacunación, casos, hospitalizaciones, muertes y laboratorio en un tablero nominal?",
      steelman: "Los sistemas (NOTIWEB, HIS, SUSALUD, SINADEF, NETLAB) tienen dueños legales distintos y resguardan la privacidad (Ley N.° 29733).",
      voices: {
        decisor: "Integrar datos requiere liderazgo interministerial y gobernanza de datos entre MINSA, INS, RENIEC y MIDIS.",
        epi: "Sin enlace por DNI seudonimizado (hash) no se puede medir efectividad vacunal real ni corregir residencia vs lugar de aplicación.",
        inf: "Tampoco se audita en tiempo real el tiempo entre fiebre, hospitalización y desenlace en mayores de 60 años.",
        fin: "Gastar S/ 69.5 M sin evaluar impacto nominal impide reasignar recursos hacia lo que sí funciona.",
        imp: "Se pueden usar llaves criptográficas unidireccionales cumpliendo al 100% la Ley N.° 29733.",
        loc: "Cruzar con el Padrón General de Hogares (PGH/MIDIS) permitiría focalizar criaderos y visitas en hogares vulnerables.",
      },
      adjust: "Implementar un lago analítico seudonimizado interinstitucional (0–90 días) usando hash de DNI para enlazar D1/D2, residencia real, pruebas INS y hospitalización.",
    },
    {
      id: "G2", lens: "G", status: "descalibrada", updated: "22/12/2026",
      title: "Aritmética fiscal: S/ 69.5 M en biológico vs. alternativas rápidas",
      q: "¿Cuánto impacto inmediato en hospitalizaciones y casos se compra con S/ 69.5 M en vacunas vs. control vectorial y clínica?",
      steelman: "La vacunación construye inmunidad poblacional plurianual mientras la fumigación y los insumos larvarios son gastos recurrentes.",
      voices: {
        decisor: "Necesita balancear el portafolio entre protección de largo plazo (vacuna) y contención inmediata del brote actual.",
        epi: "A S/ 60.05/dosis (S/ 120.1/esquema) solo en biológico, el costo total operativo es mayor y no actúa sobre el pico inmediato.",
        inf: "Fortalecer UVICLIN, pruebas rápidas NS1 y triaje 60+ salva vidas desde el día 1 a una fracción del costo.",
        fin: "La evaluación costo-efectividad debe comparar vacunas vs repelentes espaciales (Astete 2025, Iquitos: ~34% eficacia), larvicidas y mallas.",
        imp: "Las compras vía OPS/OMS son eficientes en precio, pero requieren presupuesto plurianual PP 0017 no solo por emergencia.",
        loc: "Financiar brigadas estables de prevención reduce el gasto reactivo en fumigación tardía de verano.",
      },
      adjust: "Publicar un presupuesto comparado por resultado (S/ por hospitalización evitada) que combine UVICLIN 60+, control larvario, repelentes espaciales focalizados y vacuna plurianual.",
    },
    {
      id: "G3", lens: "G", status: "no_identificada", updated: "22/12/2026",
      title: "Arquitectura de vigilancia entomológica («del mapa de foto al video»)",
      q: "¿Quién debe operar la red semanal de trampas (ovitrampas / Gravitraps) para anticipar brotes 2–4 semanas antes de los casos?",
      steelman: "Los índices aédicos tradicionales (IA/IB) son el estándar normado y el recurso humano en DIRIS/DIRESA es limitado.",
      voices: {
        decisor: "Definir roles claros evita que MINSA y municipios se culpen mutuamente durante la ola estival.",
        epi: "Los casos notificados llegan 2–5.5 semanas tarde; la vigilancia semanal de adultas/huevos anticipa el repunte.",
        inf: "Detectar temprano el serotipo circulante por xenomonitoreo (PCR en pools) orienta tanto el manejo clínico como la vacuna.",
        fin: "Gravitraps/ovitrampas locales son baratas en material; el costo real es logística y RRHH continuo dentro del PP 0017.",
        imp: "Las municipalidades conocen el territorio y mercados; DIRIS/INS aportan protocolo, lectura técnica y respuesta química.",
        loc: "Publicar un mapa semanal por celda agregada (400×400 m) permite metas auditables del Programa de Incentivos Municipales.",
      },
      adjust: "Desplegar en 0–90 días una red híbrida centinela (Gravitraps en puntos protegidos + ovitrampas periféricas) con convenio DIRIS–municipio y publicación abierta semanal.",
    },
    {
      id: "G4", lens: "G", status: "mal_ajustada", updated: "22/12/2026",
      title: "Transparencia activa y expedientes técnicos no publicados",
      q: "¿Dónde están los informes técnicos de RM 1059, RM 946, RM 076 y RM 1034 que sustentan el gasto y la selección distrital?",
      steelman: "Las resoluciones ministeriales sí se publican en El Peruano / gob.pe y los anexos técnicos circulan internamente por expediente.",
      voices: {
        decisor: "Publicar los anexos desde el día 1 fortalece la legitimidad social y reduce controversias públicas.",
        epi: "La comunidad científica necesita los umbrales, seroprevalencias y metas para replicar y mejorar el diseño.",
        inf: "Los médicos en campo requieren acceso oportuno a los reportes de serotipos INS y eventos ESAVI acumulados.",
        fin: "El control ciudadano de S/ 69.5 M exige cronograma público de entregas y ejecución por región.",
        imp: "Los 4 expedientes citados en los Visto existen y son entregables en formato digital gratuito bajo la Ley N.° 27806.",
        loc: "Los alcaldes y concejos necesitan la memoria de cálculo de metas distritales para alinear sus presupuestos.",
      },
      adjust: "Ingresar la solicitud de transparencia (TUO Ley N.° 27806, plazo 10 días hábiles) usando la plantilla inferior y publicar las respuestas en esta misma bitácora in vivo.",
    },
  ];

  const LENS_META = {
    R: { label: "Rojo · Resultado", cls: "R" },
    A: { label: "Azul · Intervención", cls: "A" },
    G: { label: "Gris · Estado", cls: "G" },
  };

  let data = null;
  let state = {
    lens: "all",
    mode: "all", // "all" | "focus"
    focusId: "R2",
    r1Cov: 15,
    r1Sero: "DENV3",
    r2Mode: "rate", // "rate" | "share"
    r2OnlyLima: false,
    r2GravAge: false,
    r3Metric: "hosp", // "hosp" | "vcd"
    a1View: "lima43", // "lima43" | "excluded" | "reunis_only"
  };

  const ttEl = document.getElementById("ev-tooltip");
  const toastEl = document.getElementById("ev-toast");
  let toastTimer = null;

  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.add("hidden"), 2400);
  }

  function showTip(html, ev) {
    ttEl.innerHTML = html;
    ttEl.classList.remove("hidden");
    const x = Math.min(window.innerWidth - 250, ev.clientX + 12);
    const y = Math.min(window.innerHeight - 100, ev.clientY + 12);
    ttEl.style.left = `${Math.max(8, x)}px`;
    ttEl.style.top = `${Math.max(8, y)}px`;
  }
  function hideTip() { ttEl.classList.add("hidden"); }

  function renderHeader() {
    const m = data.meta;
    document.getElementById("ev-cut-chips").innerHTML = `
      <span class="ev-chip">DGE: ${esc(m.dge_cut)}</span>
      <span class="ev-chip">REUNIS: ${esc(m.reunis_cut)}</span>
      <span class="ev-chip">Actualizado: ${esc(m.updated_at)}</span>
      <span class="ev-chip">v${esc(m.version)}</span>
    `;
  }

  function renderBoard() {
    const legend = data.meta.status_legend || {};
    const visible = TUERCAS.filter((t) => state.lens === "all" || t.lens === state.lens);
    const board = document.getElementById("ev-tuercas-board");
    board.innerHTML = visible.map((t) => `
      <button type="button" class="ev-tile ${t.id === state.focusId ? "is-focus" : ""}" data-jump="${t.id}">
        <div class="ev-tile-top">
          <span class="ev-tile-code">${t.id}</span>
          <span class="st-pill st-${t.status}">${esc(legend[t.status] || t.status)}</span>
        </div>
        <span class="ev-tile-title">${esc(t.title)}</span>
      </button>
    `).join("");

    board.querySelectorAll("[data-jump]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.focusId = btn.dataset.jump;
        history.replaceState(null, "", `#tuerca-${state.focusId}`);
        renderBoard();
        if (state.mode === "focus") renderTuercas();
        const card = document.getElementById(`tuerca-${state.focusId}`);
        if (card) card.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });
  }

  function renderLimaConfusion() {
    const lo = data.lima_outcomes;
    document.getElementById("ev-lima-confusion").innerHTML = `
      <h3>La confusión fundacional en Lima Metropolitana (Rt = ${lo.incidencia.rt_se48.toFixed(2)})</h3>
      <p class="ev-confusion-sub">Tres resultados ciudadanos distintos que suelen mezclarse en un mismo anuncio — y qué palanca SÍ mueve cada uno.</p>
      <div class="ev-conf-grid">
        <div class="ev-conf-card">
          <h4>1. ${esc(lo.incidencia.label)}</h4>
          <span class="ev-conf-verdict">${esc(lo.incidencia.verdict)}</span>
          <p>${esc(lo.incidencia.summary)}</p>
        </div>
        <div class="ev-conf-card">
          <h4>2. ${esc(lo.hospitalizacion.label)}</h4>
          <span class="ev-conf-verdict">${esc(lo.hospitalizacion.verdict)}</span>
          <p>${esc(lo.hospitalizacion.summary || `En Lima, ${lo.hospitalizacion.a971_outside_6_20_pct}% de A97.1 y ${lo.hospitalizacion.a972_outside_6_20_pct}% de A97.2 ocurren fuera de 6–20 años.`)}</p>
        </div>
        <div class="ev-conf-card">
          <h4>3. ${esc(lo.letalidad.label)}</h4>
          <span class="ev-conf-verdict">${esc(lo.letalidad.verdict)}</span>
          <p>${esc(lo.letalidad.summary || `${lo.letalidad.a972_60plus_pct ?? 29.7}% del dengue grave (A97.2) se concentra en adultos de 60+ años; salvar vidas depende de UVICLIN, triaje temprano e hidratación.`)}</p>
        </div>
      </div>
    `;
  }

  /* ---- Widgets Interactivos (R1..G4) ---- */

  function widgetR1() {
    const fDem = 0.219; // fracción 6–20a Lima
    const veHosp = state.r1Sero === "DENV3" ? 0.148 : 0.675; // 20% seropos * 74% (2 dosis) o Ranzani 1d D1/D2
    const redObj = state.r1Cov * veHosp;
    const redPob = redObj * fDem;
    return `
      <div class="t-widget">
        <div class="w-svg-head">
          <span>Calculadora de los 4 filtros multiplicativos (Lima Metro)</span>
          <a href="./" class="ev-muted" style="font-weight:700">Abrir Simulador TAK-003 en el Mapa →</a>
        </div>
        <div class="w-row-2">
          <div>
            <div style="display:flex;justify-content:space-between;font-size:11.5px;margin-bottom:4px">
              <label for="r1-cov">Cobertura efectiva nueva (6–20a)</label>
              <strong id="r1-cov-out">${state.r1Cov}%</strong>
            </div>
            <input id="r1-cov" type="range" min="5" max="25" step="1" value="${state.r1Cov}" style="width:100%" />
          </div>
          <div class="w-subtabs">
            <button type="button" class="w-stab ${state.r1Sero === "DENV3" ? "active" : ""}" data-r1-sero="DENV3">Predominio DENV-3</button>
            <button type="button" class="w-stab ${state.r1Sero === "DENV12" ? "active" : ""}" data-r1-sero="DENV12">Predominio DENV-1/2</button>
          </div>
        </div>
        <div id="r1-kpis" class="w-kpis">
          <div class="w-kpi"><span class="w-kpi-l">Filtro 1 · Fracción 6–20a</span><span class="w-kpi-v">21.9%</span><span class="w-kpi-s">78.1% fuera de cohorte</span></div>
          <div class="w-kpi"><span class="w-kpi-l">Filtro 2 · VE efectiva</span><span class="w-kpi-v">${(veHosp * 100).toFixed(1)}%</span><span class="w-kpi-s">${state.r1Sero === "DENV3" ? "20% seropos × 74%" : "1 dosis D1/D2 (Ranzani)"}</span></div>
          <div class="w-kpi"><span class="w-kpi-l">Filtro 3 · Alivio 6–20a</span><span class="w-kpi-v" style="color:var(--blue)">−${redObj.toFixed(1)}%</span><span class="w-kpi-s">Sobre cohorte objetivo</span></div>
          <div class="w-kpi"><span class="w-kpi-l">Filtro 4 · Alivio total Lima</span><span class="w-kpi-v" style="color:var(--red)">−${redPob.toFixed(2)}%</span><span class="w-kpi-s">Hosp. verano 2027</span></div>
        </div>
      </div>
    `;
  }

  function svgSeverityByAge() {
    const bins = data.severity_by_age.PERU;
    const lima = data.severity_by_age.LIMA;
    const selva = data.severity_by_age.SELVA;
    const field = state.r2Mode === "rate" ? "p_grave_pct" : "share_grave_pct";
    const W = 460, H = 200, P = { t: 16, r: 12, b: 30, l: 38 };
    const iW = W - P.l - P.r, iH = H - P.t - P.b;
    const maxY = Math.max(1, ...bins.map((r) => r[field]), ...lima.map((r) => r[field]), ...selva.map((r) => r[field])) * 1.1;
    const xOf = (i) => P.l + (i / (bins.length - 1)) * iW;
    const yOf = (v) => P.t + iH - (v / maxY) * iH;
    const poly = (arr, col) => `<polyline points="${arr.map((r, i) => `${xOf(i).toFixed(1)},${yOf(r[field]).toFixed(1)}`).join(" ")}" fill="none" stroke="${col}" stroke-width="2.1" stroke-linejoin="round"/>`;
    const bandX1 = xOf(1), bandX2 = xOf(4); // aprox 5–20 años
    const dots = bins.map((r, i) => `<circle class="sev-pt" cx="${xOf(i).toFixed(1)}" cy="${yOf(r[field]).toFixed(1)}" r="4" fill="transparent" data-tip="<strong>${esc(r.bin)} años</strong><br>Perú: ${r[field].toFixed(2)}% · Lima: ${lima[i][field].toFixed(2)}% · Selva: ${selva[i][field].toFixed(2)}%"/>`).join("");
    return `
      <svg class="w-svg" viewBox="0 0 ${W} ${H}">
        <rect x="${bandX1.toFixed(1)}" y="${P.t}" width="${(bandX2 - bandX1).toFixed(1)}" height="${iH}" fill="rgba(37,99,235,0.10)"/>
        <text x="${((bandX1 + bandX2) / 2).toFixed(1)}" y="${P.t + 11}" text-anchor="middle" font-size="8.5" fill="var(--blue)" font-weight="700">6–20a</text>
        ${[0, 0.5, 1].map((f) => `<line x1="${P.l}" y1="${(P.t + iH - f * iH).toFixed(1)}" x2="${W - P.r}" y2="${(P.t + iH - f * iH).toFixed(1)}" stroke="var(--border)" stroke-dasharray="2 3"/><text x="${P.l - 4}" y="${(P.t + iH - f * iH + 3).toFixed(1)}" text-anchor="end" font-size="8.5" fill="var(--muted)">${(maxY * f).toFixed(1)}%</text>`).join("")}
        ${poly(bins, "#475569")}${poly(lima, "#dc2626")}${poly(selva, "#059669")}
        ${dots}
        ${[0, 4, 8, 12, 16].map((i) => `<text x="${xOf(i).toFixed(1)}" y="${H - 8}" text-anchor="middle" font-size="8.5" fill="var(--muted)">${esc(bins[i].bin)}</text>`).join("")}
      </svg>`;
  }

  function svgAgeScatter() {
    const pts = data.age_profiles.filter((p) => !state.r2OnlyLima || p.group.toLowerCase().includes("lima"));
    const W = 460, H = 206, P = { t: 16, r: 16, b: 30, l: 42 };
    const iW = W - P.l - P.r, iH = H - P.t - P.b;
    const xField = state.r2GravAge ? "mean_grav" : "med_all";
    const valid = pts.filter((p) => Number.isFinite(p[xField]));
    const minX = state.r2GravAge ? 15 : 12;
    const maxX = state.r2GravAge ? 72 : 45;
    const xOf = (v) => P.l + (Math.max(minX, Math.min(maxX, v)) - minX) / (maxX - minX) * iW;
    const yOf = (v) => P.t + iH - (Math.max(0, Math.min(80, v)) / 80) * iH;
    const colOf = (g) => g.includes("Selva") ? "#059669" : g.includes("Lima") ? "#dc2626" : "#d97706";
    // Offsets manuales explícitos para cero solapamiento en ambos modos
    const offsets = state.r2GravAge
      ? {
          Yurimaguas: [7, -6, "start"], Iquitos: [7, 11, "start"], SJL: [7, 4, "start"],
          Comas: [-7, -7, "end"], Chiclayo: [7, 11, "start"], Ate: [0, -9, "middle"],
          Chimbote: [-7, 4, "end"], Piura: [-7, 12, "end"],
        }
      : {
          Yurimaguas: [7, 11, "start"], Iquitos: [7, -4, "start"], SJL: [-7, 12, "end"],
          Comas: [7, -7, "start"], Chiclayo: [7, 4, "start"], Ate: [-7, -8, "end"],
          Chimbote: [-7, 12, "end"], Surco: [-7, -7, "end"], "San Isidro": [-7, -6, "end"],
        };
    return `
      <svg class="w-svg" viewBox="0 0 ${W} ${H}">
        ${[0, 20, 40, 60, 80].map((v) => `<line x1="${P.l}" y1="${yOf(v).toFixed(1)}" x2="${W - P.r}" y2="${yOf(v).toFixed(1)}" stroke="var(--border)" stroke-dasharray="2 3"/><text x="${P.l - 5}" y="${(yOf(v) + 3).toFixed(1)}" text-anchor="end" font-size="8.5" fill="var(--muted)">${v}%</text>`).join("")}
        ${valid.map((p) => {
          const cx = xOf(p[xField]), cy = yOf(p.pct_u20_sev);
          const shortName = p.name.replace("Santiago de ", "").replace("S. J. de Lurigancho", "SJL");
          const off = offsets[shortName] || offsets[p.name];
          const lbl = off ? `<text x="${(cx + off[0]).toFixed(1)}" y="${(cy + off[1]).toFixed(1)}" text-anchor="${off[2]}" font-size="8" font-weight="700" fill="var(--text)">${esc(shortName)}</text>` : "";
          return `<circle class="sev-pt" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${p.reunis ? 5.5 : 4}" fill="${colOf(p.group)}" fill-opacity="0.82" stroke="${p.reunis ? "var(--text)" : "none"}" stroke-width="1.2" data-tip="<strong>${esc(p.name)}</strong> (${esc(p.group)})<br>${state.r2GravAge ? "Edad prom. grave" : "Mediana edad"}: <b>${p[xField]}a</b><br>% alarma+grave ≤20a: <b>${p.pct_u20_sev}%</b><br>${p.reunis ? "En REUNIS" : "Sin vac. REUNIS"}"/>${lbl}`;
        }).join("")}
        <text x="${(P.l + iW / 2).toFixed(1)}" y="${H - 6}" text-anchor="middle" font-size="8.5" fill="var(--muted)">${state.r2GravAge ? "Edad promedio en Dengue Grave A97.2 (años)" : "Edad mediana de casos (años)"}</text>
      </svg>`;
  }

  function widgetR2() {
    return `
      <div class="t-widget">
        <div class="w-row-2">
          <div class="w-svg-box">
            <div class="w-svg-head">
              <span>${state.r2Mode === "rate" ? "P(Dengue grave A97.2 | caso)" : "% de carga grave por edad"}</span>
              <div class="w-subtabs">
                <button type="button" class="w-stab ${state.r2Mode === "rate" ? "active" : ""}" data-r2-mode="rate">Tasa</button>
                <button type="button" class="w-stab ${state.r2Mode === "share" ? "active" : ""}" data-r2-mode="share">% Carga</button>
              </div>
            </div>
            <div id="r2-sev-svg">${svgSeverityByAge()}</div>
            <div class="ev-muted" style="margin-top:4px">Gris: Perú · Rojo: Lima · Verde: Selva (n = ${nf.format(data.meta.severity_total_n)})</div>
          </div>
          <div class="w-svg-box">
            <div class="w-svg-head">
              <span>«Las epidemias no son las mismas»</span>
              <div class="w-subtabs" style="gap:8px;font-size:10.5px;font-weight:600">
                <label style="cursor:pointer"><input type="checkbox" id="r2-lima-chk" ${state.r2OnlyLima ? "checked" : ""}/> Solo Lima</label>
                <label style="cursor:pointer"><input type="checkbox" id="r2-grav-chk" ${state.r2GravAge ? "checked" : ""}/> Edad A97.2</label>
              </div>
            </div>
            <div id="r2-scat-svg">${svgAgeScatter()}</div>
            <div class="ev-muted" style="margin-top:4px">Verde: Selva · Ámbar: Costa · Rojo: Lima · Borde negro: en REUNIS</div>
          </div>
        </div>
        <div class="r2-highlights">
          <div class="r2-hcard c1"><strong>1 · Salto de 25–40 años en Dengue Grave</strong><span>Selva (19–24a) vs. Costa y Lima (38–66a): 79.5% de graves en Lima ocurren fuera de 6–20a.</span></div>
          <div class="r2-hcard c2"><strong>2 · Dos Limas (13 años) y ninguna es Iquitos</strong><span>Pachacámac/SJL (29–30a) vs. Surco/Miraflores/San Isidro (39–42a; 15.8–25% severos ≤20a).</span></div>
          <div class="r2-hcard c3"><strong>3 · La ironía de Yurimaguas</strong><span>13,365 casos (2020–25), 6/6 años y el grave más joven del país (19.4a) — <b>excluido de REUNIS</b>.</span></div>
        </div>
        <div style="display:flex;justify-content:flex-end">
          <a href="img/las_epidemias_no_son_las_mismas_2026.png" download="las_epidemias_no_son_las_mismas_2026.png" class="ev-btn ev-btn-primary" style="text-decoration:none">Descargar lámina PNG (alta res. 3200×2040)</a>
        </div>
      </div>`;
  }

  function widgetR3() {
    const m = data.tak003_matrix.tides_54m;
    const isH = state.r3Metric === "hosp";
    const fmt = (v, ns) => v === null || v === undefined ? "NP" : `${v.toFixed(1)}%${ns ? " (NS)" : ""}`;
    return `
      <div class="t-widget">
        <div class="w-svg-head">
          <span>Matriz verificada TAK-003 (DEN-301 / TIDES 54m)</span>
          <div class="w-subtabs">
            <button type="button" class="w-stab ${isH ? "active" : ""}" data-r3-m="hosp">Hospitalización</button>
            <button type="button" class="w-stab ${!isH ? "active" : ""}" data-r3-m="vcd">Sintomático (VCD)</button>
          </div>
        </div>
        <div class="w-table-wrap" style="max-height:none">
          <table class="w-table">
            <thead><tr><th>Serotipo</th><th>Seropositivo (2d)</th><th>Seronegativo (2d)</th><th>1.ª dosis (14–89d)</th></tr></thead>
            <tbody>
              ${Object.entries(m).map(([s, v]) => {
                const pv = isH ? v.pos_hosp : v.pos_vcd;
                const nv = isH ? v.neg_hosp : v.neg_vcd;
                const d1 = s === "DENV-1" || s === "DENV-2" ? (isH ? data.tak003_matrix.dose_1.d1_d2_hosp : data.tak003_matrix.dose_1.d1_d2_vcd) : (s === "DENV-3" ? 0 : null);
                const bad = s === "DENV-3" || s === "DENV-4";
                return `<tr>
                  <td><strong>${s}</strong></td>
                  <td>${fmt(pv, false)}</td>
                  <td style="color:${bad ? "var(--red)" : "inherit"};font-weight:${bad ? 700 : 500}">${fmt(nv, v.neg_ns)}</td>
                  <td>${d1 === null ? "NP" : `${d1.toFixed(1)}%${s === "DENV-3" ? " (no dem.)" : ""}`}</td>
                </tr>`;
              }).join("")}
            </tbody>
          </table>
        </div>
      </div>`;
  }

  function widgetA1() {
    const cr = data.criteria_replica;
    const rows = state.a1View === "lima43"
      ? cr.lima_summary.rows.map((r) => `<tr><td><strong>${esc(r.dist)}</strong></td><td>${r.yrs}/6</td><td>${nf.format(r.c24_26)}</td><td>${r.p ? "Sí" : "No"}</td><td>${r.p80 ? "Sí" : "No"}</td><td style="font-weight:700;color:${r.r88 ? "var(--green)" : "var(--red)"}">${r.r88 ? "REUNIS" : "Excluido"}</td></tr>`).join("")
      : (state.a1View === "excluded" ? cr.excluded_top : cr.reunis_only_top).map((r) => `<tr><td><strong>${esc(r.dist)}</strong> <span class="ev-muted">${esc(r.dep)}</span></td><td>${r.yrs}/6</td><td>${nf.format(r.c24_26)}</td><td>${nf.format(r.c26)}</td><td colspan="2" class="ev-muted">${esc(r.why)}</td></tr>`).join("");

    return `
      <div class="t-widget">
        <div class="w-svg-head">
          <span>Réplica empírica criterios CDC 2020–2026 vs. REUNIS (88)</span>
          <div class="w-subtabs">
            <button type="button" class="w-stab ${state.a1View === "lima43" ? "active" : ""}" data-a1-v="lima43">Lima Metro (${cr.lima_summary.total_lima43})</button>
            <button type="button" class="w-stab ${state.a1View === "excluded" ? "active" : ""}" data-a1-v="excluded">Excluidos que cumplen (${cr.excluded_top.length})</button>
            <button type="button" class="w-stab ${state.a1View === "reunis_only" ? "active" : ""}" data-a1-v="reunis_only">Solo REUNIS (${cr.reunis_only_top.length})</button>
          </div>
        </div>
        <div class="w-table-wrap">
          <table class="w-table">
            <thead><tr><th>Distrito</th><th>Años</th><th>2024–26</th><th>${state.a1View === "lima43" ? "Persist." : "2026"}</th><th colspan="2">${state.a1View === "lima43" ? "Pareto / Estado" : "Motivo"}</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
        <div class="ev-muted">Sensibilidad Q1/P50/Q5: ${cr.variants.map((v) => `<strong>${esc(v.label)}</strong> → F1 ${v.f1}% (TP ${v.tp}/FP ${v.fp}/FN ${v.fn})`).join(" · ")}</div>
      </div>`;
  }

  function widgetA2() {
    const rl = data.reunis_live;
    const nat = rl.national;
    const rows = rl.daily_total;
    const W = 540, H = 155, P = { t: 14, r: 10, b: 22, l: 38 };
    const iW = W - P.l - P.r, iH = H - P.t - P.b;
    const maxV = Math.max(100, ...rows.map((r) => r[1])) * 1.1;
    const sw = iW / rows.length;
    return `
      <div class="t-widget">
        <div class="w-kpis">
          <div class="w-kpi"><span class="w-kpi-l">Brecha D2 neta</span><span class="w-kpi-v" style="color:var(--red)">${nf.format(nat.brecha_d2_neta)}</span><span class="w-kpi-s">Vencidas 3m</span></div>
          <div class="w-kpi"><span class="w-kpi-l">Deserción piloto</span><span class="w-kpi-v" style="color:var(--amber)">${rl.pilot_dropout_pct}%</span><span class="w-kpi-s">Loreto: ${rl.loreto_dropout_pct}%</span></div>
          <div class="w-kpi"><span class="w-kpi-l">Ritmo 14d (D1 / D2)</span><span class="w-kpi-v">${Math.round(nat.d1_ritmo_14d)} / ${Math.round(nat.d2_ritmo_14d)}</span><span class="w-kpi-s">Ratio ~8.7:1</span></div>
          <div class="w-kpi"><span class="w-kpi-l">D2 en Lima 43</span><span class="w-kpi-v">0.02%</span><span class="w-kpi-s">${nf.format(rl.lima_metro.vigente_d2)} dosis</span></div>
        </div>
        <div class="w-svg-box">
          <div class="w-svg-head"><span>Curva diaria real REUNIS (138 días · 05/08–20/12/2026)</span><span class="ev-muted">Azul: D1 · Verde: D2</span></div>
          <svg class="w-svg" viewBox="0 0 ${W} ${H}">
            ${rows.map((r, i) => `<rect x="${(P.l + i * sw).toFixed(1)}" y="${(P.t + iH - (r[1] / maxV) * iH).toFixed(1)}" width="${Math.max(1.2, sw - 0.5).toFixed(1)}" height="${((r[1] / maxV) * iH).toFixed(1)}" fill="rgba(37,99,235,0.55)"/><rect x="${(P.l + i * sw).toFixed(1)}" y="${(P.t + iH - (r[2] / maxV) * iH).toFixed(1)}" width="${Math.max(1.2, sw - 0.5).toFixed(1)}" height="${((r[2] / maxV) * iH).toFixed(1)}" fill="rgba(5,150,105,0.85)"/>`).join("")}
            <text x="${P.l}" y="${H - 5}" font-size="8.5" fill="var(--muted)">05 ago</text>
            <text x="${W - P.r}" y="${H - 5}" text-anchor="end" font-size="8.5" fill="var(--muted)">20 dic</text>
          </svg>
        </div>
      </div>`;
  }

  function widgetA3() {
    const q = data.reunis_live.national.stock_quiebre_regiones || [];
    const sch = data.fiscal.lote_dic_doses / 2;
    const pctLima = (sch / data.reunis_live.lima_metro.pob_6_20_total_43) * 100;
    return `
      <div class="t-widget">
        <div class="w-svg-head"><span>Regiones en riesgo de quiebre antes del 15/01/2027</span><span class="ev-muted">Stock est.: ${nf.format(data.reunis_live.national.stock_estimado)}</span></div>
        <div class="w-kpis" style="grid-template-columns:repeat(${Math.min(5, q.length)},minmax(0,1fr))">
          ${q.map((r) => `<div class="w-kpi" style="border-color:var(--red)"><span class="w-kpi-l">${esc(r.region_minsa)}</span><span class="w-kpi-v" style="font-size:14px;color:var(--red)">${esc(r.primer_faltante.slice(5))}</span><span class="w-kpi-s">1er faltante</span></div>`).join("")}
        </div>
        <div style="font-size:12px">
          <div style="display:flex;justify-content:space-between;margin-bottom:4px"><span>Dilución del lote dic. (<strong>350,000 dosis</strong> = <strong>${nf.format(sch)}</strong> esquemas 2d) vs. <strong>2.07 M</strong> pob. 6–20a Lima</span><strong>${pctLima.toFixed(1)}%</strong></div>
          <div class="ev-bar-track"><div class="ev-bar-fill" style="width:${pctLima.toFixed(1)}%;background:var(--amber)"></div></div>
        </div>
      </div>`;
  }

  function widgetG1() {
    return `
      <div class="t-widget">
        <div class="ev-silo-grid">
          ${["NOTIWEB (CDC)", "HISMINSA (Vacunas)", "SUSALUD (Hosp.)", "SINADEF (Defunc.)", "NETLAB (INS Serotipos)", "PGH / MIDIS (Hogares)"].map((s) => `<div class="ev-silo"><strong>${s}</strong><span class="ev-muted">Hoy en silo aislado</span></div>`).join("")}
        </div>
        <div class="ev-hub">↓ Llave hash criptográfica (DNI seudonimizado · Ley N.° 29733) ↓<br>Tablero nominal interoperable: residencia real · D1→D2 · efectividad · focalización</div>
      </div>`;
  }

  function widgetG2() {
    const f = data.fiscal;
    return `
      <div class="t-widget">
        <div class="w-kpis">
          <div class="w-kpi"><span class="w-kpi-l">RM 1034 (OPS/OMS)</span><span class="w-kpi-v">S/ ${(f.rm1034_soles / 1e6).toFixed(1)}M</span><span class="w-kpi-s">${nf.format(f.rm1034_doses)} dosis</span></div>
          <div class="w-kpi"><span class="w-kpi-l">Costo por dosis</span><span class="w-kpi-v">S/ ${f.soles_per_dose.toFixed(2)}</span><span class="w-kpi-s">Solo biológico</span></div>
          <div class="w-kpi"><span class="w-kpi-l">Costo por esquema (2d)</span><span class="w-kpi-v">S/ ${f.soles_per_schedule.toFixed(2)}</span><span class="w-kpi-s">Sin logística/RRHH</span></div>
          <div class="w-kpi"><span class="w-kpi-l">Repelente espacial (Iquitos)</span><span class="w-kpi-v" style="color:var(--green)">~${f.astete_2025_spatial_repellent_ve}% VE</span><span class="w-kpi-s">Astete et al. 2025 (JID)</span></div>
        </div>
        <div class="ev-muted">${esc(f.note)}</div>
      </div>`;
  }

  function widgetG3() {
    return `
      <div class="t-widget">
        <div class="w-table-wrap" style="max-height:none">
          <table class="w-table">
            <thead><tr><th>Pilar</th><th>Horizonte</th><th>Problema actual</th><th>Acción operativa</th></tr></thead>
            <tbody>
              ${data.data_pillars.map((p) => `<tr><td><strong>${esc(p.title)}</strong></td><td><span class="ev-chip">${esc(p.horizon)}</span></td><td style="text-align:left">${esc(p.problem)}</td><td style="text-align:left">${esc(p.action)}</td></tr>`).join("")}
            </tbody>
          </table>
        </div>
      </div>`;
  }

  function widgetG4() {
    const tr = data.transparency;
    return `
      <div class="t-widget">
        <div class="w-svg-head"><span>4 expedientes verificados no publicados en gob.pe</span><button type="button" class="ev-btn ev-btn-primary" id="ev-copy-foia">Copiar texto para Mesa de Partes</button></div>
        <div style="display:flex;flex-wrap:wrap;gap:6px">${tr.expedientes.map((e) => `<span class="ev-chip">${esc(e)}</span>`).join("")}</div>
        <textarea id="ev-foia-text" class="ev-textarea" readonly>${esc(tr.short_text)}</textarea>
        <div class="ev-muted">Documento completo con los 5 pedidos: <code>${esc(tr.doc_path)}</code> · Plazo legal: 10 días hábiles (TUO Ley N.° 27806).</div>
      </div>`;
  }

  const WIDGET_MAP = { R1: widgetR1, R2: widgetR2, R3: widgetR3, A1: widgetA1, A2: widgetA2, A3: widgetA3, G1: widgetG1, G2: widgetG2, G3: widgetG3, G4: widgetG4 };

  function renderTuercas() {
    const legend = data.meta.status_legend || {};
    const list = TUERCAS.filter((t) => (state.lens === "all" || t.lens === state.lens) && (state.mode === "all" || t.id === state.focusId));
    const el = document.getElementById("ev-tuercas-list");
    el.innerHTML = list.map((t) => `
      <article id="tuerca-${t.id}" class="ev-tuerca lens-${t.lens}">
        <div class="t-head">
          <div class="t-head-left">
            <div class="t-badges">
              <span class="t-code ${t.lens}">${t.id}</span>
              <span class="ev-chip">${LENS_META[t.lens].label}</span>
              <span class="st-pill st-${t.status}">${esc(legend[t.status] || t.status)}</span>
              <span class="t-date">Act. ${t.updated}</span>
            </div>
            <h3>${esc(t.title)}</h3>
          </div>
          <button type="button" class="t-copy-btn" data-copy-link="${t.id}">Copiar enlace</button>
        </div>

        <div class="t-qa-grid">
          <div class="t-box"><strong>La pregunta real del decisor</strong>${esc(t.q)}</div>
          <div class="t-box"><strong>Argumento razonable de la autoridad (steelman)</strong>${esc(t.steelman)}</div>
        </div>

        <div class="t-voices" data-voices="${t.id}">
          <div class="t-voice-tabs">
            ${VOICES.map(([vk, vl], idx) => `<button type="button" class="t-vtab ${idx === 0 ? "active" : ""}" data-vk="${vk}">${vl}</button>`).join("")}
          </div>
          <div class="t-voice-body">${esc(t.voices.decisor)}</div>
        </div>

        ${WIDGET_MAP[t.id]()}

        <div class="t-adjust"><strong>Ajuste práctico propuesto (sin paralizar la política):</strong> ${esc(t.adjust)}</div>
      </article>
    `).join("");

    // Bind tabs de 6 voces
    el.querySelectorAll(".t-voices").forEach((box) => {
      const tid = box.dataset.voices;
      const tObj = TUERCAS.find((x) => x.id === tid);
      const body = box.querySelector(".t-voice-body");
      box.querySelectorAll(".t-vtab").forEach((btn) => {
        btn.addEventListener("click", () => {
          box.querySelectorAll(".t-vtab").forEach((b) => b.classList.remove("active"));
          btn.classList.add("active");
          body.textContent = tObj.voices[btn.dataset.vk] || "";
        });
      });
    });

    // Bind copy permalink
    el.querySelectorAll("[data-copy-link]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const url = `${location.origin}${location.pathname}#tuerca-${btn.dataset.copyLink}`;
        navigator.clipboard?.writeText(url).catch(() => {});
        btn.textContent = "¡Copiado!";
        setTimeout(() => { btn.textContent = "Copiar enlace"; }, 1600);
      });
    });

    // Bind tooltips SVG
    el.querySelectorAll(".sev-pt").forEach((pt) => {
      pt.addEventListener("mousemove", (e) => showTip(pt.dataset.tip, e));
      pt.addEventListener("mouseleave", hideTip);
    });

    // Bind R1
    const r1Cov = document.getElementById("r1-cov");
    if (r1Cov) {
      r1Cov.addEventListener("input", (e) => {
        state.r1Cov = Number(e.target.value);
        const w = r1Cov.closest(".t-widget");
        w.outerHTML = widgetR1();
        bindR1();
      });
    }
    bindR1();

    // Bind R2
    el.querySelectorAll("[data-r2-mode]").forEach((b) => b.addEventListener("click", () => { state.r2Mode = b.dataset.r2Mode; renderTuercas(); }));
    const limaChk = document.getElementById("r2-lima-chk");
    if (limaChk) limaChk.addEventListener("change", (e) => { state.r2OnlyLima = e.target.checked; document.getElementById("r2-scat-svg").innerHTML = svgAgeScatter(); bindTips(); });
    const gravChk = document.getElementById("r2-grav-chk");
    if (gravChk) gravChk.addEventListener("change", (e) => { state.r2GravAge = e.target.checked; document.getElementById("r2-scat-svg").innerHTML = svgAgeScatter(); bindTips(); });

    // Bind R3 & A1
    el.querySelectorAll("[data-r3-m]").forEach((b) => b.addEventListener("click", () => { state.r3Metric = b.dataset.r3M; renderTuercas(); }));
    el.querySelectorAll("[data-a1-v]").forEach((b) => b.addEventListener("click", () => { state.a1View = b.dataset.a1V; renderTuercas(); }));

    // Bind G4 copy
    const copyFoia = document.getElementById("ev-copy-foia");
    if (copyFoia) {
      copyFoia.addEventListener("click", () => {
        const txt = document.getElementById("ev-foia-text")?.value || "";
        navigator.clipboard?.writeText(txt).catch(() => {});
        toast("Texto de solicitud (Ley 27806) copiado al portapapeles.");
      });
    }
  }

  function bindTips() {
    document.querySelectorAll(".sev-pt").forEach((pt) => {
      pt.addEventListener("mousemove", (e) => showTip(pt.dataset.tip, e));
      pt.addEventListener("mouseleave", hideTip);
    });
  }

  function bindR1() {
    const r1Cov = document.getElementById("r1-cov");
    if (r1Cov && !r1Cov.dataset.bound) {
      r1Cov.dataset.bound = "1";
      r1Cov.addEventListener("input", (e) => {
        state.r1Cov = Number(e.target.value);
        document.getElementById("r1-cov-out").textContent = `${state.r1Cov}%`;
        const veHosp = state.r1Sero === "DENV3" ? 0.148 : 0.675;
        const redObj = state.r1Cov * veHosp;
        const redPob = redObj * 0.219;
        document.getElementById("r1-kpis").innerHTML = `
          <div class="w-kpi"><span class="w-kpi-l">Filtro 1 · Fracción 6–20a</span><span class="w-kpi-v">21.9%</span><span class="w-kpi-s">78.1% fuera de cohorte</span></div>
          <div class="w-kpi"><span class="w-kpi-l">Filtro 2 · VE efectiva</span><span class="w-kpi-v">${(veHosp * 100).toFixed(1)}%</span><span class="w-kpi-s">${state.r1Sero === "DENV3" ? "20% seropos × 74%" : "1 dosis D1/D2 (Ranzani)"}</span></div>
          <div class="w-kpi"><span class="w-kpi-l">Filtro 3 · Alivio 6–20a</span><span class="w-kpi-v" style="color:var(--blue)">−${redObj.toFixed(1)}%</span><span class="w-kpi-s">Sobre cohorte objetivo</span></div>
          <div class="w-kpi"><span class="w-kpi-l">Filtro 4 · Alivio total Lima</span><span class="w-kpi-v" style="color:var(--red)">−${redPob.toFixed(2)}%</span><span class="w-kpi-s">Hosp. verano 2027</span></div>
        `;
      });
    }
    document.querySelectorAll("[data-r1-sero]").forEach((b) => {
      if (b.dataset.bound) return;
      b.dataset.bound = "1";
      b.addEventListener("click", () => {
        state.r1Sero = b.dataset.r1Sero;
        renderTuercas();
      });
    });
  }

  function renderFooterSections() {
    document.getElementById("ev-changelog").innerHTML = data.changelog
      .slice().reverse()
      .map((c) => `<div class="ev-tl-item"><span class="ev-tl-date">${esc(c.date)}</span><span class="ev-tl-tag">${esc(c.tag)}</span><span>${esc(c.text)}</span></div>`)
      .join("");
    document.getElementById("ev-refs-list").innerHTML = data.references
      .map((r) => `<li><a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">${esc(r.label)}</a></li>`)
      .join("");
  }

  function bindGlobal() {
    document.getElementById("ev-theme-btn").addEventListener("click", (e) => {
      const cur = document.documentElement.getAttribute("data-theme") || "light";
      const next = cur === "light" ? "dark" : "light";
      document.documentElement.setAttribute("data-theme", next);
      e.target.textContent = next === "light" ? "Oscuro" : "Claro";
    });
    document.getElementById("ev-print-btn").addEventListener("click", () => window.print());

    document.querySelectorAll("[data-lens]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.lens = btn.dataset.lens;
        document.querySelectorAll("[data-lens]").forEach((b) => b.classList.toggle("active", b.dataset.lens === state.lens));
        renderBoard();
        renderTuercas();
      });
    });
    document.getElementById("ev-mode-all").addEventListener("click", () => {
      state.mode = "all";
      document.getElementById("ev-mode-all").classList.add("active");
      document.getElementById("ev-mode-focus").classList.remove("active");
      renderTuercas();
    });
    document.getElementById("ev-mode-focus").addEventListener("click", () => {
      state.mode = "focus";
      document.getElementById("ev-mode-focus").classList.add("active");
      document.getElementById("ev-mode-all").classList.remove("active");
      renderTuercas();
    });
  }

  async function init() {
    const res = await fetch("data/policy_eval_2026.json?v=20261222b");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    data = await res.json();
    state.focusId = data.meta.default_focus || "R2";

    const hashMatch = location.hash.match(/^#tuerca-([RAG]\d)$/i);
    if (hashMatch && TUERCAS.some((t) => t.id === hashMatch[1].toUpperCase())) {
      state.focusId = hashMatch[1].toUpperCase();
    }

    renderHeader();
    renderBoard();
    renderLimaConfusion();
    renderTuercas();
    renderFooterSections();
    bindGlobal();

    if (hashMatch) {
      setTimeout(() => document.getElementById(`tuerca-${state.focusId}`)?.scrollIntoView({ behavior: "smooth" }), 120);
    }
  }

  init().catch((err) => {
    console.error("[Evaluacion]", err);
    document.getElementById("ev-tuercas-list").innerHTML = `<div class="ev-panel">Error cargando datos: ${esc(err.message)}</div>`;
  });
})();
