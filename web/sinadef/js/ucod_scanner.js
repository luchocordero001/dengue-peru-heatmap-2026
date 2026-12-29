/* ========================================================================= */
/* ESCÁNER AUTOMÁTICO DE CAUSAS CIE-10 (1 -> N · SANKEY · ESCALERA/ANATOMÍA) */
/* Detecta y agrupa automáticamente causas básicas UCOD (OMS Vol. 2) sobre   */
/* el 100% de defunciones (12 bloques), con 3 vistas vivas sincronizadas y   */
/* exportador PNG 16:9 (1920x1080) para la vista activa.                     */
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
    "Digestivo / Hepatico": "Digestivo / Hepático",
    "Otras causas especificas": "Otras causas específicas (G, N, F…)",
    "Codigo basura / Terminal inespecifico": "Código basura / Terminal inespecífico",
    "Sin causa / vacio": "Sin causa / vacío",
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
    "Digestivo / Hepatico": "Digestivo / Hepático",
    "Otras causas especificas": "Otras causas específicas",
    "Codigo basura / Terminal inespecifico": "Código basura",
    "Sin causa / vacio": "Sin causa / vacío",
    "Causas externas / violentas": "Causas externas",
  };

  // Los 7 bloques clínicos primarios evaluados para el disparo agudo del mosaico 1->N
  const PRIMARY_CLINICAL = new Set([
    "Neumonia / IRA / Virus resp.",
    "Cardiovascular / Cerebrovascular",
    "Dengue (A97/A90/A91)",
    "Respiratorio cronico (EPOC/Fibrosis)",
    "Diabetes / Renal / Metabolico",
    "Sepsis / Shock septico (sin foco)",
    "Neoplasias / Cancer",
  ]);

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

  const niceLabel = (b) => NICE_LABELS[b] || b;
  const shortLabel = (b) => SHORT_LABELS[b] || b.split(" (")[0];
  const isExternal = (b) => b.toLowerCase().includes("externas");
  const isGarbage = (b) => b.toLowerCase().includes("basura");
  const isDengue = (b) => b.toLowerCase().includes("dengue");
  const isNeoplasia = (b) => b.toLowerCase().includes("neoplas");

  function parseYW(axisStr) {
    const parts = String(axisStr).replace("W", "-").replace("S", "-").split("-");
    return { y: parseInt(parts[0], 10), w: parseInt(parts[parts.length - 1], 10) };
  }

  function formatChangeBadge(item) {
    if (item.exp < 15 && item.obs > 0) {
      const baseDisp = item.exp < 1 ? item.exp.toFixed(1) : fmtInt(Math.round(item.exp));
      return `${baseDisp} → ${fmtInt(item.obs)}`;
    }
    return fmtPct(item.pct, Math.abs(item.pct) >= 100 ? 0 : 1);
  }

  const SEG_LABELS = {
    ALL: "Todos",
    SIS: "SIS",
    ESSALUD: "EsSalud",
    PRIVADOS: "Privados",
    SANIDADES: "Sanidades",
  };

  /**
   * Motor estadístico unificado sobre los 12 bloques UCOD (100% de defunciones).
   */
  function analyzeTerritory(UHIST, terrKey, winWeeks, segKey) {
    const axes = UHIST.axes || [];
    const n = axes.length;
    const resolvedKey = UHIST.territories[terrKey]
      ? terrKey
      : UHIST.territories.COSTA_9
        ? "COSTA_9"
        : "NACIONAL";
    const baseTerr = UHIST.territories[resolvedKey];
    const activeSeg = segKey && segKey !== "ALL" && UHIST.by_seguro?.[resolvedKey]?.[segKey] ? segKey : "ALL";
    const segPayload = activeSeg !== "ALL" ? UHIST.by_seguro[resolvedKey][activeSeg] : null;
    const terr = segPayload
      ? {
          ...baseTerr,
          label: `${baseTerr.label} · ${SEG_LABELS[activeSeg] || activeSeg}`,
          series: segPayload.series,
          dengue_audit: segPayload.dengue_audit,
        }
      : baseTerr;
    const buckets = UHIST.buckets || Object.keys(terr.series || {});
    const wCount = Math.max(1, Math.min(winWeeks || 4, n));

    const winStartIdx = n - wCount;
    const winEndIdx = n - 1;
    const parsedAxes = axes.map(parseYW);
    const activeWeekNums = [];
    for (let i = winStartIdx; i <= winEndIdx; i++) activeWeekNums.push(parsedAxes[i].w);

    const wStartLabel = parsedAxes[winStartIdx]?.w ?? 49;
    const wEndLabel = parsedAxes[winEndIdx]?.w ?? 52;
    const w4StartLabel = parsedAxes[Math.max(0, n - 4)]?.w ?? Math.max(1, wEndLabel - 3);
    const windowTag = wCount === 1 ? `SE ${wEndLabel} (provisional)` : `SE ${wStartLabel}–${wEndLabel} (${wCount} sem.)`;

    const idx24 = [];
    const idx25 = [];
    for (let i = 0; i < n; i++) {
      if (parsedAxes[i].y === 2024 && activeWeekNums.includes(parsedAxes[i].w)) idx24.push(i);
      if (parsedAxes[i].y === 2025 && activeWeekNums.includes(parsedAxes[i].w)) idx25.push(i);
    }

    const scoreArr = (arr) => {
      let obs = 0;
      for (let i = winStartIdx; i <= winEndIdx; i++) obs += Number(arr[i] || 0);
      let s24 = 0, s25 = 0;
      idx24.forEach((i) => (s24 += Number(arr[i] || 0)));
      idx25.forEach((i) => (s25 += Number(arr[i] || 0)));
      const exp = idx24.length && idx25.length ? 0.5 * (s24 + s25) : Math.max(s24, s25);
      const delta = obs - exp;
      const pct = exp > 0 ? (100 * delta) / exp : obs > 0 ? 9999 : 0;
      const z = delta / Math.sqrt(Math.max(1, 1.5 * exp));
      const expWeekly = exp / wCount;
      return { obs, exp, expWeekly, delta, pct, z };
    };

    // Serie agregada: 100% de defunciones (todas) y 100% de mortalidad natural (excluyendo externas)
    const allSeries = new Array(n).fill(0);
    const natSeries = new Array(n).fill(0);
    buckets.forEach((b) => {
      const arr = terr.series[b] || [];
      const ext = isExternal(b);
      for (let i = 0; i < n; i++) {
        const v = Number(arr[i] || 0);
        allSeries[i] += v;
        if (!ext) natSeries[i] += v;
      }
    });
    const allStats = scoreArr(allSeries);
    const natStats = scoreArr(natSeries);
    const hasFull12 = buckets.some((b) => b.toLowerCase().includes("otras causas"));

    const isSmallTerr = natStats.obs < (wCount === 1 ? 260 : 900);
    const zThresh = wCount === 1 ? 3.2 : isSmallTerr ? 3.2 : 4.0;
    const minDelta = wCount === 1 ? (isSmallTerr ? 4 : 10) : isSmallTerr ? 8 : 15;

    const clinicalSpikes = [];
    const clinicalOther = [];
    const restNatural = [];
    let certItem = null;
    let negControlItem = null;
    const allItems = [];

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
        item.layer = "ctrl";
        item.color = "#177b75";
        negControlItem = item;
      } else if (isGarbage(b)) {
        item.layer = "cert";
        item.color = "#6a5699";
        certItem = item;
        restNatural.push(item);
      } else if (PRIMARY_CLINICAL.has(b)) {
        const strongSpike =
          st.z >= zThresh &&
          st.delta >= minDelta &&
          (st.pct >= 25 || (st.exp < 15 && st.obs >= Math.max(8, 2 * st.exp)));
        if (strongSpike) {
          item.layer = item.isDengue ? "dengue" : "spike";
          item.color = item.isDengue ? "#901031" : "#c84b31";
          clinicalSpikes.push(item);
        } else {
          item.layer = isNeoplasia(b) && st.z >= 3 && st.pct >= 10 ? "mod" : "other";
          item.color = item.layer === "mod" ? "#c98b3a" : "#7f8c9b";
          clinicalOther.push(item);
          restNatural.push(item);
        }
      } else {
        item.layer = "other";
        item.color = b.toLowerCase().includes("vacio") ? "#a5aeb8" : b.toLowerCase().includes("digestivo") ? "#8c99a8" : "#7f8c9b";
        restNatural.push(item);
      }
      allItems.push(item);
    });

    clinicalSpikes.sort((a, b) => b.delta - a.delta);
    clinicalOther.sort((a, b) => b.delta - a.delta);
    restNatural.sort((a, b) => b.delta - a.delta);

    const spikeExcessSum = clinicalSpikes.reduce((acc, x) => acc + Math.max(0, x.delta), 0);
    const dengueItem = allItems.find((x) => x.isDengue) || null;
    const dengueDelta = dengueItem ? Math.max(0, dengueItem.delta) : 0;
    const otherSpikesDelta = clinicalSpikes.filter((x) => !x.isDengue).reduce((a, x) => a + Math.max(0, x.delta), 0);
    const restNatDelta = restNatural.reduce((a, x) => a + x.delta, 0);
    const ctrlDelta = negControlItem ? negControlItem.delta : 0;

    // Denominador principal: exceso total (cuando > 0) o suma de causas disparadas
    const denomTotal = allStats.delta > 0 ? allStats.delta : Math.max(1, spikeExcessSum);
    const denomNat = natStats.delta > 0 ? natStats.delta : Math.max(1, spikeExcessSum);
    const dengueShareTotal = (100 * dengueDelta) / denomTotal;
    const dengueShareNat = (100 * dengueDelta) / denomNat;
    const dengueShareSpike = spikeExcessSum > 0 ? (100 * dengueDelta) / spikeExcessSum : 0;

    const otherSpikeNames = clinicalSpikes
      .filter((x) => !x.isDengue)
      .slice(0, 5)
      .map((x) => x.short.toLowerCase().replace(/\bira\b/g, "IRA"));

    // Auditoría de dengue (raw A -> raw A-F -> UCOD) desde el JSON si está presente
    const daRaw = terr.dengue_audit ? (wCount === 1 ? terr.dengue_audit.w1 : terr.dengue_audit.w4) : null;
    const dengueAudit = daRaw || {
      raw_a: null,
      raw_af: null,
      ucod: dengueItem ? Math.round(dengueItem.obs) : 0,
    };

    return {
      terrKey: resolvedKey,
      terrLabel: terr.label,
      terrDesc: terr.desc || "",
      axes,
      parsedAxes,
      winWeeks: wCount,
      winStartIdx,
      winEndIdx,
      wStartLabel,
      wEndLabel,
      w4StartLabel,
      windowTag,
      zThresh,
      minDelta,
      hasFull12,
      allSeries,
      natSeries,
      allStats,
      natStats,
      clinicalSpikes,
      clinicalOther,
      restNatural,
      certItem,
      negControlItem,
      dengueItem,
      allItems,
      spikeExcessSum,
      dengueDelta,
      otherSpikesDelta,
      restNatDelta,
      ctrlDelta,
      dengueShareTotal,
      dengueShareNat,
      dengueShareSpike,
      otherSpikeNames,
      dengueAudit,
    };
  }

  function buildSynthesis(res) {
    const k = res.clinicalSpikes.length;
    if (k === 0) {
      return {
        isCalm: true,
        kicker: `SIN DISPARO SIMULTÁNEO · ${res.windowTag.toUpperCase()}`,
        headline: `Sin disparo simultáneo de causas clínicas en ${res.terrLabel}`,
        body: `Ningún grupo clínico supera el umbral conjunto (Z ≥ ${res.zThresh} y alza ≥ +25%). Exceso total en ventana: <strong>${fmtSigned(res.allStats.delta)}</strong> (${fmtPct(res.allStats.pct, 1)}). Sirve como contraste territorial frente a la costa.`,
        ratioText: null,
      };
    }

    const causeWord = k === 1 ? "causa clínica se dispara" : "causas clínicas se disparan a la vez";
    const headline = `${k} ${causeWord} (${fmtSigned(res.spikeExcessSum)} de ${fmtSigned(res.allStats.delta)} en exceso total)`;
    const otherList =
      res.otherSpikeNames.length > 1
        ? `${res.otherSpikeNames.slice(0, -1).join(", ")} y ${res.otherSpikeNames[res.otherSpikeNames.length - 1]}`
        : res.otherSpikeNames[0] || "otras causas clínicas";

    let body = "";
    if (res.dengueDelta > 0 && res.otherSpikesDelta > 0) {
      body = `El dengue certificado (<strong>${fmtSigned(res.dengueDelta)}</strong>) explica el <strong>${res.dengueShareTotal.toFixed(1)}%</strong> del exceso total (y ${res.dengueShareSpike.toFixed(1)}% dentro de las ${k} causas en disparo). El grueso se concentra en ${otherList}. La sincronía plantea investigar concurrencia de dengue, calor extremo e influenza; no atribuye causalidad individual.`;
    } else if (res.dengueDelta === 0) {
      body = `El exceso se concentra en ${otherList}, sin registro significativo de dengue certificado en esta ventana. Requiere investigar estrés térmico, virus respiratorios o subdiagnóstico local.`;
    } else {
      body = `El alza está concentrada casi íntegramente en dengue certificado (${fmtSigned(res.dengueDelta)}) en esta ventana.`;
    }

    return {
      isCalm: false,
      kicker: `DETECCIÓN AUTOMÁTICA · ${res.windowTag.toUpperCase()}`,
      headline,
      body,
      ratioText: `Dengue UCOD: ${res.dengueShareTotal.toFixed(1)}% del exceso total · Otras causas en disparo: ${((100 * res.otherSpikesDelta) / Math.max(1, res.allStats.delta)).toFixed(1)}%`,
    };
  }

  /**
   * Renderiza una curva sincronizada SVG 2024–2026.
   */
  function renderSyncedSvg(arr, axes, parsedAxes, winStartIdx, winEndIdx, expWeekly, opts) {
    const W = opts.width || 320;
    const H = opts.height || 114;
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

    let lineD = "";
    for (let i = 0; i < n; i++) {
      lineD += `${i === 0 ? "M" : "L"}${xOf(i).toFixed(1)},${yOf(arr[i]).toFixed(1)}`;
    }
    const areaD = `${lineD}L${xOf(n - 1).toFixed(1)},${(pt + ch).toFixed(1)}L${xOf(0).toFixed(1)},${(pt + ch).toFixed(1)}Z`;

    const segStart = Math.max(0, winStartIdx - 1);
    let tailD = "";
    for (let i = segStart; i <= winEndIdx; i++) {
      tailD += `${i === segStart ? "M" : "L"}${xOf(i).toFixed(1)},${yOf(arr[i]).toFixed(1)}`;
    }

    const bx1 = xOf(Math.max(0, winStartIdx - 0.5));
    const bx2 = xOf(winEndIdx) + 3;
    const bw = Math.max(8, bx2 - bx1);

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

    const yExp = yOf(expWeekly);
    const expLine = `<line x1="${pl}" y1="${yExp.toFixed(1)}" x2="${W - pr}" y2="${yExp.toFixed(1)}" stroke="#177b75" stroke-width="1.2" stroke-dasharray="4 3" opacity="0.82"/>`;

    let peakI = winEndIdx;
    for (let i = winStartIdx; i <= winEndIdx; i++) if (arr[i] >= arr[peakI]) peakI = i;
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
   * Construye el SVG dinámico del Flujo Proporcional (Sankey) para cualquier territorio y ventana.
   */
  function buildSankeySvgMarkup(res) {
    const W = 1200;
    const H = 540;
    const posItems = res.allItems.filter((x) => x.delta > 0.4);
    const negItems = res.allItems.filter((x) => x.delta <= 0.4);
    const posTotal = posItems.reduce((a, x) => a + x.delta, 0);

    if (posTotal < 5) {
      return {
        svg: `<svg class="uscan-sankey-svg" viewBox="0 0 ${W} 210" role="img" aria-label="Sin exceso positivo en ${esc(res.terrLabel)}">
          <rect x="20" y="20" width="${W - 40}" height="170" rx="14" fill="#f4faf8" stroke="#b9dfd8"/>
          <text x="${W / 2}" y="94" text-anchor="middle" font-family="Newsreader, Georgia, serif" font-size="24" font-weight="700" fill="#105a55">Sin exceso positivo relevante en ${esc(res.terrLabel)} (${esc(res.windowTag)})</text>
          <text x="${W / 2}" y="126" text-anchor="middle" font-size="14" fill="#3f5755">Observadas: ${fmtInt(res.allStats.obs)} vs. esperadas: ${fmtInt(Math.round(res.allStats.exp))} (${fmtSigned(res.allStats.delta)}, ${fmtPct(res.allStats.pct, 1)}).</text>
        </svg>`,
        negNote: "",
      };
    }

    // Construir hasta 4 bloques intermedios con flujos positivos
    const dengPos = posItems.filter((x) => x.isDengue);
    const spikeOtherPos = posItems.filter((x) => !x.isDengue && x.layer === "spike").sort((a, b) => b.delta - a.delta);
    const restNatPos = posItems.filter((x) => !x.isDengue && x.layer !== "spike" && x.layer !== "ctrl").sort((a, b) => b.delta - a.delta);
    const ctrlPos = posItems.filter((x) => x.layer === "ctrl");

    const midGroups = [];
    if (dengPos.length) {
      midGroups.push({
        id: "dengue",
        label: "Dengue certificado (UCOD)",
        val: dengPos.reduce((a, x) => a + x.delta, 0),
        color: "#901031",
        items: dengPos,
      });
    }
    if (spikeOtherPos.length) {
      midGroups.push({
        id: "spike",
        label: `Otras ${spikeOtherPos.length} causa${spikeOtherPos.length > 1 ? "s" : ""} en disparo fuerte`,
        val: spikeOtherPos.reduce((a, x) => a + x.delta, 0),
        color: "#c84b31",
        items: spikeOtherPos,
      });
    }
    if (restNatPos.length) {
      midGroups.push({
        id: "restnat",
        label: "Resto de mortalidad natural",
        val: restNatPos.reduce((a, x) => a + x.delta, 0),
        color: "#7f8c9b",
        items: restNatPos,
      });
    }
    if (ctrlPos.length) {
      midGroups.push({
        id: "ctrl",
        label: "Causas externas (control negativo)",
        val: ctrlPos.reduce((a, x) => a + x.delta, 0),
        color: "#177b75",
        items: ctrlPos,
      });
    }

    const rightItems = [];
    midGroups.forEach((g) => g.items.forEach((it) => rightItems.push({ ...it, parent: g })));

    // Escala vertical adaptable para ocupar ~380px limpiamente en cualquier magnitud territorial
    const targetSpan = 376;
    const scaleY = targetSpan / posTotal;
    const x1 = 212, w1 = 24;
    const x2 = 496, w2 = 24;
    const x3 = 772, w3 = 22;

    const gapMid = 18;
    const totalMidH = midGroups.reduce((a, g) => a + Math.max(12, g.val * scaleY), 0) + gapMid * (midGroups.length - 1);
    let yM = Math.max(44, (H - totalMidH) / 2);
    midGroups.forEach((g) => {
      g.h = Math.max(12, g.val * scaleY);
      g.y = yM;
      yM += g.h + gapMid;
    });

    const gapR = Math.min(10, Math.max(6, Math.floor((H - 80 - targetSpan) / Math.max(1, rightItems.length))));
    const totalRightH = rightItems.reduce((a, it) => a + Math.max(11, it.delta * scaleY), 0) + gapR * (rightItems.length - 1);
    let yR = Math.max(38, (H - totalRightH) / 2);
    rightItems.forEach((it) => {
      it.h = Math.max(11, it.delta * scaleY);
      it.y = yR;
      yR += it.h + gapR;
    });

    const leftH = targetSpan;
    const leftY = Math.max(46, (H - leftH) / 2);

    const ribbon = (xa, ya1, ya2, xb, yb1, yb2, fill, op) => {
      const mx = (xa + xb) / 2;
      return `<path d="M${xa},${ya1.toFixed(1)} C${mx},${ya1.toFixed(1)} ${mx},${yb1.toFixed(1)} ${xb},${yb1.toFixed(1)} L${xb},${yb2.toFixed(1)} C${mx},${yb2.toFixed(1)} ${mx},${ya2.toFixed(1)} ${xa},${ya2.toFixed(1)} Z" fill="${fill}" fill-opacity="${op}"/>`;
    };

    const shareDenom = res.allStats.delta > 0 ? res.allStats.delta : posTotal;
    let out = `
      <text x="14" y="26" text-anchor="start" font-size="10.5" font-weight="800" fill="#78716c" letter-spacing="0.05em">EXCESO · ${esc(res.terrLabel.toUpperCase())}</text>
      <text x="${x2 + w2 / 2}" y="26" text-anchor="middle" font-size="11" font-weight="800" fill="#78716c" letter-spacing="0.06em">BLOQUES EPIDEMIOLÓGICOS</text>
      <text x="${x3 + w3 + 12}" y="26" text-anchor="start" font-size="11" font-weight="800" fill="#78716c" letter-spacing="0.06em">CAUSA BÁSICA (UCOD OMS VOL. 2)</text>`;

    // Cintas Izq -> Medio
    let yL = leftY;
    midGroups.forEach((g) => {
      const lh = (g.val / posTotal) * leftH;
      out += ribbon(x1 + w1, yL, yL + lh, x2, g.y, g.y + g.h, g.color, g.id === "dengue" ? 0.36 : 0.24);
      yL += lh;
    });

    // Cintas Medio -> Der
    midGroups.forEach((g) => {
      let ymCur = g.y;
      const gSum = g.items.reduce((a, x) => a + x.delta, 0);
      g.items.forEach((orig) => {
        const rt = rightItems.find((r) => r.bucket === orig.bucket);
        const mh = (orig.delta / Math.max(0.1, gSum)) * g.h;
        out += ribbon(x2 + w2, ymCur, ymCur + mh, x3, rt.y, rt.y + rt.h, rt.color, rt.isDengue ? 0.42 : 0.24);
        ymCur += mh;
      });
    });

    // Nodo izquierdo + caja de auditoría dengue
    const da = res.dengueAudit;
    const auditBoxY = leftY + leftH / 2 + 40;
    const auditBoxHtml =
      da && da.raw_a != null
        ? `<rect x="14" y="${auditBoxY}" width="184" height="84" rx="10" fill="#fdf1f4" stroke="#eccad3"/>
           <text x="25" y="${auditBoxY + 19}" font-size="9.8" font-weight="800" fill="#901031" letter-spacing="0.05em">AUDITORÍA DENGUE (${res.winWeeks === 1 ? `SE ${res.wEndLabel}` : `SE ${res.wStartLabel}–${res.wEndLabel}`})</text>
           <text x="25" y="${auditBoxY + 39}" font-size="11.8" font-weight="700" fill="#1c1917">Causa A cruda: <tspan fill="#78716c">${fmtInt(da.raw_a)}</tspan></text>
           <text x="25" y="${auditBoxY + 57}" font-size="11.8" font-weight="700" fill="#1c1917">Código A–F crudo: <tspan fill="#b0435d">${fmtInt(da.raw_af)}</tspan></text>
           <text x="25" y="${auditBoxY + 75}" font-size="12.2" font-weight="800" fill="#901031">UCOD (IA + Vol. 2): ${fmtInt(da.ucod)}</text>`
        : "";

    out += `<rect x="${x1}" y="${leftY}" width="${w1}" height="${leftH}" rx="6" fill="#1c1917"/>
      <text x="${x1 - 14}" y="${leftY + leftH / 2 - 42}" text-anchor="end" font-family="Newsreader, Georgia, serif" font-size="38" font-weight="700" fill="#901031">${fmtSigned(res.allStats.delta)}</text>
      <text x="${x1 - 14}" y="${leftY + leftH / 2 - 18}" text-anchor="end" font-size="13" font-weight="800" fill="#1c1917">Exceso total (${fmtPct(res.allStats.pct, 1)})</text>
      <text x="${x1 - 14}" y="${leftY + leftH / 2 + 1}" text-anchor="end" font-size="11.2" fill="#57534e">${fmtInt(res.allStats.obs)} obs. vs. ${fmtInt(Math.round(res.allStats.exp))} esp.</text>
      <text x="${x1 - 14}" y="${leftY + leftH / 2 + 20}" text-anchor="end" font-size="11.2" font-weight="700" fill="#57534e">Naturales: ${fmtSigned(res.natStats.delta)} (${fmtPct(res.natStats.pct, 1)})</text>
      ${auditBoxHtml}`;

    // Nodos intermedios (cajita de 228 px para que nunca se corte ningún rótulo)
    midGroups.forEach((g) => {
      out += `<rect x="${x2}" y="${g.y}" width="${w2}" height="${g.h}" rx="5" fill="${g.color}"/>`;
      const cy = g.y + g.h / 2;
      const pctTxt = `${((100 * g.val) / shareDenom).toFixed(1)}%`;
      out += `
        <rect x="${x2 - 236}" y="${cy - 22}" width="228" height="44" rx="8" fill="#ffffff" fill-opacity="0.95" stroke="#e8dfe1"/>
        <text x="${x2 - 16}" y="${cy - 4}" text-anchor="end" font-size="11.4" font-weight="800" fill="${g.color}">${esc(g.label)}</text>
        <text x="${x2 - 16}" y="${cy + 13}" text-anchor="end" font-size="11" font-weight="700" fill="#44403c">${fmtSigned(g.val)} (${pctTxt})</text>`;
    });

    // Nodos derechos
    rightItems.forEach((it) => {
      out += `<rect x="${x3}" y="${it.y}" width="${w3}" height="${it.h}" rx="4" fill="${it.color}" style="cursor:pointer;" data-jump-cause="${esc(it.bucket)}"/>`;
      const cy = it.y + it.h / 2 + 4;
      const boldCol = it.isDengue ? "#901031" : "#1c1917";
      const chg = formatChangeBadge(it);
      const share = ((100 * it.delta) / shareDenom).toFixed(1);
      const dispName = it.bucket === "Otras causas especificas" ? "Otras causas específicas (G, N, F…)" : it.short === "Neumonía / IRA" ? "Neumonía / IRA / Virus resp." : it.short === "Cardiovascular" ? "Cardiovascular / Cerebrovascular" : it.short === "Diabetes / Renal" ? "Diabetes / Renal / Metabólico" : it.short === "Respiratorio crónico" ? "Respiratorio crónico (EPOC)" : it.short === "Sepsis (sin foco)" ? "Sepsis / Shock séptico" : it.short === "Código basura" ? "Código basura / Inespecífico" : it.short === "Causas externas" ? "Causas externas / violentas" : it.short;
      out += `
        <text x="${x3 + w3 + 10}" y="${cy}" font-size="11.8" font-weight="${it.isDengue || it.delta >= 400 ? 800 : 700}" fill="${boldCol}" style="cursor:pointer;" data-jump-cause="${esc(it.bucket)}">${esc(dispName)}</text>
        <text x="${W - 12}" y="${cy}" text-anchor="end" font-size="11.8" font-weight="800" fill="${boldCol}">
          ${fmtSigned(it.delta)} <tspan font-weight="600" fill="#78716c">(${esc(chg)} · ${share}%)</tspan>
        </text>`;
    });

    const negNote = negItems.length
      ? `Causas con variación nula o negativa en ${res.terrLabel} (${res.windowTag}, omitidas de los flujos positivos): ${negItems
          .map((x) => `${x.short} (${fmtSigned(x.delta)})`)
          .join(" · ")}.`
      : "";

    return {
      svg: `<svg class="uscan-sankey-svg" data-uscan-sankey-svg="1" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Flujo proporcional del exceso de mortalidad en ${esc(res.terrLabel)}">${out}</svg>`,
      negNote,
    };
  }

  /**
   * Construye la Vista C: Escalera de auditoría dengue + Anatomía completa 100%.
   */
  function buildAnatomyHtml(res) {
    const da = res.dengueAudit;
    const ucodN = da.ucod || 0;
    const rawA = da.raw_a ?? 0;
    const rawAF = da.raw_af ?? 0;
    const recText = Math.max(0, ucodN - rawAF);
    const gainBF = Math.max(0, rawAF - rawA);
    const multAF = rawA > 0 ? `${(rawAF / rawA).toFixed(1)}×` : "—";
    const multUC = rawA > 0 ? `${(ucodN / rawA).toFixed(1)}×` : "—";
    const wA = ucodN > 0 ? Math.max(3, (100 * rawA) / ucodN) : 0;
    const wAF = ucodN > 0 ? Math.max(3, (100 * rawAF) / ucodN) : 0;
    const dengExp = res.dengueItem ? Math.round(res.dengueItem.exp) : 0;

    // Barras horizontales ordenadas por exceso (externas al final como control negativo)
    const natSorted = res.allItems.filter((x) => !isExternal(x.bucket)).sort((a, b) => b.delta - a.delta);
    const ordered = res.negControlItem ? [...natSorted, res.negControlItem] : natSorted;
    const maxAbs = Math.max(10, ...ordered.map((x) => Math.max(0, x.delta)));
    const shareDenom = res.allStats.delta > 0 ? res.allStats.delta : Math.max(1, res.spikeExcessSum);

    // Barra apilada 100%
    const dPct = Math.max(0, (100 * res.dengueDelta) / shareDenom);
    const spPct = Math.max(0, (100 * res.otherSpikesDelta) / shareDenom);
    const restPos = Math.max(0, res.restNatDelta);
    const rnPct = Math.max(0, (100 * restPos) / shareDenom);
    const ctPct = Math.max(0, (100 * Math.max(0, res.ctrlDelta)) / shareDenom);
    const normSum = Math.max(1, dPct + spPct + rnPct + ctPct);
    const nD = (100 * dPct) / normSum;
    const nS = (100 * spPct) / normSum;
    const nR = (100 * rnPct) / normSum;
    const nC = (100 * ctPct) / normSum;

    const rowsHtml = ordered
      .map((c) => {
        const w = c.delta > 0 ? Math.max(2, (c.delta / maxAbs) * 100) : 0;
        const cls = c.isDengue ? "uscan-crow is-dengue" : c.layer === "ctrl" ? "uscan-crow is-ctrl" : "uscan-crow";
        const tag = c.isDengue
          ? `<span class="uscan-ctag t-deng">UCOD IA</span>`
          : c.layer === "ctrl"
            ? `<span class="uscan-ctag t-ctrl">Control</span>`
            : c.layer === "cert"
              ? `<span class="uscan-ctag t-cert">Certif.</span>`
              : c.layer === "mod"
                ? `<span class="uscan-ctag t-mod">Fragilidad</span>`
                : "";
        const chg = formatChangeBadge(c);
        const shr = res.allStats.delta > 0 ? `${((100 * c.delta) / res.allStats.delta).toFixed(1)}%` : "—";
        return `
          <div class="${cls}" data-jump-cause="${esc(c.bucket)}" title="Clic para abrir curva 2024–2026 de ${esc(c.label)}">
            <div class="uscan-cname"><span>${esc(c.short)}</span>${tag}</div>
            <div class="uscan-ctrack"><div class="uscan-cfill" style="width:${w.toFixed(1)}%;background:${c.color};"></div></div>
            <div class="uscan-cvals">
              <span class="uscan-cexc">${fmtSigned(c.delta)}</span>
              <span class="uscan-cpct">${esc(chg)}</span>
              <span class="uscan-cshr">${shr}</span>
            </div>
          </div>`;
      })
      .join("");

    const otherNatExc = Math.max(0, Math.round(res.natStats.delta - res.dengueDelta));

    return `
      <div class="uscan-anat-grid">
        <div class="uscan-anat-panel">
          <div>
            <div class="uscan-ap-k">Paso 1 · Auditoría del certificado SINADEF (A–F)</div>
            <h4 class="uscan-ap-h">¿Cuántas muertes llevan dengue en el acta?</h4>
            <p class="uscan-ap-sub">Conteo exacto sobre ${fmtInt(res.allStats.obs)} actas en <strong>${esc(res.terrLabel)}</strong> (${esc(res.windowTag)}).</p>
            <div class="uscan-ladder">
              <div class="uscan-lstep">
                <div class="uscan-lstep-top">
                  <span class="uscan-lstep-tag">Nivel 1 · Solo Causa A (código CIE-10 crudo)</span>
                  <span class="uscan-lstep-mult">1.0× base</span>
                </div>
                <div class="uscan-lstep-row">
                  <span class="uscan-lstep-num">${da.raw_a != null ? fmtInt(rawA) : "—"}</span>
                  <span class="uscan-lstep-desc">defunciones con <code>A90/A91/A97</code> en la 1.ª línea</span>
                </div>
                <div class="uscan-ltrack"><div class="uscan-lfill" style="width:${wA.toFixed(1)}%;background:#c78b99;"></div></div>
              </div>
              <div class="uscan-larrow">↓ ${fmtSigned(gainBF)} códigos presentes en columnas B–F</div>
              <div class="uscan-lstep">
                <div class="uscan-lstep-top">
                  <span class="uscan-lstep-tag">Nivel 2 · Código CIE-10 en columnas A–F (crudo)</span>
                  <span class="uscan-lstep-mult">${multAF}</span>
                </div>
                <div class="uscan-lstep-row">
                  <span class="uscan-lstep-num">${da.raw_af != null ? fmtInt(rawAF) : "—"}</span>
                  <span class="uscan-lstep-desc">defunciones con código dengue en cualquier línea A–F</span>
                </div>
                <div class="uscan-ltrack"><div class="uscan-lfill" style="width:${wAF.toFixed(1)}%;background:#b0435d;"></div></div>
              </div>
              <div class="uscan-larrow">↓ ${fmtSigned(recText)} recuperadas de texto libre (Agente IA + OMS Vol. 2)</div>
              <div class="uscan-lstep is-final">
                <div class="uscan-lstep-top">
                  <span class="uscan-lstep-tag">Nivel 3 · Causa Básica real (UCOD · OMS Vol. 2)</span>
                  <span class="uscan-lstep-mult">${multUC}</span>
                </div>
                <div class="uscan-lstep-row">
                  <span class="uscan-lstep-num">${fmtInt(ucodN)}</span>
                  <span class="uscan-lstep-desc">UCOD dengue (<strong>${fmtSigned(res.dengueDelta)}</strong> sobre ${fmtInt(dengExp)} esp. 24–25)</span>
                </div>
                <div class="uscan-ltrack"><div class="uscan-lfill" style="width:${ucodN > 0 ? 100 : 0}%;background:#901031;"></div></div>
              </div>
            </div>
          </div>

          <div class="uscan-bridge">
            <div class="uscan-bridge-k">El salto que cambia el diagnóstico</div>
            <div class="uscan-bridge-big">
              <strong>${res.allStats.delta > 0 ? res.dengueShareTotal.toFixed(1) + "%" : "—"}</strong>
              <span>es dengue UCOD (${fmtSigned(res.dengueDelta)} de ${fmtSigned(res.allStats.delta)})</span>
            </div>
            <p>
              Las otras <strong>${fmtSigned(otherNatExc)} muertes naturales adicionales</strong> no llevan código de dengue: dominan causas respiratorias, cardiovasculares, metabólicas/renales y crónicas.
            </p>
          </div>
        </div>

        <div class="uscan-anat-panel">
          <div>
            <div class="uscan-tot-head">
              <div>
                <div class="uscan-ap-k">Paso 2 · Anatomía completa del exceso (100% de defunciones)</div>
                <h4 class="uscan-ap-h">¿Bajo qué causas básicas ocurrió el exceso?</h4>
                <p class="uscan-ap-sub" style="margin-bottom:0;">${fmtInt(res.allStats.obs)} obs. vs. ${fmtInt(Math.round(res.allStats.exp))} esp. (2024–25) · Naturales: <strong>${fmtSigned(res.natStats.delta)} (${fmtPct(res.natStats.pct, 1)})</strong>.</p>
              </div>
              <div class="uscan-tot-kpi ${res.allStats.delta <= 0 ? "is-calm" : ""}">
                <strong>${fmtSigned(res.allStats.delta)}</strong>
                <span>${fmtPct(res.allStats.pct, 1)} exceso total</span>
              </div>
            </div>

            <div class="uscan-stk-wrap">
              <div class="uscan-stk-bar">
                ${nD >= 0.5 ? `<div class="uscan-stk-seg" style="width:${nD.toFixed(1)}%;background:#901031;">${nD >= 6 ? dPct.toFixed(0) + "%" : ""}</div>` : ""}
                ${nS >= 0.5 ? `<div class="uscan-stk-seg" style="width:${nS.toFixed(1)}%;background:#c84b31;">${nS >= 22 ? `${spPct.toFixed(1)}% · Otras causas en disparo (${fmtSigned(res.otherSpikesDelta)})` : nS >= 8 ? spPct.toFixed(0) + "%" : ""}</div>` : ""}
                ${nR >= 0.5 ? `<div class="uscan-stk-seg" style="width:${nR.toFixed(1)}%;background:#8b95a3;">${nR >= 10 ? rnPct.toFixed(1) + "%" : ""}</div>` : ""}
                ${nC >= 0.5 ? `<div class="uscan-stk-seg" style="width:${nC.toFixed(1)}%;background:#177b75;"></div>` : ""}
              </div>
              <div class="uscan-stk-leg">
                <span class="uscan-leg-item"><span class="uscan-sw-sq" style="background:#901031;"></span><strong>Dengue UCOD:</strong> ${fmtSigned(res.dengueDelta)} (${dPct.toFixed(1)}%)</span>
                <span class="uscan-leg-item"><span class="uscan-sw-sq" style="background:#c84b31;"></span><strong>Otras en disparo:</strong> ${fmtSigned(res.otherSpikesDelta)} (${spPct.toFixed(1)}%)</span>
                <span class="uscan-leg-item"><span class="uscan-sw-sq" style="background:#8b95a3;"></span><strong>Resto natural:</strong> ${fmtSigned(res.restNatDelta)} (${rnPct.toFixed(1)}%)</span>
                <span class="uscan-leg-item"><span class="uscan-sw-sq" style="background:#177b75;"></span><strong>Externas:</strong> ${fmtSigned(res.ctrlDelta)}</span>
              </div>
            </div>

            <div class="uscan-crow-list">${rowsHtml}</div>
          </div>
        </div>
      </div>`;
  }

  /**
   * Exportador editorial PNG 16:9 (1920x1080) adaptado a la vista activa (curvas | sankey | anatomia).
   */
  function exportScannerPng(UHIST, terrKey, winWeeks, cutLabel, activeView, container, segKey) {
    const res = analyzeTerritory(UHIST, terrKey, winWeeks, segKey);
    const syn = buildSynthesis(res);
    const W = 1920;
    const H = 1080;
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");

    ctx.fillStyle = "#fbf9f7";
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "#901031";
    ctx.fillRect(0, 0, W, 10);

    const padX = 56;
    const safeTerr = res.terrKey.replace(/[^A-Za-z0-9_-]+/g, "_");

    function drawFoot() {
      ctx.strokeStyle = "#e5dcde";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(padX, H - 56);
      ctx.lineTo(W - padX, H - 56);
      ctx.stroke();
      ctx.fillStyle = "#57534e";
      ctx.font = "600 15.5px 'Plus Jakarta Sans', system-ui, sans-serif";
      ctx.fillText(
        `Fuente: SINADEF / REUNIS (MINSA) · Corte: ${cutLabel || "dic. 2026"} · Base: mismas sem. 2024–25 · Concurrencia compatible con dengue, calor e influenza (no causalidad).`,
        padX,
        H - 24
      );
      ctx.textAlign = "right";
      ctx.fillStyle = "#901031";
      ctx.font = "800 15.5px 'Plus Jakarta Sans', system-ui, sans-serif";
      ctx.fillText("dengue-peru-heatmap-2026.pages.dev/sinadef/", W - padX, H - 24);
      ctx.textAlign = "left";
    }

    function triggerDownload(name) {
      const link = document.createElement("a");
      link.download = name;
      link.href = canvas.toDataURL("image/png");
      link.click();
    }

    function drawWrappedSub(text, yStart) {
      ctx.fillStyle = "#44403c";
      ctx.font = "600 19px 'Plus Jakarta Sans', system-ui, sans-serif";
      const maxW = W - padX * 2;
      const words = text.split(/\s+/);
      let l1 = "", l2 = "";
      for (const wd of words) {
        const cand = l1 ? `${l1} ${wd}` : wd;
        if (!l2 && ctx.measureText(cand).width <= maxW) l1 = cand;
        else l2 = l2 ? `${l2} ${wd}` : wd;
      }
      ctx.fillText(l1, padX, yStart);
      if (l2) ctx.fillText(l2, padX, yStart + 26);
    }

    // ---- EXPORTAR VISTA SANKEY ----
    if (activeView === "sankey") {
      const da = res.dengueAudit;
      ctx.fillStyle = "#901031";
      ctx.font = "800 17px 'Plus Jakarta Sans', system-ui, sans-serif";
      ctx.fillText(`ANATOMÍA DEL EXCESO DE MORTALIDAD · ${res.terrLabel.toUpperCase()} · ${res.windowTag.toUpperCase()}`, padX, 52);
      ctx.fillStyle = "#1c1917";
      ctx.font = "700 42px Georgia, serif";
      const hTxt =
        da && da.raw_a != null && da.ucod > 0
          ? `De ${fmtInt(da.raw_a)} actas en Causa A a ${fmtInt(da.ucod)} por dengue UCOD… y ${fmtSigned(res.allStats.delta)} muertes en exceso`
          : `Flujo proporcional del exceso de mortalidad: ${fmtSigned(res.allStats.delta)} defunciones en ${res.terrLabel}`;
      ctx.fillText(hTxt, padX, 102);
      drawWrappedSub(
        `${res.windowTag} · Exceso total: ${fmtSigned(res.allStats.delta)} (${fmtPct(res.allStats.pct, 1)}; naturales: ${fmtSigned(res.natStats.delta)}). Dengue UCOD explica ${res.dengueShareTotal.toFixed(1)}% del exceso total.`,
        138
      );

      const svgEl = container?.querySelector("[data-uscan-sankey-svg]");
      const markup = svgEl ? new XMLSerializer().serializeToString(svgEl) : buildSankeySvgMarkup(res).svg;
      const img = new Image();
      img.onload = () => {
        ctx.fillStyle = "#ffffff";
        ctx.strokeStyle = "#e5dcde";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(padX, 174, W - padX * 2, 822, 16);
        ctx.fill();
        ctx.stroke();
        ctx.drawImage(img, padX + 20, 188, W - padX * 2 - 40, 790);
        drawFoot();
        triggerDownload(`sinadef_sankey_exceso_${safeTerr}_${res.winWeeks}sem.png`);
      };
      img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(markup);
      return;
    }

    // ---- EXPORTAR VISTA ESCALERA + ANATOMÍA ----
    if (activeView === "anatomy") {
      const da = res.dengueAudit;
      const rawA = da.raw_a ?? 0, rawAF = da.raw_af ?? 0, ucodN = da.ucod ?? 0;
      ctx.fillStyle = "#901031";
      ctx.font = "800 17px 'Plus Jakarta Sans', system-ui, sans-serif";
      ctx.fillText(`ANATOMÍA DEL EXCESO DE MORTALIDAD · ${res.terrLabel.toUpperCase()} · ${res.windowTag.toUpperCase()}`, padX, 52);
      ctx.fillStyle = "#1c1917";
      ctx.font = "700 42px Georgia, serif";
      ctx.fillText(
        da.raw_a != null && ucodN > 0
          ? `De ${fmtInt(rawA)} actas en Causa A a ${fmtInt(ucodN)} por dengue UCOD… y ${fmtSigned(res.allStats.delta)} en exceso`
          : `Anatomía completa del exceso en ${res.terrLabel}: ${fmtSigned(res.allStats.delta)} defunciones`,
        padX,
        102
      );
      drawWrappedSub(
        `${res.windowTag} · ${fmtInt(res.allStats.obs)} observadas vs. ${fmtInt(Math.round(res.allStats.exp))} esperadas (naturales: ${fmtSigned(res.natStats.delta)}). Dengue UCOD (${fmtSigned(res.dengueDelta)}) = ${res.dengueShareTotal.toFixed(1)}% del exceso total.`,
        138
      );

      const topY = 174, boxH = 822, leftW = 680, gap = 28, rightX = padX + leftW + gap, rightW = W - padX - rightX;
      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = "#e5dcde";
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.roundRect(padX, topY, leftW, boxH, 16); ctx.fill(); ctx.stroke();

      ctx.fillStyle = "#78716c";
      ctx.font = "800 15px 'Plus Jakarta Sans', sans-serif";
      ctx.fillText("PASO 1 · AUDITORÍA DEL CERTIFICADO SINADEF (A–F)", padX + 28, topY + 36);
      ctx.fillStyle = "#1c1917";
      ctx.font = "700 28px Georgia, serif";
      ctx.fillText("¿Cuántas muertes llevan dengue en el acta?", padX + 28, topY + 70);

      const multAF = rawA > 0 ? `${(rawAF / rawA).toFixed(1)}×` : "—";
      const multUC = rawA > 0 ? `${(ucodN / rawA).toFixed(1)}×` : "—";
      const steps = [
        { tag: "NIVEL 1 · SOLO CAUSA A (CÓDIGO CIE-10 CRUDO)", n: fmtInt(rawA), desc: "defunciones con A90/A91/A97 en 1.ª línea", mult: "1.0×", pct: ucodN > 0 ? rawA / ucodN : 0, col: "#c78b99", fin: false, arr: `↓ ${fmtSigned(Math.max(0, rawAF - rawA))} códigos en columnas B–F` },
        { tag: "NIVEL 2 · CÓDIGO CIE-10 EN COLUMNAS A–F (CRUDO)", n: fmtInt(rawAF), desc: "defunciones con código dengue en A–F", mult: multAF, pct: ucodN > 0 ? rawAF / ucodN : 0, col: "#b0435d", fin: false, arr: `↓ ${fmtSigned(Math.max(0, ucodN - rawAF))} recuperadas de texto libre (IA + Vol. 2)` },
        { tag: "NIVEL 3 · CAUSA BÁSICA REAL (UCOD · OMS VOL. 2)", n: fmtInt(ucodN), desc: `UCOD dengue (${fmtSigned(res.dengueDelta)} sobre base 24–25)`, mult: multUC, pct: ucodN > 0 ? 1 : 0, col: "#901031", fin: true, arr: null },
      ];
      let sy = topY + 104;
      steps.forEach((st) => {
        const sh = 132;
        ctx.fillStyle = st.fin ? "#fdf1f4" : "#fcfbfa";
        ctx.strokeStyle = st.fin ? "#eccad3" : "#eadfe1";
        ctx.beginPath(); ctx.roundRect(padX + 28, sy, leftW - 56, sh, 12); ctx.fill(); ctx.stroke();
        if (st.fin) { ctx.fillStyle = "#901031"; ctx.fillRect(padX + 28, sy + 8, 6, sh - 16); }
        ctx.fillStyle = st.fin ? "#901031" : "#57534e";
        ctx.font = "800 13.5px 'Plus Jakarta Sans', sans-serif";
        ctx.fillText(st.tag, padX + 48, sy + 28);
        ctx.fillStyle = st.fin ? "#901031" : "#f0e6e8";
        ctx.beginPath(); ctx.roundRect(padX + leftW - 110, sy + 12, 68, 24, 12); ctx.fill();
        ctx.fillStyle = st.fin ? "#ffffff" : "#901031";
        ctx.font = "800 14px 'Plus Jakarta Sans', sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(st.mult, padX + leftW - 76, sy + 29);
        ctx.textAlign = "left";
        ctx.fillStyle = st.fin ? "#901031" : "#1c1917";
        ctx.font = "700 44px Georgia, serif";
        ctx.fillText(st.n, padX + 48, sy + 80);
        ctx.fillStyle = "#44403c";
        ctx.font = "600 15.5px 'Plus Jakarta Sans', sans-serif";
        ctx.fillText(st.desc, padX + 152, sy + 75);
        const bx = padX + 48, bw = leftW - 96;
        ctx.fillStyle = "#ece5e6";
        ctx.beginPath(); ctx.roundRect(bx, sy + 102, bw, 12, 6); ctx.fill();
        ctx.fillStyle = st.col;
        ctx.beginPath(); ctx.roundRect(bx, sy + 102, bw * Math.max(0, Math.min(1, st.pct)), 12, 6); ctx.fill();
        sy += sh;
        if (st.arr) {
          ctx.fillStyle = "#901031";
          ctx.font = "700 14.5px 'Plus Jakarta Sans', sans-serif";
          ctx.textAlign = "center";
          ctx.fillText(st.arr, padX + leftW / 2, sy + 23);
          ctx.textAlign = "left";
          sy += 36;
        }
      });

      const brY = topY + boxH - 184;
      ctx.fillStyle = "#1f2930";
      ctx.beginPath(); ctx.roundRect(padX + 28, brY, leftW - 56, 156, 14); ctx.fill();
      ctx.fillStyle = "#fda4af";
      ctx.font = "800 13.5px 'Plus Jakarta Sans', sans-serif";
      ctx.fillText("EL SALTO QUE CAMBIA EL DIAGNÓSTICO", padX + 50, brY + 32);
      ctx.fillStyle = "#ffffff";
      ctx.font = "700 44px Georgia, serif";
      ctx.fillText(`${res.dengueShareTotal.toFixed(1)}%`, padX + 50, brY + 84);
      ctx.fillStyle = "#e2e8f0";
      ctx.font = "700 18.5px 'Plus Jakarta Sans', sans-serif";
      ctx.fillText(`es dengue UCOD (${fmtSigned(res.dengueDelta)} de ${fmtSigned(res.allStats.delta)})`, padX + 185, brY + 78);
      ctx.fillStyle = "#cbd5e1";
      ctx.font = "500 15.5px 'Plus Jakarta Sans', sans-serif";
      ctx.fillText(`Otras ${fmtSigned(res.natStats.delta - res.dengueDelta)} muertes naturales no llevan código de dengue.`, padX + 50, brY + 122);

      // Panel derecho
      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = "#e5dcde";
      ctx.beginPath(); ctx.roundRect(rightX, topY, rightW, boxH, 16); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#78716c";
      ctx.font = "800 15px 'Plus Jakarta Sans', sans-serif";
      ctx.fillText("PASO 2 · ANATOMÍA COMPLETA DEL EXCESO (100% DE DEFUNCIONES)", rightX + 28, topY + 36);
      ctx.fillStyle = "#1c1917";
      ctx.font = "700 28px Georgia, serif";
      ctx.fillText("¿Bajo qué causas básicas ocurrió el exceso?", rightX + 28, topY + 70);
      ctx.textAlign = "right";
      ctx.fillStyle = "#901031";
      ctx.font = "700 44px Georgia, serif";
      ctx.fillText(fmtSigned(res.allStats.delta), rightX + rightW - 28, topY + 66);
      ctx.fillStyle = "#57534e";
      ctx.font = "700 15px 'Plus Jakarta Sans', sans-serif";
      ctx.fillText(`${fmtPct(res.allStats.pct, 1)} exceso total`, rightX + rightW - 28, topY + 92);
      ctx.textAlign = "left";

      const natSorted = res.allItems.filter((x) => !isExternal(x.bucket)).sort((a, b) => b.delta - a.delta);
      const ordered = res.negControlItem ? [...natSorted, res.negControlItem] : natSorted;
      const maxAbs = Math.max(10, ...ordered.map((x) => Math.max(0, x.delta)));
      let cy = topY + 148;
      const rowH = 54;
      const nameW = 310, valW = 248, barX = rightX + 28 + nameW, barMaxW = rightW - 56 - nameW - valW;

      ordered.forEach((c) => {
        if (c.isDengue) {
          ctx.fillStyle = "#fdf1f4";
          ctx.strokeStyle = "#eccad3";
          ctx.beginPath(); ctx.roundRect(rightX + 20, cy - 22, rightW - 40, 42, 8); ctx.fill(); ctx.stroke();
        }
        ctx.fillStyle = c.isDengue ? "#901031" : "#1c1917";
        ctx.font = `${c.isDengue || c.delta >= 400 ? "800" : "700"} 17px 'Plus Jakarta Sans', sans-serif`;
        ctx.fillText(c.short, rightX + 28, cy + 5);
        ctx.fillStyle = "#f1ecee";
        ctx.beginPath(); ctx.roundRect(barX, cy - 11, barMaxW, 20, 5); ctx.fill();
        if (c.delta > 0) {
          ctx.fillStyle = c.color;
          ctx.beginPath(); ctx.roundRect(barX, cy - 11, Math.max(6, (c.delta / maxAbs) * barMaxW), 20, 5); ctx.fill();
        }
        ctx.textAlign = "right";
        ctx.fillStyle = c.isDengue ? "#901031" : "#1c1917";
        ctx.font = "800 18px 'Plus Jakarta Sans', sans-serif";
        ctx.fillText(fmtSigned(c.delta), rightX + rightW - 156, cy + 5);
        ctx.fillStyle = "#6b6461";
        ctx.font = "700 15px 'Plus Jakarta Sans', sans-serif";
        ctx.fillText(formatChangeBadge(c), rightX + rightW - 86, cy + 5);
        ctx.fillStyle = c.isDengue ? "#901031" : "#44403c";
        ctx.font = "800 15px 'Plus Jakarta Sans', sans-serif";
        const shr = res.allStats.delta > 0 ? `${((100 * c.delta) / res.allStats.delta).toFixed(1)}%` : "—";
        ctx.fillText(shr, rightX + rightW - 28, cy + 5);
        ctx.textAlign = "left";
        cy += rowH;
      });
      drawFoot();
      triggerDownload(`sinadef_anatomia_exceso_${safeTerr}_${res.winWeeks}sem.png`);
      return;
    }

    // ---- EXPORTAR VISTA CURVAS (1 -> N) ----
    ctx.fillStyle = "#901031";
    ctx.font = "800 18px 'Plus Jakarta Sans', system-ui, sans-serif";
    ctx.fillText(`MONITOR DE MORTALIDAD EN EL PERÚ · DETECCIÓN AUTOMÁTICA CIE-10 (UCOD OMS VOL. 2) · ${res.terrLabel.toUpperCase()}`, padX, 54);
    ctx.fillStyle = "#1c1917";
    ctx.font = "700 40px Georgia, 'Times New Roman', serif";
    ctx.fillText(syn.headline, padX, 104);
    const plainSub = syn.isCalm
      ? `${res.windowTag} · Ningún grupo clínico supera el umbral conjunto (Z ≥ ${res.zThresh} y alza ≥ +25%). Contraste territorial SINADEF.`
      : `${res.windowTag} · ${syn.ratioText} · La sincronía plantea la hipótesis de concurrencia entre dengue, calor extremo e influenza (no atribuye causalidad individual).`;
    drawWrappedSub(plainSub, 140);

    function drawCard(x, y, w, h, item, badgeText, variant, rankNum) {
      ctx.fillStyle = variant === "spike" ? "#ffffff" : "#f7f5f3";
      ctx.strokeStyle = variant === "spike" ? "#e4dbdd" : "#dfd9d7";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 14);
      ctx.fill();
      ctx.stroke();

      const accent = variant === "spike" ? "#901031" : variant === "ctrl" ? "#177b75" : variant === "cert" ? "#5b488a" : "#b45309";
      ctx.fillStyle = accent;
      ctx.fillRect(x, y + 14, 5, 36);

      ctx.fillStyle = "#1c1917";
      ctx.font = "800 21px 'Plus Jakarta Sans', system-ui, sans-serif";
      const prefix = rankNum ? `#${rankNum} · ` : "";
      ctx.fillText(`${prefix}${item.short}`, x + 20, y + 34);

      const chgTxt = badgeText || formatChangeBadge(item);
      ctx.font = "800 18px 'Plus Jakarta Sans', system-ui, sans-serif";
      const bwTxt = ctx.measureText(chgTxt).width + 22;
      ctx.fillStyle = variant === "spike" ? "#fdf0f3" : variant === "ctrl" ? "#e6f4f1" : variant === "cert" ? "#f1eff7" : "#fef5e7";
      ctx.beginPath();
      ctx.roundRect(x + w - bwTxt - 16, y + 14, bwTxt, 28, 14);
      ctx.fill();
      ctx.fillStyle = accent;
      ctx.fillText(chgTxt, x + w - bwTxt - 5, y + 34);

      ctx.fillStyle = accent;
      ctx.font = "700 31px Georgia, serif";
      ctx.fillText(`${fmtSigned(item.delta)} def.`, x + 20, y + 72);

      ctx.fillStyle = "#6b6461";
      ctx.font = "600 15.5px 'Plus Jakarta Sans', system-ui, sans-serif";
      ctx.textAlign = "right";
      ctx.fillText(`${fmtInt(item.obs)} vs. ${fmtInt(Math.round(item.exp))} esp. · Z = ${item.z >= 0 ? "+" : ""}${item.z.toFixed(1)}`, x + w - 18, y + 69);
      ctx.textAlign = "left";

      const gx = x + 56, gy = y + 90, gw = w - 74, gh = h - 122;
      const arr = item.series, n = arr.length;
      const maxV = Math.max(4, ...arr, item.expWeekly * 1.15), yMax = maxV * 1.12;
      const xOf = (i) => gx + (i / (n - 1)) * gw;
      const yOf = (v) => gy + gh - (Math.max(0, v) / yMax) * gh;

      ctx.strokeStyle = "#eee8e9";
      ctx.lineWidth = 1;
      [0, Math.round(maxV / 2), Math.round(maxV)].forEach((tv) => {
        const ty = yOf(tv);
        ctx.beginPath(); ctx.moveTo(gx, ty); ctx.lineTo(gx + gw, ty); ctx.stroke();
        ctx.fillStyle = "#8b8380";
        ctx.font = "600 13px 'Plus Jakarta Sans', sans-serif";
        ctx.textAlign = "right";
        ctx.fillText(fmtInt(tv), gx - 8, ty + 4);
      });
      ctx.textAlign = "left";

      [2024, 2025, 2026].forEach((yr) => {
        const fi = res.parsedAxes.findIndex((p) => p.y === yr);
        const mi = res.parsedAxes.findIndex((p) => p.y === yr && p.w >= 26);
        if (fi > 0) {
          ctx.save(); ctx.setLineDash([4, 4]); ctx.strokeStyle = "#dfd8d9";
          ctx.beginPath(); ctx.moveTo(xOf(fi), gy); ctx.lineTo(xOf(fi), gy + gh); ctx.stroke(); ctx.restore();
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

      const bx1 = xOf(Math.max(0, res.winStartIdx - 0.5)), bx2 = xOf(res.winEndIdx) + 4;
      ctx.fillStyle = variant === "spike" ? "rgba(144,16,49,0.14)" : variant === "ctrl" ? "rgba(23,123,117,0.10)" : variant === "mod" ? "rgba(180,83,9,0.11)" : "rgba(109,77,179,0.12)";
      ctx.fillRect(bx1, gy, Math.max(12, bx2 - bx1), gh);

      ctx.fillStyle = variant === "spike" ? "rgba(216,232,232,0.9)" : variant === "ctrl" ? "rgba(230,242,240,0.85)" : variant === "mod" ? "rgba(247,239,226,0.85)" : "rgba(236,232,245,0.85)";
      ctx.beginPath();
      ctx.moveTo(xOf(0), gy + gh);
      for (let i = 0; i < n; i++) ctx.lineTo(xOf(i), yOf(arr[i]));
      ctx.lineTo(xOf(n - 1), gy + gh);
      ctx.closePath();
      ctx.fill();

      ctx.save(); ctx.setLineDash([6, 4]); ctx.strokeStyle = "#177b75"; ctx.lineWidth = 2;
      const ye = yOf(item.expWeekly);
      ctx.beginPath(); ctx.moveTo(gx, ye); ctx.lineTo(gx + gw, ye); ctx.stroke(); ctx.restore();

      ctx.strokeStyle = variant === "spike" ? "#1f3338" : variant === "ctrl" ? "#3b5957" : variant === "mod" ? "#6b4c24" : "#564580";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      for (let i = 0; i < n; i++) { if (i === 0) ctx.moveTo(xOf(i), yOf(arr[i])); else ctx.lineTo(xOf(i), yOf(arr[i])); }
      ctx.stroke();

      if (variant === "spike") {
        ctx.strokeStyle = "#901031"; ctx.lineWidth = 3.8; ctx.beginPath();
        const s0 = Math.max(0, res.winStartIdx - 1);
        for (let i = s0; i <= res.winEndIdx; i++) { if (i === s0) ctx.moveTo(xOf(i), yOf(arr[i])); else ctx.lineTo(xOf(i), yOf(arr[i])); }
        ctx.stroke();
      }

      let pi = res.winEndIdx;
      for (let i = res.winStartIdx; i <= res.winEndIdx; i++) if (arr[i] >= arr[pi]) pi = i;
      ctx.fillStyle = accent;
      ctx.beginPath(); ctx.arc(xOf(pi), yOf(arr[pi]), 5.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 2; ctx.stroke();
    }

    const spikes = res.clinicalSpikes.slice(0, 6);
    const cols = 3, gap = 20, cardW = (W - padX * 2 - gap * (cols - 1)) / cols, topY = 192, cardH = 264;
    if (spikes.length > 0) {
      spikes.forEach((item, idx) => drawCard(padX + (idx % cols) * (cardW + gap), topY + Math.floor(idx / cols) * (cardH + gap), cardW, cardH, item, null, "spike", idx + 1));
    } else {
      res.clinicalOther.slice(0, 6).forEach((item, idx) => drawCard(padX + (idx % cols) * (cardW + gap), topY + Math.floor(idx / cols) * (cardH + gap), cardW, cardH, item, fmtPct(item.pct, 1), "ctrl", null));
    }

    const falsY = topY + 2 * (cardH + gap) + 8, falsH = 238, falsItems = [];
    if (res.negControlItem) falsItems.push({ item: res.negControlItem, badge: `Control negativo · ${fmtPct(res.negControlItem.pct, 1)}`, variant: "ctrl" });
    const neo = res.clinicalOther.find((x) => isNeoplasia(x.bucket)) || res.clinicalOther[0];
    if (neo) {
      const isMod = neo.z >= 3 && neo.pct >= 10;
      falsItems.push({ item: neo, badge: `${isMod ? "Alza moderada" : "Sin disparo"} · ${fmtPct(neo.pct, 1)}`, variant: isMod ? "mod" : "ctrl" });
    }
    if (res.certItem) falsItems.push({ item: res.certItem, badge: `Certificación · ${fmtPct(res.certItem.pct, 1)}`, variant: "cert" });
    falsItems.slice(0, 3).forEach((f, idx) => drawCard(padX + idx * (cardW + gap), falsY, cardW, falsH, f.item, f.badge, f.variant, null));

    drawFoot();
    triggerDownload(`sinadef_zoom_causal_${safeTerr}_${res.winWeeks}sem.png`);
  }

  /**
   * Monta el escáner interactivo con 3 vistas vivas (curvas | sankey | anatomy).
   */
  function mount(container, UHIST, options) {
    if (!container || !UHIST || !UHIST.territories) return null;
    const opts = options || {};
    const isCompact = opts.mode === "compact";
    const cutLabel = opts.cutLabel || "dic. 2026";
    let curTerr = UHIST.territories[opts.defaultTerritory] ? opts.defaultTerritory : "COSTA_9";
    let curWin = opts.defaultWeeks || 4;
    let curView = opts.defaultView || "curves"; // "curves" | "sankey" | "anatomy"
    let curSeguro = "ALL"; // ALL | SIS | ESSALUD | PRIVADOS | SANIDADES

    const macroKeys = isCompact
      ? ["COSTA_9", "LIMA_CALLAO", "NACIONAL", "SIERRA_SELVA_17"].filter((k) => UHIST.territories[k])
      : (UHIST.macro_keys || ["COSTA_9", "NACIONAL", "LIMA_CALLAO", "SIERRA_SELVA_17"]).filter((k) => UHIST.territories[k]);
    if (!isCompact && macroKeys.includes("COSTA_9")) {
      const idx = macroKeys.indexOf("COSTA_9");
      macroKeys.splice(idx, 1);
      macroKeys.unshift("COSTA_9");
    }

    function render() {
      const hasSeg = Boolean(UHIST.by_seguro && UHIST.by_seguro[curTerr]);
      if (!hasSeg && curSeguro !== "ALL") curSeguro = "ALL";
      const res = analyzeTerritory(UHIST, curTerr, curWin, curSeguro);
      const syn = buildSynthesis(res);
      const seriesMap = { __NAT__: res.natSeries };
      res.allItems.forEach((it) => (seriesMap[it.bucket] = it.series));

      // Construir cuerpo según vista activa
      let bodyHtml = "";
      let footLegendHtml = "";

      if (curView === "sankey") {
        const sk = buildSankeySvgMarkup(res);
        bodyHtml = `
          <div class="uscan-sankey-box">
            ${sk.svg}
            ${sk.negNote ? `<div class="uscan-sankey-note">${esc(sk.negNote)}</div>` : ""}
          </div>`;
        footLegendHtml = `
          <div class="uscan-legend">
            <span class="uscan-leg-item"><span class="uscan-sw-sq" style="background:#901031;"></span> Dengue certificado (UCOD)</span>
            <span class="uscan-leg-item"><span class="uscan-sw-sq" style="background:#c84b31;"></span> Otras causas en disparo fuerte</span>
            <span class="uscan-leg-item"><span class="uscan-sw-sq" style="background:#7f8c9b;"></span> Resto de mortalidad natural</span>
            <span class="uscan-leg-item"><span class="uscan-sw-sq" style="background:#177b75;"></span> Control negativo (externas)</span>
          </div>
          <span>Cintas proporcionales al exceso sobre base 2024–25 · Clic en cualquier causa para abrir su serie 2024–2026</span>`;
      } else if (curView === "anatomy") {
        bodyHtml = buildAnatomyHtml(res);
        footLegendHtml = `
          <div class="uscan-legend">
            <span class="uscan-leg-item">Suma exacta de los 12 bloques CIE-10 = <strong>100% de las defunciones</strong> (${fmtInt(res.allStats.obs)} obs. vs. ${fmtInt(Math.round(res.allStats.exp))} esp.)</span>
          </div>
          <span>Clic en cualquier barra para abrir su curva semanal 2024–2026</span>`;
      } else {
        // Vista Curvas (1 -> N)
        const spikeCardsHtml =
          res.clinicalSpikes.length > 0
            ? `<div class="uscan-grid">
                ${res.clinicalSpikes
                  .map((it, idx) => {
                    const badge = formatChangeBadge(it);
                    const svgHtml = renderSyncedSvg(it.series, res.axes, res.parsedAxes, res.winStartIdx, res.winEndIdx, it.expWeekly, {
                      width: 310,
                      height: isCompact ? 102 : 112,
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
                ${curTerr !== "COSTA_9" ? `<button type="button" class="uscan-btn is-primary" data-uscan-terr="COSTA_9">Comparar con Costa (9 reg.) →</button>` : ""}
              </div>`;

        const falsCards = [];
        if (res.negControlItem) {
          const nc = res.negControlItem;
          const svgNc = renderSyncedSvg(nc.series, res.axes, res.parsedAxes, res.winStartIdx, res.winEndIdx, nc.expWeekly, {
            width: 300, height: 74, variant: "calm", strokeW: 1.35, aria: `Control negativo: ${nc.label}`,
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

        const neo = res.clinicalOther.find((x) => isNeoplasia(x.bucket)) || res.clinicalOther[0];
        if (neo) {
          const isMod = neo.z >= 3 && neo.pct >= 10;
          const svgNeo = renderSyncedSvg(neo.series, res.axes, res.parsedAxes, res.winStartIdx, res.winEndIdx, neo.expWeekly, {
            width: 300, height: 74, variant: "calm", strokeW: 1.35, aria: neo.label,
          }).replace('data-uscan-chart="', `data-series-key="${esc(neo.bucket)}" data-exp-weekly="${neo.expWeekly.toFixed(2)}" data-uscan-chart="`);
          falsCards.push(`
            <div class="uscan-fals-card" data-jump-cause="${esc(neo.bucket)}">
              <span class="uscan-badge ${isMod ? "is-mod" : "is-ctrl"}">${isMod ? "Alza moderada · fragilidad" : "Sin disparo abrupto"}</span>
              <div class="uscan-fals-name">${esc(neo.label)}</div>
              <div class="uscan-fals-stat">${fmtSigned(neo.delta)} def. (${fmtPct(neo.pct, 1)} · Z=${neo.z >= 0 ? "+" : ""}${neo.z.toFixed(1)})</div>
              ${svgNeo}
              <div class="uscan-fals-note">${isMod ? "Variación muy inferior a las causas agudas; compatible con fragilidad basal ante estrés térmico o viral." : "Evolución dentro del patrón estacional habitual para estas semanas."}</div>
            </div>`);
        }

        if (res.certItem) {
          const ci = res.certItem;
          const svgCi = renderSyncedSvg(ci.series, res.axes, res.parsedAxes, res.winStartIdx, res.winEndIdx, ci.expWeekly, {
            width: 300, height: 74, variant: "cert", strokeW: 1.35, aria: ci.label,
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

        // Barra proporcional sobre el 100% del exceso total (Dengue | Otras en disparo | Resto natural)
        const totPos = Math.max(1, res.allStats.delta);
        const wD = Math.max(res.dengueDelta > 0 ? 2 : 0, Math.min(100, (100 * res.dengueDelta) / totPos));
        const wS = Math.max(0, Math.min(100 - wD, (100 * res.otherSpikesDelta) / totPos));
        const wR = Math.max(0, 100 - wD - wS);
        const splitBarHtml =
          !syn.isCalm && res.allStats.delta > 0
            ? `<div class="uscan-split-box">
                <div class="uscan-split-labels">
                  <span><strong style="color:#901031;">Dengue: ${res.dengueShareTotal.toFixed(1)}%</strong> (${fmtSigned(res.dengueDelta)})</span>
                  <span><strong style="color:#c84b31;">Otras en disparo: ${((100 * res.otherSpikesDelta) / totPos).toFixed(1)}%</strong> (${fmtSigned(res.otherSpikesDelta)})</span>
                  <span style="color:#64748b;"><strong>Resto:</strong> ${wR.toFixed(1)}%</span>
                </div>
                <div class="uscan-split-track">
                  <div class="uscan-split-deng" style="width:${wD.toFixed(1)}%;"></div>
                  <div class="uscan-split-other" style="width:${wS.toFixed(1)}%;"></div>
                  <div class="uscan-split-rest" style="width:${wR.toFixed(1)}%;"></div>
                </div>
              </div>`
            : "";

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
            width: 520, height: 146, pl: 42, variant: syn.isCalm ? "calm" : "spike", strokeW: 1.8, aria: `Mortalidad natural total en ${res.terrLabel}`,
          }).replace('data-uscan-chart="', `data-series-key="__NAT__" data-exp-weekly="${res.natStats.expWeekly.toFixed(2)}" data-uscan-chart="`);

          level1Html = `
            <div class="uscan-macro">
              <div class="uscan-macro-chart">
                <div class="uscan-macro-top">
                  <span class="uscan-macro-label">1 · ${res.hasFull12 ? "Mortalidad natural total (100% no violenta" : "Causas naturales monitoreadas ("} · ${esc(res.terrLabel)})</span>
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

        bodyHtml = `
          ${level1Html}
          ${spikeCardsHtml}
          <div class="uscan-fals-head">
            <span class="uscan-fals-title">3 · Falsación interna y calidad de certificación (${esc(res.terrLabel)})</span>
            <button type="button" class="uscan-btn" data-uscan-terr="${esc(contrastKey)}" style="padding:4px 9px;font-size:11.2px;">${esc(contrastLbl)}</button>
          </div>
          <div class="uscan-fals-grid">${falsCards.join("")}</div>`;

        footLegendHtml = `
          <div class="uscan-legend">
            <span class="uscan-leg-item"><span class="uscan-sw" style="background:#1f3338;"></span> Observado semanal (2024–2026)</span>
            <span class="uscan-leg-item"><span class="uscan-sw-dash"></span> Promedio esperado mismas sem. 2024–25</span>
            <span class="uscan-leg-item"><span class="uscan-sw-band"></span> Ventana activa (${esc(res.windowTag)})</span>
          </div>
          <span>Escala Y propia por causa · Eje X sincronizado · Clic en cualquier tarjeta para abrir su curva completa</span>`;
      }

      container.innerHTML = `
        <div class="uscan-wrap ${isCompact ? "is-compact" : ""}">
          <div class="uscan-head">
            <div>
              <div class="uscan-eyebrow"><span class="uscan-dot"></span> ${isCompact ? "ZOOM CAUSAL AUTOMÁTICO · CURVAS, SANKEY Y ANATOMÍA CIE-10" : "ESCÁNER AUTOMÁTICO DE CAUSAS EN ANOMALÍA (1 → N · SANKEY · ANATOMÍA)"}</div>
              <h3 class="uscan-title">${
                isCompact
                  ? `La anomalía no se limita al dengue: causas básicas (UCOD) y anatomía del exceso`
                  : `Del exceso natural a las causas que quiebran al mismo tiempo`
              }</h3>
              <p class="uscan-sub">${
                isCompact
                  ? `Explora las curvas sincronizadas 2024–2026, el flujo proporcional (Sankey) y la auditoría de certificados (A–F → UCOD) para cualquier territorio.`
                  : `Alterna entre curvas sincronizadas (1 → N), flujo proporcional (Sankey) y auditoría del certificado (A–F → UCOD) sobre el 100% de defunciones SINADEF.`
              }</p>
            </div>
            <div class="uscan-actions">
              <button type="button" class="uscan-btn is-primary" data-uscan-png="1" title="Exportar lámina editorial 16:9 (1920×1080) de la vista activa">⬇ Descargar PNG (16:9)</button>
              ${isCompact ? `<button type="button" class="uscan-btn" data-uscan-open-full="1">Abrir escáner completo →</button>` : ""}
            </div>
          </div>

          <div class="uscan-viewbar">
            <div class="uscan-view-tabs" role="tablist" aria-label="Vista del escáner causal">
              <button type="button" class="uscan-view-btn ${curView === "curves" ? "active" : ""}" data-uscan-view="curves">1 · Curvas sincronizadas (1 → N)</button>
              <button type="button" class="uscan-view-btn ${curView === "sankey" ? "active" : ""}" data-uscan-view="sankey">2 · Flujo proporcional (Sankey)</button>
              <button type="button" class="uscan-view-btn ${curView === "anatomy" ? "active" : ""}" data-uscan-view="anatomy">3 · Escalera + Anatomía 100%</button>
            </div>
            <div class="uscan-win-group" role="group" aria-label="Ventana de detección">
              <button type="button" class="uscan-win-btn ${curWin === 4 ? "active" : ""}" data-uscan-win="4">4 sem. (SE ${res.w4StartLabel}–${res.wEndLabel})</button>
              <button type="button" class="uscan-win-btn ${curWin === 1 ? "active" : ""}" data-uscan-win="1">Últ. sem. (SE ${res.wEndLabel} prov.)</button>
            </div>
          </div>

          <div class="uscan-toolbar">
            <div class="uscan-pills" role="tablist" aria-label="Territorio del escáner causal">
              ${macroKeys
                .map((k) => `<button type="button" class="uscan-pill ${curTerr === k ? "active" : ""}" data-uscan-terr="${esc(k)}">${esc(UHIST.territories[k].label)}</button>`)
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
            ${
              hasSeg
                ? `<div class="uscan-pills" role="group" aria-label="Filtrar por tipo de seguro" style="border-left:1px solid #e2d8da;padding-left:8px;">
                    <span style="font-size:10.5px;font-weight:800;letter-spacing:0.05em;text-transform:uppercase;color:#78716c;margin-right:2px;">Seguro:</span>
                    ${["ALL", "SIS", "ESSALUD", "PRIVADOS", "SANIDADES"]
                      .map((sk) => `<button type="button" class="uscan-pill ${curSeguro === sk ? "active" : ""}" data-uscan-seg="${sk}">${esc(SEG_LABELS[sk])}</button>`)
                      .join("")}
                  </div>`
                : ""
            }
          </div>

          ${bodyHtml}

          <div class="uscan-foot">${footLegendHtml}</div>
        </div>`;

      if (curView === "curves") wireSvgHover(container, seriesMap, res.axes);

      container.querySelectorAll("[data-uscan-view]").forEach((btn) => {
        btn.addEventListener("click", () => {
          curView = btn.dataset.uscanView;
          render();
        });
      });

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

      container.querySelectorAll("[data-uscan-seg]").forEach((btn) => {
        btn.addEventListener("click", () => {
          curSeguro = btn.dataset.uscanSeg || "ALL";
          render();
        });
      });

      container.querySelector("[data-uscan-reg]")?.addEventListener("change", (e) => {
        if (e.target.value && UHIST.territories[e.target.value]) {
          curTerr = e.target.value;
          render();
          if (typeof opts.onTerritoryChange === "function") opts.onTerritoryChange(curTerr);
        }
      });

      container.querySelector("[data-uscan-city]")?.addEventListener("change", (e) => {
        if (e.target.value && UHIST.territories[e.target.value]) {
          curTerr = e.target.value;
          render();
          if (typeof opts.onTerritoryChange === "function") opts.onTerritoryChange(curTerr);
        }
      });

      container.querySelector("[data-uscan-png]")?.addEventListener("click", () => {
        const doExport = () => exportScannerPng(UHIST, curTerr, curWin, cutLabel, curView, container, curSeguro);
        if (window.ObsAccessGate) {
          window.ObsAccessGate.require("ucod_png_16x9", doExport, {
            title: "Descargar lámina editorial PNG (16:9)",
            cta: "Desbloquear y descargar PNG →",
          });
        } else {
          doExport();
        }
      });

      container.querySelector("[data-uscan-open-full]")?.addEventListener("click", () => {
        if (typeof opts.onOpenFull === "function") opts.onOpenFull(curTerr, curWin, curView);
      });

      container.querySelectorAll("[data-jump-cause]").forEach((el) => {
        el.addEventListener("click", () => {
          if (typeof opts.onSelectCause === "function") opts.onSelectCause(curTerr, el.dataset.jumpCause);
        });
      });
    }

    render();

    return {
      setTerritory(terrKey, winWeeks, viewName) {
        if (terrKey && UHIST.territories[terrKey]) curTerr = terrKey;
        if (winWeeks) curWin = winWeeks;
        if (viewName) curView = viewName;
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
