import json
from pathlib import Path
from time import monotonic

import pytest

from facing import orient
from geometry import validate
from solver import _Floor, place
from test_ergonomics import clearances


def test_two_bedrooms_and_shared_music_area():
    batch = Path(__file__).parents[1] / 'docs/Metrazh_Start_Data/batch.json'
    if not batch.exists():
        pytest.skip('Starter data requires the full checkout')
    apt = next(a for a in json.loads(batch.read_text(encoding='utf8'))['apartments'] if a['id'] == 'A05')
    changes = dict(remove=['w2', 'w3'], add=[dict(line=[0, 270, 560, 270], door=[330, 270, 420, 270])])
    plan = orient(apt, place(apt, 'remodel', changes, monotonic()+2, validate))
    report = validate(apt, 'remodel', plan)
    assert report['valid'] and all(w['met'] for w in report['wishes'])
    floor = _Floor(apt, plan)
    items = {i['id']: i for i in plan['items']}
    rooms = {key: next(n for n, room in enumerate(floor.rooms)
                       if room & floor.box(i['x']//10, i['y']//10, 1, 1)) for key, i in items.items()}
    assert {rooms['W1'], rooms['W2']} == {rooms['B'], rooms['S']} == {rooms['D1'], rooms['D2']}
    assert rooms['P'] == rooms['C'] == rooms['A'] and rooms['P'] not in {rooms['B'], rooms['S']}
    gaps = {key: edges for key, blind, edges in clearances(apt, plan)}
    assert min(gaps['D1'][2], gaps['D2'][2]) >= 90
    assert next(blind for key, blind, _ in clearances(apt, plan) if key == 'C')
    piano = items['P']
    assert piano['x'] >= 100  # The only window in this room is on the left wall.
    couch, chair = items['C'], items['A']
    dx, dy = chair['x'] - couch['x'], chair['y'] - couch['y']
    assert (dy-90, -dx-80, -dy-80, dx-90)[couch['angle']//90] >= 60
