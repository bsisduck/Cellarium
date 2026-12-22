from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import threading
import time
import uuid
import numpy as np

from .biology import build_prompt, mean_baseline, reconstruct, ranked_genes, validate_expression
from .decoder import ExpressionDecoder
from .model_files import MODEL_FILES, BF16_FILES, DOWNLOAD_BYTES

MODEL_REPO = "bsisduck/cellgemma-e4b-mlx-4bit"
MODEL_REVISION = "41e0f131d83b6341b7911ffd1d5e9cb12960d66b"


class Runtime:
    """All Metal work stays on one worker; HTTP remains responsive during generation."""
    def __init__(self, model_path=None, revision=None, executor=None, variant="4bit"):
        if variant not in ("4bit", "bf16"):
            raise ValueError("Unknown model format")
        bf16 = variant == "bf16"
        self.repo = "bsisduck/cellgemma-e4b-mlx-bf16" if bf16 else MODEL_REPO
        self.files = BF16_FILES if bf16 else MODEL_FILES
        self.total = sum(self.files.values()) if bf16 else DOWNLOAD_BYTES
        self.model_path = model_path
        self.revision = revision or ("441409ed14ef3e6234b66c2abc8e6f65e8737979" if bf16 else MODEL_REVISION)
        self.model = self.tokenizer = self.assets = None
        self.decoders = {}
        self.pool = executor or ThreadPoolExecutor(max_workers=1, thread_name_prefix="cellgemma-metal")
        self.lock = threading.Lock()
        self.cancel_event = threading.Event()
        self.job = None
        self.model_status = "not_loaded"
        self.cached = None
        self.previous_wired_limit = None

    def state(self):
        with self.lock:
            return {"model": self.model_status, "model_repo": self.repo,
                    "cached": self.cached, "download_bytes": self.total, "job": self.job}

    def cached_snapshot(self):
        """Never contact the Hub at startup; a snapshot folder alone is not proof of completion."""
        if self.model_path:
            path = Path(self.model_path)
            return path if (path / "config.json").is_file() else None
        from huggingface_hub.constants import HF_HUB_CACHE
        path = Path(HF_HUB_CACHE) / ("models--" + self.repo.replace("/", "--")) / "snapshots" / self.revision
        try:
            return path if all((path / name).stat().st_size == size for name, size in self.files.items()) else None
        except OSError:
            return None

    def update(self, **fields):
        with self.lock:
            self.job = {**self.job, **fields}

    def start(self, action, payload=None):
        with self.lock:
            if self.job and self.job["status"] in ("queued", "running"):
                raise ValueError("An operation is already running. Wait or cancel it first.")
            if action == "predict" and self.model is None:
                raise ValueError("Load the model before running a prediction.")
            self.cancel_event.clear()
            self.job = {"id": uuid.uuid4().hex, "action": action, "status": "queued", "message": "Starting…", "tokens": 0}
            job_id = self.job["id"]
        self.pool.submit(self._run, action, payload)
        return job_id

    def _run(self, action, payload):
        try:
            self.update(status="running")
            if action in ("load", "prepare"):
                self.cached = self.cached_snapshot() is not None
                if action == "load" or self.cached:
                    self._load()
                result = None
            elif action == "unload":
                import mlx.core as mx
                self.model = self.tokenizer = None
                self.decoders = {}
                mx.clear_cache()
                if self.previous_wired_limit is not None:
                    mx.set_wired_limit(self.previous_wired_limit)
                    self.previous_wired_limit = None
                self.model_status = "not_loaded"
                result = None
            else:
                result = self._predict(payload)
            if self.cancel_event.is_set():
                self.update(status="cancelled", message="Operation cancelled. No prediction was saved.", result=None)
            else:
                message = ("Ready on this Mac" if self.model_status == "ready" else "Download the model once to get started") if action in ("load", "prepare") else "Complete"
                self.update(status="done", message=message, result=result)
        except InterruptedError:
            if action in ("load", "prepare"):
                self.model_status = "not_loaded"
            self.update(status="cancelled", message="Operation cancelled. No prediction was saved.", result=None)
        except Exception as exc:
            gpu_failure = "[METAL]" in str(exc) or isinstance(exc, MemoryError)
            if action in ("load", "prepare") or gpu_failure:
                self.model = self.tokenizer = None
                self.decoders = {}
                self.model_status = "error"
            message = str(exc)[:700]
            if gpu_failure:
                message = "The GPU could not finish this operation. Close other memory-heavy apps, then resume the model to restart its engine. " + message
            self.update(status="error", message=message, result=None)

    def _load(self):
        if self.model is not None:
            return
        self.model_status = "loading"
        if self.model_path:
            path = Path(self.model_path)
        else:
            path = self.cached_snapshot()
            if path is None:
                from huggingface_hub import snapshot_download
                from tqdm.auto import tqdm
                from huggingface_hub.constants import HF_HUB_CACHE
                runtime = self
                snapshot = Path(HF_HUB_CACHE) / ("models--" + self.repo.replace("/", "--")) / "snapshots" / self.revision
                completed_bytes = sum(size for name, size in self.files.items()
                                      if (snapshot / name).is_file() and (snapshot / name).stat().st_size == size)

                class DownloadProgress(tqdm):
                    # The pinned Hub version aggregates reconstructed bytes across its workers.
                    # Use the known complete asset size; tqdm's total grows while files start.
                    def __init__(self, *args, **kwargs):
                        self.report_bytes = kwargs.get("unit") == "B" and kwargs.get("desc", "").startswith("Reconstructing")
                        kwargs.pop("name", None)
                        kwargs["disable"] = False
                        kwargs["mininterval"] = 0.1
                        super().__init__(*args, **kwargs)

                    def display(self, *args, **kwargs):
                        if self.report_bytes:
                            runtime.update(downloaded_bytes=min(completed_bytes + int(self.n), runtime.total), total_bytes=runtime.total)

                    def update(self, n=1):
                        if runtime.cancel_event.is_set():
                            raise InterruptedError("Download paused; downloaded files are kept.")
                        return super().update(n)

                self.update(message="Downloading CellGemma. Completed files are kept if you pause.",
                            phase="download", downloaded_bytes=completed_bytes, total_bytes=runtime.total)
                path = Path(snapshot_download(self.repo, revision=self.revision,
                            allow_patterns=list(self.files), tqdm_class=DownloadProgress, max_workers=8))
                if self.cached_snapshot() is None:
                    raise ValueError("The model download is incomplete. Select Resume download to finish it.")
        self.cached = True
        if self.cancel_event.is_set():
            self.model_status = "not_loaded"
            return
        self.update(message="Preparing CellGemma from your Mac…", phase="load")
        import mlx.core as mx
        # A preloaded model must remain resident between setup and the first run.
        # Bound idle cache and residency rather than leaving several GB compressible
        # while other desktop applications compete for unified memory.
        mx.set_cache_limit(256 * 1024**2)
        info = mx.device_info()
        weight_bytes = json.loads((path / "model.safetensors.index.json").read_text())["metadata"]["total_size"] if (path / "model.safetensors.index.json").is_file() else self.total
        wired = min(int(info["max_recommended_working_set_size"]), int(info["memory_size"] * 0.75), weight_bytes + 2 * 1024**3)
        previous = mx.set_wired_limit(wired)
        if self.previous_wired_limit is None:
            self.previous_wired_limit = previous
        from mlx_lm import load
        model, tokenizer = load(str(path))
        tokenizer.add_eos_token("<turn|>")
        self.model, self.tokenizer, self.assets = model, tokenizer, path
        self.model_status = "ready"

    def _predict(self, payload):
        import mlx.core as mx
        from mlx_lm import stream_generate
        from mlx_lm.sample_utils import make_sampler
        started = time.monotonic()
        dataset = payload["dataset"]
        if dataset not in self.decoders:
            self.decoders[dataset] = ExpressionDecoder(self.assets / "decoders" / dataset)
        decoder = self.decoders[dataset]
        if payload.get("genes") is not None:
            genes, control = validate_expression(payload["genes"], payload["expression"])
            provenance = "user supplied normalized expression"
        else:
            controls = json.loads((self.assets / "controls_sample.json").read_text())[dataset]
            cell = controls["cells"][payload["cell_index"]]
            genes, control = validate_expression(controls["genes"], cell["expression"])
            provenance = f"Google sample {dataset}, cell {cell['cell_id']}"
        baseline = mean_baseline(genes, control, decoder.means)
        perturbation = payload["perturbation"]
        if payload.get("knockdown_gene"):
            symbol = payload["knockdown_gene"].upper()
            knowledge = json.loads((self.assets / "kg_sentences.json").read_text())
            if symbol not in knowledge:
                raise ValueError(f"No knowledge-graph description for {symbol}.")
            perturbation = f"Gene knockdown: {knowledge[symbol].strip()}"
        prompt = build_prompt(perturbation, genes, control, baseline)
        tokens = self.tokenizer.encode(prompt, add_special_tokens=False)
        if len(tokens) + payload["max_tokens"] > 16384:
            raise ValueError("Prompt plus output exceeds CellGemma's documented 16K context.")
        mx.random.seed(payload["seed"])
        self.update(message="Predicting ranked residual gene changes…", prompt_tokens=len(tokens))
        def prefill_progress(done, total):
            if self.cancel_event.is_set():
                raise InterruptedError("Operation cancelled during prompt processing.")
            self.update(message=f"Reading gene context… {done:,} / {total:,} tokens")
        text, last = "", None
        for response in stream_generate(self.model, self.tokenizer, prompt=tokens,
                max_tokens=payload["max_tokens"], prefill_step_size=256, prompt_progress_callback=prefill_progress,
                sampler=make_sampler(temp=payload["temperature"], top_p=0.95, top_k=64)):
            if self.cancel_event.is_set():
                return None
            text += response.text
            last = response
            if response.generation_tokens % 16 == 0:
                self.update(tokens=response.generation_tokens, message="Predicting ranked residual gene changes…")
        self.update(message="Reconstructing continuous expression with the matching decoder…")
        up, down = ranked_genes(text, genes)
        if not up and not down:
            raise ValueError("The model returned no recognized signed genes. Try a longer generation or check the input format.")
        predicted, delta = reconstruct(text, genes, control, baseline, decoder)
        signed = {gene: {"residual_direction": direction, "residual_rank": rank + 1}
                  for direction, group in (("up", up), ("down", down)) for rank, gene in enumerate(group)}
        rows = [{"gene": g, "control": float(control[i]), "baseline": float(baseline[i]),
                 "expression": float(predicted[i]), "change": float(delta[i]), **signed.get(g, {})}
                for i, g in enumerate(genes)]
        rows.sort(key=lambda r: abs(r["change"]), reverse=True)
        return {"mode": "model", "dataset": dataset, "provenance": provenance, "perturbation": perturbation,
                "model_repo": "local" if self.model_path else self.repo,
                "model_revision": None if self.model_path else self.revision, "seed": payload["seed"], "temperature": payload["temperature"],
                "max_tokens": payload["max_tokens"], "tokens": last.generation_tokens if last else 0,
                "truncated": last.finish_reason == "length" if last else True,
                "seconds": round(time.monotonic() - started, 2), "raw": text, "rows": rows,
                "units": "difference in normalized log1p expression (prediction − control)",
                "notice": "Research prediction, not experimentally validated. Quantization quality is not benchmarked."}
