from geometry import validate
from models import Apartment
from planning import best_plan, solve_apartment
from test_meeting import room
from test_photo_access import kitchen
from test_studio import studio


def test_classroom_keeps_multiple_occupied_tables():
    furniture, photo = [], []
    for row in range(2):
        for prefix, name, size, x, y, angle in [('d', 'Учебный стол', [200, 70], 200, 120, 0),
                ('l', 'Стул', [60, 60], 220, 190, 180), ('r', 'Стул', [60, 60], 320, 190, 180)]:
            key = prefix + str(row)
            furniture.append(dict(id=key, name=name, size=size, required=True))
            photo.append(dict(id=key, x=x, y=y+220*row, angle=angle))
    apt = Apartment(id='class', name='Класс', outline=[[0,0],[600,0],[600,600],[0,600]],
                    entry=[0,0,90,0], windows=[], walls=[], wishes=[], furniture=furniture)
    solved = solve_apartment(apt, photo=photo, flexible=True)
    assert solved['result']['remodel']['items'] == photo


def test_scattered_photo_keeps_meeting_group_without_partition():
    apt = room(800, 600, (160, 360))
    apt['furniture'].extend(dict(apt['furniture'][1], id=str(i)) for i in (8, 9))
    photo = [dict(id=f['id'], x=10*i, y=0, angle=0) for i, f in enumerate(apt['furniture'])]
    solved = solve_apartment(Apartment(id='meeting', name='Переговорная', **apt), photo=photo, flexible=True)
    plan = solved['result']['remodel']
    assert plan['add'] == plan['remove'] == []
    assert validate(apt, 'base', {'items': plan['items']})['valid']
    table, *chairs = plan['items']
    assert table['id'] == 't' and table['angle'] % 180 == 90
    for angle, y in [(0, table['y']-70), (180, table['y']+170)]:
        assert len({c['x'] for c in chairs if c['angle'] == angle and c['y'] == y}) == 5


def test_studio_only_partitions_for_an_unmet_separation():
    apt = studio(560)
    apt['wishes'] = [dict(id='light', type='near_window', items=['D'])]
    plan, report = best_plan(apt, 'remodel', flexible=True)
    assert plan['add'] == plan['remove'] == [] and report['wishes'][0]['met']
    apt['wishes'].append(dict(id='sleep', type='separate', items=['B', 'D']))
    plan, report = best_plan(apt, 'remodel', flexible=True)
    assert plan['add'] and all(w['met'] for w in report['wishes'])


def test_kitchen_keeps_seats_at_table_and_island():
    apt, photo = kitchen()
    for stool in apt.furniture[2:6]:
        stool.size = [60, 40]
    solved = solve_apartment(apt, photo=photo, flexible=True)
    plan = solved['result']['remodel']
    assert plan['add'] == plan['remove'] == [] and solved['reports']['remodel']['valid']
    seats = {p['id']: p for p in plan['items']}
    assert all(abs(seats[p['id']]['x'] - p['x']) <= 30 and abs(seats[p['id']]['y'] - p['y']) <= 30
               for p in photo)
