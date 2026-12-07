"""Repository kontrak C: antarmuka per Q-xx, baris per tabel, dan fake in-memory (C-P6-002)."""

from .fake import InMemoryRepository
from .protocol import HotspotRepository
from .rows import (
    FRP_BINS,
    CoverageRow,
    DetectionRow,
    FrpHistogramRow,
    IngestRunRow,
    OutsideCountRow,
    ProvinceAggregateRow,
    RegistryRow,
    TimelineRow,
    frp_bin,
    local_month,
)

__all__ = [
    "FRP_BINS",
    "CoverageRow",
    "DetectionRow",
    "FrpHistogramRow",
    "HotspotRepository",
    "InMemoryRepository",
    "IngestRunRow",
    "OutsideCountRow",
    "ProvinceAggregateRow",
    "RegistryRow",
    "TimelineRow",
    "frp_bin",
    "local_month",
]
