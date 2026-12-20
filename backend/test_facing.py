from copy import deepcopy

from facing import orient
from test_solver import apartment


def test_facades_and_footprints():
    for name in ('Диван', 'Письменный стол', 'Пианино', 'Шкаф', 'Стеллаж', 'Комод', 'Тумба', 'Кресло', 'Стул'):
        square = name in ('Кресло', 'Стул')
        apt = apartment((name, [60 if square else 120, 60], True))
        for x, y, expected in [(0, 0, 0), (340, 90, 90), (140, 240, 180), (0, 90, 270)]:
            if square and expected == 0:
                x = 170
            item = dict(id=name, x=x, y=y, angle=(expected + (90 if square else 180)) % 360)
            plan = {'items': [item]}
            original = deepcopy(plan)
            assert orient(apt, plan) == {'items': [dict(item, angle=expected)]}
            assert plan == original


def test_wall_and_bed_block_view_without_turning_bed():
    apt = apartment(('Пианино', [120, 60], True), ('Кровать', [120, 200], True))
    piano = dict(id='Пианино', x=0, y=100, angle=0)
    bed = dict(id='Кровать', x=0, y=170, angle=90)
    wall = dict(id='w', line=[0, 160, 400, 160], door=[250, 160, 330, 160])
    plan = {'items': [piano, bed]}
    assert orient(apt, plan)['items'] == [dict(piano, angle=180), bed]
    plan = {'items': [piano], 'add': [wall]}
    assert orient(apt, plan) == dict(plan, items=[dict(piano, angle=180)])
    apt['walls'] = [wall]
    plan = {'items': [piano], 'remove': ['w']}
    assert orient(apt, plan) == plan
