# SPDX-License-Identifier: Apache-2.0
# Modified for Cellarium. See NOTICE for the original Google CellGemma source.
"""MLX inference port of Google's dataset-specific ExpressionDecoder (Apache-2.0)."""
import json
from pathlib import Path
import numpy as np


class ExpressionDecoder:
    def __init__(self, path):
        import mlx.core as mx
        self.mx = mx
        path = Path(path)
        self.config = json.loads((path / "config.json").read_text())
        if self.config["input_dim"] != 12:
            raise ValueError("Unsupported decoder feature count.")
        self.weights = mx.load(str(path / "model.safetensors"))
        self.means = {k.upper(): float(v) for k, v in json.loads((path / "mean_delta_global.json").read_text()).items()}

    def __call__(self, features, controls):
        mx, w = self.mx, self.weights
        ctrl = mx.array(controls, dtype=mx.float32).reshape(-1, 1)
        x = mx.concatenate([mx.array(features), ctrl], axis=1)
        # PyTorch BatchNorm1d defaults: eps=1e-5; inference uses running statistics.
        prefix = "mlp.0" if "mlp.0.running_mean" in w else "bn0"
        x = (x - w[f"{prefix}.running_mean"]) * mx.rsqrt(w[f"{prefix}.running_var"] + 1e-5)
        x = x * w[f"{prefix}.weight"] + w[f"{prefix}.bias"]
        for i in range(len(self.config["hidden_dims"]) + 1):
            layer = 1 + 2 * i
            x = x @ w[f"mlp.{layer}.weight"].T + w[f"mlp.{layer}.bias"]
            if i < len(self.config["hidden_dims"]):
                x = mx.maximum(x, 0)
        eps = 1e-6
        ctrl_safe = ctrl - mx.where(x >= 0, eps, -eps)
        neg_delta = ctrl_safe * (mx.exp(mx.minimum(x / ctrl_safe, 88.0)) - 1.0)
        delta = mx.where(x > 0, x, neg_delta) + eps
        mx.eval(delta)
        return np.array(delta)
