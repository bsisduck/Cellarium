"""Versioned, transport-independent expression summaries. No model imports."""
from __future__ import annotations

import hashlib
import struct

import numpy as np

SCHEMA_VERSION = 2
UNITS = "difference in normalized log1p expression (prediction − control)"


def control_fingerprint(genes, control):
    """Identify a validated control across exports, independent of row order.

    Encode the actual float32 values used by the engine. A fingerprint is
    linkable metadata and must be treated as private along with the data.
    """
    digest = hashlib.sha256()
    for symbol, value in sorted(zip(genes, control, strict=True)):
        digest.update(symbol.encode("ascii") + b"\0")
        digest.update(struct.pack("<f", float(value) or 0.0))
    return "sha256:" + digest.hexdigest()


def summarize_rows(genes, control, baseline, predicted, up, down):
    arrays = [np.asarray(a, dtype=np.float64) for a in (control, baseline, predicted)]
    if any(a.shape != (len(genes),) or not np.isfinite(a).all() for a in arrays):
        raise ValueError("Each gene needs a finite control, baseline and prediction.")
    if len(set(genes)) != len(genes) or not genes:
        raise ValueError("Gene symbols must be present and unique.")
    # Rank is the last token that wrote a decoder value for this gene. It
    # describes generated order, not the magnitude of the numeric residual.
    signed = {gene: {"residual_direction": direction, "residual_rank": rank}
              for direction, group in (("up", up), ("down", down))
              for rank, gene in enumerate(group, start=1)}
    rows = []
    for gene, c, b, p in zip(genes, *arrays, strict=True):
        rows.append({"gene": gene, "control": float(c), "baseline": float(b),
                     "expression": float(p), "residual": float(p - b),
                     "change": float(p - c), **signed.get(gene, {})})
    return sorted(rows, key=lambda row: abs(row["change"]), reverse=True)
