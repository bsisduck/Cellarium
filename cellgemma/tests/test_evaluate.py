"""Independent arithmetic checks on invented arrays only. No scientific evidence."""
import hashlib
import json

import numpy as np
import pytest

from cellgemma.engine.results import UNITS, control_fingerprint, summarize_rows
from cellgemma.evaluate import correlation, observed_table, review


def freeze(path, contents):
    raw = contents.encode()
    path.write_bytes(raw)
    return hashlib.sha256(raw).hexdigest()


def fixture(root, edit=None, constant=False):
    variants = {key: {"repo": f"bsisduck/cellgemma-e4b-mlx-{key}", "revision": "a" * 40}
                for key in ("4bit", "bf16")}
    study = {"schema_version": 1, "source": "fixture", "protocol": "synthetic QA reference",
             "dataset": "tahoe", "kind": "drug", "variants": variants, "cases": []}
    genes = [f"G{i}" for i in range(10)]
    for index, (block, offset) in enumerate([(1, 0), (1, 2), (2, 3)], start=1):
        folder = root / f"case-{index:04d}"
        folder.mkdir()
        c = [10 + index] * 10
        b = [v + 9 - i for i, v in enumerate(c)]
        observed = [v + (1 if constant else i) for i, v in enumerate(c)]
        data = "gene,expression\n" + "".join(f"{gene},{value}\n" for gene, value in reversed(list(zip(genes, observed))))
        case = {"block": block, "control_fingerprint": control_fingerprint(genes, c),
                "observed_sha256": freeze(folder / "observed.csv", data), "predictions": {}}
        for label, meta in variants.items():
            p = [v + (offset if label == "4bit" else 0) for v in observed]
            result = {"mode": "model", "schema_version": 2, "dataset": "tahoe", "kind": "drug",
                      "perturbation": "fictional reviewer input", "units": UNITS, "truncated": False,
                      "seed": 1, "temperature": 0.5, "max_tokens": 64, "tokens": 32,
                      "control_fingerprint": case["control_fingerprint"], "model_repo": meta["repo"],
                      "model_revision": meta["revision"], "rows": summarize_rows(genes, c, b, p, [], [])}
            if edit and label == "4bit" and index == 2:
                edit(result)
            case["predictions"][label] = freeze(folder / f"{label}.json", json.dumps(result))
        study["cases"].append(case)
    path = root / "manifest.json"
    path.write_text(json.dumps(study))
    return path


def test_expected_block_weighting_and_honest_report(tmp_path):
    report = review(fixture(tmp_path))
    assert report["status"] == "descriptive_only" and report["declared_source"] == "fixture"
    assert (report["cases"], report["blocks"], report["genes_per_case"]) == (3, 2, 10)
    metrics = report["metrics"]
    assert metrics["4bit"]["mae"] == 2  # Mean of block means 1 and 3.
    assert metrics["bf16"]["mae"] == 0
    assert metrics["baseline"]["mae"] == 5
    assert metrics["4bit"]["mae_reduction_vs_baseline"] == 3
    assert metrics["4bit"]["pearson_delta"] == pytest.approx(1)
    assert metrics["baseline"]["pearson_delta"] == pytest.approx(-1)
    assert "fictional" not in json.dumps(report)
    assert str(tmp_path) not in json.dumps(report)


def test_constant_changes_have_no_correlation(tmp_path):
    report = review(fixture(tmp_path, constant=True))
    for model in report["metrics"].values():
        assert model["pearson_delta"] is None and model["undefined_correlations"] == 3


def test_serialization_noise_cannot_create_a_correlation(tmp_path):
    def rounded(result):
        for i, row in enumerate(result["rows"]):
            row.update(expression=row["control"], residual=row["control"] - row["baseline"], change=i * 1e-7)
    stats = review(fixture(tmp_path, edit=rounded))["metrics"]["4bit"]
    assert stats["pearson_delta"] is None and stats["undefined_correlations"] == 1
    reference = np.arange(10, dtype=float)
    for noise in (reference * 1e-15, 5 + reference * 1e-14):
        assert correlation(noise, reference) is None
        assert correlation(reference, noise) is None


def test_review_does_not_alias_non_ascii_identifiers():
    rows = "".join(f"G{i},2\n" for i in range(9))
    with pytest.raises(ValueError, match="ASCII"):
        observed_table("gene,expression\n" + rows + "Gß,2\n")


def test_manifest_version_and_revision_require_the_declared_types(tmp_path):
    manifest = fixture(tmp_path)
    study = json.loads(manifest.read_text())
    study["schema_version"] = True
    manifest.write_text(json.dumps(study))
    with pytest.raises(ValueError, match="format"):
        review(manifest)
    study["schema_version"] = 1
    study["variants"]["4bit"]["revision"] = int("1" * 40)
    manifest.write_text(json.dumps(study))
    with pytest.raises(ValueError, match="revision"):
        review(manifest)


@pytest.mark.parametrize("edit", [
    lambda d: d.update(mode="demo"), lambda d: d.update(units="counts"),
    lambda d: d.update(truncated=True), lambda d: d.update(seed=3),
    lambda d: d.update(model_revision="b" * 40), lambda d: d.update(kind="knockdown"),
    lambda d: d.update(control_fingerprint="other"), lambda d: d.update(perturbation="different"),
    lambda d: d["rows"][0].update(change=567), lambda d: d["rows"][0].update(residual=float("nan")),
    lambda d: d["rows"][0].update(gene=d["rows"][1]["gene"]),
    lambda d: d["rows"][0].update(control=5, change=d["rows"][0]["expression"] - 5),
    lambda d: d["rows"][0].update(baseline=9, residual=d["rows"][0]["expression"] - 9),
])
def test_bad_files_abort_whole_review(tmp_path, edit):
    with pytest.raises(ValueError, match="Case 2"):
        review(fixture(tmp_path, edit))


def test_changed_file_is_rejected_even_when_values_match(tmp_path):
    manifest = fixture(tmp_path)
    target = tmp_path / "case-0001/observed.csv"
    target.write_text(target.read_text().replace("\n", "\r\n"))
    with pytest.raises(ValueError, match="Case 1"):
        review(manifest)


def test_no_silent_gene_filtering(tmp_path):
    manifest = fixture(tmp_path)
    target = tmp_path / "case-0003/observed.csv"
    study = json.loads(manifest.read_text())
    study["cases"][2]["observed_sha256"] = freeze(target, target.read_text().replace("G3,", "G30,"))
    manifest.write_text(json.dumps(study))
    with pytest.raises(ValueError, match="Case 3"):
        review(manifest)
