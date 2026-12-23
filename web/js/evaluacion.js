/* ============================================================================
   Historia Visual Interactiva · Dengue Perú 2026
   Narrativa periodística en 5 capítulos (FT / NYT / OWID), 100% desde
   data/policy_eval_2026.json?v=20261222b (sin códigos internos en portada).
   ============================================================================ */

(function () {
  const nf = new Intl.NumberFormat("es-PE");
  const esc = (s) =>
    String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  let data = null;
  const state = {
    r2PanelA: "grav", // "grav" | "rate" | "share"
    r2OnlyLima: false,
    simCov: 15,
    simSero: "DENV3",
    serMetric: "hosp", // "hosp" | "vcd"
    distTab: "lima43", // "lima43" | "excluded" | "reunis_only"
  };

  const ttEl = document.getElementById("ev-tooltip");
  const toastEl = document.getElementById("ev-toast");
  let toastTimer = null;

  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.add("hidden"), 2500);
  }
  function showTip(html, ev) {
    ttEl.innerHTML = html;
    ttEl.classList.remove("hidden");
    const x = Math.min(window.innerWidth - 292, ev.clientX + 12);
    const y = Math.min(window.innerHeight - 130, ev.clientY + 12);
    ttEl.style.left = `${Math.max(8, x)}px`;
    ttEl.style.top = `${Math.max(8, y)}px`;
  }
  function hideTip() {
    ttEl.classList.add("hidden");
  }

  /* ---- Datos curados para los 2 paneles editoriales del Capítulo 1 ---- */
  const PANEL_A_UBIGEOS = [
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

  const PANEL_B_LABELS = [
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

  const LIMA_LABELS = [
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

  function regColor(group) {
    const g = String(group || "").toLowerCase();
    if (g.includes("selva")) return "var(--ed-selva)";
    if (g.includes("lima")) return "var(--ed-lima)";
    return "var(--ed-costa)";
  }

  function districtTip(p) {
    const grav = Number.isFinite(p.mean_grav)
      ? `<b>${p.mean_grav.toFixed(1)}a</b> prom. (med. ${p.med_grav != null ? p.med_grav.toFixed(1) + "a" : "—"}, n=${nf.format(p.n_grav)})`
      : "sin casos graves en 2020–25";
    const status = p.reunis
      ? `<span style="color:#34d399;font-weight:700">● En REUNIS (88 distritos)</span>`
      : `<span style="color:#f87171;font-weight:700">○ Excluido de REUNIS</span>`;
    return [
      `<strong style="font-size:12.5px">${esc(p.name)}</strong> <span style="opacity:.75">(${esc(p.group)})</span>`,
      status,
      `Casos 2020–25: <b>${nf.format(p.n_all)}</b>`,
      `Edad med. / prom.: <b>${p.med_all}a</b> / ${p.mean_all.toFixed(1)}a`,
      `Alarma+grave ≤20a: <b>${p.pct_u20_sev.toFixed(1)}%</b> (${nf.format(p.n_sev)} casos)`,
      `Dengue grave A97.2: ${grav}`,
    ].join("<br>");
  }

  function svgLollipop() {
    const byUbi = Object.fromEntries(data.age_profiles.map((r) => [r.ubigeo, r]));
    const W = 706, H = 450, P = { t: 26, r: 46, b: 38, l: 156 };
    const iW = W - P.l - P.r, iH = H - P.t - P.b;
    const xOf = (v) => P.l + (v / 75.0) * iW;
    const stepY = iH / PANEL_A_UBIGEOS.length;

    const grid = [0, 20, 40, 60]
      .map((t) => `<line x1="${xOf(t).toFixed(1)}" y1="${P.t}" x2="${xOf(t).toFixed(1)}" y2="${P.t + iH}" stroke="var(--ed-grid)"/><text x="${xOf(t).toFixed(1)}" y="${P.t + iH + 18}" text-anchor="middle" font-size="11.5" fill="var(--muted)">${t}a</text>`)
      .join("");

    const rows = PANEL_A_UBIGEOS.map(([ubi, label, isYuri], idx) => {
      const r = byUbi[ubi];
      if (!r || !Number.isFinite(r.mean_grav)) return "";
      const val = Number(r.mean_grav);
      const cy = P.t + stepY * idx + stepY / 2;
      const col = regColor(r.group);
      const x2 = xOf(val);
      const barH = isYuri ? 15 : 12.5;
      const badge = isYuri
        ? `<text x="${(x2 + 11).toFixed(1)}" y="${(cy + 4).toFixed(1)}" font-size="12" font-weight="800" fill="var(--ed-yuri-fg)">${val.toFixed(1)}a</text>` +
          `<rect x="${(x2 + 52).toFixed(1)}" y="${(cy - 9.5).toFixed(1)}" width="154" height="19" rx="9.5" fill="var(--ed-yuri-bg)" stroke="var(--ed-lima)" stroke-width="1.2"/>` +
          `<text x="${(x2 + 129).toFixed(1)}" y="${(cy + 3.5).toFixed(1)}" text-anchor="middle" font-size="9.8" font-weight="800" fill="var(--ed-yuri-fg)">EXCLUIDO DE REUNIS</text>`
        : `<text x="${(x2 + 9).toFixed(1)}" y="${(cy + 4).toFixed(1)}" font-size="11.5" font-weight="700" fill="var(--ink)">${val.toFixed(1)}a</text>`;
      return `<g class="r2-row" data-ubi="${ubi}" data-tip="${esc(districtTip(r))}" tabindex="0" role="img" aria-label="${esc(label)}: ${val.toFixed(1)} años">
        <rect class="r2-row-hl" x="4" y="${(cy - stepY / 2 + 1).toFixed(1)}" width="${W - 8}" height="${(stepY - 2).toFixed(1)}" rx="5" fill="var(--ink)" fill-opacity="0.06" opacity="0"/>
        <rect x="4" y="${(cy - stepY / 2).toFixed(1)}" width="${W - 8}" height="${stepY.toFixed(1)}" fill="transparent"/>
        <text x="${P.l - 10}" y="${(cy + 4).toFixed(1)}" text-anchor="end" font-size="12.5" font-weight="${isYuri ? "800" : "600"}" fill="${isYuri ? "var(--ed-yuri-fg)" : "var(--ink)"}">${esc(label)}</text>
        <rect x="${P.l}" y="${(cy - barH / 2).toFixed(1)}" width="${(x2 - P.l).toFixed(1)}" height="${barH}" rx="3" fill="${col}" fill-opacity="${isYuri ? "0.96" : "0.86"}"/>
        <circle cx="${x2.toFixed(1)}" cy="${cy.toFixed(1)}" r="${isYuri ? 6 : 4.8}" fill="${col}" stroke="var(--surface)" stroke-width="1.4"/>
        ${badge}
      </g>`;
    }).join("");

    const ay1 = P.t + stepY * 3 + stepY / 2;
    const ay2 = P.t + stepY * 14 + stepY / 2;
    const callout =
      `<path d="M ${xOf(55).toFixed(1)} ${(ay1 + 26).toFixed(1)} L ${xOf(69).toFixed(1)} ${(ay1 + 26).toFixed(1)} L ${xOf(69).toFixed(1)} ${(ay2 - 12).toFixed(1)}" fill="none" stroke="var(--ed-lima)" stroke-width="1.5" stroke-dasharray="4 3" pointer-events="none"/>` +
      `<rect x="${xOf(45.5).toFixed(1)}" y="${(ay1 + 9).toFixed(1)}" width="144" height="34" rx="6" fill="var(--bg)" stroke="var(--ed-lima)" stroke-width="1.2" pointer-events="none"/>` +
      `<text x="${(xOf(45.5) + 72).toFixed(1)}" y="${(ay1 + 24).toFixed(1)}" text-anchor="middle" font-size="11.2" font-weight="800" fill="var(--ed-lima)" pointer-events="none">+25 a +40 años</text>` +
      `<text x="${(xOf(45.5) + 72).toFixed(1)}" y="${(ay1 + 37).toFixed(1)}" text-anchor="middle" font-size="9.8" font-weight="600" fill="var(--muted)" pointer-events="none">Selva → Costa / Lima</text>`;

    return `<svg class="r2-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">
      <rect x="${P.l}" y="${P.t}" width="${(xOf(20) - P.l).toFixed(1)}" height="${iH}" fill="var(--ed-selva-soft)"/>
      <line x1="${xOf(20).toFixed(1)}" y1="${P.t}" x2="${xOf(20).toFixed(1)}" y2="${P.t + iH}" stroke="var(--ed-selva)" stroke-width="1.4" stroke-dasharray="5 4"/>
      <text x="${((P.l + xOf(20)) / 2).toFixed(1)}" y="${P.t - 8}" text-anchor="middle" font-size="11" font-weight="700" fill="var(--ed-selva)">Cohorte ≤ 20a</text>
      ${grid}
      <text x="${(P.l + iW / 2).toFixed(1)}" y="${H - 4}" text-anchor="middle" font-size="11.5" font-weight="600" fill="var(--ink-2)">Edad promedio en Dengue Grave (A97.2, años)</text>
      ${rows}
      ${callout}
    </svg>`;
  }

  function svgAgeCurves() {
    const bins = data.severity_by_age.PERU;
    const lima = data.severity_by_age.LIMA;
    const selva = data.severity_by_age.SELVA;
    const field = state.r2PanelA === "rate" ? "p_grave_pct" : "share_grave_pct";
    const W = 706, H = 450, P = { t: 26, r: 22, b: 42, l: 54 };
    const iW = W - P.l - P.r, iH = H - P.t - P.b;
    const maxY = Math.max(1, ...bins.map((r) => r[field]), ...lima.map((r) => r[field]), ...selva.map((r) => r[field])) * 1.12;
    const xOf = (i) => P.l + (i / (bins.length - 1)) * iW;
    const yOf = (v) => P.t + iH - (v / maxY) * iH;
    const poly = (arr, col, sw) => `<polyline points="${arr.map((r, i) => `${xOf(i).toFixed(1)},${yOf(r[field]).toFixed(1)}`).join(" ")}" fill="none" stroke="${col}" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round"/>`;
    const bandX1 = xOf(1), bandX2 = xOf(4);
    const yGrid = [0, 0.25, 0.5, 0.75, 1]
      .map((f) => {
        const yy = (P.t + iH - f * iH).toFixed(1);
        return `<line x1="${P.l}" y1="${yy}" x2="${W - P.r}" y2="${yy}" stroke="var(--ed-grid)"/><text x="${P.l - 8}" y="${(Number(yy) + 4).toFixed(1)}" text-anchor="end" font-size="11.5" fill="var(--muted)">${(maxY * f).toFixed(1)}%</text>`;
      })
      .join("");
    const xTicks = [0, 2, 4, 6, 8, 10, 12, 14, 16]
      .map((i) => `<text x="${xOf(i).toFixed(1)}" y="${P.t + iH + 19}" text-anchor="middle" font-size="11" fill="var(--muted)">${esc(bins[i].bin)}</text>`)
      .join("");
    const dots = bins
      .map((r, i) => {
        const tip = esc(`<strong>Grupo ${r.bin} años</strong><br>Perú: <b>${r[field].toFixed(2)}%</b><br>Lima: <b>${lima[i][field].toFixed(2)}%</b><br>Selva: <b>${selva[i][field].toFixed(2)}%</b>`);
        return `<g class="sev-pt" data-tip="${tip}">
          <rect x="${(xOf(i) - iW / (bins.length * 2)).toFixed(1)}" y="${P.t}" width="${(iW / bins.length).toFixed(1)}" height="${iH}" fill="transparent"/>
          <circle cx="${xOf(i).toFixed(1)}" cy="${yOf(bins[i][field]).toFixed(1)}" r="4" fill="var(--muted)" stroke="var(--surface)" stroke-width="1.2"/>
          <circle cx="${xOf(i).toFixed(1)}" cy="${yOf(lima[i][field]).toFixed(1)}" r="4.5" fill="var(--ed-lima)" stroke="var(--surface)" stroke-width="1.2"/>
          <circle cx="${xOf(i).toFixed(1)}" cy="${yOf(selva[i][field]).toFixed(1)}" r="4.5" fill="var(--ed-selva)" stroke="var(--surface)" stroke-width="1.2"/>
        </g>`;
      })
      .join("");
    return `<svg class="r2-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">
      <rect x="${bandX1.toFixed(1)}" y="${P.t}" width="${(bandX2 - bandX1).toFixed(1)}" height="${iH}" fill="var(--ed-selva-soft)"/>
      <line x1="${bandX1.toFixed(1)}" y1="${P.t}" x2="${bandX1.toFixed(1)}" y2="${P.t + iH}" stroke="var(--ed-selva)" stroke-width="1.2" stroke-dasharray="4 4"/>
      <line x1="${bandX2.toFixed(1)}" y1="${P.t}" x2="${bandX2.toFixed(1)}" y2="${P.t + iH}" stroke="var(--ed-selva)" stroke-width="1.2" stroke-dasharray="4 4"/>
      <text x="${((bandX1 + bandX2) / 2).toFixed(1)}" y="${P.t - 8}" text-anchor="middle" font-size="11" font-weight="700" fill="var(--ed-selva)">Cohorte 6–20a</text>
      ${yGrid}
      ${poly(bins, "var(--muted)", "2.6")}
      ${poly(lima, "var(--ed-lima)", "3.1")}
      ${poly(selva, "var(--ed-selva)", "3.1")}
      ${dots}
      ${xTicks}
      <text x="${(P.l + iW / 2).toFixed(1)}" y="${H - 5}" text-anchor="middle" font-size="11.5" font-weight="600" fill="var(--ink-2)">Grupo de edad (años) · n = ${nf.format(data.meta.severity_total_n)}</text>
    </svg>`;
  }

  function svgScatter() {
    const isLima = state.r2OnlyLima;
    const profiles = isLima
      ? data.age_profiles.filter((p) => p.group.toLowerCase().includes("lima"))
      : data.age_profiles;
    const byUbi = Object.fromEntries(data.age_profiles.map((r) => [r.ubigeo, r]));

    const W = 706, H = 450, P = { t: 26, r: 22, b: 42, l: 58 };
    const iW = W - P.l - P.r, iH = H - P.t - P.b;
    const minX = isLima ? 27.5 : 13.0, maxX = isLima ? 43.5 : 45.0;
    const minY = isLima ? 12.0 : 10.0, maxY = isLima ? 50.0 : 76.0;
    const xOf = (v) => P.l + ((v - minX) / (maxX - minX)) * iW;
    const yOf = (v) => P.t + iH - ((v - minY) / (maxY - minY)) * iH;

    const zones = isLima
      ? `<rect x="${P.l}" y="${P.t}" width="${iW}" height="${iH}" rx="8" fill="var(--ed-lima-soft)" stroke="var(--ed-lima-line)"/>` +
        `<text x="${P.l + 14}" y="${P.t + 19}" font-size="11.5" font-weight="800" fill="var(--ed-lima)">LIMA METROPOLITANA (ZOOM · ${profiles.length} DISTRITOS)</text>` +
        `<text x="${P.l + 14}" y="${P.t + 34}" font-size="10.5" fill="var(--muted)">Incluso dentro de la capital existen 13 años de brecha etaria</text>`
      : `<rect x="${P.l}" y="${P.t}" width="${(xOf(24.5) - P.l).toFixed(1)}" height="${(yOf(42) - P.t).toFixed(1)}" rx="8" fill="var(--ed-selva-soft)" stroke="var(--ed-selva-line)"/>` +
        `<text x="${P.l + 11}" y="${P.t + 18}" font-size="11.2" font-weight="800" fill="var(--ed-selva)">SELVA HIPERENDÉMICA</text>` +
        `<text x="${P.l + 11}" y="${P.t + 32}" font-size="10.2" fill="var(--ink-2)">Adultos ya inmunes → golpe en niños/jóvenes</text>` +
        `<rect x="${xOf(27.5).toFixed(1)}" y="${yOf(48).toFixed(1)}" width="${(W - P.r - xOf(27.5)).toFixed(1)}" height="${(P.t + iH - yOf(48)).toFixed(1)}" rx="8" fill="var(--ed-lima-soft)" stroke="var(--ed-lima-line)"/>` +
        `<text x="${W - P.r - 11}" y="${(yOf(48) + 19).toFixed(1)}" text-anchor="end" font-size="11.2" font-weight="800" fill="var(--ed-lima)">COSTA Y LIMA</text>` +
        `<text x="${W - P.r - 11}" y="${(yOf(48) + 33).toFixed(1)}" text-anchor="end" font-size="10.2" fill="var(--ink-2)">Adultos aún susceptibles</text>`;

    const yTicks = isLima ? [15, 20, 25, 30, 35, 40, 45, 50] : [20, 30, 40, 50, 60, 70];
    const xTicks = isLima ? [28, 30, 32, 34, 36, 38, 40, 42] : [15, 20, 25, 30, 35, 40, 45];
    const grid =
      yTicks.map((yt) => `<line x1="${P.l}" y1="${yOf(yt).toFixed(1)}" x2="${W - P.r}" y2="${yOf(yt).toFixed(1)}" stroke="var(--ed-grid)"/><text x="${P.l - 9}" y="${(yOf(yt) + 4).toFixed(1)}" text-anchor="end" font-size="11.5" fill="var(--muted)">${yt}%</text>`).join("") +
      xTicks.map((xt) => `<line x1="${xOf(xt).toFixed(1)}" y1="${P.t}" x2="${xOf(xt).toFixed(1)}" y2="${P.t + iH}" stroke="var(--ed-grid-soft)"/><text x="${xOf(xt).toFixed(1)}" y="${P.t + iH + 18}" text-anchor="middle" font-size="11.5" fill="var(--muted)">${xt}a</text>`).join("");

    const lx1 = xOf(29.0), lx2 = xOf(42.0), ly = isLima ? yOf(17.6) : yOf(18.6);
    const bracket = `<g pointer-events="none">
      <line x1="${lx1.toFixed(1)}" y1="${ly.toFixed(1)}" x2="${lx2.toFixed(1)}" y2="${ly.toFixed(1)}" stroke="var(--ed-lima)" stroke-width="1.8"/>
      <line x1="${lx1.toFixed(1)}" y1="${(ly - 5).toFixed(1)}" x2="${lx1.toFixed(1)}" y2="${(ly + 5).toFixed(1)}" stroke="var(--ed-lima)" stroke-width="1.8"/>
      <line x1="${lx2.toFixed(1)}" y1="${(ly - 5).toFixed(1)}" x2="${lx2.toFixed(1)}" y2="${(ly + 5).toFixed(1)}" stroke="var(--ed-lima)" stroke-width="1.8"/>
      <text x="${((lx1 + lx2) / 2).toFixed(1)}" y="${(ly - 7).toFixed(1)}" text-anchor="middle" font-size="10.8" font-weight="800" fill="var(--ed-lima)" stroke="var(--ed-halo)" stroke-width="3.2" stroke-linejoin="round" paint-order="stroke">13 años de brecha dentro de Lima (29a → 42a)</text>
    </g>`;

    const dots = profiles
      .map((p) => {
        const cx = xOf(Number(p.med_all)), cy = yOf(Number(p.pct_u20_sev));
        const col = regColor(p.group);
        const isYuri = p.ubigeo === "160201";
        const r = isYuri ? 7.0 : p.reunis ? 6.0 : 4.8;
        return `<g class="r2-dot" data-ubi="${p.ubigeo}" data-tip="${esc(districtTip(p))}" tabindex="0" role="img" aria-label="${esc(p.name)}: ${p.med_all}a mediana, ${p.pct_u20_sev}% ≤20a">
          <circle class="r2-ring" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(r + 6).toFixed(1)}" fill="${col}" fill-opacity="0.22" opacity="0"/>
          <circle class="r2-c" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r}" fill="${col}" fill-opacity="0.88" stroke="${p.reunis ? "var(--ink)" : "var(--surface)"}" stroke-width="${p.reunis ? "2" : "1.2"}"/>
        </g>`;
      })
      .join("");

    const labels = (isLima ? LIMA_LABELS : PANEL_B_LABELS)
      .map(([ubi, text, dx, dy, anchor]) => {
        const p = byUbi[ubi];
        if (!p) return "";
        const cx = xOf(Number(p.med_all)), cy = yOf(Number(p.pct_u20_sev));
        const tx = cx + dx, ty = cy + dy;
        const isYuri = ubi === "160201";
        const line = Math.abs(dx) >= 12 || Math.abs(dy) >= 13
          ? `<line x1="${cx.toFixed(1)}" y1="${cy.toFixed(1)}" x2="${(anchor === "middle" ? tx : anchor === "end" ? tx + 3 : tx - 3).toFixed(1)}" y2="${(dy < 0 ? ty + 3 : ty - 4).toFixed(1)}" stroke="var(--muted)" stroke-width="0.9" stroke-opacity="0.78" pointer-events="none"/>`
          : "";
        return `${line}<text x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" text-anchor="${anchor}" font-size="${isYuri ? "11" : "10.5"}" font-weight="${isYuri ? "800" : "700"}" fill="${isYuri ? "var(--ed-yuri-fg)" : "var(--ink)"}" stroke="var(--ed-halo)" stroke-width="3.2" stroke-linejoin="round" paint-order="stroke" pointer-events="none">${esc(text)}</text>`;
      })
      .join("");

    return `<svg class="r2-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">
      ${zones}${grid}
      <text x="${(P.l + iW / 2).toFixed(1)}" y="${H - 5}" text-anchor="middle" font-size="11.5" font-weight="600" fill="var(--ink-2)">Edad mediana de todos los casos (años)</text>
      <text x="16" y="${(P.t + iH / 2).toFixed(1)}" text-anchor="middle" transform="rotate(-90 16 ${(P.t + iH / 2).toFixed(1)})" font-size="11.5" font-weight="600" fill="var(--ink-2)">% casos alarma / graves en ≤ 20 años</text>
      ${bracket}${dots}${labels}
    </svg>`;
  }

  /* ---- Render Capítulo 1: Gráfico estrella above-the-fold ---- */
  function renderHeroStar() {
    const aSub = state.r2PanelA === "grav"
      ? "Edad promedio de casos graves por distrito (A97.2, años)"
      : state.r2PanelA === "rate"
        ? "Probabilidad de dengue grave (A97.2) dado caso notificado"
        : "Distribución % de los casos graves por grupo de edad";
    const aLeg = state.r2PanelA === "grav"
      ? `<span><i style="background:var(--ed-selva)"></i>Selva</span><span><i style="background:var(--ed-costa)"></i>Costa</span><span><i style="background:var(--ed-lima)"></i>Lima</span>`
      : `<span><i style="background:var(--muted)"></i>Perú</span><span><i style="background:var(--ed-lima)"></i>Lima</span><span><i style="background:var(--ed-selva)"></i>Selva</span>`;

    document.getElementById("hero-star-chart").innerHTML = `
      <div class="r2-panels">
        <div class="r2-panel">
          <div class="r2-panel-head">
            <span class="r2-panel-title">${state.r2PanelA === "grav" ? "A · Salto de 25 a 40 años en Dengue Grave (A97.2)" : "A · Perfil etario: Perú vs. Lima y Selva"}</span>
            <div class="w-subtabs" role="group" aria-label="Vista del gráfico izquierdo">
              <button type="button" class="r2-toggle-pill ${state.r2PanelA === "grav" ? "active" : ""}" data-r2-a="grav">Dengue Grave A97.2</button>
              <button type="button" class="r2-toggle-pill ${state.r2PanelA === "rate" ? "active" : ""}" data-r2-a="rate">P(grave | caso)</button>
              <button type="button" class="r2-toggle-pill ${state.r2PanelA === "share" ? "active" : ""}" data-r2-a="share">% Carga</button>
            </div>
          </div>
          <div class="r2-panel-sub">
            <span>${aSub}</span>
            <span class="r2-legend">${aLeg}</span>
          </div>
          <div id="r2-panel-a-svg">${state.r2PanelA === "grav" ? svgLollipop() : svgAgeCurves()}</div>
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
          <div id="r2-panel-b-svg">${svgScatter()}</div>
        </div>
      </div>

      <div class="r2-highlights">
        <div class="r2-hcard c1">
          <strong>1 · Salto de 25–40 años en Dengue Grave</strong>
          <span>Selva (<strong>19–24a</strong>, adultos inmunes) vs. Costa y Lima (<strong>38–66a</strong>). En Lima, <strong>79.5 %</strong> de los graves ocurren fuera de 6–20a.</span>
        </div>
        <div class="r2-hcard c2">
          <strong>2 · Dos Limas (13 años) y ninguna es Iquitos</strong>
          <span>Pachacámac y SJL (<strong>29–30a</strong>) vs. Surco, Miraflores y San Isidro (<strong>39–42a</strong>, solo <strong>15.8–25 %</strong> graves ≤20a).</span>
        </div>
        <div class="r2-hcard c3">
          <strong>3 · La ironía de Yurimaguas</strong>
          <span><strong>13,365</strong> casos (2020–25), <strong>6/6</strong> años persistentes y el grave más joven (<strong>19.4a</strong>) — <strong>excluido de REUNIS</strong>.</span>
        </div>
      </div>

      <div class="r2-foot">
        <span>Pasa el cursor sobre cualquier distrito para resaltarlo en ambos gráficos · Fuentes: CDC/MINSA + REUNIS (${esc(data.meta.reunis_cut)}) · <strong>CC BY 4.0</strong></span>
        <a href="img/las_epidemias_no_son_las_mismas_2026.png" download="las_epidemias_no_son_las_mismas_2026.png" class="ev-btn-primary">Descargar PNG 3200×2040</a>
      </div>
    `;

    bindHeroInteractions();
  }

  function bindHeroInteractions() {
    const wrap = document.getElementById("hero-star-chart");
    if (!wrap) return;

    wrap.querySelectorAll("[data-r2-a]").forEach((b) => {
      b.addEventListener("click", () => {
        state.r2PanelA = b.dataset.r2A;
        renderHeroStar();
      });
    });

    const limaChk = document.getElementById("r2-lima-chk");
    if (limaChk) {
      limaChk.addEventListener("change", (e) => {
        state.r2OnlyLima = e.target.checked;
        document.getElementById("r2-panel-b-svg").innerHTML = svgScatter();
        bindHeroBrushing(wrap);
      });
    }

    bindHeroBrushing(wrap);
  }

  function bindHeroBrushing(wrap) {
    const setActive = (ubi) => {
      wrap.classList.toggle("is-brushing", Boolean(ubi));
      wrap.querySelectorAll("[data-ubi]").forEach((n) => {
        n.classList.toggle("is-active", Boolean(ubi) && n.dataset.ubi === ubi);
      });
    };
    wrap.querySelectorAll("[data-ubi]").forEach((node) => {
      if (node.dataset.bound) return;
      node.dataset.bound = "1";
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
      if (pt.dataset.bound) return;
      pt.dataset.bound = "1";
      pt.addEventListener("mousemove", (e) => showTip(pt.dataset.tip, e));
      pt.addEventListener("mouseleave", hideTip);
    });
  }

  function renderSpecCap1() {
    document.getElementById("spec-cap1").innerHTML = `
      <div class="spec-grid">
        <div class="spec-item"><strong>Epidemiólogo</strong>En Selva hiperendémica (Yurimaguas, Iquitos) la edad promedio del dengue grave es 19–24 años porque los adultos ya tuvieron infecciones previas. En Chimbote, Ate o Chiclayo supera los 56–66 años.</div>
        <div class="spec-item"><strong>Infectólogo</strong>En Lima Metropolitana, 67.1 % de los casos con signos de alarma (A97.1) y 79.5 % de los graves (A97.2) ocurren fuera de 6–20 años. Proteger a adultos mayores exige triaje temprano e hidratación clínica.</div>
        <div class="spec-item"><strong>Decisor</strong>Un solo rango nacional simplifica la comunicación, pero oculta realidades opuestas. Además, al 20 dic. en REUNIS el 100 % de las dosis vigentes correspondía a 10–20 años (aún sin registros 6–9).</div>
      </div>`;
  }

  /* ---- Render Capítulo 2: Tres objetivos en Lima + mini-simulador + serotipos ---- */
  function calcSim() {
    const fDem = 0.219; // fracción 6–20 años en Lima
    const ve = state.simSero === "DENV3" ? 0.148 : 0.675; // seropos. 20% × 74% o 1d DENV-1/2 (Ranzani)
    const redCohort = state.simCov * ve;
    const redLima = redCohort * fDem;
    return { ve, redCohort, redLima };
  }

  function renderCap2() {
    const lo = data.lima_outcomes;
    const s = calcSim();
    document.getElementById("ch2-content").innerHTML = `
      <div class="big-stats">
        <div class="big-stat">
          <span class="big-stat-label">1. Frenar nuevos contagios</span>
          <span class="big-stat-num is-red">Rt ${lo.incidencia.rt_se48.toFixed(2)}</span>
          <span class="big-stat-verdict">La vacuna no corta el brote este verano</span>
          <p>En Lima 43 apenas hay <strong>${lo.incidencia.cob_d1_lima43_pct}%</strong> con 1 dosis y <strong>${lo.incidencia.cob_d2_lima43_pct}%</strong> con 2 dosis; además 84–88 % transmite sin síntomas.</p>
        </div>
        <div class="big-stat">
          <span class="big-stat-label">2. Evitar hospitalizaciones</span>
          <span class="big-stat-num is-amber">${lo.hospitalizacion.a972_outside_6_20_pct}%</span>
          <span class="big-stat-verdict">De los graves ocurren fuera de 6–20 años</span>
          <p>En Lima, <strong>${lo.hospitalizacion.a971_outside_6_20_pct}%</strong> de casos con signos de alarma y <strong>${lo.hospitalizacion.a972_outside_6_20_pct}%</strong> de graves están fuera del grupo vacunado.</p>
        </div>
        <div class="big-stat">
          <span class="big-stat-label">3. Evitar muertes en 60+</span>
          <span class="big-stat-num is-teal">${lo.letalidad.a972_60plus_pct ?? 29.7}%</span>
          <span class="big-stat-verdict">Del dengue grave se concentra en 60+</span>
          <p>Salvar vidas en adultos mayores hoy depende de <strong>UVICLIN, triaje rápido e hidratación</strong>, no de la campaña escolar.</p>
        </div>
      </div>

      <div class="sim-box">
        <div class="sim-head">
          <h3>¿Cuánto alivia vacunar hoy a los hospitales de Lima este verano?</h3>
          <a href="./" style="font-size:12px;font-weight:700">Abrir simulador completo en el Mapa →</a>
        </div>
        <div class="sim-controls">
          <div class="sim-slider-wrap">
            <div style="display:flex;justify-content:space-between">
              <label for="sim-cov">Cobertura efectiva nueva (6–20 años)</label>
              <strong id="sim-cov-val">${state.simCov}%</strong>
            </div>
            <input id="sim-cov" type="range" min="5" max="25" step="1" value="${state.simCov}" />
          </div>
          <div class="tab-bar">
            <button type="button" class="tab-btn ${state.simSero === "DENV3" ? "active" : ""}" data-sim-sero="DENV3">Predominio DENV-3</button>
            <button type="button" class="tab-btn ${state.simSero === "DENV12" ? "active" : ""}" data-sim-sero="DENV12">Predominio DENV-1/2</button>
          </div>
          <div class="sim-result">
            <span>Reducción total hosp. Lima</span>
            <strong id="sim-lima-out">−${s.redLima.toFixed(2)}%</strong>
          </div>
        </div>
        <p class="sim-note" id="sim-explain">
          Con <strong>${state.simCov}%</strong> de cobertura en 6–20 años (21.9 % de la población de Lima) y eficacia efectiva de <strong>${(s.ve * 100).toFixed(1)}%</strong>, el alivio dentro de la cohorte sería <strong>−${s.redCohort.toFixed(1)}%</strong> — lo que equivale a <strong>−${s.redLima.toFixed(2)}%</strong> sobre el total de hospitalizaciones de Lima.
        </p>
      </div>
    `;

    const slider = document.getElementById("sim-cov");
    slider.addEventListener("input", (e) => {
      state.simCov = Number(e.target.value);
      const ns = calcSim();
      document.getElementById("sim-cov-val").textContent = `${state.simCov}%`;
      document.getElementById("sim-lima-out").textContent = `−${ns.redLima.toFixed(2)}%`;
      document.getElementById("sim-explain").innerHTML = `Con <strong>${state.simCov}%</strong> de cobertura en 6–20 años (21.9 % de la población de Lima) y eficacia efectiva de <strong>${(ns.ve * 100).toFixed(1)}%</strong>, el alivio dentro de la cohorte sería <strong>−${ns.redCohort.toFixed(1)}%</strong> — lo que equivale a <strong>−${ns.redLima.toFixed(2)}%</strong> sobre el total de hospitalizaciones de Lima.`;
    });
    document.querySelectorAll("[data-sim-sero]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.simSero = btn.dataset.simSero;
        renderCap2();
      });
    });

    renderSpecCap2();
  }

  function renderSpecCap2() {
    const m = data.tak003_matrix.tides_54m;
    const isH = state.serMetric === "hosp";
    const fmt = (v, ns) => (v === null || v === undefined ? "No evaluado" : `${v.toFixed(1)}%${ns ? " (NS)" : ""}`);
    document.getElementById("spec-cap2").innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
        <strong style="font-size:13px">Eficacia de TAK-003 por serotipo y seroestatus (DEN-301 / TIDES 54 meses)</strong>
        <div class="tab-bar">
          <button type="button" class="tab-btn ${isH ? "active" : ""}" data-ser-m="hosp">Hospitalización</button>
          <button type="button" class="tab-btn ${!isH ? "active" : ""}" data-ser-m="vcd">Caso sintomático</button>
        </div>
      </div>
      <div class="w-table-wrap" style="max-height:none">
        <table class="w-table">
          <thead><tr><th>Serotipo</th><th>Con infección previa (2d)</th><th>Sin infección previa (2d)</th><th>Solo 1.ª dosis (14–89d)</th></tr></thead>
          <tbody>
            ${Object.entries(m)
              .map(([ser, v]) => {
                const pv = isH ? v.pos_hosp : v.pos_vcd;
                const nv = isH ? v.neg_hosp : v.neg_vcd;
                const d1 = ser === "DENV-1" || ser === "DENV-2"
                  ? isH ? data.tak003_matrix.dose_1.d1_d2_hosp : data.tak003_matrix.dose_1.d1_d2_vcd
                  : ser === "DENV-3" ? 0 : null;
                const warn = ser === "DENV-3" || ser === "DENV-4";
                return `<tr>
                  <td><strong>${ser}</strong></td>
                  <td>${fmt(pv, false)}</td>
                  <td style="color:${warn ? "var(--ed-lima)" : "inherit"};font-weight:${warn ? 700 : 500}">${fmt(nv, v.neg_ns)}</td>
                  <td>${d1 === null ? "No evaluado" : `${d1.toFixed(1)}%${ser === "DENV-3" ? " (no demostrada)" : ""}`}</td>
                </tr>`;
              })
              .join("")}
          </tbody>
        </table>
      </div>
      <div class="spec-grid">
        <div class="spec-item"><strong>Epidemiólogo</strong>En DENV-3 sin infección previa el intervalo de confianza cruza cero (−87.9 % en hospitalización, no significativo). Conviene planificar con supuestos conservadores.</div>
        <div class="spec-item"><strong>Infectólogo</strong>En San Juan de Lurigancho el DENV-3 representó 93–98 % de las muestras secuenciadas: una sola dosis no autoriza a bajar la guardia ni reemplaza el control clínico.</div>
        <div class="spec-item"><strong>Decisor</strong>La precalificación OMS (mayo 2024) respalda la vacuna como herramienta multianual, siempre acompañada de información transparente por serotipo y vigilancia INS.</div>
      </div>
    `;
    document.querySelectorAll("[data-ser-m]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.serMetric = btn.dataset.serM;
        renderSpecCap2();
      });
    });
  }

  /* ---- Render Capítulo 3: De 88 distritos a todo Lima ---- */
  function renderCap3() {
    const cr = data.criteria_replica;
    const rowsHtml = state.distTab === "lima43"
      ? cr.lima_summary.rows
          .map((r) => `<tr>
            <td><strong>${esc(r.dist)}</strong></td>
            <td>${r.yrs} / 6</td>
            <td>${nf.format(r.c24_26)}</td>
            <td>${r.p ? "Sí" : "No"}</td>
            <td>${r.p80 ? "Sí" : "No"}</td>
            <td><span class="st-badge ${r.r88 ? "st-in" : "st-out"}">${r.r88 ? "En REUNIS" : "Excluido"}</span></td>
          </tr>`)
          .join("")
      : (state.distTab === "excluded" ? cr.excluded_top : cr.reunis_only_top)
          .map((r) => `<tr>
            <td><strong>${esc(r.dist)}</strong> <span class="ev-muted">${esc(r.dep)}</span></td>
            <td>${r.yrs} / 6</td>
            <td>${nf.format(r.c24_26)}</td>
            <td>${nf.format(r.c26)}</td>
            <td colspan="2" class="col-left ev-muted">${esc(r.why)}</td>
          </tr>`)
          .join("");

    document.getElementById("ch3-content").innerHTML = `
      <div class="big-stats">
        <div class="big-stat">
          <span class="big-stat-label">Coincidencia con la regla replicada</span>
          <span class="big-stat-num is-blue">48 de 88</span>
          <p>La réplica del criterio de persistencia y carga deja <strong>26 distritos excluidos</strong> que sí cumplían y <strong>40 incluidos</strong> que no aparecían en la regla.</p>
        </div>
        <div class="big-stat">
          <span class="big-stat-label">Distritos clave de Lima excluidos</span>
          <span class="big-stat-num is-red">8 de 11</span>
          <p>Entre ellos Comas, Puente Piedra, VMT, Independencia, Lurigancho, Cercado, Pachacámac y Chaclacayo antes de la apertura del 24/12.</p>
        </div>
        <div class="big-stat">
          <span class="big-stat-label">El caso Yurimaguas (Loreto)</span>
          <span class="big-stat-num is-teal">19.4a</span>
          <p>Dengue grave más joven del Perú, <strong>13,365</strong> casos (2020–25) y <strong>6/6</strong> años persistentes — y quedó fuera de los 88 distritos de REUNIS.</p>
        </div>
      </div>

      <div class="tab-bar" role="tablist">
        <button type="button" class="tab-btn ${state.distTab === "lima43" ? "active" : ""}" data-dtab="lima43">Lima: los 43 distritos</button>
        <button type="button" class="tab-btn ${state.distTab === "excluded" ? "active" : ""}" data-dtab="excluded">Excluidos que sí cumplían (${cr.excluded_top.length})</button>
        <button type="button" class="tab-btn ${state.distTab === "reunis_only" ? "active" : ""}" data-dtab="reunis_only">En REUNIS que no salían (${cr.reunis_only_top.length})</button>
      </div>

      <div class="w-table-wrap">
        <table class="w-table">
          <thead><tr>
            <th>Distrito</th>
            <th>Años (20–25)</th>
            <th>Casos 2024–26</th>
            <th>${state.distTab === "lima43" ? "Persistente" : "Casos 2026"}</th>
            ${state.distTab === "lima43"
              ? `<th>Carga alta</th><th>Estado</th>`
              : `<th colspan="2" class="col-left">Observación</th>`}
          </tr></thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
      <p class="ev-muted">Comparativa construida replicando los umbrales públicos con microdatos CDC 2020–2026. Publicar la tabla oficial por UBIGEO permitiría auditar cada excepción.</p>
    `;

    document.querySelectorAll("[data-dtab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.distTab = btn.dataset.dtab;
        renderCap3();
      });
    });
  }

  /* ---- Render Capítulo 4: 2.ª dosis y stock ---- */
  function renderCap4() {
    const rl = data.reunis_live;
    const nat = rl.national;
    const rows = rl.daily_total;
    const W = 980, H = 190, P = { t: 16, r: 16, b: 28, l: 46 };
    const iW = W - P.l - P.r, iH = H - P.t - P.b;
    const maxV = Math.max(100, ...rows.map((r) => r[1])) * 1.1;
    const sw = iW / rows.length;
    const yTicks = [0, 0.5, 1];
    const sch = data.fiscal.lote_dic_doses / 2;
    const pctLima = (sch / rl.lima_metro.pob_6_20_total_43) * 100;
    const quiebre = nat.stock_quiebre_regiones || [];

    const bars = rows
      .map((r, i) => {
        const x = P.l + i * sw;
        const h1 = (r[1] / maxV) * iH;
        const h2 = (r[2] / maxV) * iH;
        const tip = esc(`<strong>${r[0]}</strong><br>1.ª dosis: <b>${nf.format(r[1])}</b><br>2.ª dosis: <b>${nf.format(r[2])}</b>`);
        return `<g class="sev-pt" data-tip="${tip}">
          <rect x="${x.toFixed(1)}" y="${(P.t + iH - h1).toFixed(1)}" width="${Math.max(1.5, sw - 0.8).toFixed(1)}" height="${h1.toFixed(1)}" fill="var(--ed-blue)" fill-opacity="0.58"/>
          <rect x="${x.toFixed(1)}" y="${(P.t + iH - h2).toFixed(1)}" width="${Math.max(1.5, sw - 0.8).toFixed(1)}" height="${h2.toFixed(1)}" fill="var(--ed-selva)" fill-opacity="0.92"/>
        </g>`;
      })
      .join("");

    document.getElementById("ch4-content").innerHTML = `
      <div class="big-stats">
        <div class="big-stat">
          <span class="big-stat-label">Ritmo últimos 14 días (1.ª vs 2.ª)</span>
          <span class="big-stat-num is-blue">8.7 : 1</span>
          <p><strong>${nf.format(Math.round(nat.d1_ritmo_14d))}</strong> primeras dosis/día frente a solo <strong>${nf.format(Math.round(nat.d2_ritmo_14d))}</strong> segundas dosis/día.</p>
        </div>
        <div class="big-stat">
          <span class="big-stat-label">Segundas dosis vencidas</span>
          <span class="big-stat-num is-red">${nf.format(nat.brecha_d2_neta)}</span>
          <p>En el piloto previo, la deserción entre 1.ª y 2.ª dosis fue <strong>${rl.pilot_dropout_pct}%</strong> a nivel nacional (<strong>${rl.loreto_dropout_pct}%</strong> en Loreto).</p>
        </div>
        <div class="big-stat">
          <span class="big-stat-label">Población 6–20a con 2 dosis en Lima 43</span>
          <span class="big-stat-num is-amber">0.02%</span>
          <p>Apenas <strong>${nf.format(rl.lima_metro.vigente_d2)}</strong> segundas dosis vigentes al ${esc(data.meta.reunis_cut.split("·")[0].trim())}.</p>
        </div>
      </div>

      <div class="reunis-chart-box">
        <div class="reunis-chart-head">
          <span>Dosis diarias aplicadas en el país (REUNIS · 138 días: 05 ago. – 20 dic. 2026)</span>
          <span class="r2-legend">
            <span><i style="background:var(--ed-blue)"></i>1.ª dosis</span>
            <span><i style="background:var(--ed-selva)"></i>2.ª dosis (a los 90 días)</span>
          </span>
        </div>
        <svg class="reunis-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">
          ${yTicks.map((f) => `<line x1="${P.l}" y1="${(P.t + iH - f * iH).toFixed(1)}" x2="${W - P.r}" y2="${(P.t + iH - f * iH).toFixed(1)}" stroke="var(--ed-grid)"/><text x="${P.l - 7}" y="${(P.t + iH - f * iH + 4).toFixed(1)}" text-anchor="end" font-size="10.5" fill="var(--muted)">${nf.format(Math.round(maxV * f))}</text>`).join("")}
          ${bars}
          <text x="${P.l}" y="${H - 7}" font-size="10.5" fill="var(--muted)">05 ago. 2026</text>
          <text x="${(P.l + iW / 2).toFixed(1)}" y="${H - 7}" text-anchor="middle" font-size="10.5" fill="var(--muted)">10 oct. 2026</text>
          <text x="${W - P.r}" y="${H - 7}" text-anchor="end" font-size="10.5" fill="var(--muted)">20 dic. 2026</text>
        </svg>
      </div>

      <div>
        <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px;font-size:12.5px;margin-bottom:5px">
          <span>Lote de diciembre (<strong>${nf.format(data.fiscal.lote_dic_doses)}</strong> dosis = <strong>${nf.format(sch)}</strong> esquemas completos) frente a <strong>2.07 M</strong> jóvenes de 6–20a solo en Lima</span>
          <strong style="color:var(--ed-costa)">${pctLima.toFixed(1)}% máximo teórico</strong>
        </div>
        <div class="dilution-bar-track"><div class="dilution-bar-fill" style="width:${pctLima.toFixed(1)}%"></div></div>
      </div>

      <div>
        <p style="margin:0 0 8px;font-size:12.5px;font-weight:700;color:var(--ed-lima)">5 regiones con riesgo de quiebre de stock antes del 15 de enero de 2027</p>
        <div class="alert-grid">
          ${quiebre.map((r) => `<div class="alert-card"><strong>${esc(r.region_minsa)}</strong><span>${esc(r.primer_faltante.slice(5).split("-").reverse().join("/"))}</span><small>1.er faltante estimado</small></div>`).join("")}
        </div>
      </div>
    `;

    document.querySelectorAll("#ch4-content .sev-pt").forEach((pt) => {
      pt.addEventListener("mousemove", (e) => showTip(pt.dataset.tip, e));
      pt.addEventListener("mouseleave", hideTip);
    });
  }

  /* ---- Render Capítulo 5: 5 reformas prácticas ---- */
  function renderCap5() {
    const f = data.fiscal;
    const reforms = [
      {
        n: 1, h: "0–90 días",
        t: "Conectar los datos de salud",
        p: "Enlazar NOTIWEB, HISMINSA, SUSALUD, SINADEF y NETLAB mediante llave cifrada (DNI seudonimizado) cumpliendo la Ley N.° 29733.",
        m: "Permite medir efectividad vacunal real y tiempos de atención en 60+.",
      },
      {
        n: 2, h: "0–30 días",
        t: "Usar el Padrón General de Hogares (PGH)",
        p: "Cruzar el padrón de MIDIS con el seguimiento de 2.ª dosis vencidas y visitas domiciliarias a hogares con adultos mayores de 60 años.",
        m: "Reduce la deserción (27.4 %) y focaliza brigadas donde hay más riesgo.",
      },
      {
        n: 3, h: "30–90 días",
        t: "Red semanal del zancudo con municipios",
        p: "Combinar trampas centinela (Gravitraps y ovitrampas) con convenios DIRIS–gobierno local y estudios breves de seroprevalencia.",
        m: "Anticipa brotes 2 a 4 semanas antes de que aparezcan los casos.",
      },
      {
        n: 4, h: "30–90 días",
        t: "Evaluar costo-efectividad real",
        p: `Comparar los <strong>S/ ${(f.rm1034_soles / 1e6).toFixed(1)} M</strong> en biológico (S/ ${f.soles_per_schedule.toFixed(2)}/esquema) frente a UVICLIN 60+, larvicidas y repelentes espaciales (~${f.astete_2025_spatial_repellent_ve}% eficacia en Iquitos, Astete 2025).`,
        m: "Cada sol público priorizado por hospitalización evitada.",
      },
      {
        n: 5, h: "0–30 días",
        t: "Publicar informes técnicos y cronogramas",
        p: "Difundir la tabla reproducible por UBIGEO, las entregas físicas reales del lote de 1.15 M y el stock semanal por establecimiento.",
        m: "Más confianza ciudadana y cero colas inútiles por falta de dosis.",
      },
    ];
    document.getElementById("ch5-content").innerHTML = `
      <div class="reforms-grid">
        ${reforms.map((r) => `
          <article class="reform-card">
            <div class="reform-top">
              <span class="reform-num">${r.n}</span>
              <span class="reform-horizon">${r.h}</span>
            </div>
            <h3>${r.t}</h3>
            <p>${r.p}</p>
            <p class="reform-meta">${r.m}</p>
          </article>
        `).join("")}
      </div>`;
  }

  /* ---- Pie técnico (3 acordeones colapsados) ---- */
  function renderTechDrawers() {
    document.getElementById("ev-changelog").innerHTML = `<div class="ev-timeline">` +
      data.changelog.slice().reverse()
        .map((c) => `<div class="ev-tl-item"><span class="ev-tl-date">${esc(c.date)}</span><span class="ev-tl-tag">${esc(c.tag)}</span><span>${esc(c.text)}</span></div>`)
        .join("") + `</div>`;

    const tr = data.transparency;
    document.getElementById("ev-transparency-body").innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
        <span style="font-size:12.5px;color:var(--ink-2)"><strong>4 expedientes verificados</strong> aún no publicados en gob.pe (plazo legal de entrega: 10 días hábiles, TUO Ley N.° 27806):</span>
        <button type="button" class="ev-btn-primary" id="ev-copy-foia">Copiar solicitud en 1 clic</button>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:6px">${tr.expedientes.map((e) => `<span class="ed-tag">${esc(e)}</span>`).join("")}</div>
      <textarea id="ev-foia-text" class="ev-textarea" readonly>${esc(tr.short_text)}</textarea>
      <p class="ev-muted">Referencia interna: <code>${esc(tr.doc_path)}</code></p>`;

    document.getElementById("ev-copy-foia").addEventListener("click", () => {
      const txt = document.getElementById("ev-foia-text")?.value || "";
      navigator.clipboard?.writeText(txt).catch(() => {});
      toast("Texto de solicitud (Ley N.° 27806) copiado al portapapeles.");
    });

    document.getElementById("ev-refs-body").innerHTML = `
      <p class="ev-muted">Base analítica: microdatos agregados CDC Perú 2020–2025 (n = ${nf.format(data.meta.severity_total_n)} registros), tablero público REUNIS (${esc(data.meta.reunis_cut)}) y réplica empírica de umbrales distritales. Todas las referencias son fuentes primarias verificables:</p>
      <ul class="ev-refs">${data.references.map((r) => `<li><a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">${esc(r.label)}</a></li>`).join("")}</ul>`;
  }

  function bindTopActions() {
    document.getElementById("ev-theme-btn").addEventListener("click", (e) => {
      const cur = document.documentElement.getAttribute("data-theme") || "light";
      const next = cur === "light" ? "dark" : "light";
      document.documentElement.setAttribute("data-theme", next);
      e.target.textContent = next === "light" ? "Oscuro" : "Claro";
    });
    document.getElementById("ev-print-btn").addEventListener("click", () => window.print());
  }

  async function init() {
    const res = await fetch("data/policy_eval_2026.json?v=20261222b");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    data = await res.json();

    document.getElementById("hero-data-tag").textContent =
      `CDC Perú 2020–2025 (n = ${nf.format(data.meta.severity_total_n)}) · REUNIS 20 dic. 2026`;

    renderHeroStar();
    renderSpecCap1();
    renderCap2();
    renderCap3();
    renderCap4();
    renderCap5();
    renderTechDrawers();
    bindTopActions();

    // Si alguien llega con #tuerca-R3 o #tuerca-G4, abre su acordeón automáticamente
    const h = location.hash;
    if (h === "#tuerca-R3") {
      document.querySelector("#cap-lima .ed-details")?.setAttribute("open", "");
    } else if (h === "#tuerca-G4") {
      document.getElementById("acc-transparencia")?.setAttribute("open", "");
    }
  }

  init().catch((err) => {
    console.error("[Evaluacion]", err);
    document.getElementById("hero-star-chart").innerHTML = `<div class="ev-loading">No se pudo cargar el archivo de datos: ${esc(err.message)}</div>`;
  });
})();
