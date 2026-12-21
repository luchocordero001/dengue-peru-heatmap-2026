"""Minimal RFC6455 WebSocket client (pure Python stdlib) for Chrome CDP."""

from __future__ import annotations

import base64
import hashlib
import json
import os
import socket
import struct
import urllib.request
from typing import Any
from urllib.parse import urlparse


class SimpleCDPClient:
    """Minimal synchronous WebSocket client for Chrome DevTools Protocol (ws://)."""

    def __init__(self, ws_url: str, timeout: float = 30.0) -> None:
        parsed = urlparse(ws_url)
        host = parsed.hostname or "127.0.0.1"
        port = parsed.port or 80
        path = parsed.path or "/"
        if parsed.query:
            path += "?" + parsed.query

        self.sock = socket.create_connection((host, port), timeout=timeout)
        self.sock.settimeout(timeout)

        key = base64.b64encode(os.urandom(16)).decode("ascii")
        handshake = (
            f"GET {path} HTTP/1.1\r\n"
            f"Host: {host}:{port}\r\n"
            f"Upgrade: websocket\r\n"
            f"Connection: Upgrade\r\n"
            f"Sec-WebSocket-Key: {key}\r\n"
            f"Sec-WebSocket-Version: 13\r\n\r\n"
        )
        self.sock.sendall(handshake.encode("ascii"))

        buf = b""
        while b"\r\n\r\n" not in buf:
            chunk = self.sock.recv(4096)
            if not chunk:
                raise ConnectionError("CDP handshake closed unexpectedly")
            buf += chunk
        header_bytes, leftover = buf.split(b"\r\n\r\n", 1)
        if b"101 " not in header_bytes.split(b"\r\n", 1)[0]:
            raise ConnectionError(f"CDP handshake failed: {header_bytes!r}")

        expected = base64.b64encode(
            hashlib.sha1((key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").encode()).digest()
        ).decode("ascii")
        if expected.encode("ascii") not in header_bytes:
            raise ConnectionError("Invalid Sec-WebSocket-Accept from CDP")

        self._rx_buf = bytearray(leftover)
        self._msg_id = 0
        self.events: list[dict[str, Any]] = []

    def _read_exact(self, n: int) -> bytes:
        while len(self._rx_buf) < n:
            chunk = self.sock.recv(max(65536, n - len(self._rx_buf)))
            if not chunk:
                raise ConnectionError("CDP socket closed")
            self._rx_buf.extend(chunk)
        out = bytes(self._rx_buf[:n])
        del self._rx_buf[:n]
        return out

    def _send_frame(self, opcode: int, payload: bytes) -> None:
        mask = os.urandom(4)
        header = bytearray([0x80 | opcode])
        length = len(payload)
        if length < 126:
            header.append(0x80 | length)
        elif length < 65536:
            header.append(0x80 | 126)
            header.extend(struct.pack("!H", length))
        else:
            header.append(0x80 | 127)
            header.extend(struct.pack("!Q", length))
        header.extend(mask)
        masked = bytes(b ^ mask[i & 3] for i, b in enumerate(payload))
        self.sock.sendall(bytes(header) + masked)

    def send_text(self, text: str) -> None:
        self._send_frame(0x1, text.encode("utf-8"))

    def recv_message(self, timeout: float | None = None) -> str | None:
        old_to = self.sock.gettimeout()
        if timeout is not None:
            self.sock.settimeout(timeout)
        try:
            chunks: list[bytes] = []
            while True:
                b0, b1 = self._read_exact(2)
                fin = (b0 & 0x80) != 0
                opcode = b0 & 0x0F
                masked = (b1 & 0x80) != 0
                length = b1 & 0x7F
                if length == 126:
                    length = struct.unpack("!H", self._read_exact(2))[0]
                elif length == 127:
                    length = struct.unpack("!Q", self._read_exact(8))[0]
                mask = self._read_exact(4) if masked else None
                data = self._read_exact(length)
                if mask:
                    data = bytes(b ^ mask[i & 3] for i, b in enumerate(data))
                if opcode == 0x8:  # close
                    return None
                if opcode == 0x9:  # ping
                    self._send_frame(0xA, data)
                    continue
                if opcode == 0xA:  # pong
                    continue
                chunks.append(data)
                if fin:
                    return b"".join(chunks).decode("utf-8", errors="replace")
        except socket.timeout:
            return None
        finally:
            self.sock.settimeout(old_to)

    def call(self, method: str, params: dict[str, Any] | None = None, timeout: float = 30.0) -> dict[str, Any]:
        self._msg_id += 1
        cid = self._msg_id
        msg = {"id": cid, "method": method}
        if params:
            msg["params"] = params
        self.send_text(json.dumps(msg))
        while True:
            raw = self.recv_message(timeout=timeout)
            if raw is None:
                raise TimeoutError(f"CDP timeout waiting for {method} (id={cid})")
            obj = json.loads(raw)
            if obj.get("id") == cid:
                if "error" in obj:
                    raise RuntimeError(f"CDP error in {method}: {obj['error']}")
                return obj.get("result", {})
            if "method" in obj:
                self.events.append(obj)

    def pump_events(self, duration: float = 1.0) -> list[dict[str, Any]]:
        import time

        end = time.monotonic() + duration
        out: list[dict[str, Any]] = []
        while self.events:
            out.append(self.events.pop(0))
        while True:
            rem = end - time.monotonic()
            if rem <= 0:
                break
            raw = self.recv_message(timeout=min(rem, 0.5))
            if raw is None:
                continue
            obj = json.loads(raw)
            if "method" in obj:
                out.append(obj)
        return out

    def eval_js(self, expr: str, timeout: float = 30.0) -> Any:
        res = self.call(
            "Runtime.evaluate",
            {"expression": expr, "returnByValue": True, "awaitPromise": True},
            timeout=timeout,
        )
        exc = res.get("exceptionDetails")
        if exc:
            raise RuntimeError(f"JS exception: {exc}")
        return res.get("result", {}).get("value")

    def close(self) -> None:
        try:
            self._send_frame(0x8, b"")
        except Exception:
            pass
        try:
            self.sock.close()
        except Exception:
            pass


def get_page_ws_url(debug_port: int) -> str:
    with urllib.request.urlopen(f"http://127.0.0.1:{debug_port}/json/list", timeout=10) as r:
        targets = json.loads(r.read().decode("utf-8"))
    for t in targets:
        if t.get("type") == "page" and t.get("webSocketDebuggerUrl"):
            return t["webSocketDebuggerUrl"]
    raise RuntimeError(f"No page target found on CDP port {debug_port}")
