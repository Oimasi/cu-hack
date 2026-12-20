from copy import deepcopy
from random import Random

import pytest

from geometry import validate
from showroom import best


@pytest.fixture
def shop():
    sizes = dict(sofa=[230, 100], coffee=[110, 60], lounge=[80, 80], dining=[160, 90],
                 bed=[180, 210], left=[60, 40], right=[60, 40], desk=[180, 70],
                 racks=[240, 60], samples=[180, 50])
    sizes.update({f'chair{i}': [60, 60] for i in range(1, 5)})
    names = ['Диван трёхместный', 'Журнальный стол', 'Кресло для чтения', 'Обеденный стол',
             'Кровать двуспальная', 'Прикроватная тумба', 'Прикроватная тумба', 'Стойка консультанта',
             'Стеллаж для заказов', 'Стеллаж для образцов'] + ['Стул обеденный'] * 4
    return dict(id='edited', name='Мебельный шоурум', entry=[380, 0, 520, 0],
                outline=[[0, 0], [1060, 0], [1060, 740], [0, 740]],
                windows=[[20, 0, 350, 0], [0, 100, 0, 310], [0, 420, 0, 680]],
                walls=[dict(id='stock', line=[860, 0, 860, 740], door=[860, 490, 860, 580], load_bearing=False)],
                furniture=[dict(id=k, name=n, size=s, required=True) for (k, s), n in zip(sizes.items(), names)],
                wishes=[dict(id='stock', type='exclusive_room', items=['racks', 'samples'])] + [
                    dict(id=k, type='near_window', items=[k]) for k in ('sofa', 'lounge', 'dining')])


@pytest.mark.parametrize('variant', ['base', 'remodel'])
def test_shop(shop, variant):
    shop['furniture'][0]['size'][0] += 20
    original = deepcopy(shop)
    plan, report = best(shop, variant)
    assert shop == original
    assert report == validate(shop, variant, plan) and report['valid']
    assert all(w['met'] for w in report['wishes'])
    sizes = {f['id']: f['size'] for f in shop['furniture']}
    for item in plan['items']:
        w, h = sizes[item['id']]
        if item['angle'] % 180:
            w, h = h, w
        x, y = item['x'], item['y']
        assert x + w <= 380 or x >= 520  # entrance aisle
        assert x >= 860 or y + h <= 280 or y >= 400  # cross aisle
    if variant == 'remodel':
        assert plan['remove'] == ['stock']
        assert plan['add'][0]['line'][0] == 890
        assert plan['add'][0]['door'] == [890, 120, 890, 230]


@pytest.mark.parametrize('variant', ['base', 'remodel'])
def test_arbitrary_ids_and_order(shop, variant):
    expected, _ = best(shop, variant)
    names = {f['id']: f['name'] for f in shop['furniture']}
    ids = {key: f'product-{100-i}' for i, key in enumerate(names)}
    for f in shop['furniture']:
        f['id'] = ids[f['id']]
    for wish in shop['wishes']:
        wish['items'] = [ids[k] for k in wish['items']]
    Random(7).shuffle(shop['furniture'])
    actual, report = best(shop, variant)
    assert report['valid']
    assert {i['id'] for i in actual['items']} == set(ids.values())
    # Identical chairs and nightstands can trade places.
    for plan, labels in [(expected, names), (actual, {ids[k]: v for k, v in names.items()})]:
        for item in plan['items']:
            item['id'] = labels[item['id']]
    assert actual == expected


def test_missing_bed_with_original_ids(shop):
    shop['furniture'][4]['name'] = 'Диван'
    assert best(shop, 'base') is None


def test_incompatible_edits(shop):
    shop['walls'][0]['load_bearing'] = True
    assert best(shop, 'remodel') is None
    shop['furniture'].pop()
    assert best(shop, 'base') is None
