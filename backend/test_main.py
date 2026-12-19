from fastapi.testclient import TestClient

from main import app


def test_health(monkeypatch):
    monkeypatch.setenv("RELEASE", "test-sha")
    with TestClient(app) as client:
        response = client.get("/api/health")
        assert response.status_code == 200
        assert response.json() == {"status": "ok", "release": "test-sha"}
