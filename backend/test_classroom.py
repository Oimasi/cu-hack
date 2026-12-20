import classroom
import geometry
import meeting
from test_meeting import room


def hall(n=8):
    apt = room(900, 1000, (160, 80))
    apt['furniture'] = apt['furniture'][:1]
    apt['furniture'][0]['name'] = 'Стол преподавателя'
    for i in range(n):
        seats = 2 + i % 2
        apt['furniture'].append(dict(id=str(i), name=f'Учебный стол на {seats} места',
                                     size=[80*seats, 80], required=True))
    return apt


def test_rows_and_full_width_seats():
    for n in range(6, 10):
        apt = hall(n)
        plan, report = classroom.best(apt, [])
        assert report['valid'] and geometry.validate(apt, 'base', plan)['valid']
        catalog = {f['id']: f for f in apt['furniture']}
        positions = {p['id']: p for p in plan['items']}
        assert positions.keys() == catalog.keys()
        teacher = positions.pop('t')
        assert teacher['angle'] == 180 and teacher['y'] >= 60
        rows = sorted({p['y'] for p in positions.values()})
        assert len(rows) == (n+1)//2 and rows[0] >= teacher['y']+160
        assert all(b-a >= 140 for a, b in zip(rows, rows[1:]))
        for y in rows:
            row = sorted((p for p in positions.values() if p['y'] == y), key=lambda p: p['x'])
            assert len(row) == (1 if n % 2 and y == rows[-1] else 2)
            if len(row) == 2:
                assert row[1]['x']-row[0]['x']-catalog[row[0]['id']]['size'][0] >= 120
        assert all(p['angle'] == 0 and p['y']+140 <= 1000 for p in positions.values())
        blocks = [dict(teacher, y=teacher['y']-60), *positions.values()]
        for f in catalog.values():
            f['size'][1] += 60
        assert meeting.clear_doors(apt, blocks, catalog)


def test_photo_direction_and_entry_in_teacher_corner():
    apt = hall()
    apt['entry'] = [900, 70, 900, 170]
    plan, report = classroom.best(apt, [{'id': '0', 'angle': 90}])
    teacher, *desks = plan['items']
    assert report['valid'] and teacher['angle'] == 270 and teacher['y'] > 500
    assert all(p['angle'] == 90 and 60 <= p['x'] < teacher['x'] for p in desks)


def test_only_classroom():
    apt = hall()
    apt['furniture'][1]['name'] = 'Стул'
    assert classroom.best(apt, None) is None
    apt = hall()
    apt['outline'][2][0] -= 100
    assert classroom.best(apt, None) is None
