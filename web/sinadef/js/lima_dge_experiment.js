/* ========================================================================= */
/* EXPERIMENTO NATURAL INTRA-LIMA: ALTO DENGUE DGE VS. BAJO DENGUE DGE       */
/* 4 paneles interactivos (Total, Neumonía 80+ EESS, Cardio, Clínicas Priv.) */
/* dentro de #tab-explicar (#bloque-experimento-lima, hash #experimento-lima)*/
/* ========================================================================= */
(function () {
  "use strict";

  let curRange = "recent"; // "recent" (SE 36..max) | "full" (SE 01..max)

  const esc = (s) =>
    String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const fmtInt = (n) => (n == null || !Number.isFinite(Number(n)) ? "—" : Math.round(Number(n)).toLocaleString("en-US"));
  const fmtPct = (v) => (v == null || !Number.isFinite(Number(v)) ? "—" : `${v >= 0 ? "+" : ""}${Number(v).toFixed(1)}%`);

  function fmtCutDate(iso) {
    if (!iso) return "";
    const p = String(iso).split("-");
    if (p.length < 3) return iso;
    const ms = ["ene.", "feb.", "mar.", "abr.", "may.", "jun.", "jul.", "ago.", "set.", "oct.", "nov.", "dic."];
    return `${parseInt(p[2], 10)} ${ms[parseInt(p[1], 10) - 1] || ""} ${p[0]}`;
  }

  function injectStyles() {
    if (document.getElementById("lima-dge-exp-css")) return;
    const st = document.createElement("style");
    st.id = "lima-dge-exp-css";
    st.textContent = `
      .lexp-card {
        background: #ffffff; border: 1px solid #e7dcdf; border-top: 4px solid #901031;
        border-radius: 14px; padding: 18px 20px; display: flex; flex-direction: column; gap: 13px;
      }
      .lexp-top {
        display: flex; justify-content: space-between; align-items: flex-start;
        flex-wrap: wrap; gap: 14px; border-bottom: 1px solid #f0e7e9; padding-bottom: 12px;
      }
      .lexp-eyebrow {
        font-size: 10.6px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase;
        color: #901031; margin-bottom: 4px;
      }
      .lexp-top h2 {
        font-family: "Newsreader", Georgia, serif; font-size: 24px; font-weight: 700;
        line-height: 1.18; color: #1c1917; margin: 0;
      }
      .lexp-top h2 .c-crim { color: #901031; }
      .lexp-top h2 .c-teal { color: #126b66; }
      .lexp-sub { font-size: 12.6px; color: #57534e; margin-top: 5px; line-height: 1.44; max-width: 780px; }
      .lexp-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 7px; }
      .lexp-pill {
        font-family: inherit; font-size: 11.8px; font-weight: 700; padding: 6px 11px;
        border-radius: 999px; border: 1px solid #dfd3d6; background: #fff; color: #57534e; cursor: pointer;
      }
      .lexp-pill.active { background: #901031; color: #fff; border-color: #901031; }
      .lexp-btn-png {
        font-family: inherit; font-size: 11.8px; font-weight: 700; padding: 6px 12px;
        border-radius: 8px; border: 1px solid #901031; background: #901031; color: #fff; cursor: pointer;
      }
      .lexp-btn-png:hover { background: #740c27; }
      .lexp-leg {
        display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap;
        gap: 10px; font-size: 11.6px; color: #57534e; font-weight: 600;
      }
      .lexp-leg-grp { display: flex; gap: 14px; flex-wrap: wrap; align-items: center; }
      .lexp-leg-it { display: inline-flex; align-items: center; gap: 6px; }
      .lexp-line { width: 18px; height: 3.5px; border-radius: 2px; display: inline-block; }
      .lexp-sw { width: 12px; height: 12px; border-radius: 3px; display: inline-block; }
      .lexp-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
      .lexp-panel {
        background: #fff; border: 1px solid #e7dcdf; border-radius: 12px;
        padding: 12px 14px 10px; display: flex; flex-direction: column; gap: 6px;
      }
      .lexp-phead { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; }
      .lexp-panel h3 {
        font-family: "Newsreader", Georgia, serif; font-size: 17.5px; font-weight: 700;
        color: #1c1917; margin: 0; line-height: 1.2;
      }
      .lexp-panel p { font-size: 11.3px; color: #57534e; margin: 2px 0 0; line-height: 1.32; }
      .lexp-gap {
        flex-shrink: 0; background: #fdf1f4; border: 1px solid #eccad3; color: #901031;
        border-radius: 9px; padding: 4px 9px; text-align: right;
      }
      .lexp-gap strong { display: block; font-size: 14px; font-weight: 800; line-height: 1.05; }
      .lexp-gap span { display: block; font-size: 9.6px; font-weight: 700; color: #6e0d26; }
      .lexp-svg-wrap { position: relative; width: 100%; }
      .lexp-svg-wrap svg { width: 100%; height: auto; display: block; }
      .lexp-tip {
        position: absolute; pointer-events: none; background: rgba(28, 25, 23, 0.94);
        color: #fff; padding: 7px 10px; border-radius: 8px; font-size: 11.2px;
        line-height: 1.38; z-index: 25; box-shadow: 0 8px 18px rgba(0, 0, 0, 0.22);
        max-width: 250px;
      }
      .lexp-pfoot {
        display: flex; justify-content: space-between; flex-wrap: wrap; gap: 6px;
        font-size: 11px; color: #57534e; padding-top: 5px; border-top: 1px solid #f2eaec;
        font-variant-numeric: tabular-nums;
      }
      .lexp-takeaway {
        background: #1c1917; color: #f5f5f4; border-radius: 11px;
        padding: 13px 16px; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 18px; font-size: 12px; line-height: 1.44;
      }
      .lexp-takeaway h4 {
        font-size: 10.4px; font-weight: 800; letter-spacing: 0.06em; text-transform: uppercase;
        margin: 0 0 4px;
      }
      .lexp-takeaway .t1 h4 { color: #5eead4; }
      .lexp-takeaway .t2 h4 { color: #fda4af; }
      .lexp-details {
        background: #faf6f7; border: 1px solid #e7dcdf; border-radius: 10px; padding: 8px 12px;
        font-size: 11.8px; color: #44403c;
      }
      .lexp-details summary { cursor: pointer; font-weight: 700; color: #901031; }
      .lexp-dtbls {
        display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; margin-top: 10px;
      }
      .lexp-tbl { width: 100%; border-collapse: collapse; font-size: 11.2px; background: #fff; border-radius: 8px; overflow: hidden; }
      .lexp-tbl th, .lexp-tbl td { padding: 5px 7px; border-bottom: 1px solid #f0e7e9; text-align: left; }
      .lexp-tbl th { font-size: 9.8px; text-transform: uppercase; color: #78716c; font-weight: 800; background: #faf7f8; }
      .lexp-tbl td.num, .lexp-tbl th.num { text-align: right; font-variant-numeric: tabular-nums; }
      .lexp-meta-foot {
        font-size: 11px; color: #78716c; display: flex; justify-content: space-between;
        flex-wrap: wrap; gap: 6px;
      }
      @media (max-width: 960px) {
        .lexp-grid, .lexp-takeaway, .lexp-dtbls { grid-template-columns: 1fr; }
      }
    `;
    document.head.appendChild(st);
  }

  const NS = "http://www.w3.org/2000/svg";
  function svgEl(tag, attrs = {}, txt) {
    const n = document.createElementNS(NS, tag);
    Object.entries(attrs).forEach(([k, v]) => n.setAttribute(k, v));
    if (txt != null) n.textContent = txt;
    return n;
  }

  function exportPng(container, data) {
    const svgs = Array.from(container.querySelectorAll(".lexp-svg-wrap svg"));
    if (svgs.length < 4) return;
    const imgs = [];
    let loaded = 0;

    svgs.forEach((svgNode, idx) => {
      const xml = new XMLSerializer().serializeToString(svgNode);
      const blob = new Blob([xml], { type: "image/svg+xml;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        imgs[idx] = img;
        URL.revokeObjectURL(url);
        loaded++;
        if (loaded === 4) drawCanvas();
      };
      img.src = url;
    });

    function drawCanvas() {
      const CW = 1920, CH = 1080;
      const canvas = document.createElement("canvas");
      canvas.width = CW; canvas.height = CH;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, CW, CH);
      ctx.fillStyle = "#901031"; ctx.fillRect(0, 0, CW, 10);

      ctx.fillStyle = "#901031";
      ctx.font = "800 17px Inter, Plus Jakarta Sans, sans-serif";
      ctx.fillText(`EXPERIMENTO NATURAL INTRA-LIMA · MISMO VERANO METROPOLITANO, DISTINTA CARGA DE DENGUE (${data.meta.n_districts_total} DISTRITOS POR RESIDENCIA)`, 54, 46);

      ctx.fillStyle = "#1c1917";
      ctx.font = "700 36px Newsreader, Georgia, serif";
      ctx.fillText("¿Solo golpe de calor o sinergia con dengue? Alto DGE vs. Bajo DGE en Lima + Callao", 54, 90);

      ctx.fillStyle = "#57534e";
      ctx.font = "500 17px Inter, Plus Jakarta Sans, sans-serif";
      ctx.fillText(
        `${data.meta.n_per_tertile} distritos Alto DGE (${data.meta.hi_dge_range[0]}–${data.meta.hi_dge_range[1]} casos ${data.meta.dge_window}) vs. ${data.meta.n_per_tertile} distritos Bajo DGE (${data.meta.lo_dge_range[0]}–${data.meta.lo_dge_range[1]} casos) · ${data.meta.w4_label} · ${data.meta.era5_note}`,
        54,
        120
      );

      const coords = [
        [54, 146], [984, 146],
        [54, 586], [984, 586],
      ];
      data.panels.forEach((p, i) => {
        const [x, y] = coords[i];
        ctx.fillStyle = "#ffffff";
        ctx.strokeStyle = "#e7dcdf";
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.roundRect(x, y, 882, 420, 14); ctx.fill(); ctx.stroke();

        ctx.fillStyle = "#1c1917";
        ctx.font = "700 22px Newsreader, Georgia, serif";
        ctx.fillText(p.title, x + 18, y + 34);

        ctx.fillStyle = "#901031";
        ctx.font = "800 18px Inter, Plus Jakarta Sans, sans-serif";
        ctx.textAlign = "right";
        ctx.fillText(`+${p.w4.gap_pp.toFixed(1)} pp (${data.meta.w4_label})`, x + 864, y + 34);
        ctx.textAlign = "left";

        ctx.drawImage(imgs[i], x + 10, y + 48, 862, 310);

        ctx.fillStyle = "#901031"; ctx.font = "700 15px Inter, Plus Jakarta Sans, sans-serif";
        ctx.fillText(`Alto DGE: ${fmtPct(p.w4.hi_pct)} (${fmtInt(p.w4.hi_obs)} vs. ${fmtInt(p.w4.hi_exp)})`, x + 18, y + 394);
        ctx.fillStyle = "#126b66";
        ctx.fillText(`Bajo DGE: ${fmtPct(p.w4.lo_pct)} (${fmtInt(p.w4.lo_obs)} vs. ${fmtInt(p.w4.lo_exp)})`, x + 360, y + 394);
        ctx.fillStyle = "#57534e"; ctx.textAlign = "right";
        ctx.fillText(`Spearman rho=${p.spearman.rho >= 0 ? "+" : ""}${p.spearman.rho.toFixed(2)} (p=${p.spearman.p.toFixed(4)})`, x + 864, y + 394);
        ctx.textAlign = "left";
      });

      ctx.fillStyle = "#78716c";
      ctx.font = "500 15px Inter, Plus Jakarta Sans, sans-serif";
      ctx.fillText(
        `Fuente: SINADEF/REUNIS (corte ${fmtCutDate(data.meta.last_complete_sunday)}) y CDC/DGE Dengue (${data.meta.dge_window}) · Monitor de Mortalidad en el Perú · dengue-peru-heatmap-2026.pages.dev/sinadef/#experimento-lima`,
        54,
        1048
      );
      const a = document.createElement("a");
      a.download = `experimento_intra_lima_alto_vs_bajo_dge_${curRange}.png`;
      a.href = canvas.toDataURL("image/png");
      a.click();
    }
  }

  function renderView(container, data) {
    injectStyles();
    const m = data.meta;
    const allWeeks = data.weeks;
    const startIdx = curRange === "recent" ? Math.max(0, allWeeks.length - 17) : 0;
    const visWeeks = allWeeks.slice(startIdx);
    const n = visWeeks.length;
    const pNat = data.panels[0];
    const pPneu = data.panels[1];
    const pCard = data.panels[2];
    const pPriv = data.panels[3];

    container.innerHTML = `
      <div class="lexp-card">
        <div class="lexp-top">
          <div>
            <div class="lexp-eyebrow">EXPERIMENTO NATURAL INTRA-LIMA · MISMO VERANO METROPOLITANO, DISTINTA CARGA DE DENGUE</div>
            <h2>¿Solo golpe de calor o sinergia con dengue? <span class="c-crim">Alto DGE</span> vs. <span class="c-teal">Bajo DGE</span> en Lima + Callao</h2>
            <p class="lexp-sub">
              Clasificamos los <strong>${m.n_districts_total} distritos más grandes de Lima Metropolitana y Callao por distrito de residencia</strong> en terciles según su tasa de dengue DGE (${esc(m.dge_window)}: <b>${m.n_per_tertile} distritos Alto DGE</b> con ${fmtInt(m.hi_dge_range[0])}–${fmtInt(m.hi_dge_range[1])} casos vs. <b>${m.n_per_tertile} Bajo DGE</b> con ${fmtInt(m.lo_dge_range[0])}–${fmtInt(m.lo_dge_range[1])} casos). Antes de noviembre corrían pegados en 0%; en diciembre emergen a la vez el <strong>piso común térmico/respiratorio</strong> y una <strong>brecha masiva asociada al dengue</strong> —incluso en Clínicas Privadas.
            </p>
          </div>
          <div class="lexp-actions">
            <button type="button" class="lexp-pill ${curRange === "recent" ? "active" : ""}" data-lexp-rng="recent">Sep–Dic (SE 36–${m.max_week_2026})</button>
            <button type="button" class="lexp-pill ${curRange === "full" ? "active" : ""}" data-lexp-rng="full">Todo 2026 (SE 01–${m.max_week_2026})</button>
            <button type="button" class="lexp-btn-png" id="lexp-btn-png">⬇ PNG (16:9)</button>
          </div>
        </div>

        <div class="lexp-leg">
          <div class="lexp-leg-grp">
            <span class="lexp-leg-it"><span class="lexp-line" style="background:#901031;"></span>Tercil Alto Dengue DGE (${m.n_per_tertile} distritos)</span>
            <span class="lexp-leg-it"><span class="lexp-line" style="background:#126b66;"></span>Tercil Bajo Dengue DGE (${m.n_per_tertile} distritos · piso común)</span>
            <span class="lexp-leg-it"><span class="lexp-sw" style="background:rgba(144,16,49,0.16);border:1px solid #e2b4c0;"></span>Brecha adicional en zonas de alto dengue</span>
          </div>
          <span style="font-size:11px;color:#78716c;">Eje Y: % sobre base estacional propia 2024–2025 · Pasa el cursor para ver el detalle semanal</span>
        </div>

        <div class="lexp-grid" id="lexp-grid"></div>

        <div class="lexp-takeaway">
          <div class="t1">
            <h4>1. Qué confirma sobre el calor (el piso común es real)</h4>
            Incluso en los <b>${m.n_per_tertile} distritos casi sin dengue</b>, la mortalidad natural subió <b>${fmtPct(pNat.w4.lo_pct)}</b> en ${esc(m.w4_label)} (neumonía 80+ EESS <b>${fmtPct(pPneu.w4.lo_pct)}</b>, cardio <b>${fmtPct(pCard.w4.lo_pct)}</b>). Ese piso común respalda medidas inmediatas contra el calor nocturno (ventilación, hidratación, espacios frescos / <i>cooling centers</i>) y vigilancia de virus respiratorios de verano.
          </div>
          <div class="t2">
            <h4>2. Qué demuestra que NO es solo golpe de calor</h4>
            Bajo el <b>mismo clima de Lima</b>, los distritos con alto dengue suman <b>+${pNat.w4.gap_pp.toFixed(1)} pp</b> en total (<code>p=${pNat.spearman.p.toFixed(4)}</code>), <b>+${pCard.w4.gap_pp.toFixed(1)} pp</b> en cardiovascular, <b>+${pPneu.w4.gap_pp.toFixed(1)} pp</b> en neumonía 80+ hospitalaria y <b>+${pPriv.w4.gap_pp.toFixed(1)} pp en Clínicas Privadas</b> (${fmtPct(pPriv.w4.hi_pct)} vs. ${fmtPct(pPriv.w4.lo_pct)}, <code>rho=+${pPriv.spearman.rho.toFixed(2)}, p=${pPriv.spearman.p.toFixed(4)}</code>). ${esc(m.era5_note)}
          </div>
        </div>

        <details class="lexp-details">
          <summary>Ver los ${m.n_per_tertile * 2} distritos comparados por residencia (${m.n_per_tertile} Alto DGE vs. ${m.n_per_tertile} Bajo DGE · ${esc(m.w4_label)})</summary>
          <div class="lexp-dtbls">
            <div>
              <div style="font-weight:800;color:#901031;margin-bottom:5px;font-size:11.4px;">Tercil Alto Dengue DGE (${m.n_per_tertile} distritos)</div>
              <table class="lexp-tbl">
                <thead><tr><th>Distrito</th><th class="num">DGE ${esc(m.dge_window)}</th><th class="num">Obs/Esp (${esc(m.w4_label)})</th><th class="num">% Exceso</th></tr></thead>
                <tbody>
                  ${data.districts.high
                    .map(
                      (d) =>
                        `<tr><td><strong>${esc(d.name)}</strong></td><td class="num">${fmtInt(d.dge_cases)}</td><td class="num">${fmtInt(d.w4_obs)} / ${fmtInt(d.w4_exp)}</td><td class="num" style="color:#901031;font-weight:700;">${fmtPct(d.w4_pct)}</td></tr>`
                    )
                    .join("")}
                </tbody>
              </table>
            </div>
            <div>
              <div style="font-weight:800;color:#126b66;margin-bottom:5px;font-size:11.4px;">Tercil Bajo Dengue DGE (${m.n_per_tertile} distritos)</div>
              <table class="lexp-tbl">
                <thead><tr><th>Distrito</th><th class="num">DGE ${esc(m.dge_window)}</th><th class="num">Obs/Esp (${esc(m.w4_label)})</th><th class="num">% Exceso</th></tr></thead>
                <tbody>
                  ${data.districts.low
                    .map(
                      (d) =>
                        `<tr><td><strong>${esc(d.name)}</strong></td><td class="num">${fmtInt(d.dge_cases)}</td><td class="num">${fmtInt(d.w4_obs)} / ${fmtInt(d.w4_exp)}</td><td class="num" style="color:#126b66;font-weight:700;">${fmtPct(d.w4_pct)}</td></tr>`
                    )
                    .join("")}
                </tbody>
              </table>
            </div>
          </div>
        </details>

        <div class="lexp-meta-foot">
          <span>Fuente: SINADEF/REUNIS (corte ${fmtCutDate(m.last_complete_sunday)} · ${esc(m.w4_label)} prov.) y CDC/DGE Dengue (${esc(m.dge_window)}). Clasificación por <strong>distrito de domicilio</strong>.</span>
          <span>Enlace directo: <code>#experimento-lima</code></span>
        </div>
      </div>
    `;

    const grid = container.querySelector("#lexp-grid");
    data.panels.forEach((p, idx) => {
      const loArr = p.lo_pct.slice(startIdx);
      const hiArr = p.hi_pct.slice(startIdx);
      const loObs = p.lo_obs.slice(startIdx);
      const hiObs = p.hi_obs.slice(startIdx);
      const loExp = p.lo_exp.slice(startIdx);
      const hiExp = p.hi_exp.slice(startIdx);

      const pEl = document.createElement("div");
      pEl.className = "lexp-panel";
      pEl.innerHTML = `
        <div class="lexp-phead">
          <div>
            <h3>${esc(p.title)}</h3>
            <p>${esc(p.desc)}</p>
          </div>
          <div class="lexp-gap">
            <strong>+${p.w4.gap_pp.toFixed(1)} pp</strong>
            <span>brecha ${esc(m.w4_label)}</span>
          </div>
        </div>
        <div class="lexp-svg-wrap">
          <svg id="lexp-svg-${p.id}" viewBox="0 0 640 220" role="img" aria-label="${esc(p.title)}"></svg>
          <div class="lexp-tip" hidden></div>
        </div>
        <div class="lexp-pfoot">
          <span><strong style="color:#901031;">Alto DGE: ${fmtPct(p.w4.hi_pct)}</strong> (${fmtInt(p.w4.hi_obs)} vs. ${fmtInt(p.w4.hi_exp)})</span>
          <span><strong style="color:#126b66;">Bajo DGE: ${fmtPct(p.w4.lo_pct)}</strong> (${fmtInt(p.w4.lo_obs)} vs. ${fmtInt(p.w4.lo_exp)})</span>
          <span>Spearman <b>rho=${p.spearman.rho >= 0 ? "+" : ""}${p.spearman.rho.toFixed(2)}</b> (p=${p.spearman.p.toFixed(4)})</span>
        </div>
      `;
      grid.appendChild(pEl);

      const svg = pEl.querySelector("svg");
      const tip = pEl.querySelector(".lexp-tip");
      const W = 640, H = 220, pl = 48, pr = 96, pt = 20, pb = 26;
      const cw = W - pl - pr, ch = H - pt - pb;
      const allV = loArr.concat(hiArr);
      const minY = Math.min(-25, Math.floor(Math.min(...allV) / 25) * 25);
      const rawMax = Math.max(...allV, 100);
      const step = rawMax > 150 ? 50 : 25;
      const maxY = Math.ceil((rawMax + 20) / step) * step;

      const sx = (i) => pl + (i / Math.max(1, n - 1)) * cw;
      const sy = (v) => pt + ch - ((v - minY) / (maxY - minY)) * ch;

      // Shaded last-4-weeks window
      const i4a = Math.max(0, n - 4), i4b = n - 1;
      svg.appendChild(svgEl("rect", { x: sx(i4a), y: pt, width: Math.max(6, sx(i4b) - sx(i4a)), height: ch, fill: "#faf3f5", rx: "3" }));
      svg.appendChild(svgEl("text", { x: (sx(i4a) + sx(i4b)) / 2, y: pt + 11, "text-anchor": "middle", "font-size": "9", "font-weight": "700", fill: "#901031" }, m.w4_label));

      for (let v = Math.ceil(minY / step) * step; v <= maxY; v += step) {
        const y = sy(v);
        svg.appendChild(svgEl("line", { x1: pl, y1: y, x2: W - pr, y2: y, stroke: v === 0 ? "#78716c" : "#efe7e9", "stroke-width": v === 0 ? "1.3" : "1", "stroke-dasharray": v === 0 ? "4 3" : "" }));
        svg.appendChild(svgEl("text", { x: pl - 6, y: y + 3.5, "text-anchor": "end", "font-size": "9.4", fill: v === 0 ? "#1c1917" : "#78716c", "font-weight": v === 0 ? "700" : "500" }, `${v >= 0 ? "+" : ""}${v}%`));
      }

      const tickEvery = curRange === "full" ? 6 : 2;
      visWeeks.forEach((w, i) => {
        if (i % tickEvery === 0 || i === n - 1) {
          svg.appendChild(svgEl("text", { x: sx(i), y: H - 7, "text-anchor": "middle", "font-size": "9.3", "font-weight": i >= i4a ? "800" : "500", fill: i >= i4a ? "#901031" : "#57534e" }, w));
        }
      });

      // Shaded divergence band from SE 47 (or last 6 weeks) onward
      const gStart = Math.max(0, n - 6);
      const topPts = [], botPts = [];
      for (let i = gStart; i < n; i++) topPts.push(`${sx(i).toFixed(1)},${sy(Math.max(hiArr[i], loArr[i])).toFixed(1)}`);
      for (let i = n - 1; i >= gStart; i--) botPts.push(`${sx(i).toFixed(1)},${sy(loArr[i]).toFixed(1)}`);
      svg.appendChild(svgEl("polygon", { points: topPts.concat(botPts).join(" "), fill: "#901031", "fill-opacity": "0.15" }));

      const drawSeries = (arr, col, sw) => {
        svg.appendChild(svgEl("polyline", { points: arr.map((v, i) => `${sx(i).toFixed(1)},${sy(v).toFixed(1)}`).join(" "), fill: "none", stroke: col, "stroke-width": sw, "stroke-linejoin": "round", "stroke-linecap": "round" }));
        if (curRange === "recent") {
          arr.forEach((v, i) => svg.appendChild(svgEl("circle", { cx: sx(i), cy: sy(v), r: i === n - 1 ? "4" : "2.3", fill: col, stroke: "#fff", "stroke-width": "1.1" })));
        } else {
          svg.appendChild(svgEl("circle", { cx: sx(n - 1), cy: sy(arr[n - 1]), r: "4", fill: col, stroke: "#fff", "stroke-width": "1.2" }));
        }
      };
      drawSeries(loArr, "#126b66", "2.3");
      drawSeries(hiArr, "#901031", "2.9");

      // End labels cleanly inside right margin
      const yHi = sy(hiArr[n - 1]);
      let yLo = sy(loArr[n - 1]);
      if (Math.abs(yLo - yHi) < 16) yLo = yHi + 16;
      svg.appendChild(svgEl("text", { x: sx(n - 1) + 7, y: yHi + 3.5, "font-size": "10.3", "font-weight": "800", fill: "#901031" }, `Alto ${fmtPct(hiArr[n - 1])}`));
      svg.appendChild(svgEl("text", { x: sx(n - 1) + 7, y: yLo + 3.5, "font-size": "10", "font-weight": "700", fill: "#126b66" }, `Bajo ${fmtPct(loArr[n - 1])}`));

      // Interactive hover tooltip
      const vline = svgEl("line", { x1: pl, y1: pt, x2: pl, y2: pt + ch, stroke: "#901031", "stroke-width": "1", "stroke-dasharray": "3 3", visibility: "hidden" });
      svg.appendChild(vline);
      const hit = svgEl("rect", { x: pl, y: pt, width: cw, height: ch, fill: "transparent", style: "cursor:crosshair;" });
      hit.addEventListener("mousemove", (ev) => {
        const r = svg.getBoundingClientRect();
        const relX = ((ev.clientX - r.left) / r.width) * W;
        const ix = Math.max(0, Math.min(n - 1, Math.round(((relX - pl) / cw) * (n - 1))));
        const cx = sx(ix);
        vline.setAttribute("x1", cx); vline.setAttribute("x2", cx); vline.setAttribute("visibility", "visible");
        const gap = hiArr[ix] - loArr[ix];
        tip.innerHTML =
          `<strong>2026-${esc(visWeeks[ix])}</strong><br>` +
          `<span style="color:#fda4af;">Alto DGE:</span> <b>${fmtPct(hiArr[ix])}</b> (${fmtInt(hiObs[ix])} vs. ${hiExp[ix]})<br>` +
          `<span style="color:#5eead4;">Bajo DGE:</span> <b>${fmtPct(loArr[ix])}</b> (${fmtInt(loObs[ix])} vs. ${loExp[ix]})<br>` +
          `Brecha semanal: <b>${gap >= 0 ? "+" : ""}${gap.toFixed(1)} pp</b>`;
        tip.hidden = false;
        tip.style.left = `${Math.min(r.width - 220, Math.max(8, ev.clientX - r.left + 12))}px`;
        tip.style.top = "10px";
      });
      hit.addEventListener("mouseleave", () => {
        tip.hidden = true;
        vline.setAttribute("visibility", "hidden");
      });
      svg.appendChild(hit);
    });

    container.querySelectorAll("[data-lexp-rng]").forEach((b) =>
      b.addEventListener("click", () => {
        curRange = b.dataset.lexpRng;
        renderView(container, data);
      })
    );
    container.querySelector("#lexp-btn-png")?.addEventListener("click", () => {
      const doExp = () => exportPng(container, data);
      if (window.ObsAccessGate) {
        window.ObsAccessGate.require("lima_dge_exp_png", doExp, {
          title: "Descargar Experimento Intra-Lima (PNG 16:9)",
          cta: "Desbloquear y descargar PNG →",
        });
      } else {
        doExp();
      }
    });
  }

  window.renderLimaDgeExperiment = function renderLimaDgeExperiment(container, data) {
    if (!container) return;
    if (data && data.panels) {
      renderView(container, data);
      return;
    }
    container.innerHTML = `<div class="loading-box">Cargando experimento natural intra-Lima (Alto vs. Bajo DGE)…</div>`;
    fetch("data/sinadef_lima_dge_experiment.json?v=20261230a", { cache: "no-store" })
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((j) => renderView(container, j))
      .catch((err) => {
        container.innerHTML = `<div class="loading-box" style="color:#901031;">No se pudo cargar el experimento intra-Lima (${esc(err.message)}).</div>`;
      });
  };
})();
