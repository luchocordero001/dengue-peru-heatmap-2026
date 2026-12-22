# Publicación en Cloudflare Pages + Contador `/api/hits` (3 pasos)

Guía rápida y gratuita para publicar el visor cívico `web/` en **Cloudflare Pages** con compresión automática (Brotli/Gzip), CDN global y contador ligero sin cookies ni PII.

---

## Paso 1 — Conectar el repositorio GitHub en Cloudflare Pages

1. Entra a **Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git**.
2. Selecciona tu repositorio `dge-dengue-heatmap` (rama `main`).
3. Configura el build:
   - **Framework preset**: `None`
   - **Build command**: *(dejar vacío — `web/` ya está listo y pre-generado)*
   - **Build output directory**: `web`
4. Haz clic en **Save and Deploy**. Tu visor quedará publicado en `https://<proyecto>.pages.dev/`.

> Cloudflare Pages detecta automáticamente la función `web/functions/api/hits.js` como endpoint serverless en `https://<proyecto>.pages.dev/api/hits`.
> (Nota: si prefieres mantener `functions/` en la raíz del repo en vez de `web/functions/`, Cloudflare Pages también lo soporta; verifica en el dashboard que aparezca la ruta `/api/hits` bajo **Functions**.)

---

## Paso 2 — Crear la base de datos D1 `HITS_DB` (persistencia de visitas, 100k/día gratis)

1. Ve a **Cloudflare Dashboard → Storage & databases → D1 SQL database → Create database** y nómbrala **`dengue-hits-db`**.
2. Abre tu proyecto de Pages → **Settings → Bindings → + Add → D1 database**:
   - **Variable name**: `HITS_DB`
   - **D1 database**: `dengue-hits-db`
3. Guarda y ejecuta **Retry deployment** (o haz un push) para activar el binding.
4. No necesitas ejecutar SQL manual: la función `web/functions/api/hits.js` crea las tablas automáticamente (`hit_days`, `hit_meta`, `hit_ubigeo`) en la primera visita y migra una sola vez el conteo previo de `HITS_KV` si todavía existe ese binding.

Verificación:
```bash
curl -s https://<proyecto>.pages.dev/api/hits
# {"total_views":1,"today_views":1,"date":"2026-12-22","storage":"cloudflare-d1","privacy":"no-cookies-no-pii"}

# Ver histórico diario (últimos 35 días):
curl -s "https://<proyecto>.pages.dev/api/hits?history=1"
```
- Sin `HITS_DB`, el endpoint degrada automáticamente a `HITS_KV` (si existe) o a memoria efímera (`"storage": "ephemeral-memory"`, siempre `200 OK`).
- No almacena IPs, cookies, fingerprints ni datos personales. Solo conteos agregados (`total_views`, `today_views` en fecha `America/Lima` y opcionalmente `ubigeo`).

---

## Paso 3 — Analítica agregada gratuita (opcional)

En tu proyecto de Pages → **Metrics → Web Analytics → Enable**:
- Activa **Cloudflare Web Analytics** (sin cookies, respeta privacidad y muestra visitas, países y rutas agregadas en el dashboard de Cloudflare).
- El workflow [`.github/workflows/weekly-update.yml`](../../.github/workflows/weekly-update.yml) actualiza `web/data/` cada lunes (`12:00 UTC` / `07:00 PET`) y hace commit automático; Cloudflare Pages redespliega el visor al instante.

---

## Alternativa local (paridad exacta)

```powershell
python scripts/serve_web.py --port 8080
```
El servidor local expone exactamente el mismo contrato en `http://127.0.0.1:8080/api/hits` usando `scripts/.cache/local_hits.json` (`"storage": "local-json"`).
