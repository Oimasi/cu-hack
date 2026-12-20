import json
from pathlib import Path

from planning import best_plan
from solver import _Floor


def test_remodel_groups_furniture_and_keeps_bed_clear_of_windows():
    source = Path(__file__).parents[1] / 'docs/Metrazh_Start_Data/batch.json'
    apt = json.loads(source.read_text(encoding='utf8'))['apartments'][-1]
    plan, report = best_plan(apt, 'remodel')
    assert report['valid'] and all(w['met'] for w in report['wishes'])
    floor = _Floor(apt, plan)
    rooms = {i['id']: next(n for n, room in enumerate(floor.rooms)
                           if room & floor.box(i['x']//10, i['y']//10, 1, 1)) for i in plan['items']}
    assert len(rooms) == len(apt['furniture'])
    assert len(set(rooms.values())) == len(floor.rooms)
    assert rooms['B'] == rooms['W'] != rooms['C'] == rooms['A']
    bed = next(i for i in plan['items'] if i['id'] == 'B')
    x, y, angle = bed['x']//10, bed['y']//10, bed['angle']
    w, h = (16, 20) if angle % 180 == 0 else (20, 16)
    assert not floor.window_mask(w, h) & floor.box(x, y, 1, 1)
    head = {0: (x, y, w, 1), 90: (x+w, y, 1, h),
            180: (x, y+h, w, 1), 270: (x, y, 1, h)}[angle]
    assert not floor.box(*head) & ~floor.contact[int(angle % 180 == 0)]
