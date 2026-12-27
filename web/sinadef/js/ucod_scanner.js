/* ========================================================================= */
/* ESCÁNER AUTOMÁTICO DE CAUSAS CIE-10 EN ANOMALÍA (1 -> N) + EXPORTADOR PNG */
/* Detecta y agrupa automáticamente causas básicas UCOD (OMS Vol. 2) en      */
/* disparo simultáneo frente a base estacional 2024–2025, separando calidad  */
/* de certificación (código basura) y control negativo (causas externas).    */
/* ========================================================================= */
(function () {
  "use strict";

  const NICE_LABELS = {
    "Neumonia / IRA / Virus resp.": "Neumonía / IRA / Virus resp.",
    "Cardiovascular / Cerebrovascular": "Cardiovascular / Cerebrovascular",
    "Dengue (A97/A90/A91)": "Dengue certificado (A97/A90/A91)",
    "Respiratorio cronico (EPOC/Fibrosis)": "Respiratorio crónico (EPOC/Fibrosis)",
    "Diabetes / Renal / Metabolico": "Diabetes / Renal / Metabólico",
    "Sepsis / Shock septico (sin foco)": "Sepsis / Shock séptico (sin foco)",
    "Neoplasias / Cancer": "Neoplasias / Cáncer",
    "Codigo basura / Terminal inespecifico": "Código basura / Terminal inespecífico",
    "Causas externas / violentas": "Causas externas / violentas",
  };

  const SHORT_LABELS = {
    "Neumonia / IRA / Virus resp.": "Neumonía / IRA",
    "Cardiovascular / Cerebrovascular": "Cardiovascular",
    "Dengue (A97/A90/A91)": "Dengue certificado",
    "Respiratorio cronico (EPOC/Fibrosis)": "Respiratorio crónico",
    "Diabetes / Renal / Metabolico": "Diabetes / Renal",
    "Sepsis / Shock septico (sin foco)": "Sepsis (sin foco)",
    "Neoplasias / Cancer": "Neoplasias / Cáncer",
    "Codigo basura / Terminal inespecifico": "Código basura",
    "Causas externas / violentas": "Causas externas",
  };

  const esc = (s) =>
    String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const fmtInt = (n) => (n == null || Number.isNaN(Number(n)) ? "—" : Math.round(Number(n)).toLocaleString("en-US"));
  const fmtSigned = (n) => {
    if (n == null || Number.isNaN(Number(n))) return "—";
    const r = Math.round(Number(n));
    return (r > 0 ? "+" : "") + r.toLocaleString("en-US");
  };
  const fmtPct = (n, d = 1) => {
    if (n == null || !Number.isFinite(Number(n))) return "—";
    const v = Number(n);
    return (v > 0 ? "+" : "") + v.toFixed(d) + "%";
  };

  function niceLabel(bucket) {
    return NICE_LABELS[bucket] || bucket;
  }

  function shortLabel(bucket) {
    return SHORT_LABELS[bucket] || bucket.split(" (")[0];
  }

  function isExternal(bucket) {
    return bucket.toLowerCase().includes("externas");
  }

  function isGarbage(bucket) {
    return bucket.toLowerCase().includes("basura");
  }

  function isDengue(bucket) {
    return bucket.toLowerCase().includes("dengue");
  }

  function parseYW(axisStr) {
    const parts = String(axisStr).replace("W", "-").replace("S", "-").split("-");
    return { y: parseInt(parts[0], 10), w: parseInt(parts[parts.length - 1], 10) };
  }

  /**
   * Formatea cambio evitando topes artificiales (+500%) cuando la base esperada es muy pequeña (<15).
   */
  function formatChangeBadge(item) {
    if (item.exp < 15) {
      const baseDisp = item.exp < 1 ? item.exp.toFixed(1) : fmtInt(Math.round(item.exp));
      return `${baseDisp} → ${fmtInt(item.obs)}`;
    }
    return fmtPct(item.pct, item.pct >= 100 ? 0 : 1);
  }

  /**
   * Motor estadístico puro: analiza un territorio y clasifica las 9 causas UCOD
   * en capas epidemiológicas para la ventana elegida (4 semanas o última semana).
   */
  function analyzeTerritory(UHIST, terrKey, winWeeks) {
    const axes = UHIST.axes || [];
    const n = axes.length;
    const terr = (UHIST.territories && UHIST.territories[terrKey]) || UHIST.territories.COSTA_9 || UHIST.territories.NACIONAL;
    const resolvedKey = UHIST.territories[terrKey] ? terrKey : (UHIST.territories.COSTA_9 ? "COSTA_9" : "NACIONAL");
    const buckets = UHIST.buckets || Object.keys(terr.series || {});
    const wCount = Math.max(1, Math.min(winWeeks || 4, n));

    const winStartIdx = n - wCount;
    const winEndIdx = n - 1;
    const parsedAxes = axes.map(parseYW);
    const activeWeekNums = [];
    for (let i = winStartIdx; i <= winEndIdx; i++) activeWeekNums.push(parsedAxes[i].w);

    const wStartLabel = parsedAxes[winStartIdx]?.w ?? 48;
    const wEndLabel = parsedAxes[winEndIdx]?.w ?? 51;
    const windowTag = wCount === 1 ? `SE ${wEndLabel} (provisional)` : `SE ${wStartLabel}–${wEndLabel} (${wCount} sem.)`;

    // Indices de las mismas semanas ISO en 2024 y 2025
    const idx24 = [];
    const idx25 = [];
    for (let i = 0; i < n; i++) {
      if (parsedAxes[i].y === 2024 && activeWeekNums.includes(parsedAxes[i].w)) idx24.push(i);
      if (parsedAxes[i].y === 2025 && activeWeekNums.includes(parsedAxes[i].w)) idx25.push(i);
    }

    const scoreArr = (arr) => {
      let obs = 0;
      for (let i = winStartIdx; i <= winEndIdx; i++) obs += Number(arr[i] || 0);
      let s24 = 0;
      let s25 = 0;
      idx24.forEach((i) => (s24 += Number(arr[i] || 0)));
      idx25.forEach((i) => (s25 += Number(arr[i] || 0)));
      const exp = idx24.length && idx25.length ? 0.5 * (s24 + s25) : Math.max(s24, s25);
      const delta = obs - exp;
      const pct = exp > 0 ? (100 * delta) / exp : obs > 0 ? 9999 : 0;
      // Poisson sobredisperso (phi = 1.5) consistente con el observatorio
      const z = delta / Math.sqrt(Math.max(1, 1.5 * exp));
      const expWeekly = exp / wCount;
      const peakVal = Math.max(...arr.slice(winStartIdx, winEndIdx + 1).map((x) => Number(x || 0)));
      return { obs, exp, expWeekly, delta, pct, z, peakVal };
    };

    // Serie agregada de causas naturales monitoreadas (8 bloques excluyendo externas/violentas)
    const natSeries = new Array(n).fill(0);
    buckets.forEach((b) => {
      if (isExternal(b)) return;
      const arr = terr.series[b] || [];
      for (let i = 0; i < n; i++) natSeries[i] += Number(arr[i] || 0);
    });
    const natStats = scoreArr(natSeries);

    // Umbrales adaptativos transparentes (para territorios pequeños como regiones/ciudades y ventana de 1 sem.)
    const isSmallTerr = natStats.obs < (wCount === 1 ? 260 : 900);
    const zThresh = wCount === 1 ? 3.2 : (isSmallTerr ? 3.2 : 4.0);
    const minDelta = wCount === 1 ? (isSmallTerr ? 4 : 10) : (isSmallTerr ? 8 : 15);

    const clinicalSpikes = [];
    const clinicalOther = [];
    let certItem = null;
    let negControlItem = null;

    buckets.forEach((b) => {
      const arr = terr.series[b] || new Array(n).fill(0);
      const st = scoreArr(arr);
      const item = {
        bucket: b,
        label: niceLabel(b),
        short: shortLabel(b),
        series: arr,
        ...st,
        isDengue: isDengue(b),
      };

      if (isExternal(b)) {
        negControlItem = item;
      } else if (isGarbage(b)) {
        certItem = item;
      } else {
        const strongSpike =
          st.z >= zThresh &&
          st.delta >= minDelta &&
          (st.pct >= 25 || (st.exp < 15 && st.obs >= Math.max(8, 2 * st.exp)));
        if (strongSpike) {
          clinicalSpikes.push(item);
        } else {
          clinicalOther.push(item);
        }
      }
    });

    // Regla epidemiológica: ordenar estrictamente por exceso absoluto (+defunciones)
    clinicalSpikes.sort((a, b) => b.delta - a.delta);
    clinicalOther.sort((a, b) => b.delta - a.delta);

    const spikeExcessSum = clinicalSpikes.reduce((acc, x) => acc + Math.max(0, x.delta), 0);
    const dengueSpike = clinicalSpikes.find((x) => x.isDengue) || clinicalOther.find((x) => x.isDengue);
    const dengueDelta = dengueSpike ? Math.max(0, dengueSpike.delta) : 0;
    const dengueSharePct = spikeExcessSum > 0 ? (100 * dengueDelta) / spikeExcessSum : 0;
    const otherSpikesDelta = Math.max(0, spikeExcessSum - dengueDelta);
    const otherSpikeNames = clinicalSpikes
      .filter((x) => !x.isDengue)
      .slice(0, 5)
      .map((x) => x.short.toLowerCase().replace(/\bira\b/g, "IRA"));

    return {
      terrKey: resolvedKey,
      terrLabel: terr.label,
      terrDesc: terr.desc || "",
      axes,
      parsedAxes,
      winWeeks: wCount,
      winStartIdx,
      winEndIdx,
      windowTag,
      zThresh,
      minDelta,
      natSeries,
      natStats,
      clinicalSpikes,
      clinicalOther,
      certItem,
      negControlItem,
      spikeExcessSum,
      dengueSpike,
      dengueDelta,
      dengueSharePct,
      otherSpikesDelta,
      otherSpikeNames,
    };
  }

  /**
   * Construye el texto de síntesis editorial automático según lo detectado.
   */
  function buildSynthesis(res) {
    const k = res.clinicalSpikes.length;
    if (k === 0) {
      return {
        isCalm: true,
        kicker: `SIN DISPARO SIMULTÁNEO · ${res.windowTag.toUpperCase()}`,
        headline: `Sin disparo simultáneo de causas clínicas en ${res.terrLabel}`,
        body: `Ningún grupo clínico supera el umbral conjunto (Z ≥ ${res.zThresh} y alza ≥ +25%). Sirve como contraste territorial frente a los departamentos costeros.`,
        ratioText: null,
      };
    }

    const causeWord = k === 1 ? "causa clínica se dispara" : "causas clínicas se disparan a la vez";
    const headline = `${k} ${causeWord} (${fmtSigned(res.spikeExcessSum)} def.)`;
    const otherList =
      res.otherSpikeNames.length > 1
        ? `${res.otherSpikeNames.slice(0, -1).join(", ")} y ${res.otherSpikeNames[res.otherSpikeNames.length - 1]}`
        : res.otherSpikeNames[0] || "otras causas clínicas";

    let body = "";
    if (res.dengueDelta > 0 && res.otherSpikesDelta > 0) {
      body = `Solo el <strong>${res.dengueSharePct.toFixed(1)}%</strong> (${fmtSigned(res.dengueDelta)}) lleva código de dengue; el <strong>${(100 - res.dengueSharePct).toFixed(1)}%</strong> restante (${fmtSigned(res.otherSpikesDelta)}) se reparte en ${otherList}. La sincronía plantea investigar concurrencia de dengue, calor extremo e influenza; no atribuye causalidad individual.`;
    } else if (res.dengueDelta === 0) {
      body = `El exceso se concentra en ${otherList}, sin registro significativo de dengue certificado en esta ventana. Requiere investigar factores térmicos, virus respiratorios o subdiagnóstico local.`;
    } else {
      body = `El alza está concentrada casi íntegramente en dengue certificado (${fmtSigned(res.dengueDelta)}) en esta ventana.`;
    }

    return {
      isCalm: false,
      kicker: `DETECCIÓN AUTOMÁTICA · ${res.windowTag.toUpperCase()}`,
      headline,
      body,
      ratioText: `${res.dengueSharePct.toFixed(1)}% dengue certificado · ${(100 - res.dengueSharePct).toFixed(1)}% otras causas en disparo`,
    };
  }

  /**
   * Renderiza una curva sincronizada SVG 2024-2026 con área suave, banda de anomalía,
   * línea punteada de referencia esperada y punto destacado en el pico.
   */
  function renderSyncedSvg(arr, axes, parsedAxes, winStartIdx, winEndIdx, expWeekly, opts) {
    const W = opts.width || 320;
    const H = opts.height || 118;
    const pl = opts.pl ?? 34;
    const pr = opts.pr ?? 8;
    const pt = opts.pt ?? 10;
    const pb = opts.pb ?? 20;
    const cw = W - pl - pr;
    const ch = H - pt - pb;
    const n = arr.length;
    const maxVal = Math.max(4, ...arr, expWeekly * 1.15);
    const yMax = maxVal * 1.12;

    const xOf = (i) => pl + (n > 1 ? (i / (n - 1)) * cw : 0);
    const yOf = (v) => pt + ch - (Math.max(0, v) / yMax) * ch;

    const isAlert = opts.variant !== "calm" && opts.variant !== "cert";
    const areaFill = opts.variant === "calm" ? "#edf4f3" : opts.variant === "cert" ? "#f1eff7" : "#dceaea";
    const lineColor = opts.variant === "calm" ? "#3b5957" : opts.variant === "cert" ? "#564580" : "#1f3338";
    const tailColor = opts.variant === "calm" ? "#3b5957" : opts.variant === "cert" ? "#6d4db3" : "#901031";
    const bandFill = opts.variant === "calm" ? "rgba(23,123,117,0.10)" : opts.variant === "cert" ? "rgba(109,77,179,0.12)" : "rgba(144,16,49,0.14)";

    // Path completo + área
    let lineD = "";
    for (let i = 0; i < n; i++) {
      lineD += `${i === 0 ? "M" : "L"}${xOf(i).toFixed(1)},${yOf(arr[i]).toFixed(1)}`;
    }
    const areaD = `${lineD}L${xOf(n - 1).toFixed(1)},${(pt + ch).toFixed(1)}L${xOf(0).toFixed(1)},${(pt + ch).toFixed(1)}Z`;

    // Segmento activo destacado (tramo final en anomalía)
    const segStart = Math.max(0, winStartIdx - 1);
    let tailD = "";
    for (let i = segStart; i <= winEndIdx; i++) {
      tailD += `${i === segStart ? "M" : "L"}${xOf(i).toFixed(1)},${yOf(arr[i]).toFixed(1)}`;
    }

    // Banda vertical sincronizada para la ventana activa
    const bx1 = xOf(Math.max(0, winStartIdx - 0.5));
    const bx2 = xOf(winEndIdx) + 3;
    const bw = Math.max(8, bx2 - bx1);

    // Etiquetas de años 2024, 2025, 2026
    const yearTicks = [];
    [2024, 2025, 2026].forEach((yr) => {
      const firstI = parsedAxes.findIndex((p) => p.y === yr);
      const midI = parsedAxes.findIndex((p) => p.y === yr && p.w >= 26);
      if (firstI > 0) {
        yearTicks.push(`<line x1="${xOf(firstI).toFixed(1)}" y1="${pt}" x2="${xOf(firstI).toFixed(1)}" y2="${pt + ch}" stroke="#e7e1e2" stroke-dasharray="2 3" stroke-width="1"/>`);
      }
      const lblIdx = midI >= 0 ? midI : firstI;
      if (lblIdx >= 0) {
        yearTicks.push(`<text x="${xOf(lblIdx).toFixed(1)}" y="${H - 5}" text-anchor="middle" font-size="9.5" font-weight="${yr === 2026 ? 800 : 600}" fill="${yr === 2026 ? "#901031" : "#78716c"}">${yr}</text>`);
      }
    });

    // Ticks eje Y (0, mid, max)
    const yMid = Math.round(maxVal / 2);
    const yTop = Math.round(maxVal);
    const yTicks = [
      { v: 0, lbl: "0" },
      { v: yMid, lbl: fmtInt(yMid) },
      { v: yTop, lbl: fmtInt(yTop) },
    ]
      .map(
        (t) => `
        <line x1="${pl}" y1="${yOf(t.v).toFixed(1)}" x2="${W - pr}" y2="${yOf(t.v).toFixed(1)}" stroke="#eee8e9" stroke-width="1"/>
        <text x="${pl - 4}" y="${(yOf(t.v) + 3).toFixed(1)}" text-anchor="end" font-size="8.8" fill="#8b8380">${t.lbl}</text>`
      )
      .join("");

    // Línea punteada de referencia esperada semanal (promedio 2024-2025 de las mismas semanas ISO)
    const yExp = yOf(expWeekly);
    const expLine = `<line x1="${pl}" y1="${yExp.toFixed(1)}" x2="${W - pr}" y2="${yExp.toFixed(1)}" stroke="#177b75" stroke-width="1.2" stroke-dasharray="4 3" opacity="0.82"/>`;

    // Punto final / pico en ventana
    let peakI = winEndIdx;
    for (let i = winStartIdx; i <= winEndIdx; i++) {
      if (arr[i] >= arr[peakI]) peakI = i;
    }
    const px = xOf(peakI);
    const py = yOf(arr[peakI]);

    const uid = `usvg_${Math.random().toString(36).slice(2, 9)}`;
    return `
      <div class="uscan-svg-wrap" data-uscan-chart="${uid}">
        <svg class="uscan-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${esc(opts.aria || "Curva semanal 2024–2026")}">
          ${yTicks}
          ${yearTicks.join("")}
          <rect x="${bx1.toFixed(1)}" y="${pt}" width="${bw.toFixed(1)}" height="${ch}" fill="${bandFill}" rx="2"/>
          <path d="${areaD}" fill="${areaFill}" opacity="0.9"/>
          ${expLine}
          <path d="${lineD}" fill="none" stroke="${lineColor}" stroke-width="${opts.strokeW || 1.55}" stroke-linejoin="round"/>
          ${isAlert ? `<path d="${tailD}" fill="none" stroke="${tailColor}" stroke-width="${(opts.strokeW || 1.55) + 0.9}" stroke-linejoin="round"/>` : ""}
          <circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="${isAlert ? 3.5 : 2.8}" fill="${tailColor}" stroke="#ffffff" stroke-width="1.2"/>
          <rect class="uscan-hit" x="${pl}" y="${pt}" width="${cw}" height="${ch}" fill="transparent" style="cursor:crosshair;"/>
          <line class="uscan-hover-line" x1="0" y1="${pt}" x2="0" y2="${pt + ch}" stroke="#901031" stroke-width="1" stroke-dasharray="2 2" style="display:none;pointer-events:none;"/>
          <circle class="uscan-hover-dot" cx="0" cy="0" r="3.5" fill="#901031" stroke="#ffffff" stroke-width="1.4" style="display:none;pointer-events:none;"/>
        </svg>
        <div class="uscan-tip" style="display:none;"></div>
      </div>`;
  }

  /**
   * Activa tooltips interactivos al pasar el cursor sobre cada curva SVG.
   */
  function wireSvgHover(container, seriesMap, axes) {
    const n = axes.length;
    container.querySelectorAll("[data-uscan-chart]").forEach((wrap) => {
      const key = wrap.dataset.seriesKey;
      const arr = seriesMap[key];
      if (!arr || !arr.length) return;
      const svg = wrap.querySelector("svg");
      const hit = wrap.querySelector(".uscan-hit");
      const vline = wrap.querySelector(".uscan-hover-line");
      const dot = wrap.querySelector(".uscan-hover-dot");
      const tip = wrap.querySelector(".uscan-tip");
      if (!svg || !hit || !tip) return;

      const vb = svg.viewBox.baseVal;
      const pl = Number(hit.getAttribute("x"));
      const pt = Number(hit.getAttribute("y"));
      const cw = Number(hit.getAttribute("width"));
      const ch = Number(hit.getAttribute("height"));
      const expWeekly = Number(wrap.dataset.expWeekly || 0);
      const maxVal = Math.max(4, ...arr, expWeekly * 1.15);
      const yMax = maxVal * 1.12;

      hit.addEventListener("mousemove", (e) => {
        const rect = svg.getBoundingClientRect();
        const relX = ((e.clientX - rect.left) / rect.width) * vb.width;
        const t = Math.max(0, Math.min(1, (relX - pl) / cw));
        const idx = Math.round(t * (n - 1));
        const cx = pl + (idx / (n - 1)) * cw;
        const cy = pt + ch - (Math.max(0, arr[idx]) / yMax) * ch;
        vline.setAttribute("x1", cx.toFixed(1));
        vline.setAttribute("x2", cx.toFixed(1));
        vline.style.display = "block";
        dot.setAttribute("cx", cx.toFixed(1));
        dot.setAttribute("cy", cy.toFixed(1));
        dot.style.display = "block";
        tip.textContent = `${axes[idx]}: ${fmtInt(arr[idx])} def.`;
        tip.style.display = "block";
      });

      hit.addEventListener("mouseleave", () => {
        vline.style.display = "none";
        dot.style.display = "none";
        tip.style.display = "none";
      });
    });
  }

  /**
   * Exportador de lámina editorial 16:9 (1920x1080) en PNG de alta definición.
   */
  function exportScannerPng(UHIST, terrKey, winWeeks, cutLabel) {
    const res = analyzeTerritory(UHIST, terrKey, winWeeks);
    const syn = buildSynthesis(res);
    const W = 1920;
    const H = 1080;
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");

    // Fondo marfil cálido + barra superior terracota/burdeos
    ctx.fillStyle = "#fbf9f7";
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "#901031";
    ctx.fillRect(0, 0, W, 10);

    // Cabecera
    const padX = 56;
    ctx.fillStyle = "#901031";
    ctx.font = "800 18px 'Plus Jakarta Sans', system-ui, sans-serif";
    ctx.fillText(`MONITOR DE MORTALIDAD EN EL PERÚ · DETECCIÓN AUTOMÁTICA CIE-10 (UCOD OMS VOL. 2) · ${res.terrLabel.toUpperCase()}`, padX, 54);

    ctx.fillStyle = "#1c1917";
    ctx.font = "700 42px Georgia, 'Times New Roman', serif";
    ctx.fillText(syn.headline, padX, 106);

    // Subtítulo de síntesis con ajuste por palabra (sin cortar palabras)
    const plainSub = syn.isCalm
      ? `${res.windowTag} · Ningún grupo clínico supera el umbral conjunto (Z ≥ ${res.zThresh} y alza ≥ +25%). Contraste territorial SINADEF.`
      : `${res.windowTag} · ${syn.ratioText} · La sincronía plantea la hipótesis de concurrencia entre dengue, calor extremo e influenza (no atribuye causalidad individual).`;
    ctx.fillStyle = "#44403c";
    ctx.font = "600 19.5px 'Plus Jakarta Sans', system-ui, sans-serif";
    const maxSubW = W - padX * 2;
    const words = plainSub.split(/\s+/);
    let line1 = "";
    let line2 = "";
    for (const wd of words) {
      const cand = line1 ? `${line1} ${wd}` : wd;
      if (!line2 && ctx.measureText(cand).width <= maxSubW) {
        line1 = cand;
      } else {
        line2 = line2 ? `${line2} ${wd}` : wd;
      }
    }
    ctx.fillText(line1, padX, 142);
    if (line2) ctx.fillText(line2, padX, 168);

    // Helper para dibujar una tarjeta de curva en canvas
    function drawCard(x, y, w, h, item, badgeText, variant, rankNum) {
      // Caja blanca
      ctx.fillStyle = variant === "spike" ? "#ffffff" : "#f7f5f3";
      ctx.strokeStyle = variant === "spike" ? "#e4dbdd" : "#dfd9d7";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 14);
      ctx.fill();
      ctx.stroke();

      // Acento izquierdo sutil
      const accent = variant === "spike" ? "#901031" : variant === "ctrl" ? "#177b75" : variant === "cert" ? "#5b488a" : "#b45309";
      ctx.fillStyle = accent;
      ctx.fillRect(x, y + 14, 5, 36);

      // Título de la causa
      ctx.fillStyle = "#1c1917";
      ctx.font = "800 21px 'Plus Jakarta Sans', system-ui, sans-serif";
      const prefix = rankNum ? `#${rankNum} · ` : "";
      ctx.fillText(`${prefix}${item.short}`, x + 20, y + 34);

      // Badge derecho (cambio o etiqueta)
      const chgTxt = badgeText || formatChangeBadge(item);
      ctx.font = "800 18px 'Plus Jakarta Sans', system-ui, sans-serif";
      const bwTxt = ctx.measureText(chgTxt).width + 22;
      ctx.fillStyle = variant === "spike" ? "#fdf0f3" : variant === "ctrl" ? "#e6f4f1" : variant === "cert" ? "#f1eff7" : "#fef5e7";
      ctx.beginPath();
      ctx.roundRect(x + w - bwTxt - 16, y + 14, bwTxt, 28, 14);
      ctx.fill();
      ctx.fillStyle = accent;
      ctx.fillText(chgTxt, x + w - bwTxt - 5, y + 34);

      // Métrica principal + detalle alineado a la derecha (nunca colisiona)
      ctx.fillStyle = accent;
      ctx.font = "700 31px Georgia, serif";
      ctx.fillText(`${fmtSigned(item.delta)} def.`, x + 20, y + 72);

      ctx.fillStyle = "#6b6461";
      ctx.font = "600 15.5px 'Plus Jakarta Sans', system-ui, sans-serif";
      ctx.textAlign = "right";
      ctx.fillText(`${fmtInt(item.obs)} vs. ${fmtInt(Math.round(item.exp))} esp. · Z = ${item.z >= 0 ? "+" : ""}${item.z.toFixed(1)}`, x + w - 18, y + 69);
      ctx.textAlign = "left";

      // Área del gráfico
      const gx = x + 56;
      const gy = y + 90;
      const gw = w - 74;
      const gh = h - 122;
      const arr = item.series;
      const n = arr.length;
      const maxV = Math.max(4, ...arr, item.expWeekly * 1.15);
      const yMax = maxV * 1.12;
      const xOf = (i) => gx + (i / (n - 1)) * gw;
      const yOf = (v) => gy + gh - (Math.max(0, v) / yMax) * gh;

      // Grid horizontal Y
      ctx.strokeStyle = "#eee8e9";
      ctx.lineWidth = 1;
      [0, Math.round(maxV / 2), Math.round(maxV)].forEach((tv) => {
        const ty = yOf(tv);
        ctx.beginPath();
        ctx.moveTo(gx, ty);
        ctx.lineTo(gx + gw, ty);
        ctx.stroke();
        ctx.fillStyle = "#8b8380";
        ctx.font = "600 13px 'Plus Jakarta Sans', sans-serif";
        ctx.textAlign = "right";
        ctx.fillText(fmtInt(tv), gx - 8, ty + 4);
      });
      ctx.textAlign = "left";

      // Líneas verticales de año + etiquetas
      [2024, 2025, 2026].forEach((yr) => {
        const fi = res.parsedAxes.findIndex((p) => p.y === yr);
        const mi = res.parsedAxes.findIndex((p) => p.y === yr && p.w >= 26);
        if (fi > 0) {
          ctx.save();
          ctx.setLineDash([4, 4]);
          ctx.strokeStyle = "#dfd8d9";
          ctx.beginPath();
          ctx.moveTo(xOf(fi), gy);
          ctx.lineTo(xOf(fi), gy + gh);
          ctx.stroke();
          ctx.restore();
        }
        const li = mi >= 0 ? mi : fi;
        if (li >= 0) {
          ctx.fillStyle = yr === 2026 ? "#901031" : "#78716c";
          ctx.font = `${yr === 2026 ? "800" : "600"} 14px 'Plus Jakarta Sans', sans-serif`;
          ctx.textAlign = "center";
          ctx.fillText(String(yr), xOf(li), gy + gh + 20);
        }
      });
      ctx.textAlign = "left";

      // Banda sombreada sincronizada
      const bx1 = xOf(Math.max(0, res.winStartIdx - 0.5));
      const bx2 = xOf(res.winEndIdx) + 4;
      ctx.fillStyle =
        variant === "spike"
          ? "rgba(144,16,49,0.14)"
          : variant === "ctrl"
            ? "rgba(23,123,117,0.10)"
            : variant === "mod"
              ? "rgba(180,83,9,0.11)"
              : "rgba(109,77,179,0.12)";
      ctx.fillRect(bx1, gy, Math.max(12, bx2 - bx1), gh);

      // Área
      ctx.fillStyle =
        variant === "spike"
          ? "rgba(216,232,232,0.9)"
          : variant === "ctrl"
            ? "rgba(230,242,240,0.85)"
            : variant === "mod"
              ? "rgba(247,239,226,0.85)"
              : "rgba(236,232,245,0.85)";
      ctx.beginPath();
      ctx.moveTo(xOf(0), gy + gh);
      for (let i = 0; i < n; i++) ctx.lineTo(xOf(i), yOf(arr[i]));
      ctx.lineTo(xOf(n - 1), gy + gh);
      ctx.closePath();
      ctx.fill();

      // Línea punteada esperada
      ctx.save();
      ctx.setLineDash([6, 4]);
      ctx.strokeStyle = "#177b75";
      ctx.lineWidth = 2;
      const ye = yOf(item.expWeekly);
      ctx.beginPath();
      ctx.moveTo(gx, ye);
      ctx.lineTo(gx + gw, ye);
      ctx.stroke();
      ctx.restore();

      // Línea observada
      ctx.strokeStyle = variant === "spike" ? "#1f3338" : variant === "ctrl" ? "#3b5957" : variant === "mod" ? "#6b4c24" : "#564580";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        if (i === 0) ctx.moveTo(xOf(i), yOf(arr[i]));
        else ctx.lineTo(xOf(i), yOf(arr[i]));
      }
      ctx.stroke();

      // Cola en anomalía destacada
      if (variant === "spike") {
        ctx.strokeStyle = "#901031";
        ctx.lineWidth = 3.8;
        ctx.beginPath();
        const s0 = Math.max(0, res.winStartIdx - 1);
        for (let i = s0; i <= res.winEndIdx; i++) {
          if (i === s0) ctx.moveTo(xOf(i), yOf(arr[i]));
          else ctx.lineTo(xOf(i), yOf(arr[i]));
        }
        ctx.stroke();
      }

      // Punto pico
      let pi = res.winEndIdx;
      for (let i = res.winStartIdx; i <= res.winEndIdx; i++) if (arr[i] >= arr[pi]) pi = i;
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(xOf(pi), yOf(arr[pi]), 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Grilla principal 3x2 (hasta 6 causas en anomalía)
    const spikes = res.clinicalSpikes.slice(0, 6);
    const cols = 3;
    const gap = 20;
    const cardW = (W - padX * 2 - gap * (cols - 1)) / cols;
    const topY = 192;
    const cardH = 264;

    if (spikes.length > 0) {
      spikes.forEach((item, idx) => {
        const c = idx % cols;
        const r = Math.floor(idx / cols);
        drawCard(padX + c * (cardW + gap), topY + r * (cardH + gap), cardW, cardH, item, null, "spike", idx + 1);
      });
    } else {
      // Si no hay disparo (ej. Sierra/Selva), mostrar top 6 clínicas en tono calmo
      res.clinicalOther.slice(0, 6).forEach((item, idx) => {
        const c = idx % cols;
        const r = Math.floor(idx / cols);
        drawCard(padX + c * (cardW + gap), topY + r * (cardH + gap), cardW, cardH, item, fmtPct(item.pct, 1), "ctrl", null);
      });
    }

    // Franja inferior de falsación interna y certificación (3 tarjetas compactas)
    const falsY = topY + 2 * (cardH + gap) + 8;
    const falsH = 238;
    const falsItems = [];
    if (res.negControlItem) {
      falsItems.push({
        item: res.negControlItem,
        badge: `Control negativo · ${fmtPct(res.negControlItem.pct, 1)}`,
        variant: "ctrl",
      });
    }
    const neo = res.clinicalOther.find((x) => x.bucket.toLowerCase().includes("neoplas")) || res.clinicalOther[0];
    if (neo) {
      const modLbl = neo.z >= 3 && neo.pct >= 10 ? `Alza moderada · ${fmtPct(neo.pct, 1)}` : `Sin disparo · ${fmtPct(neo.pct, 1)}`;
      falsItems.push({ item: neo, badge: modLbl, variant: neo.z >= 3 && neo.pct >= 10 ? "mod" : "ctrl" });
    }
    if (res.certItem) {
      falsItems.push({
        item: res.certItem,
        badge: `Certificación · ${fmtPct(res.certItem.pct, 1)}`,
        variant: "cert",
      });
    }
    falsItems.slice(0, 3).forEach((f, idx) => {
      drawCard(padX + idx * (cardW + gap), falsY, cardW, falsH, f.item, f.badge, f.variant, null);
    });

    // Pie de página con trazabilidad
    ctx.strokeStyle = "#e5dcde";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(padX, H - 56);
    ctx.lineTo(W - padX, H - 56);
    ctx.stroke();

    ctx.fillStyle = "#57534e";
    ctx.font = "600 16px 'Plus Jakarta Sans', system-ui, sans-serif";
    ctx.fillText(
      `Fuente: SINADEF / REUNIS (MINSA) · Corte: ${cutLabel || "dic. 2026"} · Base estacional: mismas semanas 2024–2025 · Regla: Z ≥ ${res.zThresh} y alza ≥ +25% (o ≥ 2×), ordenadas por exceso absoluto (+def.)`,
      padX,
      H - 25
    );
    ctx.textAlign = "right";
    ctx.fillStyle = "#901031";
    ctx.font = "800 16px 'Plus Jakarta Sans', system-ui, sans-serif";
    ctx.fillText("dengue-peru-heatmap-2026.pages.dev/sinadef/", W - padX, H - 25);

    const safeTerr = res.terrKey.replace(/[^A-Za-z0-9_-]+/g, "_");
    const link = document.createElement("a");
    link.download = `sinadef_zoom_causal_${safeTerr}_${res.winWeeks}sem.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
  }

  /**
   * Monta el escáner interactivo (mode: "full" para Explicar | "compact" para Nota de política).
   */
  function mount(container, UHIST, options) {
    if (!container || !UHIST || !UHIST.territories) return null;
    const opts = options || {};
    const isCompact = opts.mode === "compact";
    const cutLabel = opts.cutLabel || "dic. 2026";
    let curTerr = UHIST.territories[opts.defaultTerritory] ? opts.defaultTerritory : "COSTA_9";
    let curWin = opts.defaultWeeks || 4;

    const macroKeys = isCompact
      ? ["COSTA_9", "LIMA_CALLAO", "NACIONAL", "SIERRA_SELVA_17"].filter((k) => UHIST.territories[k])
      : (UHIST.macro_keys || ["COSTA_9", "NACIONAL", "LIMA_CALLAO", "SIERRA_SELVA_17"]).filter((k) => UHIST.territories[k]);
    // En modo completo poner COSTA_9 primero en las píldoras si está disponible
    if (!isCompact && macroKeys.includes("COSTA_9")) {
      const idx = macroKeys.indexOf("COSTA_9");
      macroKeys.splice(idx, 1);
      macroKeys.unshift("COSTA_9");
    }

    function render() {
      const res = analyzeTerritory(UHIST, curTerr, curWin);
      const syn = buildSynthesis(res);
      const seriesMap = {};

      // Curva agregada (8 bloques naturales)
      seriesMap["__NAT__"] = res.natSeries;
      res.clinicalSpikes.forEach((it) => (seriesMap[it.bucket] = it.series));
      res.clinicalOther.forEach((it) => (seriesMap[it.bucket] = it.series));
      if (res.negControlItem) seriesMap[res.negControlItem.bucket] = res.negControlItem.series;
      if (res.certItem) seriesMap[res.certItem.bucket] = res.certItem.series;

      // Tarjetas de causas clínicas en disparo simultáneo
      const spikeCardsHtml =
        res.clinicalSpikes.length > 0
          ? `<div class="uscan-grid">
              ${res.clinicalSpikes
                .map((it, idx) => {
                  const badge = formatChangeBadge(it);
                  const svgHtml = renderSyncedSvg(it.series, res.axes, res.parsedAxes, res.winStartIdx, res.winEndIdx, it.expWeekly, {
                    width: 310,
                    height: isCompact ? 104 : 114,
                    variant: "spike",
                    aria: `${it.label} en ${res.terrLabel}`,
                  }).replace(
                    'data-uscan-chart="',
                    `data-series-key="${esc(it.bucket)}" data-exp-weekly="${it.expWeekly.toFixed(2)}" data-uscan-chart="`
                  );
                  return `
                    <article class="uscan-card" data-jump-cause="${esc(it.bucket)}" title="Clic para explorar ${esc(it.label)} en detalle">
                      <div class="uscan-card-top">
                        <div class="uscan-card-name"><span class="uscan-rank">#${idx + 1}</span>${esc(it.short)}</div>
                        <span class="uscan-pct">${esc(badge)}</span>
                      </div>
                      <div class="uscan-card-kpi">
                        <span class="uscan-delta">${fmtSigned(it.delta)}</span>
                        <span class="uscan-card-sub">${fmtInt(it.obs)} vs. ${fmtInt(Math.round(it.exp))} esp. · Z=${it.z >= 0 ? "+" : ""}${it.z.toFixed(1)}</span>
                      </div>
                      ${svgHtml}
                    </article>`;
                })
                .join("")}
            </div>`
          : `<div class="uscan-empty">
              <strong>Sin disparo simultáneo de causas clínicas en ${esc(res.terrLabel)} (${esc(res.windowTag)})</strong>
              <p>Ninguna causa clínica supera simultáneamente Z ≥ ${res.zThresh} y alza ≥ +25%. Este contraste territorial refuerza que el exceso costero no responde a un cambio general del registro SINADEF.</p>
              ${
                curTerr !== "COSTA_9"
                  ? `<button type="button" class="uscan-btn is-primary" data-uscan-terr="COSTA_9">Comparar con Costa (9 reg.) →</button>`
                  : ""
              }
            </div>`;

      // Tira de falsación interna y calidad de certificación (Control negativo + Fragilidad + Código basura)
      const falsCards = [];
      if (res.negControlItem) {
        const nc = res.negControlItem;
        const svgNc = renderSyncedSvg(nc.series, res.axes, res.parsedAxes, res.winStartIdx, res.winEndIdx, nc.expWeekly, {
          width: 300,
          height: 76,
          variant: "calm",
          strokeW: 1.35,
          aria: `Control negativo: ${nc.label}`,
        }).replace('data-uscan-chart="', `data-series-key="${esc(nc.bucket)}" data-exp-weekly="${nc.expWeekly.toFixed(2)}" data-uscan-chart="`);
        falsCards.push(`
          <div class="uscan-fals-card" data-jump-cause="${esc(nc.bucket)}">
            <span class="uscan-badge is-ctrl">Control negativo estricto</span>
            <div class="uscan-fals-name">${esc(nc.label)}</div>
            <div class="uscan-fals-stat">${fmtSigned(nc.delta)} def. (${fmtPct(nc.pct, 1)} · Z=${nc.z >= 0 ? "+" : ""}${nc.z.toFixed(1)})</div>
            ${svgNc}
            <div class="uscan-fals-note">Sin quiebre vertical; descarta un artefacto masivo de carga del sistema.</div>
          </div>`);
      }

      const neo = res.clinicalOther.find((x) => x.bucket.toLowerCase().includes("neoplas")) || res.clinicalOther[0];
      if (neo) {
        const isMod = neo.z >= 3 && neo.pct >= 10;
        const svgNeo = renderSyncedSvg(neo.series, res.axes, res.parsedAxes, res.winStartIdx, res.winEndIdx, neo.expWeekly, {
          width: 300,
          height: 76,
          variant: "calm",
          strokeW: 1.35,
          aria: neo.label,
        }).replace('data-uscan-chart="', `data-series-key="${esc(neo.bucket)}" data-exp-weekly="${neo.expWeekly.toFixed(2)}" data-uscan-chart="`);
        falsCards.push(`
          <div class="uscan-fals-card" data-jump-cause="${esc(neo.bucket)}">
            <span class="uscan-badge ${isMod ? "is-mod" : "is-ctrl"}">${isMod ? "Alza moderada · fragilidad" : "Sin disparo abrupto"}</span>
            <div class="uscan-fals-name">${esc(neo.label)}</div>
            <div class="uscan-fals-stat">${fmtSigned(neo.delta)} def. (${fmtPct(neo.pct, 1)} · Z=${neo.z >= 0 ? "+" : ""}${neo.z.toFixed(1)})</div>
            ${svgNeo}
            <div class="uscan-fals-note">${
              isMod
                ? "Variación muy inferior a las causas agudas; compatible con fragilidad basal ante estrés térmico o viral."
                : "Evolución dentro del patrón estacional habitual para estas semanas."
            }</div>
          </div>`);
      }

      if (res.certItem) {
        const ci = res.certItem;
        const svgCi = renderSyncedSvg(ci.series, res.axes, res.parsedAxes, res.winStartIdx, res.winEndIdx, ci.expWeekly, {
          width: 300,
          height: 76,
          variant: "cert",
          strokeW: 1.35,
          aria: ci.label,
        }).replace('data-uscan-chart="', `data-series-key="${esc(ci.bucket)}" data-exp-weekly="${ci.expWeekly.toFixed(2)}" data-uscan-chart="`);
        falsCards.push(`
          <div class="uscan-fals-card" data-jump-cause="${esc(ci.bucket)}">
            <span class="uscan-badge is-cert">Certificación (no enfermedad)</span>
            <div class="uscan-fals-name">${esc(ci.label)}</div>
            <div class="uscan-fals-stat">${fmtSigned(ci.delta)} def. (${fmtPct(ci.pct, 1)} · Z=${ci.z >= 0 ? "+" : ""}${ci.z.toFixed(1)})</div>
            ${svgCi}
            <div class="uscan-fals-note">Registros terminales inespecíficos (paro/FMO); reflejan presión diagnóstica en urgencias.</div>
          </div>`);
      }

      // Barra proporcional Dengue vs. Otras causas en disparo
      const splitBarHtml =
        !syn.isCalm && res.spikeExcessSum > 0
          ? `<div class="uscan-split-box">
              <div class="uscan-split-labels">
                <span><strong style="color:#901031;">Dengue certificado: ${res.dengueSharePct.toFixed(1)}%</strong> (${fmtSigned(res.dengueDelta)})</span>
                <span><strong style="color:#1b5f63;">Otras ${Math.max(0, res.clinicalSpikes.length - (res.dengueDelta > 0 ? 1 : 0))} causas: ${(100 - res.dengueSharePct).toFixed(1)}%</strong> (${fmtSigned(res.otherSpikesDelta)})</span>
              </div>
              <div class="uscan-split-track" role="img" aria-label="${esc(syn.ratioText)}">
                <div class="uscan-split-deng" style="width:${Math.max(res.dengueDelta > 0 ? 2 : 0, Math.min(100, res.dengueSharePct)).toFixed(1)}%;"></div>
                <div class="uscan-split-other" style="width:${Math.max(0, 100 - Math.max(res.dengueDelta > 0 ? 2 : 0, Math.min(100, res.dengueSharePct))).toFixed(1)}%;"></div>
              </div>
            </div>`
          : "";

      // Nivel 1 (Macro 1 -> N solo en modo completo; banner compacto en Nota de política)
      let level1Html = "";
      if (isCompact) {
        level1Html = `
          <div class="uscan-compact-banner ${syn.isCalm ? "is-calm" : ""}">
            <div>
              <div class="uscan-syn-k">${esc(syn.kicker)} · ${esc(res.terrLabel)}</div>
              <div class="uscan-syn-h" style="font-size:17px;margin:2px 0 4px;">${esc(syn.headline)}</div>
              <p class="uscan-syn-p" style="font-size:12px;">${syn.body}</p>
            </div>
            <div>${splitBarHtml}</div>
          </div>`;
      } else {
        const macroSvg = renderSyncedSvg(res.natSeries, res.axes, res.parsedAxes, res.winStartIdx, res.winEndIdx, res.natStats.expWeekly, {
          width: 520,
          height: 146,
          pl: 42,
          variant: syn.isCalm ? "calm" : "spike",
          strokeW: 1.8,
          aria: `Causas naturales monitoreadas en ${res.terrLabel}`,
        }).replace('data-uscan-chart="', `data-series-key="__NAT__" data-exp-weekly="${res.natStats.expWeekly.toFixed(2)}" data-uscan-chart="`);

        level1Html = `
          <div class="uscan-macro">
            <div class="uscan-macro-chart">
              <div class="uscan-macro-top">
                <span class="uscan-macro-label">1 · Causas naturales monitoreadas (8 bloques UCOD · ${esc(res.terrLabel)})</span>
                <span class="uscan-macro-meta">${fmtSigned(res.natStats.delta)} (${fmtPct(res.natStats.pct, 1)}) · ${esc(res.windowTag)}</span>
              </div>
              ${macroSvg}
            </div>
            <div class="uscan-synthesis ${syn.isCalm ? "is-calm" : ""}">
              <div>
                <div class="uscan-syn-k">${esc(syn.kicker)}</div>
                <h3 class="uscan-syn-h">${esc(syn.headline)}</h3>
                <p class="uscan-syn-p" style="margin-top:5px;">${syn.body}</p>
              </div>
              ${splitBarHtml}
            </div>
          </div>
          <div class="uscan-connector">
            <span class="uscan-connector-pill ${syn.isCalm ? "is-calm" : ""}">
              ↓ 2 · Zoom automático por causa básica (CIE-10 OMS Vol. 2) · Umbral: Z ≥ ${res.zThresh} y ≥ +25% · Ordenadas por exceso absoluto (+def.)
            </span>
          </div>`;
      }

      const contrastKey = curTerr === "SIERRA_SELVA_17" ? "COSTA_9" : "SIERRA_SELVA_17";
      const contrastLbl = curTerr === "SIERRA_SELVA_17" ? "Volver a Costa (9 reg.) →" : "Contrastar con Sierra / Selva (17 reg.) →";

      container.innerHTML = `
        <div class="uscan-wrap ${isCompact ? "is-compact" : ""}">
          <div class="uscan-head">
            <div>
              <div class="uscan-eyebrow"><span class="uscan-dot"></span> ${isCompact ? "ZOOM CAUSAL AUTOMÁTICO · CURVAS CIE-10 SINCRONIZADAS (2024–2026)" : "ESCÁNER AUTOMÁTICO DE CAUSAS EN ANOMALÍA (1 → N)"}</div>
              <h3 class="uscan-title">${
                isCompact
                  ? `La anomalía no se limita al dengue: causas básicas (UCOD) en disparo simultáneo`
                  : `Del exceso natural a las causas que quiebran al mismo tiempo`
              }</h3>
              <p class="uscan-sub">${
                isCompact
                  ? `Detección automática sobre curvas semanales 2024–2026 (${esc(res.windowTag)} vs. base estacional 2024–2025), ordenadas por exceso absoluto.`
                  : `Selecciona cualquier territorio para detectar automáticamente qué causas básicas (CIE-10 OMS Vol. 2) rompen su patrón 2024–2025 en la misma ventana, junto a su control negativo.`
              }</p>
            </div>
            <div class="uscan-actions">
              <button type="button" class="uscan-btn is-primary" data-uscan-png="1" title="Exportar lámina editorial 16:9 (1920×1080) lista para compartir">⬇ Descargar lámina PNG</button>
              ${
                isCompact
                  ? `<button type="button" class="uscan-btn" data-uscan-open-full="1">Abrir escáner completo →</button>`
                  : ""
              }
            </div>
          </div>

          <div class="uscan-toolbar">
            <div class="uscan-pills" role="tablist" aria-label="Territorio del escáner causal">
              ${macroKeys
                .map(
                  (k) =>
                    `<button type="button" class="uscan-pill ${curTerr === k ? "active" : ""}" data-uscan-terr="${esc(k)}">${esc(UHIST.territories[k].label)}</button>`
                )
                .join("")}
              ${
                !isCompact
                  ? `<select class="uscan-select" data-uscan-reg="1" aria-label="Elegir región">
                      <option value="">Región (26)…</option>
                      ${(UHIST.region_keys || [])
                        .map((k) => `<option value="${esc(k)}" ${curTerr === k ? "selected" : ""}>${esc(UHIST.territories[k].label)}</option>`)
                        .join("")}
                    </select>
                    <select class="uscan-select" data-uscan-city="1" aria-label="Elegir ciudad">
                      <option value="">Ciudad (17)…</option>
                      ${(UHIST.city_keys || [])
                        .map((k) => `<option value="${esc(k)}" ${curTerr === k ? "selected" : ""}>${esc(UHIST.territories[k].label)}</option>`)
                        .join("")}
                    </select>`
                  : ""
              }
            </div>
            <div class="uscan-win-group" role="group" aria-label="Ventana de detección">
              <button type="button" class="uscan-win-btn ${curWin === 4 ? "active" : ""}" data-uscan-win="4">4 sem. (SE 48–51)</button>
              <button type="button" class="uscan-win-btn ${curWin === 1 ? "active" : ""}" data-uscan-win="1">Últ. sem. (SE 51 prov.)</button>
            </div>
          </div>

          ${level1Html}
          ${spikeCardsHtml}

          <div class="uscan-fals-head">
            <span class="uscan-fals-title">3 · Falsación interna y calidad de certificación (${esc(res.terrLabel)})</span>
            <button type="button" class="uscan-btn" data-uscan-terr="${esc(contrastKey)}" style="padding:4px 9px;font-size:11.2px;">${esc(contrastLbl)}</button>
          </div>
          <div class="uscan-fals-grid">${falsCards.join("")}</div>

          <div class="uscan-foot">
            <div class="uscan-legend">
              <span class="uscan-leg-item"><span class="uscan-sw" style="background:#1f3338;"></span> Observado semanal (2024–2026)</span>
              <span class="uscan-leg-item"><span class="uscan-sw-dash"></span> Promedio esperado mismas sem. 2024–25</span>
              <span class="uscan-leg-item"><span class="uscan-sw-band"></span> Ventana activa (${esc(res.windowTag)})</span>
            </div>
            <span>Escala Y propia por causa · Eje X sincronizado · Clic en cualquier tarjeta para abrir su curva completa</span>
          </div>
        </div>`;

      // Wire events
      wireSvgHover(container, seriesMap, res.axes);

      container.querySelectorAll("[data-uscan-terr]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const k = btn.dataset.uscanTerr;
          if (UHIST.territories[k]) {
            curTerr = k;
            render();
            if (typeof opts.onTerritoryChange === "function") opts.onTerritoryChange(curTerr);
          }
        });
      });

      container.querySelectorAll("[data-uscan-win]").forEach((btn) => {
        btn.addEventListener("click", () => {
          curWin = Number(btn.dataset.uscanWin) || 4;
          render();
        });
      });

      const regSel = container.querySelector("[data-uscan-reg]");
      if (regSel) {
        regSel.addEventListener("change", (e) => {
          if (e.target.value && UHIST.territories[e.target.value]) {
            curTerr = e.target.value;
            render();
            if (typeof opts.onTerritoryChange === "function") opts.onTerritoryChange(curTerr);
          }
        });
      }

      const citySel = container.querySelector("[data-uscan-city]");
      if (citySel) {
        citySel.addEventListener("change", (e) => {
          if (e.target.value && UHIST.territories[e.target.value]) {
            curTerr = e.target.value;
            render();
            if (typeof opts.onTerritoryChange === "function") opts.onTerritoryChange(curTerr);
          }
        });
      }

      const pngBtn = container.querySelector("[data-uscan-png]");
      if (pngBtn) {
        pngBtn.addEventListener("click", () => exportScannerPng(UHIST, curTerr, curWin, cutLabel));
      }

      const fullBtn = container.querySelector("[data-uscan-open-full]");
      if (fullBtn && typeof opts.onOpenFull === "function") {
        fullBtn.addEventListener("click", () => opts.onOpenFull(curTerr, curWin));
      }

      container.querySelectorAll("[data-jump-cause]").forEach((card) => {
        card.addEventListener("click", () => {
          if (typeof opts.onSelectCause === "function") {
            opts.onSelectCause(curTerr, card.dataset.jumpCause);
          }
        });
      });
    }

    render();

    return {
      setTerritory(terrKey, winWeeks) {
        if (terrKey && UHIST.territories[terrKey]) curTerr = terrKey;
        if (winWeeks) curWin = winWeeks;
        render();
      },
    };
  }

  window.SinadefUcodScanner = {
    analyzeTerritory,
    exportScannerPng,
    mount,
  };
})();
