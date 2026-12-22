"""Default unit tests cannot load weights, invoke MLX or download a snapshot."""
import sys
import types
from unittest.mock import Mock

import pytest


@pytest.fixture(autouse=True)
def isolate_engine(monkeypatch, tmp_path):
    monkeypatch.setenv("HF_HUB_OFFLINE", "1")
    monkeypatch.setenv("HF_HUB_DISABLE_TELEMETRY", "1")
    monkeypatch.setenv("HF_HOME", str(tmp_path / "hub"))
    import huggingface_hub
    import huggingface_hub.constants
    monkeypatch.setattr(huggingface_hub.constants, "HF_HUB_CACHE", str(tmp_path / "hub" / "cache"))

    def disabled(*args, **kwargs):
        pytest.fail("A unit test tried to use a real model or download")

    monkeypatch.setattr(huggingface_hub, "snapshot_download", disabled)
    mlx = types.ModuleType("mlx")
    mlx.core = types.ModuleType("mlx.core")
    mlx.core.set_cache_limit = Mock()
    mlx.core.device_info = Mock(return_value={"max_recommended_working_set_size": 1024, "memory_size": 2048})
    mlx.core.set_wired_limit = Mock(return_value=0)
    mlx.core.clear_cache = Mock()
    language = types.ModuleType("mlx_lm")
    language.load = language.stream_generate = disabled
    for module in (mlx, mlx.core, language):
        monkeypatch.setitem(sys.modules, module.__name__, module)
