from planning import best_plan
from solver import _Floor
from test_ergonomics import clearances


def test_two_desks_share_window_and_bed_can_be_walked_around_inside_bedroom():
    apt = dict(outline=[[0, 0], [760, 0], [760, 540], [0, 540]], entry=[130, 0, 220, 0],
               windows=[[40, 540, 180, 540], [500, 540, 640, 540]],
               walls=[dict(id='w', load_bearing=False, line=[340, 0, 340, 540], door=[340, 180, 340, 270])],
               furniture=[dict(id=k, name=name, size=size, required=k != 'R') for k, name, size in [
                   ('B', 'bed', [160, 200]), ('D1', 'desk', [120, 60]), ('D2', 'desk', [120, 60]),
                   ('W', 'wardrobe', [150, 60]), ('C', 'sofa', [200, 90]), ('R', 'shelf', [90, 40])]],
               wishes=[dict(id=str(n), type=kind, items=keys) for n, (kind, keys) in enumerate([
                   ('near_window', ['D1']), ('near_window', ['D2']), ('same_room', ['D1', 'D2']),
                   ('separate', ['B', 'D1'])])])
    plan, report = best_plan(apt, 'remodel')
    assert report['valid'] and all(w['met'] for w in report['wishes'])
    floor = _Floor(apt, plan)
    free = floor.floor
    sizes = {f['id']: f['size'] for f in apt['furniture']}
    boxes = {}
    for i in plan['items']:
        w, h = (n // 10 for n in sizes[i['id']])
        if i['angle'] % 180:
            w, h = h, w
        x, y = i['x'] // 10, i['y'] // 10
        boxes[i['id']] = x, y, w, h
        free &= ~floor.box(x, y, w, h)
    assert boxes.keys() == sizes.keys()
    x, y, w, h = boxes['B']
    room = next(c for c in floor.rooms if c & floor.box(x, y, w, h))
    assert room & floor.daylight and not room & floor.entry
    assert room & floor.box(*boxes['W']) and not room & floor.box(*boxes['C'])
    for desk in ('D1', 'D2'):
        a, b, u, v = boxes[desk]
        assert not floor.clipped_box(a-9, b-9, a+u+9, b+v+9) & floor.box(*boxes['C'])
    blind, gaps = next((blind, gaps) for k, blind, gaps in clearances(apt, plan) if k == 'B')
    assert blind and min(gaps[1:]) >= 60
    # Flood 60 cm square positions starting at a door landing, never leaving this room.
    allowed = floor.starts(room & free, 6, 6, floor.closed)
    gate, shift = floor.gates[0]
    reachable = floor.reachable(floor.starts(free, 6, 6, floor.solid), ())
    reached = allowed & reachable & (gate | gate << shift)
    p = floor.pitch
    while True:
        more = reached | allowed & (reached << 1 | reached >> 1 | reached << p | reached >> p)
        if more == reached:
            break
        reached = more
    if w > h:
        assert reached & floor.box(x, y-6, w-5, 1) and reached & floor.box(x, y+h, w-5, 1)
    else:
        assert reached & floor.box(x-6, y, 1, h-5) and reached & floor.box(x+w, y, 1, h-5)
