import json

from commands import Command
from geometry import validate
from scene_edit import apply_scene, context
from test_commands import example
from test_scene_edit import move, scene


def test_restaurant_remove_replacement_and_move_bar():
    # Snapshot of the restaurant remodel, independent of the preview bundle.
    sizes = [[140,80], [140,60], [140,60]] * 3 + [[260,80], [60,50], [60,50], [100,60], [200,60]]
    furniture = [dict(id=f'F{i}', name=name, size=size, required=True) for i, (name, size) in
                 enumerate(zip(['Стол', 'Банкетка', 'Банкетка'] * 3 + ['Барная стойка', 'Барный стул',
                               'Барный стул', 'Хостес', 'Выдача'], sizes), 1)]
    items = [dict(id=f'F{i+j}', x=x, y=y, angle=a) for i, y in [(1,20),(4,300),(7,580)]
             for j, x, a in [(1,0,270),(0,70,90),(2,160,90)]]
    items.extend(dict(id=f'F{i}', x=x, y=y, angle=a) for i,x,y,a in
                 [(10,570,390,90),(11,510,420,270),(12,510,550,270),(13,480,100,180),(14,260,860,180)])
    line = [0,750,740,750]
    apt = dict(id='restaurant', name='Ресторан', outline=[[0,0],[740,0],[740,1010],[0,1010]],
               entry=[300,0,420,0], windows=[[0,20,0,180],[0,240,0,480],[0,600,0,720],[490,0,710,0],[740,320,740,650]],
               walls=[dict(id='service', line=line, door=[30,750,120,750], load_bearing=False)],
               furniture=furniture, wishes=[dict(id='service', type='separate', items=['F10','F14'])])
    plan = dict(items=items, remove=['service'], add=[dict(line=line, door=[300,750,420,750])])
    source = Command(text='Убери перегородку и поставь туда бар со стульями', variant='remodel', apartment=apt, plan=plan)
    assert json.loads(context(source))['wallTypes'] == ['added']
    obj = dict(scene(move(10,350,710), move(11,380,650), move(12,510,650)), removeWalls=[1])
    result = apply_scene(source, obj)
    assert result['plan']['remove'] == ['service'] and not result['plan']['add']
    assert [(p['x'], p['y']) for p in result['plan']['items'][9:12]] == [(350,710),(380,650),(510,650)]
    assert result['report']['valid'] and result['report'] == validate(apt, 'remodel', result['plan'])
    assert source.plan.model_dump() == plan


def test_protected_and_unrequested_walls():
    body = example()
    body['text'] = 'Снеси стену'
    obj = dict(scene(move(1,80,200)), removeWalls=[1])
    assert 'base' in apply_scene(Command(**body), obj)['message']
    body['variant'] = 'remodel'
    extra = dict(line=[550,0,550,500], door=[550,100,550,190])
    body['plan'].update(remove=[], add=[extra])
    assert 'несущ' in apply_scene(Command(**body), obj)['message'].lower()
    body['apartment']['walls'][0]['load_bearing'] = False
    result = apply_scene(Command(**body), dict(scene(), removeWalls=[1]))
    assert result['plan']['add'] == [extra] and result['plan']['remove'] == ['w']
    assert result['report']['valid']
    body.update(text='Да', history=[dict(request='Убери стену', reply='Убрать первую перегородку?')])
    assert apply_scene(Command(**body), dict(scene(), removeWalls=[1]))['report']['valid']
    body['history'][0]['reply'] = 'Оставить стену и подвинуть бар?'
    assert 'plan' not in apply_scene(Command(**body), dict(scene(), removeWalls=[1]))
    body['text'] = 'Убери стойку и поставь её к стене'
    assert set(apply_scene(Command(**body), obj)) == {'message'}


def test_door_replacement_and_invalid_edits():
    body = example()
    body.update(variant='remodel', text='Перенеси дверь во второй перегородке')
    extra = dict(line=[550,0,550,500], door=[550,100,550,190])
    body['plan'].update(remove=[], add=[extra])
    source = Command(**body)
    change = dict(extra, door=[550,200,550,300])
    obj = dict(scene(), removeWalls=[2], addWalls=[change])
    result = apply_scene(source, obj)
    assert result['plan']['add'] == [change] and result['report']['valid']
    for edit in [dict(obj, removeWalls=[3]), dict(obj, removeWalls=[2,2]), dict(obj, addWalls=[extra]),
                 dict(obj, addWalls=[]), dict(obj, addWalls=[dict(extra, door=[550,200,550,230])])]:
        assert set(apply_scene(source, edit)) == {'message'}
