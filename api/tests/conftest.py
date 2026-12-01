from __future__ import annotations

from pathlib import Path

import pytest
import yaml
from fastapi.testclient import TestClient
from jsonschema import Draft202012Validator
from nusafire_api import create_app
from nusafire_api.config import Settings
from referencing import Registry, Resource
from referencing.jsonschema import DRAFT202012

OPENAPI = Path(__file__).resolve().parents[2] / "docs/03-specs/api/openapi.yaml"
URI = "urn:nusafire:openapi"
FRONTEND = "http://localhost:5173"


class FakeProbe:
    def __init__(self, ok: bool = True) -> None:
        self.ok = ok
        self.closed = False

    def check(self) -> bool:
        return self.ok

    def close(self) -> None:
        self.closed = True


@pytest.fixture
def settings() -> Settings:
    return Settings.from_env({"API_CORS_ORIGINS": FRONTEND})


@pytest.fixture
def probe() -> FakeProbe:
    return FakeProbe()


@pytest.fixture
def app(settings, probe):
    return create_app(settings, probe)


@pytest.fixture
def client(app):
    # raise_server_exceptions=False: galat tak tertangani diuji lewat respons 500, bukan exception di test.
    with TestClient(app, raise_server_exceptions=False) as c:
        yield c


@pytest.fixture(scope="session")
def contract():
    """Validator skema dari openapi.yaml: contract("Error").validate(body)."""
    doc = yaml.safe_load(OPENAPI.read_text(encoding="utf-8"))
    registry = Registry().with_resource(URI, Resource(contents=doc, specification=DRAFT202012))

    def validator(schema_name: str) -> Draft202012Validator:
        assert schema_name in doc["components"]["schemas"], schema_name
        return Draft202012Validator(
            {"$ref": f"{URI}#/components/schemas/{schema_name}"}, registry=registry
        )

    validator.doc = doc
    return validator
