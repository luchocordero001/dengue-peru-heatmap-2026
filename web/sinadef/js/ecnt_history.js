/* ========================================================================= */
/* SERIE HISTÓRICA 2018–2026 DE ENFERMEDADES CRÓNICAS Y RESPIRATORIAS (A–F)  */
/* Carga lazy de data/sinadef_ecnt_2018_2026.json bajo demanda en Explorar.  */
/* ========================================================================= */
(function () {
  "use strict";

  const DATA_URL = "data/sinadef_ecnt_2018_2026.json?v=20261229a";
  let cachedPayload = null;
  let loadPromise = null;

  const state = {
    cond: "diab",
    terr: "COSTA_9",
    slice: "ALL",
    mode: "count", // "count" | "pct"
  };

  const SLICE_LABELS = {
    ALL: "Todos",
    "AGE:<60": "<60 años",
    "AGE:60-79": "60–79 años",
    "AGE:80+": "80+ años",
    "LUG:EESS": "EESS",
    "LUG:DOM": "Domicilio",
    "SEG:SIS": "SIS",
    "SEG:ESSALUD": "EsSalud",
    "SEG:PRIVADOS": "Privados",
    "SEG:SANIDADES": "Sanidades",
  };

  const esc = (s) =>
    String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const fmtInt = (n) => (n == null || !Number.isFinite(Number(n)) ? "—" : Math.round(Number(n)).toLocaleString("en-US"));
  const fmtDec = (n) => (n == null || !Number.isFinite(Number(n)) ? "—" : Number(n).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
  const fmtPct = (n) => {
    if (n == null || !Number.isFinite(Number(n))) return "—";
    return `${n >= 0 ? "+" : ""}${n.toFixed(1)}%`;
  };

  function fmtCutDate(iso) {
    if (!iso) return "";
    const parts = String(iso).split("-");
    if (parts.length < 3) return iso;
    const months = ["ene.", "feb.", "mar.", "abr.", "may.", "jun.", "jul.", "ago.", "set.", "oct.", "nov.", "dic."];
    return `${parseInt(parts[2], 10)} ${months[parseInt(parts[1], 10) - 1] || ""} ${parts[0]}`;
  }

  function injectStyles() {
    if (document.getElementById("ecnt-hist-css")) return;
    const st = document.createElement("style");
    st.id = "ecnt-hist-css";
    st.textContent = `
      .ecnt-wrap { display: flex; flex-direction: column; gap: 12px; margin-top: 8px; }
      .ecnt-ctrl-box {
        background: #faf6f7; border: 1px solid #e7dcdf; border-radius: 11px;
        padding: 10px 13px; display: flex; flex-direction: column; gap: 9px;
      }
      .ecnt-ctrl-line {
        display: flex; flex-wrap: wrap; align-items: center; gap: 6px; justify-content: space-between;
      }
      .ecnt-grp { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; }
      .ecnt-lbl {
        font-size: 10.5px; font-weight: 800; text-transform: uppercase;
        letter-spacing: 0.05em; color: #78716c; margin-right: 2px;
      }
      .ecnt-pill {
        font-family: inherit; font-size: 11.8px; font-weight: 700; padding: 5px 10px;
        border-radius: 999px; border: 1px solid #dfd3d6; background: #fff; color: #57534e;
        cursor: pointer; transition: all 0.12s ease; line-height: 1.25;
      }
      .ecnt-pill:hover { border-color: #901031; color: #901031; }
      .ecnt-pill.active { background: #901031; color: #fff; border-color: #901031; }
      .ecnt-pill.is-teal:hover { border-color: #177b75; color: #177b75; }
      .ecnt-pill.is-teal.active { background: #177b75; color: #fff; border-color: #177b75; }
      .ecnt-pill.is-sub.active { background: #1c1917; color: #fff; border-color: #1c1917; }
      .ecnt-pill:disabled { opacity: 0.42; cursor: not-allowed; }
      .ecnt-select {
        font-family: inherit; font-size: 11.8px; font-weight: 600; padding: 5px 9px;
        border-radius: 8px; border: 1px solid #dfd3d6; background: #fff; color: #1c1917;
        cursor: pointer; max-width: 210px;
      }
      .ecnt-select.is-active { border-color: #177b75; background: #eef8f7; color: #115e59; font-weight: 700; }
      .ecnt-sep { color: #d6c8cc; margin: 0 2px; font-size: 12px; }
      .ecnt-kpis { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 9px; }
      .ecnt-kpi {
        background: #fff; border: 1px solid #e7dcdf; border-radius: 10px; padding: 10px 12px;
      }
      .ecnt-kpi.hi { background: #fdf1f4; border-color: #eccad3; }
      .ecnt-kpi span {
        display: block; font-size: 10px; font-weight: 800; text-transform: uppercase;
        letter-spacing: 0.04em; color: #78716c;
      }
      .ecnt-kpi strong {
        display: block; font-family: "Newsreader", Georgia, serif; font-size: 22px;
        font-weight: 700; color: #1c1917; line-height: 1.15; margin-top: 2px;
      }
      .ecnt-kpi.hi strong { color: #901031; }
      .ecnt-kpi small { display: block; font-size: 11px; color: #57534e; margin-top: 2px; line-height: 1.3; }
      .ecnt-chart-card {
        background: #fff; border: 1px solid #e7dcdf; border-radius: 12px; padding: 13px 16px;
      }
      .ecnt-head {
        display: flex; justify-content: space-between; align-items: flex-start;
        flex-wrap: wrap; gap: 8px; margin-bottom: 6px;
      }
      .ecnt-head h4 {
        font-family: "Newsreader", Georgia, serif; font-size: 18.5px; font-weight: 700;
        color: #1c1917; margin: 0; line-height: 1.2;
      }
      .ecnt-head p { font-size: 11.8px; color: #78716c; margin: 2px 0 0; }
      .ecnt-leg {
        display: flex; gap: 12px; flex-wrap: wrap; font-size: 11.3px; color: #57534e;
        align-items: center; margin-top: 4px;
      }
      .ecnt-leg-it { display: inline-flex; align-items: center; gap: 5px; font-weight: 600; }
      .ecnt-sw { width: 11px; height: 11px; border-radius: 3px; display: inline-block; }
      .ecnt-svg-box { position: relative; width: 100%; }
      .ecnt-svg-box svg { width: 100%; height: auto; display: block; }
      .ecnt-tip {
        position: absolute; pointer-events: none; background: rgba(28, 25, 23, 0.94);
        color: #fff; padding: 8px 11px; border-radius: 8px; font-size: 11.6px;
        line-height: 1.4; z-index: 30; box-shadow: 0 8px 20px rgba(0, 0, 0, 0.24);
        max-width: 280px;
      }
      .ecnt-note {
        margin-top: 8px; padding: 9px 12px; border-radius: 9px; background: #faf6f7;
        border-left: 3px solid #901031; font-size: 11.8px; color: #57534e; line-height: 1.42;
      }
      .ecnt-grid2 { display: grid; grid-template-columns: 1.18fr 1fr; gap: 12px; }
      .ecnt-tbl { width: 100%; border-collapse: collapse; font-size: 11.8px; }
      .ecnt-tbl th, .ecnt-tbl td { padding: 6px 7px; border-bottom: 1px solid #efe7e9; text-align: left; }
      .ecnt-tbl th {
        font-size: 10.2px; text-transform: uppercase; letter-spacing: 0.04em;
        color: #78716c; font-weight: 800;
      }
      .ecnt-tbl td.num, .ecnt-tbl th.num { text-align: right; font-variant-numeric: tabular-nums; }
      .ecnt-btn-png {
        font-family: inherit; font-size: 11.6px; font-weight: 700; padding: 6px 11px;
        border-radius: 8px; border: 1px solid #901031; background: #901031; color: #fff;
        cursor: pointer; white-space: nowrap;
      }
      .ecnt-btn-png:hover { background: #740c27; }
      .ecnt-hint { font-size: 11.2px; color: #78716c; font-style: italic; }
      @media (max-width: 980px) {
        .ecnt-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        .ecnt-grid2 { grid-template-columns: 1fr; }
      }
    `;
    document.head.appendChild(st);
  }

  function loadData() {
    if (cachedPayload) return Promise.resolve(cachedPayload);
    if (!loadPromise) {
      loadPromise = fetch(DATA_URL, { cache: "no-store" })
        .then((r) => {
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          return r.json();
        })
        .then((j) => {
          cachedPayload = j;
          return j;
        })
        .catch((err) => {
          loadPromise = null;
          throw err;
        });
    }
    return loadPromise;
  }

  function expandSparse(sparse, n) {
    const out = new Array(n).fill(0);
    if (!Array.isArray(sparse)) return out;
    for (let k = 0; k < sparse.length; k++) {
      const pair = sparse[k];
      if (pair && pair[0] >= 0 && pair[0] < n) out[pair[0]] = pair[1];
    }
    return out;
  }

  function getSeries(payload, terrKey, sliceKey, condId) {
    const n = payload.axes.length;
    const tObj = payload.territories[terrKey] || payload.territories.PERU;
    const sObj = tObj.slices[sliceKey] || tObj.slices.ALL;
    const raw = sObj[condId] || sObj.diab;
    const tot = raw.t || new Array(n).fill(0);
    const cov = expandSparse(raw.c, n);
    const deng = expandSparse(raw.d, n);
    const unat = tot.map((v, i) => Math.max(0, v - cov[i] - deng[i]));
    return { tot, cov, deng, unat };
  }

  function computeSummary(axes, ser) {
    const n = axes.length;
    const years = axes.map((a) => Number(a.slice(0, 4)));
    const weeks = axes.map((a) => Number(a.slice(6)));

    const meanWhere = (pred) => {
      let s = 0, c = 0;
      for (let i = 0; i < n; i++) {
        if (pred(i)) { s += ser.tot[i]; c++; }
      }
      return c ? s / c : 0;
    };

    const base1819 = meanWhere((i) => years[i] === 2018 || years[i] === 2019);
    const base2425 = meanWhere((i) => years[i] === 2024 || years[i] === 2025);

    const pctVs = (val, base) => (base >= 0.5 ? (100 * (val - base)) / base : null);

    const peakIn = (pred, base) => {
      let bestI = -1, bestV = -1;
      for (let i = 0; i < n; i++) {
        if (pred(i) && ser.tot[i] > bestV) {
          bestV = ser.tot[i];
          bestI = i;
        }
      }
      if (bestI < 0) return { idx: -1, se: "—", tot: 0, cov: 0, deng: 0, unat: 0, pct: null, unatPct: null };
      return {
        idx: bestI,
        se: axes[bestI],
        tot: ser.tot[bestI],
        cov: ser.cov[bestI],
        deng: ser.deng[bestI],
        unat: ser.unat[bestI],
        pct: pctVs(ser.tot[bestI], base),
        unatPct: pctVs(ser.unat[bestI], base),
      };
    };

    const atIdx = (idx, base) => {
      if (idx < 0 || idx >= n) return { idx: -1, se: "—", tot: 0, cov: 0, deng: 0, unat: 0, pct: null };
      return {
        idx,
        se: axes[idx],
        tot: ser.tot[idx],
        cov: ser.cov[idx],
        deng: ser.deng[idx],
        unat: ser.unat[idx],
        pct: pctVs(ser.tot[idx], base),
      };
    };

    const ola1 = peakIn((i) => years[i] === 2020 && weeks[i] >= 12 && weeks[i] <= 40, base1819);
    const ola2 = peakIn((i) => years[i] === 2021 && weeks[i] >= 1 && weeks[i] <= 30, base1819);
    const omic = peakIn((i) => years[i] === 2022 && weeks[i] >= 1 && weeks[i] <= 12, base1819);
    const deng24 = peakIn((i) => years[i] === 2024 && weeks[i] >= 8 && weeks[i] <= 20, base2425);
    const lastW = atIdx(n - 1, base2425);
    const prevW = atIdx(n - 2, base2425);

    const pctSeries = axes.map((_, i) => {
      if (years[i] === 2023) return null;
      const b = years[i] <= 2022 ? base1819 : base2425;
      return pctVs(ser.tot[i], b);
    });

    return { base1819, base2425, ola1, ola2, omic, deng24, prevW, lastW, pctSeries };
  }

  const NS = "http://www.w3.org/2000/svg";
  function svgEl(tag, attrs = {}, text) {
    const node = document.createElementNS(NS, tag);
    Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, v));
    if (text != null) node.textContent = text;
    return node;
  }

  function exportPng(svgNode, meta, condMeta, terrLabel, sliceLabel, sm) {
    const xml = new XMLSerializer().serializeToString(svgNode);
    const blob = new Blob([xml], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = 1920;
      canvas.height = 1080;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, 1920, 1080);
      ctx.fillStyle = "#901031";
      ctx.fillRect(0, 0, 1920, 10);

      ctx.fillStyle = "#901031";
      ctx.font = "800 18px Inter, Plus Jakarta Sans, sans-serif";
      ctx.fillText("SERIE HISTÓRICA SINADEF 2018–2026 · ENFERMEDADES CRÓNICAS Y RESPIRATORIAS (COVID VS. DIC. 2026)", 64, 58);

      const sliceSuffix = sliceLabel && sliceLabel !== "Todos" ? ` · ${sliceLabel}` : "";
      ctx.fillStyle = "#1c1917";
      ctx.font = "700 40px Newsreader, Georgia, serif";
      ctx.fillText(`${condMeta.label} · ${terrLabel}${sliceSuffix}`, 64, 112);

      const lastLabel = sm.lastW.se.replace("2026-S", "SE ");
      ctx.fillStyle = "#57534e";
      ctx.font = "600 19px Inter, Plus Jakarta Sans, sans-serif";
      ctx.fillText(
        `Base 18–19: ${fmtDec(sm.base1819)}/sem · Ola 1: ${fmtInt(sm.ola1.tot)}/sem · Ómicron 22: ${fmtInt(sm.omic.tot)}/sem · Base 24–25: ${fmtDec(sm.base2425)}/sem · ${lastLabel} 2026: ${fmtInt(sm.lastW.tot)}/sem (${fmtPct(sm.lastW.pct)})`,
        64,
        150
      );

      ctx.drawImage(img, 40, 188, 1840, 765);

      ctx.fillStyle = "#78716c";
      ctx.font = "500 16px Inter, Plus Jakarta Sans, sans-serif";
      ctx.fillText(
        `Fuente: SINADEF-REUNIS (2018–2026, corte ${fmtCutDate(meta.last_complete_sunday)}) · Monitor de Mortalidad en el Perú · Luis Cordero Muñoz · dengue-peru-heatmap-2026.pages.dev/sinadef/#cronicas`,
        64,
        1034
      );
      URL.revokeObjectURL(url);
      const a = document.createElement("a");
      a.download = `sinadef_2018_2026_${state.cond}_${state.terr.replace(/[^a-zA-Z0-9]+/g, "_")}_${state.slice.replace(/[^a-zA-Z0-9]+/g, "_")}.png`;
      a.href = canvas.toDataURL("image/png");
      a.click();
    };
    img.src = url;
  }

  function renderUI(container, legendEl, payload) {
    injectStyles();
    const meta = payload.meta;
    const axes = payload.axes;
    const n = axes.length;

    const terrObj = payload.territories[state.terr] || payload.territories.COSTA_9;
    if (!terrObj.has_slices && state.slice !== "ALL") state.slice = "ALL";
    const hasSlices = Boolean(terrObj.has_slices);
    const condMeta = meta.conditions.find((c) => c.id === state.cond) || meta.conditions[0];

    const ser = getSeries(payload, state.terr, state.slice, state.cond);
    const sm = computeSummary(axes, ser);
    const lastSeShort = `SE ${String(meta.max_week_2026).padStart(2, "0")}`;
    const prevSeShort = `SE ${String(Math.max(1, meta.max_week_2026 - 1)).padStart(2, "0")}`;
    const dengShare = sm.lastW.tot > 0 ? ((100 * sm.lastW.deng) / sm.lastW.tot).toFixed(1) : "0.0";
    const sliceLabel = SLICE_LABELS[state.slice] || "Todos";

    const isReg = state.terr.startsWith("REG:");
    const isDiris = state.terr.startsWith("DIRIS:");

    container.innerHTML = `
      <div class="ecnt-wrap">
        <div class="ecnt-ctrl-box">
          <div class="ecnt-ctrl-line">
            <div class="ecnt-grp" role="group" aria-label="Condición clínica">
              <span class="ecnt-lbl">Condición (A–F):</span>
              ${meta.conditions
                .map(
                  (c) =>
                    `<button type="button" class="ecnt-pill ${state.cond === c.id ? "active" : ""}" data-ecnt-cond="${c.id}">${esc(c.label)}</button>`
                )
                .join("")}
            </div>
            <div class="ecnt-grp">
              <button type="button" class="ecnt-btn-png" id="ecnt-btn-png">⬇ PNG (16:9)</button>
            </div>
          </div>

          <div class="ecnt-ctrl-line">
            <div class="ecnt-grp" role="group" aria-label="Territorio">
              <span class="ecnt-lbl">Territorio:</span>
              ${meta.macro_keys
                .map((tk) => {
                  const t = payload.territories[tk];
                  if (!t) return "";
                  return `<button type="button" class="ecnt-pill is-teal ${state.terr === tk ? "active" : ""}" data-ecnt-terr="${esc(tk)}">${esc(t.label)}</button>`;
                })
                .join("")}
              <select id="ecnt-sel-reg" class="ecnt-select ${isReg ? "is-active" : ""}" aria-label="Elegir región">
                <option value="">Región (26)…</option>
                ${meta.region_keys
                  .map((rk) => {
                    const t = payload.territories[rk];
                    return t ? `<option value="${esc(rk)}" ${state.terr === rk ? "selected" : ""}>${esc(t.label)}</option>` : "";
                  })
                  .join("")}
              </select>
              <select id="ecnt-sel-diris" class="ecnt-select ${isDiris ? "is-active" : ""}" aria-label="Elegir DIRIS Lima">
                <option value="">DIRIS Lima (4)…</option>
                ${meta.diris_keys
                  .map((dk) => {
                    const t = payload.territories[dk];
                    return t ? `<option value="${esc(dk)}" ${state.terr === dk ? "selected" : ""}>${esc(t.label)}</option>` : "";
                  })
                  .join("")}
              </select>
            </div>

            <div class="ecnt-grp" role="group" aria-label="Escala">
              <span class="ecnt-lbl">Escala:</span>
              <button type="button" class="ecnt-pill ${state.mode === "count" ? "active" : ""}" data-ecnt-mode="count">Conteo semanal (apilado)</button>
              <button type="button" class="ecnt-pill ${state.mode === "pct" ? "active" : ""}" data-ecnt-mode="pct">% sobre base propia</button>
            </div>
          </div>

          <div class="ecnt-ctrl-line" style="border-top:1px solid #ece2e4;padding-top:8px;">
            <div class="ecnt-grp" role="group" aria-label="Filtros demográficos y de seguro">
              <span class="ecnt-lbl">Filtro:</span>
              <button type="button" class="ecnt-pill is-sub ${state.slice === "ALL" ? "active" : ""}" data-ecnt-slice="ALL">Todos</button>
              <span class="ecnt-sep">|</span>
              <span class="ecnt-lbl">Edad:</span>
              ${["AGE:<60", "AGE:60-79", "AGE:80+"]
                .map(
                  (sk) =>
                    `<button type="button" class="ecnt-pill is-sub ${state.slice === sk ? "active" : ""}" data-ecnt-slice="${sk}" ${hasSlices ? "" : "disabled"}>${SLICE_LABELS[sk].replace(" años", "")}</button>`
                )
                .join("")}
              <span class="ecnt-sep">|</span>
              <span class="ecnt-lbl">Lugar:</span>
              ${["LUG:EESS", "LUG:DOM"]
                .map(
                  (sk) =>
                    `<button type="button" class="ecnt-pill is-sub ${state.slice === sk ? "active" : ""}" data-ecnt-slice="${sk}" ${hasSlices ? "" : "disabled"}>${SLICE_LABELS[sk]}</button>`
                )
                .join("")}
              <span class="ecnt-sep">|</span>
              <span class="ecnt-lbl">Seguro:</span>
              ${["SEG:SIS", "SEG:ESSALUD", "SEG:PRIVADOS", "SEG:SANIDADES"]
                .map(
                  (sk) =>
                    `<button type="button" class="ecnt-pill is-sub ${state.slice === sk ? "active" : ""}" data-ecnt-slice="${sk}" ${hasSlices ? "" : "disabled"}>${SLICE_LABELS[sk]}</button>`
                )
                .join("")}
            </div>
            ${
              hasSlices
                ? ""
                : `<span class="ecnt-hint">Filtros Edad/Lugar/Seguro disponibles en Perú, Costa (9 reg.), Lima+Callao y Lima Metro.</span>`
            }
          </div>
        </div>

        <div class="ecnt-kpis">
          <div class="ecnt-kpi">
            <span>Base 18–19 → 24–25</span>
            <strong>${fmtDec(sm.base1819)} → ${fmtDec(sm.base2425)}</strong>
            <small>promedio semanal (expansión SINADEF)</small>
          </div>
          <div class="ecnt-kpi">
            <span>Pico COVID Ola 1 (2020)</span>
            <strong>${fmtInt(sm.ola1.tot)} /sem.</strong>
            <small>${fmtPct(sm.ola1.pct)} · sin COVID: <b>${fmtInt(sm.ola1.unat)}</b> (${fmtPct(sm.ola1.unatPct)})</small>
          </div>
          <div class="ecnt-kpi">
            <span>Pico Ómicron (2022)</span>
            <strong>${fmtInt(sm.omic.tot)} /sem.</strong>
            <small>${fmtPct(sm.omic.pct)} vs. base 18–19 (${esc(sm.omic.se)})</small>
          </div>
          <div class="ecnt-kpi">
            <span>Mega-brote Dengue 2024</span>
            <strong>${fmtInt(sm.deng24.tot)} /sem.</strong>
            <small>${fmtPct(sm.deng24.pct)} vs. base 24–25 (con dengue: ${fmtInt(sm.deng24.deng)})</small>
          </div>
          <div class="ecnt-kpi hi">
            <span>Diciembre 2026 · ${lastSeShort} (prov.)</span>
            <strong>${fmtInt(sm.lastW.tot)} /sem.</strong>
            <small><b>${fmtPct(sm.lastW.pct)}</b> vs. base 24–25 · con dengue: <b>${fmtInt(sm.lastW.deng)} (${dengShare}%)</b></small>
          </div>
        </div>

        <div class="ecnt-chart-card">
          <div class="ecnt-head">
            <div>
              <h4>${esc(condMeta.label)} · ${esc(terrObj.label)}${state.slice !== "ALL" ? ` · ${esc(sliceLabel)}` : ""} · 2018–2026</h4>
              <p>${esc(condMeta.desc)}</p>
            </div>
            <div class="ecnt-leg" id="ecnt-main-leg"></div>
          </div>
          <div class="ecnt-svg-box">
            <svg id="ecnt-main-svg" viewBox="0 0 1240 370" role="img" aria-label="Serie semanal 2018 a 2026"></svg>
            <div class="ecnt-tip" id="ecnt-tip" hidden></div>
          </div>
          <div class="ecnt-note">
            <strong>Lectura metodológica (expansión de cobertura SINADEF):</strong> entre 2018 y 2025 la cobertura nacional del SINADEF creció de ~116k a ~170k actas/año y cayó en <strong>2023 (zona gris: quiebre DNIe)</strong>. Cambia a <strong>«% sobre base propia»</strong> para comparar COVID (vs. base 2018–19) y diciembre 2026 (vs. base 2024–25) neutralizando ese cambio de cobertura. Menciones A–F no son mutuamente excluyentes entre condiciones.
          </div>
        </div>

        <div class="ecnt-grid2">
          <div class="ecnt-chart-card">
            <div class="ecnt-head">
              <div>
                <h4>Contraste geográfico (${esc(condMeta.label)})</h4>
                <p>Costa (9 reg.) vs. Sierra/Selva (17 reg.) en % sobre base propia (total territorial).</p>
              </div>
              <div class="ecnt-leg">
                <span class="ecnt-leg-it"><span class="ecnt-sw" style="background:#901031;"></span>Costa (9 reg.)</span>
                <span class="ecnt-leg-it"><span class="ecnt-sw" style="background:#177b75;"></span>Sierra / Selva (17)</span>
              </div>
            </div>
            <div class="ecnt-svg-box">
              <svg id="ecnt-geo-svg" viewBox="0 0 700 250" role="img" aria-label="Contraste geográfico Costa vs Sierra y Selva"></svg>
            </div>
          </div>

          <div class="ecnt-chart-card">
            <div class="ecnt-head">
              <div>
                <h4>Picos históricos comparados</h4>
                <p>${esc(terrObj.label)}${state.slice !== "ALL" ? ` · ${esc(sliceLabel)}` : ""} · Corte ${fmtCutDate(meta.last_complete_sunday)}</p>
              </div>
            </div>
            <table class="ecnt-tbl">
              <thead>
                <tr>
                  <th>Episodio / Periodo</th>
                  <th class="num">Total/sem.</th>
                  <th class="num">Sin COVID/Deng.</th>
                  <th class="num">% vs. base</th>
                </tr>
              </thead>
              <tbody id="ecnt-hist-tbody"></tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    // ---- Draw Main SVG ----
    const svg = container.querySelector("#ecnt-main-svg");
    const leg = container.querySelector("#ecnt-main-leg");
    const W = 1240, H = 370, pl = 60, pr = 26, pt = 28, pb = 38;
    const cw = W - pl - pr, ch = H - pt - pb;
    const sx = (i) => pl + (i / (n - 1)) * cw;

    // 2023 DNIe gray band
    const x23a = sx(5 * 52), x23b = sx(6 * 52 - 1);
    svg.appendChild(svgEl("rect", { x: x23a, y: pt, width: x23b - x23a, height: ch, fill: "#ede9ea", opacity: "0.78" }));
    svg.appendChild(svgEl("text", { x: (x23a + x23b) / 2, y: pt + 15, "text-anchor": "middle", "font-size": "10.5", "font-weight": "700", fill: "#78716c" }, "2023: quiebre DNIe"));

    // Highlight last 5 weeks of 2026
    const x26a = sx(Math.max(0, n - 5)), x26b = sx(n - 1);
    svg.appendChild(svgEl("rect", { x: x26a, y: pt, width: x26b - x26a + 4, height: ch, fill: "#fdf1f4" }));

    // Year gridlines & labels
    for (let yr = 2018; yr <= 2026; yr++) {
      const ix = (yr - 2018) * 52;
      if (ix >= n) continue;
      const x = sx(ix);
      svg.appendChild(svgEl("line", { x1: x, y1: pt, x2: x, y2: pt + ch, stroke: "#eee6e8", "stroke-width": "1" }));
      const midX = sx(Math.min(n - 1, ix + 26));
      svg.appendChild(
        svgEl(
          "text",
          {
            x: midX,
            y: H - 12,
            "text-anchor": "middle",
            "font-size": "11.5",
            "font-weight": yr === 2026 ? "800" : "600",
            fill: yr === 2026 ? "#901031" : "#57534e",
          },
          String(yr)
        )
      );
    }

    if (state.mode === "count") {
      leg.innerHTML = `
        <span class="ecnt-leg-it"><span class="ecnt-sw" style="background:#901031;"></span>Sin COVID ni Dengue</span>
        <span class="ecnt-leg-it"><span class="ecnt-sw" style="background:#2563eb;opacity:.45;"></span>+Mención COVID</span>
        <span class="ecnt-leg-it"><span class="ecnt-sw" style="background:#f59e0b;"></span>+Mención Dengue</span>
        <span class="ecnt-leg-it"><span class="ecnt-sw" style="background:#177b75;height:3px;"></span>Base por época</span>
      `;
      const maxY = Math.max(...ser.tot, 10) * 1.14;
      const sy = (v) => pt + ch - (v / maxY) * ch;

      for (let k = 0; k <= 4; k++) {
        const v = (maxY * k) / 4;
        const y = sy(v);
        svg.appendChild(svgEl("line", { x1: pl, y1: y, x2: W - pr, y2: y, stroke: "#f0e8ea", "stroke-width": "1" }));
        svg.appendChild(svgEl("text", { x: pl - 8, y: y + 4, "text-anchor": "end", "font-size": "10.8", fill: "#78716c" }, fmtInt(v)));
      }

      const uPlusD = ser.unat.map((v, i) => v + ser.deng[i]);
      const bandPath = (loArr, hiArr) => {
        const top = hiArr.map((v, i) => `${sx(i).toFixed(1)},${sy(v).toFixed(1)}`);
        const bot = loArr.slice().reverse().map((v, j) => `${sx(n - 1 - j).toFixed(1)},${sy(v).toFixed(1)}`);
        return top.concat(bot).join(" ");
      };

      svg.appendChild(svgEl("polygon", { points: bandPath(new Array(n).fill(0), ser.unat), fill: "#901031", "fill-opacity": "0.18" }));
      svg.appendChild(svgEl("polygon", { points: bandPath(ser.unat, uPlusD), fill: "#f59e0b", "fill-opacity": "0.95" }));
      svg.appendChild(svgEl("polygon", { points: bandPath(uPlusD, ser.tot), fill: "#2563eb", "fill-opacity": "0.35" }));

      svg.appendChild(svgEl("polyline", { points: ser.tot.map((v, i) => `${sx(i).toFixed(1)},${sy(v).toFixed(1)}`).join(" "), fill: "none", stroke: "#1c1917", "stroke-width": "1.8" }));
      svg.appendChild(svgEl("polyline", { points: ser.unat.map((v, i) => `${sx(i).toFixed(1)},${sy(v).toFixed(1)}`).join(" "), fill: "none", stroke: "#901031", "stroke-width": "1.5" }));

      svg.appendChild(svgEl("line", { x1: sx(0), y1: sy(sm.base1819), x2: sx(5 * 52 - 1), y2: sy(sm.base1819), stroke: "#177b75", "stroke-width": "1.7", "stroke-dasharray": "5 4" }));
      svg.appendChild(svgEl("line", { x1: sx(6 * 52), y1: sy(sm.base2425), x2: sx(n - 1), y2: sy(sm.base2425), stroke: "#177b75", "stroke-width": "1.7", "stroke-dasharray": "5 4" }));

      const ann = (idx, txt, col, anchor = "middle") => {
        if (idx < 0 || idx >= n) return;
        const x = sx(idx), y = sy(ser.tot[idx]);
        svg.appendChild(svgEl("circle", { cx: x, cy: y, r: "4", fill: col, stroke: "#fff", "stroke-width": "1.4" }));
        svg.appendChild(
          svgEl(
            "text",
            {
              x: anchor === "end" ? Math.min(W - pr - 2, x - 4) : x,
              y: Math.max(pt + 12, y - 9),
              "text-anchor": anchor,
              "font-size": "10.8",
              "font-weight": "800",
              fill: col,
            },
            txt
          )
        );
      };
      ann(sm.ola1.idx, `Ola 1: ${fmtInt(sm.ola1.tot)}`, "#1d4e89");
      ann(sm.ola2.idx, `Ola 2: ${fmtInt(sm.ola2.tot)}`, "#1d4e89");
      ann(sm.omic.idx, `Ómicron: ${fmtInt(sm.omic.tot)}`, "#1d4e89");
      ann(n - 1, `${lastSeShort}: ${fmtInt(sm.lastW.tot)} (${fmtPct(sm.lastW.pct)})`, "#901031", "end");
    } else {
      leg.innerHTML = `
        <span class="ecnt-leg-it"><span class="ecnt-sw" style="background:#1d4e89;"></span>2018–2022 vs. base 18–19</span>
        <span class="ecnt-leg-it"><span class="ecnt-sw" style="background:#901031;"></span>2024–2026 vs. base 24–25</span>
        <span class="ecnt-leg-it"><span class="ecnt-sw" style="background:#177b75;height:3px;"></span>0% (base propia)</span>
      `;
      const valid = sm.pctSeries.filter((v) => v != null && Number.isFinite(v));
      const minY = Math.min(-30, Math.floor((valid.length ? Math.min(...valid) : -25) / 25) * 25);
      const maxY = Math.max(100, Math.ceil(((valid.length ? Math.max(...valid) : 100) + 25) / 50) * 50);
      const sy = (v) => pt + ch - ((v - minY) / (maxY - minY)) * ch;

      const step = maxY - minY > 400 ? 100 : 50;
      for (let v = Math.ceil(minY / step) * step; v <= maxY; v += step) {
        const y = sy(v);
        svg.appendChild(
          svgEl("line", {
            x1: pl, y1: y, x2: W - pr, y2: y,
            stroke: v === 0 ? "#177b75" : "#f0e8ea",
            "stroke-width": v === 0 ? "1.6" : "1",
            "stroke-dasharray": v === 0 ? "5 4" : "",
          })
        );
        svg.appendChild(
          svgEl(
            "text",
            { x: pl - 8, y: y + 4, "text-anchor": "end", "font-size": "10.8", fill: v === 0 ? "#177b75" : "#78716c", "font-weight": v === 0 ? "700" : "400" },
            `${v >= 0 ? "+" : ""}${v}%`
          )
        );
      }

      const drawSeg = (i0, i1, col) => {
        const pts = [];
        for (let i = i0; i <= i1; i++) {
          if (sm.pctSeries[i] != null) pts.push(`${sx(i).toFixed(1)},${sy(sm.pctSeries[i]).toFixed(1)}`);
        }
        if (pts.length) svg.appendChild(svgEl("polyline", { points: pts.join(" "), fill: "none", stroke: col, "stroke-width": "2.1" }));
      };
      drawSeg(0, 5 * 52 - 1, "#1d4e89");
      drawSeg(6 * 52, n - 1, "#901031");

      const lastV = sm.pctSeries[n - 1];
      if (lastV != null) {
        svg.appendChild(svgEl("circle", { cx: sx(n - 1), cy: sy(lastV), r: "4.6", fill: "#901031", stroke: "#fff", "stroke-width": "1.5" }));
        svg.appendChild(svgEl("text", { x: sx(n - 1) - 6, y: Math.max(pt + 13, sy(lastV) - 10), "text-anchor": "end", "font-size": "11.5", "font-weight": "800", fill: "#901031" }, `${lastSeShort}: ${fmtPct(lastV)}`));
      }
    }

    // Hover interaction
    const tip = container.querySelector("#ecnt-tip");
    const vline = svgEl("line", { x1: pl, y1: pt, x2: pl, y2: pt + ch, stroke: "#901031", "stroke-width": "1", "stroke-dasharray": "3 3", visibility: "hidden" });
    svg.appendChild(vline);
    const hit = svgEl("rect", { x: pl, y: pt, width: cw, height: ch, fill: "transparent", style: "cursor:crosshair;" });
    hit.addEventListener("mousemove", (ev) => {
      const r = svg.getBoundingClientRect();
      const relX = ((ev.clientX - r.left) / r.width) * W;
      const idx = Math.max(0, Math.min(n - 1, Math.round(((relX - pl) / cw) * (n - 1))));
      const cx = sx(idx);
      vline.setAttribute("x1", cx);
      vline.setAttribute("x2", cx);
      vline.setAttribute("visibility", "visible");
      const pct = sm.pctSeries[idx];
      tip.innerHTML =
        `<strong>${esc(axes[idx])}</strong> · ${esc(terrObj.label)}${state.slice !== "ALL" ? ` (${esc(sliceLabel)})` : ""}<br>` +
        `Total ${esc(condMeta.label)}: <b>${fmtInt(ser.tot[idx])}</b>${pct != null ? ` (${fmtPct(pct)})` : " (2023 DNIe)"}<br>` +
        `Sin COVID/Dengue: <b>${fmtInt(ser.unat[idx])}</b><br>` +
        `+COVID: ${fmtInt(ser.cov[idx])} · +Dengue: <b>${fmtInt(ser.deng[idx])}</b>`;
      tip.hidden = false;
      const px = Math.min(r.width - 255, Math.max(10, ev.clientX - r.left + 14));
      tip.style.left = `${px}px`;
      tip.style.top = "12px";
    });
    hit.addEventListener("mouseleave", () => {
      tip.hidden = true;
      vline.setAttribute("visibility", "hidden");
    });
    svg.appendChild(hit);

    // ---- Draw Geographic Contrast SVG (Costa 9 vs Sierra/Selva) ----
    const gsvg = container.querySelector("#ecnt-geo-svg");
    const cSm = computeSummary(axes, getSeries(payload, "COSTA_9", "ALL", state.cond));
    const sSm = computeSummary(axes, getSeries(payload, "SIERRA_SELVA", "ALL", state.cond));
    const cPct = cSm.pctSeries;
    const sPct = sSm.pctSeries;
    const gAll = cPct.concat(sPct).filter((v) => v != null && Number.isFinite(v));
    const gMin = Math.min(-30, Math.floor((gAll.length ? Math.min(...gAll) : -30) / 50) * 50);
    const gMax = Math.max(120, Math.ceil(((gAll.length ? Math.max(...gAll) : 120) + 25) / 50) * 50);
    const GW = 700, GH = 250, gpl = 50, gpr = 18, gpt = 18, gpb = 30;
    const gcw = GW - gpl - gpr, gch = GH - gpt - gpb;
    const gsx = (i) => gpl + (i / (n - 1)) * gcw;
    const gsy = (v) => gpt + gch - ((v - gMin) / (gMax - gMin)) * gch;

    gsvg.appendChild(svgEl("rect", { x: gsx(5 * 52), y: gpt, width: gsx(6 * 52 - 1) - gsx(5 * 52), height: gch, fill: "#ede9ea", opacity: "0.75" }));
    const gStep = gMax - gMin > 350 ? 100 : 50;
    for (let v = Math.ceil(gMin / gStep) * gStep; v <= gMax; v += gStep) {
      const y = gsy(v);
      gsvg.appendChild(svgEl("line", { x1: gpl, y1: y, x2: GW - gpr, y2: y, stroke: v === 0 ? "#78716c" : "#f0e8ea", "stroke-width": v === 0 ? "1.3" : "1", "stroke-dasharray": v === 0 ? "4 3" : "" }));
      gsvg.appendChild(svgEl("text", { x: gpl - 6, y: y + 3.5, "text-anchor": "end", "font-size": "9.8", fill: "#78716c" }, `${v >= 0 ? "+" : ""}${v}%`));
    }
    for (let yr = 2018; yr <= 2026; yr++) {
      gsvg.appendChild(svgEl("text", { x: gsx(Math.min(n - 1, (yr - 2018) * 52 + 26)), y: GH - 9, "text-anchor": "middle", "font-size": "10", "font-weight": yr === 2026 ? "800" : "500", fill: yr === 2026 ? "#901031" : "#78716c" }, String(yr)));
    }
    const drawGeo = (arr, col, sw) => {
      [[0, 5 * 52 - 1], [6 * 52, n - 1]].forEach(([a, b]) => {
        const pts = [];
        for (let i = a; i <= b; i++) if (arr[i] != null) pts.push(`${gsx(i).toFixed(1)},${gsy(arr[i]).toFixed(1)}`);
        if (pts.length) gsvg.appendChild(svgEl("polyline", { points: pts.join(" "), fill: "none", stroke: col, "stroke-width": sw }));
      });
    };
    drawGeo(sPct, "#177b75", "1.7");
    drawGeo(cPct, "#901031", "2.1");
    if (cPct[n - 1] != null) {
      gsvg.appendChild(svgEl("circle", { cx: gsx(n - 1), cy: gsy(cPct[n - 1]), r: "4.2", fill: "#901031", stroke: "#fff", "stroke-width": "1.3" }));
      gsvg.appendChild(svgEl("text", { x: gsx(n - 1) - 6, y: Math.max(gpt + 12, gsy(cPct[n - 1]) - 8), "text-anchor": "end", "font-size": "10.8", "font-weight": "800", fill: "#901031" }, `Costa: ${fmtPct(cPct[n - 1])}`));
    }
    if (sPct[n - 1] != null) {
      gsvg.appendChild(svgEl("circle", { cx: gsx(n - 1), cy: gsy(sPct[n - 1]), r: "3.8", fill: "#177b75", stroke: "#fff", "stroke-width": "1.2" }));
      gsvg.appendChild(svgEl("text", { x: gsx(n - 1) - 6, y: Math.min(gpt + gch - 4, gsy(sPct[n - 1]) + 14), "text-anchor": "end", "font-size": "10.2", "font-weight": "800", fill: "#177b75" }, `Sierra/Selva: ${fmtPct(sPct[n - 1])}`));
    }

    // ---- Historical Table ----
    const rows = [
      ["Base pre-COVID (2018–19)", fmtDec(sm.base1819), fmtDec(sm.base1819), "0.0% (ref. 18–19)"],
      [`COVID Ola 1 (${sm.ola1.se})`, fmtInt(sm.ola1.tot), `${fmtInt(sm.ola1.unat)} (${fmtPct(sm.ola1.unatPct)})`, fmtPct(sm.ola1.pct)],
      [`COVID Ola 2 (${sm.ola2.se})`, fmtInt(sm.ola2.tot), `${fmtInt(sm.ola2.unat)} (${fmtPct(sm.ola2.unatPct)})`, fmtPct(sm.ola2.pct)],
      [`COVID Ómicron (${sm.omic.se})`, fmtInt(sm.omic.tot), `${fmtInt(sm.omic.unat)} (${fmtPct(sm.omic.unatPct)})`, fmtPct(sm.omic.pct)],
      ["Base pos-DNIe (2024–25)", fmtDec(sm.base2425), fmtDec(sm.base2425), "0.0% (ref. 24–25)"],
      [`Mega-Dengue 2024 (${sm.deng24.se})`, fmtInt(sm.deng24.tot), `${fmtInt(sm.deng24.unat)} (+Deng: ${fmtInt(sm.deng24.deng)})`, fmtPct(sm.deng24.pct)],
      [`Diciembre 2026 · ${prevSeShort}`, fmtInt(sm.prevW.tot), `${fmtInt(sm.prevW.unat)} (+Deng: ${fmtInt(sm.prevW.deng)})`, fmtPct(sm.prevW.pct)],
      [`Diciembre 2026 · ${lastSeShort} (prov.)`, fmtInt(sm.lastW.tot), `${fmtInt(sm.lastW.unat)} (+Deng: ${fmtInt(sm.lastW.deng)})`, fmtPct(sm.lastW.pct)],
    ];
    container.querySelector("#ecnt-hist-tbody").innerHTML = rows
      .map(
        (r, i) => `
        <tr style="${i === rows.length - 1 ? "background:#fdf1f4;font-weight:800;color:#901031;" : ""}">
          <td>${esc(r[0])}</td>
          <td class="num">${esc(r[1])}</td>
          <td class="num">${esc(r[2])}</td>
          <td class="num">${esc(r[3])}</td>
        </tr>`
      )
      .join("");

    if (legendEl) {
      legendEl.innerHTML = `<span style="font-size:11.5px;color:var(--muted);">Serie larga 9 años (${n} semanas · 2018–2026) · Corte SINADEF ${fmtCutDate(meta.last_complete_sunday)} · Enlace directo: <code>#cronicas</code></span>`;
    }

    // ---- Bind events ----
    container.querySelectorAll("[data-ecnt-cond]").forEach((b) =>
      b.addEventListener("click", () => {
        state.cond = b.dataset.ecntCond;
        renderUI(container, legendEl, payload);
      })
    );
    container.querySelectorAll("[data-ecnt-terr]").forEach((b) =>
      b.addEventListener("click", () => {
        state.terr = b.dataset.ecntTerr;
        renderUI(container, legendEl, payload);
      })
    );
    container.querySelector("#ecnt-sel-reg")?.addEventListener("change", (e) => {
      if (e.target.value) {
        state.terr = e.target.value;
        renderUI(container, legendEl, payload);
      }
    });
    container.querySelector("#ecnt-sel-diris")?.addEventListener("change", (e) => {
      if (e.target.value) {
        state.terr = e.target.value;
        renderUI(container, legendEl, payload);
      }
    });
    container.querySelectorAll("[data-ecnt-mode]").forEach((b) =>
      b.addEventListener("click", () => {
        state.mode = b.dataset.ecntMode;
        renderUI(container, legendEl, payload);
      })
    );
    container.querySelectorAll("[data-ecnt-slice]").forEach((b) =>
      b.addEventListener("click", () => {
        if (b.disabled) return;
        state.slice = b.dataset.ecntSlice;
        renderUI(container, legendEl, payload);
      })
    );
    container.querySelector("#ecnt-btn-png")?.addEventListener("click", () => {
      const runExport = () => exportPng(svg, meta, condMeta, terrObj.label, sliceLabel, sm);
      if (window.ObsAccessGate) {
        window.ObsAccessGate.require("ecnt_2018_2026_png", runExport, {
          title: "Descargar lámina histórica 2018–2026 (PNG 16:9)",
          cta: "Desbloquear y descargar PNG →",
        });
      } else {
        runExport();
      }
    });
  }

  window.renderEcntHistory = function renderEcntHistory(container, legendEl) {
    if (!container) return;
    if (cachedPayload) {
      renderUI(container, legendEl, cachedPayload);
      return;
    }
    container.innerHTML = `<div class="loading-box">Cargando serie histórica SINADEF 2018–2026 (468 semanas · 35 territorios)…</div>`;
    loadData()
      .then((payload) => renderUI(container, legendEl, payload))
      .catch((err) => {
        container.innerHTML = `<div class="loading-box" style="color:#901031;">No se pudo cargar la serie histórica 2018–2026 (${esc(err.message)}).</div>`;
      });
  };
})();
