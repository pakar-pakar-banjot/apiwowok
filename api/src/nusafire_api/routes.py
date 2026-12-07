"""Endpoint data `/api/v1/*` (openapi.yaml). Handler hanya mem-parse parameter lalu memanggil layanan.

Fungsi sinkron: FastAPI menjalankannya di threadpool, jadi driver Cassandra (C-P6-007) tidak memblokir
event loop.
"""

from __future__ import annotations

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

from .dependencies import Now, Repository
from .filters import COMMON_PARAMS, invalid, parse_filters, parse_limit, reject_unknown, single
from .services import (
    DETECTIONS_DEFAULT,
    DETECTIONS_MAX,
    get_detections,
    get_summary,
    get_timeline,
)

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


@router.get("/detections", response_class=JSONResponse)
def detections(request: Request, repo: Repository, now: Now) -> JSONResponse:
    query = request.query_params
    reject_unknown(query, (*COMMON_PARAMS, "limit"))
    filters = parse_filters(query)
    if filters.province_code is None:
        raise invalid("province_code", "Parameter province_code wajib diisi untuk peta.")
    limit = parse_limit(query, DETECTIONS_DEFAULT, DETECTIONS_MAX)
    body = get_detections(repo, filters, limit, now)
    return JSONResponse(body, media_type="application/geo+json")
