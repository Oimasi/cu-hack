import json
from pathlib import Path
from time import monotonic

import pytest

from geometry import validate
from layouts import proposals
from solver import _Floor, place
from table_clearance import _seats, _swings, repair


ROOT = Path(__file__).resolve().parents[1]
BATCH = ROOT / 'docs/Metrazh_Start_Data/batch.json'


def check(apt, variant, plan):
    fixed = repair(apt, variant, plan)
    before = validate(apt, variant, plan)
    after = validate(apt, variant, fixed)
    assert after['valid'] and before['wishes'] == after['wishes']
    assert [i['id'] for i in fixed['items']] == [i['id'] for i in plan['items']]
    assert repair(apt, variant, fixed) == fixed
    floor = _Floor(apt, fixed)
    blocked = _swings(floor)
    catalog = {i['id']: i for i in apt['furniture']}
    for item in fixed['items']:
        spec = catalog[item['id']]
        angle = item['angle']
        w, h = (n//10 for n in spec['size'])
        if angle % 180:
            w, h = h, w
        x, y = item['x']//10, item['y']//10
        room = next(r for r in floor.rooms if r & floor.box(x, y, 1, 1))
        name = spec['name'].lower()
        role = ('dining' if 'обеден' in name or 'dining' in name else
                'desk' if 'стол' in name or 'desk' in name else '')
        for dx, dy, u, v in [(0, 0, w, h), *_seats(role, w, h, angle)]:
            assert x+dx >= 0 and y+dy >= 0
            cells = floor.box(x+dx, y+dy, u, v)
            assert not cells & (~room | blocked)
            blocked |= cells
    return {i['id']: i for i in fixed['items']}


@pytest.mark.skipif(not BATCH.exists(), reason='Deployment contains only backend/')
def test_family_seats_clear_added_door():
    apt = next(a for a in json.loads(BATCH.read_text('utf8'))['apartments'] if a['id'] == 'A05')
    plan = place(apt, 'remodel', next(proposals(apt)), monotonic()+10, validate)
    items = check(apt, 'remodel', plan)
    assert items['T']['y'] >= plan['add'][0]['line'][1]
    assert items['P']['y'] == apt['walls'][2]['line'][1]


@pytest.mark.skipif(not BATCH.exists() or not (ROOT/'results.json').exists(), reason='Batch not packaged')
def test_published_plans():
    apartments = json.loads(BATCH.read_text('utf8'))['apartments']
    results = json.loads((ROOT/'results.json').read_text('utf8'))['results']
    plans = {r['id']: r for r in results}
    for apt in apartments:
        for variant in ('base', 'remodel'):
            plan = plans[apt['id']][variant]
            if 'items' in plan:
                check(apt, variant, plan)
            else:
                assert repair(apt, variant, plan) is plan


def test_overlapping_seats_and_explicit_chair_opt_out():
    apt = dict(outline=[[0, 0], [500, 0], [500, 400], [0, 400]], entry=[0, 100, 0, 190],
               walls=[], windows=[[100, 400, 240, 400]],
               wishes=[dict(id='light', type='near_window', items=['desk'])],
               furniture=[dict(id=k, name=k, size=s, required=True)
                          for k, s in [('desk', [120, 60]), ('dining table', [140, 80])]])
    plan = dict(items=[dict(id='desk', x=100, y=340, angle=0),
                       dict(id='dining table', x=100, y=200, angle=0)])
    fixed = check(apt, 'base', plan)
    assert fixed['desk']['angle'] == 180
    d, t = fixed['desk'], fixed['dining table']
    assert t['y']+130 <= d['y']-60 or t['x']+130 <= d['x']+30 or t['x']+10 >= d['x']+90
    apt['furniture'].append(dict(id='chair', name='Стул', size=[50, 50], required=False))
    assert repair(apt, 'base', plan) is plan
