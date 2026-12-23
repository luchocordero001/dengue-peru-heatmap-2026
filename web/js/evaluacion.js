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
    r2PanelA: "grav", // "grav" | "rate" | "share"
    r2OnlyLima: false,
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

  /* ---- Tuerca R2 · Visualización editorial interactiva (portada del PNG 3200×2040) ---- */
  const R2_PANEL_A_UBIGEOS = [
    ["160201", "Yurimaguas", true],
    ["160108", "Punchana", false],
    ["160113", "San Juan Bautista", false],
    ["160101", "Iquitos", false],
    ["220901", "Tarapoto", false],
    ["250101", "Callería", false],
    ["240101", "Tumbes", false],
    ["150132", "S. J. de Lurigancho", false],
    ["130101", "Trujillo", false],
    ["150125", "Puente Piedra", false],
    ["150110", "Comas", false],
    ["200101", "Piura", false],
    ["140101", "Chiclayo", false],
    ["150103", "Ate", false],
    ["021801", "Chimbote", false],
  ];

  const R2_PANEL_B_LABELS = [
    ["160108", "Punchana (16a)", 12, 2, "start"],
    ["160113", "S. J. Bautista (16a)", 14, 17, "start"],
    ["160101", "Iquitos (17a · 67.5%)", 12, 3, "start"],
    ["160201", "Yurimaguas (20a · sin vac.)", 12, 4, "start"],
    ["250101", "Callería (21a)", 12, 4, "start"],
    ["220901", "Tarapoto (22a)", 11, 3, "start"],
    ["240101", "Tumbes (26a)", -12, 16, "end"],
    ["150123", "Pachacámac (29a)", -18, -28, "end"],
    ["150132", "SJL (30a)", -16, 36, "end"],
    ["150110", "Comas (32a)", 28, -28, "start"],
    ["200101", "Piura (33a)", 58, -27, "start"],
    ["140101", "Chiclayo (35a)", 20, -16, "start"],
    ["021801", "Chimbote (34a)", -12, 32, "end"],
    ["150140", "Surco (39a)", 0, -17, "middle"],
    ["150122", "Miraflores (41.5a)", 4, 18, "middle"],
    ["150131", "San Isidro (42a · 15.8%)", -12, 4, "end"],
  ];

  const R2_LIMA_LABELS = [
    ["150123", "Pachacámac (29a)", 0, 21, "middle"],
    ["150125", "P. Piedra (30a)", -11, -2, "end"],
    ["150106", "Carabayllo (31a)", 12, 4, "start"],
    ["150132", "SJL (30a)", -12, -2, "end"],
    ["150103", "Ate (30a)", -12, 14, "end"],
    ["150133", "S. J. Miraflores (31a)", -12, 16, "end"],
    ["150110", "Comas (32a)", 16, -15, "start"],
    ["150128", "Rímac (33a)", 12, 4, "start"],
    ["150117", "Los Olivos (34a)", 12, -4, "start"],
    ["150108", "Chorrillos (34a)", 11, 15, "start"],
    ["150130", "San Borja (37a)", -11, -10, "end"],
    ["150113", "Jesús María (37a)", -11, 14, "end"],
    ["150140", "Surco (39a)", 0, -15, "middle"],
    ["150122", "Miraflores (41.5a)", 4, 17, "middle"],
    ["150131", "San Isidro (42a · 15.8%)", -12, 4, "end"],
  ];

  function r2Color(group) {
    const g = String(group || "").toLowerCase();
    if (g.includes("selva")) return "var(--ed-selva)";
    if (g.includes("lima")) return "var(--ed-lima)";
    return "var(--ed-costa)";
  }

  function r2DistrictTip(p) {
    const gravTxt = Number.isFinite(p.mean_grav)
      ? `<b>${p.mean_grav.toFixed(1)}a</b> prom. (med. ${p.med_grav != null ? p.med_grav.toFixed(1) + "a" : "—"}, n=${nf.format(p.n_grav)})`
      : "sin casos A97.2 en 2020–25";
    const status = p.reunis
      ? `<span style="color:#34d399;font-weight:700">● En REUNIS (88 dist.)</span>`
      : `<span style="color:#f87171;font-weight:700">○ Excluido de REUNIS</span>`;
    return [
      `<strong style="font-size:12.5px">${esc(p.name)}</strong> <span style="opacity:.75">(${esc(p.group)})</span>`,
      status,
      `Casos 2020–25: <b>${nf.format(p.n_all)}</b>`,
      `Edad med. / prom.: <b>${p.med_all}a</b> / ${p.mean_all.toFixed(1)}a`,
      `Alarma+grave ≤20a: <b>${p.pct_u20_sev.toFixed(1)}%</b> (${nf.format(p.n_sev)} casos)`,
      `Dengue grave A97.2: ${gravTxt}`,
    ].join("<br>");
  }

  function svgR2Lollipop() {
    const byUbi = Object.fromEntries(data.age_profiles.map((r) => [r.ubigeo, r]));
    const W = 706, H = 460, P = { t: 28, r: 48, b: 40, l: 158 };
    const iW = W - P.l - P.r, iH = H - P.t - P.b;
    const maxX = 75.0;
    const xOf = (v) => P.l + (v / maxX) * iW;
    const n = R2_PANEL_A_UBIGEOS.length;
    const stepY = iH / n;

    const grid = [0, 20, 40, 60].map((t) => {
      const tx = xOf(t).toFixed(1);
      return `<line x1="${tx}" y1="${P.t}" x2="${tx}" y2="${P.t + iH}" stroke="var(--ed-grid)" stroke-width="1"/>` +
        `<text x="${tx}" y="${P.t + iH + 19}" text-anchor="middle" font-size="11.5" fill="var(--ed-ink-muted)">${t}a</text>`;
    }).join("");

    const rows = R2_PANEL_A_UBIGEOS.map(([ubi, label, isYuri], idx) => {
      const r = byUbi[ubi];
      if (!r || !Number.isFinite(r.mean_grav)) return "";
      const val = Number(r.mean_grav);
      const cy = P.t + stepY * idx + stepY / 2;
      const col = r2Color(r.group);
      const x2 = xOf(val);
      const barH = isYuri ? 15.5 : 13;
      const tip = esc(r2DistrictTip(r));
      const badge = isYuri
        ? `<text x="${(x2 + 11).toFixed(1)}" y="${(cy + 4).toFixed(1)}" font-size="12" font-weight="800" fill="var(--ed-yuri-fg)">${val.toFixed(1)}a</text>` +
          `<rect x="${(x2 + 52).toFixed(1)}" y="${(cy - 9.5).toFixed(1)}" width="154" height="19" rx="9.5" fill="var(--ed-yuri-bg)" stroke="var(--ed-lima)" stroke-width="1.2"/>` +
          `<text x="${(x2 + 129).toFixed(1)}" y="${(cy + 3.5).toFixed(1)}" text-anchor="middle" font-size="9.8" font-weight="800" fill="var(--ed-yuri-fg)">EXCLUIDO DE REUNIS</text>`
        : `<text x="${(x2 + 9).toFixed(1)}" y="${(cy + 4).toFixed(1)}" font-size="11.5" font-weight="700" fill="var(--ed-ink)">${val.toFixed(1)}a</text>`;
      return `<g class="r2-row" data-ubi="${ubi}" data-tip="${tip}" tabindex="0" role="img" aria-label="${esc(label)}: ${val.toFixed(1)} años">
        <rect class="r2-row-hl" x="4" y="${(cy - stepY / 2 + 1).toFixed(1)}" width="${W - 8}" height="${(stepY - 2).toFixed(1)}" rx="5" fill="var(--ed-ink)" fill-opacity="0.06" opacity="0"/>
        <rect x="4" y="${(cy - stepY / 2).toFixed(1)}" width="${W - 8}" height="${stepY.toFixed(1)}" fill="transparent"/>
        <text x="${P.l - 10}" y="${(cy + 4).toFixed(1)}" text-anchor="end" font-size="12.5" font-weight="${isYuri ? "800" : "600"}" fill="${isYuri ? "var(--ed-yuri-fg)" : "var(--ed-ink)"}">${esc(label)}</text>
        <rect class="r2-bar" x="${P.l}" y="${(cy - barH / 2).toFixed(1)}" width="${(x2 - P.l).toFixed(1)}" height="${barH}" rx="3" fill="${col}" fill-opacity="${isYuri ? "0.96" : "0.86"}"/>
        <circle cx="${x2.toFixed(1)}" cy="${cy.toFixed(1)}" r="${isYuri ? 6.2 : 5}" fill="${col}" stroke="var(--ed-card)" stroke-width="1.5"/>
        ${badge}
      </g>`;
    }).join("");

    const ay1 = P.t + stepY * 3 + stepY / 2;
    const ay2 = P.t + stepY * 14 + stepY / 2;
    const callout = `<path d="M ${xOf(55).toFixed(1)} ${(ay1 + 26).toFixed(1)} L ${xOf(69).toFixed(1)} ${(ay1 + 26).toFixed(1)} L ${xOf(69).toFixed(1)} ${(ay2 - 12).toFixed(1)}" fill="none" stroke="var(--ed-lima)" stroke-width="1.5" stroke-dasharray="4 3" pointer-events="none"/>` +
      `<rect x="${xOf(45.5).toFixed(1)}" y="${(ay1 + 9).toFixed(1)}" width="144" height="34" rx="6" fill="var(--ed-paper)" stroke="var(--ed-lima)" stroke-width="1.2" pointer-events="none"/>` +
      `<text x="${(xOf(45.5) + 72).toFixed(1)}" y="${(ay1 + 24).toFixed(1)}" text-anchor="middle" font-size="11.2" font-weight="800" fill="var(--ed-lima)" pointer-events="none">+25 a +40 años</text>` +
      `<text x="${(xOf(45.5) + 72).toFixed(1)}" y="${(ay1 + 37).toFixed(1)}" text-anchor="middle" font-size="9.8" font-weight="600" fill="var(--ed-ink-muted)" pointer-events="none">Selva → Costa / Lima</text>`;

    return `<svg class="r2-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">
      <rect x="${P.l}" y="${P.t}" width="${(xOf(20) - P.l).toFixed(1)}" height="${iH}" fill="var(--ed-selva-soft)"/>
      <line x1="${xOf(20).toFixed(1)}" y1="${P.t}" x2="${xOf(20).toFixed(1)}" y2="${P.t + iH}" stroke="var(--ed-selva)" stroke-width="1.4" stroke-dasharray="5 4"/>
      <text x="${((P.l + xOf(20)) / 2).toFixed(1)}" y="${P.t - 9}" text-anchor="middle" font-size="11" font-weight="700" fill="var(--ed-selva)">Cohorte ≤ 20a</text>
      ${grid}
      <text x="${(P.l + iW / 2).toFixed(1)}" y="${H - 4}" text-anchor="middle" font-size="11.5" font-weight="600" fill="var(--ed-ink-2)">Edad promedio en Dengue Grave (A97.2, años)</text>
      ${rows}
      ${callout}
    </svg>`;
  }

  function svgSeverityByAge() {
    const bins = data.severity_by_age.PERU;
    const lima = data.severity_by_age.LIMA;
    const selva = data.severity_by_age.SELVA;
    const field = state.r2PanelA === "rate" ? "p_grave_pct" : "share_grave_pct";
    const W = 706, H = 460, P = { t: 28, r: 22, b: 44, l: 54 };
    const iW = W - P.l - P.r, iH = H - P.t - P.b;
    const maxY = Math.max(1, ...bins.map((r) => r[field]), ...lima.map((r) => r[field]), ...selva.map((r) => r[field])) * 1.12;
    const xOf = (i) => P.l + (i / (bins.length - 1)) * iW;
    const yOf = (v) => P.t + iH - (v / maxY) * iH;
    const poly = (arr, col, sw) => `<polyline points="${arr.map((r, i) => `${xOf(i).toFixed(1)},${yOf(r[field]).toFixed(1)}`).join(" ")}" fill="none" stroke="${col}" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round"/>`;
    const bandX1 = xOf(1), bandX2 = xOf(4);
    const yGrid = [0, 0.25, 0.5, 0.75, 1].map((f) => {
      const yy = (P.t + iH - f * iH).toFixed(1);
      return `<line x1="${P.l}" y1="${yy}" x2="${W - P.r}" y2="${yy}" stroke="var(--ed-grid)" stroke-width="1"/>` +
        `<text x="${P.l - 8}" y="${(Number(yy) + 4).toFixed(1)}" text-anchor="end" font-size="11.5" fill="var(--ed-ink-muted)">${(maxY * f).toFixed(1)}%</text>`;
    }).join("");
    const xTicks = [0, 2, 4, 6, 8, 10, 12, 14, 16].map((i) =>
      `<text x="${xOf(i).toFixed(1)}" y="${P.t + iH + 20}" text-anchor="middle" font-size="11" fill="var(--ed-ink-muted)">${esc(bins[i].bin)}</text>`
    ).join("");
    const dots = bins.map((r, i) => {
      const tip = esc(`<strong>Grupo ${r.bin} años</strong><br>Perú: <b>${r[field].toFixed(2)}%</b><br>Lima: <b>${lima[i][field].toFixed(2)}%</b><br>Selva: <b>${selva[i][field].toFixed(2)}%</b>`);
      return `<g class="sev-pt" data-tip="${tip}">
        <rect x="${(xOf(i) - iW / (bins.length * 2)).toFixed(1)}" y="${P.t}" width="${(iW / bins.length).toFixed(1)}" height="${iH}" fill="transparent"/>
        <circle cx="${xOf(i).toFixed(1)}" cy="${yOf(bins[i][field]).toFixed(1)}" r="4" fill="var(--ed-ink-muted)" stroke="var(--ed-card)" stroke-width="1.2"/>
        <circle cx="${xOf(i).toFixed(1)}" cy="${yOf(lima[i][field]).toFixed(1)}" r="4.5" fill="var(--ed-lima)" stroke="var(--ed-card)" stroke-width="1.2"/>
        <circle cx="${xOf(i).toFixed(1)}" cy="${yOf(selva[i][field]).toFixed(1)}" r="4.5" fill="var(--ed-selva)" stroke="var(--ed-card)" stroke-width="1.2"/>
      </g>`;
    }).join("");
    return `<svg class="r2-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">
      <rect x="${bandX1.toFixed(1)}" y="${P.t}" width="${(bandX2 - bandX1).toFixed(1)}" height="${iH}" fill="var(--ed-selva-soft)"/>
      <line x1="${bandX1.toFixed(1)}" y1="${P.t}" x2="${bandX1.toFixed(1)}" y2="${P.t + iH}" stroke="var(--ed-selva)" stroke-width="1.2" stroke-dasharray="4 4"/>
      <line x1="${bandX2.toFixed(1)}" y1="${P.t}" x2="${bandX2.toFixed(1)}" y2="${P.t + iH}" stroke="var(--ed-selva)" stroke-width="1.2" stroke-dasharray="4 4"/>
      <text x="${((bandX1 + bandX2) / 2).toFixed(1)}" y="${P.t - 9}" text-anchor="middle" font-size="11" font-weight="700" fill="var(--ed-selva)">Cohorte 6–20a</text>
      ${yGrid}
      ${poly(bins, "var(--ed-ink-muted)", "2.6")}
      ${poly(lima, "var(--ed-lima)", "3.1")}
      ${poly(selva, "var(--ed-selva)", "3.1")}
      ${dots}
      ${xTicks}
      <text x="${(P.l + iW / 2).toFixed(1)}" y="${H - 5}" text-anchor="middle" font-size="11.5" font-weight="600" fill="var(--ed-ink-2)">Grupo de edad (años) · CDC Perú 2020–2025 (n = ${nf.format(data.meta.severity_total_n)})</text>
    </svg>`;
  }

  function svgR2PanelA() {
    if (state.r2PanelA === "grav") return svgR2Lollipop();
    return svgSeverityByAge();
  }

  function svgR2PanelB() {
    const isLima = state.r2OnlyLima;
    const profiles = isLima
      ? data.age_profiles.filter((p) => p.group.toLowerCase().includes("lima"))
      : data.age_profiles;
    const byUbi = Object.fromEntries(data.age_profiles.map((r) => [r.ubigeo, r]));

    const W = 706, H = 460, P = { t: 28, r: 22, b: 44, l: 58 };
    const iW = W - P.l - P.r, iH = H - P.t - P.b;
    const minX = isLima ? 27.5 : 13.0;
    const maxX = isLima ? 43.5 : 45.0;
    const minY = isLima ? 12.0 : 10.0;
    const maxY = isLima ? 50.0 : 76.0;
    const xOf = (v) => P.l + ((v - minX) / (maxX - minX)) * iW;
    const yOf = (v) => P.t + iH - ((v - minY) / (maxY - minY)) * iH;

    const zones = isLima
      ? `<rect x="${P.l}" y="${P.t}" width="${iW}" height="${iH}" rx="8" fill="var(--ed-lima-soft)" stroke="var(--ed-lima-line)"/>` +
        `<text x="${P.l + 14}" y="${P.t + 20}" font-size="11.5" font-weight="800" fill="var(--ed-lima)">LIMA METROPOLITANA (ZOOM · ${profiles.length} DISTRITOS)</text>` +
        `<text x="${P.l + 14}" y="${P.t + 35}" font-size="10.5" fill="var(--ed-ink-muted)">Incluso dentro de la capital existen 13 años de brecha etaria</text>`
      : `<rect x="${P.l}" y="${P.t}" width="${(xOf(24.5) - P.l).toFixed(1)}" height="${(yOf(42) - P.t).toFixed(1)}" rx="8" fill="var(--ed-selva-soft)" stroke="var(--ed-selva-line)"/>` +
        `<text x="${P.l + 11}" y="${P.t + 19}" font-size="11.2" font-weight="800" fill="var(--ed-selva)">SELVA HIPERENDÉMICA</text>` +
        `<text x="${P.l + 11}" y="${P.t + 33}" font-size="10.2" fill="var(--ed-ink-2)">Adultos ya inmunes → golpe en niños/jóvenes</text>` +
        `<rect x="${xOf(27.5).toFixed(1)}" y="${yOf(48).toFixed(1)}" width="${(W - P.r - xOf(27.5)).toFixed(1)}" height="${(P.t + iH - yOf(48)).toFixed(1)}" rx="8" fill="var(--ed-lima-soft)" stroke="var(--ed-lima-line)"/>` +
        `<text x="${W - P.r - 11}" y="${(yOf(48) + 19).toFixed(1)}" text-anchor="end" font-size="11.2" font-weight="800" fill="var(--ed-lima)">COSTA Y LIMA</text>` +
        `<text x="${W - P.r - 11}" y="${(yOf(48) + 33).toFixed(1)}" text-anchor="end" font-size="10.2" fill="var(--ed-ink-2)">Adultos aún susceptibles</text>`;

    const yTicks = isLima ? [15, 20, 25, 30, 35, 40, 45, 50] : [20, 30, 40, 50, 60, 70];
    const xTicks = isLima ? [28, 30, 32, 34, 36, 38, 40, 42] : [15, 20, 25, 30, 35, 40, 45];
    const grid =
      yTicks.map((yt) => `<line x1="${P.l}" y1="${yOf(yt).toFixed(1)}" x2="${W - P.r}" y2="${yOf(yt).toFixed(1)}" stroke="var(--ed-grid)" stroke-width="1"/><text x="${P.l - 9}" y="${(yOf(yt) + 4).toFixed(1)}" text-anchor="end" font-size="11.5" fill="var(--ed-ink-muted)">${yt}%</text>`).join("") +
      xTicks.map((xt) => `<line x1="${xOf(xt).toFixed(1)}" y1="${P.t}" x2="${xOf(xt).toFixed(1)}" y2="${P.t + iH}" stroke="var(--ed-grid-soft)" stroke-width="1"/><text x="${xOf(xt).toFixed(1)}" y="${P.t + iH + 19}" text-anchor="middle" font-size="11.5" fill="var(--ed-ink-muted)">${xt}a</text>`).join("");

    const lx1 = xOf(29.0), lx2 = xOf(42.0), ly = isLima ? yOf(17.6) : yOf(18.6);
    const bracket = `<g pointer-events="none">
      <line x1="${lx1.toFixed(1)}" y1="${ly.toFixed(1)}" x2="${lx2.toFixed(1)}" y2="${ly.toFixed(1)}" stroke="var(--ed-lima)" stroke-width="1.8"/>
      <line x1="${lx1.toFixed(1)}" y1="${(ly - 5).toFixed(1)}" x2="${lx1.toFixed(1)}" y2="${(ly + 5).toFixed(1)}" stroke="var(--ed-lima)" stroke-width="1.8"/>
      <line x1="${lx2.toFixed(1)}" y1="${(ly - 5).toFixed(1)}" x2="${lx2.toFixed(1)}" y2="${(ly + 5).toFixed(1)}" stroke="var(--ed-lima)" stroke-width="1.8"/>
      <text x="${((lx1 + lx2) / 2).toFixed(1)}" y="${(ly - 7).toFixed(1)}" text-anchor="middle" font-size="10.8" font-weight="800" fill="var(--ed-lima)" stroke="var(--ed-halo)" stroke-width="3.2" stroke-linejoin="round" paint-order="stroke">13 años de brecha dentro de Lima (29a → 42a)</text>
    </g>`;

    const dots = profiles.map((p) => {
      const cx = xOf(Number(p.med_all)), cy = yOf(Number(p.pct_u20_sev));
      const col = r2Color(p.group);
      const isYuri = p.ubigeo === "160201";
      const r = isYuri ? 7.2 : (p.reunis ? 6.2 : 5.0);
      const stroke = p.reunis ? "var(--ed-ink)" : "var(--ed-card)";
      const sw = p.reunis ? "2" : "1.2";
      const tip = esc(r2DistrictTip(p));
      return `<g class="r2-dot" data-ubi="${p.ubigeo}" data-tip="${tip}" tabindex="0" role="img" aria-label="${esc(p.name)}: ${p.med_all}a mediana, ${p.pct_u20_sev}% ≤20a">
        <circle class="r2-ring" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(r + 6).toFixed(1)}" fill="${col}" fill-opacity="0.22" opacity="0"/>
        <circle class="r2-c" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r}" fill="${col}" fill-opacity="0.88" stroke="${stroke}" stroke-width="${sw}"/>
      </g>`;
    }).join("");

    const labelList = isLima ? R2_LIMA_LABELS : R2_PANEL_B_LABELS;
    const labels = labelList.map(([ubi, text, dx, dy, anchor]) => {
      const p = byUbi[ubi];
      if (!p) return "";
      const cx = xOf(Number(p.med_all)), cy = yOf(Number(p.pct_u20_sev));
      const tx = cx + dx, ty = cy + dy;
      const isYuri = ubi === "160201";
      const line = (Math.abs(dx) >= 12 || Math.abs(dy) >= 13)
        ? `<line x1="${cx.toFixed(1)}" y1="${cy.toFixed(1)}" x2="${(anchor === "middle" ? tx : (anchor === "end" ? tx + 3 : tx - 3)).toFixed(1)}" y2="${(dy < 0 ? ty + 3 : ty - 4).toFixed(1)}" stroke="var(--ed-ink-muted)" stroke-width="0.9" stroke-opacity="0.78" pointer-events="none"/>`
        : "";
      return `${line}<text class="r2-lbl" x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" text-anchor="${anchor}" font-size="${isYuri ? "11" : "10.5"}" font-weight="${isYuri ? "800" : "700"}" fill="${isYuri ? "var(--ed-yuri-fg)" : "var(--ed-ink)"}" stroke="var(--ed-halo)" stroke-width="3.2" stroke-linejoin="round" paint-order="stroke" pointer-events="none">${esc(text)}</text>`;
    }).join("");

    return `<svg class="r2-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">
      ${zones}
      ${grid}
      <text x="${(P.l + iW / 2).toFixed(1)}" y="${H - 5}" text-anchor="middle" font-size="11.5" font-weight="600" fill="var(--ed-ink-2)">Edad mediana de todos los casos (años)</text>
      <text x="16" y="${(P.t + iH / 2).toFixed(1)}" text-anchor="middle" transform="rotate(-90 16 ${(P.t + iH / 2).toFixed(1)})" font-size="11.5" font-weight="600" fill="var(--ed-ink-2)">% casos alarma / graves en ≤ 20 años</text>
      ${bracket}
      ${dots}
      ${labels}
    </svg>`;
  }

  function widgetR2() {
    const aSub = state.r2PanelA === "grav"
      ? "Edad promedio de casos graves por distrito (A97.2, años)"
      : state.r2PanelA === "rate"
        ? "Probabilidad de Dengue Grave (A97.2) dado caso notificado"
        : "Distribución % del total de casos graves por grupo etario";
    const aLeg = state.r2PanelA === "grav"
      ? `<span><i style="background:var(--ed-selva)"></i>Selva</span><span><i style="background:var(--ed-costa)"></i>Costa</span><span><i style="background:var(--ed-lima)"></i>Lima</span>`
      : `<span><i style="background:var(--ed-ink-muted)"></i>Perú</span><span><i style="background:var(--ed-lima)"></i>Lima</span><span><i style="background:var(--ed-selva)"></i>Selva</span>`;
    return `
      <div class="r2-editorial" id="r2-widget">
        <div class="r2-top-rule"></div>
        <div class="r2-ed-head">
          <div>
            <h4>Las epidemias de dengue en el Perú no son las mismas</h4>
            <p>Por qué aplicar la misma estrategia de vacunación (<strong>6–20 años</strong>) en Iquitos, Piura y Miraflores ignora <strong>25 a 40 años de diferencia</strong> en el perfil de edad del dengue grave. Pasa el cursor sobre cualquier distrito para resaltarlo en ambos paneles.</p>
          </div>
          <span class="r2-ed-tag">CDC Perú 2020–2025 (n = ${nf.format(data.meta.severity_total_n)}) · REUNIS (20/12/2026)</span>
        </div>

        <div class="r2-panels">
          <div class="r2-panel">
            <div class="r2-panel-head">
              <span class="r2-panel-title">${state.r2PanelA === "grav" ? "A · Salto de 25 a 40 años en Dengue Grave (A97.2)" : "A · Perfil etario nacional vs. Lima y Selva"}</span>
              <div class="w-subtabs" role="group" aria-label="Vista Panel A">
                <button type="button" class="r2-toggle-pill ${state.r2PanelA === "grav" ? "active" : ""}" data-r2-a="grav">Dengue Grave A97.2</button>
                <button type="button" class="r2-toggle-pill ${state.r2PanelA === "rate" ? "active" : ""}" data-r2-a="rate">P(grave | caso)</button>
                <button type="button" class="r2-toggle-pill ${state.r2PanelA === "share" ? "active" : ""}" data-r2-a="share">% Carga por edad</button>
              </div>
            </div>
            <div class="r2-panel-sub">
              <span>${aSub}</span>
              <span class="r2-legend">${aLeg}</span>
            </div>
            <div id="r2-panel-a-svg">${svgR2PanelA()}</div>
          </div>

          <div class="r2-panel">
            <div class="r2-panel-head">
              <span class="r2-panel-title">B · Dos epidemias: Selva joven vs. Costa y Lima adulta</span>
              <label class="r2-lima-toggle">
                <input type="checkbox" id="r2-lima-chk" ${state.r2OnlyLima ? "checked" : ""}/>
                Solo Lima Metro
              </label>
            </div>
            <div class="r2-panel-sub">
              <span>Círculo con borde negro = incluido en REUNIS (88 distritos)</span>
              <span class="r2-legend">
                <span><i style="background:var(--ed-selva)"></i>Selva</span>
                <span><i style="background:var(--ed-costa)"></i>Costa</span>
                <span><i style="background:var(--ed-lima)"></i>Lima</span>
              </span>
            </div>
            <div id="r2-panel-b-svg">${svgR2PanelB()}</div>
          </div>
        </div>

        <div class="r2-highlights">
          <div class="r2-hcard c1">
            <strong>1 · Salto de 25–40 años en Dengue Grave</strong>
            <span>Selva hiperendémica (<strong>19–24a</strong>, adultos ya inmunes) vs. Costa y Lima (<strong>38–66a</strong>, adultos aún susceptibles). En Lima, <strong>79.5 %</strong> de los graves ocurren fuera de 6–20a.</span>
          </div>
          <div class="r2-hcard c2">
            <strong>2 · Dos Limas (13 años) y ninguna es Iquitos</strong>
            <span>Pachacámac y SJL (<strong>29–30a</strong>) vs. Surco, Miraflores y San Isidro (<strong>39–42a</strong>, solo <strong>15.8–25 %</strong> de alarma/graves en ≤20a). Una regla única no representa a ambos extremos.</span>
          </div>
          <div class="r2-hcard c3">
            <strong>3 · La ironía de Yurimaguas</strong>
            <span><strong>13,365</strong> casos (2020–25), <strong>2,891</strong> (2026), <strong>6/6</strong> años persistentes y el dengue grave más joven del país (<strong>19.4a</strong>) — <strong>excluido de los 88 distritos de REUNIS</strong> mientras se abren los 43 de Lima el 24/12.</span>
          </div>
        </div>

        <div class="r2-foot">
          <span>Resaltado cruzado activo: hover/enfoque en cualquier barra o círculo · Fuentes: CDC/MINSA + REUNIS (20/12/2026) · <strong>CC BY 4.0</strong></span>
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

    // Bind R2 (toggles + tooltips + linked brushing Panel A <-> Panel B)
    el.querySelectorAll("[data-r2-a]").forEach((b) => {
      b.addEventListener("click", () => {
        state.r2PanelA = b.dataset.r2A;
        renderTuercas();
      });
    });
    const limaChk = document.getElementById("r2-lima-chk");
    if (limaChk) {
      limaChk.addEventListener("change", (e) => {
        state.r2OnlyLima = e.target.checked;
        const bWrap = document.getElementById("r2-panel-b-svg");
        if (bWrap) bWrap.innerHTML = svgR2PanelB();
        bindR2Interactions();
      });
    }
    bindR2Interactions();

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

  function bindR2Interactions() {
    const wrap = document.getElementById("r2-widget");
    if (!wrap) return;
    const setActive = (ubi) => {
      wrap.classList.toggle("is-brushing", Boolean(ubi));
      wrap.querySelectorAll("[data-ubi]").forEach((node) => {
        node.classList.toggle("is-active", Boolean(ubi) && node.dataset.ubi === ubi);
      });
    };
    wrap.querySelectorAll("[data-ubi]").forEach((node) => {
      if (node.dataset.r2Bound) return;
      node.dataset.r2Bound = "1";
      const ubi = node.dataset.ubi;
      node.addEventListener("mouseenter", () => setActive(ubi));
      node.addEventListener("mousemove", (e) => showTip(node.dataset.tip, e));
      node.addEventListener("mouseleave", () => { setActive(null); hideTip(); });
      node.addEventListener("focus", () => {
        setActive(ubi);
        const r = node.getBoundingClientRect();
        showTip(node.dataset.tip, { clientX: r.right, clientY: r.top });
      });
      node.addEventListener("blur", () => { setActive(null); hideTip(); });
    });
    wrap.querySelectorAll(".sev-pt").forEach((pt) => {
      if (pt.dataset.r2Bound) return;
      pt.dataset.r2Bound = "1";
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
