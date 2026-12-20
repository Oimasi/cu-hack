from planning import best_plan
from solver import _Floor


def test_remodel_groups_furniture_and_keeps_bed_clear_of_windows():
    apt = {
        'outline': [[0, 0], [650, 0], [650, 440], [0, 440]], 'entry': [0, 170, 0, 260],
        'windows': [[650, 230, 650, 370], [80, 0, 220, 0]],
        'walls': [dict(id='w', load_bearing=True, line=[280, 0, 280, 440], door=[280, 180, 280, 260])],
        'furniture': [dict(id=key, name=name, size=[w, h], required=key not in ('C', 'A'))
                      for key, name, w, h in [('B', 'Двуспальная кровать', 160, 200), ('W', 'Шкаф', 150, 60),
                                              ('D', 'Письменный стол', 120, 60), ('T', 'Обеденный стол', 140, 80),
                                              ('C', 'Диван', 200, 90), ('A', 'Кресло', 80, 80)]],
        'wishes': [dict(id='1', type='near_window', items=['D']), dict(id='2', type='separate', items=['B', 'T'])],
    }
    plan, report = best_plan(apt, 'remodel')
    assert report['valid'] and all(w['met'] for w in report['wishes'])
    floor = _Floor(apt, plan)
    rooms = {i['id']: next(n for n, room in enumerate(floor.rooms)
                           if room & floor.box(i['x']//10, i['y']//10, 1, 1)) for i in plan['items']}
    assert len(rooms) == len(apt['furniture'])
    assert len(set(rooms.values())) == len(floor.rooms)
    assert rooms['T'] == rooms['C']
    assert rooms['B'] != rooms['C'] == rooms['A']
    dressing = floor.rooms[rooms['W']]
    assert rooms['W'] not in {rooms['C'], rooms['B']}
    assert not dressing & (floor.entry | floor.daylight)
    assert any((g | g << s) & dressing and (g | g << s) & floor.rooms[rooms['B']] for g,s in floor.gates)
    assert not list(floor.routes(dressing))
    bed = next(i for i in plan['items'] if i['id'] == 'B')
    x, y, angle = bed['x']//10, bed['y']//10, bed['angle']
    w, h = (16, 20) if angle % 180 == 0 else (20, 16)
    assert not floor.window_mask(w, h) & floor.box(x, y, 1, 1)
    head = {0: (x, y, w, 1), 90: (x+w, y, 1, h),
            180: (x, y+h, w, 1), 270: (x, y, 1, h)}[angle]
    assert not floor.box(*head) & ~floor.contact[int(angle % 180 == 0)]
