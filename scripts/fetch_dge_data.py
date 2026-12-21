#!/usr/bin/env python3
"""
fetch_dge_data.py — Cliente técnico de investigación y descarga oficial para DGE Perú.

Este script cubre dos flujos reproducibles (solo biblioteca estándar de Python):

1. Inspección y consulta respetuosa al servicio R Shiny público del CDC/DGE Perú:
   https://app7.dge.gob.pe/maps2/shiny_dengue_heatmap_web/
   Demuestra el protocolo real observado:
     - Transporte: SockJS HTTP XHR polling (`/__sockjs__/n=<robId>/<srv>/<sess>/xhr` y `/xhr_send`).
     - Framing de Shiny Server: mensajes robustos etiquetados `<HEX_ID>#<payload>` + `ACK <NEXT_HEX_ID>`.
     - Multiplexación: canal 0 (`0|o|` para abrir sesión, `0|m|<json>` para mensajes Shiny).
     - Inputs observados: `fdepa`, `fprov`, `fdist`, `fdate`, `radio` (dinámico), `run` (botón "Procesar").
     - Respeta rate limits, timeout, reconexión controlada y nunca evade autenticación ni CAPTCHAs.

2. Descarga reproducible de las fuentes públicas oficiales usadas por `prepare_heatmap_data.py`:
   - Vigilancia epidemiológica de dengue (CDC Perú / MINSA en datosabiertos.gob.pe, 2000–2025).
   - Catálogo distrital UBIGEO INEI con latitud/longitud (1,893 distritos).

Uso típico:
  python scripts/fetch_dge_data.py --probe
  python scripts/fetch_dge_data.py --list-departments
  python scripts/fetch_dge_data.py --list-provinces TUMBES
  python scripts/fetch_dge_data.py --list-districts TUMBES ZARUMILLA
  python scripts/fetch_dge_data.py --download-open-data
"""

from __future__ import annotations

import argparse
import json
import random
import ssl
import string
import sys
import time
import urllib.error
import urllib.request
from html.parser import HTMLParser
from pathlib import Path
from typing import Any

DGE_SHINY_BASE_URL = "https://app7.dge.gob.pe/maps2/shiny_dengue_heatmap_web"
OPEN_DATA_DATASET_URL = (
    "https://www.datosabiertos.gob.pe/dataset/vigilancia-epidemiol%C3%B3gica-de-dengue"
)
OPEN_DATA_CSV_URL = (
    "https://www.datosabiertos.gob.pe/sites/default/files/"
    "datos_abiertos_vigilancia_dengue_2000_2025_0.csv"
)
UBIGEO_CSV_URL = (
    "https://raw.githubusercontent.com/jmcastagnetto/ubigeo-peru-aumentado/main/"
    "ubigeo_distrito.csv"
)
USER_AGENT = "Mozilla/5.0 (compatible; DGE-Dengue-Heatmap-Research/1.0)"
DEFAULT_CACHE_DIR = Path(__file__).resolve().parent / ".cache"


class _OptionParser(HTMLParser):
    """Extrae pares (value, label) de un fragmento HTML <option> enviado por selectize/Shiny."""

    def __init__(self) -> None:
        super().__init__()
        self.options: list[dict[str, str]] = []
        self._cur_value: str | None = None
        self._cur_text: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag.lower() == "option":
            attr_map = dict(attrs)
            self._cur_value = attr_map.get("value") or ""
            self._cur_text = []

    def handle_data(self, data: str) -> None:
        if self._cur_value is not None:
            self._cur_text.append(data)

    def handle_endtag(self, tag: str) -> None:
        if tag.lower() == "option" and self._cur_value is not None:
            self.options.append(
                {
                    "value": self._cur_value,
                    "label": "".join(self._cur_text).strip(),
                }
            )
            self._cur_value = None
            self._cur_text = []


def parse_select_options(html_fragment: str) -> list[dict[str, str]]:
    parser = _OptionParser()
    parser.feed(html_fragment)
    return parser.options


def _random_id(length: int) -> str:
    alphabet = string.ascii_lowercase + string.digits
    return "".join(random.choices(alphabet, k=length))


class DgeShinyClient:
    """Cliente minimalista SockJS XHR + Shiny Server robust-message (solo consulta pública)."""

    def __init__(
        self,
        base_url: str = DGE_SHINY_BASE_URL,
        min_delay: float = 0.6,
        max_retries: int = 3,
        timeout: int = 20,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self.min_delay = min_delay
        self.max_retries = max_retries
        self.timeout = timeout
        self._ctx = ssl.create_default_context()
        self._headers = {"User-Agent": USER_AGENT}
        self._last_request_ts = 0.0
        self._session_url = ""
        self._send_seq = 0
        self._opened = False

    def _rate_limit(self) -> None:
        elapsed = time.monotonic() - self._last_request_ts
        if elapsed < self.min_delay:
            time.sleep(self.min_delay - elapsed)
        self._last_request_ts = time.monotonic()

    def _http(
        self,
        url: str,
        method: str = "GET",
        data: bytes | None = None,
        content_type: str | None = None,
        timeout: int | None = None,
    ) -> tuple[int, str]:
        req_timeout = timeout or self.timeout
        headers = dict(self._headers)
        if content_type:
            headers["Content-Type"] = content_type

        last_err: Exception | None = None
        for attempt in range(1, self.max_retries + 1):
            self._rate_limit()
            req = urllib.request.Request(url, data=data, headers=headers, method=method)
            try:
                with urllib.request.urlopen(req, timeout=req_timeout, context=self._ctx) as resp:
                    body = resp.read().decode("utf-8", errors="replace")
                    return resp.status, body
            except (urllib.error.URLError, TimeoutError) as exc:
                last_err = exc
                if attempt < self.max_retries:
                    backoff = min(2.0 ** attempt, 8.0)
                    time.sleep(backoff)
        raise RuntimeError(f"Error de red tras {self.max_retries} intentos en {url}: {last_err}")

    def fetch_sockjs_info(self) -> dict[str, Any]:
        _, body = self._http(f"{self.base_url}/__sockjs__/info")
        return json.loads(body)

    def connect(self) -> list[dict[str, Any]]:
        srv = f"{random.randint(0, 999):03d}"
        sess = _random_id(8)
        rob_id = _random_id(18)
        self._session_url = f"{self.base_url}/__sockjs__/n={rob_id}/{srv}/{sess}"
        self._send_seq = 0

        _, open_frame = self._http(f"{self._session_url}/xhr", method="POST", data=b"")
        if not open_frame.startswith("o"):
            raise RuntimeError(f"Respuesta inesperada abriendo SockJS: {open_frame!r}")

        # Abrir canal multiplex 0 antes de enviar `init` (requerido por Shiny Server)
        self._xhr_send(["0#0|o|"])
        self._send_seq = 1
        self._opened = True

        init_payload = {
            "method": "init",
            "data": {
                "fdepa": "0",
                "fprov": "0",
                "fdist": "0",
                "fdate": ["2026-11-12", "2026-12-12"],
                "run": 0,
                ".clientdata_output_mapa_width": 1024,
                ".clientdata_output_mapa_height": 768,
                ".clientdata_output_mapa_hidden": False,
                ".clientdata_output_info_ui_hidden": False,
                ".clientdata_output_radio_hidden": False,
                ".clientdata_pixelratio": 1,
                ".clientdata_url_protocol": "https:",
                ".clientdata_url_hostname": "app7.dge.gob.pe",
                ".clientdata_url_port": "",
                ".clientdata_url_pathname": "/maps2/shiny_dengue_heatmap_web/",
                ".clientdata_url_search": "",
                ".clientdata_url_hash_initial": "",
                ".clientdata_url_hash": "",
                ".clientdata_singletons": "",
            },
        }
        self._send_shiny(init_payload)
        return self._collect_until_idle(max_polls=6)

    def _xhr_send(self, messages: list[str]) -> None:
        payload = json.dumps(messages).encode("utf-8")
        self._http(
            f"{self._session_url}/xhr_send",
            method="POST",
            data=payload,
            content_type="text/plain",
        )

    def _send_shiny(self, obj: dict[str, Any]) -> None:
        if not self._opened:
            raise RuntimeError("Sesión SockJS no iniciada. Llame a connect() primero.")
        tagged = f"{self._send_seq}#0|m|{json.dumps(obj, ensure_ascii=False)}"
        self._send_seq += 1
        self._xhr_send([tagged])

    def update_inputs(self, data: dict[str, Any]) -> list[dict[str, Any]]:
        self._send_shiny({"method": "update", "data": data})
        return self._collect_until_idle(max_polls=6)

    def _collect_until_idle(self, max_polls: int = 6) -> list[dict[str, Any]]:
        collected: list[dict[str, Any]] = []
        saw_idle = False
        for _ in range(max_polls):
            poll_timeout = 3 if saw_idle else self.timeout
            try:
                _, txt = self._http(
                    f"{self._session_url}/xhr",
                    method="POST",
                    data=b"",
                    timeout=poll_timeout,
                )
            except RuntimeError:
                break

            if txt.startswith("c["):
                break
            if not txt.startswith("a["):
                continue

            arr = json.loads(txt[1:])
            last_id: int | None = None
            for frame in arr:
                if "#" in frame and frame[0] in "0123456789ABCDEF":
                    hex_id, rest = frame.split("#", 1)
                    last_id = int(hex_id, 16)
                    if rest.startswith("0|m|"):
                        msg = json.loads(rest[4:])
                        collected.append(msg)
                        if msg.get("busy") == "idle":
                            saw_idle = True
            if last_id is not None:
                self._xhr_send([f"ACK {last_id + 1:X}"])
            if saw_idle:
                # Dar una sola lectura breve adicional por si llegan inputMessages/values tras idle
                break
        return collected


def extract_input_options(messages: list[dict[str, Any]], input_id: str) -> list[dict[str, str]]:
    for msg in messages:
        for item in msg.get("inputMessages", []):
            if item.get("id") == input_id:
                opts_html = item.get("message", {}).get("options", "")
                if opts_html:
                    return parse_select_options(opts_html)
    return []


def extract_mapa_summary(messages: list[dict[str, Any]]) -> dict[str, Any]:
    summary: dict[str, Any] = {}
    for msg in messages:
        mapa = msg.get("values", {}).get("mapa")
        if not mapa:
            continue
        x = mapa.get("x", {})
        calls = x.get("calls", [])
        summary["fitBounds"] = x.get("fitBounds")
        summary["deps"] = [f"{d.get('name')}@{d.get('version')}" for d in mapa.get("deps", [])]
        summary["call_methods"] = [c.get("method") for c in calls]
        for call in calls:
            if call.get("method") == "addLayersControl" and len(call.get("args", [])) >= 2:
                summary["base_layers"] = call["args"][0]
                summary["overlay_groups"] = call["args"][1]
            if call.get("method") == "hideGroup" and call.get("args"):
                summary["hidden_by_default"] = call["args"][0]
    return summary


def download_file(url: str, dest: Path, timeout: int = 180) -> int:
    dest.parent.mkdir(parents=True, exist_ok=True)
    ctx = ssl.create_default_context()
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    tmp = dest.with_suffix(dest.suffix + ".part")
    total = 0
    t0 = time.monotonic()
    with urllib.request.urlopen(req, timeout=timeout, context=ctx) as resp, open(tmp, "wb") as fh:
        while True:
            chunk = resp.read(262_144)
            if not chunk:
                break
            fh.write(chunk)
            total += len(chunk)
    tmp.replace(dest)
    dt = time.monotonic() - t0
    print(f"[OK] {dest.name}: {total / 1024 / 1024:.2f} MB en {dt:.1f}s")
    return total


def download_open_data(cache_dir: Path, force: bool = False) -> tuple[Path, Path]:
    ubigeo_path = cache_dir / "ubigeo_distrito.csv"
    dengue_path = cache_dir / "datos_abiertos_vigilancia_dengue_2000_2025_0.csv"

    if force or not ubigeo_path.exists():
        print(f"[DL] Descargando catálogo UBIGEO INEI desde {UBIGEO_CSV_URL}")
        download_file(UBIGEO_CSV_URL, ubigeo_path, timeout=60)
    else:
        print(f"[CACHE] Reutilizando {ubigeo_path}")

    if force or not dengue_path.exists():
        print(f"[DL] Descargando dataset oficial CDC Perú desde {OPEN_DATA_CSV_URL}")
        download_file(OPEN_DATA_CSV_URL, dengue_path, timeout=240)
    else:
        print(f"[CACHE] Reutilizando {dengue_path}")

    return dengue_path, ubigeo_path


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Cliente técnico DGE Shiny (SockJS) y descargador oficial CDC Perú / INEI."
    )
    parser.add_argument("--probe", action="store_true", help="Inspecciona /__sockjs__/info e init.")
    parser.add_argument("--list-departments", action="store_true", help="Lista departamentos en fdepa.")
    parser.add_argument("--list-provinces", metavar="DEPA", help="Lista provincias en fprov para DEPA.")
    parser.add_argument(
        "--list-districts",
        nargs=2,
        metavar=("DEPA", "PROV"),
        help="Lista distritos en fdist para DEPA y PROV.",
    )
    parser.add_argument(
        "--download-open-data",
        action="store_true",
        help="Descarga CSV oficial CDC Perú (datosabiertos.gob.pe) y catálogo UBIGEO INEI.",
    )
    parser.add_argument("--force", action="store_true", help="Fuerza re-descarga aunque exista caché.")
    parser.add_argument("--cache-dir", type=Path, default=DEFAULT_CACHE_DIR)
    parser.add_argument("--min-delay", type=float, default=0.6, help="Pausa mínima entre requests (s).")
    parser.add_argument("--output", type=Path, help="Archivo JSON opcional para guardar la salida.")
    args = parser.parse_args()

    if not any(
        [
            args.probe,
            args.list_departments,
            args.list_provinces,
            args.list_districts,
            args.download_open_data,
        ]
    ):
        parser.print_help()
        return 0

    result: dict[str, Any] = {}

    if args.download_open_data:
        dengue_path, ubigeo_path = download_open_data(args.cache_dir, force=args.force)
        result["open_data"] = {
            "dengue_csv": str(dengue_path),
            "ubigeo_csv": str(ubigeo_path),
            "dataset_url": OPEN_DATA_DATASET_URL,
        }

    needs_shiny = any([args.probe, args.list_departments, args.list_provinces, args.list_districts])
    if needs_shiny:
        client = DgeShinyClient(min_delay=args.min_delay)
        info = client.fetch_sockjs_info()
        init_msgs = client.connect()
        depas = extract_input_options(init_msgs, "fdepa")
        mapa_info = extract_mapa_summary(init_msgs)

        if args.probe:
            result["shiny_probe"] = {
                "url": DGE_SHINY_BASE_URL,
                "sockjs_info": info,
                "departamentos_count": len([d for d in depas if d["value"] != "0"]),
                "mapa": mapa_info,
            }

        if args.list_departments:
            result["departamentos"] = depas

        if args.list_provinces:
            depa = args.list_provinces.upper()
            msgs = client.update_inputs({"fdepa": depa})
            result["provincias"] = {
                "departamento": depa,
                "options": extract_input_options(msgs, "fprov"),
            }

        if args.list_districts:
            depa, prov = args.list_districts[0].upper(), args.list_districts[1].upper()
            client.update_inputs({"fdepa": depa})
            msgs = client.update_inputs({"fprov": prov})
            result["distritos"] = {
                "departamento": depa,
                "provincia": prov,
                "options": extract_input_options(msgs, "fdist"),
            }

    text = json.dumps(result, ensure_ascii=False, indent=2)
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(text + "\n", encoding="utf-8")
        print(f"[OK] Resultado escrito en {args.output}")
    else:
        print(text)
    return 0


if __name__ == "__main__":
    sys.exit(main())
