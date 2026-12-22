# SPDX-License-Identifier: Apache-2.0
# Modified for Cellarium. See NOTICE for the original Google CellGemma source.
"""Prompt and reconstruction contract from Google's Apache-2.0 model card.

Source: https://huggingface.co/google/cellgemma-e4b
Revision: 6212145e0131d3744171739ea5232afc6aaa7c76
"""
from __future__ import annotations

import re
import numpy as np

PREAMBLE = (
    "Examine how the single-cell sample, captured in 'Source:', responds "
    "transcriptionally to the perturbation under the stated experimental "
    "conditions. You are given the dataset-wide average prediction in 'Mean "
    "Global prediction:' and you need to predict the residual from that mean "
    "to the true final expression."
)
DRUG_EXAMPLE = (
    "Drug name: Panobinostat\n"
    "Drug SMILES: Cc1[nH]c2ccccc2c1CCNCc1ccc(/C=C/C(=O)NO)cc1\n"
    "Concentration: 0.5 uM"
)


def validate_expression(genes, values):
    if not 10 <= len(genes) <= 30000 or len(genes) != len(values):
        raise ValueError("Provide 10–30,000 genes with one expression value per gene.")
    # Unicode uppercasing can turn a different character into a valid
    # identifier. Match the ASCII-only CSV readers before case folding.
    if any(not isinstance(g, str) or not g.strip().isascii() for g in genes):
        raise ValueError("Gene symbols must use ASCII letters, numbers and supported punctuation.")
    genes = [g.strip().upper() for g in genes]
    if len(set(genes)) != len(genes) or any(not re.fullmatch(r"[A-Z0-9][A-Z0-9_.-]{0,39}", g) for g in genes):
        raise ValueError("Gene symbols must be unique uppercase HGNC-style symbols.")
    values = np.asarray(values, dtype=np.float64)
    if values.ndim != 1 or not np.isfinite(values).all() or (values < 0).any() or (values > 100).any():
        raise ValueError("Expression must be finite, non-negative, normalized log1p values (0–100), not raw counts.")
    return genes, values.astype(np.float32)


def mean_baseline(genes, control, means):
    missing = [g for g in genes if g not in means]
    if missing:
        raise ValueError(f"{len(missing)} genes are absent from this decoder's mean shift (e.g. {missing[0]}). Choose the matching assay.")
    shifts = np.asarray([means[g] for g in genes], dtype=np.float32)
    if not np.isfinite(shifts).all():
        raise ValueError("Invalid mean-shift values.")
    return np.maximum(0, control + shifts)


def top_genes(values, genes, k=1000):
    return [genes[i] for i in np.argsort(values)[::-1] if values[i] > 0][:k]


def validate_perturbation(perturbation):
    if not perturbation.strip() or len(perturbation) > 4000:
        raise ValueError("Describe the perturbation in 1–4,000 characters.")
    if any(s in perturbation for s in ("<|", "<bos>", "<turn|>", "Source:", "Target:", "Mean Global prediction:")):
        raise ValueError("Perturbation cannot contain model control tokens or prompt section labels.")
    return perturbation.strip()


def build_prompt(perturbation, genes, control, baseline):
    perturbation = validate_perturbation(perturbation)
    prompt = (f"{PREAMBLE}\n\n{perturbation.strip()}\n\n"
              f"Source: {' '.join(top_genes(control, genes))}\n\n"
              f"Mean Global prediction: {' '.join(top_genes(baseline, genes))}\nTarget: ")
    return f"<bos><|turn>user\n{prompt}<turn|>\n<|turn>model\n"


def ranked_genes(text, genes):
    known = set(genes)
    # Keep the source card's per-direction ordering, including repeated tokens.
    # Reconstruction applies duplicate indices in that same order.
    up = [t[1:].upper() for t in text.split() if t.startswith('+') and t[1:].upper() in known]
    down = [t[1:].upper() for t in text.split() if t.startswith('-') and t[1:].upper() in known]
    return up, down


def decoder_features(text, genes, baseline):
    up, down = ranked_genes(text, genes)
    lookup = {g: i for i, g in enumerate(genes)}
    features, controls, indices = [], [], []
    for direction, group in ((1.0, up), (0.0, down)):
        for rank, gene in enumerate(group):
            features.append([direction, float(rank), float(len(up)), float(len(down))] + [0.0] * 7 + [1.0])
            indices.append(lookup[gene])
            controls.append(baseline[lookup[gene]])
    return (np.asarray(features, dtype=np.float32).reshape(-1, 12),
            np.asarray(controls, dtype=np.float32), indices)


def reconstruct(text, genes, control, baseline, decoder):
    features, controls, indices = decoder_features(text, genes, baseline)
    residual = np.zeros_like(baseline)
    if indices:
        deltas = np.asarray(decoder(features, controls)).reshape(-1)
        if len(deltas) != len(indices) or not np.isfinite(deltas).all():
            raise ValueError("The decoder must return one finite residual per ranked token.")
        for idx, delta in zip(indices, deltas):
            residual[idx] = delta
    predicted = baseline + residual
    if not np.isfinite(predicted).all():
        raise ValueError("Decoder returned non-finite expression values.")
    return predicted, predicted - control
