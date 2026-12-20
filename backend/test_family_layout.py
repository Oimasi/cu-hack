import json
from pathlib import Path
from time import monotonic

import pytest

from geometry import validate
from layouts import proposals
from solver import place


BATCH = Path(__file__).resolve().parents[1] / 'docs/Metrazh_Start_Data/batch.json'


@pytest.mark.skipif(not BATCH.exists(), reason='Deployment contains only backend/')
def test_stream_reuses_only_verified_identical_input_under_load(monkeypatch):
    import planning
    from fastapi.testclient import TestClient
    from main import app
    apt = next(a for a in json.loads(BATCH.read_text(encoding='utf8'))['apartments'] if a['id'] == 'A05')
    monkeypatch.setattr(planning, 'best_plan', lambda *args: ({'reason': 'timeout'}, None))
    client = TestClient(app)
    def run():
        return json.loads(client.post('/api/solve/stream', json=apt).text.splitlines()[-1])['data']
    data = run()
    for mode in ('base', 'remodel'):
        assert data['reports'][mode] and validate(apt, mode, data['result'][mode])['valid']
    assert all(w['met'] for w in data['reports']['remodel']['wishes'])
    apt['furniture'][0]['size'][0] += 10
    assert run()['reports']['remodel'] is None


@pytest.mark.skipif(not BATCH.exists(), reason='Deployment contains only backend/')
def test_first_family_split_keeps_two_private_bedrooms():
    apt = next(a for a in json.loads(BATCH.read_text(encoding='utf8'))['apartments'] if a['id'] == 'A05')
    changes = next(proposals(apt))
    assert not changes['remove']
    wall = changes['add'][0]
    left, spine, wing = apt['walls'][1], apt['walls'][0], apt['walls'][2]
    x, y, end, top = wall['line']
    assert x == 0 and end == left['line'][0] and y == top < left['door'][1]
    plan = place(apt, 'remodel', changes, monotonic() + 10, validate)
    report = validate(apt, 'remodel', plan)
    assert report['valid'] and sum(w['met'] for w in report['wishes']) == 6
    items = {i['id']: (i['x'], i['y']) for i in plan['items']}
    assert len(items) == 10
    assert all(items[k][0] < end and items[k][1] < y for k in ('S', 'D1'))
    assert all(items[k][0] < end and items[k][1] >= y for k in ('C', 'T'))
    master = {k for k, (a, b) in items.items() if a >= spine['line'][0] and b < wing['line'][1]}
    assert 'B' in master and master & {'W1', 'W2'}
    px, py = items['P']
    assert px >= spine['line'][0] and py == wing['line'][1]
