"""Descriptive audit of frozen result files. Does not load or run a model."""
from __future__ import annotations

import argparse
import csv
from collections import defaultdict
import hashlib
import io
import json
import math
from pathlib import Path
import re
from statistics import fmean

import numpy as np

from .engine.results import SCHEMA_VERSION, UNITS, control_fingerprint


def require(condition, message):
    if not condition:
        raise ValueError(message)


def unique_keys(pairs):
    require(len(pairs) == len(dict(pairs)), "Repeated JSON field.")
    return dict(pairs)


def read_file(path, limit, digest=None):
    require(not path.is_symlink() and path.is_file(), "Expected a regular local file.")
    with path.open("rb") as stream:
        raw = stream.read(limit + 1)
    require(len(raw) <= limit, "File size exceeds the review limit.")
    if digest is not None:
        require(hashlib.sha256(raw).hexdigest() == digest, "File differs from the frozen manifest.")
    return raw.decode("utf-8-sig")


def symbol(name):
    require(isinstance(name, str) and re.fullmatch(r"[A-Z0-9][A-Z0-9_.-]{0,39}", name), "Invalid gene symbol.")
    return name


def finite(value):
    return type(value) in (float, int) and abs(value) <= np.finfo(np.float32).max and math.isfinite(value)


def observed_table(text):
    reader = csv.reader(io.StringIO(text, newline=""), strict=True)
    require(next(reader, []) == ["gene", "expression"], "Expected gene,expression header.")
    table = {}
    for pair in reader:
        require(len(pair) == 2, "Expected exactly two columns.")
        raw_gene = pair[0].strip()
        require(raw_gene.isascii(), "Expected an ASCII gene symbol.")
        gene = symbol(raw_gene.upper())
        require(gene not in table, "Duplicate observed gene.")
        require(re.fullmatch(r"[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?", pair[1], re.ASCII),
                "Expected numeric observed expression.")
        value = float(pair[1])
        require(0 <= value <= 100, "Observed expression is outside normalized input bounds.")
        table[gene] = value
    require(10 <= len(table) <= 30000, "Invalid observation count.")
    return table


def prediction_table(result, study, case, variant):
    require(isinstance(result, dict) and result.get("mode") == "model" and type(result.get("schema_version")) is int and
            result.get("schema_version") == SCHEMA_VERSION and result.get("truncated") is False,
            "Expected a complete schema-v2 model export.")
    expected = {"units": UNITS, "dataset": study["dataset"], "kind": study["kind"],
                "model_repo": variant["repo"], "model_revision": variant["revision"],
                "control_fingerprint": case["control_fingerprint"]}
    require(all(result.get(k) == v for k, v in expected.items()), "Incompatible units, model, control or decoder.")
    require(isinstance(result.get("perturbation"), str) and result["perturbation"].strip(),
            "Missing condition.")
    require(type(result.get("seed")) is int and 0 <= result["seed"] <= 2147483647 and
            type(result.get("max_tokens")) is int and 32 <= result["max_tokens"] <= 8192 and
            type(result.get("tokens")) is int and 0 < result["tokens"] <= result["max_tokens"] and
            finite(result.get("temperature")) and 0 <= result["temperature"] <= 2, "Invalid generation settings.")
    rows = result.get("rows")
    require(isinstance(rows, list) and 10 <= len(rows) <= 30000, "Invalid result count.")
    table = {}
    for row in rows:
        require(isinstance(row, dict), "Invalid result row.")
        gene = symbol(row.get("gene"))
        require(gene not in table, "Duplicate predicted gene.")
        values = [row.get(k) for k in ("control", "baseline", "expression", "residual", "change")]
        require(all(finite(v) for v in values), "Nonfinite or missing result.")
        c, b, p, residual, change = values
        require(0 <= c <= 100 and b >= 0, "Invalid control or baseline.")
        # Match the Mac and browser import tolerance. Neither rounded
        # difference is used for metrics, which rely only on the levels.
        require(abs(p - c - change) <= 1e-6 * max(1.0, abs(p - c)) and
                abs(p - b - residual) <= 1e-6 * max(1.0, abs(p - b)), "Inconsistent change or residual.")
        table[gene] = c, b, p
    require(control_fingerprint(table, (v[0] for v in table.values())) == case["control_fingerprint"],
            "Control values do not match the manifest.")
    return table


def correlation(x, y):
    """Treat constant and numerically indistinguishable deltas as undefined."""
    a, b = x - x.mean(), y - y.mean()
    norms = np.linalg.norm(a), np.linalg.norm(b)
    if any(n <= 1e-12 * max(1.0, np.linalg.norm(v)) for n, v in zip(norms, (x, y))):
        return None
    return float(np.clip(np.dot(a / norms[0], b / norms[1]), -1, 1))


def review_case(directory, study, case):
    observed = observed_table(read_file(directory / "observed.csv", 2_000_000, case["observed_sha256"]))
    genes = sorted(observed)
    measured = np.array([observed[g] for g in genes], dtype=float)
    reference = settings = None
    metrics = {}
    for label, variant in study["variants"].items():
        result = json.loads(read_file(directory / f"{label}.json", 16_000_000, case["predictions"][label]),
                            object_pairs_hook=unique_keys)
        table = prediction_table(result, study, case, variant)
        require(table.keys() == observed.keys(), "Observation and result gene sets differ.")
        control, baseline, prediction = np.array([table[g] for g in genes], dtype=float).T
        pair = tuple(result[k] for k in ("perturbation", "seed", "temperature", "max_tokens"))
        if reference is None:
            reference, settings = (control, baseline), pair
            metrics["baseline"] = (float(np.mean(np.abs(baseline - measured))),
                                   correlation(baseline - control, measured - control))
        else:
            require(settings == pair and np.array_equal(control, reference[0]) and
                    np.array_equal(baseline, reference[1]), "Unpaired model settings, controls or baselines.")
        metrics[label] = (float(np.mean(np.abs(prediction - measured))),
                          correlation(prediction - control, measured - control))
    return metrics, (case["control_fingerprint"], settings[0]), genes


def review(manifest: Path):
    study = json.loads(read_file(manifest, 2_000_000), object_pairs_hook=unique_keys)
    require(isinstance(study, dict) and type(study.get("schema_version")) is int and study.get("schema_version") == 1 and
            study.get("source") in ("fixture", "held_out"), "Unknown evaluation format or source.")
    require((study.get("kind"), study.get("dataset")) in (("drug", "tahoe"), ("knockdown", "k562")),
            "Evaluate one compatible setting at a time.")
    require(isinstance(study.get("protocol"), str) and study["protocol"].strip(),
            "Reference the frozen split and review protocol.")
    variants = study.get("variants")
    require(isinstance(variants, dict) and variants and variants.keys() <= {"4bit", "bf16"},
            "Declare the model variants under review.")
    for label, variant in variants.items():
        require(isinstance(variant, dict) and variant.get("repo") == "bsisduck/cellgemma-e4b-mlx-" + label and
                isinstance(variant.get("revision"), str) and re.fullmatch(r"[a-f0-9]{40}", variant["revision"]),
                "Expected a repository and pinned revision.")
    cases = study.get("cases")
    require(isinstance(cases, list) and cases, "No cases supplied.")
    seen, seen_observations, panel = set(), set(), None
    groups = defaultdict(list)
    for index, case in enumerate(cases, start=1):
        try:
            require(isinstance(case, dict) and type(case["block"]) is int and case["block"] >= 1,
                    "Expected an independent block number.")
            require(isinstance(case["predictions"], dict) and case["predictions"].keys() == variants.keys(),
                    "Missing variant.")
            for digest in (case["observed_sha256"], *case["predictions"].values()):
                require(isinstance(digest, str) and re.fullmatch("[a-f0-9]{64}", digest), "Missing file digest.")
            directory = manifest.parent / f"case-{index:04d}"
            require(not directory.is_symlink(), "Use a local case folder.")
            metrics, pair, genes = review_case(directory, study, case)
            require(pair not in seen and case["observed_sha256"] not in seen_observations,
                    "Repeated comparison or observation file.")
            require(panel is None or panel == genes, "Gene panel differs across cases.")
            panel = genes
            seen.add(pair)
            seen_observations.add(case["observed_sha256"])
            groups[case["block"]].append(metrics)
        except (ValueError, KeyError, TypeError, csv.Error, OSError, OverflowError, RecursionError) as error:
            # Never include paths, raw CSV fields or free-text conditions in errors.
            raise ValueError(f"Case {index} failed file, provenance or measurement checks.") from error

    summary = {}
    for label in ("baseline", *variants.keys()):
        maes, correlations, undefined = [], [], 0
        for entries in groups.values():
            maes.append(fmean(m[label][0] for m in entries))
            values = [m[label][1] for m in entries]
            undefined += values.count(None)
            if None not in values:
                correlations.append(fmean(values))
        # Never silently change the cohort by dropping a degenerate case.
        summary[label] = {"mae": fmean(maes), "pearson_delta": None if undefined else fmean(correlations),
                          "undefined_correlations": undefined}
    for label in variants:
        summary[label]["mae_reduction_vs_baseline"] = summary["baseline"]["mae"] - summary[label]["mae"]
    return {"status": "descriptive_only", "declared_source": study["source"], "dataset": study["dataset"],
            "cases": len(cases), "blocks": len(groups), "genes_per_case": len(panel),
            "weighting": "equal cases within each block, equal blocks", "metrics": summary,
            "notice": "No independent review or clinical suitability is established by this report."}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path)
    try:
        report = review(parser.parse_args().manifest)
    except (OSError, ValueError, TypeError, KeyError, RecursionError, OverflowError) as error:
        detail = str(error) if type(error) is ValueError and str(error).startswith("Case ") else "Check the frozen study manifest."
        parser.exit(2, f"Review stopped. {detail}\n")
    print(json.dumps(report, indent=2, allow_nan=False))


if __name__ == "__main__":
    main()
