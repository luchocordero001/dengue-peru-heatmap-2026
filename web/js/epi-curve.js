/* ============================================================================
   Curva epidémica interactiva SE 01–SE 49 — DGE Dengue Perú 2026
   Renderiza barras SVG apiladas/activas con tooltip, selección por clic,
   modos de ventana temporal y animación Play/Pausa.
   ============================================================================ */

window.DengueEpiCurve = (function () {
  const nf = new Intl.NumberFormat("es-PE");

  function fmtShortDate(isoStr) {
    if (!isoStr || typeof isoStr !== "string") return "";
    const parts = isoStr.slice(0, 10).split("-");
    if (parts.length !== 3) return isoStr;
    return `${parts[2]}/${parts[1]}`;
  }

  function fmtFullDate(isoStr) {
    if (!isoStr || typeof isoStr !== "string") return "";
    const parts = isoStr.slice(0, 10).split("-");
    if (parts.length !== 3) return isoStr;
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }

  function formatWeekLabel(se) {
    return `SE ${String(se).padStart(2, "0")}`;
  }

  function create(containerEl, callbacks) {
    const dom = {
      card: containerEl,
      headerToggle: containerEl.querySelector("#epi-collapse-btn"),
      body: containerEl.querySelector("#epi-body"),
      summary: containerEl.querySelector("#epi-summary"),
      chartWrap: containerEl.querySelector("#epi-chart-wrap"),
      svg: containerEl.querySelector("#epi-svg"),
      tooltip: containerEl.querySelector("#epi-tooltip"),
      modeBtns: Array.from(containerEl.querySelectorAll(".epi-mode-btn")),
      rangeRow: containerEl.querySelector("#epi-range-row"),
      rangeStart: containerEl.querySelector("#epi-range-start"),
      rangeEnd: containerEl.querySelector("#epi-range-end"),
      prevBtn: containerEl.querySelector("#epi-prev-btn"),
      playBtn: containerEl.querySelector("#epi-play-btn"),
      playIcon: containerEl.querySelector("#epi-play-icon"),
      nextBtn: containerEl.querySelector("#epi-next-btn"),
      dateLabel: containerEl.querySelector("#epi-date-label"),
    };

    let currentSeries = []; // [{ se, inicio, fin, total, geo, ref, otros, displayValue, pctGeo }]
    let currentWindow = { mode: "acumulado", start: 1, end: 49, activeSe: 49 };
    let isPlaying = false;
    let playTimer = null;
    let collapsed = false;

    const VB_W = 368;
    const VB_H = 104;
    const PAD = { top: 10, right: 6, bottom: 20, left: 32 };

    function setPlayUi(playing) {
      isPlaying = playing;
      dom.playBtn.setAttribute("aria-pressed", String(playing));
      dom.playBtn.setAttribute("aria-label", playing ? "Pausar animación" : "Reproducir evolución semanal");
      dom.playBtn.classList.toggle("is-playing", playing);
      dom.playIcon.innerHTML = playing
        ? '<rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/>'
        : '<polygon points="6,4 20,12 6,20"/>';
    }

    function stopPlay() {
      if (playTimer) {
        clearInterval(playTimer);
        playTimer = null;
      }
      setPlayUi(false);
    }

    function togglePlay() {
      if (!currentSeries.length) return;
      if (isPlaying) {
        stopPlay();
        return;
      }
      // Si está en el final o en acumulado completo, empezar desde la primera semana
      const firstSe = currentSeries[0].se;
      const lastSe = currentSeries[currentSeries.length - 1].se;
      let nextSe = currentWindow.activeSe;
      if (nextSe >= lastSe || (currentWindow.mode === "acumulado" && currentWindow.start === firstSe && currentWindow.end === lastSe)) {
        nextSe = firstSe - 1;
      }
      setPlayUi(true);
      const step = () => {
        nextSe += 1;
        // Buscar siguiente semana válida en la serie
        while (nextSe <= lastSe && !currentSeries.some((s) => s.se === nextSe)) {
          nextSe += 1;
        }
        if (nextSe > lastSe) {
          stopPlay();
          return;
        }
        if (currentWindow.mode === "rango") {
          callbacks.onSelectMode("1w", nextSe);
        } else {
          callbacks.onSelectWeek(nextSe, { fromPlay: true });
        }
      };
      step();
      playTimer = setInterval(step, 700);
    }

    function populateRangeSelects(series) {
      const buildOpts = (sel, val) => {
        const prev = sel.value;
        sel.innerHTML = "";
        const frag = document.createDocumentFragment();
        for (const row of series) {
          const opt = document.createElement("option");
          opt.value = String(row.se);
          opt.textContent = `${formatWeekLabel(row.se)} (${fmtShortDate(row.inicio)})`;
          frag.appendChild(opt);
        }
        sel.appendChild(frag);
        sel.value = series.some((s) => s.se === val) ? String(val) : prev;
      };
      buildOpts(dom.rangeStart, currentWindow.start);
      buildOpts(dom.rangeEnd, currentWindow.end);
    }

    function showTooltip(row, barCenterX) {
      const dateStr = row.inicio && row.fin
        ? `${fmtShortDate(row.inicio)}–${fmtShortDate(row.fin)}`
        : "2026";
      const pctText = row.total > 0 ? `${row.pctGeo.toFixed(1)}%` : "—";
      const lowClass = row.total > 0 && row.pctGeo < 50 ? " is-low" : "";
      dom.tooltip.innerHTML = `
        <strong>${formatWeekLabel(row.se)}</strong> <span>(${dateStr})</span><br/>
        <span>Casos: <b>${nf.format(row.displayValue)}</b> · Geo: <b class="tip-geo${lowClass}">${pctText}</b></span>
      `;
      dom.tooltip.classList.remove("hidden");

      const wrapWidth = dom.chartWrap.clientWidth || 368;
      const pxX = (barCenterX / VB_W) * wrapWidth;
      const tipW = dom.tooltip.offsetWidth || 156;
      const left = Math.max(4, Math.min(wrapWidth - tipW - 4, pxX - tipW / 2));
      dom.tooltip.style.left = `${left}px`;
    }

    function hideTooltip() {
      dom.tooltip.classList.add("hidden");
    }

    function render(series, win, { windowCases = 0, scopeLabel = "Perú" } = {}) {
      currentSeries = series || [];
      currentWindow = Object.assign({}, win);

      const hasData = currentSeries.length > 0;
      dom.card.classList.toggle("hidden", !hasData);
      if (!hasData) {
        stopPlay();
        return;
      }

      // Actualizar botones de modo
      for (const btn of dom.modeBtns) {
        const active = btn.dataset.mode === currentWindow.mode;
        btn.classList.toggle("active", active);
        btn.setAttribute("aria-pressed", String(active));
      }
      dom.rangeRow.classList.toggle("hidden", currentWindow.mode !== "rango");
      populateRangeSelects(currentSeries);

      // Resumen superior y rango de fechas
      const startRow = currentSeries.find((r) => r.se === currentWindow.start) || currentSeries[0];
      const endRow = currentSeries.find((r) => r.se === currentWindow.end) || currentSeries[currentSeries.length - 1];
      const seSpan = currentWindow.start === currentWindow.end
        ? formatWeekLabel(currentWindow.start)
        : `${formatWeekLabel(currentWindow.start)}–${formatWeekLabel(currentWindow.end)}`;

      dom.summary.textContent = `${seSpan} · ${nf.format(windowCases)} casos`;
      dom.dateLabel.textContent = startRow.inicio && endRow.fin
        ? `${fmtFullDate(startRow.inicio)} — ${fmtFullDate(endRow.fin)}`
        : scopeLabel;

      // Render SVG
      const innerW = VB_W - PAD.left - PAD.right;
      const innerH = VB_H - PAD.top - PAD.bottom;
      const maxVal = Math.max(1, ...currentSeries.map((r) => r.displayValue));
      const count = currentSeries.length;
      const stepX = innerW / count;
      const barW = Math.max(2.2, stepX - (count > 35 ? 1.5 : 2.2));

      const parts = [];
      // Líneas guía horizontales
      const midVal = Math.round(maxVal / 2);
      parts.push(`<line x1="${PAD.left}" y1="${PAD.top}" x2="${VB_W - PAD.right}" y2="${PAD.top}" class="epi-grid"/>`);
      parts.push(`<line x1="${PAD.left}" y1="${PAD.top + innerH / 2}" x2="${VB_W - PAD.right}" y2="${PAD.top + innerH / 2}" class="epi-grid"/>`);
      parts.push(`<line x1="${PAD.left}" y1="${PAD.top + innerH}" x2="${VB_W - PAD.right}" y2="${PAD.top + innerH}" class="epi-axis"/>`);
      parts.push(`<text x="${PAD.left - 4}" y="${PAD.top + 3}" text-anchor="end" class="epi-tick">${maxVal >= 1000 ? `${(maxVal / 1000).toFixed(1)}k` : maxVal}</text>`);
      parts.push(`<text x="${PAD.left - 4}" y="${PAD.top + innerH / 2 + 3}" text-anchor="end" class="epi-tick">${midVal >= 1000 ? `${(midVal / 1000).toFixed(1)}k` : midVal}</text>`);
      parts.push(`<text x="${PAD.left - 4}" y="${PAD.top + innerH}" text-anchor="end" class="epi-tick">0</text>`);

      // Barras por semana
      for (let i = 0; i < count; i++) {
        const row = currentSeries[i];
        const x = PAD.left + i * stepX + (stepX - barW) / 2;
        const h = row.displayValue > 0 ? Math.max(2, (row.displayValue / maxVal) * innerH) : 0;
        const y = PAD.top + innerH - h;
        const inWindow = row.se >= currentWindow.start && row.se <= currentWindow.end;
        const isAnchor = row.se === currentWindow.activeSe;
        const cls = [
          "epi-bar",
          inWindow ? "is-in-window" : "is-out-window",
          isAnchor ? "is-anchor" : "",
        ].filter(Boolean).join(" ");

        // Área de clic generosa invisible de altura completa + barra visible
        parts.push(`<g class="epi-bar-group" data-idx="${i}">`);
        parts.push(`<rect x="${PAD.left + i * stepX}" y="${PAD.top}" width="${stepX}" height="${innerH}" fill="transparent"/>`);
        if (h > 0) {
          parts.push(`<rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${barW.toFixed(2)}" height="${h.toFixed(2)}" rx="1.2" class="${cls}"/>`);
        } else {
          parts.push(`<rect x="${x.toFixed(2)}" y="${(PAD.top + innerH - 1).toFixed(2)}" width="${barW.toFixed(2)}" height="1" class="epi-bar is-zero"/>`);
        }
        parts.push(`</g>`);
      }

      // Etiquetas de semanas en el eje X
      const labelIdx = new Set([0, Math.floor(count * 0.25), Math.floor(count * 0.5), Math.floor(count * 0.75), count - 1]);
      for (const idx of labelIdx) {
        const row = currentSeries[idx];
        if (!row) continue;
        const cx = PAD.left + idx * stepX + stepX / 2;
        const anchor = idx === 0 ? "start" : idx === count - 1 ? "end" : "middle";
        const tx = idx === 0 ? PAD.left : idx === count - 1 ? VB_W - PAD.right : cx;
        parts.push(`<text x="${tx.toFixed(1)}" y="${VB_H - 5}" text-anchor="${anchor}" class="epi-xlabel">${formatWeekLabel(row.se)}</text>`);
      }

      dom.svg.innerHTML = parts.join("");
    }

    // Eventos
    dom.headerToggle.addEventListener("click", () => {
      collapsed = !collapsed;
      dom.card.classList.toggle("is-collapsed", collapsed);
      dom.headerToggle.setAttribute("aria-expanded", String(!collapsed));
      if (collapsed) hideTooltip();
    });

    dom.svg.addEventListener("mousemove", (e) => {
      const grp = e.target.closest(".epi-bar-group");
      if (!grp) {
        hideTooltip();
        return;
      }
      const idx = Number(grp.dataset.idx);
      const row = currentSeries[idx];
      if (!row) return;
      const innerW = VB_W - PAD.left - PAD.right;
      const stepX = innerW / currentSeries.length;
      showTooltip(row, PAD.left + idx * stepX + stepX / 2);
    });

    dom.svg.addEventListener("mouseleave", hideTooltip);

    dom.svg.addEventListener("click", (e) => {
      const grp = e.target.closest(".epi-bar-group");
      if (!grp) return;
      const row = currentSeries[Number(grp.dataset.idx)];
      if (!row) return;
      stopPlay();
      callbacks.onSelectWeek(row.se, { fromBarClick: true });
    });

    for (const btn of dom.modeBtns) {
      btn.addEventListener("click", () => {
        stopPlay();
        callbacks.onSelectMode(btn.dataset.mode);
      });
    }

    dom.rangeStart.addEventListener("change", () => {
      stopPlay();
      let s = Number(dom.rangeStart.value);
      let e = Number(dom.rangeEnd.value);
      if (s > e) {
        e = s;
        dom.rangeEnd.value = String(e);
      }
      callbacks.onSelectRange(s, e);
    });

    dom.rangeEnd.addEventListener("change", () => {
      stopPlay();
      let s = Number(dom.rangeStart.value);
      let e = Number(dom.rangeEnd.value);
      if (e < s) {
        s = e;
        dom.rangeStart.value = String(s);
      }
      callbacks.onSelectRange(s, e);
    });

    dom.prevBtn.addEventListener("click", () => {
      stopPlay();
      const idx = currentSeries.findIndex((r) => r.se === currentWindow.activeSe);
      if (idx > 0) callbacks.onSelectWeek(currentSeries[idx - 1].se, { fromStep: true });
    });

    dom.nextBtn.addEventListener("click", () => {
      stopPlay();
      const idx = currentSeries.findIndex((r) => r.se === currentWindow.activeSe);
      if (idx >= 0 && idx < currentSeries.length - 1) {
        callbacks.onSelectWeek(currentSeries[idx + 1].se, { fromStep: true });
      }
    });

    dom.playBtn.addEventListener("click", togglePlay);

    return {
      render,
      stopPlay,
      isPlaying: () => isPlaying,
      isCollapsed: () => collapsed,
    };
  }

  return { create };
})();
