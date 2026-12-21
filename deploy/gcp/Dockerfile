# =============================================================================
# DGE Dengue Heatmap Perú — Imagen Web para Cloud Run (Nginx Alpine)
# Sirve `web/` con gzip_static on, compresión dinámica y cache headers óptimos.
# Build desde la raíz del repo:
#   docker build -f deploy/gcp/Dockerfile -t dge-dengue-web:latest .
# =============================================================================

# Stage 1: pre-compresión determinista (.gz) de JSON/JS/CSS/HTML si falta
FROM python:3.12-alpine AS assets
WORKDIR /build
COPY web/ ./web/
RUN python3 -c "import gzip, pathlib; root = pathlib.Path('web'); [((gz := pathlib.Path(f'{p}.gz')).write_bytes(gzip.compress(p.read_bytes(), compresslevel=9, mtime=0)), print(f'[gzip] {p} -> {gz.stat().st_size} bytes')) for pat in ('data/*.json', 'data/peru_distritos_limites.geojson', 'js/*.js', 'css/*.css', '*.html') for p in sorted(root.glob(pat)) if not p.name.endswith('.gz') and p.stat().st_size >= 1024]"

# Stage 2: Nginx Alpine minimalista compatible con Cloud Run ($PORT)
FROM nginx:1.27-alpine

ENV PORT=8080

# Cloud Run inyecta $PORT; envsubst procesa la plantilla en /etc/nginx/templates/
RUN rm -f /etc/nginx/conf.d/default.conf
COPY deploy/gcp/nginx.conf /etc/nginx/templates/default.conf.template
COPY --from=assets /build/web/ /usr/share/nginx/html/

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/healthz" || exit 1
