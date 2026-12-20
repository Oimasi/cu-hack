from copy import deepcopy

from geometry import validate
from photo import preserve
from test_meeting import room


def item(id, x, y, angle=0):
    return dict(id=id, x=x, y=y, angle=angle)


def scene():
    apt = dict(outline=[[0, 0], [400, 0], [400, 300], [0, 300]], entry=[160, 0, 240, 0],
               windows=[[0, 300, 120, 300]], walls=[],
               furniture=[dict(id=i, size=[80, 60], required=True) for i in 'AB'],
               wishes=[dict(id='w', type='near_window', items=['A'])])
    base = dict(items=[item('A', 0, 0), item('B', 320, 0)])
    return apt, dict(result=dict(base=base, remodel={'reason': 'нет'}),
                     reports=dict(base=validate(apt, 'base', base), remodel=None))


def test_exact_photo_replaces_base_and_report_only():
    apt, solution = scene()
    photo = [item('A', 0, 220, 270), item('B', 300, 180, 180)]
    assert preserve(apt, photo, solution)
    assert solution['result']['base'] == {'items': photo}
    assert solution['reports']['base']['wishes'][0]['met']
    assert solution['result']['remodel'] == {'reason': 'нет'}
    assert solution['reports']['remodel'] is None


def test_free_entry_by_minimal_shift():
    apt, solution = scene()
    photo = [item('A', 160, 50), item('B', 320, 220)]
    assert not validate(apt, 'base', {'items': photo})['valid']
    preserve(apt, photo, solution)
    assert solution['result']['base']['items'] == [item('A', 160, 60), photo[1]]
    assert solution['reports']['base']['valid']


def test_outside_keeps_neighbour_in_place():
    apt, solution = scene()
    preserve(apt, [item('A', -10, 200), item('B', 70, 200)], solution)
    assert solution['result']['base']['items'] == [item('A', 0, 140), item('B', 70, 200)]


def test_overlap_chooses_nearest_of_two_repairs():
    apt, solution = scene()
    preserve(apt, [item('A', 0, 200), item('B', 70, 200)], solution)
    assert solution['result']['base']['items'] == [item('A', 0, 200), item('B', 80, 200)]


def test_no_local_repair_does_not_replace_base():
    apt, solution = scene()
    before = deepcopy(solution)
    assert preserve(apt, [item('A', 1000, 0), item('B', 0, 0)], solution)
    assert solution == before


def test_bad_input_leaves_solver_intact():
    apt, solution = scene()
    before = deepcopy(solution)
    for bad in (None, {}, [], [None, {}, item([], 0, 0), item('C', 0, 0),
                              item('A', False, 0), item('B', 0, 0, 25)], [item('A', 9000, 0)]):
        assert preserve(apt, bad, solution)
        assert solution == before


def test_partial_photo_keeps_known_position_and_uses_existing_required_item():
    apt, solution = scene()
    photo = [item('A', 0, 240), item('B', None, 0)]
    assert preserve(apt, photo, solution)
    assert solution['result']['base']['items'] == [photo[0], item('B', 320, 0)]


def test_valid_but_scattered_photo_does_not_break_group():
    apt = room(760, 560, (320, 140))
    photo = [item('t', 220, 20), *(item(str(i), 40 + i * 90, 460, 180) for i in range(8))]
    base = dict(items=photo)
    assert validate(apt, 'base', base)['valid']
    solution = dict(result=dict(base=base), reports={})
    preserve(apt, photo, solution)
    table, *chairs = solution['result']['base']['items']
    assert table == item('t', 220, 210)
    assert {(c['y'], c['angle']) for c in chairs} == {(140, 0), (360, 180)}
    assert solution['reports']['base']['valid']
    shifted = [dict(p, x=p['x'] + 30) for p in [table, *chairs]]
    preserve(apt, shifted, solution)
    assert solution['result']['base']['items'] == shifted
