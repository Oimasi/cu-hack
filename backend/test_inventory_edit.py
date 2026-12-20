import json

import pytest

import interpret
from commands import Command, Reply, execute
from geometry import validate
from inventory_edit import apply_inventory
from test_commands import edit, example


def source():
    body = example()
    body['apartment']['furniture'][0].update(name='Стол', size=[180, 80])
    body['apartment']['wishes'] = [dict(id='old', type='near_window', items=['B']),
                                   dict(id='keep', type='exclusive_room', items=['B', 'S'])]
    return Command(**dict(body, text='убери стол и добавь парты'))


def test_replace_required_table():
    cmd = source()
    original = cmd.model_dump()
    result = apply_inventory(cmd, dict(action='inventory', remove=[1],
                                       add=[dict(name='Парта', size=[90, 60], count=2)]))
    reply = Reply(**result)
    assert cmd.model_dump() == original
    assert [f.name for f in reply.apartment.furniture] == ['Диван', 'Парта', 'Парта']
    assert result['apartment']['wishes'] == [dict(id='keep', type='exclusive_room', items=['S'])]
    assert cmd.plan.items[1] in reply.plan.items
    assert {p.id for p in reply.plan.items} == {f.id for f in reply.apartment.furniture} - {'B'}
    assert len(reply.plan.items) == 3 and reply.report.valid


def test_confirm_inventory(monkeypatch):
    cmd = source()
    turn = dict(request=cmd.text, reply='Удалить стол и поставить две парты?')
    cmd = Command(**dict(cmd.model_dump(), text='да', history=[turn]))

    def request(context, prompt, **kwargs):
        assert 'inventory' in prompt and json.loads(context.text)['history'] == [turn]
        return dict(action='inventory', remove=[1], add=[dict(name='Парта', size=[90, 60], count=2)])

    monkeypatch.setattr(interpret, '_request', request)
    reply = execute(cmd)
    assert reply.report.valid and [f.name for f in reply.apartment.furniture].count('Парта') == 2


@pytest.mark.parametrize('text', ['убери стол и добавь парты', 'раздели стол на две парты'])
def test_full_replacement_reply(monkeypatch, text):
    body = dict(source().model_dump(), text=text)
    response = edit(monkeypatch, body, action='inventory', remove=[1],
                    add=[dict(name='Парта', size=[90, 60], count=2)])
    assert response.status_code == 200
    result = response.json()
    assert [f['name'] for f in result['apartment']['furniture']] == ['Диван', 'Парта', 'Парта']
    assert result['report'] == validate(result['apartment'], 'base', result['plan'])
    assert result['report']['valid'] and len(result['plan']['items']) == 3
    assert not result['commands'] and not result['estimate']


def test_resize_unplaced_and_add(monkeypatch):
    body = dict(source().model_dump(), text='сделай стол 120 на 60 и добавь стул')
    body['plan']['items'].pop(0)
    result = edit(monkeypatch, body, action='inventory', resize=[dict(item=1, size=[120, 60])],
                  add=[dict(name='Стул', size=[60, 60])]).json()
    assert result['apartment']['furniture'][0]['size'] == [120, 60]
    assert result['report']['valid'] and len(result['plan']['items']) == 3


def test_full_catalog_and_resize():
    body = source().model_dump()
    for i in range(12):
        key = f'added-{i+1}'
        body['apartment']['furniture'].append(dict(id=key, name='Модуль', size=[60, 40], required=True))
        body['plan']['items'].append(dict(id=key, x=360 + i % 6 * 80, y=460 - i // 6 * 180, angle=0))
    assert validate(body['apartment'], 'base', body['plan'])['valid']
    result = apply_inventory(Command(**body), dict(action='inventory', remove=[1, 3],
        resize=[dict(item=2, size=[150, 70])], add=[dict(name='Гончарный круг', size=[70, 60], count=2)]))
    reply = Reply(**result)
    assert reply.report.valid and len(reply.plan.items) == len(reply.apartment.furniture) == 14
    assert not {'B', 'added-1'} & {p.id for p in reply.plan.items}
    assert reply.apartment.furniture[0].size == [150, 70]
    assert sum(f.name == 'Гончарный круг' for f in reply.apartment.furniture) == 2


def test_rebuild_with_same_walls():
    body = source().model_dump()
    body['variant'] = 'remodel'
    wall = dict(id='w', line=[200, 0, 200, 300], door=[200, 100, 200, 190], load_bearing=False)
    body['apartment'].update(outline=[[0, 0], [400, 0], [400, 300], [0, 300]], walls=[wall],
                             windows=[], wishes=[], furniture=body['apartment']['furniture'][:1])
    body['plan'] = dict(remove=['w'], add=[], items=[dict(id='B', x=100, y=110, angle=0)])
    result = apply_inventory(Command(**body), dict(action='inventory', add=[dict(name='Подиум', size=[350, 140])]))
    reply = Reply(**result)
    assert reply.report.valid and len(reply.plan.items) == 2
    assert reply.plan.remove == ['w'] and not reply.plan.add
    assert body['plan']['items'][0] not in result['plan']['items']


def test_remove_only():
    reply = Reply(**apply_inventory(source(), dict(action='inventory', remove=[1, 2])))
    assert reply.report.valid and reply.plan.items == reply.apartment.furniture == reply.apartment.wishes == []


@pytest.mark.parametrize('edit', [dict(remove=[0]), dict(remove=[3]), dict(remove=[True]),
    dict(remove=[1], resize=[dict(item=1, size=[90, 60])]),
    dict(remove=[1], add=[dict(name='Станок', size=[1200, 900])])])
def test_atomic_failure(edit):
    cmd = source()
    result = apply_inventory(cmd, dict(action='inventory', **edit))
    assert list(result) == ['message'] and cmd.apartment.furniture[0].name == 'Стол'
