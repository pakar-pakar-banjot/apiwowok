"""A-P5-008: idempotency harness (03-etl-spec §10; NFR-15, NFR-31; charter O-E1).

Acceptance criterion: the harness fails when two runs differ, and passes on the current code.

What one harness execution does: every unit of a raw zone goes through the stages that exist today, S2 (read
from the raw zone: 0 transactions, FIRMS is never called) -> S3 -> S4 -> S5 -> S6, and the result is put in an
in-memory model of the R2 writer (upsert by ``detection_id``, OUTSIDE counts replaced per file window). The
measures of §10 are then taken from that model and from the run counts:

| Measure    | §10  | What is compared |
|------------|------|------------------|
| I-1        | I-1  | event count per ``(satellite, source_acq_date_utc)`` in the store |
| I-2        | I-2  | SHA-256 over canonical JSON lines (``sort_keys``, ``CONTENT_FIELDS`` only) sorted by detection_id |
| I-5        | I-5  | ``(rows_read, events_loaded, outside_count, rejected_by_reason, duplicate_rows)`` per file sha256 |
| OUTSIDE    | -    | the ``upsert_outside_counts`` values S6 produces (03-etl-spec §13), after replacement per window |
| REJECTED   | -    | rejected rows per file sha256 as read back from the rejected store, without ``run_id`` |
| RAW_ZONE   | -    | sha256 of every raw file and of the manifest: the pipeline never rewrites the raw zone (§6) |

I-3 (aggregates) and I-4 (coverage) come from S7, and scenario (c) of §10 kills the process in S7. S7 and S8
are not implemented yet (``load.py`` and ``runlog.py`` are empty; A-P5-006/007 with the R2 writer of B-P5-002).
The harness is built so those measures are added as new fields of ``Measures`` when S7 exists. Until then,
scenario (c) is approximated by an interrupted run followed by a full re-run on the same store.

Load fields (``source_file``, ``fetched_at_utc``, ``ingest_run_id``, ...) are not compared: they may differ
between two loads of the same detection (CE-04). Each harness run uses its own run IDs on purpose, so a
measure that accidentally depended on the run would show up as a difference.
"""

import csv
import hashlib
import json
import os
import random
import shutil
from collections import Counter
from collections.abc import Callable, Iterable, Sequence
from dataclasses import dataclass, field, fields, replace
from datetime import UTC, date, datetime, timedelta
from pathlib import Path

import nusafire_pipeline.dedup as dedup
import nusafire_pipeline.region as region
import nusafire_pipeline.transform as transform
import pytest
from nusafire_pipeline import canonical_event as ce
from nusafire_pipeline.raw_zone import RawZone, sha256_hex
from nusafire_pipeline.sources.base import FetchRequest
from nusafire_pipeline.sources.firms import FirmsAdapter, HttpResponse
from nusafire_pipeline.validate import SP_HEADER, RejectedStore
from nusafire_pipeline.validate.rows import RegionLookup

FIX = Path(__file__).parent / "fixtures"
REPO = Path(__file__).resolve().parents[2]
SEED = 20261210
SHUFFLES = 20
KALSEL = ("63", "Kalimantan Selatan", 1)

with open(FIX / "cases.csv", encoding="utf-8", newline="") as _fh:
    CASES = list(csv.DictReader(_fh))


# --- sample raw zone ---------------------------------------------------------------------------------------


@dataclass(frozen=True)
class Unit:
    """One backfill unit of the sample: a request and the content of its raw file."""

    request: FetchRequest
    content: bytes
    fetched_at: datetime


def _request_of(source_file: str) -> FetchRequest:
    """``VIIRS_NOAA20_SP/2023-01-01_5d.csv`` -> the request of that unit."""
    source_id, name = source_file.split("/")
    start, days = name.removesuffix("d.csv").split("_")
    return FetchRequest(source_id, date.fromisoformat(start), int(days))


def _utc(text: str) -> datetime:
    return datetime.fromisoformat(text.replace("Z", "+00:00"))


def real_units() -> list[Unit]:
    """The 7 real FIRMS fixture files (26 rows, fixtures/README.md), each as the unit it was fetched for."""
    fetched = {case["source_file"]: _utc(case["fetched_at_utc"]) for case in CASES}
    units = []
    for path in sorted((FIX / "firms").rglob("*.csv")):
        source_file = path.relative_to(FIX / "firms").as_posix()
        units.append(Unit(_request_of(source_file), path.read_bytes(), fetched[source_file]))
    return units


def real_regions() -> dict[tuple[float, float], tuple[str, str, int] | None]:
    """Province of every fixture row from cases.csv (computed against the full BIG snapshot; not committed)."""
    table: dict[tuple[float, float], tuple[str, str, int] | None] = {}
    for case in CASES:
        with open(FIX / case["fixture_file"], encoding="utf-8", newline="") as fh:
            for line_no, row in enumerate(csv.DictReader(fh), start=2):
                if line_no == int(case["fixture_line"]):
                    key = (float(row["latitude"]), float(row["longitude"]))
                    table[key] = None
                    if case["province_code"]:
                        table[key] = (
                            case["province_code"],
                            case["province_name"],
                            int(case["n_polygon_hits"]),
                        )
    return table


# Made-up unit (no real file exists for it) that exercises what the real rows do not: DQ-08 duplicates with
# and without conflict, a duplicate OUTSIDE event, a night pass across the local date, and three rejections.
SYN_SOURCE_FILE = "VIIRS_NOAA20_SP/2023-02-01_5d.csv"
SYN_A = "-2.88674,116.2264,327.42,0.34,0.56,2023-02-01,508,N20,VIIRS,n,2,271.36,1.66,D,0"
SYN_LINES = (
    SYN_A,  # line 2: A, kept (highest frp)
    SYN_A.replace(",508,", ",0508,"),  # 3: exact copy of A (padded time) -> duplicate, no conflict
    SYN_A.replace(",1.66,", ",1.50,"),  # 4: A with a lower frp -> duplicate and conflict
    "-3.1,115.5,331.0,0.4,0.4,2023-02-02,1730,N20,VIIRS,h,2,280.1,5.5,N,0",  # 5: B, WITA night -> 02-03
    "-5.5,110.25,330.1,0.4,0.4,2023-02-03,1730,N20,VIIRS,h,2,290.5,3.2,N,3",  # 6: C, sea (OUTSIDE)
    "-5.5,110.25,330.1,0.4,0.4,2023-02-03,1730,N20,VIIRS,h,2,290.5,3.2,N,3",  # 7: copy of C
    "-5.6,110.3,320.0,0.4,0.4,2023-02-04,600,N20,VIIRS,l,2,280.0,0.9,D,0",  # 8: D, sea, vegetation
    SYN_A.replace(",1.66,", ",abc,"),  # 9: NON_NUMERIC
    SYN_A.replace("2023-02-01", "2023-02-06"),  # 10: OUT_OF_WINDOW
    "-2.88674,116.2264,327.42,0.34,0.56,2023-02-0",  # 11: cut-off last line -> MISSING_FIELD
)
SYN_REGIONS = {
    (-2.88674, 116.2264): KALSEL,
    (-3.1, 115.5): KALSEL,
    (-5.5, 110.25): None,
    (-5.6, 110.3): None,
}


def synthetic_unit() -> Unit:
    content = "".join(line + "\n" for line in (",".join(SP_HEADER), *SYN_LINES)).encode()
    return Unit(_request_of(SYN_SOURCE_FILE), content, datetime(2026, 12, 10, 1, 2, 3, tzinfo=UTC))


def sample_units() -> list[Unit]:
    return [*real_units(), synthetic_unit()]


def table_lookup(*tables: dict) -> RegionLookup:
    """S6 lookup from fixed tables. A point in no table is a harness bug, never a silent OUTSIDE."""
    merged: dict = {}
    for table in tables:
        merged.update(table)

    def locate(latitude: float, longitude: float):
        try:
            return merged[(latitude, longitude)]
        except KeyError:
            raise AssertionError(f"no region for test point {latitude},{longitude}") from None

    return locate


def sample_lookup() -> RegionLookup:
    return table_lookup(real_regions(), SYN_REGIONS)


def seed_raw_zone(data_dir: Path, units: Iterable[Unit]) -> RawZone:
    """Stores the units in a new raw zone the way S2 does (file + manifest row)."""
    raw_zone = RawZone(data_dir)
    for unit in units:
        req = unit.request
        raw_zone.store(
            raw_zone.unit_path(req.source_id, req.start, req.days),
            unit.content,
            source_id=req.source_id,
            start=req.start,
            days=req.days,
            http_status=200,
            fetched_at=unit.fetched_at,
        )
    return raw_zone


def no_firms(url: str, timeout: float) -> HttpResponse:
    raise AssertionError("the harness must not call FIRMS: every unit is read from the raw zone")


# --- writer model ------------------------------------------------------------------------------------------


@dataclass(frozen=True)
class RunCounts:
    """The run log counts of one file (§8). I-5 compares the first five; the rest are kept for messages."""

    rows_read: int
    events_loaded: int
    outside_count: int
    rejected_by_reason: tuple[tuple[str, int], ...]
    duplicate_rows: int
    duplicate_conflicts: int
    rejected_count: int

    def i5(self) -> tuple:
        return (
            self.rows_read,
            self.events_loaded,
            self.outside_count,
            self.rejected_by_reason,
            self.duplicate_rows,
        )


@dataclass
class Store:
    """In-memory model of what the R2 writer keeps (03-etl-spec §3 S7, §13). Survives a "crash" of a run.

    - ``upsert_events``: one row per ``detection_id``; a later write replaces the earlier one.
    - ``upsert_outside_counts``: for every UTC date of the file window and the file's satellite, the
      records of that file replace whatever was there (a combination with 0 disappears).
    """

    events: dict[str, dict] = field(default_factory=dict)
    outside: dict[tuple[str, str, str], tuple[int, int]] = field(default_factory=dict)
    run_counts: dict[str, RunCounts] = field(default_factory=dict)  # per source file sha256
    rejected: dict[str, tuple] = field(default_factory=dict)  # per source file sha256
    run_ids: list[str] = field(default_factory=list)

    def upsert_events(self, events: Iterable[dict]) -> None:
        for event in events:
            self.events[event["detection_id"]] = dict(event)

    def upsert_outside_counts(self, request: FetchRequest, records: Sequence[dict]) -> None:
        satellite = ce.SOURCES[request.source_id][0]
        window = {(request.start + timedelta(days=i)).isoformat() for i in range(request.days)}
        for key in [k for k in self.outside if k[1] == satellite and k[0] in window]:
            del self.outside[key]
        for record in records:
            if record["satellite"] != satellite or record["source_acq_date_utc"] not in window:
                raise AssertionError(f"OUTSIDE record outside its file window: {record}")
            key = (record["source_acq_date_utc"], record["satellite"], record["confidence_raw"])
            self.outside[key] = (record["outside_count"], record["veg_outside_count"])

    def record(self, sha256: str, counts: RunCounts, rejected: tuple) -> None:
        """I-5 holds inside one execution too: the same file must always give the same counts and rows."""
        for name, table, value in (
            ("I-5", self.run_counts, counts),
            ("REJECTED", self.rejected, rejected),
        ):
            old = table.setdefault(sha256, value)
            if old != value:
                raise AssertionError(f"{name}: file {sha256[:12]} gave {value}, earlier {old}")


# --- one run -----------------------------------------------------------------------------------------------


def run_id_for(started: datetime, request: FetchRequest) -> str:
    """ETL-05: ``<started>-b-<source_id>-<DATE>-<N>d``."""
    return (
        f"{started.strftime('%Y%m%dT%H%M%SZ')}-b-{request.source_id}-"
        f"{request.start.strftime('%Y%m%d')}-{request.days}d"
    )


def run_unit(
    adapter: FirmsAdapter,
    rejected_store: RejectedStore,
    store: Store,
    request: FetchRequest,
    *,
    run_id: str,
    locate: RegionLookup,
) -> RunCounts:
    """S2 (raw zone) -> S3 -> S4 -> S5 -> S6 for one unit, then the writer model. Returns the run counts.

    Stages are called through their modules (``transform.transform_file`` ...), so a test can swap one.
    """
    raw = adapter.fetch_unit(request)  # S2
    assert (raw.fetched_from, raw.tx_cost, raw.newly_stored) == ("RAW_ZONE", 0, False)
    validated = adapter.validate(raw)  # S3
    transformed = transform.transform_file(  # S4
        validated,
        run_id=run_id,
        locate=locate,
        boundary_version=region.BOUNDARY_VERSION,
        rejected_store=rejected_store,
    )
    unique = dedup.dedup_file(transformed)  # S5
    split = region.split_by_region(unique.events)  # S6
    counts = RunCounts(
        rows_read=transformed.rows_read,
        events_loaded=len(split.inside),
        outside_count=split.outside_count,
        rejected_by_reason=tuple(transformed.rejected_by_reason.items()),
        duplicate_rows=unique.duplicate_rows,
        duplicate_conflicts=unique.duplicate_conflicts,
        rejected_count=transformed.rejected_count,
    )
    # Invariant of every SUCCESS run (§7), checked after S6 and before S7.
    accounted = (
        counts.events_loaded + counts.outside_count + counts.rejected_count + counts.duplicate_rows
    )
    assert counts.rows_read == accounted, f"ACCOUNTING_MISMATCH in {raw.source_file}: {counts}"
    store.upsert_events(split.inside)  # S7 (1), modelled
    store.upsert_outside_counts(request, split.outside_counts)  # S7 (4), modelled
    rejected = tuple(
        (row.source_file, row.line_no, row.reason_code, row.detail, row.raw_line)
        for row in rejected_store.read(run_id)
    )
    store.record(raw.sha256, counts, rejected)
    store.run_ids.append(run_id)
    return counts


def run_pipeline(
    data_dir: Path,
    requests: Sequence[FetchRequest],
    *,
    locate: RegionLookup,
    started: datetime,
    store: Store | None = None,
) -> Store:
    """Runs the units in the given order against the raw zone in ``data_dir``; one run ID per unit."""
    store = Store() if store is None else store
    adapter = FirmsAdapter(RawZone(data_dir), map_key=None, transport=no_firms)
    rejected_store = RejectedStore(data_dir)
    for i, request in enumerate(requests):
        run_id = run_id_for(started + timedelta(seconds=i), request)
        run_unit(adapter, rejected_store, store, request, run_id=run_id, locate=locate)
    return store


# --- measures ----------------------------------------------------------------------------------------------


@dataclass(frozen=True)
class Measures:
    i1: tuple[tuple[tuple[str, str], int], ...]
    i2: str
    i5: tuple[tuple[str, tuple], ...]
    outside: tuple[tuple[tuple[str, str, str], tuple[int, int]], ...]
    rejected: tuple[tuple[str, tuple], ...]
    raw_zone: tuple[tuple[str, str], ...]


MEASURE_NAMES = {
    "i1": "I-1",
    "i2": "I-2",
    "i5": "I-5",
    "outside": "OUTSIDE",
    "rejected": "REJECTED",
    "raw_zone": "RAW_ZONE",
}


def content_checksum(events: Iterable[dict]) -> str:
    """I-2: SHA-256 over one canonical JSON line per event (CONTENT_FIELDS only), sorted by detection_id."""
    lines = sorted(
        json.dumps(
            {name: event[name] for name in ce.CONTENT_FIELDS},
            sort_keys=True,
            separators=(",", ":"),
            ensure_ascii=True,
            allow_nan=False,
        )
        for event in events
    )
    return hashlib.sha256("\n".join(lines).encode("ascii")).hexdigest()


def raw_zone_state(data_dir: Path) -> tuple[tuple[str, str], ...]:
    firms = RawZone(data_dir).firms_dir
    return tuple(
        sorted(
            (path.relative_to(firms).as_posix(), sha256_hex(path.read_bytes()))
            for path in firms.rglob("*")
            if path.is_file()
        )
    )


def measure(store: Store, data_dir: Path) -> Measures:
    per_day = Counter(
        (event["satellite"], event["source_acq_date_utc"]) for event in store.events.values()
    )
    return Measures(
        i1=tuple(sorted(per_day.items())),
        i2=content_checksum(store.events.values()),
        i5=tuple(sorted((sha, counts.i5()) for sha, counts in store.run_counts.items())),
        outside=tuple(sorted(store.outside.items())),
        rejected=tuple(sorted(store.rejected.items())),
        raw_zone=raw_zone_state(data_dir),
    )


def differences(first: Measures, second: Measures) -> list[str]:
    """Names of the measures that differ, in the order of the table above. Empty = idempotent."""
    return [
        MEASURE_NAMES[f.name]
        for f in fields(Measures)
        if getattr(first, f.name) != getattr(second, f.name)
    ]


def assert_identical(first: Measures, second: Measures) -> None:
    """The harness verdict: passes only with 0 differences in every measure (§10: "Lulus = selisih 0")."""
    diff = differences(first, second)
    if diff:
        details = "; ".join(
            f"{MEASURE_NAMES[f.name]}: {getattr(first, f.name)!r} != {getattr(second, f.name)!r}"
            for f in fields(Measures)
            if MEASURE_NAMES[f.name] in diff
        )
        raise AssertionError(f"runs differ in {', '.join(diff)} ({details[:2000]})")


# --- fixtures ----------------------------------------------------------------------------------------------

T0 = datetime(2026, 12, 10, 8, 0, 0, tzinfo=UTC)


@pytest.fixture
def units() -> list[Unit]:
    return sample_units()


@pytest.fixture
def requests_(units) -> list[FetchRequest]:
    return [unit.request for unit in units]


@pytest.fixture
def data_dir(tmp_path, units) -> Path:
    seed_raw_zone(tmp_path / "data", units)
    return tmp_path / "data"


@pytest.fixture
def locate() -> RegionLookup:
    return sample_lookup()


@pytest.fixture
def harness(data_dir, requests_, locate) -> Callable[..., tuple[Store, Measures]]:
    """One harness execution: a fresh store, all units, the measures. ``n`` makes the run IDs distinct."""

    def execute(
        n: int, order: Sequence[FetchRequest] | None = None, directory: Path | None = None
    ) -> tuple[Store, Measures]:
        directory = data_dir if directory is None else directory
        store = run_pipeline(
            directory,
            requests_ if order is None else order,
            locate=locate,
            started=T0 + timedelta(hours=n),
        )
        return store, measure(store, directory)

    return execute


# --- the sample is a real test ----------------------------------------------------------------------------


def test_sample_exercises_every_measure(harness, units):
    """A harness over data without duplicates, rejections or OUTSIDE would compare zeros. This one does not."""
    store, measures = harness(1)
    counts = {sha: store.run_counts[sha] for sha in store.run_counts}
    assert len(counts) == len(units) == 8
    real_rows = sum(len(unit.content.splitlines()) - 1 for unit in real_units())
    real_outside = sum(1 for case in CASES if not case["province_code"])
    syn = counts[sha256_hex(synthetic_unit().content)]
    real = [c for sha, c in counts.items() if sha != sha256_hex(synthetic_unit().content)]

    # Real rows: 26 cases, all accepted, no duplicates (fixtures/README.md).
    assert sum(c.rows_read for c in real) == real_rows == len(CASES) == 26
    assert sum(c.outside_count for c in real) == real_outside > 0
    assert sum(c.events_loaded for c in real) == len(CASES) - real_outside
    assert sum(c.rejected_count + c.duplicate_rows for c in real) == 0
    # Synthetic unit: 10 rows = 2 loaded (A, B) + 2 OUTSIDE (C, D) + 3 rejected + 3 duplicates (1 conflict).
    assert syn == RunCounts(
        rows_read=10,
        events_loaded=2,
        outside_count=2,
        rejected_by_reason=(("MISSING_FIELD", 1), ("NON_NUMERIC", 1), ("OUT_OF_WINDOW", 1)),
        duplicate_rows=3,
        duplicate_conflicts=1,
        rejected_count=3,
    )
    assert len(store.events) == len(CASES) - real_outside + 2
    assert dict(measures.outside)[("2023-02-03", "N20", "h")] == (1, 0)  # C counted once, type 3
    assert dict(measures.outside)[("2023-02-04", "N20", "l")] == (1, 1)  # D, vegetation
    assert sum(n for _key, n in measures.i1) == len(store.events)


# --- §10 scenarios: the current code passes ----------------------------------------------------------------


def test_a_two_runs_give_identical_measures(harness):
    """§10 (a): load the sample twice and compare."""
    first_store, first = harness(1)
    second_store, second = harness(2)
    assert set(first_store.run_ids).isdisjoint(
        second_store.run_ids
    )  # different runs, not one run twice
    assert_identical(first, second)


def test_a_second_run_into_the_same_store_changes_nothing(harness, data_dir, requests_, locate):
    """Re-running into the store that already holds the first run (the real re-run): measures unchanged."""
    store, first = harness(1)
    run_pipeline(data_dir, requests_, locate=locate, started=T0 + timedelta(hours=2), store=store)
    assert len(store.run_ids) == 2 * len(requests_)
    assert_identical(first, measure(store, data_dir))


def test_b_shuffled_unit_order_gives_identical_measures(harness, requests_):
    """§10 (b): any order of backfill units. Seeds are fixed, so every run checks the same orders."""
    _store, baseline = harness(0)
    rng = random.Random(SEED)
    for n in range(1, SHUFFLES + 1):
        order = list(requests_)
        rng.shuffle(order)
        _store, shuffled = harness(n, order)
        assert_identical(baseline, shuffled)


@pytest.mark.parametrize("done", range(0, 8))
def test_c_interrupted_run_then_rerun_gives_identical_measures(
    harness, data_dir, requests_, locate, done
):
    """Approximation of §10 (c) until S7 exists: a run stops after ``done`` units (their writes stay in the
    store, the checkpoint did not move), then the whole backfill runs again into that store."""
    _store, clean = harness(0)
    store = run_pipeline(data_dir, requests_[:done], locate=locate, started=T0 + timedelta(hours=1))
    run_pipeline(data_dir, requests_, locate=locate, started=T0 + timedelta(hours=2), store=store)
    assert_identical(clean, measure(store, data_dir))


def test_d_without_local_state_gives_identical_measures(harness, data_dir):
    """§10 (d): delete everything but the raw zone (today: the rejected store; later state/ and runs/), then
    run again. Also on a copy of the raw zone in another directory, as when it is moved to another machine."""
    _store, first = harness(1)
    removed = [p.name for p in data_dir.iterdir() if p.name != "firms"]
    assert removed == ["rejected"]  # the synthetic unit wrote its rejected rows there
    for name in removed:
        shutil.rmtree(data_dir / name)
    _store, again = harness(2)
    assert_identical(first, again)

    moved = data_dir.parent / "moved" / "data"
    shutil.copytree(data_dir / "firms", moved / "firms")
    _store, elsewhere = harness(3, directory=moved)
    assert_identical(first, elsewhere)


# --- the harness fails when runs differ ---------------------------------------------------------------------


@pytest.mark.parametrize("name", [f.name for f in fields(Measures)])
def test_any_difference_in_any_measure_fails_the_harness(harness, name):
    _store, measures = harness(1)
    value = getattr(measures, name)
    changed = replace(measures, **{name: value[:-1] if isinstance(value, tuple) else value[::-1]})
    assert value and changed != measures
    assert differences(measures, changed) == [MEASURE_NAMES[name]]
    with pytest.raises(AssertionError, match=f"runs differ in {MEASURE_NAMES[name]}"):
        assert_identical(measures, changed)


def _drop_last_event(result):
    """S5 loses the last INSIDE event of a file but counts it as a duplicate, so the §7 invariant still
    holds: a bug the accounting check alone would not catch."""
    inside = [i for i, event in enumerate(result.events) if event["region_status"] == "INSIDE"]
    if not inside:
        return result
    keep = [i for i in range(len(result.events)) if i != inside[-1]]
    return replace(
        result,
        events=tuple(result.events[i] for i in keep),
        line_nos=tuple(result.line_nos[i] for i in keep),
        duplicate_rows=result.duplicate_rows + 1,
    )


def _change_frp(result):
    events = tuple({**event, "frp": event["frp"] + 0.01} for event in result.events)
    return replace(result, events=events)


def _count_outside_twice(result):
    """S6 counts every OUTSIDE event twice. The §7 invariant catches this one before any write."""
    records = [{**r, "outside_count": 2 * r["outside_count"]} for r in result.outside_counts]
    return replace(result, outside_counts=records)


def _veg_from_every_type(result):
    """S6 forgets the vegetation filter of ``veg_outside_count``. Not part of the §7 invariant."""
    records = [{**r, "veg_outside_count": r["outside_count"]} for r in result.outside_counts]
    return replace(result, outside_counts=records)


@pytest.mark.parametrize(
    ("module", "stage", "mutate", "expected"),
    [
        # S5 keeps one event fewer: counts, store and checksum all change.
        (dedup, "dedup_file", _drop_last_event, ["I-1", "I-2", "I-5"]),
        # S4 content depends on the run (e.g. a clock or a float accident): only the checksum sees it.
        (transform, "transform_file", _change_frp, ["I-2"]),
        # S6 loses the vegetation filter: only the OUTSIDE values change.
        (region, "split_by_region", _veg_from_every_type, ["OUTSIDE"]),
    ],
    ids=["S5-drops-an-event", "S4-content-drift", "S6-veg-filter-lost"],
)
def test_a_stage_that_is_not_deterministic_fails_the_harness(
    harness, monkeypatch, module, stage, mutate, expected
):
    """End to end: the same raw zone, a stage that behaves differently in the second run -> the harness
    reports exactly the measures a real bug of that kind would change, and fails."""
    original = getattr(module, stage)
    seen: list[int] = []

    def changed(*args, **kwargs):
        result = original(*args, **kwargs)
        return mutate(result) if seen else result

    monkeypatch.setattr(module, stage, changed)
    _store, first = harness(1)
    seen.append(1)
    _store, second = harness(2)
    assert differences(first, second) == expected
    with pytest.raises(AssertionError, match="runs differ"):
        assert_identical(first, second)


def test_a_file_that_gives_other_counts_on_a_rerun_fails_inside_one_execution(
    data_dir, requests_, locate, monkeypatch
):
    """I-5 per sha256 is also checked when one execution processes a file twice (interrupted run)."""
    synthetic = requests_[-1:]
    store = run_pipeline(data_dir, synthetic, locate=locate, started=T0)
    original = dedup.dedup_file
    monkeypatch.setattr(dedup, "dedup_file", lambda result: _drop_last_event(original(result)))
    with pytest.raises(AssertionError, match="I-5: file"):
        run_pipeline(
            data_dir, synthetic, locate=locate, started=T0 + timedelta(hours=1), store=store
        )


def test_a_run_that_breaks_the_accounting_invariant_fails_the_harness(
    data_dir, requests_, locate, monkeypatch
):
    """§7: rows_read = events_loaded + outside_count + rejected_count + duplicate_rows, before S7."""
    original = region.split_by_region
    monkeypatch.setattr(
        region, "split_by_region", lambda events: _count_outside_twice(original(events))
    )
    with pytest.raises(AssertionError, match="ACCOUNTING_MISMATCH in VIIRS_NOAA20_SP/2023-02-01"):
        run_pipeline(data_dir, requests_[-1:], locate=locate, started=T0)


def test_a_rewritten_raw_file_fails_the_harness(harness, data_dir, units):
    """The pipeline must never rewrite the raw zone (§6). If a raw file changes between runs, S2 refuses it
    (manifest sha256), so the harness cannot silently compare a different input."""
    _store, _first = harness(1)
    unit = units[-1]
    path = RawZone(data_dir).unit_path(
        unit.request.source_id, unit.request.start, unit.request.days
    )
    path.write_bytes(unit.content.replace(b",1.66,D,0", b",9.99,D,0"))
    with pytest.raises(Exception, match="differs from its manifest sha256"):
        harness(2)


# --- optional: the harness over real raw-zone units ---------------------------------------------------------

REAL_UNITS_PER_SOURCE = 2


def _real_data_dir() -> Path:
    return Path(os.environ.get("DATA_DIR", "").strip() or REPO / "data")


def test_real_raw_zone_units_are_idempotent(tmp_path):
    """The same harness over the first unit files of every source in the Phase 1 raw zone, with the real BIG
    lookup. Needs ``DATA_DIR`` (not committed); skipped in CI. Files are copied, the raw zone is not touched."""
    real_dir = _real_data_dir()
    if (
        not region.snapshot_dir(real_dir).is_dir()
        or not (real_dir / "firms" / "manifest.csv").is_file()
    ):
        pytest.skip(
            f"Phase 1 raw zone or BIG snapshot not in {real_dir} (not committed; set DATA_DIR)"
        )
    source_zone = RawZone(real_dir)
    chosen: dict[str, list] = {}
    for row in sorted(source_zone.manifest_rows(), key=lambda r: r.file):
        if row.source not in ce.SOURCES or not 1 <= row.days <= 5:
            continue
        path = source_zone.firms_dir / row.file
        if path != source_zone.unit_path(row.source, row.start, row.days) or not path.is_file():
            continue  # poll files and anything else that is not a backfill unit
        picked = chosen.setdefault(row.source, [])
        if len(picked) < REAL_UNITS_PER_SOURCE:
            request = FetchRequest(row.source, row.start, row.days)
            picked.append(Unit(request, path.read_bytes(), row.fetched_at_utc))
    units = [unit for source in sorted(chosen) for unit in chosen[source]]
    assert units, "no unit files found in the raw zone manifest"
    data_dir = tmp_path / "data"
    seed_raw_zone(data_dir, units)
    lookup = region.load_boundaries(real_dir).locate
    requests = [unit.request for unit in units]

    first = run_pipeline(data_dir, requests, locate=lookup, started=T0)
    second = run_pipeline(data_dir, requests[::-1], locate=lookup, started=T0 + timedelta(hours=1))
    print(
        f"real units={len(units)} rows_read={sum(c.rows_read for c in first.run_counts.values())} "
        f"events={len(first.events)} outside={sum(c.outside_count for c in first.run_counts.values())}"
    )
    assert_identical(measure(first, data_dir), measure(second, data_dir))
