"""Layanan per endpoint (`x-repository-method` di openapi.yaml) yang merakit respons dari metode `read_*`.

C-P6-003: `get_summary` (Q-02 + `daily_outside_counts` + Q-07) dan `get_timeline` (Q-03 + Q-07).
C-P6-005: `get_detections` (Q-05 + Q-02). Semuanya juga membaca Q-01 sekali (`Context`) untuk
`data_updated_at`, `sp_end_date`, acq terbaru, dan data provinsi (CR-10).
"""

from __future__ import annotations

import calendar
import datetime as dt
from collections import defaultdict

from .errors import DATE_RANGE_TOO_LONG, SERVICE_UNAVAILABLE, ApiError
from .filters import CONFIDENCES, Filters
from .repositories import HotspotRepository
from .repositories.rows import DAILY, MONTHLY, SCOPE_NATIONAL, DetectionRow
from .semantics import (
    Context,
    check_exclude_non_veg,
    days,
    incomplete_local_dates,
    is_future,
    months,
    notices,
    partial_local_dates,
    processing_level,
    utc_z,
)

TIMELINE_DAILY_MAX_DAYS = 1830  # NFR-09, meta.limits.timeline_daily_max_days
TIMELINE_MONTHLY_MAX_MONTHS = 60  # meta.limits.timeline_monthly_max_months
AUTO_DAILY_MAX_DAYS = 90  # Q-2: default harian bila rentang ≤ 90 hari


def _count(row, f: Filters) -> int:
    return row.veg_detection_count if f.exclude_non_veg else row.detection_count


def _dates(values: set[dt.date]) -> list[str]:
    return [d.isoformat() for d in sorted(values)]


# --- /api/v1/summary -------------------------------------------------------------------------------


def get_summary(repo: HotspotRepository, f: Filters, now_utc: dt.datetime) -> dict[str, object]:
    ctx = Context.load(repo, now_utc)
    check_exclude_non_veg(f, ctx)

    by_conf = dict.fromkeys(CONFIDENCES, 0)
    per_province: dict[str, int] = defaultdict(int)
    window = ctx.data_window(f.date_from, f.date_to)
    if window is not None:
        for month in months(*window):
            for row in repo.read_province_aggregates(month, *window):
                if (
                    row.satellite in f.satellite
                    and row.confidence_raw in f.confidence
                    and f.province_code in (None, row.province_code)
                ):
                    n = _count(row, f)
                    by_conf[row.confidence_raw] += n
                    per_province[row.province_code] += n

    outside = None if f.province_code else _outside_count(repo, f, ctx)
    incomplete = incomplete_local_dates(repo, f, ctx)
    partial = partial_local_dates(f, ctx) - incomplete
    level = processing_level(f.date_from, f.date_to, f, ctx)
    has_partial = bool(partial) or is_future(f.date_to, ctx)
    return {
        "filters": f.echo(),
        "total_detections": sum(by_conf.values()),
        "active_provinces": sum(1 for n in per_province.values() if n > 0),
        "by_confidence": by_conf,
        "outside_count": outside,
        "incomplete_dates": _dates(incomplete),
        "partial_dates": _dates(partial),
        "notices": notices(f, ctx, [level], bool(incomplete), has_partial),
        "data_updated_at": utc_z(ctx.data_updated_at),
    }


def _outside_count(repo: HotspotRepository, f: Filters, ctx: Context) -> int:
    # API-02: OUTSIDE per tanggal UTC dalam date_from…date_to (tanpa geser zona).
    window = ctx.data_window(f.date_from, f.date_to)
    if window is None:
        return 0
    total = 0
    for year in range(window[0].year, window[1].year + 1):
        for row in repo.read_outside_counts(year, *window):
            if row.satellite in f.satellite and row.confidence_raw in f.confidence:
                total += row.veg_outside_count if f.exclude_non_veg else row.outside_count
    return total


# --- /api/v1/timeline ------------------------------------------------------------------------------


def month_count(f: Filters) -> int:
    return (f.date_to.year - f.date_from.year) * 12 + f.date_to.month - f.date_from.month + 1


def resolve_granularity(requested: str | None, f: Filters) -> str:
    granularity = requested or ("daily" if f.days <= AUTO_DAILY_MAX_DAYS else "monthly")
    if granularity == "daily" and f.days > TIMELINE_DAILY_MAX_DAYS:
        raise ApiError(
            422,
            DATE_RANGE_TOO_LONG,
            f"Rentang timeline harian maksimum {TIMELINE_DAILY_MAX_DAYS} hari.",
            {"max_days": TIMELINE_DAILY_MAX_DAYS, "requested_days": f.days},
        )
    if granularity == "monthly" and month_count(f) > TIMELINE_MONTHLY_MAX_MONTHS:
        raise ApiError(
            422,
            DATE_RANGE_TOO_LONG,
            f"Rentang timeline bulanan maksimum {TIMELINE_MONTHLY_MAX_MONTHS} bulan.",
            {"max_months": TIMELINE_MONTHLY_MAX_MONTHS, "requested_months": month_count(f)},
        )
    return granularity


def get_timeline(
    repo: HotspotRepository, f: Filters, granularity: str | None, now_utc: dt.datetime
) -> dict[str, object]:
    granularity = resolve_granularity(granularity, f)
    ctx = Context.load(repo, now_utc)
    check_exclude_non_veg(f, ctx)
    scope = f.province_code or SCOPE_NATIONAL
    incomplete = incomplete_local_dates(repo, f, ctx)
    partial = partial_local_dates(f, ctx) - incomplete

    counts: dict[dt.date, int] = defaultdict(int)
    # Bulanan memakai baris MONTHLY hanya bila rentang tepat seluruh bulan; bila tepinya terpotong,
    # bulan dijumlahkan dari baris DAILY rentang itu (partisi Q-03 yang sama) agar total timeline = summary.
    aligned = f.date_from.day == 1 and f.date_to.day == calendar.monthrange(*_ym(f.date_to))[1]
    use_monthly_rows = granularity == "monthly" and aligned
    window = ctx.data_window(f.date_from, f.date_to)
    if window is not None:
        rows = repo.read_timeline(
            scope,
            MONTHLY if use_monthly_rows else DAILY,
            window[0].replace(day=1) if use_monthly_rows else window[0],
            window[1],
        )
        for row in rows:
            if row.satellite in f.satellite and row.confidence_raw in f.confidence:
                key = (
                    row.period_start.replace(day=1)
                    if granularity == "monthly"
                    else row.period_start
                )
                counts[key] += _count(row, f)

    points, levels = [], []
    for start, members in _periods(f, granularity):
        level = processing_level(members[0], members[-1], f, ctx)
        levels.append(level)
        status = _status(members, incomplete, partial, ctx)
        points.append(
            {
                "period_start": start.isoformat(),
                "count": None if status == "INCOMPLETE" else counts.get(start, 0),
                "status": status,
                "processing_level": level,
            }
        )
    return {
        "filters": f.echo(),
        "granularity": granularity,
        "scope": scope,
        "points": points,
        "limit": TIMELINE_DAILY_MAX_DAYS if granularity == "daily" else TIMELINE_MONTHLY_MAX_MONTHS,
        "truncated": False,  # API-05: rentang terlalu panjang ditolak, tidak dipotong
        "notices": notices(
            f, ctx, levels, bool(incomplete), any(p["status"] == "PARTIAL" for p in points)
        ),
        "data_updated_at": utc_z(ctx.data_updated_at),
    }


def _periods(f: Filters, granularity: str) -> list[tuple[dt.date, list[dt.date]]]:
    all_days = days(f.date_from, f.date_to)
    if granularity == "daily":
        return [(d, [d]) for d in all_days]
    grouped: dict[dt.date, list[dt.date]] = {}
    for d in all_days:
        grouped.setdefault(d.replace(day=1), []).append(d)
    return list(grouped.items())


def _status(
    members: list[dt.date], incomplete: set[dt.date], partial: set[dt.date], ctx: Context
) -> str:
    """Harian: SEM-08; tanggal yang belum dimulai = PARTIAL (count 0). Bulanan: INCOMPLETE bila semua hari
    periode tidak lengkap, PARTIAL bila sebagian hari tidak lengkap atau berjalan (jumlah tetap ditampilkan),
    selain itu COMPLETE. Keduanya dikonfirmasi R4 (Abigail, 2026-12-07, approve PR #65): UI menulis PARTIAL
    sebagai "sebagian / belum final" dan menggambar tanggal masa depan berbeda (arsir)."""
    bad = [d for d in members if d in incomplete]
    if bad and len(bad) == len(members):
        return "INCOMPLETE"
    if bad or any(d in partial or is_future(d, ctx) for d in members):
        return "PARTIAL"
    return "COMPLETE"


def _ym(day: dt.date) -> tuple[int, int]:
    return day.year, day.month


# --- /api/v1/detections ----------------------------------------------------------------------------

DETECTIONS_DEFAULT = 2000  # NFR-06, meta.limits.detections_default
DETECTIONS_MAX = 5000  # NFR-06, meta.limits.detections_max
DETECTIONS_MAX_DAYS = 7  # HD-21, meta.limits.detections_max_days
ORDERING = ["frp desc", "acq_datetime_utc desc", "detection_id asc"]  # SEM-12, KEP-05, API-09
DQ_FLAGS = (
    "TI4_SATURATED",
    "FRP_ZERO",
    "NON_VEGETATION_TYPE",
    "MULTI_POLYGON",
)  # urutan enum kontrak


def check_detection_range(f: Filters) -> None:
    if f.days > DETECTIONS_MAX_DAYS:
        raise ApiError(
            422,
            DATE_RANGE_TOO_LONG,
            f"Rentang peta maksimum {DETECTIONS_MAX_DAYS} hari.",
            {"max_days": DETECTIONS_MAX_DAYS, "requested_days": f.days},
        )


def _matches(row: DetectionRow, f: Filters) -> bool:
    if row.satellite not in f.satellite or row.confidence_raw not in f.confidence:
        return False
    # SEM-05: definisi vegetasi sama dengan `veg_detection_count` (SP dan type = 0).
    return not f.exclude_non_veg or (row.processing_level == "SP" and row.type == 0)


def _order_key(row: DetectionRow) -> tuple[float, float, str]:
    return (-row.frp, -row.acq_datetime_utc.timestamp(), row.detection_id)


def _feature(row: DetectionRow) -> dict[str, object]:
    return {
        "type": "Feature",
        "id": row.detection_id,
        "geometry": {"type": "Point", "coordinates": [row.longitude, row.latitude]},
        "properties": {
            "acq_datetime_utc": utc_z(row.acq_datetime_utc),
            "local_date": row.local_date.isoformat(),
            "satellite": row.satellite,
            "processing_level": row.processing_level,
            "version_raw": row.version_raw,
            "confidence_raw": row.confidence_raw,
            "frp": row.frp,
            "daynight": row.daynight,
            "type": row.type,
            "dq_flags": sorted(row.dq_flags, key=DQ_FLAGS.index),
        },
    }


def get_detections(
    repo: HotspotRepository, f: Filters, limit: int, now_utc: dt.datetime
) -> dict[str, object]:
    """Titik satu provinsi, rentang ≤ 7 hari lokal, paling banyak `limit` titik (FR-03, NFR-06).

    Q-05 dibaca per tanggal lokal (satu partisi per hari, ≤ 7 partisi). Urutan pemotongan dihitung ulang di
    sini dari kunci SEM-12, jadi hasilnya deterministik apa pun urutan baris dari repository. `truncated`
    = ada titik yang cocok filter tetapi tidak dikembalikan. `total_count` dari Q-02 sesuai kontrak; pada
    data yang konsisten (ditulis satu run ETL) nilainya sama dengan jumlah titik yang cocok.
    """
    assert f.province_code is not None  # dijamin route (HD-21)
    check_detection_range(f)
    ctx = Context.load(repo, now_utc)
    check_exclude_non_veg(f, ctx)
    province = ctx.provinces.get(f.province_code)
    if province is None:
        raise ApiError(503, SERVICE_UNAVAILABLE, "Data belum tersedia.")

    matching = sorted(
        (
            row
            for day in days(f.date_from, f.date_to)
            for row in repo.read_detections(f.province_code, day)
            if _matches(row, f)
        ),
        key=_order_key,
    )
    keep = matching[:limit]

    total = 0
    for month in months(f.date_from, f.date_to):
        for row in repo.read_province_aggregates(month, f.date_from, f.date_to):
            if (
                row.province_code == f.province_code
                and row.satellite in f.satellite
                and row.confidence_raw in f.confidence
            ):
                total += _count(row, f)

    partial = bool(partial_local_dates(f, ctx)) or is_future(f.date_to, ctx)
    level = processing_level(f.date_from, f.date_to, f, ctx)
    return {
        "type": "FeatureCollection",
        "features": [_feature(row) for row in keep],
        "province": {
            "code": f.province_code,
            "name": province.province_name,
            "local_tz": province.local_tz,
        },
        "boundary_version": province.boundary_version or ctx.boundary_version,
        "filters": f.echo(),
        "limit": limit,
        "truncated": len(matching) > limit,
        "returned_count": len(keep),
        "total_count": total,
        "ordering": list(ORDERING),
        "notices": notices(f, ctx, [level], False, partial),
        "data_updated_at": utc_z(ctx.data_updated_at),
    }
