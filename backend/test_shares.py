import json
from copy import deepcopy
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

import shares


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv('AGENT_BOARD_DB', str(tmp_path / 'agents.sqlite3'))
    shares.attempts.clear()
    app = FastAPI()
    app.include_router(shares.router)
    with TestClient(app) as client:
        yield client


@pytest.fixture
def snapshot():
    folder = Path(__file__).resolve().parents[1] / 'docs/Metrazh_Start_Data'
    if not folder.exists():
        pytest.skip('Starter data requires the full checkout')
    a = json.loads((folder / 'demo.json').read_text('utf-8'))['apartments'][0]
    result = json.loads((folder / 'demo_results.json').read_text('utf-8'))['results'][0]
    plan = dict(a=a, result=result)
    return dict(title='Стол у окна', comment='Первый', data=dict(
        version=1, original=plan, work=deepcopy(plan), appearances={'D': {'hex': '#123abc'}}))


def test_versions(client, snapshot):
    other = deepcopy(snapshot)
    other['comment'] = 'Второй'
    other['data']['wallColor'] = '#ddffea'
    other['data']['appearances']['D']['hex'] = '#FFFFFF'
    links = []
    for version in (snapshot, other):
        response = client.post('/api/shares', json=version)
        assert response.status_code == 201, response.text
        links.append('/api/shares/' + response.json()['token'])
    assert links[0] != links[1]
    assert client.get(links[0]).json() == snapshot
    assert client.get(links[1]).json() == other
    assert client.get('/api/shares').status_code == 405
    assert client.put(links[0], json=other).status_code == 405
    assert client.get('/api/shares/' + 'a' * 22).status_code == 404


def test_invalid(client, snapshot):
    for fields in [dict(title='x'*101), dict(comment='x'*501), dict(data={'blob': 'abc'})]:
        assert client.post('/api/shares', json=snapshot | fields).status_code == 422
    appearance = snapshot['data']['appearances']['D']
    appearance['url'] = 'https://example.org'
    assert client.post('/api/shares', json=snapshot).status_code == 422
    del appearance['url']
    snapshot['data']['work']['result']['base']['items'][0]['x'] = -10
    assert client.post('/api/shares', json=snapshot).status_code == 422


def test_limits(client, snapshot, monkeypatch):
    monkeypatch.setattr(shares, 'PER_MINUTE', 3)
    assert client.post('/api/shares', content=b'!' * (shares.MAX_BYTES + 1)).status_code == 413
    chunks = iter([b'!' * shares.MAX_BYTES, b'!'])
    assert client.post('/api/shares', content=chunks, headers={'Content-Type': 'application/json'}).status_code == 413
    assert client.post('/api/shares', json=snapshot).status_code == 201
    assert client.post('/api/shares', json=snapshot).status_code == 429
