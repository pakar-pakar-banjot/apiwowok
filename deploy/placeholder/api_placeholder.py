"""Placeholder service `api` untuk stack Compose dev (C-P4-004).

Hanya stdlib. Dipakai sampai skeleton FastAPI (C-P6-001) menggantikannya.

- GET /health -> 200 selama proses hidup (liveness).
- GET /ready  -> 200 bila port Cassandra bisa dihubungi lewat TCP, selain itu 503.
- Metode lain -> 405 (API read-only, NFR-24). Path lain -> 404.

Respons error memakai bentuk kontrak D: {"error": {code, message, details, request_id}}.
Tidak mencetak nilai environment apa pun ke log.
"""

from __future__ import annotations

import json
import logging
import os
import socket
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

CASSANDRA_HOSTS = [
    h.strip() for h in os.environ.get("CASSANDRA_HOSTS", "cassandra").split(",") if h.strip()
]
CASSANDRA_PORT = int(os.environ.get("CASSANDRA_PORT", "9042"))
API_PORT = int(os.environ.get("API_PORT", "8000"))

logging.basicConfig(
    level=os.environ.get("LOG_LEVEL", "INFO").upper(),
    format="%(asctime)s %(levelname)s api-placeholder %(message)s",
)
log = logging.getLogger("api-placeholder")


def cassandra_reachable(timeout: float = 2.0) -> bool:
    for host in CASSANDRA_HOSTS:
        try:
            with socket.create_connection((host, CASSANDRA_PORT), timeout=timeout):
                return True
        except OSError:
            continue
    return False


class Handler(BaseHTTPRequestHandler):
    server_version = "nusafire-api-placeholder"

    def _send(self, status: int, body: dict) -> None:
        payload = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def _error(self, status: int, code: str, message: str) -> None:
        self._send(
            status,
            {
                "error": {
                    "code": code,
                    "message": message,
                    "details": {},
                    "request_id": uuid.uuid4().hex,
                }
            },
        )

    def do_GET(self) -> None:  # noqa: N802 (nama metode dari http.server)
        path = self.path.split("?", 1)[0]
        if path == "/health":
            self._send(200, {"status": "ok", "placeholder": True})
        elif path == "/ready":
            if cassandra_reachable():
                self._send(200, {"status": "ready", "cassandra": "reachable", "placeholder": True})
            else:
                self._error(503, "cassandra_unavailable", "Cassandra belum dapat dihubungi")
        else:
            self._error(404, "not_found", "Endpoint belum tersedia (placeholder C-P4-004)")

    def _method_not_allowed(self) -> None:
        self._error(405, "method_not_allowed", "API hanya menerima GET")

    do_POST = do_PUT = do_PATCH = do_DELETE = _method_not_allowed

    def log_message(self, fmt: str, *args) -> None:
        log.info("%s %s", self.address_string(), fmt % args)


def main() -> None:
    server = ThreadingHTTPServer(("0.0.0.0", API_PORT), Handler)
    log.info("listening on port %d", API_PORT)
    server.serve_forever()


if __name__ == "__main__":
    main()
