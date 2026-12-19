import json
from pathlib import Path

from fastapi.testclient import TestClient

from main import app


def test_health(monkeypatch):
    monkeypatch.setenv("RELEASE", "test-sha")
    with TestClient(app) as client:
        response = client.get("/api/health")
        assert response.status_code == 200
        assert response.json() == {"status": "ok", "release": "test-sha"}


def test_routes_stay_behind_api_proxy():
    # nginx sends all other paths to the Vue app.
    assert all(path.startswith("/api/") for path in app.openapi()["paths"])


def test_published_contract():
    schema = app.openapi()
    health = schema["paths"]["/api/health"]["get"]["responses"]["200"]
    assert health["content"]["application/json"]["schema"].get("$ref")
    snapshot = Path(__file__).with_name("openapi.json")
    assert json.loads(snapshot.read_text(encoding="utf-8")) == schema, "Run uv run --locked python contract.py"
