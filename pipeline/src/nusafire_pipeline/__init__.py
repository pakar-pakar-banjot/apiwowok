"""NusaFire ETL pipeline (Role A, R1).

Stages follow docs/03-specs/data/03-etl-spec.md §3. S1-S3 live in the source adapter (sources/), S4-S8 do not
know where a file came from (OQ-28). Implementation is A-P5; this package is the A-P4-001 skeleton.
"""

# Stage -> module that implements it (03-etl-spec §3).
STAGES = {
    "S1": "nusafire_pipeline.sources.firms",  # plan requests
    "S2": "nusafire_pipeline.sources.firms",  # fetch into raw zone (raw_zone.py writes files + manifest)
    "S3": "nusafire_pipeline.sources.firms",  # validate file (header, version, satellite)
    "S4": "nusafire_pipeline.transform",  # row -> canonical event or rejection
    "S5": "nusafire_pipeline.dedup",  # one event per detection_id
    "S6": "nusafire_pipeline.region",  # INSIDE / OUTSIDE
    "S7": "nusafire_pipeline.load",  # R2 writer calls
    "S8": "nusafire_pipeline.runlog",  # run log + checkpoint
}
