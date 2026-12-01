"""Jalankan server: `uv run python -m nusafire_api` (port dari API_PORT, default 8000)."""

from __future__ import annotations

import uvicorn

from .app import configure_logging, create_app
from .config import Settings


def main() -> None:
    settings = Settings.from_env()
    configure_logging(settings.log_level)
    uvicorn.run(
        create_app(settings),
        host="0.0.0.0",  # noqa: S104 - di dalam container; port host diikat ke 127.0.0.1 oleh Compose
        port=settings.api_port,
        access_log=False,  # access log sendiri di middleware (tanpa query string)
        log_level=settings.log_level.lower(),
    )


if __name__ == "__main__":
    main()
