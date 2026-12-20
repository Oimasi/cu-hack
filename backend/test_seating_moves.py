import pytest

from alternatives import largest_rectangle, redesign, room_centers
from geometry import validate
from solver import _Floor, _role
from test_solver import apartment


@pytest.mark.parametrize('space,center', [(False, False), (True, False), (True, True)])
@pytest.mark.parametrize('explicit', [{'a', 'b'}, {'a'}, set()])
def test_seating_moves(space, center, explicit):
    apt = apartment()
    apt['windows'] = []
    apt['outline'] = [[0, 0], [1000, 0], [1000, 700], [0, 700]]
    plan = {'items': []}

    def add(key, name, size, x, y, angle):
        apt['furniture'].append(dict(id=key, name=name, size=size, required=True))
        plan['items'].append(dict(id=key, x=x, y=y, angle=angle))

    add('a', 'Обеденный стол', [180, 80], 250, 300, 0)
    add('b', 'Рабочий стол', [120, 60], 620, 300, 180)
    if 'a' in explicit:
        add('c', 'Стул', [60, 60], 260, 390, 180)
        add('d', 'Стул', [60, 60], 360, 390, 180)
    if 'b' in explicit:
        add('e', 'Кресло офисное', [60, 60], 650, 230, 0)
    before = validate(apt, 'base', plan)
    assert before['valid']
    result, report, change = redesign(apt, 'base', plan, before, space=space, center=center)
    assert report['valid']
    floor = _Floor(apt, plan)

    def measure(layout):
        occupied = 0
        for item, f in zip(layout['items'], apt['furniture']):
            x, y = item['x']//10, item['y']//10
            w, h = (n//10 for n in f['size'])
            if item['angle'] % 180:
                w, h = h, w
            body = floor.box(x, y, w, h)
            seats = 0 if item['id'] in explicit else floor.chairs(_role(f), x, y, w, h, item['angle'])
            assert seats >= 0 and not (body | seats) & (floor.swings | occupied)
            occupied |= body | seats
        return (room_centers(floor) & ~occupied).bit_count() if center else largest_rectangle(floor, occupied)

    old, new = measure(plan), measure(result)
    if space:
        assert change == (old, new) and new > old
    if explicit:
        delta = {p['id']: (q['x']-p['x'], q['y']-p['y'], q['angle']-p['angle'])
                 for p, q in zip(plan['items'], result['items'])}
        assert delta['a'] == delta['c'] == delta['d']
        assert delta['a'][2] == 0
        if 'b' in explicit:
            assert delta['b'] == delta['e'] and delta['b'][2] == 0
        assert any(dx or dy for dx, dy, _ in delta.values())
