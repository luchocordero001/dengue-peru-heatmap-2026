/**
 * Cloudflare Pages Function — Registro liviano por correo para herramientas y descargas analíticas.
 * Ruta: /api/register
 *
 * Persistencia resiliente (sin configuración adicional si ya existen HITS_DB / HITS_KV):
 *   1. Cloudflare D1 (`REG_DB` o `HITS_DB`): tabla `community_registrations` auto-creada.
 *   2. Cloudflare KV (`REG_KV` o `HITS_KV`): registros `reg:u:<email>` + índice `reg:index_v1`.
 *   3. Degradación limpia (HTTP 200 `{ ok: true, storage: "local" }`) para modo offline / estático.
 *
 * Privacidad (Ley N.° 29733 — Perú):
 *   - GET público devuelve únicamente `{ ok: true, count }` (cero correos o PII expuestos).
 *   - Exportación administrativa protegida por secreto opcional `env.REG_ADMIN_KEY`:
 *       GET /api/register?admin_key=<SECRETO>&format=csv
 */

const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const VALID_ROLES = new Set(["salud", "academia", "prensa", "gobierno", "ciudadano", "otro"]);
let d1Ready = false;

function getLimaIso() {
  return new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString().replace("Z", "-05:00");
}

function cleanStr(val, maxLen = 80) {
  return String(val ?? "")
    .trim()
    .replace(/[\r\n\t]+/g, " ")
    .slice(0, maxLen);
}

async function ensureD1Schema(db) {
  if (d1Ready) return;
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS community_registrations (
        email TEXT PRIMARY KEY,
        role TEXT NOT NULL DEFAULT 'otro',
        last_tool TEXT NOT NULL DEFAULT '',
        source_path TEXT NOT NULL DEFAULT '',
        wants_alerts INTEGER NOT NULL DEFAULT 1,
        visits INTEGER NOT NULL DEFAULT 1,
        first_seen TEXT NOT NULL,
        last_seen TEXT NOT NULL
      )`
    )
    .run();
  d1Ready = true;
}

function toCsv(rows) {
  const cols = ["email", "role", "last_tool", "source_path", "wants_alerts", "visits", "first_seen", "last_seen"];
  const esc = (v) => {
    const s = String(v ?? "");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\n");
}

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: JSON_HEADERS });
}

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const adminKey = url.searchParams.get("admin_key") || "";
  const isAdmin = Boolean(env?.REG_ADMIN_KEY && adminKey && adminKey === env.REG_ADMIN_KEY);
  const db = env?.REG_DB || env?.HITS_DB || null;
  const kv = env?.REG_KV || env?.HITS_KV || null;

  try {
    if (db) {
      await ensureD1Schema(db);
      if (isAdmin) {
        const res = await db
          .prepare("SELECT email, role, last_tool, source_path, wants_alerts, visits, first_seen, last_seen FROM community_registrations ORDER BY last_seen DESC")
          .all();
        const rows = res?.results || [];
        if (url.searchParams.get("format") === "csv") {
          return new Response(toCsv(rows), {
            status: 200,
            headers: {
              "Content-Type": "text/csv; charset=utf-8",
              "Content-Disposition": 'attachment; filename="observatorio_registros.csv"',
              "Cache-Control": "no-store",
            },
          });
        }
        return new Response(JSON.stringify({ ok: true, storage: "d1", count: rows.length, rows }), {
          status: 200,
          headers: JSON_HEADERS,
        });
      }
      const cRow = await db.prepare("SELECT COUNT(*) AS n FROM community_registrations").first();
      return new Response(JSON.stringify({ ok: true, storage: "d1", count: Number(cRow?.n || 0) }), {
        status: 200,
        headers: JSON_HEADERS,
      });
    }

    if (kv) {
      const idxRaw = await kv.get("reg:index_v1");
      const list = idxRaw ? JSON.parse(idxRaw) : [];
      if (isAdmin) {
        const rows = (
          await Promise.all(
            list.map(async (em) => {
              const raw = await kv.get(`reg:u:${em}`);
              return raw ? JSON.parse(raw) : null;
            })
          )
        ).filter(Boolean);
        if (url.searchParams.get("format") === "csv") {
          return new Response(toCsv(rows), {
            status: 200,
            headers: {
              "Content-Type": "text/csv; charset=utf-8",
              "Content-Disposition": 'attachment; filename="observatorio_registros.csv"',
              "Cache-Control": "no-store",
            },
          });
        }
        return new Response(JSON.stringify({ ok: true, storage: "kv", count: rows.length, rows }), {
          status: 200,
          headers: JSON_HEADERS,
        });
      }
      return new Response(JSON.stringify({ ok: true, storage: "kv", count: list.length }), {
        status: 200,
        headers: JSON_HEADERS,
      });
    }
  } catch {
    // Graceful degradation
  }

  return new Response(JSON.stringify({ ok: true, storage: "local", count: 0 }), {
    status: 200,
    headers: JSON_HEADERS,
  });
}

export async function onRequestPost({ request, env }) {
  let body = {};
  try {
    body = await request.json();
  } catch {
    return new Response(JSON.stringify({ ok: false, error: "JSON inválido" }), {
      status: 400,
      headers: JSON_HEADERS,
    });
  }

  const email = cleanStr(body.email, 160).toLowerCase();
  if (!EMAIL_RE.test(email)) {
    return new Response(JSON.stringify({ ok: false, error: "Ingresa un correo electrónico válido." }), {
      status: 400,
      headers: JSON_HEADERS,
    });
  }

  const rawRole = cleanStr(body.role, 32).toLowerCase();
  const role = VALID_ROLES.has(rawRole) ? rawRole : "otro";
  const tool = cleanStr(body.tool, 64) || "web_hub";
  const sourcePath = cleanStr(body.path, 120) || "/";
  const wantsAlerts = body.wants_alerts === false ? 0 : 1;
  const nowIso = getLimaIso();

  const db = env?.REG_DB || env?.HITS_DB || null;
  const kv = env?.REG_KV || env?.HITS_KV || null;

  try {
    if (db) {
      await ensureD1Schema(db);
      await db
        .prepare(
          `INSERT INTO community_registrations (email, role, last_tool, source_path, wants_alerts, visits, first_seen, last_seen)
           VALUES (?1, ?2, ?3, ?4, ?5, 1, ?6, ?6)
           ON CONFLICT(email) DO UPDATE SET
             role = CASE WHEN ?2 <> 'otro' THEN ?2 ELSE community_registrations.role END,
             last_tool = ?3,
             source_path = ?4,
             wants_alerts = ?5,
             visits = community_registrations.visits + 1,
             last_seen = ?6`
        )
        .bind(email, role, tool, sourcePath, wantsAlerts, nowIso)
        .run();
      return new Response(JSON.stringify({ ok: true, storage: "d1", email }), {
        status: 200,
        headers: JSON_HEADERS,
      });
    }

    if (kv) {
      const userKey = `reg:u:${email}`;
      const existingRaw = await kv.get(userKey);
      const existing = existingRaw ? JSON.parse(existingRaw) : null;
      const rec = {
        email,
        role: role !== "otro" ? role : existing?.role || "otro",
        last_tool: tool,
        source_path: sourcePath,
        wants_alerts: wantsAlerts,
        visits: (existing?.visits || 0) + 1,
        first_seen: existing?.first_seen || nowIso,
        last_seen: nowIso,
      };
      await kv.put(userKey, JSON.stringify(rec));
      const idxRaw = await kv.get("reg:index_v1");
      const list = idxRaw ? JSON.parse(idxRaw) : [];
      if (!list.includes(email)) {
        list.push(email);
        await kv.put("reg:index_v1", JSON.stringify(list));
      }
      return new Response(JSON.stringify({ ok: true, storage: "kv", email }), {
        status: 200,
        headers: JSON_HEADERS,
      });
    }
  } catch {
    // Graceful degradation so download/tool never breaks
  }

  return new Response(JSON.stringify({ ok: true, storage: "local", email }), {
    status: 200,
    headers: JSON_HEADERS,
  });
}
