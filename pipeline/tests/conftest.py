"""Shared test tools. No test may reach the network: FIRMS is replaced by a scripted transport (A-P5-001)."""

import json
import socket
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from nusafire_pipeline.raw_zone import RawZone
from nusafire_pipeline.redact import Secret
from nusafire_pipeline.sources.firms import FirmsAdapter, HttpResponse

FIXTURES = Path(__file__).parent / "fixtures"
# Made-up value with the shape of a real MAP_KEY (32 lowercase hex characters: 0..f twice). It is built here
# instead of written as a literal, so secret scanners do not mistake it for a real key.
FAKE_SECRET = "".join(format(i % 16, "x") for i in range(32))


@pytest.fixture(autouse=True)
def no_network(monkeypatch):
    """Any attempt to open a connection fails the test (AGENTS.md §7: no network, no FIRMS API in tests)."""

    def blocked(*_args, **_kwargs):
        raise AssertionError("a test tried to use the network")

    monkeypatch.setattr(socket.socket, "connect", blocked)
    monkeypatch.setattr(socket.socket, "connect_ex", blocked)
    monkeypatch.setattr(socket, "create_connection", blocked)
    monkeypatch.setattr(socket, "getaddrinfo", blocked)


def status_response(current: int) -> HttpResponse:
    body = {
        "transaction_limit": 5000,
        "current_transactions": current,
        "transaction_interval": "10 minutes",
    }
    return HttpResponse(200, json.dumps(body).encode())


class FakeFirms:
    """Scripted FIRMS: queue responses (or exceptions) per endpoint; every call is recorded."""

    def __init__(self) -> None:
        self.area: list = []
        self.status: list = []  # empty queue = quota is free (0 transactions used)
        self.calls: list[tuple[str, str, float]] = []

    def __call__(self, url: str, timeout: float) -> HttpResponse:
        kind = "status" if "/mapserver/mapkey_status/" in url else "area"
        self.calls.append((kind, url, timeout))
        queue = self.status if kind == "status" else self.area
        if not queue:
            if kind == "status":
                return status_response(0)
            raise AssertionError(f"unexpected area request: {url}")
        item = queue.pop(0)
        if isinstance(item, Exception):
            raise item
        return item

    def kinds(self) -> list[str]:
        return [kind for kind, _url, _timeout in self.calls]

    def urls(self, kind: str) -> list[str]:
        return [url for k, url, _timeout in self.calls if k == kind]


class Clock:
    """Starts at 2026-12-07T10:00:00Z and moves one minute per reading."""

    def __init__(self) -> None:
        self.moment = datetime(2026, 12, 7, 10, 0, 0, tzinfo=UTC)

    def __call__(self) -> datetime:
        current = self.moment
        self.moment += timedelta(minutes=1)
        return current


@pytest.fixture
def secret() -> str:
    return FAKE_SECRET


@pytest.fixture
def firms() -> FakeFirms:
    return FakeFirms()


@pytest.fixture
def sleeps() -> list[float]:
    return []


@pytest.fixture
def raw_zone(tmp_path) -> RawZone:
    return RawZone(tmp_path / "data")


@pytest.fixture
def adapter(raw_zone, firms, sleeps) -> FirmsAdapter:
    return FirmsAdapter(
        raw_zone,
        map_key=Secret(FAKE_SECRET),
        transport=firms,
        sleep=sleeps.append,
        now=Clock(),
    )


@pytest.fixture
def fixture_bytes():
    """Bytes of a real FIRMS response subset from tests/fixtures/firms (see fixtures/README.md)."""

    def read(relative: str) -> bytes:
        return (FIXTURES / "firms" / relative).read_bytes()

    return read


@pytest.fixture
def ok():
    """A 200 response with the given body."""

    def build(body: bytes) -> HttpResponse:
        return HttpResponse(200, body)

    return build


@pytest.fixture
def quota():
    return status_response
