/**
 * Cloudflare Pages Function — Contador agregado de consumo sin cookies ni PII.
 * Ruta: /api/hits  (opcional: /api/hits?history=1 para serie diaria últimos 35 días)
 *
 * Jerarquía de almacenamiento (con degradación limpia a HTTP 200 sin errores 500):
 *   1. Cloudflare D1 (`HITS_DB`, RECOMENDADO): 100,000 escrituras/día y 5,000,000
 *      lecturas/día gratis. Cada visita escribe 1 sola fila atómica en `hit_days`
 *      (≈ 100,000 visitas exactas/día). Auto-crea tablas en el primer arranque y
 *      migra una sola vez el histórico previo de `HITS_KV` si está disponible.
 *   2. Cloudflare KV (`HITS_KV`, respaldo): 1 clave consolidada + batching en memoria.
 *   3. Memoria efímera (`ephemeral-memory`): nunca rompe la carga del mapa.
 */

const FLUSH_EVERY_HITS = 20;
const FLUSH_INTERVAL_MS = 60_000;
const KV_ERROR_BACKOFF_MS = 5 * 60_000;
const D1_PRIOR_CACHE_MS = 5 * 60_000;
const D1_GET_CACHE_MS = 10_000;

const D1_CACHE = {
  schema_ready: false,
  kv_migrated_checked: false,
  kv_migrate_backoff_until_ms: 0,
  prior_day_key: "",
  prior_days_total: 0,
  prior_cached_ms: 0,
  last_get_ms: 0,
  last_get_day: "",
  last_get_total: 0,
  last_get_today: 0,
};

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
  const [oldTotal, oldDay, oldDec21] = await Promise.all([
    readIntKV(kv, "hits:total"),
    readIntKV(kv, `hits:day:${dateKey}`),
    dateKey === "2026-12-21" ? Promise.resolve(0) : readIntKV(kv, "hits:day:2026-12-21"),
  ]);
  const days = {};
  if (oldDec21 > 0) days["2026-12-21"] = oldDec21;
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

async function ensureD1Schema(db) {
  if (D1_CACHE.schema_ready) return;
  await db.batch([
    db.prepare(
      "CREATE TABLE IF NOT EXISTS hit_days (day TEXT PRIMARY KEY, views INTEGER NOT NULL DEFAULT 0)"
    ),
    db.prepare(
      "CREATE TABLE IF NOT EXISTS hit_meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)"
    ),
    db.prepare(
      "CREATE TABLE IF NOT EXISTS hit_ubigeo (ubigeo TEXT PRIMARY KEY, views INTEGER NOT NULL DEFAULT 0)"
    ),
  ]);
  D1_CACHE.schema_ready = true;
}

async function maybeMigrateKVToD1(db, env, dateKey, now) {
  if (D1_CACHE.kv_migrated_checked) return;
  const hasKV = Boolean(env && env.HITS_KV && typeof env.HITS_KV.get === "function");
  if (!hasKV) {
    D1_CACHE.kv_migrated_checked = true;
    return;
  }

  const meta = await db.prepare("SELECT v FROM hit_meta WHERE k = 'kv_migrated'").first();
  if (meta && meta.v === "1") {
    D1_CACHE.kv_migrated_checked = true;
    return;
  }

  if (now < D1_CACHE.kv_migrate_backoff_until_ms) return;

  try {
    const kvData = await loadStateFromKV(env.HITS_KV, dateKey);
    // Lock atómico por PRIMARY KEY: solo 1 Worker global gana changes === 1
    const claim = await db
      .prepare("INSERT OR IGNORE INTO hit_meta (k, v) VALUES ('kv_migrated', '1')")
      .run();

    D1_CACHE.kv_migrated_checked = true;
    if (!claim || !claim.meta || claim.meta.changes !== 1) return;

    const entries = Object.entries(kvData.days || {}).filter(
      ([d, v]) => /^\d{4}-\d{2}-\d{2}$/.test(d) && Number(v) > 0
    );
    const sumDays = entries.reduce((acc, [, v]) => acc + Number(v), 0);
    const remainder = Math.max(0, Number(kvData.total || 0) - sumDays);

    const stmts = [];
    for (const [d, v] of entries) {
      stmts.push(
        db
          .prepare(
            "INSERT INTO hit_days (day, views) VALUES (?, ?) ON CONFLICT(day) DO UPDATE SET views = views + excluded.views"
          )
          .bind(d, Number(v))
      );
    }
    if (remainder > 0) {
      stmts.push(
        db
          .prepare(
            "INSERT INTO hit_days (day, views) VALUES (?, ?) ON CONFLICT(day) DO UPDATE SET views = views + excluded.views"
          )
          .bind("2026-12-21", remainder)
      );
    }
    if (stmts.length > 0) {
      await db.batch(stmts);
      D1_CACHE.prior_day_key = "";
      D1_CACHE.last_get_ms = 0;
    }
  } catch {
    // Si HITS_KV sigue bloqueado por cuota diaria, reintentar más tarde sin afectar D1
    D1_CACHE.kv_migrate_backoff_until_ms = now + 10 * 60_000;
  }
}

async function getPriorDaysTotal(db, dateKey, now) {
  if (
    D1_CACHE.prior_day_key === dateKey &&
    now - D1_CACHE.prior_cached_ms < D1_PRIOR_CACHE_MS
  ) {
    return D1_CACHE.prior_days_total;
  }
  const row = await db
    .prepare("SELECT COALESCE(SUM(views), 0) AS prior FROM hit_days WHERE day != ?")
    .bind(dateKey)
    .first();
  const prior = Number(row && row.prior) || 0;
  D1_CACHE.prior_day_key = dateKey;
  D1_CACHE.prior_days_total = prior;
  D1_CACHE.prior_cached_ms = now;
  return prior;
}

async function handleWithD1(db, env, { isIncrement, dateKey, ubigeo, wantHistory, now }) {
  await ensureD1Schema(db);
  await maybeMigrateKVToD1(db, env, dateKey, now);

  let totalViews = 0;
  let todayViews = 0;
  let ubigeoViews = null;

  if (isIncrement) {
    // 1 sola fila escrita + 1 sola fila leída por visita (≈ 100,000 visitas/día gratis)
    const row = await db
      .prepare(
        "INSERT INTO hit_days (day, views) VALUES (?, 1) ON CONFLICT(day) DO UPDATE SET views = views + 1 RETURNING views"
      )
      .bind(dateKey)
      .first();
    todayViews = Number(row && row.views) || 1;
    const prior = await getPriorDaysTotal(db, dateKey, now);
    totalViews = prior + todayViews;

    D1_CACHE.last_get_ms = now;
    D1_CACHE.last_get_day = dateKey;
    D1_CACHE.last_get_total = totalViews;
    D1_CACHE.last_get_today = todayViews;

    if (ubigeo) {
      const uRow = await db
        .prepare(
          "INSERT INTO hit_ubigeo (ubigeo, views) VALUES (?, 1) ON CONFLICT(ubigeo) DO UPDATE SET views = views + 1 RETURNING views"
        )
        .bind(ubigeo)
        .first();
      ubigeoViews = Number(uRow && uRow.views) || 1;
    }
  } else {
    if (
      !wantHistory &&
      !ubigeo &&
      D1_CACHE.last_get_day === dateKey &&
      now - D1_CACHE.last_get_ms < D1_GET_CACHE_MS
    ) {
      totalViews = D1_CACHE.last_get_total;
      todayViews = D1_CACHE.last_get_today;
    } else {
      const row = await db
        .prepare(
          "SELECT COALESCE(SUM(views), 0) AS total_views, COALESCE(SUM(CASE WHEN day = ? THEN views ELSE 0 END), 0) AS today_views FROM hit_days"
        )
        .bind(dateKey)
        .first();
      totalViews = Number(row && row.total_views) || 0;
      todayViews = Number(row && row.today_views) || 0;
      D1_CACHE.last_get_ms = now;
      D1_CACHE.last_get_day = dateKey;
      D1_CACHE.last_get_total = totalViews;
      D1_CACHE.last_get_today = todayViews;
    }

    if (ubigeo) {
      const uRow = await db
        .prepare("SELECT views FROM hit_ubigeo WHERE ubigeo = ?")
        .bind(ubigeo)
        .first();
      ubigeoViews = Number(uRow && uRow.views) || 0;
    }
  }

  const payload = {
    total_views: totalViews,
    today_views: todayViews,
    date: dateKey,
    storage: "cloudflare-d1",
    privacy: "no-cookies-no-pii",
  };
  if (ubigeo) {
    payload.ubigeo = ubigeo;
    payload.ubigeo_views = ubigeoViews;
  }
  if (wantHistory) {
    const hist = await db
      .prepare("SELECT day, views FROM hit_days ORDER BY day DESC LIMIT 35")
      .all();
    payload.daily_history = (hist && hist.results) || [];
  }
  return payload;
}

async function handleWithKVOrMemory(env, { isIncrement, dateKey, ubigeo, now }) {
  const hasKV = Boolean(env && env.HITS_KV && typeof env.HITS_KV.get === "function");
  let totalViews = MEMORY_STATE.total_views;
  let todayViews = MEMORY_STATE.by_date[dateKey] || 0;
  let storageMode = hasKV ? "cloudflare-kv" : "ephemeral-memory";
  let kvLimited = false;

  if (hasKV && now >= MEMORY_STATE.kv_backoff_until_ms) {
    const kv = env.HITS_KV;
    let incrementedInMemory = false;
    try {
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
  return payload;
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
  const wantHistory = url.searchParams.get("history") === "1";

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
  const now = Date.now();
  const hasD1 = Boolean(env && env.HITS_DB && typeof env.HITS_DB.prepare === "function");

  let payload;
  if (hasD1) {
    try {
      payload = await handleWithD1(env.HITS_DB, env, {
        isIncrement,
        dateKey,
        ubigeo,
        wantHistory,
        now,
      });
    } catch {
      payload = await handleWithKVOrMemory(env, { isIncrement, dateKey, ubigeo, now });
      payload.d1_fallback = true;
    }
  } else {
    payload = await handleWithKVOrMemory(env, { isIncrement, dateKey, ubigeo, now });
  }

  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: JSON_HEADERS,
  });
}

export async function onRequest(context) {
  return handleHits(context);
}
