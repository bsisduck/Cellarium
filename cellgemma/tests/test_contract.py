"""Software checks using invented values, with no MLX model or human data."""
import math

import numpy as np
import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from cellgemma.engine.biology import reconstruct
from cellgemma.engine.results import control_fingerprint, summarize_rows
from cellgemma.engine.server import Prediction, create_app


DRUG = {"kind": "drug", "dataset": "tahoe", "perturbation": " Fictional treatment "}
KNOCKDOWN = {"kind": "knockdown", "dataset": "k562", "knockdown_gene": "example"}
CONTROL = {"genes": [f"example-{i}" for i in range(10)], "expression": list(range(10))}
AUTH = {"Authorization": "Bearer test-only"}


class Recorder:
    def __init__(self):
        self.calls = []
        self.job = {"id": "test", "status": "done", "result": {"rows": [1]}}

    def start(self, action, payload):
        self.calls.append((action, payload))
        return "job"

    def state(self):
        return {"job": self.job}


@pytest.fixture
def local():
    runtime = Recorder()
    client = TestClient(create_app(runtime, "test-only", set()), base_url="http://127.0.0.1")
    return client, runtime


@pytest.mark.parametrize("base", [DRUG, KNOCKDOWN])
@pytest.mark.parametrize("control", [{}, CONTROL])
def test_both_transports_normalize_only_compatible_experiments(local, base, control):
    client, runtime = local
    request = {**base, **control}
    payload = Prediction.model_validate(request).model_dump()
    assert client.post("/predict", json=request, headers=AUTH).status_code == 200
    assert runtime.calls == [("predict", payload)]
    if control:
        assert payload["genes"][0] == "EXAMPLE-0"
    if base["kind"] == "drug":
        assert payload["perturbation"] == "Fictional treatment"
        assert payload["knockdown_gene"] is None
    else:
        assert payload["perturbation"] == ""
        assert payload["knockdown_gene"] == "EXAMPLE"


@pytest.mark.parametrize("bad", [
    {**DRUG, "dataset": "k562"}, {**KNOCKDOWN, "dataset": "tahoe"},
    {**DRUG, "kind": "knockdown"}, {**KNOCKDOWN, "kind": "drug"},
    {**DRUG, "knockdown_gene": "EXAMPLE"}, {**KNOCKDOWN, "perturbation": "stale drug"},
    {**DRUG, "perturbation": "   "}, {**KNOCKDOWN, "knockdown_gene": None},
    {**KNOCKDOWN, "knockdown_gene": "-"}, {**KNOCKDOWN, "knockdown_gene": "A B"},
    {**DRUG, "perturbation": "Target: invalid"}, {**DRUG, "max_tokens": 0},
    {"dataset": "tahoe", "perturbation": "old client"},
    {"kind": "drug", "perturbation": "missing dataset"},
    {**DRUG, "seed": True}, {**DRUG, "other": "ignored?"},
    {**DRUG, "genes": CONTROL["genes"]}, {**DRUG, "expression": CONTROL["expression"]},
    {**DRUG, **CONTROL, "genes": ["a", "A"] + CONTROL["genes"][2:]},
    {**DRUG, **CONTROL, "genes": ["@bad"] + CONTROL["genes"][1:]},
    {**DRUG, **CONTROL, "genes": ["Gß"] + CONTROL["genes"][1:]},
    {**DRUG, **CONTROL, "genes": ["ı"] + CONTROL["genes"][1:]},
    {**DRUG, **CONTROL, "expression": [1] * 11},
    {**DRUG, **CONTROL, "expression": [100.00000001] * 10},
    {**DRUG, **CONTROL, "expression": [-1e-100] * 10},
    {**DRUG, **CONTROL, "expression": ["1.5"] * 10},
    {**DRUG, **CONTROL, "expression": [True] * 10},
])
def test_incompatible_requests_never_reach_the_worker(local, bad):
    client, runtime = local
    with pytest.raises(ValidationError):
        Prediction.model_validate(bad)
    response = client.post("/predict", json=bad, headers=AUTH)
    assert response.status_code == 422
    assert "stale drug" not in response.text and "Fictional treatment" not in response.text
    assert runtime.calls == []


@pytest.mark.parametrize("invalid", ["NaN", "Infinity", "-Infinity"])
def test_nonfinite_inputs_do_not_leak_in_errors(local, invalid):
    client, runtime = local
    raw = '{"kind":"drug","dataset":"tahoe","perturbation":"example-private","temperature":' + invalid + '}'
    response = client.post("/predict", content=raw, headers={**AUTH, "Content-Type": "application/json"})
    assert response.status_code == 422
    assert "example-private" not in response.text
    assert runtime.calls == []


def test_acknowledgement_is_client_local(local):
    client, runtime = local
    assert "result" not in client.get("/state?received=test", headers=AUTH).json()["job"]
    for path in ("/state", "/state?received=older"):
        assert client.get(path, headers=AUTH).json()["job"]["result"] == {"rows": [1]}
    assert client.get("/health").json()["version"] == 2


def test_control_id_follows_pairs_and_decoder_precision():
    key = control_fingerprint(["A", "B"], [0, 3.25])
    assert key.startswith("sha256:") and len(key) == 71
    assert control_fingerprint(["B", "A"], [np.float32(3.25), -0.]) == key
    assert control_fingerprint(["A", "B"], [3.25, 0]) != key
    assert control_fingerprint(["A", "C"], [0, 3.25]) != key
    with pytest.raises(ValueError):
        control_fingerprint(["A", "B"], [0])


def test_mean_can_move_in_the_opposite_direction_to_residual():
    rows = summarize_rows(["A", "B", "C"], [1, 4, 3], [4, 3, 0.5], [3, 3, 0.75], ["C"], ["A"])
    assert [r["gene"] for r in rows] == ["C", "A", "B"]
    assert rows[1]["residual"] == -1 and rows[1]["change"] == 2
    assert rows[0]["residual"] == 0.25 and rows[0]["change"] == -2.25
    assert rows[2]["residual"] == 0 and "residual_rank" not in rows[2]
    for row in rows:
        assert row["baseline"] - row["control"] + row["residual"] == row["change"]


@pytest.mark.parametrize("invalid", [[], [math.nan], [1, 2]])
def test_decoder_output_must_be_complete_and_finite(invalid):
    with pytest.raises(ValueError):
        summarize_rows(["A"], [0], [1], invalid, [], [])
    with pytest.raises(ValueError):
        reconstruct("+A", ["A"], np.zeros(1), np.ones(1), lambda *_: invalid)
