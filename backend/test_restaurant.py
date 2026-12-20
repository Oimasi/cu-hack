import json
from pathlib import Path

import geometry
from models import Apartment
from restaurant import best


def example():
    groups = [('Обеденный стол', [140, 80]), ('Банкетка', [140, 60]), ('Банкетка', [140, 60])] * 3
    furniture = groups + [('Барная стойка', [260, 80]), ('Барный стул', [60, 50]),
                          ('Барный стул', [60, 50]), ('Стойка хостес', [100, 60]), ('Стойка выдачи', [200, 60])]
    return dict(id='edited', name='Ресторан', outline=[[0, 0], [740, 0], [740, 1050], [0, 1050]],
                windows=[[0, 600, 0, 720]], entry=[300, 0, 420, 0],
                walls=[dict(id='service', line=[0, 750, 740, 750], door=[30, 750, 120, 750], load_bearing=False)],
                furniture=[dict(id=f'F{i}', name=name, size=size.copy(), required=True)
                           for i, (name, size) in enumerate(furniture, 1)],
                wishes=[dict(id='window', type='near_window', items=['F8'])])


def distance(apt, variant, plan):
    # Shortest axis-aligned walk of a 60 cm square from entry centre to pass centre.
    layout, _ = geometry._apartment_layout(apt, variant, plan)
    boxes, occupied = geometry._placed(plan['items'], geometry._furniture(apt), layout, None, False)
    stride = layout.stride
    allowed = layout.square_mask & ~geometry._spread(geometry._spread(occupied, 1), stride)
    reached = 1 << ((apt['entry'][0] + apt['entry'][2]) // 20 - 3)
    left, y, right, _, _ = boxes['F14']
    target = 1 << ((y - 6) * stride + (left + right) // 2 - 3)
    steps = 0
    while not reached & target:
        expanded = reached | ((reached << 1 | reached >> 1 | reached << stride | reached >> stride) & allowed)
        assert expanded != reached
        reached = expanded
        steps += 1
    return steps * 10


def test_restaurant():
    cases = [example()]
    path = Path(__file__).parents[1] / 'frontend/public/preview/restaurant.js'
    if path.exists():
        cases.append(json.loads(path.read_text('utf8').split(' = ', 1)[1]))
    for data in cases:
        apt = Apartment.model_validate(data).model_dump()
        base, before = best(apt, 'base')
        remodel, after = best(apt, 'remodel')
        assert before['valid'] and after['valid']
        assert sum(not w['met'] for w in before['wishes']) == 1
        assert all(w['met'] for w in after['wishes'])
        assert distance(apt, 'base', base) == 1380
        assert distance(apt, 'remodel', remodel) == 840
        for plan, wall in [(base, apt['walls'][0]), (remodel, remodel['add'][0])]:
            items = {i['id']: i for i in plan['items']}
            x1, y, x2, _ = wall['door']
            assert y + abs(x2 - x1) + 20 <= items['F14']['y'] == 900
            assert apt['outline'][2][1] - items['F14']['y'] - 60 >= 90
            for n in (1, 4, 7):
                left, table, right = (items[f'F{k}'] for k in (n+1, n, n+2))
                assert left['x'] + 60 < table['x'] < table['x'] + 80 < right['x']
                assert left['y'] == table['y'] == right['y']
                assert (left['angle'], right['angle']) == (270, 90)
            for stool in (items['F11'], items['F12']):
                assert stool['angle'] == 270 and stool['x'] + 50 < items['F10']['x']
                assert items['F10']['y'] <= stool['y'] <= items['F10']['y'] + 260 - 60


def test_short_service_room():
    apt = example()
    apt['outline'][2][1] = apt['outline'][3][1] = 1010
    assert best(apt, 'remodel') is None


def test_edits():
    apt = example()
    apt['outline'][1][0] = apt['outline'][2][0] = apt['walls'][0]['line'][2] = 800
    apt['furniture'][0]['size'][0] += 20
    for variant in ('base', 'remodel'):
        plan, _ = best(apt, variant)
        assert geometry.validate(apt, variant, plan)['valid']
        assert next(i for i in plan['items'] if i['id'] == 'F10')['x'] == 630
    apt['walls'][0]['load_bearing'] = True
    assert best(apt, 'remodel') is None
    apt['furniture'][0]['name'] = 'Шкаф'
    assert best(apt, 'base') is None
