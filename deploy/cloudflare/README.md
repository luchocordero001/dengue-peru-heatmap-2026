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

## Paso 2 — Crear el KV Namespace `HITS_KV` (persistencia de visitas)

1. Ve a **Workers & Pages → KV → Create a namespace** y nómbralo **`dge-dengue-hits`**.
2. Abre tu proyecto de Pages → **Settings → Functions → KV namespace bindings → Add binding**:
   - **Variable name**: `HITS_KV`
   - **KV namespace**: `dge-dengue-hits`
3. Guarda y ejecuta **Retry deployment** (o haz un push) para activar el binding.

Verificación:
```bash
curl -s https://<proyecto>.pages.dev/api/hits
# {"total_views":0,"today_views":0,"date":"2026-12-21","storage":"cloudflare-kv","privacy":"no-cookies-no-pii"}
```
- Sin `HITS_KV`, el endpoint responde igualmente `200 OK` usando memoria efímera (`"storage": "ephemeral-memory"`).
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
