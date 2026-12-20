import json

import pytest
from fastapi import HTTPException

from commands import Command
from geometry import validate
from scene_edit import apply_scene, context
from test_commands import example


def test_joint_edit_api(monkeypatch):
    from fastapi.testclient import TestClient
    from main import app
    import interpret

    def request(source, prompt, **kwargs):
        assert json.loads(source.text)['furniture']['1']['x'] == 80
        return scene(move(1, 500, 300), colors=[dict(item=1, hex='#112233')])

    monkeypatch.setattr(interpret, '_request', request)
    result = TestClient(app).post('/api/edit', json=example()).json()
    assert result['report']['valid'] and result['plan']['items'][0]['x'] == 500
    assert result['colors'] == [dict(id='B', hex='#112233')]


def scene(*moves, colors=None):
    return dict(action='scene', goal='Освободить место', moves=list(moves), colors=colors or [])


def move(item, x, y, angle=0):
    return dict(item=item, x=x, y=y, angle=angle)


def test_context_and_swap():
    body = example()
    body['apartment']['furniture'][0]['size'] = [180, 90]
    body['apartment']['wishes'] = [dict(id='w', type='separate', items=['S', 'B'])]
    body['plan']['items'].reverse()
    source = Command(**body)
    data = json.loads(context(source))
    assert data['furniture']['1']['x'] == 80 and data['wishes'][0]['items'] == [2, 1]
    result = apply_scene(source, scene(move(1, 700, 0), move(2, 80, 300, 180), colors=[
        dict(item=None, hex='#11aa22'), dict(item=2, hex='#ABCDEF')]))
    assert result['colors'] == [dict(id=None, hex='#11AA22'), dict(id='S', hex='#ABCDEF')]
    assert result['plan']['items'] == [dict(id='S', x=80, y=300, angle=180), dict(id='B', x=700, y=0, angle=0)]
    assert result['report']['valid'] and source.plan.model_dump() == body['plan']


def test_remodel_context_and_correction():
    body = example()
    body['apartment']['walls'][0]['load_bearing'] = False
    body['plan'].update(remove=['w'], add=[dict(line=[400,0,400,500], door=[400,100,400,190])])
    source = Command(**dict(body, variant='remodel'))
    assert json.loads(context(source))['walls'] == body['plan']['add']
    result = apply_scene(source, scene(move(1, 704, 360, -90), move(2, 710, 0)))
    assert result['plan'] == dict(body['plan'], items=[dict(id='B', x=700, y=340, angle=270),
                                                     dict(id='S', x=710, y=0, angle=0)])
    assert result['report']['valid']


def test_entry_passage():
    source = Command(**example())
    result = apply_scene(source, scene(move(1, 80, 10)))
    assert result['plan']['items'][0]['y'] == 90  # Full entry swing, not just the 60 cm passage.
    assert validate(source.apartment.model_dump(), 'base', result['plan'])['valid']


def test_joint_repair_and_impossible_rotation():
    source = Command(**example())
    result = apply_scene(source, scene(move(1, 400, 300), move(2, 550, 300)))
    assert result['report']['valid']
    assert [p['x'] for p in result['plan']['items']] in ([390, 550], [400, 560])
    body = example()
    body['apartment'].update(outline=[[0,0],[400,0],[400,200],[0,200]], walls=[], windows=[],
                             furniture=[dict(id='B', name='Стол', size=[300,80], required=True)])
    body['plan']['items'] = [dict(id='B', x=0, y=120, angle=0)]
    assert set(apply_scene(Command(**body), scene(move(1, 0, 0, 90)))) == {'message'}


def test_refuse_invalid_or_unchanged():
    source = Command(**example())
    for obj in [scene(move(1, 80, 300, 180)), scene(move(1, 0, 0, 45)), scene(move(True, 40, 0)),
                scene(move(3, 0, 0)), scene(move(1, 0, 0), move(1, 80, 0)),
                scene(move(1, 500, 0), colors=[dict(item=None, hex='red')]), dict(scene(), remove=['w'])]:
        assert set(apply_scene(source, obj)) == {'message'}


def test_context_limit():
    body = example()
    body['apartment']['furniture'] = [dict(id=str(i), name='а'*500, size=[60,60], required=False) for i in range(14)]
    with pytest.raises(HTTPException) as error:
        context(Command(**dict(body, variant=None, plan=None)))
    assert error.value.status_code == 422
