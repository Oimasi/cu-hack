import pytest

from commands import Command, Reply
from edit_trace import record
from inventory_edit import apply_inventory
from scene_edit import apply_scene
from test_commands import example
from test_scene_edit import scene


def trace(caplog, source, action, result):
    with caplog.at_level('INFO', logger='uvicorn.error'):
        record(source, action, result, 0.125)
    line, = [r.getMessage() for r in caplog.records if r.name == 'uvicorn.error']
    return line


@pytest.mark.parametrize('message, expected', [
    ('Какую стену?', 'clarification reason=ambiguous'),
    ('Выбор неоднозначен.', 'refused reason=ambiguous'),
    ('Проход перекрыт.', 'refused reason=geometry'),
    ('Позиции совпали с исходными.', 'unchanged reason=-'),
])
def test_only_safe_fields(caplog, message, expected):
    source = Command(**dict(example(), text='Иван 987654'))
    result = Reply(message='secret-token\n' + message)
    assert trace(caplog, source, 'scene\npassword', result) == (
        f'edit action=unknown result={expected} walls=-0/+0 items=-0/+0 elapsed_ms=125')


@pytest.mark.parametrize('bearing, expected', [
    (True, 'refused reason=load_bearing walls=-0/+0'),
    (False, 'changed reason=- walls=-1/+0'),
])
def test_remove_wall(caplog, bearing, expected):
    body = example()
    body.update(variant='remodel', text='Снеси стену')
    body['plan'].update(remove=[], add=[])
    body['apartment']['walls'][0]['load_bearing'] = bearing
    source = Command(**body)
    result = Reply(**apply_scene(source, dict(scene(), removeWalls=[1])))
    assert trace(caplog, source, 'merge_rooms', result) == (
        f'edit action=merge_rooms result={expected} items=-0/+0 elapsed_ms=125')


def test_replacement_is_not_net_count(caplog):
    source = Command(**dict(example(), text='Замени кровать на стол'))
    result = Reply(**apply_inventory(source, dict(action='inventory', remove=[1],
                                                  add=[dict(name='Стол', size=[90, 60], count=1)])))
    assert trace(caplog, source, 'inventory', result) == (
        'edit action=inventory result=changed reason=- walls=-0/+0 items=-1/+1 elapsed_ms=125')
