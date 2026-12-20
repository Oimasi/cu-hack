import json
from io import BytesIO
from urllib.error import HTTPError

import pytest
from fastapi.testclient import TestClient

import interpret
from main import app
from test_meeting import room


IMAGE = {'image': 'data:image/jpeg;base64,/9j/'}
PLAN = dict(area=64, aspect=1, entry=['bottom', 25], windows=[['top', 50, 180]],
            drawing=['x', 50, 50, ['y', 50, 50, 'a', 'b'], ['y', 50, 50, 'c', 'd']])


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv('METRAZH_PROVIDER', 'cliproxy')
    monkeypatch.setenv('CLIPROXY_API_KEY', 'private-test-value')
    monkeypatch.setattr(interpret, '_calls', interpret.deque())
    return TestClient(app)


def respond(monkeypatch, plan):
    def reply(request, *, timeout):
        assert timeout == 43
        prompt = json.loads(request.data)['instructions']
        assert 'drawing' in prompt and 'перспективных' in prompt and 'оценить' in prompt
        part = dict(type='output_text', text='```json\n' + json.dumps(plan) + '\n```')
        return BytesIO(json.dumps(dict(status='completed', output=[dict(type='message', content=[part])])).encode())
    monkeypatch.setattr(interpret, 'urlopen', reply)


def test_perspective_meeting_keeps_seats(client, monkeypatch):
    plan = room(800, 600, (160, 360))
    positions = [dict(id=f['id'], x=i*10, y=0, angle=0) for i, f in enumerate(plan['furniture'])]
    respond(monkeypatch, dict(plan, view='perspective', name='Переговорная', placements=positions))
    data = client.post('/api/interpret', json=IMAGE).json()
    assert data['result']['remodel']['add'] == []
    for variant in ('base', 'remodel'):
        assert data['reports'][variant]['valid']
        assert len(data['result'][variant]['items']) == 9


def test_intersections_and_partial_drawing(client, monkeypatch):
    respond(monkeypatch, dict(PLAN, furniture=[['a', 'Стол', 120, 60, 50, 50, 0],
        ['a', 'Стол 2', 120, 60, 50, 50, 0], ['b', 'Шкаф', 600, 60, 50, 50, 90],
        ['c', 'Ошибка', None, 90, 50, 50, 0], ['d', 'Диван', 180, 90, 50, 50]]))
    response = client.post('/api/interpret', json=IMAGE)
    assert response.status_code == 200
    data = response.json()
    apt = data['apartment']
    assert len(apt['walls']) == 3 and len(apt['windows']) == 1
    notes = ' '.join(data['warnings'])
    assert 'масштаб' in notes.lower() and 'Шкаф' in notes and 'Ошибка' in notes
    for variant in ('base', 'remodel'):
        plan = data['result'][variant]
        assert not plan.get('add') and not plan.get('remove')
        left, other, right = plan['items']
        assert left['x'] < 400 and other['x'] < 400 and min(left['y'], other['y']) >= 400
        assert right['x'] >= 400 and right['y'] < 400
        payload = dict(apartment=apt, variant=variant, plan=plan)
        checked = client.post('/api/validate?flexible=true', json=payload).json()
        assert checked['valid'] and checked == data['reports'][variant]
        if variant == 'remodel':
            assert not client.post('/api/validate', json=payload).json()['valid']
        other.update(x=left['x'], y=left['y'])
        assert not client.post('/api/validate?flexible=true', json=payload).json()['valid']


def test_stream_keeps_maximum_when_one_room_is_crowded(client, monkeypatch):
    respond(monkeypatch, dict(PLAN, furniture=[['a', 'Диван', 360, 360, 50, 50, 0],
        ['a', 'Стол', 120, 60, 50, 50, 0], ['a', 'Стул', 60, 60, 50, 50, 0],
        ['c', 'Кровать', 160, 200, 50, 50, 0]]))
    events = [json.loads(line) for line in client.post('/api/interpret/stream', json=IMAGE).text.splitlines()]
    assert events[-1]['type'] == 'done'
    data = events[-1]['data']
    assert events[1]['apartment'] == data['apartment']
    assert any('Диван' in note for note in data['warnings'])
    for variant in ('base', 'remodel'):
        assert data['reports'][variant]['valid']
        assert {p['id'] for p in data['result'][variant]['items']} == {'F2', 'F3', 'F4'}


def test_retry_reserves_solver_time(client, monkeypatch):
    timeouts = []
    monkeypatch.setattr(interpret, 'monotonic', lambda: 43 if timeouts else 0)

    def request(*args, timeout, **kwargs):
        timeouts.append(timeout)
        return {'error': 'missing_data'} if len(timeouts) == 1 else PLAN.copy()

    monkeypatch.setattr(interpret, '_request', request)
    response = client.post('/api/interpret', json=IMAGE)
    assert response.status_code == 200 and timeouts == [43, 4]
    assert len(response.json()['apartment']['walls']) == 3


def test_invalid_tree_not_replaced_with_empty_room(client, monkeypatch):
    respond(monkeypatch, dict(PLAN, drawing=['x', 50, 50, 'a', 'a']))
    response = client.post('/api/interpret', json=IMAGE)
    assert response.status_code == 502 and response.json()['detail']['code'] == 'invalid_plan'


@pytest.mark.parametrize('status', [401, 503])
def test_gateway(client, monkeypatch, status):
    def reject(request, **kwargs):
        raise HTTPError(request.full_url, status, 'private-test-value', {}, None)
    monkeypatch.setattr(interpret, 'urlopen', reject)
    response = client.post('/api/interpret', json=IMAGE)
    assert response.status_code == 503 and 'недоступ' in response.text
    assert 'private-test-value' not in response.text and 'размер' not in response.text
