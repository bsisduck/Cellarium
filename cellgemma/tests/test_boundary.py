from fastapi.testclient import TestClient
from cellgemma.engine.server import create_app


class FakeRuntime:
    def state(self):
        return {"model": "not_loaded", "job": None}
    def start(self, action, payload):
        return "job"


def test_local_engine_rejects_foreign_sites_and_missing_credentials():
    client = TestClient(create_app(FakeRuntime(), "secret", {"https://example.com"}), base_url="http://127.0.0.1:8767")
    assert client.get("/state").status_code == 401
    headers = {"Authorization": "Bearer secret", "Origin": "https://evil.example"}
    assert client.get("/state", headers=headers).status_code == 403
    headers["Origin"] = "https://example.com"
    response = client.get("/state", headers=headers)
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == "https://example.com"
    assert client.get("/state", headers={**headers, "Host": "evil.example"}).status_code == 403
    assert client.options("/load", headers={"Origin": "https://example.com"}).headers["access-control-allow-private-network"] == "true"


def test_body_limit_and_invalid_prediction():
    client = TestClient(create_app(FakeRuntime(), "secret", set()), base_url="http://127.0.0.1")
    headers = {"Authorization": "Bearer secret"}
    assert client.post("/predict", json={"dataset": "../bad", "perturbation": "x"}, headers=headers).status_code == 422
    assert client.post("/predict", json={"max_tokens": 99999}, headers=headers).status_code == 422
    assert client.post("/predict", content=b"x" * 2_000_001, headers=headers).status_code == 413
