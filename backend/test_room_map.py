import json
from pathlib import Path

from commands import Command
from room_map import describe
from scene_edit import context


def test_a05_long_bearing_wall_has_two_neighbors_even_with_one_door():
    batch = Path(__file__).parents[1] / 'docs/Metrazh_Start_Data/batch.json'
    if not batch.exists():
        import pytest
        pytest.skip('Starter data requires the full checkout')
    apt = next(a for a in json.loads(batch.read_text(encoding='utf8'))['apartments'] if a['id'] == 'A05')
    rooms = describe(Command(text='Комнаты', apartment=apt, variant='base', plan=dict(items=[])))
    assert len(rooms) == 4
    assert rooms[1] == dict(id=2, roles=['прихожая'], bounds=[350, 0, 560, 680], items=[],
                            neighbors=[[3, 1], [4, 1], [1, 2]])
    assert rooms[2]['neighbors'] == [[2, 1], [4, 3]]


def test_staggered_t_junctions_after_replacement_and_rotated_items():
    apt = dict(id='test', name='План', outline=[[20, 30], [620, 30], [620, 630], [20, 630]],
               entry=[60, 30, 150, 30], windows=[], wishes=[], walls=[
                   dict(id='old', line=[220, 30, 220, 630], door=[220, 60, 220, 150], load_bearing=False),
                   dict(id='long', line=[320, 30, 320, 630], door=[320, 60, 320, 150], load_bearing=True)],
               furniture=[dict(id=str(i), name=name, size=[120, 40], required=False) for i, name in
                          enumerate(['Детская кровать', 'Диван', 'ТВ-тумба', 'Кухонный гарнитур', 'Письменный стол'])])
    plan = dict(remove=['old'], add=[dict(line=[20, 230, 320, 230], door=[70, 230, 160, 230]),
                                      dict(line=[320, 430, 620, 430], door=[370, 430, 460, 430])],
                items=[dict(id=str(i), x=x, y=y, angle=90) for i, x, y in
                       [(4, 70, 300), (3, 500, 60), (2, 570, 60), (0, 280, 300)]])
    source = Command(text='Комнаты', apartment=apt, variant='remodel', plan=plan)
    assert json.loads(context(source))['wallTypes'] == ['bearing', 'added', 'added']
    left, right, upper_left, upper_right = describe(source)
    assert left['neighbors'] == [[2, 1], [3, 2]]
    assert right['neighbors'] == [[1, 1], [3, 1], [4, 3]]
    assert upper_left['neighbors'] == [[2, 1], [4, 1], [1, 2]]
    assert upper_right['neighbors'] == [[3, 1], [2, 3]]
    assert upper_left['bounds'] == [20, 230, 320, 630]
    assert upper_left['items'] == [1, 5]
    assert set(upper_left['roles']) == {'детская', 'спальня', 'кабинет'}
    assert right['items'] == [3, 4] and set(right['roles']) == {'гостиная', 'кухня'}
    assert upper_right['items'] == upper_right['roles'] == []
