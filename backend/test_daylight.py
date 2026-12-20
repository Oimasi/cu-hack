import json
from pathlib import Path
from uuid import uuid4
import pytest

from daylight import best
from geometry import validate
from test_ergonomics import clearances


def apartment():
    batch = Path(__file__).resolve().parents[1] / 'docs/Metrazh_Start_Data/batch.json'
    if not batch.exists():
        pytest.skip('Starter data requires the full checkout')
    return json.loads(batch.read_text(encoding='utf8'))['apartments'][1]


def test_window_office_and_private_bedroom():
    for delta in (0, -40, 60):
        apt = apartment()
        width, height = 760 + delta, 540 + delta
        apt['outline'] = [[0, 0], [width, 0], [width, height], [0, height]]
        apt['windows'] = [[500 + delta, height, 640 + delta, height], [40, height, 180, height]]
        apt['walls'][0].update(id=uuid4().hex, line=[340, 0, 340, height])
        apt['id'] = uuid4().hex
        ids = {f['id']: uuid4().hex for f in apt['furniture']}
        for f in apt['furniture']:
            f['id'] = ids[f['id']]
        for wish in apt['wishes']:
            wish.update(id=uuid4().hex, items=[ids[i] for i in wish['items']])
        apt['furniture'].reverse()
        plan, report = best(apt)
        assert report == validate(apt, 'remodel', plan) and report['valid']
        assert sum(w['met'] for w in report['wishes']) == 4
        items = {i['id']: i for i in plan['items']}
        desks = sorted(items[ids[k]]['x'] for k in ('D1', 'D2'))
        (left, _, right, _), (second, _, _, _) = sorted(apt['windows'])
        frontage = [min(x + 120, right) - max(x, left) for x in desks]
        assert min(frontage) >= 60 and sum(frontage) == right - left
        bedroom, office = plan['add']
        assert right < bedroom['line'][0] < second and bedroom['line'][3] == height
        assert all(items[ids[k]]['y'] == height - 60 for k in ('D1', 'D2'))
        assert office['door'][2] < bedroom['line'][0]
        assert items[ids['C']]['x'] < bedroom['line'][0] < items[ids['B']]['x']
        gaps = {k: g for k, _, g in clearances(apt, plan)}
        assert min(gaps[ids['B']][1:]) >= 60
        for k in ('D1', 'D2', 'W', 'C', 'R'):
            assert gaps[ids[k]][2] >= 80


def test_no_demolition_of_structural_wall():
    apt = apartment()
    apt['walls'][0]['load_bearing'] = True
    assert best(apt) is None
