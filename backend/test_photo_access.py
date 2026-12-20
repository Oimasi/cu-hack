import pytest

from interpret import Description
from models import Apartment
from photo_access import seat_access
from photo_scene import perspective
from planning import solve_apartment


def kitchen():
    items, placements = [], []

    def add(key, name, size, x, y, angle):
        items.append(dict(id=key, name=name, size=size, required=True))
        placements.append(dict(id=key, x=x, y=y, angle=angle, back='free'))

    add('K', 'Кухонный гарнитур', [450, 60], 450, 70, 90)
    add('I', 'Кухонный остров', [240, 110], 220, 90, 90)
    for i in range(4):
        add(f'S{i+1}', 'Барный табурет', [50, 40], 180, 100 + 60*i, 270)
    add('D', 'Обеденный стол', [180, 90], 110, 510, 180)
    add('L', 'Стул', [50, 60], 50, 530, 270)
    add('R', 'Стул', [50, 60], 290, 530, 90)
    for i in range(4):
        add(f'C{i+1}', 'Стул', [50, 60], 130 + 90*(i % 2), 600 if i < 2 else 450, 180 if i < 2 else 0)
    return Apartment(id='photo', name='Кухня-столовая', outline=[[0, 0], [510, 0], [510, 740], [0, 740]],
                     entry=[510, 580, 510, 660], walls=[], wishes=[], furniture=items,
                     windows=[[0, 740, 100, 740], [120, 740, 230, 740], [240, 740, 350, 740]]), placements


def test_dining_group_with_island():
    apt, raw = kitchen()
    notes = seat_access(apt, Description(image='data:image/jpeg;base64,/9j/'))
    assert len(notes) == 1 and '60' in notes[0]
    assert [f.size for f in apt.furniture[2:6]] == [[60, 40]] * 4
    positions, _ = perspective(apt, raw)
    solution = solve_apartment(apt, photo=positions)
    assert solution['reports']['base']['valid']
    base = {p['id']: p for p in solution['result']['base']['items']}
    assert base.keys() == {f.id for f in apt.furniture}
    assert all(base[p['id']]['angle'] == p['angle'] and abs(base[p['id']]['x'] - p['x']) <= 30
               and abs(base[p['id']]['y'] - p['y']) <= 30 for p in raw)


@pytest.mark.parametrize('text,answers', [('Табурет 50×40', []), ('По обмерам', []), ('Точное ТЗ', []),
                                        ('', [dict(id='seat', question='Размер?', answer='50 на 40')])])
def test_protect_user_dimensions(text, answers):
    apt, _ = kitchen()
    source = Description(image='data:image/jpeg;base64,/9j/', text=text, answers=answers)
    assert not seat_access(apt, source)
    assert apt.furniture[2].size == [50, 40]


def test_only_small_seats():
    apt, _ = kitchen()
    apt.furniture[2].name = 'Тумба'
    source = Description(image='data:image/jpeg;base64,/9j/')
    assert seat_access(apt, source)
    assert apt.furniture[2].size == [50, 40]
    assert apt.furniture[-1].size == [50, 60]
    assert not seat_access(apt, source)
