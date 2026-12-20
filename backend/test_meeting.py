from time import monotonic

import geometry
from meeting import arrange_group


def room(w=500, h=400, size=(120, 60)):
    table = dict(id='t', name='Конференц-стол', size=list(size), required=True)
    chairs = [dict(id=str(i), name='Кресло', size=[60, 60], required=True) for i in range(8)]
    return dict(outline=[[0, 0], [w, 0], [w, h], [0, h]], entry=[0, 150, 0, 250],
                windows=[], walls=[], wishes=[], furniture=[table, *chairs])


def check(apt, variant='base', changes=None):
    plan = arrange_group(apt, variant, changes or {}, monotonic() + 0.3)
    assert plan and geometry.validate(apt, variant, plan)['valid']
    table, *chairs = plan['items']
    assert len(chairs) == 8
    w, h = apt['furniture'][0]['size']
    if table['angle'] % 180:
        w, h = h, w
    cx, cy = table['x'] + w // 2, table['y'] + h // 2
    offsets = {(c['x'] + 30 - cx, c['y'] + 30 - cy, c['angle']) for c in chairs}
    for x, y, angle in offsets:
        assert (-x, -y, (angle + 180) % 360) in offsets
        assert {0: y < -h/2, 180: y > h/2, 90: x > w/2, 270: x < -w/2}[angle]
    return cx, cy, w, h


def test_center_and_orientation():
    assert check(room()) == (250, 200, 120, 60)
    assert check(room(400, 500)) == (200, 250, 60, 120)
    assert check(room(size=(300, 120))) == (250, 200, 300, 120)
    assert check(room(400, 500, (300, 120))) == (200, 250, 120, 300)


def test_partition_and_removal():
    apt = room(700, 400)
    apt['walls'] = [dict(id='w', load_bearing=False, line=[200, 0, 200, 400], door=[200, 150, 200, 250])]
    assert check(apt) == (450, 200, 120, 60)
    assert check(apt, 'remodel', dict(remove=['w'], add=[])) == (350, 200, 120, 60)


def test_window_wish():
    apt = room()
    apt['windows'] = [[0, 0, 500, 0]]
    apt['wishes'] = [dict(id='a', type='near_window', items=['t'])]
    apt['furniture'] = apt['furniture'][:3]
    apt['furniture'][0]['name'] = 'Обеденный стол'
    apt['furniture'][1]['name'] = 'Стул'
    plan = arrange_group(apt, 'base', {}, monotonic() + 0.3)
    assert geometry.validate(apt, 'base', plan)['wishes'][0]['met']


def test_decline():
    assert arrange_group(room(), 'base', {}, monotonic()) is None
    assert arrange_group(room(200, 250), 'base', {}, monotonic() + 0.1) is None
    apt = room()
    apt['furniture'][0]['name'] = 'Рабочий стол'
    assert arrange_group(apt, 'base', {}, monotonic() + 0.1) is None
    apt = room()
    apt['furniture'][1]['name'] = 'Конференц-стол'
    assert arrange_group(apt, 'base', {}, monotonic() + 0.1) is None


def test_generic_meeting_table_with_extra_furniture():
    apt = room(750, 550, (320, 140))
    apt['name'] = 'Зал совещаний'
    apt['furniture'][0]['name'] = 'Большой стол'
    apt['furniture'].append(dict(id='s', name='Шкаф', size=[100, 50], required=True))
    plan = arrange_group(apt, 'base', {}, monotonic() + 0.12)
    assert plan and geometry.validate(apt, 'base', plan)['valid']
    assert len(plan['items']) == 10
    assert plan['items'][0] == dict(id='t', x=210, y=200, angle=0)
