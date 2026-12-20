from alternatives import _fixed_seating, redesign
from geometry import validate
from restaurant import best
from test_restaurant import example


def test_restaurant_seating():
    apt = example()
    for i, f in enumerate(apt['furniture']):
        f['id'] = f'custom-{93 - i}'
    apt['wishes'][0]['items'] = [apt['furniture'][7]['id']]
    apt['wishes'].append(dict(id='service', type='separate', items=['custom-84', 'custom-80']))
    plans = {variant: best(apt, variant) for variant in ('base', 'remodel')}
    for variant, (plan, before) in plans.items():
        door = plan['add'][0]['door'] if variant == 'remodel' else apt['walls'][0]['door']
        for label in ('Банкетка', 'Банкетка ресторанная'):
            for f in apt['furniture']:
                if f['name'].startswith('Банкетка'):
                    f['name'] = label
            for space, center in ((False, False), (True, False), (True, True)):
                new, report, change = redesign(apt, variant, plan, before, space=space, center=center)
                assert validate(apt, variant, new)['valid']
                assert all(not a['met'] or b['met'] for a, b in zip(before['wishes'], report['wishes']))
                assert change[1] > change[0] if space else change > 0
                placed = {p['id']: p for p in new['items']}
                for start in range(0, 12, 3):
                    group = plan['items'][start:start + 3]
                    assert len({(placed[p['id']]['x'] - p['x'], placed[p['id']]['y'] - p['y']) for p in group}) == 1
                    assert all(placed[p['id']]['angle'] == p['angle'] for p in group)
                for f in apt['furniture']:
                    p = placed[f['id']]
                    x, y = p['x'], p['y']
                    w, h = f['size'][::-1] if p['angle'] % 180 else f['size']
                    for left, line, right, _ in (apt['entry'], door):
                        radius = right - left
                        assert x >= right or x+w <= left or y >= line+radius or y+h <= line-radius


def test_home_dining_table_and_bench_are_not_fixed():
    apt = dict(name='Квартира')
    assert not _fixed_seating(apt, {'a': dict(name='Банкетка'), 'b': dict(name='Обеденный стол')})
