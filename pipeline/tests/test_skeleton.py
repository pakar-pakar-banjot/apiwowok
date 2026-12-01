import importlib

import nusafire_pipeline


def test_every_stage_module_imports():
    assert sorted(nusafire_pipeline.STAGES) == [f"S{i}" for i in range(1, 9)]
    for module in set(nusafire_pipeline.STAGES.values()):
        importlib.import_module(module)
