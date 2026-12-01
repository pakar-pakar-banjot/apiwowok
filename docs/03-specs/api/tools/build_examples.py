"""Bangun contoh respons OpenAPI dari sampel canonical nyata (C-P3-002).

Semua angka di contoh `openapi.yaml` dihitung dari 26 event di
`docs/03-specs/data/samples/canonical-events.sample.jsonl` (raw zone Fase 1, A-P3-001) dengan aturan
yang sama dengan API (SEM-00 … SEM-12). Fixture ini kecil, jadi angkanya BUKAN statistik dataset penuh;
fungsinya memberi contoh yang konsisten satu sama lain dan dapat dihitung ulang.

Pemakaian (dari root repo):
    python -I docs/03-specs/api/tools/build_examples.py            # tulis ulang blok contoh di openapi.yaml
    python -I docs/03-specs/api/tools/build_examples.py --check    # exit 1 bila blok tidak sama

Hanya stdlib. Tidak membaca data/ atau .env, dan tidak memanggil API FIRMS.
"""

from __future__ import annotations

import argparse
import datetime as dt
import importlib.util
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
SAMPLES = ROOT / "docs/03-specs/data/samples"
OPENAPI = ROOT / "docs/03-specs/api/openapi.yaml"
BEGIN = "    # BEGIN GENERATED EXAMPLES (tools/build_examples.py) - jangan diedit manual"
END = "    # END GENERATED EXAMPLES"

_spec = importlib.util.spec_from_file_location("canonical_event", SAMPLES / "canonical_event.py")
assert _spec and _spec.loader
ce = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(ce)

# Akhir ketersediaan SP per satelit (tanggal UTC). SEM-06/SEM-07: SP kedua satelit s.d. 2026-07-31,
# NRT NOAA-20 sejak 2026-08-01 (VERIFIED di 01-data-semantics). Di sistem nyata dibaca dari metadata (Q-01).
SP_END = {"N20": "2026-07-31", "N21": "2026-07-31"}
SAT_FROM = {"N20": "2023-01-01", "N21": "2023-03-01"}  # SEM-07 butir 4
# 8 bin FRP (B-P3-001 §4.5), batas bawah inklusif, MW.
FRP_BINS = [
    ("01_0-5", 0, 5),
    ("02_5-10", 5, 10),
    ("03_10-20", 10, 20),
    ("04_20-50", 20, 50),
    ("05_50-100", 50, 100),
    ("06_100-200", 100, 200),
    ("07_200-500", 200, 500),
    ("08_500+", 500, None),
]
CONF = ["l", "n", "h"]


def load() -> list[dict]:
    path = SAMPLES / "canonical-events.sample.jsonl"
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line]


EVENTS = load()
DATA_UPDATED_AT = max(e["fetched_at_utc"] for e in EVENTS)


def d(s: str) -> dt.date:
    return dt.date.fromisoformat(s)


def days(a: str, b: str) -> list[str]:
    x, y = d(a), d(b)
    return [(x + dt.timedelta(n)).isoformat() for n in range((y - x).days + 1)]


def inside(f: dict) -> list[dict]:
    out = []
    for e in EVENTS:
        if e["region_status"] != "INSIDE" or e["satellite"] not in f["satellite"]:
            continue
        if e["confidence_raw"] not in f["confidence"]:
            continue
        if not f["date_from"] <= e["local_date"] <= f["date_to"]:
            continue
        if f.get("province_code") and e["province_code"] != f["province_code"]:
            continue
        if f.get("exclude_non_veg") and e["type"] != 0:
            continue
        out.append(e)
    return out


def outside_count(f: dict) -> int:
    # daily_outside_counts dikunci tanggal UTC (B-P3-001 §4.2); rentang memakai tanggal yang sama.
    return sum(
        1
        for e in EVENTS
        if e["region_status"] == "OUTSIDE"
        and e["satellite"] in f["satellite"]
        and e["confidence_raw"] in f["confidence"]
        and f["date_from"] <= e["source_acq_date_utc"] <= f["date_to"]
    )


def product_label(local_date: str, sats: list[str]) -> str:
    # SEM-03 butir 6: satu tanggal lokal mencakup tanggal UTC L-1 dan L. SEM-06 butir 3: SP | NRT | MIXED.
    utc = [(d(local_date) - dt.timedelta(1)).isoformat(), local_date]
    levels = {("SP" if u <= SP_END[s] else "NRT") for s in sats for u in utc}
    return levels.pop() if len(levels) == 1 else "MIXED"


def filters_echo(f: dict) -> dict:
    return {
        "date_from": f["date_from"],
        "date_to": f["date_to"],
        "province_code": f.get("province_code"),
        "satellite": f["satellite"],
        "confidence": f["confidence"],
        "exclude_non_veg": bool(f.get("exclude_non_veg")),
    }


def notices(f: dict) -> list[dict]:
    out = []
    sats = f["satellite"]
    if len(sats) > 1:
        out.append(
            {
                "code": "COMBINED_SATELLITES",
                "message": "Jumlah deteksi dari dua sensor; bergantung pada jumlah lintasan.",
            }
        )
    for s in sats:
        if f["date_from"] < SAT_FROM[s]:
            out.append(
                {
                    "code": "SATELLITE_NOT_AVAILABLE",
                    "message": f"{s} baru tersedia sejak {SAT_FROM[s]}.",
                }
            )
    labels = {product_label(x, sats) for x in days(f["date_from"], f["date_to"])}
    if labels & {"NRT", "MIXED"}:
        out.append(
            {
                "code": "PROVISIONAL_NRT",
                "message": "Sebagian tanggal masih memakai data NRT dan dapat berubah setelah diganti SP.",
            }
        )
    return out


BASE = {
    "date_from": "2026-08-01",
    "date_to": "2026-08-07",
    "satellite": ["N20"],
    "confidence": ["l", "n", "h"],
}


def summary(f: dict) -> dict:
    ev = inside(f)
    by_conf = {c: sum(1 for e in ev if e["confidence_raw"] == c) for c in CONF}
    return {
        "filters": filters_echo(f),
        "total_detections": len(ev),
        "active_provinces": len({e["province_code"] for e in ev}),
        "by_confidence": by_conf,
        "outside_count": None if f.get("province_code") else outside_count(f),
        "incomplete_dates": [],
        "partial_dates": [],
        "notices": notices(f),
        "data_updated_at": DATA_UPDATED_AT,
    }


def timeline(f: dict) -> dict:
    ev = inside(f)
    pts = []
    for day in days(f["date_from"], f["date_to"]):
        pts.append(
            {
                "period_start": day,
                "count": sum(1 for e in ev if e["local_date"] == day),
                "status": "COMPLETE",
                "processing_level": product_label(day, f["satellite"]),
            }
        )
    return {
        "filters": filters_echo(f),
        "granularity": "daily",
        "scope": f.get("province_code") or "NATIONAL",
        "points": pts,
        "limit": 1830,
        "truncated": False,
        "notices": notices(f),
        "data_updated_at": DATA_UPDATED_AT,
    }


def ranking_rows(f: dict) -> list[dict]:
    ev = inside(f)
    counts: dict[str, int] = {}
    for e in ev:
        counts[e["province_code"]] = counts.get(e["province_code"], 0) + 1
    rows = sorted(counts.items(), key=lambda kv: (-kv[1], kv[0]))
    return [
        {"rank": i + 1, "province_code": c, "province_name": ce.PROVINCE_NAME[c], "count": n}
        for i, (c, n) in enumerate(rows)
    ]


def ranking(f: dict, limit: int) -> dict:
    rows = ranking_rows(f)
    return {
        "filters": filters_echo(f),
        "items": rows[:limit],
        "limit": limit,
        "truncated": len(rows) > limit,
        "provinces_with_detections": len(rows),
        "notices": notices(f),
        "data_updated_at": DATA_UPDATED_AT,
    }


def province(f: dict, code: str) -> dict:
    g = dict(f, province_code=code)
    ev = inside(g)
    rank = next((r["rank"] for r in ranking_rows(f) if r["province_code"] == code), None)
    return {
        "province": {
            "code": code,
            "name": ce.PROVINCE_NAME[code],
            "local_tz": ce.PROVINCE_ZONE[code],
        },
        "filters": filters_echo(g),
        "total_detections": len(ev),
        "by_confidence": {c: sum(1 for e in ev if e["confidence_raw"] == c) for c in CONF},
        "rank": rank,
        "incomplete_dates": [],
        "partial_dates": [],
        "notices": notices(g),
        "data_updated_at": DATA_UPDATED_AT,
    }


def detections(f: dict, limit: int) -> dict:
    ev = inside(f)
    # SEM-12 / KEP-05: frp menurun, acq_datetime_utc menurun, detection_id menaik.
    ev.sort(key=lambda e: e["detection_id"])
    ev.sort(key=lambda e: e["acq_datetime_utc"], reverse=True)
    ev.sort(key=lambda e: e["frp"], reverse=True)
    keep = ev[:limit]
    # Field yang sama untuk semua titik (provinsi, zona, versi batas) ada di tingkat koleksi; field yang bisa
    # diturunkan (source_id, confidence_class, detection_id = Feature.id) tidak diulang (NFR-07).
    props = [
        "acq_datetime_utc",
        "local_date",
        "satellite",
        "processing_level",
        "version_raw",
        "confidence_raw",
        "frp",
        "daynight",
        "type",
        "dq_flags",
    ]
    return {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "id": e["detection_id"],
                "geometry": {"type": "Point", "coordinates": [e["longitude"], e["latitude"]]},
                "properties": {k: e[k] for k in props},
            }
            for e in keep
        ],
        "province": {
            "code": f["province_code"],
            "name": ce.PROVINCE_NAME[f["province_code"]],
            "local_tz": ce.PROVINCE_ZONE[f["province_code"]],
        },
        "boundary_version": EVENTS[0]["boundary_version"],
        "filters": filters_echo(f),
        "limit": limit,
        "truncated": len(ev) > limit,
        "returned_count": len(keep),
        "total_count": len(ev),
        "ordering": ["frp desc", "acq_datetime_utc desc", "detection_id asc"],
        "notices": notices(f),
        "data_updated_at": DATA_UPDATED_AT,
    }


def frp_distribution(f: dict) -> dict:
    ev = inside(f)
    bins = []
    for code, lo, hi in FRP_BINS:
        n = sum(1 for e in ev if e["frp"] >= lo and (hi is None or e["frp"] < hi))
        bins.append({"bin": code, "lower_mw": lo, "upper_mw": hi, "count": n})
    return {
        "filters": filters_echo(f),
        "unit": "MW",
        "bins": bins,
        "total_detections": len(ev),
        "notices": notices(f),
        "data_updated_at": DATA_UPDATED_AT,
    }


def meta() -> dict:
    ins = [e for e in EVENTS if e["region_status"] == "INSIDE"]
    latest = {
        s: max((e["acq_datetime_utc"] for e in EVENTS if e["satellite"] == s), default=None)
        for s in ("N20", "N21")
    }
    return {
        "provinces": [
            {"code": c, "name": n, "local_tz": ce.PROVINCE_ZONE[c]}
            for c, n in sorted(ce.PROVINCE_NAME.items())
        ],
        "data_range": {
            "min_date": min(e["local_date"] for e in ins),
            "max_date": max(e["local_date"] for e in ins),
        },
        "satellites": [
            {
                "satellite": s,
                "name": {"N20": "NOAA-20", "N21": "NOAA-21"}[s],
                "available_from": SAT_FROM[s],
                "sp_end_date": SP_END[s],
                "latest_acq_datetime_utc": latest[s],
            }
            for s in ("N20", "N21")
        ],
        "boundary_version": EVENTS[0]["boundary_version"],
        "defaults": {"satellite": ["N20"], "confidence": ["l", "n", "h"], "period_days": 30},
        "limits": {
            "detections_default": 2000,
            "detections_max": 5000,
            "detections_max_days": 7,
            "timeline_daily_max_days": 1830,
            "timeline_monthly_max_months": 60,
            "ranking_max": 38,
            "pipeline_runs_max": 100,
        },
        "frp_bins": [{"bin": c, "lower_mw": lo, "upper_mw": hi} for c, lo, hi in FRP_BINS],
        "incomplete_dates": [],
        "data_updated_at": DATA_UPDATED_AT,
    }


def build() -> dict[str, dict]:
    p93 = dict(BASE, province_code="93", date_to="2026-08-02")
    return {
        "meta": meta(),
        "summary": summary(BASE),
        "summary-province": summary(dict(BASE, province_code="93")),
        "timeline": timeline(BASE),
        "ranking": ranking(BASE, 3),
        "province": province(BASE, "93"),
        "detections": detections(p93, 3),
        "frp-distribution": frp_distribution(BASE),
    }


SUMMARIES = {
    "meta": "Fixture 26 sampel canonical: 38 provinsi, rentang dan satelit",
    "summary": "Nasional, N20, semua confidence, 2026-08-01..07",
    "summary-province": "Papua Selatan (93), filter sama",
    "timeline": "Harian nasional; 2026-08-01 = MIXED (UTC 07-31 masih SP)",
    "ranking": "Top-3, imbang diputus kode provinsi",
    "province": "Papua Selatan (93) dengan peringkat",
    "detections": "Papua Selatan, 2026-08-01..02, limit 3 -> truncated",
    "frp-distribution": "8 bin tetap (B-P3-001 §4.5)",
}


def render_block() -> str:
    lines = [BEGIN]
    for name, body in build().items():
        lines.append(f"    {name}:")
        lines.append(f"      summary: {json.dumps(SUMMARIES[name], ensure_ascii=False)}")
        lines.append("      value:")
        dumped = json.dumps(body, ensure_ascii=False, indent=2).splitlines()
        lines.extend("        " + ln for ln in dumped)
    lines.append(END)
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--check", action="store_true", help="hanya bandingkan; exit 1 bila berbeda")
    args = ap.parse_args(argv)
    text = OPENAPI.read_text(encoding="utf-8")
    start, end = text.index(BEGIN), text.index(END) + len(END)
    current, wanted = text[start:end], render_block()
    if args.check:
        ok = current == wanted
        print(("OK  " if ok else "BEDA") + f" contoh di {OPENAPI.relative_to(ROOT).as_posix()}")
        return 0 if ok else 1
    OPENAPI.write_text(text[:start] + wanted + text[end:], encoding="utf-8", newline="\n")
    print(f"tulis {len(SUMMARIES)} contoh ke {OPENAPI.relative_to(ROOT).as_posix()}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
