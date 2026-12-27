/* ========================================================================= */
/* COMPARADOR POR TIME-SLICE: OLAS COVID-19 (2020–2022) VS. BROTE 2026       */
/* Superpone las olas históricas y el brote actual sobre la misma ventana    */
/* relativa (t = -2..+12 desde el inicio de ola) o el mismo calendario       */
/* (SE 44 -> SE 08), neutralizando el cambio de cobertura SINADEF 2018->26.  */
/* ========================================================================= */
(function () {
  "use strict";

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

  function fmtShortDate(iso) {
    if (!iso) return "";
    const parts = String(iso).split("-");
    if (parts.length < 3) return iso;
    const months = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "set", "oct", "nov", "dic"];
    return `${parseInt(parts[2], 10)} ${months[parseInt(parts[1], 10) - 1] || ""} ${parts[0]}`;
  }

  /**
   * Extrae las series alineadas por time-slice (onset o calendario Nov–Feb)
   * usando la serie nacional completa 2019–2026 de sinadef_analytics.json.
   */
  function buildAlignedWaves(AN, lugar, alignMode) {
    const ax = AN.axes?.from_2019 || [];
    const ser = AN.national?.postcovid_24_25?.series?.[lugar] || AN.national?.postcovid_24_25?.series?.ALL || [];
    const idxOf = (y, w) => ax.findIndex((a) => a[1] === y && a[2] === w);

    // Detectar última semana completa real de 2026
    let lastReal26 = -1;
    for (let i = ser.length - 1; i >= 0; i--) {
      if (ser[i] && ser[i][0] != null && ax[i] && !ax[i][3]) {
        lastReal26 = i;
        break;
      }
    }

    // Punto preliminar semana abierta SE 52* (si existe daily_pulse para este lugar)
    const dp = AN.daily_pulse;
    const dpKey = lugar === "EESS" ? "NAT:EESS" : lugar === "DOM" ? "NAT:DOM" : "NAT:ALL";
    const dpNat = dp?.series?.[dpKey] || dp?.territories?.[dpKey];
    const openDays = dp?.open_week_days ?? dp?.open_days ?? 0;
    let openPt26 = null;
    if (dp && dpNat && openDays >= 3 && openDays < 7 && dpNat.open_obs > 0 && dpNat.open_exp7 > 0) {
      const rate7 = (dpNat.open_obs / openDays) * 7;
      const exp7 = dpNat.open_exp7;
      openPt26 = {
        date: dp.open_week_start || "2026-12-21",
        isoWeek: dp.open_iso_week || 52,
        obs: rate7,
        exp: exp7,
        exc: rate7 - exp7,
        pct: (100 * (rate7 - exp7)) / exp7,
        isPartial: true,
        openDays,
        rawObs: dpNat.open_obs,
      };
    }

    const avgObs = (i0, i1) => {
      if (i0 < 0 || i1 < i0) return 3000;
      let s = 0, c = 0;
      for (let i = i0; i <= i1; i++) {
        if (ser[i] && ser[i][0] != null) { s += ser[i][0]; c++; }
      }
      return c ? s / c : 3000;
    };

    const defs =
      alignMode === "calendar"
        ? [
            {
              id: "w2",
              name: "COVID Ola 2 (Nov 2020–Feb 2021)",
              short: "Ola 2 · 2020–21",
              color: "#3b6998",
              dash: "5 4",
              strokeW: 2.1,
              t0Idx: idxOf(2020, 44),
              base: avgObs(idxOf(2020, 44), idxOf(2020, 49)),
              useModelExp: false,
            },
            {
              id: "w3",
              name: "COVID Ola 3 Ómicron (Nov 2021–Feb 2022)",
              short: "Ola 3 Ómicron · 2021–22",
              color: "#d97706",
              dash: "",
              strokeW: 2.4,
              t0Idx: idxOf(2021, 44),
              base: avgObs(idxOf(2021, 46), idxOf(2021, 51)),
              useModelExp: false,
            },
            {
              id: "cur",
              name: "Brote actual (Nov–Dic 2026)",
              short: "Actual · Nov–Dic 2026",
              color: "#901031",
              dash: "",
              strokeW: 3.6,
              t0Idx: idxOf(2026, 44),
              base: null,
              useModelExp: true,
            },
          ]
        : [
            {
              id: "w1",
              name: "COVID Ola 1 (Abr–Jul 2020)",
              short: "Ola 1 · 2020",
              color: "#64748b",
              dash: "4 3",
              strokeW: 2.0,
              t0Idx: idxOf(2020, 15),
              base: avgObs(idxOf(2020, 6), idxOf(2020, 13)),
              useModelExp: false,
            },
            {
              id: "w2",
              name: "COVID Ola 2 (Dic 2020–Mar 2021)",
              short: "Ola 2 · 2021",
              color: "#3b6998",
              dash: "6 3",
              strokeW: 2.1,
              t0Idx: idxOf(2020, 52),
              base: avgObs(idxOf(2020, 44), idxOf(2020, 49)),
              useModelExp: false,
            },
            {
              id: "w3",
              name: "COVID Ola 3 Ómicron (Dic 2021–Mar 2022)",
              short: "Ola 3 Ómicron · 2022",
              color: "#d97706",
              dash: "",
              strokeW: 2.5,
              t0Idx: idxOf(2021, 52),
              base: avgObs(idxOf(2021, 46), idxOf(2021, 51)),
              useModelExp: false,
            },
            {
              id: "cur",
              name: "Brote actual (Nov–Dic 2026)",
              short: "Actual · Nov–Dic 2026",
              color: "#901031",
              dash: "",
              strokeW: 3.7,
              t0Idx: idxOf(2026, 45),
              base: null,
              useModelExp: true,
            },
          ];

    const tMin = alignMode === "calendar" ? 0 : -2;
    const tMax = alignMode === "calendar" ? 15 : 12;
    const xTicks = [];
    for (let t = tMin; t <= tMax; t++) {
      if (alignMode === "calendar") {
        // S44..S52, S01..S07
        const calW = 44 + t <= 52 ? 44 + t : 44 + t - 52;
        xTicks.push({ t, lbl: `SE ${String(calW).padStart(2, "0")}` });
      } else {
        xTicks.push({ t, lbl: t === 0 ? "Inicio (t0)" : t > 0 ? `+${t}s` : `${t}s` });
      }
    }

    const curNowT = alignMode === "calendar" ? lastReal26 - idxOf(2026, 44) : lastReal26 - idxOf(2026, 45);

    const waves = defs
      .filter((d) => d.t0Idx >= 0)
      .map((d) => {
        const pts = [];
        let cumFrom0 = 0;
        let cum7w = 0;
        for (let t = tMin; t <= tMax; t++) {
          const i = d.t0Idx + t;
          if (i < 0 || i >= ser.length) continue;
          if (d.id === "cur" && i > lastReal26) break;
          const row = ser[i];
          if (!row || row[0] == null) continue;
          const obs = Number(row[0]);
          const exp = d.useModelExp ? Number(row[1]) : d.base;
          const exc = obs - exp;
          const pct = exp > 0 ? (100 * exc) / exp : 0;
          if (t >= 0) cumFrom0 += exc;
          if (t >= 0 && t <= Math.max(0, curNowT)) cum7w += exc;
          pts.push({
            t,
            date: ax[i][0],
            year: ax[i][1],
            isoWeek: ax[i][2],
            obs,
            exp,
            exc,
            pct,
            cum: t >= 0 ? cumFrom0 : null,
            isProvisional: Boolean(ax[i][4]),
            isPartial: false,
          });
        }
        // Agregar punto parcial SE 52* solo al final de 2026
        let partialPt = null;
        if (d.id === "cur" && openPt26 && pts.length) {
          const nextT = pts[pts.length - 1].t + 1;
          if (nextT <= tMax) {
            partialPt = { ...openPt26, t: nextT, cum: cumFrom0 + openPt26.exc };
          }
        }
        const post0 = pts.filter((p) => p.t >= 0);
        const peak = post0.reduce((best, p) => (!best || p.exc > best.exc ? p : best), null);
        const atNow = pts.find((p) => p.t === curNowT) || pts[pts.length - 1];
        const baseVal = d.useModelExp ? (pts.find((p) => p.t === 0)?.exp ?? 3120) : d.base;
        return {
          ...d,
          pts,
          partialPt,
          peak,
          atNow,
          cumAtNow: cum7w,
          baseVal,
        };
      });

    return { waves, xTicks, tMin, tMax, curNowT, lugar, alignMode };
  }

  /**
   * Exporta la lámina comparativa COVID vs. 2026 en PNG 16:9 (1920x1080).
   */
  function exportCovidPng(svgEl, titleText, subText, cutLabel, metaTag) {
    const W = 1920, H = 1080, padX = 56;
    const canvas = document.createElement("canvas");
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext("2d");

    ctx.fillStyle = "#fbf9f7";
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "#901031";
    ctx.fillRect(0, 0, W, 10);

    ctx.fillStyle = "#901031";
    ctx.font = "800 17px 'Plus Jakarta Sans', system-ui, sans-serif";
    ctx.fillText(`MONITOR DE MORTALIDAD EN EL PERÚ · COMPARATIVA POR TIME-SLICE · ${metaTag.toUpperCase()}`, padX, 52);

    ctx.fillStyle = "#1c1917";
    ctx.font = "700 40px Georgia, serif";
    ctx.fillText(titleText, padX, 102);

    ctx.fillStyle = "#44403c";
    ctx.font = "600 18.5px 'Plus Jakarta Sans', system-ui, sans-serif";
    ctx.fillText(subText.slice(0, 145), padX, 138);

    const clone = svgEl.cloneNode(true);
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    const xml = new XMLSerializer().serializeToString(clone);
    const img = new Image();
    img.onload = () => {
      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = "#e5dcde";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(padX, 168, W - padX * 2, 822, 16);
      ctx.fill();
      ctx.stroke();
      ctx.drawImage(img, padX + 24, 186, W - padX * 2 - 48, 786);

      ctx.strokeStyle = "#e5dcde";
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(padX, H - 56); ctx.lineTo(W - padX, H - 56); ctx.stroke();
      ctx.fillStyle = "#57534e";
      ctx.font = "600 15px 'Plus Jakarta Sans', sans-serif";
      ctx.fillText(`Fuente: SINADEF / REUNIS (MINSA) · Corte: ${cutLabel || "dic. 2026"} · Olas COVID medidas sobre su nivel previo de 6–8 sem. (neutraliza cambio de cobertura 2018→26).`, padX, H - 24);
      ctx.textAlign = "right";
      ctx.fillStyle = "#901031";
      ctx.font = "800 15px 'Plus Jakarta Sans', sans-serif";
      ctx.fillText("dengue-peru-heatmap-2026.pages.dev/sinadef/", W - padX, H - 24);

      const a = document.createElement("a");
      a.download = `sinadef_covid_vs_2026_${metaTag.replace(/[^a-z0-9]+/gi, "_").toLowerCase()}.png`;
      a.href = canvas.toDataURL("image/png");
      a.click();
    };
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(xml);
  }

  /**
   * Renderiza el comparador interactivo en Explorar (#explorar-view-body).
   */
  window.renderCovidTimeSlice = function (bodyEl, legendEl, AN) {
    if (!bodyEl || !AN || !AN.national?.postcovid_24_25) return;

    let alignMode = "onset"; // "onset" | "calendar"
    let metric = "pct";      // "pct" | "exc" | "obs"
    let lugar = "ALL";       // "ALL" | "EESS" | "DOM"
    let hiddenIds = new Set();

    const LUGAR_LBL = { ALL: "Perú nacional (todos)", EESS: "Establecimientos de salud (EESS)", DOM: "Domicilios" };
    const METRIC_LBL = { pct: "Exceso % sobre base propia", exc: "Exceso semanal (+def./sem.)", obs: "Total observado (def./sem.)" };
    const cutLabel = AN.meta?.data_cut || "25 dic. 2026";

    function valOf(pt) {
      return metric === "pct" ? pt.pct : metric === "exc" ? pt.exc : pt.obs;
    }

    function fmtVal(v) {
      if (metric === "pct") return fmtPct(v, 1);
      if (metric === "exc") return fmtSigned(v);
      return fmtInt(v);
    }

    function draw() {
      const data = buildAlignedWaves(AN, lugar, alignMode);
      const { waves, xTicks, tMin, tMax, curNowT } = data;
      const visibleWaves = waves.filter((w) => !hiddenIds.has(w.id));

      const wCur = waves.find((w) => w.id === "cur");
      const wOmi = waves.find((w) => w.id === "w3");
      const w1 = waves.find((w) => w.id === "w1");
      const w2 = waves.find((w) => w.id === "w2");

      // Lectura analítica automática
      const curNow = wCur?.atNow;
      const omiPk = wOmi?.peak;
      const surpassedOmi = curNow && omiPk && curNow.pct > omiPk.pct;
      const nWksSoFar = alignMode === "onset" ? curNowT + 1 : curNowT;
      const calloutHtml =
        curNow && omiPk
          ? `<strong>Lectura comparativa (${esc(LUGAR_LBL[lugar])}):</strong> En su ${alignMode === "onset" ? `<strong>${nWksSoFar}.ª semana</strong>` : `<strong>SE ${curNow.isoWeek}</strong>`} (provisional), el brote actual alcanza <strong>${fmtInt(curNow.obs)} def./sem. (${fmtSigned(curNow.exc)} · ${fmtPct(curNow.pct, 1)})</strong> — ${
              surpassedOmi
                ? `<strong style="color:#901031;">ya supera el pico completo de la Ola 3 Ómicron (${fmtInt(omiPk.obs)} · ${fmtPct(omiPk.pct, 1)})</strong>`
                : `cerca del pico de la Ola 3 Ómicron (${fmtInt(omiPk.obs)} · ${fmtPct(omiPk.pct, 1)})`
            }${
              alignMode === "onset" && lugar === "EESS" && wCur.cumAtNow > wOmi.cumAtNow
                ? `, e incluso supera su exceso acumulado de ${nWksSoFar} semanas (${fmtSigned(wCur.cumAtNow)} vs. ${fmtSigned(wOmi.cumAtNow)})`
                : ""
            }. Sigue muy por debajo de las olas previas a la vacunación (${w1 ? `Ola 1: ${fmtPct(w1.peak.pct, 0)}` : ""}${w1 && w2 ? " · " : ""}${w2 ? `Ola 2: ${fmtPct(w2.peak.pct, 0)}` : ""}).`
          : "";

      // Geometría del SVG (pr amplio para que ninguna etiqueta derecha se recorte)
      const W = 960, H = 325;
      const pl = 62, pr = 192, pt = 24, pb = 38;
      const cw = W - pl - pr, ch = H - pt - pb;

      const allVals = [];
      visibleWaves.forEach((w) => {
        w.pts.forEach((p) => allVals.push(valOf(p)));
        if (w.partialPt) allVals.push(valOf(w.partialPt));
      });
      if (!allVals.length) allVals.push(0, 100);

      const rawMin = Math.min(...allVals);
      const rawMax = Math.max(...allVals);
      const step =
        metric === "pct"
          ? rawMax > 180
            ? 50
            : rawMax > 90
              ? 40
              : 20
          : rawMax - rawMin > 4500
            ? 1500
            : rawMax - rawMin > 2200
              ? 1000
              : 500;
      const yMin = metric === "obs" ? Math.max(0, Math.floor((rawMin * 0.88) / step) * step) : Math.min(0, Math.floor(rawMin / step) * step);
      let yMax = Math.ceil((rawMax * 1.08) / step) * step;
      if (yMax <= yMin) yMax = yMin + step * 3;

      const xOf = (t) => pl + ((t - tMin) / Math.max(1, tMax - tMin)) * cw;
      const yOf = (v) => pt + ch - ((v - yMin) / (yMax - yMin)) * ch;

      // Grid Y con marcas redondas limpias
      const yGrid = [];
      for (let v = yMin; v <= yMax + 0.001; v += step) {
        const yy = yOf(v);
        const lbl = metric === "pct" ? `${Math.round(v)}%` : fmtInt(v);
        yGrid.push(`
          <line x1="${pl}" y1="${yy.toFixed(1)}" x2="${W - pr}" y2="${yy.toFixed(1)}" stroke="${Math.abs(v) < 0.01 ? "#bfb6b8" : "#eee8e9"}" stroke-width="${Math.abs(v) < 0.01 ? 1.4 : 1}"/>
          <text x="${pl - 8}" y="${(yy + 4).toFixed(1)}" text-anchor="end" font-size="11" font-weight="600" fill="#78716c">${lbl}</text>`);
      }

      // Grid X + guías verticales en t=0 y semana actual
      const xGrid = xTicks
        .map((tk) => {
          const xx = xOf(tk.t);
          const isZero = alignMode === "onset" && tk.t === 0;
          const isNow = tk.t === curNowT;
          return `
            <line x1="${xx.toFixed(1)}" y1="${pt}" x2="${xx.toFixed(1)}" y2="${pt + ch}" stroke="${isZero ? "#177b75" : isNow ? "#901031" : "#f1ecee"}" stroke-width="${isZero || isNow ? 1.4 : 1}" stroke-dasharray="${isZero || isNow ? "4 3" : ""}" opacity="${isZero || isNow ? 0.75 : 1}"/>
            <text x="${xx.toFixed(1)}" y="${H - 12}" text-anchor="middle" font-size="11" font-weight="${isZero || isNow ? 800 : 600}" fill="${isNow ? "#901031" : isZero ? "#0f5f59" : "#78716c"}">${esc(tk.lbl)}</text>`;
        })
        .join("");

      // Etiquetas guías superiores
      const markersTop = `
        ${alignMode === "onset" ? `<text x="${xOf(0).toFixed(1)}" y="${pt - 6}" text-anchor="middle" font-size="10.2" font-weight="800" fill="#0f5f59">Inicio ola (t0)</text>` : ""}
        <text x="${xOf(curNowT).toFixed(1)}" y="${pt - 6}" text-anchor="middle" font-size="10.2" font-weight="800" fill="#901031">Hoy (SE ${curNow?.isoWeek ?? 51})</text>`;

      // Curvas de cada ola + etiquetas directas al final
      const endLabels = [];
      const pathsSvg = visibleWaves
        .map((w) => {
          if (!w.pts.length) return "";
          const d = w.pts.map((p, idx) => `${idx === 0 ? "M" : "L"}${xOf(p.t).toFixed(1)},${yOf(valOf(p)).toFixed(1)}`).join("");
          const last = w.pts[w.pts.length - 1];
          const lx = xOf(last.t), ly = yOf(valOf(last));

          // Extensión punteada a SE 52* parcial para 2026
          let partialSvg = "";
          let labelX = lx + 9;
          let labelY = ly;
          let labelTxt = `${w.short} (${fmtVal(valOf(last))})`;

          if (w.partialPt) {
            const px = xOf(w.partialPt.t), py = yOf(valOf(w.partialPt));
            partialSvg = `
              <line x1="${lx.toFixed(1)}" y1="${ly.toFixed(1)}" x2="${px.toFixed(1)}" y2="${py.toFixed(1)}" stroke="${w.color}" stroke-width="2.4" stroke-dasharray="4 3"/>
              <circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="4.5" fill="#ffffff" stroke="${w.color}" stroke-width="2.5"/>`;
            labelX = px + 9;
            labelY = py;
            labelTxt = `2026 · SE ${last.isoWeek}: ${fmtVal(valOf(last))}`;
          }

          endLabels.push({ x: labelX, y: labelY, text: labelTxt, color: w.color, bold: w.id === "cur" });

          // Puntos pequeños en actual 2026
          const dots =
            w.id === "cur"
              ? w.pts
                  .filter((p) => p.t >= 0)
                  .map((p) => `<circle cx="${xOf(p.t).toFixed(1)}" cy="${yOf(valOf(p)).toFixed(1)}" r="${p.t === curNowT ? 5 : 3}" fill="${w.color}" stroke="#ffffff" stroke-width="1.4"/>`)
                  .join("")
              : `<circle cx="${lx.toFixed(1)}" cy="${ly.toFixed(1)}" r="3.4" fill="${w.color}"/>`;

          return `
            <path d="${d}" fill="none" stroke="${w.color}" stroke-width="${w.strokeW}" stroke-dasharray="${w.dash}" stroke-linejoin="round" stroke-linecap="round"/>
            ${partialSvg}
            ${dots}`;
        })
        .join("");

      // Separar etiquetas derechas si están muy juntas verticalmente
      endLabels.sort((a, b) => a.y - b.y);
      for (let i = 1; i < endLabels.length; i++) {
        if (endLabels[i].y - endLabels[i - 1].y < 15) {
          endLabels[i].y = endLabels[i - 1].y + 15;
        }
      }
      const endLabelsSvg = endLabels
        .map(
          (lb) =>
            `<text x="${Math.min(W - 4, lb.x).toFixed(1)}" y="${(lb.y + 4).toFixed(1)}" font-size="${lb.bold ? 11.5 : 10.6}" font-weight="${lb.bold ? 800 : 700}" fill="${lb.color}">${esc(lb.text)}</text>`
        )
        .join("");

      // Tarjetas comparativas debajo del gráfico (1 clic oculta/muestra ola)
      const cardsHtml = waves
        .map((w) => {
          const isOff = hiddenIds.has(w.id);
          const isCur = w.id === "cur";
          const atN = w.atNow;
          const pk = w.peak;
          return `
            <button type="button" data-cw-toggle="${w.id}" style="
              text-align:left;cursor:pointer;font-family:inherit;
              background:${isCur ? "#fdf4f6" : "#fcfbfa"};
              border:1px solid ${isCur ? "#eccad3" : "#e5dcde"};
              border-top:3.5px solid ${w.color};
              border-radius:10px;padding:9px 11px;
              opacity:${isOff ? 0.42 : 1};transition:opacity .15s;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                <span style="font-size:11.2px;font-weight:800;color:${w.color};">${esc(w.short)}</span>
                <span style="font-size:10px;font-weight:700;color:#78716c;">Base: ${fmtInt(w.baseVal)}/s</span>
              </div>
              <div style="display:flex;align-items:baseline;gap:8px;margin-top:4px;">
                <strong style="font-family:Newsreader,Georgia,serif;font-size:21px;line-height:1;color:${isCur ? "#901031" : "#1c1917"};">${atN ? fmtVal(valOf(atN)) : "—"}</strong>
                <span style="font-size:10.8px;color:#57534e;font-weight:700;">en ${alignMode === "onset" ? `t+${curNowT}` : `SE ${curNow?.isoWeek ?? 51}`}</span>
              </div>
              <div style="font-size:10.8px;color:#57534e;margin-top:4px;line-height:1.38;">
                Pico: <strong>${pk ? `${fmtInt(pk.obs)}/s (${fmtPct(pk.pct, 0)})` : "—"}</strong><br/>
                Acum. ${nWksSoFar} sem.: <strong>${fmtSigned(w.cumAtNow)}</strong>
              </div>
            </button>`;
        })
        .join("");

      bodyEl.innerHTML = `
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;padding:8px 10px;background:#faf7f7;border:1px solid #ebe2e4;border-radius:10px;">
          <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;">
            <div class="pill-group">
              <button type="button" class="pill-btn ${alignMode === "onset" ? "active" : ""}" data-cw-align="onset">Alineado al inicio de ola (t0)</button>
              <button type="button" class="pill-btn ${alignMode === "calendar" ? "active" : ""}" data-cw-align="calendar">Mismo calendario (Nov–Feb)</button>
            </div>
            <div class="pill-group">
              <button type="button" class="pill-btn ${metric === "pct" ? "active" : ""}" data-cw-met="pct">Exceso %</button>
              <button type="button" class="pill-btn ${metric === "exc" ? "active" : ""}" data-cw-met="exc">+Muertes/sem.</button>
              <button type="button" class="pill-btn ${metric === "obs" ? "active" : ""}" data-cw-met="obs">Total/sem.</button>
            </div>
            <div class="pill-group">
              <button type="button" class="pill-btn ${lugar === "ALL" ? "active" : ""}" data-cw-lg="ALL">Todos</button>
              <button type="button" class="pill-btn ${lugar === "EESS" ? "active" : ""}" data-cw-lg="EESS">EESS</button>
              <button type="button" class="pill-btn ${lugar === "DOM" ? "active" : ""}" data-cw-lg="DOM">Domicilio</button>
            </div>
          </div>
          <button type="button" class="btn primary" id="cw-btn-png" style="padding:5px 11px;font-size:12px;">⬇ Descargar PNG (16:9)</button>
        </div>

        <div style="background:#fdf6f7;border:1px solid #eccfd5;border-left:4px solid #901031;border-radius:10px;padding:9px 13px;font-size:12.5px;line-height:1.45;color:#292524;margin-bottom:10px;">
          ${calloutHtml}
        </div>

        <div style="position:relative;background:#ffffff;border:1px solid #ece4e6;border-radius:11px;padding:8px 8px 4px;">
          <svg id="cw-svg" viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;overflow:visible;" role="img" aria-label="Comparativa superpuesta de olas COVID-19 y brote actual 2026">
            ${yGrid.join("")}
            ${xGrid}
            ${markersTop}
            ${pathsSvg}
            ${endLabelsSvg}
            <line id="cw-hover-line" x1="0" y1="${pt}" x2="0" y2="${pt + ch}" stroke="#1c1917" stroke-width="1" stroke-dasharray="3 3" style="display:none;pointer-events:none;"/>
            <rect id="cw-hit" x="${pl}" y="${pt}" width="${cw}" height="${ch}" fill="transparent" style="cursor:crosshair;"/>
          </svg>
          <div id="cw-tip" style="display:none;position:absolute;top:10px;left:76px;background:rgba(28,25,23,0.95);color:#ffffff;font-size:11.5px;line-height:1.45;padding:8px 11px;border-radius:9px;pointer-events:none;z-index:6;box-shadow:0 6px 18px rgba(0,0,0,0.22);min-width:245px;"></div>
        </div>

        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(205px,1fr));gap:9px;margin-top:11px;">
          ${cardsHtml}
        </div>`;

      if (legendEl) {
        legendEl.innerHTML = `
          <span><strong>Criterio de alineación y rigor:</strong> Para neutralizar la expansión de cobertura SINADEF entre 2018 y 2026, cada ola COVID se mide frente a su <strong>propio nivel basal previo de 6–8 semanas</strong> (2020: ~2,619/s; 2021: ~3,082/s; 2022: ~3,129/s), y 2026 frente a la línea base 2024–25 (~3,120/s). El círculo hueco punteado muestra el ritmo preliminar anualizado de <strong>SE ${AN.daily_pulse?.open_iso_week ?? 52}*</strong> (${AN.daily_pulse?.open_week_days ?? 5}/7 días, sujeto a rezago). Pulsa una tarjeta para ocultar/mostrar esa ola.</span>`;
      }

      // Wire controls
      bodyEl.querySelectorAll("[data-cw-align]").forEach((b) =>
        b.addEventListener("click", () => { alignMode = b.dataset.cwAlign; draw(); })
      );
      bodyEl.querySelectorAll("[data-cw-met]").forEach((b) =>
        b.addEventListener("click", () => { metric = b.dataset.cwMet; draw(); })
      );
      bodyEl.querySelectorAll("[data-cw-lg]").forEach((b) =>
        b.addEventListener("click", () => { lugar = b.dataset.cwLg; draw(); })
      );
      bodyEl.querySelectorAll("[data-cw-toggle]").forEach((b) =>
        b.addEventListener("click", () => {
          const id = b.dataset.cwToggle;
          if (hiddenIds.has(id)) hiddenIds.delete(id);
          else if (waves.length - hiddenIds.size > 1) hiddenIds.add(id);
          draw();
        })
      );

      // Interactive hover across all waves at same time-slice t
      const svg = bodyEl.querySelector("#cw-svg");
      const hit = bodyEl.querySelector("#cw-hit");
      const vline = bodyEl.querySelector("#cw-hover-line");
      const tip = bodyEl.querySelector("#cw-tip");
      if (svg && hit && tip) {
        hit.addEventListener("mousemove", (e) => {
          const rect = svg.getBoundingClientRect();
          const relX = ((e.clientX - rect.left) / rect.width) * W;
          const frac = Math.max(0, Math.min(1, (relX - pl) / cw));
          const tVal = Math.round(tMin + frac * (tMax - tMin));
          const cx = xOf(tVal);
          vline.setAttribute("x1", cx.toFixed(1));
          vline.setAttribute("x2", cx.toFixed(1));
          vline.style.display = "block";

          const tkObj = xTicks.find((x) => x.t === tVal);
          const rows = visibleWaves
            .map((w) => {
              const p = w.pts.find((x) => x.t === tVal) || (w.partialPt && w.partialPt.t === tVal ? w.partialPt : null);
              if (!p) return "";
              const badge = p.isPartial ? ` <em>(parcial ${p.openDays}/7d)</em>` : p.isProvisional ? " <em>(prov.)</em>" : "";
              return `<div style="display:flex;justify-content:space-between;gap:12px;">
                <span style="color:${w.id === "cur" ? "#fda4af" : w.id === "w3" ? "#fcd34d" : "#cbd5e1"};font-weight:700;">● ${esc(w.short)}</span>
                <span><strong>${fmtVal(valOf(p))}</strong> <span style="color:#a8a29e;">(${fmtInt(p.obs)}/s · ${fmtShortDate(p.date)})${badge}</span></span>
              </div>`;
            })
            .filter(Boolean)
            .join("");

          if (rows) {
            tip.innerHTML = `<div style="font-weight:800;margin-bottom:4px;border-bottom:1px solid rgba(255,255,255,0.16);padding-bottom:3px;">Ventana: ${esc(tkObj?.lbl || `t=${tVal}`)} · ${esc(METRIC_LBL[metric])}</div>${rows}`;
            tip.style.left = frac > 0.55 ? "76px" : `${Math.min(rect.width - 280, Math.max(76, (cx / W) * rect.width + 16))}px`;
            tip.style.display = "block";
          }
        });
        hit.addEventListener("mouseleave", () => {
          vline.style.display = "none";
          tip.style.display = "none";
        });
      }

      // PNG export
      bodyEl.querySelector("#cw-btn-png")?.addEventListener("click", () => {
        const tText = `Olas COVID-19 (2020–2022) vs. Brote actual (Nov–Dic 2026) · ${LUGAR_LBL[lugar]}`;
        const sText = `${alignMode === "onset" ? "Superpuestas desde el inicio de cada ola (t0)" : "Superpuestas por calendario (Nov–Feb)"} · Métrica: ${METRIC_LBL[metric]} · Actual SE ${curNow?.isoWeek ?? 51}: ${fmtInt(curNow?.obs)}/sem. (${fmtPct(curNow?.pct, 1)}).`;
        exportCovidPng(svg, tText, sText, cutLabel, `${alignMode}_${metric}_${lugar}`);
      });
    }

    draw();
  };
})();
