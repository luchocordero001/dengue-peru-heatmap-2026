/* app.js — Monitor de Mortalidad en el Perú (Observatorio Epidemiológico SINADEF)
 * Espacios conectados: Detectar · Explorar · Explicar · Metodología
 * Bloque de investigación 100% dinámico según estado estadístico y territorio seleccionado.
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

  const MESES_CORTOS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  const MESES_LARGOS = [
    "enero", "febrero", "marzo", "abril", "mayo", "junio",
    "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
  ];
  function fmtDateShort(iso) {
    if (!iso || iso.length < 10) return iso || "—";
    const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
    return `${d} ${MESES_CORTOS[(m || 1) - 1]} ${y}`;
  }
  function fmtDateLong(iso) {
    if (!iso || iso.length < 10) return iso || "—";
    const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
    return `${d} de ${MESES_LARGOS[(m || 1) - 1]} de ${y}`;
  }

  const CODE_TO_FLAG = ["NORMAL", "ALERTA_95", "ANOMALIA_99", "FORECAST", "REZAGO", "CAIDA_ANOMALA"];
  const AGE_LIST = ["0-5", "6-20", "21-59", "60-79", "80+"];
  const SEX_LIST = [
    { key: "MASCULINO", label: "Masculino" },
    { key: "FEMENINO", label: "Femenino" },
  ];
  const LUGAR_LABELS = { ALL: "Todos", EESS: "EESS", DOM: "Domicilio" };

  function titleCaseTerr(raw) {
    if (!raw) return "";
    if (raw === "PERÚ NACIONAL") return "Perú nacional";
    if (raw.startsWith("DIRIS ")) return raw;
    const lowerWords = new Set(["de", "del", "la", "las", "los", "y", "el"]);
    return raw
      .toLowerCase()
      .split(/\s+/)
      .map((w, i) => (i > 0 && lowerWords.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
      .join(" ")
      .replace(/^Ancash$/i, "Áncash")
      .replace(/^Apurimac$/i, "Apurímac")
      .replace(/^Huanuco$/i, "Huánuco")
      .replace(/^Junin$/i, "Junín")
      .replace(/^San Martin$/i, "San Martín")
      .replace(/^Peru Nacional$/i, "Perú nacional");
  }

  function statusMeta(z) {
    if (z >= 2.58) return { cls: "is-red", state: "state-red", badge: "b-red", label: "Señal detectada", short: "Anomalía 99%" };
    if (z >= 1.96) return { cls: "is-amber", state: "state-amber", badge: "b-amber", label: "Alerta estadística", short: "Alerta 95%" };
    if (z <= -1.96) return { cls: "is-teal", state: "state-teal", badge: "b-blue", label: "Bajo lo esperado", short: "Baja / rezago" };
    return { cls: "is-teal", state: "state-teal", badge: "b-teal", label: "Dentro de rango", short: "Normal" };
  }

  function flagBadge(z) {
    const sm = statusMeta(z);
    return `<span class="badge ${sm.badge}">${sm.short}</span>`;
  }

  function hydrateSeries(compactRows, axisRows) {
    if (!compactRows || !axisRows) return [];
    const n = Math.min(compactRows.length, axisRows.length);
    const out = new Array(n);
    for (let i = 0; i < n; i++) {
      const a = axisRows[i];
      const r = compactRows[i];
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

  /* Global shared observatory state across Detectar / Explorar / Explicar / Metodología */
  const OBS = {
    DATA: null, // { AUDIT, AN, DIFF, ATTR, UCOD, UHIST }
    selectedContext: {
      dim: "reg",
      key: "PERÚ NACIONAL",
      label: "Perú nacional",
      regionForHandoff: "PERÚ NACIONAL",
      z: 0,
      pScore: 0,
      excess: 0,
      obs: 0,
      exp: 0,
    },
    activateTab: null,
    syncUcodTerritory: null,
    jumpToDetectRegion: null,
  };

  /* ========================================================================= */
  /* CSV EXPORT (REAL 26 REGIONS + NACIONAL)                                   */
  /* ========================================================================= */
  function exportAggregatesCsv() {
    const { AN, AUDIT } = OBS.DATA || {};
    if (!AN) return;
    const cut = AUDIT?.overview?.max_fecha || AN.meta.max_fecha_raw;
    const nat = AN.national.postcovid_24_25.summary;
    const rows = [
      {
        name: "PERU NACIONAL",
        all: nat.ALL.recent_12w,
        eess: nat.EESS.recent_12w,
        dom: nat.DOM.recent_12w,
        ytd: nat.ALL.ytd_2026,
      },
      ...AN.by_region.map((r) => ({
        name: r.region,
        all: r.summary.ALL.recent_12w,
        eess: r.summary.EESS.recent_12w,
        dom: r.summary.DOM.recent_12w,
        ytd: r.summary.ALL.ytd_2026,
      })),
    ];
    const lines = [
      "territorio;observadas_12s;esperadas_12s;exceso_12s;pct_exceso_12s;z_score_12s;eess_pct_12s;domicilio_pct_12s;exceso_anual;corte_reunis",
      ...rows.map((r) =>
        [
          r.name,
          Math.round(r.all.observed),
          Math.round(r.all.expected),
          Math.round(r.all.excess),
          r.all.p_score_pct,
          r.all.z_window,
          r.eess.p_score_pct,
          r.dom.p_score_pct,
          Math.round(r.ytd.excess),
          cut,
        ].join(";")
      ),
    ];
    const url = URL.createObjectURL(new Blob(["\ufeff" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `monitor_mortalidad_peru_${cut}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /* ========================================================================= */
  /* MULTI-MODE SVG CHART ENGINE (curve | weekly | cum)                        */
  /* ========================================================================= */
  function renderObservatoryChart(hostEl, series, opts = {}) {
    const mode = opts.mode || "curve"; // curve | weekly | cum
    const W = opts.width || 780;
    const H = opts.height || 206;
    const pl = 52, pr = 14, pt = 12, pb = 26;
    const cw = W - pl - pr, ch = H - pt - pb;

    // Slice to requested window (excluding forecast for weekly/cum bars if needed)
    let raw = series || [];
    if (!raw.length) {
      hostEl.innerHTML = `<div class="loading-box">Sin datos suficientes para esta combinación</div>`;
      return;
    }

    const obsOnly = raw.filter((d) => !d.fc && d.obs != null);
    const k = opts.period === 12 ? 12 : opts.period === 52 ? 52 : obsOnly.length;
    const data = obsOnly.slice(Math.max(0, obsOnly.length - k));

    if (!data.length) {
      hostEl.innerHTML = `<div class="loading-box">Sin datos suficientes</div>`;
      return;
    }

    // Compute cumulative excess over the sliced window
    let runningCum = 0;
    const plotted = data.map((d) => {
      if (d.exc != null) runningCum += d.exc;
      return { ...d, cum: d.exc == null ? null : runningCum };
    });

    const xAt = (i) => pl + (i / Math.max(1, plotted.length - 1)) * cw;

    let minV, maxV;
    if (mode === "curve") {
      const vals = [];
      plotted.forEach((d) => {
        if (d.obs != null) vals.push(d.obs);
        if (d.hi95 != null) vals.push(d.hi95);
        if (d.lo95 != null) vals.push(d.lo95);
      });
      maxV = Math.max(...vals, 5) * 1.07;
      minV = opts.zeroBase ? 0 : Math.max(0, Math.min(...vals) * 0.88);
    } else if (mode === "weekly") {
      const vals = plotted.map((d) => d.exc ?? 0);
      maxV = Math.max(0, ...vals) * 1.14 + 1;
      minV = Math.min(0, ...vals) * 1.14;
    } else {
      const vals = plotted.map((d) => d.cum ?? 0);
      maxV = Math.max(0, ...vals) * 1.12 + 1;
      minV = Math.min(0, ...vals) * 1.12;
    }
    if (maxV === minV) maxV = minV + 10;
    const yAt = (v) => pt + ch - ((v - minV) / Math.max(1e-6, maxV - minV)) * ch;

    let yGrid = "";
    for (let k = 0; k <= 4; k++) {
      const v = minV + ((maxV - minV) * k) / 4;
      const y = yAt(v);
      yGrid += `<line x1="${pl}" x2="${W - pr}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="#e3e9eb" stroke-width="0.9" />
                <text x="${pl - 7}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" font-size="10.5" fill="#61717a">${fmtInt(v)}</text>`;
    }

    // X-axis ticks adapted to period
    let xTicks = "";
    if (plotted.length <= 28) {
      const step = Math.max(1, Math.floor(plotted.length / 6));
      plotted.forEach((d, i) => {
        if (i % step === 0 || i === plotted.length - 1) {
          const x = xAt(i);
          xTicks += `<text x="${x.toFixed(1)}" y="${H - 9}" text-anchor="middle" font-size="10" font-weight="600" fill="#61717a">S${d.iw}</text>`;
        }
      });
    } else if (plotted.length <= 70) {
      const step = Math.max(1, Math.floor(plotted.length / 6));
      plotted.forEach((d, i) => {
        if (i % step === 0 || i === plotted.length - 1) {
          const x = xAt(i);
          const lbl = `${MESES_CORTOS[Number(d.w.slice(5, 7)) - 1]} ${String(d.iy).slice(2)}`;
          xTicks += `<text x="${x.toFixed(1)}" y="${H - 9}" text-anchor="middle" font-size="10" font-weight="600" fill="#61717a">${lbl}</text>`;
        }
      });
    } else {
      const seenY = new Set();
      plotted.forEach((d, i) => {
        if (!seenY.has(d.iy) && (d.iw <= 4 || i === 0)) {
          seenY.add(d.iy);
          const x = xAt(i);
          xTicks += `<line x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${pt}" y2="${pt + ch}" stroke="#e3e9eb" stroke-dasharray="3,3" stroke-width="0.9" />
                     <text x="${(x + 4).toFixed(1)}" y="${H - 9}" font-size="10.5" font-weight="700" fill="#435762">${d.iy}</text>`;
        }
      });
    }

    let bodySvg = "";
    if (mode === "curve") {
      const hiPts = plotted.map((d, i) => `${xAt(i).toFixed(1)},${yAt(d.hi95).toFixed(1)}`);
      const loPts = plotted.map((d, i) => `${xAt(i).toFixed(1)},${yAt(d.lo95).toFixed(1)}`).reverse();
      const bandPath = `M ${hiPts.join(" L ")} L ${loPts.join(" L ")} Z`;

      const firstLagIdx = plotted.findIndex((d) => d.lag);
      const lagRect =
        firstLagIdx >= 0
          ? `<rect x="${xAt(firstLagIdx).toFixed(1)}" y="${pt}" width="${(W - pr - xAt(firstLagIdx)).toFixed(1)}" height="${ch}" fill="#d97706" opacity="0.13" />`
          : "";

      // Red excess shading for recent weeks where obs > exp
      const lastObsIdx = plotted.length - 1;
      const shadeStart = Math.max(0, lastObsIdx - 11);
      let excessShade = "";
      if (lastObsIdx > shadeStart) {
        const topP = [];
        const botP = [];
        for (let i = shadeStart; i <= lastObsIdx; i++) {
          const d = plotted[i];
          if (d.obs != null) {
            topP.push(`${xAt(i).toFixed(1)},${yAt(Math.max(d.obs, d.exp)).toFixed(1)}`);
            botP.push(`${xAt(i).toFixed(1)},${yAt(d.exp).toFixed(1)}`);
          }
        }
        if (topP.length > 1) {
          excessShade = `<path d="M ${topP.join(" L ")} L ${botP.reverse().join(" L ")} Z" fill="rgba(185, 28, 28, 0.15)" />`;
        }
      }

      const expHist = plotted.map((d, i) => `${xAt(i).toFixed(1)},${yAt(d.exp).toFixed(1)}`);
      const obsPts = plotted
        .map((d, i) => (d.obs != null ? `${xAt(i).toFixed(1)},${yAt(d.obs).toFixed(1)}` : null))
        .filter(Boolean);

      const anomDots = plotted
        .map((d, i) => {
          if (d.obs == null) return "";
          if (d.flag === "ANOMALIA_99") {
            return `<circle cx="${xAt(i).toFixed(1)}" cy="${yAt(d.obs).toFixed(1)}" r="3.5" fill="#b91c1c" stroke="#fff" stroke-width="1" />`;
          }
          if (d.flag === "ALERTA_95") {
            return `<circle cx="${xAt(i).toFixed(1)}" cy="${yAt(d.obs).toFixed(1)}" r="3.0" fill="#d97706" stroke="#fff" stroke-width="0.9" />`;
          }
          return "";
        })
        .join("");

      bodySvg = `
        ${lagRect}
        <path d="${bandPath}" fill="#0f766e" opacity="0.15" />
        ${excessShade}
        <polyline fill="none" stroke="#0f766e" stroke-width="1.9" points="${expHist.join(" ")}" />
        <polyline fill="none" stroke="#1c1917" stroke-width="2.1" stroke-linejoin="round" points="${obsPts.join(" ")}" />
        ${anomDots}`;
    } else if (mode === "weekly") {
      const y0 = yAt(0);
      const bw = Math.max(2.5, (cw / Math.max(1, plotted.length)) * 0.72);
      const bars = plotted
        .map((d, i) => {
          const v = d.exc ?? 0;
          const yv = yAt(v);
          const col = v >= 0 ? (d.flag === "ANOMALIA_99" ? "#b83f40" : "#cf7a76") : "#177b75";
          return `<rect x="${(xAt(i) - bw / 2).toFixed(1)}" y="${Math.min(y0, yv).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1.2, Math.abs(y0 - yv)).toFixed(1)}" rx="1.5" fill="${col}" />`;
        })
        .join("");
      bodySvg = `<line x1="${pl}" x2="${W - pr}" y1="${y0.toFixed(1)}" y2="${y0.toFixed(1)}" stroke="#61717a" stroke-width="1.1" />${bars}`;
    } else {
      const y0 = yAt(0);
      const pts = plotted.map((d, i) => `${xAt(i).toFixed(1)},${yAt(d.cum ?? 0).toFixed(1)}`);
      const area = `M ${xAt(0).toFixed(1)},${y0.toFixed(1)} L ${pts.join(" L ")} L ${xAt(plotted.length - 1).toFixed(1)},${y0.toFixed(1)} Z`;
      const finalVal = plotted[plotted.length - 1]?.cum ?? 0;
      const strokeCol = finalVal >= 0 ? "#b83f40" : "#177b75";
      const fillCol = finalVal >= 0 ? "rgba(184, 63, 64, 0.14)" : "rgba(23, 123, 117, 0.14)";
      bodySvg = `
        <line x1="${pl}" x2="${W - pr}" y1="${y0.toFixed(1)}" y2="${y0.toFixed(1)}" stroke="#61717a" stroke-width="1.1" stroke-dasharray="3,3" />
        <path d="${area}" fill="${fillCol}" />
        <polyline fill="none" stroke="${strokeCol}" stroke-width="2.4" stroke-linejoin="round" points="${pts.join(" ")}" />`;
    }

    const uid = "ch-" + Math.random().toString(36).slice(2, 8);
    hostEl.innerHTML = `
      <div class="chart-wrap">
        <svg id="${uid}" class="chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Curva de mortalidad SINADEF">
          ${yGrid}
          ${xTicks}
          ${bodySvg}
          <line id="${uid}-hl" x1="-10" x2="-10" y1="${pt}" y2="${pt + ch}" stroke="#15313d" stroke-dasharray="3,3" stroke-width="1.1" opacity="0" />
          <circle id="${uid}-dot" cx="-10" cy="-10" r="4.2" fill="#b83f40" stroke="#fff" stroke-width="1.3" opacity="0" />
          <rect class="hit-area" x="${pl}" y="${pt}" width="${cw}" height="${ch}" fill="transparent" style="cursor:crosshair" />
        </svg>
        <div id="${uid}-tip" class="chart-tip hidden"></div>
      </div>`;

    const svg = document.getElementById(uid);
    const tip = document.getElementById(`${uid}-tip`);
    const hl = document.getElementById(`${uid}-hl`);
    const dot = document.getElementById(`${uid}-dot`);
    const hit = svg.querySelector(".hit-area");

    hit.addEventListener("mousemove", (evt) => {
      const rect = svg.getBoundingClientRect();
      const relX = ((evt.clientX - rect.left) / rect.width) * W;
      const idx = Math.max(0, Math.min(plotted.length - 1, Math.round(((relX - pl) / cw) * (plotted.length - 1))));
      const d = plotted[idx];
      const cx = xAt(idx);
      const valY = mode === "curve" ? (d.obs ?? d.exp) : mode === "weekly" ? (d.exc ?? 0) : (d.cum ?? 0);
      const cy = yAt(valY);

      const dotColor =
        d.flag === "ANOMALIA_99" ? "#b91c1c" : d.flag === "ALERTA_95" ? "#d97706" : "#0f766e";
      hl.setAttribute("x1", cx.toFixed(1));
      hl.setAttribute("x2", cx.toFixed(1));
      hl.setAttribute("opacity", "0.85");
      dot.setAttribute("cx", cx.toFixed(1));
      dot.setAttribute("cy", cy.toFixed(1));
      dot.setAttribute("fill", dotColor);
      dot.setAttribute("opacity", "1");

      const statusTxt =
        d.flag === "ANOMALIA_99"
          ? `<strong style="color:#fca5a5">Anomalía ≥99% (Z = ${d.z})</strong>`
          : d.flag === "ALERTA_95"
            ? `<strong style="color:#fde68a">Alerta 95% (Z = ${d.z})</strong>`
            : `<span style="color:#8dd7c5">Dentro de rango (Z = ${d.z})</span>`;

      tip.innerHTML = `
        <div style="font-weight:800;margin-bottom:2px;">SE ${d.iw} · ${d.iy} (${fmtDateShort(d.w)})${d.lag ? ' <span style="color:#fde68a;font-weight:700;">· provisional</span>' : ""}</div>
        <div style="margin-bottom:4px;">${statusTxt}</div>
        <div>Observado: <strong>${d.obs == null ? "—" : fmtInt(d.obs)}</strong> · Esperado: <strong>${fmtInt(d.exp)}</strong></div>
        ${d.exc != null ? `<div>Exceso semanal: <strong>${fmtSigned(d.exc)}</strong> (${fmtPct(d.ps, 1)})</div>` : ""}
        ${mode === "cum" && d.cum != null ? `<div>Exceso acumulado: <strong>${fmtSigned(d.cum)}</strong></div>` : ""}`;
      tip.classList.remove("hidden");
      const px = (cx / W) * rect.width;
      const tipX = Math.min(Math.max(8, px > rect.width * 0.58 ? px - 245 : px + 14), Math.max(8, rect.width - 240));
      tip.style.left = `${tipX}px`;
      tip.style.top = `10px`;
    });

    hit.addEventListener("mouseleave", () => {
      hl.setAttribute("opacity", "0");
      dot.setAttribute("opacity", "0");
      tip.classList.add("hidden");
    });
  }

  /* ========================================================================= */
  /* LIVE DAILY PULSE CHART (LAST 45 OR 21 DAYS THROUGH MAX_FECHA_RAW)         */
  /* ========================================================================= */
  const DIAS_CORTO = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
  function fmtDayDow(iso) {
    if (!iso || iso.length < 10) return iso || "—";
    const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
    const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
    return `${DIAS_CORTO[dt.getUTCDay()]} ${d} ${MESES_CORTOS[(m || 1) - 1]}`;
  }

  function renderDailyPulseChart(hostEl, dpMeta, entry, opts = {}) {
    if (!dpMeta || !entry || !entry.obs || !entry.obs.length) {
      hostEl.innerHTML = `<div class="loading-box">Sin datos diarios disponibles para esta selección</div>`;
      return;
    }
    const W = opts.width || 780;
    const H = opts.height || 206;
    const pl = 52, pr = 14, pt = 14, pb = 26;
    const cw = W - pl - pr, ch = H - pt - pb;

    const fullDates = dpMeta.dates || [];
    const fullObs = entry.obs || [];
    const nAll = Math.min(fullDates.length, fullObs.length);
    const fullMa7 = new Array(nAll);
    for (let i = 0; i < nAll; i++) {
      const s = Math.max(0, i - 6);
      let sum = 0;
      for (let j = s; j <= i; j++) sum += fullObs[j];
      fullMa7[i] = sum / (i - s + 1);
    }

    const win = opts.days === 21 ? 21 : nAll;
    const startIdx = Math.max(0, nAll - win);
    const lagDays = dpMeta.lag_days || 2;
    const lastSun = dpMeta.last_complete_sunday || "";

    const rows = [];
    for (let i = startIdx; i < nAll; i++) {
      rows.push({
        date: fullDates[i],
        obs: fullObs[i],
        ma7: fullMa7[i],
        isOpenWeek: Boolean(lastSun && fullDates[i] > lastSun),
        isLag: i >= nAll - lagDays,
      });
    }

    const expD = Number(entry.exp_daily || 0);
    const maxV = Math.max(expD * 1.25, ...rows.map((r) => Math.max(r.obs, r.ma7)), 4) * 1.1;
    const minV = 0;
    const n = rows.length;
    const stepX = cw / Math.max(1, n);
    const xCenter = (i) => pl + (i + 0.5) * stepX;
    const yAt = (v) => pt + ch - ((v - minV) / Math.max(1e-6, maxV - minV)) * ch;

    let yGrid = "";
    for (let k = 0; k <= 4; k++) {
      const v = minV + ((maxV - minV) * k) / 4;
      const y = yAt(v);
      yGrid += `<line x1="${pl}" x2="${W - pr}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="#e3e9eb" stroke-width="0.9" />
                <text x="${pl - 7}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" font-size="10.5" fill="#61717a">${fmtInt(v)}</text>`;
    }

    let xTicks = "";
    const tickEvery = n <= 22 ? 3 : 6;
    rows.forEach((r, i) => {
      if (i % tickEvery === 0 || i === n - 1) {
        const [, m, d] = r.date.split("-").map(Number);
        const lbl = `${d} ${MESES_CORTOS[(m || 1) - 1]}`;
        xTicks += `<text x="${xCenter(i).toFixed(1)}" y="${H - 9}" text-anchor="middle" font-size="9.8" font-weight="${i === n - 1 ? "800" : "600"}" fill="${i === n - 1 ? "#901031" : "#61717a"}">${lbl}</text>`;
      }
    });

    // Open week highlight + Lag highlight
    const firstOpenIdx = rows.findIndex((r) => r.isOpenWeek);
    let openBg = "";
    if (firstOpenIdx >= 0) {
      const ox = pl + firstOpenIdx * stepX;
      openBg = `
        <rect x="${ox.toFixed(1)}" y="${pt}" width="${(W - pr - ox).toFixed(1)}" height="${ch}" fill="rgba(144, 16, 49, 0.065)" />
        <line x1="${ox.toFixed(1)}" x2="${ox.toFixed(1)}" y1="${pt}" y2="${pt + ch}" stroke="#901031" stroke-dasharray="3,3" stroke-width="1.2" opacity="0.7" />
        <text x="${Math.min(W - pr - 4, ox + 5).toFixed(1)}" y="${pt + 11}" text-anchor="${W - pr - ox < 75 ? "end" : "start"}" font-size="9.5" font-weight="800" fill="#901031">SE ${dpMeta.open_iso_week} en curso</text>`;
    }

    const firstLagIdx = rows.findIndex((r) => r.isLag);
    const lagBg =
      firstLagIdx >= 0
        ? `<rect x="${(pl + firstLagIdx * stepX).toFixed(1)}" y="${pt}" width="${(W - pr - (pl + firstLagIdx * stepX)).toFixed(1)}" height="${ch}" fill="#d97706" opacity="0.11" />`
        : "";

    const bw = Math.max(3, stepX * 0.68);
    const bars = rows
      .map((r, i) => {
        const yv = yAt(r.obs);
        const h = Math.max(1, pt + ch - yv);
        let fill = r.obs >= expD ? "rgba(185, 28, 28, 0.34)" : "rgba(15, 118, 110, 0.30)";
        if (r.isOpenWeek) fill = r.isLag ? "rgba(180, 83, 9, 0.42)" : "rgba(144, 16, 49, 0.52)";
        return `<rect x="${(xCenter(i) - bw / 2).toFixed(1)}" y="${yv.toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="1.8" fill="${fill}" />`;
      })
      .join("");

    // Expected daily baseline
    const yExp = yAt(expD);
    const expLine = `<line x1="${pl}" x2="${W - pr}" y1="${yExp.toFixed(1)}" y2="${yExp.toFixed(1)}" stroke="#0f766e" stroke-width="1.8" stroke-dasharray="5,3" />`;

    // 7-day moving average line (solid up to n-2, dashed to n-1 where 24h lag applies)
    const maSolidPts = rows.slice(0, Math.max(1, n - 1)).map((r, i) => `${xCenter(i).toFixed(1)},${yAt(r.ma7).toFixed(1)}`);
    const maTail =
      n >= 2
        ? `<line x1="${xCenter(n - 2).toFixed(1)}" y1="${yAt(rows[n - 2].ma7).toFixed(1)}" x2="${xCenter(n - 1).toFixed(1)}" y2="${yAt(rows[n - 1].ma7).toFixed(1)}" stroke="#901031" stroke-width="2.3" stroke-dasharray="3,3" />`
        : "";

    const uid = "dp-" + Math.random().toString(36).slice(2, 8);
    hostEl.innerHTML = `
      <div class="chart-wrap">
        <svg id="${uid}" class="chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Pulso diario de mortalidad SINADEF">
          ${yGrid}
          ${openBg}
          ${lagBg}
          ${xTicks}
          ${bars}
          ${expLine}
          <polyline fill="none" stroke="#901031" stroke-width="2.5" stroke-linejoin="round" points="${maSolidPts.join(" ")}" />
          ${maTail}
          <circle cx="${xCenter(Math.max(0, n - 2)).toFixed(1)}" cy="${yAt(rows[Math.max(0, n - 2)].ma7).toFixed(1)}" r="3.4" fill="#901031" stroke="#fff" stroke-width="1" />
          <line id="${uid}-hl" x1="-10" x2="-10" y1="${pt}" y2="${pt + ch}" stroke="#15313d" stroke-dasharray="3,3" stroke-width="1.1" opacity="0" />
          <circle id="${uid}-dot" cx="-10" cy="-10" r="4.2" fill="#901031" stroke="#fff" stroke-width="1.3" opacity="0" />
          <rect class="hit-area" x="${pl}" y="${pt}" width="${cw}" height="${ch}" fill="transparent" style="cursor:crosshair" />
        </svg>
        <div id="${uid}-tip" class="chart-tip hidden"></div>
      </div>`;

    const svg = document.getElementById(uid);
    const tip = document.getElementById(`${uid}-tip`);
    const hl = document.getElementById(`${uid}-hl`);
    const dot = document.getElementById(`${uid}-dot`);
    const hit = svg.querySelector(".hit-area");

    hit.addEventListener("mousemove", (evt) => {
      const rect = svg.getBoundingClientRect();
      const relX = ((evt.clientX - rect.left) / rect.width) * W;
      const idx = Math.max(0, Math.min(n - 1, Math.floor((relX - pl) / stepX)));
      const r = rows[idx];
      const cx = xCenter(idx);
      const cy = yAt(r.obs);
      hl.setAttribute("x1", cx.toFixed(1));
      hl.setAttribute("x2", cx.toFixed(1));
      hl.setAttribute("opacity", "0.85");
      dot.setAttribute("cx", cx.toFixed(1));
      dot.setAttribute("cy", cy.toFixed(1));
      dot.setAttribute("opacity", "1");

      const pctDay = expD > 0 ? ((r.obs - expD) / expD) * 100 : 0;
      const pctMa7 = expD > 0 ? ((r.ma7 - expD) / expD) * 100 : 0;
      tip.innerHTML = `
        <div style="font-weight:800;margin-bottom:2px;">${fmtDayDow(r.date)} · ${r.date.slice(0, 4)}${r.isOpenWeek ? ` <span style="color:#fca5a5;">· SE ${dpMeta.open_iso_week} en curso</span>` : ""}</div>
        <div>Defunciones del día: <strong>${fmtInt(r.obs)}</strong> (${fmtPct(pctDay, 1)})</div>
        <div>Media móvil 7 días: <strong>${r.ma7.toFixed(1)}/día</strong> (${fmtPct(pctMa7, 1)})</div>
        <div>Esperado diario (base post-DNIe): <strong>${expD.toFixed(1)}/día</strong></div>
        ${r.isLag ? `<div style="color:#fde68a;font-size:11px;margin-top:3px;">⚠ Últimos ${lagDays} días sujetos a rezago de registro (aún subirán).</div>` : ""}`;
      tip.classList.remove("hidden");
      const px = (cx / W) * rect.width;
      const tipX = Math.min(Math.max(8, px > rect.width * 0.58 ? px - 255 : px + 14), Math.max(8, rect.width - 250));
      tip.style.left = `${tipX}px`;
      tip.style.top = `10px`;
    });
    hit.addEventListener("mouseleave", () => {
      hl.setAttribute("opacity", "0");
      dot.setAttribute("opacity", "0");
      tip.classList.add("hidden");
    });
  }

  /* ========================================================================= */
  /* 0. DYNAMIC NATIONAL HERO & HEADER STATUS                                  */
  /* ========================================================================= */
  function renderHeroAndStatus(AUDIT, AN) {
    const ov = AUDIT.overview;
    const nat = AN.national.postcovid_24_25.summary.ALL;
    const lw = nat.last_week;
    const surge = nat.surge_start;
    const r4 = nat.recent_4w;
    const r12 = nat.recent_12w;
    const ytd = nat.ytd_2026;
    const sm = statusMeta(Math.max(lw?.z_window ?? 0, r12.z_window));
    const cutYear = (ov.max_fecha || "2026").slice(0, 4);

    document.getElementById("top-meta").textContent = `REUNIS · ${fmtDateShort(ov.max_fecha)}`;
    document.getElementById("footer-cut").textContent =
      `Monitor de Mortalidad en el Perú · Actualizado al ${fmtDateShort(ov.max_fecha)} · Última semana completa ${fmtDateShort(AN.meta.last_complete_sunday)} (provisional)`;

    const dp = AN.daily_pulse;
    const natDp = dp?.series?.["NAT:ALL"];
    const openPill =
      dp && dp.open_week_days > 0 && natDp
        ? `<button type="button" class="pill is-red" id="btn-open-daily-pill" style="cursor:pointer;" title="Ver pulso diario hasta ${fmtDateShort(dp.max_date)}">SE ${dp.open_iso_week} en curso (${dp.open_week_days}/7 d): ${fmtInt(natDp.open_obs)} def. →</button>`
        : "";

    document.getElementById("heading-status").innerHTML = `
      <span class="pill is-live"><i class="dot"></i> Actualizado: ${fmtDateShort(ov.max_fecha)}</span>
      <span class="pill is-amber">Últ. sem. (${fmtDateShort(AN.meta.last_complete_sunday)}): provisional</span>
      ${openPill}`;

    document.getElementById("btn-open-daily-pill")?.addEventListener("click", () => {
      OBS.openDailyPulse?.();
    });

    const onsetTxt = surge
      ? `desde el ${fmtDateShort(surge.week_start)} (${surge.consecutive_weeks} sem.)`
      : "en el período reciente";
    let signalLbl, headline;
    if (lw && lw.z_window >= 2.58) {
      signalLbl = "Anomalía nacional activa";
      headline = `Exceso significativo ${onsetTxt}`;
    } else if (r12.z_window >= 1.96) {
      signalLbl = "Alerta epidemiológica nacional";
      headline = `Mortalidad por encima de lo esperado`;
    } else {
      signalLbl = "Situación nacional basal";
      headline = `Mortalidad dentro del rango esperado`;
    }

    const hero = document.getElementById("hero-national");
    hero.className = `hero ${sm.state}`;
    hero.innerHTML = `
      <div>
        <div class="signal"><i class="dot"></i> ${signalLbl}</div>
        <h2>${headline}</h2>
        <p class="hero-caveat" title="La detección de una anomalía no implica que se haya establecido su causa.">La detección no implica causa · Acum. ${cutYear}: <strong>${fmtSigned(ytd.excess)}</strong> (${fmtPct(ytd.p_score_pct, 1)})</p>
      </div>
      <div class="hero-kpis">
        <button type="button" class="kpi ${lw && lw.z_window >= 1.96 ? "red" : "teal"}" data-hero-win="1" title="Ver última semana en el Radar epidemiológico">
          <span>Última semana <em class="prov-tag">prov.</em></span>
          <strong>${lw ? fmtSigned(lw.excess) : "—"}</strong>
          <small>${lw ? `<b>${fmtPct(lw.p_score_pct, 1)}</b> · IC ${fmtInt(lw.excess_lo95)}–${fmtInt(lw.excess_hi95)}` : ""}</small>
        </button>
        <button type="button" class="kpi ${r4 && r4.z_window >= 1.96 ? "red" : "teal"}" data-hero-win="4" title="Ver últimas 4 semanas en el Radar epidemiológico">
          <span>Últimas 4 semanas</span>
          <strong>${r4 ? fmtSigned(r4.excess) : "—"}</strong>
          <small>${r4 ? `<b>${fmtPct(r4.p_score_pct, 1)}</b> · IC ${fmtInt(r4.excess_lo95)}–${fmtInt(r4.excess_hi95)}` : ""}</small>
        </button>
        <button type="button" class="kpi ${r12.z_window >= 1.96 ? "red" : "teal"}" data-hero-win="12" title="Ver últimas 12 semanas en el Radar epidemiológico">
          <span>Últimas 12 semanas</span>
          <strong>${fmtSigned(r12.excess)}</strong>
          <small><b>${fmtPct(r12.p_score_pct, 1)}</b> · IC ${fmtInt(r12.excess_lo95)}–${fmtInt(r12.excess_hi95)}</small>
        </button>
      </div>`;

    hero.querySelectorAll("[data-hero-win]").forEach((btn) =>
      btn.addEventListener("click", () => {
        OBS.setRadarWin?.(Number(btn.dataset.heroWin));
      })
    );
  }

  /* ========================================================================= */
  /* 1. DYNAMIC BOTTOM INVESTIGATION BLOCK (ADAPTS BY CASE & TERRITORY)        */
  /* ========================================================================= */
  function mapTerritoryToUcodKey(ctx, UHIST) {
    if (!UHIST || !UHIST.territories) return "NACIONAL";
    if (!ctx || ctx.regionForHandoff === "PERÚ NACIONAL") return "NACIONAL";
    const regKey = `REG:${ctx.regionForHandoff}`;
    if (UHIST.territories[regKey]) return regKey;
    return "NACIONAL";
  }

  function topRisingUcodBuckets(ucodKey, UHIST) {
    if (!UHIST || !UHIST.territories || !UHIST.territories[ucodKey]) return [];
    const terr = UHIST.territories[ucodKey];
    const buckets = (UHIST.buckets || Object.keys(terr.series)).filter((b) => !b.toLowerCase().includes("basura"));
    return buckets
      .map((b) => {
        const arr = terr.series[b] || [];
        if (arr.length < 153) return null;
        const s24 = arr.slice(47, 51).reduce((a, x) => a + x, 0);
        const s25 = arr.slice(98, 102).reduce((a, x) => a + x, 0);
        const v26 = arr.slice(149, 153).reduce((a, x) => a + x, 0);
        const base = 0.5 * (s24 + s25);
        const delta = v26 - base;
        const pct = base > 0 ? (100 * delta) / base : v26 > 0 ? 999 : 0;
        return { bucket: b, short: b.split(" (")[0], v26, base: Math.round(base), delta: Math.round(delta), pct };
      })
      .filter(Boolean)
      .sort((a, b) => b.delta - a.delta);
  }

  function renderDynamicInvestigation() {
    const host = document.getElementById("sec-dynamic-case");
    if (!host || !OBS.DATA) return;
    const { AN, ATTR, UHIST } = OBS.DATA;
    const ctx = OBS.selectedContext;
    const natZ = AN.national.postcovid_24_25.summary.ALL.recent_12w.z_window;
    const isNatAlert = natZ >= 1.96;
    const isSelAlert = ctx.z >= 1.96;

    // Lookup territory attribution record (if regional/national/Lima)
    const regName = ctx.regionForHandoff;
    const attrRow =
      ATTR && regName && regName !== "PERÚ NACIONAL"
        ? (ATTR.regional_dec1_22_matrix || []).find((r) => r.region === regName)
        : null;
    const isCoveredByDecAttribution =
      Boolean(ATTR) &&
      (regName === "PERÚ NACIONAL" ||
        (attrRow && (attrRow.excess_pct >= 18 || attrRow.delta_app_tmax >= 4.0 || attrRow.dengue_sinadef >= 15)));

    const ucodKey = mapTerritoryToUcodKey(ctx, UHIST);
    const risingCauses = topRisingUcodBuckets(ucodKey, UHIST);
    const top3Causes = risingCauses.slice(0, 3);

    // Determine case scenario (1 to 4)
    let scenario, caseBadge, rightHtml;

    if (!isNatAlert) {
      // SCENARIO 4: Routine national surveillance (Verde)
      scenario = 4;
      caseBadge = `<span class="pill is-live">Escenario: Vigilancia de rutina · Rango esperado</span>`;
      const topDist = (AN.top_districts || []).slice(0, 3);
      rightHtml = `
        <div class="case-banner">
          <h4>Mortalidad dentro del rango esperado · Vigilancia rutinaria</h4>
          <p>No se registra un exceso estadístico significativo a nivel nacional (Z = ${natZ}). El monitor continúa revisando desviaciones focalizadas por distrito y la evolución semanal de causas básicas CIE-10.</p>
        </div>
        <div class="hypotheses" style="margin-top:12px;">
          ${top3Causes.map((c) => `
            <div class="hyp">
              <span class="hyp-k">Perfil reciente CIE-10</span>
              <h4>${esc(c.short)}</h4>
              <p><strong>${fmtInt(c.v26)}</strong> defunciones UCOD en las últimas 4 semanas (base: ${fmtInt(c.base)}).</p>
              <button type="button" class="hyp-btn" data-open-ucod="${esc(ucodKey)}">Ver curva CIE-10 →</button>
            </div>`).join("")}
        </div>
        ${topDist.length ? `<p style="font-size:12px;color:var(--muted);margin-top:10px;">Focos distritales en observación: ${topDist.map((d) => `<strong>${esc(titleCaseTerr(d.dist))}</strong> (${fmtPct(d.p_score, 0)})`).join(" · ")}.</p>` : ""}`;
    } else if (!isSelAlert) {
      // SCENARIO 3: Selected territory is normal during an active national alert
      scenario = 3;
      caseBadge = `<span class="pill is-live">${esc(ctx.label)} sin exceso significativo (Z = ${ctx.z})</span>`;
      const topFoci = AN.by_region.slice(0, 3);
      rightHtml = `
        <div class="case-banner">
          <h4>Sin exceso estadístico significativo en ${esc(ctx.label)}</h4>
          <p>En las últimas 12 semanas, <strong>${esc(ctx.label)}</strong> registró ${fmtInt(ctx.obs)} defunciones frente a ${fmtInt(ctx.exp)} esperadas (${fmtPct(ctx.pScore, 1)} · Z = ${ctx.z}). Las anomalías activas del país se concentran en otros territorios.</p>
          <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:10px;">
            <span style="font-size:11.5px;font-weight:700;align-self:center;color:var(--teal-deep);">Ir a focos activos:</span>
            ${topFoci.map((r) => `<button type="button" class="mini-pill is-link" data-switch-reg="${esc(r.region)}">${esc(titleCaseTerr(r.region))} (${fmtPct(r.summary.ALL.recent_12w.p_score_pct, 1)})</button>`).join("")}
          </div>
        </div>
        <div class="hypotheses" style="margin-top:12px;">
          ${top3Causes.map((c) => `
            <div class="hyp">
              <span class="hyp-k">Causa reciente · ${esc(ctx.label)}</span>
              <h4>${esc(c.short)}</h4>
              <p><strong>${fmtInt(c.v26)}</strong> defunciones UCOD (SE 48–51) vs. ${fmtInt(c.base)} en línea base.</p>
              <button type="button" class="hyp-btn" data-open-ucod="${esc(ucodKey)}">Explorar causas CIE-10 →</button>
            </div>`).join("")}
        </div>`;
    } else if (isCoveredByDecAttribution) {
      // SCENARIO 1: Active anomaly + attribution evidence under investigation — dynamically ranked by territory
      scenario = 1;
      caseBadge = `<span class="pill is-amber">${esc(ctx.label)} · Anomalía activa · hipótesis en investigación</span>`;

      const isDengueLead =
        regName === "LAMBAYEQUE" ||
        (attrRow && attrRow.dengue_share_pct >= 18);

      const heatText = attrRow
        ? `Sensación térmica <strong>+${attrRow.delta_app_tmax}°C</strong> y mínimas nocturnas <strong>+${attrRow.delta_tmin}°C</strong> sobre el promedio 2024–25.`
        : `Sensación térmica <strong>+8 a +10.4°C</strong> en la Costa (noches de 24–26°C). Se asocia con <strong>45.8%</strong> del exceso en el modelo ecológico de 26 regiones (pesos aún por confirmar clínicamente).`;

      const dengueText = attrRow
        ? `<strong>${fmtInt(attrRow.dengue_sinadef)}</strong> defunciones con mención de dengue (<strong>${attrRow.dengue_share_pct}%</strong> del exceso regional dic. 1–22).`
        : `Causa #1 en <strong>Lambayeque (27.6% UCOD)</strong> y en 6–20 años Costa Norte (42.3%); bajo en Lima (&lt;2%). 9.6% directo + 26.9% indirecto.`;

      const respText =
        `Positividad oficial INS-CDC (WHO FluNet) saltó a <strong>17.9% en SE 48</strong> (Influenza B + A), coincidiendo con el repunte de neumonías en adultos mayores (13.1% en el modelo ecológico; requiere verificación clínica).`;

      const cards = [
        {
          id: "heat",
          weight: isDengueLead ? 2 : 3,
          kicker: isDengueLead ? "Co-factor clave" : "Señal principal",
          lead: !isDengueLead,
          title: "Temperatura extrema",
          desc: heatText,
          tag: attrRow ? `ΔAppT +${attrRow.delta_app_tmax}°C · El Niño Costero` : "45.8% del exceso · r = +0.808 (p < 10⁻¹⁶)",
          detail: attrRow
            ? `En ${titleCaseTerr(regName)}, el calor extremo (ΔAppT +${attrRow.delta_app_tmax}°C, noches +${attrRow.delta_tmin}°C) coincide día a día con el repunte de muertes naturales en mayores de 60 años (descompensación cardiovascular y respiratoria sin certificación de golpe de calor).`
            : `En la Costa peruana, el calor extremo sobre el percentil 95 nocturno explica 45.8% (+2,152 muertes) en el modelo Quasi-Poisson de 26 regiones, mientras las muertes violentas (control negativo) permanecieron planas (+2.6%).`,
          anchor: "met-diario",
        },
        {
          id: "dengue",
          weight: isDengueLead ? 3 : regName === "LIMA METROPOLITANA" || regName === "CALLAO" ? 1 : 2,
          kicker: isDengueLead ? "Causa #1 certificada" : "Impacto heterogéneo",
          lead: isDengueLead,
          title: "Dengue",
          desc: dengueText,
          tag: attrRow
            ? `${attrRow.dengue_share_pct}% del exceso certificado`
            : "Alto en Costa Norte · <2% en Lima",
          detail: attrRow
            ? `En ${titleCaseTerr(regName)}, SINADEF registra ${fmtInt(attrRow.dengue_sinadef)} fallecidos con mención de dengue (${attrRow.dengue_share_pct}% del exceso dic. 1–22). ${isDengueLead ? "Aquí el dengue sí domina la anomalía, especialmente en menores de 60 años." : "Su peso directo certificado es acotado frente a causas respiratorias y cardiovasculares en mayores de 60 años."}`
            : `El impacto del dengue es profundamente desigual: en Lambayeque representa 27.6% UCOD (40.6% en JLO) y 42.3% en jóvenes de 6–20 años de la Costa Norte, pero apenas 1.9% en Lima Metropolitana y 0.5% en mayores de 80 años.`,
          anchor: "met-dengue-donde",
        },
        {
          id: "resp",
          weight: isDengueLead ? 1 : regName === "LIMA METROPOLITANA" || regName === "CALLAO" ? 2 : 1,
          kicker: "Ola viral verificada",
          lead: false,
          title: "Infecciones respiratorias",
          desc: respText,
          tag: "WHO/OPS FluNet · Influenza B + A",
          detail: `Los reportes centinela del INS-CDC a la OMS/OPS (FluNet) muestran un salto atípico de positividad de Influenza (7.1% → 17.9% en SE 48; 185 Influenza B + 105 Influenza A) mientras el VRS cae a 1.1%, explicando el salto de neumonías en adultos mayores.`,
          anchor: "met-flunet",
        },
      ].sort((a, b) => b.weight - a.weight);

      rightHtml = `
        <h3>¿Qué podría explicar el exceso en ${esc(ctx.label)}?</h3>
        <div class="hypotheses">
          ${cards
            .map(
              (c) => `<div class="hyp ${c.lead ? "is-lead" : ""}" data-hyp-card="${c.id}">
                <span class="hyp-k">${esc(c.kicker)}</span>
                <h4>${esc(c.title)}</h4>
                <p>${c.desc}</p>
                <small>${esc(c.tag)}</small>
                <button type="button" class="hyp-btn" data-hyp="${c.id}">Ver evidencia →</button>
              </div>`
            )
            .join("")}
        </div>
        <div id="hypDetail" class="hyp-detail hidden" aria-live="polite"></div>
        <p style="font-size:11.5px;color:var(--muted);margin-top:10px;">
          Una asociación temporal o territorial no establece causalidad por sí sola. Las hipótesis se contrastan con control negativo (violentas), panel de 26 regiones y Causa Básica CIE-10.
        </p>`;

      // Save card metadata for click handler
      host._cards = cards;
    } else {
      // SCENARIO 2: Active anomaly without a completed attribution study (future-proof for 2027+ or non-coastal regions!)
      scenario = 2;
      caseBadge = `<span class="pill is-amber">${esc(ctx.label)} · Anomalía en investigación (CIE-10 en vivo)</span>`;
      rightHtml = `
        <h3>Anomalía en investigación · Causas CIE-10 con mayor incremento en ${esc(ctx.label)}</h3>
        <p style="font-size:12.5px;color:var(--muted);margin-bottom:10px;">
          Aún no existe un estudio de atribución ambiental/viral cerrado para esta señal. Mientras se investiga, estas son las 3 causas básicas reales (UCOD OMS Vol. 2) con mayor variación reciente:
        </p>
        <div class="hypotheses">
          ${top3Causes
            .map(
              (c, idx) => `<div class="hyp ${idx === 0 ? "is-lead" : ""}">
                <span class="hyp-k">Causa UCOD #${idx + 1}</span>
                <h4>${esc(c.short)}</h4>
                <p><strong>${fmtInt(c.v26)}</strong> defunciones en últimas 4 sem. vs. ${fmtInt(c.base)} en línea base (<strong>${fmtSigned(c.delta)}</strong>).</p>
                <small>${c.pct > 500 ? `${fmtInt(c.base)}→${fmtInt(c.v26)} def.` : fmtPct(c.pct, 1)} vs. 2024–2025</small>
                <button type="button" class="hyp-btn" data-open-ucod="${esc(ucodKey)}">Explorar curva CIE-10 →</button>
              </div>`
            )
            .join("")}
        </div>`;
    }

    host.innerHTML = `
      <div class="section-title">
        <div>
          <h2>Investigar la anomalía</h2>
          <p>Bloque dinámico: se adapta automáticamente al estado estadístico y al territorio seleccionado.</p>
        </div>
        ${caseBadge}
      </div>
      <div class="invest-grid">
        <article class="panel labeled">
          <h3>Ficha de investigación · ${esc(ctx.label)}</h3>
          <ul class="path">
            <li><button type="button" class="path-btn" data-step-act="window12"><span class="step">1</span><span>Precisar inicio y persistencia (ventana 12 sem. y exceso semanal)</span></button></li>
            <li><button type="button" class="path-btn" data-step-act="explorar-dist"><span class="step">2</span><span>Localizar distritos y tipologías urbano-rurales PCM afectados</span></button></li>
            <li><button type="button" class="path-btn" data-step-act="explorar-mat"><span class="step">3</span><span>Desagregar por grupo de edad, sexo y lugar de muerte</span></button></li>
            <li><button type="button" class="path-btn" data-step-act="ucod"><span class="step">4</span><span>Examinar causas básicas reales (CIE-10 OMS Vol. 2 · UCOD)</span></button></li>
            <li><button type="button" class="path-btn" data-step-act="explicar"><span class="step">5</span><span>Contrastar clima, dengue y vigilancia viral (WHO FluNet)</span></button></li>
          </ul>
        </article>
        <article class="panel labeled" id="dyn-hyp-card">
          ${rightHtml}
        </article>
      </div>`;

    // Wire interactive steps
    host.querySelectorAll("[data-step-act]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const act = btn.dataset.stepAct;
        if (act === "window12") {
          document.querySelector('[data-mode="weekly"]')?.click();
          document.querySelector('[data-period="12"]')?.click();
          document.getElementById("sec-anomalias-body")?.scrollIntoView({ behavior: "smooth", block: "start" });
        } else if (act === "explorar-dist") {
          OBS.activateTab?.("explorar", "distritos");
        } else if (act === "explorar-mat") {
          OBS.activateTab?.("explorar", "matriz");
        } else if (act === "ucod") {
          OBS.syncUcodTerritory?.(ucodKey);
          OBS.activateTab?.("explicar", "bloque-causas");
        } else if (act === "explicar") {
          OBS.syncUcodTerritory?.(ucodKey);
          OBS.activateTab?.("explicar", "bloque-atribucion");
        }
      })
    );

    // Wire hypothesis cards (Scenario 1)
    if (scenario === 1 && host._cards) {
      host.querySelectorAll("[data-hyp]").forEach((btn) =>
        btn.addEventListener("click", () => {
          const card = host._cards.find((c) => c.id === btn.dataset.hyp);
          if (!card) return;
          host.querySelectorAll("[data-hyp-card]").forEach((el) => el.classList.toggle("active", el.dataset.hypCard === card.id));
          const detail = document.getElementById("hypDetail");
          detail.innerHTML = `
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;">
              <div style="flex:1;min-width:240px;">
                <strong>${esc(ctx.label)} · ${esc(card.title)}:</strong> ${card.detail}
              </div>
              <button type="button" class="btn primary" id="btn-go-hyp-full">Abrir evidencia completa →</button>
            </div>`;
          detail.classList.remove("hidden");
          document.getElementById("btn-go-hyp-full")?.addEventListener("click", () => {
            OBS.syncUcodTerritory?.(ucodKey);
            OBS.activateTab?.("explicar", card.anchor);
          });
        })
      );
    }

    // Wire open-ucod & switch-reg buttons
    host.querySelectorAll("[data-open-ucod]").forEach((btn) =>
      btn.addEventListener("click", () => {
        OBS.syncUcodTerritory?.(btn.dataset.openUcod);
        OBS.activateTab?.("explicar", "bloque-causas");
      })
    );
    host.querySelectorAll("[data-switch-reg]").forEach((btn) =>
      btn.addEventListener("click", () => {
        OBS.jumpToDetectRegion?.(btn.dataset.switchReg);
      })
    );

    // Refresh handoff bars in Explorar & Explicar
    renderHandoffBars();
  }

  function renderHandoffBars() {
    const ctx = OBS.selectedContext;
    const isSpecific = ctx && ctx.regionForHandoff && ctx.regionForHandoff !== "PERÚ NACIONAL";
    const expEl = document.getElementById("explorar-handoff");
    const exEl = document.getElementById("explicar-handoff");
    const html = isSpecific
      ? `<div class="handoff-bar">
          <div><strong>Territorio heredado desde Detectar:</strong> ${esc(ctx.label)} (${fmtSigned(ctx.excess)} defunciones · ${fmtPct(ctx.pScore, 1)} · Z = ${ctx.z})</div>
          <div style="display:flex;gap:6px;">
            <button type="button" class="mini-pill" data-reset-nat>Ver Perú nacional</button>
            <button type="button" class="mini-pill is-link" data-tab-jump="detectar">Volver a su curva</button>
          </div>
        </div>`
      : "";
    if (expEl) expEl.innerHTML = html;
    if (exEl) exEl.innerHTML = html;
    document.querySelectorAll("[data-reset-nat]").forEach((b) =>
      b.addEventListener("click", () => {
        OBS.jumpToDetectRegion?.("PERÚ NACIONAL", false);
        OBS.syncUcodTerritory?.("NACIONAL");
      })
    );
  }

  /* ========================================================================= */
  /* 2. COMPACT DATA QUALITY STRIP (BOTTOM OF DETECTAR)                        */
  /* ========================================================================= */
  function renderQualityStrip(AUDIT, UCOD) {
    const host = document.getElementById("sec-quality-strip");
    if (!host || !AUDIT) return;
    const ov = AUDIT.overview;
    const log = AUDIT.daily_log[0] || {};
    const recPct = UCOD?.dec2026_coding_recovery?.resolved_pct ?? 85.2;

    host.innerHTML = `
      <div class="section-title">
        <div>
          <h2>Calidad y oportunidad de los datos</h2>
          <p>La confianza en la señal empieza por la transparencia del registro administrativo.</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn" id="btn-export-csv-home">Exportar CSV</button>
          <button type="button" class="btn" data-tab-jump="metodologia">Ver auditoría forense →</button>
        </div>
      </div>
      <div class="quality">
        <div>
          <span>Actualización del archivo REUNIS</span>
          <b>${fmtDateShort(ov.max_fecha)}</b>
          <small>Publicado ${ov.publication_lag_days} día tras la última fecha</small>
        </div>
        <div>
          <span>Rezago real de registro</span>
          <b>Mediana 2.0 días</b>
          <small>Última semana provisional · mayor en rural B3</small>
        </div>
        <div>
          <span>Emparejamiento territorial PCM</span>
          <b>${log.pct_ubigeo_matched_peru || 99.34}%</b>
          <small>Puente RENIEC → INEI (1,891 dist.)</small>
        </div>
        <div>
          <span>Recuperación CIE-10 (UCOD)</span>
          <b>${recPct}%</b>
          <small>Textos sin código resueltos · Vol. 2</small>
        </div>
      </div>`;

    document.getElementById("btn-export-csv-home")?.addEventListener("click", exportAggregatesCsv);
  }

  /* ========================================================================= */
  /* 3. MAIN OBSERVATORY CANVAS (RADAR + 5-MODE LIVE CHART)                    */
  /* ========================================================================= */
  function renderAnomalias(AN) {
    const host = document.getElementById("sec-anomalias-body");
    const matHost = document.getElementById("sec-matriz-body");
    const ax19 = AN.axes.from_2019;
    const ax24 = AN.axes.from_2024;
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

    let tab = "reg"; // reg | pcm | diris | lima43 (Edad & Sexo live exclusively under chart!)
    let selKey = "PERÚ NACIONAL";
    let radarWin = 1; // 1 (Últ. sem., default!) | 4 | 12
    let sortBy = "pct"; // pct (default matches bars!) | excess | z | name
    let chartMode = "curve"; // curve | weekly | daily
    let dailyDays = 45; // 45 | 21
    let explorarView = "covid"; // covid | contrib | heat | cum
    let period = 156; // 156 | 52 | 12 | 2019
    let lugar = "ALL"; // ALL | EESS | DOM
    let crossAge = "ALL"; // ALL | 0-5 .. 80+
    let crossSex = "ALL"; // ALL | MASCULINO | FEMENINO
    let crossSeguro = "ALL"; // ALL | SIS | ESSALUD | PRIVADOS | SANIDADES
    const SEG_LIST = [
      { key: "SIS", label: "SIS" },
      { key: "ESSALUD", label: "EsSalud" },
      { key: "PRIVADOS", label: "Privados" },
      { key: "SANIDADES", label: "Sanidades" },
    ];
    const SEG_LABELS = { SIS: "SIS", ESSALUD: "EsSalud", PRIVADOS: "Seguros Privados", SANIDADES: "Sanidades (FF.AA./PNP)" };
    let filterQuery = "";
    let dirisSubFilter = "ALL";
    let hmMetric = "ps";
    let hmScope = "regiones"; // regiones | urbanidad | lima_dist | diris | lima_metro | lima_callao | ciudades | seguro
    let hmSegArea = "peru";   // peru | costa | lima
    let hmWin = "4w";         // 12w | 8w | 4w | 1w
    let hmSort = "pct";       // pct | exc | z | age80 | eess | dom
    let hmSearch = "";

    const obsCount24 = ax24.filter((a) => !a[3]).length;
    function getWindowStats(itemObj, lk, win) {
      if (win === 12) return itemObj.summary[lk].recent_12w;
      if (win === 4 && itemObj.summary[lk].recent_4w) return itemObj.summary[lk].recent_4w;
      if (win === 1 && itemObj.summary[lk].last_week) return itemObj.summary[lk].last_week;
      const ser = itemObj.series[lk] || [];
      const slice = ser.slice(Math.max(0, obsCount24 - win), obsCount24);
      let o = 0, e = 0, varSum = 0;
      for (let i = 0; i < slice.length; i++) {
        const pt = slice[i];
        if (pt[0] != null) {
          o += pt[0];
          e += pt[1];
          const sd = Math.max(1, (pt[3] - pt[1]) / 1.96);
          varSum += sd * sd;
        }
      }
      const exc = o - e;
      const ps = e > 0 ? (100 * exc) / e : 0;
      const zw = exc / Math.max(1, Math.sqrt(varSum));
      return {
        weeks: slice.length,
        observed: Math.round(o),
        expected: Math.round(e),
        excess: Math.round(exc),
        p_score_pct: Number(ps.toFixed(1)),
        z_window: Number(zw.toFixed(2)),
      };
    }

    const normTxt = (s) =>
      String(s || "")
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "");

    function getActiveList() {
      const q = normTxt(filterQuery);
      let items = [];
      if (tab === "reg") {
        items = regionsWithNat.map((x) => ({
          key: x.region,
          title: titleCaseTerr(x.region),
          rawRegion: x.region,
          pinned: Boolean(x.isNational),
          obj: x,
        }));
      } else if (tab === "pcm") {
        items = AN.by_pcm.map((x) => ({
          key: x.tipologia,
          title: `${x.tipologia} · ${x.desc}`,
          rawRegion: x.tipologia === "A0" ? "LIMA METROPOLITANA" : "PERÚ NACIONAL",
          pinned: false,
          obj: x,
        }));
      } else if (tab === "diris") {
        items = AN.by_diris.map((x) => ({
          key: x.diris,
          title: x.diris,
          rawRegion: "LIMA METROPOLITANA",
          pinned: false,
          obj: x,
        }));
      } else if (tab === "lima43") {
        items = AN.by_lima_district
          .filter((x) => dirisSubFilter === "ALL" || x.diris === dirisSubFilter)
          .map((x) => ({
            key: x.ubigeo,
            title: titleCaseTerr(x.distrito),
            subTag: x.diris.replace("DIRIS ", ""),
            rawRegion: "LIMA METROPOLITANA",
            pinned: false,
            obj: x,
          }));
      } else if (tab === "age") {
        items = AN.by_age.map((x) => ({
          key: x.grupo_edad,
          title: `Edad ${x.grupo_edad} años`,
          rawRegion: "PERÚ NACIONAL",
          pinned: false,
          obj: x,
        }));
      } else {
        items = (AN.by_sex || []).map((x) => ({
          key: x.sexo,
          title: x.sexo === "MASCULINO" ? "Hombres (Masculino)" : "Mujeres (Femenino)",
          rawRegion: "PERÚ NACIONAL",
          pinned: false,
          obj: x,
        }));
      }

      if (q) {
        items = items.filter((it) => normTxt(`${it.title} ${it.subTag || ""}`).includes(q));
      }

      const activeL = crossAge === "ALL" && crossSex === "ALL" ? lugar : "ALL";
      const metric = (it) => getWindowStats(it.obj, activeL, radarWin);
      const pinned = items.filter((it) => it.pinned);
      const rest = items.filter((it) => !it.pinned);
      rest.sort((a, b) => {
        if (sortBy === "name") return a.title.localeCompare(b.title, "es");
        const ma = metric(a), mb = metric(b);
        if (sortBy === "excess") return mb.excess - ma.excess;
        if (sortBy === "pct") {
          const lowA = ma.expected < 10 ? 1 : 0;
          const lowB = mb.expected < 10 ? 1 : 0;
          if (lowA !== lowB) return lowA - lowB;
          return mb.p_score_pct - ma.p_score_pct;
        }
        return mb.z_window - ma.z_window;
      });
      return [...pinned, ...rest];
    }

    function cellStyle(pScore, z) {
      if (z >= 2.58) return "background:#fee2e2;color:#991b1b;";
      if (z >= 1.96) return "background:#fef3c7;color:#92400e;";
      if (pScore > 5) return "background:#fff7ed;color:#9a3412;";
      if (z <= -1.96) return "background:#dbeafe;color:#1e40af;";
      return "background:#e9f5f2;color:#105a55;";
    }

    function renderContribMode(targetEl, legendEl) {
      const natExc = Math.max(1, AN.national.postcovid_24_25.summary.ALL.recent_12w.excess);
      const sorted = [...AN.by_region]
        .map((r) => ({ region: r.region, name: titleCaseTerr(r.region), val: r.summary.ALL.recent_12w.excess }))
        .filter((r) => r.val > 0)
        .sort((a, b) => b.val - a.val);
      const top = sorted.slice(0, 8);
      const topSum = top.reduce((a, b) => a + b.val, 0);
      const otherVal = Math.max(0, natExc - topSum);
      const rows = [...top, { region: null, name: "Resto del país (18 reg.)", val: otherVal }];

      targetEl.innerHTML = `<div class="contrib">
        ${rows
          .map((d) => {
            const share = (100 * d.val) / natExc;
            return `<div class="contrib-row ${d.region ? "" : "is-other"}" ${d.region ? `data-pick-reg="${esc(d.region)}"` : ""}>
              <span><strong>${esc(d.name)}</strong></span>
              <span class="contrib-bar"><i style="width:${Math.min(100, share * 2.4).toFixed(1)}%"></i></span>
              <b style="text-align:right;font-variant-numeric:tabular-nums;">${fmtSigned(d.val)} · ${share.toFixed(1)}%</b>
            </div>`;
          })
          .join("")}
      </div>`;
      legendEl.innerHTML = `<span>Participación en el exceso nacional de <strong>${fmtSigned(natExc)}</strong> defunciones (últimas 12 semanas). Haz clic en una región para ver su curva.</span>`;
      targetEl.querySelectorAll("[data-pick-reg]").forEach((row) =>
        row.addEventListener("click", () => {
          tab = "reg";
          selKey = row.dataset.pickReg;
          chartMode = "curve";
          draw();
          OBS.activateTab?.("detectar");
        })
      );
    }

    function renderHeatMode(targetEl, legendEl) {
      const obsIdx = ax24.findIndex((a) => a[3]);
      const endIdx = obsIdx >= 0 ? obsIdx : ax24.length;
      const startIdx = Math.max(0, endIdx - 12);
      const wkLabels = ax24.slice(startIdx, endIdx).map((a) => `S${a[2]}`);

      const rows = [
        natObj,
        ...[...AN.by_region].sort((a, b) => b.summary.ALL.recent_12w.p_score_pct - a.summary.ALL.recent_12w.p_score_pct).slice(0, 10),
      ];
      const html = `
        <div class="heat-note">Exceso relativo semanal real (P-score %) en las últimas 12 semanas completas (las últimas 2 semanas son provisionales). Haz clic en cualquier fila para abrir su curva en Detectar.</div>
        <div class="heat-wrap"><div class="heat">
          <div class="heat-row">
            <span style="font-weight:700;color:var(--muted);">Territorio</span>
            ${wkLabels.map((w) => `<span style="text-align:center;font-weight:700;color:var(--muted);">${w}</span>`).join("")}
          </div>
          ${rows
            .map((r) => {
              const ser = r.series.ALL.slice(startIdx, endIdx);
              return `<div class="heat-row is-click" data-pick-reg="${esc(r.region)}">
                <span class="heat-label">${esc(titleCaseTerr(r.region))}</span>
                ${ser
                  .map((pt, j) => {
                    const obs = pt[0], exp = pt[1];
                    const p = obs != null && exp > 0 ? (100 * (obs - exp)) / exp : 0;
                    let bg, fg;
                    if (p >= 5) {
                      const t = Math.min(1, p / 110);
                      bg = `rgba(185, 28, 28, ${(0.14 + 0.78 * t).toFixed(2)})`;
                      fg = t > 0.55 ? "#ffffff" : "#5e2122";
                    } else if (p <= -5) {
                      bg = "#dff2ee";
                      fg = "#105a55";
                    } else {
                      bg = "#f5eff0";
                      fg = "#78716c";
                    }
                    return `<span class="heat-cell" title="${esc(titleCaseTerr(r.region))} · ${wkLabels[j]}: ${fmtInt(obs)} obs vs ${fmtInt(exp)} esp (${fmtPct(p, 1)})" style="background:${bg};color:${fg};">${p >= 0 ? "+" : ""}${Math.round(p)}%</span>`;
                  })
                  .join("")}
              </div>`;
            })
            .join("")}
        </div></div>`;
      targetEl.innerHTML = html;
      legendEl.innerHTML = `<span>Intensidad proporcional al exceso porcentual semanal sobre la línea base armónica (post-DNIe: SE 18-2024 a SE 52-2025).</span>`;
      targetEl.querySelectorAll("[data-pick-reg]").forEach((row) =>
        row.addEventListener("click", () => {
          tab = "reg";
          selKey = row.dataset.pickReg;
          chartMode = "curve";
          draw();
          OBS.activateTab?.("detectar");
        })
      );
    }

    function draw() {
      const list = getActiveList();
      let activeItem = list.find((x) => x.key === selKey) || list[0];
      if (!activeItem) {
        activeItem = { key: natObj.region, title: "Perú nacional", rawRegion: "PERÚ NACIONAL", obj: natObj };
      }
      const baseObj = activeItem.obj;
      const isNat = Boolean(baseObj.isNational);
      const supportsCrossAge = tab === "reg" || tab === "diris";
      const supportsCrossSex = tab === "reg" && Boolean(AN.by_sex && AN.by_sex.length);
      const supportsCrossSeguro = (tab === "reg" || tab === "diris") && Boolean(AN.by_seguro && AN.by_seguro.length);
      const activeAge = supportsCrossAge ? crossAge : "ALL";
      const activeSex = supportsCrossSex && activeAge === "ALL" ? crossSex : "ALL";
      const activeSeguro = supportsCrossSeguro && activeAge === "ALL" && activeSex === "ALL" ? crossSeguro : "ALL";
      const activeLugar = activeAge === "ALL" && activeSex === "ALL" && (activeSeguro === "ALL" || isNat) ? lugar : "ALL";

      let summ, hydratedSeries, displayTitle;
      if (isNat && activeAge !== "ALL") {
        const ageObj = AN.by_age.find((a) => a.grupo_edad === activeAge);
        summ = ageObj.summary.ALL;
        hydratedSeries = hydrateSeries(ageObj.series.ALL, ax24);
        displayTitle = `Perú nacional · Edad ${activeAge} años`;
      } else if (isNat && activeSex !== "ALL") {
        const sexObj = (AN.by_sex || []).find((s) => s.sexo === activeSex);
        summ = sexObj.summary.ALL;
        hydratedSeries = hydrateSeries(sexObj.series.ALL, ax24);
        displayTitle = `Perú nacional · ${activeSex === "MASCULINO" ? "Masculino" : "Femenino"}`;
      } else if (isNat && activeSeguro !== "ALL") {
        const segObj = (AN.by_seguro || []).find((s) => s.seguro === activeSeguro);
        summ = segObj.summary[activeLugar] || segObj.summary.ALL;
        hydratedSeries = hydrateSeries(segObj.series[activeLugar] || segObj.series.ALL, ax24);
        displayTitle = `Perú nacional · ${SEG_LABELS[activeSeguro] || activeSeguro}${activeLugar !== "ALL" ? ` (${LUGAR_LABELS[activeLugar]})` : ""}`;
      } else if (isNat) {
        summ = AN.national.postcovid_24_25.summary[activeLugar];
        hydratedSeries =
          period === 2019
            ? hydrateSeries(AN.national.postcovid_24_25.series[activeLugar], ax19)
            : hydrateSeries(baseObj.series[activeLugar], ax24);
        displayTitle = activeLugar === "ALL" ? "Perú nacional" : `Perú nacional · ${LUGAR_LABELS[activeLugar]}`;
      } else if (activeAge !== "ALL" && tab === "reg" && AN.region_age_series[`${activeItem.key}||${activeAge}`]) {
        const ca = AN.region_age_series[`${activeItem.key}||${activeAge}`];
        summ = ca.summary;
        hydratedSeries = hydrateSeries(ca.series, ax24);
        displayTitle = `${activeItem.title} · Edad ${activeAge} años`;
      } else if (activeSex !== "ALL" && tab === "reg" && AN.region_sex_series?.[`${activeItem.key}||${activeSex}`]) {
        const cs = AN.region_sex_series[`${activeItem.key}||${activeSex}`];
        summ = cs.summary;
        hydratedSeries = hydrateSeries(cs.series, ax24);
        displayTitle = `${activeItem.title} · ${activeSex === "MASCULINO" ? "Masculino" : "Femenino"}`;
      } else if (activeSeguro !== "ALL" && tab === "reg" && AN.region_seguro_series?.[`${activeItem.key}||${activeSeguro}`]) {
        const csg = AN.region_seguro_series[`${activeItem.key}||${activeSeguro}`];
        summ = csg.summary;
        hydratedSeries = hydrateSeries(csg.series, ax24);
        displayTitle = `${activeItem.title} · ${SEG_LABELS[activeSeguro] || activeSeguro}`;
      } else if (activeAge !== "ALL" && tab === "diris" && AN.diris_age_series[`${activeItem.key}||${activeAge}`]) {
        const ca = AN.diris_age_series[`${activeItem.key}||${activeAge}`];
        summ = ca.summary;
        hydratedSeries = hydrateSeries(ca.series, ax24);
        displayTitle = `${activeItem.title} · Edad ${activeAge} años`;
      } else if (activeSeguro !== "ALL" && tab === "diris" && AN.diris_seguro_series?.[`${activeItem.key}||${activeSeguro}`]) {
        const csg = AN.diris_seguro_series[`${activeItem.key}||${activeSeguro}`];
        summ = csg.summary;
        hydratedSeries = hydrateSeries(csg.series, ax24);
        displayTitle = `${activeItem.title} · ${SEG_LABELS[activeSeguro] || activeSeguro}`;
      } else {
        summ = baseObj.summary[activeLugar];
        hydratedSeries = hydrateSeries(baseObj.series[activeLugar], ax24);
        displayTitle = activeLugar === "ALL" ? activeItem.title : `${activeItem.title} · ${LUGAR_LABELS[activeLugar]}`;
      }

      const r12 = summ.recent_12w;
      const lw = summ.last_week;
      const sEess = baseObj.summary.EESS.recent_12w;
      const sDom = baseObj.summary.DOM.recent_12w;
      const sm = statusMeta(Math.max(lw?.z_window ?? 0, r12.z_window));
      const isPlainNational = isNat && activeAge === "ALL" && activeSex === "ALL" && activeSeguro === "ALL" && activeLugar === "ALL";

      // Update shared observatory context so bottom dynamic block + other tabs stay in sync!
      OBS.selectedContext = {
        dim: tab,
        key: activeItem.key,
        label: activeItem.title,
        regionForHandoff: activeItem.rawRegion || "PERÚ NACIONAL",
        z: r12.z_window,
        pScore: r12.p_score_pct,
        excess: r12.excess,
        obs: r12.observed,
        exp: r12.expected,
      };

      const barPool = list
        .map((x) => getWindowStats(x.obj, activeLugar, radarWin))
        .filter((sc) => sc.expected >= 10)
        .map((sc) => Math.max(0, sc.p_score_pct));
      const maxPctBar = Math.max(40, ...barPool);
      const winSubtitle =
        radarWin === 1
          ? `SE ${AN.national.postcovid_24_25.summary.ALL.last_week?.iso_week ?? 51} (al ${fmtDateShort(AN.meta.last_complete_sunday)}) · provisional`
          : radarWin === 4
            ? `Últimas 4 semanas completas (al ${fmtDateShort(AN.meta.last_complete_sunday)})`
            : `Últimas 12 semanas completas (al ${fmtDateShort(AN.meta.last_complete_sunday)})`;

      const dp = AN.daily_pulse;
      function resolveDailyEntry() {
        if (!dp || !dp.series) return { entry: null, note: "" };
        if (isNat) {
          if (activeAge !== "ALL" && dp.series[`NAT_AGE:${activeAge}`]) return { entry: dp.series[`NAT_AGE:${activeAge}`], note: "" };
          if (activeSex !== "ALL" && dp.series[`NAT_SEX:${activeSex}`]) return { entry: dp.series[`NAT_SEX:${activeSex}`], note: "" };
          return { entry: dp.series[`NAT:${activeLugar}`] || dp.series["NAT:ALL"], note: "" };
        }
        const subNote = activeAge !== "ALL" || activeSex !== "ALL" || activeLugar !== "ALL" ? " · total territorial" : "";
        if (tab === "reg" && dp.series[`REG:${activeItem.key}`]) return { entry: dp.series[`REG:${activeItem.key}`], note: subNote };
        if (tab === "pcm" && dp.series[`PCM:${activeItem.key}`]) return { entry: dp.series[`PCM:${activeItem.key}`], note: subNote };
        if (tab === "diris" && dp.series[`DIRIS:${activeItem.key}`]) return { entry: dp.series[`DIRIS:${activeItem.key}`], note: subNote };
        if (tab === "lima43" && dp.series[`DIST:${activeItem.key}`]) return { entry: dp.series[`DIST:${activeItem.key}`], note: subNote };
        return { entry: dp.series["NAT:ALL"], note: " · Perú nacional" };
      }
      const dailyResolved = resolveDailyEntry();
      const dEntry = dailyResolved.entry;
      const summaryLine =
        chartMode === "daily" && dp && dEntry
          ? `Pulso diario al <strong>${fmtDateShort(dp.max_date)}</strong>${dailyResolved.note} · ${dp.open_week_days > 0 ? `SE ${dp.open_iso_week} en curso (${dp.open_week_days}/7 d): <strong>${fmtInt(dEntry.open_obs)}</strong> vs. ${fmtInt(dEntry.open_exp7)} esperadas (7d) · ` : ""}Media móvil 7d: <strong>${dEntry.ma7}/día</strong> (${fmtPct(dEntry.ma7_pct, 1)})`
          : lw
            ? `Última semana (SE ${lw.iso_week}, <em>provisional</em>): <strong>${fmtInt(lw.observed)}</strong> observadas vs. ${fmtInt(lw.expected)} esperadas (${fmtPct(lw.p_score_pct, 1)})`
            : `${fmtInt(r12.observed)} observadas vs. ${fmtInt(r12.expected)} esperadas (12 sem.)`;

      host.innerHTML = `
        <div class="dashboard">
          <!-- IZQUIERDA: RADAR EPIDEMIOLÓGICO (VENTANA 1s · 4s · 12s) -->
          <aside class="panel radar">
            <div class="panel-head">
              <div class="radar-head-row">
                <h2>Radar epidemiológico</h2>
                <div class="win-links" role="group" aria-label="Ventana del radar">
                  <button type="button" class="win-link is-latest ${radarWin === 1 ? "active" : ""}" data-rwin="1">Últ. sem.</button>
                  <span class="win-sep">·</span>
                  <button type="button" class="win-link ${radarWin === 4 ? "active" : ""}" data-rwin="4">4 sem.</button>
                  <span class="win-sep">·</span>
                  <button type="button" class="win-link ${radarWin === 12 ? "active" : ""}" data-rwin="12">12 sem.</button>
                </div>
              </div>
              <p class="sub">${winSubtitle}</p>
            </div>
            <div class="dim-tabs" role="tablist">
              <button type="button" class="${tab === "reg" ? "active" : ""}" data-tab="reg">Regiones</button>
              <button type="button" class="${tab === "pcm" ? "active" : ""}" data-tab="pcm">Urbanidad</button>
              <button type="button" class="${tab === "diris" ? "active" : ""}" data-tab="diris">DIRIS</button>
              <button type="button" class="${tab === "lima43" ? "active" : ""}" data-tab="lima43">Lima 43</button>
            </div>

            <div class="radar-controls-row" style="${tab === "reg" || tab === "lima43" ? "" : "grid-template-columns:1fr;"}">
              ${tab === "reg" || tab === "lima43" ? `
              <label class="search">
                <span aria-hidden="true" style="color:var(--muted);">⌕</span>
                <input type="search" id="anom-search" placeholder="${tab === "lima43" ? "Distrito…" : "Buscar región…"}" value="${esc(filterQuery)}" />
              </label>` : ""}
              <label class="sort">
                <select id="anom-sort" aria-label="Criterio de ordenamiento">
                  <option value="pct" ${sortBy === "pct" ? "selected" : ""}>Orden: % exceso</option>
                  <option value="excess" ${sortBy === "excess" ? "selected" : ""}>Orden: +defunciones</option>
                  <option value="z" ${sortBy === "z" ? "selected" : ""}>Orden: Z-score</option>
                  <option value="name" ${sortBy === "name" ? "selected" : ""}>Orden: A–Z</option>
                </select>
              </label>
            </div>

            ${tab === "lima43" ? `
            <div class="sort" style="padding:0 12px 7px;">
              <select id="anom-diris-sel" aria-label="Filtrar por DIRIS">
                <option value="ALL" ${dirisSubFilter === "ALL" ? "selected" : ""}>Todas las DIRIS (43 dist.)</option>
                ${AN.by_diris.map((d) => `<option value="${esc(d.diris)}" ${dirisSubFilter === d.diris ? "selected" : ""}>${esc(d.diris)}</option>`).join("")}
              </select>
            </div>` : ""}

            <div class="radar-list">
              ${list
                .map((x) => {
                  const sc = getWindowStats(x.obj, activeLugar, radarWin);
                  const x12 = x.obj.summary[activeLugar].recent_12w;
                  const xLw = x.obj.summary[activeLugar].last_week;
                  const isLowN = sc.expected < 10;
                  const isAct = x.key === activeItem.key;
                  const barCls = sc.z_window >= 2.58 ? "" : sc.z_window >= 1.96 ? "is-amber" : "is-teal";
                  const pctColor = sc.z_window >= 2.58 ? "var(--red)" : sc.z_window >= 1.96 ? "var(--amber)" : "var(--teal)";
                  const barW = Math.max(4, Math.min(100, (Math.max(0, sc.p_score_pct) / maxPctBar) * 100));
                  const winLbl = radarWin === 1 ? "en 1 sem." : `en ${radarWin} sem.`;
                  const refRight =
                    radarWin === 1
                      ? `12 sem.: ${fmtPct(x12.p_score_pct, 0)}`
                      : xLw
                        ? `Últ. sem.: ${fmtPct(xLw.p_score_pct, 0)}`
                        : "";
                  return `<button type="button" class="region ${isAct ? "selected" : ""}" data-rk="${esc(x.key)}" aria-pressed="${isAct}">
                    <span class="r-top">
                      <strong>${esc(x.title)}</strong>
                      <span class="r-pct" style="color:${pctColor};">${fmtPct(sc.p_score_pct, 1)}</span>
                    </span>
                    <span class="r-bottom">
                      <span>${fmtSigned(sc.excess)} ${winLbl}${x.subTag ? ` · ${esc(x.subTag)}` : ""}${isLowN ? `<em class="low-n-tag" title="Menos de 10 defunciones esperadas en esta ventana">n bajo</em>` : ""}</span>
                      <span>${refRight}</span>
                    </span>
                    <span class="r-bar ${barCls}"><span style="width:${barW.toFixed(1)}%"></span></span>
                  </button>`;
                })
                .join("")}
            </div>
            <div class="radar-note">En orden por %, territorios con &lt;10 esperadas se muestran al final (<code>n bajo</code>). Haz clic para explorar.</div>
          </aside>

          <!-- DERECHA: EVOLUCIÓN DE LA MORTALIDAD (2 VISTAS LIMPIAS) -->
          <section class="panel chart-panel">
            <div class="panel-head">
              <div>
                <div class="chart-title-row">
                  <h2>${esc(displayTitle)}</h2>
                  <span class="alert-label ${sm.cls}">${sm.label}</span>
                </div>
                <div class="chart-summary">
                  ${summaryLine}
                </div>
              </div>
              ${!isPlainNational ? `
              <div class="chart-kpis">
                <div><strong style="color:${r12.z_window >= 1.96 ? "var(--red)" : "var(--teal)"};">${fmtSigned(r12.excess)}</strong>Exceso · 12 sem.</div>
                <div><strong style="color:${r12.z_window >= 1.96 ? "var(--red)" : "var(--teal)"};">${fmtPct(r12.p_score_pct, 1)}</strong>Sobre esperado</div>
              </div>` : ""}
            </div>

            <div class="chart-toolbar" style="padding-top:2px;border-bottom:1px solid var(--line);margin:0 18px 10px;padding-left:0;padding-right:0;">
              <div class="mode-tabs" style="margin:0;border:0;padding:0;" role="group" aria-label="Tipo de visualización">
                <button type="button" class="${chartMode === "curve" ? "active" : ""}" data-mode="curve">Observado / esperado</button>
                <button type="button" class="${chartMode === "weekly" ? "active" : ""}" data-mode="weekly">Exceso semanal</button>
                ${dp ? `<button type="button" class="${chartMode === "daily" ? "active" : ""}" data-mode="daily">Pulso diario</button>` : ""}
              </div>
              <div class="seg" aria-label="Ventana temporal">
                ${chartMode === "daily" ? `
                  <button type="button" class="${dailyDays === 45 ? "active" : ""}" data-ddays="45">45 días</button>
                  <button type="button" class="${dailyDays === 21 ? "active" : ""}" data-ddays="21">21 días</button>
                ` : `
                  <button type="button" class="${period === 156 ? "active" : ""}" data-period="156">3 años</button>
                  <button type="button" class="${period === 52 ? "active" : ""}" data-period="52">1 año</button>
                  <button type="button" class="${period === 12 ? "active" : ""}" data-period="12">12 semanas</button>
                  ${isNat && activeAge === "ALL" && activeSex === "ALL" && chartMode === "curve" ? `<button type="button" class="${period === 2019 ? "active" : ""}" data-period="2019">2019–26 (COVID)</button><button type="button" data-jump-covid-cmp="1" title="Superponer Olas COVID-19 (2020–2022) y 2026 por mismo time-slice">Superponer COVID ↗</button>` : ""}
                `}
              </div>
            </div>

            <div class="chart-area" id="anom-chart-host"></div>
            <div class="legend" id="anom-chart-legend"></div>

            <!-- ÚNICO LUGAR DE DESAGREGACIÓN: EDAD · SEXO · SEGURO · LUGAR · CAUSA -->
            <div class="disagg-row">
              <span class="disagg-lbl">Edad:</span>
              ${supportsCrossAge ? `
                <button type="button" class="mini-pill ${activeAge === "ALL" && activeSex === "ALL" && activeSeguro === "ALL" && activeLugar === "ALL" ? "active" : ""}" data-ca="ALL">Todas</button>
                ${AGE_LIST.map((g) => `<button type="button" class="mini-pill ${activeAge === g ? "active" : ""}" data-ca="${g}">${g}</button>`).join("")}
              ` : `<span style="font-size:11.5px;color:var(--muted);">Disponible por región/DIRIS</span>`}
              ${supportsCrossSex ? `
                <span style="color:var(--line);margin:0 3px;">|</span>
                <span class="disagg-lbl">Sexo:</span>
                ${SEX_LIST.map((sx) => `<button type="button" class="mini-pill ${activeSex === sx.key ? "active" : ""}" data-cs="${sx.key}">${sx.label}</button>`).join("")}
              ` : ""}
              ${supportsCrossSeguro ? `
                <span style="color:var(--line);margin:0 3px;">|</span>
                <span class="disagg-lbl">Seguro:</span>
                ${SEG_LIST.map((sg) => `<button type="button" class="mini-pill ${activeSeguro === sg.key ? "active" : ""}" data-cseg="${sg.key}">${sg.label}</button>`).join("")}
              ` : ""}
              <span style="color:var(--line);margin:0 3px;">|</span>
              <span class="disagg-lbl">Lugar:</span>
              ${["ALL", "EESS", "DOM"]
                .map((lk) => `<button type="button" class="mini-pill is-teal ${activeLugar === lk && activeAge === "ALL" && activeSex === "ALL" && (activeSeguro === "ALL" || isNat) ? "active" : ""}" data-lg="${lk}">${LUGAR_LABELS[lk]}</button>`)
                .join("")}
              <span style="color:var(--line);margin:0 3px;">|</span>
              <button type="button" class="mini-pill is-link" id="btn-jump-cause">CIE-10 →</button>
            </div>

            <div class="insights">
              <div class="mini">
                <span>Última semana completa <em class="prov-tag">provisional</em></span>
                <b style="color:${lw && lw.z_window >= 1.96 ? "var(--red)" : "var(--teal)"};">${lw ? fmtPct(lw.p_score_pct, 1) : "—"}</b>
                <small>${lw ? `${fmtSigned(lw.excess)} (entre ${fmtSigned(lw.excess_lo95)} y ${fmtSigned(lw.excess_hi95)}) · SE ${lw.iso_week}` : ""}</small>
              </div>
              <div class="mini">
                <span>Establecimientos de salud · 12 sem.</span>
                <b style="color:var(--teal);">${fmtPct(sEess.p_score_pct, 1)}</b>
                <small>${fmtSigned(sEess.excess)} defunciones (IC 95%: ${fmtSigned(sEess.excess_lo95)} a ${fmtSigned(sEess.excess_hi95)})</small>
              </div>
              <div class="mini">
                <span>Domicilios · 12 sem.</span>
                <b style="color:var(--amber);">${fmtPct(sDom.p_score_pct, 1)}</b>
                <small>${fmtSigned(sDom.excess)} defunciones (IC 95%: ${fmtSigned(sDom.excess_lo95)} a ${fmtSigned(sDom.excess_hi95)})</small>
              </div>
            </div>

            <div class="chart-footer">
              <span>Línea esperada: regresión Quasi-Poisson armónica (tipo Serfling, base post-DNIe: SE 18-2024 a SE 52-2025). Alertas: bandas predictivas 95% y 99% con sobredispersión.</span>
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <button type="button" class="btn" data-tab-jump="explorar">Mapa de calor y contribución →</button>
                <button type="button" class="btn primary" id="btn-investigate-signal">Investigar señal ↓</button>
              </div>
            </div>
          </section>
        </div>`;

      // Render active chart mode (curve | weekly | daily)
      const chartHost = document.getElementById("anom-chart-host");
      const legHost = document.getElementById("anom-chart-legend");
      if (chartMode === "daily" && dp && dEntry) {
        renderDailyPulseChart(chartHost, dp, dEntry, { days: dailyDays });
        legHost.innerHTML =
          `<span class="key"><i style="background:#901031;height:2.5px;"></i> Media móvil 7 días</span>
           <span class="key"><i class="excess"></i> Defunciones diarias</span>
           <span class="key"><i class="exp"></i> Esperado diario (post-DNIe)</span>
           <span class="key"><i class="prov-sw"></i> Últimos ${dp.lag_days || 2} días (rezago de registro)</span>`;
      } else {
        renderObservatoryChart(chartHost, hydratedSeries, {
          mode: chartMode === "daily" ? "curve" : chartMode,
          period: period === 2019 ? 156 : period,
          zeroBase: isNat && period === 2019,
        });
        legHost.innerHTML =
          chartMode === "curve"
            ? `<span class="key"><i></i> Observado</span>
               <span class="key"><i class="exp"></i> Esperado (base post-DNIe: SE 18-2024 a SE 52-2025)</span>
               <span class="key"><i class="band"></i> Banda predictiva 95%</span>
               <span class="key"><i class="dot-amber"></i> Alerta 95%</span>
               <span class="key"><i class="dot-red"></i> Anomalía ≥99%</span>
               <span class="key"><i class="prov-sw"></i> Semanas provisionales</span>`
            : `<span class="key"><i class="excess"></i> Exceso semanal sobre esperado</span>
               <span class="key"><i class="exp"></i> Bajo lo esperado</span>`;
      }

      // Render the complementary views inside Explorar (#sec-explorar-views)
      const expViewsHost = document.getElementById("sec-explorar-views");
      if (expViewsHost) {
        const expTitle =
          explorarView === "covid"
            ? "Comparativa histórica por time-slice: Olas COVID-19 (2020–2022) vs. Brote actual (2026)"
            : explorarView === "cronicas"
              ? "Serie histórica 2018–2026: Mortalidad en enfermedades crónicas y respiratorias (COVID vs. Dic. 2026)"
              : "Vistas complementarias: contribución, mapa de calor y exceso acumulado";
        const expSub =
          explorarView === "covid"
            ? "Superposición semanal alineada al inicio de cada ola (t0) o al mismo calendario (Nov–Feb) para comparar pendiente, pico y acumulado."
            : explorarView === "cronicas"
              ? "9 años de actas SINADEF (menciones A–F, 468 semanas) por condición, territorio, edad, lugar y tipo de seguro. Contrasta el «exceso silencioso» de COVID con diciembre 2026."
              : `Herramientas de exploración territorial para ${esc(displayTitle)} y las 26 regiones. Haz clic en una región para volver a su curva.`;
        expViewsHost.innerHTML = `
          <div class="card">
            <div class="ctrl-row">
              <div>
                <h3 class="chart-title">${expTitle}</h3>
                <p class="chart-sub">${expSub}</p>
              </div>
              <div class="pill-group" role="tablist">
                <button type="button" class="pill-btn ${explorarView === "covid" ? "active" : ""}" data-exv="covid">vs. Olas COVID (superpuesto)</button>
                <button type="button" class="pill-btn ${explorarView === "cronicas" ? "active" : ""}" data-exv="cronicas">Crónicas 2018–2026</button>
                <button type="button" class="pill-btn ${explorarView === "contrib" ? "active" : ""}" data-exv="contrib">Contribución territorial</button>
                <button type="button" class="pill-btn ${explorarView === "heat" ? "active" : ""}" data-exv="heat">Mapa de calor (12 sem.)</button>
                <button type="button" class="pill-btn ${explorarView === "cum" ? "active" : ""}" data-exv="cum">Exceso acumulado</button>
              </div>
            </div>
            <div id="explorar-view-body"></div>
            <div class="legend" id="explorar-view-legend" style="padding:8px 0 0;"></div>
          </div>`;

        const evBody = document.getElementById("explorar-view-body");
        const evLeg = document.getElementById("explorar-view-legend");
        if (explorarView === "covid" && window.renderCovidTimeSlice) {
          window.renderCovidTimeSlice(evBody, evLeg, AN);
        } else if (explorarView === "cronicas" && window.renderEcntHistory) {
          window.renderEcntHistory(evBody, evLeg, AN);
        } else if (explorarView === "contrib") {
          renderContribMode(evBody, evLeg);
        } else if (explorarView === "heat") {
          renderHeatMode(evBody, evLeg);
        } else {
          renderObservatoryChart(evBody, hydratedSeries, { mode: "cum", period: 52, width: 920, height: 255 });
          evLeg.innerHTML = `<span class="key"><i class="excess"></i> Exceso acumulado en las últimas 52 semanas (${esc(displayTitle)})</span>`;
        }
        expViewsHost.querySelectorAll("[data-exv]").forEach((b) =>
          b.addEventListener("click", () => {
            explorarView = b.dataset.exv;
            if (history.replaceState) {
              history.replaceState(null, "", explorarView === "cronicas" ? "#cronicas" : "#explorar");
            }
            draw();
          })
        );
      }

      // Render Explorar multi-territory & multi-window matrix
      if (matHost) {
        const em = AN.excess_matrix;
        const scopeMeta = em?.scopes?.find((s) => s.id === hmScope) || { id: "regiones", label: "Regiones (26)", col_title: "Región (26)" };
        const winMeta = em?.windows?.find((w) => w.id === hmWin) || { id: "12w", label: "Últ. 12 sem." };
        const winShortHdr = hmWin === "1w" ? "Últ. sem." : hmWin === "4w" ? "4 sem." : hmWin === "8w" ? "8 sem." : "12 sem.";
        const segAreaLbl = hmSegArea === "lima" ? "Lima Metropolitana" : hmSegArea === "costa" ? "Costa (9 reg.)" : "Perú nacional";
        const rowsKey = hmScope === "seguro" ? `seguro_${hmSegArea}` : hmScope;
        const rawRows = em?.rows?.[rowsKey] || [];

        const getSortVal = (r) => {
          const wObj = r.w?.[hmWin] || {};
          const cAll = wObj.ALL || [0, 0, 0, 0, 0];
          const c80 = wObj["80+"] || [0, 0, 0, 0, 0];
          const cEe = wObj.EESS || [0, 0, 0, 0, 0];
          const cDo = wObj.DOM || [0, 0, 0, 0, 0];
          if (hmSort === "exc") return cAll[1];
          if (hmSort === "z") return cAll[2];
          if (hmSort === "age80") return hmMetric === "ps" ? c80[0] : c80[1];
          if (hmSort === "eess") return hmMetric === "ps" ? cEe[0] : cEe[1];
          if (hmSort === "dom") return hmMetric === "ps" ? cDo[0] : cDo[1];
          return cAll[0];
        };

        const qLow = hmSearch.trim().toLowerCase();
        const filteredRows = rawRows.filter((r) => !qLow || `${r.label} ${r.sub || ""}`.toLowerCase().includes(qLow));
        const pinnedRows = filteredRows.filter((r) => r.pinned);
        const bodyRows = filteredRows.filter((r) => !r.pinned).sort((a, b) => getSortVal(b) - getSortVal(a));
        const orderedRows = [...pinnedRows, ...bodyRows];

        const renderMatCell = (arr, row, lg, age, isTotal) => {
          if (!arr) return `<td class="hm-cell">—</td>`;
          const [ps, exc, z, obs, exp] = arr;
          const mainTxt = hmMetric === "ps" ? fmtPct(ps, 1) : fmtSigned(exc);
          const subTxt = hmMetric === "ps" ? `${fmtSigned(exc)} · Z=${z}` : `${fmtPct(ps, 1)} · Z=${z}`;
          const tip = `${titleCaseTerr(row.label)} · ${lg === "ALL" ? (age === "ALL" ? "Total" : age + " años") : lg} (${winMeta.label}): ${fmtInt(obs)} obs. vs. ${fmtInt(exp)} esp. (${fmtSigned(exc)} · ${fmtPct(ps, 1)} · Z=${z})`;
          const canJump = Boolean(row.jump_tab && row.jump_key && (age === "ALL" || row.jump_tab === "reg" || row.jump_tab === "diris"));
          return `<td class="hm-cell" style="${cellStyle(ps, z)}${canJump ? "" : "cursor:default;"}${isTotal ? "font-weight:800;" : ""}" title="${esc(tip)}" ${canJump ? `data-jump-tab="${esc(row.jump_tab)}" data-jump-key="${esc(row.jump_key)}" data-jump-lg="${lg}" data-jump-age="${age}"` : ""}>
            ${mainTxt}<span class="hm-sub">${subTxt}</span>
          </td>`;
        };

        matHost.innerHTML = `
        <div class="card">
          <div class="ctrl-row" style="margin-bottom:8px;">
            <div>
              <h3 class="chart-title">Matriz de exceso: ${esc(scopeMeta.label)}${hmScope === "seguro" ? ` (${esc(segAreaLbl)})` : ""} × Lugar y Grupo de edad</h3>
              <p class="chart-sub">Ventana: <strong>${esc(winMeta.label)}</strong> (corte ${esc(AN.meta.last_complete_sunday)}). Cambia la 1.ª columna o la ventana temporal arriba; haz clic en una celda para abrir su curva.</p>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
              <div class="pill-group" role="group" aria-label="Ventana temporal de la matriz">
                ${(em?.windows || [])
                  .map((w) => `<button type="button" class="pill-btn ${hmWin === w.id ? "active" : ""}" data-hm-win="${w.id}">${esc(w.label)}</button>`)
                  .join("")}
              </div>
              <div class="pill-group" role="group" aria-label="Métrica de la matriz">
                <button type="button" class="pill-btn ${hmMetric === "ps" ? "active" : ""}" data-hm="ps">P-score (%)</button>
                <button type="button" class="pill-btn ${hmMetric === "exc" ? "active" : ""}" data-hm="exc">Exceso (muertes)</button>
              </div>
            </div>
          </div>

          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px 10px;padding:8px 10px;margin-bottom:10px;background:#faf7f7;border:1px solid #ebe2e4;border-radius:10px;">
            <div class="pill-group" role="tablist" aria-label="Territorio de la primera columna" style="flex-wrap:wrap;">
              ${(em?.scopes || [])
                .map((s) => `<button type="button" class="pill-btn ${hmScope === s.id ? "active" : ""}" data-hm-scope="${s.id}">${esc(s.label)}</button>`)
                .join("")}
            </div>
            <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
              ${hmScope === "seguro" ? `
                <div class="pill-group" role="group" aria-label="Ámbito territorial para Tipo de seguro">
                  <button type="button" class="pill-btn ${hmSegArea === "peru" ? "active" : ""}" data-hm-seg="peru">Perú</button>
                  <button type="button" class="pill-btn ${hmSegArea === "costa" ? "active" : ""}" data-hm-seg="costa">Costa (9 reg.)</button>
                  <button type="button" class="pill-btn ${hmSegArea === "lima" ? "active" : ""}" data-hm-seg="lima">Lima Metro</button>
                </div>` : ""}
              <input type="search" id="hm-search-inp" value="${esc(hmSearch)}" placeholder="Filtrar fila…" style="font-family:inherit;font-size:12px;padding:5px 9px;border:1px solid #d6ccce;border-radius:7px;width:145px;background:#fff;" />
              <select id="hm-sort-sel" class="select-input" aria-label="Ordenar matriz por" style="font-size:12px;padding:5px 8px;">
                <option value="pct" ${hmSort === "pct" ? "selected" : ""}>Orden: % exceso</option>
                <option value="exc" ${hmSort === "exc" ? "selected" : ""}>Orden: +muertes</option>
                <option value="z" ${hmSort === "z" ? "selected" : ""}>Orden: Z-score</option>
                <option value="age80" ${hmSort === "age80" ? "selected" : ""}>Orden: 80+ años</option>
                <option value="eess" ${hmSort === "eess" ? "selected" : ""}>Orden: EESS</option>
                <option value="dom" ${hmSort === "dom" ? "selected" : ""}>Orden: Domicilio</option>
              </select>
            </div>
          </div>

          <div class="hm-wrap">
            <table class="hm-tbl">
              <thead>
                <tr>
                  <th>${esc(scopeMeta.col_title)}</th>
                  <th>Total (${esc(winShortHdr)})</th>
                  <th>EESS</th>
                  <th>Domicilio</th>
                  ${AGE_LIST.map((g) => `<th>${g} años</th>`).join("")}
                </tr>
              </thead>
              <tbody>
                ${orderedRows
                  .map((row) => {
                    const wObj = row.w?.[hmWin] || {};
                    const dispLbl = row.pinned || /^[AB]\d/.test(row.key) || hmScope === "ciudades" || hmScope === "seguro" || row.label.includes("DIRIS") ? row.label : titleCaseTerr(row.label);
                    const subTag = row.sub ? `<span style="display:block;font-size:10px;font-weight:600;color:#78716c;">${esc(row.sub)}</span>` : "";
                    return `<tr style="${row.pinned ? "background:#fdf6f7;border-bottom:2px solid #e7cfd5;" : ""}">
                      <td style="${row.pinned ? "font-weight:800;color:#901031;" : ""}">${esc(dispLbl)}${subTag}</td>
                      ${renderMatCell(wObj.ALL, row, "ALL", "ALL", true)}
                      ${renderMatCell(wObj.EESS, row, "EESS", "ALL", false)}
                      ${renderMatCell(wObj.DOM, row, "DOM", "ALL", false)}
                      ${AGE_LIST.map((g) => renderMatCell(wObj[g], row, "ALL", g, false)).join("")}
                    </tr>`;
                  })
                  .join("")}
              </tbody>
            </table>
          </div>
        </div>`;

        matHost.querySelectorAll("[data-hm]").forEach((b) =>
          b.addEventListener("click", () => {
            hmMetric = b.dataset.hm;
            draw();
          })
        );
        matHost.querySelectorAll("[data-hm-win]").forEach((b) =>
          b.addEventListener("click", () => {
            hmWin = b.dataset.hmWin;
            draw();
          })
        );
        matHost.querySelectorAll("[data-hm-scope]").forEach((b) =>
          b.addEventListener("click", () => {
            hmScope = b.dataset.hmScope;
            hmSearch = "";
            draw();
          })
        );
        matHost.querySelectorAll("[data-hm-seg]").forEach((b) =>
          b.addEventListener("click", () => {
            hmSegArea = b.dataset.hmSeg;
            draw();
          })
        );
        const sortSel = matHost.querySelector("#hm-sort-sel");
        if (sortSel) {
          sortSel.addEventListener("change", (e) => {
            hmSort = e.target.value;
            draw();
          });
        }
        const srchInp = matHost.querySelector("#hm-search-inp");
        if (srchInp) {
          srchInp.addEventListener("input", (e) => {
            const pos = e.target.selectionStart;
            hmSearch = e.target.value;
            draw();
            const again = matHost.querySelector("#hm-search-inp");
            if (again) {
              again.focus();
              try { again.setSelectionRange(pos, pos); } catch (_) {}
            }
          });
        }
        matHost.querySelectorAll("[data-jump-tab]").forEach((td) =>
          td.addEventListener("click", () => {
            tab = td.dataset.jumpTab;
            filterQuery = "";
            selKey = td.dataset.jumpKey;
            lugar = td.dataset.jumpLg || "ALL";
            crossAge = td.dataset.jumpAge || "ALL";
            crossSex = "ALL";
            chartMode = "curve";
            radarWin = hmWin === "1w" ? 1 : hmWin === "4w" ? 4 : 12;
            draw();
            OBS.activateTab?.("detectar");
          })
        );
      }

      // Wire radar & chart controls
      host.querySelectorAll("[data-rwin]").forEach((b) =>
        b.addEventListener("click", () => {
          radarWin = Number(b.dataset.rwin);
          draw();
        })
      );
      host.querySelectorAll("[data-tab]").forEach((b) =>
        b.addEventListener("click", () => {
          tab = b.dataset.tab;
          filterQuery = "";
          crossAge = "ALL";
          crossSex = "ALL";
          crossSeguro = "ALL";
          if (period === 2019) period = 156;
          const nl = getActiveList();
          selKey = nl[0]?.key || "";
          draw();
        })
      );
      host.querySelectorAll("[data-rk]").forEach((b) =>
        b.addEventListener("click", () => {
          selKey = b.dataset.rk;
          if (selKey !== "PERÚ NACIONAL" && period === 2019) period = 156;
          draw();
        })
      );
      host.querySelectorAll("[data-mode]").forEach((b) =>
        b.addEventListener("click", () => {
          chartMode = b.dataset.mode;
          draw();
        })
      );
      host.querySelectorAll("[data-period]").forEach((b) =>
        b.addEventListener("click", () => {
          period = Number(b.dataset.period);
          draw();
        })
      );
      host.querySelectorAll("[data-jump-covid-cmp]").forEach((b) =>
        b.addEventListener("click", () => {
          explorarView = "covid";
          draw();
          OBS.activateTab?.("explorar", "explorar-vistas");
        })
      );
      host.querySelectorAll("[data-ddays]").forEach((b) =>
        b.addEventListener("click", () => {
          dailyDays = Number(b.dataset.ddays);
          draw();
        })
      );
      host.querySelectorAll("[data-lg]").forEach((b) =>
        b.addEventListener("click", () => {
          lugar = b.dataset.lg;
          crossAge = "ALL";
          crossSex = "ALL";
          if (!isNat) crossSeguro = "ALL";
          draw();
        })
      );
      host.querySelectorAll("[data-ca]").forEach((b) =>
        b.addEventListener("click", () => {
          crossAge = b.dataset.ca;
          crossSex = "ALL";
          crossSeguro = "ALL";
          if (crossAge !== "ALL") lugar = "ALL";
          draw();
        })
      );
      host.querySelectorAll("[data-cs]").forEach((b) =>
        b.addEventListener("click", () => {
          crossSex = crossSex === b.dataset.cs ? "ALL" : b.dataset.cs;
          crossAge = "ALL";
          crossSeguro = "ALL";
          if (crossSex !== "ALL") lugar = "ALL";
          draw();
        })
      );
      host.querySelectorAll("[data-cseg]").forEach((b) =>
        b.addEventListener("click", () => {
          crossSeguro = crossSeguro === b.dataset.cseg ? "ALL" : b.dataset.cseg;
          crossAge = "ALL";
          crossSex = "ALL";
          if (crossSeguro !== "ALL" && !isNat) lugar = "ALL";
          draw();
        })
      );
      document.getElementById("btn-jump-cause")?.addEventListener("click", () => {
        const uk = mapTerritoryToUcodKey(OBS.selectedContext, OBS.DATA?.UHIST);
        OBS.syncUcodTerritory?.(uk);
        OBS.activateTab?.("explicar", "bloque-causas");
      });
      document.getElementById("btn-investigate-signal")?.addEventListener("click", () => {
        document.getElementById("investigar")?.scrollIntoView({ behavior: "smooth", block: "start" });
      });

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
      const sortEl = document.getElementById("anom-sort");
      if (sortEl) {
        sortEl.addEventListener("change", (e) => {
          sortBy = e.target.value;
          draw();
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

      // Sync active window highlight in National Ribbon
      document.querySelectorAll("[data-hero-win]").forEach((el) =>
        el.classList.toggle("is-active-win", Number(el.dataset.heroWin) === radarWin)
      );

      // Sync dynamic bottom investigation block!
      renderDynamicInvestigation();
    }

    OBS.setRadarWin = (w) => {
      radarWin = w;
      draw();
    };

    OBS.openDailyPulse = () => {
      chartMode = "daily";
      draw();
      document.getElementById("sec-anomalias-body")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    };

    OBS.openEcntView = () => {
      explorarView = "cronicas";
      draw();
    };

    OBS.jumpToDetectRegion = (regionRaw, scrollTop = true) => {
      tab = "reg";
      filterQuery = "";
      selKey = regionRaw;
      lugar = "ALL";
      crossAge = "ALL";
      crossSex = "ALL";
      chartMode = "curve";
      draw();
      if (scrollTop) {
        document.getElementById("sec-anomalias-body")?.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    };

    draw();
  }

  /* ========================================================================= */
  /* 4. EXPLICAR: ATRIBUCIÓN + CAUSAS CIE-10 (UCOD OMS VOL. 2)                 */
  /* ========================================================================= */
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
            return `<line x1="${PL}" x2="${W - PR}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="#e3e9eb" stroke-width="1"/>
              <text x="${PL - 6}" y="${(y + 3).toFixed(1)}" text-anchor="end" font-size="9.5" fill="#152c38">${vn}</text>
              <text x="${W - PR + 6}" y="${(y + 3).toFixed(1)}" text-anchor="start" font-size="9.5" fill="#b4690e">+${va}°</text>`;
          }).join("")}
          <polyline fill="none" stroke="#d97706" stroke-width="1.8" points="${appPts}" />
          <polyline fill="none" stroke="#177b75" stroke-width="1.4" stroke-dasharray="4,3" points="${violPts}" />
          <polyline fill="none" stroke="#152c38" stroke-width="2.3" points="${natPts}" />
          ${xTicks.map((idx) => `<text x="${sx(idx).toFixed(1)}" y="${H - 9}" text-anchor="middle" font-size="9.5" fill="#61717a">${series[idx].fecha.slice(5)}</text>`).join("")}
          <line class="dhover" x1="0" x2="0" y1="${PT}" y2="${PT + CH}" stroke="#152c38" stroke-dasharray="3,3" stroke-width="1" opacity="0" />
          <rect class="doverlay" x="${PL}" y="${PT}" width="${CW}" height="${CH}" fill="transparent" style="cursor:crosshair;" />
        </svg>
        <div class="chart-tip hidden"></div>
        <div class="chart-legend">
          <span class="leg-item"><span class="leg-sw" style="background:#152c38;"></span>Muertes naturales/día (eje izq.)</span>
          <span class="leg-item"><span class="leg-sw" style="background:#d97706;"></span>Anomalía sensación térmica ΔAppT (eje der.)</span>
          <span class="leg-item"><span class="leg-sw" style="background:#177b75;"></span>Control negativo: violentas (plano)</span>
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
      hl.setAttribute("x1", cx); hl.setAttribute("x2", cx); hl.setAttribute("opacity", "0.75");
      tip.innerHTML = `
        <div style="font-weight:800;color:#8dd7c5;margin-bottom:4px;">${d.fecha} · Costa (9 reg.)</div>
        <div>Muertes naturales: <strong>${fmtInt(d.natural)}</strong></div>
        <div>Neumonía (A–F): <strong>${fmtInt(d.pneu)}</strong> · Dengue: <strong>${fmtInt(d.dengue)}</strong></div>
        <div>Control neg. (violentas): <strong style="color:#8dd7c5;">${fmtInt(d.violent)}</strong></div>
        <div style="margin-top:3px;border-top:1px solid rgba(255,255,255,0.14);padding-top:3px;">
          ΔAppT: <strong style="color:#fde68a;">+${d.app_anom}°C</strong> · ΔTmin noche: <strong>+${d.tmin_anom}°C</strong>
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
      <svg viewBox="0 0 ${W} ${H}" class="chart-svg" role="img" aria-label="WHO FluNet Peru positividad Influenza">
        <polygon points="${infArea}" fill="rgba(29, 78, 216, 0.14)" />
        ${[0, 5, 10, 15, 20].filter((v) => v <= maxP).map((v) => `<line x1="${PL}" x2="${W - PR}" y1="${sy(v).toFixed(1)}" y2="${sy(v).toFixed(1)}" stroke="#e3e9eb" stroke-width="1"/><text x="${PL - 6}" y="${(sy(v) + 3).toFixed(1)}" text-anchor="end" font-size="9.5" fill="#61717a">${v}%</text>`).join("")}
        <polyline fill="none" stroke="#61717a" stroke-width="1.5" stroke-dasharray="4,3" points="${basePts}" />
        <polyline fill="none" stroke="#177b75" stroke-width="1.5" points="${rsvPts}" />
        <polyline fill="none" stroke="#1d4ed8" stroke-width="2.4" points="${infPts}" />
        ${series.map((d, i) => `<circle cx="${sx(i).toFixed(1)}" cy="${sy(d.inf_pos_pct).toFixed(1)}" r="3" fill="#1d4ed8"><title>SE ${d.se}: Influenza ${d.inf_pos_pct}% (${d.inf_all}/${d.spec}: A=${d.inf_a}, B=${d.inf_b}) vs base ${d.base_inf_pos}% · VRS ${d.rsv_pos_pct}%</title></circle>`).join("")}
        ${series.filter((_, i) => i % 2 === 0 || i === n - 1).map((d) => {
          const i = series.indexOf(d);
          return `<text x="${sx(i).toFixed(1)}" y="${H - 8}" text-anchor="middle" font-size="9.5" fill="#61717a">S${d.se}</text>`;
        }).join("")}
      </svg>
      <div class="chart-legend">
        <span class="leg-item"><span class="leg-sw" style="background:#1d4ed8;"></span>Influenza 2026 (% pos., hasta 17.9% SE 48)</span>
        <span class="leg-item"><span class="leg-sw" style="background:#61717a;"></span>Línea base 2024–2025</span>
        <span class="leg-item"><span class="leg-sw" style="background:#177b75;"></span>VRS 2026 (baja a 1.1%)</span>
      </div>`;
  }

  function renderUcodHistoryChart(container, axes, arr, label) {
    if (!container || !axes || !arr || !arr.length) return;
    const W = 680, H = 205, PL = 46, PR = 16, PT = 14, PB = 28;
    const CW = W - PL - PR, CH = H - PT - PB;
    const n = arr.length;
    const maxV = Math.max(...arr, 10) * 1.1;
    const sx = (i) => PL + (i / Math.max(1, n - 1)) * CW;
    const sy = (v) => PT + CH - (v / Math.max(1, maxV)) * CH;
    const pts = arr.map((v, i) => `${sx(i).toFixed(1)},${sy(v).toFixed(1)}`).join(" ");
    const area = `${sx(0).toFixed(1)},${(PT + CH).toFixed(1)} ${pts} ${sx(n - 1).toFixed(1)},${(PT + CH).toFixed(1)}`;
    const x25 = sx(51), x26 = sx(102);
    const uid = "uh-" + Math.random().toString(36).slice(2, 7);
    container.innerHTML = `
      <div class="chart-wrap" id="${uid}">
        <svg viewBox="0 0 ${W} ${H}" class="chart-svg" role="img" aria-label="Curva semanal UCOD 2024-2026">
          <polygon points="${area}" fill="rgba(23, 123, 117, 0.12)" />
          ${[0, 0.33, 0.66, 1].map((f) => {
            const y = PT + CH - f * CH;
            const v = Math.round(f * maxV);
            return `<line x1="${PL}" x2="${W - PR}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="#e3e9eb" stroke-width="1"/>
              <text x="${PL - 6}" y="${(y + 3).toFixed(1)}" text-anchor="end" font-size="9.5" fill="#61717a">${fmtInt(v)}</text>`;
          }).join("")}
          <line x1="${x25.toFixed(1)}" x2="${x25.toFixed(1)}" y1="${PT}" y2="${PT + CH}" stroke="#cbd5d8" stroke-dasharray="3,3" />
          <line x1="${x26.toFixed(1)}" x2="${x26.toFixed(1)}" y1="${PT}" y2="${PT + CH}" stroke="#cbd5d8" stroke-dasharray="3,3" />
          <polyline fill="none" stroke="#152c38" stroke-width="2.1" points="${pts}" />
          <text x="${sx(25).toFixed(1)}" y="${H - 8}" text-anchor="middle" font-size="10" font-weight="700" fill="#61717a">2024</text>
          <text x="${sx(76).toFixed(1)}" y="${H - 8}" text-anchor="middle" font-size="10" font-weight="700" fill="#61717a">2025</text>
          <text x="${sx(127).toFixed(1)}" y="${H - 8}" text-anchor="middle" font-size="10" font-weight="700" fill="#b83f40">2026</text>
          <line class="uhhover" x1="0" x2="0" y1="${PT}" y2="${PT + CH}" stroke="#b83f40" stroke-dasharray="3,3" stroke-width="1" opacity="0" />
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
      tip.innerHTML = `<div style="font-weight:800;color:#8dd7c5;">${axes[idx]}</div><div>${esc(label)}: <strong>${fmtInt(arr[idx])}</strong> defunciones UCOD</div>`;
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

  function renderEstallido(ATTR) {
    const host = document.getElementById("sec-estallido-body");
    if (!host || !ATTR) return;

    const dec = ATTR.decomposition_se48_51;
    const comps = dec.components;
    const compColors = {
      heat_el_nino: "#d97706",
      flunet_irag: "#1d4ed8",
      dengue_direct: "#b83f40",
      dengue_indirect: "#7c2d12",
      residual_other: "#64748b",
      residual_irag: "#1d4ed8",
    };
    const nc = ATTR.negative_control_dec1_22;
    const lag1 = ATTR.daily_lag_analysis_coast.find((l) => l.lag_days === 1) || ATTR.daily_lag_analysis_coast[0];
    const repoUrl = "https://github.com/luchocordero001/sinadef-exceso-mortalidad-peru";

    host.innerHTML = `
      <div class="story-hero">
        <div style="font-size:11px;font-weight:800;letter-spacing:0.1em;text-transform:uppercase;color:#ffa989;">Estudio activo de atribución · Noviembre–Diciembre 2026</div>
        <h2>¿Qué explica la anomalía de mortalidad de fin de año en la Costa?</h2>
        <p>
          Entre el 23 de noviembre y el 22 de diciembre se registraron <strong>${fmtSigned(dec.excess_natural)} muertes naturales por encima de lo esperado</strong>, concentradas en la franja costera de Tumbes a Ica.
          <strong>¿Es un error de registro? No:</strong> las muertes por accidentes y violencia permanecieron estables (<strong>${fmtPct(nc.violent_pct_change, 1)}</strong>), mientras las naturales saltaron <strong>${fmtPct(nc.natural_pct_change, 1)}</strong> en hospitales del MINSA, EsSalud, clínicas privadas y domicilios a la vez.
          <strong>¿Es solo dengue? Tampoco:</strong> el cruce de certificados SINADEF con clima diario y laboratorios oficiales muestra la superposición de <strong>tres factores simultáneos</strong>.
        </p>
        <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:14px;">
          <a href="#met-panel" class="nav-pill" style="background:rgba(255,169,137,0.22);border-color:#ffa989;">Ver descomposición estadística ↓</a>
          <a href="#met-dengue-donde" class="nav-pill">Contraste Costa Norte vs. Lima ↓</a>
          <a href="${repoUrl}/blob/main/docs/METODOLOGIA.md" target="_blank" rel="noopener" class="nav-pill">Metodología abierta (GitHub) ↗</a>
        </div>
      </div>

      <div class="story-grid">
        <article class="story-card is-amber">
          <div>
            <span class="badge b-amber">Factor #1 · Mayor peso ecológico</span>
            <div class="story-num" style="color:var(--amber);">45.8% <span style="font-size:13.5px;font-weight:700;color:var(--muted);">(${fmtSigned(2164)} muertes · modelo ecológico)</span></div>
            <h3 class="story-h">Calor nocturno extremo por El Niño Costero</h3>
            <p class="story-p">
              De Tumbes a Ica la sensación térmica subió <strong>+8 a +10.4 °C</strong> sobre lo habitual, con noches cálidas persistentes. Sin enfriamiento nocturno, los adultos mayores de 60 y 80+ pueden sufrir descompensaciones cardíacas y pulmonares que rara vez se certifican como «golpe de calor». <em>Peso orientativo de panel regional, no atribución clínica definitiva.</em>
            </p>
          </div>
          <a href="#met-diario" class="story-link">Ver prueba diaria (r = +${lag1.r_natural} vs. violentas nulo) ↓</a>
        </article>

        <article class="story-card is-crimson">
          <div>
            <span class="badge b-red">Factor #2 · Foco Costa Norte</span>
            <div class="story-num" style="color:var(--red);">9.6% <span style="font-size:13.5px;font-weight:700;color:var(--muted);">directo · +26.9% indirecto</span></div>
            <h3 class="story-h">Brote de dengue y presión en emergencias</h3>
            <p class="story-p">
              En <strong>Lambayeque (27.6% UCOD)</strong> y en <strong>6–59 años de la Costa Norte (42.3% en 6–20 años)</strong>, el dengue SÍ es la causa #1. En <strong>Lima Metropolitana y Callao</strong> explica menos del <strong>2%</strong> y en mayores de 80 años solo <strong>0.5%</strong>.
            </p>
          </div>
          <a href="#met-dengue-donde" class="story-link">Ver contraste Costa Norte vs. Lima y Callao ↓</a>
        </article>

        <article class="story-card is-cobalt">
          <div>
            <span class="badge b-blue">Factor #3 · Ola viral verificada</span>
            <div class="story-num" style="color:var(--cobalt);">13.1% <span style="font-size:13.5px;font-weight:700;color:var(--muted);">(${fmtSigned(617)} muertes · modelo ecológico)</span></div>
            <h3 class="story-h">Brote atípico de Influenza B y A en verano</h3>
            <p class="story-p">
              Los reportes oficiales del INS-CDC enviados a la <strong>OMS/OPS (FluNet)</strong> muestran que la positividad de influenza saltó a <strong>17.9% en SE 48</strong> (185 Inf. B + 105 Inf. A), coincidiendo con el repunte de <strong>+91% en neumonías</strong> aunque pocas actas consignen influenza (requiere confirmación clínica).
            </p>
          </div>
          <a href="#met-flunet" class="story-link">Ver curva oficial WHO/OPS FluNet ↓</a>
        </article>
      </div>

      <div id="met-dengue-donde" class="card" style="border-top:4px solid var(--red);">
        <div class="ctrl-row">
          <div>
            <h3 class="chart-title">No todo el país vive la misma crisis: dónde el dengue certificado es alto vs. dónde es bajo (&lt;3%)</h3>
            <p class="chart-sub">Causa Básica real (UCOD OMS Vol. 2) en las últimas 4 semanas completas (SE 48–51 · 2026 vs. promedio 2024–2025; incluye los 50 distritos completos de Lima y Callao).</p>
          </div>
          <a href="#bloque-causas" class="mini-pill is-link">Explorar las 48 geografías UCOD ↓</a>
        </div>
        <div class="grid-2">
          <div style="background:var(--redbg);border:1px solid var(--red-border);border-radius:11px;padding:14px 16px;">
            <div style="font-size:11px;font-weight:800;color:var(--red);text-transform:uppercase;">Dónde el Dengue SÍ es la causa #1</div>
            <ul style="margin:8px 0 0;padding-left:18px;font-size:13px;line-height:1.62;">
              <li><strong>Lambayeque (+123.4%):</strong> Dengue = <strong>27.6%</strong> del exceso (197 muertes), superando infartos (+126) y neumonías (+110). En <strong>José Leonardo Ortiz (40.6%)</strong> y <strong>Pimentel (38.2%)</strong> domina claramente.</li>
              <li><strong>Jóvenes 6–20 años en Costa Norte:</strong> mortalidad casi triplicada (<strong>+192.3%</strong>) y el dengue explica <strong>42.3%</strong>.</li>
              <li><strong>Adultos 21–59 años en Costa Norte:</strong> dengue es #1 con <strong>32.6%</strong> del exceso (+123 muertes).</li>
            </ul>
          </div>
          <div style="background:var(--amberbg);border:1px solid var(--amber-border);border-radius:11px;padding:14px 16px;">
            <div style="font-size:11px;font-weight:800;color:var(--amber);text-transform:uppercase;">Dónde el dengue certificado es bajo (&lt;3%) y predominan otras causas</div>
            <ul style="margin:8px 0 0;padding-left:18px;font-size:13px;line-height:1.62;">
              <li><strong>Lima Metropolitana (+47.2%, +1,830 muertes):</strong> Dengue = solo <strong>1.9%</strong> (36 muertes) frente a <strong>+531 neumonías</strong> y <strong>+426 cardiovasculares</strong>.</li>
              <li><strong>Callao (+51.9%) e Ica (+40.6%):</strong> Dengue = <strong>1.9% a 3.1%</strong> pese al exceso masivo; igual en distritos limeños con baja notificación de dengue.</li>
              <li><strong>Mayores de 80 años en Lima + Callao (+70.2%, +1,226):</strong> Dengue = apenas <strong>0.5%</strong> (6 muertes) vs. <strong>+464 neumonías</strong>.</li>
            </ul>
          </div>
        </div>
      </div>

      <div id="met-panel" class="card" style="border-top:4px solid var(--nav);">
        <div class="ctrl-row">
          <div>
            <h3 class="chart-title">Descomposición 5 vías del exceso natural (SE 48–51: ${fmtSigned(dec.excess_natural)} muertes)</h3>
            <p class="chart-sub">
              Panel Quasi-Poisson con efectos fijos de 26 regiones (<code>n = ${fmtInt(ATTR.panel_model.n_region_weeks)}</code> región-semanas, 2024–2026) · <strong>R² del pico = ${(dec.surge_r2_explained * 100).toFixed(1)}%</strong> · Contrafactual exacto de Shapley.
            </p>
          </div>
          <span class="badge b-teal">Control negativo: Violentas ${fmtPct(nc.violent_pct_change, 1)} vs. Naturales ${fmtPct(nc.natural_pct_change, 1)}</span>
        </div>
        <div style="display:flex;height:24px;border-radius:99px;overflow:hidden;margin:10px 0 14px;border:1px solid var(--line);">
          ${comps.map((c) => `<div title="${esc(c.label)}: ${c.pct}%" style="width:${Math.max(2, c.pct)}%;background:${compColors[c.key] || "#64748b"};display:flex;align-items:center;justify-content:center;color:#fff;font-size:11px;font-weight:800;">${c.pct >= 7 ? c.pct + "%" : ""}</div>`).join("")}
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px;">
          ${comps.map((c) => {
            const col = compColors[c.key] || "#15313d";
            return `<div style="background:#f8fafb;border:1px solid var(--line);border-left:4px solid ${col};border-radius:10px;padding:10px 12px;">
              <div style="font-size:10.5px;font-weight:800;color:${col};text-transform:uppercase;">${c.pct}% del exceso</div>
              <div style="font-size:20px;font-weight:800;color:var(--ink);line-height:1.15;margin:2px 0;font-variant-numeric:tabular-nums;">${fmtSigned(c.deaths)}</div>
              <div style="font-size:11.5px;color:var(--ink-soft);line-height:1.35;">${esc(c.label)}</div>
            </div>`;
          }).join("")}
        </div>
      </div>

      <div class="grid-2">
        <div id="met-diario" class="card">
          <h3 class="chart-title">Sincronía diaria en la Costa (15 oct – 22 dic 2026)</h3>
          <p class="chart-sub" style="margin-bottom:10px;">
            Lag 1 día vs. sensación térmica: <strong>Naturales r = +${lag1.r_natural}</strong> (<code>p = ${lag1.p_natural}</code>) · Neumonía <strong>r = +${lag1.r_pneu}</strong> · <strong>Violentas r = ${lag1.r_violent_neg_ctrl}</strong> (nulo).
          </p>
          <div id="attr-daily-chart"></div>
          ${ATTR.flunet_2026_se35_48 ? `
          <div id="met-flunet" style="margin-top:14px;padding-top:12px;border-top:1px solid var(--line);">
            <h4 style="margin:0 0 2px;font-size:15px;color:var(--cobalt);">WHO/OPS FluNet Perú (INS-CDC): ola de Influenza B + A</h4>
            <p class="chart-sub" style="margin-bottom:8px;">SE 40→48: muestras centinela IRAG <strong>5.4×</strong> (240→1,290/sem.) y positividad Influenza <strong>7.1% → 17.9%</strong> (185 Inf. B + 105 Inf. A en SE 48), mientras VRS cae a 1.1%.</p>
            <div id="attr-flunet-chart"></div>
          </div>` : ""}
        </div>

        <div id="met-correlaciones" class="card">
          <h3 class="chart-title">Correlación espacial entre 26 regiones (Dic. 1–22)</h3>
          <p class="chart-sub" style="margin-bottom:10px;">Qué explica mejor la brecha entre la Costa y Sierra/Selva.</p>
          <div class="tbl-wrap" style="margin-bottom:12px;">
            <table class="data-tbl">
              <thead><tr><th>Predictor regional</th><th class="num">Spearman ρ</th><th class="num">Pearson r</th><th class="num">p-valor</th></tr></thead>
              <tbody>
                ${ATTR.spatial_correlations_26reg.map((c) => `<tr>
                  <td><strong>${esc(c.label)}</strong></td>
                  <td class="num"><strong style="color:${c.spearman_rho >= 0.7 ? "var(--red)" : c.spearman_rho >= 0.5 ? "var(--amber)" : "var(--ink-soft)"};">${c.spearman_rho > 0 ? "+" : ""}${c.spearman_rho.toFixed(3)}</strong></td>
                  <td class="num">${c.pearson_r > 0 ? "+" : ""}${c.pearson_r.toFixed(3)}</td>
                  <td class="num"><code>${c.pearson_p}</code></td>
                </tr>`).join("")}
              </tbody>
            </table>
          </div>
          <div style="font-size:11.5px;font-weight:800;color:var(--ink);margin-bottom:6px;">Top regiones: Exceso Dic. 1–22 vs. Calor (ΔAppT / ΔTmin) vs. Dengue A–F</div>
          <div class="tbl-wrap">
            <table class="data-tbl" style="font-size:11.5px;">
              <thead><tr><th>Región</th><th class="num">Exceso %</th><th class="num">ΔAppT</th><th class="num">ΔTmin</th><th class="num">Dengue A–F</th></tr></thead>
              <tbody>
                ${ATTR.regional_dec1_22_matrix.slice(0, 10).map((r) => `<tr>
                  <td><strong>${esc(titleCaseTerr(r.region))}</strong></td>
                  <td class="num"><strong style="color:var(--red);">${fmtPct(r.excess_pct, 1)}</strong></td>
                  <td class="num"><strong style="color:var(--amber);">+${r.delta_app_tmax}°C</strong></td>
                  <td class="num">+${r.delta_tmin}°C</td>
                  <td class="num">${fmtInt(r.dengue_sinadef)} (${r.dengue_share_pct}%)</td>
                </tr>`).join("")}
              </tbody>
            </table>
          </div>
        </div>
      </div>`;

    renderDailyDualChart(document.getElementById("attr-daily-chart"), ATTR.daily_coast_series);
    if (ATTR.flunet_2026_se35_48) renderFlunetChart(document.getElementById("attr-flunet-chart"), ATTR.flunet_2026_se35_48);
  }

  function renderCausas(UCOD, UHIST) {
    const host = document.getElementById("sec-causas-body");
    if (!host) return;
    const bm = UCOD ? UCOD.benchmark_out_of_time_2026 : null;
    const rec = UCOD ? UCOD.dec2026_coding_recovery : null;

    host.innerHTML = `
      <div class="story-hero" style="background:linear-gradient(135deg,#105a55 0%,#177b75 100%);">
        <div style="font-size:11px;font-weight:800;letter-spacing:0.1em;text-transform:uppercase;color:#b1e5dc;">Codificación de causas de muerte · CIE-10 OMS Volumen 2</div>
        <h2>Por qué leer solo la «Causa A» de SINADEF oculta 2 de cada 3 causas reales.</h2>
        <p>
          La primera línea (<strong>Causa A</strong>) suele registrar el mecanismo final —<em>paro cardiorrespiratorio</em> o <em>insuficiencia respiratoria</em>— y existen <strong>870,205 menciones en texto libre sin código CIE-10</strong>. Este motor abierto normaliza la clínica peruana, codifica el texto faltante y selecciona la <strong>Causa Básica de Defunción (UCOD)</strong> bajo reglas OMS Vol. 2.
        </p>
      </div>

      <div class="pipe-4">
        <div class="pipe-box">
          <div class="pipe-step">Capa 01 · Normalizador</div>
          <div class="pipe-title">Clínica peruana</div>
          <p class="pipe-desc">Limpia tildes y expande siglas locales (<code>IMA</code>, <code>PCR</code>, <code>FMO</code>, <code>DM2</code>, <code>HTA</code>, <code>ACV</code>, <code>ERC</code>, <code>NAC</code>).</p>
        </div>
        <div class="pipe-box">
          <div class="pipe-step">Capa 02 · Consenso</div>
          <div class="pipe-title">34,049 expresiones</div>
          <p class="pipe-desc">Validación estricta fuera de tiempo 2026: <strong>89.3% cobertura</strong> y <strong>97.9% exactitud de capítulo</strong>.</p>
        </div>
        <div class="pipe-box">
          <div class="pipe-step">Capa 03 · Agente CIE-10</div>
          <div class="pipe-title">313 reglas auditadas</div>
          <p class="pipe-desc">Resuelve expresiones residuales y etiqueta códigos basura (<code>is_garbage</code>). Recupera <strong>85.2%</strong> en dic.</p>
        </div>
        <div class="pipe-box">
          <div class="pipe-step">Capa 04 · OMS Vol. 2</div>
          <div class="pipe-title">Causa Básica (UCOD)</div>
          <p class="pipe-desc">Colapsa códigos basura de <strong>67.4% → 6.1%</strong> y multiplica <strong>3.9×</strong> el dengue detectado.</p>
        </div>
      </div>

      ${UHIST ? `
      <div class="card" style="border-top:4px solid var(--teal);">
        <div class="ctrl-row" style="margin-bottom:8px;">
          <div>
            <h3 class="chart-title">Curvas semanales de Causa Básica Real (UCOD OMS Vol. 2 · 2024–2026, n = ${fmtInt(UHIST.total_deaths_2024_2026)})</h3>
            <p class="chart-sub">Tabla curada <code>${esc(UHIST.bigquery_table)}</code> · ${fmtInt(UHIST.dictionary_sizes.empirical)} consenso + <strong>${fmtInt(UHIST.dictionary_sizes.agent_cie10)} Agente CIE-10</strong> · Recuperación 2024–2026: <strong>${UHIST.uncoded_recovery_2024_2026.recovery_pct}%</strong>.</p>
          </div>
        </div>
        <div class="cross-bar">
          <div class="pill-group" id="uh-macro-pills">
            ${(UHIST.macro_keys || []).map((k, idx) => `<button type="button" class="pill-btn ${idx === 0 ? "active" : ""}" data-ut="${esc(k)}">${esc(UHIST.territories[k].label)}</button>`).join("")}
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
            <select id="uh-reg-sel" class="select-input">
              <option value="">Filtrar por Región (26)…</option>
              ${(UHIST.region_keys || []).map((k) => `<option value="${esc(k)}">${esc(UHIST.territories[k].label)}</option>`).join("")}
            </select>
            <select id="uh-city-sel" class="select-input">
              <option value="">Ciudades principales (17)…</option>
              ${(UHIST.city_keys || []).map((k) => `<option value="${esc(k)}">${esc(UHIST.territories[k].label)}</option>`).join("")}
            </select>
          </div>
        </div>
        <div id="uh-scope-bar" style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;padding:7px 11px;margin-bottom:10px;border-radius:9px;background:var(--tealbg);border:1px solid var(--teal-border);font-size:12px;color:var(--teal-deep);"></div>
        <div class="cross-group" id="uh-bucket-pills" style="margin-bottom:12px;"></div>
        <div id="uh-chart-host"></div>
        <div class="grid-3" style="margin-top:12px;">
          ${UHIST.by_year.map((y) => `<div style="background:#f8fafb;border:1px solid var(--line);border-radius:10px;padding:9px 11px;">
            <div style="font-size:10.5px;font-weight:800;color:var(--teal);">AÑO ${y.anio} · n = ${fmtInt(y.total_deaths)}</div>
            <div style="font-size:12.5px;margin-top:3px;">Garbage Causa A → UCOD: <strong>${y.raw_a_garbage_pct}% → ${y.ucod_garbage_pct}%</strong></div>
            <div style="font-size:11.5px;color:var(--muted);">Dengue Raw A → UCOD: <strong>${fmtInt(y.dengue_raw_a)} → ${fmtInt(y.dengue_ucod)}</strong></div>
          </div>`).join("")}
        </div>
      </div>` : ""}

      ${UCOD ? `
      <div class="card">
        <div class="ctrl-row">
          <div>
            <h3 class="chart-title">Antes vs. Después: Causa A cruda → Causa Básica (UCOD OMS Vol. 2 · Dic. 1–22)</h3>
            <p class="chart-sub">Validación fuera de tiempo (<code>2017–2025 → 2026</code>, <code>${fmtInt(bm.test_mentions_total)}</code> menciones): <strong>${bm.coverage_pct}% cobertura</strong> · <strong>${bm.exact_3char_acc_on_covered_pct}% exactitud 3 dígitos</strong> · <strong>${bm.chapter_acc_on_covered_pct}% capítulo</strong>.</p>
          </div>
          <span class="badge b-blue">${fmtInt(bm.dictionary_expressions)} consenso + ${fmtInt(bm.agent_expressions)} Agente CIE-10</span>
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
                <td class="num" style="color:var(--muted);">${fmtInt(b.raw_a_2026)}</td>
                <td class="num">${fmtInt(b.ucod_2025)}</td>
                <td class="num"><strong>${fmtInt(b.ucod_2026)}</strong></td>
                <td class="num"><strong style="color:${b.ucod_delta >= 200 ? "var(--red)" : b.ucod_delta > 0 ? "var(--amber)" : "var(--teal)"};">${fmtSigned(b.ucod_delta)}</strong></td>
                <td class="num">${b.ucod_pct_change > 500 ? `${fmtInt(b.ucod_2025)}→${fmtInt(b.ucod_2026)}` : fmtPct(b.ucod_pct_change, 1)}</td>
                <td class="num"><strong>${b.share_excess_pct}%</strong></td>
              </tr>`).join("")}
            </tbody>
          </table>
        </div>
      </div>` : ""}`;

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
            const pctLbl = st.base < 1 && st.v26 > 0 ? `+${st.v26} casos` : st.pct > 500 ? `${Math.round(st.base)}→${st.v26}` : fmtPct(st.pct, 0);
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
        const pctTxt = curSt.base < 1 && curSt.v26 > 0 ? `+${curSt.v26}` : curSt.pct > 500 ? `${Math.round(curSt.base)}→${curSt.v26}` : fmtPct(curSt.pct, 1);
        scopeBar.innerHTML = `
          <div><strong>${esc(terr.label)}:</strong> ${esc(terr.desc)}</div>
          <div style="white-space:nowrap;">SE 48–51 (2026 vs. base 24–25): <strong>${fmtInt(curSt.v26)}</strong> vs. ${fmtInt(Math.round(curSt.base))} (<strong style="color:${curSt.pct >= 25 ? "var(--red)" : "var(--teal)"};">${pctTxt}</strong>)</div>`;
        renderUcodHistoryChart(document.getElementById("uh-chart-host"), UHIST.axes, curArr, `${terr.label} · ${curBucket}`);
      };

      OBS.selectUcodCause = (terrKey, bucket) => {
        if (terrKey && UHIST.territories[terrKey]) curTerr = terrKey;
        if (bucket && buckets.includes(bucket)) curBucket = bucket;
        drawUH();
      };

      const scannerHost = document.getElementById("sec-ucod-scanner-body");
      if (scannerHost && window.SinadefUcodScanner) {
        const cutLbl = OBS.DATA?.AN?.meta?.data_cut || "25 dic. 2026";
        OBS.ucodScannerCtrl = window.SinadefUcodScanner.mount(scannerHost, UHIST, {
          mode: "full",
          defaultTerritory: "COSTA_9",
          defaultWeeks: 4,
          cutLabel: cutLbl,
          onSelectCause: (tKey, bucket) => {
            OBS.selectUcodCause(tKey, bucket);
            document.getElementById("bloque-causas")?.scrollIntoView({ behavior: "smooth", block: "start" });
          },
        });
      }

      OBS.syncUcodTerritory = (terrKey, opts) => {
        if (UHIST.territories[terrKey]) {
          curTerr = terrKey;
          drawUH();
          if (OBS.ucodScannerCtrl && (opts?.forceScanner || terrKey !== "NACIONAL")) {
            OBS.ucodScannerCtrl.setTerritory(terrKey, opts?.winWeeks, opts?.viewName);
          }
        }
      };

      drawUH();
      host.querySelectorAll("[data-ut]").forEach((btn) =>
        btn.addEventListener("click", () => {
          curTerr = btn.dataset.ut;
          drawUH();
        })
      );
      regSel?.addEventListener("change", (e) => {
        if (e.target.value) {
          curTerr = e.target.value;
          drawUH();
        }
      });
      citySel?.addEventListener("change", (e) => {
        if (e.target.value) {
          curTerr = e.target.value;
          drawUH();
        }
      });
    }
  }

  /* ========================================================================= */
  /* 5. EXPLORAR: PCM A0–B3 & TOP 30 DISTRITOS                                 */
  /* ========================================================================= */
  function renderPcm(AUDIT, AN) {
    const host = document.getElementById("sec-pcm-body");
    if (!host) return;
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
              <p class="chart-sub">${au.distritos_con_datos || "—"}/${au.distritos_total || "—"} distritos · Últimas 12 sem.: <strong>${fmtInt(r12.observed)}</strong> obs. vs. ${fmtInt(r12.expected)} esp. (${fmtSigned(r12.excess)} · ${fmtPct(r12.p_score_pct, 1)} · Z=${r12.z_window})</p>
            </div>
            <div style="display:flex;gap:8px;align-items:center;">
              <div class="pill-group">
                ${["ALL", "EESS", "DOM"].map((lk) => `<button type="button" class="pill-btn ${lugar === lk ? "active" : ""}" data-plg="${lk}">${LUGAR_LABELS[lk]}</button>`).join("")}
              </div>
              ${flagBadge(r12.z_window)}
            </div>
          </div>
          <div id="pcm-chart-host"></div>
        </div>`;

      renderObservatoryChart(document.getElementById("pcm-chart-host"), hydrateSeries(item.series[lugar], ax24), {
        mode: "curve",
        period: 156,
        height: 250,
      });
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

  function renderDistritos(AN) {
    const host = document.getElementById("sec-distritos-body");
    if (!host) return;
    const lead = document.getElementById("dist-lead");
    if (lead) lead.innerHTML = `Ventana auditada: <strong>${esc(AN.meta.anomaly_window)}</strong> (12 semanas completas) frente a las mismas semanas ISO de 2024–2025.`;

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
                  <tr><th>Distrito (Región)</th><th>PCM</th><th class="num">Obs. 12s</th><th class="num">Exceso</th><th class="num">P-score</th><th class="num">% Dom.</th><th class="num">Z</th><th>Estado</th></tr>
                </thead>
                <tbody>
                  ${rows.map((r) => `<tr>
                    <td><strong>${esc(titleCaseTerr(r.dist))}</strong> <span style="color:var(--muted);font-size:11px;">(${esc(titleCaseTerr(r.dep))})</span></td>
                    <td><span class="badge b-gray">${esc(r.tipologia)}</span></td>
                    <td class="num">${fmtInt(r.obs)}</td>
                    <td class="num"><strong>${fmtSigned(r.excess)}</strong></td>
                    <td class="num">${fmtPct(r.p_score, 1)}</td>
                    <td class="num">${r.pct_dom}%</td>
                    <td class="num"><strong>${r.z_score}</strong></td>
                    <td>${flagBadge(r.z_score)}</td>
                  </tr>`).join("")}
                </tbody>
              </table>
            </div>
          </div>
          <div class="card">
            <h3 class="chart-title">Capítulos CIE-10 (Año en curso vs. año previo)</h3>
            <p class="chart-sub" style="margin-bottom:14px;">Registros con código CIE-10 válido en Causa A (84.9%).</p>
            ${AN.cie_compare.map((c) => {
              const w26 = Math.round((100 * c.n_2026) / cieMax);
              const col = c.delta_pct >= 8 ? "var(--red)" : c.delta_pct >= 3 ? "var(--amber)" : "var(--teal)";
              return `<div style="margin-bottom:11px;">
                <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:3px;">
                  <span><strong>${esc(c.label)}</strong></span>
                  <span style="color:${col};font-weight:800;">${fmtInt(c.n_2026)} (${fmtPct(c.delta_pct, 1)})</span>
                </div>
                <div class="bar-track"><div class="bar-fill" style="width:${w26}%;background:${col};"></div></div>
              </div>`;
            }).join("")}
          </div>
        </div>`;

      document.getElementById("dist-q")?.addEventListener("input", (e) => { q = e.target.value; draw(); });
      document.getElementById("dist-pcm")?.addEventListener("change", (e) => { pcmF = e.target.value; draw(); });
    }
    draw();
  }

  /* ========================================================================= */
  /* 6. METODOLOGÍA, AUDITORÍA, VIGILANCIA Y BIGQUERY                          */
  /* ========================================================================= */
  function renderMethodologyAccordion(AUDIT, AN) {
    const host = document.getElementById("sec-met-notes");
    if (!host) return;
    const sens = AN.baseline_sensitivity || [];
    const dlog = AUDIT.daily_log || [];
    host.innerHTML = `
      <div class="panel labeled">
        <details open>
          <summary>Modelo estadístico: línea esperada (post-DNIe), alertas e intervalos de incertidumbre</summary>
          <p><strong>Línea esperada:</strong> regresión <strong>Quasi-Poisson armónica (tipo Serfling)</strong> con 3 pares de Fourier (estacionalidad anual, semestral y cuatrimestral) entrenada estrictamente en el período <strong>post-DNIe consolidado (SE 18-2024 a SE 52-2025, 87 semanas consecutivas)</strong>. Se excluyen COVID 2020–2022, el quiebre DNIe de 2023 y las <strong>SE 01–17 de 2024</strong> (fase final de recuperación antes de generalizarse la firma digital DNIe; RM 099-2024/MINSA y <em>Vargas-Herrera et al., Rev Panam Salud Publica 2025</em>), lo que elimina el sesgo a la baja en verano y reduce la sobredispersión nacional <code>φ</code> de 8.4 a 3.3. <strong>Umbrales de alerta:</strong> bandas predictivas Quasi-Poisson con sobredispersión de Pearson (<code>χ²/gl</code>) al <strong>95% (ámbar)</strong> y <strong>99% (rojo)</strong> — no se usa el algoritmo de Farrington. Todos los excesos reportan su <strong>intervalo predictivo al 95%</strong> (método delta sobre varianza Poisson + incertidumbre de parámetros).</p>
        </details>
        <details open>
          <summary>Sensibilidad del exceso según la línea base elegida (post-DNIe vs. 2024–25 completo vs. 2018–19)</summary>
          <p>La tabla compara 5 especificaciones reales sobre la misma serie nacional. Excluir el bache pre-DNIe de enero–abril 2024 corrige los falsos excesos de verano sin alterar la magnitud de la crisis de diciembre 2026: la <strong>última semana supera +63% a +80%</strong> bajo todas las bases ajustadas por cobertura.</p>
          ${sens.length ? `
          <div class="tbl-wrap" style="margin-top:10px;">
            <table class="data-tbl">
              <thead>
                <tr>
                  <th>Línea base / especificación</th>
                  <th class="num">Últ. sem. (SE ${AN.national?.postcovid_24_25?.summary?.ALL?.last_week?.iso_week ?? 52}, prov.)</th>
                  <th class="num">Últimas 12 sem. (IC 95%)</th>
                  <th class="num">Año 2026</th>
                </tr>
              </thead>
              <tbody>
                ${sens.map((s) => `<tr>
                  <td><strong>${esc(s.label)}</strong><div style="font-size:11px;color:var(--muted);">${esc(s.note)}</div></td>
                  <td class="num"><strong>${fmtSigned(s.last_week.excess)}</strong> (${fmtPct(s.last_week.p_score_pct, 1)})</td>
                  <td class="num"><strong>${fmtSigned(s.recent_12w.excess)}</strong> (${fmtPct(s.recent_12w.p_score_pct, 1)})<div style="font-size:11px;color:var(--muted);">entre ${fmtSigned(s.recent_12w.excess_lo95)} y ${fmtSigned(s.recent_12w.excess_hi95)}</div></td>
                  <td class="num"><strong>${fmtSigned(s.ytd_2026.excess)}</strong> (${fmtPct(s.ytd_2026.p_score_pct, 1)})</td>
                </tr>`).join("")}
              </tbody>
            </table>
          </div>` : ""}
        </details>
        <details>
          <summary>Registro visible de cambios entre cortes diarios REUNIS y semanas provisionales</summary>
          <p>Las cifras del monitor pueden variar ligeramente entre cortes diarios (por ejemplo, el acumulado 2026 pasó de <code>+12,505</code> a <code>+12,496</code> al cerrarse el nuevo corte) porque SINADEF inserta defunciones con rezago y corrige registros históricos. Por ello distinguimos <strong>actualización del archivo (1 día)</strong> de <strong>rezago real de registro (mediana 2.0 días; hasta 13.4× mayor en rural B3)</strong> y marcamos las últimas 2 semanas como <strong>provisionales</strong>. Emparejamiento territorial PCM actual: <strong>${dlog[0]?.pct_ubigeo_matched_peru || 99.34}%</strong> (1,891 distritos).</p>
          ${dlog.length ? `
          <div class="tbl-wrap" style="margin-top:10px;">
            <table class="data-tbl">
              <thead><tr><th>Fecha de corte</th><th>Archivo fuente</th><th class="num">Registros</th><th>Fecha máx.</th><th class="num">% PCM</th><th class="num">% CIE-10 A</th></tr></thead>
              <tbody>
                ${dlog.slice(0, 8).map((l) => `<tr>
                  <td><strong>${esc(l.snapshot_date)}</strong></td>
                  <td><code>${esc(l.source_filename)}</code></td>
                  <td class="num">${fmtInt(l.raw_row_count)}</td>
                  <td>${esc(l.max_fecha_defuncion)}</td>
                  <td class="num">${l.pct_ubigeo_matched_peru}%</td>
                  <td class="num">${l.pct_cie10_a_valid}%</td>
                </tr>`).join("")}
              </tbody>
            </table>
          </div>` : ""}
        </details>
        <details>
          <summary>Llave inmutable entity_key y codificación CIE-10 OMS Vol. 2 (UCOD)</summary>
          <p>Al comparar cortes consecutivos de REUNIS se comprobó que la columna <code>N</code> se renumera cada vez que se insertan defunciones extemporáneas (309,154 filas corridas en 24h). El pipeline usa la llave inmutable <code>entity_key = SHA256(fecha|sexo|edad|ubigeo_dom|lugar) + '#' + rank</code>. Para causas de muerte, el motor abierto normaliza siglas peruanas, recupera el 85.2% de menciones sin código y aplica reglas OMS Vol. 2 para seleccionar la Causa Básica (UCOD).</p>
        </details>
      </div>`;
  }

  function renderAuditoria(AUDIT, DIFF) {
    const host = document.getElementById("sec-auditoria-body");
    if (!host) return;
    const maxY = Math.max(...AUDIT.by_year.map((y) => y.n), 1);

    const yrBars = AUDIT.by_year
      .map((y) => {
        const pct = Math.round((100 * y.n) / maxY);
        const col = y.year === 2020 || y.year === 2021 ? "var(--red)" : y.year === 2023 ? "var(--amber)" : y.year >= 2024 ? "var(--teal)" : "#788891";
        const tag = y.year === 2020 || y.year === 2021 ? "COVID" : y.year === 2023 ? "Caída DNIe (−24.5%)" : y.year === 2026 ? "En curso" : "";
        return `<div class="bar-row" style="grid-template-columns:52px minmax(0,1fr) 155px;">
          <strong>${y.year}</strong>
          <div class="bar-track" style="height:12px;"><div class="bar-fill" style="width:${pct}%;background:${col};"></div></div>
          <div style="font-size:12px;text-align:right;"><strong>${fmtInt(y.n)}</strong> <span style="color:var(--muted);font-size:10.5px;">${tag}</span></div>
        </div>`;
      })
      .join("");

    const fieldBars = AUDIT.field_audit
      .map((f) => {
        const col = f.complete_pct >= 98 ? "var(--teal)" : f.complete_pct >= 80 ? "var(--amber)" : "var(--red)";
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
      <div class="card" style="border-top:4px solid var(--teal);">
        <div class="ctrl-row">
          <div>
            <h3 class="chart-title">Auditoría viva día a día: llave inmutable <code>entity_key</code></h3>
            <p class="chart-sub">Comparación entre cortes consecutivos de REUNIS (<code>24 → 25 dic. 2026</code>): se demostró que <code>N</code> se renumera al insertarse registros extemporáneos.</p>
          </div>
          <span class="badge b-teal">SCD-2 · BigQuery + DuckDB</span>
        </div>
        <div class="grid-4" style="margin-bottom:10px;">
          <div style="background:#f8fafb;border:1px solid var(--line);border-radius:10px;padding:9px 11px;">
            <div style="font-size:10px;font-weight:800;color:var(--red);text-transform:uppercase;">Renumeración de N en 24h</div>
            <div style="font-size:19px;font-weight:800;color:var(--red);">309,154 filas</div>
            <div style="font-size:11px;color:var(--muted);">Mismas personas corridas</div>
          </div>
          <div style="background:#f8fafb;border:1px solid var(--line);border-radius:10px;padding:9px 11px;">
            <div style="font-size:10px;font-weight:800;color:var(--teal);text-transform:uppercase;">Altas reales (25 dic.)</div>
            <div style="font-size:19px;font-weight:800;color:var(--teal);">1,365 NEW</div>
            <div style="font-size:11px;color:var(--muted);">910 de 2026 · mediana 2.0d</div>
          </div>
          <div style="background:#f8fafb;border:1px solid var(--line);border-radius:10px;padding:9px 11px;">
            <div style="font-size:10px;font-weight:800;color:var(--amber);text-transform:uppercase;">Mutaciones reales</div>
            <div style="font-size:19px;font-weight:800;color:var(--amber);">343 MUTATED</div>
            <div style="font-size:11px;color:var(--muted);">Elimina 99.9% falsos cambios</div>
          </div>
          <div style="background:#f8fafb;border:1px solid var(--line);border-radius:10px;padding:9px 11px;">
            <div style="font-size:10px;font-weight:800;color:var(--ink);text-transform:uppercase;">Desaparecidos (25 dic.)</div>
            <div style="font-size:19px;font-weight:800;color:var(--ink);">459 DISAPP.</div>
            <div style="font-size:11px;color:var(--muted);">6 de 2026 + 453 históricos</div>
          </div>
        </div>
        <p style="font-size:12px;color:var(--ink-soft);">
          <strong>Ejemplo real detectado:</strong> un registro histórico de 2017 en Amazonas cambió de <code>I99X (FALLA MULTIORGANICA)</code> a <code>F523 (DISFUNCIÓN ORGÁSMICA)</code> — corrupción en origen solo visible con snapshots inmutables.
        </p>
      </div>

      <div class="flag-grid">
        ${AUDIT.red_flags.map((rf) => `<article class="flag-card sev-${esc(rf.severity)}">
          <span class="badge ${rf.severity === "CRITICO" ? "b-red" : rf.severity === "ALTO" ? "b-amber" : "b-blue"}">${esc(rf.severity)}</span>
          <div class="flag-title">${esc(rf.title)}</div>
          <p class="flag-detail">${esc(rf.detail)}</p>
        </article>`).join("")}
      </div>

      <div class="grid-2">
        <div class="card">
          <h3 class="chart-title">Volumen anual SINADEF (2017–2026)</h3>
          <p class="chart-sub" style="margin-bottom:14px;">Ramp-up 2017–18, choque COVID 2020–21 y quiebre DNIe en 2023.</p>
          ${yrBars}
        </div>
        <div class="card">
          <h3 class="chart-title">Completitud por campo (n = ${fmtInt(AUDIT.overview.total_rows)})</h3>
          <p class="chart-sub" style="margin-bottom:14px;">Porcentaje de registros válidos por variable.</p>
          ${fieldBars}
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <h3 class="chart-title">Pulso diario reciente (últimos 60 días)</h3>
          <p class="chart-sub" style="margin-bottom:10px;">Promedio días −60 a −20: <strong>${AUDIT.tail_truncation.ref_daily_mean_days_60_20}/día</strong> · Últimos 14 días: <strong>${AUDIT.tail_truncation.last_14_daily_mean}/día</strong> (${fmtPct(AUDIT.tail_truncation.tail_drop_pct, 1)}).</p>
          <svg viewBox="0 0 ${tw} ${th}" class="chart-svg" aria-label="Curva diaria de los últimos 60 días">
            <line x1="${tpl}" x2="${tw - tpr}" y1="${refY.toFixed(1)}" y2="${refY.toFixed(1)}" stroke="#177b75" stroke-dasharray="4,3" stroke-width="1.3" />
            <polyline fill="none" stroke="#152c38" stroke-width="2" points="${tPts}" />
            <text x="${tpl - 5}" y="${(tpt + 5).toFixed(1)}" text-anchor="end" font-size="9.5" fill="#61717a">${fmtInt(tMax)}</text>
            <text x="${tpl - 5}" y="${(tpt + tch).toFixed(1)}" text-anchor="end" font-size="9.5" fill="#61717a">0</text>
            <text x="${tpl}" y="${th - 6}" font-size="9.5" fill="#61717a">${tail[0]?.date || ""}</text>
            <text x="${tw - tpr}" y="${th - 6}" text-anchor="end" font-size="9.5" font-weight="700" fill="#b83f40">${tail[tail.length - 1]?.date || ""}</text>
          </svg>
        </div>
        <div class="card">
          <h3 class="chart-title">Puente geográfico RENIEC → INEI → Tipología PCM</h3>
          <p class="chart-sub" style="margin-bottom:10px;">Emparejamiento automatizado entre UBIGEO RENIEC y los 1,891 distritos PCM.</p>
          <div class="tbl-wrap">
            <table class="data-tbl">
              <thead><tr><th>Método</th><th class="num">Registros</th><th class="num">%</th></tr></thead>
              <tbody>
                ${AUDIT.geo_match.map((g) => `<tr><td><code>${esc(g.method)}</code></td><td class="num">${fmtInt(g.n)}</td><td class="num"><strong>${g.pct}%</strong></td></tr>`).join("")}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      ${DIFF ? `
      <div class="card" style="border-top:4px solid var(--nav);">
        <div class="ctrl-row">
          <div>
            <h3 class="chart-title">Prueba empírica multi-corte: 22 dic. 2025 vs. 24 dic. 2026</h3>
            <p class="chart-sub">Ventana compartida (${esc(DIFF.meta.shared_window)}): <strong>${fmtInt(DIFF.summary.n_cut_2025)}</strong> vs. <strong>${fmtInt(DIFF.summary.n_cut_2026)}</strong> registros (neto <strong>${fmtSigned(DIFF.summary.net_delta)}</strong> · <strong>${fmtInt(DIFF.summary.mutated_clinical_fields)}</strong> mutaciones clínicas).</p>
          </div>
          <span class="badge b-red">Evidencia multi-corte</span>
        </div>
        <div class="grid-2">
          <div>
            <div style="font-size:12px;font-weight:800;margin-bottom:8px;">Rezago real en 2025 (crecimiento 1 año después)</div>
            ${DIFF.months_2025.slice(-6).map((m) => {
              const w = Math.min(100, Math.round((m.lag_growth_pct / 8.0) * 100));
              const col = m.lag_growth_pct >= 5 ? "var(--red)" : m.lag_growth_pct >= 1.8 ? "var(--amber)" : "var(--teal)";
              return `<div class="bar-row" style="grid-template-columns:72px minmax(0,1fr) 115px;">
                <strong>2025-${String(m.month).padStart(2, "0")}</strong>
                <div class="bar-track"><div class="bar-fill" style="width:${w}%;background:${col};"></div></div>
                <span style="text-align:right;font-size:12px;"><strong style="color:${col};">+${m.lag_growth_pct}%</strong> (${fmtSigned(m.net_added)})</span>
              </div>`;
            }).join("")}
          </div>
          <div>
            <div style="font-size:12px;font-weight:800;margin-bottom:8px;">Gradiente urbano-rural del rezago tardío por PCM</div>
            ${DIFF.by_pcm.map((p) => {
              const w = Math.min(100, Math.round((p.late_pct / 1.15) * 100));
              const col = p.late_pct >= 0.7 ? "var(--red)" : p.late_pct >= 0.3 ? "var(--amber)" : "var(--teal)";
              return `<div class="bar-row" style="grid-template-columns:50px minmax(0,1fr) 118px;">
                <strong>${esc(p.tipologia)}</strong>
                <div class="bar-track"><div class="bar-fill" style="width:${w}%;background:${col};"></div></div>
                <span style="text-align:right;font-size:12px;"><strong style="color:${col};">${p.late_pct}%</strong> (${fmtInt(p.late_appeared)})</span>
              </div>`;
            }).join("")}
          </div>
        </div>
      </div>` : ""}`;
  }

  function renderVigilanciaEssay() {
    const host = document.getElementById("sec-vigilancia-essay");
    if (!host) return;
    host.innerHTML = `
      <div class="story-hero">
        <div style="font-size:11px;font-weight:800;letter-spacing:0.1em;text-transform:uppercase;color:#ffa989;">Inteligencia sanitaria · Vigilancia de mortalidad en tiempo real</div>
        <h2>¿Por qué el Perú necesita un detector permanente de exceso de mortalidad?</h2>
        <p>
          La vigilancia tradicional por enfermedad depende de pruebas diagnósticas y notificaciones específicas. Frente a amenazas sin diagnóstico explícito —olas de calor nocturno, brotes virales no testeados o saturación hospitalaria—, <strong>un detector de exceso de mortalidad es agnóstico al diagnóstico</strong>: enciende la alerta en 48–72 horas y orienta decisiones presupuestales y clínicas.
        </p>
      </div>
      <div class="card">
        <h3 class="chart-title">Protocolo Operativo de Alertas (Verde / Ámbar / Rojo)</h3>
        <p class="chart-sub" style="margin-bottom:12px;">Cómo convertir señales estadísticas del observatorio en decisiones para CDC/MINSA, DIRIS/GORE, EsSalud y MEF.</p>
        <div class="tbl-wrap">
          <table class="data-tbl">
            <thead><tr><th>Nivel</th><th>Umbral</th><th>Verificación obligatoria (24–48h)</th><th>Respuesta operativa</th></tr></thead>
            <tbody>
              <tr>
                <td><span class="badge b-teal">VERDE · Basal</span></td>
                <td><code>Z &lt; 1.96</code></td>
                <td>Control de rezago urbano-rural y calidad CIE-10.</td>
                <td>Vigilancia rutinaria y calibración de línea base.</td>
              </tr>
              <tr>
                <td><span class="badge b-amber">ÁMBAR · Alerta 95%</span></td>
                <td><code>1.96 ≤ Z &lt; 2.58</code></td>
                <td>Control negativo (violentas vs. naturales) + cruce por edad, sexo, lugar y UCOD.</td>
                <td>Muestreo viral dirigido (INS), alerta a emergencias DIRIS/EsSalud y SENAMHI.</td>
              </tr>
              <tr>
                <td><span class="badge b-red">ROJO · Anomalía 99%</span></td>
                <td><code>Z ≥ 2.58</code></td>
                <td>Atribución rápida en 48h por territorio y grupo etario.</td>
                <td><strong>Sala de crisis MINSA–EsSalud–GORE–MEF:</strong> triaje diferenciado, protección a mayores de 60+ y reasignación presupuestal por resultado.</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>`;
  }

  function renderBigQuery(AUDIT) {
    const host = document.getElementById("sec-bigquery-body");
    if (!host) return;
    const log = AUDIT.daily_log[0] || {};
    host.innerHTML = `
      <div class="bq-flow">
        <div class="bq-step"><div class="bq-num">Paso 01 · Captura diaria</div><h3 class="bq-h">REUNIS → BigQuery</h3><p class="bq-p">Descarga el ZIP oficial de <code>files.minsa.gob.pe</code> (37 cols, 1d rezago), calcula <code>entity_key</code> y carga la partición diaria en <code>raw_sinadef_snapshots</code>.</p></div>
        <div class="bq-step"><div class="bq-num">Paso 02 · Puente PCM</div><h3 class="bq-h">RENIEC → INEI → PCM</h3><p class="bq-p">Cruza los 6 dígitos RENIEC con los 1,891 distritos oficiales y separa <code>LIMA METROPOLITANA</code> (43 dist. / 4 DIRIS) de <code>LIMA PROVINCIAS</code>.</p></div>
        <div class="bq-step"><div class="bq-num">Paso 03 · MERGE SCD-2</div><h3 class="bq-h">Desaparecidos y rezagos</h3><p class="bq-p"><code>sinadef_consolidado</code> registra <code>NEW</code>, <code>DISAPPEARED</code>, <code>REAPPEARED</code> y <code>MUTATED</code> sin sobreescribir el histórico.</p></div>
        <div class="bq-step"><div class="bq-num">Paso 04 · Observatorio</div><h3 class="bq-h">Alertas y Causa Básica</h3><p class="bq-p">Recalcula el modelo Quasi-Poisson armónico (tipo Serfling) y actualiza <code>sinadef_ucod_2024_2026</code> y los JSON del monitor público.</p></div>
      </div>
      <div class="grid-2">
        <div class="bq-step">
          <div class="bq-num">Reproducción local / GCP</div>
          <pre class="bq-code"># 1. Ingesta diaria + MERGE SCD-2
python src/daily_sinadef_job.py --project TU_PROYECTO_GCP

# 2. Tabla curada CIE-10 OMS Vol. 2 (UCOD)
python src/build_ucod_2024_2026.py --target bigquery --project TU_PROYECTO_GCP</pre>
        </div>
        <div class="bq-step">
          <div class="bq-num">Última corrida registrada (sinadef_daily_audit_log)</div>
          <ul style="margin:8px 0 0;padding-left:18px;font-size:12.5px;line-height:1.68;color:rgba(244,251,251,0.88);">
            <li>Snapshot: <strong>${esc(log.snapshot_date)}</strong> (<code>${esc(log.source_filename)}</code>)</li>
            <li>Registros crudos: <strong>${fmtInt(log.raw_row_count)}</strong> · Fecha máxima: <strong>${esc(log.max_fecha_defuncion)}</strong></li>
            <li>Emparejamiento PCM (Perú): <strong>${log.pct_ubigeo_matched_peru}%</strong> · CIE-10 A válido: <strong>${log.pct_cie10_a_valid}%</strong></li>
          </ul>
        </div>
      </div>`;
  }

  /* ========================================================================= */
  /* 6B. NOTA DE POLÍTICA (EPISODIO DIC 2026 · 3 OLAS, PRUEBAS Y RUTAS)        */
  /* ========================================================================= */
  function pnSvgTwoLayer() {
    return `<svg viewBox="0 0 960 198" style="width:100%;height:auto;display:block;" role="img" aria-label="Modelo explicativo de dos capas">
      <defs>
        <linearGradient id="pnFloor" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#e59866"/><stop offset="100%" stop-color="#d97736"/></linearGradient>
        <linearGradient id="pnAmp" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#901031"/><stop offset="100%" stop-color="#6b0a24"/></linearGradient>
      </defs>
      <line x1="176" y1="24" x2="176" y2="154" stroke="#a8a29e" stroke-width="1.3" stroke-dasharray="3,3"/>
      <text x="176" y="16" text-anchor="middle" font-size="10.2" font-weight="700" fill="#78716c">0% (Esperado 2024–25)</text>
      <text x="378" y="16" text-anchor="middle" font-size="10" fill="#a8a29e">+35%</text>
      <text x="578" y="16" text-anchor="middle" font-size="10" fill="#a8a29e">+70%</text>
      <line x1="378" y1="22" x2="378" y2="154" stroke="#f0e7e9" stroke-width="1"/>
      <line x1="578" y1="22" x2="578" y2="154" stroke="#f0e7e9" stroke-width="1"/>
      <text x="164" y="50" text-anchor="end" font-size="11.8" font-weight="700" fill="#44403c">Distritos Bajo-DGE</text>
      <text x="164" y="65" text-anchor="end" font-size="10.2" fill="#78716c">(0–65 casos SE 44–49)</text>
      <rect x="176" y="34" width="204" height="35" rx="6" fill="url(#pnFloor)"/>
      <text x="278" y="56" text-anchor="middle" font-size="12" font-weight="800" fill="#fff">CAPA 1 · +34% a +46%</text>
      <text x="392" y="49" font-size="11.3" font-weight="700" fill="#9a3412">Piso común metropolitano</text>
      <text x="392" y="64" font-size="10.5" fill="#57534e">Noches tropicales 24–25 °C (+7 °C) + ola Influenza B/A (OPS)</text>
      <text x="164" y="114" text-anchor="end" font-size="11.8" font-weight="700" fill="#901031">Distritos Alto-DGE</text>
      <text x="164" y="129" text-anchor="end" font-size="10.2" fill="#78716c">(Lima Norte, SJM, Miraflores)</text>
      <rect x="176" y="98" width="204" height="36" rx="6" fill="url(#pnFloor)" opacity="0.92"/>
      <text x="278" y="120" text-anchor="middle" font-size="11.3" font-weight="700" fill="#fff">Capa 1 (~+38%)</text>
      <rect x="383" y="98" width="174" height="36" rx="6" fill="url(#pnAmp)"/>
      <text x="470" y="120" text-anchor="middle" font-size="11.8" font-weight="800" fill="#fff">CAPA 2 · +26 a +34 pp</text>
      <text x="568" y="112" font-size="11.8" font-weight="800" fill="#901031">= +61% a +80% (80+: +85%)</text>
      <text x="568" y="128" font-size="10.5" fill="#57534e">Dengue (DENV-3) + calor + gripe descompensando crónicas en 60+/80+</text>
      <rect x="12" y="162" width="936" height="28" rx="6" fill="#faf2f4" stroke="#ead8dc"/>
      <text x="24" y="180" font-size="11" font-weight="700" fill="#901031">Clave causal:</text>
      <text x="102" y="180" font-size="11" fill="#44403c">La Capa 2 se replica en MINSA (+32 pp), EsSalud (+33 pp), Clínicas Privadas (+55 pp) y Domicilio 80+ (+22 pp), y fue nula en el dengue sin calor extremo de 2024.</text>
    </svg>`;
  }

  function pnSvgMiniWave(c, color, yMax) {
    const W = 340, H = 132, pl = 34, pr = 14, pt = 10, pb = 22;
    const cw = W - pl - pr, ch = H - pt - pb, yMin = -20;
    const xs = (i) => pl + (i / 12) * cw;
    const ys = (v) => pt + ch - ((Math.max(yMin, Math.min(yMax, v)) - yMin) / (yMax - yMin)) * ch;
    let grid = "";
    [0, 50, 100, 150].forEach((gv) => {
      if (gv <= yMax) {
        const y = ys(gv);
        grid += `<line x1="${pl}" x2="${W - pr}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="${gv === 0 ? "#a8a29e" : "#efe6e8"}" stroke-width="${gv === 0 ? 1.1 : 0.7}"/>`;
        grid += `<text x="${pl - 4}" y="${(y + 3).toFixed(1)}" text-anchor="end" font-size="8.6" fill="#78716c">${gv >= 0 ? "+" : ""}${gv}%</text>`;
      }
    });
    const vec = c.mean_weekly_ps || [];
    const pts = vec.map((v, i) => `${xs(i).toFixed(1)},${ys(v).toFixed(1)}`).join(" ");
    const p51x = xs(11), p51y = ys(vec[11] ?? 0);
    const p52x = xs(12), p52y = ys(c.ps_se52_4d ?? 0);
    const xticks = [[0, "S40"], [4, "S44"], [7, "S47"], [10, "S50"], [11, "S51"], [12, "S52*"]]
      .map(([i, l]) => `<text x="${xs(i).toFixed(1)}" y="${H - 6}" text-anchor="middle" font-size="8.5" font-weight="${i >= 11 ? 800 : 600}" fill="${i >= 11 ? "#901031" : "#78716c"}">${l}</text>`)
      .join("");
    return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;">
      ${grid}
      <polyline fill="none" stroke="${color}" stroke-width="2.6" stroke-linejoin="round" points="${pts}"/>
      <line x1="${p51x.toFixed(1)}" y1="${p51y.toFixed(1)}" x2="${p52x.toFixed(1)}" y2="${p52y.toFixed(1)}" stroke="${color}" stroke-width="2.1" stroke-dasharray="4,3"/>
      <circle cx="${p51x.toFixed(1)}" cy="${p51y.toFixed(1)}" r="3.2" fill="${color}" stroke="#fff" stroke-width="1"/>
      <circle cx="${p52x.toFixed(1)}" cy="${p52y.toFixed(1)}" r="3.4" fill="#fff" stroke="${color}" stroke-width="1.8"/>
      ${xticks}
    </svg>`;
  }

  function pnSvgPairedBars(rows, hiLabel, loLabel, xMax, subFn) {
    const rowH = 44, topP = 28, botP = 12, W = 580, pl = 150, pr = 116, cw = W - pl - pr, xMin = -10;
    const H = topP + rows.length * rowH + botP;
    const xs = (v) => pl + ((Math.max(xMin, Math.min(xMax, v)) - xMin) / (xMax - xMin)) * cw;
    const x0 = xs(0);
    const ticks = xMax <= 100 ? [0, 25, 50, 75, 100] : [0, 30, 60, 90, 120];
    const grid = ticks
      .filter((t) => t <= xMax)
      .map((t) => {
        const tx = xs(t);
        return `<line x1="${tx.toFixed(1)}" y1="${topP - 5}" x2="${tx.toFixed(1)}" y2="${H - botP}" stroke="${t === 0 ? "#a8a29e" : "#efe6e8"}" stroke-width="${t === 0 ? 1.2 : 0.8}"/>
                <text x="${tx.toFixed(1)}" y="${topP - 9}" text-anchor="middle" font-size="9" fill="#78716c">${t >= 0 ? "+" : ""}${t}%</text>`;
      })
      .join("");
    const pillX = W - 74;
    const bars = rows
      .map((r, i) => {
        const y = topP + i * rowH + 5;
        const vh = Number(r.ps_hi), vl = Number(r.ps_lo), dl = Number(r.delta_pp);
        const h1 = vh >= 0 ? x0 : xs(vh), h2 = vh >= 0 ? xs(vh) : x0;
        const l1 = vl >= 0 ? x0 : xs(vl), l2 = vl >= 0 ? xs(vl) : x0;
        const dCol = dl >= 20 ? "#901031" : dl >= 10 ? "#9a3412" : "#78716c";
        const dBg = dl >= 20 ? "#fde8ed" : dl >= 10 ? "#fef3c7" : "#f5f0f1";
        const sub = subFn ? subFn(r) : "";
        return `
          <text x="${pl - 8}" y="${y + 13}" text-anchor="end" font-size="11" font-weight="700" fill="#1c1917">${esc(r.label)}</text>
          ${sub ? `<text x="${pl - 8}" y="${y + 26}" text-anchor="end" font-size="9.2" fill="#78716c">${esc(sub)}</text>` : ""}
          <rect x="${h1.toFixed(1)}" y="${y + 2}" width="${Math.max(2, h2 - h1).toFixed(1)}" height="11" rx="2.5" fill="#901031"/>
          <text x="${(Math.max(h2, x0) + 4).toFixed(1)}" y="${y + 11}" font-size="9.6" font-weight="800" fill="#901031">${fmtPct(vh, 1)}</text>
          <rect x="${l1.toFixed(1)}" y="${y + 16}" width="${Math.max(2, l2 - l1).toFixed(1)}" height="10" rx="2.5" fill="#b9a9ac"/>
          <text x="${(Math.max(l2, x0) + 4).toFixed(1)}" y="${y + 24.5}" font-size="9.2" font-weight="600" fill="#57534e">${fmtPct(vl, 1)}</text>
          <rect x="${pillX}" y="${y + 6}" width="66" height="18" rx="9" fill="${dBg}"/>
          <text x="${pillX + 33}" y="${y + 18}" text-anchor="middle" font-size="9.5" font-weight="800" fill="${dCol}">${dl >= 0 ? "+" : ""}${dl.toFixed(1)} pp</text>`;
      })
      .join("");
    const legend = `
      <rect x="${pl}" y="2" width="9" height="7" rx="2" fill="#901031"/><text x="${pl + 13}" y="9" font-size="9.5" font-weight="700" fill="#901031">${esc(hiLabel)}</text>
      <rect x="${pl + 148}" y="2" width="9" height="7" rx="2" fill="#b9a9ac"/><text x="${pl + 161}" y="9" font-size="9.5" font-weight="600" fill="#57534e">${esc(loLabel)}</text>
      <text x="${pillX + 33}" y="9" text-anchor="middle" font-size="9" font-weight="700" fill="#78716c">BRECHA Δ</text>`;
    return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;">${legend}${grid}${bars}</svg>`;
  }

  function pnSvgNat2024vs2026(rec) {
    const items = [
      ["Total natural", rec.m24_all, rec.d26_all],
      ["Edad 80+ años", rec.m24_80p, rec.d26_80p],
      ["Cardiovascular", rec.m24_card, rec.d26_card],
      ["Diabetes / Renal", rec.m24_diab, rec.d26_diab],
      ["Neumonía / IRA", rec.m24_pneu, rec.d26_pneu],
    ];
    const W = 560, H = 232, pl = 122, pr = 48, pt = 34, pb = 18, cw = W - pl - pr, xMin = -15, xMax = 105;
    const xs = (v) => pl + ((Math.max(xMin, Math.min(xMax, v)) - xMin) / (xMax - xMin)) * cw;
    const x0 = xs(0);
    const grid = [0, 25, 50, 75, 100]
      .map((t) => `<line x1="${xs(t).toFixed(1)}" y1="${pt - 4}" x2="${xs(t).toFixed(1)}" y2="${H - pb}" stroke="${t === 0 ? "#78716c" : "#efe6e8"}" stroke-width="${t === 0 ? 1.2 : 0.8}"/>
                   <text x="${xs(t).toFixed(1)}" y="${H - 4}" text-anchor="middle" font-size="9" fill="#78716c">${t >= 0 ? "+" : ""}${t}%</text>`)
      .join("");
    const bars = items
      .map(([lbl, v24, v26], i) => {
        const y = pt + i * 36 + 3;
        const a1 = v24 >= 0 ? x0 : xs(v24), a2 = v24 >= 0 ? xs(v24) : x0;
        const b1 = v26 >= 0 ? x0 : xs(v26), b2 = v26 >= 0 ? xs(v26) : x0;
        return `
          <text x="${pl - 8}" y="${y + 17}" text-anchor="end" font-size="11" font-weight="700" fill="#1c1917">${lbl}</text>
          <rect x="${a1.toFixed(1)}" y="${y + 2}" width="${Math.max(2.5, a2 - a1).toFixed(1)}" height="10.5" rx="2.5" fill="#0f766e"/>
          <text x="${(v24 >= 0 ? a2 + 4 : a1 - 4).toFixed(1)}" y="${y + 10.5}" text-anchor="${v24 >= 0 ? "start" : "end"}" font-size="9.5" font-weight="700" fill="#0f766e">${fmtPct(v24, 1)}</text>
          <rect x="${b1.toFixed(1)}" y="${y + 15}" width="${Math.max(2.5, b2 - b1).toFixed(1)}" height="11.5" rx="2.5" fill="#901031"/>
          <text x="${(b2 + 4).toFixed(1)}" y="${y + 24}" font-size="9.8" font-weight="800" fill="#901031">${fmtPct(v26, 1)}</text>`;
      })
      .join("");
    const legend = `
      <rect x="${pl}" y="6" width="9" height="7" rx="2" fill="#0f766e"/>
      <text x="${pl + 13}" y="13" font-size="9.6" font-weight="700" fill="#0f766e">Mega-brote 2024 (SE 10–17 · ${rec.m24_deng} muertes UCOD dengue)</text>
      <rect x="${pl}" y="18" width="9" height="7" rx="2" fill="#901031"/>
      <text x="${pl + 13}" y="25" font-size="9.6" font-weight="700" fill="#901031">Dic 2026 (SE 48–51 · ${rec.d26_deng} muertes UCOD dengue + calor + gripe)</text>`;
    return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;">${legend}${grid}${bars}</svg>`;
  }

  function renderPolicyNote(AN, AUDIT, PNOTE) {
    const host = document.getElementById("sec-policy-note-body");
    if (!host) return;
    if (!PNOTE || !AN) {
      host.innerHTML = `<div class="loading-box">Nota de política no disponible temporalmente.</div>`;
      return;
    }

    const cutDate = fmtDateShort(AUDIT?.overview?.max_fecha || AN.meta.max_fecha_raw);
    const natAll = AN.national.postcovid_24_25.summary.ALL;
    const lw = natAll.last_week;
    const r12 = natAll.recent_12w;
    const dp = AN.daily_pulse;
    const dpNat = dp?.series?.["NAT:ALL"];
    const dpLima = dp?.series?.["REG:LIMA METROPOLITANA"];

    const stMap = Object.fromEntries((PNOTE.strata || []).map((s) => [s.tag, s]));
    const instMap = Object.fromEntries((PNOTE.institutions || []).map((x) => [x.label, x]));
    const limaNat = (PNOTE.nat_exp || []).find((r) => r.region.toLowerCase().includes("lima")) || PNOTE.nat_exp[0];
    const olsTot = (PNOTE.ols || []).find((r) => r.target.includes("Total")) || PNOTE.ols[0];
    const ageCauseRows = ["6_59", "60_79", "80p", "pneu", "card", "diab", "seps"].map((k) => stMap[k]).filter(Boolean);

    let waveScale = "lima"; // lima | prov

    function renderWaveCards() {
      const blk = waveScale === "lima" ? PNOTE.waves_lima : PNOTE.waves_prov;
      const yMax = waveScale === "lima" ? 150 : 200;
      const colors = ["#901031", "#b45309", "#0f766e"];
      return `<div class="pn-waves-grid">
        ${blk.clusters
          .map((c, idx) => {
            const col = colors[idx % colors.length];
            const isW3 = waveScale === "lima" && c.cluster === 3;
            return `<article class="pn-wave-card" style="border-top:4px solid ${col};">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
                <span class="pn-kicker" style="color:${col};">${waveScale === "lima" ? "Oleada" : "Ola"} ${c.cluster} · n=${c.n_units} · ${fmtSigned(c.exc_12w_total)} (12s)</span>
                ${isW3 ? `<span class="badge b-red">DESPEGUE EN NAVIDAD S52*</span>` : ""}
              </div>
              <h3>${esc(c.title)}</h3>
              <div class="pn-wave-meta">S47–49: <b>${fmtPct(c.ps_late_nov, 1)}</b> → S50–51: <b style="color:${col};">${fmtPct(c.ps_mid_dec, 1)}</b> → S52* (4d): <b style="color:#901031;">${fmtPct(c.ps_se52_4d, 1)}</b></div>
              ${pnSvgMiniWave(c, col, yMax)}
              <div class="pn-wave-list">
                ${(c.top_members || [])
                  .slice(0, 6)
                  .map((m) => `<span class="pn-chip">${esc(titleCaseTerr(m.name))} <b>${fmtPct(m.ps_se52_4d, 0)}</b></span>`)
                  .join("")}
              </div>
            </article>`;
          })
          .join("")}
      </div>`;
    }

    host.innerHTML = `
      <article class="pn-hero">
        <div class="pn-top-bar">
          <span class="pn-kicker">NOTA DE POLÍTICA · EPISODIO DICIEMBRE 2026 · CORTE ${esc(cutDate.toUpperCase())}</span>
          <div class="pn-actions">
            <button type="button" class="btn" id="pn-btn-copy">Copiar enlace (#nota-politica)</button>
            <button type="button" class="btn" id="pn-btn-print">Imprimir / PDF</button>
            <button type="button" class="btn primary" id="pn-btn-daily">Ver Pulso diario en vivo →</button>
          </div>
        </div>
        <h1>¿Por qué están muriendo más adultos mayores en diciembre y qué podemos hacer esta semana?</h1>
        <div class="pn-salute">Carta abierta a los miembros del Ejecutivo (Presidencia, PCM, MINSA, INS, EsSalud y MEF)</div>
        <p class="pn-prose">
          En las últimas 12 semanas completas (al ${fmtDateShort(AN.meta.last_complete_sunday)}) han fallecido en el Perú <strong>${fmtInt(r12.excess)} personas más de lo esperado</strong> según el SINADEF, y la curva sigue acelerando: en la última semana cerrada (SE ${lw?.iso_week ?? 51}, <em>provisional</em>) el exceso nacional llegó a <strong>${fmtPct(lw?.p_score_pct, 1)} (${fmtSigned(lw?.excess)} defunciones)</strong>.
          ${dp && dp.open_week_days > 0 && dpNat ? `Más aún, el <strong>Pulso diario</strong> de la semana en curso (SE ${dp.open_iso_week}, ${dp.open_week_days} de 7 días al ${cutDate}) ya suma <strong>${fmtInt(dpNat.open_obs)} defunciones</strong> —superando en cinco días el total esperado para siete (${fmtInt(dpNat.open_exp7)})— con una media móvil de <strong>${fmtPct(dpNat.ma7_pct, 1)}</strong> en el país${dpLima ? ` y <strong>${fmtPct(dpLima.ma7_pct, 1)}</strong> en Lima Metropolitana` : ""}.` : ""}
        </p>
        <p class="pn-prose" style="margin-bottom:4px;">
          Detectar la anomalía es solo el primer paso. Para responder con eficacia no basta con anunciar insumos: hay que precisar <strong>dónde avanza cada ola hoy, a quién está golpeando y qué la impulsa</strong>. Con ánimo constructivo compartimos los hallazgos de este análisis abierto con datos oficiales.
        </p>

        <div class="pn-kpis">
          <div class="pn-kpi">
            <div class="pn-kpi-lbl">Capa 1 · Piso metropolitano</div>
            <div class="pn-kpi-val">${fmtPct(stMap.all?.ps_lo, 1)}</div>
            <div class="pn-kpi-sub">Exceso en distritos <b>Bajo-DGE</b> (0–65 casos): noches 24–25 °C + Influenza B/A.</div>
          </div>
          <div class="pn-kpi">
            <div class="pn-kpi-lbl">Capa 2 · Amplificador Alto-DGE</div>
            <div class="pn-kpi-val">+${(stMap.all?.delta_pp ?? 26.4).toFixed(1)} pp</div>
            <div class="pn-kpi-sub">Sube a <b>${fmtPct(stMap.all?.ps_hi, 1)}</b>. En <b>Clínicas Privadas</b> la brecha es <b>+${(instMap["Clínicas Privadas"]?.delta_pp ?? 54.7).toFixed(1)} pp</b>.</div>
          </div>
          <div class="pn-kpi">
            <div class="pn-kpi-lbl">Foco etario · 80+ vs. 6–59</div>
            <div class="pn-kpi-val">${fmtPct(stMap["80p"]?.ps_hi, 1)}</div>
            <div class="pn-kpi-sub">En <b>80+</b> (p=${stMap["80p"]?.p_dge?.toFixed(3)}). En <b>6–59 años</b> el efecto es nulo (p=${stMap["6_59"]?.p_dge?.toFixed(3)}).</div>
          </div>
          <div class="pn-kpi is-alert">
            <div class="pn-kpi-lbl">Alerta operativa · Oleada 3</div>
            <div class="pn-kpi-val">+46% → +80%</div>
            <div class="pn-kpi-sub">SJL, Ate, Lince, Surquillo, Pueblo Libre y San Isidro acaban de quebrar en Navidad.</div>
          </div>
        </div>
      </article>

      <!-- 1. HIPÓTESIS Y ESTRATIFICACIÓN -->
      <section class="pn-section">
        <div class="grid-2">
          <div class="card">
            <div class="pn-kicker">1. Hipótesis de trabajo</div>
            <h3 style="font-family:var(--serif);font-size:18px;margin:4px 0 8px;">Dengue descompensando enfermedades crónicas en adultos mayores (análogo COVID-19)</h3>
            <p class="pn-prose" style="font-size:13.3px;margin:0;">
              El salto simultáneo en muertes cardiovasculares, diabetes, insuficiencia renal, sepsis y neumonía en adultos mayores no es una coincidencia estadística.
              De manera análoga a lo ocurrido durante la COVID-19 (cuando la mortalidad en diabéticos e hipertensos subió y bajó al ritmo de la ola viral), nuestra hipótesis es que <strong>el dengue —en sinergia con noches tropicales anómalas e influenza— está descompensando a adultos mayores con comorbilidades</strong>, aunque en el certificado suele consignarse la enfermedad crónica y no la infección desencadenante.
            </p>
          </div>
          <div class="card">
            <div class="pn-kicker">2. Cómo lo analizamos</div>
            <h3 style="font-family:var(--serif);font-size:18px;margin:4px 0 8px;">Estratificar para ver lo que el promedio nacional esconde</h3>
            <ul style="margin:0;padding-left:17px;font-size:13px;line-height:1.56;color:var(--ink-soft);">
              <li><strong>Mortalidad natural depurada:</strong> excluimos causas violentas y eventos puntuales (como el derrumbe de Huancavelica).</li>
              <li><strong>Patrón temporal:</strong> agrupamos las 43 principales provincias y los 34 mayores distritos de Lima + Callao según la aceleración semanal de su curva hasta el pulso navideño (21–24 dic).</li>
              <li><strong>Residencia, institución y causas:</strong> cruzamos mortalidad por distrito de <em>residencia</em> con dengue DGE, microclima satelital ERA5-Land, institución (MINSA, EsSalud, Privados, Domicilio) y causa básica CIE-10.</li>
              <li><strong>Control histórico:</strong> comparamos diciembre 2026 con el mega-brote de dengue de marzo–abril de 2024.</li>
            </ul>
          </div>
        </div>
      </section>

      <!-- 3. RESULTADOS: IDENTIFICAMOS TRES OLAS -->
      <section class="pn-section">
        <div class="pn-sec-head">
          <div>
            <div class="pn-kicker">3. Qué encontramos · Hallazgo principal</div>
            <h2>Identificamos tres olas consecutivas —en el país y dentro de Lima Metropolitana</h2>
          </div>
          <div class="seg pn-no-print" role="tablist" aria-label="Escala de las olas">
            <button type="button" class="active" data-pn-wscale="lima">Lima + Callao (34 dist.)</button>
            <button type="button" data-pn-wscale="prov">Perú (43 provincias)</button>
          </div>
        </div>

        <div class="pn-callout">
          <strong>Ventana operativa abierta hoy:</strong> Mientras la Costa Norte y la <strong>Oleada 1 de Lima</strong> (Lima Norte, SJM y Callao) ya superaron <strong>+115%</strong>, el pulso navideño del 21 al 24 de diciembre muestra que <strong>14 distritos rezagados (Oleada 3: SJL, Ate, Lince, Surquillo, Pueblo Libre, San Isidro y La Molina)</strong> acaban de quebrar verticalmente al alza (de <strong>+46% a +80%</strong>). Todavía hay una ventana de días para reforzar sus emergencias antes de que repliquen el pico de Lima Norte.
        </div>

        <div id="pn-waves-host">${renderWaveCards()}</div>
      </section>

      <!-- 4. LAS CUATRO PRUEBAS VISUALES -->
      <section class="pn-section">
        <div class="pn-sec-head">
          <div>
            <div class="pn-kicker">Evidencia complementaria · Lima Metropolitana y Callao (n = ${PNOTE.n_districts} distritos)</div>
            <h2>Doble piso explicativo, descarte de sesgo hospitalario y prueba de sinergia frente a 2024</h2>
          </div>
        </div>

        <div class="card" style="margin-bottom:14px;">
          <div class="pn-kicker">Hallazgo 2 · Un doble piso explicativo, no una causa única</div>
          <h3 style="margin:3px 0 8px;">Piso metropolitano (+34% a +46%) + amplificador donde circuló dengue (+26 a +34 pp)</h3>
          ${pnSvgTwoLayer()}
        </div>

        <div class="grid-2" style="margin-bottom:14px;">
          <div class="card">
            <div class="pn-kicker">Hallazgo 3 · No es sesgo de hospitales públicos</div>
            <h3 style="margin:3px 0 4px;">La brecha Alto-DGE vs. Bajo-DGE se repite en todas las redes y explota en Clínicas Privadas</h3>
            <p class="chart-sub" style="margin-bottom:8px;">Exceso natural SE 48–51 por distrito de residencia (Top 11 vs. Bottom 11 tasa DGE SE 44–49).</p>
            ${pnSvgPairedBars(PNOTE.institutions, "Alto-DGE (Top 11)", "Bajo-DGE (Bot 11)", 95, (r) => `80+: ${fmtPct(r.ps_hi_80, 0)} vs ${fmtPct(r.ps_lo_80, 0)}`)}
            <div class="pn-callout is-teal" style="margin:10px 0 0;font-size:12.2px;">
              <strong>Par vecino comparable:</strong> <b>Miraflores</b> (${PNOTE.miraflores.dge} casos DGE → <b>${fmtPct(PNOTE.miraflores.ps_all, 1)}</b> en 4 sem.) duplica a su vecino colindante <b>San Isidro</b> (${PNOTE.san_isidro.dge} casos DGE → <b>${fmtPct(PNOTE.san_isidro.ps_all, 1)}</b>), pese a compartir litoral y nivel socioeconómico.
            </div>
          </div>

          <div class="card">
            <div class="pn-kicker">Hallazgo 4 · Golpea a mayores de 80 años, no a jóvenes</div>
            <h3 style="margin:3px 0 4px;">Nulo en 6–59 años; explosivo en 80+, Cardiovascular y Neumonía</h3>
            <p class="chart-sub" style="margin-bottom:8px;">Solo <b>${PNOTE.hi_deng_share}%</b> del exceso en Alto-DGE (${PNOTE.hi_deng_ucod} actas) consigna dengue como causa básica.</p>
            ${pnSvgPairedBars(ageCauseRows, "Alto-DGE (Top 11)", "Bajo-DGE (Bot 11)", 125, (r) => `ρ=${r.rho_dge >= 0 ? "+" : ""}${r.rho_dge.toFixed(2)} (p=${r.p_dge.toFixed(3)})`)}
          </div>
        </div>

        <div class="grid-2">
          <div class="card">
            <div class="pn-kicker" style="color:var(--teal);">Hallazgo 5 · Control histórico 2024 vs. Dic 2026 (Lima)</div>
            <h3 style="margin:3px 0 4px;">Es sinergia, no un brote ordinario de dengue</h3>
            <p class="chart-sub" style="margin-bottom:8px;">En el mega-brote de marzo–abril 2024 Lima tuvo ${limaNat.m24_deng} muertes explícitas por dengue y <b>0%</b> de exceso en 80+, cardio o diabetes. En diciembre 2026 la colisión de DENV-3 + calor nocturno + influenza multiplica las muertes crónicas.</p>
            ${pnSvgNat2024vs2026(limaNat)}
          </div>

          <div class="card">
            <div class="pn-kicker">Rigor estadístico · Control multivariable y microclima ERA5-Land</div>
            <h3 style="margin:3px 0 6px;">La tasa de dengue sigue dominando tras controlar por calor, edad y EsSalud</h3>
            <p class="chart-sub" style="margin-bottom:10px;">
              En una regresión conjunta sobre ${PNOTE.n_reg} distritos de Lima + Callao (R² = <strong>${olsTot.r2.toFixed(2)}</strong>), controlando simultáneamente por temperatura mínima nocturna, sensación térmica máxima, % de ≥80 años y % EsSalud, la tasa de dengue DGE aporta <strong>+${olsTot.dge_b.toFixed(1)} pp por desviación estándar (p = ${olsTot.dge_p.toFixed(3)})</strong>.
            </p>
            <p class="chart-sub" style="margin-bottom:10px;">
              Al mismo tiempo, el microclima nocturno ERA5-Land explica por qué Lima Este (SJL/Ate) llegó rezagada como <strong>Oleada 3</strong>: sus noches promediaron <strong>22.7 °C</strong> (1–24 dic), entre <strong>2.0 y 2.5 °C</strong> más frescas que Lima Norte (<strong>24.7 °C</strong>, sensación máxima <strong>34.7 °C</strong>) y el litoral del Callao (<strong>25.2 °C</strong>).
            </p>
            <div class="pn-callout" style="margin:0;font-size:12.2px;">
              <strong>Transparencia metodológica:</strong> la correlación ecológica es fuerte y consistente en 5 pruebas independientes, pero la confirmación causal definitiva exige la <strong>prueba clínica directa en 48–72 horas</strong> propuesta en la Ruta 1.
            </div>
          </div>
        </div>
      </section>

      <!-- 5. CUATRO RUTAS ACCIONABLES -->
      <section class="pn-section">
        <div class="pn-sec-head">
          <div>
            <div class="pn-kicker">4. De la evidencia a la decisión</div>
            <h2>Cuatro rutas accionables en el corto plazo</h2>
          </div>
        </div>

        <div class="pn-road-grid">
          <article class="pn-road-card" style="--rc:#901031;">
            <div class="pn-road-top">
              <span class="pn-horizon">Ruta 1 · Próximas 48–72 horas</span>
              <span class="pn-owner">INS · CDC Perú · EsSalud</span>
            </div>
            <h3>La prueba de oro clínica en emergencias geriátricas</h3>
            <ul>
              <li>Aplicar prueba simultánea de <strong>dengue (NS1/PCR) + panel viral respiratorio</strong> a 100 adultos ≥60 años que ingresen por descompensación cardíaca, diabética, renal o neumonía (aun sin fiebre clásica) en Lima Norte, SJM y Miraflores/Callao.</li>
              <li>Auditar 50 historias clínicas de fallecidos ≥80 años por causa cardiovascular/sepsis de SE 50–51.</li>
            </ul>
            <div class="pn-road-impact"><strong>Resultado:</strong> en 72 horas el país sabrá con certeza clínica qué fracción del exceso es DENV-3 u otro virus oculto.</div>
          </article>

          <article class="pn-road-card" style="--rc:#b45309;">
            <div class="pn-road-top">
              <span class="pn-horizon">Ruta 2 · Inmediata (Días 1 a 5)</span>
              <span class="pn-owner">MINSA · DIRIS · EsSalud · Clínicas Privadas</span>
            </div>
            <h3>Alerta de dengue atípico en 60+/80+ y adelanto en Oleada 3</h3>
            <ul>
              <li>Emitir alerta clínica a redes públicas y <strong>clínicas privadas</strong> sobre dengue atípico en mayores de 60 años con comorbilidades (manejo cauteloso de fluidos en falla cardíaca o renal y diagnóstico diferencial temprano).</li>
              <li>Expandir <strong>esta semana</strong> el triaje geriátrico y camas UVICLIN en la <strong>Oleada 3</strong> (SJL, Ate, Lince, Surquillo, Pueblo Libre, San Isidro y La Molina) antes de que repliquen el pico de Lima Norte.</li>
            </ul>
            <div class="pn-road-impact"><strong>Resultado:</strong> reducir letalidad intrahospitalaria y evitar la saturación súbita en los 14 distritos que acaban de despegar.</div>
          </article>

          <article class="pn-road-card" style="--rc:#0f766e;">
            <div class="pn-road-top">
              <span class="pn-horizon">Ruta 3 · Próximos 7 días</span>
              <span class="pn-owner">MINSA · SENAMHI · Municipios</span>
            </div>
            <h3>Escudo frente a noches tropicales (≥24 °C) e influenza</h3>
            <ul>
              <li>Activar alertas domiciliarias por noches ≥24 °C para adultos mayores (hidratación pautada, enfriamiento nocturno y revisión clínica de diuréticos/antihipertensivos).</li>
              <li>Garantizar tratamiento temprano (oseltamivir) para IRAG y comunicar con transparencia que la vacunación de 6 a 20 años <strong>no reducirá la mortalidad de mayores de 60 este verano</strong>.</li>
            </ul>
            <div class="pn-road-impact"><strong>Resultado:</strong> reducir la Capa 1 (+34% a +46%) que golpea incluso en distritos casi sin dengue y frenar muertes domiciliarias.</div>
          </article>

          <article class="pn-road-card" style="--rc:#1e3a8a;">
            <div class="pn-road-top">
              <span class="pn-horizon">Ruta 4 · Decisiones presupuestales</span>
              <span class="pn-owner">MEF · PCM · DGE</span>
            </div>
            <h3>Presupuesto por resultados e inteligencia sanitaria integrada</h3>
            <ul>
              <li>Vincular cada sol adicional de emergencia a una <strong>meta verificable de reducción de hospitalizaciones y muertes en mayores de 60 años</strong> por red y oleada.</li>
              <li>Institucionalizar un tablero diario de alerta temprana que integre <strong>SINADEF + DGE + clima + ovitrampas</strong> para actuar semanas antes del pico, no después.</li>
            </ul>
            <div class="pn-road-impact"><strong>Resultado:</strong> pasar de comprar insumos a gobernar con metas sanitarias medibles y alertas anticipadas.</div>
          </article>
        </div>
      </section>

      <!-- 6. CÓMO REVISAR LOS DATOS EN 1 MINUTO -->
      <section class="pn-section pn-no-print">
        <div class="pn-guide-box">
          <div style="flex:1;min-width:260px;">
            <div class="pn-kicker">5. Explore los datos abiertos usted mismo</div>
            <h3 style="margin:3px 0 4px;">Cómo verificar estas cifras en el Monitor en menos de 1 minuto</h3>
            <p class="chart-sub" style="margin:0;">
              <strong>1)</strong> En <b>Detectar</b> pulse <b>Pulso diario</b> para ver las defunciones día a día hasta el ${cutDate}. ·
              <strong>2)</strong> En el <b>Radar</b> alterne entre <b>Regiones</b>, <b>DIRIS</b> y <b>Lima 43</b>. ·
              <strong>3)</strong> Filtre bajo el gráfico por <b>Edad (60–79, 80+)</b>, <b>Lugar</b> o salte a <b>Causas CIE-10</b>.
            </p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn primary" id="pn-go-daily">Abrir Pulso diario →</button>
            <button type="button" class="btn" id="pn-go-lima43">Ver Lima 43 distritos →</button>
            <button type="button" class="btn" data-tab-jump="explicar">Ver Causas CIE-10 →</button>
          </div>
        </div>
      </section>`;

    // Wire wave scale toggle
    host.querySelectorAll("[data-pn-wscale]").forEach((btn) =>
      btn.addEventListener("click", () => {
        waveScale = btn.dataset.pnWscale;
        host.querySelectorAll("[data-pn-wscale]").forEach((b) => b.classList.toggle("active", b === btn));
        const wh = document.getElementById("pn-waves-host");
        if (wh) wh.innerHTML = renderWaveCards();
      })
    );

    // Wire top & bottom quick actions
    document.getElementById("pn-btn-print")?.addEventListener("click", () => window.print());
    document.getElementById("pn-btn-copy")?.addEventListener("click", (e) => {
      const url = `${window.location.origin}${window.location.pathname}#nota-politica`;
      navigator.clipboard?.writeText(url).catch(() => {});
      const btn = e.currentTarget;
      const old = btn.textContent;
      btn.textContent = "Enlace copiado ✓";
      setTimeout(() => (btn.textContent = old), 1800);
    });
    const jumpDaily = () => {
      OBS.activateTab?.("detectar");
      setTimeout(() => OBS.openDailyPulse?.(), 60);
    };
    document.getElementById("pn-btn-daily")?.addEventListener("click", jumpDaily);
    document.getElementById("pn-go-daily")?.addEventListener("click", jumpDaily);
    document.getElementById("pn-go-lima43")?.addEventListener("click", () => {
      OBS.activateTab?.("detectar");
      setTimeout(() => document.querySelector('[data-tab="lima43"]')?.click(), 60);
    });
  }

  /* ========================================================================= */
  /* 7. CONNECTED 5-SPACE NAVIGATION                                           */
  /* ========================================================================= */
  function initTabs() {
    const validTabs = ["detectar", "explorar", "explicar", "nota-politica", "metodologia"];
    const aliasMap = {
      monitor: "detectar",
      lienzo: "detectar",
      matriz: "explorar",
      pcm: "explorar",
      distritos: "explorar",
      cronicas: "explorar",
      "explorar-cronicas": "explorar",
      diabetes: "explorar",
      estallido: "explicar",
      atribucion: "explicar",
      causas: "explicar",
      "experimento-lima": "explicar",
      "alto-bajo-dengue": "explicar",
      "calor-dengue": "explicar",
      nota: "nota-politica",
      politica: "nota-politica",
      carta: "nota-politica",
      accion: "nota-politica",
      oleadas: "nota-politica",
      auditoria: "metodologia",
      vigilancia: "metodologia",
      bigquery: "metodologia",
      calidad: "metodologia",
    };

    function activateTab(rawId, scrollAnchor = null) {
      const isCronicasAlias = rawId === "cronicas" || rawId === "explorar-cronicas" || rawId === "diabetes";
      const isLimaExpAlias = rawId === "experimento-lima" || rawId === "alto-bajo-dengue" || rawId === "calor-dengue";
      const targetTab = validTabs.includes(rawId) ? rawId : aliasMap[rawId] || "detectar";
      document.querySelectorAll(".tab-panel").forEach((p) => p.classList.toggle("active", p.id === `tab-${targetTab}`));
      document.querySelectorAll("[data-main-tab]").forEach((b) => {
        const isAct = b.dataset.mainTab === targetTab;
        b.classList.toggle("active", isAct);
        b.setAttribute("aria-selected", isAct ? "true" : "false");
      });
      if (isCronicasAlias) {
        OBS.openEcntView?.();
      }
      if (targetTab === "explicar") {
        const uk = mapTerritoryToUcodKey(OBS.selectedContext, OBS.DATA?.UHIST);
        OBS.syncUcodTerritory?.(uk);
      }
      if (history.replaceState) {
        history.replaceState(null, "", isCronicasAlias ? "#cronicas" : isLimaExpAlias ? "#experimento-lima" : `#${targetTab}`);
      }
      if (isCronicasAlias) {
        setTimeout(() => document.getElementById("explorar-vistas")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
      } else if (isLimaExpAlias) {
        setTimeout(() => document.getElementById("bloque-experimento-lima")?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
      } else if (scrollAnchor) {
        setTimeout(() => document.getElementById(scrollAnchor)?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
      } else {
        window.scrollTo({ top: 0, behavior: "instant" });
      }
    }

    OBS.activateTab = activateTab;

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

    document.getElementById("btn-export-csv-top")?.addEventListener("click", () => {
      if (window.ObsAccessGate) {
        window.ObsAccessGate.require("sinadef_csv", exportAggregatesCsv, {
          title: "Descargar datos agregados (CSV)",
          cta: "Desbloquear y descargar CSV →",
        });
      } else {
        exportAggregatesCsv();
      }
    });

    const initialHash = (window.location.hash || "#detectar").replace("#", "").trim().toLowerCase();
    const anchorIfAlias = aliasMap[initialHash] ? initialHash : null;
    activateTab(initialHash || "detectar", anchorIfAlias);
  }

  async function init() {
    const v = "20270101a";
    const [aResp, anResp, dResp, atResp, ucResp, uhResp, usegResp, pnResp, lexpResp] = await Promise.all([
      fetch(`data/sinadef_audit.json?v=${v}`, { cache: "no-store" }),
      fetch(`data/sinadef_analytics.json?v=${v}`, { cache: "no-store" }),
      fetch(`data/sinadef_diff_2025_2026.json?v=${v}`, { cache: "no-store" }).catch(() => null),
      fetch(`data/sinadef_attribution.json?v=${v}`, { cache: "no-store" }).catch(() => null),
      fetch(`data/sinadef_cie10_ucod.json?v=${v}`, { cache: "no-store" }).catch(() => null),
      fetch(`data/sinadef_ucod_history.json?v=${v}`, { cache: "no-store" }).catch(() => null),
      fetch(`data/sinadef_ucod_seguro.json?v=${v}`, { cache: "no-store" }).catch(() => null),
      fetch(`data/sinadef_policy_note.json?v=${v}`, { cache: "no-store" }).catch(() => null),
      fetch(`data/sinadef_lima_dge_experiment.json?v=${v}`, { cache: "no-store" }).catch(() => null),
    ]);
    const AUDIT = await aResp.json();
    const AN = await anResp.json();
    const DIFF = dResp && dResp.ok ? await dResp.json() : null;
    const ATTR = atResp && atResp.ok ? await atResp.json() : null;
    const UCOD = ucResp && ucResp.ok ? await ucResp.json() : null;
    const UHIST = uhResp && uhResp.ok ? await uhResp.json() : null;
    const USEG = usegResp && usegResp.ok ? await usegResp.json() : null;
    if (UHIST && USEG && USEG.territories) {
      UHIST.by_seguro = USEG.territories;
    }
    const PNOTE = pnResp && pnResp.ok ? await pnResp.json() : null;
    const LEXP = lexpResp && lexpResp.ok ? await lexpResp.json() : null;

    OBS.DATA = { AUDIT, AN, DIFF, ATTR, UCOD, UHIST, PNOTE, LEXP };

    renderHeroAndStatus(AUDIT, AN);
    if (window.renderLimaDgeExperiment) {
      window.renderLimaDgeExperiment(document.getElementById("sec-lima-exp-body"), LEXP);
    }
    renderEstallido(ATTR);
    renderCausas(UCOD, UHIST);
    renderAnomalias(AN);
    if (window.renderSinadefPolicyNote) {
      window.renderSinadefPolicyNote(AN, AUDIT, ATTR, PNOTE, OBS);
    } else {
      renderPolicyNote(AN, AUDIT, PNOTE);
    }
    renderQualityStrip(AUDIT, UCOD);
    renderPcm(AUDIT, AN);
    renderDistritos(AN);
    renderMethodologyAccordion(AUDIT, AN);
    renderAuditoria(AUDIT, DIFF);
    renderVigilanciaEssay();
    renderBigQuery(AUDIT);
    initTabs();
  }

  init().catch((err) => {
    console.error("[sinadef]", err);
    const el = document.getElementById("sec-anomalias-body");
    if (el) el.innerHTML = `<div class="loading-box">Error cargando datos del observatorio: ${esc(err.message)}</div>`;
  });
})();
