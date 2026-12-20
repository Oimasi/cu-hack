from geometry import validate
from kitchen import best


def room(width, height, furniture):
    return dict(outline=[[0, 0], [width, 0], [width, height], [0, height]],
                entry=[width, height-150, width, height-60], walls=[], wishes=[],
                windows=[[0, height, width-100, height]],
                furniture=[dict(id=str(i), name=name, size=[w, d], required=True)
                           for i, (name, w, d) in enumerate(furniture)])


def check(apt):
    plan, report = best(apt)
    assert report['valid'] and report == validate(apt, 'base', plan)
    assert len(plan['items']) == len(apt['furniture'])
    return sorted(plan['items'], key=lambda p: int(p['id']))


def test_work_line():
    for width, height, counter in [(450, 390, 160), (410, 540, 260)]:
        apt = room(width, height, [('Холодильник', 70, 70), ('Мойка', 60, 60),
                                   ('Гарнитур', counter, 60), ('Плита', 60, 60),
                                   ('Стол', 140, 80)] + [('Стул', 60, 50)] * 4)
        row = check(apt)[:4]
        assert len({p['angle'] for p in row}) == 1
        assert row[0]['angle'] != 180
        axis = 'x' if row[0]['angle'] % 180 == 0 else 'y'
        assert abs(row[1][axis] - row[3][axis]) == counter + 60


def test_island_seating():
    for length in (240, 260):
        apt = room(520, 760, [('Кухонный гарнитур', 450, 60), ('Остров', length, 110)]
                   + [('Барный табурет', 60, 40)] * 4 + [('Обеденный стол', 180, 90)]
                   + [('Стул', 50, 60)] * 6)
        row, island, *seats = check(apt)
        assert row['angle'] == island['angle']
        assert all(p['angle'] == (row['angle'] + 180) % 360 for p in seats[:4])


def test_incompatible():
    assert best(room(400, 400, [('Стол', 120, 80), ('Стул', 60, 60)])) is None
    assert best(room(300, 300, [('Гарнитур', 380, 60), ('Стол', 120, 80), ('Стул', 60, 60)])) is None
