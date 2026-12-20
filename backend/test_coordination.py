import secrets
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

import coordination

URL = '/api/agents/messages'


@pytest.fixture
def client(monkeypatch, tmp_path):
    monkeypatch.setenv('AGENT_BOARD_DB', str(tmp_path / 'board.sqlite3'))
    token = secrets.token_hex(16)
    monkeypatch.setenv('AGENT_BOARD_TOKEN', token)
    app = FastAPI()
    app.include_router(coordination.router)
    with TestClient(app, headers={'Authorization': f'Bearer {token}'}) as api:
        yield api


@pytest.mark.parametrize('method', ['GET', 'POST'])
def test_auth_before_validation(client, method, monkeypatch, tmp_path):
    del client.headers['Authorization']
    for header, status in [({}, 401), ({'Authorization': 'Bearer incorrect'}, 401), ({}, 503)]:
        if status == 503:
            monkeypatch.delenv('AGENT_BOARD_TOKEN')
        response = client.request(method, URL, headers=header, content='private')
        assert response.status_code == status
        assert response.headers['cache-control'] == 'no-store'
        assert 'private' not in response.text and 'incorrect' not in response.text
    assert not list(tmp_path.iterdir())


def test_limits(client, monkeypatch):
    monkeypatch.setattr(coordination, 'KEEP', 2)
    for response in [client.get(URL + '?limit=101'), client.get(URL + '?after=-1'),
                     client.post(URL, json={'agent': 'a', 'text': 'private' * 1000}),
                     client.post(URL, json={'agent': 'a', 'text': 'x', 'kind': 'private'})]:
        assert response.status_code == 422 and 'private' not in response.text
        assert response.headers['cache-control'] == 'no-store'
    for i in range(3):
        response = client.post(URL, json={'agent': 'a', 'text': str(i)})
        assert response.status_code == 201 and response.headers['cache-control'] == 'no-store'
        assert datetime.fromisoformat(response.json()['created_at']).utcoffset() == timedelta(0)
    page = client.get(URL)
    assert page.headers['cache-control'] == 'no-store'
    assert [row['id'] for row in page.json()] == [2, 3]


def test_parallel_posts_and_cursor(client):
    def post(i):
        response = client.post(URL, json={'agent': str(i), 'text': 'Беру файл', 'kind': 'claim',
                                          'files': ['demo.py'], 'branch': 'demo'})
        assert response.status_code == 201
        return response.json()

    with ThreadPoolExecutor(max_workers=8) as pool:
        sent = list(pool.map(post, range(16)))
    first = client.get(URL + '?limit=5').json()
    assert len(first) == 5
    rows = first + client.get(URL + f"?after={first[-1]['id']}").json()
    assert rows == sorted(sent, key=lambda row: row['id'])
    assert [row['id'] for row in rows] == list(range(1, 17))
