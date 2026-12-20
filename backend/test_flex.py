import pytest
from pydantic import ValidationError

from commands import Command
from geometry import validate, validate_edit
from inventory_edit import apply_inventory
from models import Apartment, RemodelPlan
from scene_edit import apply_scene
from shares import Plan
from test_commands import example
from test_scene_edit import move, scene


def test_open_room_edits_keep_judging_strict():
    body = example()
    body['apartment']['walls'] = []
    body.update(variant='remodel', text='Передвинь кровать')
    body['plan'].update(remove=[], add=[])
    result = apply_scene(Command(**body), scene(move(1, 400, 300)))
    assert result['report']['valid'] and result['plan']['items'][0]['x'] == 400
    body.update(plan=result['plan'], text='Добавь перегородку')
    wall = dict(line=[350, 0, 350, 500], door=[350, 100, 350, 190])
    added = apply_scene(Command(**body), dict(scene(), addWalls=[wall]))
    assert validate(body['apartment'], 'remodel', added['plan'])['valid']
    body.update(plan=added['plan'], text='Убери перегородку')
    opened = apply_scene(Command(**body), dict(scene(), removeWalls=[1]))
    assert opened['report']['valid'] and opened['plan']['add'] == []
    assert validate(body['apartment'], 'remodel', opened['plan'])['violations'][0]['code'] == 'remodel_unchanged'
    body.update(plan=opened['plan'], text='Убери диван')
    inventory = apply_inventory(Command(**body), dict(action='inventory', remove=[2]))
    assert inventory['report']['valid'] and len(inventory['plan']['items']) == 1
    shared = dict(id='a', base=dict(reason='Нет варианта'), remodel=inventory['plan'])
    assert Plan(a=inventory['apartment'], result=shared).valid()


def test_flexible_only_for_explicit_empty_lists():
    apt = example()['apartment']
    plan = dict(items=[], remove=[], add=[])
    assert validate_edit(apt, 'remodel', plan, partial=True)['valid']
    for bad in (dict(items=[]), dict(plan, add=None), dict(plan, remove={})):
        assert not validate_edit(apt, 'remodel', bad, partial=True)['valid']
    assert not validate_edit(apt, 'remodel', plan)['valid']
    denied = validate_edit(apt, 'remodel', dict(plan, remove=['w']), partial=True)
    assert denied['violations'][0]['code'] == 'load_bearing'


def test_source_and_added_wall_limits():
    apt = example()['apartment']
    apt.update(outline=[[0, 0], [1600, 0], [1600, 500], [0, 500]], furniture=[], windows=[])
    apt['walls'] = [dict(id=str(x), line=[x, 0, x, 500], door=[x, 100, x, 190], load_bearing=False)
                    for x in range(200, 1400, 100)]
    assert validate(Apartment(**apt).model_dump(), 'base', dict(items=[]))['valid']
    plan = dict(items=[], remove=[], add=[dict(line=w['line'], door=w['door']) for w in apt['walls'][:4]])
    with pytest.raises(ValidationError):
        RemodelPlan(**plan)
    assert not validate_edit(dict(apt, walls=[]), 'remodel', plan)['valid']
    apt['walls'].append(dict(id='last', line=[1400, 0, 1400, 500], door=[1400, 100, 1400, 190], load_bearing=False))
    with pytest.raises(ValidationError):
        Apartment(**apt)
    assert not validate(apt, 'base', dict(items=[]))['valid']
