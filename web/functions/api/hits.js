/**
 * Cloudflare Pages Function — Contador ligero de consumo sin cookies ni PII.
 * Ruta: /api/hits
 *
 * Optimizado para tráfico viral en plan Free de Cloudflare KV (1,000 writes/día):
 *   - Consolida `total_views` y `today_views` en 1 sola clave JSON (`hits:state_v2`)
 *     en vez de 2 claves separadas (ahorra 50 % de escrituras).
 *   - Agrupa escrituras (batching en memoria del isolate: flushea cada 20 visitas
 *     o cada 60 s) -> multiplica ~20x–40x la capacidad diaria (~20,000+ visitas/día gratis).
 *   - Envuelto en try/catch con backoff de 5 min: si KV alcanza su cuota diaria, degrada
 *     limpiamente a HTTP 200 sin generar errores 500 ni afectar jamás la carga del mapa.
 */

const FLUSH_EVERY_HITS = 20;
const FLUSH_INTERVAL_MS = 60_000;
const KV_ERROR_BACKOFF_MS = 5 * 60_000;

const MEMORY_STATE = {
  total_views: 0,
  by_date: Object.create(null),
  by_ubigeo: Object.create(null),
  pending_total: 0,
  pending_by_date: Object.create(null),
  last_kv_sync_ms: 0,
  last_kv_flush_ms: 0,
  kv_hydrated: false,
  kv_backoff_until_ms: 0,
};

const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

function getLimaDateKey() {
  const nowLima = new Date(Date.now() - 5 * 60 * 60 * 1000);
  return nowLima.toISOString().slice(0, 10);
}

function normalizeUbigeo(raw) {
  if (!raw || typeof raw !== "string") return "";
  const clean = raw.trim();
  return /^\d{6}$/.test(clean) ? clean : "";
}

async function readIntKV(kv, key) {
  const val = await kv.get(key);
  const parsed = Number.parseInt(val || "0", 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

async function loadStateFromKV(kv, dateKey) {
  const raw = await kv.get("hits:state_v2");
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      const total = Number(parsed.total_views) || 0;
      const days = parsed.days && typeof parsed.days === "object" ? parsed.days : {};
      return { total, days };
    } catch {
      // Continuar con fallback v1
    }
  }
  // Migración transparente desde claves v1 (`hits:total` y `hits:day:YYYY-MM-DD`)
  const [oldTotal, oldDay] = await Promise.all([
    readIntKV(kv, "hits:total"),
    readIntKV(kv, `hits:day:${dateKey}`),
  ]);
  const days = {};
  if (oldDay > 0) days[dateKey] = oldDay;
  return { total: oldTotal, days };
}

function pruneOldDays(daysObj, keepMax = 35) {
  const keys = Object.keys(daysObj).sort();
  if (keys.length <= keepMax) return daysObj;
  const out = {};
  for (const k of keys.slice(-keepMax)) out[k] = daysObj[k];
  return out;
}

async function handleHits(context) {
  const { request, env } = context;
  const method = request.method.toUpperCase();

  if (method === "OPTIONS") {
    return new Response(null, { status: 204, headers: JSON_HEADERS });
  }
  if (method !== "GET" && method !== "POST") {
    return new Response(JSON.stringify({ error: "method_not_allowed" }), {
      status: 405,
      headers: JSON_HEADERS,
    });
  }

  const url = new URL(request.url);
  const isIncrement = method === "POST" || url.searchParams.get("hit") === "1";

  let ubigeo = normalizeUbigeo(url.searchParams.get("ubigeo"));
  if (!ubigeo && method === "POST") {
    const contentType = request.headers.get("Content-Type") || "";
    if (contentType.includes("application/json")) {
      try {
        const body = await request.json();
        ubigeo = normalizeUbigeo(body && body.ubigeo);
      } catch {
        // Ignorar body vacío o no JSON
      }
    }
  }

  const dateKey = getLimaDateKey();
  const hasKV = Boolean(env && env.HITS_KV && typeof env.HITS_KV.get === "function");
  const now = Date.now();

  let totalViews = MEMORY_STATE.total_views;
  let todayViews = MEMORY_STATE.by_date[dateKey] || 0;
  let storageMode = hasKV ? "cloudflare-kv" : "ephemeral-memory";
  let kvLimited = false;

  if (hasKV && now >= MEMORY_STATE.kv_backoff_until_ms) {
    const kv = env.HITS_KV;
    let incrementedInMemory = false;
    try {
      // Refrescar caché de lectura desde KV solo si aún no hidrató o pasaron > 60 s
      if (!MEMORY_STATE.kv_hydrated || now - MEMORY_STATE.last_kv_sync_ms > 60_000) {
        const remote = await loadStateFromKV(kv, dateKey);
        MEMORY_STATE.total_views = Math.max(MEMORY_STATE.total_views, remote.total);
        for (const [d, v] of Object.entries(remote.days)) {
          MEMORY_STATE.by_date[d] = Math.max(MEMORY_STATE.by_date[d] || 0, Number(v) || 0);
        }
        MEMORY_STATE.kv_hydrated = true;
        MEMORY_STATE.last_kv_sync_ms = now;
      }

      if (isIncrement) {
        MEMORY_STATE.total_views += 1;
        MEMORY_STATE.by_date[dateKey] = (MEMORY_STATE.by_date[dateKey] || 0) + 1;
        MEMORY_STATE.pending_total += 1;
        MEMORY_STATE.pending_by_date[dateKey] = (MEMORY_STATE.pending_by_date[dateKey] || 0) + 1;
        incrementedInMemory = true;

        const shouldFlush =
          MEMORY_STATE.pending_total >= FLUSH_EVERY_HITS ||
          now - MEMORY_STATE.last_kv_flush_ms >= FLUSH_INTERVAL_MS ||
          MEMORY_STATE.last_kv_flush_ms === 0;

        if (shouldFlush) {
          const remote = await loadStateFromKV(kv, dateKey);
          const mergedTotal = remote.total + MEMORY_STATE.pending_total;
          const mergedDays = Object.assign({}, remote.days);
          for (const [d, delta] of Object.entries(MEMORY_STATE.pending_by_date)) {
            mergedDays[d] = (Number(mergedDays[d]) || 0) + delta;
          }
          const prunedDays = pruneOldDays(mergedDays, 35);
          await kv.put(
            "hits:state_v2",
            JSON.stringify({ total_views: mergedTotal, days: prunedDays })
          );
          MEMORY_STATE.total_views = mergedTotal;
          MEMORY_STATE.by_date[dateKey] = prunedDays[dateKey] || 0;
          MEMORY_STATE.pending_total = 0;
          MEMORY_STATE.pending_by_date = Object.create(null);
          MEMORY_STATE.last_kv_flush_ms = now;
          MEMORY_STATE.last_kv_sync_ms = now;
        }
      }

      totalViews = MEMORY_STATE.total_views;
      todayViews = MEMORY_STATE.by_date[dateKey] || 0;
    } catch {
      // Cuota diaria KV alcanzada u otro error transitorio: degradar sin 500
      kvLimited = true;
      storageMode = "ephemeral-memory";
      MEMORY_STATE.kv_backoff_until_ms = now + KV_ERROR_BACKOFF_MS;
      if (isIncrement && !incrementedInMemory) {
        MEMORY_STATE.total_views += 1;
        MEMORY_STATE.by_date[dateKey] = (MEMORY_STATE.by_date[dateKey] || 0) + 1;
      }
      totalViews = MEMORY_STATE.total_views;
      todayViews = MEMORY_STATE.by_date[dateKey] || 0;
    }
  } else {
    kvLimited = hasKV && now < MEMORY_STATE.kv_backoff_until_ms;
    storageMode = "ephemeral-memory";
    if (isIncrement) {
      MEMORY_STATE.total_views += 1;
      MEMORY_STATE.by_date[dateKey] = (MEMORY_STATE.by_date[dateKey] || 0) + 1;
    }
    totalViews = MEMORY_STATE.total_views;
    todayViews = MEMORY_STATE.by_date[dateKey] || 0;
  }

  const payload = {
    total_views: totalViews,
    today_views: todayViews,
    date: dateKey,
    storage: storageMode,
    privacy: "no-cookies-no-pii",
  };
  if (kvLimited) payload.kv_limited = true;
  if (ubigeo) {
    if (isIncrement) MEMORY_STATE.by_ubigeo[ubigeo] = (MEMORY_STATE.by_ubigeo[ubigeo] || 0) + 1;
    payload.ubigeo = ubigeo;
    payload.ubigeo_views = MEMORY_STATE.by_ubigeo[ubigeo] || 0;
  }

  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: JSON_HEADERS,
  });
}

export async function onRequest(context) {
  return handleHits(context);
}
