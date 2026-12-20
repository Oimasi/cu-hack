import json
from pathlib import Path

import pytest

from alternatives import redesign
from geometry import validate
from planning import best_plan
from solver import _Floor, _role
from test_solver import apartment


BATCH = Path(__file__).resolve().parents[1] / 'docs/Metrazh_Start_Data/batch.json'


def test_swing_and_seats():
    apt = apartment()
    apt['walls'] = [dict(id='w', line=[0, 10, 400, 10], door=[0, 10, 80, 10]),
                    dict(id='v', line=[300, 10, 300, 300], door=[300, 100, 300, 180])]
    floor = _Floor(apt, {})
    assert floor.swings & floor.box(0, 8, 1, 1)
    assert not floor.swings & floor.box(7, 8, 1, 1)
    assert floor.swings & floor.box(22, 10, 1, 1)
    assert floor.swings & floor.box(14, 8, 1, 1)
    assert floor.chairs('desk', 0, 9, 12, 6, 180) == -1
    assert floor.chairs('desk', 0, 9, 12, 6, 0) == floor.box(3, 15, 6, 6)
    assert floor.chairs('dining', 6, 15, 14, 8, 180).bit_count() == 100


def check(apt, variant, plan):
    report = validate(apt, variant, plan)
    assert report['valid']
    target = 1 if (apt['id'], variant) == ('A01', 'base') else len(apt['wishes'])
    assert sum(w['met'] for w in report['wishes']) >= target
    floor = _Floor(apt, plan)
    catalog = {f['id']: f for f in apt['furniture']}
    used = floor.swings
    for item in plan['items']:
        f = catalog[item['id']]
        x, y = (item['x'] - floor.x0)//10, (item['y'] - floor.y0)//10
        w, h = (n//10 for n in f['size'])
        if item['angle'] % 180:
            w, h = h, w
        seats = floor.chairs(_role(f), x, y, w, h, item['angle'])
        mask = floor.box(x, y, w, h) | seats
        assert seats >= 0 and not mask & used, (apt['id'], variant, item)
        used |= mask


@pytest.mark.skipif(not BATCH.exists(), reason='Deployment contains only backend/')
@pytest.mark.parametrize('index', range(6))
@pytest.mark.parametrize('variant', ['base', 'remodel'])
def test_chairs_after_orientation_and_redesign(index, variant):
    apt = json.loads(BATCH.read_text(encoding='utf8'))['apartments'][index]
    plan, report = best_plan(apt, variant)
    if 'reason' in plan:
        assert (apt['id'], variant) == ('A04', 'base')
        return
    check(apt, variant, plan)
    if variant == 'remodel' and apt['id'] in ('A03', 'A06'):
        floor = _Floor(apt, plan)
        positions = {i['id']: i for i in plan['items']}
        def room(key):
            p = positions[key]
            return next(r for r in floor.rooms if r & floor.box(p['x']//10, p['y']//10, 1, 1))
        assert room('T') != room('S1' if apt['id'] == 'A03' else 'B')
        assert room('T').bit_count() >= 600
        if apt['id'] == 'A03':
            assert room('C') != room('S1')
        if apt['id'] == 'A06':
            chair = positions['A']
            assert not floor.box(chair['x']//10, chair['y']//10, 8, 8) & floor.box(0, 18, 28, 8)
    for space, center in ((False, False), (True, False), (True, True)):
        alternative = redesign(apt, variant, plan, report, space=space, center=center)
        if alternative:
            check(apt, variant, alternative[0])
