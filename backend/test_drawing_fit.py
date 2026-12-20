from drawing_fit import best
from geometry import validate
from test_solver import apartment


def drawing():
    apt = apartment(('Кровать', [160, 200], True), ('Кухонный гарнитур', [240, 60], True))
    apt.update(outline=[[0, 0], [800, 0], [800, 400], [0, 400]], windows=[[100, 400, 300, 400]],
               walls=[dict(id='w', load_bearing=True, line=[400, 0, 400, 400], door=[400, 30, 400, 120])])
    boxes = {'Кровать': [0, 0, 400, 400], 'Кухонный гарнитур': [400, 0, 800, 400]}
    positions = [dict(id='Кровать', x=100, y=180, angle=180),
                 dict(id='Кухонный гарнитур', x=490, y=280, angle=0)]
    return apt, boxes, positions


def test_restore_and_repair_in_assigned_room_only():
    apt, boxes, positions = drawing()
    assert best(apt, boxes, positions)[0]['items'] == positions
    positions[1].update(x=0, y=0)
    plan, report = best(apt, boxes, positions)
    assert report['valid'] and report == validate(apt, 'base', plan)
    assert plan['items'][0] == positions[0] and plan['items'][1]['x'] >= 400
    boxes['Кровать'] = [0, 0, 150, 400]
    assert best(apt, boxes, positions) is None


def test_improve_headboard_and_kitchen_front():
    apt, boxes, positions = drawing()
    plan, report = best(apt, boxes, positions, improve=True)
    assert report['valid'] and report == validate(apt, 'base', plan)
    bed, kitchen = plan['items']
    assert (bed['angle'], bed['x']) in [(270, 0), (90, 200)]
    assert 60 <= bed['y'] <= 180
    assert kitchen['x'] >= 400
    assert (kitchen['angle'], kitchen['y']) in [(180, 340), (0, 0)] or (
        kitchen['angle'], kitchen['x']) in [(270, 400), (90, 740)]


def test_repair_blocked_door_without_dropping_an_item():
    apt, boxes, positions = drawing()
    positions[1].update(x=400, y=30)
    assert not validate(apt, 'base', {'items': positions})['valid']
    plan, report = best(apt, boxes, positions)
    assert report['valid'] and len(plan['items']) == 2
    assert plan['items'][1]['x'] >= 400
    assert best(apt, {}, positions) is None


def test_sweep_of_two_doors_in_a_small_room():
    apt = apartment(('Унитаз', [40, 70], True))
    apt.update(entry=[300, 0, 390, 0], windows=[], walls=[
        dict(id='w1', line=[130, 0, 130, 300], door=[130, 160, 130, 240], load_bearing=False),
        dict(id='w2', line=[0, 120, 130, 120], door=[40, 120, 120, 120], load_bearing=False)])
    positions = [dict(id='Унитаз', x=20, y=140, angle=0)]
    assert validate(apt, 'base', {'items': positions})['valid']
    for improve in (False, True):
        plan, report = best(apt, {'Унитаз': [0, 120, 130, 300]}, positions, improve=improve)
        assert report['valid'] and plan['items'] == [dict(positions[0], x=0)]


def test_entry_arc_not_whole_square():
    apt = apartment(('Шкаф', [60, 60], True))
    apt.update(entry=[0, 0, 0, 90], windows=[])
    boxes = {'Шкаф': [0, 0, 400, 300]}
    position = dict(id='Шкаф', x=60, y=60, angle=0)
    assert validate(apt, 'base', {'items': [position]})['valid']
    plan, report = best(apt, boxes, [position])
    p, = plan['items']
    assert report['valid'] and p['x']**2+p['y']**2 >= 90**2
    assert p['x']+p['y'] == 130
