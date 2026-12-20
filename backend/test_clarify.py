import json
from io import BytesIO

import pytest
from fastapi.testclient import TestClient

import interpret
from main import app


QUESTION = {'id': 'entry', 'question': 'Где вход?', 'options': ['Снизу', 'Слева', 'Справа']}
ANSWER = {'id': 'entry', 'question': 'Где вход?', 'answer': 'Снизу по центру, 90 см'}


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv('METRAZH_PROVIDER', 'dslab')
    monkeypatch.setattr(interpret, '_calls', interpret.deque())
    monkeypatch.setenv('DSLAB_API_KEY', 'test')
    monkeypatch.delenv('DSLAB_MODEL', raising=False)
    with TestClient(app) as client:
        yield client


def reply(obj):
    return BytesIO(json.dumps({'choices': [{'message': {'content': json.dumps(obj)}}]}).encode())


def test_one_round(client, monkeypatch):
    def ask(request, *, timeout):
        payload = json.loads(request.data)
        assert timeout == 20
        assert payload['model'] == 'gpt-6.2-sol'
        return reply({'questions': [QUESTION]})

    monkeypatch.setattr(interpret, 'urlopen', ask)
    body = {'text': 'Комната 6×4, мебель выбери сама'}
    assert client.post('/api/clarify', json=body).json() == {'questions': [QUESTION]}
    monkeypatch.delenv('DSLAB_API_KEY')
    for data in [dict(body, answers=[ANSWER]), {'text': 'Студия, всё остальное выбери сама!'},
                 {'text': 'Выбери сама'}, {'text': 'Реши всё сама'}]:
        assert client.post('/api/clarify', json=data).json() == {'questions': []}


def test_photo_and_shared_limit(client, monkeypatch):
    image = 'data:image/jpeg;base64,/9j/'

    def ask(request, *, timeout):
        payload = json.loads(request.data)
        assert payload['model'] == 'gpt-6-luna'
        assert payload['messages'][1]['content'][1]['image_url']['url'] == image
        return reply({'questions': []})

    monkeypatch.setattr(interpret, 'urlopen', ask)
    interpret._calls.extend([interpret.monotonic()] * 14)
    assert client.post('/api/clarify', json={'image': image}).json() == {'questions': []}
    assert client.post('/api/interpret', json={'image': image}).status_code == 429


@pytest.mark.parametrize('questions', [
    [dict(QUESTION, options=['А', 'Б'])], [dict(QUESTION, options=['А', 'Б', ' а '])],
    [dict(QUESTION, options=['А', 'Б', 'Не знаю, выбери сама'])], [QUESTION, QUESTION],
    [dict(QUESTION, id=str(i)) for i in range(6)],
])
def test_bad_questions(client, monkeypatch, questions):
    monkeypatch.setattr(interpret, 'urlopen', lambda *a, **kw: reply({'questions': questions}))
    assert client.post('/api/clarify', json={'text': 'Студия'}).status_code == 502


def test_invalid_answers(client):
    for answers in [[dict(ANSWER, answer=' ')], [dict(ANSWER, answer='X' * 501)],
                    [ANSWER, ANSWER], [dict(ANSWER, id=str(i)) for i in range(6)]]:
        assert client.post('/api/interpret', json={'text': 'Студия', 'answers': answers}).status_code == 422


def test_build_with_answers(client, monkeypatch):
    body = {'text': 'Студия 16×4 м, стол 120×60 см, вход слева', 'answers': [ANSWER]}
    plan = dict(name='Студия', outline=[[0, 0], [1600, 0], [1600, 400], [0, 400]],
                entry=[750, 0, 840, 0], windows=[], walls=[], wishes=[],
                furniture=[dict(id='D', name='Стол', size=[120, 60], required=True)])

    def build(request, *, timeout):
        system, user = json.loads(request.data)['messages']
        assert 'приоритетнее' in system['content']
        assert user['content'][0]['text'] == body['text']
        assert json.loads(user['content'][1]['text']) == {'answers': [ANSWER]}
        return reply(plan)

    monkeypatch.setattr(interpret, 'urlopen', build)
    result = client.post('/api/interpret', json=body).json()
    last = json.loads(client.post('/api/interpret/stream', json=body).text.splitlines()[-1])
    assert last['type'] == 'done'
    for data in [result, last['data']]:
        assert data['apartment']['entry'] == plan['entry']
        assert data['apartment']['outline'] == plan['outline']
    assert len(interpret._calls) == 2


@pytest.mark.parametrize('extra', [
    {'image': 'data:image/jpeg;base64,/9j/'},
    {'image': 'data:image/jpeg;base64,/9j/', 'allow_estimates': True},
    {'allow_estimates': True},
    {'answers': [ANSWER, dict(id='size', question='Размер?', answer='Не знаю, выбери сама')]},
    {'text': 'Комната, остальное выбери сама'},
])
def test_estimated_draft(client, monkeypatch, extra):
    body = {'text': 'Комната, стол 120×60 см', 'answers': [ANSWER], **extra}
    prompts = []
    monkeypatch.setattr(interpret, 'monotonic', lambda: 24 if prompts else 0)

    def build(request, *, timeout):
        system, user = json.loads(request.data)['messages']
        parts = user['content']
        assert parts[0]['text'] == body['text']
        assert json.loads(parts[-1]['text'])['answers'] == body['answers']
        if 'image' in body:
            assert parts[1]['image_url']['url'] == body['image']
            assert 'визуальным пропорциям' in system['content']
        assert 'только по этому вопросу' not in system['content']
        prompts.append(system['content'])
        if len(prompts) == 1:
            assert timeout == (43 if 'image' in body else 25)
            return reply({'error': 'missing_data'})
        assert timeout == (15 if 'image' in body else 11) and prompts[1] != prompts[0]
        return reply(dict(name='Комната', outline=[[0, 0], [400, 0], [400, 400], [0, 400]],
                          entry=[150, 0, 240, 0], windows=[], walls=[], wishes=[],
                          furniture=[dict(id='D', name='Стол', size=[120, 60], required=True)]))

    monkeypatch.setattr(interpret, 'urlopen', build)
    result = client.post('/api/interpret', json=body).json()
    assert len(prompts) == 2
    assert result['apartment']['furniture'][0]['size'] == [120, 60]
    assert any('приблизительн' in note for note in result['warnings'])


@pytest.mark.parametrize('extra, code, calls', [
    ({}, 'missing_data', 1),
    ({'allow_estimates': True}, 'missing_data', 2),
    ({'image': 'data:image/jpeg;base64,/9j/', 'allow_estimates': True}, 'not_apartment', 1),
])
def test_no_fabricated_plan(client, monkeypatch, extra, code, calls):
    monkeypatch.setattr(interpret, 'urlopen', lambda *a, **kw: reply({'error': code}))
    response = client.post('/api/interpret', json={'text': 'Комната', 'answers': [ANSWER], **extra})
    assert response.status_code == 422
    assert response.json()['detail']['code'] == code
    assert len(interpret._calls) == calls
