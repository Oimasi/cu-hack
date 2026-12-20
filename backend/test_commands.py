import json
from math import hypot
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

import interpret
from main import app
from planning import best_plan


def example():
    return dict(text='кровать в общую комнату поставь', variant='base',
                apartment=dict(id='a', name='Квартира', outline=[[0,0],[900,0],[900,500],[0,500]],
                    entry=[100,0,190,0], windows=[[600,500,800,500]], wishes=[],
                    walls=[dict(id='w', line=[350,0,350,500], door=[350,100,350,190], load_bearing=True)],
                    furniture=[dict(id='B',name='Кровать',size=[160,200],required=True),
                               dict(id='S',name='Диван',size=[180,90],required=True)]),
                plan=dict(items=[dict(id='B',x=80,y=300,angle=180),dict(id='S',x=700,y=0,angle=0)]))


def edit(monkeypatch, body, **intent):
    monkeypatch.setattr(interpret, '_request', lambda *a, **kw: intent)
    return TestClient(app).post('/api/edit', json=body)


def test_confirm_last_suggestion(monkeypatch):
    turn = dict(request='Переставь диван', reply='Поставить его в другую комнату?')
    body = dict(example(), text='да', history=[turn])

    def request(source, prompt, **kwargs):
        data = json.loads(source.text)
        assert data['history'] == [turn] and data['text'] == 'да'
        assert data['furniture']['2']['x'] == 700
        return dict(action='scene', moves=[dict(item=2, x=100, y=140, angle=0)])

    monkeypatch.setattr(interpret, '_request', request)
    client = TestClient(app)
    result = client.post('/api/edit', json=body)
    assert result.status_code == 200 and result.json()['report']['valid']
    assert result.json()['plan']['items'][1]['x'] < 350
    assert client.post('/api/edit', json=dict(body, history=[turn]*5)).status_code == 422


@pytest.mark.parametrize('index,text', [(0, 'Больше места!'), (1, 'хочу посвободнее'), (2, 'тесно')])
def test_space_after_ask(monkeypatch, index, text):
    batch = Path(__file__).parents[1] / 'docs/Metrazh_Start_Data/batch.json'
    if not batch.exists():
        pytest.skip('Starter data is only available in a full checkout')
    apt = json.loads(batch.read_text(encoding='utf8'))['apartments'][index]
    plan, before = best_plan(apt, 'base')
    body = dict(text=text, apartment=apt, variant='base', plan=plan)
    data = send(monkeypatch, body, 'ask', message='Какой предмет передвинуть?').json()
    assert data['plan'], data['message']
    assert data['report']['valid'] and 'м²' in data['message']
    assert [p['id'] for p in plan['items']] == [p['id'] for p in data['plan']['items']]
    assert all(not a['met'] or b['met'] for a, b in zip(before['wishes'], data['report']['wishes']))
    if index == 1:
        assert next(p for p in data['plan']['items'] if p['id'] == 'B')['x'] >= 340


def test_space_center_and_negation(monkeypatch):
    body = dict(example(), text='освободи центр')
    body['plan']['items'][1].update(x=530, y=210)
    data = edit(monkeypatch, body, action='ask').json()
    assert data['plan'] and 'центр' in data['message']
    body['text'] = 'не освобождай центр'
    assert not edit(monkeypatch, body, action='ask').json()['plan']


def test_space_measures_one_room_not_total_floor(monkeypatch):
    body = dict(example(), variant='remodel', text='давай просторнее')
    wall = body['apartment']['walls'][0]
    wall['load_bearing'] = False
    body['plan'].update(remove=['w'], add=[dict(line=wall['line'], door=[350,200,350,290])])
    body['plan']['items'][1].update(x=530, y=210)
    data = edit(monkeypatch, body, action='space').json()
    assert data['plan'] == dict(body['plan'], items=data['plan']['items'])
    # Right room: 550 × 210 below the sofa; left: 350 × 300 below the bed.
    assert '11,55 → ' in data['message'] and data['report']['valid']


def test_add(monkeypatch):
    body = dict(example(), text='добавь ещё кровать и два стула')
    data = edit(monkeypatch, body, action='add', items=[dict(item=1), dict(name='Стул', size=[60,60], count=2)]).json()
    furniture = data['apartment']['furniture']
    assert len(furniture) == 5 and not any(f['required'] for f in furniture[2:])
    assert furniture[2]['size'] == [160,200] and furniture[2]['name'] == 'Кровать'
    assert data['report']['valid'] and data['plan']['items'][:2] == body['plan']['items']
    assert {p['id'] for p in data['plan']['items']} == {f['id'] for f in furniture}
    other = dict(apartment=data['apartment'], variant='base', plan=body['plan'])
    assert TestClient(app).post('/api/validate', json=other).json()['valid']


def test_relocate(monkeypatch):
    body = dict(example(), text='переставь кровать')
    data = edit(monkeypatch, body, action='relocate', item=1).json()
    bed, sofa = data['plan']['items']
    assert bed['id'] == 'B' and sofa == body['plan']['items'][1] and data['report']['valid']
    w, h = (200,160) if bed['angle'] % 180 else (160,200)
    distance = hypot(bed['x']+w/2-160, bed['y']+h/2-400)
    assert (bed['x'], bed['y']) != (80,300) and distance >= 60
    assert f'{distance:.0f} см' in data['message'] and 'Без перепланировки' in data['message']


def test_add_rearranges_only_if_needed(monkeypatch):
    body = dict(example(), text='добавь ещё кровать')
    body['apartment'].update(outline=[[0,0],[400,0],[400,290],[0,290]], walls=[], windows=[],
                             furniture=[dict(id='B', name='Кровать', size=[200,200], required=True)])
    body['plan']['items'] = [dict(id='B', x=100, y=90, angle=180)]
    data = edit(monkeypatch, body, action='add', items=[dict(item=1)]).json()
    assert data['report']['valid'] and sorted(p['x'] for p in data['plan']['items']) == [0,200]
    assert next(p for p in data['plan']['items'] if p['x'] == 0)['y'] == 90
    # A 60 cm passage alone cannot accommodate the 90 cm entry door.
    body['apartment']['outline'] = [[0,0],[400,0],[400,260],[0,260]]
    body['plan']['items'][0].update(x=200, y=60)
    assert not edit(monkeypatch, body, action='add', items=[dict(item=1)]).json()['plan']


def test_edit_actions(monkeypatch):
    body = example()
    for item, key in [(None, None), (1, 'B')]:
        data = edit(monkeypatch, body, action='color', item=item, hex='#11aa44').json()
        assert data['color'] == dict(id=key, hex='#11AA44') and not data['plan']
    assert edit(monkeypatch, body, action='estimate').json()['estimate'] is True
    assert send(monkeypatch, body, 'estimate').status_code == 502
    for intent in [dict(action='color', item=3, hex='#112233'), dict(action='color', item=None, hex='red'),
                   dict(action='add', items=[dict(item=3)]), dict(action='estimate', item=1),
                   dict(action='add', items=[dict(name='Стол', size=[35,80])])]:
        assert edit(monkeypatch, body, **intent).status_code == 502
    for item in [dict(item=1, count=13), dict(name='Шкаф', size=[1000,1000])]:
        data = edit(monkeypatch, body, action='add', items=[item]).json()
        assert not data['plan'] and not data['apartment'] and data['message']


@pytest.mark.parametrize('path', ['/api/edit', '/api/command'])
@pytest.mark.parametrize('variant', ['base', 'remodel'])
def test_redesign_current_plan(monkeypatch, path, variant):
    body = dict(example(), variant=variant, text='мне не нравится, переделай')
    if variant == 'remodel':
        wall = body['apartment']['walls'][0]
        wall['load_bearing'] = False
        body['plan'].update(remove=['w'], add=[dict(line=wall['line'], door=[350,200,350,290])])
    body['apartment']['wishes'] = [dict(id='w', type='separate', items=['B', 'S'])]

    def request(source, prompt, **kw):
        assert 'redesign' in prompt and json.loads(source.text)['text'] == body['text']
        return dict(action='redesign')

    monkeypatch.setattr(interpret, '_request', request)
    for _ in range(3):
        data = TestClient(app).post(path, json=body).json()
        assert data['report']['valid'] and data['report']['wishes'][0]['met']
        new = data['plan']
        assert new == dict(body['plan'], items=new['items'])
        assert [p['id'] for p in new['items']] == ['B', 'S']
        assert any(abs(a['x']-b['x']) + abs(a['y']-b['y']) >= 60
                   for a, b in zip(body['plan']['items'], new['items']))
        body['plan'] = new


def test_no_fake_redesign(monkeypatch):
    body = example()
    body['apartment'].update(outline=[[0,0],[200,0],[200,260],[0,260]], walls=[], windows=[],
                             furniture=[dict(id='B', name='Кровать', size=[200,200], required=True)])
    body['plan']['items'] = [dict(id='B', x=0, y=60, angle=180)]
    result = send(monkeypatch, body, 'redesign').json()
    assert not result['plan'] and not result['report'] and 'не изменён' in result['message']
    assert not edit(monkeypatch, body, action='relocate', item=1).json()['plan']
    result = edit(monkeypatch, dict(body, text='нужно пространство'), action='space').json()
    assert not result['plan'] and 'не изменён' in result['message']


def test_common_room(monkeypatch):
    body = example()
    monkeypatch.setattr(interpret, '_request', lambda *a, **kw: dict(action='common', item=1))
    for path in ['/api/edit', '/api/command']:
        response = TestClient(app).post(path, json=body)
        assert response.status_code == 200
        data = response.json()
        bed, sofa = data['plan']['items']
        assert data['report']['valid'] and bed['id'] == 'B' and bed['x'] >= 350
        assert sofa == body['plan']['items'][1]


def test_reject_invented_move(monkeypatch):
    for intent in [dict(action='common',item=42), dict(action='common',item=1,x=900)]:
        monkeypatch.setattr(interpret, '_request', lambda *a, **kw: intent)
        assert TestClient(app).post('/api/edit', json=example()).status_code == 502


def send(monkeypatch, body, action, **fields):
    def request(source, prompt, *, timeout, tokens):
        assert timeout == 20 and len(source.text) <= 4000
        assert len(json.loads(source.text)['furniture']) == len(body['apartment']['furniture'])
        return dict(action=action, **fields)
    monkeypatch.setattr(interpret, '_request', request)
    return TestClient(app).post('/api/command', json=body)


def test_large_room_without_sofa(monkeypatch):
    body = example()
    body['apartment']['furniture'].pop()
    body['plan']['items'].pop()
    result = send(monkeypatch, body, 'common', item=1).json()
    assert result['plan']['items'][0]['x'] >= 350 and 'больш' in result['message']
    body['plan'] = result['plan']
    again = send(monkeypatch, body, 'common', item=1).json()
    assert not again['plan'] and 'уже' in again['message']


@pytest.mark.parametrize('action,dx,dy', [('right',10,0), ('left',-10,0), ('up',0,10), ('down',0,-10)])
def test_shift(monkeypatch, action, dx, dy):
    body = example()
    bed = body['plan']['items'][0]
    bed['y'] = 250
    result = send(monkeypatch, body, action, item=1).json()
    assert result['plan']['items'][0] == dict(bed, x=80+dx, y=250+dy)
    bed['y'] = 300
    assert not send(monkeypatch, body, 'up', item=1).json()['plan']


def test_wall_and_rotation(monkeypatch):
    body = example()
    assert not send(monkeypatch, body, 'wall', item=1).json()['plan']
    bed = body['plan']['items'][0]
    bed['y'] = 230
    assert send(monkeypatch, body, 'rotate', item=1).json()['plan']['items'][0] == dict(bed, angle=270)
    result = send(monkeypatch, body, 'wall', item=1).json()
    body['plan'] = result['plan']
    assert result['report']['valid'] and not send(monkeypatch, body, 'wall', item=1).json()['plan']
    body['plan']['items'][1]['y'] = 410
    assert not send(monkeypatch, body, 'rotate', item=2).json()['plan']


def test_window(monkeypatch):
    body = example()
    body['apartment']['wishes'] = [dict(id='w', type='near_window', items=['B'])]
    result = send(monkeypatch, body, 'window', item=1).json()
    assert result['report']['wishes'][0]['met']
    body['plan'] = result['plan']
    assert not send(monkeypatch, body, 'window', item=1).json()['plan']
    body = example()
    body['plan']['items'][1].update(x=600, y=470)
    body['apartment']['furniture'][1]['size'] = [200,30]
    assert TestClient(app).post('/api/validate', json={k:v for k,v in body.items() if k != 'text'}).json()['valid']
    assert not send(monkeypatch, body, 'window', item=1).json()['plan']


def test_long_prompt(monkeypatch):
    body = example()
    body['text'] = '"' * 800
    body['apartment']['furniture'] = [dict(id=str(i)+'\\'*490, name='"'*500, size=[60,60], required=False)
                                      for i in range(14)]
    assert send(monkeypatch, body, 'ask', message='Куда?').json()['message'] == 'Куда?'


def test_studio_guard(monkeypatch):
    body = example()
    for command in ['убери кровать', 'добавь диван затем убери кровать', 'удали всё', 'пересчитай\rубери шкаф']:
        assert send(monkeypatch, body, 'studio', command=command).status_code == 502
    assert send(monkeypatch, body, 'rotate', item=1, command='убери шкаф').status_code == 502
    body['text'] = 'добавь диван'
    assert send(monkeypatch, body, 'studio', command=body['text']).json()['commands'] == [body['text']]
    assert TestClient(app).post('/api/edit', json=body).status_code == 502
    body['text'] = 'не убери диван'
    assert send(monkeypatch, body, 'studio', command='убери диван').status_code == 502
    assert send(monkeypatch, body, 'near', item=1, target=1).status_code == 502
    assert 'изменён' in send(monkeypatch, body, 'ask', message='Готово!').json()['message']
