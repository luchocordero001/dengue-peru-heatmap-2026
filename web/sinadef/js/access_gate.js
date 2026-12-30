/* access_gate.js — Registro liviano solo por correo para descargas y herramientas analíticas avanzadas.
 * La exploración pública del observatorio permanece 100% libre y sin barreras.
 * Una vez registrado el correo (sin contraseña), se guarda en localStorage y desbloquea todo el sitio.
 */
(function () {
  "use strict";

  const STORAGE_KEY = "obs_peru_access_v1";
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  function getStored() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const obj = JSON.parse(raw);
      return obj && obj.email && EMAIL_RE.test(obj.email) ? obj : null;
    } catch {
      return null;
    }
  }

  function setStored(rec) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(rec));
    } catch {
      // Ignore storage quota errors
    }
  }

  function injectStyles() {
    if (document.getElementById("obs-gate-css")) return;
    const st = document.createElement("style");
    st.id = "obs-gate-css";
    st.textContent = `
      .obs-gate-backdrop {
        position: fixed; inset: 0; z-index: 9999;
        background: rgba(28, 25, 23, 0.56);
        backdrop-filter: blur(3px);
        display: flex; align-items: center; justify-content: center;
        padding: 16px;
        font-family: "Inter", system-ui, -apple-system, sans-serif;
      }
      .obs-gate-card {
        width: 100%; max-width: 470px;
        background: #ffffff; color: #1c1917;
        border: 1px solid #e7dcdf;
        border-top: 4px solid #901031;
        border-radius: 14px;
        padding: 22px 24px 20px;
        box-shadow: 0 20px 50px rgba(28, 25, 23, 0.25);
        position: relative;
      }
      .obs-gate-close {
        position: absolute; top: 12px; right: 12px;
        width: 30px; height: 30px; border-radius: 8px;
        border: 1px solid #e7dcdf; background: #faf6f7; color: #57534e;
        font-size: 16px; font-weight: 700; cursor: pointer;
      }
      .obs-gate-close:hover { color: #901031; border-color: #901031; }
      .obs-gate-eyebrow {
        font-size: 10.5px; font-weight: 800; letter-spacing: 0.08em;
        text-transform: uppercase; color: #901031; margin-bottom: 5px;
      }
      .obs-gate-card h3 {
        font-family: "Newsreader", Georgia, serif;
        font-size: 23px; font-weight: 700; line-height: 1.2;
        margin: 0 0 8px; color: #1c1917;
      }
      .obs-gate-lead {
        font-size: 13px; color: #57534e; line-height: 1.45; margin: 0 0 14px;
      }
      .obs-gate-field { margin-bottom: 11px; }
      .obs-gate-field label {
        display: block; font-size: 11.5px; font-weight: 700; color: #44403c; margin-bottom: 4px;
      }
      .obs-gate-input, .obs-gate-select {
        width: 100%; padding: 9px 11px; border-radius: 9px;
        border: 1.5px solid #dfd3d6; background: #fff; color: #1c1917;
        font-size: 13.5px; font-family: inherit;
      }
      .obs-gate-input:focus, .obs-gate-select:focus {
        outline: none; border-color: #901031; box-shadow: 0 0 0 3px rgba(144, 16, 49, 0.12);
      }
      .obs-gate-check {
        display: flex; align-items: flex-start; gap: 8px;
        font-size: 12px; color: #57534e; margin: 10px 0 14px; cursor: pointer;
      }
      .obs-gate-check input { margin-top: 2px; accent-color: #901031; }
      .obs-gate-err {
        font-size: 12px; font-weight: 600; color: #b91c1c;
        background: #fef2f2; border: 1px solid #fecaca; border-radius: 8px;
        padding: 7px 10px; margin-bottom: 10px; display: none;
      }
      .obs-gate-btn {
        width: 100%; padding: 10px 14px; border-radius: 9px;
        border: none; background: #901031; color: #fff;
        font-size: 13.5px; font-weight: 700; font-family: inherit; cursor: pointer;
      }
      .obs-gate-btn:hover { background: #740c27; }
      .obs-gate-btn:disabled { opacity: 0.65; cursor: wait; }
      .obs-gate-priv {
        font-size: 11px; color: #78716c; line-height: 1.4; margin: 11px 0 0;
      }
      .obs-hub-list {
        display: flex; flex-direction: column; gap: 8px; margin: 12px 0;
      }
      .obs-hub-item {
        display: flex; justify-content: space-between; align-items: center; gap: 10px;
        padding: 9px 12px; border-radius: 9px;
        background: #faf6f7; border: 1px solid #e7dcdf;
        text-decoration: none; color: #1c1917; font-size: 12.5px;
      }
      .obs-hub-item:hover { border-color: #901031; background: #fdf1f4; }
      .obs-hub-item strong { display: block; font-size: 12.8px; }
      .obs-hub-item span { font-size: 11.2px; color: #57534e; }
      .obs-hub-badge {
        font-size: 11px; font-weight: 700; color: #901031; white-space: nowrap;
      }
      .obs-hub-status {
        display: flex; justify-content: space-between; align-items: center;
        padding: 8px 11px; border-radius: 8px;
        background: #eef8f7; border: 1px solid #bfe2df; color: #115e59;
        font-size: 12px; margin-bottom: 10px;
      }
    `;
    document.head.appendChild(st);
  }

  async function submitRegistration(email, role, tool, wantsAlerts) {
    try {
      await fetch("/api/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          role,
          tool,
          path: window.location.pathname + window.location.hash,
          wants_alerts: wantsAlerts,
        }),
      });
    } catch {
      // Offline / local static server fallback
    }
  }

  function updateStatusBadges() {
    const rec = getStored();
    document.querySelectorAll("[data-obs-access-btn]").forEach((el) => {
      if (rec) {
        el.textContent = "✓ Datos y alertas";
        el.title = `Acceso activo (${rec.email}) · Abrir centro de descargas`;
      } else {
        el.textContent = "Datos / Alertas";
        el.title = "Descargas analíticas y alertas gratuitas por correo";
      }
    });
  }

  function openModal(opts) {
    injectStyles();
    const existing = document.getElementById("obs-gate-modal");
    if (existing) existing.remove();

    const backdrop = document.createElement("div");
    backdrop.id = "obs-gate-modal";
    backdrop.className = "obs-gate-backdrop";
    backdrop.setAttribute("role", "dialog");
    backdrop.setAttribute("aria-modal", "true");

    const title = opts.title || "Acceso abierto para análisis y descargas";
    const lead =
      opts.lead ||
      "La visualización pública es 100% libre. Para descargar bases procesadas, láminas en alta resolución (PNG 16:9) o recibir avisos de nuevos cortes, ingresa solo tu correo (gratis y sin contraseña).";
    const cta = opts.cta || "Desbloquear ahora →";

    backdrop.innerHTML = `
      <div class="obs-gate-card">
        <button type="button" class="obs-gate-close" aria-label="Cerrar">×</button>
        <div class="obs-gate-eyebrow">Observatorio Abierto · Acceso Analítico</div>
        <h3>${title}</h3>
        <p class="obs-gate-lead">${lead}</p>
        <div class="obs-gate-err" id="obs-gate-err"></div>
        <form id="obs-gate-form">
          <div class="obs-gate-field">
            <label for="obs-gate-email">Correo electrónico *</label>
            <input id="obs-gate-email" class="obs-gate-input" type="email" required placeholder="tu.correo@institucion.pe" autocomplete="email" />
          </div>
          <div class="obs-gate-field">
            <label for="obs-gate-role">Perfil (opcional — nos ayuda a mejorar las herramientas)</label>
            <select id="obs-gate-role" class="obs-gate-select">
              <option value="salud">Sector Salud / Epidemiología / Clínica</option>
              <option value="academia">Academia / Investigación / Ciencia de Datos</option>
              <option value="gobierno">Gestión Pública / Gobierno Regional o Local</option>
              <option value="prensa">Periodismo / Comunicación</option>
              <option value="ciudadano">Ciudadanía / Vecino</option>
              <option value="otro">Otro</option>
            </select>
          </div>
          <label class="obs-gate-check">
            <input type="checkbox" id="obs-gate-alerts" checked />
            <span>Avísame por correo cuando publiquemos nuevos cortes semanales, notas de política o alertas críticas.</span>
          </label>
          <button type="submit" class="obs-gate-btn" id="obs-gate-submit">${cta}</button>
        </form>
        <p class="obs-gate-priv">
          Registro único en este navegador · Sin contraseña · Conforme a la Ley N.° 29733 (Perú), tu correo se usa únicamente para acceso técnico y avisos del observatorio; nunca se comparte con terceros.
        </p>
      </div>
    `;

    const close = () => backdrop.remove();
    backdrop.querySelector(".obs-gate-close").addEventListener("click", close);
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) close();
    });

    const form = backdrop.querySelector("#obs-gate-form");
    const errEl = backdrop.querySelector("#obs-gate-err");
    const btn = backdrop.querySelector("#obs-gate-submit");
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const email = (backdrop.querySelector("#obs-gate-email").value || "").trim().toLowerCase();
      const role = backdrop.querySelector("#obs-gate-role").value || "otro";
      const wantsAlerts = backdrop.querySelector("#obs-gate-alerts").checked;
      if (!EMAIL_RE.test(email)) {
        errEl.textContent = "Por favor ingresa un correo electrónico válido.";
        errEl.style.display = "block";
        return;
      }
      errEl.style.display = "none";
      btn.disabled = true;
      btn.textContent = "Activando acceso…";
      await submitRegistration(email, role, opts.tool || "web_gate", wantsAlerts);
      setStored({ email, role, wants_alerts: wantsAlerts, ts: new Date().toISOString() });
      updateStatusBadges();
      close();
      if (typeof opts.onSuccess === "function") opts.onSuccess(email);
    });

    document.body.appendChild(backdrop);
    setTimeout(() => backdrop.querySelector("#obs-gate-email")?.focus(), 40);
  }

  function openHubModal() {
    const rec = getStored();
    if (!rec) {
      openModal({
        tool: "data_hub",
        title: "Bases procesadas, láminas y alertas",
        cta: "Activar descargas y alertas →",
        onSuccess: () => openHubModal(),
      });
      return;
    }

    injectStyles();
    const existing = document.getElementById("obs-gate-modal");
    if (existing) existing.remove();

    const isSinadef = window.location.pathname.includes("/sinadef");
    const sinPrefix = isSinadef ? "data/" : "sinadef/data/";
    const dgePrefix = isSinadef ? "../data/" : "data/";

    const backdrop = document.createElement("div");
    backdrop.id = "obs-gate-modal";
    backdrop.className = "obs-gate-backdrop";
    backdrop.setAttribute("role", "dialog");
    backdrop.setAttribute("aria-modal", "true");
    backdrop.innerHTML = `
      <div class="obs-gate-card" style="max-width:520px;">
        <button type="button" class="obs-gate-close" aria-label="Cerrar">×</button>
        <div class="obs-gate-eyebrow">Acceso Analítico Activo · CC BY 4.0 / MIT</div>
        <h3>Centro de datos abiertos y herramientas</h3>
        <div class="obs-hub-status">
          <span>Conectado como <strong>${rec.email}</strong></span>
          <button type="button" id="obs-gate-logout" style="border:none;background:none;color:#115e59;text-decoration:underline;font-size:11.5px;cursor:pointer;">Cambiar</button>
        </div>
        <div class="obs-hub-list">
          <a class="obs-hub-item" href="${sinPrefix}sinadef_analytics.json" download="sinadef_analytics.json">
            <div><strong>SINADEF · Exceso de mortalidad y pulso diario (JSON)</strong><span>26 Regiones, 9 PCM, 4 DIRIS, 43 Lima, 5 Edades y 4 Seguros</span></div>
            <span class="obs-hub-badge">⬇ JSON</span>
          </a>
          <a class="obs-hub-item" href="${sinPrefix}sinadef_ucod_history.json" download="sinadef_ucod_history.json">
            <div><strong>SINADEF · Series semanales Causa Básica CIE-10 UCOD (2024–2026)</strong><span>48 territorios × 12 grupos de causa + auditoría dengue</span></div>
            <span class="obs-hub-badge">⬇ JSON</span>
          </a>
          <a class="obs-hub-item" href="${sinPrefix}sinadef_ucod_seguro.json" download="sinadef_ucod_seguro.json">
            <div><strong>SINADEF · Causas CIE-10 UCOD por Tipo de seguro</strong><span>SIS, EsSalud, Privados y Sanidades por región y macroregión</span></div>
            <span class="obs-hub-badge">⬇ JSON</span>
          </a>
          <a class="obs-hub-item" href="${sinPrefix}sinadef_ecnt_2018_2026.json" download="sinadef_ecnt_2018_2026.json">
            <div><strong>SINADEF · Serie histórica 2018–2026 en Crónicas (9 años)</strong><span>Diabetes, Cardio, Renal, Neumonía y Cáncer · 35 territorios + filtros</span></div>
            <span class="obs-hub-badge">⬇ JSON</span>
          </a>
          <a class="obs-hub-item" href="${sinPrefix}sinadef_lima_dge_experiment.json" download="sinadef_lima_dge_experiment.json">
            <div><strong>SINADEF · Experimento natural intra-Lima (Alto vs. Bajo DGE)</strong><span>34 distritos por residencia · Total, Neumonía 80+, Cardio y Clínicas Priv.</span></div>
            <span class="obs-hub-badge">⬇ JSON</span>
          </a>
          <a class="obs-hub-item" href="${dgePrefix}distritos_index.json" download="dengue_dge_distritos_2026.json">
            <div><strong>DGE Dengue 2026 · Índice distrital semanal (SE 01–50)</strong><span>654 distritos, casos notificados, georreferenciados y totales</span></div>
            <span class="obs-hub-badge">⬇ JSON</span>
          </a>
          <a class="obs-hub-item" href="${dgePrefix}epi_forecast_2026.json" download="dengue_rt_pronostico_2026.json">
            <div><strong>DGE Dengue 2026 · Rt (Cori/EpiEstim) y Pronóstico +4 sem.</strong><span>402 ámbitos (Perú, Lima Metro, 22 Deptos, 377 Distritos)</span></div>
            <span class="obs-hub-badge">⬇ JSON</span>
          </a>
        </div>
        <p class="obs-gate-priv">
          <strong>Citación sugerida (CC BY 4.0):</strong> Cordero Muñoz, L. (2026). <em>Monitor de Mortalidad SINADEF y Mapa de Calor Dengue Perú</em>. Datos originales: MINSA/REUNIS y CDC/DGE.
        </p>
      </div>
    `;

    const close = () => backdrop.remove();
    backdrop.querySelector(".obs-gate-close").addEventListener("click", close);
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) close();
    });
    backdrop.querySelector("#obs-gate-logout")?.addEventListener("click", () => {
      try { localStorage.removeItem(STORAGE_KEY); } catch {}
      updateStatusBadges();
      close();
      openHubModal();
    });

    document.body.appendChild(backdrop);
  }

  window.ObsAccessGate = {
    isRegistered: () => Boolean(getStored()),
    getEmail: () => getStored()?.email || null,
    require(tool, onUnlocked, customOpts) {
      const rec = getStored();
      if (rec) {
        submitRegistration(rec.email, rec.role || "otro", tool, rec.wants_alerts !== false);
        onUnlocked(rec.email);
        return;
      }
      openModal({
        tool,
        ...(customOpts || {}),
        onSuccess: (email) => onUnlocked(email),
      });
    },
    openHub: openHubModal,
    refreshBadges: updateStatusBadges,
  };

  document.addEventListener("DOMContentLoaded", () => {
    updateStatusBadges();
    document.addEventListener("click", (e) => {
      const trigger = e.target.closest("[data-obs-access-btn]");
      if (trigger) {
        e.preventDefault();
        openHubModal();
      }
    });
  });
})();
