"""Configuration from environment (03-etl-spec §11). FIRMS_MAP_KEY is read here and never logged.

Only the variables the extractor needs are read here (A-P5-001): ``FIRMS_MAP_KEY``, ``DATA_DIR`` and
``FIRMS_QUOTA_SOFT_LIMIT``. The mode settings of §11 (poll interval, SP end dates) are added with the modes
that use them (A-P5-006/007).
"""

import os
from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path

from nusafire_pipeline.redact import Secret

DEFAULT_DATA_DIR = "data"
# Of 5000 transactions / 10 minutes; the rest is left for the poller and the team (03-etl-spec §11).
DEFAULT_QUOTA_SOFT_LIMIT = 4000


class ConfigError(ValueError):
    """Invalid or missing configuration. The message names the variable and never quotes its value."""

    error_code = "CONFIG_ERROR"


@dataclass(frozen=True)
class Config:
    data_dir: Path
    quota_soft_limit: int
    # None: only raw-zone work is possible (replay, backfill of files already fetched).
    map_key: Secret | None


def _positive_int(env: Mapping[str, str], name: str, default: int) -> int:
    text = env.get(name, "").strip()
    if not text:
        return default
    try:
        value = int(text)
    except ValueError:
        raise ConfigError(f"{name} must be an integer") from None
    if value <= 0:
        raise ConfigError(f"{name} must be greater than 0")
    return value


def load_config(env: Mapping[str, str] | None = None) -> Config:
    """Builds the configuration from ``env`` (default: the process environment). Never reads ``.env`` itself."""
    env = os.environ if env is None else env
    key = env.get("FIRMS_MAP_KEY", "").strip()
    if any(ch.isspace() for ch in key):
        raise ConfigError("FIRMS_MAP_KEY must not contain whitespace")
    return Config(
        data_dir=Path(env.get("DATA_DIR", "").strip() or DEFAULT_DATA_DIR),
        quota_soft_limit=_positive_int(env, "FIRMS_QUOTA_SOFT_LIMIT", DEFAULT_QUOTA_SOFT_LIMIT),
        map_key=Secret(key) if key else None,
    )
