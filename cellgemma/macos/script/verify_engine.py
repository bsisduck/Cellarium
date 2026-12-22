"""Exercise the packaged pipe and shutdown without loading a model by default."""
import argparse
import json
import os
from pathlib import Path
import queue
import subprocess
import threading
import time
import tempfile

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("engine", type=Path)
parser.add_argument("--model", type=Path)
parser.add_argument("--real-model", action="store_true", help="Opt in to a real download, model load and inference")
parser.add_argument("--report", type=Path, required=True)
args = parser.parse_args()
if args.model and not args.real_model:
    parser.error("--model requires --real-model")
env = {**os.environ, "HF_HUB_DISABLE_TELEMETRY": "1", "TOKENIZERS_PARALLELISM": "false"}
if not args.real_model:
    isolated = tempfile.TemporaryDirectory()
    env.pop("CELLGEMMA_MODEL_PATH", None)
    env.update(HF_HUB_OFFLINE="1", HF_HOME=isolated.name, HF_HUB_CACHE=isolated.name)
if args.model:
    env["CELLGEMMA_MODEL_PATH"] = str(args.model.resolve())
args.report.parent.mkdir(parents=True, exist_ok=True)
messages = queue.Queue()
with args.report.with_suffix(".stderr.log").open("w") as log:
    child = subprocess.Popen([str(args.engine.resolve())], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                             stderr=log, text=True, env=env)
    def read():
        for line in child.stdout:
            try:
                messages.put(json.loads(line))
            except json.JSONDecodeError:
                messages.put({"type": "error", "message": "Non-JSON on protocol: " + line[:200]})
        messages.put({"type": "error", "message": "Engine closed before completion"})
    threading.Thread(target=read, daemon=True).start()
    def send(action, **fields):
        child.stdin.write(json.dumps({"action": action, **fields}) + "\n")
        child.stdin.flush()
    def wait(action):
        deadline = time.monotonic() + 180
        previous = None
        while time.monotonic() < deadline:
            message = messages.get(timeout=max(1, deadline-time.monotonic()))
            if message.get("type") == "error":
                raise RuntimeError(message["message"])
            job = message.get("job") or {}
            if job.get("action") != action:
                continue
            if job.get("message") != previous:
                previous = job.get("message")
                print(f"{action}: {previous}", flush=True)
            if job.get("status") == "error":
                raise RuntimeError(job["message"])
            if job.get("status") == "done":
                return message
        raise TimeoutError(action)
    try:
        send("prepare")
        initial = wait("prepare")
        assert initial["version"] == 2 and initial["model"] == "not_loaded"
        report = {"version": initial["version"], "real_prediction": False}
        if args.real_model:
            send("load")
            loaded = wait("load")
            assert loaded["model"] == "ready"
            print("Packaged engine loaded CellGemma", flush=True)
            send("predict", payload={"kind":"drug", "dataset":"tahoe", "cell_index":0,
                 "perturbation":"Treatment with bortezomib, a proteasome inhibitor.",
                 "max_tokens":64, "temperature":0.7, "seed":42})
            result = wait("predict")["job"]["result"]
            assert result["mode"] == "model" and result["tokens"] > 0 and len(result["rows"]) > 10000
            assert any(row.get("residual_rank") for row in result["rows"])
            assert result["schema_version"] == 2 and result["kind"] == "drug"
            assert all("residual" in row for row in result["rows"])
            report.update({key: result[key] for key in ("mode", "tokens", "seconds", "dataset", "truncated")})
            report.update(rows=len(result["rows"]), real_prediction=True)
            send("unload")
            assert wait("unload")["model"] == "not_loaded"
        else:
            assert initial["cached"] is False and initial["cached_bytes"] == 0
            send("predict", payload={"kind": "drug", "dataset": "k562", "perturbation": "fictional-input"})
            while True:
                response = messages.get(timeout=15)
                if response["type"] == "error":
                    assert "Tahoe" in response["message"] and "fictional-input" not in response["message"]
                    break
                assert response["model"] == "not_loaded"
            report.update(empty_cache=True, invalid_selection_rejected=True)
        send("quit")
        child.wait(timeout=10)
        assert child.returncode == 0
        report["clean_shutdown"] = True
        args.report.write_text(json.dumps(report, indent=2) + "\n")
        print(json.dumps(report, indent=2))
    finally:
        if child.poll() is None:
            child.kill()
            child.wait()
