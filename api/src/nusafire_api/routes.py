"""Endpoint data `/api/v1/*` (openapi.yaml). Handler hanya mem-parse parameter lalu memanggil layanan.

Fungsi sinkron: FastAPI menjalankannya di threadpool, jadi driver Cassandra (C-P6-007) tidak memblokir
event loop.
"""

from __future__ import annotations

from fastapi import APIRouter, Request

from .dependencies import Now, Repository
from .filters import COMMON_PARAMS, invalid, parse_filters, reject_unknown, single
from .services import get_summary, get_timeline

router = APIRouter(prefix="/api/v1")

GRANULARITIES = ("daily", "monthly")


@router.get("/summary")
def summary(request: Request, repo: Repository, now: Now) -> dict[str, object]:
    reject_unknown(request.query_params, COMMON_PARAMS)
    return get_summary(repo, parse_filters(request.query_params), now)


@router.get("/timeline")
def timeline(request: Request, repo: Repository, now: Now) -> dict[str, object]:
    query = request.query_params
    reject_unknown(query, (*COMMON_PARAMS, "granularity"))
    filters = parse_filters(query)
    granularity = single(query, "granularity")
    if granularity is not None and granularity not in GRANULARITIES:
        raise invalid(
            "granularity", "Nilai granularity tidak dikenal.", allowed=list(GRANULARITIES)
        )
    return get_timeline(repo, filters, granularity, now)
