# Independent validation plan

**Status — awaiting external evidence.** The app is an educational and research preview. No independently reviewed assessment of either MLX conversion accompanies this build. No clinical indication has been established. A screenshot, model smoke test, correlation on one experiment or passing software suite cannot establish biological accuracy.

The [upstream model card](https://huggingface.co/google/cellgemma-e4b) and [technical report](https://storage.googleapis.com/deepmind-media/gemma/cellgemma-report.pdf) describe the authors’ evaluation. Their reported results belong to the models, splits and procedures they tested. The desktop and web interfaces currently expose two dataset and experiment pairs. Cellarium does not reproduce the full benchmark.

## What must happen before making an accuracy claim

Give the independent group a copy of the [blank review record](independent-review.md). Complete and retain it privately. A declaration of held-out data in a manifest cannot replace reviewer and custodian sign-off.

1. An independent research group defines the intended population, assay, data permissions, eligibility rules, held-out split, exclusions, uncertainty method and decision thresholds **before** reviewing predictions. Record the protocol and its dated revision. Distinguish the unit of replication from a gene, cell or repeated measurement. Check leakage against training data and document any uncertainty about overlap.
2. A custodian keeps observations blinded until the protocol, model revisions, software build, normalization, gene panel, random seeds, generation budgets, controls and predictions have been frozen. Check that the supplied controls and outcomes describe the same comparison. Declare how failed, truncated and out-of-range predictions will be counted and report their incidence. Never remove difficult cases after inspecting outcomes.
3. Score each setting independently. Use paired controls for the average-response baseline, 4-bit and BF16. Compare model and baseline errors in the same units. The independent statistician should also quantify uncertainty at the declared replication level, examine prespecified subgroups, assess sensitivity to sampling and truncation, and check agreement with a separate reference implementation.
4. A reviewer independent of the app author reproduces the analysis, documents limitations, signs a dated report and discloses conflicts. Archive hashes of the protocol, inputs, software and report privately. Publish only approved, non-identifying aggregates with the population, metric, uncertainty and model revision. Keep any unsupported settings explicitly unevaluated.

Even a positive study is specific to its protocol. Google restricts CellGemma to research use. Clinical deployment would require a separate intended use, appropriate model terms, independent clinical evidence, safety and human-factors work, institutional governance and applicable regulatory review. Never use this preview for patient care or enter identifiable health information.

## Audit frozen files offline

The optional reviewer tool reads precomputed, de-identified files. It does not initialize MLX, download weights, send requests, or run inference. Put the study folder **outside the repository**. Use an environment with Python 3.12 and NumPy installed.

```sh
python -m cellgemma.evaluate /path/to/private-study/manifest.json
```

Each manifest covers **one** split, one gene panel and one supported setting. Include one or both variants. Each numbered folder corresponds to its position in the manifest, beginning with `case-0001`. Each contains a complete version-2 result export named `4bit.json` or `bf16.json` for every declared variant and one `observed.csv` with the exact header `gene,expression`. Supply measured final expression in the same normalized log1p scale as the control, with one row per gene. Preserve full numeric precision.

Below is a template. Replace every placeholder with the custodian’s frozen values. Each digest is the lowercase SHA-256 of the file bytes. Copy the control fingerprint from the reviewed export and verify it against the actual matched control. Use `source` of `fixture` for software checks. Only the data custodian can establish a truly held-out split.

```json
{
  "schema_version": 1,
  "source": "fixture",
  "protocol": "<dated protocol and frozen split reference>",
  "kind": "drug",
  "dataset": "tahoe",
  "variants": {
    "4bit": {"repo": "bsisduck/cellgemma-e4b-mlx-4bit", "revision": "<40 hex characters>"},
    "bf16": {"repo": "bsisduck/cellgemma-e4b-mlx-bf16", "revision": "<40 hex characters>"}
  },
  "cases": [
    {
      "block": 1,
      "control_fingerprint": "sha256:<64 hex characters>",
      "observed_sha256": "<64 hex characters>",
      "predictions": {"4bit": "<64 hex characters>", "bf16": "<64 hex characters>"}
    }
  ]
}
```

Use `held_out` for independently supplied evaluation files and `knockdown` with `k562` for the other supported setting. Use the same positive integer block for correlated cases within a predeclared independent unit. The tool rejects repeated control and condition pairs and repeated observation files. Resolve invalid or incomplete batches with the reviewer and preserve the original failure log and denominator. File integrity checks cannot prove independence, authenticity, consent, proper matching or absence of data leakage.

## Read the report

- **MAE** is the mean absolute difference between predicted and observed expression over the full gene panel. The baseline uses the expected average response. A positive MAE reduction indicates a lower error than the baseline for this sample.
- **Pearson Δ** here is the within-case correlation of predicted change from control with measured change from that same control. Baseline change is baseline minus control. Residual is prediction minus baseline. No correlation is reported if any case has a constant or numerically indistinguishable vector. Check the undefined count. The Mac app, browser and reviewer treat a vector as indistinguishable from constant when its centered L2 norm is at most `1e-12 × max(1, raw L2 norm)`.
- All three readers check redundant signed fields within `1e-6 × max(1, absolute expected difference)` to allow for serialization noise. They derive the values used in calculations from expression, control and baseline. This prevents a rounded residual or change from creating a correlation when the underlying predictions are constant.
- The tool averages case metrics within each block and gives blocks equal weight. It returns counts and aggregate point estimates only. It reports no p-values, confidence bounds or clinical verdict. Its weighting and gene selection do not imply equivalence to the upstream benchmark.
- A correlation can be high even when magnitudes differ. The synthetic tests include an example where two predictions each have perfect correlation but different absolute errors. Inspect the error, analysis exclusions and uncertainty together.

Run `python -m pytest -q cellgemma/tests/test_evaluate.py` for invented fixtures with analytically known results. These tests are software checks only.
