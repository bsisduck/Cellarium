from unittest.mock import Mock

import huggingface_hub
import huggingface_hub.constants
from cellgemma.engine import runtime as module
from cellgemma.engine.runtime import Runtime, MODEL_REPO, MODEL_REVISION


def snapshot(monkeypatch, tmp_path):
    monkeypatch.setattr(huggingface_hub.constants, "HF_HUB_CACHE", str(tmp_path))
    monkeypatch.setattr(module, "MODEL_FILES", {"config.json": 2, "weights": 4})
    path = tmp_path / ("models--" + MODEL_REPO.replace("/", "--")) / "snapshots" / MODEL_REVISION
    path.mkdir(parents=True)
    return path


def test_first_launch_and_partial_snapshot_never_start_a_download(monkeypatch, tmp_path):
    path = snapshot(monkeypatch, tmp_path)
    (path / "config.json").write_text("{}")
    (path / "weights").write_bytes(b"xx")  # A snapshot can exist before a download finishes.
    download = Mock(side_effect=AssertionError("Startup must not use the network"))
    monkeypatch.setattr(huggingface_hub, "snapshot_download", download)
    engine = Runtime()
    engine.job = {}
    engine._run("prepare", None)
    assert engine.state()["cached"] is False
    assert engine.state()["model"] == "not_loaded"
    assert engine.state()["job"]["status"] == "done"
    download.assert_not_called()


def test_complete_cache_only_loads_on_explicit_request(monkeypatch, tmp_path):
    path = snapshot(monkeypatch, tmp_path)
    (path / "config.json").write_text("{}")
    (path / "weights").write_bytes(b"xxxx")
    import mlx_lm
    tokenizer = Mock()
    load = Mock(return_value=(object(), tokenizer))
    monkeypatch.setattr(mlx_lm, "load", load)
    download = Mock(side_effect=AssertionError("Offline cache load contacted the Hub"))
    monkeypatch.setattr(huggingface_hub, "snapshot_download", download)
    engine = Runtime()
    engine.job = {}
    engine._run("prepare", None)
    assert engine.state()["cached"] is True
    assert engine.state()["cached_bytes"] == 6
    assert engine.state()["model"] == "not_loaded"
    load.assert_not_called()
    engine._run("load", None)
    assert engine.state()["model"] == "ready"
    load.assert_called_once_with(str(path))
    download.assert_not_called()
    engine._run("unload", None)
    engine._run("prepare", None)
    assert engine.state()["model"] == "not_loaded"
    load.assert_called_once()


def test_failed_explicit_load_is_recoverable(monkeypatch, tmp_path):
    engine = Runtime(model_path=tmp_path)
    (tmp_path / "config.json").write_text("{}")
    import mlx_lm
    monkeypatch.setattr(mlx_lm, "load", Mock(side_effect=RuntimeError("Not enough memory")))
    engine.job = {}
    engine._run("load", None)
    assert engine.model is None
    assert engine.state()["model"] == "error"
    assert "Not enough memory" in engine.state()["job"]["message"]
    monkeypatch.setattr(mlx_lm, "load", Mock(return_value=(object(), Mock())))
    engine._run("load", None)
    assert engine.state()["model"] == "ready"


def test_download_progress_counts_completed_cache_files_once(monkeypatch, tmp_path):
    path = snapshot(monkeypatch, tmp_path)
    (path / "config.json").write_text("{}")
    monkeypatch.setattr(module, "DOWNLOAD_BYTES", 6)
    engine = Runtime()
    engine.job = {}
    import mlx_lm
    monkeypatch.setattr(mlx_lm, "load", Mock(return_value=(object(), Mock())))

    def download(*args, tqdm_class, **kwargs):
        # Hub 2.5 supplies both transfer and reconstruction bars. Only reconstruction
        # belongs in the complete-model progress count; otherwise bytes count twice.
        with tqdm_class(total=4, unit="B", desc="Downloading bytes") as transfer:
            transfer.update(4)
            transfer.refresh()
            assert engine.job["downloaded_bytes"] == 2
        with tqdm_class(total=4, unit="B", desc="Reconstructing (incomplete total...)") as progress:
            progress.update(4)
            progress.refresh()
            assert engine.job["downloaded_bytes"] == 6
        (path / "weights").write_bytes(b"xxxx")
        return str(path)

    monkeypatch.setattr(huggingface_hub, "snapshot_download", download)
    engine._run("load", None)
    assert engine.state()["model"] == "ready"
    assert engine.state()["job"]["status"] == "done"


def test_bf16_has_an_independent_cache_and_requires_every_shard(monkeypatch, tmp_path):
    monkeypatch.setattr(huggingface_hub.constants, "HF_HUB_CACHE", str(tmp_path))
    engine = Runtime(variant="bf16")
    assert engine.repo.endswith("-bf16") and engine.revision != MODEL_REVISION
    assert engine.total == sum(engine.files.values()) > 15_000_000_000
    assert len([n for n in engine.files if n.endswith("-of-00004.safetensors")]) == 4
    path = tmp_path / ("models--" + engine.repo.replace("/", "--")) / "snapshots" / engine.revision
    path.mkdir(parents=True)
    engine.files = {"shard1": 1, "shard2": 1}
    (path / "shard1").write_bytes(b"x")
    assert engine.cached_snapshot() is None
    (path / "shard2").write_bytes(b"x")
    assert engine.cached_snapshot() == path
    assert Runtime().cached_snapshot() is None


def test_low_disk_space_blocks_download_until_rechecked(monkeypatch, tmp_path):
    path = snapshot(monkeypatch, tmp_path)
    (path / "config.json").write_text("{}")
    monkeypatch.setattr(module, "DOWNLOAD_BYTES", 6)
    space = Mock(free=3)
    monkeypatch.setattr(module.shutil, "disk_usage", lambda _: space)
    runtime = Runtime()
    runtime.job = {}
    runtime._run("load", None)
    assert runtime.state()["free_bytes"] == 3
    assert runtime.state()["cached_bytes"] == 2
    assert "disk space" in runtime.job["message"]
    space.free = 20
    runtime._run("prepare", None)
    assert runtime.state()["free_bytes"] == 20
    assert runtime.job["status"] == "done"


def test_interrupt_keeps_completed_bytes_and_pause_never_loads(monkeypatch, tmp_path):
    path = snapshot(monkeypatch, tmp_path)
    monkeypatch.setattr(module, "DOWNLOAD_BYTES", 6)
    runtime = Runtime()
    runtime.job = {}

    def interrupt(*args, **kwargs):
        (path / "config.json").write_text("{}")
        runtime.cancel_event.set()
        raise InterruptedError()

    monkeypatch.setattr(huggingface_hub, "snapshot_download", interrupt)
    runtime._run("load", None)
    assert runtime.job["status"] == "cancelled"
    assert runtime.model is None and runtime.model_status == "not_loaded"
    assert runtime.state()["cached_bytes"] == 2
    assert (path / "config.json").is_file()


def test_custom_path_never_falls_back_to_download(tmp_path):
    runtime = Runtime(model_path=tmp_path)
    runtime.job = {}
    runtime._run("load", None)
    assert runtime.job["status"] == "error"
    assert "config.json" in runtime.job["message"]
    assert runtime.cached_bytes is None


def test_unreadable_cache_finishes_job_without_exposing_a_path(monkeypatch, tmp_path):
    runtime = Runtime()
    runtime.job = {}
    probe = Mock(side_effect=PermissionError(str(tmp_path / "confidential")))
    monkeypatch.setattr(runtime, "cached_snapshot", probe)
    runtime._run("prepare", None)
    assert runtime.job["status"] == "error"
    assert runtime.state()["cached"] is None
    assert "confidential" not in runtime.job["message"]
    probe.side_effect = None
    probe.return_value = None
    runtime._run("prepare", None)
    assert runtime.job["status"] == "done"
    assert runtime.cached is False


def test_retry_details_hide_signed_urls(monkeypatch):
    runtime = Runtime()
    runtime.job = {}
    monkeypatch.setattr(runtime, "cached_snapshot", lambda: None)
    failure = RuntimeError("https://example.invalid/file?signature=confidential")
    monkeypatch.setattr(runtime, "_load", Mock(side_effect=failure))
    runtime._run("load", None)
    assert runtime.job["status"] == "error"
    assert "confidential" not in runtime.job["message"]
