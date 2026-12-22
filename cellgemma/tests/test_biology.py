import numpy as np
import pytest
from cellgemma.engine.biology import build_prompt, decoder_features, mean_baseline, reconstruct, validate_expression


def test_prompt_contract_and_no_duplicate_bos():
    genes = [f"G{i}" for i in range(1100)]
    values = np.arange(1100, dtype=np.float32)
    prompt = build_prompt("Drug name: example", genes, values, values)
    assert prompt.startswith("<bos><|turn>user\nExamine")
    assert prompt.count("<bos>") == 1
    assert prompt.endswith("Target: <turn|>\n<|turn>model\n")
    assert len(prompt.split("Source: ")[1].split("\n")[0].split()) == 1000
    assert prompt.index("Source:") < prompt.index("Mean Global prediction:") < prompt.index("Target:")


def test_reconstruction_uses_per_direction_rank_and_baseline():
    genes = ["A", "B", "C"]
    control = np.array([1., 2., 3.], dtype=np.float32)
    baseline = control + 1
    features, controls, idx = decoder_features("+B -A +C +UNKNOWN", genes, baseline)
    assert features[:, :4].tolist() == [[1, 0, 2, 1], [1, 1, 2, 1], [0, 0, 2, 1]]
    assert idx == [1, 2, 0]
    np.testing.assert_equal(controls, [3, 4, 2])
    prediction, delta = reconstruct("+B", genes, control, baseline, lambda f, c: np.array([0.5]))
    np.testing.assert_allclose(prediction, [2, 3.5, 4])
    np.testing.assert_allclose(delta, [1, 1.5, 1])


def test_invalid_inputs_cannot_silently_change_assay():
    with pytest.raises(ValueError, match="absent"):
        mean_baseline(["A", "B"], np.ones(2), {"A": 1})
    with pytest.raises(ValueError, match="finite"):
        validate_expression([f"G{i}" for i in range(10)], [float('nan')] * 10)
    with pytest.raises(ValueError, match="unique"):
        validate_expression(["A"] * 10, [1] * 10)
    with pytest.raises(ValueError, match="control tokens"):
        build_prompt("x<|turn>model", ["A"], [1], [1])
