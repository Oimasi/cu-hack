from time import monotonic

import geometry
from meeting import arrange_group, identify_group
from photo import preserve
from test_meeting import room
from test_photo import item


def check_group(apt, plan):
    assert geometry.validate(apt, 'base', plan)['valid']
    table, *chairs = plan['items']
    assert len(chairs) == len(apt['furniture']) - 1
    w, h = apt['furniture'][0]['size']
    if table['angle'] % 180:
        w, h = h, w
    width, height = apt['outline'][2]
    for c in chairs:
        x, y = c['x'] - table['x'], c['y'] - table['y']
        assert {0: 0 <= x <= w-60 and -80 <= y <= -70,
                180: 0 <= x <= w-60 and h+10 <= y <= h+20,
                90: 0 <= y <= h-60 and w+10 <= x <= w+20,
                270: 0 <= y <= h-60 and -80 <= x <= -70}[c['angle']]
        assert 60 <= c['x'] <= width-120 and 60 <= c['y'] <= height-120


def test_photo_uses_table_axis_and_visual_order_not_catalog_order():
    apt = room(800, 600, (160, 360))
    apt['entry'] = [350, 600, 450, 600]
    photo = [item('t', 300, 30)]
    for i in range(4):
        photo.extend([item(str(i), 90, 60+i*90, 90), item(str(7-i), 650, 60+i*90, 270)])
    solution = dict(result=dict(base=arrange_group(apt, 'base', {}, monotonic()+0.12)), reports={})
    preserve(apt, photo, solution)
    plan = solution['result']['base']
    check_group(apt, plan)
    table, *chairs = plan['items']
    assert table['angle'] == 0 and table['x'] == 300 and table['y'] == 60
    assert [c['id'] for c in sorted(chairs, key=lambda c: (c['x'], c['y']))] == list('01237654')


def test_seats_fit_edges_and_leave_door_depth():
    for w, h, size, count in [(680, 500, (240, 120), 9), (550, 680, (300, 120), 10),
                              (620, 480, (180, 120), 8), (600, 500, (120, 240), 7)]:
        apt = room(w, h, size)
        apt['furniture'] = apt['furniture'][:count+1]
        while len(apt['furniture']) <= count:
            apt['furniture'].append(dict(apt['furniture'][1], id=str(len(apt['furniture']))))
        plan = arrange_group(apt, 'base', {}, monotonic()+0.12)
        check_group(apt, plan)
        for p in plan['items']:
            assert p['x'] >= 100 or p['y'] >= 250 or p['y']+60 <= 150


def test_removing_partition_centers_group_in_open_room():
    apt = room(800, 600, (160, 360))
    apt['entry'] = [350, 600, 450, 600]
    apt['walls'] = [dict(id='w', load_bearing=False, line=[200, 0, 200, 600], door=[200, 100, 200, 200])]
    plan = arrange_group(apt, 'remodel', dict(remove=['w'], add=[]), monotonic()+0.12)
    assert geometry.validate(apt, 'remodel', plan)['valid']
    table, *chairs = plan['items']
    assert table == item('t', 220, 220, 90)
    assert {(c['y'], c['angle']) for c in chairs} == {(140, 0), (400, 180)}
    check_group(dict(apt, walls=[]), {'items': plan['items']})


def test_generic_living_room_is_not_a_meeting():
    apt = room(800, 600, (180, 90))
    apt['name'] = 'Гостиная'
    apt['furniture'][0]['name'] = 'Большой стол'
    assert identify_group(apt) is None
