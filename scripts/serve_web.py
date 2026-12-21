#!/usr/bin/env python3
"""
serve_web.py — Servidor HTTP local multi-hilo optimizado (paridad con Cloud Run / Nginx).

Características:
  - Sirve archivos precomprimidos `<path>.gz` automáticamente cuando el cliente
    envía `Accept-Encoding: gzip` (equivalente a `gzip_static on` de Nginx).
  - Si no existe `.gz`, comprime al vuelo respuestas textuales (`.json`, `.js`,
    `.css`, `.html`, `.svg`, `.geojson`, `.csv`, `.jsonl`, `.xml`) > 1 KB.
  - Aplica cabeceras `Cache-Control` diferenciadas por tipo de recurso, `Vary: Accept-Encoding`,
    `ETag`, `X-Content-Type-Options: nosniff` y `GET /healthz`.
  - Solo utiliza la biblioteca estándar de Python 3.12+.

Uso:
  python scripts/serve_web.py --port 8080 --directory web
  python scripts/serve_web.py --host 0.0.0.0 --port 8080 --no-cache-data
"""

from __future__ import annotations

import argparse
import gzip
import hashlib
import http.server
import mimetypes
import os
import posixpath
import signal
import socketserver
import sys
import threading
import urllib.parse
from datetime import datetime, timedelta, timezone
from email.utils import formatdate
from pathlib import Path
from typing import Any, Optional

SCRIPT_DIR = Path(__file__).resolve().parent
DEFAULT_WEB_DIR = SCRIPT_DIR.parent / "web"
DEFAULT_HITS_PATH = SCRIPT_DIR / ".cache" / "local_hits.json"
_HITS_LOCK = threading.Lock()


def _lima_date_key() -> str:
    return (datetime.now(timezone.utc) - timedelta(hours=5)).strftime("%Y-%m-%d")


def _norm_ubigeo(raw: Optional[str]) -> str:
    if not raw:
        return ""
    s = str(raw).strip()
    return s if len(s) == 6 and s.isdigit() else ""

COMPRESSIBLE_EXTS = {
    ".json",
    ".geojson",
    ".jsonl",
    ".js",
    ".mjs",
    ".css",
    ".html",
    ".htm",
    ".svg",
    ".csv",
    ".txt",
    ".xml",
}

EXTRA_MIME_TYPES = {
    ".geojson": "application/geo+json; charset=utf-8",
    ".jsonl": "application/x-ndjson; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".mjs": "application/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".html": "text/html; charset=utf-8",
    ".svg": "image/svg+xml; charset=utf-8",
    ".csv": "text/csv; charset=utf-8",
    ".wasm": "application/wasm",
    ".pmtiles": "application/octet-stream",
}

MIN_COMPRESS_BYTES = 1024


def _accepts_gzip(header_value: Optional[str]) -> bool:
    if not header_value:
        return False
    for part in header_value.split(","):
        token = part.strip().lower()
        if not token:
            continue
        segs = [s.strip() for s in token.split(";")]
        if segs[0] in ("gzip", "*"):
            q = 1.0
            for param in segs[1:]:
                if param.startswith("q="):
                    try:
                        q = float(param[2:])
                    except ValueError:
                        q = 0.0
            if q > 0:
                return True
    return False


def _guess_content_type(path: Path) -> str:
    ext = path.suffix.lower()
    if ext in EXTRA_MIME_TYPES:
        return EXTRA_MIME_TYPES[ext]
    ctype, _ = mimetypes.guess_type(str(path))
    if not ctype:
        return "application/octet-stream"
    if ctype.startswith("text/") and "charset=" not in ctype:
        return f"{ctype}; charset=utf-8"
    return ctype


def _compute_etag(stat: os.stat_result, is_gzip: bool) -> str:
    raw = f"{stat.st_mtime_ns}:{stat.st_size}:{int(is_gzip)}".encode("ascii")
    digest = hashlib.blake2b(raw, digest_size=8).hexdigest()
    return f'"{digest}"'


class OptimizedWebHandler(http.server.BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = "DGE-Dengue-LocalServer/1.0"

    # Inyectados por la fábrica make_handler()
    web_root: Path = DEFAULT_WEB_DIR
    hits_path: Path = DEFAULT_HITS_PATH
    no_cache_data: bool = False
    quiet: bool = False
    started_at: str = ""

    def log_message(self, format: str, *args: object) -> None:
        if self.quiet:
            return
        ts = datetime.now().strftime("%H:%M:%S")
        sys.stderr.write(f"[{ts}] {self.address_string()} - {format % args}\n")

    def _cache_control_for(self, rel_posix: str) -> str:
        norm = rel_posix.lstrip("/").lower()
        if norm == "" or norm.endswith(".html"):
            return "no-cache, must-revalidate"
        if norm.startswith("data/"):
            return "no-cache, must-revalidate"
        if norm.startswith(("js/", "css/")):
            return "no-cache, must-revalidate"
        return "public, max-age=86400"

    def _resolve_path(self, url_path: str) -> Optional[Path]:
        parsed = urllib.parse.unquote(url_path)
        if "\x00" in parsed:
            return None
        clean = posixpath.normpath(parsed)
        if clean.startswith("../") or "/../" in clean:
            return None
        rel = clean.lstrip("/")
        if rel == "":
            rel = "index.html"
        root_resolved = self.web_root.resolve()
        candidate = (root_resolved / rel).resolve()
        try:
            candidate.relative_to(root_resolved)
        except ValueError:
            return None
        if candidate.is_dir():
            idx = candidate / "index.html"
            return idx if idx.is_file() else None
        return candidate if candidate.is_file() else None

    def _send_bytes(
        self,
        status: int,
        body: bytes,
        content_type: str,
        extra_headers: Optional[dict[str, str]] = None,
        head_only: bool = False,
    ) -> None:
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("X-Content-Type-Options", "nosniff")
        if extra_headers:
            for k, v in extra_headers.items():
                self.send_header(k, v)
        self.end_headers()
        if not head_only and body:
            self.wfile.write(body)

    def _handle_healthz(self, head_only: bool) -> None:
        import json

        data_dir = self.web_root / "data"
        files = sorted(p.name for p in data_dir.glob("*.json")) if data_dir.is_dir() else []
        gz_files = sorted(p.name for p in data_dir.glob("*.gz")) if data_dir.is_dir() else []
        payload = json.dumps(
            {
                "status": "ok",
                "service": "dge-dengue-heatmap",
                "started_at": self.started_at,
                "web_root": str(self.web_root),
                "data_json_count": len(files),
                "data_gz_count": len(gz_files),
            },
            ensure_ascii=False,
        ).encode("utf-8")
        self._send_bytes(
            200,
            payload,
            "application/json; charset=utf-8",
            {"Cache-Control": "no-store"},
            head_only=head_only,
        )

    def _handle_hits(self, method: str, query_str: str, head_only: bool) -> None:
        import json

        if method == "OPTIONS":
            self._send_bytes(
                204,
                b"",
                "application/json; charset=utf-8",
                {
                    "Cache-Control": "no-store",
                    "Access-Control-Allow-Origin": "*",
                    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
                    "Access-Control-Allow-Headers": "Content-Type",
                },
                head_only=True,
            )
            return

        if method not in ("GET", "POST"):
            self._send_bytes(
                405,
                b'{"error":"method_not_allowed"}',
                "application/json; charset=utf-8",
                {"Cache-Control": "no-store"},
                head_only=head_only,
            )
            return

        qs = urllib.parse.parse_qs(query_str)
        is_increment = method == "POST" or (qs.get("hit", ["0"])[0] == "1")
        ubigeo = _norm_ubigeo(qs.get("ubigeo", [""])[0])

        if not ubigeo and method == "POST":
            try:
                content_len = int(self.headers.get("Content-Length", "0") or "0")
            except ValueError:
                content_len = 0
            if 0 < content_len <= 4096:
                raw_body = self.rfile.read(content_len)
                ctype = (self.headers.get("Content-Type") or "").lower()
                if "application/json" in ctype:
                    try:
                        parsed_body = json.loads(raw_body.decode("utf-8"))
                        if isinstance(parsed_body, dict):
                            ubigeo = _norm_ubigeo(parsed_body.get("ubigeo"))
                    except (ValueError, UnicodeDecodeError):
                        pass

        date_key = _lima_date_key()
        with _HITS_LOCK:
            state: dict[str, Any] = {"total_views": 0, "by_date": {}, "by_ubigeo": {}}
            if self.hits_path.is_file():
                try:
                    loaded = json.loads(self.hits_path.read_text(encoding="utf-8"))
                    if isinstance(loaded, dict):
                        state["total_views"] = int(loaded.get("total_views", 0) or 0)
                        state["by_date"] = dict(loaded.get("by_date") or {})
                        state["by_ubigeo"] = dict(loaded.get("by_ubigeo") or {})
                except (ValueError, OSError):
                    pass

            if is_increment:
                state["total_views"] += 1
                state["by_date"][date_key] = int(state["by_date"].get(date_key, 0) or 0) + 1
                if ubigeo:
                    state["by_ubigeo"][ubigeo] = int(state["by_ubigeo"].get(ubigeo, 0) or 0) + 1
                self.hits_path.parent.mkdir(parents=True, exist_ok=True)
                tmp_path = self.hits_path.with_suffix(".json.tmp")
                tmp_path.write_text(
                    json.dumps(state, ensure_ascii=False, indent=2) + "\n",
                    encoding="utf-8",
                )
                tmp_path.replace(self.hits_path)

            resp: dict[str, Any] = {
                "total_views": state["total_views"],
                "today_views": int(state["by_date"].get(date_key, 0) or 0),
                "date": date_key,
                "storage": "local-json",
                "privacy": "no-cookies-no-pii",
            }
            if ubigeo:
                resp["ubigeo"] = ubigeo
                resp["ubigeo_views"] = int(state["by_ubigeo"].get(ubigeo, 0) or 0)

        payload = json.dumps(resp, ensure_ascii=False).encode("utf-8")
        self._send_bytes(
            200,
            payload,
            "application/json; charset=utf-8",
            {
                "Cache-Control": "no-store",
                "Access-Control-Allow-Origin": "*",
                "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
                "Access-Control-Allow-Headers": "Content-Type",
            },
            head_only=head_only,
        )

    def _serve_request(self, head_only: bool = False) -> None:
        parsed_url = urllib.parse.urlsplit(self.path)
        url_path = parsed_url.path

        if url_path == "/healthz":
            self._handle_healthz(head_only)
            return

        if url_path == "/api/hits":
            self._handle_hits(self.command, parsed_url.query, head_only)
            return

        target = self._resolve_path(url_path)
        if target is None:
            # Si pidieron explícitamente un .gz inexistente, 404 directo
            self._send_bytes(
                404,
                b'{"error":"not_found"}',
                "application/json; charset=utf-8",
                {"Cache-Control": "no-store"},
                head_only=head_only,
            )
            return

        rel_posix = target.relative_to(self.web_root.resolve()).as_posix()
        content_type = _guess_content_type(target)
        cache_control = self._cache_control_for(rel_posix)
        ext = target.suffix.lower()

        accept_gz = _accepts_gzip(self.headers.get("Accept-Encoding"))
        gz_candidate = Path(f"{target}.gz")
        orig_stat = target.stat()

        use_precompressed = False
        use_dynamic_gz = False

        # Evitar doble compresión sobre archivos ya .gz
        if ext != ".gz" and accept_gz:
            if gz_candidate.is_file():
                gz_stat = gz_candidate.stat()
                # Usar .gz solo si está vigente (>= mtime del original)
                if gz_stat.st_mtime_ns >= orig_stat.st_mtime_ns:
                    use_precompressed = True
            if not use_precompressed and ext in COMPRESSIBLE_EXTS and orig_stat.st_size >= MIN_COMPRESS_BYTES:
                use_dynamic_gz = True

        serve_stat = gz_candidate.stat() if use_precompressed else orig_stat
        etag = _compute_etag(serve_stat, use_precompressed or use_dynamic_gz)
        last_mod = formatdate(orig_stat.st_mtime, usegmt=True)

        common_headers = {
            "Cache-Control": cache_control,
            "ETag": etag,
            "Last-Modified": last_mod,
            "Vary": "Accept-Encoding",
        }
        if ext == ".gz":
            common_headers["Content-Encoding"] = "gzip"
            base_name = target.name[:-3]
            content_type = _guess_content_type(Path(base_name))

        inm = self.headers.get("If-None-Match")
        if inm and inm.strip() == etag:
            self.send_response(304)
            for k, v in common_headers.items():
                self.send_header(k, v)
            self.send_header("X-Content-Type-Options", "nosniff")
            self.end_headers()
            return

        if use_precompressed:
            body = gz_candidate.read_bytes()
            common_headers["Content-Encoding"] = "gzip"
            common_headers["X-Compression-Mode"] = "precompressed-gz"
            common_headers["X-Original-Size"] = str(orig_stat.st_size)
        elif use_dynamic_gz:
            raw = target.read_bytes()
            body = gzip.compress(raw, compresslevel=6, mtime=0)
            common_headers["Content-Encoding"] = "gzip"
            common_headers["X-Compression-Mode"] = "dynamic-gz"
            common_headers["X-Original-Size"] = str(orig_stat.st_size)
        else:
            body = target.read_bytes()
            common_headers["X-Compression-Mode"] = "identity"

        self._send_bytes(200, body, content_type, common_headers, head_only=head_only)

    def do_GET(self) -> None:
        self._serve_request(head_only=False)

    def do_POST(self) -> None:
        parsed_url = urllib.parse.urlsplit(self.path)
        if parsed_url.path == "/api/hits":
            self._handle_hits("POST", parsed_url.query, head_only=False)
            return
        self._send_bytes(405, b'{"error":"method_not_allowed"}', "application/json; charset=utf-8", {"Cache-Control": "no-store"})

    def do_OPTIONS(self) -> None:
        parsed_url = urllib.parse.urlsplit(self.path)
        if parsed_url.path == "/api/hits":
            self._handle_hits("OPTIONS", parsed_url.query, head_only=True)
            return
        self._send_bytes(204, b"", "text/plain; charset=utf-8", {"Cache-Control": "no-store"}, head_only=True)

    def do_HEAD(self) -> None:
        self._serve_request(head_only=True)


class ThreadingHTTPServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def make_handler(web_root: Path, no_cache_data: bool, quiet: bool) -> type[OptimizedWebHandler]:
    started_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    class _ConfiguredHandler(OptimizedWebHandler):
        pass

    _ConfiguredHandler.web_root = web_root.resolve()
    _ConfiguredHandler.no_cache_data = no_cache_data
    _ConfiguredHandler.quiet = quiet
    _ConfiguredHandler.started_at = started_at
    return _ConfiguredHandler


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Servidor HTTP local multi-hilo con gzip_static, compresión al vuelo, Cache-Control y /healthz."
    )
    parser.add_argument("--host", default="127.0.0.1", help="Interfaz de escucha (default: 127.0.0.1)")
    parser.add_argument("--port", type=int, default=int(os.environ.get("PORT", "8080")), help="Puerto HTTP (default: 8080)")
    parser.add_argument("--directory", type=Path, default=DEFAULT_WEB_DIR, help="Directorio raíz web (default: web/)")
    parser.add_argument("--no-cache-data", action="store_true", help="Fuerza no-cache en data/ durante desarrollo activo")
    parser.add_argument("--quiet", action="store_true", help="Suprime logs por solicitud")
    args = parser.parse_args()

    if not args.directory.is_dir():
        sys.stderr.write(f"[ERROR] No existe el directorio web: {args.directory}\n")
        return 1

    handler_cls = make_handler(args.directory, args.no_cache_data, args.quiet)
    server = ThreadingHTTPServer((args.host, args.port), handler_cls)

    def _shutdown(signum: int, _frame: object) -> None:
        sys.stderr.write(f"\n[INFO] Cerrando servidor (señal {signum})...\n")
        raise KeyboardInterrupt

    signal.signal(signal.SIGTERM, _shutdown)

    gz_count = len(list((args.directory / "data").glob("*.gz"))) if (args.directory / "data").is_dir() else 0
    print(
        f"[OK] Sirviendo {args.directory.resolve()} en http://{args.host}:{args.port}/ "
        f"(gzip_static: {gz_count} archivos .gz en data/, /healthz activo)",
        flush=True,
    )
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
