/**
 * Cloudflare Pages Function — Contador ligero de consumo sin cookies ni PII.
 * Ruta: /api/hits
 *
 * Binding KV opcional en Cloudflare Pages: `HITS_KV`
 *   - Si `env.HITS_KV` está configurado, persiste en Cloudflare KV.
 *   - Si no está configurado, usa memoria efímera del isolate (nunca falla con 500).
 *
 * Contrato HTTP (paridad 1:1 con `scripts/serve_web.py`):
 *   - GET  /api/hits                 -> lee contadores sin incrementar
 *   - GET  /api/hits?hit=1           -> incrementa `total_views` y `today_views`
 *   - POST /api/hits                 -> incrementa `total_views` y `today_views`
 *   - Opcional `&ubigeo=XXXXXX` (o JSON body `{ "ubigeo": "150140" }`):
 *     incrementa únicamente el conteo agregado del distrito (sin IP ni cookies).
 */

const MEMORY_STATE = {
  total_views: 0,
  by_date: Object.create(null),
  by_ubigeo: Object.create(null),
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
  // Perú (America/Lima) no tiene horario de verano: siempre UTC-5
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

  let totalViews = 0;
  let todayViews = 0;
  let ubigeoViews = null;

  if (hasKV) {
    const kv = env.HITS_KV;
    const totalKey = "hits:total";
    const dayKey = `hits:day:${dateKey}`;

    totalViews = await readIntKV(kv, totalKey);
    todayViews = await readIntKV(kv, dayKey);

    if (isIncrement) {
      totalViews += 1;
      todayViews += 1;
      const writes = [
        kv.put(totalKey, String(totalViews)),
        // Retención de 90 días para contadores diarios agregados
        kv.put(dayKey, String(todayViews), { expirationTtl: 90 * 24 * 60 * 60 }),
      ];
      if (ubigeo) {
        const uKey = `hits:ubigeo:${ubigeo}`;
        ubigeoViews = (await readIntKV(kv, uKey)) + 1;
        writes.push(kv.put(uKey, String(ubigeoViews)));
      }
      await Promise.all(writes);
    } else if (ubigeo) {
      ubigeoViews = await readIntKV(kv, `hits:ubigeo:${ubigeo}`);
    }
  } else {
    totalViews = MEMORY_STATE.total_views;
    todayViews = MEMORY_STATE.by_date[dateKey] || 0;
    if (isIncrement) {
      totalViews += 1;
      todayViews += 1;
      MEMORY_STATE.total_views = totalViews;
      MEMORY_STATE.by_date[dateKey] = todayViews;
      if (ubigeo) {
        ubigeoViews = (MEMORY_STATE.by_ubigeo[ubigeo] || 0) + 1;
        MEMORY_STATE.by_ubigeo[ubigeo] = ubigeoViews;
      }
    } else if (ubigeo) {
      ubigeoViews = MEMORY_STATE.by_ubigeo[ubigeo] || 0;
    }
  }

  const payload = {
    total_views: totalViews,
    today_views: todayViews,
    date: dateKey,
    storage: hasKV ? "cloudflare-kv" : "ephemeral-memory",
    privacy: "no-cookies-no-pii",
  };
  if (ubigeo) {
    payload.ubigeo = ubigeo;
    payload.ubigeo_views = ubigeoViews;
  }

  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: JSON_HEADERS,
  });
}

export async function onRequest(context) {
  return handleHits(context);
}
