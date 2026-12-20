import json

from fastapi.testclient import TestClient

from main import app


def test_furniture_to_apartment_and_manual_conflict():
    with TestClient(app) as client:
        response = client.post('/api/generate', json={'furniture': [
            {'name': 'Кровать', 'size': [160, 200]},
            {'name': 'Тумбочка', 'size': [60, 40], 'count': 2},
        ]})
        assert response.status_code == 200, response.text
        data = response.json()
        apt = data['apartment']
        assert len({f['id'] for f in apt['furniture']}) == 3
        assert data['result']['id'] == apt['id']
        for variant in ('base', 'remodel'):
            assert data['reports'][variant]['valid']
            assert len(data['result'][variant]['items']) == 3
        plan = data['result']['base']
        for item in plan['items']:
            item.update(x=0, y=0)
        check = client.post('/api/validate', json={'apartment': apt, 'variant': 'base', 'plan': plan})
        assert check.status_code == 200
        assert not check.json()['valid']
        assert any(len(v['items']) >= 2 for v in check.json()['violations'])


def test_solve_and_reject_duplicate_ids():
    apartment = dict(id='sample', name='Студия', outline=[[0,0],[600,0],[600,450],[0,450]],
                     entry=[250,0,340,0], windows=[[50,450,190,450]], walls=[],
                     furniture=[dict(id='D', name='Стол', size=[120,60], required=True)],
                     wishes=[dict(id='w', type='near_window', items=['D'])])
    with TestClient(app) as client:
        result = client.post('/api/solve', json=apartment)
        assert result.status_code == 200, result.text
        assert result.json()['reports']['base']['wishes'][0]['met']
        apartment['furniture'] *= 2
        assert client.post('/api/solve', json=apartment).status_code == 422


def test_generation_limits():
    with TestClient(app) as client:
        for item in [{'size': [61, 40]}, {'size': [60, 40], 'count': 15}]:
            response = client.post('/api/generate', json={'furniture': [{'name': 'Стол', **item}]})
            assert response.status_code == 422


def test_large_personal_plan_keeps_dimensions():
    apt = dict(id='large', name='Просторная квартира',
               outline=[[0, 0], [1000, 0], [1000, 1500], [0, 1500]],
               entry=[450, 0, 540, 0], windows=[[400, 1500, 620, 1500]], walls=[],
               furniture=[dict(id='D', name='Стол', size=[180, 80], required=True)],
               wishes=[dict(id='w', type='near_window', items=['D'])])
    with TestClient(app) as client:
        response = client.post('/api/solve', json=apt)
        assert response.status_code == 200
        data = response.json()
        assert data['reports']['base']['valid'] and data['reports']['base']['wishes'][0]['met']
        assert data['result']['base']['items'][0]['y'] > 1000


def test_stream_preview_and_export():
    with TestClient(app) as client:
        response = client.post('/api/generate/stream', json={'furniture': [
            {'name': 'Стол', 'size': [120, 60]}, {'name': 'Шкаф', 'size': [160, 60]}]})
        assert response.headers['content-type'].startswith('application/x-ndjson')
        events = [json.loads(line) for line in response.iter_lines()]
        assert events[0]['type'] == 'start'
        assert events[1]['type'] == 'apartment'
        assert any(e['type'] == 'preview' and e['plan']['items'] for e in events)
        assert events[-1]['type'] == 'done'
        data = events[-1]['data']
        assert events[1]['apartment'] == data['apartment']
        assert {e['variant']: e['plan'] for e in events if e['type'] == 'variant'} == {
            v: data['result'][v] for v in ('base', 'remodel')}
